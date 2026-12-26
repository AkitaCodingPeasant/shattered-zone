/**
 * 地圖編輯器（開發用，npm run dev 後開 /editor.html，網址 ?map=<id> 選地圖）。
 * 編輯 src/data/maps/<id>/ 的配置、高度、物件和樓板，每格 1 公尺。
 * 讀寫透過開發伺服器 API（tools/mapEditorServer.js），存檔後編輯器頁面不會被熱更新重新整理，復原紀錄會保留。
 *   state.js       狀態與復原      tools.js     格子工具、剪貼簿、改尺寸
 *   objectsEdit.js 物件模式        render.js    繪製、小地圖      analysis.js  檢查與分區統計
 */
import { FLOOR_CHARS, WALL_CHARS, STAIR_DIRS, MAX_HEIGHT_LEVEL, heightLevel, levelCell, heightRows, heightText } from '../data/terrain.js';
import {
  S, inb, gridOf, textOf, beginEdit, commitEdit, cancelEdit, touchGrid, undo, redo, cloneObjs,
  parseObjects, serializeObjects, parseSurfaces,
} from './state.js';
import { serializeSurfaces } from '../data/surfaces.js';
import {
  HEIGHT_OPS, brushCells, thickLine, rectCells, floodCells, applyBrush, normRect, copyRegion, transformClip,
  floatOrigin, pasteClip, resizeMap, raiseCells,
} from './tools.js';
import { analyze } from './analysis.js';
import { initRender, rebuildBase, draw, view, layoutColor, heightColor, FLOOR_NAMES, WALL_NAMES, STAIR_GLYPH } from './render.js';
import {
  OBJECT_TYPES, objPointerDown, objPointerMove, objPointerUp, objDragging, objKey, ghostCells, renderProps, initProps, hitTest,
} from './objectsEdit.js';
import {
  initSurfaceEditor, renderSurfaceProps, selectedPlatform, surfaceKey,
  surfacePointerDown, surfacePointerMove, surfacePointerUp, abortSurfaceDrag,
} from './surfacesEdit.js';

const $ = (id) => document.getElementById(id);
const cv = $('cv');
initRender(cv, $('mini'));

// ---------- 調色盤 ----------
const LAYOUT_BRUSHES = [
  ...Object.keys(FLOOR_CHARS).map((ch) => ({ ch, name: FLOOR_NAMES[ch] || ch })),
  ...Object.keys(WALL_CHARS).map((ch) => ({ ch, name: WALL_NAMES[ch] || ch })),
];
/** 高度層數用數字欄與滑桿選，調色盤只列這張地圖用到的（高山、深淵的數字沒有作用，不列） */
function usedLevels() {
  const used = new Set();
  S.Hm?.forEach((r, y) => r.forEach((c, x) => { if (S.L[y][x] !== 'M' && S.L[y][x] !== 'V') used.add(c); }));
  return [...used].filter((c) => heightLevel(c) >= 0).sort().map((ch) => ({ ch, name: `${heightLevel(ch)} 層`, noCode: true }));
}
const HEIGHT_BRUSHES = [
  ...Object.keys(STAIR_DIRS).map((ch) => ({ ch, name: `階梯 ${STAIR_GLYPH[ch]}` })),
  { ch: '/', name: '斜坡（自動內插）' },
  ...Object.entries(HEIGHT_OPS).map(([ch, name]) => ({ ch, name })),
];

// ---------- 工具預覽 ----------
let preview = {};
const redraw = () => { draw(preview); if (S.L) updateStatus(); };

// ---------- 內容改變 ----------
let checkTimer = 0;
S.onChange = () => {
  rebuildBase();
  if (S.mode === 'height') buildPalette(); // 用到的層數與配色可能變了
  redraw();
  renderProps();
  renderSurfaceProps();
  clearTimeout(checkTimer);
  checkTimer = setTimeout(runCheck, 150);
};
function runCheck() {
  try {
    S.analysis = analyze();
  } catch (e) {
    S.analysis = null;
    $('errors').innerHTML = '';
    $('errors').append(Object.assign(document.createElement('div'), { textContent: `檢查失敗：${e.message}` }));
    return;
  }
  rebuildBase();
  renderErrors();
  renderStats();
  redraw();
}

