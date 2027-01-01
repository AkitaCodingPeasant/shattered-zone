import { WORKSHOP } from '../data/hideout.js';
import { payCost } from './costs.js';

/** 藏身處的工作室（data/hideout.js 的 WORKSHOP）。存在 save.workshop = { 設施 id: 0～3 級 } */
export const freshWorkshop = () => ({ herbs: 0, workbench: 0 });

/** 下一級的費用 { money, items }，滿級回傳 null */
export const workshopCost = (save, id) => WORKSHOP[id].costs[save.workshop[id]] ?? null;

/** 付費用升一級，材料從倉庫 stash 扣；滿級或付不起回傳 false */
export function upgradeWorkshop(save, id, stash) {
  const cost = workshopCost(save, id);
  if (!cost || !payCost(save, stash, cost)) return false;
  save.workshop[id]++;
  return true;
}

/** 藏身處裡外觀跟著等級變的房間（data/hideout.js 的 ROOMS）目前各是幾級 */
export const roomLevels = (save) => ({ stash: save.stashLevel, ...save.workshop });
