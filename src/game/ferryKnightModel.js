import * as THREE from 'three';
import { BOSS_WEAPON_LOOKS, brass, brightSilver, cord, cylinder, darkSilver, dome, fuse, material, mesh, plate, sheet, slab, streamer, stud, tapered, wrap, y } from './bossGear.js';

/**
 * 渡口騎士蒼鷺・艾德蒙：瘦高的長矛騎士，造型取自守在水邊的蒼鷺。
 * 柵門面甲、往後掠的盔羽、青綠戰袍；腰間掛著繫船繩與渡口的銅鈴。
 * 全身只有矛上的旗是紅色，俯視時一眼看得出矛尖指向哪裡。
 */
const TAU = Math.PI * 2;
const SIDES = [-1, 1];
const SCALE = new THREE.Vector3(1.17, 1.3, 1.16);
const HEAD_SCALE = 1.04; // 換算回世界大小後的頭

// 材質與紋章和手下共用（ferryGuardModel.js）
export const steel = material(0xa9b4b8, 0.42, 0.45);
export const steelDark = material(0x5d6b72, 0.52, 0.42);
export const mail = material(0x3a444a, 0.8, 0.3);
export const teal = material(0x1f6468, 0.95);
export const tealDark = material(0x163f45, 0.96);
export const ivory = material(0xe2dcc6, 0.92);
export const slit = material(0x07090b, 1);
export const strap = material(0x4a3324, 0.92);
export const rope = material(0xb79c68, 1);
export const wood = material(0x5a3c28, 0.88);
const red = material(0xd83a30, 0.9);

export const lathe = (pts, mat, seg = 28) => mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat, 0, 0, 0);

/** 頭盔，座標以頭的中心為原點 */
function helmet() {
  const g = new THREE.Group();
  g.add(lathe([[0.3, -0.27], [0.335, -0.2], [0.343, -0.02], [0.334, 0.12], [0.285, 0.245], [0.185, 0.345], [0.075, 0.405], [0, 0.42]], steel),
    lathe([[0.306, -0.285], [0.35, -0.262], [0.346, -0.225]], steelDark));
  // 盔脊：從額頭往後
  const ridge = plate([[-0.33, 0.12], [-0.28, 0.275], [-0.17, 0.385], [0, 0.445], [0.14, 0.41], [0.245, 0.325], [0.315, 0.235], [0.355, 0.14], [0, 0.35]], 0.03, 0.008, brass, 0, 0, 0);
  ridge.rotation.y = -Math.PI / 2;
  g.add(ridge);

  // 柵門面甲：漆黑的開口外罩著往外鼓的直柵欄，像渡口的鐵閘門
  const at = (a, r, h) => [Math.sin(a) * r, h, Math.cos(a) * r];
  const arc = (half, r, h, thick, mat) => cord(Array.from({ length: 13 }, (_, i) => { const k = i / 6 - 1, of = (v) => (typeof v === 'function' ? v(Math.abs(k)) : v); return at(half * k, of(r), of(h)); }), thick, mat, 32);
  const OPEN = 0.92;
  g.add(mesh(new THREE.LatheGeometry([[0.338, -0.21], [0.35, -0.1], [0.35, 0.05], [0.336, 0.17]].map(([r, h]) => new THREE.Vector2(r, h)), 16, -OPEN, OPEN * 2), slit, 0, 0, 0));
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.262;
    g.add(cord([at(a, 0.355, 0.17), at(a, 0.4, 0.05), at(a, 0.415, -0.08), at(a, 0.39, -0.17), at(a, 0.345, -0.225)], 0.0165, i ? steel : brass, 14));
  }
  g.add(arc(OPEN, 0.404, -0.045, 0.014, steelDark), arc(OPEN, 0.352, -0.222, 0.03, steelDark),
    // 眉簷：兩側高、中間低，看起來像皺著眉
    arc(1.12, (k) => 0.37 - 0.05 * k * k, (k) => 0.135 + 0.075 * k, 0.034, steel), arc(1.12, (k) => 0.394 - 0.055 * k * k, (k) => 0.118 + 0.075 * k, 0.012, brass));
  for (const s of SIDES) {
    g.add(cord([at(s * OPEN, 0.35, 0.18), at(s * OPEN, 0.372, -0.02), at(s * OPEN, 0.348, -0.225)], 0.026, steelDark, 12));
    for (const h of [-0.045, -0.2]) g.add(stud(0.022, brass, ...at(s * OPEN, h < -0.1 ? 0.372 : 0.392, h)));
    const hinge = cylinder(0.062, 0.035, brass, s * 0.345, 0.03, 0.03, 14);
    hinge.rotation.z = Math.PI / 2;
    g.add(hinge);
  }
  // 後掠的盔羽：中央兩根深色長羽，外側象牙白短羽
  g.add(cylinder(0.045, 0.06, brass, 0, 0.4, -0.1, 12));
  for (const [x, len, up, r, mat] of [[-0.035, 0.74, 0.1, 0.07, tealDark], [0.035, 0.64, 0.17, 0.07, teal], [-0.09, 0.44, 0.06, 0.055, ivory], [0.09, 0.44, 0.06, 0.055, ivory]]) {
    g.add(tapered([[x * 0.4, 0.42, -0.09], [x, 0.5 + up * 0.5, -0.1 - len * 0.3], [x * 1.5, 0.45 + up * 0.4, -0.1 - len * 0.68], [x * 1.9, 0.27 + up * 0.2, -0.1 - len]], r, mat, 16, 8));
  }
  return fuse(g);
}

