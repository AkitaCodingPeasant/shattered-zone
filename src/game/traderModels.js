import * as THREE from 'three';
import { TRADERS } from '../data/traders.js';
import { makeChibi } from './chibi.js';
import { fabric, hood } from './elementTrio.js';
import { brass, brightSilver, cord, cylinder, darkSilver, fuse, leather, leatherEdge, material, mesh, onBody, onRibbon, plate, ribbon, sheet, silver, slab, stud, tapered, wrap, y } from './bossGear.js';

/**
 * 五位商人的模型與站姿（目前只有角色預覽使用）。商人不拿武器，手上是各自的隨身物。
 * 每人一個 build 函式，回傳：
 *   body 身上的衣物（inner 座標，高度用 y() 換算）、head 頭部（以頭心為原點）
 *   hand 兩手共用的手套袖口、boot 靴筒、held { r, l } 手上的隨身物（可再分成會動的零件）
 * 待機姿勢在 GESTURES，由 poseTrader() 接在 poseChibi() 之後套用。
 */
const TAU = Math.PI * 2;
const sides = [-1, 1];
const { smoothstep } = THREE.MathUtils;
const cloth = (color) => material(color, 0.93);

const linen = cloth(0xe9dfc8);
const parchment = cloth(0xf3e6c3);
const ink = cloth(0x3b3029);
const greyHair = material(0x96959e, 0.86);
const blackHair = material(0x242026, 0.86);
const brownHair = material(0x4c2e21, 0.86);
const bone = material(0xeadfc4, 0.7);
const gold = material(0xd9a441, 0.42, 0.42);

const LOOKS = {
  otto: { scale: [1.1, 0.99, 1.12], tunic: 0xe9dfc8, skin: 0, hair: 4, hairStyle: 'sidePart', color: '#a9d3a4', build: otto },
  margot: { scale: [0.98, 1.1, 0.97], tunic: 0x2b2528, skin: 0, hair: 4, hairStyle: 'shoulder', color: '#f0a0a0', build: margot },
  merrick: { scale: [1.05, 1.03, 1.05], tunic: 0xf0dfc0, skin: 2, hair: 2, hairStyle: 'tousled', color: '#ffc27a', build: merrick },
  sai: { scale: [0.94, 0.98, 0.95], tunic: 0x2c2838, skin: 1, hair: 2, hairStyle: 'hoodTousled', eyes: material(0x7a5ad0, 0.4), color: '#c9b6ff', build: sai },
  urga: { scale: [1.17, 1.14, 1.14], tunic: 0x74502f, skin: 2, hair: 0, hairStyle: 'hoodTousled', color: '#e3c79a', build: urga },
};
/** 預覽用的名字與標籤顏色 */
export const TRADER_MODELS = Object.fromEntries(TRADERS.map(({ id, name, person }) => [id, { name: `${person}・${name}`, color: LOOKS[id].color }]));

// ---------- 共用的造型工具 ----------
const group = (...parts) => new THREE.Group().add(...parts);
function placed(part, [x, h, z], [rx, ry, rz] = [0, 0, 0]) {
  part.position.set(x, h, z);
  part.rotation.set(rx, ry, rz);
  return part;
}
/** 繞著身體垂下的布：profile 由上到下 [高度, 半徑]，gap 是正面開口（弧度），folds 是布褶數、amp 是下襬起伏 */
function drape(profile, mat, { gap = 0, folds = 9, amp = 0.03, seg = 54 } = {}) {
  const rows = profile.map((_, i) => i / (profile.length - 1));
  return fabric(rows, seg, (t, u) => {
    const [h, r] = profile[Math.round(t * (profile.length - 1))];
    const a = gap / 2 + (TAU - gap) * u;
    const k = r * (1 + amp * t * t * Math.cos(folds * a));
    return [Math.sin(a) * k * 1.06, y(h), Math.cos(a) * k * 0.95];
  }, mat);
}
/** 開口兩側的滾邊 */
const edging = (profile, gap, r, mat) => sides.map((s) => cord(profile.map(([h, radius]) => onBody(s * gap / 2, radius + 0.004, h)), r, mat, 20));
const trousers = (mat, top = 0.292) => wrap([[0.03, 0.12], [0.13, 0.14], [0.215, 0.195], [0.27, 0.27], [top, 0.42]], 0, TAU, mat, 22);
const belt = (mat, h = 0.44, r = 0.31, half = 0.035) => wrap([[r - 0.012, h - half - 0.004], [r, h - half], [r, h + half], [r - 0.012, h + half + 0.004]], 0, TAU, mat, 26);
const sleeve = (s, mat, r = 0.118) => {
  const part = mesh(new THREE.SphereGeometry(r, 14, 10), mat, s * 0.272, y(0.752), 0);
  part.scale.set(0.95, 0.95, 1.05);
  return part;
};
/** 貼著臉的一片（鬍子、面巾）：half 左右各多寬，高度相對頭心 */
function faceBand(r, half, top, bottom, mat) {
  const start = Math.acos(top / r), end = Math.acos(bottom / r);
  return mesh(new THREE.SphereGeometry(r, 24, 8, Math.PI / 2 - half, half * 2, start, end - start), sheet(mat), 0, 0, 0);
}
const cuff = (mat, trim) => group(
  mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.09, 12).rotateX(Math.PI / 2), mat, 0, 0, -0.095),
  mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 16), trim, 0, 0, -0.138));
const gloved = (mat) => mesh(new THREE.SphereGeometry(0.096, 14, 10), mat, 0, 0, 0);
const boot = (mat, trim, r = 0.092) => group(cylinder(r, 0.17, mat, 0, 0.1, -0.02, 12), cylinder(r + 0.006, 0.012, mat, 0, 0.182, -0.02, 12), cylinder(r + 0.01, 0.028, trim, 0, 0.165, -0.02, 12));

