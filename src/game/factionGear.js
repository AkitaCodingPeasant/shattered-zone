import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HEAD_Y, Y, geo, lathe, mat, part } from './chibiParts.js';

/**
 * 陣營標誌的零件：帽子、披風、毛皮、軍旗布條。chibi.js 的 addGear 決定誰戴什麼、戴頭盔時要不要收起來。
 * 帽子座標相對頭的中心，其餘用世界高度；角度 0 是正面、正值往 +x。
 */
const D = THREE.DoubleSide, TAU = Math.PI * 2;
const join = (list) => mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)));
/** 固定的假亂數：同一個 i 每次都一樣 */
const noise = (i) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };

/** 格子面：fn(i, j) 回傳座標，列 i、欄 j */
export function sheet(rows, cols, fn) {
  const pos = [], index = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    pos.push(...fn(i, j));
    if (i && j) {
      const p = i * (cols + 1) + j;
      index.push(p - cols - 2, p - 1, p - cols - 1, p - cols - 1, p - 1, p);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); // 沒有貼圖，合併幾何時要有
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
const loop = (n, fn, t) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: n }, (_, i) => new THREE.Vector3(...fn(i / n * TAU))), true), n * 2, t, 5, true);

// ---------- 獵巫者 ----------
export const WITCH = { cape: 0x741a22, trim: 0x8c1c24, black: 0x211f24 };
export const witchSilver = () => mat('witchSilver', 0xdfe4ea, { r: 0.32, m: 0.4 });
/** 公會的四芒星，面朝 +z，r 是尖端到中心的距離 */
export const fourStar = (r) => geo(`fourStar:${r}`, () => {
  const s = new THREE.Shape();
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, k = i % 2 ? r * 0.3 : r;
    s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * k, Math.cos(a) * k);
  }
  s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: r * 0.16, bevelEnabled: true, bevelSize: r * 0.06, bevelThickness: r * 0.12, bevelSegments: 1 });
});

/** 三角帽的帽簷：一角朝前，三邊往上翻。a 角度、t 由帽身（0）到邊緣（1） */
function tricornBrim(a, t) {
  const k = ((1 + Math.cos(a * 3)) / 2) ** 1.4; // 三個角 1、三邊中間 0
  const r = 0.285 + (0.075 + 0.2 * k) * t;
  return [Math.sin(a) * r, 0.115 + (0.2 * (1 - k) - 0.012 * k) * t ** 1.25, Math.cos(a) * r];
}
/** 三角帽蓋住頭髮的高度範圍，見 chibiHair.js 的 fitHairUnderHat */
export const TRICORN_FIT = [0.09];
/** 黑呢紅邊、別銀星的三角帽（獵巫者 2 級、瑪戈） */
export const makeWitchHat = () => makeTricorn(mat('witchBlack', WITCH.black, { r: 0.85, side: D }), mat('witchTrim', WITCH.trim, { r: 0.85 }), witchSilver());
/** 低矮三角帽：felt 帽身、trim 滾邊、star 徽章的材質 */
export function makeTricorn(felt, trim, star) {
  const o = new THREE.Group();
  const a = Math.PI / 3, [x, y, z] = tricornBrim(a, 0.62);
  const badge = part(fourStar(0.072), star, x + Math.sin(a) * 0.012, y, z + Math.cos(a) * 0.012);
  badge.rotation.set(-0.35, a, 0, 'YXZ');
  o.add(
    part(geo('tricornBrim', () => sheet(4, 48, (i, j) => tricornBrim(j / 48 * TAU, i / 4))), felt),
    part(lathe('tricornCrown', [[0.292, 0.1], [0.29, 0.19], [0.262, 0.265], [0.17, 0.305], [0, 0.315]], 24), felt),
    part(geo('tricornEdge', () => loop(48, (b) => tricornBrim(b, 1), 0.014)), trim),
    badge);
  o.position.set(0, HEAD_Y, -0.01);
  o.rotation.x = -0.1;
  return o;
}