// ---------- 讀檔 ----------
async function api(path, body) {
  const r = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  let j;
  try { j = await r.json(); } catch { throw new Error('開發伺服器沒有回應（要用 npm run dev 開編輯器）'); }
  if (!j.ok) throw new Error(j.error);
  return j;
}
async function loadMapList() {
  S.maps = (await api('/__map/list')).maps;
  const want = new URLSearchParams(location.search).get('map');
  S.info = S.maps.find((m) => m.id === want) || S.maps[0];
  S.id = S.info.id;
  fillMapSelect();
  document.title = `地圖編輯器：${S.info.name} — 破碎地帶`;
}
function fillMapSelect() {
  $('map-select').innerHTML = S.maps.map((m) => `<option value="${m.id}" ${m.id === S.id ? 'selected' : ''}>${m.name}（${m.id}）</option>`).join('');
}
async function load() {
  const j = await api(`/__map/load?map=${S.id}`);
  const rows = (t) => t.replace(/\r/g, '').split('\n').filter((l) => l.length > 0);
  S.L = rows(j.layout).map((r) => r.split(''));
  S.H = S.L.length; S.W = S.L[0].length;
  S.Hm = heightRows(j.height, S.W);
  const [{ objs, header }, surfaces] = await Promise.all([parseObjects(j.objects), parseSurfaces(j.surfaces)]);
  S.O = objs; S.objectsHeader = header;
  S.surfaces = surfaces; S.surfaceSource = j.surfaces ?? ''; S.surfaceSel = null;
  abortSurfaceDrag();
  S.undo = []; S.redo = []; S.edit = null;
  S.sel = null; S.floating = null; S.objSel = [];
  S.dirty = false; S.gridDirty = false; S.objDirty = false; S.surfaceDirty = false;
  S.revision++;
  fitView();
  S.onChange();
  runCheck();
}

// ---------- 存檔 ----------
async function save() {
  const msg = $('save-msg');
  const revision = S.revision;
  try {
    const result = await api('/__map/save', {
      map: S.id,
      ...(S.gridDirty ? { layout: textOf(S.L), height: heightText(S.Hm) } : {}),
      objects: S.objDirty ? serializeObjects(S.O, S.objectsHeader, S.info.name) : undefined,
      ...(S.surfaceDirty ? { surfaces: S.surfaces, surfaceBase: S.surfaceSource } : {}),
    });
    if (result.surfacesText != null) S.surfaceSource = result.surfacesText;
    if (S.revision === revision) S.dirty = S.gridDirty = S.objDirty = S.surfaceDirty = false;
    msg.textContent = `已存回專案（${new Date().toLocaleTimeString()}）`;
    return true;
  } catch (e) {
    msg.textContent = `存檔失敗：${e.message}`;
    return false;
  } finally {
    redraw();
  }
}
function download() {
  const files = [['layout.txt', textOf(S.L)], ['height.txt', heightText(S.Hm)], ['objects.js', serializeObjects(S.O, S.objectsHeader, S.info.name)]];
  if (S.surfaces.platforms.length || S.surfaceDirty) files.push(['surfaces.js', serializeSurfaces(S.surfaces)]);
  for (const [name, text] of files) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = name;
    a.click();
    URL.revokeObjectURL(a.href);
  }
}
async function playtest() {
  const platform = S.mode === 'surfaces' ? selectedPlatform() : null;
  const rect = platform?.rects[S.surfaceSel.rectIndex];
  const at = S.hover && inb(...S.hover) ? S.hover : rect
    ? [rect[0] + Math.floor(rect[2] / 2), rect[1] + Math.floor(rect[3] / 2)] : viewCenter();
  const [x, z] = at;
  const level = platform?.rects.some(([a, b, w, d]) => x >= a && x < a + w && z >= b && z < b + d)
    ? `&level=${platform.level}` : '';
  if (S.dirty && !(await save())) return;
  open(`/?test=${S.id}&x=${x}&y=${z}${level}`, '_blank');
}

// ---------- 視角 ----------
function resize() {
  const r = cv.getBoundingClientRect();
  cv.width = r.width * devicePixelRatio;
  cv.height = r.height * devicePixelRatio;
  redraw();
}
function fitView() {
  const r = cv.getBoundingClientRect();
  S.zoom = Math.max(1, Math.min(r.width / S.W, r.height / S.H));
  S.ox = (S.W - r.width / S.zoom) / 2;
  S.oy = (S.H - r.height / S.zoom) / 2;
}
function centerOn(x, y, zoomIn = true) {
  const r = cv.getBoundingClientRect();
  if (zoomIn) S.zoom = Math.max(S.zoom, 14);
  S.ox = x + 0.5 - r.width / S.zoom / 2;
  S.oy = y + 0.5 - r.height / S.zoom / 2;
}
function viewCenter() {
  const r = cv.getBoundingClientRect();
  return [Math.floor(S.ox + r.width / S.zoom / 2), Math.floor(S.oy + r.height / S.zoom / 2)];
}
const toWorld = (e) => {
  const r = cv.getBoundingClientRect();
  return [S.ox + (e.clientX - r.left) / S.zoom, S.oy + (e.clientY - r.top) / S.zoom];
};

