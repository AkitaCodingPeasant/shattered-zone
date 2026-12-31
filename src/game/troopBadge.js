import * as THREE from 'three';
import { HEAD_Y, Y, geo, mat, part } from './chibiParts.js';
import { fourStar, leafAt, sheet } from './factionGear.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 隊長的小背旗（所有隊長都有），以及隨機事件部隊的標誌（data/raidEvents.js 的 ELITE.badge）。由 setChibiArmor 加在盔甲上，穿什麼都看得到。
 *   'cloth' 精銳部隊：每個人左肩披一件陣營色短披風（對比色寬條紋與徽記）
 *   'plume' 鎮壓部隊：頭上一大束陣營色羽飾
 */
const D = THREE.DoubleSide;
const SILVER = 0xb9c2cc;
/**
 * flag 旗面與肩布的底色、stripe 肩布下緣的寬條紋、mark 徽記、plume 羽飾。
 * 事件橫幅的陣營旗（ui/eventMarks.js）用同一份。肩布和陣營衣服同色系，靠條紋與徽記跳出來。白底金邊是鳳凰騎士的標記，不要用
 */
export const TROOP_COLORS = {
  wanderer: { flag: 0x6a5a3c, stripe: 0x3b3228, mark: 0xd8c9a0, plume: 0x8a7448 },
  regular: { flag: 0x8a4238, stripe: 0xc9ccc8, mark: 0xe6e8e4, plume: 0x9c4334 },
  witch: { flag: 0x4a1119, stripe: 0xd3dae1, mark: 0xeef2f6, plume: 0xb3202e },
  tribe: { flag: 0x2f6238, stripe: 0x7a5230, mark: 0xfaf0d8, plume: 0x4f9a55 },
  raider: { flag: 0xb65a24, stripe: 0x241c18, mark: 0x241c18, plume: 0xc9682c },
  merchant: { flag: 0x3f4a4c, stripe: 0xd8933a, mark: 0xe8a548, plume: 0xb87a2c },
};
const join = (list) => mergeGeometries(list.map((g) => {
  const o = g.index ? g.toNonIndexed() : g.clone();
  for (const name of Object.keys(o.attributes)) if (name !== 'position' && name !== 'normal') o.deleteAttribute(name);
  return o;
}));

// ---------- 肩布 ----------
/** 肩膀的輪廓 [世界高度, 半徑]，由領口到下緣；比肩甲略寬，貼著身體垂下 */
const DRAPE = [[0.99, 0.2], [0.955, 0.325], [0.9, 0.425], [0.81, 0.5], [0.7, 0.53], [0.6, 0.54]];
const DRAPE_ARC = 1.22; // 從左肩往前後各包多少弧度
/** u 前（-1）到後（1）、t 領口（0）到下緣（1）。中間最長，往前後收短成弧形；越往下布褶越深 */
function clothPoint(u, t, out = 0) {
  const k = t * (1 - 0.52 * Math.abs(u) ** 2.2) * (DRAPE.length - 1), i = Math.min(DRAPE.length - 2, Math.floor(k)), f = k - i;
  const y = DRAPE[i][0] + (DRAPE[i + 1][0] - DRAPE[i][0]) * f, r = DRAPE[i][1] + (DRAPE[i + 1][1] - DRAPE[i][1]) * f;
  const a = -Math.PI / 2 - u * DRAPE_ARC, fold = 0.017 * t * t * Math.cos(u * 15);
  return [Math.sin(a) * (r + fold + out), Y(y), Math.cos(a) * (r + fold + out) * 0.95];
}
/** 徽記貼在布面 (u, t) 上，上緣朝領口 */
function crestOn(faction, material, u, t) {
  const at = (du, dt, out = 0) => new THREE.Vector3(...clothPoint(u + du, t + dt, out)), o = part(markOf(faction), material);
  const up = at(0, -0.1).sub(at(0, 0.1)).normalize(), side = at(-0.05, 0).sub(at(0.05, 0)), normal = side.cross(up).normalize();
  if (normal.x > 0) normal.negate(); // 左肩朝外是 -x
  o.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, normal), up, normal));
  o.position.copy(at(0, 0, 0.012));
  o.scale.setScalar(0.48);
  return o;
}
/** 左肩的短披風：陣營色底、下緣寬條紋，前後各一個徽記（中間會被大肩甲蓋住），領口前一顆銀扣 */
function shoulderCloth(faction, c) {
  const crest = mat(`troopMark${c.mark}`, c.mark, { r: 0.8, side: D });
  return [
    part(geo('troop:cloth', () => sheet(12, 40, (i, j) => clothPoint(j / 20 - 1, i / 12))), mat(`troopFlag${c.flag}`, c.flag, { r: 0.9, side: D })),
    part(geo('troop:clothStripe', () => sheet(4, 40, (i, j) => clothPoint(j / 20 - 1, 0.76 + 0.245 * i / 4, 0.007))), mat(`troopStripe${c.stripe}`, c.stripe, { r: 0.85, side: D })),
    crestOn(faction, crest, -0.5, 0.52), crestOn(faction, crest, 0.5, 0.52),
    part(geo('troop:clasp', () => new THREE.CylinderGeometry(0.042, 0.042, 0.03, 12).rotateX(Math.PI / 2)), mat('troopSilver', SILVER, { r: 0.45, m: 0.35, side: D }), ...clothPoint(-1, 0.45, 0.02), -0.5, -0.35),
  ];
}

