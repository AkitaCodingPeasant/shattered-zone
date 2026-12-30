import { ITEMS } from '../data/items.js';

/**
 * 找玩家身上打得開鎖的鑰匙：口袋、背包、貼身鐵匣，以及裡面的鑰匙串、銀片包等容器。
 * 有好幾把能用時，先用不限次數的，再用剩最少次的。回傳 { item, list（它所在的陣列） } 或 null
 */
export function findKey(player, ids) {
  let best = null;
  const left = (it) => it.uses ?? Infinity;
  const better = (it) => !best || (left(best.item) !== Infinity && (left(it) === Infinity || left(it) < left(best.item)));
  const scan = (list) => {
    for (const item of list ?? []) {
      if (item.hidden) continue; // 背包裡還沒搜到的
      if (ids.includes(item.id) && better(item)) best = { item, list };
      if (item.contents) scan(item.contents);
    }
  };
  scan(player.pockets.items);
  scan(player.backpack?.contents);
  scan(player.vault?.contents);
  return best;
}

/** 用掉一次；次數歸零就從身上消失。回傳剩餘次數（不限次數是 Infinity） */
export function spendKey({ item, list }) {
  if (item.uses == null) return Infinity;
  item.uses--;
  if (item.uses <= 0) list.splice(list.indexOf(item), 1);
  return item.uses;
}

export const keyNames = (ids) => ids.map((id) => ITEMS[id].name).join(' 或 ');