// ---------- 介面 ----------
function updateStatus() {
  const h = S.hover;
  let s = `${S.W}×${S.H}　縮放 ${S.zoom.toFixed(1)}`;
  if (h && inb(h[0], h[1])) {
    const l = S.L[h[1]][h[0]], hc = S.Hm[h[1]][h[0]];
    const level = heightLevel(hc);
    s += `　(${h[0]}, ${h[1]})　${FLOOR_NAMES[l] || WALL_NAMES[l] || l} '${l}'　高度 ${level >= 0 ? `${level} 層` : `'${hc}'`}`;
    const A = S.analysis;
    if (A && A.district.length === S.W * S.H) { const d = S.O.DISTRICTS[A.district[h[1] * S.W + h[0]]]; if (d) s += `　${d.name}`; }
  }
  if (S.mode === 'height' && heightLevel(S.brush.height) >= 0) s += `　筆刷 ${S.level} 層`;
  if (S.sel) s += `　選取 ${S.sel.x1 - S.sel.x0 + 1}×${S.sel.y1 - S.sel.y0 + 1}`;
  if (S.dirty) s += '　● 未存檔';
  $('status').textContent = s;
  const fb = $('floatbar');
  if (S.floating) {
    fb.style.display = 'block';
    fb.textContent = `擺放${S.floating.name ? `印章「${S.floating.name}」` : '剪貼簿'}（${S.floating.w}×${S.floating.h}）：R 旋轉　H 左右翻　V 上下翻　左鍵放下　右鍵／Esc 結束`;
  } else fb.style.display = 'none';
}
function buildPalette() {
  const box = $('palette');
  box.innerHTML = '';
  $('height-level').hidden = S.mode !== 'height';
  $('level').value = $('level-range').value = S.level;
  $('palette-title').textContent = S.mode === 'objects' ? '物件' : '筆刷';
  const list = S.mode === 'layout' ? LAYOUT_BRUSHES : S.mode === 'height' ? [...usedLevels(), ...HEIGHT_BRUSHES] : OBJECT_TYPES.map((t) => ({ ch: t.id, name: t.name, color: t.color }));
  for (const b of list) {
    const el = document.createElement('div');
    el.className = 'chip' + (S.brush[S.mode] === b.ch ? ' on' : '');
    const color = b.color || (S.mode === 'layout' ? layoutColor(b.ch) : heightColor(b.ch));
    el.innerHTML = `<span class="sw" style="background:${color}"></span>${b.name}${S.mode !== 'objects' && !b.noCode && !b.ch.startsWith('@') ? ` <code>${b.ch}</code>` : ''}`;
    el.title = b.name;
    el.onclick = () => setBrush(b.ch);
    box.appendChild(el);
  }
}
function setBrush(ch) {
  S.brush[S.mode] = ch;
  if (S.mode === 'height' && heightLevel(ch) >= 0) S.level = heightLevel(ch);
  buildPalette();
  redraw();
}
const setLevel = (n) => setBrush(levelCell(Math.round(n) || 0));
/** 選取範圍的地面整片加高或降低 */
function raiseSel(d) {
  if (!S.sel) { flash('先用「選取」工具框出要調整高度的範圍'); return; }
  beginEdit();
  raiseCells(rectCells(S.sel), d);
  if (commitEdit()) flash(`選取範圍${d > 0 ? '加高' : '降低'} 1 層`);
}
function setMode(m) {
  if (m !== S.mode) { endFloating(); abortSurfaceDrag(); preview = {}; }
  S.mode = m;
  for (const k of ['layout', 'height', 'objects', 'surfaces']) $(`mode-${k}`).classList.toggle('on', m === k);
  const obj = m === 'objects';
  const surfaces = m === 'surfaces';
  $('sec-tools').hidden = obj || surfaces; $('sec-clip').hidden = obj || surfaces; $('sec-stamps').hidden = obj || surfaces;
  $('sec-objprops').hidden = !obj;
  $('sec-surfaces').hidden = !surfaces;
  $('palette-title').hidden = surfaces; $('palette').hidden = surfaces; $('height-level').hidden = m !== 'height';
  if (!surfaces) buildPalette();
  else renderSurfaceProps();
  renderProps();
  rebuildBase();
  redraw();
}
function setTool(t) {
  S.tool = t;
  for (const b of document.querySelectorAll('[data-tool]')) b.classList.toggle('on', b.dataset.tool === t);
  redraw();
}
function setSize(n) {
  S.size = Math.max(1, Math.min(25, n));
  $('size').value = S.size; $('size-v').textContent = S.size;
  redraw();
}
function pick(x, y) {
  if (!inb(x, y)) return;
  setBrush(gridOf(S.mode)[y][x]);
}

