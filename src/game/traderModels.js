import * as THREE from 'three';
import { TRADERS } from '../data/traders.js';
import { makeChibi } from './chibi.js';
import { OILCLOTH, makeOilLamp } from './clothes.js';
import { fitHairUnderHat, strand } from './chibiHair.js';
import { HEAD_Y } from './chibiParts.js';
import { TRICORN_FIT, makeScarf, makeWitchHat } from './factionGear.js';
import { brass, brightSilver, cord, cylinder, fabric, fuse, leather, leatherEdge, material, mesh, onBody, plate, sheet, silver, slab, stud, tapered, wrap, y } from './bossGear.js';

/**
 * 商人的模型與站姿（角色預覽與局內演出使用）。商人不拿武器，手上是各自的隨身物。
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
const bone = material(0xeadfc4, 0.7);
const gold = material(0xd9a441, 0.42, 0.42);

// tint：髮色表以外的頭髮顏色；tricorn：戴獵巫者的三角帽；scarf：圍黑商的灰圍巾
const LOOKS = {
  otto: { scale: [1.1, 0.99, 1.12], tunic: 0xe9dfc8, skin: 0, hair: 4, hairStyle: 'sidePart', color: '#a9d3a4', build: otto },
  margot: { scale: [0.98, 1.1, 0.97], tunic: 0x2b2528, skin: 0, hair: 4, hairStyle: 'shoulder', tricorn: true, color: '#f0a0a0', build: margot },
  merrick: { scale: [1.0, 1.09, 1.0], tunic: 0xe9dfc8, skin: 0, hair: 3, hairStyle: 'slickback', tint: material(0xac7a30, 0.7), eyes: material(0x1f4650, 0.4), color: '#ffc27a', build: merrick },
  sai: { scale: [0.94, 0.98, 0.95], tunic: 0x33383a, skin: 1, hair: 2, hairStyle: 'tousled', scarf: true, eyes: material(0x7a5ad0, 0.4), color: '#c6d0cc', build: sai },
  urga: { scale: [1.06, 1.12, 1.06], tunic: 0x4d6242, skin: 0, hair: 4, hairStyle: 'parted', tint: material(0xf3f1ea, 0.82), eyes: material(0x285a30, 0.4), color: '#b9dc9a', build: urga },
  derek: { scale: [0.97, 1.11, 0.95], tunic: 0x2b2e35, skin: 0, hair: 4, hairStyle: 'lowTied', tint: material(0xf2f5fa, 0.8), eyes: material(0x86cff5, 0.35), color: '#a9c8ea', build: derek },
};
/** 預覽用的名字與標籤顏色 */
export const TRADER_MODELS = {
  ...Object.fromEntries(TRADERS.map(({ id, name, person }) => [id, { name: `${person}・${name}`, color: LOOKS[id].color }])),
};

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
  // 演出用：提燈與委託單，平常藏著
  const flame = material(0xffd890, 0.5);
  flame.emissive.setHex(0xffa640);
  flame.emissiveIntensity = 1.6;
  const lantern = group(mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 18), brass, 0, 0, 0), slab(0.15, 0.03, 0.15, 0.006, brass, 0, -0.08, 0), slab(0.15, 0.03, 0.15, 0.006, brass, 0, -0.3, 0),
    slab(0.1, 0.18, 0.1, 0.004, flame, 0, -0.19, 0), ...sides.flatMap((a) => sides.map((b) => slab(0.014, 0.21, 0.014, 0.002, brass, a * 0.062, -0.19, b * 0.062))));
  const order = group(slab(0.2, 0.006, 0.27, 0.002, parchment, 0, 0, 0), slab(0.045, 0.012, 0.045, 0.004, wine, 0.055, 0.004, 0.09),
    ...[0, 1, 2, 3].map((i) => slab(i === 3 ? 0.07 : 0.14, 0.002, 0.01, 0.0005, ink, i === 3 ? -0.035 : 0, 0.004, -0.09 + i * 0.036)));
  return { body, head, hand: cuff(linen, wine), boot: boot(leather, leatherEdge),
    held: { l: { order: [order, [0.02, 0.05, 0.1], [-0.9, 0, 0]], open: [open, [0.14, 0.07, 0.05], [-0.3, 0, 0]], closed: [closed, [0.035, 0.05, 0.02], [0.1, 0.1, 0]] }, r: { quill: [quill, [-0.012, 0.03, 0.045], [-0.35, 0, -0.38]], lantern: [lantern, [0, -0.05, 0.03], [0, 0, 0]] } } };
}

// ---------- 瑪戈：獵巫審判官，寬簷帽、黑長外套紅滾邊、銀徽、封蠟令狀 ----------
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

  const head = new THREE.Group(); // 三角帽在 makeTraderModel 加上
  for (const s of sides) head.add(placed(slab(0.08, 0.014, 0.016, 0.004, greyHair, 0, 0, 0), [s * 0.1, 0.078, 0.285], [-0.25, s * 0.35, s * 0.24]));

  const writ = group(mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.36, 14), parchment, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.045, 14), red, 0, 0.09, 0),
    slab(0.028, 0.11, 0.005, 0.001, red, 0.012, 0.03, 0.04), placed(cylinder(0.032, 0.014, wax, 0, 0, 0, 14), [0, 0.09, 0.043], [Math.PI / 2, 0, 0]),
    ...sides.map((s) => mesh(new THREE.TorusGeometry(0.022, 0.005, 5, 14).rotateX(Math.PI / 2), ink, 0, s * 0.18, 0)));
  return { body, head, hand: group(gloved(dark), cuff(black, red)), boot: boot(dark, red),
    held: { r: { writ: [writ, [0, 0.05, 0.02], [0.45, 0, -0.25]] } } };
}

