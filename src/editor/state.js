/**
 * 地圖編輯器的共用狀態、格子存取與復原系統。
 * 一次「編輯」（一筆畫、一次貼上、一次移動物件…）＝ beginEdit() → 改格子／物件 → commitEdit()，
 * 復原時整批還原。
 */
import { FOOTPRINTS, moveDoor } from '../data/footprints.js';
import { CONTAINERS } from '../data/containers.js';
import { moveSite } from '../data/bossSites.js';

export const OBJECT_KEYS = ['DISTRICTS', 'PLAYER_SPAWNS', 'EXTRACTS', 'CRATES', 'ENEMY_SPAWNS', 'BOSS_SPAWNS', 'PROPS', 'DOORS', 'ITEM_SPOTS'];
export const CRATE_KINDS = Object.keys(CONTAINERS);
export const PROP_KINDS = Object.keys(FOOTPRINTS).filter((k) => !CRATE_KINDS.includes(k));

export const S = {
  id: '', info: null, maps: [],
  W: 0, H: 0,
  L: null, Hm: null,            // 二維陣列：配置圖每格一個字元，高度圖每格是 terrain.js 的高度格
  O: null,                      // 物件 { DISTRICTS, PLAYER_SPAWNS, EXTRACTS, CRATES, ENEMY_SPAWNS, BOSS_SPAWNS, PROPS, DOORS, ITEM_SPOTS }
  surfaces: { platforms: [], floorLinks: [] },
  surfaceSource: '',
  surfaceSel: null,             // { id, rectIndex }
  objectsHeader: '',            // objects.js 開頭的說明註解（存檔時保留）
  mode: 'layout',               // layout | height | objects | surfaces
  brush: { layout: ':', height: '04', objects: 'tree' },
  level: 4,                     // 高度筆刷最近選的層數（選了階梯或操作筆刷時仍記得）
  tool: 'brush',                // brush | line | rect | hollow | fill | select | pick
  size: 1,
  zoom: 4, ox: 0, oy: 0,        // 每格像素、畫面左上角對應的世界座標（格）
  undo: [], redo: [],
  edit: null,                   // 進行中的編輯
  hover: null,
  sel: null,                    // 選取範圍 { x0, y0, x1, y1 }（含端點，已排序）
  clip: null,                   // 剪貼簿
  floating: null,               // 正在擺放的剪貼簿／印章
  objSel: [],                   // 選取的物件 [{ k: 'PROPS', o: 物件本身 }]
  analysis: null,               // 檢查結果（地形、錯誤、走得到的格子、分區…）
  dirty: false, gridDirty: false, objDirty: false, surfaceDirty: false, revision: 0,
  onChange: () => {},           // 內容改變後（檢查、更新小地圖）
};

export const inb = (x, y) => x >= 0 && y >= 0 && x < S.W && y < S.H;
export const gridOf = (layer) => (layer === 'layout' ? S.L : S.Hm);
/** 配置圖 → 文字（高度圖用 terrain.js 的 heightText） */
export const textOf = (grid) => grid.map((r) => r.join('')).join('\n') + '\n';
export const cloneObjs = (o) => JSON.parse(JSON.stringify(o));

// ---------- 編輯與復原 ----------
export function beginEdit() {
  if (!S.edit) S.edit = { cells: new Map(), objs: null, surfaces: null, grid: null };
  return S.edit;
}
/** 改一格（layer：layout | height）。要在 beginEdit() 之後 */
export function setCell(x, y, layer, ch) {
  if (!inb(x, y) || ch == null) return;
  const grid = gridOf(layer);
  if (grid[y][x] === ch) return;
  const i = y * S.W + x;
  if (!S.edit.grid && !S.edit.cells.has(i)) S.edit.cells.set(i, [S.L[y][x], S.Hm[y][x]]);
  grid[y][x] = ch;
}
/** 這格在這次編輯開始前的值 */
export function original(x, y, layer) {
  const c = S.edit && S.edit.cells.get(y * S.W + x);
  return c ? c[layer === 'layout' ? 0 : 1] : gridOf(layer)[y][x];
}
/** 要改物件之前呼叫（記下改之前的樣子） */
export function touchObjects() {
  beginEdit();
  if (!S.edit.objs && !S.edit.grid) S.edit.objs = cloneObjs(S.O);
}
export function touchSurfaces() {
  beginEdit();
  if (!S.edit.surfaces && !S.edit.grid) S.edit.surfaces = cloneObjs(S.surfaces);
}
/** 要整張圖一起改（改尺寸）之前呼叫 */
export function touchGrid() {
  beginEdit();
  if (!S.edit.grid) S.edit.grid = snapshot();
}
const snapshot = () => ({
  W: S.W, H: S.H, L: S.L.map((r) => r.slice()), Hm: S.Hm.map((r) => r.slice()),
  O: cloneObjs(S.O), surfaces: cloneObjs(S.surfaces),
});

