import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { seeded, fabricTexture } from './itemModels.js';

/**
 * 小型物品模型共用的材質與建模工具（miscItemModels.js、junkItemModels.js）。
 * 材質共用、不釋放；幾何每次新建。
 */

/** 細長條紋貼圖：木紋、金屬刷紋（strength 越大越明顯） */
function streakTexture(seed, strength) {
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const rnd = seeded(seed);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(0,0,0,${rnd() * strength})`;
    g.fillRect(rnd() * N, rnd() * N - N / 2, 1 + rnd() * 2, N * (0.4 + rnd()));
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 懷錶錶面：刻度與指針 */
function dialTexture() {
  const N = 256, c = N / 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  g.fillStyle = '#f3ead2';
  g.fillRect(0, 0, N, N);
  g.strokeStyle = '#2a221a';
  g.lineCap = 'round';
  const ray = (a, r0, r1, w) => {
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(c + Math.sin(a) * r0, c - Math.cos(a) * r0);
    g.lineTo(c + Math.sin(a) * r1, c - Math.cos(a) * r1);
    g.stroke();
  };
  for (let i = 0; i < 12; i++) ray((i / 12) * Math.PI * 2, i % 3 ? 98 : 84, 110, i % 3 ? 7 : 12);
  ray(-1.05, 0, 58, 13);
  ray(0.95, 0, 84, 9);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let MATS = null;
export function mats() {
  if (MATS) return MATS;
  const wood = streakTexture('wood', 0.3), brushed = streakTexture('metal', 0.05);
  const leather = fabricTexture('leather'), cloth = fabricTexture('canvas');
  const m = (color, roughness, metalness = 0, map = null, extra = {}) => {
    const mt = new THREE.MeshStandardMaterial({ color, roughness, metalness, map, ...extra });
    mt.userData.shared = true;
    return mt;
  };
  const glow = (color, k) => ({ emissive: color, emissiveIntensity: k });
  MATS = {
    steel: m(0xc8cdd4, 0.3, 0.75, brushed),
    tin: m(0x9da39c, 0.62, 0.45, brushed),
    iron: m(0x6a7079, 0.45, 0.65, brushed),
    dark: m(0x3c4148, 0.5, 0.55, brushed),
    mithril: m(0x9fd0e6, 0.22, 0.7, brushed, glow(0x1c4a60, 0.35)),
    edge: m(0xf4f7fa, 0.2, 0.6),
    brass: m(0xd0a043, 0.32, 0.75, brushed),
    gold: m(0xffc338, 0.25, 0.8, null, glow(0x7a4a00, 0.35)),
    hole: m(0x101216, 1),
    walnut: m(0x6d3f24, 0.7, 0, wood),
    oak: m(0xa06c3c, 0.75, 0, wood),
    blackWood: m(0x26292c, 0.7, 0.1, wood), // 灰黑漆的木箱
    blackLining: m(0x141618, 0.95, 0, leather),
    pale: m(0xd9b27c, 0.75, 0, wood),
    leather: m(0x9a6236, 0.8, 0, leather, { side: THREE.DoubleSide }),
    darkLeather: m(0x54341f, 0.85, 0, leather),
    wineLeather: m(0x64121f, 0.65, 0, leather),
    linen: m(0xeee5cf, 0.95, 0, cloth),
    linenShade: m(0xb5a78a, 1),
    twine: m(0xc9a468, 0.95),
    red: m(0xb23229, 0.65),
    blue: m(0x4a7fa8, 0.7),
    paper: m(0xe3cf9f, 0.95, 0, leather),
    paperEdge: m(0xa88a55, 0.95),
    leaf: m(0x9a6a2c, 0.9, 0, leather, { side: THREE.DoubleSide }),
    leafDark: m(0x6f4a20, 0.9, 0, leather, { side: THREE.DoubleSide }),
    wax: m(0xf1e6c6, 0.6),
    stone: m(0x8b9296, 0.95, 0, leather),
    potion: m(0xb8101f, 0.35, 0, null, glow(0x700810, 0.4)),
    glass: m(0xcfe6ea, 0.08, 0, null, { transparent: true, opacity: 0.3, depthWrite: false }),
    lens: m(0x6fb8dc, 0.1, 0.2, null, glow(0x1c5878, 0.6)),
    bronze: m(0xa8693a, 0.38, 0.5),
    ruby: m(0xb80a28, 0.25, 0.35, null, { flatShading: true, ...glow(0x60000f, 0.35) }),
    rubyEdge: m(0xff8a98, 0.4, 0, null, glow(0xff5068, 0.5)),
    flame: m(0xffc04a, 0.6, 0, null, glow(0xff9a20, 1.1)),
    flameCore: m(0xfff2b0, 0.6, 0, null, glow(0xffe890, 1)),
    lit: m(0xffcf6a, 0.6, 0, null, glow(0xff9c28, 0.75)),
    dial: m(0xffffff, 0.7, 0, dialTexture()),
  };
  return MATS;
}

// ---------- 建模小工具：都把零件加進 g 並回傳 ----------
export function add(g, geo, mt, [x = 0, y = 0, z = 0] = [], [rx = 0, ry = 0, rz = 0] = []) {
  const o = new THREE.Mesh(geo, mt);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  g.add(o);
  return o;
}
export const HALF = Math.PI / 2;
export const V = (x, y) => new THREE.Vector2(x, y);
/** 圓柱（沿 +y），r1 是上端半徑 */
export const cyl = (r, h, r1 = r, seg = 20) => new THREE.CylinderGeometry(r1, r, h, seg);
export const ball = (r) => new THREE.SphereGeometry(r, 20, 14);
export const ring = (r, t) => new THREE.TorusGeometry(r, t, 10, 32);
export const rbox = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, r);
/** 迴轉體：[[半徑, 高], …] 由下往上 */
export const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map((p) => V(...p)), seg);
/** 輪廓擠出成片（厚度以 z = 0 為中心），holes 是圓孔 [x, y, 半徑] */
export function slab(pts, depth, { bevel = 0.012, holes = [], smooth = false } = {}) {
  const s = new THREE.Shape();
  if (smooth) s.setFromPoints(new THREE.SplineCurve([...pts, pts[0]].map((p) => V(...p))).getPoints(60).slice(0, -1));
  else s.setFromPoints(pts.map((p) => V(...p)));
  for (const [x, y, r] of holes) s.holes.push(new THREE.Path().absarc(x, y, r, 0, Math.PI * 2, true));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 24 });
  geo.translate(0, 0, -depth / 2);
  return geo;
}
/** 沿著 3D 點的繩子 */
export const rope = (pts, r, closed = false) => new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed), 90, r, 8, closed);
/** 擺姿勢：先繞自己轉 z，再往前／往旁傾 */
export function tilt(g, rz = -Math.PI / 4, rx = 0, ry = 0) {
  g.rotation.z = rz;
  const out = new THREE.Group();
  out.rotation.set(rx, ry, 0);
  out.add(g);
  return out;
}
