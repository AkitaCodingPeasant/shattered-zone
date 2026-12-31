import { CHASE } from '../data/enemyAI.js';
import { GARRISON_POST as POST } from '../data/raidEvents.js';
import { fallBack } from './pursuit.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * 守點的隊伍（重兵駐守）。group.station 是守住的位置，盾兵與一般士兵共用這裡的判斷。
 * 範圍只防止守軍被引開：有人動手打他們、又看得到人的時候不受限制，免得被人站在範圍外白打。
 */

/** 這名對手剛打過隊上任何一個人 */
export function stationStruck(e, actor) {
  const { group } = e.station, now = e.raid.elapsed;
  return group.units.some((u) => now - ((u.memory?.firedAt ?? u.struckAt)?.get(actor) ?? -Infinity) < CHASE.recentHit);
}

/** 可不可以朝對手推進：對手動過手，或走進守點範圍。進出用不同距離，不會在邊緣來回切換 */
export function mayAdvance(e, actor) {
  if (stationStruck(e, actor)) return true;
  e.zoneOpen = flat(actor.pos, e.station.pos) < POST.range + (e.zoneOpen ? POST.slack : 0);
  return e.zoneOpen;
}

/** 離守點太遠就面向對手退回去。回傳 true = 正在退 */
export function keepStation(e, dt, look) {
  e.fallingBack = flat(e.pos, e.station.pos) > (e.fallingBack ? POST.back : POST.range);
  if (e.fallingBack) fallBack(e, dt, e.station.pos, look);
  return e.fallingBack;
}
