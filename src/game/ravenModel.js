import * as THREE from 'three';
import { ARMOR_HEAD_LOOKS } from './armorArt.js';
import { cylinder, dome, fuse, material, mesh, onBody, onRibbon, ribbon, sheet, slab, stud, tapered, wrap, y } from './bossGear.js';
import { HEAD_Y } from './chibiParts.js';
import { makeWeaponMesh } from './models.js';

/**
 * 渡鴉：武裝的刺客。尖兜帽往前壓成鳥喙，暗鋼半面罩只露出眼睛，左肩疊層鋼甲、右肩只有布，
 * 背後是羽毛狀裂口的短披風，沒拿在手上的武器斜背在披風外。髮型有三種。
 * 配色分炭黑布、深褐皮、暗鋼三層，獵巫者的暗紅只在兜帽與披風的內側。
 * 只是外觀，和身上實際穿的盔甲無關。
 */
const TAU = Math.PI * 2;
const sides = [-1, 1];
const { smoothstep } = THREE.MathUtils;
const cloth = material(0x353a45, 0.95);
const clothDark = material(0x1d2027, 0.96);
const feather = material(0x474d5b, 0.85);
const hide = material(0x3b2a24, 0.86);
const hideEdge = material(0x5a4032, 0.82);
const steel = material(0x59616e, 0.42, 0.45);
const steelEdge = material(0x8b94a2, 0.36, 0.45);
const red = material(0x9c202b, 0.92);
const wood = material(0x7c6248, 0.85);

