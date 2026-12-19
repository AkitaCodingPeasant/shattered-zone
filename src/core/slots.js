import { ITEMS, modFits, modSlotOf, weaponSlots } from '../data/items.js';

/**
 * 物品欄位的共用介面（背包、倉庫、容器、武器欄、符文手環、配件槽都包成這個樣子），拖曳與右鍵移動共用：
 *   get(i)            第 i 格的物品（沒有回傳 null）
 *   set(i, item)      放入（null = 清空），各欄位自己處理副作用（例如換武器要重建武器狀態）
 *   accepts(item, i)  這格能不能放這件物品
 *   inv               背後是 Inventory 的話附上（可以用 add 自動找空格、堆疊）
 *   readonly          不能拿出也不能放入（例如還在看別人的武器）
 */

/** 確認目標和換下的物品都有可用的位置 */
export function canMoveItem(from, fi, to, ti) {
  if (!from || !to || from.readonly || to.readonly) return false;
  const a = from.get(fi);
  if (!a || !to.accepts(a, ti)) return false;
  const b = to.get(ti);
  if (a === b) return false;
  if (!b) return true;
  if (b.id === a.id && ITEMS[a.id].stack > 1) return b.qty < ITEMS[a.id].stack;
  return from.accepts(b, fi) || !!to.swapFallback?.slots.includes(null);
}

/** 把 from 第 fi 格移到 to 第 ti 格：放入、堆疊或交換 */
export function moveItem(from, fi, to, ti) {
  if (!canMoveItem(from, fi, to, ti)) return false;
  const a = from.get(fi);
  const b = to.get(ti);
  // 同種、可堆疊：合併，多的留在原處
  if (b && b.id === a.id && ITEMS[a.id].stack > 1) {
    const n = Math.min(a.qty, ITEMS[a.id].stack - b.qty);
    b.qty += n;
    a.qty -= n;
    if (a.qty <= 0) from.set(fi, null);
    to.set(ti, b);
    return true;
  }
  if (b && !from.accepts(b, fi)) {
    const storage = to.swapFallback;
    storage.slots[storage.slots.indexOf(null)] = b;
    to.set(ti, a);
    from.set(fi, null);
    return true;
  }
  // 先放進目標、再把原本的換回來（同一個欄位內交換也成立）
  to.set(ti, a);
  from.set(fi, b || null);
  return true;
}

/** 武器的配件槽，沿用物品格的拖曳與交換流程 */
export function weaponModList(weapon, onChange, { readonly = false, detachOnly = false, swapFallback } = {}) {
  const slots = weaponSlots(weapon.id);
  return {
    readonly,
    swapFallback,
    get: (i) => weapon.mods?.[slots[i]] || null,
    set: (i, item) => {
      if (item) (weapon.mods ||= {})[slots[i]] = item;
      else if (weapon.mods) delete weapon.mods[slots[i]];
      onChange(weapon);
    },
    accepts: (item, i) => !detachOnly && slots[i] != null && modFits(item.id, weapon.id, slots[i]),
  };
}

/** 配件拖到武器格時，將目的地轉成該武器的對應配件槽 */
export function itemDropTarget(list, idx, item, getModList) {
  const slot = modSlotOf(item?.id);
  const target = slot && list?.get(idx);
  if (target && ITEMS[target.id].weapon) {
    return [getModList(target), weaponSlots(target.id).indexOf(slot)];
  }
  return [list, idx];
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
