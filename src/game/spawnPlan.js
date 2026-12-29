import { CELL } from '../config.js';
import { randInt, shuffle } from '../core/util.js';
import { FACTIONS, FACTION_IDS } from './factions.js';

const GROUP_SIZE = [2, 4];   // 每群人數
const GROUP_GAP = 10;        // 同一局兩群的生成點盡量離這麼遠（公尺）
/** 地圖沒寫 factions 時的陣營比例 */
const DEFAULT_ROSTER = Object.fromEntries(FACTION_IDS.filter((id) => FACTIONS[id].weight > 0).map((id) => [id, FACTIONS[id].weight]));

const inside = ([ax, ay, w, h], [x, y]) => x >= ax && x < ax + w && y >= ay && y < ay + h;

function pickFaction(weights) {
  const list = Object.entries(weights);
  let r = Math.random() * list.reduce((sum, [, w]) => sum + w, 0);
  return (list.find(([, w]) => (r -= w) < 0) ?? list[0])[0];
}

/** 依序挑 n 個生成點並從 points 移除：指定兵種的點優先，盡量不挨著已經用掉的點 */
function takePoints(points, n, used) {
  const taken = [];
  const far = (p) => used.every((u) => Math.hypot(u[0] - p[0], u[1] - p[1]) * CELL >= GROUP_GAP);
  while (taken.length < n && points.length) {
    const open = points.filter(far), from = open.length ? open : points;
    const point = from.find((p) => p[2]) ?? from[0];
    points.splice(points.indexOf(point), 1);
    used.push(point);
    taken.push(point);
  }
  return taken;
}

/**
 * 決定這局每群敵人的位置、陣營與人數，回傳 [{ x, y, faction, size, captain }]。設定的寫法見 maps/index.js。
 *  1. 有寫 groups 的據點先放：每個據點這局只屬於一個陣營，固定陣營的據點排在前面
 *  2. 剩下的人數放在據點以外的點，陣營照地圖比例（沒寫 groups 的範圍用自己的陣營）
 * Boss 駐地裡的敵人一律是 Boss 的同伴，才不會在玩家抵達前自己打起來。
 * @param points 這局可用的生成點 [x, y, 'guard' | 'post' | undefined]
 */
export function planGroups(points, { enemyCount, factions = DEFAULT_ROSTER, garrisons = [] }, bossGarrisons = []) {
  const left = shuffle(points), used = [], groups = [];
  const bossAt = (p) => bossGarrisons.find((g) => inside(g.area, p))?.faction;
  let people = 0;
  const add = (point, faction) => {
    const size = Math.min(enemyCount - people, randInt(...GROUP_SIZE));
    if (size <= 0) return;
    people += size;
    groups.push({ x: point[0], y: point[1], faction: bossAt(point) ?? faction, size, captain: point[2] === 'guard' });
  };

  // 範圍重疊時，點屬於排在前面的據點
  const zoneOf = (p) => garrisons.find((g) => inside(g.area, p));
  const sites = garrisons.filter((g) => g.groups).map((site) => ({ site, points: left.filter((p) => zoneOf(p) === site) }));
  const roam = left.filter((p) => !zoneOf(p)?.groups);
  for (const { site, points: own } of [...sites.filter((s) => s.site.faction), ...shuffle(sites.filter((s) => !s.site.faction))]) {
    const faction = site.faction ?? pickFaction(site.factions);
    for (const p of takePoints(own, randInt(...site.groups), used)) add(p, faction);
  }
  while (people < enemyCount && roam.length) {
    const [p] = takePoints(roam, 1, used), zone = zoneOf(p);
    add(p, zone?.faction ?? pickFaction(zone?.factions ?? factions));
  }
  return groups;
}
