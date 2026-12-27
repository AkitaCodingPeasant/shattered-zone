import * as THREE from 'three';
import { BOSS_WEAPON_LOOKS, brass, cord, cylinder, darkSilver, dome, fuse, material, mesh, plate, sheet, slab, streamer, stud, tapered, wrap, y } from './bossGear.js';

/**
 * 城堡守將鐵閘・奧德溫：厚重的黑鐵全身板甲，平頂巨盔只留一道眼縫。
 * 紋章是城門的鐵閘（胸口與披風各一面），腰間掛著一大串城堡鑰匙與號角，武器是長柄戰鎚。
 * 追擊時眼縫亮起紅光，由 setGatekeeperRage() 控制。
 */
const TAU = Math.PI * 2;
const SIDES = [-1, 1];
const SCALE = new THREE.Vector3(1.33, 1.3, 1.28);
const HEAD_SCALE = 1.1; // 換算回世界大小後的頭

export const iron = material(0x7b858d, 0.5, 0.36);
export const ironDark = material(0x4a535b, 0.6, 0.32);
export const ironEdge = material(0xb4bec5, 0.4, 0.44);
export const mail = material(0x2b3136, 0.85, 0.3);
export const crimson = material(0x6b1f2a, 0.95);
export const crimsonDark = material(0x431520, 0.96);
export const gold = material(0xd9ab52, 0.44, 0.45);
export const strap = material(0x3d2a1f, 0.92);
export const horn = material(0xd9c7a0, 0.7);
export const wood = material(0x4c3324, 0.88);
export const slit = material(0x050607, 1);

export const lathe = (pts, mat, seg = 28) => mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), mat, 0, 0, 0);
export const at = (a, r, h) => [Math.sin(a) * r, h, Math.cos(a) * r];

/** 鐵閘紋章：直欄、橫欄，底下是尖刺。原點在中央，朝 +z */
export function portcullis(size, mat, r = 0.011) {
  const g = new THREE.Group();
  for (const x of [-0.5, -0.17, 0.17, 0.5]) {
    g.add(cord([[x * size, size * 0.5, 0], [x * size, -size * 0.45, 0]], r * size * 4, mat, 2));
    const spike = mesh(new THREE.ConeGeometry(size * 0.075, size * 0.2, 6).rotateX(Math.PI), mat, x * size, -size * 0.52, 0);
    g.add(spike);
  }
  for (const h of [0.45, 0.12, -0.21]) g.add(cord([[-size * 0.6, h * size, 0], [size * 0.6, h * size, 0]], r * size * 4, mat, 2));
  return g;
}

