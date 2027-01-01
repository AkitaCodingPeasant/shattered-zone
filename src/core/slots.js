import { ITEMS, modFits, modSlotOf, weaponSlots, packOf, boxOf, isVault, itemSize } from '../data/items.js';
import { kitsMerge, mergeKits } from '../data/medkits.js';
import { innerGrid, boxGrid } from './grid.js';
import { AMMO_SLOT, loadedAmmo } from './loadedAmmo.js';

/**
 * 物品欄位的共用介面，拖曳、搬移、裝備都用這套：
 *
 * 格子欄位（倉庫、口袋、背包內部、容器）：{ grid, readonly?, takeOnly?, swapFallback? }
 *   序號 i = 格子序號（y * 寬 + x）；get(i) 是蓋住那一格的物品
 * 槽位欄位（武器欄、盔甲、背包槽、符文手環、配件槽）：
 *   get(i)            第 i 格的物品（沒有回傳 null）
 *   set(i, item)      放入（null = 清空），各欄位自己處理副作用（例如換武器要重建武器狀態）
 *   accepts(item, i)  這格能不能放這件物品
 *   readonly          不能拿出也不能放入（例如還在看別人的武器）
 * swapFallback：交換時換下來的物品放不回原處，就放進這裡（Grid 或 Carry）
 * auto：不能自己排位置（地上的物品）：放進來的東西自動堆疊、整理，裡面的也不能互相移動
 * takeOnly：只能拿出、不能放入（信箱附件）：交換時換下來的物品也不會放回去，改放 swapFallback
 */

/** 以 Grid 建立欄位 */
export function gridList(grid, opts = {}) {
  return { grid, get: (i) => grid.get(i), ...opts };
}

/**
 * 把來源 [[欄位名稱, Grid]] 展開成連同裡面的背包、容器（一層層往下）：[[欄位名稱, Grid, 所在的背包或容器]]。
 * 容器內部的欄位名稱是 `in.外層欄位/格子序號/…`，不必打開視窗也能取用，用 nestedList() 換回欄位。
 */
export function nestedSources(sources) {
  return sources.flatMap(([src, g, holder]) => (g ? [[src, g, holder], ...nestedSources(g.items.filter((it) => !g.isHidden(it) && innerGrid(it))
    .map((it) => [`${src.startsWith('in.') ? src : `in.${src}`}/${g.indexOf(it)}`, innerGrid(it), it]))] : []));
}

/** 物品收在 sources 的哪個背包或容器裡（不必打開視窗）：{ src, idx, holder 所在的背包或容器 }，找不到 null */
export function locateNested(it, sources) {
  const hit = nestedSources(sources).find(([, g, holder]) => holder && g.has(it) && !g.isHidden(it));
  return hit ? { src: hit[0], idx: hit[1].indexOf(it), holder: hit[2] } : null;
}

/** `in.…` 欄位名稱換回欄位；getList(src) 取得最外層的欄位。東西已經不在回傳 null */
export function nestedList(src, getList) {
  const [base, ...path] = src.slice(3).split('/');
  const outer = getList(base);
  let grid = outer?.grid;
  for (const i of path) grid = grid && innerGrid(grid.get(+i));
  return grid ? gridList(grid, { swapFallback: outer.swapFallback }) : null;
}

/** 能裝進武器配件槽 key 的配件：[{ src, idx, item, note }]，包含背包與容器裡面的 */
export const modCandidates = (weaponId, key, sources) => nestedSources(sources).flatMap(([src, g, holder]) => g.items
  .filter((m) => !g.isHidden(m) && modFits(m.id, weaponId, key))
  .map((item) => ({ src, idx: g.indexOf(item), item, note: holder ? `在${ITEMS[holder.id].name}裡` : '' })));

/** 從欄位拿掉物品 */
function takeOut(list, idx, it) {
  if (list.grid) list.grid.remove(it);
  else list.set(idx, null);
}

