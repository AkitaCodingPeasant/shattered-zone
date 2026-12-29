import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { ITEMS } from '../data/items.js';
import { MATERIAL_SAMPLES, modelOf, openModel } from '../game/itemModel.js';

/**
 * 物品格的 3D 圖示：用一個離屏的渲染器把模型畫成圖片（每種物品畫一次，之後用快取）。
 * 有圖示的種類：武器、盔甲、背包、符文／刻印銀片、彈藥（同一類彈藥共用造型）、
 * 醫療、雜物、任務物品、配件。
 * 模型與鏡頭方向在 game/itemModel.js。
 */
const PX = 96;       // 每一格的圖片像素
const MARGIN = 0.1;  // 四周留白（比例）
let renderer = null, scene = null, camera = null, sun = null, ambient = null, rim = null;
const cache = new Map();

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  sun = new THREE.DirectionalLight();
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -1.2, right: 1.2, top: 1.6, bottom: -1.6, near: 0.5, far: 12 });
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  rim = new THREE.DirectionalLight();
  ambient = new THREE.AmbientLight();
  scene.add(sun, ambient, rim);
  setLight(1);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
}

/** 物品圖示的打光：平均、看得清楚。env 環境光、sun 主光、ambient 補光、from 主光方向 */
const FLAT = { env: 0.7, sun: 1.6, ambient: 0.35, from: [-2, 4, 3] };
/** light 是 FLAT 的亮度倍率，或自訂一組：另可加 shadow 投影、rim 輪廓光 { color, power, from } */
function setLight(light) {
  const k = typeof light === 'number' ? light : 1, l = typeof light === 'number' ? FLAT : light;
  scene.environmentIntensity = l.env * k;
  sun.intensity = l.sun * k;
  sun.color.set(l.color ?? 0xffffff);
  sun.position.set(...l.from);
  sun.castShadow = !!l.shadow;
  ambient.intensity = l.ambient * k;
  rim.visible = !!l.rim;
  if (l.rim) { rim.color.set(l.rim.color); rim.intensity = l.rim.power; rim.position.set(...l.rim.from); }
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

/** 用離屏渲染器畫 obj，貼到 2D 畫布 canvas 上（詳情視窗的旋轉檢視、鏡子、對話人像用）。light 見 setLight */
export function renderModel(obj, cam, canvas, w, h, light = 1) {
  if (!renderer) setup();
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false);
  scene.add(obj);
  setLight(light);
  renderer.render(scene, cam);
  setLight(1);
  scene.remove(obj);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, w, h);
  g.drawImage(renderer.domElement, 0, 0);
}

let warmed = false;
/** 進戰局前先建好渲染器、編譯各種材質，第一次打開背包或箱子才不會卡頓。樣本不釋放，著色器才會留著 */
export function warmIcons() {
  if (warmed) return;
  warmed = true;
  if (!renderer) setup();
  const models = MATERIAL_SAMPLES.map((id) => openModel(id).obj);
  scene.add(...models);
  renderer.setSize(PX, PX, false);
  frame(models[0], [0, 0, 1], 1);
  for (const o of models) o.traverse((m) => { m.frustumCulled = false; });
  renderer.render(scene, camera);
  scene.remove(...models);
}

/** 物品圖示的網址（data URL）；沒有圖示回傳 null。ref 同 modelOf；w、h 是物品不旋轉時的格數 */
export function iconURL(ref) {
  const key = modelOf(ref)?.key;
  if (!key) return null;
  if (cache.has(key)) return cache.get(key);
  if (!renderer) setup();
  const [w, h] = ref.fixedEngrave ? [1, 1] : ITEMS[ref.id ?? ref].size;
  const { obj, dir, dispose } = openModel(ref);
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
