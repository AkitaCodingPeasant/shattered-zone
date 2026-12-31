import { ITEMS } from '../data/items.js';

/**
 * 快捷欄：戰局中按 4～9 使用指定的那一件物品。
 * 數字記在物品上（it.hot = 4～9），逐件登記，同種的兩包可以在不同的鍵上。只對口袋、背包裡的有效，離開身上就解除（tidyHot）。
 * 指定方式：滑鼠指著身上的物品按 4～9；同一鍵再按一次就清掉。
 */
export const HOT_FIRST = 4, HOT_COUNT = 6;

/** 能不能放進快捷欄：有使用動作的物品 */
export const canHotkey = (id) => !!ITEMS[id]?.kit;

/** 按鍵代碼（Digit4、Numpad 不算）→ 數字鍵 4～9，不是快捷欄的按鍵回傳 0 */
export function hotKey(code) {
  const n = +(/^Digit(\d)$/.exec(code)?.[1] ?? 0);
  return n >= HOT_FIRST && n < HOT_FIRST + HOT_COUNT ? n : 0;
}

/** 把身上的物品 it 指定到數字鍵 key，原本在這個鍵上的讓出來；已經在這個鍵就清掉。carried 是口袋與背包裡的東西。回傳給玩家看的文字 */
export function assignHot(carried, key, it) {
  const { name } = ITEMS[it.id];
  if (!canHotkey(it.id)) return `${name}不能放進快捷欄`;
  if (!carried.includes(it)) return '先放進口袋或背包，才能設定快捷鍵';
  if (it.hot === key) { delete it.hot; return `快捷鍵 ${key} 已清空`; }
  for (const o of carried) if (o.hot === key) delete o.hot;
  it.hot = key;
  return `按 ${key} 使用這個${name}`;
}

/** 解除不在身上的：all 是可能登記過的物品，carried 是口袋與背包裡的東西。回傳還登記著的 */
export function tidyHot(all, carried) {
  for (const it of all) if (it.hot && !carried.includes(it)) delete it.hot;
  const used = new Set();
  for (const it of carried) if (it.hot) { if (used.has(it.hot)) delete it.hot; else used.add(it.hot); }
  return carried.filter((it) => it.hot);
}
