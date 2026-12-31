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
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // 不能用 PCFSoftShadowMap：Three.js 第一次畫陰影時會改成這個，先編譯好的著色器全部作廢
  rim = new THREE.DirectionalLight();
  ambient = new THREE.AmbientLight();
  scene.add(sun, sun.target, ambient, rim);
  setLight(1);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100);
}

/** 物品圖示的打光：平均、看得清楚。env 環境光、sun 主光、ambient 補光、from 主光方向 */
const FLAT = { env: 0.7, sun: 1.6, ambient: 0.35, from: [-2, 4, 3] };
const SHADOW = { w: 1.2, h: 1.6, y: 0 }; // 投影涵蓋的範圍：中心高度 y，左右各 w、上下各 h（公尺）
/** light 是 FLAT 的亮度倍率，或自訂一組：另可加 shadow 投影（true 或 SHADOW 的欄位）、rim 輪廓光 { color, power, from } */
function setLight(light) {
  const k = typeof light === 'number' ? light : 1, l = typeof light === 'number' ? FLAT : light;
  scene.environmentIntensity = l.env * k;
  sun.intensity = l.sun * k;
  sun.color.set(l.color ?? 0xffffff);
  sun.position.set(...l.from);
  sun.castShadow = !!l.shadow;
  const { w, h, y } = { ...SHADOW, ...l.shadow };
  sun.position.y += y;
  sun.target.position.y = y;
  if (l.shadow) {
    Object.assign(sun.shadow.camera, { left: -w, right: w, top: h, bottom: -h, near: 0.5, far: 12 });
    sun.shadow.camera.updateProjectionMatrix();
  }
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

/** 擺好物品與鏡頭，用 draw(寬, 高) 畫出來 */
function shoot(ref, draw) {
  if (!renderer) setup();
  const [w, h] = ref.fixedEngrave ? [1, 1] : ITEMS[ref.id ?? ref].size;
  const { obj, dir, dispose } = openModel(ref);
  scene.add(obj);
  try {
    obj.updateMatrixWorld(true);
    frame(obj, dir, w / h);
    return draw(w * PX, h * PX);
  } finally {
    scene.remove(obj);
    dispose();
  }
}

/** 立刻畫好圖示、回傳網址（data URL）；沒有圖示回傳 null。會停下來等顯示卡，遊戲中不要用（用 iconAttrs）。ref 同 modelOf */
export function iconURL(ref) {
  const key = modelOf(ref)?.key;
  if (!key) return null;
  if (!cache.has(key)) cache.set(key, shoot(ref, (w, h) => {
    renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  }));
  return cache.get(key);
}

/**
 * 遊戲中的圖示。改畫布大小、直接讀回畫布都要等顯示卡忙完，戰局中一等可能上百毫秒到一秒，
 * 所以畫在固定大小的緩衝區、非同步讀回，再用 2D 畫布（不經過顯示卡）存成圖片。
 */
let target = null;
const flat = document.createElement('canvas');
async function draw(ref) {
  const [width, height] = shoot(ref, (w, h) => {
    if (!target) {
      const most = (k) => Math.max(...Object.values(ITEMS).map((d) => d.size?.[k] ?? 1)) * PX;
      target = new THREE.WebGLRenderTarget(most(0), most(1), { samples: 4, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8' });
      target.isXRRenderTarget = true; // Three.js 只有這種目標會照畫到畫布的方式輸出顏色，著色器也才和預先編譯的相同
      target.scissorTest = true;
    }
    target.viewport.set(0, 0, w, h);
    target.scissor.set(0, 0, w, h);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    return [w, h];
  });
  const data = new Uint8Array(width * height * 4);
  await renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height, data);
  // 讀回來的上下顛倒，顏色也已經乘過透明度
  const image = new ImageData(width, height), out = image.data;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const from = ((height - 1 - y) * width + x) * 4, to = (y * width + x) * 4, a = data[from + 3];
      if (!a) continue;
      for (let c = 0; c < 3; c++) out[to + c] = Math.min(255, Math.round(data[from + c] * 255 / a));
      out[to + 3] = a;
    }
  }
  flat.width = width;
  flat.height = height;
  flat.getContext('2d', { willReadFrequently: true }).putImageData(image, 0, 0);
  return flat.toDataURL('image/png');
}

const FRAME_MS = 4;          // 每幀最多花多久畫圖示（至少畫一張）
const queue = new Map();     // 等著畫的：key → ref
const drawing = new Map();   // 畫了、還在讀回的：key → Promise
let ticking = false;
/** 介面用的圖示，回傳 <img> 的屬性字串；沒有圖示回傳 null。還沒畫過的排隊，每幀畫一點，好了再補到畫面上 data-icon 相同的 <img> */
export function iconAttrs(ref) {
  const key = modelOf(ref)?.key;
  if (!key) return null;
  if (cache.has(key)) return `src="${cache.get(key)}"`;
  if (!drawing.has(key)) queue.set(key, ref);
  if (queue.size && !ticking) { ticking = true; requestAnimationFrame(tick); }
  return `data-icon="${encodeURIComponent(key)}"`;
}

function drawNext() {
  const [key, ref] = queue.entries().next().value;
  queue.delete(key);
  if (modelOf(ref)?.key !== key) return; // 排隊時換了配件，介面已經重畫、另外排了新的
  drawing.set(key, draw(ref).then((url) => {
    cache.set(key, url);
    for (const img of document.querySelectorAll(`img[data-icon="${encodeURIComponent(key)}"]`)) {
      img.src = url;
      img.removeAttribute('data-icon');
    }
  }).catch((error) => console.error('物品圖示畫不出來', key, error)).finally(() => drawing.delete(key)));
}

function tick() {
  const end = performance.now() + FRAME_MS;
  try { while (queue.size) { drawNext(); if (performance.now() > end) break; } }
  finally {
    ticking = queue.size > 0;
    if (ticking) requestAnimationFrame(tick);
  }
}

/** 載入畫面時用：把排隊的一次畫完 */
export async function flushIcons() {
  while (queue.size) drawNext();
  await Promise.all(drawing.values());
}