// ---------- 奧托：公會櫃檯，綠背心、圓框眼鏡、八字鬍、登記簿與羽毛筆 ----------
function otto() {
  const green = cloth(0x3d6146), darkGreen = cloth(0x2a4231), wine = cloth(0x8b2f38), brown = cloth(0x54402f), apron = material(0x7d5534, 0.88);
  const vest = [[0.88, 0.225], [0.79, 0.297], [0.66, 0.322], [0.54, 0.335], [0.43, 0.327], [0.35, 0.338]];
  const body = group(trousers(brown, 0.31), drape(vest, green, { gap: 0.3, amp: 0 }), ...edging(vest, 0.3, 0.011, darkGreen),
    wrap([[0.31, 0.36], [0.322, 0.54], [0.31, 0.66], [0.28, 0.79]], 0, 0.42, linen, 4),
    ...sides.flatMap((s) => [sleeve(s, linen, 0.125),
      placed(mesh(new THREE.TorusGeometry(0.108, 0.016, 6, 20).rotateX(Math.PI / 2), wine, 0, 0, 0), [s * 0.305, y(0.7), 0], [0, 0, s * 0.62])]),
    // 半身圍裙與口袋
    wrap([[0.374, 0.215], [0.366, 0.3], [0.352, 0.425]], 0, 1.75, apron, 14), wrap([[0.381, 0.25], [0.373, 0.335]], 0, 0.82, leatherEdge, 8),
    belt(leather, 0.43, 0.36, 0.024),
    // 領結
    wrap([[0.262, 0.85], [0.215, 0.93]], 0, TAU, linen, 24), stud(0.026, wine, 0, y(0.845), 0.272));
  for (const s of sides) body.add(plate([[0, -0.012], [s * 0.085, -0.045], [s * 0.085, 0.045], [0, 0.012]], 0.022, 0.006, wine, 0, y(0.845), 0.268));
  for (const h of [0.52, 0.61, 0.7]) { const at = onBody(0.2, 0.338, h); body.add(stud(0.015, brass, at.x, at.y, at.z)); }
  // 公會徽章：天秤盾牌
  const badge = group(plate([[-0.05, 0.05], [0.05, 0.05], [0.05, -0.012], [0, -0.062], [-0.05, -0.012]], 0.016, 0.006, gold, 0, 0, 0),
    slab(0.008, 0.066, 0.01, 0.001, darkGreen, 0, 0, 0.018), slab(0.064, 0.008, 0.01, 0.001, darkGreen, 0, 0.022, 0.018),
    ...sides.map((s) => slab(0.024, 0.008, 0.01, 0.001, darkGreen, s * 0.026, -0.004, 0.018)));
  body.add(placed(badge, [-0.165, y(0.705), 0.278], [-0.1, -0.52, 0]));
  // 腰側的鑰匙圈
  const keys = group(mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 18), brass, 0, 0, 0));
  for (const a of [-0.45, 0, 0.45]) keys.add(placed(group(slab(0.01, 0.085, 0.008, 0.001, silver, 0, -0.085, 0), slab(0.028, 0.022, 0.008, 0.001, silver, 0.012, -0.118, 0)), [0, 0, a * 0.03], [0, 0, a]));
  body.add(placed(keys, [0.345, y(0.375), 0.13], [0, 1.2, 0]));

  const head = new THREE.Group();
  for (const s of sides) {
    head.add(mesh(new THREE.TorusGeometry(0.066, 0.0095, 8, 24), brass, s * 0.1, 0.008, 0.31),
      cord([[s * 0.164, 0.015, 0.302], [s * 0.255, 0.03, 0.2], [s * 0.315, 0.035, 0.02]], 0.008, brass),
      tapered([[s * 0.002, -0.09, 0.306], [s * 0.06, -0.112, 0.302], [s * 0.125, -0.108, 0.278], [s * 0.168, -0.066, 0.268]], 0.031, greyHair),
      placed(slab(0.085, 0.022, 0.022, 0.007, greyHair, 0, 0, 0), [s * 0.103, 0.102, 0.276], [-0.3, s * 0.35, -s * 0.12]));
  }
  head.add(cord([[-0.034, 0.018, 0.312], [0, 0.03, 0.318], [0.034, 0.018, 0.312]], 0.008, brass), stud(0.032, material(0xe5b48e, 0.75), 0, -0.045, 0.306));

  // 登記簿：站著寫字時打開，走路時合上
  const open = new THREE.Group();
  for (const s of sides) {
    const page = group(slab(0.175, 0.012, 0.225, 0.004, wine, s * 0.09, 0, 0), slab(0.16, 0.022, 0.205, 0.003, parchment, s * 0.085, 0.018, 0));
    for (let i = 0; i < 6; i++) page.add(slab(i % 3 === 2 ? 0.07 : 0.11, 0.002, 0.007, 0.0005, ink, s * 0.088 - (i % 3 === 2 ? 0.02 : 0), 0.0335, -0.075 + i * 0.03));
    page.rotation.z = s * 0.13;
    open.add(page);
  }
  open.add(slab(0.018, 0.002, 0.25, 0.001, gold, 0.004, 0.03, 0.012));
  const closed = group(slab(0.055, 0.25, 0.19, 0.006, wine, 0, 0, 0), slab(0.042, 0.236, 0.186, 0.002, parchment, 0, 0, 0.012), slab(0.066, 0.025, 0.196, 0.003, gold, 0, 0.07, 0), slab(0.066, 0.025, 0.196, 0.003, gold, 0, -0.07, 0));
  const quill = group(cord([[0, -0.1, 0], [0, 0.06, 0.004], [0.022, 0.26, 0.012]], 0.0075, bone),
    plate([[0.002, 0.05], [-0.034, 0.11], [-0.03, 0.2], [0.018, 0.3], [0.05, 0.21], [0.038, 0.1]], 0.004, 0.002, linen, 0, 0, 0.006));
  return { body, head, hand: cuff(linen, wine), boot: boot(leather, leatherEdge),
    held: { l: { open: [open, [0.14, 0.07, 0.05], [-0.3, 0, 0]], closed: [closed, [0.035, 0.05, 0.02], [0.1, 0.1, 0]] }, r: { quill: [quill, [-0.012, 0.03, 0.045], [-0.35, 0, -0.38]] } } };
}

