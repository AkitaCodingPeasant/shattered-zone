import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { COLORS, COMMON_HAIR, DEFAULT_LOOK, colorIndex } from '../data/appearance.js';

export const HAIR_STYLES = {
  cropped: '平頭',
  sidePart: '側分短髮',
  tousled: '亂短髮',
  hoodTousled: '碎瀏海短髮',
  tied: '後梳束髮',
  shoulder: '肩長髮',
  parted: '中分長髮',
  ronin: '雙鬢馬尾',
  slickback: '後梳油頭',
};

/** 角色專用、不開放給玩家選的髮型：低束髮（德里克）、被鹿角撥開的長髮（凱隆）、凌亂的側分（艾爾） */
const NPC_STYLES = ['lowTied', 'antlered', 'sweptMessy'];
export const hasHairStyle = (style) => Object.hasOwn(HAIR_STYLES, style) || NPC_STYLES.includes(style);

/** 一般角色隨機用的髮色。玩家能選的更多，序號共用（data/appearance.js） */
export const HAIR_COLORS = COLORS.hair.slice(0, COMMON_HAIR);

/** 玩家預設的髮型與髮色序號，可以在藏身處的鏡子換 */
export const PLAYER_HAIR = { style: DEFAULT_LOOK.hairStyle, color: colorIndex('hair', DEFAULT_LOOK.hair) };

const geometryByStyle = new Map();
const materialByColor = new Map();
let tie;
const TIES = { ronin: [0, 0.083, -0.332], tied: [0, 0.092, -0.335], lowTied: [0, -0.115, -0.318] }; // 綁髮帶的位置

function surface(positions, index) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// 以頭部為基準，+z 是額頭。邊緣內縮進頭皮，讓髮際線貼合球形頭部。
// even：從頭頂到這個角度，各方位的網格間距相同，髮際線有轉角時才不會拉出摺痕。
function scalp(rim, height = 1, relief = null, even = 0) {
  const positions = [], index = [];
  const sides = relief ? 80 : 40;
  const rows = relief ? 28 : 14;
  for (let row = 0; row <= rows; row++) {
    for (let side = 0; side < sides; side++) {
      const a = side * Math.PI * 2 / sides;
      const k = row / rows;
      const polar = Math.max(0.001, !even ? rim(a) * k
        : k < 0.5 ? even * k * 2 : THREE.MathUtils.lerp(even, rim(a), k * 2 - 1));
      const dx = Math.sin(polar) * Math.sin(a);
      const dy = Math.cos(polar) * height;
      const dz = Math.sin(polar) * Math.cos(a);
      let r = row === rows ? 0.294 : 0.314;
      if (relief && row < rows) r += relief(dx * r, dy * r, dz * r, polar, a);
      positions.push(r * dx, r * dy, r * dz);
      if (row) {
        const current = row * sides + side;
        const neighbor = row * sides + (side + sides - 1) % sides;
        index.push(neighbor - sides, neighbor, current - sides, current - sides, neighbor, current);
      }
    }
  }
  return surface(positions, index);
}

// 三道髮流從髮際往後收攏，在馬尾綁點前併回髮面。
function roninHairFlow(x, y, z) {
  const progress = THREE.MathUtils.clamp((0.269 - z) / 0.579, 0, 1);
  const spacing = THREE.MathUtils.lerp(0.12, 0.043, progress);
  const width = THREE.MathUtils.lerp(0.049, 0.026, progress);
  const fade = Math.sin(Math.PI * progress) ** 0.8 * THREE.MathUtils.smoothstep(y, 0.067, 0.19);
  let relief = 0;
  for (const line of [-1, 0, 1]) {
    const across = (x - line * spacing) / width;
    relief += Math.max(0, 1 - across ** 2) ** 2;
  }
  return 0.02 * fade * relief;
}

// 油頭的髮際線：橫過額頭（中央淺美人尖、兩側額角後退），到太陽穴轉角，沿鬢角垂直往下接鬍子，再繞到後頸。
const SIDEBURN = 1; // 鬢角前緣的方位角
const sideAngle = (a) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
const foreheadLine = (side) => 0.98 + 0.08 * Math.exp(-((side / 0.22) ** 2)) - 0.05 * Math.exp(-(((side - 0.68) / 0.2) ** 2));
const napeLine = (side) => 1.93 + 0.3 * THREE.MathUtils.smoothstep(side, 1.5, 2.8);
function slickbackRim(a) {
  const side = sideAngle(a);
  const down = THREE.MathUtils.smoothstep(side, SIDEBURN - 0.07, SIDEBURN + 0.07);
  return THREE.MathUtils.lerp(foreheadLine(side), napeLine(side), down) + 0.025 * Math.cos(a * 16);
}

