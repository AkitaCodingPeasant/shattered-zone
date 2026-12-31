import { ITEMS, makeItem } from '../data/items.js';
import { AID, AID_MONEY, AID_TIMES, FLOOR } from '../data/aid.js';
import { armoryItems } from './armory.js';
import { sendMail } from './mail.js';

/** 清單裡（含背包與容器裡面）有沒有遠程武器 */
const hasRanged = (list) => (list ?? []).some((it) => it && ((ITEMS[it.id].weapon && ITEMS[it.id].weapon.kind !== 'melee') || hasRanged(it.contents)));

/** 倉庫、身上、軍械廳、託運與信箱都沒有遠程武器，錢也不夠買。還在找的投保裝備不算 */
export function needsAid(save) {
  const lo = save.loadout;
  return save.money < AID_MONEY && ![save.stash, lo.weapons, lo.pockets, [lo.backpack, lo.vault], save.shipment, armoryItems(save),
    ...(save.mail ?? []).map((m) => m.items)].some(hasRanged);
}

/** 陣亡結算後呼叫（身上的東西要先清掉）：需要的話寄出支援，回傳有沒有寄。用過幾次存在 save.aid */
export function sendAid(save) {
  if (!needsAid(save)) return false;
  const used = save.aid ?? 0, full = used < AID_TIMES;
  const { title, text, items } = full ? AID : FLOOR;
  if (full) save.aid = used + 1;
  sendMail(save, {
    from: 'otto', title, text: text.replace('{剩餘}', AID_TIMES - used - 1),
    items: items.map(([id, n]) => Object.assign(makeItem(id, n), { aid: true })),
  });
  return true;
}