// ---------- 博爾明：蒸氣龐克紳士火藥商，燕尾服、單片目鏡、懷錶、手杖 ----------
/** 齒輪：正面朝 +z */
function gear(r, teeth, mat, depth = 0.014) {
  const points = Array.from({ length: teeth * 4 }, (_, i) => {
    const a = i / (teeth * 4) * TAU, k = i % 4 < 2 ? r : r * 0.78;
    return [Math.sin(a) * k, Math.cos(a) * k];
  });
  return plate(points, depth, 0.003, mat, 0, 0, 0);
}
function merrick() {
  const coatCloth = cloth(0x5a3426), lapel = cloth(0x3a211b), vestCloth = cloth(0xb98a3c), teal = cloth(0x2c6b74), pants = cloth(0x4b4643), copper = material(0xb86a3c, 0.42, 0.45);
  const lens = material(0x8fe0d8, 0.15, 0.1), red = cloth(0xb5321f), black = material(0x211a18, 0.6), gildedHair = LOOKS.merrick.tint;
  // 燕尾服：前襟敞開收在腰上，後襬垂成兩片
  const coat = [[0.9, 0.232], [0.81, 0.3], [0.64, 0.304], [0.5, 0.3], [0.41, 0.318]];
  const tailShape = (s) => fabric([0, 0.25, 0.5, 0.75, 1], 14, (t, u) => {
    const a = Math.PI - s * (0.03 + u * (1.35 - 0.62 * t)), r = 0.322 + 0.115 * t;
    return [Math.sin(a) * r * 1.06, y(0.45 - 0.35 * t + 0.05 * t * u), Math.cos(a) * r * 0.95];
  }, coatCloth);
  const vest = [[0.316, 0.375], [0.301, 0.46], [0.297, 0.6], [0.289, 0.72]];
  const body = group(trousers(pants), wrap(vest, 0, 1.35, vestCloth, 12), wrap([[0.29, 0.6], [0.278, 0.76], [0.23, 0.88]], 0, 0.62, linen, 6),
    drape(coat, coatCloth, { gap: 0.85, amp: 0 }), ...edging(coat, 0.85, 0.011, brass), ...sides.map(tailShape),
    // 高立領
    wrap([[0.25, 0.86], [0.215, 0.95]], 0, TAU, linen, 24), wrap([[0.272, 0.85], [0.25, 0.965]], Math.PI, TAU - 1.5, lapel, 20));
  for (const s of sides) {
    // 翻領、肩章與黃銅扣
    const flap = placed(plate([[0, 0.12], [0.075, 0.075], [0.052, 0.035], [0.082, 0.015], [0.012, -0.16], [-0.012, -0.15]].map(([x, h]) => [x * s, h]), 0.012, 0.005, lapel, 0, 0, 0), [s * 0.142, y(0.745), 0.288], [-0.14, s * 0.42, 0]);
    body.add(flap, sleeve(s, coatCloth, 0.124), placed(slab(0.13, 0.018, 0.12, 0.008, brass, 0, 0, 0), [s * 0.275, y(0.862), 0], [0, 0, -s * 0.42]));
    for (const h of [0.45, 0.54]) { const at = onBody(s * 0.62, 0.313, h); body.add(stud(0.017, brass, at.x, at.y, at.z)); }
    for (const h of [0.44, 0.515, 0.59]) body.add(stud(0.012, brass, s * 0.04, y(h), 0.289));
    // 領巾
    body.add(plate([[0, -0.016], [s * 0.075, -0.05], [s * 0.085, 0.035], [0, 0.018]], 0.024, 0.008, teal, 0, y(0.845), 0.272));
  }
  body.add(plate([[-0.03, 0.03], [0.03, 0.03], [0.05, -0.07], [0, -0.11], [-0.05, -0.07]], 0.016, 0.007, teal, 0, y(0.795), 0.29),
    placed(gear(0.03, 8, gold), [0, y(0.835), 0.302]), stud(0.012, copper, 0, y(0.835), 0.312),
    // 懷錶鏈
    cord([[-0.035, y(0.515), 0.293], [-0.09, y(0.47), 0.297], [-0.155, y(0.5), 0.272]], 0.0075, gold),
    // 皮帶與一排紙包火藥
    belt(leather, 0.4, 0.33, 0.026), placed(gear(0.05, 10, brass), [0, y(0.4), 0.32]), stud(0.018, copper, 0, y(0.4), 0.332));
  for (const a of [-0.95, -0.75, -0.55, 0.55, 0.75, 0.95]) {
    const at = onBody(a, 0.352, 0.4);
    body.add(cylinder(0.02, 0.085, parchment, at.x, at.y, at.z, 10), cylinder(0.022, 0.022, red, at.x, at.y + 0.02, at.z, 10));
  }
  // 上翹八字鬍、小山羊鬍；左眼戴黃銅單片目鏡
  const head = group(tapered([[0, -0.2, 0.235], [0, -0.255, 0.25], [0, -0.32, 0.262]], 0.044, gildedHair), stud(0.03, material(0xe5b48e, 0.75), 0, -0.045, 0.306));
  for (const s of sides) head.add(tapered([[s * 0.002, -0.092, 0.307], [s * 0.06, -0.108, 0.305], [s * 0.13, -0.1, 0.284], [s * 0.178, -0.055, 0.272], [s * 0.172, -0.02, 0.285]], 0.027, gildedHair),
    placed(slab(0.085, 0.02, 0.022, 0.006, gildedHair, 0, 0, 0), [s * 0.103, 0.093, 0.27], [-0.3, s * 0.35, s * (s < 0 ? 0.02 : -0.2)]));
  const eyepiece = group(mesh(new THREE.TorusGeometry(0.063, 0.014, 8, 26), brass, 0, 0, 0), mesh(new THREE.TorusGeometry(0.047, 0.006, 6, 24), copper, 0, 0, 0.012), placed(gear(0.026, 8, copper), [0.062, 0.05, 0.004]),
    ...[0.6, 2.7, 4.2].map((a) => stud(0.009, gold, Math.sin(a) * 0.063, Math.cos(a) * 0.063, 0.014)));
  head.add(placed(eyepiece, [0.1, 0.01, 0.307], [0, 0.3, 0]),
    cord([[0.162, 0.0, 0.295], [0.235, -0.06, 0.225], [0.255, -0.2, 0.19], [0.215, -0.33, 0.21]], 0.0055, gold), cord([[0.155, 0.03, 0.295], [0.25, 0.06, 0.2], [0.318, 0.05, 0.03]], 0.009, leather));

  const cane = group(cylinder(0.0165, 0.56, black, 0, -0.3, 0, 12), cylinder(0.021, 0.035, brass, 0, -0.565, 0, 12), cylinder(0.026, 0.05, brass, 0, 0.015, 0, 12), stud(0.052, brass, 0, 0.085, 0), cylinder(0.053, 0.014, copper, 0, 0.085, 0, 16), placed(gear(0.03, 8, gold), [0, 0.085, 0.05]));
  const watch = group(mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.022, 24), gold, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.024, 24), parchment, 0, 0.001, 0),
    slab(0.007, 0.003, 0.038, 0.001, ink, 0, 0.0145, -0.016), slab(0.03, 0.003, 0.007, 0.001, ink, 0.013, 0.0145, 0), cylinder(0.011, 0.02, gold, 0, 0, -0.07, 8),
    // 掀開的錶蓋與透鏡色內襯
    placed(group(mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.01, 24), gold, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 24), lens, 0, 0, 0)), [0, 0.052, 0.078], [-1.15, 0, 0]));
  return { body, head, hand: group(gloved(linen), cuff(coatCloth, brass)), boot: boot(black, copper, 0.094),
    held: { r: { cane: [cane, [0, 0, 0], [0, 0, 0]] }, l: { watch: [watch, [0, 0.105, 0.01], [-0.12, 0, 0]] } } };
}

