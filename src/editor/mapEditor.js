/**
 * 地圖編輯器（開發用，npm run dev 後開 /editor.html）。
 * 編輯 src/data/maps/<id>/layout.txt（配置）與 height.txt（高度），每格 1 公尺。網址 ?map=<id> 選地圖。
 * 檢查用遊戲本身的解析器（terrain.js）與物件佔地規則（footprints.js），結果跟遊戲一致。
 * 地圖用 fetch 讀取（不用 import），存檔後頁面不會被熱更新重新整理，復原紀錄會保留。
 */
import { parseTerrain, FLOOR_CHARS, WALL_CHARS, STAIR_DIRS, TERRAIN } from '../data/terrain.js';
import { placeObjects, footprintCells } from '../data/footprints.js';
import { MAPS, mapInfo } from '../data/maps/index.js';

// 目前編輯的地圖與它的物件
const MAP_ID = mapInfo(new URLSearchParams(location.search).get('map') || '').id;
const OBJECTS = import.meta.glob('../data/maps/*/objects.js', { eager: true });
const { DISTRICTS = [], PLAYER_SPAWNS = [], EXTRACTS = [], CRATES = [], ENEMY_SPAWNS = [], PROPS = [] } = OBJECTS[`../data/maps/${MAP_ID}/objects.js`] || {};

const $ = (id) => document.getElementById(id);

// ---------- 調色盤 ----------
const FLOOR_COLORS = ['#574f42', '#797774', '#82796a', '#505b44', '#80654b', '#5c6873', '#775d48', '#355b6a', '#726962', '#646554', '#6e675d', '#b5a27c'];
const FLOOR_NAMES = {
  '.': '泥土', ':': '街道', ';': '廣場', ',': '草地', _: '木地板', a: '軍械庫地板', d: '碼頭', b: '磚地',
  r: '廢墟', '%': '岩地', '~': '河水／海', '=': '石橋', h: '木棧橋', s: '沙灘',
};
const WALL_NAMES = { '#': '外牆', W: '城牆', B: '石造建築', T: '木造建築', A: '軍械庫', R: '廢墟牆', c: '矮掩體', M: '高山', '*': '密林' };
const WALL_COLORS = ['#666d76', '#8d8a84', '#aaa39b', '#af9a80', '#8c9bab', '#928e7f', '#b6aa97', '#5e564c', '#2f4a2c'];
const STAIR_GLYPH = { '^': '↑', v: '↓', '<': '←', '>': '→' };

const layoutColor = (ch) => {
  const w = WALL_CHARS[ch];
  if (w) return WALL_COLORS[w.style];
  const f = FLOOR_CHARS[ch];
  return f ? FLOOR_COLORS[TERRAIN[f]] : '#ff00ff';
};
const heightColor = (hc) => {
  if (hc in STAIR_DIRS) return '#c9a86a';
  if (hc === '/') return '#8fae7a';
  const n = hc.charCodeAt(0) - 48;
  if (n < 0 || n > 9) return '#ff00ff';
  const v = Math.round(30 + n * 22);
  return `rgb(${v},${v},${Math.round(v * 1.08)})`;
};

const LAYOUT_BRUSHES = [
  ...Object.keys(FLOOR_CHARS).map((ch) => ({ ch, name: FLOOR_NAMES[ch] || ch })),
  ...Object.keys(WALL_CHARS).map((ch) => ({ ch, name: WALL_NAMES[ch] || ch })),
];
const HEIGHT_BRUSHES = [
  ...'0123456789'.split('').map((ch) => ({ ch, name: `第 ${ch} 層` })),
  ...Object.keys(STAIR_DIRS).map((ch) => ({ ch, name: `階梯 ${STAIR_GLYPH[ch]}` })),
  { ch: '/', name: '斜坡（自動內插）' },
];

// ---------- 狀態 ----------
const S = {
  W: 0, H: 0,
  L: null, Hm: null,            // 二維字元陣列
  mode: 'layout',               // layout | height
  brush: { layout: ':', height: '4' },
  tool: 'brush',
  size: 1,
  zoom: 4, ox: 0, oy: 0,        // 每格像素、畫面左上角對應的世界座標（格）
  undo: [], redo: [],
  stroke: null,                 // 目前這一筆的修改 Map<i, [oldL, oldH]>
  rect: null,                   // 拉矩形中 { x0, y0, x1, y1 }
  hover: null,
  errorCells: new Set(),
  dirty: false,
};

