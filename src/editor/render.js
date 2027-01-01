/**
 * 地圖編輯器的繪製。整張地圖先畫成「每格 1 像素」的底圖（內容改變才重畫），
 * 畫面上放大貼上，再疊格線、高度交界、物件、選取框等。小地圖也用同一張底圖。
 */
import { TRANSIT_COLOR } from '../config.js';
import { FLOOR_CHARS, WALL_CHARS, STAIR_DIRS, TERRAIN, VOID_CHARS, GAP_LEVELS, SIGHT_LEVELS, heightLevel } from '../data/terrain.js';
import { footprintCells } from '../data/footprints.js';
import { CONTAINERS } from '../data/containers.js';
import { siteCells } from '../data/bossSites.js';
import { BOSS_NAMES } from '../data/items.js';
import { spotName } from '../data/groundLoot.js';
import { S, OBJ } from './state.js';
import { floatOrigin, normRect } from './tools.js';

// ---------- 顏色與名稱 ----------
const FLOOR_COLORS = ['#574f42', '#797774', '#82796a', '#505b44', '#80654b', '#5c6873', '#775d48', '#355b6a', '#726962', '#646554', '#6e675d', '#b5a27c', '#12161d'];
export const FLOOR_NAMES = {
  '.': '泥土', ':': '街道', ';': '廣場', ',': '草地', _: '木地板', a: '軍械庫地板', d: '碼頭', b: '磚地',
  r: '廢墟', '%': '岩地', '~': '河水／海', '=': '石橋', h: '木棧橋', s: '沙灘', V: '深淵',
};
export const WALL_NAMES = { '#': '外牆', W: '城牆', B: '石造建築', T: '木造建築', A: '軍械庫', R: '廢墟牆', c: '矮掩體', w: '窗戶', M: '高山', '*': '密林' };
const WALL_COLORS = ['#666d76', '#8d8a84', '#aaa39b', '#af9a80', '#8c9bab', '#928e7f', '#b6aa97', '#5e564c', '#2f4a2c'];
export const STAIR_GLYPH = { '^': '↑', v: '↓', '<': '←', '>': '→' };
export const OBJECT_NAMES = {
  tree: '樹', stall: '攤位', wagon: '馬車', wreck: '翻倒的馬車', brokencase: '破掉的空箱', fire: '火堆', fountain: '噴泉', monument: '紀念碑', stack: '貨堆', logs: '原木堆', log: '倒木', stump: '樹樁', slabs: '石材堆', slab: '石材', bunk: '床鋪', table: '長桌', rack: '武器架', shelf: '貨架', barrels: '木桶堆', stove: '爐灶', mirror: '立鏡', weaponwall: '武器牆', dollstand: '假人底座', oldshelf: '舊木架', loosecrates: '散落的木箱', storeshelf: '儲物架', bracedshelf: '包鐵儲物架', ironshelf: '重型鐵架', brickpier: '磚砌隔柱', hoist: '吊貨滑輪', oakcabinet: '包鐵橡木櫃', strongroom: '石砌金庫', herbbench: '藥草桌', stillbench: '蒸餾桌', herbrack: '藥草架', copperstill: '大蒸餾爐', toolbench: '工作桌', toolboard: '掛滿工具的工作桌', anvil: '鐵砧', planksheap: '木料堆', stake: '刑柱', blanks: '空白武器架', furnace: '大熔爐', mold: '鑄模台', engraver: '腥紅刻印台', pillar: '石柱', desk: '大辦公桌', throne: '高背座椅', carpet: '長地毯', bell: '鐘架', waterwheel: '水車', barge: '貨船', vat: '染池', cloth: '晾布架', smokerack: '燻魚架', crane: '吊臂', mast: '桅杆', cannon: '岸防大砲', pew: '長椅', altar: '祭壇', notice: '告示牌', scale: '大秤', cage: '囚籠', barricade: '拒馬', sentry: '崗亭', tent: '帳篷', banner: '旗幟', lamp: '路燈', torch: '立式火把', walltorch: '壁掛火把', campfire: '營火', bollard: '繫船柱', awning: '遮陽棚', lanterns: '燈串',
  ...Object.fromEntries(Object.entries(CONTAINERS).map(([kind, c]) => [kind, c.label])),
};