function renderErrors() {
  const A = S.analysis, box = $('errors');
  box.innerHTML = '';
  const errs = A.errors.filter((e) => e.level === 'error'), warns = A.errors.filter((e) => e.level === 'warn');
  const pct = A.open ? ((A.reachN / A.open) * 100).toFixed(1) : 0;
  $('err-sum').textContent = `錯誤 ${errs.length}　警告 ${warns.length}`;
  const head = document.createElement('p');
  head.className = 'help';
  head.style.margin = '0 0 4px';
  head.textContent = `從出生點走得到 ${pct}% 的可走格子。物件：道具 ${A.counts.PROPS}、箱子 ${A.counts.CRATES}、敵人點 ${A.counts.ENEMY_SPAWNS}、Boss 點 ${A.counts.BOSS_SPAWNS}、出生點 ${A.counts.PLAYER_SPAWNS}、撤離點 ${A.counts.EXTRACTS}、門 ${A.counts.DOORS}、擺放點 ${A.counts.ITEM_SPOTS}`;
  box.appendChild(head);
  if (!A.errors.length) { box.appendChild(Object.assign(document.createElement('span'), { className: 'ok', textContent: '沒有錯誤' })); return; }
  for (const e of [...errs, ...warns].slice(0, 300)) {
    const div = document.createElement('div');
    if (e.level === 'warn') div.className = 'warn';
    div.textContent = e.msg;
    const m = e.msg.match(/\((\d+), (\d+)\)/);
    if (m) div.onclick = () => { centerOn(+m[1], +m[2]); redraw(); };
    box.appendChild(div);
  }
  if (A.errors.length > 300) box.appendChild(Object.assign(document.createElement('div'), { textContent: `…還有 ${A.errors.length - 300} 個` }));
}
const CRATE_SHORT = { crate: '木', medical: '醫', weapon: '武', safe: '保' };
function renderStats() {
  const A = S.analysis, box = $('stats');
  if (!A.stats.length) { box.innerHTML = '<div class="help">還沒有分區（物件模式放「分區名稱」）</div>'; return; }
  const rows = A.stats.map((s, k) => {
    const crates = Object.entries(s.crates).map(([kind, n]) => `${CRATE_SHORT[kind] || kind}${n}`).join(' ');
    const dens = s.area ? ((s.crateN / s.area) * 1000).toFixed(1) : '0';
    return `<tr class="click" data-k="${k}" title="${crates || '沒有箱子'}"><td>${s.name}</td><td>${s.area}</td><td>${s.crateN}</td><td>${dens}</td><td>${s.enemies}${s.guards ? `+${s.guards}` : ''}</td><td>${s.extracts}</td><td>${s.spawns}</td></tr>`;
  });
  box.innerHTML = `<table><tr><th>分區</th><th title="可走格數">面積</th><th>箱</th><th title="每千格箱子數">密度</th><th title="敵人點＋衛兵隊長點">敵</th><th title="撤離點">撤</th><th title="玩家出生點">生</th></tr>${rows.join('')}</table>`;
  for (const tr of box.querySelectorAll('tr.click')) tr.onclick = () => { const d = S.O.DISTRICTS[+tr.dataset.k]; centerOn(d.x, d.y, false); redraw(); };
}

// ---------- 選取與剪貼簿 ----------
const pasteOpt = () => ({
  layout: $('paste-layout').checked, height: $('paste-height').checked, relative: $('paste-relative').checked,
  objects: $('paste-objects').checked, wallsOnly: $('paste-walls').checked,
});
function copySel() { if (S.sel) { S.clip = copyRegion(S.sel); flash(`已複製 ${S.clip.w}×${S.clip.h}`); } }
function fillSel() {
  if (!S.sel || S.mode === 'objects') return;
  beginEdit();
  applyBrush(rectCells(S.sel), newStroke(S.sel.x0, S.sel.y0));
  commitEdit();
}
function cutSel() { if (S.sel) { copySel(); fillSel(); } }
function startPaste(clip) {
  if (!clip) return;
  if (S.mode === 'objects') setMode('layout');
  S.floating = cloneObjs(clip);
  redraw();
}
function endFloating() { if (S.floating) { S.floating = null; redraw(); } }
function placeFloating() {
  const fl = S.floating;
  if (!fl || !S.hover) return;
  const [ox, oy] = floatOrigin(fl, S.hover[0], S.hover[1]);
  beginEdit();
  pasteClip(fl, ox, oy, pasteOpt());
  if (!commitEdit()) cancelEdit();
}
function transformFloating(kind) { if (S.floating) { S.floating = transformClip(S.floating, kind); redraw(); } }
function flash(text) { $('save-msg').textContent = text; }

