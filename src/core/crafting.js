import { ITEMS, makeItem } from '../data/items.js';
import { RECIPE } from '../data/recipes.js';

/**
 * 藏身處的製作（data/recipes.js）。存在 save.crafts = { 設施 id: { id 配方, left 還要打完幾局 } }，沒有就是閒置。
 */
export const craftAt = (save, station) => save.crafts[station] || null;
export const craftDone = (save, station) => craftAt(save, station)?.left === 0;
/** 已經完成、還沒領取的製作（配方） */
export const finishedCrafts = (save) => Object.values(save.crafts).filter((c) => c.left === 0).map((c) => RECIPE[c.id]);

/** 設施的等級夠不夠做這個配方 */
export const recipeOpen = (save, recipe) => save.workshop[recipe.station] >= recipe.level;

export const canCraft = (save, recipe, stash) => recipeOpen(save, recipe) && !craftAt(save, recipe.station) && recipe.needs.every(([id, n]) => stash.count(id) >= n);

/** 開始製作：從倉庫扣掉材料 */
export function startCraft(save, recipe, stash) {
  if (!canCraft(save, recipe, stash)) return false;
  for (const [id, n] of recipe.needs) stash.consume(id, n);
  save.crafts[recipe.station] = { id: recipe.id, left: recipe.raids };
  return true;
}

/** 領取成品放進倉庫，回傳配方（還沒好、倉庫放不下回傳 null） */
export function collectCraft(save, station, stash) {
  if (!craftDone(save, station)) return null;
  const recipe = RECIPE[craftAt(save, station).id];
  // 不能疊的成品一件一件放；先在複製品上試，全部放得下才領
  const [id, qty] = recipe.out, each = Math.min(qty, ITEMS[id].stack), items = Array.from({ length: Math.ceil(qty / each) }, () => makeItem(id, each));
  if (!stash.canAddAll(items)) return null;
  for (const it of items) stash.add(it);
  delete save.crafts[station];
  return recipe;
}

/** 打完一局：全部往前一局，回傳這一局剛完成的配方 */
export function tickCrafts(save) {
  const done = [];
  for (const c of Object.values(save.crafts)) if (c.left > 0 && --c.left === 0) done.push(RECIPE[c.id]);
  return done;
}