/** 收納（Grid 或 Carry）有沒有空位放得下整件物品 */
export function roomFor(store, it) {
  const grids = store.grids ? store.grids() : [store];
  return grids.some((g) => g.findSpot(it));
}

const stackable = (a, b) => b && b !== a && !b.safe && b.id === a.id && !a.aid === !b.aid && ITEMS[a.id].stack > 1;

/** 規劃結果：執行用的函式，kind 說明是哪一種（merge 堆疊或合併醫療包／into 放進背包或容器／place 放到格子／slot 放進槽位／swap 交換／swapPos 格子裡和大小相同的物品換位置／auto 放進去自動整理） */
const plan = (kind, fn) => Object.assign(fn, { kind });

/** 堆疊 a 到 b 上 */
function mergePlan(from, fi, a, b) {
  const max = ITEMS[a.id].stack;
  if (b.qty >= max) return null;
  return plan('merge', () => {
    const n = Math.min(a.qty, max - b.qty);
    b.qty += n;
    a.qty -= n;
    if (a.qty <= 0) takeOut(from, fi, a);
  });
}

/** 醫療包 a 拖到同種的 b 上：耐久倒過去。busy 是正在使用的那一包，不參與 */
function kitPlan(from, fi, a, b, busy) {
  if (!b || b === a || b.safe || a === busy || b === busy || !kitsMerge(a, b)) return null;
  return plan('merge', () => { if (mergeKits(a, b)) takeOut(from, fi, a); });
}

/** 物品 it 用哪個方向剛好是 [w, h]（都不行回傳 null） */
const orientFor = (it, [w, h]) => [false, true].find((r) => { const [iw, ih] = itemSize(it, r); return iw === w && ih === h; }) ?? null;

/**
 * 交換：a 拖到格子裡一件大小相同的 b 上，a 放到 b 的位置，b 放回 a 原本的位置
 * （a 原本在槽位的話，b 要能放進那個槽位）
 */
function swapGridPlan(from, fi, a, to, b) {
  if (boxOf(b) || b.safe) return null; // 拖到容器上是要收進去，裝不下就拒絕，不把容器換走
  const same = from.grid?.items === to.grid.items && to.grid.opts.count; // 算件數的容器裡互換：不看大小
  const ra = same ? false : orientFor(a, itemSize(b));
  if (ra == null || !to.grid.accepts(a) || from.takeOnly) return null;
  const { x: bx, y: by } = b;
  if (from.grid) {
    const fg = from.grid;
    const rb = same ? false : orientFor(b, itemSize(a));
    if (rb == null || !fg.accepts(b)) return null;
    const { x: ax, y: ay } = a;
    return plan('swapPos', () => {
      fg.remove(a);
      to.grid.remove(b);
      to.grid.place(a, bx, by, ra);
      fg.place(b, ax, ay, rb);
      if (from.auto) fg.sort();
    });
  }
  if (!from.accepts(b, fi)) return null;
  return plan('swapPos', () => {
    to.grid.remove(b);
    from.set(fi, b);
    to.grid.place(a, bx, by, ra);
  });
}

/**
 * 規劃把 from 第 fi 格的物品移到 to 第 ti 格。可以的話回傳執行用的函式，不行回傳 null。
 * 格子欄位：ti 是物品左上角要放的格子；r 放下時的方向；over 是滑鼠指著的格子
 * （指著同種可堆疊的物品或沒滿的醫療包就合併，指著背包就放進背包裡，放不下時指著大小相同的物品就交換位置）。
 */
