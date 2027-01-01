// 有貼圖的道具：篷布馬車、貨堆、原木堆、倒木、樹樁、帳篷、石材、室內家具。造型刻意簡單，跟其他道具一致。
// 每種道具合併成一個幾何、共用一張貼圖，全地圖同一種只用一個 InstancedMesh。
// 佔地在 data/footprints.js，模型以範圍中心為原點。馬車的 +z 是車尾，帳篷的 +z 是門口。
// 原木類和單塊石材高約 0.8 公尺，和矮掩體一樣高；石材堆約 2.4 公尺，擋視線。
import * as THREE from 'three';
import { RACK_WALL } from '../data/hideout.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { eventMark } from '../ui/eventMarks.js';
import { TROOP_COLORS } from './troopBadge.js';

const SIZE = 512;
// 貼圖分區（像素：x, y, 寬, 高）
const AREA = {
  planks: [0, 0, 64, 64],  // 車斗：三片橫向木板
  beam: [64, 0, 32, 32],   // 深色木料：車架、車輪
  hole: [96, 0, 32, 32],   // 車篷開口
  cloth: [0, 64, 128, 64], // 車篷：左右＝車頭到車尾
  crate: [128, 0, 64, 64], // 木箱一面：外框加三片木板
  barrel: [192, 0, 64, 64], // 木桶側面：直木板加兩道鐵箍
  canvas: [128, 64, 64, 64], // 帳篷布
  bark: [0, 128, 64, 64],  // 樹皮：沿著樹幹的深色溝紋
  rings: [64, 128, 64, 64], // 鋸面：樹皮圈與年輪
  iron: [128, 128, 64, 64], // 鐵件
  goods: [192, 128, 64, 64], // 貨架正面：兩層書冊與瓶罐
  linen: [32, 192, 32, 32], // 床單
  crimson: [64, 192, 32, 32], // 腥紅符文（自發光）
  steel: [96, 192, 32, 32], // 還沒刻印的空白刀身
  molten: [128, 192, 32, 32], // 鐵水（自發光）
  stain: [160, 192, 32, 32], // 地上的舊血跡
  rug: [192, 192, 32, 32], // 深藍織毯與椅面
  gold: [224, 192, 32, 32], // 金色滾邊
  stone: [192, 64, 64, 64], // 切好的石材：淺色石面、磨鈍的邊、上緣的鑿孔
  glass: [0, 224, 32, 32], // 鏡面：淺藍底加兩道斜的反光
  masonry: [0, 256, 128, 160], // 爐灶的砌石：交錯的石塊與灰縫，每公尺 64 像素（見 masonry()）
  soot: [128, 256, 32, 64], // 爐膛內壁：越往上燻得越黑
  coals: [160, 256, 32, 32], // 炭火（自發光）
  flame: [192, 256, 32, 64], // 火焰：根部亮黃、尖端橘紅（自發光）
  melt: [224, 256, 32, 32], // 熔爐裡的鐵水：橘黃液面浮著暗色的渣（自發光）
  drum: [256, 0, 64, 64], // 圓柱石段：上下各一道接縫
  awningTeal: [320, 0, 64, 64], // 攤位棚布：青綠與赭黃直條
  awningRed: [384, 0, 64, 64],
  water: [448, 0, 64, 64], // 池水：幾圈淡淡的水紋
  flag: [384, 64, 64, 96], // 紅旗：赭黃滾邊與菱形徽記
  quilt: [448, 64, 64, 64], // 毛毯：橄欖綠底加淺色橫條
  meat: [448, 128, 32, 32], // 燻肉
  fruit: [480, 128, 32, 32], // 攤位上的蔬果
};
const BAYS = 3; // 車篷分幾段（段與段之間是篷架）

let shared = null;
/** 這些道具共用的貼圖材質 */
function propMaterial() {
  return (shared ||= new THREE.MeshStandardMaterial({
    map: propTexture(), roughness: 0.92, flatShading: true, emissive: 0xffffff, emissiveMap: glowTexture(), emissiveIntensity: 0.85,
  }));
}

/** 自發光貼圖：只有腥紅符文、鐵水與各種爐火會亮，其餘全黑 */
function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, SIZE, SIZE);
  for (const [name, color] of [['crimson', '#e0162c'], ['molten', '#e8702a']]) {
    c.fillStyle = color;
    c.fillRect(...AREA[name]);
  }
  paintFire(c);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 炭火與火焰，顏色貼圖和自發光貼圖畫同樣的圖 */
function paintFire(c) {
  const [x, y, w, h] = AREA.coals, [fx, fy, fw, fh] = AREA.flame;
  c.fillStyle = '#7a2412';
  c.fillRect(x, y, w, h);
  for (const [cx, cy, r, color] of [ // 大小不一的炭塊
    [7, 7, 6, '#c94f1e'], [20, 6, 5, '#e8702a'], [28, 14, 4, '#b8401a'], [13, 17, 6, '#ee8a34'], [24, 23, 6, '#d25a22'], [6, 26, 5, '#e8702a'], [16, 28, 3.5, '#b8401a'],
  ]) {
    c.fillStyle = color;
    c.beginPath(); c.arc(x + cx, y + cy, r, 0, Math.PI * 2, false); c.fill();
  }
  const [mx, my, mw, mh] = AREA.melt;
  c.fillStyle = '#ef8a35';
  c.fillRect(mx, my, mw, mh);
  c.fillStyle = '#f2993f';
  c.fillRect(mx + 5, my + 5, 22, 22);
  c.fillStyle = '#c25a22';
  for (const [x1, y1, w1, h1] of [[4, 7, 9, 3], [17, 12, 10, 3], [8, 20, 8, 3], [20, 24, 7, 2]]) c.fillRect(mx + x1, my + y1, w1, h1);
  const heat = c.createLinearGradient(0, fy, 0, fy + fh);
  for (const [at, color] of [[0, '#d9481c'], [0.45, '#f0802c'], [1, '#ffd070']]) heat.addColorStop(at, color);
  c.fillStyle = heat;
  c.fillRect(fx, fy, fw, fh);
}

/** 砌石：每層高 20 像素，石塊寬窄交錯，明暗差距小；上緣一道淺邊表示受光 */
function paintMasonry(c) {
  const [x0, y0, w, h] = AREA.masonry, tones = ['#7f786d', '#867e72', '#7a736a', '#837a6d', '#7c766d'];
  const widths = [[46, 34, 48], [28, 52, 48], [52, 44, 32], [36, 40, 52]];
  c.fillStyle = '#676057';
  c.fillRect(x0, y0, w, h);
  for (let row = 0; row < h / 20; row++) {
    let x = 0;
    widths[row % 4].forEach((width, k) => {
      const left = x0 + x + 1, top = y0 + row * 20 + 1;
      c.fillStyle = tones[(row * 2 + k * 3) % tones.length];
      c.fillRect(left, top, width - 2, 18);
      c.fillStyle = 'rgba(255,240,215,.13)';
      c.fillRect(left, top, width - 2, 3);
      x += width;
    });
  }
}

/** 棚布、旗幟、毛毯，以及石柱、池水與食物 */
function paintCloths(c) {
  const at = (name, color, x, y, w, h) => { c.fillStyle = color; c.fillRect(AREA[name][0] + x, AREA[name][1] + y, w, h); };
  const diamond = (name, color, x, y, rx, ry) => {
    const [x0, y0] = AREA[name];
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x0 + x, y0 + y - ry); c.lineTo(x0 + x + rx, y0 + y); c.lineTo(x0 + x, y0 + y + ry); c.lineTo(x0 + x - rx, y0 + y);
    c.fill();
  };
  at('drum', '#7b756b', 0, 0, 64, 64);
  for (let k = 0; k < 8; k++) at('drum', k % 2 ? '#817b70' : '#777167', k * 8, 0, 8, 64);
  at('drum', 'rgba(255,240,215,.16)', 0, 3, 64, 4);
  for (const y of [0, 61]) at('drum', '#5d574f', 0, y, 64, 3);
  for (const [name, color, dark] of [['awningTeal', '#427371', '#386462'], ['awningRed', '#8c5348', '#7a473e']]) {
    at(name, color, 0, 0, 64, 64);
    for (let k = 0; k < 3; k++) { at(name, '#b99a63', 9 + k * 19, 0, 9, 64); at(name, dark, 18 + k * 19, 0, 2, 64); }
    at(name, 'rgba(0,0,0,.18)', 0, 58, 64, 6);
  }
  at('water', '#477681', 0, 0, 64, 64);
  for (const [radius, alpha] of [[25, 0.12], [16, 0.16], [8, 0.2]]) {
    c.strokeStyle = `rgba(200,232,236,${alpha})`;
    c.lineWidth = 2.5;
    c.beginPath(); c.arc(AREA.water[0] + 32, AREA.water[1] + 32, radius, 0, Math.PI * 2); c.stroke();
  }
  at('flag', '#8c4a40', 0, 0, 64, 96);
  for (const x of [0, 59]) at('flag', '#b58a50', x, 0, 5, 96);
  at('flag', '#b58a50', 0, 0, 64, 5);
  diamond('flag', '#c49a5c', 32, 40, 17, 24);
  diamond('flag', '#8c4a40', 32, 40, 9, 13);
  at('quilt', '#747050', 0, 0, 64, 64);
  at('quilt', '#a59b7c', 0, 0, 64, 9); // 翻摺的被頭
  for (const y of [22, 44]) { at('quilt', '#8d8765', 0, y, 64, 7); at('quilt', '#666245', 0, y + 7, 64, 2); }
  at('meat', '#7d4433', 0, 0, 32, 32);
  at('meat', '#93583f', 6, 4, 8, 22);
  at('fruit', '#4b3526', 0, 0, 32, 32);
  for (let k = 0; k < 9; k++) {
    c.fillStyle = ['#a8503a', '#b98a3e', '#6f7f45'][(k + (k / 3 | 0)) % 3];
    c.beginPath(); c.arc(AREA.fruit[0] + 6 + (k % 3) * 10, AREA.fruit[1] + 6 + (k / 3 | 0) * 10, 4.6, 0, Math.PI * 2); c.fill();
  }
}

function propTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d');
  const fill = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  ['#8d6446', '#7f583c', '#956b4b'].forEach((color, r) => {
    fill(color, 0, r * 21.4, 64, 21.4);
    // 木紋：幾道低對比的長紋，上緣一道受光的淺邊
    fill('rgba(255,225,185,.10)', 0, r * 21.4, 64, 2);
    for (const [x, y, w] of [[0, 6, 26], [34, 8, 30], [12, 13, 34], [52, 15, 12]]) fill('rgba(60,34,20,.13)', (x + r * 19) % 64, r * 21.4 + y, Math.min(w, 64 - ((x + r * 19) % 64)), 1.5);
    fill('#4c3324', 0, (r + 1) * 21.4 - 2, 64, 2);
  });
  fill('#5f412e', 64, 0, 32, 32);
  fill('#33281f', 96, 0, 32, 32);
  fill('#cbb992', 0, 64, 128, 64);
  for (let k = 0; k <= BAYS; k++) fill('#ab9670', 2 + (k * 124) / BAYS - 3, 64, 6, 64); // 篷架
  ['#94785a', '#86694d', '#9c8061'].forEach((color, r) => {
    fill(color, 128, r * 21.4, 64, 21.4);
    fill('#5a3d28', 128, (r + 1) * 21.4 - 2, 64, 2);
  });
  for (const [x, y, w, h] of [[0, 0, 64, 9], [0, 55, 64, 9], [0, 0, 9, 64], [55, 0, 9, 64]]) fill('#654a36', 128 + x, y, w, h);
  for (let k = 0; k < 8; k++) {
    fill(k % 2 ? '#7d5538' : '#8a6041', 192 + k * 8, 0, 8, 64);
    fill('#4c3324', 192 + k * 8, 0, 1, 64);
  }
  for (const y of [10, 46]) fill('#4d4c4c', 192, y, 64, 8);
  fill('#7c7657', 128, 64, 64, 64);
  for (const y of [0, 58]) fill('#5f5a43', 128, 64 + y, 64, 6);
  for (let k = 0; k < 8; k++) fill(['#5a4636', '#664f3c', '#523f31', '#604a39'][k % 4], 0, 128 + k * 8, 64, 8);
  fill('#4c3a2d', 64, 128, 64, 64);
  [['#c19a68', 27], ['#a57f53', 19], ['#c19a68', 16], ['#a57f53', 9], ['#c19a68', 6]].forEach(([color, r]) => {
    c.fillStyle = color;
    c.beginPath();
    c.arc(96, 160, r, 0, Math.PI * 2);
    c.fill();
  });
  fill('#625d55', 192, 64, 64, 64);
  fill('#7d776d', 195, 67, 58, 58);
  fill('#847e73', 195, 67, 58, 26);
  for (let k = 0; k < 3; k++) fill('#6a645b', 206 + k * 17, 67, 3, 9);
  fill('#4a4d50', 128, 128, 64, 64);
  fill('#3a2c21', 192, 128, 64, 64);
  ['#7a4438', '#4f6352', '#8a7547', '#4c5a70', '#75604a', '#6b3f3a', '#5f6b4a', '#87795c'].forEach((color, k) => {
    fill(color, 196 + k * 7, 134 + (k % 3) * 2, 5, 24 - (k % 3) * 2);
    fill(color, 196 + ((k * 3) % 8) * 7, 166 + (k % 2) * 4, 5, 22 - (k % 2) * 4);
  });
  fill('#a39a86', 32, 192, 32, 32);
  fill('#c21a2e', 64, 192, 32, 32);
  fill('#a9b0b4', 96, 192, 32, 32);
  fill('#ef8a35', 128, 192, 32, 32);
  fill('#43302b', 160, 192, 32, 32);
  fill('#2f3f5c', 192, 192, 32, 32);
  fill('#b08a45', 224, 192, 32, 32);
  fill('#8fb0bd', 0, 224, 32, 32);
  c.fillStyle = '#d3e6ea';
  for (const [x, w] of [[6, 7], [17, 3]]) {
    c.beginPath();
    c.moveTo(x + 9, 224); c.lineTo(x + 9 + w, 224); c.lineTo(x + w, 256); c.lineTo(x, 256);
    c.fill();
  }
  paintMasonry(c);
  paintFire(c);
  paintCloths(c);
  const soot = c.createLinearGradient(0, 256, 0, 320);
  soot.addColorStop(0, '#1d1916');
  soot.addColorStop(1, '#4d3a2e');
  c.fillStyle = soot;
  c.fillRect(...AREA.soot);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** 把 0～1 的 UV 縮進貼圖分區（四邊留 2 像素避免滲色） */