/** 披風的輪廓：[高度, 半徑, 正面開口的一半（弧度）]。上面蓋住雙肩，手肘以下往兩側敞開 */
const SHOULDER = [[0.955, 0.215, 0.42], [0.89, 0.33, 0.48], [0.81, 0.412, 0.62], [0.72, 0.448, 0.86], [0.61, 0.46, 1.16]];
const CAPES = {
  short: [...SHOULDER, [0.53, 0.466, 1.24], [0.46, 0.472, 1.3]],
  long: [...SHOULDER, [0.46, 0.465, 1.36], [0.3, 0.478, 1.42], [0.16, 0.5, 1.44]],
  grand: [...SHOULDER, [0.46, 0.468, 1.32], [0.28, 0.492, 1.36], [0.1, 0.53, 1.38]],
  mantle: [[0.96, 0.225, 0.46], [0.9, 0.342, 0.52], [0.82, 0.428, 0.66], [0.735, 0.468, 0.88], [0.665, 0.486, 1.02]], // 疊在外面的肩披
};
/** out 是往外多推多少，讓滾邊與寬邊浮在布面上 */
function capePoint(name, i, u, out = 0) {
  const pts = CAPES[name], [y, r0, open] = pts[i], k = i / (pts.length - 1);
  const a = open + (TAU - open * 2) * u, r = r0 + 0.026 * k * Math.cos(u * TAU * 7) + out;
  return [Math.sin(a) * r * 1.06, y, Math.cos(a) * r * 0.95 - 0.015];
}
const line = (pts, t) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), pts.length * 2, t, 5, false);
/** 披風表面上高度 y 的點 */
function capeAt(name, y, u, out) {
  const pts = CAPES[name], i = pts.findIndex(([h]) => h <= y), t = (pts[i - 1][0] - y) / (pts[i - 1][0] - pts[i][0]);
  const a = capePoint(name, i - 1, u, out), b = capePoint(name, i, u, out);
  return a.map((v, k) => v + (b[k] - v) * t);
}
/** 布邊的滾邊：下襬與左右兩道前緣 */
const capeHem = (name, t) => {
  const last = CAPES[name].length - 1;
  return [line(Array.from({ length: 57 }, (_, j) => capePoint(name, last, j / 56)), t), ...[0, 1].map((u) => line(CAPES[name].map((_, i) => capePoint(name, i, u)), t * 0.85))];
};
/**
 * 獵巫者的披風，依胸甲等級變化：1 級以下短披風、2 級垂到小腿、3 級加銀滾邊與橫過背後的銀帶、
 * 4 級再加肩披與背後的銀星、5 級更長，加黑色寬邊、立領、大銀星與胸前銀鍊。
 */
export function makeWitchCape(tier) {
  const cols = 56, name = tier >= 5 ? 'grand' : tier >= 2 ? 'long' : 'short', last = CAPES[name].length - 1;
  const o = new THREE.Group(), cloth = mat('witchCape', WITCH.cape, { r: 0.95, side: D }), black = mat('witchCapeBlack', WITCH.black, { r: 0.85, side: D });
  o.position.y = Y(0);
  const cape = (n) => part(geo(`witchCape:${n}`, () => sheet(CAPES[n].length - 1, cols, (i, j) => capePoint(n, i, j / cols))), cloth);
  o.add(cape(name));
  // 頸前的銀鍊、四芒星扣與各級的銀飾，合成一個幾何
  o.add(part(geo(`witchCapeSilver:${Math.max(2, tier)}`, () => join([
    line([[-0.15, 0.885, 0.27], [0, 0.85, 0.335], [0.15, 0.885, 0.27]], 0.012),
    ...(tier >= 3 ? capeHem(name, 0.009 + 0.003 * (tier - 2)) : []),
    // 3 級：橫過背後的寬銀帶，兩端各一顆扣
    ...(tier === 3 ? [
      sheet(3, 40, (i, j) => capeAt(name, 0.675 - 0.11 * i / 3, 0.17 + 0.66 * j / 40, i % 3 ? 0.02 : 0.004)),
      ...[0.17, 0.83].map((u) => new THREE.SphereGeometry(0.066, 12, 8).translate(...capeAt(name, 0.62, u, 0.008))),
    ] : []),
    ...(tier >= 4 ? [...capeHem('mantle', 0.012), fourStar(tier >= 5 ? 0.17 : 0.115).clone().rotateY(Math.PI).translate(0, tier >= 5 ? 0.43 : 0.47, -0.462)] : []),
    ...(tier >= 5 ? [
      // 黑寬邊上緣的銀線、立領的滾邊、兩肩之間垂下的兩道銀鍊與肩扣
      line(Array.from({ length: 57 }, (_, j) => { const a = capePoint(name, last, j / 56, 0.006), b = capePoint(name, last - 1, j / 56, 0.006); return a.map((v, k) => v + (b[k] - v) * 0.5); }), 0.008),
      line(Array.from({ length: 21 }, (_, j) => { const a = 0.75 + (TAU - 1.5) * j / 20; return [Math.sin(a) * 0.285, 1.03, Math.cos(a) * 0.27 - 0.015]; }), 0.011),
      ...[0.77, 0.7].map((y, i) => line([[-0.3, 0.87, 0.24], [-0.16, y + 0.03, 0.385], [0, y - 0.02 * i, 0.435], [0.16, y + 0.03, 0.385], [0.3, 0.87, 0.24]], 0.009)),
      ...[-1, 1].map((s) => new THREE.SphereGeometry(0.034, 10, 7).translate(s * 0.3, 0.87, 0.24)),
    ] : []),
  ])), witchSilver()), part(fourStar(0.082), witchSilver(), 0, 0.845, 0.33, -0.2));
  if (tier >= 4) o.add(cape('mantle'));
  if (tier >= 5) o.add(part(geo('witchCapeBlack', () => join([
    sheet(3, cols, (i, j) => { const a = capePoint(name, last, j / cols, 0.005), b = capePoint(name, last - 1, j / cols, 0.005); return a.map((v, k) => v + (b[k] - v) * 0.5 * i / 3); }),
    sheet(3, 24, (i, j) => { const a = 0.75 + (TAU - 1.5) * j / 24, r = 0.225 + 0.06 * (i / 3) ** 1.5; return [Math.sin(a) * r, 0.93 + 0.1 * i / 3, Math.cos(a) * r * 0.95 - 0.015]; }),
  ])), black));
  return o;
}

