/** 指令工具的修改動作。每個動作是一個 JSON 物件，欄位說明見 docs/maps.md「指令工具」。 */
import { S, OBJ, OBJECT_KEYS, PROP_KINDS, CRATE_KINDS, beginEdit, setCell, cloneObjs } from '../../src/editor/state.js';
import { rectCells, thickLine, applyBrush, copyRegion, transformClip, pasteClip, objectsIn, CLIP_KEYS } from '../../src/editor/tools.js';
import { FLOOR_CHARS, WALL_CHARS, STAIR_DIRS, levelCell, readHeightSetting } from '../../src/data/terrain.js';
import { SURFACE_EDGES } from '../../src/data/surfaces.js';
import { PLACEABLE_BOSSES, chanceTotal } from '../../src/data/bossSites.js';
import { DOOR_STYLES, lockError } from '../../src/data/keys.js';
import { spotError } from '../../src/data/groundLoot.js';
import { resolveArea } from './store.mjs';

const TYPES = { prop: 'PROPS', crate: 'CRATES', enemy: 'ENEMY_SPAWNS', boss: 'BOSS_SPAWNS', spawn: 'PLAYER_SPAWNS', extract: 'EXTRACTS', district: 'DISTRICTS', door: 'DOORS', spot: 'ITEM_SPOTS' };
const STAIRS = { north: '^', south: 'v', west: '<', east: '>' };

const area = (a) => { if (a == null) throw new Error('缺少 area'); return resolveArea(a, 0); };
const box = ([x, y, w, h]) => ({ x0: x, y0: y, x1: x + w - 1, y1: y + h - 1 });
const point = (p) => { if (!Array.isArray(p) || p.length !== 2) throw new Error(`座標要寫成 [x, y]：${JSON.stringify(p)}`); return area(p).slice(0, 2); };
const layoutChar = (c) => { if (!FLOOR_CHARS[c] && !WALL_CHARS[c]) throw new Error(`不認得的配置字元 '${c}'`); return c; };
const heightCell = (c) => (c in STAIR_DIRS || c === '/' ? c : levelCell(readHeightSetting(c)));
const put = (cells, layout, height) => {
  if (layout == null && height == null) throw new Error('layout 和 height 至少要給一個');
  const l = layout == null ? null : layoutChar(layout), h = height == null ? null : heightCell(height);
  for (const [x, y] of cells) { setCell(x, y, 'layout', l); setCell(x, y, 'height', h); }
};
const heightOp = (name, cells) => { S.mode = 'height'; S.brush.height = name; applyBrush(cells, { done: new Set() }); };
const inside = ([x, y, w, h], [a, b, c, d]) => x >= a && y >= b && x + w <= a + c && y + h <= b + d;
const overlap = ([x, y, w, h], [a, b, c, d]) => x < a + c && x + w > a && y < b + d && y + h > b;
const findDistrict = (name) => { const d = S.O.DISTRICTS.find((o) => o.name === name); if (!d) throw new Error(`沒有地名「${name}」`); return d; };
const typeKey = (t) => { if (!TYPES[t]) throw new Error(`type 要是 ${Object.keys(TYPES).join('、')}`); return TYPES[t]; };

/** 牆上的開口：{ side, at（從西／北端數起第幾格）, width } → 格子 */
function opening([x, y, w, h], { side, at, width = 1 }) {
  const across = side === 'north' || side === 'south', len = across ? w : h;
  if (!SURFACE_EDGES.includes(side)) throw new Error('開口的 side 要是 north、south、west、east');
  if (!Number.isInteger(at) || !Number.isInteger(width) || width < 1 || at < 1 || at + width > len - 1) throw new Error(`開口超出牆面：side=${side} at=${at} width=${width}（可用 1～${len - 2}）`);
  return Array.from({ length: width }, (_, k) => (across ? [x + at + k, side === 'north' ? y : y + h - 1] : [side === 'west' ? x : x + w - 1, y + at + k]));
}

