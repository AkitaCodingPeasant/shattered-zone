import { ARMOR, baseDur, durOf, maxDurOf } from './armor.js';
import { WEAPON_DUR } from './combatRules.js';

/**
 * 耐久度：武器與盔甲越用越舊，修理會讓最大耐久變少，修到剩 SCRAP 就不能再修。
 * 存在物品實例上：dur 目前耐久、maxDur 最大耐久，沒寫就是全新的。原始耐久：武器一律 WEAPON_DUR（combatRules.js），盔甲看 armor.js。
 * 盔甲怎麼扣耐久見 armor.js；聖劍．豔陽不會壞（items.js 的 noWear）。
 * 只有玩家的武器會磨損、啞火；敵人的不會。
 *
 * 武器依每發的傷害扣耐久（近戰依打中的那一下），所以不必逐把設定：
 *   WEAR_DAMAGE   一條全新的耐久總共能打出多少傷害
 *   WORN          低於原始耐久的這個比例開始變差，到 0 最差
 *   WORN_SPREAD   最差時散佈的倍率；WORN_MELEE 最差時近戰傷害的倍率
 *   JAM_PER_DAMAGE、JAM_MAX   快壞時每發啞火、卡弦的機率＝單發傷害 × 前者，最高 JAM_MAX；耐久歸零再乘 JAM_BROKEN。弓與近戰不會
 *   JAM_CLEAR     排除要幾秒；JAM_SAFE 排除後保證幾發不會再啞火
 */
const WEAR_DAMAGE = 12000;
export const WORN = 0.6, WORN_BAD = 0.3; // WORN_BAD：介面標成紅色
const WORN_SPREAD = 1.3, WORN_MELEE = 0.75;
const JAM_PER_DAMAGE = 0.08 / 90, JAM_MAX = 0.1, JAM_BROKEN = 2;
export const JAM_CLEAR = 1, JAM_SAFE = 3;

/** 修理：費用＝物品價值 × 修復的比例 × REPAIR_COST；最大耐久少掉修復量的 REPAIR_LOSS（relic 是 Boss 武器，壽命較短；Boss 盔甲照一般盔甲） */
export const REPAIR_COST = 0.35;
const REPAIR_LOSS = { weapon: 0.1, relic: 0.25, armor: 0.15 };
const SCRAP = 0.4; // 最大耐久剩原始的這個比例就不能再修

/** 敵人掉落的武器是用過的：最大耐久是原始的幾成（隨機） */
const DROP_WEAPON = [0.6, 0.9];

/** 目前耐久占原始的比例 0～1 */
export const durK = (it) => durOf(it) / baseDur(it);
/** 舊到什麼程度：WORN 以上是 0，全壞是 1 */
const wornK = (it) => Math.max(0, 1 - durK(it) / WORN);

/** 打出 damage 傷害要扣多少耐久 */
export const hitWear = (damage) => damage / WEAR_DAMAGE * WEAPON_DUR;
/** 一發的總傷害（弓算拉滿） */
const load = (def) => (def.kind === 'bow' ? def.dmgMax : def.damage * (def.pellets || 1));
export const shotWear = (def) => hitWear(load(def));

export const wornSpread = (it) => 1 + (WORN_SPREAD - 1) * wornK(it);
export const wornMelee = (it) => 1 + (WORN_MELEE - 1) * wornK(it);
/** 每發啞火、卡弦的機率 */
export function jamChance(def, it) {
  if (def.kind !== 'gun' && def.kind !== 'xbow') return 0;
  return Math.min(JAM_MAX, load(def) * JAM_PER_DAMAGE) * wornK(it) * (durOf(it) <= 0 ? JAM_BROKEN : 1);
}
export const jamName = (def) => (def.kind === 'xbow' ? '卡弦' : def.cycle || def.reloadEach ? '卡彈' : '啞火');

/** 最大耐久太低，不能再修 */
export const isScrap = (it) => maxDurOf(it) <= baseDur(it) * SCRAP + 0.01;
/** 修滿要付的錢（value 是全新時的價值）；不需要修、不能修是 0 */
export function repairCost(it, value) {
  const lost = maxDurOf(it) - durOf(it);
  return lost <= 0.5 || isScrap(it) ? 0 : Math.max(10, Math.round(value * (lost / baseDur(it)) * REPAIR_COST));
}
/** 修到滿。一般從 items.js 的 repairItem() 呼叫；relic：是不是 Boss 武器 */
export function repair(it, relic) {
  const base = baseDur(it), max = maxDurOf(it);
  const loss = (max - durOf(it)) * REPAIR_LOSS[ARMOR[it.id] ? 'armor' : relic ? 'relic' : 'weapon'];
  it.maxDur = Math.round(Math.max(base * SCRAP, max - loss) * 10) / 10;
  it.dur = it.maxDur;
}

/** 依耐久折價：照最大耐久算，再扣掉修理費。修好再賣不會比較賺 */
export const wornValue = (it) => Math.max(0.1, (maxDurOf(it) - (maxDurOf(it) - durOf(it)) * REPAIR_COST) / baseDur(it));

/** 敵人死亡掉落的武器變成用過的。直接改傳入的物品，已經有耐久的不動 */
export function wearDroppedWeapon(it) {
  if (!it || it.dur != null || it.maxDur != null) return;
  const [a, b] = DROP_WEAPON;
  it.dur = it.maxDur = Math.round(baseDur(it) * (a + Math.random() * (b - a)));
}
