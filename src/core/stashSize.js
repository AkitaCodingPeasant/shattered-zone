import { STASH_LEVELS } from '../data/hideout.js';
import { payCost } from './costs.js';

/** 倉庫等級（data/hideout.js 的 STASH_LEVELS），存在 save.stashLevel，1 級起 */
export const stashRows = (save) => STASH_LEVELS[(save.stashLevel ?? 1) - 1].rows;
/** 下一級 { rows, cost }，滿級回傳 null */
export const nextStash = (save) => STASH_LEVELS[save.stashLevel ?? 1] ?? null;

/** 付費用升一級；滿級或付不起回傳 false */
export function upgradeStash(save, stash) {
  const next = nextStash(save);
  if (!next || !payCost(save, stash, next.cost)) return false;
  save.stashLevel = (save.stashLevel ?? 1) + 1;
  return true;
}