function mapTo(geometry, name) {
  const [x, y, w, h] = AREA[name], uv = geometry.attributes.uv;
  for (let k = 0; k < uv.count; k++) {
    uv.setXY(k, (x + 2 + uv.getX(k) * (w - 4)) / SIZE, 1 - (y + 2 + (1 - uv.getY(k)) * (h - 4)) / SIZE);
  }
  return geometry;
}

const box = (name, [w, h, d], [x, y, z], pitch = 0) =>
  mapTo(new THREE.BoxGeometry(w, h, d).rotateX(pitch).translate(x, y, z), name);

function wheel(radius, x, z) {
  const parts = [new THREE.TorusGeometry(radius - 0.05, 0.05, 4, 12)];
  for (let k = 0; k < 3; k++) parts.push(new THREE.BoxGeometry(radius * 1.8, 0.06, 0.05).rotateZ((k * Math.PI) / 3));
  parts.push(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 6).rotateX(Math.PI / 2));
  return parts.map((g) => mapTo(g.rotateY(Math.PI / 2).translate(x, radius, z), 'beam'));
}

/** 車篷：半圓拱，兩端用布封起來，中間留深色開口 */
function cover() {
  const arch = (radius, length) => new THREE.CylinderGeometry(radius, radius, length, 10, 1, false, -Math.PI / 2, Math.PI)
    .rotateX(-Math.PI / 2).scale(1, 1.35, 1).translate(0, 0.98, 0.14);
  const cloth = arch(0.6, 1.4), uv = cloth.attributes.uv;
  const sideCount = 22; // 弧面的頂點（11 × 2）；其餘是兩端封口
  for (let k = 0; k < uv.count; k++) {
    if (k < sideCount) uv.setXY(k, uv.getY(k), uv.getX(k));
    else uv.setXY(k, 0.17, 0.5); // 封口用素色布
  }
  return [mapTo(cloth, 'cloth'), mapTo(arch(0.4, 1.42), 'hole')];
}

const WAGON_WHEEL = { radius: 0.4, x: 0.74, z: 0.5 };