function transfer(op, move, notes) {
  const src = area(op.from), [tx, ty] = point(op.to);
  const steps = [...Array(((op.rotate || 0) / 90 + 4) % 4).fill('rot'), ...(op.flip ? [{ h: 'fh', v: 'fv' }[op.flip]] : [])];
  if ((op.rotate || 0) % 90 || steps.includes(undefined)) throw new Error('rotate 要是 90 的倍數，flip 要是 h 或 v');
  let clip = copyRegion(box(src));
  const plats = S.surfaces.platforms.filter((p) => p.rects.some((r) => overlap(r, src)));
  const parts = S.O.DISTRICTS.flatMap((d) => (d.parts || []).filter((p) => inside(p.rect, src)));
  if (move) {
    if (op.fill == null || op.fillHeight == null) throw new Error('move 要給原地補上的 fill 和 fillHeight');
    for (const p of plats) {
      if (!p.rects.every((r) => inside(r, src))) throw new Error(`樓板「${p.id}」只有一部分在範圍內，請把範圍擴大或先處理樓板`);
      if (steps.length) throw new Error(`範圍裡有樓板「${p.id}」，不能旋轉或翻轉`);
    }
    for (const { k, o } of objectsIn(box(src), OBJECT_KEYS.filter((k) => !CLIP_KEYS.includes(k)))) {
      const c = cloneObjs(o), [x, y] = OBJ[k].get(c);
      OBJ[k].set(c, x - src[0], y - src[1]);
      clip.objs[k].push(c);
    }
  } else if (plats.length) notes.push(`樓板不會跟著複製：${plats.map((p) => p.id).join('、')}`);
  // 細部範圍跟著同樣的旋轉、翻轉
  let rects = parts.map((p) => [p.rect[0] - src[0], p.rect[1] - src[1], p.rect[2], p.rect[3]]);
  for (const s of steps) {
    const { w, h } = clip;
    rects = rects.map(([x, y, rw, rh]) => (s === 'rot' ? [h - y - rh, x, rh, rw] : s === 'fh' ? [w - x - rw, y, rw, rh] : [x, h - y - rh, rw, rh]));
    clip = transformClip(clip, s);
  }
  area([tx, ty, clip.w, clip.h]); // 目標要在地圖內
  if (move) {
    for (const { k, o } of objectsIn(box(src))) S.O[k].splice(S.O[k].indexOf(o), 1);
    put(rectCells(box(src)), op.fill, op.fillHeight);
    for (const p of plats) p.rects = p.rects.map(([x, y, w, h]) => [x + tx - src[0], y + ty - src[1], w, h]);
    parts.forEach((p, n) => { p.rect = [rects[n][0] + tx, rects[n][1] + ty, rects[n][2], rects[n][3]]; });
    for (const k of OBJECT_KEYS.filter((n) => !CLIP_KEYS.includes(n))) for (const o of clip.objs[k]) {
      const [x, y] = OBJ[k].get(o);
      OBJ[k].set(o, x + tx, y + ty);
      S.O[k].push(o);
    }
  }
  pasteClip(clip, tx, ty, { layout: true, height: true, objects: op.objects !== false || move, relative: !!op.relative });
}

