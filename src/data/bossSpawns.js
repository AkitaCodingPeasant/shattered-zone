/**
 * 所有 Boss 的地點，供戰局、Boss 模擬與傭兵任務使用。能戰鬥的 Boss 點放在各地圖的 objects.js（格式見 bossSites.js），
 * 這裡彙整成 { Boss 代號: [{ map, boss: [x, y], name, chance, … }] }。
 * 只展示模型的角色寫在這個檔案（appearanceOnly）。
 */
import { MAPS, mapObjects } from './map.js';
import { PLACEABLE_BOSSES } from './bossSites.js';

// displayMembers 列出同場展示的角色，cell 是各自的展示格座標。
export const ELEMENT_TRIO = {
  rain: { name: '焰舞 雷恩', color: '#ffad80', cell: [174, 182] },
  light: { name: '天雷 萊特', color: '#ffe593', cell: [176, 182] },
  roland: { name: '冰霜 羅蘭', color: '#93deff', cell: [178, 182] },
};

const DISPLAY_SPAWNS = [{
  name: '西區住宅東南綠地', map: 'harbor', simulationOnly: true, appearanceOnly: true,
  boss: [176, 182], player: [176, 186], enemies: [],
}];

const MAP_SITES = MAPS.flatMap(({ id: map }) => mapObjects(map).BOSS_SPAWNS.map(({ boss: id, x, y, ...site }) =>
  ({ id, site: { enemies: [], ...site, map, boss: [x, y] } })));

/** 一位 Boss 的所有地點，正式地點排在模擬地點前面 */
const sitesOf = (boss) => MAP_SITES.filter(({ id }) => id === boss).map(({ site }) => site)
  .sort((a, b) => !!a.simulationOnly - !!b.simulationOnly);

export const BOSS_SPAWNS = {
  ...Object.fromEntries(PLACEABLE_BOSSES.map((id) => [id, sitesOf(id)]).filter(([, sites]) => sites.length)),
  warden: DISPLAY_SPAWNS,
  elementTrio: [{
    ...DISPLAY_SPAWNS[0],
    displayName: Object.values(ELEMENT_TRIO).map(({ name }) => name).join('、'),
    displayMembers: ELEMENT_TRIO,
  }],
};