// 梳痕從額頭順著頭頂往後，兩側的梳痕斜向耳後。
// 厚度看離髮際線多遠：邊緣貼著頭皮，避免像盔緣一樣厚，越往後越蓬。
function slickbackFlow(x, y, z, polar, a) {
  const side = sideAngle(a);
  const above = Math.max(0, foreheadLine(Math.min(side, SIDEBURN)) - polar);
  const behind = Math.max(0, side - SIDEBURN) * Math.sin(polar);
  const edge = side < SIDEBURN ? above : Math.min(napeLine(side) - polar, Math.hypot(above, behind));
  const body = THREE.MathUtils.smoothstep(edge, 0, 0.42);
  const top = THREE.MathUtils.smoothstep(y, 0.02, 0.2);
  const line = x * 62 + (1 - top) * (y * 46 - z * 16) * Math.sign(x || 1);
  const comb = (0.5 + 0.5 * Math.cos(line)) ** 0.6;
  // 前額後方蓬起，往後腦收平
  const lift = 0.026 * top * THREE.MathUtils.smoothstep(z, -0.12, 0.12);
  return lift * body + THREE.MathUtils.lerp(0.009, 0.02, body) * comb - 0.017 * (1 - body) - 0.006 * body;
}

// 橢圓截面的髮束沿曲線收尖，順著梳髮方向做出表面起伏。
export function strand(coords, width, depth) {
  const path = new THREE.CatmullRomCurve3(coords.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const rows = 10, sides = 10;
  const frame = path.computeFrenetFrames(rows, false);
  const positions = [], index = [];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows, p = path.getPointAt(t);
    const taper = Math.max(0.023, Math.sin(Math.PI * t) ** 0.64 * (1.13 - 0.42 * t));
    const u = frame.normals[row], v = frame.binormals[row];
    for (let side = 0; side <= sides; side++) {
      const a = side * 2 * Math.PI / sides;
      const s = Math.cos(a) * width * taper, b = Math.sin(a) * depth * taper;
      positions.push(p.x + s * u.x + b * v.x, p.y + s * u.y + b * v.y, p.z + s * u.z + b * v.z);
      if (row && side) {
        const i = row * (sides + 1) + side, prev = i - sides - 1;
        index.push(prev - 1, prev, i - 1, prev, i, i - 1);
      }
    }
  }
  return surface(positions, index);
}

// ---------- 短髮與束髮共用 ----------
const { smoothstep, lerp } = THREE.MathUtils;
/** 髮際線：額頭 front、鬢角 side、後頸 nape（從頭頂往下的角度），wave 是髮尾的起伏 */
const hairline = (front, side, nape, wave = 0) => (a) => {
  const s = sideAngle(a);
  const burn = lerp(front, side, smoothstep(s, 0.85, 1.12));
  return lerp(burn, nape, smoothstep(s, 1.6, 2.7)) + wave * Math.cos(a * 13);
};
/** 貼著頭的點：方位角 a（0 額頭、正值往 +x）、從頭頂往下的角度 polar、離頭心的距離 r */
const on = (a, polar, r) => [r * Math.sin(polar) * Math.sin(a), r * Math.cos(polar), r * Math.sin(polar) * Math.cos(a)];
export const lock = (points, width, depth) => strand(points.map((p) => on(...p)), width, depth);
/** 邊緣收薄、上方蓬起，加上沿 line 方向的梳痕 */
const combed = (rim, body, comb, line) => (x, y, z, polar, a) => {
  const inside = smoothstep(rim(a) - polar, 0, 0.4);
  return body * inside + comb * (0.3 + 0.7 * inside) * (0.5 + 0.5 * Math.cos(line(x, y, z, a))) ** 0.7 - 0.014 * (1 - inside);
};
const SIDE_PART = hairline(1.02, 1.6, 2.02, 0.012), TOUSLED = hairline(1.1, 1.62, 2.02, 0.03);
const TIED = hairline(1.0, 1.55, 1.98, 0.01), LOW_TIED = hairline(1.0, 1.78, 2.2, 0.01), FRINGE = hairline(1.14, 1.66, 2.05, 0.02);

const CROWN = 0.375; // 頭頂圓弧的半徑
/** 凌亂側分的輪廓：兩側往外蓬的部分收窄，頭頂往同一個圓弧靠攏（凸的壓低、分線的凹處補起）再略為拉高。艾爾的白髮（airModel.js）也要套用，才會貼著黑髮 */
export function shapeSwept(geometry) {
  const pos = geometry.attributes.position, p = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const r = p.length(), side = (p.x / r) ** 2, extra = Math.max(0, r - 0.314);
    const narrowed = r - extra * 0.35 * side, top = smoothstep(p.y / r, 0.3, 0.75);
    p.multiplyScalar(lerp(narrowed, CROWN + (narrowed - CROWN) * 0.35, top) / r);
    p.y *= 1 + 0.14 * smoothstep(p.y, 0, 0.32);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}