/** 平頂巨盔，座標以頭的中心為原點 */
function helmet() {
  const g = new THREE.Group();
  g.add(lathe([[0.315, -0.29], [0.352, -0.2], [0.362, -0.03]], iron), lathe([[0.34, 0.09], [0.338, 0.2], [0.315, 0.3], [0.27, 0.335], [0, 0.35]], iron),
    lathe([[0.32, -0.31], [0.366, -0.285], [0.36, -0.245]], ironEdge), lathe([[0.343, 0.2], [0.354, 0.215], [0.343, 0.232]], gold),
    // 眼縫那一圈往內縮，前面留空，後面補回鐵板
    lathe([[0.325, -0.04], [0.325, 0.1]], slit), wrapRing(0.354, -0.035, 0.095, 2.5, iron));
  // 十字加強條與眉骨
  const front = (points, r, mat) => cord(points, r, mat, 12);
  g.add(front([at(0, 0.368, -0.27), at(0, 0.374, -0.12), at(0, 0.372, -0.035)], 0.024, gold), front([at(0, 0.352, 0.09), at(0, 0.346, 0.21), at(0, 0.31, 0.31), at(0, 0.15, 0.36), at(0, -0.1, 0.36), at(0, -0.31, 0.29)], 0.024, gold));
  const arc = (h, r, half, thick, mat) => cord(Array.from({ length: 13 }, (_, i) => at((i / 6 - 1) * half, r, h)), thick, mat, 30);
  g.add(arc(0.095, 0.356, 1.35, 0.02, ironEdge), arc(-0.035, 0.37, 1.35, 0.018, ironEdge));
  // 呼吸孔
  for (const s of SIDES) for (const [i, h] of [-0.1, -0.15, -0.2].entries()) for (const a of [0.24, 0.42, 0.6]) g.add(stud(0.014, slit, ...at(s * (a + (i % 2) * 0.05), 0.362 - i * 0.004, h)));
  // 盔頂兩側的短角：像城垛的尖樁
  for (const s of SIDES) g.add(tapered([[s * 0.3, 0.2, -0.02], [s * 0.4, 0.29, -0.03], [s * 0.42, 0.44, -0.04]], 0.05, ironEdge, 10, 8));
  return fuse(g);
}
function wrapRing(r, from, to, open, mat) {
  return mesh(new THREE.LatheGeometry([new THREE.Vector2(r + 0.006, from), new THREE.Vector2(r - 0.01, to)], 20, open / 2, TAU - open), sheet(mat), 0, 0, 0);
}
/** 眼睛每個角色自己一份，追擊時才亮 */
function eyes() {
  const mat = new THREE.MeshStandardMaterial({ color: 0x141014, emissive: 0xff2010, emissiveIntensity: 0, roughness: 0.5 });
  const g = new THREE.Group();
  for (const s of SIDES) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.034, 0.02), mat);
    eye.position.set(...at(s * 0.34, 0.332, 0.03));
    eye.rotation.set(0, s * 0.34, s * 0.12);
    g.add(eye);
  }
  g.userData.mat = mat;
  return g;
}