function wagonGeometry(wheels = true) {
  const parts = [
    ...cover(),
    box('planks', [1.14, 0.42, 1.76], [0, 0.78, 0]),
    box('beam', [1.24, 0.07, 1.86], [0, 0.98, 0]),
    box('beam', [1.44, 0.1, 0.1], [0, 0.4, -0.5]),
    box('beam', [1.44, 0.1, 0.1], [0, 0.4, 0.5]),
    box('beam', [0.5, 0.2, 1.3], [0, 0.5, 0]),
  ];
  for (const s of [-1, 1]) {
    parts.push(box('beam', [0.08, 0.08, 0.62], [s * 0.26, 0.33, -1.02], -0.85)); // 車轅
    if (wheels) for (const z of [-1, 1]) parts.push(...wheel(WAGON_WHEEL.radius, s * WAGON_WHEEL.x, z * WAGON_WHEEL.z));
  }
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** 翻倒的馬車：整台側躺，一個輪子掉在旁邊，貨板散落 */
function wreckGeometry() {
  const body = wagonGeometry().rotateZ(Math.PI / 2 + 0.12);
  body.computeBoundingBox();
  const { min, max } = body.boundingBox;
  body.translate(-(min.x + max.x) / 2 + 0.1, -min.y - 0.06, 0);
  const plank = (length, [x, y, z], yaw, pitch = 0) =>
    mapTo(new THREE.BoxGeometry(length, 0.06, 0.2).rotateZ(pitch).rotateY(yaw).translate(x, y, z), 'planks');
  const parts = [
    body,
    ...wheel(0.4, 0, 0).map((g) => g.translate(0, -0.4, 0).rotateZ(Math.PI / 2 - 0.12).translate(0.72, 0.1, 0.98)),
    plank(0.9, [-0.75, 0.04, 0.85], 0.5),
    plank(0.7, [-0.9, 0.05, -0.7], -0.9),
    plank(0.8, [0.75, 0.2, -0.85], 0.3, 0.35),
  ];
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** 破掉的空箱：鐵框大木箱，正面破開、箱蓋掀落在一旁，看得到裡面是空的 */
function brokencaseGeometry() {
  const wall = (size, at) => mapTo(new THREE.BoxGeometry(...size).translate(...at), 'crate');
  const parts = [
    box('hole', [1.56, 0.06, 0.8], [0, 0.05, 0]),
    wall([1.7, 0.72, 0.08], [0, 0.36, -0.42]),
    wall([0.08, 0.72, 0.84], [-0.81, 0.36, 0]),
    wall([0.08, 0.5, 0.84], [0.81, 0.25, 0]),
    wall([0.5, 0.42, 0.08], [-0.6, 0.21, 0.42]),
    wall([0.3, 0.2, 0.08], [0.7, 0.1, 0.42]),
    ...[-0.83, 0.83].map((x) => box('iron', [0.07, 0.07, 0.96], [x, 0.04, 0])),
    box('iron', [0.09, 0.78, 0.1], [-0.83, 0.39, -0.43]),
    box('iron', [0.09, 0.78, 0.1], [0.83, 0.39, -0.43]),
    mapTo(new THREE.BoxGeometry(1.5, 0.07, 0.8).rotateX(0.5).rotateY(0.35).translate(0.15, 0.2, 0.86), 'crate'), // 掀落的箱蓋
  ];
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** 渡船：平底木船，船頭在 +z。原點在水線 */
function boatGeometry() {
  const parts = [
    box('planks', [1.5, 0.12, 3.6], [0, 0.02, 0]),
    box('beam', [0.12, 0.5, 3.6], [-0.78, 0.2, 0]),
    box('beam', [0.12, 0.5, 3.6], [0.78, 0.2, 0]),
    box('beam', [1.6, 0.5, 0.12], [0, 0.2, -1.8]),
    box('planks', [1.56, 0.12, 0.9], [0, 0.26, 2.1], -0.55),
    box('planks', [1.44, 0.08, 0.34], [0, 0.32, -0.9]),
    box('planks', [1.44, 0.08, 0.34], [0, 0.32, 0.7]),
  ];
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** 演出用的碎石：表面不平，大小約 1 公尺（wallBlast.js 逐塊縮放） */
export const stoneChunk = () => mapTo(new THREE.DodecahedronGeometry(0.62, 0), 'stone');
export const stoneMaterial = () => propMaterial();

/** 貨堆：兩個木箱疊放，旁邊一個小箱、一個矮箱、一個木桶 */
function stackGeometry() {
  const crate = (size, height, [x, y, z], yaw) =>
    mapTo(new THREE.BoxGeometry(size, height, size).rotateY(yaw).translate(x, y + height / 2, z), 'crate');
  const parts = [
    crate(0.98, 0.72, [-0.42, 0, -0.4], 0),
    crate(0.64, 0.5, [-0.46, 0.72, -0.42], 0.3),
    crate(0.7, 0.54, [0.5, 0, 0.5], -0.12),
    crate(0.72, 0.34, [-0.44, 0, 0.54], 0.1),
  ];
  // 木桶：上下收、中間鼓
  const profile = [[0.29, 0], [0.36, 0.26], [0.36, 0.6], [0.29, 0.86]].map(([r, y]) => new THREE.Vector2(r, y));
  parts.push(mapTo(new THREE.LatheGeometry(profile, 10).translate(0.54, 0, -0.44), 'barrel'));
  parts.push(mapTo(new THREE.CircleGeometry(0.29, 10).rotateX(-Math.PI / 2).rotateY(Math.PI / 10).translate(0.54, 0.86, -0.44), 'planks'));
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** 一段圓木：直立做好再轉成沿 x 軸，兩端是鋸面 */
function trunk(radius, length, sides = 9) {
  const side = new THREE.CylinderGeometry(radius, radius, length, sides, 1, true);
  const uv = side.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k), uv.getX(k)); // 溝紋沿著樹幹
  const end = (s) => new THREE.CircleGeometry(radius, sides).rotateX(-s * Math.PI / 2).rotateY(s * Math.PI / 2).translate(0, s * length / 2, 0);
  return [mapTo(side, 'bark'), mapTo(end(1), 'rings'), mapTo(end(-1), 'rings')];
}

function merge(parts) {
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

const lie = (parts, x, y, z, yaw = 0) => parts.map((g) => g.rotateZ(Math.PI / 2).rotateY(yaw).translate(x, y, z));

/** 原木堆：下層三根、上層兩根，兩側用木樁擋住 */
function logsGeometry() {
  const parts = [];
  [-0.58, 0, 0.58].forEach((z, k) => parts.push(...lie(trunk(0.28, 3.7 - k * 0.12), k * 0.05, 0.28, z)));
  [-0.29, 0.29].forEach((z, k) => parts.push(...lie(trunk(0.27, 3.6 + k * 0.1), -0.06 + k * 0.1, 0.76, z)));
  for (const x of [-1.2, 1.2]) for (const z of [-0.92, 0.92]) parts.push(box('beam', [0.12, 0.8, 0.12], [x, 0.4, z]));
  return merge(parts);
}

/** 倒木：一根粗樹幹，帶兩截斷枝 */
function logGeometry() {
  return merge([
    ...lie(trunk(0.4, 3.8), 0, 0.38, 0, 0.03),
    box('beam', [0.13, 0.42, 0.13], [0.7, 0.86, 0.1], 0.35),
    box('beam', [0.12, 0.12, 0.4], [-0.9, 0.5, -0.45], 0.3),
  ]);
}

/** 樹樁：下寬上窄，頂面是鋸面 */
function stumpGeometry() {
  const side = new THREE.CylinderGeometry(0.33, 0.44, 0.72, 8, 1, true).translate(0, 0.36, 0);
  const uv = side.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getY(k), uv.getX(k));
  return merge([mapTo(side, 'bark'), mapTo(new THREE.CircleGeometry(0.33, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8).translate(0, 0.72, 0), 'rings')]);
}

/** 切好的石塊：底部中心在 (x, y, z) */
const ashlar = ([w, h, d], [x, y, z], yaw = 0) =>
  mapTo(new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x, y + h / 2, z), 'stone');

/** 石材堆：三層切好的石塊，層與層之間墊木條方便吊運 */
function slabsGeometry() {
  const parts = [];
  for (const x of [-0.73, 0.73]) for (const z of [-0.48, 0.48]) parts.push(ashlar([1.4, 0.72, 0.9], [x, 0, z]));
  parts.push(ashlar([1.3, 0.72, 0.86], [-0.66, 0.82, -0.44], 0.03), ashlar([1.3, 0.72, 0.86], [0.7, 0.82, -0.46], -0.02));
  parts.push(ashlar([1.5, 0.72, 0.84], [-0.5, 0.82, 0.46], -0.03));
  parts.push(ashlar([1.4, 0.72, 0.9], [-0.35, 1.64, -0.1], 0.12));
  for (const x of [-1.1, -0.3, 0.45, 1.15]) parts.push(box('beam', [0.12, 0.1, 1.8], [x, 0.77, 0]));
  for (const x of [-0.8, 0.1]) parts.push(box('beam', [0.12, 0.1, 1.6], [x, 1.59, 0]));
  return merge(parts);
}

/** 單塊石材：平放在兩根墊木上 */
function slabGeometry() {
  return merge([
    ashlar([1.8, 0.7, 0.84], [0, 0.1, 0]),
    ...[-0.55, 0.55].map((x) => box('beam', [0.14, 0.1, 0.94], [x, 0.05, 0])),
  ]);
}

/** 床鋪：木框、床墊、枕頭與捲起的毯子（枕頭在北） */
function bunkGeometry() {
  return merge([
    box('planks', [0.9, 0.22, 1.86], [0, 0.28, 0]),
    box('beam', [0.94, 0.72, 0.08], [0, 0.36, -0.93]),
    box('beam', [0.94, 0.46, 0.08], [0, 0.23, 0.93]),
    box('linen', [0.8, 0.14, 1.72], [0, 0.46, 0]),
    box('linen', [0.56, 0.1, 0.34], [0, 0.57, -0.66]),
    box('quilt', [0.88, 0.2, 1.14], [0, 0.49, 0.32]),
  ]);
}

/** 長桌：厚桌面、兩組桌腳與一根橫檔 */
function tableGeometry() {
  return merge([
    box('planks', [2.8, 0.1, 0.86], [0, 0.76, 0]),
    ...[-1.1, 1.1].flatMap((x) => [-0.3, 0.3].map((z) => box('beam', [0.12, 0.72, 0.12], [x, 0.36, z]))),
    box('beam', [2.2, 0.1, 0.08], [0, 0.26, 0]),
  ]);
}

/** 武器架：兩根立柱、兩道橫木，掛著長柄武器 */
function rackGeometry() {
  const parts = [];
  for (const x of [-0.86, 0.86]) parts.push(box('beam', [0.12, 1.3, 0.12], [x, 0.65, -0.1]), box('beam', [0.14, 0.1, 0.7], [x, 0.05, 0]));
  for (const h of [0.45, 1.15]) parts.push(box('beam', [1.8, 0.1, 0.1], [0, h, -0.1]));
  for (const x of [-0.6, -0.2, 0.2, 0.6]) {
    parts.push(box('planks', [0.06, 1.6, 0.06], [x, 0.8, 0.06], -0.12), box('iron', [0.12, 0.34, 0.05], [x, 1.68, -0.05], -0.12));
  }
  return merge(parts);
}

/** 貨架：兩面都擺滿書冊與瓶罐 */
function shelfGeometry() {
  return merge([
    box('goods', [1.8, 1.8, 0.56], [0, 1, 0]),
    ...[0.06, 1.0, 1.94].map((h) => box('beam', [1.92, 0.1, 0.68], [0, h, 0])),
    ...[-0.92, 0.92].map((x) => box('beam', [0.09, 2, 0.68], [x, 1, 0])),
  ]);
}

/** 兩個並排的木桶 */
function barrelsGeometry() {
  const profile = [[0.34, 0], [0.43, 0.3], [0.43, 0.6], [0.34, 0.9]].map(([r, h]) => new THREE.Vector2(r, h));
  return merge([-0.48, 0.48].flatMap((x) => [
    mapTo(new THREE.LatheGeometry(profile, 10).translate(x, 0, 0), 'barrel'),
    mapTo(new THREE.CircleGeometry(0.34, 10).rotateX(-Math.PI / 2).translate(x, 0.9, 0), 'planks'),
  ]));
}

/** 砌石方塊：依實際位置貼圖（2 公尺寬、2.5 公尺高一張），相鄰的方塊石縫會接上。底面在 y；span 把石塊放大幾倍 */
function masonry([w, h, d], [x, y, z], span = 1) {
  const geometry = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
  const { position, normal, uv } = geometry.attributes;
  for (let k = 0; k < uv.count; k++) {
    const px = position.getX(k) / span, py = position.getY(k) / span, pz = position.getZ(k) / span;
    const side = Math.abs(normal.getX(k)) > 0.5, flat = Math.abs(normal.getY(k)) > 0.5;
    uv.setXY(k, ((side ? pz : px) + 1) / 2, (flat ? 1 - pz : py) / 2.5);
  }
  return mapTo(geometry, 'masonry');
}

/** 爐灶：石砌爐身、朝南的爐膛（柴火會發光）、鐵灶面與煙囪（鍛造和烹煮共用） */
function stoveGeometry() {
  const flame = (radius, height, x, z) => mapTo(new THREE.ConeGeometry(radius, height, 5).translate(x, 0.2 + height / 2, z), 'flame');
  const log = (x, y, z, yaw) => [
    mapTo(new THREE.CylinderGeometry(0.065, 0.065, 0.62, 6, 1, true).rotateZ(Math.PI / 2).rotateY(yaw).translate(x, y, z), 'bark'),
    ...[-1, 1].map((s) => mapTo(new THREE.CircleGeometry(0.065, 6).rotateY(s * Math.PI / 2 + yaw).translate(x + s * 0.31 * Math.cos(yaw), y, z - s * 0.31 * Math.sin(yaw)), 'rings')),
  ];
  return merge([
    // 爐身：左右兩墩、後牆與過梁圍出爐膛，前面鋪一塊爐床石
    masonry([1.9, 0.1, 1.8], [0, 0, 0]),
    ...[-0.69, 0.69].map((x) => masonry([0.42, 0.85, 1.5], [x, 0.1, -0.1])),
    masonry([0.96, 0.85, 0.9], [0, 0.1, -0.4]),
    masonry([0.96, 0.17, 0.5], [0, 0.78, 0.4]),
    // 爐膛：燻黑的內壁、炭火、兩根柴與火焰
    box('soot', [0.96, 0.68, 0.02], [0, 0.44, 0.06]),
    ...[-0.475, 0.475].map((x) => box('soot', [0.02, 0.68, 0.56], [x, 0.44, 0.34])),
    box('coals', [0.84, 0.06, 0.52], [0, 0.13, 0.4]),
    ...log(-0.02, 0.22, 0.54, 0.12), ...log(0.03, 0.24, 0.32, -0.16),
    flame(0.14, 0.5, 0.02, 0.43), flame(0.11, 0.34, -0.22, 0.45), flame(0.11, 0.3, 0.24, 0.42),
    // 鐵件：爐口上緣與灶面
    box('iron', [1.14, 0.08, 0.1], [0, 0.8, 0.68]),
    box('iron', [1.3, 0.05, 0.46], [0, 0.975, 0.36]),
    // 煙囪：肩部收窄，頂端一圈壓頂石和黑色煙道
    masonry([1.2, 0.2, 0.96], [0, 0.95, -0.36]),
    masonry([0.96, 0.96, 0.76], [0, 1.15, -0.42]),
    masonry([1.1, 0.14, 0.9], [0, 2.11, -0.42]),
    box('soot', [0.62, 0.02, 0.42], [0, 2.25, -0.42]),
  ]);
}

/** 刑柱：石座上的粗木柱，掛著鐵鐐；四周地面留著舊血跡 */
function stakeGeometry() {
  return merge([
    ...[[1.5, 0.9, 0.1, 0.2], [0.8, 1.6, -0.2, 0.1]].map(([w, d, x, z], k) => box('stain', [w, 0.012, d], [x, 0.012 + k * 0.004, z])),
    ashlar([0.84, 0.22, 0.84], [0, 0, 0]),
    box('beam', [0.26, 2.1, 0.26], [0, 1.2, 0]),
    box('beam', [0.9, 0.16, 0.18], [0, 1.95, 0]),
    ...[0.55, 1.35].map((y) => box('iron', [0.34, 0.1, 0.34], [0, y, 0])),
    ...[-0.36, 0.36].flatMap((x) => [box('iron', [0.05, 0.42, 0.05], [x, 1.68, 0.04]), box('iron', [0.17, 0.13, 0.1], [x, 1.42, 0.04])]),
  ]);
}

/** 空白武器架：直立插著四把還沒刻印的素面刀身 */
function blanksGeometry() {
  const parts = [ashlar([1.8, 0.4, 0.66], [0, 0, 0]), box('iron', [1.84, 0.07, 0.1], [0, 1.02, -0.12])];
  for (const x of [-0.88, 0.88]) parts.push(box('beam', [0.1, 1.05, 0.1], [x, 0.53, -0.12]));
  for (const x of [-0.6, -0.2, 0.2, 0.6]) {
    parts.push(box('steel', [0.13, 1.1, 0.04], [x, 0.92, 0]), box('iron', [0.32, 0.06, 0.08], [x, 1.45, 0]), box('beam', [0.06, 0.26, 0.06], [x, 1.6, 0]));
  }
  return merge(parts);
}

/** 大熔爐：四公尺見方的石砌爐身、收窄的爐頂，南北兩面都有爐口 */
function furnaceGeometry() {
  const parts = [
    masonry([3.9, 0.5, 3.9], [0, 0, 0], 2),
    masonry([3.3, 1.5, 3.3], [0, 0.5, 0], 2),
    masonry([2.3, 0.9, 2.3], [0, 2, 0], 2),
    box('iron', [3.42, 0.16, 3.42], [0, 1.62, 0]),
    box('iron', [2.42, 0.14, 2.42], [0, 2.8, 0]),
    box('melt', [1.6, 0.05, 1.6], [0, 2.89, 0]),
  ];
  for (const s of [-1, 1]) {
    parts.push(box('flame', [1.3, 0.8, 0.05], [0, 1.02, s * 1.66]), box('iron', [1.56, 0.12, 0.16], [0, 1.48, s * 1.68]));
    for (const x of [-0.4, 0, 0.4]) parts.push(box('iron', [0.07, 0.84, 0.07], [x, 1.02, s * 1.71]));
    parts.push(box('iron', [0.16, 1.5, 0.16], [s * 1.7, 1.25, 0.9]), box('iron', [0.16, 1.5, 0.16], [s * 1.7, 1.25, -0.9]));
  }
  return merge(parts);
}

/** 鑄模台：石檯上三道劍形模槽，其中一道還是熱的 */
function moldGeometry() {
  const parts = [ashlar([2.8, 0.72, 0.9], [0, 0, 0])];
  [-0.9, 0, 0.9].forEach((x, k) => parts.push(
    box('iron', [0.78, 0.08, 0.72], [x, 0.76, 0]),
    box(k === 1 ? 'molten' : 'hole', [0.6, 0.02, 0.12], [x, 0.81, 0]),
    box(k === 1 ? 'molten' : 'hole', [0.07, 0.02, 0.34], [x + 0.18, 0.812, 0]),
  ));
  return merge(parts);
}

/** 腥紅刻印台：石檯刻著發紅光的符文環，中央架著成品 */
function engraverGeometry() {
  const parts = [ashlar([1.86, 0.7, 1.86], [0, 0, 0]), box('iron', [1.6, 0.08, 1.6], [0, 0.74, 0])];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    parts.push(mapTo(new THREE.BoxGeometry(0.4, 0.03, 0.09).translate(0, 0.795, 0.6).rotateY(a), 'crimson'));
  }
  for (const x of [-0.36, 0.36]) parts.push(box('iron', [0.08, 0.3, 0.3], [x, 0.92, 0]));
  parts.push(box('steel', [1.2, 0.05, 0.16], [0.06, 1.09, 0]), box('crimson', [0.9, 0.02, 0.05], [0.14, 1.125, 0]), box('beam', [0.3, 0.07, 0.07], [-0.66, 1.09, 0]), box('iron', [0.07, 0.08, 0.36], [-0.5, 1.09, 0]));
  return merge(parts);
}

/** 大石柱：方座、三段石鼓砌成的八角柱身、上下柱箍與方頂 */
function pillarGeometry() {
  const drum = (r0, r1, h, y) => mapTo(new THREE.CylinderGeometry(r0, r1, h, 8).rotateY(Math.PI / 8).translate(0, y + h / 2, 0), 'drum');
  return merge([
    masonry([1.9, 0.3, 1.9], [0, 0, 0]),
    ashlar([1.64, 0.12, 1.64], [0, 0.3, 0]),
    drum(0.8, 0.84, 0.16, 0.42),
    drum(0.7, 0.74, 0.62, 0.58), drum(0.68, 0.7, 0.62, 1.2), drum(0.64, 0.68, 0.5, 1.82),
    drum(0.8, 0.68, 0.14, 2.32),
    box('gold', [1.56, 0.07, 1.56], [0, 2.47, 0]),
    ashlar([1.7, 0.3, 1.7], [0, 2.5, 0]),
  ]);
}

/** 大辦公桌：兩側抽屜櫃、厚桌面，攤著文書；座位在北側 */
function deskGeometry() {
  return merge([
    ...[-1.35, 1.35].map((x) => box('beam', [0.95, 0.74, 1.4], [x, 0.37, 0])),
    box('beam', [1.8, 0.6, 0.1], [0, 0.42, 0.62]),
    box('planks', [3.8, 0.12, 1.7], [0, 0.8, 0]),
    box('gold', [3.84, 0.04, 1.74], [0, 0.74, 0]),
    box('rug', [1.7, 0.02, 0.9], [0, 0.87, -0.1]),
    ...[[-0.4, -0.15], [0.25, 0.05], [1.3, 0.3]].map(([x, z]) => box('linen', [0.42, 0.03, 0.56], [x, 0.89, z])),
    box('goods', [0.5, 0.36, 0.4], [-1.4, 1.04, 0.2]),
  ]);
}

/** 高背座椅：面朝南，深藍椅面、金色滾邊 */
function throneGeometry() {
  return merge([
    ashlar([1.7, 0.16, 1.7], [0, 0, 0]),
    box('beam', [1.15, 0.42, 1.05], [0, 0.37, 0]),
    box('rug', [0.9, 0.12, 0.9], [0, 0.63, 0.06]),
    box('beam', [1.15, 1.75, 0.16], [0, 1.2, -0.48]),
    box('rug', [0.85, 1.15, 0.05], [0, 1.3, -0.38]),
    box('gold', [1.24, 0.1, 0.2], [0, 2.1, -0.48]),
    ...[-0.52, 0.52].flatMap((x) => [box('beam', [0.14, 0.4, 0.95], [x, 0.76, 0]), box('gold', [0.18, 0.06, 1], [x, 0.98, 0])]),
  ]);
}

/** 地毯：深藍織毯、兩道金邊，薄薄一層貼在地上（使用者偏好素面，不加花紋） */
function carpetGeometry() {
  return merge([
    box('rug', [4, 0.024, 2.6], [0, 0.012, 0]),
    ...[-1.12, 1.12].map((z) => box('gold', [4, 0.028, 0.12], [0, 0.014, z])),
  ]);
}

/** 帳篷：兩片斜布、前後三角布，門口留深色開口，前後各一根撐竿 */
function tentGeometry() {
  const W = 1.35, H = 1.95, D = 1.35;
  const sheet = (name, points) => {
    const g = new THREE.BufferGeometry();
    const order = points.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    const at = points.length === 4 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [1, 0], [0.5, 1]];
    g.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(at.flat(), 2));
    g.setIndex(order);
    g.computeVertexNormals();
    return mapTo(g, name);
  };
  return merge([
    sheet('canvas', [[-W, 0, -D], [-W, 0, D], [0, H, D], [0, H, -D]]),
    sheet('canvas', [[W, 0, D], [W, 0, -D], [0, H, -D], [0, H, D]]),
    sheet('canvas', [[-W, 0, D], [W, 0, D], [0, H, D]]),
    sheet('canvas', [[W, 0, -D], [-W, 0, -D], [0, H, -D]]),
    sheet('hole', [[-0.5, 0, D + 0.02], [0.5, 0, D + 0.02], [0, 1.45, D + 0.02]]),
    box('beam', [0.09, 2.15, 0.09], [0, 1.07, D + 0.05]),
    box('beam', [0.09, 2.15, 0.09], [0, 1.07, -D - 0.05]),
  ]);
}

/** 鐘架：木架吊著一口黃銅鐘，鐘身是下寬上窄的喇叭口 */
function bellGeometry() {
  const profile = [[0.42, 0], [0.36, 0.08], [0.27, 0.26], [0.23, 0.48], [0.13, 0.6], [0, 0.62]].map(([r, h]) => new THREE.Vector2(r, h));
  return merge([
    ...[-0.8, 0.8].flatMap((x) => [box('beam', [0.16, 1.9, 0.16], [x, 0.95, 0]), box('beam', [0.2, 0.12, 0.86], [x, 0.06, 0])]),
    box('beam', [1.95, 0.17, 0.2], [0, 1.92, 0]),
    box('beam', [0.1, 0.16, 0.1], [0, 1.78, 0]),
    mapTo(new THREE.LatheGeometry(profile, 14).translate(0, 1.1, 0), 'gold'),
    box('gold', [0.09, 0.2, 0.09], [0, 1.07, 0]),
  ]);
}

