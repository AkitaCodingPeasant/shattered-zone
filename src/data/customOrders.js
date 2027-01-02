import { ITEMS, KIND_NAME, SLOT_NAME, effectiveDef } from './items.js';
import { MODS, MOD_SLOTS } from './mods.js';

/**
 * 改槍委託（quests.js 的 custom 目標）：玩家自己改好一把武器，連同配件一起交出去。
 * 條件可以混用，全部符合才算，Boss 遺物不收：
 *   weapon  指定武器 id
 *   parts   一定要裝的配件 [mods.js 的 BASE_MODS 代號]，哪個稀有度都算
 *   kind    武器種類 gun／bow／xbow／melee；slot 只收這個欄位的：'main' 主武器、'side' 短武器
 *   stats   數值條件 [[STATS 的代號, 'min' 至少／'max' 最多, 數值]]，算配件裝上後、沒算彈藥的數值，和改裝面板上看到的一樣
 *   mods    至少要裝幾個配件（刻印不算）
 *   ban     不能裝配件的槽位 [mods.js 的 MOD_SLOTS 代號]
 * 定數值時要確認綠色配件就做得出來，而且原廠的武器過不了。
 */
const DEG = 180 / Math.PI;
const round = (v, digits) => Number(v.toFixed(digits));
const firstHit = (d) => d.combo[0];

/** 代號 → { name 和改裝面板相同的名稱, get 取值（捨入到面板顯示的位數）, unit } */
export const STATS = {
  damage: { name: '傷害', get: (d) => round(d.dmgMax ?? d.damage * (d.pellets || 1), 0) },
  combo: { name: '連段總傷害', get: (d) => d.combo.reduce((sum, x) => sum + round(x.damage, 0), 0) },
  spread: { name: '散佈', get: (d) => round(d.spread * DEG, 2), unit: '°' },
  range: { name: '射程', get: (d) => round(d.range, 0), unit: 'm' },
  mag: { name: '彈匣', get: (d) => d.mag },
  rpm: { name: '射速', get: (d) => round(d.rpm, 0), unit: '/分' },
  reload: { name: '換彈時間', get: (d) => round(d.reload, 1), unit: 's' },
  recoil: { name: '後座', get: (d) => round(d.recoilV, 1) },
  noise: { name: '噪音', get: (d) => round(d.noise, 0), unit: 'm' },
  reach: { name: '攻擊距離', get: (d) => round(firstHit(d).range, 1), unit: 'm' },
  windup: { name: '前搖', get: (d) => round(firstHit(d).windup, 2), unit: 's' },
};

/** 裝在上面的配件（不含刻印）[物品 id] */
const partIds = (item) => Object.values(item.mods ?? {}).filter((m) => m && ITEMS[m.id].mod).map((m) => m.id);
const baseOf = (id) => MODS[ITEMS[id].mod].base;
/** 配件代號的名稱 */
const partName = (key) => ITEMS[`mod_${key}`].name;
/** 配件代號 → 各稀有度的物品 id */
export const partItems = (key) => Object.keys(ITEMS).filter((id) => ITEMS[id].mod && baseOf(id) === key);

/** 是不是委託要的那一類武器（型號、種類、欄位），不看改裝 */
export function orderKind(item, o) {
  const { weapon: d } = ITEMS[item.id];
  return !!d && (!o.weapon || item.id === o.weapon) && (!o.kind || d.kind === o.kind) && (!o.slot || d.slot === o.slot);
}

/** 這把武器哪裡不符合委託 [文字]；全部符合是空的。先用 orderKind 確認種類 */
export function orderFaults(item, o) {
  if (ITEMS[item.id].boss) return ['Boss 遺物不收'];
  const parts = partIds(item), def = o.stats && effectiveDef(item);
  return [
    ...(o.parts ?? []).filter((key) => !parts.some((id) => baseOf(id) === key)).map((key) => `缺${partName(key)}`),
    ...(o.stats ?? []).map(([key, side, limit]) => {
      const { name, get, unit = '' } = STATS[key], v = get(def);
      return (side === 'min' ? v >= limit : v <= limit) ? '' : `${name} ${v}${unit}（${side === 'min' ? '至少' : '最多'} ${limit}${unit}）`;
    }),
    parts.length < (o.mods ?? 0) && `配件 ${parts.length} 個（至少 ${o.mods} 個）`,
    ...(o.ban ?? []).filter((slot) => item.mods?.[slot]).map((slot) => `不能裝${MOD_SLOTS[slot]}`),
  ].filter(Boolean);
}

/** 裝在上面的配件名稱（不含刻印） */
export const partNames = (item) => partIds(item).map((id) => ITEMS[id].name);

/** 委託要的東西，例如「弩（傷害至少 54、彈匣至少 6）」 */
export function orderText(o) {
  const what = o.weapon ? ITEMS[o.weapon].name : `${o.slot ? SLOT_NAME[o.slot] : ''}${KIND_NAME[o.kind]}${o.kind === 'melee' ? '武器' : ''}`;
  const rules = [
    o.parts && `裝上${o.parts.map(partName).join('、')}`,
    ...(o.stats ?? []).map(([key, side, limit]) => `${STATS[key].name}${side === 'min' ? '至少' : '最多'} ${limit}${STATS[key].unit ?? ''}`),
    o.mods && `至少裝 ${o.mods} 個配件`,
    o.ban && `不能裝${o.ban.map((slot) => MOD_SLOTS[slot]).join('、')}`,
  ].filter(Boolean);
  return `${what}（${rules.join('、')}）`;
}
