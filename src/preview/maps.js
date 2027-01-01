import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CAMERA, CELL, EXTRACT_RADIUS, TRANSIT_COLOR } from '../config.js';
import { parseTerrain, heightText, updatePassability, surfaceLevel, LEVEL_H, isVoidFloor, WALL_TYPE } from '../data/terrain.js';
import { placeObjects, placeDoors, footprintCells } from '../data/footprints.js';
import * as initialMapData from '../data/map.js';
import { QUESTS, QUEST, objNeed, objOpen } from '../data/quests.js';
import { OPERATIONS, operationOpen } from '../data/operations.js';
import { loadSave } from '../core/save.js';
import { buildMapArt } from '../game/mapArt.js';
import { buildPlatformMeshes, platformDecks } from '../game/platforms.js';
import { makeChibi, setChibiArmor, setChibiWeapon, poseChibi, poseChibiFeet } from '../game/chibi.js';
import { makeItem } from '../data/items.js';
import { makeDoorMesh } from '../game/doors.js';
import { CONTAINERS } from '../data/containers.js';
import { makeContainerMesh, containerYaw } from '../game/containerArt.js';

/**
 * 地圖預覽（/maps.html，只在開發時用）：用遊戲本身的地形解析與繪製程式看地圖。
 *   全圖：讀 src/data/maps/<id>/ 的配置圖、高度圖，加上箱子、點位、地區名稱（網址 ?map=<id> 選地圖）
 *   零件：每種牆、掩體、地面、階梯、高低差、河與橋、道具、箱子排在一起
 *   片段：自己打的（或從全圖截取的）ASCII 片段，改完按套用馬上看
 * 嵌入模式（?embed=1，遊戲出發前的選地圖畫面用 iframe 開）：只有全圖、沒有側欄與比例人偶，
 *   不標出生點（玩家、敵人），地圖文字用打包進遊戲的版本，鏡頭從遠處推近到整張斜看，再緩緩自轉到玩家動手為止。
 *   遠看只標主要地區（maps/index.js 的 landmarks），拉近才出現其他地區與撤離點，重疊的字只留重要的。
 *   &locked=1：還沒開放的地圖，蓋上霧、不標文字也不能操作。
 *   傳給遊戲的訊息：map-ready 第一幀畫好了、map-escape 按了 Esc。
 */
const $ = (id) => document.getElementById(id);

const FLOOR_NAMES = {
  '.': '泥土', ':': '街道', ';': '廣場', ',': '草地', _: '木地板', a: '軍械庫地板', d: '碼頭', b: '磚地',
  r: '廢墟', '%': '岩地', '~': '河水／海', '=': '石橋', h: '木棧橋', s: '沙灘', V: '深淵',
};
const TERRAIN_NAMES = ['泥土', '街道', '廣場', '草地', '木地板', '軍械庫地板', '碼頭', '河水', '磚地', '廢墟', '岩地', '沙灘', '深淵'];
const WALL_STYLE_NAMES = ['外牆', '城牆', '石造建築', '木造建築', '軍械庫', '廢墟牆', '矮掩體', '高山', '密林'];
const STAIR_GLYPH = ['↑', '↓', '←', '→'];
const PROP_NAMES = {
  fountain: '噴泉', stall: '攤位', wagon: '馬車', wreck: '翻倒的馬車', brokencase: '破掉的空箱', fire: '火堆', monument: '紀念碑', stack: '貨堆',
  tree: '樹', banner: '旗幟', lamp: '路燈', torch: '立式火把', walltorch: '壁掛火把', campfire: '營火', bollard: '繫纜樁', awning: '遮陽棚', lanterns: '燈串',
  logs: '原木堆', log: '倒木', stump: '樹樁', tent: '帳篷', slabs: '石材堆', slab: '石材',
  bunk: '床鋪', table: '長桌', rack: '武器架', shelf: '貨架', barrels: '木桶', stove: '爐灶', mirror: '立鏡', weaponwall: '武器牆', dollstand: '假人底座', oldshelf: '舊木架', loosecrates: '散落的木箱', storeshelf: '儲物架', bracedshelf: '包鐵儲物架', ironshelf: '重型鐵架', brickpier: '磚砌隔柱', hoist: '吊貨滑輪', oakcabinet: '包鐵橡木櫃', strongroom: '石砌金庫', herbbench: '藥草桌', stillbench: '蒸餾桌', herbrack: '藥草架', copperstill: '大蒸餾爐', toolbench: '工作桌', toolboard: '掛滿工具的工作桌', anvil: '鐵砧', planksheap: '木料堆',
  stake: '刑柱', blanks: '空白武器架', furnace: '大熔爐', mold: '鑄模台', engraver: '腥紅刻印台',
  pillar: '石柱', desk: '大辦公桌', throne: '高背座椅', carpet: '長地毯', bell: '鐘架',
  waterwheel: '水車', barge: '貨船', vat: '染池', cloth: '晾布架', smokerack: '燻魚架', crane: '吊臂', mast: '桅杆', cannon: '岸防大砲',
  pew: '長椅', altar: '祭壇', notice: '告示牌', scale: '大秤', cage: '囚籠', barricade: '拒馬', sentry: '崗亭',
};
const MODES = { full: '全圖', parts: '零件', snippet: '片段' };

const QUERY = new URLSearchParams(location.search);
const EMBED = QUERY.has('embed');
const LOCKED = EMBED && QUERY.has('locked');
if (EMBED) document.body.classList.add('embed');
let mapData = initialMapData;
const ui = {
  map: mapData.mapInfo(QUERY.get('map') || 'harbor').id,
  mode: !EMBED && QUERY.get('mode') in MODES ? QUERY.get('mode') : 'full', markers: true, names: true, crates: true, dummy: !EMBED, grid: false, fog: false, shadow: true,
};

// ---------- 場景（燈光與遊戲相同） ----------
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202937);
const GAME_FOG = new THREE.Fog(0x202937, 43, 83);
scene.add(new THREE.HemisphereLight(0xb8d2ff, 0x5f5450, 1.9));
const sun = new THREE.DirectionalLight(0xffe0bd, 1.8);
const SUN_OFFSET = new THREE.Vector3(18, 27, -12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 120 });
sun.shadow.bias = -0.0006;
if (EMBED) { sun.shadow.mapSize.set(4096, 4096); sun.shadow.autoUpdate = false; } // 整張地圖算一次，見 bakeShadow()
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.3, 1200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.49;
if (EMBED) scene.background.set(LOCKED ? 0x46525c : 0x0d1116); // 霧和背景同色
if (LOCKED) controls.enabled = false;

