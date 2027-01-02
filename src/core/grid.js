import { ITEMS, CAT_ORDER, itemValue, itemSize, packOf, packSections, boxOf, isVault, hasDur, modCount, ownValue } from '../data/items.js';
import { kitOpened } from '../data/medkits.js';

const VAULT_BANS = ['weapon', 'armor', 'pack']; // 貼身鐵匣放不下的種類

/** 整理的順序：同類放一起，大的、貴的在前 */
function sortOrder(a, b) {
  const [aw, ah] = itemSize(a, false), [bw, bh] = itemSize(b, false);
  const da = ITEMS[a.id], db = ITEMS[b.id];
  return CAT_ORDER[da.cat] - CAT_ORDER[db.cat] || bw * bh - aw * ah || db.value - da.value || a.id.localeCompare(b.id);
}

/**
 * 格子物品欄（倉庫、口袋、背包內部、容器）。物品佔 itemSize(it) 格，位置記在物品上：
 *   it.x, it.y  左上角的格子；it.r = true 表示轉了 90°
 *   it.lock     固定（倉庫，P 鍵）：整理時留在原位，也不和其他份合併
 *   it.safe     鎖定（倉庫，L 鍵）：同固定，而且不能移動、出售、使用，也不算進數量與消耗。解鎖前拿不走（見 slots.js）
 *   it.hot      快捷欄的數字鍵 4～9（只有口袋、背包裡的，見 hotbar.js）
 * items 直接使用傳入的陣列（不複製），存檔裡的陣列可以直接包起來操作。
 *
 * opts：
 *   only1x1  只放得下 1×1 的物品，不能放容器（口袋、藥水盒）
 *   emptyPacksOnly  只能放空的背包、不能放容器（背包內部：空背包可以收在背包裡，裝了東西的不行）
 *   cats     只放得下這些種類的物品（容器內部）
 *   vault    貼身鐵匣內部：不能放武器、盔甲、背包、其他鐵匣，以及標了 noVault 的（要帶出來的任務道具、開發版的帽子架與衣櫃），可以放一般容器
 *   count    算件數：每件物品不論大小只佔一格（行囊箱、帽子架、衣櫃）
 *   sections 隔間 [[x, y, 寬, 高]]（有分隔的背包）：物品要整件在同一個隔間裡，隔間以外的格子不能用
 *   noRotate 自動排列時不旋轉物品（商人貨架）
 *   hidden(it)  看不到的物品（還沒搜到的）：不參與堆疊、數量與消耗，get 不到
 */
export class Grid {
  constructor(w, h, items = [], opts = {}) {
    this.w = w;
    this.h = h;
    this.items = items;
    this.opts = opts;
  }

  /** 物品在這種格子裡佔幾格 [寬, 高] */
  size(it, r = it.r) { return this.opts.count ? [1, 1] : itemSize(it, r); }

  /** 這件物品能不能放進這種格子（不看空間） */
  accepts(it) {
    if (!it) return false;
    const [w, h] = itemSize(it, false);
    if (this.opts.only1x1 && (w > 1 || h > 1 || boxOf(it))) return false;
    if (this.opts.emptyPacksOnly && (boxOf(it) || (packOf(it) && it.contents?.length))) return false;
    const d = ITEMS[it.id];
    if (this.opts.cats && !this.opts.cats.includes(d.cat) && !this.opts.cats.includes(d.holdAs)) return false;
    if (this.opts.vault && (VAULT_BANS.includes(d.cat) || d.noVault || isVault(it))) return false;
    return true;
  }

  isHidden(it) { return !!(this.opts.hidden && this.opts.hidden(it)); }

  /** 蓋住 (x, y) 的物品（含看不到的） */
  at(x, y) {
    for (const it of this.items) {
      const [w, h] = this.size(it);
      if (x >= it.x && x < it.x + w && y >= it.y && y < it.y + h) return it;
    }
    return null;
  }

