import * as THREE from 'three';
import { fabric } from './elementTrio.js';
import { brightSilver, cord, cylinder, fuse, material, mesh, onBody, plate, silver, slab, tapered, wrap, y } from './bossGear.js';

/**
 * 靜林・艾利昂：格森斯獵團的學者弓手。設計語言是修長、直線、留白：
 * 鹿角從額頭長出來，長髮被鹿角撥開（髮型在 chibiHair.js 的 antlered），深綠長外套、白高領、葉形銀扣。
 */
const TAU = Math.PI * 2;
const sides = [-1, 1];
const cloth = (color) => material(color, 0.93);
const coat = cloth(0x456b57), coatDark = cloth(0x2d483b), lining = cloth(0xc9c3ae), linen = cloth(0xf0ece0), trousers = cloth(0x3a3530);
const hide = material(0x7a5638, 0.88), leather = material(0x3b2a20, 0.85);
const antler = material(0xcdb591, 0.72), burr = material(0x8a6c4c, 0.85);
const lid = material(0x3a2c26, 0.85);

/** 鹿角：根部在額頭兩側，先往外上、再往後彎；每邊主幹加兩支分叉 */
export const ANTLER_ROOT = [0.112, 0.225, 0.172];
function antlers() {
  const g = new THREE.Group(), [rx, ry, rz] = ANTLER_ROOT;
  for (const s of sides) {
    const p = (x, h, z) => [s * x, h, z];
    const beam = [p(rx - 0.008, ry - 0.02, rz - 0.018), p(0.15, 0.32, 0.2), p(0.235, 0.45, 0.17), p(0.3, 0.6, 0.07), p(0.29, 0.77, -0.02)];
    g.add(tapered(beam, 0.034, antler, 26, 9),
      tapered([p(0.165, 0.345, 0.196), p(0.175, 0.42, 0.265), p(0.165, 0.515, 0.3)], 0.021, antler, 12, 8),
      tapered([p(0.27, 0.525, 0.125), p(0.36, 0.585, 0.11), p(0.405, 0.69, 0.075)], 0.02, antler, 12, 8));
    // 角根的一圈角質
    const ring = mesh(new THREE.TorusGeometry(0.034, 0.012, 7, 16), burr, s * (rx + 0.002), ry + 0.012, rz + 0.004);
    ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(s * 0.38, 0.86, 0.26).normalize());
    g.add(ring);
  }
  return fuse(g);
}

/** 平靜的眼神：細長的上眼瞼與淡眉 */
function gaze() {
  const g = new THREE.Group();
  for (const s of sides) {
    const eyelid = slab(0.066, 0.01, 0.014, 0.004, lid, s * 0.1, 0.044, 0.293), brow = slab(0.07, 0.009, 0.012, 0.003, lid, s * 0.104, 0.112, 0.272);
    eyelid.rotation.set(-0.12, s * 0.35, -s * 0.1);
    brow.rotation.set(-0.35, s * 0.36, -s * 0.06);
    g.add(eyelid, brow);
  }
  return fuse(g);
}

const leafShape = (len, w) => [[0, 0], [w * 0.42, len * 0.3], [w * 0.5, len * 0.52], [w * 0.26, len * 0.82], [0, len], [-w * 0.26, len * 0.82], [-w * 0.5, len * 0.52], [-w * 0.42, len * 0.3]];

// 由上到下 [高度, 半徑]：收腰、下襬直直垂到腳踝上方
const COAT = [[0.92, 0.215], [0.84, 0.272], [0.72, 0.294], [0.6, 0.287], [0.5, 0.28], [0.4, 0.297], [0.28, 0.318], [0.16, 0.334]];
const GAP = 0.6;
/** 外套表面上的一點：t 由上到下、a 是方位角，下襬有淺淺的直褶 */
function coatPoint(t, a, out = 0) {
  const f = t * (COAT.length - 1), i = Math.min(COAT.length - 2, Math.floor(f)), k = f - i;
  const h = THREE.MathUtils.lerp(COAT[i][0], COAT[i + 1][0], k), r = THREE.MathUtils.lerp(COAT[i][1], COAT[i + 1][1], k) + out;
  const fold = 1 + 0.03 * Math.max(0, t - 0.5) * 2 * Math.cos(a * 8);
  return new THREE.Vector3(Math.sin(a) * r * 1.06 * fold, y(h), Math.cos(a) * r * 0.95 * fold);
}
const ROWS = Array.from({ length: 15 }, (_, i) => i / 14);

