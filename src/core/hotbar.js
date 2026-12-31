import { ITEMS } from '../data/items.js';

/**
 * 快捷欄：戰局中按 4～9 使用指定的物品。
 * 存在 save.hotbar = [物品 id 或 null]，依序是 4～9。記的是物品種類，不是某一包，用完一包會接著用下一包，先用剩比較少的。
 * 指定方式：背包或倉庫裡滑鼠指著物品，按 4～9；同一格再按一次就清掉。
 */
export const HOT_FIRST = 4, HOT_COUNT = 6;

export const freshHotbar = () => Array(HOT_COUNT).fill(null);

/** 能不能放進快捷欄：有使用動作的物品 */
export const canHotkey = (id) => !!ITEMS[id]?.kit;

/** 讀檔：格數固定，認不得的物品清掉 */
export const loadHotbar = (bar) => freshHotbar().map((_, i) => (Array.isArray(bar) && canHotkey(bar[i]) ? bar[i] : null));

/** 按鍵代碼（Digit4、Numpad 不算）→ 第幾格，不是快捷欄的按鍵回傳 -1 */
export function hotIndex(code) {
  const n = /^Digit(\d)$/.exec(code)?.[1] - HOT_FIRST;
  return n >= 0 && n < HOT_COUNT ? n : -1;
}

/** 物品 id 在哪個數字鍵上，沒有就是 0 */
export const hotKeyOf = (bar, id) => { const i = bar.indexOf(id); return i < 0 ? 0 : i + HOT_FIRST; };

/** 把物品指定到第 i 格：已經在這一格就清掉，在別格就搬過來。回傳給玩家看的文字 */
export function assignHot(bar, i, id) {
  const { name } = ITEMS[id], key = i + HOT_FIRST;
  if (!canHotkey(id)) return `${name}不能放進快捷欄`;
  const same = bar[i] === id;
  for (let k = 0; k < bar.length; k++) if (bar[k] === id) bar[k] = null;
  if (same) return `快捷鍵 ${key} 已清空`;
  bar[i] = id;
  return `按 ${key} 使用${name}`;
}
