/**
 * 武器改裝：配件是背包物品（items.js 會依這裡自動產生 mod_xxx 物品），裝上後記在武器實例的 item.mods[槽位] 上。
 * 刻印（engrave）也是其中一種槽位，物品另外定義在 items.js（eng_xxx，指向 runes.js 的 ENGRAVES）。
 *
 * 每個配件：
 *   slot     槽位（MOD_SLOTS 的 key）
 *   weapons  可以裝在哪些武器上（混合制：大部分按類別通用，少數專屬）
 *   mul      倍率，add 加減，flags 特殊效果（見 STAT_KEYS、FLAG_TEXT）
 *   alt      副攻擊（Q）換成哪一段招式（meleeStats.js），altDamage 是各稀有度的傷害
 *   noEnemy  敵人的武器不會隨機裝上
 *   reticle  瞄具：瞄準時的準心樣式（dot 中心點 / ring 圓環 / scope 望遠鏡框）
 *   value    綠色的價值（藍、紫乘上 MOD_GRADES 的 value）
 *   only     只出這一種稀有度（升級也不會變強的配件）；沒填的出綠、藍、紫三種
 * 稀有度見 MOD_GRADES，MODS 由 BASE_MODS 展開。
 */

/** 槽位名稱（顯示順序以 WEAPON_SLOTS 為準） */
export const MOD_SLOTS = {
  engrave: '刻印',
  barrel: '槍管', lock: '槍機', stock: '槍托', muzzle: '槍口',
  string: '弓弦', rest: '箭台',
  limb: '弩臂', magazine: '弩匣', sight: '瞄具', burst: '連發機構',
  grip: '握把',
  pommel: '配重', blade: '刃', head: '槍頭', heel: '槍尾',
};

/** 每把武器有哪些槽位（依武器而定；變體武器沒列的沿用底版，相容的配件也沿用底版，見 items.js 的 weaponBase） */
export const WEAPON_SLOTS = {
  musket: ['barrel', 'muzzle', 'lock', 'stock', 'sight'],
  rifle: ['barrel', 'muzzle', 'stock', 'sight'],
  blunderbuss: ['muzzle', 'stock'],
  doublebarrel: ['barrel', 'muzzle', 'lock', 'stock', 'sight'],
  overunder: ['barrel', 'muzzle', 'stock', 'sight'], // 沒有槍機槽：和其他長彈步槍一致，不沿用雙管獵槍的
  longbow: ['string', 'rest', 'sight'],
  crossbow: ['limb', 'magazine', 'sight'],
  repeater: ['burst', 'magazine', 'sight'],
  josh_repeater: ['magazine', 'sight'], // 三連發是它的招牌，沒有連發機構槽
  longsword: ['engrave', 'pommel', 'blade'],
  sun_sword: [], // 開發者武器，刻印是內建的
  spear: ['engrave', 'head', 'heel'],
  flintpistol: ['lock', 'grip'],
  dagger: ['engrave', 'blade'],
  handxbow: ['limb', 'grip'],
  sawnoff: ['lock', 'grip'], // 短管雙管槍是短武器，不沿用底版的槽位
  militiagun: [], gate_musket: [], matchlock: [], pipegun: [], pitchfork: [], // 粗製品，不能改裝
  warhammer: ['engrave', 'pommel'], // 沒有刃
  gate_hammer: [], heron_spear: ['head'], // 刻印是內建的，沒有刻印槽
  founder_cannon: ['lock', 'stock'],
  silentgun: ['lock', 'stock', 'sight'], // 消音管固定，沒有槍管槽
  windlassxbow: ['limb', 'sight'], // 一次一發，沒有弩匣
  hunter_musket: ['barrel', 'lock', 'stock'], // 準心固定黃銅望遠，沒有瞄具槽
};

const LOCK_GUNS = ['musket', 'doublebarrel', 'flintpistol']; // 有槍機槽的火器（喇叭槍沒有）
const LONG_GUNS = ['musket', 'rifle', 'blunderbuss', 'doublebarrel'];
const SIDEARMS = ['flintpistol', 'sawnoff', 'handxbow'];
const MAG_XBOWS = ['crossbow', 'repeater', 'josh_repeater'];
const SIGHTED = ['musket', 'rifle', 'doublebarrel', 'longbow', 'crossbow', 'repeater', 'josh_repeater']; // 有瞄具槽的武器

