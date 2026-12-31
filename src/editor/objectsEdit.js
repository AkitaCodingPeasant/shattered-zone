/**
 * 地圖編輯器的物件模式：放置、選取、拖曳、旋轉、刪除道具／箱子／點位／分區，以及屬性面板。
 *   左鍵點空地＝放目前選的物件；點物件＝選取（Ctrl／Shift 加選），拖曳＝移動
 *   Shift＋拖曳空地＝框選；R 旋轉道具；Delete 刪除；方向鍵微調；Esc 取消選取
 */
import { S, OBJ, OBJECT_KEYS, PROP_KINDS, CRATE_KINDS, beginEdit, touchObjects, commitEdit, cancelEdit, cloneObjs, footprintSize } from './state.js';
import { OBJECT_NAMES, objBounds, fpOf } from './render.js';
import { footprintCells } from '../data/footprints.js';
import { PLACEABLE_BOSSES, chanceTotal, siteCells } from '../data/bossSites.js';
import { BOSS_NAMES, CAT_NAME, ITEMS } from '../data/items.js';
import { GROUND_LOOT } from '../data/groundLoot.js';
import { DEV_KEY_IDS, KEYS, DOOR_SIDES, DOOR_STYLES } from '../data/keys.js';

/** 同一位 Boss 還沒分配的機率 */
const chanceLeft = (boss) => Math.max(0, 100 - chanceTotal(S.O.BOSS_SPAWNS, boss));
/** 新 Boss 點的預設名稱：最近的分區 */
function nearestDistrict(x, y) {
  const far = (d) => Math.hypot(d.x - x, d.y - y);
  return S.O.DISTRICTS.reduce((a, b) => (a && far(a) <= far(b) ? a : b), null)?.name ?? '新地點';
}

/** 物件調色盤 */
export const OBJECT_TYPES = [
  ...PROP_KINDS.map((kind) => ({ id: kind, k: 'PROPS', name: OBJECT_NAMES[kind] || kind, color: '#c98a5a', make: (x, y) => [kind, x, y, 0] })),
  ...CRATE_KINDS.map((kind) => ({ id: kind, k: 'CRATES', name: OBJECT_NAMES[kind] || kind, color: '#d8463c', make: (x, y) => [x, y, kind] })),
  { id: 'enemy', k: 'ENEMY_SPAWNS', name: '敵人點', color: '#ff7a6a', make: (x, y) => [x, y] },
  { id: 'guard', k: 'ENEMY_SPAWNS', name: '衛兵隊長點', color: '#ff2a2a', make: (x, y) => [x, y, 'guard'] },
  // 放下後才在側欄選是哪位 Boss，選好時填入他剩餘的機率
  { id: 'boss', k: 'BOSS_SPAWNS', name: 'Boss', color: '#c77dff', make: (x, y) => ({ boss: '', name: nearestDistrict(x, y), x, y, chance: 0 }) },
  { id: 'door', k: 'DOORS', name: '上鎖的門', color: '#d6ab4e', make: (x, y) => ({ name: '上鎖的門', keys: [], x, y, w: 2, h: 1, style: 'wood' }) },
  { id: 'spot', k: 'ITEM_SPOTS', name: '物品擺放點', color: '#ffe04a', make: (x, y) => ({ x, y, loot: 'treasure', chance: 20 }) },
  { id: 'spawn', k: 'PLAYER_SPAWNS', name: '玩家出生點', color: '#5fb0ff', make: (x, y) => [x, y] },
  { id: 'extract', k: 'EXTRACTS', name: '撤離點', color: '#5dff8a', make: (x, y) => ({ x, y, name: `撤離點 ${S.O.EXTRACTS.length + 1}` }) },
  { id: 'district', k: 'DISTRICTS', name: '分區名稱', color: '#ebdfca', make: (x, y) => ({ name: '新分區', x, y }) },
];
const typeOf = (id) => OBJECT_TYPES.find((t) => t.id === id) || OBJECT_TYPES[0];
const COVER_KINDS = { '': '（依名稱）', sandbag: '沙包', wood: '木製路障', stone: '矮石牆', farm: '田園（石牆＋乾草堆）' };

/** 新物件的左上角：佔地範圍以滑鼠為中心 */
function anchorFor(type, cx, cy) {
  if (type.k === 'PROPS' || type.k === 'CRATES') {
    const [w, h] = footprintSize(type.id, 0);
    return [cx - Math.floor((w - 1) / 2), cy - Math.floor((h - 1) / 2)];
  }
  return [cx, cy];
}

