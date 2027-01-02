/**
 * 地圖：每張地圖在 maps/<id>/（清單在 maps/index.js）。
 * 地形來自 layout.txt（配置）與 height.txt（高度），格式說明見 terrain.js。物件在 objects.js，選用的樓板與接點在 surfaces.js。
 * 座標 (x, y) 的 y 對應世界 Z。每格 1 公尺，北方為地圖上方。
 */
import { parseTerrain, updatePassability, TERRAIN } from './terrain.js';
import { placeObjects, placeDoors, placeSpots } from './footprints.js';
import { mapInfo, DEFAULT_MAP } from './maps/index.js';
import { HIDEOUT_MAP, ROOMS } from './hideout.js';

export { TERRAIN };
export { FOOTPRINTS, footprintCells, placeObjects, placeDoors } from './footprints.js';
export { MAPS, DEPLOY_MAPS, mapInfo, DEFAULT_MAP } from './maps/index.js';

const LAYOUTS = import.meta.glob('./maps/*/layout.txt', { query: '?raw', import: 'default', eager: true });
const HEIGHTS = import.meta.glob('./maps/*/height.txt', { query: '?raw', import: 'default', eager: true });
const OBJECTS = import.meta.glob('./maps/*/objects.js', { eager: true });
const SURFACES = import.meta.glob('./maps/*/surfaces.js', { eager: true });

// 預覽器可直接接收新版地圖。戰局沿用原本的重新載入流程，編輯器不受影響。
if (import.meta.hot) import.meta.hot.accept((data) => {
  if (!data || window.dispatchEvent(new CustomEvent('map-data-update', { detail: data, cancelable: true }))) location.reload();
});

/** 地圖的物件（DISTRICTS、PLAYER_SPAWNS、EXTRACTS、CRATES、ENEMY_SPAWNS、BOSS_SPAWNS、PROPS、DOORS、ITEM_SPOTS） */
export function mapObjects(id) {
  const o = OBJECTS[`./maps/${id}/objects.js`] || {};
  const s = SURFACES[`./maps/${id}/surfaces.js`] || {};
  return {
    DISTRICTS: o.DISTRICTS || [], PLAYER_SPAWNS: o.PLAYER_SPAWNS || [], EXTRACTS: o.EXTRACTS || [],
    CRATES: o.CRATES || [], ENEMY_SPAWNS: o.ENEMY_SPAWNS || [], BOSS_SPAWNS: o.BOSS_SPAWNS || [], PROPS: o.PROPS || [],
    PLATFORMS: s.PLATFORMS || [], FLOOR_LINKS: s.FLOOR_LINKS || [], TEST_SENTRIES: o.TEST_SENTRIES || [],
    DOORS: o.DOORS || [], ITEM_SPOTS: o.ITEM_SPOTS || [],
  };
}

let parsed = null; // 最近一次解析的地形 { layoutText, heightText, shape }，同一張地圖再玩一場不必重新解析

/** 解析地形，回傳一份可以改動的副本。shape：剛解析好、不會再改的原稿，山與深淵的形狀用它當快取的鍵 */
function terrainOf(layoutText, heightText) {
  if (parsed?.layoutText !== layoutText || parsed.heightText !== heightText) {
    parsed = { layoutText, heightText, shape: parseTerrain(layoutText, heightText) };
  }
  const { shape } = parsed, copy = { ...shape, shape };
  for (const [key, value] of Object.entries(shape)) if (Array.isArray(value) || ArrayBuffer.isView(value)) copy[key] = value.slice();
  return copy;
}

/** 用文字與物件組出地圖（遊戲、預覽器共用） */
export function assembleMap(layoutText, heightText, objs, info = {}) {
  const t = terrainOf(layoutText, heightText);
  const { props, crates } = placeObjects(t, objs.PROPS, objs.CRATES);
  const doors = placeDoors(t, objs.DOORS || []);
  const itemSpots = placeSpots(t, objs.ITEM_SPOTS || [], props);
  updatePassability(t); // 道具、箱子與關著的門占了格子
  return {
    ...t, crates, props, doors, itemSpots, districts: objs.DISTRICTS,
    playerSpawns: objs.PLAYER_SPAWNS, extracts: objs.EXTRACTS, enemySpawns: objs.ENEMY_SPAWNS,
    platforms: objs.PLATFORMS, floorLinks: objs.FLOOR_LINKS, testSentries: objs.TEST_SENTRIES,
    outside: info.outside || 'none',
  };
}

/** 地圖的原始文字（打包進遊戲的版本）{ layout, height } */
export function mapTexts(id) {
  return { layout: LAYOUTS[`./maps/${id}/layout.txt`], height: HEIGHTS[`./maps/${id}/height.txt`] };
}

/** 藏身處的倉庫與工作室：換成目前等級的地板與家具。沒給等級的用最低一級 */
function furnishHideout(layout, objs, levels) {
  const rows = layout.replaceAll('\r', '').split('\n'), PROPS = [...objs.PROPS];
  for (const [id, room] of Object.entries(ROOMS)) {
    const { floor, props } = room.levels[(levels[id] ?? room.from) - room.from];
    for (const [x, y, w, h] of room.area) {
      for (let r = y; r < y + h; r++) rows[r] = rows[r].slice(0, x) + floor.repeat(w) + rows[r].slice(x + w);
    }
    PROPS.push(...props);
  }
  return [rows.join('\n'), { ...objs, PROPS }];
}

/** rooms：藏身處各房間的等級 { 房間 id: 等級 }（core/workshop.js 的 roomLevels），其他地圖用不到 */
export function buildMap(id = DEFAULT_MAP, { rooms = {} } = {}) {
  const info = mapInfo(id), height = HEIGHTS[`./maps/${info.id}/height.txt`];
  let layout = LAYOUTS[`./maps/${info.id}/layout.txt`], objs = mapObjects(info.id);
  if (info.id === HIDEOUT_MAP) [layout, objs] = furnishHideout(layout, objs, rooms);
  const map = assembleMap(layout, height, objs, info);
  if (map.errors.length) console.warn(`地圖 ${info.id} 錯誤：\n` + map.errors.join('\n'));
  return map;
}