// ---------- 黑商 ----------
/** 圍在脖子上的灰圍巾，打結後兩端一長一短垂在胸前（偏右側，不擋住胸口的扣子） */
export function makeScarf() {
  const m = mat('merchScarf', 0x74726e, { r: 0.95, side: D }), stripe = mat('merchScarfStripe', 0x4b4b4c, { r: 0.95, side: D });
  // 垂下的布條：貼著胸甲外側往下，k 是離布面多遠
  const at = (x, low, w, t, u, k = 0) => {
    const y = 0.9 + (low - 0.9) * t;
    return [x + (u - 0.5) * w * (0.75 + 0.25 * t) - 0.02 * t, y, 0.3 + 0.115 * Math.min(1, t * 2.6) ** 0.7 - 0.02 * Math.max(0, t - 0.4) + 0.008 * Math.cos(u * Math.PI * 2) + k];
  };
  const ends = [[-0.195, 0.47, 0.115, 0], [-0.065, 0.58, 0.105, 0.012]];
  return [
    part(geo('merchScarf', () => join([
      new THREE.LatheGeometry([[0.24, 0.875], [0.312, 0.88], [0.338, 0.91], [0.325, 0.945], [0.275, 0.968], [0.2, 0.965]].map(([r, y]) => new THREE.Vector2(r, y)), 28).scale(1, 1, 0.95),
      new THREE.SphereGeometry(0.06, 12, 8).scale(1.15, 0.9, 0.75).translate(-0.13, 0.895, 0.315),
      ...ends.map(([x, low, w, k]) => sheet(10, 5, (i, j) => at(x, low, w, i / 10, j / 5, k))),
    ])), m, 0, Y(0)),
    part(geo('merchScarfStripe', () => join(ends.flatMap(([x, low, w, k]) => [0.8, 0.91].map((t) => sheet(1, 5, (i, j) => at(x, low, w * 1.02, t + 0.05 * i, j / 5, k + 0.004)))))), stripe, 0, Y(0)),
  ];
}

// ---------- 劫掠民 ----------
export const RAIDER_RAG = 0xb65a24;
export const raiderRag = () => mat('rag', RAIDER_RAG, { r: 0.9, side: D });
/** 毛皮的兩種深淺 */
export const furMat = (odd) => (odd ? mat('fur', 0x5a4330, { r: 1, side: D }) : mat('furLight', 0x8b6d4b, { r: 1, side: D }));
/** 一撮往外下方垂的毛：角度 a、半徑 r、高度 y、長度 len、往外翹多少 out；i 決定亂度 */
export const furTuft = (i, a, r, y, len, out = 0.4, w = 0.075) => new THREE.ConeGeometry(w, len * (0.85 + 0.35 * noise(i)), 5).scale(1, 1, 0.6)
  .rotateX(Math.PI - out + 0.25 * (noise(i + 50) - 0.5)).translate(0, y, r).rotateY(a + 0.12 * (noise(i + 90) - 0.5));
