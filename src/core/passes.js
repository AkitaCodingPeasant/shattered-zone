import { ITEMS } from '../data/items.js';
import { armoryItems } from './armory.js';
import { stashOrMail } from './save.js';

/**
 * 通行證一類的特殊道具（items.js 的 keepOnDeath、pass）：陣亡時回到倉庫，抵達目的地時收回。
 * 帶在身上時據點守軍不攻擊玩家的判斷在 game/truce.js。
 */

/** 送回倉庫的東西放不下時，附在這封信裡 */
export const RETURN_LETTER = { title: '送回來的東西', text: '倉庫滿了，先放在這裡。' };

/** 從清單和裡面的容器拿走符合的物品，回傳拿走的 */
export function pull(list, match) {
  const out = [];
  for (let i = (list?.length ?? 0) - 1; i >= 0; i--) {
    const it = list[i];
    if (!it) continue;
    if (match(ITEMS[it.id])) out.push(...list.splice(i, 1));
    else out.push(...pull(it.contents, match));
  }
  return out;
}

/** 陣亡：res 裡會遺失的 keepOnDeath 道具送回倉庫，倉庫滿了改寄到信箱（貼身鐵匣裡的本來就會留著），回傳送回的物品 */
export function recoverKept(save, res) {
  const kept = [res.pockets, res.backpack?.contents].flatMap((list) => pull(list, (d) => d.keepOnDeath));
  stashOrMail(save, kept, RETURN_LETTER);
  return kept;
}

/** 抵達 mapId：收回只用到那裡為止的通行證，不管放在哪裡 */
export function returnPasses(save, mapId) {
  const lo = save.loadout;
  const match = (d) => d.pass?.to === mapId;
  return [save.stash, lo.pockets, lo.backpack?.contents, lo.vault?.contents, ...armoryItems(save).map((it) => it.contents), ...(save.mail || []).map((m) => m.items)]
    .flatMap((list) => pull(list, match));
}