  /** 第 i 格（i = y * w + x）上看得到的物品 */
  get(i) {
    const it = this.at(i % this.w, Math.floor(i / this.w));
    return it && !this.isHidden(it) ? it : null;
  }

  /** 物品左上角的格子序號 */
  indexOf(it) { return this.items.includes(it) ? it.y * this.w + it.x : -1; }
  has(it) { return this.items.includes(it); }

  /** 物品以 r 方向放在 (x, y) 放不放得下；ignore 的物品不算佔位（自己移動時） */
  fits(it, x, y, r = !!it.r, ignore = it) {
    if (!this.accepts(it)) return false;
    const [w, h] = this.size(it, r);
    if (x < 0 || y < 0 || x + w > this.w || y + h > this.h) return false;
    if (this.opts.sections && !this.opts.sections.some(([sx, sy, sw, sh]) => x >= sx && y >= sy && x + w <= sx + sw && y + h <= sy + sh)) return false;
    for (const o of this.items) {
      if (o === ignore) continue;
      const [ow, oh] = this.size(o);
      if (x < o.x + ow && o.x < x + w && y < o.y + oh && o.y < y + h) return false;
    }
    return true;
  }

  /** 找一個放得下的位置（先找大小剛好的隔間；先不轉、再轉），回傳 { x, y, r } 或 null */
  findSpot(it, ignore = it) {
    if (!this.accepts(it)) return null;
    const [w, h] = this.size(it, false);
    const rots = w === h || this.opts.noRotate ? [false] : [false, true];
    // 有隔間的背包：先用大小剛好的隔間（例如手弩放進 1×2 的直袋，不佔大袋子）
    for (const [x, y, sw, sh] of this.opts.sections ?? []) {
      const r = rots.find((q) => (q ? sw === h && sh === w : sw === w && sh === h));
      if (r != null && this.fits(it, x, y, r, ignore)) return { x, y, r };
    }
    for (const r of rots) {
      for (let y = 0; y < this.h; y++) {
        for (let x = 0; x < this.w; x++) if (this.fits(it, x, y, r, ignore)) return { x, y, r };
      }
    }
    return null;
  }

  place(it, x, y, r = !!it.r) {
    it.x = x;
    it.y = y;
    if (r && !this.opts.count) it.r = true; else delete it.r;
    if (!this.items.includes(it)) this.items.push(it);
  }

  remove(it) {
    const i = this.items.indexOf(it);
    if (i >= 0) this.items.splice(i, 1);
    return i >= 0;
  }

  /** 堆疊到同種物品上，回傳剩下的數量（會改 it.qty） */
  stack(it) {
    const def = ITEMS[it.id];
    if (def.stack <= 1) return it.qty;
    for (const s of this.items) {
      if (it.qty <= 0) break;
      if (s === it || s.id !== it.id || !s.aid !== !it.aid || this.isHidden(s) || s.qty >= def.stack) continue;
      const n = Math.min(it.qty, def.stack - s.qty);
      s.qty += n;
      it.qty -= n;
    }
    return it.qty;
  }

  /**
   * 放到空位（不堆疊）。整件放得下就放原本的物件；超過堆疊上限的拆成多份。
   * 回傳放不下的數量（放不下的部分留在 it 上）。
   */
  placeNew(it) {
    const def = ITEMS[it.id];
    while (it.qty > 0) {
      const whole = it.qty <= def.stack;
      const piece = whole ? it : { ...it, qty: def.stack };
      const spot = this.findSpot(piece, piece);
      if (!spot) return it.qty;
      this.place(piece, spot.x, spot.y, spot.r);
      if (whole) return 0;
      it.qty -= def.stack;
    }
    return 0;
  }

  /** 放入（先堆疊再找空位），回傳放不下的數量 */
  add(it) {
    if (!this.accepts(it)) return it.qty;
    if (this.stack(it) <= 0) return 0;
    return this.placeNew(it);
  }