// ---------- 瑪歌：獵巫審判官，寬簷帽、黑長外套紅滾邊、銀徽、封蠟令狀 ----------
function margot() {
  const black = cloth(0x2c2930), dark = cloth(0x1d1b20), red = cloth(0xa3202c), wine = cloth(0x671b25), wax = material(0xb8242f, 0.45);
  const coat = [[0.9, 0.23], [0.8, 0.292], [0.62, 0.293], [0.47, 0.288], [0.34, 0.33], [0.22, 0.375], [0.11, 0.415]];
  const cape = [[0.955, 0.2], [0.905, 0.29], [0.83, 0.368], [0.74, 0.405], [0.65, 0.425]];
  const body = group(trousers(dark), wrap([[0.276, 0.42], [0.277, 0.68], [0.25, 0.82], [0.2, 0.9]], 0, 0.75, wine, 6),
    drape(coat, black, { gap: 0.5, folds: 8, amp: 0.055 }), ...edging(coat, 0.5, 0.013, red),
    drape(coat.slice(-2).map(([h, r], i) => [i ? h : h - 0.07, i ? r + 0.004 : r + 0.026]), red, { gap: 0.5, folds: 8, amp: 0.055 }),
    drape(cape, black, { gap: 1.05, folds: 7, amp: 0.03 }), ...edging(cape, 1.05, 0.012, red),
    drape([[0.69, 0.421], [0.645, 0.432]], red, { gap: 1.05, folds: 7, amp: 0.03 }),
    belt(leather, 0.45, 0.305, 0.03), slab(0.09, 0.075, 0.018, 0.005, silver, 0, y(0.45), 0.294), slab(0.052, 0.04, 0.012, 0.002, dark, 0, y(0.45), 0.308),
    // 立領與白領巾
    wrap([[0.255, 0.86], [0.222, 0.96]], Math.PI, TAU - 0.9, black, 20), wrap([[0.246, 0.855], [0.212, 0.94]], 0, TAU, linen, 24));
  for (const [i, h] of [0.845, 0.79, 0.735].entries()) body.add(plate([[-0.03 - i * 0.012, 0.03], [0.03 + i * 0.012, 0.03], [0.045 + i * 0.012, -0.035], [0, -0.05], [-0.045 - i * 0.012, -0.035]], 0.012, 0.007, linen, 0, y(h), 0.284 - i * 0.004));
  for (const s of sides) for (const h of [0.54, 0.6]) { const at = onBody(s * 0.36, 0.303, h); body.add(stud(0.015, silver, at.x, at.y, at.z)); }
  // 審判官銀鏈：眼睛形的銀徽
  for (const s of sides) body.add(cord([[s * 0.2, y(0.88), 0.2], [s * 0.15, y(0.74), 0.3], [0.0, y(0.655), 0.312]], 0.0095, silver));
  const seal = group(mesh(new THREE.TorusGeometry(0.046, 0.01, 8, 24), brightSilver, 0, 0, 0), plate([[-0.042, 0], [0, 0.024], [0.042, 0], [0, -0.024]], 0.012, 0.004, brightSilver, 0, 0, 0), stud(0.014, wax, 0, 0, 0.012),
    slab(0.012, 0.055, 0.01, 0.002, brightSilver, 0, -0.075, 0));
  body.add(placed(seal, [0, y(0.625), 0.322]));

  const hat = group(cylinder(0.46, 0.022, black, 0, 0, 0, 40), mesh(new THREE.TorusGeometry(0.46, 0.014, 6, 44).rotateX(Math.PI / 2), dark, 0, 0, 0),
    mesh(new THREE.CylinderGeometry(0.295, 0.362, 0.25, 30), black, 0, 0.13, 0), mesh(new THREE.TorusGeometry(0.288, 0.014, 6, 30).rotateX(Math.PI / 2), black, 0, 0.252, 0),
    mesh(new THREE.CylinderGeometry(0.354, 0.37, 0.058, 30, 1), red, 0, 0.041, 0),
    slab(0.082, 0.072, 0.016, 0.005, silver, 0, 0.045, 0.369), slab(0.045, 0.036, 0.012, 0.002, red, 0, 0.045, 0.382));
  const head = group(placed(hat, [0, 0.165, -0.02], [-0.2, 0, 0.03]));
  for (const s of sides) head.add(placed(slab(0.08, 0.014, 0.016, 0.004, greyHair, 0, 0, 0), [s * 0.1, 0.078, 0.285], [-0.25, s * 0.35, s * 0.24]));

  const writ = group(mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.36, 14), parchment, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.045, 14), red, 0, 0.09, 0),
    slab(0.028, 0.11, 0.005, 0.001, red, 0.012, 0.03, 0.04), placed(cylinder(0.032, 0.014, wax, 0, 0, 0, 14), [0, 0.09, 0.043], [Math.PI / 2, 0, 0]),
    ...sides.map((s) => mesh(new THREE.TorusGeometry(0.022, 0.005, 5, 14).rotateX(Math.PI / 2), ink, 0, s * 0.18, 0)));
  return { body, head, hand: group(gloved(dark), cuff(black, red)), boot: boot(dark, red),
    held: { r: { writ: [writ, [0, 0.05, 0.02], [0.45, 0, -0.25]] } } };
}