// 地圖選單：換地圖＝重新載入頁面
$('map-select').innerHTML = MAPS.map((m) => `<option value="${m.id}" ${m.id === MAP_ID ? 'selected' : ''}>${m.name}（${m.id}）</option>`).join('');
$('map-select').onchange = (e) => {
  if (S.dirty && !confirm('還沒存檔，確定要換地圖？')) { e.target.value = MAP_ID; return; }
  location.search = `?map=${e.target.value}`;
};
document.title = `地圖編輯器：${mapInfo(MAP_ID).name} — 灰區撤離`;

const cv = $('cv');
const ctx = cv.getContext('2d');

// ---------- 讀檔 ----------
async function load() {
  const get = (f) => fetch(`/src/data/maps/${MAP_ID}/${f}?t=${Date.now()}`).then((r) => r.text());
  const [lt, ht] = await Promise.all([get('layout.txt'), get('height.txt')]);
  const rows = (t) => t.replace(/\r/g, '').split('\n').filter((l) => l.length > 0);
  S.L = rows(lt).map((r) => r.split(''));
  S.Hm = rows(ht).map((r) => r.split(''));
  S.H = S.L.length; S.W = S.L[0].length;
  S.undo = []; S.redo = [];
  S.dirty = false;
  fitView();
  validate();
  draw();
}

const textOf = (grid) => grid.map((r) => r.join('')).join('\n') + '\n';

// ---------- 檢查 ----------
function validate() {
  const t = parseTerrain(textOf(S.L), textOf(S.Hm));
  placeObjects(t, PROPS, CRATES);
  const errs = [...t.errors];
  const onSolid = (label, x, y) => { if (t.solid[y * t.W + x]) errs.push(`${label}站在實心格上 (${x}, ${y})`); };
  for (const [x, y] of PLAYER_SPAWNS) onSolid('出生點', x, y);
  for (const e of EXTRACTS) onSolid(`撤離點「${e.name}」`, e.x, e.y);
  for (const [x, y] of ENEMY_SPAWNS) onSolid('敵人點', x, y);
  S.errorCells.clear();
  const box = $('errors');
  if (!errs.length) { box.innerHTML = '<span class="ok">沒有錯誤</span>'; return; }
  box.innerHTML = '';
  for (const e of errs.slice(0, 200)) {
    const m = e.match(/\((\d+), (\d+)\)/);
    const div = document.createElement('div');
    div.textContent = e;
    if (m) {
      const x = +m[1], y = +m[2];
      S.errorCells.add(y * S.W + x);
      div.onclick = () => { centerOn(x, y); draw(); };
    }
    box.appendChild(div);
  }
  if (errs.length > 200) box.appendChild(Object.assign(document.createElement('div'), { textContent: `…還有 ${errs.length - 200} 個` }));
}

// ---------- 編輯 ----------
const layerOf = () => (S.mode === 'layout' ? S.L : S.Hm);
function setCell(x, y, ch) {
  if (x < 0 || y < 0 || x >= S.W || y >= S.H) return;
  const grid = layerOf();
  if (grid[y][x] === ch) return;
  const i = y * S.W + x;
  if (!S.stroke.has(i)) S.stroke.set(i, [S.L[y][x], S.Hm[y][x]]);
  grid[y][x] = ch;
}
function paintAt(x, y) {
  const r = S.size - 1, lo = -Math.floor(r / 2), hi = lo + r;
  for (let dy = lo; dy <= hi; dy++) for (let dx = lo; dx <= hi; dx++) setCell(x + dx, y + dy, S.brush[S.mode]);
}
function endStroke() {
  if (!S.stroke) return;
  if (S.stroke.size) {
    const after = new Map();
    for (const i of S.stroke.keys()) after.set(i, [S.L[(i / S.W) | 0][i % S.W], S.Hm[(i / S.W) | 0][i % S.W]]);
    S.undo.push({ before: S.stroke, after });
    if (S.undo.length > 200) S.undo.shift();
    S.redo = [];
    S.dirty = true;
    validate();
  }
  S.stroke = null;
}
function applyCells(cells) {
  for (const [i, [l, h]] of cells) { S.L[(i / S.W) | 0][i % S.W] = l; S.Hm[(i / S.W) | 0][i % S.W] = h; }
}
function undo() { const s = S.undo.pop(); if (!s) return; applyCells(s.before); S.redo.push(s); S.dirty = true; validate(); draw(); }
function redo() { const s = S.redo.pop(); if (!s) return; applyCells(s.after); S.undo.push(s); S.dirty = true; validate(); draw(); }