/** 戰袍上的蒼鷺紋章 */
export function heron() {
  const g = new THREE.Group();
  g.add(plate([[-0.085, -0.03], [-0.03, 0.02], [0.028, 0.02], [0.05, -0.01], [0.012, -0.05], [-0.05, -0.052]], 0.008, 0.003, ivory, 0, 0, 0),
    cord([[0.03, 0, 0], [0.062, 0.04, 0], [0.03, 0.075, 0], [0.05, 0.11, 0]], 0.012, ivory),
    plate([[0.035, 0.125], [0.062, 0.123], [0.13, 0.1], [0.06, 0.1]], 0.008, 0.003, ivory, 0, 0, 0),
    cord([[0.005, -0.045, 0], [0.008, -0.13, 0]], 0.007, ivory, 4), cord([[-0.02, -0.045, 0], [-0.03, -0.085, 0], [-0.012, -0.13, 0]], 0.007, ivory, 6));
  return g;
}

function outfit() {
  const g = new THREE.Group();
  // 鎖子甲襯裡、胸甲與護頸
  g.add(wrap([[0.3, 0.25], [0.318, 0.31], [0.305, 0.46]], 0, TAU, mail, 24),
    wrap([[0.302, 0.45], [0.33, 0.55], [0.347, 0.67], [0.325, 0.79], [0.25, 0.9]], 0, TAU, steel, 28),
    wrap([[0.225, 0.87], [0.268, 0.92], [0.298, 0.97]], 0, TAU, steelDark, 24), wrap([[0.296, 0.96], [0.31, 0.972], [0.298, 0.985]], 0, TAU, brass, 24));
  // 裙甲：三層環片
  for (const [h, r, mat] of [[0.425, 0.318, steelDark], [0.37, 0.334, steel], [0.315, 0.352, steelDark]]) g.add(wrap([[r + 0.006, h - 0.045], [r + 0.016, h - 0.032], [r - 0.01, h + 0.035]], 0, TAU, mat, 26));
  // 戰袍：前後兩片，兩側露出鋼甲，下襬滾象牙白邊並留一道水漬
  for (const a of [0, Math.PI]) {
    g.add(wrap([[0.4, 0.17], [0.39, 0.25], [0.376, 0.36], [0.345, 0.47], [0.36, 0.6], [0.36, 0.7], [0.336, 0.81], [0.3, 0.87]], a, 1.25, teal, 12),
      wrap([[0.405, 0.165], [0.399, 0.205]], a, 1.27, tealDark, 12), wrap([[0.401, 0.205], [0.397, 0.226]], a, 1.27, ivory, 12));
    for (const s of SIDES) g.add(wrap([[0.405, 0.17], [0.395, 0.25], [0.381, 0.36], [0.35, 0.47], [0.365, 0.6], [0.365, 0.7], [0.341, 0.81]], a + s * 0.61, 0.055, ivory, 2));
  }
  const crest = heron();
  crest.position.set(-0.012, y(0.68), 0.352);
  crest.scale.setScalar(1.25);
  g.add(crest);
  for (const s of SIDES) {
    // 胸甲與背甲在腋下的接縫：深色鑲邊加兩道扣帶
    g.add(wrap([[0.309, 0.47], [0.337, 0.56], [0.353, 0.67], [0.333, 0.78]], s * Math.PI / 2, 0.16, steelDark, 3));
    for (const h of [0.555, 0.665]) {
      const r0 = h < 0.6 ? 0.338 : 0.355;
      g.add(wrap([[r0, h - 0.02], [r0 + 0.012, h], [r0, h + 0.02]], s * Math.PI / 2, 0.62, strap, 6), slab(0.02, 0.05, 0.045, 0.006, brass, s * (r0 + 0.012) * 1.06, y(h), 0.03));
    }
  }
  // 腰帶
  g.add(wrap([[0.366, 0.445], [0.378, 0.47], [0.366, 0.497]], 0, TAU, strap, 28), slab(0.1, 0.075, 0.025, 0.01, brass, 0, y(0.47), 0.362));

  for (const s of SIDES) {
    // 腰側護片
    const tasset = plate([[-0.085, 0.09], [0.085, 0.09], [0.095, -0.04], [0, -0.13], [-0.095, -0.04]], 0.022, 0.012, steel, s * 0.365, y(0.3), 0.07);
    tasset.rotation.set(0, s * 1.3, 0);
    g.add(tasset);
    // 肩甲：三層往下疊；左肩朝前迎敵，做得比較大並加立起的護頸板
    const big = s < 0 ? 1.17 : 1, pad = new THREE.Group();
    pad.position.set(s * 0.335, y(0.815), 0);
    pad.rotation.z = -s * 0.42;
    pad.add(dome(0.15, steel, 0, 0.8, 0, 0, brass));
    for (const [i, mat] of [steelDark, steel].entries()) {
      pad.add(mesh(new THREE.CylinderGeometry(0.14 - i * 0.012, 0.152 - i * 0.012, 0.055, 18, 1, true).scale(1, 1, 1.15), sheet(mat), 0, -0.03 - i * 0.048, 0));
    }
    pad.scale.setScalar(big);
    g.add(pad);
  }
  const guard = mesh(new THREE.CylinderGeometry(0.19, 0.165, 0.13, 14, 1, true, Math.PI * 1.08, Math.PI * 0.84), sheet(steel), -0.25, y(0.955), 0);
  guard.rotation.z = 0.2;
  g.add(guard);

  // 左肩垂到背後的短斗篷
  g.add(streamer([[-0.08, y(0.9), -0.315], [-0.09, y(0.68), -0.405], [-0.1, y(0.44), -0.45], [-0.12, y(0.24), -0.54]], 0.44, 0.6, tealDark, 16),
    streamer([[-0.12, y(0.262), -0.538], [-0.122, y(0.225), -0.556]], 0.59, 0.61, ivory, 3), stud(0.034, brass, -0.24, y(0.875), 0.235));
  // 右腰的繫船繩，左腰的渡口銅鈴
  for (const [r, x] of [[0.088, 0.4], [0.076, 0.425], [0.092, 0.448]]) {
    const coil = mesh(new THREE.TorusGeometry(r, 0.017, 6, 20), rope, x, y(0.36), -0.11);
    coil.rotation.set(0, Math.PI / 2 + 0.25, 0);
    g.add(coil);
  }
  const bell = lathe([[0.062, -0.07], [0.05, -0.045], [0.043, 0.01], [0.028, 0.035], [0, 0.042]], brass, 14);
  bell.position.set(-0.425, y(0.34), 0.05);
  g.add(bell, stud(0.017, steelDark, -0.425, y(0.265), 0.05), cord([[-0.39, y(0.46), 0.05], [-0.425, y(0.42), 0.05], [-0.425, y(0.38), 0.05]], 0.01, strap, 6));
  return fuse(g);
}