/** 布面：point(t, u) 回傳座標，t 往下、u 橫向，都是 0～1 */
function surface(rows, cols, point, mat) {
  const pos = [], index = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      pos.push(...point(r / rows, c / cols));
      if (!r || !c) continue;
      const i = r * (cols + 1) + c, up = i - cols - 1;
      index.push(up - 1, up, i, up - 1, i, i - 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return mesh(g, sheet(mat), 0, 0, 0);
}

/** 羽毛狀的披片：n 片，每片下端收尖。r0、r1 是上下半徑，in 往內縮（內襯用） */
const plumage = ({ n, a = Math.PI, w, top, len, notch, r0, r1, inset = 0, cols = n * 12 }, mat) => surface(8, cols, (t, u) => {
  const lobe = 1 - Math.abs((u * n) % 1 * 2 - 1);                 // 每片中央 1、兩側 0
  const drop = len * (0.78 + 0.22 * Math.sin(u * Math.PI)) - notch * (1 - lobe ** 0.7);
  const r = r0 + (r1 - r0) * smoothstep(t, 0, 1) + 0.022 * t * lobe - inset, angle = a + (u - 0.5) * w;
  return [Math.sin(angle) * r * 1.06, y(top - drop * t), Math.cos(angle) * r * 0.95];
}, mat);

/** 兜帽：以頭心為原點。開口上緣往前伸、往下勾，俯視像鳥喙 */
function hood() {
  const g = new THREE.Group();
  const rows = [[0, 0, -0.41], [0.2, 0.19, -0.345], [0.33, 0.32, -0.19], [0.372, 0.365, 0.0], [0.35, 0.35, 0.15], [0.302, 0.306, 0.255]];
  const ring = ([w, h, z], u, k, inset = 0) => {
    const a = u * TAU, top = Math.cos(a), peak = Math.max(top, 0) ** 7, front = smoothstep(k, 0.45, 1);
    return [(w - inset) * Math.sin(a) * (1 - 0.1 * top), (h - inset) * top + 0.05 * Math.max(top, 0) ** 14 * smoothstep(k, 0.1, 0.4) - 0.12 * peak * front,
      z + 0.05 * top + 0.17 * peak * front];
  };
  const last = rows.length - 1;
  g.add(surface(last, 48, (t, u) => ring(rows[Math.round(t * last)], u, t), cloth),
    // 內襯：從開口往裡翻，正面才看得到紅色
    surface(2, 48, (t, u) => { const [w, h, z] = rows[last]; return ring([w, h, z - 0.1 * t], u, 1, 0.012 + 0.012 * t); }, red),
    surface(1, 48, (t, u) => { const [w, h, z] = rows[last]; return ring([w + 0.008 * (1 - t), h + 0.008 * (1 - t), z - 0.012 + 0.018 * t], u, 1); }, clothDark));
  return g;
}

function buildOutfit() {
  const g = new THREE.Group();
  g.add(
    wrap([[0.03, 0.12], [0.13, 0.14], [0.215, 0.195], [0.27, 0.27], [0.292, 0.42]], 0, TAU, clothDark, 22),
    // 皮甲與前後分開的皮下襬
    wrap([[0.294, 0.36], [0.298, 0.46], [0.292, 0.6], [0.294, 0.72], [0.258, 0.85], [0.2, 0.93]], 0, TAU, hide, 26),
    ...[-0.62, 0.62, Math.PI - 0.6, Math.PI + 0.6].flatMap((a) => [
      wrap([[0.36, 0.185], [0.33, 0.29], [0.298, 0.43]], a, 0.95, hide, 6), wrap([[0.366, 0.178], [0.359, 0.205]], a, 0.95, hideEdge, 6)]),
    // 胸前兩片暗鋼
    ...[[0.62, 0.3, 1.25], [0.725, 0.3, 1.45]].flatMap(([h, r, w]) => [
      wrap([[r + 0.014, h - 0.05], [r + 0.018, h], [r - 0.006, h + 0.05]], 0, w, steel, 10), wrap([[r + 0.018, h - 0.056], [r + 0.022, h - 0.04]], 0, w, steelEdge, 10)]),
    // 腰帶
    wrap([[0.303, 0.41], [0.314, 0.425], [0.314, 0.475], [0.303, 0.49]], 0, TAU, clothDark, 26), slab(0.08, 0.06, 0.018, 0.006, steelEdge, 0, y(0.45), 0.306),
  );
  // 斜背帶與弩矢
  const strap = [0.334, 0.625, 0.17], spots = [-0.62, -0.38, -0.14, 0.1, 0.34, 0.58];
  g.add(ribbon(...strap, 0.03, hideEdge),
    ...onRibbon(...strap, spots, () => new THREE.CylinderGeometry(0.0115, 0.0115, 0.12, 7), wood),
    ...onRibbon(...strap, spots, () => new THREE.ConeGeometry(0.02, 0.055, 6).translate(0, 0.083, 0), steelEdge));
  // 腰包與短匕（裝飾）
  for (const a of [-1.05, -1.5]) {
    const at = onBody(a, 0.35, 0.4), bag = slab(0.1, 0.1, 0.06, 0.014, hideEdge, at.x, at.y, at.z);
    bag.rotation.y = a;
    g.add(bag);
  }
  const dagger = new THREE.Group();
  dagger.position.set(0.335, y(0.44), 0.1);
  dagger.rotation.set(0.5, 0, 0.12);
  dagger.add(cylinder(0.024, 0.2, clothDark, 0, -0.11, 0, 8), cylinder(0.018, 0.09, hideEdge, 0, 0.06, 0, 8), slab(0.09, 0.018, 0.024, 0.004, steelEdge, 0, 0.005, 0), stud(0.022, steelEdge, 0, 0.115, 0));
  g.add(dagger);
  // 領巾蓋住脖子
  const cowl = mesh(new THREE.TorusGeometry(0.215, 0.068, 8, 24).rotateX(Math.PI / 2), clothDark, 0, y(0.895), 0.01);
  cowl.scale.set(1.08, 0.85, 1);
  g.add(cowl);
  // 左肩疊層鋼甲，右肩布料
  g.add(dome(0.125, steel, -0.425, 0.66, 0, 0.75, steelEdge), dome(0.145, steel, -0.385, 0.75, 0, 0.58, steelEdge), dome(0.165, steel, -0.325, 0.84, 0, 0.42, steelEdge),
    tapered([[-0.33, y(0.965), 0], [-0.43, y(1.03), -0.02], [-0.5, y(1.02), -0.05]], 0.034, steelEdge),
    dome(0.142, cloth, 0.3, 0.79, 0, 0.45, clothDark));
  return fuse(g);
}

/** 披風：四片長羽，肩後再疊一層短羽；內襯暗紅。原點在肩後，飄動時繞它轉 */
const CAPE_AT = [0, y(0.9), -0.2];
function buildCape() {
  const g = new THREE.Group(), long = { n: 4, w: 2.5, top: 0.93, len: 0.62, notch: 0.15, r0: 0.27, r1: 0.44 };
  g.add(plumage({ ...long, inset: 0.012, len: 0.605 }, red), plumage(long, cloth),
    plumage({ n: 7, w: 2.9, top: 0.955, len: 0.27, notch: 0.08, r0: 0.25, r1: 0.425 }, feather));
  for (const part of g.children) part.position.set(...CAPE_AT.map((v) => -v));
  return fuse(g);
}

const cuffs = () => fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.095, 12, 9), clothDark, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.086, 0.108, 0.11, 12).rotateX(Math.PI / 2), hide, 0, 0, -0.1),
  slab(0.1, 0.022, 0.1, 0.008, steel, 0, 0.096, -0.1)));