/** 水車：橫跨四公尺寬的水道，輪軸沿東西向，下緣泡在水裡 */
function waterwheelGeometry() {
  const R = 1.7, parts = [mapTo(new THREE.CylinderGeometry(0.16, 0.16, 4, 8).rotateZ(Math.PI / 2).translate(0, 1.35, 0), 'beam')];
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2, y = 1.35 + Math.cos(a) * R, z = Math.sin(a) * R;
    parts.push(mapTo(new THREE.BoxGeometry(2.5, 0.62, 0.09).rotateX(a).translate(0, y, z), 'planks'));
    for (const x of [-1.1, 1.1]) {
      parts.push(mapTo(new THREE.BoxGeometry(0.12, R, 0.1).rotateX(a).translate(x, 1.35 + Math.cos(a) * R / 2, Math.sin(a) * R / 2), 'beam'));
      const b = a + Math.PI / 10;
      parts.push(mapTo(new THREE.BoxGeometry(0.12, 0.14, 1.05).rotateX(b).translate(x, 1.35 + Math.cos(b) * R * 0.93, Math.sin(b) * R * 0.93), 'beam'));
    }
  }
  return merge(parts);
}

/** 貨船：靠在碼頭邊的平底船，船頭朝南，甲板上有貨箱、桅杆和收起來的帆 */
function bargeGeometry() {
  return merge([
    box('planks', [3.2, 0.5, 7.5], [0, 0.55, -0.35]),
    ...[-1.65, 1.65].map((x) => box('beam', [0.2, 1.15, 7.6], [x, 0.75, -0.4])),
    box('beam', [3.52, 1.4, 0.2], [0, 0.85, -4.2]), // 首尾的擋板要蓋住兩側船舷的端面，才不會露縫
    box('beam', [3.52, 1.2, 0.5], [0, 0.8, 3.6]),
    box('beam', [1.7, 1.1, 0.6], [0, 0.9, 4.1]),
    box('beam', [0.24, 4.6, 0.24], [0, 3.1, 0.2]),
    mapTo(new THREE.CylinderGeometry(0.24, 0.24, 3.2, 8).rotateZ(Math.PI / 2).translate(0, 4.6, 0.2), 'cloth'),
    ...[[-0.8, -2.8], [0.6, -2.7], [-0.7, -1.4], [0.8, 1.8]].map(([x, z]) => box('crate', [1.1, 0.95, 1.1], [x, 1.27, z])),
    box('crate', [0.9, 0.8, 0.9], [-0.1, 2.14, -2.75]),
  ]);
}

/** 染池：方形木框，裡面是染液（gold 橙黃、rug 靛藍各半） */
function vatGeometry() {
  return merge([
    ...[-0.85, 0.85].flatMap((d) => [box('planks', [0.16, 0.8, 1.84], [d, 0.4, 0]), box('planks', [1.84, 0.8, 0.16], [0, 0.4, d])]),
    box('beam', [0.12, 0.7, 1.6], [0, 0.35, 0]),
    box('rug', [0.8, 0.04, 1.6], [-0.42, 0.64, 0]),
    box('gold', [0.8, 0.04, 1.6], [0.42, 0.64, 0]),
  ]);
}

/** 晾布架：兩根木柱一條橫桿，掛三塊染好的長布 */
function clothGeometry() {
  return merge([
    ...[-1.4, 1.4].map((x) => box('beam', [0.13, 2.3, 0.13], [x, 1.15, 0])),
    box('beam', [2.95, 0.1, 0.1], [0, 2.25, 0]),
    box('rug', [0.86, 1.85, 0.07], [-0.9, 1.28, 0.02]),
    box('cloth', [0.86, 1.95, 0.07], [0.02, 1.23, -0.03]),
    box('gold', [0.86, 1.8, 0.07], [0.92, 1.31, 0.03]),
  ]);
}

/** 燻魚架：低矮的木架上掛著一排魚 */
function smokerackGeometry() {
  const meat = (x, z) => mapTo(new THREE.CylinderGeometry(0.05, 0.11, 0.4, 6).translate(x, 0.72, z), 'meat');
  return merge([
    ...[-1.3, 1.3].map((x) => box('beam', [0.12, 1.05, 0.5], [x, 0.52, 0])),
    box('beam', [2.8, 0.08, 0.08], [0, 1.02, -0.16]), box('beam', [2.8, 0.08, 0.08], [0, 1.02, 0.16]),
    ...Array.from({ length: 6 }, (_, k) => [meat(-1 + k * 0.4, k % 2 ? 0.16 : -0.16), box('iron', [0.03, 0.1, 0.03], [-1 + k * 0.4, 0.95, k % 2 ? 0.16 : -0.16])]).flat(),
    // 石頭圍起來的炭火
    ...[-0.4, 0, 0.4].map((x) => box('coals', [0.4, 0.08, 0.4], [x, 0.06, 0])),
    ...[-0.27, 0.27].map((z) => ashlar([1.4, 0.13, 0.14], [0, 0, z])), ...[-0.68, 0.68].map((x) => ashlar([0.14, 0.13, 0.42], [x, 0, 0])),
  ]);
}

/** 攤位：木櫃台、四根柱子、往前斜的條紋棚布與垂邊，前面斜放兩箱蔬果 */
function stallGeometry(cloth = 'awningTeal') {
  const parts = [
    box('planks', [1.58, 0.72, 0.8], [0, 0.36, 0.1]), box('beam', [1.68, 0.1, 0.9], [0, 0.77, 0.1]),
    ...[-0.8, 0.8].flatMap((x) => [box('beam', [0.1, 1.86, 0.1], [x, 0.93, -0.55]), box('beam', [0.1, 1.5, 0.1], [x, 0.75, 0.55])]),
    box(cloth, [1.86, 0.07, 1.4], [0, 1.72, 0], 0.27),
    ...[-0.42, 0.42].flatMap((x) => [box('crate', [0.72, 0.2, 0.44], [x, 0.46, 0.74], 0.5), box('fruit', [0.6, 0.06, 0.34], [x, 0.56, 0.79], 0.5)]),
  ];
  for (let k = 0; k < 6; k++) { // 棚布前緣的三角垂邊
    const flap = new THREE.BoxGeometry(0.31, 0.24, 0.04, 2, 1, 1), { position } = flap.attributes;
    for (let i = 0; i < position.count; i++) if (position.getY(i) < 0 && Math.abs(position.getX(i)) > 0.01) position.setY(i, -0.02);
    flap.computeVertexNormals();
    if (k % 2 === 0) for (let i = 0, { uv } = flap.attributes; i < uv.count; i++) uv.setXY(i, 0.04, 0.5); // 取棚布的底色
    parts.push(mapTo(flap.translate(-0.775 + k * 0.31, 1.42, 0.68), k % 2 ? 'gold' : cloth));
  }
  return merge(parts);
}

/** 噴泉：八角石階與水池，中央石柱托著小水盤 */
function fountainGeometry() {
  const lathe = (points, name) => mapTo(new THREE.LatheGeometry(points.map(([r, h]) => new THREE.Vector2(r, h)), 8), name);
  const pool = (radius, y) => mapTo(new THREE.CircleGeometry(radius, 8).rotateX(-Math.PI / 2).rotateY(Math.PI / 8).translate(0, y, 0), 'water');
  return merge([
    lathe([[0.98, 0], [0.98, 0.14], [0.86, 0.14]], 'drum'),
    lathe([[0.84, 0.14], [0.84, 0.44], [0.9, 0.46], [0.9, 0.54], [0.72, 0.54], [0.72, 0.3]], 'drum'),
    pool(0.74, 0.44).rotateY(Math.PI / 8),
    lathe([[0.2, 0.4], [0.13, 0.55], [0.13, 0.82], [0.42, 0.92], [0.42, 0.99], [0.34, 0.99], [0.34, 0.92]], 'drum'),
    pool(0.36, 0.955).rotateY(Math.PI / 8),
    lathe([[0.07, 0.94], [0.05, 1.08], [0, 1.12]], 'drum'),
  ]);
}

/** 紀念碑：兩階石座、嵌著銅牌的碑座與收尖的方碑 */
function monumentGeometry() {
  const taper = (top, bottom, h, y) => mapTo(new THREE.CylinderGeometry(top * Math.SQRT1_2, bottom * Math.SQRT1_2, h, 4).rotateY(Math.PI / 4).translate(0, y + h / 2, 0), 'drum');
  return merge([
    masonry([1.8, 0.22, 1.8], [0, 0, 0]), masonry([1.4, 0.2, 1.4], [0, 0.22, 0]),
    ashlar([0.96, 0.5, 0.96], [0, 0.42, 0]), ashlar([1.08, 0.1, 1.08], [0, 0.92, 0]),
    ...[-1, 1].map((s) => box('gold', [0.52, 0.26, 0.03], [0, 0.67, s * 0.49])),
    taper(0.46, 0.7, 1.1, 1.02), taper(0, 0.46, 0.26, 2.12),
  ]);
}

/** 旗幟：石座上的旗桿，掛著燕尾紅旗 */
function bannerGeometry() {
  const flag = new THREE.BoxGeometry(0.76, 1.16, 0.05, 2, 1, 1), { position, uv } = flag.attributes;
  for (let k = 0; k < position.count; k++) {
    if (position.getY(k) > 0 || Math.abs(position.getX(k)) > 0.01) continue;
    position.setY(k, -0.36); // 下緣中間往上收成燕尾
    if (Math.abs(position.getZ(k)) > 0.02) uv.setY(k, 0.19);
  }
  flag.computeVertexNormals();
  return merge([
    ashlar([0.34, 0.16, 0.34], [-0.66, 0, 0.72]),
    mapTo(new THREE.CylinderGeometry(0.045, 0.055, 2.7, 6).translate(-0.66, 1.45, 0.72), 'beam'),
    mapTo(new THREE.ConeGeometry(0.08, 0.2, 6).translate(-0.66, 2.88, 0.72), 'gold'),
    box('beam', [1.0, 0.07, 0.08], [-0.2, 2.56, 0.72]), box('gold', [0.07, 0.11, 0.11], [0.3, 2.56, 0.72]),
    mapTo(flag.translate(-0.2, 1.95, 0.72), 'flag'),
  ]);
}

/** 碼頭吊臂：石座、立柱、斜撐與伸向東邊的吊桿，吊著一個貨箱 */
function craneGeometry() {
  return merge([
    ashlar([1.8, 0.5, 1.8], [0, 0, 0]),
    box('beam', [0.34, 4, 0.34], [0, 2.4, 0]),
    box('beam', [4.2, 0.26, 0.26], [1.4, 4.3, 0]),
    mapTo(new THREE.BoxGeometry(2.3, 0.18, 0.18).rotateZ(0.8).translate(0.85, 3.45, 0), 'beam'),
    box('iron', [0.06, 1.5, 0.06], [3.2, 3.5, 0]),
    box('crate', [0.95, 0.8, 0.95], [3.2, 2.4, 0]),
    box('stone', [0.8, 0.7, 0.8], [-0.75, 3.9, 0]),
  ]);
}

/** 桅杆：桿子、兩道橫桁，帆捲起來綁在桁上，頂端有瞭望籠 */
function mastGeometry() {
  const pole = (r0, r1, h, y) => mapTo(new THREE.CylinderGeometry(r0, r1, h, 8).translate(0, y, 0), 'beam');
  const yard = (w, y) => [box('beam', [w, 0.16, 0.16], [0, y, 0.22]),
    mapTo(new THREE.CylinderGeometry(0.24, 0.24, w * 0.86, 7).rotateZ(Math.PI / 2).translate(0, y - 0.22, 0.24), 'linen'),
    ...[-0.3, 0, 0.3].map((k) => box('beam', [0.07, 0.56, 0.56], [w * k, y - 0.2, 0.24]))];
  return merge([pole(0.16, 0.27, 7.4, 3.7), box('iron', [0.62, 0.2, 0.62], [0, 0.1, 0]), ...yard(6.4, 4.5), ...yard(4.4, 6.3), box('planks', [1.1, 0.4, 1.1], [0, 7, 0])]);
}

/** 岸防大砲：木砲架、四個小輪與鐵砲管，砲口朝 +z */
function cannonGeometry() {
  const tube = (r0, r1, l, z, m = 'iron') => mapTo(new THREE.CylinderGeometry(r0, r1, l, 10).rotateX(Math.PI / 2).translate(0, 0.86, z), m);
  return merge([
    ...[-0.42, 0.42].flatMap((x) => [box('beam', [0.18, 0.5, 1.8], [x, 0.5, -0.35]),
      ...[-1, 0.3].map((z) => mapTo(new THREE.CylinderGeometry(0.26, 0.26, 0.16, 9).rotateZ(Math.PI / 2).translate(x * 1.45, 0.26, z), 'planks'))]),
    box('planks', [0.8, 0.12, 1.5], [0, 0.38, -0.35]),
    tube(0.22, 0.32, 2.3, 0.1), tube(0.29, 0.29, 0.18, 1.2), tube(0.36, 0.36, 0.16, -0.5, 'gold'), tube(0.14, 0.14, 0.26, -1.15),
  ]);
}

/** 長椅：椅面、靠背（在北側）與兩端的側板 */
function pewGeometry() {
  return merge([
    box('planks', [3.7, 0.12, 0.62], [0, 0.46, 0.05]),
    box('planks', [3.7, 0.62, 0.1], [0, 0.74, -0.32]),
    ...[-1.82, 0, 1.82].map((x) => box('beam', [0.12, x ? 0.95 : 0.42, 0.74], [x, x ? 0.48 : 0.21, 0])),
  ]);
}

/** 祭壇：石台鋪長布，上面兩座燭台和一本攤開的書 */
function altarGeometry() {
  return merge([
    ashlar([3.6, 0.85, 0.86], [0, 0, 0]),
    box('stone', [3.9, 0.14, 1], [0, 0.92, 0]),
    box('cloth', [1.5, 0.03, 1.04], [0, 1.005, 0]), box('cloth', [1.5, 0.6, 0.03], [0, 0.7, 0.51]),
    box('gold', [1.5, 0.08, 0.035], [0, 0.44, 0.515]),
    box('linen', [0.62, 0.06, 0.42], [0, 1.05, 0.05]),
    ...[-1.35, 1.35].flatMap((x) => [box('gold', [0.24, 0.05, 0.24], [x, 1.01, 0]), box('gold', [0.07, 0.4, 0.07], [x, 1.22, 0]), box('linen', [0.09, 0.2, 0.09], [x, 1.5, 0])]),
  ]);
}