// ---------- 地圖資料 ----------
let map = null;            // 目前顯示的地圖（parseTerrain 結果＋物件）
let root = new THREE.Group();
scene.add(root);
const layers = { markers: null, names: null, crates: null, grid: null };
let riverTime = null;
let figures = [];          // 固定站位的人偶（零件模式）
let embedLabels = [];      // 嵌入模式的文字，重要的排前面
let fullText = null;       // 全圖原始文字 { layout, height }

const rows = (t) => t.replace(/\r/g, '').split('\n').filter((l) => l.length > 0);

/** 目前地圖的物件 */
let OBJ;

/** 解析＋擺物件，跟 data/map.js 的 buildMap 一樣，只是文字與物件由參數給 */
function assemble(layout, height, objs) {
  const t = parseTerrain(layout, height);
  const { props, crates } = placeObjects(t, objs.props || [], objs.crates || []);
  const doors = placeDoors(t, objs.doors || []);
  updatePassability(t);
  return {
    ...t, props, crates, doors, districts: objs.districts || [],
    playerSpawns: objs.playerSpawns || [], extracts: objs.extracts || [], enemySpawns: objs.enemySpawns || [], bossSites: objs.bossSites || [],
    platforms: objs.platforms, floorLinks: objs.floorLinks,
    labels: objs.labels || [], figures: objs.figures || [], outside: objs.outside || 'none',
  };
}

/** 世界座標 (x, z) 的地面高度（公尺） */
function heightAt(x, z) {
  if (!map) return 0;
  const cx = Math.floor(x / CELL), cy = Math.floor(z / CELL);
  if (cx < 0 || cy < 0 || cx >= map.W || cy >= map.H) return 0;
  const i = cy * map.W + cx;
  return surfaceLevel(map, i, x / CELL - cx, z / CELL - cy) * LEVEL_H;
}
const cellTop = (x, y) => (map ? map.top[y * map.W + x] * LEVEL_H : 0);

// ---------- 標籤 ----------
function textCanvas(text, color) {
  const cv = document.createElement('canvas');
  const c = cv.getContext('2d');
  c.font = 'bold 44px system-ui, sans-serif';
  cv.width = Math.ceil(c.measureText(text).width) + 20;
  cv.height = 62;
  c.font = 'bold 44px system-ui, sans-serif';
  c.textBaseline = 'middle';
  c.lineWidth = 7;
  c.strokeStyle = 'rgba(0,0,0,.8)';
  c.strokeText(text, 10, 33);
  c.fillStyle = color;
  c.fillText(text, 10, 33);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, aspect: cv.width / cv.height };
}
/** 平放在地上的字（中心在 x, z） */
function groundLabel(text, x, z, size = 0.8, color = '#e8e2d0') {
  const { tex, aspect } = textCanvas(text, color);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size * aspect, size),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, heightAt(x, z) + 0.03, z);
  return m;
}
/** 永遠面向鏡頭、固定螢幕大小的字（不會被擋住）。size＝佔畫面高度的比例 */
function spriteLabel(text, x, y, z, size = 0.04, color = '#ffe9a8') {
  const { tex, aspect } = textCanvas(text, color);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, sizeAttenuation: false }));
  s.scale.set(size * aspect, size, 1);
  s.position.set(x, y, z);
  s.renderOrder = 10;
  return s;
}

// ---------- 物件 ----------
function extractMesh(x, z, transit) {
  const g = new THREE.Group();
  const color = transit ? TRANSIT_COLOR : 0x86eca2;
  const ring = new THREE.Mesh(new THREE.RingGeometry(EXTRACT_RADIUS - 0.25, EXTRACT_RADIUS, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  const disc = new THREE.Mesh(new THREE.CircleGeometry(EXTRACT_RADIUS, 40),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.09, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2;
  disc.position.y = 0.03;
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 0.14), new THREE.MeshStandardMaterial({ color: 0x695340, roughness: 0.9 }));
  post.position.set(-0.92, 1.175, -1.58);
  const flag = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.68, 0.09), new THREE.MeshStandardMaterial({ color: transit ? TRANSIT_COLOR : 0x83b48c, roughness: 0.95 }));
  flag.position.set(-0.46, 1.88, -1.58);
  flag.rotation.z = -0.13;
  post.castShadow = flag.castShadow = true;
  g.add(ring, disc, post, flag);
  g.position.set(x, heightAt(x, z), z);
  return g;
}

/** 點位標記：一根發光的柱子 */
function pin(x, z, color, h = 2.6) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, h, 8), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.75 }));
  m.position.y = h / 2;
  const base = new THREE.Mesh(new THREE.CircleGeometry(0.7, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.35, depthWrite: false }));
  base.rotation.x = -Math.PI / 2;
  base.position.y = 0.04;
  g.add(m, base);
  g.position.set(x, heightAt(x, z), z);
  return g;
}

function figure(x, z, faction = 'player', armor = ['armor_leather', 'helm_leather'], weapon = 'musket') {
  const m = makeChibi({ tunic: faction === 'player' ? 0x4f91ad : 0x9a4b3e, faction, skin: 0, hair: 1 });
  setChibiArmor(m, armor.map((id) => (id ? makeItem(id) : null)));
  setChibiWeapon(m, weapon);
  m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  m.position.set(x, heightAt(x, z), z);
  return m;
}

/** 格線：貼著每格頂面畫，每 10 格一條亮線 */
function gridLines() {
  const minor = [], major = [];
  const { W, H } = map;
  const hAt = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? cellTop(x, y) : 0);
  for (let y = 0; y <= H; y++) {
    for (let x = 0; x < W; x++) {
      const h = Math.max(hAt(x, y - 1), hAt(x, y)) + 0.04;
      (y % 10 === 0 ? major : minor).push(x, h, y, x + 1, h, y);
    }
  }
  for (let x = 0; x <= W; x++) {
    for (let y = 0; y < H; y++) {
      const h = Math.max(hAt(x - 1, y), hAt(x, y)) + 0.04;
      (x % 10 === 0 ? major : minor).push(x, h, y, x, h, y + 1);
    }
  }
  const g = new THREE.Group();
  for (const [pts, color, opacity] of [[minor, 0xffffff, 0.12], [major, 0xffd34d, 0.55]]) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts.map((v) => v * CELL), 3));
    g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity })));
  }
  return g;
}