export function cancelEdit() {
  if (!S.edit) return;
  const e = S.edit;
  S.edit = null;
  restore(e);
}
export function commitEdit() {
  const e = S.edit;
  S.edit = null;
  if (!e) return false;
  const entry = {};
  if (e.grid) { entry.before = { grid: e.grid }; entry.after = { grid: snapshot() }; }
  else {
    if (e.objs && JSON.stringify(e.objs) === JSON.stringify(S.O)) e.objs = null;
    if (e.surfaces && JSON.stringify(e.surfaces) === JSON.stringify(S.surfaces)) e.surfaces = null;
    if (!e.cells.size && !e.objs && !e.surfaces) return false;
    const after = new Map();
    for (const i of e.cells.keys()) after.set(i, [S.L[(i / S.W) | 0][i % S.W], S.Hm[(i / S.W) | 0][i % S.W]]);
    entry.before = { cells: e.cells, objs: e.objs, surfaces: e.surfaces };
    entry.after = { cells: after, objs: e.objs ? cloneObjs(S.O) : null, surfaces: e.surfaces ? cloneObjs(S.surfaces) : null };
  }
  S.undo.push(entry);
  if (S.undo.length > 300) S.undo.shift();
  S.redo = [];
  markDirty(entry);
  S.onChange();
  return true;
}
function markDirty({ before, after }) {
  S.revision++;
  S.dirty = true;
  if (before.cells?.size || before.grid) S.gridDirty = true;
  if (before.objs || before.grid) S.objDirty = true;
  if (before.surfaces || (before.grid && JSON.stringify(before.grid.surfaces) !== JSON.stringify(after.grid.surfaces))) {
    S.surfaceDirty = true;
  }
}
function restore(state) {
  if (state.grid) {
    const g = state.grid;
    S.W = g.W; S.H = g.H;
    S.L = g.L.map((r) => r.slice()); S.Hm = g.Hm.map((r) => r.slice()); S.O = cloneObjs(g.O);
    S.surfaces = cloneObjs(g.surfaces);
  } else {
    for (const [i, [l, h]] of state.cells) { S.L[(i / S.W) | 0][i % S.W] = l; S.Hm[(i / S.W) | 0][i % S.W] = h; }
    if (state.objs) S.O = cloneObjs(state.objs);
    if (state.surfaces) S.surfaces = cloneObjs(state.surfaces);
  }
  if (state.objs || state.grid) S.objSel = [];
}
export function undo() {
  const s = S.undo.pop();
  if (!s) return;
  restore(s.before); S.redo.push(s); markDirty(s); S.onChange();
}
export function redo() {
  const s = S.redo.pop();
  if (!s) return;
  restore(s.after); S.undo.push(s); markDirty(s); S.onChange();
}