/** (fx, fy)（格子座標，可以有小數）點到哪個物件：點位 > 道具與箱子 > 分區名稱 */
export function hitTest(fx, fy) {
  const order = ['EXTRACTS', 'PLAYER_SPAWNS', 'BOSS_SPAWNS', 'ENEMY_SPAWNS', 'ITEM_SPOTS', 'DOORS', 'CRATES', 'PROPS', 'DISTRICTS'];
  const pad = Math.max(0, 6 / S.zoom - 0.5);
  for (const k of order) {
    const list = S.O[k];
    for (let n = list.length - 1; n >= 0; n--) {
      const o = list[n];
      if (k === 'PROPS' || k === 'CRATES') {
        if (fpOf(k, o).cells.some(([x, y]) => fx >= x && fx < x + 1 && fy >= y && fy < y + 1)) return { k, o };
        continue;
      }
      const [a, b, c, d] = objBounds(k, o);
      if (fx >= a - pad && fx < c + pad && fy >= b - pad && fy < d + pad) return { k, o };
    }
  }
  return null;
}

/** 物件虛影：[[x, y, 能不能放]] */
export function ghostCells(cx, cy) {
  const type = typeOf(S.brush.objects), [x, y] = anchorFor(type, cx, cy);
  const t = S.analysis && S.analysis.t;
  const free = (a, b) => a >= 0 && b >= 0 && a < S.W && b < S.H && !(t && t.W === S.W && t.solid[b * S.W + a]);
  if (type.k === 'PROPS' || type.k === 'CRATES') {
    return footprintCells(type.id, x, y, 0).cells.map(([a, b, ch]) => [a, b, ch === '.' || free(a, b)]);
  }
  return [[x, y, free(x, y)]];
}

// ---------- 滑鼠 ----------
let drag = null; // { kind: 'move', sx, sy, start: [[sel, x, y]] } | { kind: 'box', x0, y0, x1, y1 }

export function objPointerDown(e, cx, cy, fx, fy) {
  const hit = hitTest(fx, fy);
  const additive = e.ctrlKey || e.metaKey || e.shiftKey;
  if (hit) {
    const already = S.objSel.findIndex((s) => s.o === hit.o);
    if (additive) {
      if (already >= 0) { S.objSel.splice(already, 1); renderProps(); return; }
      S.objSel.push(hit);
    } else if (already < 0) S.objSel = [hit];
    renderProps();
    beginEdit(); touchObjects();
    drag = { kind: 'move', sx: cx, sy: cy, start: S.objSel.map((s) => [s, ...OBJ[s.k].get(s.o)]) };
    return;
  }
  if (e.shiftKey) { drag = { kind: 'box', x0: fx, y0: fy, x1: fx, y1: fy }; return; }
  // 放新物件
  const type = typeOf(S.brush.objects), [x, y] = anchorFor(type, cx, cy);
  if (x < 0 || y < 0 || x >= S.W || y >= S.H) return;
  beginEdit(); touchObjects();
  const o = type.make(x, y);
  S.O[type.k].push(o);
  commitEdit();
  S.objSel = [{ k: type.k, o }];
  renderProps();
}
export function objPointerMove(cx, cy, fx, fy) {
  if (!drag) return null;
  if (drag.kind === 'move') {
    const dx = cx - drag.sx, dy = cy - drag.sy;
    for (const [s, x, y] of drag.start) OBJ[s.k].set(s.o, x + dx, y + dy);
    return null;
  }
  drag.x1 = fx; drag.y1 = fy;
  return { x0: Math.floor(Math.min(drag.x0, fx)), y0: Math.floor(Math.min(drag.y0, fy)), x1: Math.floor(Math.max(drag.x0, fx)), y1: Math.floor(Math.max(drag.y0, fy)) };
}
export function objPointerUp() {
  if (!drag) return;
  if (drag.kind === 'move') commitEdit();
  else {
    const a = Math.min(drag.x0, drag.x1), b = Math.min(drag.y0, drag.y1), c = Math.max(drag.x0, drag.x1), d = Math.max(drag.y0, drag.y1);
    for (const k of OBJECT_KEYS) for (const o of S.O[k]) {
      const [x0, y0, x1, y1] = objBounds(k, o);
      if (x1 > a && x0 < c && y1 > b && y0 < d && !S.objSel.some((s) => s.o === o)) S.objSel.push({ k, o });
    }
    renderProps();
  }
  drag = null;
}
export const objDragging = () => !!drag;