// ---------- 建立／清除 ----------
function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.isInstancedMesh) o.dispose(); // 每個實例的矩陣與顏色不屬於幾何，要另外釋放
    if (o.geometry) o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) { if (m.map) m.map.dispose(); m.dispose(); }
  });
}

/** 嵌入模式：把一群不會動的小零件（箱子、門）烘成一個網格，顏色寫進頂點 */
function bakeStatic(group) {
  group.updateMatrixWorld(true);
  const list = [], color = new THREE.Color();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const { position, normal, color: tint } = src.attributes, rgb = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      color.copy(o.material.color);
      if (o.material.vertexColors && tint) { color.r *= tint.getX(i); color.g *= tint.getY(i); color.b *= tint.getZ(i); }
      color.toArray(rgb, i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', position.clone());
    geo.setAttribute('normal', normal.clone());
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    list.push(geo.applyMatrix4(o.matrixWorld));
  });
  const out = new THREE.Group();
  if (!list.length) return out;
  const mesh = new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }));
  mesh.castShadow = true;
  out.add(mesh);
  return out;
}

/** 嵌入模式：陰影涵蓋整張地圖，只在建好時算一次，之後鏡頭怎麼動都不用重算 */
function bakeShadow() {
  const box = new THREE.Box3().setFromObject(root), center = box.getCenter(new THREE.Vector3());
  const cam = sun.shadow.camera, half = box.getSize(new THREE.Vector3()).length() / 2;
  sun.target.position.copy(center);
  sun.position.copy(center).add(SUN_OFFSET.clone().setLength(half));
  // 地圖在太陽視角裡的範圍，貼緊才不浪費解析度
  const toSun = new THREE.Matrix4().lookAt(sun.position, center, cam.up).setPosition(sun.position).invert();
  const seen = box.applyMatrix4(toSun);
  Object.assign(cam, { left: seen.min.x, right: seen.max.x, bottom: seen.min.y, top: seen.max.y, near: 0.1, far: -seen.min.z + 1 });
  cam.updateProjectionMatrix();
  sun.shadow.bias = -0.1 / (cam.far - cam.near); // 固定 0.1 公尺；深度範圍很大，用比例值陰影會和物體脫開
  sun.shadow.normalBias = 0.12;
  sun.target.updateMatrixWorld();
  sun.shadow.needsUpdate = true;
}

function show(m) {
  scene.remove(root);
  disposeTree(root);
  root = new THREE.Group();
  scene.add(root);
  map = m;
  riverTime = buildMapArt(root, map, { whole: EMBED });
  buildPlatformMeshes(root, platformDecks(map.platforms, map.floorLinks), map);

  let crates = new THREE.Group();
  map.crates.forEach((c, k) => {
    const mesh = makeContainerMesh(c.kind);
    const seed = c.x * 31 + c.y * 7 + k;
    mesh.rotation.y = containerYaw(c, (x, y) => !!map.solid[y * map.W + x], ((seed * 2654435761) >>> 0) / 4294967296);
    mesh.position.set(c.cx * CELL, heightAt(c.cx * CELL, c.cz * CELL), c.cz * CELL);
    crates.add(mesh);
  });
  for (const d of map.doors ?? []) {
    const mesh = makeDoorMesh(d);
    mesh.position.y = heightAt(d.cx * CELL, d.cz * CELL);
    crates.add(mesh);
  }

  if (EMBED) crates = bakeStatic(crates);

  const markers = new THREE.Group();
  for (const e of map.extracts) {
    const x = (e.x + 0.5) * CELL, z = (e.y + 0.5) * CELL;
    markers.add(extractMesh(x, z, e.to));
    if (!e.name) continue;
    const label = spriteLabel(e.name + (e.keys ? '（要鑰匙）' : ''), x, heightAt(x, z) + 3.4, z, EMBED ? 0.022 : 0.03, e.to ? TRANSIT_COLOR : '#9fe0a8');
    label.userData.rank = 2;
    markers.add(label);
  }
  const spawns = EMBED ? { player: [], enemy: [] } : { player: map.playerSpawns, enemy: map.enemySpawns };
  for (const [x, y] of spawns.player) markers.add(pin((x + 0.5) * CELL, (y + 0.5) * CELL, 0x5ab4ff));
  for (const [x, y, guard] of spawns.enemy) markers.add(pin((x + 0.5) * CELL, (y + 0.5) * CELL, guard ? 0xffa040 : 0xff5a4a, guard ? 3.4 : 2.6));
  if (!EMBED) for (const { x, y } of map.bossSites) markers.add(pin((x + 0.5) * CELL, (y + 0.5) * CELL, 0xc77dff, 4));
  if (ui.mode === 'full') {
    const { quests } = loadSave() ?? { quests: {} };
    const addGoal = ({ x: cx, y: cy }, text, color) => {
      const x = (cx + 0.5) * CELL, z = (cy + 0.5) * CELL;
      const label = spriteLabel(`◆ ${text}`, x, heightAt(x, z) + 4.6, z, 0.035, color);
      label.renderOrder = 11;
      label.userData.rank = 0;
      markers.add(pin(x, z, new THREE.Color(color), 4), label);
    };
    for (const q of QUESTS) {
      const progress = quests?.[q.id];
      if (progress?.state !== 'active') continue;
      for (const [i, o] of q.objectives.entries()) {
        if (o.map !== ui.map || o.mark !== 'show' || (progress.prog?.[i] ?? 0) >= objNeed(o)
          || !objOpen(o, (j) => (progress.prog?.[j] ?? 0) >= objNeed(q.objectives[j]))) continue;
        addGoal(o, `任務・${o.label}`, '#ffd27a');
      }
    }
    for (const op of OPERATIONS) {
      if (op.map !== ui.map || op.testOnly || !op.quest || op.trigger.mark !== 'show') continue;
      const progress = quests?.[op.quest];
      const isDone = (i) => (progress.prog?.[i] ?? 0) >= objNeed(QUEST[op.quest].objectives[i]);
      if (operationOpen(op, progress?.state, isDone)) addGoal(op.trigger, `特殊行動・${op.trigger.label}`, '#ff9a4a');
    }
  }

  const names = new THREE.Group();
  const { landmarks } = mapData.mapInfo(ui.map);
  for (const d of map.districts) {
    if (d.hidden) continue;
    const x = (d.x + 0.5) * CELL, z = (d.y + 0.5) * CELL;
    const major = !landmarks || landmarks.includes(d.name);
    const label = spriteLabel(d.name, x, heightAt(x, z) + 6, z, !EMBED ? 0.045 : major ? 0.032 : 0.024, EMBED ? '#f3ead4' : undefined);
    label.userData.rank = major ? 1 : 3;
    names.add(label);
  }
  for (const [text, x, z, size] of map.labels) root.add(groundLabel(text, x, z, size));

  figures = map.figures.map(([x, z, faction, armor, weapon]) => figure(x, z, faction, armor, weapon));
  for (const f of figures) root.add(f);

  Object.assign(layers, { crates, markers, names, grid: null });
  root.add(crates, markers, names);
  embedLabels = EMBED ? [...markers.children, ...names.children].filter((o) => o.isSprite).sort((a, b) => a.userData.rank - b.userData.rank) : [];
  root.traverse((o) => { if (o.isMesh && !o.material.transparent && o.name !== 'ground' && o.name !== 'river') o.receiveShadow = true; });
  if (EMBED) bakeShadow();
  applyToggles();
  showErrors();
}