const BASE_MODS = {
  // ---------- 火器 ----------
  longbarrel: {
    name: '長槍管', slot: 'barrel', weapons: ['musket', 'rifle', 'doublebarrel'], value: 900,
    mul: { range: 1.3, spread: 0.75, reload: 1.15, recoilV: 1.2 },
  },
  shortbarrel: {
    name: '截短槍管', slot: 'barrel', weapons: ['musket', 'rifle', 'doublebarrel'], value: 700,
    mul: { reload: 0.8, spread: 1.4, range: 0.75 },
  },
  quickload: {
    name: '快裝機構', slot: 'lock', weapons: LOCK_GUNS, value: 1100, only: 4,
    mul: { damage: 0.9 }, flags: { reloadMobile: true },
  },
  heavycharge: {
    name: '重裝藥機構', slot: 'lock', weapons: LOCK_GUNS, value: 1000,
    mul: { damage: 1.15, recoil: 1.4 }, add: { noise: 10 },
  },
  heavystock: {
    name: '加重槍托', slot: 'stock', weapons: LONG_GUNS, value: 700,
    mul: { recoil: 0.8, bloom: 0.85, altKnock: 1.25, altStagger: 1.25, altCool: 1.25, move: 0.92 },
  },
  lightstock: {
    name: '輕木槍托', slot: 'stock', weapons: LONG_GUNS, value: 600,
    mul: { move: 1.05, bloom: 0.92, altWindup: 0.8, altCool: 0.8, altKnock: 0.8, recoil: 1.3 },
  },
  ironbutt: {
    name: '鐵托底', slot: 'stock', weapons: LONG_GUNS, value: 700,
    mul: { buttDamage: 1.5, move: 0.95 }, add: { buttPen: 1 },
  },
  bayonet: {
    name: '刺刀', slot: 'muzzle', weapons: LONG_GUNS, value: 800, alt: 'bayonet', altDamage: { 2: 30, 3: 34, 4: 34 },
    mul: { aimTime: 1.25, move: 0.96 },
  },
  silencer: {
    name: '悶音筒', slot: 'muzzle', weapons: ['musket', 'rifle', 'doublebarrel'], value: 1000, noEnemy: true, // 敵人槍聲小是刺客長銃的特色
    mul: { noise: 0.6, damage: 0.9, range: 0.85 },
  },
  flaremuzzle: {
    name: '擴口', slot: 'muzzle', weapons: ['blunderbuss'], value: 800,
    add: { pellets: 3 }, mul: { spread: 1.4, range: 0.8 },
  },
  chokemuzzle: {
    name: '收束口', slot: 'muzzle', weapons: ['blunderbuss'], value: 800,
    mul: { spread: 0.6, range: 1.3 }, add: { pellets: -3 },
  },
  // ---------- 短武器（手槍、短管雙管槍、手弩）----------
  firmgrip: {
    name: '防滑握把', slot: 'grip', weapons: SIDEARMS, value: 600,
    mul: { spread: 0.75, recoil: 0.8, reload: 1.1 },
  },
  quickgrip: {
    name: '輕巧握把', slot: 'grip', weapons: SIDEARMS, value: 600,
    mul: { reload: 0.85, move: 1.04, spread: 1.25 },
  },
  // ---------- 弓 ----------
  hardstring: {
    name: '硬弦', slot: 'string', weapons: ['longbow'], value: 800,
    mul: { dmgMax: 1.2, speed: 1.15, draw: 1.3 },
  },
  softstring: {
    name: '軟弦', slot: 'string', weapons: ['longbow'], value: 700,
    mul: { draw: 0.7, damage: 0.85 },
  },
  steadyrest: {
    name: '穩定箭台', slot: 'rest', weapons: ['longbow'], value: 700,
    mul: { spread: 0.7, draw: 1.1 },
  },
  holdrest: {
    name: '扣弦箭台', slot: 'rest', weapons: ['longbow'], value: 1000, only: 4,
    mul: { spread: 1.2 }, flags: { drawHold: true },
  },
  // ---------- 弩 ----------
  steellimb: {
    name: '鋼弩臂', slot: 'limb', weapons: ['crossbow', 'handxbow'], value: 900,
    mul: { damage: 1.2, speed: 1.2, reload: 1.25 },
  },
  lightlimb: {
    name: '輕弩臂', slot: 'limb', weapons: ['crossbow', 'handxbow'], value: 800,
    mul: { rpm: 1.3, reload: 0.8, damage: 0.85 },
  },
  bigmag: {
    name: '擴充弩匣', slot: 'magazine', weapons: MAG_XBOWS, value: 900,
    mul: { mag: 1.5, reload: 1.2 },
  },
  quickmag: {
    name: '快拆弩匣', slot: 'magazine', weapons: MAG_XBOWS, value: 800,
    mul: { reload: 0.7, mag: 0.75 },
  },
  // ---------- 瞄具（決定瞄準時的準心樣式 reticle）----------
  peepsight: {
    name: '照門', slot: 'sight', weapons: SIGHTED, value: 700, reticle: 'dot',
    mul: { spread: 0.75, move: 0.95 }, add: { aimView: 4 },
  },
  ringsight: {
    name: '準星環', slot: 'sight', weapons: SIGHTED, value: 800, reticle: 'ring',
    add: { aimView: 7, aimPush: 2 }, mul: { hipSpread: 1.15 },
  },
  brassscope: {
    name: '黃銅望遠瞄具', slot: 'sight', weapons: SIGHTED, value: 1400, reticle: 'scope',
    add: { aimView: 14, aimPush: 6 }, mul: { aimTime: 1.6, aimMove: 0.8, aimCone: 0.6 },
  },
  quadburst: {
    name: '四連機構', slot: 'burst', weapons: ['repeater'], value: 1100, only: 3,
    add: { burst: 1 }, mul: { spread: 1.3 },
  },
  twinburst: {
    name: '雙連機構', slot: 'burst', weapons: ['repeater'], value: 1000,
    add: { burst: -1 }, mul: { damage: 1.25 },
  },
  // ---------- 近戰 ----------
  heavypommel: {
    name: '重劍首', slot: 'pommel', weapons: ['longsword'], value: 800,
    mul: { damage: 1.15, knock: 1.4, windup: 1.25 },
  },
  lightgrip: {
    name: '輕柄', slot: 'pommel', weapons: ['longsword'], value: 800,
    mul: { windup: 0.75, recover: 0.85, damage: 0.88 },
  },
  honed: {
    name: '磨刀石', slot: 'blade', weapons: ['longsword', 'dagger'], value: 700,
    add: { backstab: 1 }, mul: { damage: 0.95 },
  },
  serrated: {
    name: '鋸齒刃', slot: 'blade', weapons: ['longsword', 'dagger'], value: 1000, only: 4,
    mul: { damage: 0.9 }, flags: { bleed: true },
  },
  broadhead: {
    name: '寬刃槍頭', slot: 'head', weapons: ['spear'], value: 800,
    mul: { width: 1.5, damage: 1.1, windup: 1.15 },
  },
  needlehead: {
    name: '錐形槍頭', slot: 'head', weapons: ['spear'], value: 800,
    add: { reach: 0.6 }, mul: { width: 0.7 },
  },
  ferrule: {
    name: '鐵鐏', slot: 'heel', weapons: ['spear'], value: 700,
    mul: { sweepDamage: 1.4, move: 0.95 }, add: { sweepPen: 1 },
  },
};

