import { ITEMS, packOf } from '../data/items.js';
import { armorFits } from '../data/armor.js';
import { ARMORY } from '../data/hideout.js';
import { Grid } from './grid.js';

/**
 * 藏身處的軍械廳（data/hideout.js 的 ARMORY）。存在 save.armory：
 *   level { dolls, rack } 0～3 級；dolls [{ armor: [胸甲, 頭盔], backpack }] 每個假人身上的裝備；rack 武器架上的武器（帶 x、y、r）
 */
export const freshArmory = () => ({ level: { dolls: 0, rack: 0 }, dolls: [], rack: [] });

/** 下一級的價錢，滿級回傳 null */
export const upgradeCost = (save, id) => ARMORY[id].costs[save.armory.level[id]] ?? null;

/** 付錢升一級；滿級或錢不夠回傳 false */
export function upgradeArmory(save, id) {
  const cost = upgradeCost(save, id);
  if (cost == null || save.money < cost) return false;
  save.money -= cost;
  save.armory.level[id]++;
  if (id === 'dolls') save.armory.dolls.push({ armor: [null, null], backpack: null });
  return true;
}

/** 武器架的格子（直接操作存檔），還沒擴建回傳 null */
export function rackGrid({ armory }) {
  const size = ARMORY.rack.sizes[armory.level.rack - 1];
  return size ? new Grid(...size, armory.rack, { cats: ['weapon'] }) : null;
}

/** 假人的三個欄位：0 胸甲、1 頭盔、2 背包（介面見 core/slots.js）；沒有這個假人回傳 null */
export const DOLL_PACK = 2;
export function dollList({ armory }, n) {
  const doll = armory.dolls[n];
  return doll ? {
    get: (i) => (i === DOLL_PACK ? doll.backpack : doll.armor[i]) || null,
    set: (i, it) => { if (i === DOLL_PACK) doll.backpack = it; else doll.armor[i] = it; },
    accepts: (it, i) => (i === DOLL_PACK ? !!packOf(it) : !!ITEMS[it.id].armor && armorFits(it.id, i)),
  } : null;
}

/** 假人和身上的胸甲、頭盔、背包整套對調 */
export function swapDoll({ armory, loadout }, n) {
  const doll = armory.dolls[n];
  if (!doll) return;
  [doll.armor, loadout.armor] = [loadout.armor, doll.armor];
  [doll.backpack, loadout.backpack] = [loadout.backpack ?? null, doll.backpack];
}

/** 展示中的所有物品（不含背包裡面的） */
export const armoryItems = ({ armory }) => (armory ? [...armory.rack, ...armory.dolls.flatMap((d) => [...d.armor, d.backpack])].filter(Boolean) : []);