function applyToggles() {
  if (ui.grid && !layers.grid && map) { layers.grid = gridLines(); root.add(layers.grid); }
  if (layers.grid) layers.grid.visible = ui.grid;
  if (layers.crates) layers.crates.visible = ui.crates;
  if (layers.markers) layers.markers.visible = ui.mode === 'parts' || (ui.mode === 'full' && ui.markers);
  if (layers.names) layers.names.visible = ui.names && ui.mode === 'full';
  dummy.visible = ui.dummy;
  scene.fog = ui.fog ? GAME_FOG : null;
  sun.castShadow = ui.shadow;
}

function showErrors() {
  const el = $('errors');
  if (!map.errors.length) { el.innerHTML = '<div class="ok">沒有錯誤</div>'; return; }
  el.innerHTML = map.errors.slice(0, 200).map((e) => `<div style="cursor:pointer">${e.replace(/</g, '&lt;')}</div>`).join('')
    + (map.errors.length > 200 ? `<div>…共 ${map.errors.length} 個</div>` : '');
}
$('errors').addEventListener('click', (e) => {
  const m = /\((\d+), (\d+)\)\s*$/.exec(e.target.textContent);
  if (m) camGame(new THREE.Vector3((+m[1] + 0.5) * CELL, 0, (+m[2] + 0.5) * CELL));
});