/** 長矛：右手握點在原點，+z 是矛尖 */
export const SPEAR_TIP = 1.72;
function spear() {
  const g = new THREE.Group();
  const along = (r, from, to, mat, sides = 10) => { const c = cylinder(r, to - from, mat, 0, 0, (from + to) / 2, sides); c.rotation.x = Math.PI / 2; return c; };
  g.add(along(0.023, -0.86, 1.24, wood), along(0.029, -0.1, 0.1, strap), along(0.029, 0.4, 0.6, strap), along(0.031, 1.06, 1.27, steelDark), along(0.037, 1.05, 1.08, brass), along(0.037, 1.23, 1.27, brass));
  const butt = mesh(new THREE.ConeGeometry(0.035, 0.15, 8).rotateX(-Math.PI / 2), steelDark, 0, 0, -0.93);
  // 矛尖：寬葉形加中脊，兩側橫翼
  const blade = plate([[-0.03, 1.27], [-0.088, 1.37], [-0.062, 1.52], [0, SPEAR_TIP], [0.062, 1.52], [0.088, 1.37], [0.03, 1.27]], 0.012, 0.008, brightSilver, 0, 0, 0);
  blade.rotation.x = Math.PI / 2;
  g.add(butt, blade, tapered([[0, 0, 1.25], [0, 0, 1.45], [0, 0, 1.69]], 0.028, darkSilver, 8, 6));
  for (const s of SIDES) g.add(tapered([[0, 0, 1.17], [s * 0.09, 0, 1.18], [s * 0.15, 0, 1.25]], 0.024, steelDark));
  // 紅旗：雙尾，沿矛身垂下
  const cloth = new THREE.Shape([[1.05, -0.02], [0.72, -0.02], [0.5, -0.13], [0.67, -0.17], [0.55, -0.31], [1.05, -0.2]].map(([z, h]) => new THREE.Vector2(z, h)));
  g.add(mesh(new THREE.ShapeGeometry(cloth).rotateY(-Math.PI / 2).rotateZ(1.05), sheet(red), 0, 0, 0), along(0.03, 0.72, 0.75, red), along(0.03, 1, 1.04, red));
  return fuse(g);
}

