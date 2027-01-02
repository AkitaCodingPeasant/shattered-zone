/**
 * 擺在地上或桌上的物品：每局各自擲一次，中了就直接擺出來，看得到才顯示，按一下 E 撿走。
 *
 * 擺放點放在 maps/<id>/objects.js：
 *   ITEM_SPOTS  { x, y, loot, chance, qty? }
 *     loot    GROUND_LOOT 的代號（隨機一件），或物品 id（固定那一件）
 *     chance  出現機率（%）
 *     qty     固定物品的數量，省略＝1
 *   放在長桌占的格子上，物品就擺在桌面；其他擋路的格子不能放。
 *
 * GROUND_LOOT 欄位：name 編輯器裡的名稱；entries [物品 id, 權重]，id 寫 'mod:<稀有度>' 是隨機一個該稀有度的配件。
 * Boss 遺物不放進來，只能打 Boss 取得。
 */
import { ITEMS, MODS_BY_RARITY, makeItem } from './items.js';

export const GROUND_LOOT = {
  treasure: { name: '珍寶', entries: [
    ['gold', 18], ['ruby', 26], ['letter', 14], ['painting', 6], ['candlestick', 8], ['mithril_bar', 6],
    ['rune_quake', 4], ['rune_wall', 4], ['rune_brand', 4], ['rune_blink', 4],
    ['armor_plate', 3], ['armor_cuirass', 2], ['armor_silvermail', 2], ['helm_great', 3], ['helm_silver', 2], ['deerrifle', 4], ['lightrifle', 4], ['heavyxbow', 4], ['wallgun', 3], ['mod:4', 4],
    // 神工：五把武器、三件盔甲，合計約 1.5%
    ['knightsword', 0.2], ['gildeddouble', 0.2], ['hornbow', 0.2], ['royalrifle', 0.2], ['royalpistol', 0.2],
    ['armor_rampart', 0.2], ['armor_bladebreak', 0.2], ['helm_rampart', 0.2],
  ] },
  arms: { name: '軍械', entries: [
    ['armor_plate', 8], ['armor_cuirass', 8], ['armor_silvermail', 6], ['helm_great', 8], ['helm_silver', 6], ['deerrifle', 14], ['lightrifle', 14], ['duelpistol', 14], ['heavyxbow', 14], ['wallgun', 10], ['mod:4', 12],
    // 神工：五把武器、三件盔甲，合計約 3%
    ['knightsword', 0.5], ['gildeddouble', 0.5], ['hornbow', 0.5], ['royalrifle', 0.5], ['royalpistol', 0.5],
    ['armor_rampart', 0.5], ['armor_bladebreak', 0.5], ['helm_rampart', 0.5],
  ] },
  relic: { name: '符文與聖物', entries: [
    ['rune_quake', 14], ['rune_wall', 14], ['rune_brand', 14], ['rune_blink', 14],
    ['helm_circlet', 12], ['armor_robe', 12], ['ruby', 12], ['gold', 8],
  ] },
  contraband: { name: '私貨', entries: [
    ['gold', 18], ['ruby', 24], ['duelpistol', 14], ['lightrifle', 12], ['mod:4', 14], ['eng_wave', 9], ['eng_flow', 9], ['eng_breach', 9],
  ] },
};

/** 擲一次；沒中回傳 null */
export function rollSpot({ loot, chance, qty = 1 }) {
  if (Math.random() * 100 >= chance) return null;
  const table = GROUND_LOOT[loot];
  if (!table) return makeItem(loot, qty);
  let r = Math.random() * table.entries.reduce((s, e) => s + e[1], 0);
  let id = table.entries[0][0];
  for (const [k, w] of table.entries) if ((r -= w) < 0) { id = k; break; }
  if (id.startsWith('mod:')) {
    const list = MODS_BY_RARITY[id.slice(4)];
    id = list[Math.floor(Math.random() * list.length)];
  }
  return makeItem(id);
}

export const spotName = ({ loot }) => GROUND_LOOT[loot]?.name ?? ITEMS[loot]?.name ?? loot;

/** 擺放點的設定有沒有問題：回傳錯誤訊息，沒問題回傳 null */
export function spotError({ loot, chance }) {
  if (!GROUND_LOOT[loot] && !ITEMS[loot]) return `的內容不存在：${loot}`;
  return chance > 0 && chance <= 100 ? null : '的機率要在 0～100% 之間，而且不能是 0';
}