// ---------- 零件展示板 ----------
function partsBoard() {
  const W = 72, H = 88;
  const L = Array.from({ length: H }, () => Array(W).fill(':'));
  const Hm = Array.from({ length: H }, () => Array(W).fill('00'));
  const rect = (g, x, y, w, h, ch) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j][i] = ch; };
  const frame = (x, y, w, h, ch) => { rect(L, x, y, w, 1, ch); rect(L, x, y + h - 1, w, 1, ch); rect(L, x, y, 1, h, ch); rect(L, x + w - 1, y, 1, h, ch); };
  const labels = [], districts = [], props = [], crates = [], figs = [];
  frame(0, 0, W, H, '#');

  // 1. 建築（南邊門洞 2 格、北邊與東邊窗戶）、城牆、外牆
  [['B', 'b', '石造建築 B'], ['T', '_', '木造建築 T'], ['A', 'a', '軍械庫 A'], ['R', 'r', '廢墟牆 R']].forEach(([wc, fc, name], k) => {
    const x = 3 + k * 11, y = 3;
    rect(L, x, y, 8, 7, fc);
    frame(x, y, 8, 7, wc);
    L[y + 6][x + 3] = L[y + 6][x + 4] = fc;
    L[y][x + 2] = L[y][x + 3] = 'w';
    L[y + 3][x + 7] = 'w';
    labels.push([name, x + 4, y + 8.3]);
  });
  figs.push([7, 10.5]); // 站在門口
  rect(L, 48, 4, 12, 1, 'W');
  labels.push(['城牆 W', 54, 6]);
  rect(L, 48, 8, 12, 1, '#');
  labels.push(['外牆 #', 54, 10]);
  labels.push(['窗戶 w（建築牆上）', 63, 2]);

  // 2. 矮掩體：外觀依最近的地區
  rect(L, 3, 14, 6, 1, 'c'); rect(L, 8, 15, 1, 2, 'c');       // L 形，看轉角怎麼接
  districts.push({ name: '舊兵營', x: 5, y: 14, hidden: true });
  labels.push(['沙包牆', 5.5, 18.3]);
  rect(L, 13, 15, 6, 1, 'c');
  districts.push({ name: '北門市集', x: 15, y: 15, hidden: true });
  labels.push(['木製路障', 16, 18.3]);
  rect(L, 23, 15, 6, 1, 'c');
  districts.push({ name: '修道院廢墟', x: 25, y: 15, hidden: true });
  labels.push(['矮石牆', 26, 18.3]);
  rect(L, 32, 13, 28, 5, ',');
  for (const x of [33, 42, 51]) { rect(L, x, 15, 6, 1, 'c'); districts.push({ name: '西郊田園', x: x + 2, y: 15, hidden: true }); }
  labels.push(['田園：石牆或乾草堆（隨機）', 45.5, 18.3]);
  figs.push([5.5, 16.5], [16, 16.5]); // 躲在掩體後

  // 3. 地面
  ['.', ':', ';', ',', '_', 'a', 'd', 'b', 'r', '%'].forEach((ch, k) => {
    const x = 3 + k * 6;
    rect(L, x, 21, 5, 4, ch);
    labels.push([`${FLOOR_NAMES[ch]} ${ch}`, x + 2.5, 26]);
  });

  // 4. 高低差與階梯
  rect(Hm, 3, 30, 8, 6, '01');
  Hm[36][6] = Hm[36][7] = '^';
  labels.push(['差 1 層：直梯', 7, 39]);
  labels.push(['（也可直接翻越）', 7, 40]);
  rect(Hm, 14, 30, 8, 6, '02');
  Hm[36][12] = '^'; Hm[35][12] = '01'; Hm[35][13] = '>';         // L 型：直梯 → 轉角平台 → 轉 90°
  labels.push(['差 2 層：L 型', 12.5, 41.5]);
  Hm[36][18] = Hm[37][18] = '^';
  labels.push(['兩格直梯', 18.5, 39.5]);
  rect(Hm, 25, 30, 10, 8, '03');
  Hm[38][29] = Hm[39][29] = Hm[40][29] = '^';
  labels.push(['差 3 層：擋視線', 30, 42.5]);
  figs.push([16, 32], [29, 33]);

  // 河、橋、碼頭
  rect(L, 38, 31, 32, 5, '~');
  rect(L, 44, 31, 3, 5, '=');
  rect(L, 57, 31, 2, 5, 'h');
  rect(L, 52, 36, 13, 3, 'd');
  labels.push(['石橋 =', 45.5, 29.5]);
  labels.push(['木棧橋 h', 58, 29.5]);
  labels.push(['河水 ~', 65, 29.5]);
  labels.push(['碼頭 d', 58.5, 40.2]);

  // 5. 道具、箱子、撤離點
  ['fountain', 'stall', 'wagon', 'monument', 'stack', 'tree', 'banner', 'lamp', 'bollard'].forEach((kind, k) => {
    const x = 3 + k * 6, y = 46;
    props.push([kind, x, y, 0]);
    labels.push([PROP_NAMES[kind], x + 1, 50]);
  });
  rect(L, 48, 11, 12, 1, 'B');
  props.push(['awning', 49, 12, 0], ['awning', 54, 12, 0], ['lanterns', 64, 5, 0]);
  labels.push(['遮陽棚', 54, 13.6], ['燈串', 66.5, 11]);
  props.push(['stall', 57, 46, 2]);
  labels.push(['攤位（轉向）', 58, 50]);
  props.push(['wagon', 64, 46, 1]);
  props.push(['wreck', 69, 46, 0], ['brokencase', 73, 47, 0], ['fire', 76, 47, 0]);
  labels.push(['翻車、空箱、火堆', 72.5, 50]);
  props.push(['walltorch', 53, 12, 0], ['walltorch', 58, 12, 0], ['torch', 64, 43, 0], ['campfire', 67, 43, 0]);
  labels.push(['立式火把', 64, 45.4], ['營火', 68, 45.4]);
  ['logs', 'log', 'stump', 'tent', 'slabs', 'slab', 'bunk', 'table', 'rack', 'shelf', 'barrels', 'stove', 'mirror'].forEach((kind, k) => {
    const x = 3 + k * 5.5 | 0;
    props.push([kind, x, 60, 0]);
    labels.push([PROP_NAMES[kind], x + 1.5, 64]);
  });
  [['stake', 22], ['blanks', 25], ['mold', 29], ['engraver', 34], ['furnace', 38]].forEach(([kind, x]) => {
    const y = 54;
    props.push([kind, x, y, 0]);
    labels.push([PROP_NAMES[kind], x + 1.5, kind === 'furnace' ? 58.8 : 56.6]);
  });
  [['pillar', 60, 54], ['desk', 63, 54], ['throne', 68, 54], ['carpet', 63, 57]].forEach(([kind, x, y]) => {
    props.push([kind, x, y, 0]);
    labels.push([PROP_NAMES[kind], x + 1.5, y + (kind === 'carpet' ? 3.4 : 2.6)]);
  });
  [['vat', 2, 31], ['cloth', 6, 31], ['smokerack', 11, 31], ['crane', 16, 31], ['waterwheel', 21, 31], ['barge', 27, 31], ['pew', 2, 36], ['altar', 8, 36], ['notice', 14, 36], ['scale', 19, 36], ['cage', 2, 41], ['barricade', 7, 41], ['sentry', 13, 41], ['mast', 19, 41], ['cannon', 25, 41]].forEach(([kind, x, y]) => {
    props.push([kind, x, y, 0]);
    labels.push([PROP_NAMES[kind], x + 1.5, y + (kind === 'barge' ? 9.6 : 2.8)]);
  });
  Object.keys(CONTAINERS).forEach((kind, k) => {
    const x = 2 + (k % 6) * 4, y = 50 + Math.floor(k / 6) * 4;
    crates.push([x, y, kind]);
    labels.push([CONTAINERS[kind].label, x + 1, y + 2]);
  });
  // 平滑斜坡：中間高兩層的小丘，外圍一圈 / 自動內插
  rect(Hm, 44, 52, 16, 6, '/');
  rect(Hm, 48, 54, 8, 2, '02');
  labels.push(['斜坡 /（小丘）', 52, 58.4]);
  // 深淵：北岸高、南岸低，兩種橋和一座岩台
  rect(L, 1, 67, 70, 20, '%');
  rect(Hm, 1, 67, 70, 5, '06');
  rect(Hm, 1, 72, 70, 15, '02');
  for (let x = 1; x < 71; x++) for (let y = 72 + Math.round(Math.sin(x / 5)); y < 82 + Math.round(Math.sin(x / 4) + Math.sin(x / 9)); y++) L[y][x] = 'V';
  rect(L, 24, 71, 4, 12, 'h'); rect(Hm, 24, 71, 4, 12, '06');
  rect(L, 48, 75, 7, 4, '%');
  rect(L, 50, 78, 3, 6, '='); rect(Hm, 50, 78, 3, 6, '02');
  labels.push(['深淵 V', 12, 85.5], ['木棧橋 h', 26, 85.5], ['石橋 = 與岩台', 51.5, 85.5]);
  const extracts = [{ x: 30, y: 54 }];
  labels.push(['撤離點', 30.5, 57.6]);
  figs.push([36.5, 54.5]);

  const text = (g) => g.map((r) => r.join('')).join('\n');
  return assemble(text(L), heightText(Hm), {
    props, crates, districts, extracts, labels: labels.map(([t, x, z, s]) => [t, x * CELL, z * CELL, s]),
    figures: figs.map(([x, z]) => [x * CELL, z * CELL]),
  });
}