// 玩家撿到的蒼鷺長矛與蒼鷺盔：和艾德蒙同一組模型
BOSS_WEAPON_LOOKS.heron_spear = { base: 'spear', build: () => { const g = new THREE.Group().add(spear()); g.scale.setScalar(0.9); return g; } };
let helm;
/** 頭盔外觀（格式同 gateGunnerModel.js 的 GATE_HEAD_LOOKS） */
export const FERRY_HEAD_LOOKS = {
  heronHelm: (headY) => { const m = (helm ??= helmet()).clone(); m.position.y = headY; return [m]; },
};

const gauntlet = () => fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.098, 14, 10), steelDark, 0, 0, 0),
  slab(0.12, 0.025, 0.05, 0.012, steel, 0, 0.083, 0.035), slab(0.13, 0.025, 0.05, 0.012, steel, 0, 0.09, -0.025), mesh(new THREE.CylinderGeometry(0.092, 0.128, 0.13, 14).rotateX(Math.PI / 2), steel, 0, 0, -0.115),
  mesh(new THREE.TorusGeometry(0.128, 0.011, 6, 18), brass, 0, 0, -0.18)));
// 尖頭鐵靴與脛甲
const sabaton = () => fuse(new THREE.Group().add(cylinder(0.096, 0.17, steel, 0, 0.11, -0.02, 14), slab(0.13, 0.05, 0.13, 0.02, steel, 0, 0.022, 0.05),
  tapered([[0, 0.01, 0.06], [0, 0, 0.13], [0, -0.02, 0.23]], 0.06, steelDark, 8, 8), stud(0.034, brass, 0, 0.17, 0.08)));

let parts;
export function outfitFerryKnight(char) {
  parts ??= { helmet: helmet(), outfit: outfit(), spear: spear(), gauntlet: gauntlet(), sabaton: sabaton() };
  const u = char.userData;
  char.scale.copy(SCALE);
  u.head.scale.set(HEAD_SCALE / SCALE.x, HEAD_SCALE / SCALE.y, HEAD_SCALE / SCALE.z);
  u.armorGroup.visible = u.hairMesh.visible = false;
  for (const part of u.faceParts) part.visible = false;
  u.head.add(parts.helmet.clone());
  u.inner.add(parts.outfit.clone());
  u.spear = parts.spear.clone();
  u.pivot.add(u.spear);
  u.bossArmorParts = [u.spear]; // 倒下後換成實際掉落的武器
  u.leftGrip = [0, 0, 0.5];
  for (const hand of Object.values(u.hands)) hand.add(parts.gauntlet.clone());
  for (const boot of u.boots) boot.add(parts.sabaton.clone());
}