const boots = () => fuse(new THREE.Group().add(cylinder(0.094, 0.17, clothDark, 0, 0.1, -0.02, 12), cylinder(0.101, 0.028, hideEdge, 0, 0.17, -0.02, 12), cylinder(0.1, 0.022, hideEdge, 0, 0.09, -0.02, 12)));

/** 背在身後的位置：劍柄從右肩露出；弩托朝下、弓臂在上 */
const BACK = {
  blade: { at: [0.26, 0.1, -0.29], turn: [0, 0, -0.62] },
  gun: { at: [0.02, -0.36, -0.29], turn: [0, 0, 0.32] },
};
/** 依手上拿的武器，顯示背上的另一把。兩把都在 outfitRaven() 時掛好 */
export function holdRaven(char, heldId) {
  const { back } = char.userData;
  for (const holder of back.children) holder.visible = holder.name !== heldId;
}
function sling(id) {
  const gun = ['crossbow', 'repeater'].includes(id), { at, turn } = gun ? BACK.gun : BACK.blade;
  const weapon = makeWeaponMesh(id), holder = new THREE.Group();
  weapon.rotation.set(gun ? -Math.PI / 2 : Math.PI / 2, 0, 0); // +z（槍口、劍尖）轉成朝上或朝下
  holder.name = id;
  holder.position.set(...at);
  holder.rotation.set(...turn);
  return holder.add(weapon);
}

// ---------- 髮型：從兜帽開口露出來的部分，座標以頭心為原點 ----------
const silverHair = material(0xc3c8d0, 0.8);
const brownHair = material(0x7a472b, 0.86);
const blondHair = material(0xc79d55, 0.84);
/** 厚瀏海：額頭上緣先鋪一層底，再疊上一撮撮髮束。locks = [[髮根 x, 髮尾 x, 髮尾高度, 粗細], …] */
const bangs = (mat, locks) => [
  mesh(new THREE.SphereGeometry(0.308, 24, 6, Math.PI / 2 - 1.15, 2.3, 0.35, 0.68), sheet(mat), 0, 0, 0),
  ...locks.map(([root, tip, low, r]) => {
    const front = (x, h, out) => [x, h, Math.sqrt(Math.max(0.01, 0.3 ** 2 - x * x - h * h)) + out];
    return tapered([front(root, 0.21, -0.01), front(root + (tip - root) * 0.45, 0.16, 0.012), front(tip, low, 0.016)], r, mat);
  }),
];
const HAIR = {
  // 銀色短髮：厚瀏海往一邊撥，蓋住一邊眉毛
  fringe: () => bangs(silverHair, [[-0.14, -0.235, 0.0, 0.05], [-0.1, -0.19, 0.03, 0.055], [-0.05, -0.14, 0.055, 0.058], [0, -0.08, 0.06, 0.058], [0.05, -0.015, 0.075, 0.056],
    [0.1, 0.05, 0.09, 0.054], [0.14, 0.12, 0.09, 0.05], [0.16, 0.19, 0.06, 0.05], [0.17, 0.235, 0.0, 0.045]]),
  // 棕色長直髮：齊瀏海，兩側各一束垂到胸前
  long: () => [...bangs(brownHair, [-0.2, -0.15, -0.1, -0.05, 0, 0.05, 0.1, 0.15, 0.2].map((x, i) => [x * 0.8, x, 0.068 + (i % 2) * 0.014, 0.05])),
    ...sides.flatMap((s) => [
      tapered([[s * 0.16, 0.2, 0.17], [s * 0.225, 0.08, 0.25], [s * 0.245, -0.04, 0.255]], 0.055, brownHair),
      tapered([[s * 0.17, 0.18, 0.16], [s * 0.225, 0.05, 0.255], [s * 0.23, -0.12, 0.31], [s * 0.21, -0.3, 0.375], [s * 0.19, -0.5, 0.375], [s * 0.17, -0.63, 0.36]], 0.062, brownHair),
      tapered([[s * 0.215, 0.12, 0.15], [s * 0.255, 0, 0.23], [s * 0.265, -0.15, 0.3], [s * 0.27, -0.32, 0.345], [s * 0.26, -0.5, 0.335]], 0.045, brownHair)])],
  // 金色蓬鬆短髮：中分厚瀏海，兩側齊下巴、髮尾往外翹
  bob: () => [...bangs(blondHair, sides.flatMap((s) => [[s * 0.015, s * 0.06, 0.1, 0.05], [s * 0.04, s * 0.12, 0.07, 0.056], [s * 0.08, s * 0.175, 0.04, 0.056], [s * 0.12, s * 0.22, 0.0, 0.052]])),
    ...sides.flatMap((s) => [
      tapered([[s * 0.17, 0.18, 0.19], [s * 0.235, 0.02, 0.255], [s * 0.245, -0.12, 0.31], [s * 0.315, -0.215, 0.36]], 0.068, blondHair),
      tapered([[s * 0.2, 0.08, 0.23], [s * 0.225, -0.07, 0.29], [s * 0.2, -0.2, 0.36], [s * 0.245, -0.275, 0.42]], 0.055, blondHair)])],
};
export const RAVEN_HAIR = Object.keys(HAIR);