// ---------- 片段 ----------
function cutRegion() {
  if (!fullText) return;
  const L = rows(fullText.layout), Hm = rows(fullText.height);
  const W = L[0].length, H = L.length;
  const x0 = Math.max(0, Math.min(W - 1, +$('cx').value | 0)), y0 = Math.max(0, Math.min(H - 1, +$('cy').value | 0));
  const w = Math.max(4, Math.min(W - x0, +$('cw').value | 0)), h = Math.max(4, Math.min(H - y0, +$('ch').value | 0));
  $('tl').value = L.slice(y0, y0 + h).map((r) => r.slice(x0, x0 + w)).join('\n');
  $('th').value = Hm.slice(y0, y0 + h).map((r) => r.slice(x0 * 2, (x0 + w) * 2)).join('\n');
  snippetOrigin = { x0, y0, w, h };
}
let snippetOrigin = null; // 片段是從全圖哪裡截來的（用來搬物件）

function snippetMap() {
  const L = rows($('tl').value), Hm = rows($('th').value);
  if (!L.length) return null;
  const W = Math.max(...L.map((r) => r.length));
  const pad = (r, ch) => r.padEnd(W, ch);
  const layout = L.map((r) => pad(r, '.')).join('\n');
  const height = L.map((_, y) => (Hm[y] || '').padEnd(W * 2, '0')).join('\n');
  const H = L.length;
  // 截取的範圍內的物件一起搬過來（片段大小被改過就不搬）
  const o = snippetOrigin && snippetOrigin.w === W && snippetOrigin.h === H ? snippetOrigin : null;
  const inside = (kind, x, y, turn) => footprintCells(kind, x, y, turn).cells.every(([cx, cy]) => cx >= 0 && cy >= 0 && cx < W && cy < H);
  const { PROPS, CRATES, DISTRICTS } = OBJ;
  const props = o ? PROPS.map(([k, x, y, t]) => [k, x - o.x0, y - o.y0, t]).filter(([k, x, y, t]) => inside(k, x, y, t)) : [];
  const crates = o ? CRATES.map(([x, y, k]) => [x - o.x0, y - o.y0, k]).filter(([x, y, k]) => inside(k, x, y, 0)) : [];
  const ck = $('coverkind').value;
  const districts = ck === 'auto'
    ? DISTRICTS.map((d) => ({ ...d, x: d.x - (o ? o.x0 : snippetOrigin?.x0 || 0), y: d.y - (o ? o.y0 : snippetOrigin?.y0 || 0), hidden: true }))
    : [{ name: ck, x: W / 2, y: H / 2, hidden: true }];
  return assemble(layout, height, { props, crates, districts });
}

// ---------- 鏡頭 ----------
const focus = () => controls.target.clone();
function setView(target, offset) {
  const t = target.clone();
  t.y = heightAt(t.x, t.z);
  controls.target.copy(t);
  camera.position.copy(t).add(offset);
}
function camGame(target = focus()) { setView(target, new THREE.Vector3(0, CAMERA.height, CAMERA.back)); }
function camTilt(target = focus()) { setView(target, new THREE.Vector3(-9, 13, 15)); }
/** 斜看整張（小）地圖 */
function camOverview() {
  if (!map) return;
  const d = Math.max(map.W / Math.max(1, camera.aspect / 1.4), map.H * 1.2) * CELL;
  setView(new THREE.Vector3(map.W * CELL / 2, 0, map.H * CELL / 2 + d * 0.05), new THREE.Vector3(0, d * 0.82, d * 0.55));
}

// ---------- 嵌入模式的鏡頭與文字 ----------
const INTRO_TIME = 1.8, INTRO_FAR = 1.35; // 開場推近的秒數、從幾倍遠開始
const EMBED_FAR = 1.14;                   // 比一般的整張斜看再退一點，旁邊的介面才不會壓到地圖
const LIST_W = 250;                       // 左邊地圖清單的寬度（像素），文字不放在這裡
const NEAR_VIEW = 0.62;                   // 鏡頭距離小於整張斜看的幾倍，就標出次要的文字
let intro = null, overviewDist = 0;
function startIntro() {
  camOverview();
  camera.position.sub(controls.target).multiplyScalar(EMBED_FAR).add(controls.target);
  overviewDist = camera.position.distanceTo(controls.target);
  intro = { t: 0, scale: INTRO_FAR };
  camera.position.sub(controls.target).multiplyScalar(INTRO_FAR).add(controls.target);
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.25; // 四分鐘一圈
  if (LOCKED) scene.fog = new THREE.Fog(scene.background, overviewDist * 0.5, overviewDist * 1.3);
}
/** 玩家自己動鏡頭了：停下開場與自轉 */
function stopIntro() { intro = null; controls.autoRotate = false; }
if (EMBED) controls.addEventListener('start', stopIntro);
function stepIntro(dt) {
  if (!intro) return;
  intro.t = Math.min(1, intro.t + dt / INTRO_TIME);
  const scale = 1 + (INTRO_FAR - 1) * (1 - intro.t) ** 3;
  camera.position.sub(controls.target).multiplyScalar(scale / intro.scale).add(controls.target);
  intro.scale = scale;
  if (intro.t === 1) intro = null;
}
const labelAt = new THREE.Vector3();
/** 決定哪些字要出現：依重要性排進畫面，太遠的次要文字和被擋到的淡出 */
function stepLabels(dt) {
  const near = camera.position.distanceTo(controls.target) < overviewDist * NEAR_VIEW;
  const unit = 0.5 / Math.tan((camera.fov * Math.PI) / 360); // 字的大小 → 佔畫面高度的比例
  const placed = [];
  const left = LIST_W / view.clientHeight - camera.aspect / 2;
  camera.updateMatrixWorld();
  for (const s of embedLabels) {
    labelAt.copy(s.position).project(camera);
    const x = labelAt.x * camera.aspect / 2, y = labelAt.y / 2; // 以畫面高度為 1
    const w = s.scale.x * unit / 2, h = s.scale.y * unit / 2;
    const show = !LOCKED && labelAt.z < 1 && (near || s.userData.rank < 2) && x - w > left
      && !placed.some((p) => Math.abs(p.x - x) < p.w + w && Math.abs(p.y - y) < (p.h + h) * 0.7);
    if (show) placed.push({ x, y, w, h });
    const m = s.material;
    m.opacity = Math.max(0, Math.min(1, (s.userData.seen ? m.opacity : 0) + (show ? dt : -dt) * 4));
    s.userData.seen = true;
    s.visible = m.opacity > 0;
  }
}
function camTop() {
  if (!map) return;
  const half = Math.tan((CAMERA.fov * Math.PI) / 360);
  const h = (Math.max(map.H, map.W / camera.aspect) * CELL * 0.55) / half;
  setView(new THREE.Vector3(map.W * CELL / 2, 0, map.H * CELL / 2), new THREE.Vector3(0, h, 0.01));
}

