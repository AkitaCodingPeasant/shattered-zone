/**
 * 地圖指令工具：看圖、查詢、修改、檢查 src/data/maps/<地圖>/。用法見 docs/maps.md「指令工具」或 node tools/map.mjs help。
 * 解析、佔地、可走範圍與編輯器共用同一套程式。
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { tmpdir } from 'os';
import { parseArgs } from 'util';
import { S, OBJ, OBJECT_KEYS } from '../src/editor/state.js';
import { analyze } from '../src/editor/analysis.js';
import { validateSurfaces } from '../src/data/surfaces.js';
import { FLOOR_CHARS, WALL_CHARS } from '../src/data/terrain.js';
import { footprintCells } from '../src/data/footprints.js';
import { loadMap, saveMap, snapshot, original, mapIds, resolveArea } from './map/store.mjs';
import { renderMap, sideBySide, toPng } from './map/render.mjs';
import { applyOps } from './map/edit.mjs';

const HELP = `node tools/map.mjs <指令> <地圖> …
  info    <地圖>                       大小、地名與細部、物件數量、樓板
  render  <地圖> [範圍] [--out 檔案.png] [--scale N] [--layer map|height|reach] [--no-objects]
  inspect <地圖> <範圍>                單格詳細資料，或附座標的配置圖＋高度圖（寬最多 150）
  check   [地圖]                       錯誤與走不到的地方；省略地圖＝全部
  edit    <地圖> <動作.json|-> [--png 檔案.png] [--write] [--force]
          預設只預覽差異。--write 才寫檔；修改造成新錯誤時會拒絕，--force 可略過
範圍：x,y,寬,深、x,y，或地名、細部名稱（地名只有中心點，看圖時取周圍 30 格）`;

const { values: opt, positionals: [cmd, id, arg] } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' }, png: { type: 'string' }, scale: { type: 'string' }, layer: { type: 'string', default: 'map' },
    'no-objects': { type: 'boolean' }, write: { type: 'boolean' }, force: { type: 'boolean' },
  },
});

const NAME = { DISTRICTS: '地名', PLAYER_SPAWNS: '出生點', EXTRACTS: '撤離點', CRATES: '箱子', ENEMY_SPAWNS: '敵人點', BOSS_SPAWNS: 'Boss 點', PROPS: '道具', DOORS: '門', ITEM_SPOTS: '物品擺放點' };
/** 讓長邊大約 1500 像素 */
const autoScale = ([, , w, h], max = 1500) => Math.max(1, Math.min(16, Math.floor(max / Math.max(w, h))));
const scaleOf = (a, max) => {
  const z = opt.scale == null ? autoScale(a, max) : Number(opt.scale);
  if (!Number.isInteger(z) || z < 1 || z > 32) throw new Error('--scale 要是 1～32 的整數');
  if (a[2] * z > 8000 || a[3] * z > 8000) throw new Error('圖片太大，請縮小範圍或 --scale');
  return z;
};
const problemText = (e) => `${e.level === 'warn' ? '警告' : '錯誤'}：${e.msg}`;

function info() {
  const { maxLevel } = S.analysis.t;
  console.log(`${S.id}「${S.info.name}」 ${S.W}×${S.H}，最高 ${maxLevel} 層`);
  console.log(OBJECT_KEYS.map((k) => `${NAME[k]} ${S.O[k].length}`).join('、'));
  for (const d of S.O.DISTRICTS) {
    console.log(`  ${d.name} (${d.x}, ${d.y})`);
    for (const p of d.parts || []) console.log(`    └ ${p.name} ${p.rect}`);
  }
  for (const e of S.O.EXTRACTS) console.log(`  撤離點 ${e.name} (${e.x}, ${e.y})`);
  for (const s of S.O.BOSS_SPAWNS) console.log(`  Boss ${s.boss} ${s.name} (${s.x}, ${s.y}) ${s.simulationOnly ? '只在模擬' : `${s.chance}%`}`);
  for (const p of S.surfaces.platforms) console.log(`  樓板 ${p.id} ${p.rects.map((r) => `[${r}]`).join(' ')} 高度 ${p.level}，接地 ${S.surfaces.floorLinks.filter((l) => l.platform === p.id).map((l) => l.edge).join('、') || '無'}`);
}

