import { GAP_LEVELS, heightLevel, MAX_HEIGHT_LEVEL, VOID_CHARS } from '../data/terrain.js';
import { SURFACE_EDGES, validateSurfaces } from '../data/surfaces.js';
import { S, inb, cloneObjs, touchSurfaces, commitEdit } from './state.js';

const $ = (id) => document.getElementById(id);
const STYLES = { timber: '木樓板', stone: '石樓板', suspension: '吊橋', roof: '屋頂' };
let addStyle = null;
let drag = null;
let refresh = () => {};

export function selectedPlatform() {
  return S.surfaces.platforms.find((p) => p.id === S.surfaceSel?.id);
}

const styleOf = (p) => p.style || (p.material === 'timber' ? 'timber' : 'stone');
const hint = (text) => { $('surface-hint').textContent = text; };
function applyStyle(p, style) {
  delete p.style;
  delete p.material;
  if (style === 'roof' || style === 'suspension') p.style = style;
  if (style === 'timber' || style === 'suspension') p.material = 'timber';
}

function selectPlatform(p, rectIndex = 0) {
  S.surfaceSel = p ? { id: p.id, rectIndex } : null;
  renderSurfaceProps();
  refresh();
}

export function renderSurfaceProps() {
  const form = $('surface-form');
  const p = selectedPlatform();
  const select = $('surface-select');
  select.replaceChildren(new Option('選取樓板', ''));
  for (const platform of S.surfaces.platforms) {
    select.add(new Option(`${platform.id} · ${STYLES[styleOf(platform)]} · ${platform.level} 層`, platform.id));
  }
  select.value = p?.id ?? '';
  form.hidden = !p;
  $('add-platform').classList.toggle('on', addStyle === 'timber');
  $('add-bridge').classList.toggle('on', addStyle === 'suspension');
  if (!p) return;
  const part = $('surface-part');
  part.replaceChildren(...p.rects.map((_, i) => new Option(`第 ${i + 1} 個矩形`, String(i))));
  S.surfaceSel.rectIndex = Math.min(S.surfaceSel.rectIndex, p.rects.length - 1);
  part.value = S.surfaceSel.rectIndex;
  $('surface-part-row').hidden = p.rects.length < 2;
  const [x, z, width, depth] = p.rects[S.surfaceSel.rectIndex];
  for (const [key, value] of Object.entries({ x, z, width, depth, level: p.level, thickness: p.thickness, style: styleOf(p) })) {
    form.elements.namedItem(key).value = value;
  }
  for (const el of form.querySelectorAll('[name=edge]')) {
    el.checked = S.surfaces.floorLinks.some((link) => link.platform === p.id && link.edge === el.value);
  }
}

function saveChanges(next) {
  try {
    validateSurfaces(next, S.W, S.H);
  } catch (e) {
    hint(e.message);
    return false;
  }
  touchSurfaces();
  S.surfaces = next;
  commitEdit();
  return true;
}

function arm(style) {
  abortSurfaceDrag();
  addStyle = style;
  hint(`在地圖上拖曳，框出${STYLES[style]}的範圍。`);
  renderSurfaceProps();
  refresh();
}

export function initSurfaceEditor(redraw) {
  refresh = redraw;
  $('add-platform').onclick = () => arm('timber');
  $('add-bridge').onclick = () => arm('suspension');
  $('delete-surface').onclick = deletePlatform;
  $('surface-select').onchange = (e) => {
    abortSurfaceDrag();
    selectPlatform(S.surfaces.platforms.find((p) => p.id === e.target.value));
  };
  $('surface-part').onchange = (e) => {
    const p = selectedPlatform();
    if (p) selectPlatform(p, +e.target.value);
  };
  const form = $('surface-form');
  form.elements.namedItem('level').max = MAX_HEIGHT_LEVEL;
  form.onsubmit = (e) => {
    e.preventDefault();
    const selected = selectedPlatform();
    if (!selected) return;
    const data = new FormData(form);
    const next = cloneObjs(S.surfaces);
    const p = next.platforms.find((item) => item.id === selected.id);
    p.rects[S.surfaceSel.rectIndex] = ['x', 'z', 'width', 'depth'].map((k) => Number(data.get(k)));
    p.level = Number(data.get('level'));
    p.thickness = Number(data.get('thickness'));
    if (styleOf(p) !== data.get('style')) applyStyle(p, data.get('style'));
    const edges = data.getAll('edge');
    const previous = next.floorLinks.filter((link) => link.platform === p.id).map((link) => link.edge);
    if (previous.length !== edges.length || edges.some((edge) => !previous.includes(edge))) {
      next.floorLinks = next.floorLinks.filter((link) => link.platform !== p.id);
      next.floorLinks.push(...edges.map((edge) => ({ platform: p.id, edge })));
    }
    if (saveChanges(next)) hint('樓板設定已套用。');
  };
}

