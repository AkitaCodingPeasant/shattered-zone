import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ITEMS } from '../data/items.js';
import { MODS } from '../data/mods.js';
import { RUNES } from '../data/runes.js';
import { makeWeaponMesh } from '../game/models.js';
import { makeArmorModel } from '../game/chibi.js';
import { PLATE_GLOW, makeRunePlate, makeAmmoModel, makePackModel } from '../game/itemModels.js';
import { hasMiscModel, makeMiscModel } from '../game/miscItemModels.js';

/**
 * 物品格的 3D 圖示：用一個離屏的渲染器把模型畫成圖片（每種物品畫一次，之後用快取）。
 * 有圖示的種類：武器、盔甲、背包、符文／刻印銀片、彈藥（同一類彈藥共用造型）、
 * 醫療、物資、任務物品、配件。
 * VIEW：鏡頭從哪個方向看（武器從左側看，槍口朝右；其他從正前方稍微偏上）
 */
const PX = 96;       // 每一格的圖片像素
const MARGIN = 0.1;  // 四周留白（比例）
const VIEW = {
  weapon: [-1, 0.32, 0.12],
  armor: [0.5, 0.45, 1],
  plate: [0, 0, 1],
  ammo: [0, 0, 1],
  pack: [0.55, 0.35, 1],
  misc: [0.3, 0.3, 1],
};

// 個別物品的擺法（模型原本的方向不適合放進格子時）
const POSE = {
  // 長弓平放在 x–z 平面（側面看只是一條線）：轉成弓身朝鏡頭、橫向展開
  longbow: (o) => {
    o.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
    o.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
  },
};

let renderer = null, scene = null, camera = null;
const cache = new Map();

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(-2, 4, 3);
  scene.add(sun, new THREE.AmbientLight(0xffffff, 0.35));
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
}

/** 這件物品用哪個模型：{ key 快取鍵, kind 視角, make() } 或 null（沒有圖示） */
function modelOf(id) {
  const d = ITEMS[id];
  if (d.weapon) return { key: id, kind: 'weapon', make: () => makeWeaponMesh(id) };
  if (d.armor) return { key: id, kind: 'armor', make: () => makeArmorModel(id) };
  if (d.cat === 'rune' || d.cat === 'engrave') {
    const glow = d.engrave ? PLATE_GLOW.engrave : RUNES[d.rune].bossSummon ? PLATE_GLOW.summon : PLATE_GLOW.rune;
    return { key: id, kind: 'plate', make: () => makeRunePlate(id, glow) };
  }
  if (d.pack) return { key: id, kind: 'pack', make: () => makePackModel(id) };
  if (d.ammo) return { key: `ammo:${d.ammo.group}`, kind: 'ammo', make: () => makeAmmoModel(d.ammo.group) };
  // 配件：同一種的各個稀有度共用圖示
  const model = d.mod ? `mod_${MODS[d.mod].base}` : id;
  if (hasMiscModel(model)) return { key: model, kind: 'misc', make: () => makeMiscModel(model) };
  return null;
}

/** 依模型的外框調整正交鏡頭，讓模型剛好塞進 aspect（寬/高）的畫面 */
function frame(obj, dir, aspect) {
  const box = new THREE.Box3().setFromObject(obj);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3()).length();
  camera.position.copy(center).addScaledVector(new THREE.Vector3(...dir).normalize(), size * 2 + 1);
  camera.up.set(0, 1, 0);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const inv = camera.matrixWorldInverse;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const v = new THREE.Vector3();
  obj.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const step = Math.max(1, Math.floor(pos.count / 400));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
  });
  let w = (x1 - x0) * (1 + MARGIN * 2), h = (y1 - y0) * (1 + MARGIN * 2);
  if (w / h > aspect) h = w / aspect; else w = h * aspect;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  camera.left = cx - w / 2; camera.right = cx + w / 2;
  camera.top = cy + h / 2; camera.bottom = cy - h / 2;
  camera.near = 0.01; camera.far = size * 6 + 10;
  camera.updateProjectionMatrix();
}

/** 這件物品的模型：{ key, obj 擺好姿勢的模型, dir 鏡頭方向, dispose() }；沒有模型回傳 null */
export function openModel(id) {
  const m = modelOf(id);
  if (!m) return null;
  const obj = new THREE.Group().add(m.make());
  POSE[id]?.(obj.children[0]);
  // 武器、盔甲、背包的幾何與材質和戰局共用，不能釋放；其他是這裡自己建的（標了 shared 的材質留著重用）
  const dispose = () => {
    if (m.kind !== 'plate' && m.kind !== 'ammo' && m.kind !== 'misc') return;
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.material.userData.shared) return;
      o.material.map?.dispose();
      o.material.dispose();
    });
  };
  return { key: m.key, obj, dir: VIEW[m.kind], dispose };
}

/** 用離屏渲染器畫 obj，貼到 2D 畫布 canvas 上（詳情視窗的旋轉檢視用） */
export function renderModel(obj, cam, canvas, w, h) {
  if (!renderer) setup();
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false);
  scene.add(obj);
  renderer.render(scene, cam);
  scene.remove(obj);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.drawImage(renderer.domElement, 0, 0);
}

/** 物品圖示的網址（data URL）；沒有圖示回傳 null。w、h 是物品不旋轉時的格數 */
export function iconURL(id) {
  const key = modelOf(id)?.key;
  if (!key) return null;
  if (cache.has(key)) return cache.get(key);
  if (!renderer) setup();
  const [w, h] = ITEMS[id].size;
  const { obj, dir, dispose } = openModel(id);
  scene.add(obj);
  obj.updateMatrixWorld(true);
  renderer.setSize(w * PX, h * PX, false);
  frame(obj, dir, w / h);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(obj);
  dispose();
  cache.set(key, url);
  return url;
}