// ---------- 建築印章 ----------
let stamps = [];
async function loadStamps() {
  try { stamps = (await api('/__map/stamps')).stamps.map((s) => ({ ...s, Hm: heightRows(s.Hm.join('\n'), s.w) })); } catch { stamps = []; }
  renderStamps();
}
async function saveStamps() {
  try { await api('/__map/stamps', { stamps: stamps.map((s) => ({ ...s, Hm: heightText(s.Hm).trimEnd().split('\n') })) }); } catch (e) { flash(`印章存檔失敗：${e.message}`); }
  renderStamps();
}
function renderStamps() {
  const box = $('stamps');
  box.innerHTML = '';
  $('stamps-empty').style.display = stamps.length ? 'none' : '';
  stamps.forEach((st, n) => {
    const el = document.createElement('div');
    el.className = 'stamp';
    el.title = `${st.name}（${st.w}×${st.h}）`;
    const c = document.createElement('canvas');
    c.width = st.w; c.height = st.h;
    const g = c.getContext('2d');
    for (let y = 0; y < st.h; y++) for (let x = 0; x < st.w; x++) {
      if (st.L[y][x] === ' ') continue;
      g.fillStyle = layoutColor(st.L[y][x]); g.fillRect(x, y, 1, 1);
    }
    el.append(c, Object.assign(document.createElement('div'), { textContent: st.name }));
    const x = Object.assign(document.createElement('span'), { className: 'x', textContent: '×', title: '刪除印章' });
    x.onclick = (e) => { e.stopPropagation(); if (confirm(`刪除印章「${st.name}」？`)) { stamps.splice(n, 1); saveStamps(); } };
    el.append(x);
    el.onclick = () => startPaste(st);
    box.appendChild(el);
  });
}
async function saveStamp() {
  if (!S.sel) { flash('先用「選取」工具框出要存的範圍'); return; }
  const v = await ask('存成印章', [{ key: 'name', label: '名稱', value: `建築 ${stamps.length + 1}` }]);
  if (!v) return;
  stamps.push({ name: v.name || `建築 ${stamps.length + 1}`, ...copyRegion(S.sel) });
  saveStamps();
}

// ---------- 對話框 ----------
/** 簡單表單：fields [{ key, label, value, type?, options? }] → 值或 null（取消） */
function ask(title, fields, okText = '確定') {
  const dlg = $('dlg'), form = $('dlg-form');
  form.innerHTML = `<h4>${title}</h4>` + fields.map((f) => {
    const input = f.options
      ? `<select name="${f.key}">${Object.entries(f.options).map(([v, n]) => `<option value="${v}" ${v === String(f.value) ? 'selected' : ''}>${n}</option>`).join('')}</select>`
      : `<input name="${f.key}" type="${f.type || 'text'}" value="${String(f.value ?? '').replace(/"/g, '&quot;')}">`;
    return `<label><span>${f.label}</span>${input}</label>`;
  }).join('') + `<div class="row"><button value="cancel" formnovalidate>取消</button><button value="ok" class="on">${okText}</button></div>`;
  for (const el of form.querySelectorAll('input,select')) el.addEventListener('keydown', (e) => e.stopPropagation());
  dlg.showModal();
  form.querySelector('input,select')?.focus();
  return new Promise((res) => {
    dlg.onclose = () => {
      if (dlg.returnValue !== 'ok') return res(null);
      res(Object.fromEntries(fields.map((f) => [f.key, form.elements[f.key].value.trim()])));
    };
  });
}
const OUTSIDE = { none: '什麼都不畫', sea: '一整片海' };
/** 要離開這張地圖前：有未存檔的修改就問要不要先存（取消＝不離開） */
async function saveBeforeLeave() {
  if (!S.dirty) return true;
  if (!confirm('目前的地圖有未存檔的修改，要先存檔嗎？（取消＝不繼續）')) return false;
  return save();
}
async function newMap(copy) {
  if (!(await saveBeforeLeave())) return;
  const fields = [
    { key: 'id', label: '代號（英文小寫）', value: copy ? `${S.id}2` : '' },
    { key: 'name', label: '名稱', value: copy ? `${S.info.name}（複製）` : '' },
  ];
  if (!copy) fields.push(
    { key: 'W', label: '寬（格）', value: 240, type: 'number' },
    { key: 'H', label: '高（格）', value: 184, type: 'number' },
    { key: 'fill', label: '地面字元', value: '.' },
    { key: 'level', label: `高度（0～${MAX_HEIGHT_LEVEL} 層）`, value: 2, type: 'number' },
    { key: 'outside', label: '地圖外面', value: 'none', options: OUTSIDE },
  );
  const v = await ask(copy ? `複製「${S.info.name}」` : '新增地圖', fields, copy ? '複製' : '建立');
  if (!v) return;
  try {
    await api('/__map/create', copy ? { ...v, copyFrom: S.id } : v);
    S.dirty = false;
    location.search = `?map=${v.id}`;
  } catch (e) { alert(e.message); }
}
async function mapSettings() {
  const m = S.info;
  const v = await ask(`地圖設定：${m.id}`, [
    { key: 'name', label: '名稱', value: m.name },
    { key: 'desc', label: '說明', value: m.desc || '' },
    { key: 'raidMin', label: '戰局時間（分）', value: Math.round((m.raidTime || 900) / 60), type: 'number' },
    { key: 'enemyCount', label: '敵人數量', value: m.enemyCount ?? 45, type: 'number' },
    { key: 'outside', label: '地圖外面', value: m.outside || 'none', options: OUTSIDE },
  ]);
  if (!v) return;
  try {
    const j = await api('/__map/settings', { id: m.id, name: v.name, desc: v.desc, raidTime: +v.raidMin * 60, enemyCount: v.enemyCount, outside: v.outside });
    S.maps = j.maps; S.info = S.maps.find((x) => x.id === S.id);
    fillMapSelect();
    flash('地圖設定已存檔');
  } catch (e) { alert(e.message); }
}
async function resizeDialog() {
  const v = await ask(`改尺寸（現在 ${S.W}×${S.H}）：正數＝往外加、負數＝裁掉`, [
    { key: 'top', label: '北邊（上）', value: 0, type: 'number' },
    { key: 'bottom', label: '南邊（下）', value: 0, type: 'number' },
    { key: 'left', label: '西邊（左）', value: 0, type: 'number' },
    { key: 'right', label: '東邊（右）', value: 0, type: 'number' },
    { key: 'fill', label: '新格子的配置', value: S.L[0][0] },
    { key: 'level', label: `新格子的高度（0～${MAX_HEIGHT_LEVEL} 層）`, value: Math.max(0, heightLevel(S.Hm[0][0])), type: 'number' },
  ], '套用');
  if (!v) return;
  try {
    touchGrid();
    resizeMap(+v.top || 0, +v.bottom || 0, +v.left || 0, +v.right || 0, v.fill || '.', v.level || '0');
    S.sel = null;
    commitEdit();
    fitView();
    redraw();
  } catch (e) { cancelEdit(); alert(e.message); }
}