// ---------- 鍵盤 ----------
export function objKey(e) {
  const k = e.key;
  if (!S.objSel.length) return false;
  if (k === 'Delete' || k === 'Backspace') { deleteSelected(); return true; }
  if (k === 'Escape') { S.objSel = []; renderProps(); return true; }
  if (k === 'r' || k === 'R') { rotateSelected(); return true; }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
  if (arrows) {
    const n = e.shiftKey ? 10 : 1;
    beginEdit(); touchObjects();
    for (const s of S.objSel) { const [x, y] = OBJ[s.k].get(s.o); OBJ[s.k].set(s.o, x + arrows[0] * n, y + arrows[1] * n); }
    commitEdit();
    return true;
  }
  if ((e.ctrlKey || e.metaKey) && (k === 'd' || k === 'D')) { duplicateSelected(); return true; }
  return false;
}
export function deleteSelected() {
  if (!S.objSel.length) return;
  beginEdit(); touchObjects();
  for (const { k, o } of S.objSel) { const i = S.O[k].indexOf(o); if (i >= 0) S.O[k].splice(i, 1); }
  S.objSel = [];
  commitEdit();
  renderProps();
}
/** 旋轉選取的道具（順時針 90°，中心不動） */
export function rotateSelected() {
  const props = S.objSel.filter((s) => s.k === 'PROPS');
  if (!props.length) return;
  beginEdit(); touchObjects();
  for (const { o } of props) {
    const [w, h] = footprintSize(o[0], o[3] || 0);
    const cx = o[1] + w / 2, cy = o[2] + h / 2;
    o[3] = ((o[3] || 0) + 3) % 4;
    o[1] = Math.round(cx - h / 2); o[2] = Math.round(cy - w / 2);
  }
  commitEdit();
  renderProps();
}
/** 複製選取的物件（往右下偏移 2 格） */
function duplicateSelected() {
  beginEdit(); touchObjects();
  const next = [];
  for (const { k, o } of S.objSel) {
    const c = cloneObjs(o), [x, y] = OBJ[k].get(c);
    OBJ[k].set(c, x + 2, y + 2);
    S.O[k].push(c);
    next.push({ k, o: c });
  }
  commitEdit();
  S.objSel = next;
  renderProps();
}

// ---------- 屬性面板 ----------
const KIND_LABEL = { PROPS: '道具', CRATES: '箱子', ENEMY_SPAWNS: '敵人點', BOSS_SPAWNS: 'Boss 點', PLAYER_SPAWNS: '玩家出生點', EXTRACTS: '撤離點', DISTRICTS: '分區', DOORS: '門', ITEM_SPOTS: '物品擺放點' };
/** 擺放點的內容選單：隨機表在前，固定物品依分類 */
function lootOptions(now) {
  const option = (id, name) => `<option value="${id}" ${id === now ? 'selected' : ''}>${name}</option>`;
  const groups = {};
  for (const [id, d] of Object.entries(ITEMS)) if (!d.boss) (groups[d.cat] ??= []).push(option(id, d.name));
  return `<optgroup label="隨機一件">${Object.entries(GROUND_LOOT).map(([id, t]) => option(id, t.name)).join('')}</optgroup>`
    + Object.entries(groups).map(([cat, list]) => `<optgroup label="${CAT_NAME[cat] ?? cat}">${list.join('')}</optgroup>`).join('');
}
const keyBoxes = (keys) => [...Object.keys(KEYS), ...DEV_KEY_IDS].map((id) => [id, KEYS[id]]).map(([id, d]) => `<label><input type="checkbox" data-f="key" data-key="${id}" ${keys.includes(id) ? 'checked' : ''}> ${d.name}</label>`).join('');
let onPropsChange = () => {};
export function initProps(cb) { onPropsChange = cb; }

/** 改選取物件的屬性（一次修改＝一筆復原紀錄） */
function edit(fn) {
  beginEdit(); touchObjects();
  fn();
  if (!commitEdit()) cancelEdit();
  renderProps();
  onPropsChange();
}

