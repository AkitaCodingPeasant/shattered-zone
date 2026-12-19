import { ITEMS, CAT_ORDER, itemValue } from '../data/items.js';

/**
 * 固定格數的物品欄，可堆疊。物品實例格式：{ id, qty, mag?, mods? }
 * 建立時直接使用傳入的物品物件（不複製）；不可堆疊的物品整件放入時也保留同一個物件，
 * 這樣 UI（例如改裝面板）可以用物件本身追蹤武器移到哪裡。
 */
export class Inventory {
  constructor(size, slots = []) {
    this.size = size;
    this.slots = new Array(size).fill(null);
    slots.forEach((s, i) => { if (i < size && s) this.slots[i] = s; });
  }

  /** 放入物品，回傳放不下的剩餘數量 */
  add(item) {
    const def = ITEMS[item.id];
    let q = item.qty;
    if (def.stack > 1) {
      for (const s of this.slots) {
        if (q <= 0) break;
        // 容器裡還沒搜到的物品（hidden）不參與堆疊
        if (s && !s.hidden && s.id === item.id && s.qty < def.stack) {
          const n = Math.min(q, def.stack - s.qty);
          s.qty += n;
          q -= n;
        }
      }
    }
    for (let i = 0; i < this.size && q > 0; i++) {
      if (!this.slots[i]) {
        const n = Math.min(q, def.stack);
        this.slots[i] = n === item.qty && def.stack === 1 ? item : { ...item, qty: n };
        q -= n;
      }
    }
    return q;
  }

  /** 把 src 物品欄第 idx 格移到這裡，放不下的留在原處 */
  moveFrom(src, idx) {
    const it = src.slots[idx];
    if (!it) return true;
    const left = this.add(it);
    if (left === 0) src.slots[idx] = null;
    else it.qty = left;
    return left === 0;
  }

  count(id) {
    return this.slots.reduce((s, it) => s + (it && it.id === id ? it.qty : 0), 0);
  }

  /** 消耗指定數量，回傳實際消耗量 */
  consume(id, n) {
    let left = n;
    for (let i = this.size - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (s && s.id === id) {
        const take = Math.min(left, s.qty);
        s.qty -= take;
        left -= take;
        if (s.qty <= 0) this.slots[i] = null;
      }
    }
    return n - left;
  }

  isEmpty() { return this.slots.every((s) => !s); }
  usedSlots() { return this.slots.filter(Boolean).length; }
  totalValue() { return this.slots.reduce((s, it) => s + itemValue(it), 0); }

  sort() {
    const items = this.slots.filter(Boolean);
    this.slots.fill(null);
    items.sort((a, b) => {
      const da = ITEMS[a.id], db = ITEMS[b.id];
      return CAT_ORDER[da.cat] - CAT_ORDER[db.cat] || db.value - da.value || a.id.localeCompare(b.id);
    });
    for (const it of items) this.add(it);
  }

  toJSON() { return this.slots.map((s) => (s ? { ...s } : null)); }
}