// ---------- 按鈕 ----------
$('map-select').onchange = (e) => {
  if (S.dirty && !confirm('還沒存檔，確定要換地圖？')) { e.target.value = S.id; return; }
  location.search = `?map=${e.target.value}`;
};
$('map-new').onclick = () => newMap(false);
$('map-copy').onclick = () => newMap(true);
$('map-settings').onclick = mapSettings;
$('map-resize').onclick = resizeDialog;
for (const k of ['layout', 'height', 'objects', 'surfaces']) $(`mode-${k}`).onclick = () => setMode(k);
for (const b of document.querySelectorAll('[data-tool]')) b.onclick = () => setTool(b.dataset.tool);
$('size').oninput = (e) => setSize(+e.target.value);
for (const id of ['level', 'level-range']) {
  $(id).max = MAX_HEIGHT_LEVEL;
  $(id).oninput = (e) => { if (e.target.value !== '') setLevel(+e.target.value); };
}
$('level').onchange = (e) => { e.target.value = S.level; }; // 清空後離開時補回目前的層數
$('level').onkeydown = (e) => { if (e.key === 'Enter') e.target.blur(); };
const VIEW_BOXES = { 'show-edges': 'edges', 'show-grid': 'showGrid', 'show-objects': 'showObjects', 'show-surfaces': 'showSurfaces', 'show-shade': 'shade', 'show-overlay': 'overlay', 'show-gaps': 'gaps', 'show-unreach': 'unreachable', 'show-districts': 'districts' };
for (const [id, key] of Object.entries(VIEW_BOXES)) $(id).onchange = (e) => { view[key] = e.target.checked; rebuildBase(); redraw(); };
$('save').onclick = save;
$('download').onclick = download;
$('playtest').onclick = playtest;
$('reload').onclick = () => { if (!S.dirty || confirm('放棄未存檔的修改並重新讀取？')) load(); };
$('sel-copy').onclick = copySel;
$('sel-cut').onclick = cutSel;
$('sel-paste').onclick = () => startPaste(S.clip);
$('sel-fill').onclick = fillSel;
$('sel-none').onclick = () => { S.sel = null; redraw(); };
$('stamp-save').onclick = saveStamp;
initProps(redraw);
initSurfaceEditor(redraw);

