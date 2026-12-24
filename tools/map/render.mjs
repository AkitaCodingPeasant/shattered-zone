/** 把地圖畫成 PNG（不需要瀏覽器或額外套件）。座標用內建的點陣數字標在邊上，地名用編號，對照表印在終端機。 */
import { deflateSync, crc32 } from 'zlib';
import { surfaceLevel } from '../../src/data/terrain.js';
import { footprintCells } from '../../src/data/footprints.js';

// 依 TERRAIN 編號：泥土 街道 廣場 草地 木地板 軍械庫 碼頭 水 磚地 廢墟 岩地 沙灘 深淵
const FLOOR = [[150, 120, 85], [165, 165, 170], [200, 195, 180], [95, 150, 75], [170, 115, 60], [120, 140, 165], [150, 100, 60], [50, 110, 190], [180, 110, 95], [130, 125, 100], [125, 125, 130], [220, 205, 150], [22, 14, 40]];
// 依 WALL_STYLE 編號：外牆 城牆 石造 木造 軍械庫 廢墟牆 矮掩體 高山 密林
const WALL = [[25, 22, 30], [45, 40, 60], [25, 22, 30], [60, 32, 15], [30, 40, 65], [70, 65, 55], [240, 150, 40], [50, 45, 50], [20, 60, 30]];
const C = {
  window: [120, 220, 255], stair: [250, 230, 60], cliff: [230, 30, 30], platform: [0, 235, 215], blocked: [150, 40, 90],
  PROPS: [140, 85, 200], CRATES: [255, 60, 255], DOORS: [255, 200, 60], ITEM_SPOTS: [255, 255, 90], ENEMY_SPAWNS: [255, 40, 40], guard: [255, 140, 0], BOSS_SPAWNS: [190, 90, 255], PLAYER_SPAWNS: [40, 110, 255], EXTRACTS: [40, 255, 60],
  part: [255, 255, 255], bg: [18, 18, 22], text: [255, 255, 255],
};
const DIGITS = [
  [7, 5, 5, 5, 7], [2, 6, 2, 2, 7], [7, 1, 7, 4, 7], [7, 1, 7, 1, 7], [5, 5, 7, 1, 1],
  [7, 4, 7, 1, 7], [7, 4, 7, 5, 7], [7, 1, 1, 1, 1], [7, 5, 7, 5, 7], [7, 5, 7, 1, 7],
]; // 0～9，每列三個點（二進位）

function canvas(w, h) {
  const px = Buffer.alloc(w * h * 3);
  const c = { w, h, px };
  c.set = (x, y, col, a = 1) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 3;
    for (let k = 0; k < 3; k++) px[i + k] = px[i + k] * (1 - a) + col[k] * a;
  };
  c.fill = (x, y, fw, fh, col, a) => { for (let j = 0; j < fh; j++) for (let i = 0; i < fw; i++) c.set(x + i, y + j, col, a); };
  c.frame = (x, y, fw, fh, col) => { c.fill(x, y, fw, 1, col); c.fill(x, y + fh - 1, fw, 1, col); c.fill(x, y, 1, fh, col); c.fill(x + fw - 1, y, 1, fh, col); };
  c.num = (x, y, n, col, s = 2) => {
    const t = String(n);
    for (let k = 0; k < t.length; k++) for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) {
      if (DIGITS[+t[k]][r] & (4 >> b)) c.fill(x + (k * 4 + b) * s, y + r * s, s, s, col);
    }
  };
  return c;
}

const MARGIN = 34;
/**
 * data：{ O, surfaces, analysis }。opt：area [x,y,寬,深]、scale、layer（map｜height｜reach）、objects、changed（Set，標出改過的格子）
 * 回傳 { canvas, legend }
 */
