import * as THREE from 'three';

/** 大頭角色共用的尺寸、材質與基本幾何（chibi.js 的身體與 armorArt.js 的盔甲都用） */
export const CENTER_Y = 0.8;               // inner 的高度（與舊角色相同，翻滾繞這裡轉）
export const Y = (worldY) => worldY - CENTER_Y; // 世界高度 → inner 座標
export const HEAD_R = 0.3;
export const HEAD_Y = Y(1.2);
export const TORSO_Y = Y(0.55);
export const BODY_SCALE = [1.1, 1, 0.88];  // 軀幹與盔甲殼的橫向／前後比例

// ---------- 共用材質、幾何 ----------
const MATS = new Map();
export function mat(key, color, o = {}) {
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness: o.r ?? 0.8, metalness: o.m ?? 0, emissive: o.e ?? 0, side: o.side ?? THREE.FrontSide,
    });
    m.userData.shared = true;
    MATS.set(key, m);
  }
  return m;
}
const GEOS = new Map();
export function geo(key, make) {
  let g = GEOS.get(key);
  if (!g) { g = make(); g.userData.shared = true; GEOS.set(key, g); }
  return g;
}
export function part(g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.castShadow = true;
  return o;
}
/** 繞 y 軸的旋轉體：pts = [[半徑, 世界高度], ...]（由下往上） */
export const lathe = (key, pts, seg = 16, frontGap = 0) => geo(`lathe:${key}`, () =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, frontGap / 2, Math.PI * 2 - frontGap));
export const sphere = (r, ws = 14, hs = 10, ...rest) => geo(`sph:${r},${ws},${hs},${rest}`, () => new THREE.SphereGeometry(r, ws, hs, ...rest));
export const torus = (r, t, rs = 8, ts = 20) => geo(`tor:${r},${t}`, () => new THREE.TorusGeometry(r, t, rs, ts));
export const boxG = (w, h, d) => geo(`box:${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
export const cyl = (rt, rb, h, s = 12, open = false, ts = 0, tl = Math.PI * 2) => geo(`cyl:${rt},${rb},${h},${s},${open},${ts},${tl}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open, ts, tl));

/** 盔甲殼：旋轉體貼著軀幹（套上 BODY_SCALE），座標用世界高度 */
export function shell(key, pts, m, frontGap = 0) {
  const o = part(lathe(key, pts, 16, frontGap), m, 0, Y(0));
  o.scale.set(...BODY_SCALE);
  return o;
}
/** 圍著軀幹的環（腰帶、斜背帶） */
export function ring(r, t, m, worldY, tiltZ = 0) {
  const o = part(torus(r, t), m, 0, Y(worldY), 0, Math.PI / 2, 0, 0);
  o.rotation.set(Math.PI / 2, tiltZ, 0);
  o.scale.set(BODY_SCALE[0], BODY_SCALE[2], 1);
  return o;
}