export function planMove(from, fi, to, ti, { r, over, busy } = {}) {
  if (!from || !to || from.readonly || to.readonly || to.takeOnly) return null;
  const a = from.get(fi);
  if (!a || a.safe) return null;

  if (to.grid) {
    const g = to.grid;
    if (a.contents && g.items === a.contents) return null; // 背包、容器不能放進自己裡面
    const b = over != null ? to.get(over) : null;
    if (!to.auto && stackable(a, b)) return mergePlan(from, fi, a, b);
    const kits = !to.auto && !(b && g.isHidden(b)) && kitPlan(from, fi, a, b, busy);
    if (kits) return kits;
    // 指著背包或容器：放進裡面找得到的空位（收在背包裡的空背包不能再往裡面放東西）
    const pg = b && b !== a && !g.opts.emptyPacksOnly ? innerGrid(b) : null;
    if (pg) {
      const spot = pg.findSpot(a);
      if (spot) return plan('into', () => { takeOut(from, fi, a); pg.place(a, spot.x, spot.y, spot.r); });
    }
    if (to.auto) {
      if (from.grid?.items === g.items || !g.accepts(a)) return null;
      return plan('auto', () => { if (transfer(from, fi, { add: (it) => g.addGrow(it) })) g.sort(); });
    }
    const rr = r ?? !!a.r;
    const x = ti % g.w, y = Math.floor(ti / g.w);
    if (g.fits(a, x, y, rr, a)) return plan('place', () => { takeOut(from, fi, a); g.place(a, x, y, rr); });
    // 放不下：指著一件大小相同的物品就交換位置
    if (b && b !== a) return swapGridPlan(from, fi, a, to, b);
    return null;
  }

  if (!to.accepts(a, ti)) return null;
  const b = to.get(ti);
  if (b === a) return null;
  if (stackable(a, b)) return mergePlan(from, fi, a, b);
  if (!b) return plan('slot', () => { takeOut(from, fi, a); to.set(ti, a); });

  // 交換：換下來的 b 放回 a 原本的位置（格子欄位找得到空位也行）
  if (from.grid && !from.takeOnly) {
    const g = from.grid;
    const spot = [false, true].map((rr) => (g.fits(b, a.x, a.y, rr, a) ? { x: a.x, y: a.y, r: rr } : null)).find(Boolean)
      || g.findSpot(b, a);
    if (spot) return plan('swap', () => { g.remove(a); to.set(ti, a); g.place(b, spot.x, spot.y, spot.r); if (from.auto) g.sort(); });
  } else if (!from.grid && from.accepts(b, fi)) {
    return plan('swap', () => { to.set(ti, a); from.set(fi, b); });
  }
  const fb = to.swapFallback || from.swapFallback;
  if (fb && roomFor(fb, b)) return plan('swap', () => { takeOut(from, fi, a); to.set(ti, a); fb.add(b); });
  return null;
}

/** 能不能移動：可以的話回傳 plan 的種類（見 planMove），不行回傳 false */
export const canMoveItem = (from, fi, to, ti, opts) => planMove(from, fi, to, ti, opts)?.kind || false;

/** 移動；成功回傳 true */
export function moveItem(from, fi, to, ti, opts) {
  const plan = planMove(from, fi, to, ti, opts);
  if (plan) plan();
  return !!plan;
}

/**
 * 規劃從 from 第 fi 格的堆疊拆出 n 個，放到 to 第 ti 格（參數同 planMove）。不行回傳 null。
 * 執行後原本那一疊只扣掉真的放進去的數量，目的地塞不下的留在原處。
 */
export function planSplit(from, fi, to, ti, opts, n) {
  const a = from?.get(fi);
  if (!a || a.safe || from.readonly || n < 1 || n >= a.qty) return null;
  if (to?.grid && opts?.over != null && to.get(opts.over) === a) return null; // 放回自己身上
  const { x, y, r, lock, ...rest } = a;
  let held = { ...rest, qty: n };
  if (r) held.r = true;
  // 拆出來的那一份當成單獨的來源，不接受交換回來的東西
  const move = planMove({ get: () => held, set: (i, it) => { held = it; }, accepts: () => false }, 0, to, ti, opts);
  return move && plan(move.kind, () => { move(); a.qty -= n - (held?.qty ?? 0); });
}

/** 拆出 n 個放進收納（Grid 或 Carry）；全部放得下回傳 true，放不下的留在原處 */
export function transferSplit(from, fi, store, n) {
  const a = from?.get(fi);
  if (!a || a.safe || from.readonly || n < 1 || n >= a.qty) return false;
  const { x, y, r, lock, ...rest } = a, left = store.add({ ...rest, qty: n });
  a.qty -= n - left;
  return left <= 0;
}