// ---------- 存檔 ----------
async function save() {
  const msg = $('save-msg');
  try {
    const r = await fetch('/__map/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ map: MAP_ID, layout: textOf(S.L), height: textOf(S.Hm) }),
    });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    S.dirty = false;
    msg.textContent = `已存回專案（${new Date().toLocaleTimeString()}）`;
  } catch (e) {
    msg.textContent = `存檔失敗：${e.message}（只有 npm run dev 時能存回專案，可改用「下載」）`;
  }
  updateStatus();
}
function download() {
  for (const [name, grid] of [['layout.txt', S.L], ['height.txt', S.Hm]]) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([textOf(grid)], { type: 'text/plain' }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}

// ---------- 視角 ----------
function resize() {
  const r = cv.getBoundingClientRect();
  cv.width = r.width * devicePixelRatio;
  cv.height = r.height * devicePixelRatio;
  draw();
}
function fitView() {
  const r = cv.getBoundingClientRect();
  S.zoom = Math.max(1, Math.min(r.width / S.W, r.height / S.H));
  S.ox = (S.W - r.width / S.zoom) / 2;
  S.oy = (S.H - r.height / S.zoom) / 2;
}
function centerOn(x, y) {
  const r = cv.getBoundingClientRect();
  S.zoom = Math.max(S.zoom, 14);
  S.ox = x + 0.5 - r.width / S.zoom / 2;
  S.oy = y + 0.5 - r.height / S.zoom / 2;
}
const toCell = (e) => {
  const r = cv.getBoundingClientRect();
  return [Math.floor(S.ox + (e.clientX - r.left) / S.zoom), Math.floor(S.oy + (e.clientY - r.top) / S.zoom)];
};

// ---------- 繪製 ----------
function draw() {
  if (!S.L) return;
  const dpr = devicePixelRatio, z = S.zoom;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vw = cv.width / dpr, vh = cv.height / dpr;
  ctx.fillStyle = '#101214';
  ctx.fillRect(0, 0, vw, vh);
  const x0 = Math.max(0, Math.floor(S.ox)), y0 = Math.max(0, Math.floor(S.oy));
  const x1 = Math.min(S.W, Math.ceil(S.ox + vw / z)), y1 = Math.min(S.H, Math.ceil(S.oy + vh / z));
  const px = (x) => (x - S.ox) * z, py = (y) => (y - S.oy) * z;
  const shade = $('show-height').checked;

  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const l = S.L[y][x], h = S.Hm[y][x];
      const X = px(x), Y = py(y), sz = Math.ceil(z);
      if (S.mode === 'layout') {
        ctx.fillStyle = layoutColor(l);
        ctx.fillRect(X, Y, sz, sz);
        if (shade && !WALL_CHARS[l]) {
          const n = h in STAIR_DIRS ? 3 : h.charCodeAt(0) - 48;
          ctx.fillStyle = `rgba(255,236,200,${Math.min(0.3, n * 0.035)})`;
          ctx.fillRect(X, Y, sz, sz);
        }
      } else {
        ctx.fillStyle = heightColor(h);
        ctx.fillRect(X, Y, sz, sz);
        if (WALL_CHARS[l]) { ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(X, Y, sz, sz); }
      }
      if (z >= 10 && (S.mode === 'height' || h in STAIR_DIRS)) {
        ctx.fillStyle = S.mode === 'height' ? '#000c' : '#fff';
        ctx.font = `${Math.floor(z * 0.6)}px monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(STAIR_GLYPH[h] || h, X + z / 2, Y + z / 2 + 1);
      }
    }
  }
  // 高度交界：相鄰兩格高度不同就畫深色線（階梯除外）
  if (z >= 3) {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const a = S.Hm[y][x];
      if (a in STAIR_DIRS) continue;
      if (x + 1 < S.W && !(S.Hm[y][x + 1] in STAIR_DIRS) && Math.abs(a.charCodeAt(0) - S.Hm[y][x + 1].charCodeAt(0)) >= 1) ctx.fillRect(px(x + 1) - 1, py(y), 2, z);
      if (y + 1 < S.H && !(S.Hm[y + 1][x] in STAIR_DIRS) && Math.abs(a.charCodeAt(0) - S.Hm[y + 1][x].charCodeAt(0)) >= 1) ctx.fillRect(px(x), py(y + 1) - 1, z, 2);
    }
  }
  if ($('show-grid').checked && z >= 6) {
    ctx.strokeStyle = 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = x0; x <= x1; x++) { ctx.moveTo(px(x) + 0.5, py(y0)); ctx.lineTo(px(x) + 0.5, py(y1)); }
    for (let y = y0; y <= y1; y++) { ctx.moveTo(px(x0), py(y) + 0.5); ctx.lineTo(px(x1), py(y) + 0.5); }
    ctx.stroke();
    // 每 10 格一條較明顯的線，方便數座標
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.beginPath();
    for (let x = Math.ceil(x0 / 10) * 10; x <= x1; x += 10) { ctx.moveTo(px(x) + 0.5, py(y0)); ctx.lineTo(px(x) + 0.5, py(y1)); }
    for (let y = Math.ceil(y0 / 10) * 10; y <= y1; y += 10) { ctx.moveTo(px(x0), py(y) + 0.5); ctx.lineTo(px(x1), py(y) + 0.5); }
    ctx.stroke();
  }
  if ($('show-objects').checked) drawObjects(px, py, z);
  // 錯誤格
  ctx.strokeStyle = '#ff3b3b';
  ctx.lineWidth = 2;
  for (const i of S.errorCells) {
    const x = i % S.W, y = (i / S.W) | 0;
    ctx.strokeRect(px(x) - 1, py(y) - 1, Math.max(4, z) + 2, Math.max(4, z) + 2);
  }
  // 拉矩形、游標
  if (S.rect) {
    const { x0: a, y0: b, x1: c, y1: d } = S.rect;
    ctx.strokeStyle = '#ffd34d';
    ctx.strokeRect(px(Math.min(a, c)), py(Math.min(b, d)), (Math.abs(c - a) + 1) * z, (Math.abs(d - b) + 1) * z);
  } else if (S.hover && S.tool !== 'pick') {
    const r = S.size - 1, lo = -Math.floor(r / 2);
    ctx.strokeStyle = 'rgba(255,211,77,0.8)';
    ctx.strokeRect(px(S.hover[0] + lo), py(S.hover[1] + lo), S.size * z, S.size * z);
  }
  updateStatus();
}

function drawObjects(px, py, z) {
  const cellFill = { '#': 'rgba(220,70,60,0.55)', o: 'rgba(230,160,60,0.5)', '.': 'rgba(255,255,255,0.12)' };
  const drawFp = (kind, x, y, turn, label) => {
    const fp = footprintCells(kind, x, y, turn);
    for (const [cx, cy, ch] of fp.cells) { ctx.fillStyle = cellFill[ch]; ctx.fillRect(px(cx), py(cy), z, z); }
    if (z >= 8) {
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.max(9, Math.floor(z * 0.45))}px system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, px(fp.cx), py(fp.cz));
    }
  };
  for (const [kind, x, y, turn = 0] of PROPS) drawFp(kind, x, y, turn, kind);
  for (const [x, y, kind] of CRATES) drawFp(kind, x, y, 0, kind);
  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px(x + 0.5), py(y + 0.5), Math.max(r, z * 0.4), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
  };
  for (const [x, y, fixed] of ENEMY_SPAWNS) dot(x, y, fixed ? '#ff2a2a' : '#ff7a6a', fixed ? 4 : 3);
  for (const [x, y] of PLAYER_SPAWNS) dot(x, y, '#5fb0ff', 4);
  ctx.font = 'bold 12px system-ui';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  for (const e of EXTRACTS) {
    dot(e.x, e.y, '#5dff8a', 5);
    ctx.fillStyle = '#5dff8a';
    ctx.fillText(e.name, px(e.x + 0.5), py(e.y) - 4);
  }
  ctx.font = 'bold 15px system-ui';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#000';
  ctx.fillStyle = '#ebdfca';
  for (const d of DISTRICTS) { ctx.strokeText(d.name, px(d.x), py(d.y)); ctx.fillText(d.name, px(d.x), py(d.y)); }
}

function updateStatus() {
  const h = S.hover;
  let s = `${S.W}×${S.H}　縮放 ${S.zoom.toFixed(1)}`;
  if (h && h[0] >= 0 && h[1] >= 0 && h[0] < S.W && h[1] < S.H) {
    const l = S.L[h[1]][h[0]], hc = S.Hm[h[1]][h[0]];
    s += `　(${h[0]}, ${h[1]})　${FLOOR_NAMES[l] || WALL_NAMES[l] || l} '${l}'　高度 '${hc}'`;
  }
  if (S.dirty) s += '　● 未存檔';
  $('status').textContent = s;
}

// ---------- 介面 ----------
function buildPalette() {
  const box = $('palette');
  box.innerHTML = '';
  const list = S.mode === 'layout' ? LAYOUT_BRUSHES : HEIGHT_BRUSHES;
  for (const b of list) {
    const el = document.createElement('div');
    el.className = 'chip' + (S.brush[S.mode] === b.ch ? ' on' : '');
    const color = S.mode === 'layout' ? layoutColor(b.ch) : heightColor(b.ch);
    el.innerHTML = `<span class="sw" style="background:${color}"></span>${b.name} <code>${b.ch}</code>`;
    el.onclick = () => { S.brush[S.mode] = b.ch; buildPalette(); };
    box.appendChild(el);
  }
}
function setMode(m) {
  S.mode = m;
  $('mode-layout').classList.toggle('on', m === 'layout');
  $('mode-height').classList.toggle('on', m === 'height');
  buildPalette();
  draw();
}
function setTool(t) {
  S.tool = t;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
}
function pick(x, y) {
  if (x < 0 || y < 0 || x >= S.W || y >= S.H) return;
  S.brush[S.mode] = layerOf()[y][x];
  buildPalette();
}

$('mode-layout').onclick = () => setMode('layout');
$('mode-height').onclick = () => setMode('height');
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
$('size').oninput = (e) => { S.size = +e.target.value; $('size-v').textContent = S.size; draw(); };
for (const id of ['show-grid', 'show-objects', 'show-height']) $(id).onchange = draw;
$('save').onclick = save;
$('download').onclick = download;
$('reload').onclick = () => { if (!S.dirty || confirm('放棄未存檔的修改並重新讀取？')) load(); };

// ---------- 滑鼠 ----------
let panning = null, spaceDown = false;
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  cv.setPointerCapture(e.pointerId);
  const [x, y] = toCell(e);
  if (e.button === 1 || (e.button === 0 && spaceDown)) { panning = { sx: e.clientX, sy: e.clientY, ox: S.ox, oy: S.oy }; return; }
  if (e.button === 2 || (e.button === 0 && S.tool === 'pick')) { pick(x, y); return; }
  if (e.button !== 0) return;
  S.stroke = new Map();
  if (S.tool === 'rect') S.rect = { x0: x, y0: y, x1: x, y1: y };
  else paintAt(x, y);
  draw();
});
cv.addEventListener('pointermove', (e) => {
  if (panning) {
    S.ox = panning.ox - (e.clientX - panning.sx) / S.zoom;
    S.oy = panning.oy - (e.clientY - panning.sy) / S.zoom;
    draw();
    return;
  }
  const [x, y] = toCell(e);
  S.hover = [x, y];
  if (S.stroke && S.tool === 'brush') paintAt(x, y);
  if (S.rect) { S.rect.x1 = x; S.rect.y1 = y; }
  draw();
});
cv.addEventListener('pointerup', () => {
  if (panning) { panning = null; return; }
  if (S.rect) {
    const { x0, y0, x1, y1 } = S.rect;
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) setCell(x, y, S.brush[S.mode]);
    S.rect = null;
  }
  endStroke();
  draw();
});
cv.addEventListener('pointerleave', () => { S.hover = null; draw(); });
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const wx = S.ox + mx / S.zoom, wy = S.oy + my / S.zoom;
  S.zoom = Math.min(48, Math.max(1, S.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
  S.ox = wx - mx / S.zoom; S.oy = wy - my / S.zoom;
  draw();
}, { passive: false });

// ---------- 鍵盤 ----------
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 's') { e.preventDefault(); save(); return; }
  if (e.code === 'Space') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
  if (e.key === 'Tab') { e.preventDefault(); setMode(S.mode === 'layout' ? 'height' : 'layout'); return; }
  if (k === 'b') setTool('brush');
  else if (k === 'r') setTool('rect');
  else if (k === 'i') setTool('pick');
  else if (k === '[') { S.size = Math.max(1, S.size - 1); $('size').value = S.size; $('size-v').textContent = S.size; draw(); }
  else if (k === ']') { S.size = Math.min(9, S.size + 1); $('size').value = S.size; $('size-v').textContent = S.size; draw(); }
});
addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; cv.style.cursor = ''; } });
addEventListener('beforeunload', (e) => { if (S.dirty) e.preventDefault(); });
addEventListener('resize', resize);

resize();
buildPalette();
load();