function outfit() {
  const g = new THREE.Group();
  const shell = (out, mat) => fabric(ROWS, 56, (t, u) => coatPoint(t, GAP / 2 + (TAU - GAP) * u, out).toArray(), mat);
  g.add(shell(0, coat), shell(-0.007, lining),
    wrap([[0.03, 0.12], [0.13, 0.14], [0.215, 0.195], [0.27, 0.27], [0.274, 0.42]], 0, TAU, trousers, 22),
    // 開口露出獵手皮甲的前片
    wrap([[0.276, 0.4], [0.281, 0.5], [0.289, 0.62], [0.283, 0.76], [0.25, 0.85]], 0, 0.95, hide, 10));
  for (const h of [0.5, 0.58, 0.66, 0.74]) {
    const at = (a) => onBody(a, h > 0.7 ? 0.292 : 0.296, h);
    g.add(cord([at(-0.13), at(0), at(0.13)], 0.007, linen, 8));
  }
  // 兩道直滾邊與下襬
  for (const s of sides) g.add(cord(ROWS.map((t) => coatPoint(t, s * GAP / 2, 0.003)), 0.0085, silver, 30));
  g.add(cord(Array.from({ length: 49 }, (_, i) => coatPoint(1, GAP / 2 + (TAU - GAP) * i / 48, 0.001)), 0.008, coatDark, 80));
  // 白色高領，外面是外套的立領
  g.add(wrap([[0.236, 0.845], [0.212, 0.9], [0.216, 0.975]], 0, TAU, linen, 26), wrap([[0.255, 0.86], [0.24, 0.93], [0.252, 1.0]], Math.PI, TAU - 1.5, coatDark, 26));
  // 收腰的細皮帶
  g.add(wrap([[0.284, 0.482], [0.291, 0.488], [0.291, 0.518], [0.284, 0.524]], 0, TAU, leather, 26), slab(0.04, 0.046, 0.012, 0.004, brightSilver, 0, y(0.503), 0.284));
  // 貼合肩線的窄袖頭
  for (const s of sides) {
    const cap = mesh(new THREE.SphereGeometry(0.112, 14, 10), coat, s * 0.258, y(0.765), 0);
    cap.scale.set(0.88, 0.98, 1);
    g.add(cap);
  }
  // 唯一的裝飾：扣住領口的葉形銀扣
  const leaf = plate(leafShape(0.13, 0.066), 0.01, 0.005, brightSilver, 0, 0, 0);
  leaf.position.set(0.05, y(0.79), 0.283);
  leaf.rotation.set(-0.3, 0.1, 0.85);
  g.add(leaf);
  // 腰後的細長箭筒，斜放在右側，不擋長髮
  const quiver = new THREE.Group();
  quiver.position.set(0.3, y(0.43), -0.16);
  quiver.rotation.set(-0.5, 0, -0.22);
  quiver.add(cylinder(0.052, 0.36, leather, 0, 0, 0, 12), cylinder(0.057, 0.022, silver, 0, 0.17, 0, 12), cylinder(0.057, 0.022, silver, 0, -0.17, 0, 12));
  for (const [x, z, h] of [[0.02, 0.012, 0.27], [-0.022, 0.008, 0.25], [0.004, -0.024, 0.285]]) {
    quiver.add(cylinder(0.006, 0.14, antler, x, h - 0.06, z, 6), slab(0.03, 0.062, 0.003, 0.001, linen, x, h - 0.012, z), slab(0.003, 0.062, 0.03, 0.001, linen, x, h - 0.012, z));
  }
  g.add(quiver);
  return fuse(g);
}

let parts, hairMat;
export function outfitStagArcher(char) {
  parts ??= {
    outfit: outfit(), antlers: antlers(), gaze: gaze(),
    cuff: fuse(new THREE.Group().add(mesh(new THREE.CylinderGeometry(0.076, 0.094, 0.11, 14).rotateX(Math.PI / 2), coat, 0, 0, -0.105),
      mesh(new THREE.TorusGeometry(0.08, 0.011, 6, 18), linen, 0, 0, -0.052), mesh(new THREE.TorusGeometry(0.094, 0.008, 6, 18), silver, 0, 0, -0.156))),
    boot: fuse(new THREE.Group().add(cylinder(0.086, 0.2, leather, 0, 0.115, -0.02, 12), cylinder(0.092, 0.014, silver, 0, 0.21, -0.02, 12))),
  };
  const u = char.userData;
  // 高挑：身體拉長、收窄，頭維持原本的比例
  char.scale.set(0.98, 1.2, 0.98);
  u.head.scale.set(1 / 0.98, 1 / 1.2, 1 / 0.98);
  u.armorGroup.visible = false;
  // 深灰褐髮色是他專用的，不加進玩家可選的髮色
  hairMat ??= Object.assign(u.hairMesh.material.clone(), { color: new THREE.Color(0x5a4d44) });
  u.hairMesh.material = hairMat;
  u.inner.add(parts.outfit.clone());
  u.head.add(parts.antlers.clone(), parts.gaze.clone());
  for (const hand of Object.values(u.hands)) hand.add(parts.cuff.clone());
  for (const b of u.boots) b.add(parts.boot.clone());
}