/** 把 from 第 fi 格放進收納（Grid 或 Carry，自動堆疊、找空位）；全部放得下回傳 true，放不下的留在原處 */
export function transfer(from, fi, store) {
  if (!from || from.readonly) return false;
  const it = from.get(fi);
  if (!it || it.safe) return false;
  if (!from.grid) {
    if (store.add(it) > 0) return false;
    takeOut(from, fi, it);
    return true;
  }
  // 先拿出來再放：store 可能就是（或包含）原本的格子，放好之後才移除會把東西弄丟
  const { items } = from.grid, at = items.indexOf(it);
  items.splice(at, 1);
  if (store.add(it) <= 0) return true;
  items.splice(at, 0, it); // 放不下：位置沒變，放回原處
  return false;
}

/** 能不能換到身上：武器、盔甲、背包、鐵匣、符文，以及裝得上武器的配件與刻印。右鍵只對這些（和醫療包）有作用 */
export const canWear = (it) => ['weapon', 'armor', 'rune'].includes(ITEMS[it.id].cat) || !!packOf(it) || isVault(it) || !!modSlotOf(it.id);

/** 物品在槽位欄位的第幾格（找不到 -1） */
export function slotIndexOf(list, it, n) {
  for (let i = 0; i < n; i++) if (list.get(i) === it) return i;
  return -1;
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

/** 武器內建刻印的位置（其他配件是槽位序號） */
export const FIXED = 'fixed';
/** 配件 item 在武器 host 上的哪個位置（槽位序號、FIXED 或 AMMO_SLOT）；已經拆下來、彈匣空了回傳 null */
export function partPlace({ item, host }) {
  if (item.fixedEngrave) return FIXED;
  if (item.loaded) { const { cap, qty } = loadedAmmo(host); return cap && !qty ? null : AMMO_SLOT; }
  const i = weaponSlots(host.id).findIndex((k) => host.mods?.[k] === item);
  return i < 0 ? null : i;
}

/**
 * 換算拖放的目的地，回傳 [欄位, 序號, 移動選項]：
 *   配件拖到武器上（格子裡指著武器、或武器欄）→ 那把武器的對應配件槽
 *   一般物品拖到背包槽 → 背包裡找得到的空位（getPackList 回傳背包內部的欄位）；拖到鐵匣槽同理
 * opts：{ r, over }，格子欄位用 over（滑鼠指著的格子）找目標物品
 */
export function itemDropTarget(list, idx, item, getModList, opts = {}, getPackList = null) {
  if (!list || !item) return [list, idx, opts];
  const slot = modSlotOf(item.id);
  const target = slot && !list.auto && list.get(list.grid ? opts.over ?? idx : idx);
  if (target && target !== item && ITEMS[target.id].weapon) {
    return [getModList(target), weaponSlots(target.id).indexOf(slot), {}];
  }
  if (list.packSlot && !packOf(item) && list.get(0) && getPackList) {
    const pl = getPackList();
    const spot = pl && pl.grid.findSpot(item);
    if (spot) return [pl, spot.y * pl.grid.w + spot.x, { r: spot.r }];
  }
  if (list.vaultSlot && !isVault(item) && list.get(0)) {
    const g = boxGrid(list.get(0));
    const spot = g.findSpot(item);
    if (spot) return [gridList(g), spot.y * g.w + spot.x, { r: spot.r }];
  }
  return [list, idx, opts];
}

/** 鐵匣槽：只放貼身鐵匣（只有藏身處用，戰局中不能卸下或更換） */
export function vaultSlotList(get, set) {
  return { vaultSlot: true, get: () => get(), set: (i, it) => set(it), accepts: isVault };
}

/** 背包槽：只放背包 */
export function packSlotList(get, set) {
  return { packSlot: true, get: () => get(), set: (i, it) => set(it), accepts: (it) => !!packOf(it) };
}