export function renderMap(data, opt) {
  const { O, surfaces, analysis: A } = data, t = A.t;
  const [X, Y, w, h] = opt.area, z = opt.scale, W = t.W;
  const c = canvas(MARGIN + w * z, MARGIN + h * z);
  c.fill(0, 0, c.w, c.h, C.bg);
  const sx = (x) => MARGIN + Math.round((x - X) * z), sy = (y) => MARGIN + Math.round((y - Y) * z);
  // 物件一律裁在地圖範圍內，不蓋到座標邊欄
  const box = (x, y, bw, bh, col, a) => {
    const x0 = Math.max(MARGIN, x), y0 = Math.max(MARGIN, y);
    c.fill(x0, y0, x + bw - x0, y + bh - y0, col, a);
  };
  const top = Math.max(1, t.maxLevel);
  for (let y = Y; y < Y + h; y++) for (let x = X; x < X + w; x++) {
    const i = y * W + x, lv = (t.level[i] + t.top[i]) / 2;
    let col;
    if (t.wallType[i]) col = t.wallType[i] === 4 ? C.window : WALL[t.wallStyle[i]];
    else if (opt.layer === 'height') { const v = 45 + (lv / top) * 200; col = t.ramp[i] || t.slope[i] ? C.stair : [v, v, v]; }
    else if (t.ramp[i] || t.slope[i]) col = C.stair;
    else { const f = 0.55 + (lv / top) * 0.6; col = FLOOR[t.floor[i]].map((v) => Math.min(255, v * f)); }
    c.fill(sx(x), sy(y), z, z, col);
    if (opt.layer === 'reach' && !t.solid[i] && !A.reach[i]) c.fill(sx(x), sy(y), z, z, C.blocked, 0.7);
    // 階梯往上的方向：亮邊在高的那側
    if (t.ramp[i] && z >= 4) {
      const d = t.rampDir[i], e = Math.max(1, z >> 2);
      c.fill(sx(x) + (d === 3 ? z - e : 0), sy(y) + (d === 1 ? z - e : 0), d < 2 ? z : e, d < 2 ? e : z, [150, 100, 0]);
    }
  }
  // 走不過去的高低差（兩層以上）
  const e = Math.max(1, Math.round(z / 5));
  if (z >= 2) for (let y = Y; y < Y + h; y++) for (let x = X; x < X + w; x++) {
    const i = y * W + x;
    if (t.wallType[i] === 1 || t.wallType[i] === 2) continue;
    for (const [dx, dy, u, v] of [[1, 0, 1, 0.5], [0, 1, 0.5, 1]]) {
      if (x + dx >= X + w || y + dy >= Y + h) continue;
      const j = i + dx + dy * W;
      if (t.wallType[j] === 1 || t.wallType[j] === 2) continue;
      if (Math.abs(surfaceLevel(t, i, u, v) - surfaceLevel(t, j, dx ? 0 : u, dy ? 0 : v)) >= 1.5) c.fill(sx(x) + (dx ? z - e : 0), sy(y) + (dy ? z - e : 0), dx ? e : z, dy ? e : z, C.cliff);
    }
  }
  for (const p of surfaces.platforms) for (const [x, y, pw, ph] of p.rects) {
    for (let b = Math.max(0, sy(y) - MARGIN); b < sy(y + ph) - MARGIN; b++) for (let a = Math.max(0, sx(x) - MARGIN); a < sx(x + pw) - MARGIN; a++) if ((a + b) % 6 < 2) c.set(a + MARGIN, b + MARGIN, C.platform);
  }
  const legend = [];
  if (opt.objects !== false) {
    const foot = (kind, x, y, turn, col) => {
      for (const [a, b, ch] of footprintCells(kind, x, y, turn).cells) box(sx(a), sy(b), z, z, col, ch === '.' ? 0.4 : 1);
    };
    for (const [k, x, y, turn] of O.PROPS) foot(k, x, y, turn, C.PROPS);
    for (const [x, y, k] of O.CRATES) foot(k, x, y, 0, C.CRATES);
    for (const d of O.DOORS) for (let b = d.y; b < d.y + d.h; b++) for (let a = d.x; a < d.x + d.w; a++) box(sx(a), sy(b), z, z, C.DOORS, 1);
    const s = Math.max(5, z);
    const dot = (x, y, col) => {
      const a = sx(x + 0.5) - (s >> 1), b = sy(y + 0.5) - (s >> 1);
      if (x < X || y < Y || x >= X + w || y >= Y + h) return;
      box(a - 1, b - 1, s + 2, s + 2, [0, 0, 0]); box(a, b, s, s, col);
    };
    for (const [x, y, g] of O.ENEMY_SPAWNS) dot(x, y, g ? C.guard : C.ENEMY_SPAWNS);
    for (const p of O.ITEM_SPOTS) dot(p.x, p.y, C.ITEM_SPOTS);
    for (const b of O.BOSS_SPAWNS) dot(b.x, b.y, C.BOSS_SPAWNS);
    for (const e of O.EXTRACTS) dot(e.x, e.y, C.EXTRACTS);
    // 出生點常和撤離點同一格，畫小一點疊在上面
    for (const [x, y] of O.PLAYER_SPAWNS) if (x >= X && y >= Y && x < X + w && y < Y + h) box(sx(x + 0.5) - 1, sy(y + 0.5) - 1, 3, 3, C.PLAYER_SPAWNS);
    const label = (x, y, text) => {
      const n = legend.length + 1, lw = String(n).length * 8 + 2;
      c.fill(x, y, lw, 14, [0, 0, 0], 0.75); c.num(x + 2, y + 2, n, C.text);
      legend.push(`${n}. ${text}`);
    };
    for (const d of O.DISTRICTS) {
      for (const p of d.parts || []) {
        const [x, y, pw, ph] = p.rect;
        if (x + pw <= X || y + ph <= Y || x >= X + w || y >= Y + h) continue;
        const x0 = Math.max(X, x), y0 = Math.max(Y, y);
        c.frame(sx(x0), sy(y0), sx(Math.min(X + w, x + pw)) - sx(x0), sy(Math.min(Y + h, y + ph)) - sy(y0), C.part);
        label(sx(x0) + 1, sy(y0) + 1, `${d.name}/${p.name}  ${p.rect}`);
      }
      if (d.x >= X && d.y >= Y && d.x < X + w && d.y < Y + h) label(sx(d.x), sy(d.y), `${d.name}  (${d.x}, ${d.y})`);
    }
  }
  if (opt.changed) for (const i of opt.changed) {
    const x = i % W, y = (i / W) | 0;
    if (x < X || y < Y || x >= X + w || y >= Y + h) continue;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) if (!opt.changed.has(i + dx + dy * W)) c.fill(sx(x) + (dx > 0 ? z - 1 : 0), sy(y) + (dy > 0 ? z - 1 : 0), dx ? 1 : z, dy ? 1 : z, [255, 255, 255]);
  }
  // 座標格線與數字
  const step = [5, 10, 20, 50, 100].find((n) => n * z >= 40) || 100;
  for (let x = Math.ceil(X / step) * step; x < X + w; x += step) { c.fill(sx(x), MARGIN - 5, 1, 5, C.text); c.fill(sx(x), MARGIN, 1, h * z, C.text, 0.18); c.num(sx(x) - 6, 12, x, C.text); }
  for (let y = Math.ceil(Y / step) * step; y < Y + h; y += step) { c.fill(MARGIN - 5, sy(y), 5, 1, C.text); c.fill(MARGIN, sy(y), w * z, 1, C.text, 0.18); c.num(3, sy(y) - 5, y, C.text); }
  return { canvas: c, legend };
}

/** 左右並排（修改前｜修改後） */
export function sideBySide(a, b) {
  const c = canvas(a.w + b.w + 8, Math.max(a.h, b.h));
  c.fill(0, 0, c.w, c.h, [255, 255, 255]);
  for (const [src, off] of [[a, 0], [b, a.w + 8]]) for (let y = 0; y < src.h; y++) src.px.copy(c.px, (y * c.w + off) * 3, y * src.w * 3, (y + 1) * src.w * 3);
  return c;
}

export function toPng({ w, h, px }) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3);
  const chunk = (name, d) => {
    const body = Buffer.concat([Buffer.from(name), d]), len = Buffer.alloc(4), crc = Buffer.alloc(4);
    len.writeUInt32BE(d.length); crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