export function layoutColor(ch) {
  if (ch === 'w') return '#d8c27a';
  const w = WALL_CHARS[ch];
  if (w) return WALL_COLORS[w.style];
  const f = FLOOR_CHARS[ch];
  return f ? FLOOR_COLORS[TERRAIN[f]] : '#ff00ff';
}
// 高度圖的亮度上限：20 層以內固定用 20，更高的地圖用目前最高層，其餘等比例分配
const BASE_TOP = 20;
let colorTop = BASE_TOP;
/** 依目前內容更新亮度上限。高山與深淵的高度數字不影響遊戲，不列入 */
function updateColorTop() {
  colorTop = BASE_TOP;
  for (let y = 0; y < S.H; y++) for (let x = 0; x < S.W; x++) {
    const n = heightLevel(S.Hm[y][x]);
    if (n > colorTop && S.L[y][x] !== 'M' && S.L[y][x] !== 'V') colorTop = n;
  }
}
export function heightColor(hc) {
  if (hc in STAIR_DIRS) return '#c9a86a';
  if (hc === '/') return '#8fae7a';
  if (hc && hc.startsWith('@')) return '#6a8fc9';
  const n = heightLevel(hc);
  if (n < 0) return '#ff00ff';
  const v = Math.round(30 + Math.min(1, n / colorTop) * 198);
  return `rgb(${v},${v},${Math.round(v * 1.08)})`;
}
const rgbCache = new Map();
function rgb(css) {
  let c = rgbCache.get(css);
  if (!c) {
    if (css[0] === '#') c = [1, 3, 5].map((k) => parseInt(css.slice(k, k + 2), 16));
    else c = css.match(/\d+/g).slice(0, 3).map(Number);
    rgbCache.set(css, c);
  }
  return c;
}

// ---------- 底圖 ----------
export const base = document.createElement('canvas');
const bctx = base.getContext('2d');
export const view = { edges: true, showGrid: true, showObjects: true, showSurfaces: true, shade: true, overlay: false, unreachable: false, gaps: true, districts: false, digits: true };

/** 重畫底圖（每格 1 像素） */
export function rebuildBase() {
  const { W, H, L, Hm, mode } = S;
  if (!L) return;
  updateColorTop();
  if (base.width !== W || base.height !== H) { base.width = W; base.height = H; }
  const img = bctx.createImageData(W, H), d = img.data;
  const A = S.analysis && S.analysis.t.W === W && S.analysis.t.H === H ? S.analysis : null;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const l = L[y][x], h = Hm[y][x], i = y * W + x;
    let r, g, b;
    if (mode === 'height') {
      [r, g, b] = rgb(heightColor(h));
      if (view.overlay) { const c = rgb(layoutColor(l)); r = r * 0.55 + c[0] * 0.45; g = g * 0.55 + c[1] * 0.45; b = b * 0.55 + c[2] * 0.45; }
      if (WALL_CHARS[l]) { r *= 0.55; g *= 0.55; b *= 0.55; }
    } else {
      [r, g, b] = rgb(layoutColor(l));
      if (view.shade && !WALL_CHARS[l] && l !== 'V') {
        const level = heightLevel(h);
        const a = Math.min(0.3, (level < 0 ? 3 : level) * 0.035);
        r += (255 - r) * a; g += (236 - g) * a; b += (200 - b) * a;
      }
    }
    if (A && view.unreachable && A.hasSpawn && !A.t.solid[i] && !A.reach[i]) { r = r * 0.5 + 120; g *= 0.5; b *= 0.5; }
    if (A && view.districts && A.district[i] >= 0) {
      const k = A.district[i];
      if ((x + 1 < W && A.district[i + 1] !== k) || (y + 1 < H && A.district[i + W] !== k)) { r = 255; g = 230; b = 120; }
    }
    const o = i * 4;
    d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = 255;
  }
  bctx.putImageData(img, 0, 0);
  rebuildEdges();
}