function outfit() {
  const g = new THREE.Group();
  // 鎖子甲、寬厚的胸甲與護頸
  g.add(wrap([[0.31, 0.24], [0.33, 0.31], [0.315, 0.46]], 0, TAU, mail, 24),
    wrap([[0.32, 0.44], [0.355, 0.54], [0.382, 0.67], [0.36, 0.8], [0.27, 0.91]], 0, TAU, iron, 28),
    wrap([[0.25, 0.87], [0.31, 0.93], [0.335, 1.01]], 0, TAU, ironDark, 24), wrap([[0.332, 1], [0.348, 1.013], [0.334, 1.027]], 0, TAU, gold, 24));
  // 腹甲與裙甲
  for (const [h, r, mat] of [[0.46, 0.345, ironDark], [0.4, 0.358, iron], [0.335, 0.376, ironDark], [0.27, 0.396, iron]]) {
    g.add(wrap([[r + 0.008, h - 0.05], [r + 0.018, h - 0.034], [r - 0.012, h + 0.04]], 0, TAU, mat, 26));
  }
  // 前襟：深紅布條滾金邊，胸口是鐵閘紋章
  g.add(wrap([[0.44, 0.13], [0.43, 0.25], [0.405, 0.36], [0.375, 0.47]], 0, 0.62, crimson, 8), wrap([[0.446, 0.125], [0.441, 0.16]], 0, 0.64, gold, 8));
  const crest = portcullis(0.2, gold);
  crest.position.set(0, y(0.69), 0.375);
  g.add(crest);
  // 腰帶
  g.add(wrap([[0.372, 0.475], [0.386, 0.5], [0.372, 0.53]], 0, TAU, strap, 28), slab(0.13, 0.09, 0.03, 0.012, gold, 0, y(0.5), 0.372));

  for (const s of SIDES) {
    // 肩甲：四層往外撐開，讓肩膀比頭寬
    const pad = new THREE.Group();
    pad.position.set(s * 0.4, y(0.83), 0);
    pad.rotation.z = -s * 0.34;
    pad.add(dome(0.2, iron, 0, 0.8, 0, 0, gold));
    for (const [i, mat] of [ironDark, iron, ironDark].entries()) {
      pad.add(mesh(new THREE.CylinderGeometry(0.19 - i * 0.014, 0.206 - i * 0.014, 0.062, 18, 1, true).scale(1, 1, 1.15), sheet(mat), 0, -0.035 - i * 0.052, 0));
    }
    for (const a of [-0.7, 0, 0.7]) pad.add(stud(0.02, gold, s * Math.cos(a) * 0.196, 0.03, Math.sin(a) * 0.22));
    // 立起的護頸板
    const wall = plate([[-0.13, -0.02], [0.13, -0.02], [0.115, 0.13], [0, 0.165], [-0.115, 0.13]], 0.024, 0.01, ironEdge, -s * 0.09, 0.15, 0);
    wall.rotation.y = Math.PI / 2;
    pad.add(wall);
    g.add(pad);
    const tasset = plate([[-0.11, 0.11], [0.11, 0.11], [0.12, -0.06], [0, -0.16], [-0.12, -0.06]], 0.026, 0.014, iron, s * 0.41, y(0.32), 0.05);
    tasset.rotation.set(0, s * 1.35, 0);
    g.add(tasset);
  }

  // 披風：從兩肩垂到腳邊，中央是鐵閘徽記
  const back = [[0, y(0.93), -0.32], [0, y(0.7), -0.43], [0, y(0.4), -0.5], [0, y(0.1), -0.62]];
  g.add(streamer(back, 0.62, 0.86, crimsonDark, 18), streamer([[0, y(0.135), -0.612], [0, y(0.095), -0.632]], 0.85, 0.88, gold, 3));
  const badge = portcullis(0.3, gold);
  badge.position.set(0, y(0.52), -0.5);
  badge.rotation.set(-0.22, Math.PI, 0);
  g.add(badge);
  for (const s of SIDES) g.add(stud(0.045, gold, s * 0.24, y(0.93), 0.22), cord([[s * 0.24, y(0.93), 0.22], [s * 0.3, y(0.96), 0], [s * 0.26, y(0.93), -0.3]], 0.022, strap, 10));

  // 左腰的鑰匙串
  const ring = mesh(new THREE.TorusGeometry(0.085, 0.013, 6, 22), gold, -0.47, y(0.37), 0.1);
  ring.rotation.y = Math.PI / 2 - 0.3;
  g.add(ring, cord([[-0.38, y(0.49), 0.12], [-0.45, y(0.47), 0.11], [-0.47, y(0.445), 0.1]], 0.014, strap, 6));
  for (const [i, tilt] of [-0.5, -0.17, 0.17, 0.5].entries()) {
    const key = new THREE.Group(), mat = i % 2 ? ironEdge : gold, long = 0.2 - (i % 2) * 0.04;
    key.add(cylinder(0.011, long, mat, 0, -long / 2, 0, 6), mesh(new THREE.TorusGeometry(0.026, 0.009, 5, 12), mat, 0, 0.018, 0), slab(0.05, 0.034, 0.01, 0.003, mat, 0.026, -long + 0.03, 0));
    key.position.set(-0.475, y(0.3), 0.1 + tilt * 0.13);
    key.rotation.set(tilt * 0.8, Math.PI / 2, 0);
    g.add(key);
  }
  // 右腰的號角
  g.add(tapered([[0.43, y(0.29), 0.24], [0.5, y(0.27), 0.12], [0.5, y(0.33), -0.03], [0.44, y(0.43), -0.13]], 0.066, horn, 16, 10),
    mesh(new THREE.TorusGeometry(0.066, 0.013, 6, 16), gold, 0.43, y(0.29), 0.24), cord([[0.47, y(0.36), -0.07], [0.42, y(0.48), 0], [0.49, y(0.3), 0.12]], 0.01, strap, 8));
  return fuse(g);
}