// ---------- 賽伊：黑市符文商，和黑商一樣的油布斗篷，但油燈是熄的、布巾拉下露出臉、一手纏繃帶；斗篷內側掛滿銀片 ----------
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
  const oil = material(OILCLOTH.cape, 0.6), wet = material(OILCLOTH.wet, 0.5), dark = cloth(0x26292b), under = cloth(0x4d5150), rope = cloth(0xb09468);
  const cloak = [[0.95, 0.215], [0.87, 0.31], [0.74, 0.355], [0.55, 0.37], [0.36, 0.395], [0.2, 0.42], [0.09, 0.435]];
  const cape = [[0.955, 0.225], [0.9, 0.315], [0.82, 0.375], [0.72, 0.41], [0.61, 0.425]];
  const gap = 1.25;
  const body = group(trousers(dark), wrap([[0.31, 0.24], [0.288, 0.42], [0.28, 0.6], [0.27, 0.76], [0.2, 0.9]], 0, 2, under, 14),
    drape(cloak, oil, { gap, folds: 9, amp: 0.05 }), drape(cloak.map(([h, r]) => [h + 0.004, r * 0.965]), wet, { gap: gap + 0.03, folds: 9, amp: 0.05 }),
    drape([[0.2, 0.426], [0.088, 0.441]], wet, { gap, folds: 9, amp: 0.05 }),
    // 和其他黑商一樣的短披，下襬浸濕
    drape(cape, oil, { gap: gap + 0.1, folds: 8, amp: 0.03 }), drape([[0.67, 0.422], [0.605, 0.432]], wet, { gap: gap + 0.1, folds: 8, amp: 0.03 }),
    ...edging(cloak, gap, 0.012, wet), belt(leather, 0.45, 0.3, 0.026), slab(0.07, 0.06, 0.016, 0.004, silver, 0, y(0.45), 0.29),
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
  // 放下的兜帽、斜背繩（灰圍巾在 makeTraderModel 加上）
  const hoodDown = mesh(new THREE.SphereGeometry(0.2, 18, 12), oil, 0, y(0.9), -0.29);
  hoodDown.scale.set(1.15, 0.62, 0.72);
  body.add(hoodDown, tapered([[0, y(0.93), -0.33], [0, y(0.84), -0.43], [0, y(0.7), -0.475]], 0.115, oil, 12, 14),
    cord([onBody(-0.62, 0.3, 0.8), onBody(-0.3, 0.297, 0.66), onBody(0.1, 0.298, 0.52), onBody(0.5, 0.31, 0.46)], 0.012, rope));
  // 油燈和同伴一樣掛在腰側，但沒有點亮
  body.add(placed(makeOilLamp(false), [-0.525, y(0.55), 0.12]));
  // 腰後的貨匣
  body.add(placed(group(slab(0.2, 0.13, 0.1, 0.008, leather, 0, 0, 0), slab(0.21, 0.045, 0.112, 0.006, leatherEdge, 0, 0.05, 0), slab(0.035, 0.05, 0.12, 0.004, silver, 0, 0.02, 0)), [0, y(0.45), -0.44], [0.08, 0, 0]));

  // 垂眉
  const browHair = material(0x2e211b, 0.86);
  const head = new THREE.Group();
  for (const s of sides) head.add(placed(slab(0.075, 0.015, 0.018, 0.005, browHair, 0, 0, 0), [s * 0.102, 0.08, 0.28], [-0.25, s * 0.35, -s * 0.16]));

  // 右手纏著繃帶：刻符文留下的傷
  const bandage = group(mesh(new THREE.SphereGeometry(0.1, 14, 10), linen, 0, 0, 0),
    ...[-0.5, 0, 0.5].map((a) => placed(mesh(new THREE.TorusGeometry(0.098, 0.008, 5, 20), bone, 0, 0, 0), [0, 0, a * 0.05], [a * 0.5, a * 0.6, 0])),
    mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.07, 14).rotateX(Math.PI / 2), linen, 0, 0, -0.09));
  const fan = new THREE.Group();
  for (const [i, a] of [0.42, 0, -0.42].entries()) fan.add(placed(runeChip(i, 1.25), [-Math.sin(a) * 0.13, Math.cos(a) * 0.13, i * 0.013], [0, 0, a]));
  return { body, head, hand: group(gloved(dark), cuff(under, wet)), boot: boot(material(0x3a2a20, 0.8), cloth(0x6d5b45)),
    held: { l: { fan: [fan, [0, 0.02, 0.03], [-0.25, 0.1, 0]] }, r: { chip: [runeChip(3, 1.35), [0, 0.2, 0], [0, 0, 0]], bandage: [bandage, [0, 0, 0], [0, 0, 0]] } } };
}