/** 圍在肩頸的整圈毛皮，兩肩特別厚：深淺兩種毛 */
export function makeFurMantle() {
  const tufts = (odd) => {
    const out = [];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 17; i++) {
      const n = row * 17 + i;
      if (n % 2 !== odd) continue;
      const a = (i + row * 0.5) / 17 * TAU, side = Math.abs(Math.sin(a)) ** 2;
      const r = 0.235 + row * (0.045 + 0.04 * side), len = 0.13 + 0.05 * noise(n);
      // 每撮毛是往外下方垂的扁錐
      out.push(new THREE.ConeGeometry(0.086, len, 5).scale(1, 1, 0.6).rotateX(Math.PI - 0.95 + row * 0.28 + 0.25 * (noise(n + 50) - 0.5))
        .translate(0, 0.935 - row * 0.052, r).rotateY(a + 0.15 * (noise(n + 90) - 0.5)));
    }
    if (odd) out.push(new THREE.TorusGeometry(0.262, 0.07, 6, 20).rotateX(Math.PI / 2).translate(0, 0.875, 0)); // 毛底下的底
    return join(out);
  };
  return [0, 1].map((odd) => part(geo(`raiderFur${odd}`, () => tufts(odd)), furMat(odd), 0, Y(0)));
}
/** 包住額頭與後腦的頭巾，頭頂露出頭髮，後面打結垂兩條布尾 */
export function makeHeadband(m) {
  const tail = (s) => sheet(5, 3, (i, j) => {
    const t = i / 5, w = (j / 3 - 0.5) * (0.075 + 0.04 * t);
    return [s * (0.03 + 0.09 * t) + w, 0.09 - 0.2 * t + (i === 5 && (j === 1 || j === 2) ? 0.035 : 0), -0.345 - 0.12 * Math.sin(t * 2)];
  });
  return [
    part(lathe('raiderBand', [[0.312, 0.035], [0.33, 0.06], [0.327, 0.12], [0.3, 0.165], [0.285, 0.17]], 26), m, 0, HEAD_Y, -0.005, -0.08),
    part(geo('raiderKnot', () => join([new THREE.SphereGeometry(0.052, 10, 7).scale(1.25, 0.9, 0.8).translate(0, 0.1, -0.345), tail(-1), tail(1)])), m, 0, HEAD_Y),
  ];
}

// ---------- 拾荒者 ----------
/** 破邊寬簷草帽：帽緣高低不齊，缺了一角 */
export function makeStrawHat(straw, band) {
  const edge = (a) => 0.53 + 0.022 * Math.sin(a * 5) + 0.02 * (noise(Math.round(a / TAU * 60) % 60) - 0.5) - 0.13 * Math.exp(-(((a - 2.2) / 0.16) ** 2));
  const o = new THREE.Group();
  o.add(
    part(geo('strawBrim', () => sheet(5, 60, (i, j) => {
      const a = j / 60 * TAU, t = i / 5, r = 0.24 + (edge(a % TAU) - 0.24) * t;
      return [Math.sin(a) * r, 0.165 - 0.05 * t * t + 0.02 * t * Math.sin(a * 2 + 0.6), Math.cos(a) * r];
    })), straw),
    part(lathe('strawCrown', [[0.292, 0.13], [0.272, 0.22], [0.225, 0.3], [0.12, 0.335], [0, 0.34]], 20), straw),
    // 編織的紋路：帽簷與帽頂各幾圈
    part(geo('strawWeave', () => join([[0.35, 0.162], [0.43, 0.143], [0.5, 0.124]].map(([r, y]) => loop(40, (a) => [Math.sin(a) * r, y + 0.02 * ((r - 0.24) / 0.29) * Math.sin(a * 2 + 0.6), Math.cos(a) * r], 0.0075))
      .concat([[0.238, 0.29], [0.15, 0.33]].map(([r, y]) => loop(24, (a) => [Math.sin(a) * r, y, Math.cos(a) * r], 0.0075))))), mat('strawDark', 0x94733c, { r: 1 })),
    part(lathe('strawBand', [[0.297, 0.16], [0.287, 0.215]], 22), band));
  o.position.set(0, HEAD_Y, -0.01);
  o.rotation.x = -0.12;
  return o;
}
/** 背後橫放的鋪蓋捲：麻布捲、兩端的螺旋、兩條綁繩 */
export function makeBedroll() {
  const o = new THREE.Group();
  o.add(
    part(geo('bedroll', () => new THREE.CapsuleGeometry(0.118, 0.5, 3, 14).scale(1, 0.92, 1).rotateZ(Math.PI / 2)), mat('roll', 0xb9a274, { r: 0.95 })),
    part(geo('bedrollTies', () => join([-0.17, 0.17].map((x) => new THREE.TorusGeometry(0.121, 0.015, 6, 18).rotateY(Math.PI / 2).translate(x, 0, 0))
      .concat([-1, 1].flatMap((s) => [0.04, 0.078].map((r) => new THREE.TorusGeometry(r, 0.009, 5, 16).rotateY(Math.PI / 2).translate(s * (0.36 - r * 0.45), 0, 0)))))), mat('rollTie', 0x5b4327, { r: 0.9 })));
  o.position.set(0, Y(0.74), -0.42);
  return o;
}