// ---------- 畫面 ----------
let cv, ctx, mini, mctx;
export function initRender(canvas, miniCanvas) {
  cv = canvas; ctx = cv.getContext('2d');
  mini = miniCanvas; mctx = mini.getContext('2d');
}
export const px = (x) => (x - S.ox) * S.zoom;
export const py = (y) => (y - S.oy) * S.zoom;

/** extra：主程式提供的預覽（工具拖曳中的格子、物件虛影…） */
export function draw(extra = {}) {
  if (!S.L) return;
  const dpr = devicePixelRatio, z = S.zoom;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const vw = cv.width / dpr, vh = cv.height / dpr;
  ctx.fillStyle = '#101214';
  ctx.fillRect(0, 0, vw, vh);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(base, px(0), py(0), S.W * z, S.H * z);
  const x0 = Math.max(0, Math.floor(S.ox)), y0 = Math.max(0, Math.floor(S.oy));
  const x1 = Math.min(S.W, Math.ceil(S.ox + vw / z)), y1 = Math.min(S.H, Math.ceil(S.oy + vh / z));

  drawEdges(z);
  if (view.showGrid && z >= 6) drawGrid(x0, y0, x1, y1);
  if (view.showSurfaces || S.mode === 'surfaces') drawSurfaces(extra.surface, z);
  if (z >= 10) drawGlyphs(x0, y0, x1, y1, z);
  if (view.showObjects || S.mode === 'objects') drawObjects(z);
  drawErrors(z);
  drawTools(extra, z);
  drawMini(vw, vh);
}

function drawSurfaces(preview, zoom) {
  const platforms = [...S.surfaces.platforms].sort((a, b) => a.level - b.level);
  if (preview && !preview.id) platforms.push(preview);
  for (const p of platforms) {
    const selected = S.mode === 'surfaces' && p.id === S.surfaceSel?.id;
    const ghost = preview && p.id === preview.id;
    const active = selected || ghost;
    const links = new Set(S.surfaces.floorLinks.filter((link) => link.platform === p.id).map((link) => link.edge));
    const rects = ghost ? preview.rects : p.rects;
    ctx.save();
    ctx.font = '12px system-ui';
    ctx.textBaseline = 'top';
    for (const [i, [x, z, w, d]] of rects.entries()) {
      const a = px(x), b = py(z), width = w * zoom, depth = d * zoom;
      ctx.fillStyle = p.style === 'roof' ? '#b7b0d054' : '#d99a4d65';
      ctx.fillRect(a, b, width, depth);
      ctx.strokeStyle = active ? '#ffe49a' : '#c88d49';
      ctx.lineWidth = selected && i === S.surfaceSel.rectIndex ? 2.5 : 1.2;
      ctx.setLineDash(ghost ? [5, 3] : []);
      ctx.strokeRect(a, b, width, depth);
      ctx.setLineDash([]);
      if (links.size) {
        ctx.strokeStyle = '#78e3df'; ctx.lineWidth = 2;
        ctx.beginPath();
        if (links.has('north')) { ctx.moveTo(a, b); ctx.lineTo(a + width, b); }
        if (links.has('south')) { ctx.moveTo(a, b + depth); ctx.lineTo(a + width, b + depth); }
        if (links.has('west')) { ctx.moveTo(a, b); ctx.lineTo(a, b + depth); }
        if (links.has('east')) { ctx.moveTo(a + width, b); ctx.lineTo(a + width, b + depth); }
        ctx.stroke();
      }
      if (S.mode === 'surfaces' && p.id && width >= 34 && depth >= 16) {
        ctx.fillStyle = '#1d1712e0';
        ctx.fillText(`${p.id} · ${p.level} 層`, a + 4, b + 3, width - 8);
      }
    }
    ctx.restore();
  }
}