/** 戰鎚：右手握點在原點，+z 是鎚頭，tail 是柄尾的位置 */
export const HAMMER_HEAD = 1.24;
function hammer(tail = -0.66) {
  const g = new THREE.Group();
  const along = (r, from, to, mat, sides = 10) => { const c = cylinder(r, to - from, mat, 0, 0, (from + to) / 2, sides); c.rotation.x = Math.PI / 2; return c; };
  g.add(along(0.03, tail + 0.06, 1.14, wood), along(0.037, -0.12, 0.12, strap), along(0.037, 0.4, 0.64, strap), along(0.042, 0.98, 1.1, gold), along(0.048, tail, tail + 0.08, gold));
  // 方鎚頭：前後兩面加厚，上緣一根破甲錐
  g.add(slab(0.24, 0.5, 0.24, 0.02, iron, 0, 0, HAMMER_HEAD));
  for (const s of SIDES) g.add(slab(0.31, 0.1, 0.31, 0.022, ironEdge, 0, s * 0.27, HAMMER_HEAD), slab(0.27, 0.035, 0.27, 0.01, gold, 0, s * 0.185, HAMMER_HEAD));
  for (const s of SIDES) {
    const mark = portcullis(0.13, gold);
    mark.position.set(s * 0.137, 0, HAMMER_HEAD);
    mark.rotation.y = s * Math.PI / 2;
    g.add(mark);
  }
  g.add(mesh(new THREE.ConeGeometry(0.06, 0.26, 4).rotateX(Math.PI / 2), darkSilver, 0, 0, HAMMER_HEAD + 0.25));
  return fuse(g);
}

// 玩家撿到的破門戰鎚：同一把鎚子，柄短一點、縮小一點，並轉成戰鎚揮擊的方向（鎚面朝 ±x）
BOSS_WEAPON_LOOKS.gate_hammer = {
  base: 'warhammer',
  build: () => { const g = new THREE.Group().add(hammer(-0.24)); g.children[0].rotation.z = Math.PI / 2; g.scale.setScalar(0.86); return g; },
};

const gauntlet = () => fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.106, 14, 10), ironDark, 0, 0, 0),
  slab(0.14, 0.03, 0.055, 0.012, iron, 0, 0.09, 0.035), slab(0.15, 0.03, 0.055, 0.012, iron, 0, 0.097, -0.03), mesh(new THREE.CylinderGeometry(0.105, 0.15, 0.15, 14).rotateX(Math.PI / 2), iron, 0, 0, -0.12),
  mesh(new THREE.TorusGeometry(0.15, 0.013, 6, 18), gold, 0, 0, -0.195)));
const sabaton = () => fuse(new THREE.Group().add(cylinder(0.108, 0.18, iron, 0, 0.11, -0.02, 14), slab(0.16, 0.06, 0.16, 0.022, iron, 0, 0.022, 0.05),
  slab(0.15, 0.045, 0.08, 0.018, ironDark, 0, 0.014, 0.17), stud(0.038, gold, 0, 0.18, 0.09)));

let parts;
export function outfitGatekeeper(char) {
  parts ??= { helmet: helmet(), outfit: outfit(), hammer: hammer(), gauntlet: gauntlet(), sabaton: sabaton() };
  const u = char.userData;
  char.scale.copy(SCALE);
  u.head.scale.set(HEAD_SCALE / SCALE.x, HEAD_SCALE / SCALE.y, HEAD_SCALE / SCALE.z);
  u.armorGroup.visible = u.hairMesh.visible = false;
  for (const part of u.faceParts) part.visible = false;
  u.eyes = eyes();
  u.head.add(parts.helmet.clone(), u.eyes);
  u.inner.add(parts.outfit.clone());
  u.hammer = parts.hammer.clone();
  u.pivot.add(u.hammer);
  u.bossArmorParts = [u.hammer]; // 倒下後換成實際掉落的武器
  u.leftGrip = [0, 0, 0.5];
  for (const hand of Object.values(u.hands)) hand.add(parts.gauntlet.clone());
  for (const boot of u.boots) boot.add(parts.sabaton.clone());
}

/** 眼縫的紅光：0 熄滅～1 最亮 */
export function setGatekeeperRage(char, k) {
  char.userData.eyes.userData.mat.emissiveIntensity = 2.6 * k;
}
