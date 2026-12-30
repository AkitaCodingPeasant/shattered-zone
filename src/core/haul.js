// 結算用：比較進場與離場時身上的東西，找出這局帶回了什麼
import { ITEMS, itemValue } from '../data/items.js';

/** 身上所有東西攤平成清單，背包、鐵匣與盒子裡的也各算一件（itemValue 會連內容物一起算，所以拿掉 contents） */
const flat = (it) => (it ? [{ ...it, contents: undefined }, ...(it.contents ?? []).flatMap(flat)] : []);

/** p：Player */
export const carriedItems = (p) => [...p.pockets.items, p.backpack, p.vault, ...p.weapons, ...p.armor, ...p.runes.slots].flatMap(flat);

/** 比進場時多出來的東西，同一種併成一件（qty 是多出的數量），由貴到便宜取前 n 件 */
export function bestHaul(before, after, n) {
  const count = (list, id) => list.reduce((s, it) => s + (it.id === id ? it.qty ?? 1 : 0), 0);
  return [...new Set(after.map((it) => it.id))].flatMap((id) => {
    const qty = count(after, id) - count(before, id);
    if (qty <= 0) return [];
    const best = after.filter((it) => it.id === id).reduce((a, b) => (unitValue(b) > unitValue(a) ? b : a));
    return [{ ...best, qty }];
  }).filter((it) => ITEMS[it.id].value > 0).sort((a, b) => itemValue(b) - itemValue(a)).slice(0, n);
}

const unitValue = (it) => itemValue({ ...it, qty: 1 });