// ---------- 梅瑞克：火藥商，橘背心、青色腰帶、護目鏡、背上的火藥桶 ----------
function merrick() {
  const orange = cloth(0xc9782c), trim = cloth(0xf0c069), teal = cloth(0x2f7180), pants = cloth(0x2f4450), wood = material(0x8b5a33, 0.85), darkWood = material(0x6d4425, 0.88);
  const iron = material(0x565d66, 0.5, 0.4), lens = material(0x7fd6da, 0.15, 0.1), lead = material(0x8d949e, 0.35, 0.5), red = cloth(0xb5321f);
  const coat = [[0.89, 0.235], [0.8, 0.3], [0.62, 0.305], [0.46, 0.303], [0.33, 0.338], [0.22, 0.366]];
  const body = group(trousers(pants), drape(coat, orange, { gap: 0.95, folds: 9, amp: 0.045 }), ...edging(coat, 0.95, 0.014, trim),
    drape([[0.255, 0.361], [0.212, 0.373]], trim, { gap: 0.95, folds: 9, amp: 0.045 }),
    ...sides.flatMap((s) => [sleeve(s, linen, 0.12), mesh(new THREE.SphereGeometry(0.132, 14, 6, 0, TAU, 0, 1.25), sheet(orange), s * 0.268, y(0.765), 0)]),
    // 寬腰帶與垂下的兩條帶尾
    belt(teal, 0.45, 0.318, 0.055), stud(0.044, teal, -0.17, y(0.45), 0.268));
  for (const [x, len, roll] of [[-0.19, 0.2, 0.1], [-0.14, 0.15, -0.12]]) body.add(placed(slab(0.06, len, 0.012, 0.004, teal, 0, 0, 0), [x, y(0.42 - len / 2), 0.315], [-0.12, -0.4, roll]));
  // 斜背帶掛著一排紙包火藥
  body.add(ribbon(0.335, 0.66, 0.16, 0.03, leather),
    ...onRibbon(0.339, 0.66, 0.16, [-0.72, -0.44, -0.16, 0.12, 0.4, 0.68], () => new THREE.CylinderGeometry(0.02, 0.02, 0.085, 8), parchment),
    ...onRibbon(0.342, 0.66, 0.16, [-0.72, -0.44, -0.16, 0.12, 0.4, 0.68], () => new THREE.CylinderGeometry(0.022, 0.022, 0.022, 8), red));
  // 火藥角
  body.add(tapered([[0.33, y(0.42), 0.17], [0.37, y(0.33), 0.2], [0.355, y(0.24), 0.265], [0.29, y(0.215), 0.33]], 0.052, bone), mesh(new THREE.SphereGeometry(0.053, 12, 8), brass, 0.33, y(0.425), 0.168));
  // 背上的火藥桶
  const staves = mesh(new THREE.LatheGeometry([[0, -0.205], [0.142, -0.205], [0.168, -0.1], [0.176, 0], [0.168, 0.1], [0.142, 0.205], [0.142, 0.185], [0, 0.185]].map(([r, h]) => new THREE.Vector2(r, h)), 14), wood, 0, 0, 0);
  staves.geometry = staves.geometry.toNonIndexed();
  staves.geometry.computeVertexNormals();
  staves.geometry.userData.shared = true;
  const keg = group(staves);
  for (const [h, r] of [[-0.165, 0.158], [-0.075, 0.176], [0.075, 0.176], [0.165, 0.158]]) keg.add(mesh(new THREE.CylinderGeometry(r, r, 0.028, 20), iron, 0, h, 0));
  keg.add(cylinder(0.139, 0.012, darkWood, 0, 0.186, 0, 18), cylinder(0.036, 0.04, brass, 0, 0.205, 0, 12), cord([[0, 0.22, 0], [0.02, 0.27, -0.01], [0.075, 0.29, 0.01], [0.09, 0.25, 0.03]], 0.0095, linen));
  // 桶身的火焰標記，朝後
  keg.add(placed(plate([[0, -0.06], [0.042, -0.035], [0.046, 0.005], [0.022, 0.03], [0.012, 0.065], [-0.014, 0.03], [-0.03, 0.04], [-0.046, -0.01], [-0.034, -0.045]], 0.012, 0.003, red, 0, 0, 0), [0, 0, -0.178], [0, Math.PI, 0]));
  body.add(placed(keg, [0, y(0.66), -0.45], [-0.08, 0, 0]));
  for (const s of sides) body.add(cord([[s * 0.15, y(0.5), -0.36], [s * 0.2, y(0.82), -0.24], [s * 0.19, y(0.91), -0.05], [s * 0.2, y(0.84), 0.225], [s * 0.235, y(0.72), 0.285], [s * 0.27, y(0.58), 0.262]], 0.018, leather, 26));

  const head = group(faceBand(0.313, 1.35, -0.075, -0.3, blackHair), tapered([[0, -0.23, 0.2], [0, -0.29, 0.235], [0, -0.345, 0.27]], 0.085, blackHair));
  for (const s of sides) {
    head.add(tapered([[0, -0.086, 0.306], [s * 0.06, -0.09, 0.304], [s * 0.13, -0.12, 0.276]], 0.026, blackHair),
      placed(slab(0.085, 0.022, 0.022, 0.006, blackHair, 0, 0, 0), [s * 0.103, 0.082, 0.278], [-0.3, s * 0.35, s * -0.18]),
      placed(group(cylinder(0.075, 0.07, brass, 0, 0, 0, 18), cylinder(0.058, 0.076, lens, 0, 0, 0, 18)), [s * 0.09, 0.19, 0.325], [Math.PI / 2 - 0.42, 0, -s * 0.24]));
  }
  const band = mesh(new THREE.TorusGeometry(0.352, 0.019, 6, 40).rotateX(Math.PI / 2), leather, 0, 0.175, -0.02);
  band.rotation.x = -0.05;
  head.add(band, slab(0.05, 0.022, 0.03, 0.004, brass, 0, 0.19, 0.36), mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 18).rotateY(Math.PI / 2), gold, 0.318, -0.075, 0.03));

  return { body, head, hand: cuff(linen, orange), boot: boot(leather, trim, 0.096),
    held: { r: { ball: [stud(0.043, lead, 0, 0, 0), [0, 0.12, 0], [0, 0, 0]] } } };
}

