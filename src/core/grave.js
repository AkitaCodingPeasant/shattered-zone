import { mapInfo } from '../data/maps/index.js';
import { deepClone } from './util.js';

/**
 * 墓碑：陣亡時留在原地，裝著當時身上的東西（貼身鐵匣除外），只在下一局、同一張地圖出現。
 * 下一局結束時不管有沒有拿、去了哪張地圖都會換掉。存在 save.grave：
 *   { map, pos [x, y, z 公尺], weapons, runes, armor, pockets, backpack }
 * 戰局中的擺放與內容在 raid.js 的 placeGrave()，投保的部分在 insurance.js 的 settleGrave()。
 */

/** res 是戰局結果。通行證一類會自己回倉庫的要先拿走（passes.js 的 recoverKept） */
export function makeGrave(res) {
  const grave = deepClone({ ...res.spot, weapons: res.weapons, runes: res.runes, armor: res.armor, pockets: res.pockets, backpack: res.backpack });
  for (const it of [...grave.pockets, ...(grave.backpack?.contents ?? [])]) delete it.hot; // 拿回來時快捷鍵可能已經給了別的東西
  return grave;
}

/** 墓碑裡最外層的東西 */
export const graveItems = (grave) => (grave ? [...grave.weapons, ...grave.runes, ...grave.armor, ...grave.pockets, grave.backpack].filter(Boolean) : []);

/** 去 mapId 這一局時，墓碑裡有幾件 id（任務道具還在墓碑裡就不再擺一份） */
export function graveCount(grave, mapId, id) {
  if (grave?.map !== mapId) return 0;
  const count = (list) => list.reduce((s, it) => s + (it.id === id ? it.qty : 0) + count(it.contents ?? []), 0);
  return count(graveItems(grave));
}

/** 墓碑所在地圖的名稱，沒有墓碑是 null */
export const gravePlace = (save) => (save.grave ? mapInfo(save.grave.map).name : null);