  /** 整份放不放得下（先堆疊再找空位）；只試算，不會動到格子與物品 */
  canAdd(it) { return this.canAddAll([it]); }
  canAddAll(items) {
    const trial = Object.assign(Object.create(Object.getPrototypeOf(this)), this, { items: this.items.map((o) => ({ ...o })) });
    return items.every((it) => trial.add({ ...it }) === 0);
  }

  /** 放得下就放進去，放不下就增加列數（容器、地面用）；回傳放不下的數量 */
  addGrow(it, maxH = 30) {
    let left;
    while ((left = this.add(it)) > 0 && this.h < maxH) this.h++;
    return left;
  }

  /** 能不能拿去用、交付或交換：鎖定的、用過的醫療包、投保的武器與盔甲不行 */
  usable(it) { return !it.safe && !kitOpened(it) && !this.isHidden(it) && !(it.ins && hasDur(it)); }

  /** 有幾個能用（見 usable） */
  count(id) { return this.items.reduce((s, it) => s + (it.id === id && this.usable(it) ? it.qty : 0), 0); }

  /** 消耗指定數量，回傳實際消耗量。武器與盔甲先拿沒改裝、最舊的 */
  consume(id, n) {
    let left = n;
    const list = this.items.filter((it) => it.id === id && this.usable(it)).reverse();
    if (hasDur({ id })) list.sort((a, b) => modCount(a) - modCount(b) || ownValue(a) - ownValue(b));
    for (const s of list) {
      if (left <= 0) break;
      const take = Math.min(left, s.qty);
      s.qty -= take;
      left -= take;
      if (s.qty <= 0) this.remove(s);
    }
    return n - left;
  }

  isEmpty() { return this.items.length === 0; }
  /** 能用的格數 */
  get cells() { return this.opts.sections ? this.opts.sections.reduce((s, [, , w, h]) => s + w * h, 0) : this.w * this.h; }
  usedCells() { return this.items.reduce((s, it) => { const [w, h] = this.size(it); return s + w * h; }, 0); }
  totalValue() { return this.items.reduce((s, it) => s + itemValue(it), 0); }

  /** 整理：大的先放，同類放一起；固定、鎖定的物品留在原位 */
  sort() {
    const all = this.items.splice(0);
    const locked = all.filter((it) => it.lock || it.safe), list = all.filter((it) => !it.lock && !it.safe);
    list.sort(sortOrder);
    // 先合併沒鎖定的堆疊，再放回鎖定的，找空位時避開它們
    const loose = list.filter((it) => {
      if (this.stack(it) <= 0) return false;
      this.items.push(it);
      return true;
    });
    this.items.splice(0, Infinity, ...locked);
    for (const it of loose) {
      delete it.r;
      while (this.placeNew(it) > 0) this.h++; // 長到放得下為止，高的物品一次可能要多好幾列
    }
  }

  /**
   * 只看某些物品時的排法：緊密排列、不旋轉，只供顯示，不改物品真正的位置。
   * sources 是 [[欄位名稱, Grid, 所在的背包或容器]]（slots.js 的 nestedSources），所以也能列出容器裡面的。
   * 回傳 { h 列數（至少 minH）, spots: Map(物品 → { x, y, src 所在欄位, idx 在那個欄位的格子序號, holder }) }，給 gridHTML 的 view 用
   */
  compact(sources, test, minH = 1) {
    const used = new Set(), spots = new Map();
    const found = sources.flatMap(([src, g, holder]) => g.items.filter((it) => !g.isHidden(it) && test(it)).map((it) => ({ it, src, idx: g.indexOf(it), holder })));
    let rows = minH;
    for (const { it, ...from } of found.sort((a, b) => sortOrder(a.it, b.it))) {
      const [w, h] = this.size(it), cells = (i) => Array.from({ length: w * h }, (_, n) => i + (n % w) + Math.floor(n / w) * this.w);
      let i = 0;
      while (used.has(i) || (i % this.w) + w > this.w || cells(i).some((n) => used.has(n))) i++;
      for (const n of cells(i)) used.add(n);
      const y = Math.floor(i / this.w);
      spots.set(it, { x: i % this.w, y, ...from });
      rows = Math.max(rows, y + h);
    }
    return { h: rows, spots };
  }