/**
 * 可修正的數值。good：數值變大是好事（UI 用來上色）；unit：加減時的單位。
 * 有些 key 會同時改多個武器欄位，見 items.js 的 applyMods。
 */
export const STAT_KEYS = {
  damage:   { name: '傷害', good: 1 },
  dmgMax:   { name: '最大傷害', good: 1 },
  pellets:  { name: '彈丸', good: 1 },
  spread:   { name: '散佈', good: -1 },
  range:    { name: '射程', good: 1 },
  reload:   { name: '換彈時間', good: -1 },
  rpm:      { name: '射速', good: 1 },
  recoil:   { name: '後座', good: -1 },
  recoilV:  { name: '垂直後座', good: -1 },
  bloom:    { name: '射擊擴散', good: -1 },
  noise:    { name: '噪音', good: -1, unit: 'm' },
  draw:     { name: '拉弓時間', good: -1 },
  speed:    { name: '箭速', good: 1 },
  mag:      { name: '容量', good: 1 },
  burst:    { name: '連發數', good: 0 },
  windup:   { name: '前搖', good: -1 },
  recover:  { name: '收招', good: -1 },
  knock:    { name: '擊退', good: 1 },
  width:    { name: '判定寬度', good: 1 },
  reach:    { name: '攻擊距離', good: 1, unit: 'm' },
  backstab: { name: '背刺倍率', good: 1 },
  altKnock:   { name: '副攻擊擊退', good: 1 },
  altStagger: { name: '副攻擊硬直', good: 1 },
  altWindup:  { name: '副攻擊前搖', good: -1 },
  altCool:    { name: '副攻擊冷卻', good: -1 },
  buttDamage: { name: '槍托傷害', good: 1 },
  buttPen:    { name: '槍托穿甲', good: 1 },
  sweepDamage: { name: '橫掃傷害', good: 1 },
  sweepPen:    { name: '橫掃穿甲', good: 1 },
  move:     { name: '持握時移速', good: 1 },
  aimView:  { name: '瞄準視野', good: 1, unit: 'm' },
  aimPush:  { name: '瞄準鏡頭推遠', good: 1, unit: 'm' },
  aimTime:  { name: '進入瞄準時間', good: -1 },
  aimMove:  { name: '瞄準時移速', good: 1 },
  aimCone:  { name: '瞄準視野寬度', good: 1 },
  hipSpread: { name: '腰射散佈', good: -1 },
};