// ---------- 滑鼠 ----------
let panning = null, spaceDown = false;
let stroke = null;   // 筆刷這一筆 { done, flat, seed, last }
let dragTool = null; // 直線／矩形／選取拖曳中 { x0, y0, x1, y1 }
const newStroke = (x, y) => ({ done: new Set(), flat: inb(x, y) && heightLevel(S.Hm[y][x]) >= 0 ? S.Hm[y][x] : '00', seed: (Math.random() * 10000) | 0 });

cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('pointerdown', (e) => {
  if (!S.L) return;
  cv.setPointerCapture(e.pointerId);
  const [fx, fy] = toWorld(e), x = Math.floor(fx), y = Math.floor(fy);
  if (e.button === 1 || (e.button === 0 && spaceDown)) { panning = { sx: e.clientX, sy: e.clientY, ox: S.ox, oy: S.oy }; return; }
  if (e.button === 2) {
    if (S.mode === 'surfaces') return;
    if (S.floating) { endFloating(); return; }
    if (S.mode === 'objects') {
      const hit = hitTest(fx, fy);
      if (hit) {
        const id = hit.k === 'PROPS' ? hit.o[0] : hit.k === 'CRATES' ? hit.o[2] : hit.k === 'ENEMY_SPAWNS' ? (hit.o[2] ? 'guard' : 'enemy') : hit.k === 'BOSS_SPAWNS' ? 'boss'
          : { PLAYER_SPAWNS: 'spawn', EXTRACTS: 'extract', DISTRICTS: 'district' }[hit.k];
        S.brush.objects = id; buildPalette();
      }
      return;
    }
    pick(x, y);
    return;
  }
  if (e.button !== 0) return;
  if (S.mode === 'surfaces') { surfacePointerDown(x, y); preview = { surface: surfacePointerMove(x, y) }; redraw(); return; }
  if (S.mode === 'objects') { objPointerDown(e, x, y, fx, fy); redraw(); return; }
  if (S.floating) { placeFloating(); return; }
  switch (S.tool) {
    case 'pick': pick(x, y); return;
    case 'brush':
      beginEdit();
      stroke = { ...newStroke(x, y), last: [x, y] };
      applyBrush(brushCells(x, y), stroke);
      rebuildBase();
      break;
    case 'fill':
      beginEdit();
      applyBrush(floodCells(x, y, S.mode), newStroke(x, y));
      commitEdit();
      return;
    default: // line、rect、hollow、select
      dragTool = { x0: x, y0: y, x1: x, y1: y };
      updateDragPreview();
  }
  redraw();
});
function updateDragPreview() {
  const d = dragTool;
  if (S.tool === 'line') preview = { cells: thickLine(d.x0, d.y0, d.x1, d.y1) };
  else if (S.tool === 'rect' || S.tool === 'hollow') preview = { cells: rectCells(d, S.tool === 'hollow') };
  else if (S.tool === 'select') preview = { box: d };
}
cv.addEventListener('pointermove', (e) => {
  if (panning) {
    S.ox = panning.ox - (e.clientX - panning.sx) / S.zoom;
    S.oy = panning.oy - (e.clientY - panning.sy) / S.zoom;
    redraw();
    return;
  }
  const [fx, fy] = toWorld(e), x = Math.floor(fx), y = Math.floor(fy);
  const moved = !S.hover || S.hover[0] !== x || S.hover[1] !== y;
  S.hover = [x, y];
  if (S.mode === 'surfaces') {
    preview = { surface: surfacePointerMove(x, y) };
    redraw();
    return;
  }
  if (S.mode === 'objects') {
    if (objDragging()) {
      const box = objPointerMove(x, y, fx, fy);
      preview = box ? { box } : {};
    } else preview = { ghost: hitTest(fx, fy) ? null : ghostCells(x, y) };
    redraw();
    return;
  }
  if (!moved) return;
  if (stroke) {
    applyBrush(thickLine(stroke.last[0], stroke.last[1], x, y), stroke);
    stroke.last = [x, y];
    rebuildBase();
  }
  if (dragTool) { dragTool.x1 = x; dragTool.y1 = y; updateDragPreview(); }
  redraw();
});
cv.addEventListener('pointerup', () => {
  if (panning) { panning = null; return; }
  if (S.mode === 'surfaces') { surfacePointerUp(); preview = {}; redraw(); return; }
  if (S.mode === 'objects') { objPointerUp(); preview = {}; redraw(); return; }
  if (stroke) { stroke = null; commitEdit(); }
  if (dragTool) {
    const d = dragTool;
    dragTool = null;
    if (S.tool === 'select') {
      S.sel = d.x0 === d.x1 && d.y0 === d.y1 ? null : normRect(d);
      if (S.sel) S.sel = { x0: Math.max(0, S.sel.x0), y0: Math.max(0, S.sel.y0), x1: Math.min(S.W - 1, S.sel.x1), y1: Math.min(S.H - 1, S.sel.y1) };
    } else {
      beginEdit();
      applyBrush(preview.cells || [], newStroke(d.x0, d.y0));
      commitEdit();
    }
    preview = {};
  }
  redraw();
});
cv.addEventListener('pointercancel', () => {
  if (S.mode !== 'surfaces') return;
  abortSurfaceDrag();
  preview = {};
  renderSurfaceProps();
  redraw();
});
cv.addEventListener('pointerleave', () => { S.hover = null; if (S.mode === 'objects') preview = {}; redraw(); });
cv.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = cv.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const wx = S.ox + mx / S.zoom, wy = S.oy + my / S.zoom;
  S.zoom = Math.min(48, Math.max(0.5, S.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
  S.ox = wx - mx / S.zoom; S.oy = wy - my / S.zoom;
  redraw();
}, { passive: false });