// ---------- 高度交界線 ----------
/**
 * 高度交界線：相鄰兩格高度不同就有一條線（階梯、斜坡除外）。
 * 內容改變時才重算，相連的同色線段合併成一長段，任何縮放都畫得出來。
 * 分三類：0＝差 1 層（配置圖黑、高度圖青）、1＝差 2 層（橘，只有爆擊有效）、2＝差 3 層以上（紅，擋視線）。
 * 橘、紅只算兩邊都能走的格子（牆、水旁邊的高度差不影響戰鬥），其他一律畫黑線。
 */
let edgeRuns = [[], [], []]; // 每類一串 [x0, y0, x1, y1]（格子座標）
export function rebuildEdges() {
  const { W, H, L, Hm } = S;
  const runs = [[], [], []];
  const lv = (x, y) => heightLevel(Hm[y][x]);
  const solid = (x, y) => !!WALL_CHARS[L[y][x]] || VOID_CHARS.includes(L[y][x]);
  const kind = (ax, ay, bx, by) => {
    const a = lv(ax, ay), b = lv(bx, by);
    if (a < 0 || b < 0 || a === b) return -1;
    const g = Math.abs(a - b);
    if (g === 1 || solid(ax, ay) || solid(bx, by)) return 0;
    return g >= SIGHT_LEVELS ? 2 : g >= GAP_LEVELS ? 1 : 0;
  };
  // 直線（格子 x 與 x+1 之間），沿 y 方向合併
  for (let x = 0; x + 1 < W; x++) {
    let cur = -1, from = 0;
    for (let y = 0; y <= H; y++) {
      const k = y < H ? kind(x, y, x + 1, y) : -1;
      if (k !== cur) {
        if (cur >= 0) runs[cur].push(x + 1, from, x + 1, y);
        cur = k; from = y;
      }
    }
  }
  // 橫線（格子 y 與 y+1 之間），沿 x 方向合併
  for (let y = 0; y + 1 < H; y++) {
    let cur = -1, from = 0;
    for (let x = 0; x <= W; x++) {
      const k = x < W ? kind(x, y, x, y + 1) : -1;
      if (k !== cur) {
        if (cur >= 0) runs[cur].push(from, y + 1, x, y + 1);
        cur = k; from = x;
      }
    }
  }
  edgeRuns = runs;
}