export function renderProps() {
  const box = document.getElementById('obj-props');
  if (!box) return;
  const sel = S.objSel;
  if (!sel.length) { box.innerHTML = '<div class="help">沒有選取物件</div>'; return; }
  if (sel.length > 1) {
    const n = {};
    for (const s of sel) n[KIND_LABEL[s.k]] = (n[KIND_LABEL[s.k]] || 0) + 1;
    box.innerHTML = `<div>已選取 ${sel.length} 個：${Object.entries(n).map(([a, b]) => `${a} ${b}`).join('、')}</div>
      <div class="row" style="margin-top:4px"><button data-act="rot">旋轉道具 (R)</button><button data-act="del">刪除 (Del)</button></div>`;
  } else {
    const { k, o } = sel[0];
    const [x, y] = OBJ[k].get(o);
    let html = `<div><b>${KIND_LABEL[k]}</b>　(${x}, ${y})</div>`;
    if (k === 'PROPS') {
      html += `<label>種類 <select data-f="kind">${PROP_KINDS.map((p) => `<option value="${p}" ${p === o[0] ? 'selected' : ''}>${OBJECT_NAMES[p] || p}</option>`).join('')}</select></label>
        <label>轉向 <select data-f="turn">${[0, 1, 2, 3].map((t) => `<option value="${t}" ${t === (o[3] || 0) ? 'selected' : ''}>${['朝南', '朝東', '朝北', '朝西'][t]}</option>`).join('')}</select></label>`;
    } else if (k === 'CRATES') {
      html += `<label>種類 <select data-f="kind">${CRATE_KINDS.map((p) => `<option value="${p}" ${p === o[2] ? 'selected' : ''}>${OBJECT_NAMES[p]}</option>`).join('')}</select></label>
        <div class="help">可以開鎖的鑰匙（都不勾＝沒上鎖）</div>${keyBoxes(o[3]?.keys ?? [])}`;
    } else if (k === 'ENEMY_SPAWNS') {
      html += `<label>生成 <select data-f="guard">${[['', '隨機抽選'], ['post', '優先生成'], ['guard', '優先生成，帶衛兵隊長']].map(([v, n]) => `<option value="${v}" ${v === (o[2] || '') ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    } else if (k === 'BOSS_SPAWNS') {
      const total = chanceTotal(S.O.BOSS_SPAWNS, o.boss), extras = {};
      for (const { label } of siteCells(o)) extras[label] = (extras[label] || 0) + 1;
      if (o.garrison) extras['駐地範圍'] = 1;
      if (o.entrance) extras['入場範圍'] = o.entrance.length;
      if (o.arena) extras['主場範圍'] = 1;
      const extraText = Object.entries(extras).map(([label, n]) => `${label} ${n}`).join('、');
      html += `<label>Boss <select data-f="boss">${o.boss ? '' : '<option value="" selected>請選擇 Boss</option>'}${PLACEABLE_BOSSES.map((b) => `<option value="${b}" ${b === o.boss ? 'selected' : ''}>${BOSS_NAMES[b]}</option>`).join('')}</select></label>
        <label>地點名稱 <input data-f="name" value="${escapeAttr(o.name)}"></label>
        <label><input type="checkbox" data-f="simulationOnly" ${o.simulationOnly ? 'checked' : ''}> 只在 Boss 模擬出現</label>
        ${o.simulationOnly || !o.boss ? '' : `<label>生成機率（%） <input type="number" data-f="chance" min="0" max="100" step="1" value="${o.chance}"></label>
        <div class="help" ${total > 100 ? 'style="color:#ff7a6a"' : ''}>${BOSS_NAMES[o.boss]}在這張地圖合計 ${total}%，${total > 100 ? '超過 100%，請調低' : `不出現 ${100 - total}%`}</div>`}
        ${extraText ? `<div class="help">會一起移動：${extraText}</div>` : ''}`;
    } else if (k === 'DOORS') {
      html += `<label>名稱 <input data-f="name" value="${escapeAttr(o.name)}"></label>
        <label>寬 <input type="number" data-f="w" min="1" max="8" value="${o.w}"></label>
        <label>深 <input type="number" data-f="h" min="1" max="8" value="${o.h}"></label>
        <label>外觀 <select data-f="style">${Object.entries(DOOR_STYLES).map(([v, n]) => `<option value="${v}" ${o.style === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>單向門 <select data-f="inside"><option value="">不是，要用鑰匙</option>${Object.keys(DOOR_SIDES).map((v) => `<option value="${v}" ${o.inside === v ? 'selected' : ''}>只能從${{ north: '北', south: '南', west: '西', east: '東' }[v]}側打開</option>`).join('')}</select></label>
        ${o.inside ? '' : `<div class="help">可以開門的鑰匙（至少勾一把）</div>${keyBoxes(o.keys ?? [])}`}
        <label>開門出現 <select data-f="doorBoss"><option value="">沒有 Boss</option>${PLACEABLE_BOSSES.map((b) => `<option value="${b}" ${o.boss?.id === b ? 'selected' : ''}>${BOSS_NAMES[b]}</option>`).join('')}</select></label>
        ${o.boss ? `<label>Boss 位置 x <input type="number" data-f="bossX" value="${o.boss.cell[0]}"></label><label>y <input type="number" data-f="bossY" value="${o.boss.cell[1]}"></label>` : ''}`;
    } else if (k === 'ITEM_SPOTS') {
      html += `<label>內容 <select data-f="loot">${lootOptions(o.loot)}</select></label>
        <label>出現機率（%） <input type="number" data-f="spotChance" min="1" max="100" step="1" value="${o.chance}"></label>
        ${GROUND_LOOT[o.loot] ? '' : `<label>數量 <input type="number" data-f="qty" min="1" step="1" value="${o.qty ?? 1}"></label>`}
        <div class="help">每局擲一次，中了就直接擺出來。放在長桌的格子上會擺在桌面</div>`;
    } else if (k === 'EXTRACTS') {
      html += `<label>名稱 <input data-f="name" value="${escapeAttr(o.name)}"></label>
        <div class="help">在上鎖的門後面時，勾選門的鑰匙：每局固定開放，不佔隨機名額（門要另外放）</div>${keyBoxes(o.keys ?? [])}`;
    } else if (k === 'DISTRICTS') {
      html += `<label>名稱 <input data-f="name" value="${escapeAttr(o.name)}"></label>
        <label>掩體材質 <select data-f="cover">${Object.entries(COVER_KINDS).map(([v, n]) => `<option value="${v}" ${(o.cover || '') === v ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
    }
    html += `<div class="row" style="margin-top:4px">${k === 'PROPS' ? '<button data-act="rot">旋轉 (R)</button>' : ''}<button data-act="del">刪除 (Del)</button></div>`;
    box.innerHTML = html;
    for (const el of box.querySelectorAll('[data-f]')) {
      el.onchange = () => edit(() => {
        const f = el.dataset.f, v = el.type === 'checkbox' ? el.checked : el.value;
        if (k === 'PROPS' && f === 'kind') o[0] = v;
        else if (k === 'PROPS' && f === 'turn') o[3] = +v;
        else if (f === 'key') {
          const id = el.dataset.key, old = (k === 'CRATES' ? o[3]?.keys : o.keys) ?? [];
          const keys = v ? [...old, id] : old.filter((n) => n !== id);
          if (k === 'DOORS') o.keys = keys;
          else if (k === 'EXTRACTS') { if (keys.length) o.keys = keys; else delete o.keys; }
          else if (keys.length) o[3] = { ...o[3], keys };
          else o.length = 3;
        } else if (k === 'CRATES') o[2] = v;
        else if (f === 'w' || f === 'h') o[f] = Math.max(1, Math.min(8, Math.round(+v) || 1));
        else if (f === 'loot') { o.loot = v; delete o.qty; }
        else if (f === 'spotChance') o.chance = Math.max(1, Math.min(100, +v || 1));
        else if (f === 'qty') { const n = Math.min(ITEMS[o.loot].stack, Math.max(1, Math.round(+v) || 1)); if (n > 1) o.qty = n; else delete o.qty; }
        else if (f === 'style') o.style = v;
        else if (f === 'inside') { if (v) { o.inside = v; delete o.keys; } else { delete o.inside; o.keys = []; } }
        else if (f === 'doorBoss') { if (v) o.boss = { id: v, cell: o.boss?.cell ?? [o.x, o.y - 5] }; else delete o.boss; }
        else if (f === 'bossX' || f === 'bossY') o.boss.cell[f === 'bossX' ? 0 : 1] = Math.round(+v) || 0;
        else if (f === 'boss') {
          // 小隊、巡路與駐地是原本那位 Boss 專用的
          for (const key of ['members', 'patrol', 'garrison', 'entrance', 'arena']) delete o[key];
          if (!o.boss && !o.simulationOnly) o.chance = chanceLeft(v);
          o.boss = v;
        } else if (f === 'chance') o.chance = Math.max(0, Math.min(100, Math.round(+v) || 0));
        else if (f === 'simulationOnly') {
          if (v) { o.simulationOnly = true; delete o.chance; }
          else { o.chance = chanceLeft(o.boss); delete o.simulationOnly; }
        } else if (f === 'guard') { if (v) o[2] = v; else o.length = 2; }
        else if (f === 'name') o.name = v.trim() || o.name;
        else if (f === 'cover') { if (v) o.cover = v; else delete o.cover; }
      });
      // 文字框打字時不要觸發快捷鍵
      el.addEventListener('keydown', (ev) => ev.stopPropagation());
    }
  }
  for (const b of box.querySelectorAll('[data-act]')) {
    b.onclick = () => { if (b.dataset.act === 'del') deleteSelected(); else rotateSelected(); onPropsChange(); };
  }
}
const escapeAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