// ---------- 物件檔 objects.js ----------
/** 讀 objects.js 的文字（用 Blob 匯入，不進 Vite 的模組圖，存檔時編輯器不會被重新整理） */
async function readMapModule(text) {
  const url = URL.createObjectURL(new Blob([text || ''], { type: 'text/javascript' }));
  try {
    return await import(/* @vite-ignore */ url);
  } finally {
    URL.revokeObjectURL(url);
  }
}
export async function parseObjects(text) {
  const m = await readMapModule(text);
  const o = {};
  for (const k of OBJECT_KEYS) o[k] = cloneObjs(m[k] || []);
  const header = (text.match(/^(\s*\/\/.*\n)+/) || [''])[0].trim();
  return { objs: o, header };
}
export async function parseSurfaces(text) {
  const m = await readMapModule(text);
  return cloneObjs({ platforms: m.PLATFORMS || [], floorLinks: m.FLOOR_LINKS || [] });
}
/** 物件轉回 objects.js 的文字（格式跟產生器輸出的一樣） */
export function serializeObjects(o, header, mapName) {
  const js = (v) => JSON.stringify(v);
  const chunk = (arr, n) => (arr.length ? '\n' + Array.from({ length: Math.ceil(arr.length / n) }, (_, k) => '  ' + arr.slice(k * n, k * n + n).map(js).join(', ') + ',').join('\n') + '\n' : '');
  const lines = (arr) => (arr.length ? '\n' + arr.map((v) => `  ${js(v)},`).join('\n') + '\n' : '');
  return `${header || `// ${mapName}的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。`}
export const DISTRICTS = [${lines(o.DISTRICTS)}];

export const PLAYER_SPAWNS = ${js(o.PLAYER_SPAWNS)};

export const EXTRACTS = [${lines(o.EXTRACTS)}];

// [x, y, 種類, { keys: [鑰匙 id] }?]：第四項是鎖，見 src/data/keys.js
export const CRATES = [${chunk(o.CRATES, 8)}];

// [x, y, 'post'|'guard'?]：有填就優先生成；guard 另外帶一名衛兵隊長
export const ENEMY_SPAWNS = [${chunk(o.ENEMY_SPAWNS, 10)}];

// Boss 點：chance 是生成機率（%），同一位 Boss 加總不超過 100；欄位說明見 src/data/bossSites.js
export const BOSS_SPAWNS = [${lines(o.BOSS_SPAWNS)}];

// [種類, x, y, 轉向（×90°）]
export const PROPS = [${chunk(o.PROPS, 6)}];

// 上鎖的門與單向門：欄位說明見 src/data/keys.js
export const DOORS = [${lines(o.DOORS)}];

// 直接擺在地上或桌上的物品：欄位說明見 src/data/groundLoot.js
export const ITEM_SPOTS = [${lines(o.ITEM_SPOTS)}];
`;
}

// ---------- 物件位置 ----------
/** 物件佔地範圍大小（寬、高），轉向後的 */
export function footprintSize(kind, turn = 0) {
  const rows = FOOTPRINTS[kind] || ['#'];
  return turn % 2 ? [rows.length, rows[0].length] : [rows[0].length, rows.length];
}
/** 各種物件的位置讀寫（點位、道具、箱子、撤離點、分區格式都不一樣） */
export const OBJ = {
  PROPS: { get: (o) => [o[1], o[2]], set: (o, x, y) => { o[1] = x; o[2] = y; }, size: (o) => footprintSize(o[0], o[3] || 0) },
  CRATES: { get: (o) => [o[0], o[1]], set: (o, x, y) => { o[0] = x; o[1] = y; }, size: (o) => footprintSize(o[2]) },
  ENEMY_SPAWNS: { get: (o) => [o[0], o[1]], set: (o, x, y) => { o[0] = x; o[1] = y; }, size: () => [1, 1] },
  BOSS_SPAWNS: { get: (o) => [o.x, o.y], set: moveSite, size: () => [1, 1] },
  PLAYER_SPAWNS: { get: (o) => [o[0], o[1]], set: (o, x, y) => { o[0] = x; o[1] = y; }, size: () => [1, 1] },
  EXTRACTS: { get: (o) => [o.x, o.y], set: (o, x, y) => { o.x = x; o.y = y; }, size: () => [1, 1] },
  DOORS: { get: (o) => [o.x, o.y], set: moveDoor, size: (o) => [o.w, o.h] },
  ITEM_SPOTS: { get: (o) => [o.x, o.y], set: (o, x, y) => { o.x = x; o.y = y; }, size: () => [1, 1] },
  DISTRICTS: { get: (o) => [o.x, o.y], set: (o, x, y) => { o.x = x; o.y = y; }, size: () => [1, 1] },
};