// 小地圖：點或拖曳跳過去
const mini = $('mini');
let miniDrag = false;
const miniJump = (e) => {
  const r = mini.getBoundingClientRect();
  centerOn(((e.clientX - r.left) / r.width) * S.W, ((e.clientY - r.top) / r.height) * S.H, false);
  redraw();
};
mini.addEventListener('pointerdown', (e) => { miniDrag = true; mini.setPointerCapture(e.pointerId); miniJump(e); });
mini.addEventListener('pointermove', (e) => { if (miniDrag) miniJump(e); });
mini.addEventListener('pointerup', () => { miniDrag = false; });

// ---------- 鍵盤 ----------
addEventListener('keydown', (e) => {
  const tag = e.target.tagName;
  if ((tag === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') || tag === 'SELECT' || $('dlg').open) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && (k === 'z' || k === 'y')) {
    e.preventDefault();
    if (S.mode === 'surfaces') { abortSurfaceDrag(); preview = {}; renderSurfaceProps(); }
    if (k === 'y' || e.shiftKey) redo();
    else undo();
    redraw();
    return;
  }
  if (ctrl && k === 's') { e.preventDefault(); save(); return; }
  if (e.code === 'Space') { spaceDown = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
  if (e.key === 'Tab') { e.preventDefault(); setMode({ layout: 'height', height: 'objects', objects: 'surfaces', surfaces: 'layout' }[S.mode]); return; }
  if (['1', '2', '3', '4'].includes(k)) { setMode(['layout', 'height', 'objects', 'surfaces'][+k - 1]); return; }
  if (e.key === 'Home') { fitView(); redraw(); return; }
  if (k === 'p') { playtest(); return; }
  if (k === '[') { setSize(S.size - 1); return; }
  if (k === ']') { setSize(S.size + 1); return; }
  if (S.mode === 'surfaces') {
    if (surfaceKey(e)) { e.preventDefault(); preview = {}; redraw(); }
    return;
  }
  if (S.mode === 'objects') {
    if (objKey(e)) { e.preventDefault(); redraw(); }
    return;
  }
  const step = { Equal: 1, NumpadAdd: 1, Minus: -1, NumpadSubtract: -1 }[e.code];
  if (S.mode === 'height' && step && !ctrl) {
    e.preventDefault();
    if (e.altKey) raiseSel(step);
    else setLevel(S.level + step);
    return;
  }
  if (S.floating) {
    if (k === 'r') return transformFloating('rot');
    if (k === 'h') return transformFloating('fh');
    if (k === 'v' && !ctrl) return transformFloating('fv');
    if (e.key === 'Escape') return endFloating();
  }
  if (ctrl && k === 'c') { e.preventDefault(); copySel(); return; }
  if (ctrl && k === 'x') { e.preventDefault(); cutSel(); return; }
  if (ctrl && k === 'v') { e.preventDefault(); startPaste(S.clip); return; }
  if (e.key === 'Delete' || e.key === 'Backspace') { fillSel(); return; }
  if (e.key === 'Escape') { S.sel = null; redraw(); return; }
  const tool = { b: 'brush', l: 'line', r: 'rect', o: 'hollow', f: 'fill', s: 'select', i: 'pick' }[k];
  if (tool && !ctrl) setTool(tool);
});
addEventListener('keyup', (e) => { if (e.code === 'Space') { spaceDown = false; cv.style.cursor = ''; } });
addEventListener('beforeunload', (e) => { if (S.dirty) e.preventDefault(); });
addEventListener('resize', resize);

// 開發時讓主控台／測試腳本看得到編輯器狀態
window.__editor = { S, redraw, centerOn };

// ---------- 開始 ----------
(async () => {
  try {
    await loadMapList();
    resize();
    setMode('layout');
    await Promise.all([load(), loadStamps()]);
  } catch (e) {
    $('save-msg').textContent = `讀取失敗：${e.message}`;
    console.error(e);
  }
})();