function render() {
  if (!['map', 'height', 'reach'].includes(opt.layer)) throw new Error('--layer 要是 map、height 或 reach');
  const area = arg ? resolveArea(arg) : [0, 0, S.W, S.H];
  const { canvas, legend } = renderMap(S, { area, scale: scaleOf(area), layer: opt.layer, objects: !opt['no-objects'] });
  const out = resolve(opt.out || resolve(tmpdir(), `map-${S.id}.png`));
  writeFileSync(out, toPng(canvas));
  console.log(`${out}（範圍 ${area}，${canvas.w}×${canvas.h}）`);
  console.log('圖例：黃＝階梯或斜坡（深色邊是高的一側）、紅線＝高差兩層以上、青斜線＝樓板、橘＝矮掩體、淺藍＝窗戶、紫＝道具、桃紅＝箱子、金＝上鎖的門、黃點＝物品擺放點、紅點＝敵人、橘點＝隊長、紫點＝Boss、綠點＝撤離點、藍點＝出生點' + (opt.layer === 'reach' ? '、暗桃紅底＝走不到' : ''));
  if (legend.length) console.log(legend.join('\n'));
}

const rectHas = ([a, b, w, h], x, y) => x >= a && y >= b && x < a + w && y < b + h;
const describe = (k, o) => `${NAME[k]} ${JSON.stringify(o)}`;

function inspect() {
  if (!arg) throw new Error('要給範圍');
  const [X, Y, w, h] = resolveArea(arg);
  const cells = (k, o) => (k === 'PROPS' ? footprintCells(o[0], o[1], o[2], o[3]).cells : k === 'CRATES' ? footprintCells(o[2], o[0], o[1]).cells : k === 'DOORS' ? doorCells(o) : [OBJ[k].get(o)]);
  const doorCells = (o) => Array.from({ length: o.w * o.h }, (_, n) => [o.x + n % o.w, o.y + Math.floor(n / o.w)]);
  const inArea = OBJECT_KEYS.flatMap((k) => S.O[k].filter((o) => cells(k, o).some(([x, y]) => rectHas([X, Y, w, h], x, y))).map((o) => describe(k, k === 'DISTRICTS' ? { name: o.name, x: o.x, y: o.y } : o)));
  const plats = S.surfaces.platforms.filter((p) => p.rects.some(([a, b, c, d]) => a < X + w && a + c > X && b < Y + h && b + d > Y));
  if (w === 1 && h === 1) {
    const { t, reach, district } = S.analysis, i = Y * S.W + X, l = S.L[Y][X];
    const what = WALL_CHARS[l] ? '牆或掩體' : FLOOR_CHARS[l];
    console.log(`(${X}, ${Y}) 配置 '${l}'（${what}）　高度 '${S.Hm[Y][X]}'（${t.level[i]}${t.top[i] !== t.level[i] ? `～${t.top[i]}` : ''} 層）`);
    console.log(`${t.solid[i] ? '擋路' : '可站立'}、${reach[i] ? '從出生點走得到' : '走不到'}，可往：${['北', '南', '西', '東'].filter((_, d) => t.passOrth[i * 4 + d]).join('、') || '無'}`);
    if (district[i] >= 0) console.log(`最近地名：${S.O.DISTRICTS[district[i]].name}`);
  } else {
    if (w > 150) throw new Error('寬度超過 150 格，請縮小範圍或改用 render');
    const digit = (n, p) => Math.floor(n / p) % 10;
    for (const [title, g, n] of [['配置圖', S.L, 1], ['高度圖，每格兩個字元', S.Hm, 2]]) {
      console.log(`${title}（x ${X}～${X + w - 1}，y ${Y}～${Y + h - 1}）`);
      for (const p of [100, 10, 1]) console.log('     ' + Array.from({ length: w }, (_, k) => (p === 1 || (X + k) % 10 === 0 || k === 0 ? digit(X + k, p) : ' ').toString().padStart(n)).join(''));
      for (let y = Y; y < Y + h; y++) console.log(String(y).padStart(4) + ' ' + g[y].slice(X, X + w).map((c) => (n === 2 && c.length === 1 ? c + c : c)).join(''));
    }
  }
  const parts = S.O.DISTRICTS.flatMap((d) => (d.parts || []).filter(({ rect: [a, b, c, e] }) => a < X + w && a + c > X && b < Y + h && b + e > Y).map((p) => `細部 ${d.name}/${p.name} ${p.rect}`));
  for (const line of [...inArea, ...parts, ...plats.map((p) => `樓板 ${JSON.stringify(p)}`)]) console.log(line);
}

function check() {
  const { errors, open, reachN } = S.analysis;
  console.log(`${S.id}「${S.info.name}」：錯誤 ${errors.filter((e) => e.level === 'error').length}、警告 ${errors.filter((e) => e.level === 'warn').length}，可站立的格子有 ${((reachN / open) * 100).toFixed(1)}% 走得到`);
  for (const e of errors.slice(0, 60)) console.log('  ' + problemText(e));
  if (errors.length > 60) console.log(`  …還有 ${errors.length - 60} 筆`);
  if (errors.some((e) => e.level === 'error')) process.exitCode = 1;
}