// 比例人偶：站在畫面中心
const dummy = figure(0, 0);
scene.add(dummy);

// 雙擊地面：鏡頭移過去
const ray = new THREE.Raycaster();
const mouse = { x: 0, y: 0, moved: false, inside: false };
function groundHit(cx, cy) {
  const ground = root.getObjectByName('ground');
  if (!ground) return null;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), camera);
  const hit = ray.intersectObject(ground, true)[0];
  return hit ? hit.point : null;
}
renderer.domElement.addEventListener('dblclick', (e) => {
  if (LOCKED) return;
  const p = groundHit(e.clientX, e.clientY);
  if (!p) return;
  const off = camera.position.clone().sub(controls.target);
  setView(p, off);
});
renderer.domElement.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = true; mouse.inside = true; });
renderer.domElement.addEventListener('pointerleave', () => { mouse.inside = false; mouse.moved = true; });

// WASD 平移
const keys = new Set();
addEventListener('keydown', (e) => {
  const typing = /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName);
  if (e.ctrlKey && e.key === 'Enter' && ui.mode === 'snippet') { e.preventDefault(); rebuild(); return; }
  if (typing) return;
  if (EMBED && e.code === 'Escape') { parent.postMessage({ type: 'map-escape' }, location.origin); return; }
  if (LOCKED) return;
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// ---------- 格子資訊 ----------
let cellInfo = '';
function describeCell(p) {
  if (!map || !p) return '';
  const x = Math.floor(p.x / CELL), y = Math.floor(p.z / CELL);
  if (x < 0 || y < 0 || x >= map.W || y >= map.H) return '';
  const i = y * map.W + x;
  const parts = [`(${x}, ${y})`];
  if (map.wallType[i]) parts.push(map.wallType[i] === WALL_TYPE.window ? `窗戶（${WALL_STYLE_NAMES[map.wallStyle[i]]}）` : WALL_STYLE_NAMES[map.wallStyle[i]]);
  else parts.push(TERRAIN_NAMES[map.floor[i]] + (map.bridge[i] ? '（橋）' : ''));
  if (map.ramp[i]) parts.push(`階梯 ${STAIR_GLYPH[map.rampDir[i]]} ${+map.level[i].toFixed(2)}→${+map.top[i].toFixed(2)} 層`);
  else if (map.slope[i]) parts.push(`斜坡 ${+map.level[i].toFixed(1)}～${+map.top[i].toFixed(1)} 層`);
  else parts.push(`第 ${map.level[i]} 層`);
  if (map.solid[i] && !map.wallType[i] && !isVoidFloor(map.floor[i])) parts.push(map.opaque[i] ? '物件（擋視線）' : map.shotBlock?.[i] ? '物件（擋子彈、不擋視線）' : '物件（掩體）');
  if (ui.mode === 'full' && map.districts.length) {
    let best = null, bd = Infinity;
    for (const d of map.districts) { const dd = (d.x - x) ** 2 + (d.y - y) ** 2; if (dd < bd) { bd = dd; best = d; } }
    if (best) parts.push(best.name);
  }
  return parts.join(' · ');
}

// ---------- UI ----------
function buttons(el, entries, onClick, isOn) {
  el.innerHTML = entries.map(([k, v]) => `<button data-k="${k}">${v}</button>`).join('');
  const refresh = () => el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', isOn(b.dataset.k)));
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    onClick(b.dataset.k);
    refresh();
  });
  refresh();
  return refresh;
}
buttons($('modes'), Object.entries(MODES), (k) => {
  ui.mode = k;
  document.body.dataset.mode = k;
  rebuild(true);
}, (k) => k === ui.mode);
function districtButtons() {
  const el = $('districts');
  el.replaceWith(el.cloneNode(false)); // 換地圖時清掉舊的點擊事件
  buttons($('districts'), OBJ.DISTRICTS.map((d, k) => [k, d.name]), (k) => {
    const d = OBJ.DISTRICTS[k];
    camGame(new THREE.Vector3((d.x + 0.5) * CELL, 0, (d.y + 0.5) * CELL));
  }, () => false);
}
function mapOptions() {
  $('mapsel').replaceChildren(...mapData.MAPS.map((m) => new Option(m.name, m.id, false, m.id === ui.map)));
}
/** 同步更新地圖資料與側欄。重新截取時才會覆寫片段文字。 */
function refreshMap(recenter, recut, text) {
  ui.map = mapData.mapInfo(ui.map).id;
  fullText = text ?? mapData.mapTexts(ui.map);
  OBJ = mapData.mapObjects(ui.map);
  mapOptions();
  districtButtons();
  if (recut) cutRegion();
  if (recenter || ui.mode === 'full') rebuild(recenter);
}
$('mapsel').onchange = (e) => {
  ui.map = e.target.value;
  history.replaceState(null, '', `?map=${ui.map}&mode=${ui.mode}`);
  refreshMap(true, ui.mode === 'snippet');
};

for (const key of ['markers', 'names', 'crates', 'dummy', 'grid', 'fog', 'shadow']) {
  $(key).checked = ui[key];
  $(key).onchange = (e) => { ui[key] = e.target.checked; applyToggles(); };
}
$('cam-game').onclick = () => camGame();
$('cam-tilt').onclick = () => camTilt();
$('cam-top').onclick = () => camTop();
$('cam-all').onclick = () => camOverview();
$('reload').onclick = async () => {
  const id = ui.map, previous = fullText;
  try {
    const read = async (file) => {
      const response = await fetch(`/src/data/maps/${id}/${file}`, { cache: 'no-store' });
      if (!response.ok) throw new Error(`讀取 ${file} 失敗`);
      return response.text();
    };
    const [layout, height] = await Promise.all([read('layout.txt'), read('height.txt')]);
    if (ui.map === id && fullText === previous) refreshMap(false, true, { layout, height });
  } catch (err) {
    if (ui.map === id && fullText === previous) $('errors').textContent = err.message;
  }
};
$('cut').onclick = () => { cutRegion(); rebuild(true); };
$('apply').onclick = () => rebuild();
$('coverkind').onchange = () => rebuild();

