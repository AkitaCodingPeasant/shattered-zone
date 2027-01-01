import { ITEMS, makeItem } from '../data/items.js';
import { RECIPE } from '../data/recipes.js';
import { deepClone } from './util.js';

/**
 * 藏身處的製作（data/recipes.js）。要等的存在 save.crafts = { 設施 id: { id 配方, sec 還要在戰局裡待幾秒 } }，沒有就是閒置。
 * 立即完成的不佔用設施，等待中也能做。
 */
export const craftAt = (save, station) => save.crafts[station] || null;
export const craftDone = (save, station) => craftAt(save, station)?.sec === 0;
/** 已經完成、還沒領取的製作（配方） */
export const finishedCrafts = (save) => Object.values(save.crafts).filter((c) => c.sec === 0).map((c) => RECIPE[c.id]);

/** 設施的等級夠不夠做這個配方 */
export const recipeOpen = (save, recipe) => save.workshop[recipe.station] >= recipe.level;
export const hasNeeds = (recipe, stash) => recipe.needs.every(([id, n]) => stash.count(id) >= n);
export const canCraft = (save, recipe, stash) => recipeOpen(save, recipe) && !(recipe.minutes && craftAt(save, recipe.station)) && hasNeeds(recipe, stash);

/** 成品，不能疊的一件一件分開 */
function products({ out: [id, qty] }) {
  const each = Math.min(qty, ITEMS[id].stack);
  return Array.from({ length: Math.ceil(qty / each) }, () => makeItem(id, each));
}
const useNeeds = (recipe, stash) => { for (const [id, n] of recipe.needs) stash.consume(id, n); };

/** 製作：從倉庫扣材料，立即完成的成品直接放進倉庫。回傳 true；不能做是 false，倉庫放不下是 'full'（什麼都不扣） */
export function startCraft(save, recipe, stash) {
  if (!canCraft(save, recipe, stash)) return false;
  if (recipe.minutes) {
    useNeeds(recipe, stash);
    save.crafts[recipe.station] = { id: recipe.id, sec: recipe.minutes * 60 };
    return true;
  }
  // 先在複製品上扣材料：空出來的格子也能放成品
  const items = products(recipe), trial = Object.assign(Object.create(Object.getPrototypeOf(stash)), stash, { items: deepClone(stash.items) });
  useNeeds(recipe, trial);
  if (!trial.canAddAll(items)) return 'full';
  useNeeds(recipe, stash);
  for (const it of items) stash.add(it);
  return true;
}

/** 領取成品放進倉庫，回傳配方（還沒好、倉庫放不下回傳 null） */
export function collectCraft(save, station, stash) {
  if (!craftDone(save, station)) return null;
  const recipe = RECIPE[craftAt(save, station).id], items = products(recipe);
  if (!stash.canAddAll(items)) return null;
  for (const it of items) stash.add(it);
  delete save.crafts[station];
  return recipe;
}

/** 在戰局裡待了 sec 秒：每個設施都往前，回傳這一局剛完成的配方 */
export function tickCrafts(save, sec) {
  const done = [];
  for (const c of Object.values(save.crafts)) {
    if (!c.sec) continue;
    c.sec = Math.max(0, c.sec - sec);
    if (!c.sec) done.push(RECIPE[c.id]);
  }
  return done;
}

/** 舊存檔以局數計算（left）：一局算 10 分鐘，不超過現在要等的時間 */
export function convertCrafts(save) {
  for (const c of Object.values(save.crafts)) {
    if (c.left == null) continue;
    c.sec = Math.min(c.left * 10, RECIPE[c.id].minutes ?? 0) * 60;
    delete c.left;
  }
}