  /** 整理大小固定的格子（容器）：太滿、重排反而放不下時維持原樣 */
  tidy() {
    const { h } = this, before = this.items.map((it) => [it, { ...it }]);
    this.sort();
    if (this.h <= h) return;
    this.h = h;
    this.items.splice(0, Infinity, ...before.map(([it, old]) => { delete it.r; return Object.assign(it, old); }));
  }
}

/** 還沒搜到的物品（只在戰局中）。標記跟著物品走，沒搜完的背包換到別處也一樣；離開戰局前由 raid.finish() 清掉 */
export const hiddenItem = (it) => !!it.hidden;

/** 背包物品的內部格子（直接操作 item.contents） */
export function packGrid(item) {
  const p = packOf(item);
  if (!p) return null;
  item.contents ||= [];
  return new Grid(p[0], p[1], item.contents, { emptyPacksOnly: true, sections: packSections(item), hidden: hiddenItem });
}

/** 容器物品的內部格子（直接操作 item.contents）；不是容器回傳 null */
export function boxGrid(item) {
  const b = boxOf(item);
  if (!b) return null;
  item.contents ||= [];
  return new Grid(b.size[0], b.size[1], item.contents, { cats: b.cats, only1x1: b.only1x1, vault: b.vault, count: b.count, emptyPacksOnly: b.cats?.includes('pack') });
}

/** it 有沒有在 root 的內容物裡，包含一層層容器裡面的（例如鐵匣裡的手提箱裡的鑰匙串） */
export const holds = (root, it) => !!root?.contents?.some((o) => o === it || (boxOf(o) && holds(o, it)));

/** 背包或容器的內部格子 */
export const innerGrid = (item) => packGrid(item) || boxGrid(item);

/** 把一堆沒有位置的物品依序擺進格子（舊存檔轉換、預設存檔用）；放不下的回傳 */
export function packItems(grid, items) {
  const rest = [];
  const list = items.filter(Boolean).sort((a, b) => {
    const [aw, ah] = itemSize(a, false), [bw, bh] = itemSize(b, false);
    return bw * bh - aw * ah;
  });
  for (const it of list) {
    delete it.x; delete it.y; delete it.r;
    if (grid.add(it) > 0) rest.push(it);
  }
  return rest;
}

/**
 * 角色身上的收納（口袋＋背包）：對外像一個物品欄（放入、數量、消耗）。
 * getPack() 回傳目前背的背包物品（沒有回傳 null）。放入時先放背包、再放口袋。
 */
export class Carry {
  constructor(pockets, getPack) {
    this.pockets = pockets;
    this.getPack = getPack;
  }

  get pack() {
    const item = this.getPack();
    if (item !== this._packItem) { this._packItem = item; this._pack = item ? packGrid(item) : null; }
    return this._pack;
  }

  grids() { return [this.pack, this.pockets].filter(Boolean); }

  add(it) {
    const gs = this.grids().filter((g) => g.accepts(it));
    for (const g of gs) if (g.stack(it) <= 0) return 0;
    for (const g of gs) if (g.placeNew(it) <= 0) return 0;
    return it.qty;
  }

  /** 拿掉物品（不管在哪一格） */
  remove(it) { return this.grids().some((g) => g.remove(it)); }
  has(it) { return this.grids().some((g) => g.has(it)); }
  count(id) { return this.grids().reduce((s, g) => s + g.count(id), 0); }
  consume(id, n) {
    let got = 0;
    for (const g of [this.pockets, this.pack].filter(Boolean)) got += g.consume(id, n - got);
    return got;
  }
  isEmpty() { return this.grids().every((g) => g.isEmpty()); }
  items() { return this.grids().flatMap((g) => g.items); }
  /** 口袋裡的東西（背包的價值算在背包物品上） */
  totalValue() { return this.pockets.totalValue(); }
}
