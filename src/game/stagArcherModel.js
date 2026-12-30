import * as THREE from 'three';
import { brightSilver, cord, cylinder, fabric, fuse, material, mesh, onBody, plate, silver, slab, stud, tapered, wrap, y } from './bossGear.js';

/**
 * 風行者・凱隆：格森斯獵團的學者弓手。設計語言是修長、直線，配細緻的銀飾：
 * 鹿角從額頭兩側長出來、先往外再轉折向上，白色長髮被鹿角撥開（髮型在 chibiHair.js 的 antlered），
 * 深綠長外套繡鹿角枝紋，加短披肩、銀葉與綠寶石。
 */
const TAU = Math.PI * 2;
const sides = [-1, 1];
const cloth = (color) => material(color, 0.93);
const coat = cloth(0x456b57), coatDark = cloth(0x2d483b), lining = cloth(0xc9c3ae), linen = cloth(0xf0ece0), trousers = cloth(0x3a3530);
const hide = material(0x7a5638, 0.88), leather = material(0x3b2a20, 0.85);
const antler = material(0xcdb591, 0.72);
const lid = material(0x3a2c26, 0.85), browHair = material(0xaaa59b, 0.9), gem = material(0x5fd3a2, 0.18), gemDark = material(0x2f8f6b, 0.25);

/** 鹿角：根部在額頭兩側偏低處，先往外平伸，轉折後再向上；每邊主幹加三支分叉，掛細銀環與寶石墜 */
export const ANTLER_ROOT = [0.15, 0.178, 0.205];
function antlers() {
  const g = new THREE.Group(), [rx, ry, rz] = ANTLER_ROOT;
  for (const s of sides) {
    const p = (x, h, z) => [s * x, h, z];
    g.add(tapered([p(rx - 0.02, ry - 0.012, rz - 0.03), p(0.205, 0.19, 0.248), p(0.292, 0.205, 0.25), p(0.36, 0.268, 0.215), p(0.382, 0.4, 0.15), p(0.352, 0.56, 0.07), p(0.3, 0.72, 0.02)], 0.035, antler, 34, 9),
      // 轉折處往前上的眉叉、中段往外、上段往內
      tapered([p(0.298, 0.21, 0.246), p(0.305, 0.275, 0.305), p(0.285, 0.375, 0.33)], 0.02, antler, 12, 8),
      tapered([p(0.381, 0.375, 0.163), p(0.45, 0.435, 0.145), p(0.48, 0.545, 0.105)], 0.02, antler, 12, 8),
      tapered([p(0.362, 0.52, 0.09), p(0.41, 0.6, 0.035), p(0.41, 0.7, -0.01)], 0.014, antler, 12, 8));
    const ring = (radius, tube, mat, at, dir) => {
      const o = mesh(new THREE.TorusGeometry(radius, tube, 7, 18), mat, ...at);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...dir).normalize());
      g.add(o);
    };
    ring(0.031, 0.006, brightSilver, p(0.25, 0.197, 0.253), p(1, 0.12, 0.05));
    ring(0.031, 0.006, brightSilver, p(0.268, 0.2, 0.253), p(1, 0.16, 0));
    // 墜子掛在轉折處下方，落在臉的外側
    g.add(cord([p(0.33, 0.215, 0.233), p(0.331, 0.16, 0.234), p(0.33, 0.115, 0.233)], 0.0045, brightSilver, 6));
    const drop = mesh(new THREE.OctahedronGeometry(0.02), gem, ...p(0.33, 0.088, 0.233));
    drop.scale.set(0.75, 1.5, 0.75);
    g.add(drop);
  }
  return fuse(g);
}