// ---------- 白渡鴉：同一套模型換色，雪白布料、銀甲金邊，面罩維持暗鋼 ----------
const WHITE = new Map([[cloth, 0xe9ebef], [clothDark, 0xa9afb9], [feather, 0xffffff], [hide, 0x8f8779], [hideEdge, 0xb9ab93], [steel, 0xcdd5df], [steelEdge, 0xe0b85a]]
  .map(([from, to]) => [from.color.getHex(), to]));
const whites = new Map();
function whiten(part) {
  part.traverse((o) => {
    const to = o.isMesh && WHITE.get(o.material.color.getHex());
    if (to == null || to === false) return;
    if (!whites.has(o.material)) {
      const m = o.material.clone();
      m.color.setHex(to);
      whites.set(o.material, m);
    }
    o.material = whites.get(o.material);
  });
  return part;
}

let parts;
/** 替素面小人穿上渡鴉的衣甲。weapons 是身上的兩把武器 id，hair 見 RAVEN_HAIR */
export function outfitRaven(char, weapons, hair, white = false) {
  parts ??= { outfit: buildOutfit(), cape: buildCape(), hood: fuse(hood()), hair: {}, cuff: cuffs(), boot: boots() };
  const u = char.userData, take = (part) => (white ? whiten(part.clone()) : part.clone());
  u.ownOutfit = u.hidesPack = true;
  u.armorGroup.visible = false;
  u.hairMesh.visible = false;
  u.inner.add(take(parts.outfit));
  const mask = ARMOR_HEAD_LOOKS.halfMask();
  for (const part of mask) part.position.y -= HEAD_Y;
  parts.hair[hair] ??= fuse(new THREE.Group().add(...HAIR[hair]()));
  const hoodPart = take(parts.hood);
  hoodPart.name = 'hood';
  u.head.add(hoodPart, parts.hair[hair].clone(), ...mask);
  for (const s of sides) {
    const brow = slab(0.08, 0.017, 0.018, 0.004, clothDark, s * 0.1, 0.075, 0.281);
    brow.rotation.set(-0.25, s * 0.35, s * 0.3);
    u.head.add(brow);
  }
  for (const hand of Object.values(u.hands)) hand.add(take(parts.cuff));
  for (const boot of u.boots) boot.add(take(parts.boot));
  u.cape = new THREE.Group();
  u.cape.position.set(...CAPE_AT);
  u.back = new THREE.Group();
  u.back.add(...weapons.map(sling));
  u.cape.add(take(parts.cape), u.back);
  u.inner.add(u.cape);
}

/** 披風隨走跑揚起，翻滾時張得更開。接在 poseChibi() 之後 */
export function poseRavenCape(char, { dt = 1 / 60, time = 0, moving = 0, rolling = false } = {}) {
  const { cape, run } = char.userData;
  const lift = rolling ? 0.5 : 0.3 * run.k + 0.1 * moving;
  cape.rotation.x += (lift - cape.rotation.x) * (1 - Math.exp(-12 * dt));
  cape.rotation.x += 0.015 * Math.sin(time * 9) * (moving || rolling ? 1 : 0.2);
  cape.rotation.z = 0.04 * Math.sin(time * 6) * moving;
}