// ---------- 奧菲娜：格森斯獵團首領、德魯伊，鹿角葉冠、白長髮、葉片披肩、長木杖、肩上的貓頭鷹 ----------
const spiritGlow = material(0xb6ff9a, 0.3);
spiritGlow.emissive.setHex(0x3fae3a);
spiritGlow.emissiveIntensity = 0.8;
/** 葉片：從葉柄往 +y 長 */
const leaf = (mat, len, w) => plate([[0, 0], [w * 0.42, len * 0.28], [w * 0.5, len * 0.5], [w * 0.28, len * 0.8], [0, len], [-w * 0.28, len * 0.8], [-w * 0.5, len * 0.5], [-w * 0.42, len * 0.28]], 0.007, 0.003, mat, 0, 0, 0);
function owl() {
  const feather = cloth(0xe9e2d2), wing = cloth(0xa08a6c), eye = material(0xf0b429, 0.35), pupil = material(0x17130f, 0.4);
  const torso = stud(0.075, feather, 0, 0, 0), skull = stud(0.063, feather, 0, 0.098, 0.006);
  torso.geometry = new THREE.SphereGeometry(0.075, 14, 10);
  skull.geometry = new THREE.SphereGeometry(0.063, 14, 10);
  torso.scale.set(0.95, 1.18, 0.95);
  const g = group(torso, skull, placed(mesh(new THREE.ConeGeometry(0.011, 0.03, 6), eye, 0, 0, 0), [0, 0.086, 0.07], [2.6, 0, 0]), placed(slab(0.06, 0.09, 0.012, 0.004, wing, 0, 0, 0), [0, -0.075, -0.075], [0.55, 0, 0]));
  for (const s of sides) {
    const side = stud(0.062, wing, s * 0.052, -0.006, -0.01);
    side.scale.set(0.5, 1.2, 0.95);
    g.add(side, mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.012, 14).rotateX(Math.PI / 2), eye, s * 0.025, 0.108, 0.06), stud(0.0115, pupil, s * 0.025, 0.108, 0.068),
      placed(mesh(new THREE.ConeGeometry(0.017, 0.05, 5), wing, 0, 0, 0), [s * 0.04, 0.16, 0], [0, 0, -s * 0.35]));
  }
  return g;
}
function urga() {
  const robe = cloth(0x4d6242), robeDark = cloth(0x34452f), bark = material(0x6b4d33, 0.92), darkBark = material(0x4a3423, 0.92), cream = cloth(0xd9cfb2), fur = cloth(0xcfc6b4), mushroom = cloth(0xb8452f);
  const leaves = [cloth(0x5f8a3f), cloth(0x7fa24a), cloth(0x43692f)], whiteHair = LOOKS.urga.tint;
  const skirt = [[0.9, 0.225], [0.8, 0.29], [0.62, 0.298], [0.47, 0.294], [0.33, 0.338], [0.2, 0.385], [0.1, 0.415]];
  const body = group(trousers(darkBark), drape(skirt, robe, { folds: 10, amp: 0.055 }), drape([[0.155, 0.401], [0.1, 0.42]], cream, { folds: 10, amp: 0.055 }),
    // 前襟：亞麻底、綠色藤蔓紋
    wrap([[0.424, 0.13], [0.39, 0.25], [0.335, 0.4], [0.304, 0.47]], 0, 0.62, cream, 6),
    cord([[0.05, y(0.42), 0.32], [-0.05, y(0.35), 0.35], [0.05, y(0.28), 0.377], [-0.05, y(0.21), 0.4], [0.02, y(0.15), 0.415]], 0.009, robeDark, 30),
    // 編繩腰帶
    ...[-0.022, 0, 0.022].map((h, i) => belt(i === 1 ? cream : bark, 0.465 + h, 0.318 + (i === 1 ? 0.008 : 0), 0.011)),
    cord([[0.07, y(0.46), 0.315], [0.085, y(0.38), 0.345], [0.075, y(0.29), 0.375]], 0.011, bark), cord([[0.085, y(0.46), 0.315], [0.125, y(0.4), 0.34], [0.13, y(0.33), 0.36]], 0.011, bark), stud(0.03, bark, 0.075, y(0.465), 0.32));
  for (const [x, h, z] of [[-0.055, 0.35, 0.36], [0.055, 0.28, 0.388], [-0.055, 0.21, 0.41]]) body.add(placed(leaf(leaves[0], 0.05, 0.032), [x, y(h), z], [0.1, 0, x < 0 ? 0.9 : -0.9]));
  // 葉片披肩：三層，內圈襯著淺色毛領
  for (const [r, h, n, len, tilt] of [[0.365, 0.79, 20, 0.21, 0.3], [0.325, 0.855, 18, 0.19, 0.55], [0.265, 0.905, 15, 0.16, 0.85]]) {
    for (let i = 0; i < n; i++) {
      const a = (i + (n % 4 ? 0.5 : 0)) / n * TAU;
      body.add(placed(group(placed(leaf(leaves[(i * 2 + n) % 3], len * (1 + 0.1 * Math.sin(i * 2.4)), 0.115), [0, 0, 0], [Math.PI - tilt, 0, 0.1 * Math.sin(i * 3.1)])), onBody(a, r, h).toArray(), [0, a, 0]));
    }
  }
  body.add(wrap([[0.35, 0.74], [0.3, 0.86], [0.2, 0.96]], 0, TAU, robeDark, 26));
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, at = onBody(a, 0.235, 0.915); body.add(stud(0.052, fur, at.x, at.y, at.z)); }
  // 項鍊：木珠與發光的種子
  body.add(cord([-1, -0.5, 0, 0.5, 1].map((a) => [Math.sin(a) * 0.27, y(0.85 - 0.16 * Math.cos(a) ** 2), 0.15 + Math.cos(a) * 0.275]), 0.0095, bark, 24));
  const seed = mesh(new THREE.OctahedronGeometry(0.034), spiritGlow, 0, y(0.655), 0.435);
  seed.scale.set(0.8, 1.35, 0.7);
  body.add(seed, ...sides.map((s) => stud(0.019, bone, s * 0.06, y(0.692), 0.428)));
  // 右腰的藥草袋、左腰的葫蘆
  body.add(placed(group(slab(0.13, 0.12, 0.07, 0.012, leatherEdge, 0, 0, 0), slab(0.14, 0.05, 0.08, 0.01, leather, 0, 0.045, 0), stud(0.013, bone, 0, 0.03, 0.055),
    ...[-0.035, 0, 0.035].map((x, i) => placed(leaf(leaves[i], 0.09, 0.045), [x, 0.05, 0.005], [0, 0, -x * 9]))), [0.33, y(0.39), 0.15], [0, 1.15, 0]),
  stud(0.056, material(0xb98545, 0.7), -0.35, y(0.355), 0.14), stud(0.036, material(0xb98545, 0.7), -0.342, y(0.425), 0.135), cylinder(0.014, 0.03, bark, -0.34, y(0.465), 0.134, 8));
  // 右肩長著苔蘚與蘑菇，左肩停著貓頭鷹
  for (const [x, h, z, r] of [[0.335, 0.865, 0.03, 0.062], [0.39, 0.825, -0.04, 0.05], [0.375, 0.83, 0.095, 0.045]]) body.add(stud(r, leaves[2], x, y(h), z));
  for (const [x, h, z, k] of [[0.345, 0.93, 0.03, 1], [0.405, 0.875, -0.035, 0.75], [0.395, 0.87, 0.09, 0.6]]) {
    const cap = mesh(new THREE.SphereGeometry(0.046 * k, 14, 6, 0, TAU, 0, Math.PI / 2), mushroom, 0, 0.022 * k, 0);
    body.add(placed(group(cap, cylinder(0.046 * k, 0.004, cream, 0, 0.021 * k, 0, 14), cylinder(0.015 * k, 0.06 * k, cream, 0, -0.008 * k, 0, 8), stud(0.01 * k, cream, 0.018 * k, 0.06 * k, 0.018 * k), stud(0.008 * k, cream, -0.024 * k, 0.055 * k, 0.01 * k)), [x, y(h), z], [0.1, 0, -0.3]));
  }
  body.add(placed(owl(), [-0.41, y(0.925), 0.01], [0, -0.12, 0.05]));
  // 背後：樹皮筒裝著藥草捲
  body.add(placed(group(cylinder(0.075, 0.42, bark, 0, 0, 0, 12), cylinder(0.082, 0.028, darkBark, 0, 0.17, 0, 12), cylinder(0.082, 0.028, darkBark, 0, -0.17, 0, 12),
    ...[-0.03, 0.03].map((x) => cylinder(0.024, 0.12, parchment, x, 0.24, 0, 10)), placed(leaf(leaves[1], 0.16, 0.07), [0, 0.2, 0.03], [0.2, 0, 0.3]), placed(leaf(leaves[0], 0.15, 0.07), [0, 0.2, -0.03], [-0.25, 0, -0.35])), [0, y(0.53), -0.46], [0, 0, 0.75]));

  // 枝條頭環、葉冠與鹿角
  const circlet = new THREE.Group();
  for (const [phase, mat] of [[0, bark], [Math.PI, darkBark]]) circlet.add(cord(Array.from({ length: 41 }, (_, i) => { const a = i / 40 * TAU, r = 0.35 + 0.012 * Math.cos(a * 9 + phase); return [Math.sin(a) * r, 0.013 * Math.sin(a * 9 + phase), Math.cos(a) * r]; }), 0.014, mat, 100));
  for (let i = 0; i < 18; i++) {
    const a = (i + 0.5) / 18 * TAU;
    circlet.add(placed(group(placed(leaf(leaves[i % 3], 0.105, 0.058), [0, 0, 0], [0.35, 0, i % 2 ? 0.55 : -0.55])), [Math.sin(a) * 0.355, 0.005, Math.cos(a) * 0.355], [0, a, 0]));
  }
  circlet.add(placed(mesh(new THREE.OctahedronGeometry(0.03), spiritGlow, 0, 0, 0), [0, 0.01, 0.375]));
  for (const s of sides) {
    const p = (x, h, z) => [s * x, h, z];
    circlet.add(tapered([p(0.2, 0.06, 0.03), p(0.3, 0.2, 0.0), p(0.42, 0.31, -0.02), p(0.42, 0.52, 0.02)], 0.032, bone, 18), tapered([p(0.27, 0.16, 0.01), p(0.25, 0.27, 0.06), p(0.27, 0.36, 0.1)], 0.022, bone), tapered([p(0.405, 0.3, -0.02), p(0.51, 0.34, 0), p(0.56, 0.44, 0.03)], 0.021, bone));
  }
  const head = group(placed(circlet, [0, 0.145, -0.01], [-0.12, 0, 0]));
  // 瀏海：從分線斜斜垂到雙眼中間，髮尾停在鼻梁旁
  for (const [points, w, d] of [
    [[[-0.06, 0.285, 0.145], [-0.045, 0.215, 0.27], [-0.018, 0.12, 0.316], [0.016, 0.02, 0.326], [0.058, -0.075, 0.314]], 0.044, 0.029],
    [[[-0.015, 0.288, 0.145], [0.004, 0.215, 0.273], [0.026, 0.135, 0.31], [0.052, 0.06, 0.318], [0.084, -0.005, 0.312]], 0.032, 0.024],
    [[[-0.095, 0.272, 0.145], [-0.082, 0.2, 0.268], [-0.058, 0.115, 0.31], [-0.03, 0.035, 0.321], [0.002, -0.035, 0.32]], 0.03, 0.023],
  ]) head.add(mesh(strand(points, w, d), whiteHair, 0, 0, 0));
  const paint = cloth(0x3f7d46);
  for (const s of sides) {
    // 兩側細髮辮，綁著木環與葉片
    for (let i = 0; i < 7; i++) {
      const k = i / 6, bead = mesh(new THREE.SphereGeometry(0.037 - 0.008 * k, 10, 8), whiteHair, s * (0.262 - 0.05 * k + (i % 2 ? 0.006 : -0.006)), -0.13 - 0.33 * k, 0.24 + 0.12 * Math.sin(k * 1.9));
      head.add(bead);
    }
    head.add(mesh(new THREE.CylinderGeometry(0.036, 0.034, 0.036, 12), bark, s * 0.21, -0.485, 0.353), tapered([[s * 0.21, -0.49, 0.353], [s * 0.208, -0.53, 0.356], [s * 0.2, -0.57, 0.354]], 0.028, whiteHair),
      placed(leaf(leaves[1], 0.075, 0.042), [s * 0.215, -0.48, 0.385], [2.7, 0, s * 0.4]),
      // 臉頰的綠色圖騰
      ...[[0.62, -0.05, 0.075], [0.6, -0.09, 0.05]].map(([a, h, w]) => { const r = Math.sqrt(0.302 ** 2 - h * h); return placed(slab(w, 0.014, 0.006, 0.002, paint, 0, 0, 0), [s * Math.sin(a) * r, h, Math.cos(a) * r], [0.25, s * a, s * 0.2]); }),
      placed(slab(0.082, 0.018, 0.02, 0.006, whiteHair, 0, 0, 0), [s * 0.103, 0.084, 0.28], [-0.3, s * 0.35, s * 0.08]));
  }

  // 長木杖：彎曲杖身，頂端捲起、托著發光的晶石
  const staff = group(cord([[0, -0.6, 0], [0.012, -0.3, 0.006], [-0.008, 0, 0], [0.014, 0.35, -0.006], [0, 0.62, 0]], 0.024, bark, 40),
    cord([[0, 0.6, 0], [-0.05, 0.7, 0], [-0.075, 0.81, 0], [-0.01, 0.91, 0], [0.075, 0.86, 0], [0.08, 0.77, 0], [0.035, 0.735, 0]], 0.02, bark, 40), tapered([[0, 0.6, 0], [0.06, 0.67, 0.02], [0.13, 0.69, 0.03]], 0.017, darkBark),
    cord(Array.from({ length: 25 }, (_, i) => [Math.cos(i * 0.7) * 0.029, 0.14 + i * 0.019, Math.sin(i * 0.7) * 0.029]), 0.0065, leaves[2], 60));
  const stone = mesh(new THREE.OctahedronGeometry(0.044), spiritGlow, 0.005, 0.815, 0);
  stone.scale.y = 1.4;
  staff.add(stone);
  for (const [h, a, i] of [[0.25, 0.8, 0], [0.4, 3.6, 1], [0.54, 5.4, 0], [0.62, 2, 1], [0.7, 4.4, 2]]) staff.add(placed(group(placed(leaf(leaves[i], 0.09, 0.05), [0, 0, 0], [0.8, 0, 0])), [Math.sin(a) * 0.025, h, Math.cos(a) * 0.025], [0, a, 0]));

  const wrist = group(mesh(new THREE.CylinderGeometry(0.084, 0.108, 0.11, 12).rotateX(Math.PI / 2), robe, 0, 0, -0.105), mesh(new THREE.TorusGeometry(0.106, 0.012, 6, 18), cream, 0, 0, -0.158), mesh(new THREE.TorusGeometry(0.084, 0.01, 6, 16), bark, 0, 0, -0.055));
  return { body, head, hand: wrist, boot: boot(leather, fur), held: { r: { staff: [staff, [0, 0, 0], [0, 0, 0]] } } };
}