// ---------- 格森斯獵團 ----------
export const TRIBE = { leaf: 0x679552, leafDark: 0x47764a, white: 0xfaf0d8 };
const whiteFur = (odd) => (odd ? mat('tribeFurShade', 0xdccdab, { r: 1, side: D }) : mat('tribeFur', TRIBE.white, { r: 1, side: D }));
/** 一片葉子：從 (角度 a, 半徑 r, 高度 y) 往外下方垂，len 長、w 寬、out 往外張多少（弧度）；中間有葉脈的摺痕 */
export const leafAt = (a, r, y, len, w, out = 0.4) => sheet(7, 4, (i, j) => {
  const t = i / 7, u = j / 2 - 1, x = u * w / 2 * Math.sin(Math.PI * t ** 0.72) ** 0.85;
  const lean = out * (1 - 0.35 * t), rise = 0.016 * (1 - Math.abs(u)) * Math.sin(Math.PI * t);
  return [x, y - len * t * Math.cos(lean) + rise * Math.sin(lean), r + len * t * Math.sin(lean) + rise * Math.cos(lean) - x * x * 0.9];
}).rotateY(a);
/** 一圈白毛：rows 是每排的 [半徑, 高度, 長度, 往外翹多少] */
export function whiteFurRing(key, rows, n = 18, from = 0, to = TAU) {
  return [0, 1].map((odd) => part(geo(`tribeFur:${key}${odd}`, () => join(rows.flatMap(([r, y, len, out], k) =>
    Array.from({ length: n }, (_, i) => i).filter((i) => (i + k) % 2 === odd)
      .map((i) => furTuft(k * n + i, from + (to - from) * (i + (k % 2) * 0.5) / n, r, y, len, out, 0.062))))), whiteFur(odd)));
}
/** 獵團的標誌：葉片疊成的綠披肩，領口一圈白毛。穿盔甲也留著 */
export function makeLeafMantle() {
  const leaves = [[0.355, 0.845, 17, 0.23, 0.27], [0.29, 0.915, 14, 0.21, 0.62]].flatMap(([r, y, n, len, out], k) =>
    Array.from({ length: n }, (_, i) => {
      const a = 0.5 + (TAU - 1) * i / (n - 1); // 正面留開口
      return [(i + k) % 2, () => leafAt(a, r, y, len * (0.92 + 0.16 * noise(k * 20 + i)), 0.155, out)];
    }));
  const o = new THREE.Group();
  o.position.y = Y(0);
  o.scale.set(1.12, 1, 0.98);
  o.add(...[TRIBE.leaf, TRIBE.leafDark].map((c, odd) => part(geo(`tribeLeaves${odd}`, () => join(leaves.filter((l) => l[0] === odd).map((l) => l[1]()))), mat(`tribeLeaf${odd}`, c, { r: 0.85, side: D }))),
    ...whiteFurRing('collar', [[0.225, 0.965, 0.13, 1.0], [0.262, 0.93, 0.13, 0.65]], 17));
  return o;
}

// ---------- 正規軍 ----------
export const REGULAR = { red: 0x8a4238, iron: 0x7f7d7a };
const regularCloth = (side) => (side > 0 ? mat('regularRed', REGULAR.red, { r: 0.9, side: D }) : mat('regularIron', REGULAR.iron, { r: 0.85, side: D }));
/**
 * 軍帽：鐵灰帽身往上收窄並前傾，紅色帽頂與帽圈，頂上有十字滾邊與帽扣，前面伸出寬帽舌。
 * 俯視看得到帽身、帽頂、帽舌三層，也看得出面向。
 */