const SWEPT = hairline(1.06, 1.68, 2.16, 0.02);
const ANTLERED = hairline(0.74, 1.62, 2.15, 0.008);
/** 貼在額頭表面的一點 */
const bangAt = (x, h) => [x, h, Math.sqrt(Math.max(0.004, 0.317 ** 2 - x * x - h * h))];

const BUILD = {
  cropped: () => [scalp((a) => 1.02 + 0.47 * (1 - Math.cos(a)) / 2, 0.995)],
  // 分線在左邊，前髮往右斜梳，兩側服貼
  sidePart: () => [
    scalp(SIDE_PART, 1.02, (x, y, z, polar, a) => {
      const groove = Math.exp(-(((x + 0.115) / 0.018) ** 2)) * smoothstep(y, 0.15, 0.24) * smoothstep(z, -0.16, -0.02);
      return combed(SIDE_PART, 0.012, 0.011, (px, py, pz) => (py > 0.2 ? pz * 60 + px * 22 : py * 58 - pz * 22))(x, y, z, polar, a) - 0.022 * groove;
    }, 0.8),
    strand([[-0.098, 0.262, 0.168], [-0.01, 0.302, 0.19], [0.122, 0.25, 0.212], [0.222, 0.14, 0.196], [0.262, 0.045, 0.142]], 0.066, 0.042),
    strand([[-0.1, 0.288, 0.108], [0.01, 0.336, 0.112], [0.15, 0.284, 0.118], [0.25, 0.165, 0.092], [0.284, 0.05, 0.03]], 0.068, 0.042),
    strand([[-0.1, 0.298, 0.03], [0.02, 0.338, 0.015], [0.156, 0.274, -0.018], [0.246, 0.145, -0.072], [0.262, 0.02, -0.13]], 0.07, 0.04),
    strand([[-0.09, 0.29, -0.055], [0.02, 0.312, -0.102], [0.126, 0.225, -0.18], [0.168, 0.07, -0.25]], 0.07, 0.038),
    // 分線另一側往後梳
    strand([[-0.13, 0.262, 0.132], [-0.2, 0.236, 0.045], [-0.224, 0.176, -0.082], [-0.186, 0.065, -0.226]], 0.054, 0.032),
    strand([[-0.196, 0.186, 0.142], [-0.262, 0.142, 0.03], [-0.262, 0.07, -0.098], [-0.2, -0.03, -0.222]], 0.048, 0.028),
  ],
  // 髮束從兜帽開口後方伸出，中央髮尖落在兩眼之間。
  hoodTousled: () => [
    scalp(FRINGE, 1.04, combed(FRINGE, 0.006, 0.009, (x, y, z, a) => a * 15), 0.8),
    strand([[-0.106, 0.254, 0.153], [-0.052, 0.19, 0.268],
      [0.015, 0.124, 0.305], [-0.019, 0.039, 0.319]], 0.071, 0.05),
    strand([[0.032, 0.273, 0.144], [0.067, 0.205, 0.251],
      [0.108, 0.152, 0.282], [0.175, 0.094, 0.285]], 0.065, 0.052),
    strand([[-0.036, 0.258, 0.163], [-0.116, 0.181, 0.255],
      [-0.137, 0.123, 0.281], [-0.185, 0.066, 0.258]], 0.062, 0.048),
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.113, 0.236, 0.149], [s * 0.192, 0.14, 0.207],
        [s * 0.207, 0.057, 0.222], [s * 0.182, -0.057, 0.254]], 0.057, 0.046),
      strand([[s * 0.18, 0.185, 0.124], [s * 0.243, 0.031, 0.158],
        [s * 0.217, -0.123, 0.204]], 0.058, 0.041),
    ]),
  ],
  // 一束束往外翹的亂髮：頭頂、額前、兩側與後腦分層
  tousled: () => [
    scalp(TOUSLED, 1.03, combed(TOUSLED, 0.004, 0.008, (x, y, z, a) => a * 12), 0.8),
    ...[[-0.62, 1.2, 0.35], [-0.2, 1.16, 0.3], [0.2, 1.2, -0.32], [0.62, 1.13, 0.2]].map(([a, tip, bend]) =>
      lock([[a * 0.5, 0.3, 0.315], [a * 0.85, 0.72, 0.342], [a + bend * 0.4, tip - 0.14, 0.342], [a + bend, tip + 0.04, 0.334]], 0.064, 0.04)),
    ...[-1, 1].flatMap((s) => [
      lock([[s * 0.95, 0.42, 0.315], [s * 1.12, 0.95, 0.34], [s * 1.16, 1.35, 0.345], [s * 1.02, 1.66, 0.345]], 0.062, 0.038),
      lock([[s * 1.45, 0.42, 0.315], [s * 1.6, 0.98, 0.342], [s * 1.68, 1.4, 0.35], [s * 1.86, 1.72, 0.372]], 0.07, 0.04),
      lock([[s * 2.1, 0.45, 0.315], [s * 2.2, 1.05, 0.342], [s * 2.22, 1.55, 0.346], [s * 2.42, 1.93, 0.366]], 0.074, 0.042),
      lock([[s * 2.75, 0.5, 0.315], [s * 2.78, 1.12, 0.342], [s * 2.7, 1.68, 0.344], [s * 2.86, 2.08, 0.356]], 0.074, 0.042),
    ]),
    lock([[Math.PI, 0.3, 0.315], [3.2, 0.85, 0.35], [3.1, 1.35, 0.352], [3.25, 1.75, 0.374]], 0.078, 0.044),
    // 蓋住頭頂的短髮束，順著外層往下長
    ...[[-0.4, 0.95], [0.5, 1.02], [1.35, 0.9], [2.3, 1.0], [3.3, 0.95], [4.4, 0.92]].map(([a, tip]) =>
      lock([[a + 2.6, 0.2, 0.325], [a + 0.5, 0.12, 0.348], [a, 0.5, 0.366], [a + 0.22, tip, 0.378]], 0.066, 0.036)),
  ],
  // 凌亂的側分：分線在主手側，長瀏海斜過額頭往副手側垂，另一側短；髮尾微彎，後面蓋到頸子
  sweptMessy: () => [
    scalp(SWEPT, 1.04, (x, y, z, polar, a) => combed(SWEPT, 0.01, 0.01, (px, py, pz, pa) => pa * 13)(x, y, z, polar, a)
      - 0.02 * Math.exp(-(((x - 0.1) / 0.02) ** 2)) * smoothstep(y, 0.15, 0.24) * smoothstep(z, -0.1, 0.02), 0.8),
    // 長側：由分線往副手側掃，一層疊一層
    lock([[0.36, 0.4, 0.352], [0.08, 0.66, 0.374], [-0.3, 0.92, 0.382], [-0.6, 1.18, 0.374], [-0.66, 1.46, 0.352]], 0.074, 0.04),
    lock([[0.36, 0.52, 0.33], [0.14, 0.8, 0.37], [-0.12, 1.02, 0.374], [-0.32, 1.28, 0.362], [-0.24, 1.49, 0.345]], 0.058, 0.034),
    lock([[0.36, 0.56, 0.33], [0.24, 0.84, 0.366], [0.08, 1.08, 0.366], [-0.03, 1.3, 0.354], [0.03, 1.49, 0.342]], 0.046, 0.028),
    lock([[0.4, 0.3, 0.352], [-0.2, 0.46, 0.366], [-0.68, 0.8, 0.382], [-0.98, 1.14, 0.382], [-1.0, 1.5, 0.364], [-0.86, 1.72, 0.352]], 0.076, 0.042),
    // 短側：往主手側落下，白髮夾在這兩束中間
    lock([[0.36, 0.36, 0.35], [0.74, 0.58, 0.366], [1.02, 0.9, 0.378], [1.12, 1.28, 0.368], [0.98, 1.62, 0.352]], 0.064, 0.038),
    lock([[0.4, 0.58, 0.33], [0.46, 0.82, 0.362], [0.52, 1.02, 0.364], [0.5, 1.2, 0.35]], 0.034, 0.024),
    // 頭頂往兩側與後方
    lock([[0.6, 0.3, 0.345], [-0.9, 0.3, 0.352], [-1.25, 0.7, 0.376], [-1.45, 1.06, 0.378], [-1.62, 1.44, 0.372]], 0.078, 0.042),
    lock([[0.1, 0.24, 0.345], [1.2, 0.46, 0.356], [1.42, 0.86, 0.374], [1.55, 1.24, 0.374], [1.72, 1.56, 0.376]], 0.074, 0.04),
    lock([[0.4, 0.14, 0.335], [-2.1, 0.4, 0.318], [-2.3, 0.78, 0.33], [-2.2, 1.14, 0.345], [-2.4, 1.52, 0.368]], 0.056, 0.048),
    lock([[0.6, 0.16, 0.335], [2.0, 0.4, 0.318], [2.25, 0.8, 0.33], [2.5, 1.16, 0.345], [2.3, 1.5, 0.368]], 0.056, 0.048),
    lock([[0, 0.1, 0.34], [3.1, 0.4, 0.318], [3.2, 0.8, 0.33], [3.05, 1.2, 0.345], [3.25, 1.56, 0.368]], 0.056, 0.048),
    // 兩側往外翹的幾根，左右長短不同
    lock([[-1.2, 0.95, 0.345], [-1.3, 1.25, 0.378], [-1.36, 1.5, 0.402], [-1.42, 1.64, 0.462]], 0.04, 0.028),
    lock([[-1.6, 1.15, 0.345], [-1.66, 1.48, 0.372], [-1.7, 1.72, 0.398], [-1.74, 1.84, 0.462]], 0.044, 0.03),
    lock([[-1.95, 0.9, 0.345], [-1.98, 1.2, 0.38], [-2.0, 1.4, 0.408], [-2.0, 1.5, 0.458]], 0.038, 0.026),
    lock([[1.3, 1.05, 0.345], [1.42, 1.36, 0.378], [1.5, 1.6, 0.402], [1.56, 1.74, 0.466]], 0.044, 0.03),
    lock([[1.75, 0.9, 0.345], [1.8, 1.16, 0.38], [1.84, 1.36, 0.406], [1.86, 1.46, 0.456]], 0.038, 0.026),
    // 鬢角與後頸，髮尾往外翹
    ...[-1, 1].flatMap((s) => [
      lock([[s * 1.2, 0.8, 0.32], [s * 1.3, 1.2, 0.352], [s * 1.26, 1.55, 0.35], [s * 1.12, 1.84, 0.348]], 0.052, 0.032),
      lock([[s * 1.65, 0.8, 0.32], [s * 1.75, 1.3, 0.352], [s * 1.72, 1.66, 0.348], [s * 1.9, 1.96, 0.372]], 0.066, 0.038),
      lock([[s * 2.15, 0.8, 0.32], [s * 2.2, 1.35, 0.352], [s * 2.28, 1.8, 0.346], [s * 2.12, 2.14, 0.37]], 0.07, 0.04),
      lock([[s * 2.65, 0.8, 0.32], [s * 2.7, 1.4, 0.352], [s * 2.62, 1.88, 0.346], [s * 2.8, 2.24, 0.366]], 0.07, 0.04),
    ]),
    lock([[Math.PI, 0.8, 0.32], [3.1, 1.4, 0.354], [3.22, 1.9, 0.348], [3.08, 2.3, 0.37]], 0.07, 0.04),
  ].map(shapeSwept),
  // 全部往後梳，在腦後綁成短馬尾，額前落下兩絡
  tied: () => [
    scalp(TIED, 1.03, combed(TIED, 0.012, 0.013, (x, y) => x * 52 * (1 + 0.5 * smoothstep(-y, -0.2, 0.05))), 0.8),
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.06, 0.27, 0.165], [s * 0.078, 0.326, 0.05], [s * 0.076, 0.3, -0.12], [s * 0.026, 0.13, -0.31]], 0.054, 0.028),
      strand([[s * 0.168, 0.218, 0.142], [s * 0.2, 0.244, 0.02], [s * 0.176, 0.2, -0.15], [s * 0.03, 0.105, -0.318]], 0.05, 0.027),
      strand([[s * 0.262, 0.098, 0.1], [s * 0.292, 0.102, -0.01], [s * 0.232, 0.095, -0.186], [s * 0.03, 0.08, -0.32]], 0.046, 0.026),
    ]),
    strand([[0, 0.095, -0.325], [0.008, 0.075, -0.405], [0.02, -0.03, -0.452], [0.01, -0.15, -0.43], [0.034, -0.245, -0.418]], 0.07, 0.052),
    strand([[0, 0.09, -0.33], [-0.03, 0.05, -0.4], [-0.05, -0.05, -0.425], [-0.07, -0.165, -0.418]], 0.046, 0.036),
    strand([[-0.15, 0.246, 0.15], [-0.216, 0.17, 0.212], [-0.246, 0.04, 0.214], [-0.226, -0.055, 0.226]], 0.032, 0.022),
    strand([[0.19, 0.212, 0.14], [0.238, 0.13, 0.186], [0.252, 0.03, 0.192]], 0.028, 0.02),
  ],
  // 後梳到頸後低低束起，長馬尾貼著背，額前只落下一綹
  lowTied: () => [
    scalp(LOW_TIED, 1.03, combed(LOW_TIED, 0.012, 0.012, (x, y) => x * 50 * (1 + 0.4 * smoothstep(-y, -0.2, 0.05))), 0.8),
    strand([[0.01, 0.262, 0.165], [0.012, 0.322, 0.06], [0.004, 0.318, -0.09], [0, 0.16, -0.27], [0, -0.09, -0.31]], 0.054, 0.03),
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.098, 0.25, 0.158], [s * 0.118, 0.302, 0.05], [s * 0.116, 0.27, -0.11], [s * 0.08, 0.1, -0.282], [s * 0.015, -0.095, -0.312]], 0.05, 0.028),
      strand([[s * 0.192, 0.196, 0.132], [s * 0.222, 0.212, 0.02], [s * 0.21, 0.14, -0.14], [s * 0.128, -0.005, -0.27], [s * 0.02, -0.105, -0.312]], 0.048, 0.027),
      strand([[s * 0.268, 0.085, 0.09], [s * 0.298, 0.075, -0.02], [s * 0.254, 0.005, -0.162], [s * 0.148, -0.08, -0.265], [s * 0.02, -0.12, -0.312]], 0.044, 0.026),
    ]),
    strand([[0, -0.11, -0.312], [0.004, -0.15, -0.37], [0.012, -0.28, -0.402], [-0.004, -0.42, -0.405], [0.016, -0.54, -0.42]], 0.066, 0.046),
    strand([[0.012, -0.11, -0.315], [0.034, -0.17, -0.375], [0.046, -0.29, -0.392], [0.05, -0.42, -0.408]], 0.04, 0.032),
    strand([[0.052, 0.27, 0.16], [0.118, 0.222, 0.232], [0.178, 0.12, 0.262], [0.196, 0.015, 0.254], [0.176, -0.055, 0.262]], 0.03, 0.021),
  ],
  // 及腰直髮：層次瀏海，遇到鹿角根部（stagArcherModel.js 的 ANTLER_ROOT）就分成內外兩道繞過去
  antlered: () => [
    scalp(ANTLERED, 1.05, combed(ANTLERED, 0.008, 0.01, (x) => x * 58), 0.7),
    // 兩角之間的瀏海，長短不一，露出眼睛
    ...[[-0.012, -0.03, -0.052, 0.074, 0.036], [0.016, 0.03, 0.022, 0.1, 0.034], [-0.03, -0.072, -0.106, 0.088, 0.036], [0.034, 0.076, 0.098, 0.066, 0.038],
      [0.004, -0.002, -0.014, 0.112, 0.036], [0.03, 0.054, 0.062, 0.084, 0.034], [-0.046, -0.09, -0.078, 0.116, 0.034]]
      .map(([x0, x1, x2, end, w]) => strand([bangAt(x0, 0.3), bangAt(x1, 0.235), bangAt((x1 + x2) / 2, 0.165), bangAt(x2, end)], w, 0.022)),
    ...[-1, 1].flatMap((s) => [
      // 內側長瀏海：從角根內側下來，貼著角根下方往外撥到臉側
      strand([bangAt(s * 0.04, 0.3), bangAt(s * 0.092, 0.225), bangAt(s * 0.112, 0.135), bangAt(s * 0.19, 0.075), [s * 0.258, -0.04, 0.184], [s * 0.262, -0.17, 0.19]], 0.034, 0.024),
      // 蓋住角根上緣的三束：內側繞下來、中間搭在角上、外側從角後落下
      strand([[s * 0.05, 0.302, 0.08], [s * 0.1, 0.272, 0.15], [s * 0.134, 0.238, 0.207], [s * 0.121, 0.188, 0.25], [s * 0.112, 0.125, 0.274]], 0.042, 0.026),
      strand([[s * 0.06, 0.305, 0.05], [s * 0.125, 0.272, 0.13], [s * 0.163, 0.24, 0.196], [s * 0.183, 0.224, 0.232], [s * 0.2, 0.214, 0.262]], 0.052, 0.026),
      strand([[s * 0.07, 0.302, 0.03], [s * 0.155, 0.268, 0.1], [s * 0.2, 0.236, 0.165], [s * 0.226, 0.196, 0.19], [s * 0.246, 0.11, 0.176]], 0.05, 0.028),
      // 角根上方與太陽穴的側瀏海，從鹿角後面落下
      strand([bangAt(s * 0.05, 0.302), bangAt(s * 0.125, 0.262), bangAt(s * 0.2, 0.2), bangAt(s * 0.258, 0.1), bangAt(s * 0.285, -0.03)], 0.042, 0.024),
      strand([bangAt(s * 0.05, 0.3), bangAt(s * 0.112, 0.25), bangAt(s * 0.168, 0.21), bangAt(s * 0.216, 0.13), bangAt(s * 0.24, 0.035)], 0.036, 0.022),
      // 外側主髮：從角根後方繞過，順著臉側垂到胸前
      strand([[s * 0.05, 0.318, 0.06], [s * 0.17, 0.268, 0.09], [s * 0.255, 0.165, 0.105], [s * 0.292, 0.02, 0.125], [s * 0.29, -0.18, 0.16], [s * 0.272, -0.46, 0.25]], 0.05, 0.036),
      strand([[s * 0.06, 0.32, 0], [s * 0.2, 0.252, 0.02], [s * 0.296, 0.09, 0.04], [s * 0.318, -0.14, 0.05], [s * 0.335, -0.4, 0.07], [s * 0.335, -0.57, 0.1]], 0.068, 0.046),
    ]),
    // 背後的直髮，髮尾齊平
    ...Array.from({ length: 9 }, (_, i) => {
      const a = (i - 4) * 0.34, x = Math.sin(a), z = -Math.cos(a), tail = 0.76 - 0.05 * Math.abs(i - 4) + 0.018 * (i % 2);
      return strand([[0.12 * x, 0.29, 0.12 * z], [0.292 * x, 0.08, 0.292 * z], [0.31 * x, -0.2, 0.33 * z], [0.31 * x, -0.48, 0.385 * z], [0.29 * x, -tail, 0.395 * z]], 0.078, 0.052);
    }),
  ],
  ronin: () => [
    // 額前留出完整髮際線，只在太陽穴兩側各留一束長髮。
    scalp((a) => 1.035 + 0.81 * (1 - Math.cos(a)) / 2 + 0.07 * Math.sin(a) ** 2, 1.065, roninHairFlow),
    ...[-1, 1].map((side) => strand([
      [side * 0.177, 0.211, 0.158], [side * 0.228, 0.091, 0.204],
      [side * 0.241, -0.075, 0.214], [side * 0.244, -0.273, 0.226], [side * 0.23, -0.411, 0.226],
    ], 0.057, 0.042)),
    strand([[0, 0.109, -0.289], [0, 0.079, -0.361], [0.009, -0.041, -0.426],
      [-0.014, -0.219, -0.419], [-0.055, -0.449, -0.369]], 0.091, 0.064),
  ],
  slickback: () => [
    scalp(slickbackRim, 1.03, slickbackFlow, 0.86),
    // 髮束從髮際線後方的髮面下長出來，越往後越厚，粗細和落點左右錯開
    strand([[0.012, 0.257, 0.165], [0.016, 0.312, 0.085], [0.003, 0.333, -0.04], [-0.01, 0.27, -0.185], [-0.005, 0.15, -0.286]], 0.052, 0.034),
    strand([[-0.072, 0.25, 0.155], [-0.088, 0.3, 0.07], [-0.1, 0.31, -0.05], [-0.092, 0.24, -0.195], [-0.07, 0.1, -0.298]], 0.049, 0.032),
    strand([[0.094, 0.244, 0.148], [0.112, 0.29, 0.06], [0.12, 0.3, -0.06], [0.106, 0.23, -0.2], [0.08, 0.08, -0.3]], 0.05, 0.032),
    strand([[-0.152, 0.215, 0.13], [-0.182, 0.243, 0.04], [-0.19, 0.232, -0.08], [-0.165, 0.145, -0.215], [-0.12, 0, -0.293]], 0.046, 0.03),
    strand([[0.168, 0.205, 0.122], [0.196, 0.232, 0.03], [0.2, 0.217, -0.09], [0.172, 0.128, -0.218], [0.125, -0.02, -0.29]], 0.045, 0.03),
    // 鬢角往後掠過耳上
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.24, 0.148, 0.08], [s * 0.278, 0.132, 0], [s * 0.274, 0.07, -0.11], [s * 0.226, -0.02, -0.222]], 0.04, 0.026),
      strand([[s * 0.278, 0.05, 0.055], [s * 0.298, 0.03, -0.02], [s * 0.274, -0.035, -0.13], [s * 0.21, -0.12, -0.245]], 0.037, 0.024),
    ]),
  ],
  parted: () => [
    scalp((a) => 0.98 + 0.77 * (1 - Math.cos(a)), 1.06,
      (x, h) => 0.018 * Math.min(1, Math.abs(x) / 0.048) * Math.max(0, h / 0.33)),
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.008, 0.285, 0.14], [s * 0.103, 0.221, 0.219],
        [s * 0.217, 0.106, 0.214], [s * 0.254, -0.12, 0.203], [s * 0.23, -0.384, 0.227]], 0.067, 0.055),
      strand([[s * 0.08, 0.295, 0.05], [s * 0.29, 0.116, 0.08],
        [s * 0.306, -0.156, 0.073], [s * 0.336, -0.356, 0.103]], 0.082, 0.061),
    ]),
    ...Array.from({ length: 9 }, (_, i) => {
      const a = (i - 4) * 0.36, x = Math.sin(a), z = -Math.cos(a);
      return strand([[0.14 * x, 0.256, 0.14 * z], [0.293 * x, 0.034, 0.293 * z],
        [0.302 * x, -0.224, 0.306 * z], [0.33 * x, -0.475 + 0.08 * x * x, 0.394 * z]], 0.083, 0.075);
    }),
  ],
  // 及肩直髮：髮尾往內收，瀏海往兩邊撥
  shoulder: () => [
    scalp((a) => 1.06 + 0.72 * (1 - Math.cos(a)), 1.05, combed((a) => 1.06 + 0.72 * (1 - Math.cos(a)), 0.006, 0.01, (x, y, z, a) => a * 14), 0.8),
    ...Array.from({ length: 11 }, (_, i) => {
      const a = Math.PI + (i - 5) * 0.375, tail = 0.3 + 0.022 * (i % 2);
      const x = Math.sin(a), z = Math.cos(a);
      return strand([[0.13 * x, 0.285, 0.13 * z], [0.312 * x, 0.1, 0.312 * z], [0.336 * x, -0.1, 0.336 * z], [0.322 * x, -tail + 0.06, 0.322 * z], [0.262 * x, -tail, 0.262 * z]], 0.092, 0.05);
    }),
    // 中間偏左分開的瀏海
    strand([[-0.05, 0.3, 0.12], [-0.128, 0.244, 0.212], [-0.216, 0.136, 0.228], [-0.274, -0.01, 0.182], [-0.27, -0.16, 0.162]], 0.06, 0.036),
    strand([[-0.045, 0.3, 0.125], [0.04, 0.264, 0.216], [0.148, 0.176, 0.252], [0.236, 0.05, 0.222], [0.268, -0.12, 0.172]], 0.064, 0.038),
    strand([[-0.04, 0.315, 0.06], [0.085, 0.302, 0.122], [0.216, 0.196, 0.166], [0.292, 0.03, 0.13]], 0.066, 0.038),
  ],
};