/** 平靜的眼神：細長的上眼瞼與淡眉 */
function gaze() {
  const g = new THREE.Group();
  for (const s of sides) {
    const eyelid = slab(0.066, 0.01, 0.014, 0.004, lid, s * 0.1, 0.044, 0.293), brow = slab(0.066, 0.01, 0.012, 0.003, browHair, s * 0.104, 0.098, 0.279);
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

/** 沿外套表面往上長的鹿角枝紋：一根主枝、左右錯開的小枝，枝頭收成小銀珠 */
function embroidery(g, a0, size, lean) {
  const at = (t, a) => coatPoint(t, a, 0.004), base = 0.955;
  const main = (k) => [base - size * k, a0 + lean * k * k];
  g.add(cord([0, 0.25, 0.5, 0.75, 1].map((k) => at(...main(k))), 0.0055, brightSilver, 16));
  for (const [k, side, len] of [[0.2, 1, 0.17], [0.38, -1, 0.16], [0.56, 1, 0.13], [0.74, -1, 0.1]]) {
    const [t, a] = main(k), tip = at(t - size * 0.3, a + side * len);
    g.add(cord([at(t, a), at(t - size * 0.07, a + side * len * 0.72), tip], 0.0045, brightSilver, 9), stud(0.0085, brightSilver, ...tip.toArray()));
  }
  g.add(stud(0.01, gem, ...at(...main(1)).toArray()));
}

// 短披肩：由領口披到上臂，前面敞開
const CAPE = [[0.915, 0.226], [0.865, 0.292], [0.79, 0.338], [0.7, 0.357], [0.625, 0.363]], CAPE_GAP = 1.15;
function capePoint(t, a, out = 0) {
  const f = t * (CAPE.length - 1), i = Math.min(CAPE.length - 2, Math.floor(f)), k = f - i;
  // 下緣中央比前端長，像一片葉子
  const h = THREE.MathUtils.lerp(CAPE[i][0], CAPE[i + 1][0], k) - 0.05 * t * t * (0.5 - 0.5 * Math.cos(a * 2)), r = THREE.MathUtils.lerp(CAPE[i][1], CAPE[i + 1][1], k) + out;
  return new THREE.Vector3(Math.sin(a) * r * 1.05, y(h), Math.cos(a) * r * 0.93);
}

/** 短披肩：銀邊、肩上的銀葉、胸前的細鏈與領口的葉扣。本體與遺物「風行者的披肩」共用 */
function mantle(g) {
  const span = (u) => CAPE_GAP / 2 + (TAU - CAPE_GAP) * u, rows = Array.from({ length: 11 }, (_, i) => i / 10);
  const edge = (t, out) => Array.from({ length: 49 }, (_, i) => capePoint(t, span(i / 48), out));
  g.add(fabric(rows, 48, (t, u) => capePoint(t, span(u)).toArray(), coatDark), fabric(rows, 48, (t, u) => capePoint(t, span(u), -0.007).toArray(), lining),
    cord(edge(1, 0.001), 0.009, silver, 80), cord(edge(0.86, 0.004), 0.004, brightSilver, 80));
  for (const s of sides) {
    g.add(cord(rows.map((t) => capePoint(t, s * CAPE_GAP / 2, 0.002)), 0.008, silver, 20));
    // 肩上三片往外疊的銀葉
    for (const [a, t, len] of [[1.05, 0.34, 0.12], [1.57, 0.3, 0.15], [2.09, 0.34, 0.12]]) {
      const top = capePoint(t, s * a, 0.012), low = capePoint(t + 0.4, s * a, 0.014), leaf = plate(leafShape(len, len * 0.46), 0.009, 0.004, brightSilver, 0, 0, 0);
      const down = low.clone().sub(top).normalize(), out = new THREE.Vector3(Math.sin(s * a), 0.25, Math.cos(s * a));
      out.addScaledVector(down, -out.dot(down)).normalize();
      leaf.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(down, out), down, out));
      leaf.position.copy(top);
      g.add(leaf, stud(0.013, gem, ...top.toArray()));
    }
    // 胸前兩道細鏈，從披肩前緣垂到領口的葉扣
    for (const [t, sag] of [[0.42, 0.025], [0.62, 0.05]]) {
      const from = capePoint(t, s * CAPE_GAP / 2, 0.008), to = new THREE.Vector3(s * 0.018, y(0.775), 0.304), mid = from.clone().lerp(to, 0.5);
      mid.y -= sag; mid.z += 0.02;
      g.add(cord([from, mid, to], 0.0045, brightSilver, 12));
    }
  }
  // 扣住領口的葉形銀扣
  const leaf = plate(leafShape(0.13, 0.066), 0.01, 0.005, brightSilver, 0, 0, 0);
  leaf.position.set(0, y(0.845), 0.27);
  leaf.rotation.set(-0.22, 0, Math.PI);
  g.add(leaf, stud(0.016, gemDark, 0, y(0.79) - 0.012, 0.302));
}