/** 告示牌：雙柱木板加小屋簷，貼滿稅單 */
function noticeGeometry() {
  return merge([
    ...[-1.3, 1.3].map((x) => box('beam', [0.16, 2.2, 0.16], [x, 1.1, 0])),
    box('planks', [2.5, 1.2, 0.1], [0, 1.35, 0]),
    box('beam', [3, 0.12, 0.5], [0, 2.22, 0.06]),
    ...[[-0.85, 1.5, 0.05], [-0.3, 1.3, -0.04], [0.25, 1.52, 0.03], [0.82, 1.32, -0.06]].flatMap(([x, y, tilt]) => [
      mapTo(new THREE.BoxGeometry(0.42, 0.56, 0.03).rotateZ(tilt).translate(x, y, 0.07), 'linen'),
      box('rug', [0.1, 0.1, 0.03], [x + 0.08, y - 0.18, 0.09])]),
  ]);
}

/** 大秤：立柱、橫桿，兩端用鐵鍊吊著秤盤，一邊放貨、一邊放砝碼 */
function scaleGeometry() {
  return merge([
    box('planks', [1.5, 0.12, 0.8], [0, 0.06, 0]),
    box('beam', [0.18, 1.8, 0.18], [0, 1, 0]),
    box('beam', [1.8, 0.12, 0.14], [0, 1.85, 0]),
    ...[-0.72, 0.72].flatMap((x) => [...[-0.22, 0.22].map((d) => box('iron', [0.04, 1, 0.04], [x + d, 1.32, 0])), box('iron', [0.62, 0.06, 0.62], [x, 0.8, 0])]),
    box('crate', [0.4, 0.34, 0.4], [-0.72, 1, 0]),
    box('iron', [0.24, 0.28, 0.24], [0.66, 0.97, 0]), box('iron', [0.16, 0.18, 0.16], [0.86, 0.92, 0.12]),
  ]);
}

/** 囚籠：木底木頂、四面鐵條，掛著徵收官的藍色封條 */
function cageGeometry() {
  const bars = [-0.6, -0.3, 0, 0.3, 0.6];
  return merge([
    box('planks', [1.8, 0.16, 1.8], [0, 0.12, 0]), box('planks', [1.8, 0.12, 1.8], [0, 1.72, 0]),
    ...[-0.82, 0.82].flatMap((x) => [-0.82, 0.82].map((z) => box('beam', [0.15, 1.6, 0.15], [x, 0.92, z]))),
    ...[-0.82, 0.82].flatMap((d) => bars.flatMap((k) => [box('iron', [0.05, 1.5, 0.05], [k, 0.92, d]), box('iron', [0.05, 1.5, 0.05], [d, 0.92, k])])),
    box('rug', [0.34, 0.34, 0.03], [0, 1.1, 0.87]),
  ]);
}

/** 拒馬：一根橫木，交叉插著削尖的木樁 */
function barricadeGeometry() {
  return merge([
    box('beam', [2.9, 0.18, 0.18], [0, 0.6, 0]),
    ...[-1.2, -0.72, -0.24, 0.24, 0.72, 1.2].map((x, k) => mapTo(new THREE.CylinderGeometry(0.025, 0.075, 1.6, 6).rotateX(k % 2 ? 0.72 : -0.72).translate(x, 0.6, 0), 'beam')),
  ]);
}

/** 崗亭：三面木板的小亭，門朝南 */
function sentryGeometry() {
  return merge([
    box('planks', [1.6, 0.12, 1.6], [0, 0.06, 0]),
    box('planks', [1.6, 2, 0.12], [0, 1.1, -0.74]), ...[-0.74, 0.74].map((x) => box('planks', [0.12, 2, 1.5], [x, 1.1, 0])),
    ...[-0.74, 0.74].map((x) => box('beam', [0.16, 2.1, 0.16], [x, 1.05, 0.74])),
    box('beam', [2, 0.14, 2], [0, 2.16, 0]), box('rug', [1.5, 0.3, 0.05], [0, 1.95, 0.84]),
  ]);
}

/** 立鏡：木框、金色滾邊，鏡面朝南，兩隻腳往前後撐開 */
function mirrorGeometry() {
  return merge([
    box('glass', [0.7, 1.5, 0.04], [0, 1.12, 0.04]),
    box('beam', [0.86, 1.66, 0.06], [0, 1.12, -0.01]),
    ...[-0.39, 0.39].map((x) => box('gold', [0.08, 1.66, 0.12], [x, 1.12, 0.02])),
    ...[0.33, 1.91].map((y) => box('gold', [0.86, 0.08, 0.12], [0, y, 0.02])),
    ...[-0.46, 0.46].flatMap((x) => [box('beam', [0.08, 1.3, 0.1], [x, 0.65, 0]), box('beam', [0.1, 0.08, 0.62], [x, 0.05, 0]),
      mapTo(new THREE.SphereGeometry(0.07, 8, 6).translate(x, 1.33, 0), 'gold')]),
    box('gold', [0.3, 0.12, 0.1], [0, 1.99, 0.02]),
  ]);
}

/** 軍械廳的武器牆：往後斜的木架，下緣在南側。板面與武器由 armoryView.js 依等級掛上（斜度見 data/hideout.js 的 RACK_WALL） */
function weaponwallGeometry() {
  const { tilt } = RACK_WALL, back = [Math.sin(tilt), Math.cos(tilt)]; // 板面往下的方向是 (-back[0], back[1])
  const at = (along, off) => [1.18 - along * back[0] - off * back[1], 0.02 + along * back[1] - off * back[0]];
  return merge([
    ...[-2.36, -0.8, 0.8, 2.36].map((x) => box('beam', [0.12, 0.12, 2.86], [x, ...at(0, 0.12)], tilt)),
    ...[-1.4, 1.4].map((along) => box('beam', [4.84, 0.14, 0.12], [0, ...at(along, 0)], tilt)),
    ...[-2.36, 2.36].flatMap((x) => [box('beam', [0.14, 0.12, 1.9], [x, 0.06, 0]), box('beam', [0.12, 2.1, 0.12], [x, 1.05, -0.88])]),
  ]);
}

/** 軍械廳假人的圓木底座 */
function dollstandGeometry() {
  return merge([
    mapTo(new THREE.CylinderGeometry(0.44, 0.48, 0.12, 16).translate(0, 0.06, 0), 'beam'),
    mapTo(new THREE.CylinderGeometry(0.38, 0.38, 0.05, 16).translate(0, 0.14, 0), 'planks'),
    mapTo(new THREE.TorusGeometry(0.44, 0.02, 6, 20).rotateX(Math.PI / 2).translate(0, 0.12, 0), 'gold'),
  ]);
}

// ---- 藏身處的倉庫（data/hideout.js 的 ROOMS），正面朝 +z ----
/** 一個木箱，底部中心在 (x, y, z) */
const crateAt = ([w, h, d], [x, y, z], yaw = 0, roll = 0) =>
  mapTo(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0).rotateZ(roll).rotateY(yaw).translate(x, y, z), 'crate');
const kegAt = (r, h, [x, y, z]) => [
  mapTo(new THREE.LatheGeometry([[r * 0.8, 0], [r, h * 0.35], [r, h * 0.65], [r * 0.8, h]].map(([a, b]) => new THREE.Vector2(a, b)), 10).translate(x, y, z), 'barrel'),
  mapTo(new THREE.CircleGeometry(r * 0.8, 10).rotateX(-Math.PI / 2).translate(x, y + h, z), 'planks'),
];
/** 布袋：壓扁的球 */
const sackAt = (r, [x, y, z]) => mapTo(new THREE.SphereGeometry(r, 8, 6).scale(1, 0.8, 0.85).translate(x, y + r * 0.72, z), 'linen');

/** 舊木架：歪掉的層板，幾乎是空的 */
function oldshelfGeometry() {
  const plank = (y, tilt) => mapTo(new THREE.BoxGeometry(1.76, 0.07, 0.6).rotateZ(tilt).translate(0, y, 0), 'planks');
  return merge([
    ...[-0.88, 0.88].flatMap((x) => [-0.26, 0.26].map((z) => box('beam', [0.1, x < 0 ? 1.75 : 1.55, 0.1], [x, x < 0 ? 0.875 : 0.775, z]))),
    plank(0.22, 0), plank(0.84, -0.09), plank(1.44, 0.03),
    crateAt([0.46, 0.34, 0.42], [-0.45, 0.255, 0], 0.15), sackAt(0.18, [0.5, 1.48, 0]),
  ]);
}

/** 散落的木箱：一個歪著放、一個側倒、一塊掉下來的木板 */
function loosecratesGeometry() {
  return merge([
    crateAt([0.84, 0.66, 0.84], [-0.4, 0, -0.42], 0.22),
    crateAt([0.6, 0.48, 0.6], [0.5, 0.16, 0.34], -0.5, 0.42),
    crateAt([0.5, 0.36, 0.5], [-0.45, 0, 0.58], -0.35),
    mapTo(new THREE.BoxGeometry(0.95, 0.05, 0.18).rotateY(0.7).translate(0.45, 0.03, -0.5), 'planks'),
  ]);
}

/** 架上的貨：三層，每層 [種類, 左右位置]，下重上輕 */
const shelfGoods = (levels) => [
  crateAt([0.62, 0.42, 0.5], [-0.46, levels[0], 0]), ...kegAt(0.22, 0.46, [0.16, levels[0], 0]), ...kegAt(0.22, 0.46, [0.62, levels[0], 0]),
  sackAt(0.22, [-0.58, levels[1], 0]), sackAt(0.2, [-0.16, levels[1], 0.03]), crateAt([0.66, 0.36, 0.46], [0.46, levels[1], 0]),
  crateAt([0.5, 0.28, 0.42], [-0.5, levels[2], 0]), box('goods', [0.8, 0.34, 0.36], [0.36, levels[2] + 0.17, 0]),
];
const SHELF_BOARDS = [0.16, 0.82, 1.46];

/** 儲物架：三層木架，木箱、木桶與布袋分層放好 */
function storeshelfGeometry() {
  return merge([
    ...[-0.9, 0.9].flatMap((x) => [-0.28, 0.28].map((z) => box('beam', [0.1, 1.9, 0.1], [x, 0.95, z]))),
    ...SHELF_BOARDS.map((y) => box('planks', [1.8, 0.08, 0.64], [0, y, 0])),
    ...shelfGoods(SHELF_BOARDS.map((y) => y + 0.04)),
  ]);
}

/** 包鐵儲物架：多一層頂板，柱腳、層板邊緣包鐵條 */
function bracedshelfGeometry() {
  return merge([
    ...[-0.92, 0.92].flatMap((x) => [
      ...[-0.3, 0.3].map((z) => box('beam', [0.13, 2.05, 0.13], [x, 1.03, z])),
      ...[0.1, 1.95].map((y) => box('iron', [0.17, 0.14, 0.78], [x, y, 0])),
    ]),
    ...SHELF_BOARDS.flatMap((y) => [box('planks', [1.8, 0.1, 0.68], [0, y, 0]), box('iron', [1.84, 0.07, 0.03], [0, y, 0.36])]),
    box('planks', [1.96, 0.08, 0.76], [0, 2.06, 0]),
    ...shelfGoods(SHELF_BOARDS.map((y) => y + 0.05)),
  ]);
}

/** 重型鐵架：鐵柱、鐵層板與背後的斜撐，放大木箱與鐵桶 */
function ironshelfGeometry() {
  const brace = (s) => mapTo(new THREE.BoxGeometry(2.3, 0.07, 0.04).rotateZ(s * 0.78).translate(0, 1.05, -0.35), 'iron');
  return merge([
    ...[-0.92, 0.92].flatMap((x) => [-0.32, 0.32].map((z) => box('iron', [0.12, 2.2, 0.12], [x, 1.1, z]))),
    ...[0.16, 1.1, 2.04].flatMap((y) => [box('iron', [1.9, 0.08, 0.74], [0, y, 0]), box('steel', [1.9, 0.1, 0.04], [0, y, 0.39])]),
    brace(1), brace(-1),
    crateAt([0.86, 0.66, 0.58], [-0.4, 0.2, 0]), ...kegAt(0.27, 0.66, [0.46, 0.2, 0]),
    crateAt([0.66, 0.5, 0.54], [-0.48, 1.14, 0]), crateAt([0.72, 0.6, 0.54], [0.4, 1.14, 0]),
    crateAt([0.8, 0.3, 0.54], [0.2, 2.08, 0], 0.06),
  ]);
}

/** 磚砌隔柱：把貨架隔成一格一格 */
function brickpierGeometry() {
  return merge([masonry([0.96, 2.3, 0.96], [0, 0, 0]), ashlar([1, 0.14, 1], [0, 2.3, 0])]);
}

/** 吊貨滑輪：木架、滑輪與鐵鏈，吊著一個木箱 */
function hoistGeometry() {
  return merge([
    ...[-0.86, 0.86].flatMap((x) => [box('beam', [0.16, 2.5, 0.16], [x, 1.25, -0.3]), box('beam', [0.18, 0.12, 1.5], [x, 0.06, -0.1])]),
    box('beam', [2, 0.2, 0.2], [0, 2.5, -0.3]),
    box('beam', [0.18, 0.18, 1.1], [0, 2.66, 0]),
    mapTo(new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14).rotateZ(Math.PI / 2).translate(0, 2.36, 0.32), 'iron'),
    mapTo(new THREE.CylinderGeometry(0.1, 0.1, 0.16, 10).rotateZ(Math.PI / 2).translate(0, 2.36, 0.32), 'steel'),
    box('iron', [0.05, 0.9, 0.05], [0, 1.75, 0.32]),
    ...[-1, 1].map((s) => mapTo(new THREE.BoxGeometry(0.04, 0.5, 0.04).rotateZ(s * 0.85).translate(s * 0.18, 1.16, 0.32), 'iron')),
    crateAt([0.78, 0.6, 0.74], [0, 0.4, 0.32]),
    ...[-0.3, 0.3].map((x) => box('iron', [0.06, 0.63, 0.77], [x, 0.7, 0.32])),
  ]);
}