export const FLAG_TEXT = {
  reloadMobile: '換彈時翻滾、衝刺不會中斷',
  drawHold: '翻滾、衝刺時保持拉弓進度',
  bleed: '命中造成流血（可疊 3 層）',
};

// =========================================================
//  稀有度：綠、藍、紫（items.js 的 RARITY 2～4）
// =========================================================
/**
 * buff 增益幅度的倍率（×1.2 在藍、紫是 ×1.25，+4 是 +5）、debuff 減益幅度的倍率（紫色沒有減益）；good 為 0 的中性修正三級相同。
 * value 價值倍率。只出一種稀有度（only）的配件不套用，數值照填的。
 */
export const MOD_GRADES = {
  2: { buff: 1, debuff: 1, value: 1 },
  3: { buff: 1.25, debuff: 1, value: 2 },
  4: { buff: 1.25, debuff: 0, value: 4 },
};
const INT_STATS = { mag: 1, pellets: 1, burst: 1, buttPen: 1, sweepPen: 1 }; // 加減值要是整數（四捨五入，.5 往幅度大的方向）

const tidy = (v) => +v.toFixed(4);
const gradeMul = (v, k) => 1 + (v - 1) * k;
const gradeAdd = (key, v, k) => (INT_STATS[key] ? Math.sign(v) * Math.round(Math.abs(v * k)) : v * k);

/** 配件 m 在某個稀有度的 { mul, add }；幅度變成 0 的項目拿掉 */
function gradeStats(m, rarity) {
  const { buff, debuff } = MOD_GRADES[rarity];
  const grade = (list, base, apply) => Object.fromEntries(Object.entries(list)
    .map(([key, v]) => {
      const dir = Math.sign(v - base) * STAT_KEYS[key].good;
      return [key, tidy(apply(key, v, dir > 0 ? buff : dir < 0 ? debuff : 1))];
    })
    .filter(([, v]) => v !== base));
  const out = {};
  if (m.altDamage) out.altDamage = m.altDamage[rarity];
  if (m.mul) out.mul = grade(m.mul, 1, (_, v, k) => gradeMul(v, k));
  if (m.add) out.add = grade(m.add, 0, gradeAdd);
  return out;
}

/**
 * 所有配件（依稀有度展開）。綠色沿用原本的 key，藍、紫是 key_3、key_4；
 * 只出單一稀有度的也沿用原本的 key，數值照填的。base 是原本的 key，rarity 是稀有度。
 */
export const MODS = {};
for (const [k, m] of Object.entries(BASE_MODS)) {
  for (const r of m.only ? [m.only] : [2, 3, 4]) {
    MODS[m.only || r === 2 ? k : `${k}_${r}`] = {
      ...m, ...(m.only ? null : gradeStats(m, r)), base: k, rarity: r, value: m.value * MOD_GRADES[r].value,
    };
  }
}

/** 敵人武器上配件的稀有度機率 [稀有度, 權重]（刻印不受影響） */
export const ENEMY_MOD_GRADES = {
  bandit: [[2, 1]],
  soldier: [[2, 80], [3, 20]],
  elite: [[2, 50], [3, 35], [4, 15]],
};