const EDGE_STYLE = [
  { color: 'rgba(10,10,12,0.9)', halo: 'rgba(255,255,255,0.35)', extra: 0 },
  { color: '#ff9a2a', halo: 'rgba(0,0,0,0.6)', extra: 1 },
  { color: '#ff3b3b', halo: 'rgba(0,0,0,0.6)', extra: 1.5 },
];
function drawEdges(z) {
  if (!view.edges) return;
  // 線寬跟著縮放：縮小時 1 像素，放大時最粗 4 像素；外面加一圈對比色的光暈，深淺背景都看得清楚
  const w = Math.max(1, Math.min(4, z * 0.14));
  for (let k = 0; k < 3; k++) {
    if (k > 0 && !view.gaps) continue;
    const r = edgeRuns[k];
    // 高度圖是灰階，差 1 層的線改用亮青色才看得清楚
    const st = k === 0 && S.mode === 'height' ? { color: '#3fd0ff', halo: 'rgba(0,0,0,0.55)', extra: 0 } : EDGE_STYLE[k];
    if (!r.length) continue;
    ctx.beginPath();
    for (let n = 0; n < r.length; n += 4) { ctx.moveTo(px(r[n]), py(r[n + 1])); ctx.lineTo(px(r[n + 2]), py(r[n + 3])); }
    ctx.lineCap = 'square';
    if (z >= 2) { ctx.strokeStyle = st.halo; ctx.lineWidth = w + st.extra + 2; ctx.stroke(); }
    ctx.strokeStyle = st.color;
    ctx.lineWidth = w + st.extra;
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function drawGrid(x0, y0, x1, y1) {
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

function drawGlyphs(x0, y0, x1, y1, z) {
  ctx.font = `${Math.floor(z * 0.6)}px monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const h = S.Hm[y][x];
    const stair = h in STAIR_DIRS;
    const level = heightLevel(h);
    if (S.mode === 'height') ctx.fillStyle = level >= 0 && level < colorTop / 2 ? '#fffd' : '#000c';
    else if (stair) ctx.fillStyle = '#fff';
    else if (view.digits && view.overlay && !WALL_CHARS[S.L[y][x]]) ctx.fillStyle = 'rgba(255,255,255,0.55)';
    else continue;
    ctx.fillText(level >= 0 ? String(level) : STAIR_GLYPH[h] || h, px(x) + z / 2, py(y) + z / 2 + 1);
  }
}

// ---------- 物件 ----------
// 佔地字元的顏色（對應 footprints.js）：# 擋視線、o 矮掩體、x 擋子彈不擋視線、. 可通行
const CELL_FILL = { '#': 'rgba(220,70,60,0.55)', o: 'rgba(230,160,60,0.5)', x: 'rgba(170,90,220,0.55)', '-': 'rgba(80,170,220,0.5)', '.': 'rgba(255,255,255,0.12)' };
export function fpOf(k, o) {
  if (k === 'PROPS') return footprintCells(o[0], o[1], o[2], o[3] || 0);
  if (k === 'CRATES') return footprintCells(o[2], o[0], o[1], 0);
  return null;
}
/** 物件在畫面上的範圍（格子座標，給選取與點擊判定用） */
export function objBounds(k, o) {
  const [x, y] = OBJ[k].get(o);
  if (k === 'DISTRICTS') {
    ctx.font = 'bold 15px system-ui';
    const w = ctx.measureText(o.name).width / S.zoom / 2 + 0.3, h = 9 / S.zoom + 0.2;
    return [x - w, y - h * 1.6, x + w, y + h * 0.4];
  }
  const [w, h] = OBJ[k].size(o);
  return [x, y, x + w, y + h];
}
const selected = (o) => S.objSel.some((s) => s.o === o);

const SITE_COLORS = { 模擬起點: '#5fb0ff', 小隊站位: '#e0b8ff', 巡路點: '#ffd34d', 陪練敵人: '#ff7a6a', 模擬傭兵: '#ff7a6a' };
/** Boss 點與名稱；選取時另外畫出小隊站位、巡路、駐地等附屬座標 */
function drawBossSites(z, dot) {
  for (const s of S.O.BOSS_SPAWNS) {
    if (selected(s)) {
      ctx.strokeStyle = '#c77dff'; ctx.lineWidth = 2;
      if (s.garrison) { const [x, y, w, h] = s.garrison.area; ctx.strokeRect(px(x), py(y), w * z, h * z); }
      if (s.patrol) {
        ctx.strokeStyle = SITE_COLORS['巡路點'];
        ctx.beginPath();
        for (const [x, y] of s.patrol) ctx.lineTo(px(x + 0.5), py(y + 0.5));
        ctx.closePath(); ctx.stroke();
      }
      for (const { label, x, y } of siteCells(s)) dot(x, y, SITE_COLORS[label], 3);
    }
    dot(s.x, s.y, '#c77dff', 6);
    ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.fillStyle = '#e0b8ff';
    const text = s.boss ? `${BOSS_NAMES[s.boss] ?? s.boss}　${s.simulationOnly ? '模擬' : `${s.chance}%`}` : '未選 Boss';
    ctx.strokeText(text, px(s.x + 0.5), py(s.y) - 6); ctx.fillText(text, px(s.x + 0.5), py(s.y) - 6);
  }
}

function drawObjects(z) {
  const O = S.O;
  const drawFp = (k, o, label) => {
    const fp = fpOf(k, o);
    for (const [cx, cy, ch] of fp.cells) { ctx.fillStyle = CELL_FILL[ch] || '#ff00ff'; ctx.fillRect(px(cx), py(cy), z, z); }
    if (k === 'PROPS' && z >= 8) {
      // 轉向指示：朝向（模型 +z）那一邊畫小三角
      const t = o[3] || 0, dir = [[0, 1], [1, 0], [0, -1], [-1, 0]][t];
      const [w, h] = OBJ.PROPS.size(o);
      const cx = px(fp.cx), cy = py(fp.cz);
      ctx.fillStyle = 'rgba(255,255,255,0.7)';
      ctx.beginPath();
      const tx = cx + dir[0] * (w * z / 2 - 3), ty = cy + dir[1] * (h * z / 2 - 3);
      ctx.arc(tx, ty, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    if (z >= 8) {
      ctx.fillStyle = '#fff';
      ctx.font = `${Math.max(9, Math.floor(z * 0.45))}px system-ui`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, px(fp.cx), py(fp.cz));
    }
  };
  for (const p of O.PROPS) drawFp('PROPS', p, OBJECT_NAMES[p[0]] || p[0]);
  for (const c of O.CRATES) drawFp('CRATES', c, OBJECT_NAMES[c[2]] || c[2]);
  for (const d of O.DOORS) {
    ctx.fillStyle = 'rgba(214,171,78,0.85)'; ctx.fillRect(px(d.x), py(d.y), d.w * z, d.h * z);
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.strokeRect(px(d.x), py(d.y), d.w * z, d.h * z);
    if (z >= 8) {
      ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.lineWidth = 3; ctx.fillStyle = '#ffd98a';
      ctx.strokeText(d.name, px(d.x + d.w / 2), py(d.y) - 3); ctx.fillText(d.name, px(d.x + d.w / 2), py(d.y) - 3);
    }
  }
  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px(x + 0.5), py(y + 0.5), Math.max(r, z * 0.4), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
  };
  for (const [x, y, g] of O.ENEMY_SPAWNS) dot(x, y, g ? '#ff2a2a' : '#ff7a6a', g ? 4 : 3);
  for (const [x, y] of O.PLAYER_SPAWNS) dot(x, y, '#5fb0ff', 4);
  for (const s of O.ITEM_SPOTS) {
    dot(s.x, s.y, '#ffe04a', 4);
    if (z < 8) continue;
    ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.lineWidth = 3; ctx.fillStyle = '#fff0a0'; ctx.strokeStyle = '#000';
    const text = `${spotName(s)}　${s.chance}%`;
    ctx.strokeText(text, px(s.x + 0.5), py(s.y) - 4); ctx.fillText(text, px(s.x + 0.5), py(s.y) - 4);
  }
  for (const d of O.DOORS) if (d.boss && selected(d)) dot(...d.boss.cell, '#c77dff', 5);
  drawBossSites(z, dot);
  ctx.font = 'bold 12px system-ui';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  for (const e of O.EXTRACTS) {
    const color = e.to ? TRANSIT_COLOR : '#5dff8a';
    dot(e.x, e.y, color, 5);
    ctx.fillStyle = color;
    ctx.fillText(e.name, px(e.x + 0.5), py(e.y) - 4);
  }
  ctx.font = 'bold 15px system-ui';
  ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 3;
  for (const d of O.DISTRICTS) {
    ctx.strokeStyle = '#000';
    ctx.fillStyle = d.cover ? '#ebdfca' : '#cfc6b6';
    ctx.strokeText(d.name, px(d.x), py(d.y)); ctx.fillText(d.name, px(d.x), py(d.y));
  }
  // 選取中的物件
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 2;
  for (const { k, o } of S.objSel) {
    const [a, b, c, d] = objBounds(k, o);
    ctx.strokeRect(px(a) - 2, py(b) - 2, (c - a) * z + 4, (d - b) * z + 4);
  }
}

function drawErrors(z) {
  if (!S.analysis) return;
  ctx.lineWidth = 2;
  for (const e of S.analysis.errors) {
    const m = e.msg.match(/\((\d+), (\d+)\)/);
    if (!m) continue;
    ctx.strokeStyle = e.level === 'warn' ? '#ffb020' : '#ff3b3b';
    ctx.strokeRect(px(+m[1]) - 1, py(+m[2]) - 1, Math.max(4, z) + 2, Math.max(4, z) + 2);
  }
}

function drawTools(extra, z) {
  // 拖曳中的工具預覽（直線、矩形、填滿範圍）
  if (extra.cells) {
    ctx.fillStyle = 'rgba(255,211,77,0.45)';
    for (const [x, y] of extra.cells) ctx.fillRect(px(x), py(y), Math.max(1, z), Math.max(1, z));
  }
  if (extra.box) {
    const r = normRect(extra.box);
    ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
    ctx.strokeRect(px(r.x0), py(r.y0), (r.x1 - r.x0 + 1) * z, (r.y1 - r.y0 + 1) * z);
    ctx.setLineDash([]);
  }
  // 選取範圍
  if (S.sel) {
    const r = S.sel;
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#000'; ctx.strokeRect(px(r.x0), py(r.y0), (r.x1 - r.x0 + 1) * z, (r.y1 - r.y0 + 1) * z);
    ctx.strokeStyle = '#7fd4ff'; ctx.setLineDash([6, 4]);
    ctx.strokeRect(px(r.x0), py(r.y0), (r.x1 - r.x0 + 1) * z, (r.y1 - r.y0 + 1) * z);
    ctx.setLineDash([]);
  }
  // 浮動的剪貼簿／印章
  const fl = S.floating;
  if (fl && S.hover) {
    const [ox, oy] = floatOrigin(fl, S.hover[0], S.hover[1]);
    ctx.globalAlpha = 0.75;
    for (let y = 0; y < fl.h; y++) for (let x = 0; x < fl.w; x++) {
      const l = fl.L[y][x];
      if (l === ' ') continue;
      ctx.fillStyle = S.mode === 'height' ? heightColor(fl.Hm[y][x]) : layoutColor(l);
      ctx.fillRect(px(ox + x), py(oy + y), Math.ceil(z), Math.ceil(z));
    }
    ctx.globalAlpha = 1;
    for (const k of Object.keys(fl.objs || {})) for (const o of fl.objs[k]) {
      const [x, y] = OBJ[k].get(o), [w, h] = OBJ[k].size(o);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      ctx.strokeRect(px(ox + x), py(oy + y), w * z, h * z);
    }
    ctx.strokeStyle = '#7fd4ff'; ctx.lineWidth = 2;
    ctx.strokeRect(px(ox), py(oy), fl.w * z, fl.h * z);
  } else if (extra.ghost) {
    // 物件虛影：可以放＝綠、不能放＝紅
    for (const [x, y, ok] of extra.ghost) { ctx.fillStyle = ok ? 'rgba(90,255,140,0.5)' : 'rgba(255,60,60,0.6)'; ctx.fillRect(px(x), py(y), z, z); }
  } else if (S.hover && !extra.cells && S.mode !== 'objects' && S.tool !== 'pick' && S.tool !== 'select' && S.tool !== 'fill') {
    const lo = -Math.floor((S.size - 1) / 2);
    ctx.strokeStyle = 'rgba(255,211,77,0.8)'; ctx.lineWidth = 1;
    ctx.strokeRect(px(S.hover[0] + lo), py(S.hover[1] + lo), S.size * z, S.size * z);
  }
}

// ---------- 小地圖 ----------
function drawMini(vw, vh) {
  if (!mini) return;
  const mw = mini.clientWidth || 240, s = mw / S.W, mh = Math.round(S.H * s);
  if (mini.width !== Math.round(mw * devicePixelRatio) || mini.height !== Math.round(mh * devicePixelRatio)) {
    mini.width = Math.round(mw * devicePixelRatio); mini.height = Math.round(mh * devicePixelRatio);
    mini.style.height = `${mh}px`;
  }
  mctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  mctx.imageSmoothingEnabled = true;
  mctx.drawImage(base, 0, 0, mw, mh);
  if (view.showSurfaces || S.mode === 'surfaces') {
    mctx.fillStyle = '#dda860';
    for (const p of S.surfaces.platforms) {
      for (const [x, z, w, d] of p.rects) mctx.fillRect(x * s, z * s, Math.max(1, w * s), Math.max(1, d * s));
    }
  }
  mctx.strokeStyle = '#ffd34d'; mctx.lineWidth = 1.5;
  mctx.strokeRect(S.ox * s, S.oy * s, (vw / S.zoom) * s, (vh / S.zoom) * s);
}