/** 包鐵橡木櫃：兩扇木門、鐵箍與黃銅門把，櫃頂放著木箱 */
function oakcabinetGeometry() {
  return merge([
    box('beam', [1.94, 0.14, 0.8], [0, 0.07, 0]),
    box('beam', [1.88, 1.86, 0.68], [0, 1.05, -0.04]),
    box('planks', [1.98, 0.1, 0.82], [0, 2.03, 0]),
    ...[-0.46, 0.46].flatMap((x) => [
      box('planks', [0.84, 1.7, 0.07], [x, 1.05, 0.33]),
      ...[0.46, 1.64].map((y) => box('iron', [0.86, 0.11, 0.03], [x, y, 0.375])),
      box('gold', [0.07, 0.2, 0.06], [x - Math.sign(x) * 0.33, 1.05, 0.39]),
    ]),
    crateAt([0.72, 0.34, 0.52], [-0.38, 2.08, 0], 0.06), crateAt([0.5, 0.26, 0.44], [0.48, 2.08, 0], -0.1),
  ]);
}

/** 石砌金庫：砌石框裡一扇包鐵的厚木門，中央是祕銀鎖盤 */
function strongroomGeometry() {
  const disc = (name, r, d, z) => mapTo(new THREE.CylinderGeometry(r, r, d, 16).rotateX(Math.PI / 2).translate(0, 1.16, z), name);
  return merge([
    masonry([2.94, 2.3, 1.4], [0, 0, -0.26], 1.5),
    ...[-1.18, 1.18].map((x) => masonry([0.56, 2.3, 0.36], [x, 0, 0.6], 1.5)),
    ashlar([3, 0.18, 1.84], [0, 2.3, -0.04]),
    ashlar([1.8, 0.1, 0.4], [0, 0, 0.64]),
    box('planks', [1.8, 2.1, 0.12], [0, 1.15, 0.5]),
    ...[0.42, 1.16, 1.9].map((y) => box('iron', [1.8, 0.15, 0.05], [0, y, 0.58])),
    ...[-0.83, 0.83].map((x) => box('iron', [0.12, 2.1, 0.05], [x, 1.15, 0.58])),
    disc('iron', 0.4, 0.08, 0.62), disc('gold', 0.33, 0.08, 0.65), disc('steel', 0.26, 0.08, 0.68),
    box('hole', [0.07, 0.2, 0.02], [0, 1.16, 0.725]),
    crateAt([0.8, 0.36, 0.62], [-0.75, 2.48, -0.1], 0.08), ...kegAt(0.24, 0.42, [0.7, 2.48, -0.1]),
  ]);
}

// ---- 藏身處的工作室（data/hideout.js 的 ROOMS），正面朝 +z ----
const tube = (name, r0, r1, h, [x, y, z], sides = 10) => mapTo(new THREE.CylinderGeometry(r0, r1, h, sides).translate(x, y + h / 2, z), name);
/** 桌子：桌面高 0.86；heavy 是厚桌面加下層板 */
const benchParts = (heavy) => [
  box('planks', [2.86, heavy ? 0.14 : 0.1, 0.9], [0, 0.8, 0]),
  ...[-1.26, 1.26].flatMap((x) => [-0.32, 0.32].map((z) => box('beam', [heavy ? 0.18 : 0.12, 0.75, heavy ? 0.18 : 0.12], [x, 0.375, z]))),
  ...(heavy ? [box('planks', [2.5, 0.08, 0.7], [0, 0.24, 0])] : [box('beam', [2.5, 0.1, 0.08], [0, 0.26, 0])]),
];
const BENCH_TOP = 0.87;
/** 藥瓶：瓶身、細瓶頸與木塞，底部在 y */
const bottle = (name, r, [x, y, z]) => [tube(name, r * 0.8, r, r * 2, [x, y, z], 8), tube(name, r * 0.35, r * 0.35, r * 0.9, [x, y + r * 2, z], 6), tube('beam', r * 0.4, r * 0.4, r * 0.4, [x, y + r * 2.8, z], 6)];
/** 倒吊的藥草束，頂端在 y */
const bundle = ([x, y, z], h = 0.34) => [mapTo(new THREE.ConeGeometry(0.13, h, 6).translate(x, y - h / 2, z), 'quilt'), box('beam', [0.1, 0.05, 0.1], [x, y - h * 0.3, z])];
/** 研缽與杵 */
const mortar = ([x, y, z]) => [tube('stone', 0.17, 0.11, 0.18, [x, y, z]), tube('quilt', 0.13, 0.13, 0.02, [x, y + 0.17, z]), mapTo(new THREE.CylinderGeometry(0.025, 0.035, 0.3, 6).rotateZ(-0.5).translate(x + 0.08, y + 0.25, z), 'beam')];

/** 藥草桌：研缽、幾把藥草、兩瓶藥 */
function herbbenchGeometry() {
  return merge([
    ...benchParts(false), ...mortar([0.1, BENCH_TOP, 0.05]),
    ...[-1.05, -0.78, -0.5].map((x, k) => mapTo(new THREE.ConeGeometry(0.11, 0.42, 6).rotateX(Math.PI / 2).rotateY(k * 0.25 - 0.2).translate(x, BENCH_TOP + 0.08, 0.02), 'quilt')),
    ...bottle('glass', 0.1, [0.72, BENCH_TOP, -0.1]), ...bottle('fruit', 0.09, [1, BENCH_TOP, 0.12]),
  ]);
}

/** 蒸餾桌：黃銅小蒸餾器接著收集瓶，後面一排藥瓶架 */
function stillbenchGeometry() {
  return merge([
    ...benchParts(true), ...mortar([0.95, BENCH_TOP, 0.22]),
    // 蒸餾器：鐵架、圓肚壺、彎管
    tube('iron', 0.2, 0.24, 0.12, [-0.85, BENCH_TOP, 0.1]), mapTo(new THREE.SphereGeometry(0.24, 12, 8).translate(-0.85, BENCH_TOP + 0.33, 0.1), 'gold'),
    tube('gold', 0.06, 0.1, 0.24, [-0.85, BENCH_TOP + 0.52, 0.1]),
    mapTo(new THREE.BoxGeometry(0.6, 0.06, 0.06).rotateZ(-0.5).translate(-0.58, BENCH_TOP + 0.62, 0.1), 'gold'),
    ...bottle('glass', 0.14, [-0.28, BENCH_TOP, 0.1]),
    // 藥瓶架
    box('beam', [1.5, 0.05, 0.24], [0.5, BENCH_TOP + 0.34, -0.28]), ...[-0.22, 1.22].map((x) => box('beam', [0.06, 0.62, 0.24], [x, BENCH_TOP + 0.31, -0.28])),
    ...[0, 0.28, 0.56, 0.84, 1.08].flatMap((x, k) => bottle(['glass', 'fruit', 'rug', 'glass', 'gold'][k], 0.085, [x, BENCH_TOP + 0.365, -0.28])),
    ...[0.1, 0.42, 0.74].flatMap((x, k) => bottle(['rug', 'glass', 'fruit'][k], 0.085, [x, BENCH_TOP, -0.28])),
  ]);
}

/** 藥草架：上面一根橫木掛滿藥草束，下面兩層放罐子 */
function herbrackGeometry() {
  return merge([
    ...[-0.9, 0.9].flatMap((x) => [-0.26, 0.26].map((z) => box('beam', [0.1, 2, 0.1], [x, 1, z]))),
    ...[-0.26, 0.26].map((z) => box('beam', [1.9, 0.09, 0.09], [0, 1.96, z])),
    ...[0.16, 0.82].map((y) => box('planks', [1.8, 0.08, 0.6], [0, y, 0])),
    ...[-0.66, -0.33, 0, 0.33, 0.66].flatMap((x, k) => [...bundle([x, 1.93, 0.26], 0.4 + (k % 2) * 0.1), ...bundle([x + 0.14, 1.93, -0.26], 0.44)]),
    ...[-0.62, -0.2, 0.24, 0.64].flatMap((x, k) => [tube(['stone', 'barrel', 'stone', 'barrel'][k], 0.14, 0.17, 0.3, [x, 0.86, 0]), tube('linen', 0.15, 0.15, 0.05, [x, 1.16, 0])]),
    ...kegAt(0.24, 0.5, [-0.5, 0.2, 0]), crateAt([0.66, 0.4, 0.5], [0.36, 0.2, 0]),
  ]);
}

/** 大蒸餾爐：磚砌爐座與爐火，上面一口黃銅大壺，彎管接到木桶 */
function copperstillGeometry() {
  return merge([
    masonry([1.16, 0.78, 1.3], [-0.34, 0, -0.1]),
    box('soot', [0.54, 0.44, 0.02], [-0.34, 0.34, 0.56]), box('coals', [0.5, 0.08, 0.03], [-0.34, 0.17, 0.57]),
    ...[-0.14, 0.04, 0.2].map((x, k) => mapTo(new THREE.ConeGeometry(0.07, 0.24 + (k % 2) * 0.08, 5).translate(x - 0.38, 0.32, 0.59), 'flame')),
    tube('iron', 0.52, 0.52, 0.08, [-0.34, 0.78, -0.1], 14),
    mapTo(new THREE.SphereGeometry(0.5, 14, 10).scale(1, 0.95, 1).translate(-0.34, 1.26, -0.1), 'gold'),
    tube('iron', 0.51, 0.51, 0.05, [-0.34, 1.24, -0.1], 14), tube('gold', 0.12, 0.2, 0.36, [-0.34, 1.68, -0.1]),
    mapTo(new THREE.BoxGeometry(0.96, 0.1, 0.1).rotateZ(-0.32).translate(0.12, 1.9, -0.1), 'gold'), box('gold', [0.1, 0.9, 0.1], [0.58, 1.3, -0.1]),
    ...kegAt(0.34, 0.86, [0.58, 0, -0.1]),
  ]);
}

/** 虎鉗：夾在桌子前緣 */
const vise = ([x, y, z]) => [box('iron', [0.26, 0.16, 0.2], [x, y + 0.08, z]), box('iron', [0.26, 0.2, 0.07], [x, y + 0.14, z + 0.2]), mapTo(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 6).rotateX(Math.PI / 2).translate(x, y + 0.08, z + 0.24), 'steel'), box('steel', [0.28, 0.035, 0.035], [x, y + 0.08, z + 0.42])];
const hammer = ([x, y, z], yaw) => [box('beam', [0.44, 0.05, 0.05], [0, 0, 0]), box('iron', [0.11, 0.1, 0.22], [0.22, 0.01, 0])].map((g) => g.rotateY(yaw).translate(x, y + 0.05, z));

/** 工作桌：虎鉗、槌子、木料與一把釘子 */
function toolbenchGeometry() {
  return merge([
    ...benchParts(false), ...vise([-1, BENCH_TOP - 0.02, 0.18]), ...hammer([-0.3, BENCH_TOP, 0.08], 0.5),
    box('planks', [0.9, 0.07, 0.2], [0.72, BENCH_TOP + 0.02, -0.18]), crateAt([0.34, 0.16, 0.28], [0.9, BENCH_TOP - 0.02, 0.2], 0.2),
  ]);
}

/** 掛滿工具的工作桌：厚桌面、虎鉗，背後一整面工具板 */
function toolboardGeometry() {
  const hang = (x, y, h, head) => [box('beam', [0.06, h, 0.05], [x, y, -0.3]), box('iron', head, [x, y + h / 2, -0.28])];
  return merge([
    ...benchParts(true), ...vise([-1.05, BENCH_TOP, 0.18]), ...hammer([0.1, BENCH_TOP, 0.16], -0.4),
    box('planks', [2.8, 1.2, 0.07], [0, 1.52, -0.38]), ...[0.94, 2.14].map((y) => box('beam', [2.9, 0.1, 0.11], [0, y, -0.38])), ...[-1.4, 1.4].map((x) => box('beam', [0.1, 2.16, 0.11], [x, 1.08, -0.38])),
    ...hang(-1.1, 1.5, 0.5, [0.24, 0.12, 0.1]), ...hang(-0.74, 1.5, 0.6, [0.14, 0.2, 0.08]), ...hang(-0.42, 1.52, 0.44, [0.18, 0.1, 0.1]),
    // 手鋸、兩支鐵鉗與一組銼刀
    box('steel', [0.66, 0.16, 0.03], [0.14, 1.72, -0.31]), box('beam', [0.16, 0.2, 0.06], [0.52, 1.72, -0.31]),
    ...[-0.06, 0.34].map((x) => box('iron', [0.05, 0.4, 0.04], [x, 1.34, -0.31])),
    ...[0.84, 0.98, 1.12, 1.26].map((x, k) => box(k % 2 ? 'iron' : 'steel', [0.05, 0.4 + k * 0.06, 0.04], [x, 1.55, -0.31])),
    box('iron', [0.3, 0.05, 0.3], [0.62, BENCH_TOP + 0.02, 0.1]), tube('gold', 0.1, 0.1, 0.05, [0.62, BENCH_TOP + 0.04, 0.1], 12), crateAt([0.42, 0.2, 0.32], [1.08, BENCH_TOP, 0.12]),
  ]);
}

/** 鐵砧：木樁上的鐵砧，旁邊靠著大槌 */
function anvilGeometry() {
  return merge([
    tube('bark', 0.3, 0.34, 0.46, [0, 0, 0], 9), tube('iron', 0.31, 0.31, 0.06, [0, 0.34, 0], 9),
    box('iron', [0.34, 0.1, 0.26], [0, 0.51, 0]), box('iron', [0.2, 0.12, 0.18], [0, 0.61, 0]), box('iron', [0.56, 0.16, 0.26], [-0.02, 0.74, 0]),
    mapTo(new THREE.ConeGeometry(0.12, 0.34, 8).rotateZ(-Math.PI / 2).translate(0.42, 0.75, 0), 'iron'), box('steel', [0.54, 0.015, 0.24], [-0.02, 0.825, 0]),
  ]);
}

