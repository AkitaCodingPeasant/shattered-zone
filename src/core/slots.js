import { ITEMS } from '../data/items.js';

/**
 * 物品欄位的共用介面（背包、倉庫、容器、武器欄、符文手環、配件槽都包成這個樣子），拖曳與右鍵移動共用：
 *   get(i)            第 i 格的物品（沒有回傳 null）
 *   set(i, item)      放入（null = 清空），各欄位自己處理副作用（例如換武器要重建武器狀態）
 *   accepts(item, i)  這格能不能放這件物品
 *   inv               背後是 Inventory 的話附上（可以用 add 自動找空格、堆疊）
 *   readonly          不能拿出也不能放入（例如還在看別人的武器）
 */

/**
 * 把 from 第 fi 格移到 to 第 ti 格：空格直接放、同種可堆疊就合併、否則兩件交換。
 * 成功回傳 true；放不進去回傳 false。
 */
export function moveItem(from, fi, to, ti) {
  if (!from || !to || from.readonly || to.readonly) return false;
  const a = from.get(fi);
  if (!a) return false;
  if (from === to && fi === ti) return false;
  if (!to.accepts(a, ti)) return false;
  const b = to.get(ti);
  // 同種、可堆疊：合併，多的留在原處
  if (b && b !== a && b.id === a.id && ITEMS[a.id].stack > 1) {
    const n = Math.min(a.qty, ITEMS[a.id].stack - b.qty);
    if (n <= 0) return false;
    b.qty += n;
    a.qty -= n;
    if (a.qty <= 0) from.set(fi, null);
    to.set(ti, b);
    return true;
  }
  if (b && !from.accepts(b, fi)) return false;
  // 先放進目標、再把原本的換回來（同一個欄位內交換也成立）
  to.set(ti, a);
  from.set(fi, b || null);
  return true;
}

/** 把 from 第 fi 格放進 Inventory（自動找空格、堆疊）；全部放得下回傳 true，放不下的留在原處 */
export function transfer(from, fi, inv) {
  if (!from || from.readonly) return false;
  const it = from.get(fi);
  if (!it) return false;
  const left = inv.add(it);
  if (left === 0) { from.set(fi, null); return true; }
  it.qty = left;
  return false;
}

/** 以 Inventory 建立欄位 */
export function invList(inv, opts = {}) {
  return {
    inv,
    get: (i) => inv.slots[i] || null,
    set: (i, it) => { inv.slots[i] = it; },
    accepts: () => true,
    ...opts,
  };
}