/**
 * 戴帽子時把頭髮壓平，免得從帽頂穿出來；fit = null 恢復原狀。
 * fit = [下緣, 上緣]：這段高度（以頭心為原點，前高後低，和帽子一樣斜）的頭髮收到貼著頭皮，上緣省略 = 一路到頭頂。
 */
const FLAT = 0.303, HAT_TILT = 0.11;
export function fitHairUnderHat(hair, style, fit) {
  const key = fit ? `${style}:${fit}` : style;
  if (!geometryByStyle.has(key)) {
    const geometry = geometryByStyle.get(style).clone(), pos = geometry.attributes.position;
    const [low, high = 9] = fit, p = new THREE.Vector3(), ease = THREE.MathUtils.smoothstep;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const y = p.y - p.z * HAT_TILT, k = ease(y, low - 0.035, low + 0.02) * (1 - ease(y, high - 0.02, high + 0.035)), r = p.length();
      if (r > FLAT && k > 0) pos.setXYZ(i, ...p.multiplyScalar(1 + (FLAT / r - 1) * k));
    }
    geometry.computeVertexNormals();
    geometry.userData.shared = true;
    geometryByStyle.set(key, geometry);
  }
  hair.geometry = geometryByStyle.get(key);
  if (TIES[style]?.[1] > 0) for (const band of hair.children) band.visible = !fit; // 綁在帽子底下的髮帶
}

export function makeChibiHair(style, color) {
  if (!geometryByStyle.has(style)) {
    const parts = BUILD[style]();
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    geometry.userData.shared = true;
    geometryByStyle.set(style, geometry);
  }
  if (!materialByColor.has(color)) {
    const material = new THREE.MeshStandardMaterial({ color: COLORS.hair[color].hex, roughness: 0.84 });
    material.userData.shared = true;
    materialByColor.set(color, material);
  }
  const hair = new THREE.Mesh(geometryByStyle.get(style), materialByColor.get(color));
  hair.castShadow = true;
  if (TIES[style]) {
    if (!tie) {
      const geometry = new THREE.SphereGeometry(0.05, 12, 8);
      const material = new THREE.MeshStandardMaterial({ color: 0x141519, roughness: 0.88 });
      geometry.userData.shared = material.userData.shared = true;
      tie = new THREE.Mesh(geometry, material);
      tie.scale.set(1.03, 0.74, 0.83);
      tie.castShadow = true;
    }
    const band = tie.clone();
    band.position.set(...TIES[style]);
    hair.add(band);
  }
  return hair;
}