const OPS = {
  /** 矩形；hollow＝只畫外框，thickness 是外框厚度 */
  rect(op) { S.size = op.thickness || 1; put(rectCells(box(area(op.area)), !!op.hollow), op.layout, op.height); },
  /** 折線（道路、牆）；width 是寬度 */
  line(op) {
    S.size = op.width || 1;
    const p = (op.points || []).map(point);
    if (p.length < 2) throw new Error('points 至少要兩個點');
    for (let k = 1; k < p.length; k++) put(thickLine(...p[k - 1], ...p[k]), op.layout, op.height);
  },
  /** 房屋：area 含外牆。doors、windows 是牆上的開口 */
  house(op) {
    const a = area(op.area), wall = op.wall || 'B', floor = op.floor || 'b';
    if (a[2] < 3 || a[3] < 3) throw new Error('房屋至少要 3×3');
    S.size = 1;
    put(rectCells(box(a)), floor, op.height);
    put(rectCells(box(a), true), wall);
    for (const d of op.doors || []) put(opening(a, d), floor);
    for (const d of op.windows || []) put(opening(a, d), 'w');
  },
  /** 階梯：dir 是往上的方向 */
  stairs(op) {
    if (!STAIRS[op.dir]) throw new Error('dir 要是 north、south、west、east（往上的方向）');
    put(rectCells(box(area(op.area))), op.layout, STAIRS[op.dir]);
  },
  /** 加高或降低 by 層 */
  raise(op) {
    if (!Number.isInteger(op.by) || !op.by) throw new Error('by 要是不為 0 的整數');
    S.size = 1;
    for (let k = 0; k < Math.abs(op.by); k++) heightOp(op.by > 0 ? '@up' : '@down', rectCells(box(area(op.area))));
  },
  /** 高差兩層以上的地方墊成一階一階 */
  terrace(op) { S.size = 1; heightOp('@terrace', rectCells(box(area(op.area)))); },
  /** 把範圍內的某個字元換成另一個 */
  replace(op) {
    const layer = op.layer || 'layout', height = layer === 'height';
    if (!height && layer !== 'layout') throw new Error('layer 要是 layout 或 height');
    const from = height ? heightCell(op.find) : layoutChar(op.find), to = height ? heightCell(op.with) : layoutChar(op.with);
    S.size = 1;
    for (const [x, y] of rectCells(box(area(op.area)))) if ((height ? S.Hm : S.L)[y][x] === from) setCell(x, y, layer, to);
  },
  /** 直接貼上文字（空白＝不改）。高度每格兩個字元，寫法同 height.txt，個位數可用空白補位 */
  paint(op) {
    const [x, y] = point(op.at);
    for (const [layer, rows, valid] of [['layout', op.layout, layoutChar], ['height', op.height, heightCell]]) (rows || []).forEach((r, j) => {
      if (layer === 'height' && r.length % 2) throw new Error(`高度每格要兩個字元，第 ${j + 1} 列有 ${r.length} 個字元`);
      const cells = layer === 'height' ? (r.match(/../g) || []).map((c) => (c[0] === c[1] && !/\d/.test(c) ? c[0] : c)) : [...r];
      area([x, y + j, Math.max(1, cells.length), 1]);
      cells.forEach((c, i) => { if (c !== ' ') setCell(x + i, y + j, layer, valid(c)); });
    });
  },
  copy(op, notes) { transfer(op, false, notes); },
  /** 整塊搬走，物件、撤離點、地名、樓板和細部範圍一起移動 */
  move(op, notes) { transfer(op, true, notes); },
  add(op) {
    const k = typeKey(op.type), [x, y] = point(op.at);
    if (k === 'PROPS' && !PROP_KINDS.includes(op.kind)) throw new Error(`道具 kind：${PROP_KINDS.join('、')}`);
    if (k === 'CRATES' && !CRATE_KINDS.includes(op.kind)) throw new Error(`箱子 kind：${CRATE_KINDS.join('、')}`);
    if (k === 'BOSS_SPAWNS' && !PLACEABLE_BOSSES.includes(op.kind)) throw new Error(`Boss kind：${PLACEABLE_BOSSES.join('、')}`);
    if (op.keys || k === 'DOORS') { const msg = lockError(op); if (msg) throw new Error(`keys ${msg}`); }
    if (k === 'DOORS' && !DOOR_STYLES[op.style || 'wood']) throw new Error(`門的 style：${Object.keys(DOOR_STYLES).join('、')}`);
    if (k === 'ITEM_SPOTS') { const msg = spotError(op); if (msg) throw new Error(`擺放點${msg}`); }
    if (['EXTRACTS', 'DISTRICTS', 'BOSS_SPAWNS', 'DOORS'].includes(k) && !op.name) throw new Error('要給 name');
    S.O[k].push({
      PROPS: () => [op.kind, x, y, op.turn || 0], CRATES: () => [x, y, op.kind, ...(op.keys ? [{ keys: op.keys }] : [])],
      DOORS: () => ({ name: op.name, ...(op.inside ? { inside: op.inside } : { keys: op.keys }), x, y, w: op.size?.[0] ?? 2, h: op.size?.[1] ?? 1, style: op.style || 'wood', ...(op.boss && { boss: op.boss }) }), ITEM_SPOTS: () => ({ x, y, loot: op.loot, chance: op.chance, ...(op.qty > 1 && { qty: op.qty }) }), ENEMY_SPAWNS: () => (op.guard ? [x, y, 'guard'] : [x, y]),
      BOSS_SPAWNS: () => ({ boss: op.kind, name: op.name, x, y, ...(op.simulationOnly ? { simulationOnly: true } : { chance: op.chance ?? Math.max(0, 100 - chanceTotal(S.O.BOSS_SPAWNS, op.kind)) }) }),
      PLAYER_SPAWNS: () => [x, y], EXTRACTS: () => ({ name: op.name, x, y, ...(op.keys && { keys: op.keys }) }), DISTRICTS: () => ({ name: op.name, x, y, ...(op.cover && { cover: op.cover }) }),
    }[k]());
  },
  /** 刪除範圍內的物件；type 省略＝道具、箱子、敵人點 */
  remove(op) {
    const hit = objectsIn(box(area(op.area)), op.type ? [typeKey(op.type)] : CLIP_KEYS);
    if (!hit.length) throw new Error('範圍裡沒有符合的物件');
    for (const { k, o } of hit) S.O[k].splice(S.O[k].indexOf(o), 1);
  },
  /** 新增或更新樓板；edges 是接地邊 */
  platform(op) {
    const old = S.surfaces.platforms.find((p) => p.id === op.id);
    if (!op.id || (!old && (!op.rects || op.level == null))) throw new Error('新樓板要給 id、rects、level');
    const p = old || { id: op.id, rects: [], level: 0, thickness: 0.35 };
    for (const k of ['rects', 'level', 'thickness', 'material', 'style']) if (op[k] != null) p[k] = op[k];
    if (!old) S.surfaces.platforms.push(p);
    if (op.edges) S.surfaces.floorLinks = [...S.surfaces.floorLinks.filter((l) => l.platform !== op.id), ...op.edges.map((edge) => ({ platform: op.id, edge }))];
  },
  removePlatform(op) {
    if (!S.surfaces.platforms.some((p) => p.id === op.id)) throw new Error(`沒有樓板「${op.id}」`);
    S.surfaces.platforms = S.surfaces.platforms.filter((p) => p.id !== op.id);
    S.surfaces.floorLinks = S.surfaces.floorLinks.filter((l) => l.platform !== op.id);
  },
  /** 在地名底下標一個細部範圍（同名＝更新） */
  part(op) {
    if (!op.name) throw new Error('要給 name');
    const d = findDistrict(op.district), rect = area(op.area), old = (d.parts || []).find((p) => p.name === op.name);
    if (old) old.rect = rect; else (d.parts ||= []).push({ name: op.name, rect });
  },
  removePart(op) {
    const d = findDistrict(op.district), left = (d.parts || []).filter((p) => p.name !== op.name);
    if (left.length === (d.parts || []).length) throw new Error(`「${op.district}」沒有細部「${op.name}」`);
    if (left.length) d.parts = left; else delete d.parts;
  },
};

/** 依序套用動作，回傳提醒文字。任何一個動作有錯就整批中止 */
export function applyOps(ops) {
  const notes = [];
  beginEdit();
  ops.forEach((op, n) => {
    if (!Object.hasOwn(OPS, op?.op)) throw new Error(`第 ${n + 1} 個動作：沒有「${op?.op}」（可用：${Object.keys(OPS).join('、')}）`);
    try { OPS[op.op](op, notes); } catch (e) { throw new Error(`第 ${n + 1} 個動作 ${op.op}：${e.message}`); }
  });
  S.edit = null;
  return notes;
}
