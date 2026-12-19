/**
 * 地圖編輯器的繪製。整張地圖先畫成「每格 1 像素」的底圖（內容改變才重畫），
 * 畫面上放大貼上，再疊格線、高度交界、物件、選取框等。小地圖也用同一張底圖。
 */
import { FLOOR_CHARS, WALL_CHARS, STAIR_DIRS, TERRAIN, GAP_LEVELS, SIGHT_LEVELS } from '../data/terrain.js';
import { footprintCells } from '../data/footprints.js';
import { S, isDigit, OBJ } from './state.js';
import { floatOrigin, normRect } from './tools.js';

// ---------- 顏色與名稱 ----------
const FLOOR_COLORS = ['#574f42', '#797774', '#82796a', '#505b44', '#80654b', '#5c6873', '#775d48', '#355b6a', '#726962', '#646554', '#6e675d', '#b5a27c'];
export const FLOOR_NAMES = {
  '.': '泥土', ':': '街道', ';': '廣場', ',': '草地', _: '木地板', a: '軍械庫地板', d: '碼頭', b: '磚地',
  r: '廢墟', '%': '岩地', '~': '河水／海', '=': '石橋', h: '木棧橋', s: '沙灘',
};
export const WALL_NAMES = { '#': '外牆', W: '城牆', B: '石造建築', T: '木造建築', A: '軍械庫', R: '廢墟牆', c: '矮掩體', w: '窗戶', M: '高山', '*': '密林' };
const WALL_COLORS = ['#666d76', '#8d8a84', '#aaa39b', '#af9a80', '#8c9bab', '#928e7f', '#b6aa97', '#5e564c', '#2f4a2c'];
export const STAIR_GLYPH = { '^': '↑', v: '↓', '<': '←', '>': '→' };
export const OBJECT_NAMES = {
  tree: '樹', stall: '攤位', wagon: '馬車', fountain: '噴泉', monument: '紀念碑', stack: '貨堆', banner: '旗幟', lamp: '路燈', bollard: '繫船柱',
  crate: '木箱', medical: '醫療箱', weapon: '武器箱', safe: '保險箱',
};

export function layoutColor(ch) {
  if (ch === 'w') return '#d8c27a';
  const w = WALL_CHARS[ch];
  if (w) return WALL_COLORS[w.style];
  const f = FLOOR_CHARS[ch];
  return f ? FLOOR_COLORS[TERRAIN[f]] : '#ff00ff';
}
export function heightColor(hc) {
  if (hc in STAIR_DIRS) return '#c9a86a';
  if (hc === '/') return '#8fae7a';
  if (hc && hc.startsWith('@')) return '#6a8fc9';
  const n = hc.charCodeAt(0) - 48;
  if (n < 0 || n > 9) return '#ff00ff';
  const v = Math.round(30 + n * 22);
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
export const view = { showGrid: true, showObjects: true, shade: true, overlay: false, unreachable: false, gaps: true, districts: false, digits: true };

/** 重畫底圖（每格 1 像素） */
export function rebuildBase() {
  const { W, H, L, Hm, mode } = S;
  if (!L) return;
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
      if (view.shade && !WALL_CHARS[l]) {
        const n = h in STAIR_DIRS ? 3 : isDigit(h) ? +h : 3;
        const a = Math.min(0.3, n * 0.035);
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

  drawEdges(x0, y0, x1, y1, z);
  if (view.showGrid && z >= 6) drawGrid(x0, y0, x1, y1);
  if (z >= 10) drawGlyphs(x0, y0, x1, y1, z);
  if (view.showObjects || S.mode === 'objects') drawObjects(z);
  drawErrors(z);
  drawTools(extra, z);
  drawMini(vw, vh);
}

function drawEdges(x0, y0, x1, y1, z) {
  if (z < 3) return;
  const A = S.analysis && S.analysis.t.W === S.W && S.analysis.t.H === S.H ? S.analysis.t : null;
  const Hm = S.Hm, W = S.W;
  const lv = (x, y) => {
    if (A) return A.level[y * W + x];
    const c = Hm[y][x];
    return isDigit(c) ? +c : null;
  };
  const gapColor = (i, j, a, b) => {
    if (!view.gaps || !A || A.solid[i] || A.solid[j]) return null;
    const g = Math.abs(a - b);
    return g >= SIGHT_LEVELS ? '#ff3b3b' : g >= GAP_LEVELS ? '#ff9a2a' : null;
  };
  // 高度交界：相鄰兩格高度不同就畫線（階梯除外）；高差 2 層以上（只有爆擊有效）橘色、3 層以上（擋視線）紅色
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    if (Hm[y][x] in STAIR_DIRS) continue;
    const a = lv(x, y);
    if (a == null) continue;
    const i = y * W + x;
    if (x + 1 < S.W && !(Hm[y][x + 1] in STAIR_DIRS)) {
      const b = lv(x + 1, y);
      if (b != null && Math.abs(a - b) >= 1) {
        const c = gapColor(i, i + 1, a, b);
        ctx.fillStyle = c || 'rgba(0,0,0,0.7)';
        ctx.fillRect(px(x + 1) - (c ? 1.5 : 1), py(y), c ? 3 : 2, z);
      }
    }
    if (y + 1 < S.H && !(Hm[y + 1][x] in STAIR_DIRS)) {
      const b = lv(x, y + 1);
      if (b != null && Math.abs(a - b) >= 1) {
        const c = gapColor(i, i + W, a, b);
        ctx.fillStyle = c || 'rgba(0,0,0,0.7)';
        ctx.fillRect(px(x), py(y + 1) - (c ? 1.5 : 1), z, c ? 3 : 2);
      }
    }
  }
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
    if (S.mode === 'height') ctx.fillStyle = '#000c';
    else if (stair) ctx.fillStyle = '#fff';
    else if (view.digits && view.overlay && !WALL_CHARS[S.L[y][x]]) ctx.fillStyle = 'rgba(255,255,255,0.55)';
    else continue;
    ctx.fillText(STAIR_GLYPH[h] || h, px(x) + z / 2, py(y) + z / 2 + 1);
  }
}

// ---------- 物件 ----------
const CELL_FILL = { '#': 'rgba(220,70,60,0.55)', o: 'rgba(230,160,60,0.5)', '.': 'rgba(255,255,255,0.12)' };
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

function drawObjects(z) {
  const O = S.O;
  const drawFp = (k, o, label) => {
    const fp = fpOf(k, o);
    for (const [cx, cy, ch] of fp.cells) { ctx.fillStyle = CELL_FILL[ch]; ctx.fillRect(px(cx), py(cy), z, z); }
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
  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(px(x + 0.5), py(y + 0.5), Math.max(r, z * 0.4), 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#000'; ctx.lineWidth = 1; ctx.stroke();
  };
  for (const [x, y, g] of O.ENEMY_SPAWNS) dot(x, y, g ? '#ff2a2a' : '#ff7a6a', g ? 4 : 3);
  for (const [x, y] of O.PLAYER_SPAWNS) dot(x, y, '#5fb0ff', 4);
  ctx.font = 'bold 12px system-ui';
  ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  for (const e of O.EXTRACTS) {
    dot(e.x, e.y, '#5dff8a', 5);
    ctx.fillStyle = '#5dff8a';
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
  mctx.strokeStyle = '#ffd34d'; mctx.lineWidth = 1.5;
  mctx.strokeRect(S.ox * s, S.oy * s, (vw / S.zoom) * s, (vh / S.zoom) * s);
}
