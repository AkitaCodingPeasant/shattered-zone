import { SUN_NAME } from '../data/playerName.js';
import { makeItem } from '../data/items.js';
import { armoryItems } from './armory.js';
import { sendMail } from './mail.js';

const SWORD = 'sun_sword';

/** 名字取成 SUN_NAME：聖劍．豔陽寄到信箱。已經有一把（倉庫、身上、軍械廳、信箱）就不再給，弄丟了可以重新取名再領 */
export function giveSunSword(save) {
  if (save.name !== SUN_NAME) return false;
  const lo = save.loadout;
  const has = (list) => !!list?.some((it) => it && (it.id === SWORD || has(it.contents)));
  if (has([...save.stash, ...lo.weapons, ...(lo.pockets || []), lo.backpack, lo.vault, ...armoryItems(save)]) || (save.mail || []).some((m) => has(m.items))) return false;
  sendMail(save, { title: '給埃喀齊塔', text: '這把劍等的就是這個名字。帶在身上，太陽就不會下山。', items: [makeItem(SWORD)] });
  return true;
}