/** 依模式重建地圖。recenter：把鏡頭擺到合適的位置 */
let announce = false; // 下一幀畫完要通知遊戲
function rebuild(recenter = false) {
  if (!EMBED) $('loading').style.display = 'flex'; // 嵌入模式由遊戲淡入，不顯示載入字樣
  setTimeout(() => {
    try {
      let m;
      if (ui.mode === 'full') {
        m = assemble(fullText.layout, fullText.height, {
          props: OBJ.PROPS, crates: OBJ.CRATES, doors: OBJ.DOORS, districts: OBJ.DISTRICTS,
          playerSpawns: OBJ.PLAYER_SPAWNS, extracts: OBJ.EXTRACTS, enemySpawns: OBJ.ENEMY_SPAWNS, bossSites: OBJ.BOSS_SPAWNS,
          platforms: OBJ.PLATFORMS, floorLinks: OBJ.FLOOR_LINKS,
          outside: mapData.mapInfo(ui.map).outside,
        });
      } else if (ui.mode === 'parts') m = partsBoard();
      else m = snippetMap();
      if (m) {
        show(m);
        if (recenter) {
          const at = /^(\d+),(\d+)$/.exec(QUERY.get('at') || '');
          if (at && ui.mode === 'full') {
            const p = new THREE.Vector3((+at[1] + 0.5) * CELL, 0, (+at[2] + 0.5) * CELL);
            if (QUERY.get('view') === 'tilt') camTilt(p); else camGame(p);
          } else if (ui.mode === 'full') { if (EMBED) startIntro(); else camTop(); }
          else camOverview();
        }
      }
    } catch (err) {
      $('errors').innerHTML = `<div>${String(err.message || err).replace(/</g, '&lt;')}</div>`;
      console.error(err);
    }
    $('loading').style.display = 'none';
    announce = EMBED;
  }, 20);
}

// ---------- 主迴圈 ----------
function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  if (EMBED) camera.setViewOffset(w, h, -w * 0.05, h * 0.03, w, h); // 左邊和下面有介面，地圖往右上讓開
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

let last = performance.now(), time = 0;
const pan = new THREE.Vector3(), fwd = new THREE.Vector3(), right = new THREE.Vector3();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  time += dt;

  // WASD：沿鏡頭水平方向平移，速度跟距離成正比
  pan.set(0, 0, 0);
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
  fwd.normalize();
  right.set(-fwd.z, 0, fwd.x);
  if (keys.has('KeyW') || keys.has('ArrowUp')) pan.add(fwd);
  if (keys.has('KeyS') || keys.has('ArrowDown')) pan.sub(fwd);
  if (keys.has('KeyD') || keys.has('ArrowRight')) pan.add(right);
  if (keys.has('KeyA') || keys.has('ArrowLeft')) pan.sub(right);
  if (pan.lengthSq()) {
    if (EMBED) stopIntro();
    const dist = camera.position.distanceTo(controls.target);
    const speed = dist * 0.9 * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 3 : 1);
    pan.normalize().multiplyScalar(speed * dt);
    controls.target.add(pan);
    camera.position.add(pan);
  }
  // 鏡頭焦點跟著地面高度
  const gy = heightAt(controls.target.x, controls.target.z);
  const dy = gy - controls.target.y;
  if (Math.abs(dy) > 1e-3) {
    const k = Math.min(1, dt * 8) * dy;
    controls.target.y += k;
    camera.position.y += k;
  }
  if (EMBED) stepIntro(dt);
  controls.update(dt); // 給 dt，自轉速度才不會跟著幀率變
  if (EMBED) stepLabels(dt);

  const t = controls.target;
  if (!EMBED) {
    sun.position.copy(t).add(SUN_OFFSET);
    sun.target.position.copy(t);
    sun.target.updateMatrixWorld();
  }

  if (riverTime) riverTime.value = time;
  const st = { time, moving: 0, aimK: 0 };
  dummy.position.set(t.x, heightAt(t.x, t.z), t.z);
  for (const f of [dummy, ...figures]) { poseChibi(f, st); poseChibiFeet(f, dt, 0, 0, 0); }

  if (mouse.moved && !EMBED) {
    mouse.moved = false;
    cellInfo = mouse.inside ? describeCell(groundHit(mouse.x, mouse.y)) : '';
  }
  const center = EMBED ? '' : describeCell(t);
  if (!EMBED) $('hint').textContent = `${MODES[ui.mode]}${map ? ` ${map.W}×${map.H}` : ''} · 中心 ${center || '—'}${cellInfo ? `　｜　游標 ${cellInfo}` : ''}`;

  renderer.render(scene, camera);
  if (announce) { announce = false; parent.postMessage({ type: 'map-ready', map: ui.map }, location.origin); }
  requestAnimationFrame(frame);
}

document.body.dataset.mode = ui.mode;
resize();
refreshMap(true, true);
if (import.meta.hot) {
  // 重建整張地圖要一秒以上：連續存檔合併成一次，別張地圖的改動不重建，分頁在背景時等切回來再更新
  const content = (text, objects, outside) => JSON.stringify([text.layout, text.height, objects, outside]);
  let latest = null, timer = 0;
  const applyUpdate = () => {
    if (!latest || document.hidden) return;
    const next = latest, id = next.mapInfo(ui.map).id;
    const before = content(fullText, OBJ, mapData.mapInfo(ui.map).outside);
    latest = null;
    mapData = next;
    if (id === ui.map && content(next.mapTexts(id), next.mapObjects(id), next.mapInfo(id).outside) === before) mapOptions();
    else refreshMap(false, false);
  };
  const schedule = () => { clearTimeout(timer); timer = setTimeout(applyUpdate, 300); };
  window.addEventListener('map-data-update', (e) => {
    e.preventDefault();
    latest = e.detail;
    schedule();
  });
  document.addEventListener('visibilitychange', schedule);
}
requestAnimationFrame(frame);
window.__mapPreview = { ui, get map() { return map; }, rebuild, camGame, camTop, camera, controls, scene };