/** 多重集合相減：a 有、b 沒有的項目 */
const minus = (a, b) => {
  const n = new Map();
  for (const v of b) n.set(v, (n.get(v) || 0) + 1);
  return a.filter((v) => { const c = n.get(v) || 0; if (c) n.set(v, c - 1); return !c; });
};

async function edit() {
  if (!arg) throw new Error('要給動作檔（或用 - 從標準輸入讀）');
  const json = JSON.parse(readFileSync(arg === '-' ? 0 : arg, 'utf8').replace(/^\uFEFF/, ''));
  const notes = applyOps(Array.isArray(json) ? json : [json]);
  validateSurfaces(S.surfaces, S.W, S.H);
  S.analysis = analyze();
  const a = original(), b = snapshot();

  const changed = new Set(), kinds = { L: new Map(), Hm: new Map() };
  let x0 = S.W, y0 = S.H, x1 = -1, y1 = -1;
  for (let y = 0; y < S.H; y++) for (let x = 0; x < S.W; x++) for (const g of ['L', 'Hm']) {
    if (a[g][y][x] === b[g][y][x]) continue;
    const key = `${a[g][y][x]}→${b[g][y][x]}`;
    kinds[g].set(key, (kinds[g].get(key) || 0) + 1);
    changed.add(y * S.W + x);
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  if (changed.size) console.log(`改了 ${changed.size} 格，範圍 ${[x0, y0, x1 - x0 + 1, y1 - y0 + 1]}`);
  for (const [g, name] of [['L', '配置'], ['Hm', '高度']]) if (kinds[g].size) console.log(`  ${name}：${[...kinds[g]].sort((p, q) => q[1] - p[1]).slice(0, 15).map(([k, n]) => `${k} ×${n}`).join('、')}${kinds[g].size > 15 ? '…' : ''}`);
  let objN = 0;
  const diff = (label, p, q) => {
    const s = (v) => v.map((o) => JSON.stringify(o));
    for (const [sign, list] of [['－', minus(s(p), s(q))], ['＋', minus(s(q), s(p))]]) for (const o of list) { objN++; console.log(`  ${sign}${label} ${o}`); }
  };
  for (const k of OBJECT_KEYS) diff(NAME[k], a.O[k], b.O[k]);
  diff('樓板', a.surfaces.platforms, b.surfaces.platforms);
  diff('接地邊', a.surfaces.floorLinks, b.surfaces.floorLinks);
  for (const n of notes) console.log(`提醒：${n}`);
  if (!changed.size && !objN) { console.log('沒有任何改變'); return; }

  const oldP = a.analysis.errors.map(problemText), newP = b.analysis.errors.map(problemText);
  const added = minus(newP, oldP), fixed = minus(oldP, newP);
  for (const p of added.slice(0, 40)) console.log(`新增${p}`);
  if (added.length > 40) console.log(`…還有 ${added.length - 40} 筆`);
  for (const p of fixed.slice(0, 40)) console.log(`已解決 ${p}`);
  if (!added.length) console.log('沒有新增錯誤或警告');
  const lost = a.analysis.reachN - b.analysis.reachN;
  console.log(`走得到的格子：${a.analysis.reachN} → ${b.analysis.reachN}${lost > 0 ? `（少 ${lost}）` : ''}`);

  if (opt.png) {
    const pad = 8, r = changed.size ? [x0, y0, x1, y1] : [0, 0, S.W - 1, S.H - 1];
    const ax = Math.max(0, r[0] - pad), ay = Math.max(0, r[1] - pad);
    const area = [ax, ay, Math.min(S.W, r[2] + pad + 1) - ax, Math.min(S.H, r[3] + pad + 1) - ay];
    const o = { area, scale: scaleOf(area, 900), layer: opt.layer, objects: !opt['no-objects'] };
    const old = renderMap(a, o), now = renderMap(b, { ...o, changed });
    writeFileSync(opt.png, toPng(sideBySide(old.canvas, now.canvas)));
    console.log(`${resolve(opt.png)}（左：修改前，右：修改後，白框是改過的格子）`);
  }
  if (!opt.write) { console.log('只是預覽，沒有寫檔。加 --write 才會寫入'); return; }
  if (!opt.force && added.some((p) => p.startsWith('錯誤'))) throw new Error('修改造成新錯誤，沒有寫檔');
  console.log(`已寫入 ${(await saveMap()).join('、')}`);
}

const COMMANDS = { info, render, inspect, check, edit };
try {
  if (!cmd || cmd === 'help') console.log(HELP);
  else if (!Object.hasOwn(COMMANDS, cmd)) throw new Error(`沒有指令「${cmd}」\n${HELP}`);
  else if (cmd === 'check' && !id) for (const m of mapIds()) { await loadMap(m); check(); }
  else { await loadMap(id); await COMMANDS[cmd](); }
} catch (e) {
  console.error(`失敗：${e.message}`);
  process.exitCode = 1;
}
