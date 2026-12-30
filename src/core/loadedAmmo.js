import { ITEMS, AMMO_GROUPS, effectiveDef } from '../data/items.js';

/**
 * 武器裡的彈藥：詳情面板把它畫成一格類似配件的「彈匣」，戰局與倉庫共用。
 * 同一把武器裡只會有一種彈藥：種類記在 item.ammo（沒有就是預設彈藥），數量記在 item.mag。
 * 弓沒有彈匣，那一格只表示下一支箭用哪一種，數量不算在武器上。
 */

/** 選中的是彈藥那一格（詳情視窗的 win.modSel、候選彈藥的 data-install） */
export const AMMO_SLOT = 'ammo';

/** 武器裡的彈藥 { id, qty, cap }；不用彈藥的武器回傳 null，弓的 cap 是 0 */
export function loadedAmmo(weapon) {
  const def = effectiveDef(weapon);
  if (!def.ammo) return null;
  return { id: weapon.ammo || def.ammo, qty: def.mag ? weapon.mag ?? 0 : 0, cap: def.mag || 0 };
}

/** 彈藥 id 能不能裝進這把武器 */
export const ammoFits = (weapon, id) => !!AMMO_GROUPS[ITEMS[weapon.id].weapon?.ammo]?.includes(id);

/** 可以裝進武器的彈藥，每種一項、數量加總：[{ src, idx, item }]。sources：[[欄位名稱, Grid]]；裝滿的同一種不列 */
export function ammoChoices(weapon, sources) {
  const cur = loadedAmmo(weapon);
  if (!cur) return [];
  return AMMO_GROUPS[ITEMS[weapon.id].weapon.ammo].flatMap((id) => {
    if (id === cur.id && cur.qty >= cur.cap) return [];
    const stacks = sources.flatMap(([src, g]) => (g?.items ?? []).filter((it) => it.id === id && !g.isHidden(it)).map((it) => ({ src, idx: g.indexOf(it), qty: it.qty })));
    if (!stacks.length) return [];
    return [{ src: stacks[0].src, idx: stacks[0].idx, item: { id, qty: stacks.reduce((s, x) => s + x.qty, 0) } }];
  });
}

/** 不用等動作，直接裝滿（倉庫用）。take(id, n) 取出並回傳拿到的數量，give(id, n) 收下退出來的 */
export function loadNow(weapon, id, take, give) {
  const cur = loadedAmmo(weapon);
  if (!cur || !ammoFits(weapon, id)) return;
  if (cur.cap) {
    const keep = id === cur.id ? cur.qty : 0;
    weapon.mag = keep + take(id, cur.cap - keep);
    if (!keep && cur.qty) give(cur.id, cur.qty);
  }
  weapon.ammo = id;
}

/** 退出彈匣裡的彈藥；give(id, n) 回傳放不下的數量，放不下的留在彈匣裡。沒有東西可退回傳 null，否則回傳剩下幾發 */
export function unloadAmmo(weapon, give) {
  const cur = loadedAmmo(weapon);
  if (!cur?.qty) return null;
  weapon.mag = give(cur.id, cur.qty);
  return weapon.mag;
}