function finery(g) {
  mantle(g);
  for (const s of sides) {
    // 外套前襟的一排銀扣
    for (const t of [0.4, 0.5, 0.66, 0.76]) g.add(stud(0.012, brightSilver, ...coatPoint(t, s * (GAP / 2 + 0.1), 0.004).toArray()));
    for (const [a, size, lean] of [[0.62, 0.3, 0.12], [1.3, 0.24, 0.1], [2.0, 0.24, 0.1], [2.72, 0.3, 0.1]]) embroidery(g, s * a, size, s * lean);
  }
  // 下襬的第二道銀線
  g.add(cord(Array.from({ length: 49 }, (_, i) => coatPoint(0.965, GAP / 2 + (TAU - GAP) * i / 48, 0.003)), 0.0055, brightSilver, 80));
}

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
  g.add(stud(0.011, gem, 0, y(0.503), 0.292));
  finery(g);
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

/** 遺物「風行者的披肩」：披肩底下是墨綠短衣、白色高領和細皮帶（格式同 chibi.js 的 BODY_LOOKS） */
function wornMantle() {
  const g = new THREE.Group();
  g.add(wrap([[0.345, 0.34], [0.322, 0.42], [0.312, 0.5], [0.314, 0.62], [0.308, 0.74], [0.28, 0.85], [0.225, 0.92]], 0, TAU, coat, 40),
    wrap([[0.349, 0.336], [0.349, 0.356], [0.344, 0.36]], 0, TAU, silver, 40),
    wrap([[0.316, 0.468], [0.323, 0.474], [0.323, 0.514], [0.316, 0.52]], 0, TAU, leather, 30), slab(0.05, 0.056, 0.012, 0.004, brightSilver, 0, y(0.494), 0.314), stud(0.013, gem, 0, y(0.494), 0.324),
    wrap([[0.25, 0.845], [0.236, 0.9], [0.234, 0.968], [0.12, 0.98]], 0, TAU, linen, 26));
  mantle(g);
  return fuse(g);
}
let worn;
export const STAG_BODY_LOOKS = { stagMantle: { glove: 'leather', build: () => [(worn ??= wornMantle()).clone()] } };

let parts, hairMat;
export function outfitStagArcher(char) {
  parts ??= {
    outfit: outfit(), antlers: antlers(), gaze: gaze(),
    cuff: fuse(new THREE.Group().add(mesh(new THREE.CylinderGeometry(0.076, 0.094, 0.11, 14).rotateX(Math.PI / 2), coat, 0, 0, -0.105),
      mesh(new THREE.TorusGeometry(0.08, 0.011, 6, 18), linen, 0, 0, -0.052), mesh(new THREE.TorusGeometry(0.094, 0.01, 6, 18), brightSilver, 0, 0, -0.156), mesh(new THREE.TorusGeometry(0.088, 0.005, 6, 18), brightSilver, 0, 0, -0.125), stud(0.014, gem, 0, 0.09, -0.1))),
    boot: fuse(new THREE.Group().add(cylinder(0.086, 0.2, leather, 0, 0.115, -0.02, 12), cylinder(0.092, 0.014, silver, 0, 0.21, -0.02, 12))),
  };
  const u = char.userData;
  // 高挑：身體拉長、收窄，頭維持原本的比例
  char.scale.set(0.98, 1.2, 0.98);
  u.head.scale.set(1 / 0.98, 1 / 1.2, 1 / 0.98);
  u.armorGroup.visible = false;
  // 白髮是他專用的，不加進玩家可選的髮色
  hairMat ??= Object.assign(u.hairMesh.material.clone(), { color: new THREE.Color(0xe6e3dc) });
  u.hairMesh.material = hairMat;
  u.inner.add(parts.outfit.clone());
  u.head.add(parts.antlers.clone(), parts.gaze.clone());
  for (const hand of Object.values(u.hands)) hand.add(parts.cuff.clone());
  for (const b of u.boots) b.add(parts.boot.clone());
}