/** 木料堆：幾片疊放的木板 */
function planksheapGeometry() {
  return merge([
    ...[-0.6, 0.6].map((x) => box('beam', [0.1, 0.1, 0.8], [x, 0.05, 0])),
    ...[[0, 0.14, -0.2, 0.02], [0.04, 0.14, 0.2, -0.03], [-0.05, 0.23, -0.12, -0.05], [0.05, 0.23, 0.24, 0.04], [0, 0.32, 0.04, 0.12]]
      .map(([x, y, z, yaw]) => mapTo(new THREE.BoxGeometry(1.86, 0.08, 0.34).rotateY(yaw).translate(x, y, z), 'planks')),
  ]);
}

const MODELS = {
  oldshelf: oldshelfGeometry, loosecrates: loosecratesGeometry, storeshelf: storeshelfGeometry, bracedshelf: bracedshelfGeometry, ironshelf: ironshelfGeometry,
  herbbench: herbbenchGeometry, stillbench: stillbenchGeometry, herbrack: herbrackGeometry, copperstill: copperstillGeometry,
  toolbench: toolbenchGeometry, toolboard: toolboardGeometry, anvil: anvilGeometry, planksheap: planksheapGeometry,
  brickpier: brickpierGeometry, hoist: hoistGeometry, oakcabinet: oakcabinetGeometry, strongroom: strongroomGeometry,
  stall: () => stallGeometry(), stallRed: () => stallGeometry('awningRed'), fountain: fountainGeometry, monument: monumentGeometry, banner: bannerGeometry,
  weaponwall: weaponwallGeometry, dollstand: dollstandGeometry,
  wagon: wagonGeometry, wreck: wreckGeometry, brokencase: brokencaseGeometry, stack: stackGeometry, logs: logsGeometry, log: logGeometry, stump: stumpGeometry, tent: tentGeometry,
  slabs: slabsGeometry, slab: slabGeometry,
  bunk: bunkGeometry, table: tableGeometry, rack: rackGeometry, shelf: shelfGeometry, barrels: barrelsGeometry, stove: stoveGeometry, mirror: mirrorGeometry,
  stake: stakeGeometry, blanks: blanksGeometry, furnace: furnaceGeometry, mold: moldGeometry, engraver: engraverGeometry,
  pillar: pillarGeometry, desk: deskGeometry, throne: throneGeometry, carpet: carpetGeometry, bell: bellGeometry,
  waterwheel: waterwheelGeometry, barge: bargeGeometry, vat: vatGeometry, cloth: clothGeometry, smokerack: smokerackGeometry, crane: craneGeometry, mast: mastGeometry, cannon: cannonGeometry,
  pew: pewGeometry, altar: altarGeometry, notice: noticeGeometry, scale: scaleGeometry, cage: cageGeometry, barricade: barricadeGeometry, sentry: sentryGeometry,
};

/** 藏身處出口的門框，貼在牆面上（牆在 -z 側），原點在門檻中央 */
function doorframeGeometry() {
  return merge([
    ...[-0.86, 0.86].map((x) => box('beam', [0.2, 2.1, 0.24], [x, 1.05, 0.06])),
    box('beam', [2.1, 0.22, 0.3], [0, 2.18, 0.08]),
    box('stone', [1.7, 0.06, 0.4], [0, 0.03, 0.1]),
  ]);
}

/** 門板：原點在鉸鏈，往 +x 伸出 1.5 公尺 */
function doorGeometry() {
  return merge([
    box('planks', [1.5, 2, 0.08], [0.76, 1.06, 0]),
    ...[0.5, 1.6].flatMap((h) => [0.05, -0.05].map((z) => box('iron', [1.42, 0.1, 0.03], [0.74, h, z]))),
    box('iron', [0.07, 0.24, 0.16], [1.36, 1.05, 0]),
  ]);
}

/** 裝備箱：掀開的木箱，露出襯布、皮帶與鐵盔 */
function trunkGeometry() {
  return merge([
    box('planks', [1.3, 0.08, 0.72], [0, 0.06, 0]),
    ...[-0.33, 0.33].map((z) => box('planks', [1.3, 0.5, 0.07], [0, 0.3, z])),
    ...[-0.62, 0.62].map((x) => box('planks', [0.07, 0.5, 0.7], [x, 0.3, 0])),
    ...[-0.42, 0.42].flatMap((x) => [-0.37, 0.37].map((z) => box('iron', [0.09, 0.52, 0.03], [x, 0.3, z]))),
    box('linen', [1.18, 0.05, 0.6], [0, 0.42, 0]),
    box('beam', [0.5, 0.1, 0.36], [-0.3, 0.48, 0.02]), box('gold', [0.08, 0.02, 0.37], [-0.3, 0.54, 0.02]),
    mapTo(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0.28, 0.44, 0.06), 'steel'),
    box('beam', [0.62, 0.05, 0.06], [0.05, 0.49, -0.22]), box('steel', [0.34, 0.03, 0.05], [0.46, 0.5, -0.22]),
    mapTo(new THREE.BoxGeometry(1.3, 0.07, 0.72).translate(0, 0, -0.36).rotateX(1.95).translate(0, 0.56, -0.36), 'planks'),
  ]);
}

/** 只在演出裡出現的東西，不能擺在地圖上 */
const STAGE_MODELS = { boat: boatGeometry, doorframe: doorframeGeometry, door: doorGeometry, trunk: trunkGeometry };

const ownMesh = (geometry, material) => {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.ownMaterial = true; // 這件道具自己的材質，演完要釋放
  return mesh;
};

/** 門外的日光：門洞一片白，加上照進室內的光帶（往 +z，愈遠愈淡） */
function buildDaylight() {
  const root = new THREE.Group();
  root.add(ownMesh(new THREE.PlaneGeometry(1.54, 2.04).translate(0, 1.06, 0.02), new THREE.MeshBasicMaterial({ color: 0xfff3d2, fog: false, toneMapped: false })));
  const far = 3.4;
  for (const [a, b, alpha] of [[[-0.76, 0.05, 0.1, 0.76, 0.05, 0.1], [-1, 0.05, far, 1, 0.05, far], 0.5], [[-0.76, 0.05, 0.1, -0.76, 2, 0.1], [-1, 0.05, far, -1, 0.3, far], 0.16], [[0.76, 0.05, 0.1, 0.76, 2, 0.1], [1, 0.05, far, 1, 0.3, far], 0.16]]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b], 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute([1, 0.9, 0.68, alpha, 1, 0.9, 0.68, alpha, 1, 0.9, 0.68, 0, 1, 0.9, 0.68, 0], 4));
    geometry.setIndex([0, 2, 1, 1, 2, 3]);
    root.add(ownMesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false })));
  }
  return root;
}

/** 登記簿的特寫：攤開的兩頁，字跡只是潦草的筆畫。都劃掉了，只剩最後一行剛寫上的 */
function buildLedger() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 680;
  const c = canvas.getContext('2d');
  let seed = 9;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.fillStyle = '#e9d9b0';
  c.fillRect(0, 0, 1024, 680);
  for (const [x, w] of [[512, 90], [512, -90]]) {
    const shade = c.createLinearGradient(x, 0, x + w, 0);
    shade.addColorStop(0, 'rgba(70,45,20,.55)');
    shade.addColorStop(1, 'rgba(70,45,20,0)');
    c.fillStyle = shade;
    c.fillRect(Math.min(x, x + w), 0, 90, 680);
  }
  const row = (x, y, w, color, struck) => {
    c.strokeStyle = 'rgba(120,90,50,.35)';
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(x - 14, y + 24); c.lineTo(x + 370, y + 24); c.stroke();
    c.strokeStyle = color;
    c.lineWidth = 4.5;
    c.lineJoin = c.lineCap = 'round';
    c.beginPath();
    for (let k = 0; k <= w / 9; k++) {
      if (k && k % 9 === 0) { c.moveTo(x + k * 9, y); continue; }
      const px = x + k * 9 + rnd() * 6, py = y - 15 + rnd() * 30;
      if (k) c.lineTo(px, py); else c.moveTo(px, py);
    }
    c.stroke();
    if (!struck) return;
    c.strokeStyle = '#8b2f38';
    c.lineWidth = 6;
    c.beginPath(); c.moveTo(x - 8, y + 4 - rnd() * 8); c.lineTo(x + w + 14, y - 4 + rnd() * 8); c.stroke();
  };
  for (let k = 0; k < 8; k++) row(76, 80 + k * 74, 200 + rnd() * 120, '#6b5a45', true);
  for (let k = 0; k < 6; k++) row(588, 80 + k * 74, 210 + rnd() * 110, '#6b5a45', true);
  row(588, 80 + 6 * 74, 270, '#16100c', false);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const root = new THREE.Group();
  const cover = ownMesh(new THREE.BoxGeometry(0.98, 0.03, 0.68).translate(0, 0.015, 0), new THREE.MeshStandardMaterial({ color: 0x5e2028, roughness: 0.9 }));
  const page = ownMesh(new THREE.PlaneGeometry(0.94, 0.625).rotateX(-Math.PI / 2).translate(0, 0.036, 0), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
  page.receiveShadow = true;
  root.add(cover, page);
  return root;
}

/** 會動的馬車：車身和四個輪子分開，車頭朝 +z。userData.wheels 由演出轉動，userData.body 用來顛簸。body 是車身的幾何（車頭朝 -z） */
function buildWagon(body = wagonGeometry(false)) {
  const root = new THREE.Group(), { radius, x, z } = WAGON_WHEEL;
  const part = (geometry) => {
    const mesh = new THREE.Mesh(geometry, propMaterial());
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };
  const wheels = [-1, 1].flatMap((a) => [-1, 1].map((b) => {
    const mesh = part(merge(wheel(radius, 0, 0)).translate(0, -radius, 0));
    mesh.position.set(a * x, radius, b * z);
    return mesh;
  }));
  root.userData = { body: part(body.rotateY(Math.PI)), wheels, radius };
  return root;
}

/** 營火：一圈石頭圍著靠成錐形的木柴。地上的火光是一片疊加的光暈，不用真的燈（燈的數量一變，所有材質都要重新編譯） */
function buildCampfire() {
  const root = new THREE.Group(), flame = (r, h, [x, y, z]) => mapTo(new THREE.ConeGeometry(r, h, 6).translate(x, y + h / 2, z), 'flame');
  const fire = new THREE.Mesh(merge([
    ...Array.from({ length: 10 }, (_, k) => { const a = k * Math.PI / 5; return mapTo(new THREE.BoxGeometry(0.3, 0.2 + 0.05 * (k % 2), 0.26).rotateY(a).translate(0.74 * Math.sin(a), 0.1, 0.74 * Math.cos(a)), 'stone'); }),
    mapTo(new THREE.CylinderGeometry(0.58, 0.58, 0.1, 10).translate(0, 0.05, 0), 'coals'),
    ...Array.from({ length: 5 }, (_, k) => mapTo(new THREE.BoxGeometry(0.13, 0.9, 0.13).rotateX(-0.6).translate(0, 0.38, 0.22).rotateY(k * Math.PI * 0.4), 'bark')),
    flame(0.26, 0.85, [0, 0.22, 0]), flame(0.15, 0.6, [0.18, 0.2, 0.1]), flame(0.14, 0.52, [-0.14, 0.2, -0.14]),
  ]), propMaterial());
  fire.castShadow = true;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, 0.04, 0), glowMaterial());
  root.add(glow, fire);
  return root;
}

/** 橫在路上燒著的倒木（新手關的路障），沿 x 軸躺著。userData：flames 火焰、glow 地上的火光 */
export function buildBurningTree(length) {
  const root = new THREE.Group(), flames = new THREE.Group(), half = length / 2;
  const flame = (r, h, x, z) => mapTo(new THREE.ConeGeometry(r, h, 6).translate(x, h / 2, z), 'flame');
  const branch = (x, side, tilt) => mapTo(new THREE.CylinderGeometry(0.06, 0.13, 1.3, 6).translate(0, 0.65, 0).rotateX(side * tilt).translate(x, 0.5, 0), 'bark');
  const body = new THREE.Mesh(merge([
    ...lie(trunk(0.46, length), 0, 0.44, 0),
    ...Array.from({ length: Math.ceil(length / 1.3) }, (_, k) => branch(-half + 0.7 + k * 1.3, k % 2 ? 1 : -1, 0.5 + 0.25 * (k % 3))),
  ]), propMaterial());
  body.castShadow = body.receiveShadow = true;
  const fire = [];
  for (let x = -half + 0.5, k = 0; x < half; x += 0.75, k++) {
    fire.push(flame(0.24, 0.75 + 0.3 * (k % 3), x, 0.12 * (k % 2 ? 1 : -1)), flame(0.15, 0.55 + 0.15 * (k % 2), x + 0.3, 0.3 * (k % 2 ? -1 : 1)));
  }
  flames.position.y = 0.62;
  flames.add(new THREE.Mesh(merge(fire), propMaterial()));
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(length + 4, 7).rotateX(-Math.PI / 2).translate(0, 0.05, 0), glowMaterial());
  root.add(body, flames, glow);
  Object.assign(root.userData, { flames, glow });
  return root;
}

let groundGlow = null;
function glowMaterial() {
  if (groundGlow) return groundGlow;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d'), fade = c.createRadialGradient(64, 64, 4, 64, 64, 64);
  for (const [at, alpha] of [[0, 0.55], [0.4, 0.24], [1, 0]]) fade.addColorStop(at, `rgba(255,150,62,${alpha})`);
  c.fillStyle = fade;
  c.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return (groundGlow = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
}

const cloths = new Map();
/** 陣營布料：旗子的底色、兩側滾邊與中間的徽記（和事件橫幅同一個圖案）。每個陣營一份，貨車之間共用 */
function clothMaterial(faction) {
  if (cloths.has(faction)) return cloths.get(faction);
  const { flag, stripe } = TROOP_COLORS[faction], css = (c) => `#${c.toString(16).padStart(6, '0')}`;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const c = canvas.getContext('2d');
  c.fillStyle = css(flag);
  c.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const edge = () => { c.fillStyle = css(stripe); for (const x of [5, 115]) c.fillRect(x, 0, 8, 128); };
  edge();
  const img = new Image();
  img.onload = () => { c.drawImage(img, 7 * 4, 6 * 4, 34 * 4, 32 * 4, 14, 17, 100, 94); edge(); map.needsUpdate = true; }; // 只取旗面中間的徽記
  img.src = `data:image/svg+xml,${encodeURIComponent(eventMark('', [faction]).svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"'))}`;
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide });
  cloths.set(faction, material);
  return material;
}