// ---------- 德里克：神祕的中年貴族，白色束髮與短鬚、深藍灰大衣、單邊短披肩 ----------
/** 修短的下巴鬍：幾束直向的短鬚往下收尖，不連到鬢角 */
const chinBeard = (mat) => group(...[[0, -0.284, 0.044], [-0.036, -0.27, 0.036], [0.036, -0.27, 0.036], [-0.066, -0.246, 0.026], [0.066, -0.246, 0.026]].map(([x, tip, r]) => {
  const z = 0.262 - Math.abs(x) * 0.35;
  return tapered([[x, -0.168, z], [x * 0.95, (tip - 0.168) / 2, z + 0.008], [x * 0.6, tip, z - 0.006]], r, mat);
}));
function derek() {
  const slate = cloth(0x566273), dark = cloth(0x353d4b), charcoal = cloth(0x4a4c53), black = cloth(0x1b1c21), boots = material(0x1d1b1e, 0.6), white = cloth(0xf0eee8);
  const hair = LOOKS.derek.tint;
  const gap = 0.62;
  const coat = [[0.9, 0.23], [0.8, 0.292], [0.62, 0.293], [0.47, 0.29], [0.36, 0.322], [0.26, 0.352], [0.17, 0.378]];
  // 披肩只蓋左肩：從胸前繞過左側到背後中央
  const cape = [[0.95, 0.205], [0.905, 0.292], [0.83, 0.372], [0.73, 0.41], [0.62, 0.428], [0.52, 0.44]];
  const from = -0.42, to = -Math.PI - 0.12;
  const capePoint = (t, a, out = 0) => {
    const i = Math.min(cape.length - 2, Math.floor(t * (cape.length - 1))), k = t * (cape.length - 1) - i;
    const h = cape[i][0] + (cape[i + 1][0] - cape[i][0]) * k, r = cape[i][1] + (cape[i + 1][1] - cape[i][1]) * k + out;
    return [Math.sin(a) * r * 1.06 * (1 + 0.03 * t * t * Math.cos(a * 9)), y(h), Math.cos(a) * r * 0.95 * (1 + 0.03 * t * t * Math.cos(a * 9))];
  };
  const rows = cape.map((_, i) => i / (cape.length - 1));
  const capeEdge = (a) => cord(rows.map((t) => new THREE.Vector3(...capePoint(t, a, 0.003))), 0.01, silver, 20);
  const body = group(trousers(black), drape(coat, slate, { gap, folds: 7, amp: 0.045 }), ...edging(coat, gap, 0.01, dark),
    // 馬甲與白領巾
    wrap([[0.3, 0.33], [0.288, 0.44], [0.287, 0.62], [0.278, 0.75], [0.24, 0.86]], 0, 0.95, charcoal, 10),
    wrap([[0.25, 0.85], [0.214, 0.95]], 0, TAU, white, 24),
    // 立領：前面敞開
    wrap([[0.276, 0.845], [0.262, 0.915], [0.268, 0.975]], Math.PI, TAU - 1.35, dark, 24),
    fabric(rows, 34, (t, u) => capePoint(t, from + (to - from) * u), dark),
    capeEdge(from), capeEdge(to),
    cord(Array.from({ length: 30 }, (_, i) => new THREE.Vector3(...capePoint(1, from + (to - from) * i / 29, 0.002))), 0.01, silver, 60),
    sleeve(1, slate, 0.12), belt(black, 0.44, 0.322, 0.02), slab(0.06, 0.05, 0.016, 0.004, silver, 0, y(0.44), 0.31));
  for (const [i, h] of [0.85, 0.795].entries()) body.add(plate([[-0.032 - i * 0.012, 0.03], [0.032 + i * 0.012, 0.03], [0.046 + i * 0.01, -0.035], [0, -0.055], [-0.046 - i * 0.01, -0.035]], 0.014, 0.007, white, 0, y(h), 0.28 - i * 0.002));
  for (const h of [0.52, 0.6, 0.68]) body.add(stud(0.012, silver, 0, y(h), 0.277));
  for (const h of [0.52, 0.61, 0.7]) { const at = onBody(0.5, 0.298, h); body.add(stud(0.015, silver, at.x, at.y, at.z)); }
  // 固定披肩的銀釦與橫過胸前的細鏈
  const clasp = capePoint(0.25, from, 0.012), pin = onBody(0.62, 0.302, 0.83);
  body.add(stud(0.026, brightSilver, ...clasp), stud(0.02, brightSilver, pin.x, pin.y, pin.z),
    ...[0.055, 0.095].map((sag) => cord([clasp, [(clasp[0] + pin.x) / 2, (clasp[1] + pin.y) / 2 - sag, 0.315], [pin.x, pin.y, pin.z]], 0.0065, silver)));

  const head = group(chinBeard(hair), stud(0.03, material(0xe5b48e, 0.75), 0, -0.045, 0.306));
  for (const s of sides) head.add(tapered([[s * 0.002, -0.093, 0.304], [s * 0.05, -0.104, 0.302], [s * 0.1, -0.122, 0.284], [s * 0.128, -0.158, 0.262]], 0.024, hair),
    placed(slab(0.088, 0.019, 0.022, 0.006, hair, 0, 0, 0), [s * 0.103, 0.088, 0.273], [-0.3, s * 0.35, s * 0.1]));

  // 演出用：真的通行證，平常收在大衣裡
  const pass = group(slab(0.15, 0.22, 0.006, 0.002, parchment, 0, 0, 0), slab(0.13, 0.006, 0.002, 0.0005, silver, 0, 0.09, 0.004),
    ...[0, 1, 2, 3].map((i) => slab(i === 3 ? 0.05 : 0.1, 0.008, 0.002, 0.0005, ink, i === 3 ? -0.025 : 0, 0.06 - i * 0.028, 0.004)),
    placed(cylinder(0.022, 0.01, dark, 0, 0, 0, 14), [0.035, -0.065, 0.006], [Math.PI / 2, 0, 0]));
  return { body, head, hand: group(gloved(black), cuff(slate, silver)), boot: boot(boots, dark, 0.094),
    held: { r: { pass: [pass, [0, 0.13, 0.06], [-0.25, 0, 0]] } } };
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

/** defaultColor：用角色自己的髮色；否則用預覽選的髮色 */
export function styleTraderHair(model, defaultColor) {
  const { hairMesh, trader } = model.userData, { tint } = LOOKS[trader.id];
  if (!tint) return;
  tint.userData.shared = true;
  hairMesh.userData.baseMat ??= hairMesh.material;
  hairMesh.material = defaultColor ? tint : hairMesh.userData.baseMat;
}

export function makeTraderModel(id) {
  const { tunic, skin, hair, hairStyle, scale, eyes, tricorn, scarf } = LOOKS[id];
  const model = makeChibi({ plain: true, tunic, skin, hair, hairStyle });
  const u = model.userData;
  const parts = template(id);
  model.scale.set(...scale);
  u.armorGroup.visible = false;
  u.inner.add(parts.body.clone());
  u.head.add(parts.head.clone());
  if (scarf) u.inner.add(...makeScarf()); // 和黑商同款的灰圍巾
  if (tricorn) { // 和獵巫者同款的三角帽
    const hat = makeWitchHat();
    hat.position.y -= HEAD_Y;
    u.head.add(hat);
    u.hatFit = u.hairFit = TRICORN_FIT;
    fitHairUnderHat(u.hairMesh, hairStyle, TRICORN_FIT);
  }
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
  for (const name of STAGE_ITEMS) if (u.trader.items[name]) u.trader.items[name].visible = false;
  styleTraderHair(model, true);
  setLedger(u.trader.items, false);
  return model;
}

// ---------- 站姿 ----------
const CANE_HOLD = 0.585, STAFF_HOLD = 0.62; // 手的高度，讓手杖與木杖的尾端碰到地面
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
  // 拄著手杖，不時舉起懷錶看時間
  merrick(t, { hands, head }) {
    const check = beat(t, 6, 1.2, 2.2, 0.5);
    setHand(hands.r, 0.4, CANE_HOLD, 0.17);
    setHand(hands.l, -0.27 + 0.1 * check, 0.6 + 0.2 * check, 0.27 + 0.1 * check, 0, 0.25 * check, 0);
    head.rotation.set(0.2 * check - 0.02, -0.3 * check, 0);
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
  // 雙手背在身後，偶爾低頭撫鬚思索，再抬眼看人
  derek(t, { hands, head }) {
    const think = beat(t, 9, 3, 2.6, 0.6), look = beat(t, 9, 6.4, 1.4, 0.3), stroke = think * Math.sin(t * 4);
    // 手從身側繞到前面，不穿過身體
    const out = Math.sin(Math.PI * think);
    setHand(hands.l, -0.1, 0.46, -0.39, 0, 2, 0);
    setHand(hands.r, 0.1 + 0.02 * think + 0.36 * out, 0.47 + 0.45 * think - 0.012 * stroke, -0.39 + 0.76 * think, 0, -2 * (1 - think), 0);
    head.rotation.set(0.16 * think - 0.05 * look, 0.1 * think + 0.08 * Math.sin(t * 0.45) * (1 - think), 0);
  },
  // 拄著木杖，轉頭看肩上的貓頭鷹並伸手逗牠
  urga(t, { hands, head }) {
    const pet = beat(t, 7, 2.2, 2.2, 0.5);
    setHand(hands.r, 0.41, STAFF_HOLD, 0.2);
    setHand(hands.l, -0.33 - 0.09 * pet, 0.58 + 0.27 * pet + 0.012 * pet * Math.sin(t * 9), 0.13 + 0.09 * pet, -0.3 * pet, 0, 0);
    head.rotation.set(-0.03 + 0.012 * Math.sin(t * 1.6), -0.45 * pet + 0.12 * Math.sin(t * 0.5) * (1 - pet), 0);
  },
};

/** 演出用：平放在桌上的符文銀片，刻紋發著藍光。原點在銀片底面 */
export function makeStageChip() {
  const chip = runeChip(1, 1.7), glow = material(0xa8d8ff, 0.3);
  glow.emissive.setHex(0x2f8cff);
  glow.emissiveIntensity = 1.4;
  chip.traverse((o) => { if (o.material === runeGlow) o.material = glow; });
  chip.rotation.x = -Math.PI / 2;
  chip.position.y = 0.02;
  return group(chip);
}

/** 只在演出裡拿出來的東西 */
const STAGE_ITEMS = ['lantern', 'order', 'pass'];
/** 演出指定的姿勢（步驟 act 的 gesture）：show 是手上拿的東西，pose 走路時也照用 */
const STAGE_POSES = {
  otto: {
    // 右手提燈照路
    lantern: { show: ['lantern'], pose(t, { hands }) { setHand(hands.r, 0.33, 0.78 + 0.01 * Math.sin(t * 2), 0.3); } },
    // 一直低頭寫字
    write: { show: ['open', 'quill'], pose(t, { hands, head }) {
      setHand(hands.l, -0.2, 0.7, 0.36, 0, 0.12, 0);
      setHand(hands.r, 0.02 + 0.05 * ((t * 0.45) % 1) + 0.008 * Math.sin(t * 24), 0.84 + 0.007 * Math.cos(t * 24), 0.4);
      head.rotation.set(0.26, 0.08, 0);
    } },
    // 停筆，看著攤開的簿子
    pause: { show: ['open', 'quill'], pose(t, { hands, head }) {
      setHand(hands.l, -0.2, 0.7, 0.36, 0, 0.12, 0);
      setHand(hands.r, 0.2, 0.86, 0.38);
      head.rotation.set(0.2, -0.05, 0);
    } },
    // 簿子闔上夾在身側
    shut: { show: ['closed'], pose(t, { hands, head }) {
      setHand(hands.l, -0.35, 0.62, 0.13, 0, 0.15, 0);
      setHand(hands.r, 0.33, 0.5, 0.08);
      head.rotation.set(0.05, 0, 0);
    } },
    // 雙手往前推
    push: { show: [], pose(t, { hands, head, inner }) {
      setHand(hands.l, -0.2, 0.52, 0.42);
      setHand(hands.r, 0.2, 0.52, 0.42);
      inner.rotation.x += 0.34;
      head.rotation.set(-0.2, 0, 0);
    } },
    // 低頭看委託單
    read: { show: ['order'], pose(t, { hands, head }) {
      setHand(hands.l, -0.1, 0.74, 0.36, 0, 0.1, 0);
      setHand(hands.r, 0.33, 0.5, 0.08);
      head.rotation.set(0.3, 0.06, 0);
    } },
    // 把委託單遞出去
    give: { show: ['order'], pose(t, { hands, head }) {
      setHand(hands.l, -0.08, 0.82, 0.5, 0.25, 0, 0);
      setHand(hands.r, 0.33, 0.5, 0.08);
      head.rotation.set(0.02, 0, 0);
    } },
    // 空著手站
    rest: { show: [], pose(t, { hands, head }) {
      setHand(hands.l, -0.33, 0.5, 0.08);
      setHand(hands.r, 0.33, 0.5, 0.08);
      head.rotation.set(0.04, 0, 0);
    } },
  },
  merrick: {
    // 左手往前擋，叫人站住
    halt: { show: ['cane'], pose(t, { hands, head, inner }) {
      setHand(hands.r, 0.4, CANE_HOLD, 0.17);
      setHand(hands.l, -0.2, 0.92, 0.5);
      inner.rotation.x += 0.1;
      head.rotation.set(-0.06, 0, 0);
    } },
    // 張開雙手，手杖橫提著
    welcome: { show: ['cane'], pose(t, { hands, head }) {
      const k = 0.02 * Math.sin(t * 5);
      setHand(hands.r, 0.52, 0.82 + k, 0.2, 0, 0, 0.9);
      setHand(hands.l, -0.52, 0.84 - k, 0.2);
      head.rotation.set(-0.06, 0.1 * Math.sin(t * 1.7), 0.05);
    } },
    // 舉起手杖指著遠處
    point: { show: ['cane'], pose(t, { hands, head }) {
      setHand(hands.r, 0.3, 0.86 + 0.01 * Math.sin(t * 4), 0.42, -1.5, 0, 0);
      setHand(hands.l, -0.32, 0.55, 0.1);
      head.rotation.set(-0.04, 0, 0);
    } },
    // 左手按在胸前
    proud: { show: ['cane'], pose(t, { hands, head }) {
      setHand(hands.r, 0.4, CANE_HOLD, 0.17);
      setHand(hands.l, -0.08, 0.72, 0.35);
      head.rotation.set(-0.12, 0, 0.04);
    } },
  },
  derek: {
    // 單手遞出通行證，另一手仍背在身後
    give: { show: ['pass'], pose(t, { hands, head }) {
      setHand(hands.l, -0.1, 0.46, -0.39, 0, 2, 0);
      setHand(hands.r, 0.22, 0.68 + 0.006 * Math.sin(t * 2), 0.5);
      head.rotation.set(0.02, 0, 0);
    } },
  },
};

/** 接在 poseChibi 之後。待機與走路有專屬拿法，跑步沿用共用的空手跑姿；st.gesture 是演出指定的姿勢 */
export function poseTrader(model, st) {
  const { trader: { id, items }, hands, head, inner, gait } = model.userData;
  const stage = STAGE_POSES[id]?.[st.gesture];
  if (stage) {
    for (const [name, item] of Object.entries(items)) item.visible = stage.show.includes(name);
    stage.pose(st.time, { hands, head, inner });
    return;
  }
  for (const [name, item] of Object.entries(items)) item.visible = !STAGE_ITEMS.includes(name);
  setLedger(items, !st.moving);
  // 跑步時把長杖橫提在身側
  for (const pole of [items.cane, items.staff]) if (pole) pole.rotation.x = st.running && st.moving ? 1.3 : 0;
  if (!st.moving) GESTURES[id](st.time, { hands, head, inner, items });
  else if (!st.running) {
    const swing = Math.cos(gait.phase);
    if (id === 'otto') setHand(hands.l, -0.35, 0.62 + 0.012 * swing, 0.13, 0, 0.15, 0); // 簿子夾在身側
    if (id === 'derek') setHand(hands.l, -0.1, 0.46, -0.39, 0, 2, 0);
    if (id === 'margot') setHand(hands.l, -0.23, 0.52, -0.33, 0, 0.6, 0);
    if (id === 'merrick' || id === 'urga') {
      // 杖尖隨步伐往前點地，抬起時離地
      const h = id === 'urga' ? STAFF_HOLD : CANE_HOLD;
      setHand(hands.r, 0.41, h + 0.03 + 0.03 * Math.sin(gait.phase), 0.17 - 0.1 * swing, 0.12 * swing);
    }
    if (id === 'sai') setHand(hands.l, -0.23, 0.64 + 0.01 * swing, 0.28, 0, 0.2, 0);
  }
}