function hitPlatform(x, z) {
  let hit = null;
  for (const p of S.surfaces.platforms) {
    const i = p.rects.findIndex(([a, b, w, d]) => x >= a && x < a + w && z >= b && z < b + d);
    if (i >= 0 && (!hit || p.level >= hit.p.level)) hit = { p, i };
  }
  return hit;
}

export function surfacePointerDown(x, z) {
  if (!inb(x, z)) return;
  if (addStyle) {
    drag = { x, z, rects: [[x, z, 1, 1]], style: addStyle };
    return;
  }
  const hit = hitPlatform(x, z);
  selectPlatform(hit?.p, hit?.i);
  if (hit) drag = { x, z, rects: hit.p.rects, source: hit.p.rects, id: hit.p.id };
}

export function surfacePointerMove(x, z) {
  if (!drag) return null;
  const { x: startX, z: startZ, source } = drag;
  if (source) {
    const minX = Math.min(...source.map((r) => r[0])), minZ = Math.min(...source.map((r) => r[1]));
    const maxX = Math.max(...source.map(([a, , w]) => a + w)), maxZ = Math.max(...source.map(([, b, , d]) => b + d));
    const dx = Math.max(-minX, Math.min(S.W - maxX, x - startX));
    const dz = Math.max(-minZ, Math.min(S.H - maxZ, z - startZ));
    drag.rects = source.map(([a, b, w, d]) => [a + dx, b + dz, w, d]);
  } else {
    x = Math.max(0, Math.min(S.W - 1, x));
    z = Math.max(0, Math.min(S.H - 1, z));
    drag.rects = [[Math.min(x, startX), Math.min(z, startZ), Math.abs(x - startX) + 1, Math.abs(z - startZ) + 1]];
  }
  return drag;
}

/** 吊橋是不是東西向：預設沿長邊；長邊兩頭懸空（水、深淵或低地）、短邊兩頭才有岸時改沿短邊 */
function bridgeAlongX([x, z, w, d]) {
  const middleX = x + Math.floor(w / 2), middleZ = z + Math.floor(d / 2);
  // 較低那一頭的高度：水和深淵算 -Infinity，階梯、斜坡與圖外不確定，算 NaN
  const bank = (ends) => Math.min(...ends.map(([a, b]) => {
    if (!inb(a, b)) return NaN;
    if (VOID_CHARS.includes(S.L[b][a])) return -Infinity;
    const level = heightLevel(S.Hm[b][a]);
    return level < 0 ? NaN : level;
  }));
  const alongX = bank([[x - 1, middleZ], [x + w, middleZ]]), alongZ = bank([[middleX, z - 1], [middleX, z + d]]);
  return w >= d ? !(alongZ - alongX >= GAP_LEVELS) : alongX - alongZ >= GAP_LEVELS;
}

export function surfacePointerUp() {
  if (!drag) return;
  const moved = drag;
  drag = null;
  const next = cloneObjs(S.surfaces);
  if (moved.source) {
    const p = next.platforms.find((p) => p.id === moved.id);
    if (!p) return;
    p.rects = moved.rects;
    saveChanges(next);
    return;
  }
  const [x, z, w, d] = moved.rects[0];
  const isBridge = moved.style === 'suspension', alongX = bridgeAlongX(moved.rects[0]);
  const prefix = isBridge ? 'bridge' : 'platform';
  let n = 1;
  while (next.platforms.some((p) => p.id === `${prefix}-${n}`)) n++;
  const id = `${prefix}-${n}`;
  const middleX = x + Math.floor(w / 2), middleZ = z + Math.floor(d / 2);
  const ends = alongX ? [[x - 1, middleZ], [x + w, middleZ]] : [[middleX, z - 1], [middleX, z + d]];
  const heights = (isBridge ? ends : [[middleX, middleZ]]).map(([a, b]) => heightLevel(S.Hm[b]?.[a]));
  const level = Math.max(0, ...heights);
  const p = { id, rects: moved.rects, level, thickness: 0.35 };
  applyStyle(p, moved.style);
  next.platforms.push(p);
  if (isBridge) {
    const edges = alongX ? ['west', 'east'] : ['north', 'south'];
    next.floorLinks.push(...edges.map((edge) => ({ platform: id, edge })));
  }
  addStyle = null;
  if (saveChanges(next)) {
    selectPlatform(p);
    hint('已新增，請核對高度與接地邊。');
  }
}

export function abortSurfaceDrag() {
  addStyle = null;
  drag = null;
}

function deletePlatform() {
  const p = selectedPlatform();
  if (!p) return false;
  const next = {
    platforms: S.surfaces.platforms.filter((entry) => entry.id !== p.id),
    floorLinks: S.surfaces.floorLinks.filter((link) => link.platform !== p.id),
  };
  if (saveChanges(next)) {
    selectPlatform(null);
    hint('已刪除樓板，可用 Ctrl+Z 復原。');
  }
  return true;
}

export function surfaceKey(e) {
  if (e.key === 'Delete' || e.key === 'Backspace') return deletePlatform();
  if (e.key !== 'Escape') return false;
  abortSurfaceDrag();
  selectPlatform(null);
  return true;
}