// ---------- 賽伊：黑市符文商，紫兜帽斗篷、面巾、斗篷內側掛滿銀片 ----------
const runeGlow = material(0xc8a8ff, 0.3);
runeGlow.emissive.setHex(0x7a3cff);
runeGlow.emissiveIntensity = 0.85;
/** 符文銀片：四種刻紋 */
function runeChip(kind, k = 1) {
  const g = group(plate([[-0.032, -0.05], [0.032, -0.05], [0.032, 0.036], [0.018, 0.052], [-0.018, 0.052], [-0.032, 0.036]], 0.008, 0.004, brightSilver, 0, 0, 0));
  const marks = [
    [[0, 0, 0.064, 0], [0.01, 0.012, 0.034, -0.9]], [[0, 0.004, 0.05, 0.6], [0, 0.004, 0.05, -0.6]],
    [[-0.009, 0, 0.056, 0], [0.011, 0, 0.056, 0]], [[0, 0.016, 0.034, 0.9], [0, -0.014, 0.034, -0.9]],
  ][kind % 4];
  for (const z of [0.009, -0.009]) for (const [x, h, len, roll] of marks) g.add(placed(slab(0.008, len, 0.004, 0.001, runeGlow, 0, 0, 0), [x, h, z], [0, 0, roll]));
  g.scale.setScalar(k);
  return g;
}
function sai() {
  const purple = cloth(0x43356a), dark = cloth(0x2a2340), lilac = cloth(0x8c74cc), under = cloth(0x393446);
  const cloak = [[0.95, 0.215], [0.87, 0.31], [0.74, 0.355], [0.55, 0.37], [0.36, 0.395], [0.2, 0.42], [0.09, 0.435]];
  const gap = 1.25;
  const body = group(trousers(dark), wrap([[0.31, 0.24], [0.288, 0.42], [0.28, 0.6], [0.27, 0.76], [0.2, 0.9]], 0, 2, under, 14),
    drape(cloak, purple, { gap, folds: 9, amp: 0.05 }), drape(cloak.map(([h, r]) => [h + 0.004, r * 0.965]), lilac, { gap: gap + 0.03, folds: 9, amp: 0.05 }),
    drape([[0.15, 0.434], [0.115, 0.44]], lilac, { gap, folds: 9, amp: 0.05 }),
    ...edging(cloak, gap, 0.014, lilac), belt(leather, 0.45, 0.3, 0.026), slab(0.07, 0.06, 0.016, 0.004, silver, 0, y(0.45), 0.29),
    // 斗篷扣
    cord([onBody(-0.6, 0.31, 0.86), [0, y(0.8), 0.315], onBody(0.6, 0.31, 0.86)], 0.009, silver));
  for (const s of sides) { const at = onBody(s * 0.6, 0.322, 0.865); body.add(stud(0.026, silver, at.x, at.y, at.z)); }
  // 胸前橫掛的三排銀片
  let kind = 0;
  for (const [h, angles] of [[0.7, [-0.42, -0.14, 0.14, 0.42]], [0.565, [-0.44, -0.15, 0.15, 0.44]], [0.33, [-0.45, 0.45]]]) {
    if (h > 0.5) body.add(cord([-0.62, -0.3, 0, 0.3, 0.62].map((a) => onBody(a, 0.293, h + 0.055)), 0.008, leather));
    for (const a of angles) {
      const at = onBody(a, 0.303, h);
      body.add(placed(runeChip(kind++), [at.x, at.y, at.z + 0.004], [0, a, 0]));
    }
  }
  // 腰後的貨匣
  body.add(placed(group(slab(0.2, 0.13, 0.1, 0.008, leather, 0, 0, 0), slab(0.21, 0.045, 0.112, 0.006, leatherEdge, 0, 0.05, 0), slab(0.035, 0.05, 0.12, 0.004, silver, 0, 0.02, 0)), [0, y(0.45), -0.44], [0.08, 0, 0]));

  const head = group(hood(purple, lilac), faceBand(0.318, 1.7, -0.045, -0.29, dark),
    cord([-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((a) => [Math.sin(a) * 0.318, -0.045 - 0.012 * Math.cos(a * 2), Math.cos(a) * 0.318]), 0.011, lilac, 32));
  for (const s of sides) head.add(placed(slab(0.075, 0.014, 0.016, 0.004, blackHair, 0, 0, 0), [s * 0.102, 0.078, 0.284], [-0.25, s * 0.35, s * 0.1]));

  const fan = new THREE.Group();
  for (const [i, a] of [0.42, 0, -0.42].entries()) fan.add(placed(runeChip(i, 1.25), [-Math.sin(a) * 0.13, Math.cos(a) * 0.13, i * 0.013], [0, 0, a]));
  return { body, head, hand: group(gloved(dark), cuff(under, lilac)), boot: boot(dark, lilac),
    held: { l: { fan: [fan, [0, 0.02, 0.03], [-0.25, 0.1, 0]] }, r: { chip: [runeChip(3, 1.35), [0, 0.2, 0], [0, 0, 0]] } } };
}

// ---------- 烏爾加：格森斯獵團首領，狼皮披肩、髮辮、獸牙項鍊、背上的皮捲與鹿角 ----------
function urga() {
  const fur = cloth(0x94816a), darkFur = cloth(0x62513f), paleFur = cloth(0xcfbb98), hide = cloth(0x74502f), darkHide = cloth(0x4d3320), moss = cloth(0x50704a), clay = cloth(0xb5482c), nose = material(0x1d1a1a, 0.5);
  const skirt = [[0.5, 0.292], [0.42, 0.306], [0.32, 0.345], [0.2, 0.383]];
  const body = group(trousers(darkHide), drape(skirt, hide, { folds: 11, amp: 0.05 }),
    // 織紋腰巾：前後各一片
    ...[0, Math.PI].flatMap((a) => [wrap([[0.402, 0.13], [0.372, 0.27], [0.322, 0.44]], a, 0.72, moss, 6),
      wrap([[0.401, 0.165], [0.394, 0.195]], a, 0.72, paleFur, 6), wrap([[0.388, 0.225], [0.382, 0.25]], a, 0.72, clay, 6)]),
    belt(darkHide, 0.46, 0.32, 0.045), ...[-0.05, 0.05].map((h) => belt(leatherEdge, 0.46 + h, 0.32, 0.006)));
  for (const a of [-0.24, -0.08, 0.08, 0.24]) body.add(placed(plate([[-0.026, 0.024], [0.026, 0.024], [0, -0.034]], 0.01, 0.003, bone, 0, 0, 0), [Math.sin(a) * 0.35, y(0.46), Math.cos(a) * 0.31], [0, a, 0]));
  // 皮衣下襬的流蘇
  for (let i = 0; i < 26; i++) { const at = onBody(i / 26 * TAU, 0.385, 0.185); body.add(placed(slab(0.018, 0.075, 0.008, 0.002, leatherEdge, 0, 0, 0), at.toArray(), [0, i / 26 * TAU, 0])); }
  // 一圈圈毛束疊成的披肩
  for (const [r, h, n, len, mat, tilt] of [[0.385, 0.735, 22, 0.17, darkFur, 0.35], [0.335, 0.815, 20, 0.16, fur, 0.62], [0.262, 0.885, 16, 0.14, paleFur, 0.95]]) {
    for (let i = 0; i < n; i++) {
      const a = (i + (n % 4 ? 0.5 : 0)) / n * TAU, at = onBody(a, r, h);
      const tuft = mesh(new THREE.ConeGeometry(0.058, len * (1 + 0.14 * Math.sin(i * 2.4)), 6), mat, 0, 0, 0);
      tuft.scale.z = 0.6;
      tuft.rotation.set(Math.PI - tilt, 0, 0);
      body.add(placed(group(tuft), at.toArray(), [0, a, 0]));
    }
  }
  body.add(wrap([[0.36, 0.76], [0.31, 0.86], [0.2, 0.95]], 0, TAU, darkFur, 26));
  // 獸牙項鍊
  body.add(cord([-1, -0.5, 0, 0.5, 1].map((a) => [Math.sin(a) * 0.29, y(0.86 - 0.145 * Math.cos(a) ** 2), 0.12 + Math.cos(a) * 0.275]), 0.01, darkHide, 24));
  for (const a of [-0.62, -0.31, 0, 0.31, 0.62]) {
    const tooth = mesh(new THREE.ConeGeometry(0.021, a ? 0.075 : 0.105, 7), bone, 0, 0, 0);
    body.add(placed(tooth, [Math.sin(a) * 0.29, y(0.82 - 0.145 * Math.cos(a) ** 2), 0.13 + Math.cos(a) * 0.275], [Math.PI, 0, -a * 0.3]));
  }
  // 號角
  body.add(tapered([[-0.3, y(0.32), 0.27], [-0.375, y(0.3), 0.19], [-0.41, y(0.36), 0.08], [-0.39, y(0.45), 0.0]], 0.055, bone),
    placed(mesh(new THREE.TorusGeometry(0.052, 0.012, 6, 16), brass, 0, 0, 0), [-0.302, y(0.32), 0.268], [0, 0.75, 0]));
  // 背後的皮捲與鹿角
  for (const [h, r, mat, end, len] of [[0.5, 0.098, hide, paleFur, 0.6], [0.67, 0.088, moss, clay, 0.52]]) {
    body.add(placed(group(cylinder(r, len, mat, 0, 0, 0, 14), cylinder(r * 0.8, len + 0.012, end, 0, 0, 0, 14), cylinder(r * 0.42, len + 0.024, mat, 0, 0, 0, 12),
      ...sides.map((s) => cylinder(r + 0.009, 0.03, darkHide, 0, s * len * 0.27, 0, 14))), [0, y(h), -0.46], [0, 0, Math.PI / 2]));
  }
  for (const s of sides) {
    const p = (x, h, z) => [s * x, y(h), z];
    body.add(tapered([p(0.13, 0.7, -0.5), p(0.27, 0.9, -0.53), p(0.42, 1.06, -0.52), p(0.45, 1.3, -0.46)], 0.034, bone, 18),
      tapered([p(0.27, 0.9, -0.53), p(0.29, 1.03, -0.5), p(0.27, 1.13, -0.47)], 0.023, bone), tapered([p(0.41, 1.05, -0.52), p(0.53, 1.11, -0.5), p(0.58, 1.21, -0.47)], 0.022, bone));
  }

  // 狼頭皮帽：狼吻壓在額頭上方
  const fluff = new THREE.Group();
  const pelt = mesh(new THREE.SphereGeometry(0.368, 26, 14, 0, TAU, 0, Math.PI * 0.6), sheet(fur), 0, 0.035, -0.035);
  pelt.rotation.x = -0.62;
  const muzzle = group(plate([[-0.1, -0.05], [0.1, -0.05], [0.082, 0.04], [0.042, 0.075], [-0.042, 0.075], [-0.082, 0.04]], 0.2, 0.014, fur, 0, 0, 0),
    slab(0.062, 0.03, 0.2, 0.01, darkFur, 0, 0.076, 0), stud(0.034, nose, 0, 0.05, 0.12));
  for (const s of sides) muzzle.add(placed(mesh(new THREE.ConeGeometry(0.016, 0.06, 6), bone, 0, 0, 0), [s * 0.07, -0.08, 0.085], [Math.PI, 0, 0]), placed(mesh(new THREE.ConeGeometry(0.012, 0.042, 6), bone, 0, 0, 0), [s * 0.085, -0.075, 0.03], [Math.PI, 0, 0]));
  // 狼皮後腦與背脊的毛束
  for (const [polar, n, mat] of [[0.75, 7, darkFur], [1.15, 9, fur], [1.55, 10, darkFur], [1.95, 10, fur]]) {
    for (let i = 0; i < n; i++) {
      const a = Math.PI + (i / (n - 1) - 0.5) * 2, r = 0.375;
      const tuft = placed(mesh(new THREE.ConeGeometry(0.062, 0.17, 5), mat, 0, 0, 0), [0, 0, 0], [Math.PI - 0.28 - Math.max(0, 1.2 - polar) * 0.9, 0, 0]);
      tuft.scale.z = 0.45;
      fluff.add(placed(group(tuft), [Math.sin(a) * Math.sin(polar) * r, 0.035 + Math.cos(polar) * r, -0.035 + Math.cos(a) * Math.sin(polar) * r], [0, a, 0]));
    }
  }
  const head = group(pelt, fluff, placed(muzzle, [0, 0.265, 0.305], [0.2, 0, 0]));
  for (const s of sides) {
    head.add(placed(slab(0.06, 0.014, 0.012, 0.004, nose, 0, 0, 0), [s * 0.115, 0.327, 0.23], [-0.7, s * 0.3, s * 0.3]),
      placed(group(mesh(new THREE.ConeGeometry(0.082, 0.18, 4), fur, 0, 0, 0), mesh(new THREE.ConeGeometry(0.05, 0.13, 4), darkFur, 0, -0.012, 0.027)), [s * 0.2, 0.415, 0.0], [-0.1, 0, -s * 0.32]));
    // 頰邊毛束
    for (const [a, h] of [[1.15, 0.03], [1.3, -0.08], [1.55, -0.16]]) head.add(placed(mesh(new THREE.ConeGeometry(0.05, 0.16, 6), a > 1.2 ? darkFur : fur, 0, 0, 0), [s * Math.sin(a) * 0.345, h, Math.cos(a) * 0.345], [Math.PI, 0, s * 0.2]));
    // 髮辮：一節節變細，尾端骨環
    for (let i = 0; i < 7; i++) {
      const k = i / 6, bead = mesh(new THREE.SphereGeometry(0.05 - 0.013 * k, 10, 8), brownHair, s * (0.245 - 0.035 * k + (i % 2 ? 0.008 : -0.008)), -0.1 - 0.4 * k, 0.215 + 0.13 * Math.sin(k * 1.9));
      bead.scale.set(1, 0.95, 0.85);
      head.add(bead);
    }
    head.add(mesh(new THREE.CylinderGeometry(0.045, 0.041, 0.042, 12), bone, s * 0.21, -0.525, 0.338), tapered([[s * 0.21, -0.53, 0.338], [s * 0.208, -0.57, 0.34], [s * 0.2, -0.62, 0.338]], 0.034, brownHair),
      // 戰紋
      ...[-0.055, -0.095].map((h, i) => { const a = s * 0.55, r = Math.sqrt(0.302 ** 2 - h * h); return placed(slab(0.085 - i * 0.02, 0.017, 0.006, 0.002, clay, 0, 0, 0), [Math.sin(a) * r, h, Math.cos(a) * r], [0.25, a, s * 0.12]); }),
      placed(slab(0.085, 0.022, 0.022, 0.006, brownHair, 0, 0, 0), [s * 0.103, 0.08, 0.278], [-0.3, s * 0.35, s * 0.2]));
  }
  const wrist = group(mesh(new THREE.CylinderGeometry(0.086, 0.106, 0.12, 12).rotateX(Math.PI / 2), darkHide, 0, 0, -0.11), ...[-0.075, -0.115, -0.155].map((z) => mesh(new THREE.TorusGeometry(0.093 - (z + 0.075) * 0.18, 0.009, 6, 16), leatherEdge, 0, 0, z)));
  const furBoot = group(cylinder(0.095, 0.17, darkHide, 0, 0.1, -0.02, 12));
  for (let i = 0; i < 10; i++) furBoot.add(placed(mesh(new THREE.ConeGeometry(0.036, 0.09, 5), i % 2 ? fur : paleFur, 0, 0, 0), [Math.sin(i / 10 * TAU) * 0.1, 0.16, -0.02 + Math.cos(i / 10 * TAU) * 0.1], [Math.PI, 0, 0]));
  return { body, head, hand: wrist, boot: furBoot, held: {} };
}

// ---------- 組裝 ----------
const templates = new Map();
function template(id) {
  if (!templates.has(id)) {
    const { body, head, hand, boot: shaft, held } = LOOKS[id].build();
    const items = {};
    for (const side of ['r', 'l']) {
      items[side] = Object.entries(held[side] ?? {}).map(([name, [part, at, turn]]) => {
        const item = placed(group(fuse(group(part))), at, turn);
        item.name = name;
        return item;
      });
    }
    templates.set(id, { body: fuse(body), head: fuse(head), hand: fuse(hand), boot: fuse(shaft), items });
  }
  return templates.get(id);
}

export function makeTraderModel(id) {
  const { tunic, skin, hair, hairStyle, scale, eyes } = LOOKS[id];
  const model = makeChibi({ plain: true, tunic, skin, hair, hairStyle });
  const u = model.userData;
  const parts = template(id);
  model.scale.set(...scale);
  u.armorGroup.visible = false;
  u.inner.add(parts.body.clone());
  u.head.add(parts.head.clone());
  for (const shoe of u.boots) shoe.add(parts.boot.clone());
  if (eyes) {
    eyes.userData.shared = true;
    for (const eye of u.faceParts.slice(1)) eye.material = eyes;
  }
  u.trader = { id, items: {} };
  for (const side of ['r', 'l']) {
    u.hands[side].add(parts.hand.clone());
    for (const item of parts.items[side]) {
      const copy = item.clone();
      u.trader.items[item.name] = copy;
      u.hands[side].add(copy);
    }
  }
  setLedger(u.trader.items, false);
  return model;
}

// ---------- 站姿 ----------
const BALL_REST = 0.12; // 鉛丸停在手上的高度
/** 每 period 秒做一次的小動作：從 start 開始、維持 hold 秒，回傳 0～1 */
function beat(t, period, start, hold, ease = 0.35) {
  const p = t % period;
  return smoothstep(p, start, start + ease) * (1 - smoothstep(p, start + hold, start + hold + ease));
}
function setHand(hand, x, h, z, rx = 0, ry = 0, rz = 0) {
  hand.position.set(x, y(h), z);
  hand.rotation.set(rx, ry, rz);
}
function setLedger({ open, closed }, writing) {
  if (!open) return;
  open.visible = writing;
  closed.visible = !writing;
}

/** 待機姿勢：(t 秒, { hands, head, inner, items }) */
const GESTURES = {
  // 低頭登記，不時抬眼看人
  otto(t, { hands, head }) {
    const look = beat(t, 6, 3.6, 1.6), writing = 1 - look;
    setHand(hands.l, -0.2, 0.7, 0.36, 0, 0.12, 0);
    setHand(hands.r, 0.02 + writing * (0.05 * ((t * 0.45) % 1) + 0.008 * Math.sin(t * 24)) + look * 0.17, 0.84 + writing * 0.007 * Math.cos(t * 24) + look * 0.06, 0.4 - look * 0.02);
    head.rotation.set(0.24 * writing, 0.08 * writing, 0);
  },
  // 站得筆直，左手背在身後，令狀輕敲，緩緩掃視兩側
  margot(t, { hands, head }) {
    const tap = beat(t, 5, 2.4, 1.2) * Math.max(0, Math.sin(t * 9));
    setHand(hands.l, -0.23, 0.52, -0.33, 0, 0.6, 0);
    setHand(hands.r, 0.27, 0.68 + 0.03 * tap, 0.27, 0.2 * tap, 0, 0);
    head.rotation.set(-0.03, 0.42 * (beat(t, 7, 0.6, 1.3, 0.5) - beat(t, 7, 4, 1.3, 0.5)), 0);
  },
  // 把鉛丸拋著玩
  merrick(t, { hands, head, items }) {
    const p = (t % 1.25) / 1.25, air = Math.min(1, p / 0.62), up = 4 * air * (1 - air);
    const dip = p < 0.62 ? 0 : Math.sin((p - 0.62) / 0.38 * Math.PI);
    setHand(hands.r, 0.33, 0.72 - 0.045 * dip, 0.29);
    setHand(hands.l, -0.345, 0.53, 0.13, 0, 0.5, 0);
    items.ball.position.y = BALL_REST + 0.34 * up;
    head.rotation.set(-0.12 * up, 0.28, 0);
  },
  // 銀片浮在掌上轉動，不時左右張望
  sai(t, { hands, head, inner, items }) {
    setHand(hands.r, 0.22, 0.7 + 0.012 * Math.sin(t * 2), 0.33);
    setHand(hands.l, -0.22, 0.63, 0.29, 0, 0.2, 0);
    items.chip.position.y = 0.2 + 0.025 * Math.sin(t * 2.6);
    items.chip.rotation.y = t * 1.5;
    inner.rotation.x += 0.05;
    head.rotation.set(0.05, 0.5 * (beat(t, 5.5, 1, 0.8, 0.22) - beat(t, 5.5, 2.5, 0.9, 0.22)), 0);
  },
  // 雙手抱胸，呼吸沉穩
  urga(t, { hands, head }) {
    const breath = 0.01 * Math.sin(t * 1.6);
    setHand(hands.l, 0.16, 0.59 + breath, 0.37, 0, 1.25, 0);
    setHand(hands.r, -0.15, 0.71 + breath, 0.4, 0, -1.25, 0);
    head.rotation.set(-0.05, 0.28 * Math.sin(t * 0.55), 0);
  },
};

/** 接在 poseChibi 之後。待機與走路有專屬拿法，跑步沿用共用的空手跑姿 */
export function poseTrader(model, st) {
  const { trader: { id, items }, hands, head, inner, gait } = model.userData;
  setLedger(items, !st.moving);
  if (items.ball) items.ball.position.y = BALL_REST;
  if (!st.moving) GESTURES[id](st.time, { hands, head, inner, items });
  else if (!st.running) {
    const swing = Math.cos(gait.phase);
    if (id === 'otto') setHand(hands.l, -0.35, 0.62 + 0.012 * swing, 0.13, 0, 0.15, 0); // 簿子夾在身側
    if (id === 'margot') setHand(hands.l, -0.23, 0.52, -0.33, 0, 0.6, 0);
    if (id === 'sai') setHand(hands.l, -0.23, 0.64 + 0.01 * swing, 0.28, 0, 0.2, 0);
  }
}