export function makeArmyCap() {
  const o = new THREE.Group(), steel = mat('regularSteel', 0xc3cad2, { r: 0.4, m: 0.35 });
  const lean = (y) => 0.05 * Math.max(0, (y - 0.16) / 0.2); // 越高越往前
  const top = (x, z) => [x, 0.352 - 0.09 * z, z + lean(0.352)];
  const side = [[0.325, 0.16], [0.312, 0.23], [0.278, 0.3], [0.246, 0.352]];
  o.add(
    part(geo('armyCapSide', () => sheet(3, 40, (i, j) => {
      const a = j / 40 * TAU, [r, y] = side[i], z = Math.cos(a) * r;
      return [Math.sin(a) * r, y - (i === 3 ? 0.09 * z : 0.03 * i * z), z + lean(y)];
    })), regularCloth(-1)),
    part(geo('armyCapTop', () => sheet(3, 40, (i, j) => {
      const a = j / 40 * TAU, r = 0.246 * (1 - i / 3), [x, y, z] = top(Math.sin(a) * r, Math.cos(a) * r);
      return [x, y + 0.012 * (i / 3), z];
    })), regularCloth(1)),
    part(lathe('armyCapBand', [[0.31, 0.06], [0.33, 0.07], [0.332, 0.155], [0.322, 0.17]], 30), regularCloth(1)),
    part(geo('armyCapPiping', () => join([
      loop(40, (a) => top(Math.sin(a) * 0.248, Math.cos(a) * 0.248), 0.012),
      ...[0, Math.PI / 2].map((a) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-0.24, -0.12, 0, 0.12, 0.24].map((r) => {
        const [x, y, z] = top(Math.sin(a) * r, Math.cos(a) * r);
        return new THREE.Vector3(x, y + 0.014 * (1 - Math.abs(r) / 0.246), z);
      })), 10, 0.008, 5, false)),
      new THREE.SphereGeometry(0.03, 10, 7).translate(0, 0.37, 0.05),
      // 帽前的盾形徽
      new THREE.CylinderGeometry(0.05, 0.028, 0.02, 5).rotateX(Math.PI / 2).translate(0, 0.205, 0.34),
    ])), steel),
    part(geo('armyCapPeak', () => sheet(4, 16, (i, j) => {
      const a = (j / 16 - 0.5) * 2.1, r = 0.318 + 0.2 * (i / 4) * Math.cos(a * 0.75) ** 0.7;
      return [Math.sin(a) * r, 0.085 - 0.045 * (i / 4), Math.cos(a) * r];
    })), mat('regularPeak', 0x26282c, { r: 0.6, side: D })));
  o.position.set(0, HEAD_Y, -0.01);
  o.rotation.x = -0.08;
  return o;
}
/** 紅鐵雙色的罩袍配件：披肩、腰下前襬、背後燕尾軍旗布條。兩色左右各半，穿盔甲也留著 */
export function makeRegularCloth() {
  const half = (s, pts, key) => part(geo(`regular:${key}:${s}`, () => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 14, s > 0 ? 0 : Math.PI, Math.PI)), regularCloth(s), 0, Y(0));
  const panel = (s, key, x1, top, low, z) => part(geo(`regular:${key}:${s}`, () => sheet(8, 4, (i, j) => {
    const t = i / 8, u = j / 4;
    const notch = i === 8 ? 0.1 * (1 - u) : 0; // 下緣剪成燕尾
    return [s * x1 * u * (1 + 0.18 * t), top + (low - top) * t + notch, z(t, u)];
  })), regularCloth(s), 0, Y(0));
  return [1, -1].flatMap((s) => [
    half(s, [[0.375, 0.775], [0.345, 0.835], [0.275, 0.895], [0.205, 0.95]], 'mantle'),
    panel(s, 'front', 0.15, 0.44, 0.12, (t, u) => 0.345 + 0.035 * t - 0.05 * u * u),
    panel(s, 'banner', 0.17, 0.9, 0.2, (t, u) => -0.29 - 0.13 * Math.min(1, t * 3) - 0.03 * t + 0.05 * u * u),
  ]);
}