// ---------- 隊長背旗 ----------
const FLAG_W = 0.5, FLAG_H = 0.6, MARK_SIZE = 0.78, FLAG_TOP = 2.42;
/** 旗上的圖案，中心在原點、朝 +z */
const MARKS = {
  wanderer: () => join([new THREE.BoxGeometry(0.24, 0.24, 0.02).rotateZ(Math.PI / 4), new THREE.BoxGeometry(0.4, 0.035, 0.03)]), // 一塊補丁
  witch: () => fourStar(0.2),
  tribe: () => join([0, 1, -1].map((k) => leafAt(0, 0.02, 0.17, 0.36, 0.13, 0.02).rotateZ(k * 0.85))),
  raider: () => join([1, -1].map((s) => new THREE.BoxGeometry(0.08, 0.46, 0.02).rotateZ(s * 0.75))),
  merchant: () => join([new THREE.TorusGeometry(0.15, 0.03, 6, 24), new THREE.CylinderGeometry(0.075, 0.075, 0.02, 4).rotateX(Math.PI / 2)]),
  regular: () => join([0.12, 0, -0.12].flatMap((h) => [1, -1].map((s) => new THREE.BoxGeometry(0.2, 0.055, 0.02).rotateZ(-s * 0.6).translate(s * 0.08, h, 0)))),
};
const markOf = (faction) => geo(`troop:mark:${faction}`, MARKS[faction] ?? MARKS.regular);
/** 小背旗：不分部隊，用來辨識隊長 */
export function makeCaptainBanner(faction) {
  const c = TROOP_COLORS[faction] ?? TROOP_COLORS.regular;
  const g = new THREE.Group(), low = FLAG_TOP - FLAG_H;
  const wave = (x, h) => 0.035 * Math.sin((h / FLAG_H) * 5 + x * 4) * (0.3 + h / FLAG_H);
  g.add(
    part(geo('troop:pole', () => join([
      new THREE.CylinderGeometry(0.022, 0.026, 1.75, 8).translate(0, Y(1.6), 0),
      new THREE.CylinderGeometry(0.016, 0.016, FLAG_W + 0.06, 6).rotateZ(Math.PI / 2).translate(0, Y(FLAG_TOP), 0),
    ])), mat('troopPole', 0x4a3423, { r: 0.8 })),
    part(geo('troop:finial', () => new THREE.ConeGeometry(0.045, 0.16, 4).translate(0, Y(2.55), 0)), mat('troopSilver', SILVER, { r: 0.45, m: 0.35, side: D })),
    part(geo('troop:flag', () => sheet(12, 8, (i, j) => {
      const x = (j / 8 - 0.5) * FLAG_W, h = FLAG_H * i / 12 - (i === 12 ? 0.13 * (1 - Math.abs(j / 4 - 1)) : 0); // 下緣剪成燕尾
      return [x, Y(FLAG_TOP - h), 0.03 + wave(x, h)];
    })), mat(`troopFlag${c.flag}`, c.flag, { r: 0.9, side: D })),
  );
  for (const s of [1, -1]) {
    const mark = part(markOf(faction), mat(`troopMark${c.mark}`, c.mark, { r: 0.8, side: D }), 0, Y((FLAG_TOP + low) / 2 + 0.03), 0.03 + s * 0.05, 0, s > 0 ? 0 : Math.PI);
    mark.scale.setScalar(MARK_SIZE);
    g.add(mark);
  }
  g.position.z = -0.5;
  g.rotation.x = -0.1;
  return g;
}

const FURRED = 1.09; // 劫掠民披著厚毛皮，披風放寬才蓋得住
export function makeTroopCloth(faction) {
  const cloth = new THREE.Group(), c = TROOP_COLORS[faction] ?? TROOP_COLORS.regular;
  cloth.add(...shoulderCloth(faction, c));
  if (faction === 'raider') { cloth.scale.set(FURRED, 1, FURRED); cloth.position.y = 0.03; }
  return cloth;
}

// ---------- 羽飾 ----------
/** 一根往後彎的寬羽毛：roll 往左右倒多少、size 大小 */
function feather(roll, size, lean) {
  const at = (t) => [0, 0.62 * Math.sin(t * 1.9) * size, -(0.16 * t + 0.5 * t * t) * size * lean];
  const g = sheet(14, 6, (i, j) => {
    const t = i / 14, u = j / 3 - 1, [, y, z] = at(t), w = 0.13 * size * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88) ** 0.75) * (i % 2 && Math.abs(u) === 1 ? 0.86 : 1);
    return [u * w, y - 0.05 * Math.abs(u) * size, z - 0.03 * Math.abs(u)];
  });
  return g.rotateZ(roll);
}
/** 頭頂的一束羽飾（座標同頭盔，掛在 headGear 或素面角色的頭上） */
export function makeTroopPlume(faction) {
  const c = TROOP_COLORS[faction] ?? TROOP_COLORS.regular, g = new THREE.Group();
  g.add(
    part(geo('troop:plume', () => join([feather(0, 1.1, 1), feather(0.42, 0.95, 0.9), feather(-0.42, 0.95, 0.9)])), mat(`troopPlume${c.plume}`, c.plume, { r: 0.85, side: D })),
    part(geo('troop:plumeCup', () => new THREE.CylinderGeometry(0.06, 0.045, 0.1, 10)), mat('troopSilver', SILVER, { r: 0.45, m: 0.35, side: D })),
  );
  g.position.set(0, HEAD_Y + 0.36, -0.06);
  return g;
}