/** 押運貨車的車身：平頂的木箱，外面箍鐵條，車尾一把大鎖，車頭一盞燈。車頭朝 -z，底盤和篷布馬車一樣 */
function cargoBodyGeometry() {
  const parts = [
    ...[-0.5, 0.5].map((z) => box('beam', [1.44, 0.1, 0.1], [0, 0.4, z])), box('beam', [0.5, 0.2, 1.3], [0, 0.5, 0]),
    box('planks', [1.16, 0.82, 1.72], [0, 0.98, 0]),
    box('beam', [1.28, 0.08, 1.86], [0, 0.58, 0]), box('beam', [1.3, 0.09, 1.88], [0, 1.43, 0]),
    // 四角的鐵包角，前後兩道鐵箍繞過車頂
    ...[-0.58, 0.58].flatMap((x) => [-0.86, 0.86].map((z) => box('iron', [0.11, 0.82, 0.11], [x, 0.98, z]))),
    ...[-0.72, 0.72].flatMap((z) => [box('iron', [1.34, 0.04, 0.12], [0, 1.49, z]), ...[-0.6, 0.6].map((x) => box('iron', [0.05, 0.84, 0.12], [x, 0.98, z]))]),
    // 車尾：門縫、橫閂與鎖
    box('hole', [0.03, 0.72, 0.02], [0, 0.98, 0.87]), box('iron', [1.1, 0.1, 0.05], [0, 1.04, 0.89]), box('gold', [0.2, 0.2, 0.09], [0, 0.94, 0.94]),
    // 車頭：駕駛座與燈
    box('planks', [1.1, 0.07, 0.34], [0, 0.82, -1.04]), box('beam', [1.1, 0.06, 0.1], [0, 0.6, -1.16]),
    box('iron', [0.06, 0.06, 0.24], [0.42, 1.4, -1.02]), box('flame', [0.13, 0.17, 0.13], [0.42, 1.25, -1.1]), ...[1.15, 1.35].map((y) => box('iron', [0.18, 0.04, 0.18], [0.42, y, -1.1])),
    // 旗桿
    mapTo(new THREE.CylinderGeometry(0.03, 0.035, 1.9, 6).translate(-0.5, 1.6, 0.98), 'beam'), box('beam', [0.05, 0.05, 0.72], [-0.5, 2.5, 1.26]),
    ...[-1, 1].map((s) => box('beam', [0.08, 0.08, 0.62], [s * 0.26, 0.33, -1.02], -0.85)), // 車轅
  ];
  return merge(parts);
}

/**
 * 事件的押運貨車，和地圖上的篷布馬車區別：車頂的披布與車尾的旗子是 faction 的顏色與徽記。
 * 朝向與 userData 和 buildProp('wagon') 一樣。
 */
export function buildCargoWagon(faction) {
  const root = buildWagon(cargoBodyGeometry()), { body } = root.userData;
  const plane = (w, h) => new THREE.PlaneGeometry(w, h);
  const plain = (g) => { const { uv } = g.attributes; for (let k = 0; k < uv.count; k++) uv.setY(k, 0.02); return g; }; // 垂在兩側的只有底色與滾邊
  const cloth = new THREE.Mesh(merge([
    plane(1.1, 1.36).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 1.52, 0),
    ...[-1, 1].map((s) => plain(plane(1.1, 0.5)).rotateY(s * Math.PI / 2).translate(s * 0.68, 1.27, 0)),
    plane(0.62, 0.8).rotateY(-Math.PI / 2).translate(0.5, 2.08, -1.28),
  ]), clothMaterial(faction));
  cloth.castShadow = cloth.receiveShadow = true;
  body.add(cloth);
  return root;
}

/** 提燈：鐵架、會亮的燈芯與光暈。原點在燈的中心 */
function buildLantern(size = 1) {
  const root = new THREE.Group(), lit = new THREE.Group();
  const frame = new THREE.Mesh(merge([
    box('iron', [0.2, 0.03, 0.2], [0, -0.14, 0]), box('iron', [0.22, 0.04, 0.22], [0, 0.14, 0]), box('iron', [0.05, 0.08, 0.05], [0, 0.19, 0]),
    ...[-0.085, 0.085].flatMap((x) => [-0.085, 0.085].map((z) => box('iron', [0.02, 0.27, 0.02], [x, 0, z]))),
  ]), propMaterial());
  frame.castShadow = true;
  lit.add(ownMesh(new THREE.BoxGeometry(0.13, 0.22, 0.13), new THREE.MeshBasicMaterial({ color: 0xffd890, toneMapped: false, fog: false })));
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d'), glow = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, alpha] of [[0, 0.8], [0.25, 0.32], [0.6, 0.08], [1, 0]]) glow.addColorStop(at, `rgba(255,190,100,${alpha})`);
  c.fillStyle = glow;
  c.fillRect(0, 0, 64, 64);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
  halo.userData.ownMaterial = true;
  halo.scale.setScalar(2.2);
  lit.add(halo);
  root.add(frame, lit);
  root.scale.setScalar(size);
  root.userData.lamp = lit;
  return root;
}

const RAIL = 0.1; // 舷牆厚度
/** 船殼：沿長度取幾個斷面，每一格貼一塊木板。width(t)、sheer(t)：t 從船尾 -1 到船頭 1 */
function hullGeometry(half, width, sheer) {
  const rows = [[-0.7, 0.6], [0.35, 0.86], [1.15, 0.97], [null, 1]], cols = 14, parts = []; // 每一排：[高度（null = 舷緣）, 寬度比例]
  const rake = (t) => 0.3 * Math.max(0, (t - 0.7) / 0.3) ** 2; // 船頭越往上越往前伸
  const point = (t, [y, k], side, inset = 0) => { const h = y ?? sheer(t); return [side * Math.max(0, width(t) * k - inset), h, t * half + h * rake(t)]; };
  const quad = (a, b, c, d, area) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    parts.push(mapTo(g, area));
  };
  for (let c = 0; c < cols; c++) {
    const t0 = -1 + 2 * c / cols, t1 = -1 + 2 * (c + 1) / cols;
    for (let r = 0; r < rows.length - 1; r++) {
      quad(point(t0, rows[r], 1), point(t0, rows[r + 1], 1), point(t1, rows[r + 1], 1), point(t1, rows[r], 1), r === 2 ? 'beam' : 'planks');
      quad(point(t1, rows[r], -1), point(t1, rows[r + 1], -1), point(t0, rows[r + 1], -1), point(t0, rows[r], -1), r === 2 ? 'beam' : 'planks');
    }
    for (const side of [1, -1]) {
      const [a, b] = side > 0 ? [t0, t1] : [t1, t0], [low, top] = rows.slice(-2); // 和外側用同樣的頂點順序，兩面才會平行，內側不會穿出去
      quad(point(a, low, side, RAIL), point(a, top, side, RAIL), point(b, top, side, RAIL), point(b, low, side, RAIL), 'planks'); // 舷牆內側
      quad(point(a, top, side), point(a, top, side, RAIL), point(b, top, side, RAIL), point(b, top, side), 'beam'); // 舷緣
    }
    const deck = [SHIP.deck, 0.97];
    quad(point(t0, deck, -1, RAIL / 2), point(t1, deck, -1, RAIL / 2), point(t1, deck, 1, RAIL / 2), point(t0, deck, 1, RAIL / 2), 'planks'); // 甲板
  }
  // 船首柱：順著船頭的斜度，封住左右船殼的接縫
  const foot = -0.75, head = sheer(1) + 0.22, stem = new THREE.BoxGeometry(0.34, head - foot, 0.36).translate(0, (head + foot) / 2, half - 0.06), at = stem.attributes.position;
  for (let i = 0; i < at.count; i++) at.setZ(i, at.getZ(i) + at.getY(i) * rake(1));
  stem.computeVertexNormals();
  parts.push(mapTo(stem, 'beam'));
  for (let r = 0; r < rows.length - 1; r++) quad(point(-1, rows[r], -1), point(-1, rows[r + 1], -1), point(-1, rows[r + 1], 1), point(-1, rows[r], 1), 'planks'); // 船尾
  return parts;
}

/**
 * 接應船：有船艙、桅杆與篷頂的河船，船頭在 +z，原點在水線。
 * 篷頂底下三面是全黑的，只有 +x 那側打開，站在裡面的人（cutscenes.js 用 ride 放在 SHIP.deck 高度）只看得到模糊的輪廓。
 * userData.lamp 是船頭會熄滅的燈火
 */
const SHIP = { half: 9.5, beam: 2.9, deck: 1.3, hold: [-4.4, 3], roof: 3.75 };
function buildShip() {
  const root = new THREE.Group(), { half, beam, deck, hold: [z0, z1], roof } = SHIP;
  const width = (t) => Math.max(0.12, beam * (t > 0 ? 1 - t ** 2.8 : 1 - 0.3 * t * t)), sheer = (t) => 2 + 0.85 * t * t + (t > 0 ? 0.6 * t ** 4 : 0);
  const long = z1 - z0, mid = (z0 + z1) / 2;
  const post = (x, z, top, r = 0.13) => box('beam', [r, top - deck, r], [x, (top + deck) / 2, z]);
  const hull = new THREE.Mesh(merge([
    ...hullGeometry(half, width, sheer),
    // 船尾艙與艙頂欄杆
    box('planks', [4.2, 2.3, 3.4], [0, deck + 1.15, -6.6]), box('beam', [4.7, 0.16, 3.9], [0, deck + 2.38, -6.6]),
    ...[-2.1, 2.1].flatMap((x) => [box('beam', [0.1, 0.1, 3.6], [x, deck + 3.1, -6.6]), ...[-8.2, -6.6, -5].map((z) => box('beam', [0.1, 0.75, 0.1], [x, deck + 2.75, z]))]),
    // 篷頂：往開口那側低下來，把裡面遮暗
    mapTo(new THREE.BoxGeometry(5.9, 0.12, long + 0.9).rotateZ(-0.09).translate(0.15, roof, mid), 'bark'),
    ...[z0, mid, z1].map((z) => post(2.55, z, roof - 0.2)), box('beam', [0.14, 0.2, long + 0.8], [2.75, roof - 0.32, mid]),
    // 桅杆、橫桁與捲起來的帆
    box('beam', [0.3, 10, 0.3], [0, deck + 5, 4.3]), box('beam', [6.6, 0.18, 0.18], [0, 9.1, 4.3]),
    mapTo(new THREE.CylinderGeometry(0.34, 0.34, 6, 8).rotateZ(Math.PI / 2).translate(0, 8.78, 4.42), 'linen'),
    // 船頭的燈柱與甲板上的貨
    box('beam', [0.14, 2.4, 0.14], [0, 3.6, half - 1.6]), box('beam', [0.1, 0.1, 1], [0, 4.75, half - 1.2]),
    box('crate', [0.9, 0.9, 0.9], [-0.9, deck + 0.45, 5.6]), box('crate', [0.7, 0.7, 0.7], [0.5, deck + 0.35, 5.9]),
  ]), propMaterial().clone());
  hull.material.side = THREE.DoubleSide;
  hull.userData.ownMaterial = true;
  hull.castShadow = hull.receiveShadow = true;
  const black = new THREE.MeshBasicMaterial({ color: 0x030408, fog: false, side: THREE.DoubleSide });
  const dark = (w, h, x, y, z, turn = 0) => { const m = ownMesh(new THREE.PlaneGeometry(w, h).rotateY(turn), black); m.position.set(x, y, z); root.add(m); };
  const under = (x) => roof - 0.09 * (x - 0.15) - 0.09; // 篷頂是斜的，背板上緣貼著它的底面，才不會穿出去
  dark(long + 0.4, under(-1.7) - deck, -1.7, (under(-1.7) + deck) / 2, mid, Math.PI / 2);
  for (const z of [z0 - 0.2, z1 + 0.2]) {
    const side = new THREE.Shape([[-1.7, deck], [2.45, deck], [2.45, under(2.45)], [-1.7, under(-1.7)]].map(([x, y]) => new THREE.Vector2(x, y)));
    const m = ownMesh(new THREE.ShapeGeometry(side), black);
    m.position.z = z;
    root.add(m);
  }
  const floor = ownMesh(new THREE.PlaneGeometry(4.2, long).rotateX(-Math.PI / 2), black);
  floor.position.set(0.4, deck + 0.02, mid);
  const lantern = buildLantern(1.7);
  lantern.position.set(0, 4.35, half - 0.8);
  root.add(hull, floor, lantern);
  root.userData.lamp = lantern.userData.lamp;
  return root;
}

const STAGE_BUILDS = { ship: buildShip, lantern: () => buildLantern(), daylight: buildDaylight, ledger: buildLedger, campfire: buildCampfire, wagon: () => buildWagon() };

/** 演出用：單獨一件道具，朝向 +z（馬車的車頭轉到 +z） */
export function buildProp(kind) {
  if (STAGE_BUILDS[kind]) return STAGE_BUILDS[kind]();
  const geometry = (STAGE_MODELS[kind] ?? MODELS[kind])();
  const mesh = new THREE.Mesh(geometry, propMaterial());
  mesh.castShadow = mesh.receiveShadow = true;
  const root = new THREE.Group();
  root.add(mesh);
  return root;
}

/** 由這個檔案負責畫的道具種類 */
export const TEXTURED_PROPS = new Set(Object.keys(MODELS));

/** items：[{ x, y, z, yaw }]（公尺，y＝地面高度） */
export function addTexturedProps(scene, kind, items) {
  if (!items.length) return;
  const mesh = new THREE.InstancedMesh(MODELS[kind](), propMaterial(), items.length);
  const matrix = new THREE.Matrix4();
  items.forEach(({ x, y, z, yaw }, k) => mesh.setMatrixAt(k, matrix.makeRotationY(yaw).setPosition(x, y, z)));
  mesh.name = `prop-${kind}`;
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
