/**
 * 產生「海崖港城」(src/data/maps/harbor/) 的初版地圖：配置圖、高度圖、物件。
 *   node tools/gen-harbor.mjs
 * 只用來打底：之後用地圖編輯器修改。重新執行會覆蓋 harbor 的三個檔案。
 *
 * 地勢北高南低：北邊高山、東邊與南邊是海；河從山上切過城鎮流進港口。
 *   港口碼頭 1 層 → 下城 2 → 3 → 市集 4 → 5 → 上城 6 → 城堡外郭 7、內城 8、城牆步道 9
 * 檢查用遊戲本身的解析器（terrain.js、footprints.js），並從出生點找路，確認走不出地圖、各區都走得到。
 */
import { writeFileSync, mkdirSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { parseTerrain, updatePassability, levelCell, heightText } from '../src/data/terrain.js';
import { placeObjects, footprintCells } from '../src/data/footprints.js';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/data/maps/harbor');
const W = 400, H = 300;

// ---------- 亂數（固定種子，每次產生一樣） ----------
let seed = 20261219;
const rand = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
const chance = (p) => rand() < p;

// ---------- 格子 ----------
const F = Array.from({ length: H }, () => Array(W).fill('.'));   // 配置字元
const LV = Array.from({ length: H }, () => Array(W).fill(0));    // 高度層
const ST = Array.from({ length: H }, () => Array(W).fill(null)); // 階梯字元（覆蓋高度）
const KIND = Array.from({ length: H }, () => Array(W).fill(0));  // 0 空地、1 道路（保留）、2 建築、3 邊界／水
const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const SOLID = new Set(['M', '*', '~', '#', 'W', 'B', 'T', 'A', 'R', 'c', 'w']);
const walkable = (x, y) => inb(x, y) && !SOLID.has(F[y][x]);
const flat = (x, y) => walkable(x, y) && !ST[y][x];

function rect(x, y, w, h, fn) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (inb(i, j)) fn(i, j); }
const paint = (x, y, w, h, ch, lv, kind) => rect(x, y, w, h, (i, j) => {
  if (ch != null) F[j][i] = ch;
  if (lv != null) { LV[j][i] = lv; ST[j][i] = null; }
  if (kind != null) KIND[j][i] = kind;
});
const stairs = (x, y, w, h, ch) => rect(x, y, w, h, (i, j) => { ST[j][i] = ch; if (SOLID.has(F[j][i])) F[j][i] = ':'; KIND[j][i] = 1; });

// ---------- 地勢 ----------
/** 城鎮的梯田：越北越高 */
const band = (y) => (y < 105 ? 6 : y < 140 ? 5 : y < 175 ? 4 : y < 205 ? 3 : 2);
const northY = (x) => {
  if (x >= 46 && x <= 98) return 8;               // 礦場的山凹
  if (x >= 226 && x <= 289) return 46;             // 上城
  if (x >= 290 && x <= 356) return 30;             // 城堡
  return 40 + Math.round(7 * Math.sin(x / 37) + 4 * Math.sin(x / 13 + 1));
};
const westX = (y) => Math.max(6, 20 + Math.round(12 * Math.sin(y / 41 + 0.6) + 4 * Math.sin(y / 17) + 3 * Math.sin(y / 7)));
const coastY = (x) => (x < 112 ? 262 + Math.round(9 * Math.sin(x / 27 + 1) + 4 * Math.sin(x / 9)) : 244);
const eastX = (y) => 364 + Math.round(8 * Math.sin(y / 21) + 4 * Math.sin(y / 9));
const rx = (y) => Math.round(206 + 8 * Math.sin(y / 29) + 5 * Math.sin(y / 11)); // 河的中線
/** 平滑雜訊 0～1（田園的丘陵用） */
const hashN = (x, y) => { const h = Math.imul(x * 374761393 + y * 668265263, 1274126177); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
function vnoise(x, y, s) {
  const fx = x / s, fy = y / s, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (hashN(x0, y0) * (1 - su) + hashN(x0 + 1, y0) * su) * (1 - sv) + (hashN(x0, y0 + 1) * (1 - su) + hashN(x0 + 1, y0 + 1) * su) * sv;
}

for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    LV[y][x] = band(y);
    let ch = '.';
    if (y >= coastY(x) || (y > 112 && x > eastX(y))) { ch = '~'; LV[y][x] = 0; }
    else if (y < northY(x) || (x > 356 && y <= 112)) ch = 'M';
    else if (x < westX(y)) ch = '*';
    F[y][x] = ch;
    if (ch !== '.') KIND[y][x] = 3;
  }
}

// 河：在峽谷裡，比兩岸低兩層（城中段低三層）
for (let y = 0; y < 244; y++) {
  const c = rx(y);
  for (let x = c - 3; x <= c + 3; x++) { F[y][x] = '~'; LV[y][x] = y < 46 ? 4 : Math.max(0, band(y) - (y >= 100 && y < 200 ? 3 : 2)); KIND[y][x] = 3; }
  // 兩岸各留 2 格河岸步道
  for (const x of [c - 5, c - 4, c + 4, c + 5]) if (F[y][x] === '.') { F[y][x] = ':'; KIND[y][x] = 1; }
}

// ---------- 港口 ----------
paint(112, 226, eastX(230) - 112, 18, ':', 1, 1);
paint(112, 236, eastX(240) - 112, 8, 'd', 1, 1);
paint(120, 240, 108, 4, 'd', 0, 1);                                           // 下層碼頭（貼著水面）
for (const px of [150, 184, 262, 292]) paint(px, 244, 4, 22, 'h', px < 228 ? 0 : 1, 1); // 棧橋
paint(318, 244, 12, 7, 'd', 0, 1);                                            // 造船台的下水處
paint(344, 244, 4, 40, '%', 1, 1);                                            // 防波堤
paint(112, 205, 6, 21, ':', null, 1);                                         // 城牆邊的下城小路

// ---------- 城外：田園、漁村、礦場 ----------
for (let y = 0; y < H; y++) for (let x = 0; x < 104; x++) {
  if (F[y][x] !== '.') continue;
  if (y >= 232) { const beach = y >= coastY(x) - 10; F[y][x] = beach ? 's' : '.'; LV[y][x] = beach ? 1 : 2; continue; } // 漁村與沙灘
  F[y][x] = ((x >> 4) + (y >> 4)) % 3 === 0 ? '.' : ',';                     // 田
  // 丘陵：離城牆越近越平
  const n = vnoise(x, y, 22);
  let off = n < 0.3 ? -1 : n < 0.62 ? 0 : n < 0.82 ? 1 : 2;
  const d = Math.hypot(x - 50, y - 112);                                      // 風車丘
  if (d < 9) off = 3; else if (d < 14) off = Math.max(off, 2);
  if (x >= 92) off = Math.min(off, 0);
  LV[y][x] = Math.min(9, Math.max(1, band(y) + off));
}
paint(50, coastY(50) - 2, 3, 16, 'h', 1, 1);                                  // 漁村的小棧橋
// 礦場：外圈 6 層，往下兩圈
paint(52, 12, 44, 34, '%', 6, 1);
paint(58, 16, 30, 25, '%', 5, 0);
paint(64, 22, 18, 13, '%', 4, 0);
paint(68, 26, 10, 6, '%', 3, 0);                                              // 最深的坑
// 農路
paint(60, 46, 4, 186, '.', null, 1);
paint(westX(152) + 2, 150, 104 - westX(152) - 2, 6, '.', null, 1);
paint(20, 228, 84, 4, '.', null, 1);

// 田埂（矮掩體）
for (let k = 0; k < 26; k++) {
  const x = ri(26, 96), y = ri(60, 222), len = ri(4, 9), horiz = chance(0.5);
  rect(x, y, horiz ? len : 1, horiz ? 1 : len, (i, j) => { if (F[j][i] === ',' && KIND[j][i] === 0) F[j][i] = 'c'; });
}

// ---------- 城牆（西） ----------
// 步道 3 格寬（外側一格是胸牆），比兩側高兩層；城門在 y 150～155
for (let y = 0; y < H; y++) {
  if (F[y][105] === 'M' || F[y][105] === '~') continue;
  const lv = Math.max(band(y), y >= 232 ? 1 : 0) + 2;
  for (let x = 104; x <= 106; x++) { F[y][x] = x === 104 ? 'c' : ':'; LV[y][x] = lv; KIND[y][x] = 1; }
}
for (let y = 1; y < H; y++) if (LV[y][105] < LV[y - 1][105] && F[y][105] === ':' && F[y + 1]?.[105] === ':') stairs(105, y, 2, 1, '^');
paint(104, 150, 3, 6, ':', 4, 1);                                              // 城門洞
paint(100, 144, 4, 6, 'W', 4, 2); paint(100, 156, 4, 6, 'W', 4, 2);             // 城門塔
paint(107, 0, 6, H, null, null, null);
for (let y = 0; y < H; y++) for (let x = 107; x <= 112; x++) if (F[y][x] === '.') { F[y][x] = ':'; KIND[y][x] = 1; } // 城牆內側的路
for (const y of [70, 120, 186, 214]) if (F[y][109] === ':' && LV[y][109] + 2 === LV[y][106]) stairs(107, y, 2, 2, '<');

// ---------- 城堡 ----------
paint(290, 30, 67, 71, '.', 7, 0);                                             // 外郭
const ring = (x0, y0, x1, y1, t, lv) => {                                      // 城牆步道一圈，外緣是胸牆
  rect(x0, y0, x1 - x0 + 1, y1 - y0 + 1, (i, j) => {
    const inner = i >= x0 + t && i <= x1 - t && j >= y0 + t && j <= y1 - t;
    if (inner) return;
    const edge = i === x0 || i === x1 || j === y0 || j === y1;
    F[j][i] = edge ? 'c' : ':'; LV[j][i] = lv; ST[j][i] = null; KIND[j][i] = 1;
  });
};
ring(290, 30, 356, 100, 4, 9);
for (const [cx, cy] of [[290, 30], [349, 30], [290, 93], [349, 93]]) {            // 角樓：步道加寬
  rect(cx, cy, 8, 8, (i, j) => { F[j][i] = (i === 290 || i === 356 || j === 30 || j === 100) ? 'c' : ':'; LV[j][i] = 9; KIND[j][i] = 1; });
}
paint(318, 97, 8, 4, ':', 7, 1);                                               // 城門洞
paint(316, 101, 2, 12, 'W', 6, 2); paint(326, 101, 2, 12, 'W', 6, 2);           // 甕城
paint(318, 101, 8, 12, ':', 6, 1);
stairs(318, 101, 8, 1, '^');
stairs(294, 60, 2, 2, '<'); stairs(305, 34, 2, 2, '^'); stairs(351, 80, 2, 2, '>');
stairs(305, 95, 2, 2, 'v'); stairs(340, 95, 2, 2, 'v');
// 內城：高一層，邊緣是胸牆
paint(322, 34, 31, 37, 'b', 8, 0);
rect(322, 34, 1, 37, (i, j) => { F[j][i] = 'c'; });
rect(322, 70, 31, 1, (i, j) => { F[j][i] = 'c'; });
paint(330, 70, 4, 1, 'b', 8, 1);
stairs(330, 71, 4, 1, '^');
paint(296, 82, 25, 13, '.', 7, 1);                                             // 練兵場
for (const [x, y] of [[300, 86], [306, 90], [312, 86]]) F[y][x] = 'c';

// ---------- 上城、商業街、市集 ----------
paint(226, 46, 64, 67, null, 6, null);
paint(226, 46, 64, 30, null, 7, null);                                         // 上城北半再高一層
for (let y = 46; y < 113; y++) for (let x = 226; x < 290; x++) if (F[y][x] === '.') F[y][x] = ',';
paint(255, 46, 4, 67, ':', null, 1);                                           // 上城大街
paint(226, 76, 64, 4, ':', 6, 1);
paint(236, 168, 8, 58, ':', null, 1);                                          // 商業街（港口 → 市集）
paint(236, 140, 50, 28, ';', 4, 1);                                            // 市集廣場
paint(236, 140, 50, 12, null, 5, null);                                        // 北半高一層，中間用斜坡接
paint(268, 113, 8, 27, ':', null, 1);                                          // 商業街（市集 → 上城）
paint(268, 113, 62, 9, ':', 5, 1);                                             // 商業街（→ 城堡）
paint(268, 113, 8, 1, ':', 5, 1);
paint(255, 113, 13, 4, ':', 5, 1);

// ---------- 街道 ----------
const streets = [
  // 西區
  [146, 46, 6, 180], [113, 96, 88, 4], [113, 128, 88, 4], [113, 164, 88, 4], [113, 196, 88, 4], [113, 216, 88, 4],
  // 河東（河與商業街之間）
  [216, 96, 10, 4], [216, 128, 52, 4], [216, 196, 20, 4], [216, 216, 20, 4],
  // 東區
  [308, 122, 4, 104], [286, 128, 80, 4], [286, 164, 80, 4], [244, 196, 122, 4], [290, 101, 26, 4],
];
for (const [x, y, w, h] of streets) rect(x, y, w, h, (i, j) => { if (KIND[j][i] !== 3) { F[j][i] = ':'; KIND[j][i] = 1; } });
// 橋：跟兩岸同高
for (const y0 of [96, 128, 164, 216]) {
  for (let y = y0; y < y0 + 4; y++) for (let x = rx(y) - 3; x <= rx(y) + 3; x++) { F[y][x] = '='; LV[y][x] = band(y); KIND[y][x] = 1; }
}

// ---------- 建築 ----------
const DIRS = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
/** 這塊地能不能蓋：全部是空地、同一高度 */
function lotFree(x, y, w, h) {
  let lv = null, ok = true;
  rect(x, y, w, h, (i, j) => {
    if (!inb(i, j) || KIND[j][i] !== 0 || !walkable(i, j) || ST[j][i]) ok = false;
    else if (lv == null) lv = LV[j][i];
  });
  return ok;
}
/** 這塊地裡南北方向高度改變的列（只允許一條，左右一致） */
function levelBreaks(x, y, w, h) {
  const out = [];
  for (let j = y + 1; j < y + h; j++) {
    const a = LV[j][x], b = LV[j - 1][x];
    for (let i = x; i < x + w; i++) if (LV[j][i] !== a || LV[j - 1][i] !== b) return null;
    if (a !== b) out.push(j);
  }
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (LV[j][i] !== LV[j][x]) return null;
  return out;
}

/**
 * 蓋房子：外牆＋房間隔間＋門＋窗。shape：rect、L（缺一角）；front：主要大門朝哪邊。
 * 跨兩層：地塊裡有一條高度分界（北高南低）時，那條列做成隔間，隔間的門洞做成室內樓梯。
 */
function house(x, y, w, h, o) {
  const { wall = 'B', floor = '_', front = 's', shape = 'rect', shop = false, split = true } = o;
  const breaks = levelBreaks(x, y, w, h);
  if (!breaks || breaks.length > 1) return false;
  const brk = breaks[0];
  if (brk != null && (brk - y < 4 || y + h - brk < 4)) return false;
  const mask = Array.from({ length: h }, () => Array(w).fill(false));
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) mask[j][i] = true;
  if (shape === 'L') {
    // 缺一角（不在正面那側），缺掉的地方變成院子
    const cw = Math.floor(w * 0.45), ch = Math.floor(h * 0.45);
    const right = front === 'w' ? true : front === 'e' ? false : chance(0.5);
    const top = front === 's' ? true : front === 'n' ? false : chance(0.5);
    const cx0 = right ? w - cw : 0, cy0 = top ? 0 : h - ch;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (i >= cx0 && i < cx0 + cw && j >= cy0 && j < cy0 + ch) mask[j][i] = false;
  }
  const at = (i, j) => i >= 0 && j >= 0 && i < w && j < h && mask[j][i];
  const isWall = (i, j) => !at(i, j) && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => at(i + dx, j + dy)));
  // 先畫牆與地板
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = x + i, Y = y + j;
    if (at(i, j)) { F[Y][X] = floor; KIND[Y][X] = 2; }
    else if (isWall(i, j)) { F[Y][X] = wall; KIND[Y][X] = 2; }
    else { F[Y][X] = ','; KIND[Y][X] = 0; } // 院子
  }
  const parts = []; // 隔間的格子（避開開窗）
  const stairCols = new Set(); // 室內樓梯所在的欄（直向隔間要避開）
  const openGap = (cells, stairCh) => {
    // 在隔間上找兩格相鄰、兩側都是室內的位置開門
    const cand = [];
    for (let k = 0; k + 1 < cells.length; k++) {
      const [i1, j1] = cells[k], [i2, j2] = cells[k + 1];
      if (Math.abs(i1 - i2) + Math.abs(j1 - j2) !== 1) continue;
      const side = (i, j) => (i1 === i2 ? at(i - 1, j) && at(i + 1, j) : at(i, j - 1) && at(i, j + 1));
      if (side(i1, j1) && side(i2, j2)) cand.push(k);
    }
    if (!cand.length) return false;
    const k = cand[Math.floor(rand() * cand.length)];
    for (const [i, j] of [cells[k], cells[k + 1]]) {
      F[y + j][x + i] = floor;
      if (stairCh) ST[y + j][x + i] = stairCh;
    }
    return true;
  };
  const wallLine = (cells) => { for (const [i, j] of cells) { F[y + j][x + i] = wall; parts.push(`${i},${j}`); } };
  // 跨兩層：分界那一列做隔間＋樓梯
  if (brk != null) {
    const j = brk - y, cells = [];
    for (let i = 0; i < w; i++) if (at(i, j)) { cells.push([i, j]); mask[j][i] = false; }
    wallLine(cells);
    for (const [i] of cells) mask[j][i] = true; // 判斷門洞兩側用
    if (!openGap(cells, '^')) return false;
    for (const [i] of cells) if (ST[y + j][x + i]) stairCols.add(i);
    for (const [i] of cells) mask[j][i] = false;
  }
  // 一般隔間：寬的房子切一刀，高的房子在其中一半再切一刀
  const interior = [];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (at(i, j)) interior.push([i, j]);
  const bx0 = Math.min(...interior.map((c) => c[0])), bx1 = Math.max(...interior.map((c) => c[0]));
  const by0 = Math.min(...interior.map((c) => c[1])), by1 = Math.max(...interior.map((c) => c[1]));
  if (split && bx1 - bx0 + 1 >= 9) {
    let sx = bx0 + 3 + Math.floor(rand() * (bx1 - bx0 - 5));
    for (let k = 0; k < 12 && [sx - 1, sx, sx + 1].some((c) => stairCols.has(c)); k++) sx = bx0 + 3 + Math.floor(rand() * (bx1 - bx0 - 5));
    const cells = [];
    const nearStairCol = [sx - 1, sx, sx + 1].some((c) => stairCols.has(c));
    if (!nearStairCol) for (let j = by0; j <= by1; j++) if (at(sx, j) && (brk == null || j !== brk - y)) cells.push([sx, j]);
    // 跨兩層時隔間分成上下兩段，各開一個門
    const segs = brk == null ? [cells] : [cells.filter((c) => c[1] < brk - y), cells.filter((c) => c[1] > brk - y)];
    for (const seg of segs) {
      if (seg.length < 4) continue;
      for (const [i, j] of seg) mask[j][i] = false;
      wallLine(seg);
      for (const [i, j] of seg) mask[j][i] = true;
      openGap(seg);
      for (const [i, j] of seg) if (F[y + j][x + i] === wall) mask[j][i] = false;
    }
  }
  if (split && brk == null && by1 - by0 + 1 >= 10) {
    const sy = by0 + 3 + Math.floor(rand() * (by1 - by0 - 5));
    const left = chance(0.5), cells = [];
    for (let i = bx0; i <= bx1; i++) {
      if (!at(i, sy)) { if (cells.length) break; continue; }
      if (left ? i > (bx0 + bx1) / 2 : i < (bx0 + bx1) / 2) continue;
      cells.push([i, sy]);
    }
    if (cells.length >= 3) {
      for (const [i, j] of cells) mask[j][i] = false;
      wallLine(cells);
      for (const [i, j] of cells) mask[j][i] = true;
      openGap(cells);
      for (const [i, j] of cells) if (F[y + j][x + i] === wall) mask[j][i] = false;
    }
  }
  // 外牆上的候選段：牆的外側可走、內側是室內
  const sideCells = (d) => {
    const [dx, dy] = DIRS[d], out = [];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const X = x + i, Y = y + j;
      if (F[Y][X] !== wall || !at(i - dx, j - dy)) continue;
      if (!walkable(X + dx, Y + dy) || KIND[Y + dy]?.[X + dx] === 2 && F[Y + dy][X + dx] !== ',') continue;
      if (parts.includes(`${i - dx},${j - dy}`)) continue;
      out.push([i, j]);
    }
    out.sort((a, b) => (dx ? a[1] - b[1] : a[0] - b[0]));
    return out;
  };
  const runs = (cells, n, d) => {
    const [dx] = DIRS[d], res = [];
    for (let k = 0; k + n <= cells.length; k++) {
      let ok = true;
      for (let m = 1; m < n; m++) {
        const [a, b] = cells[k + m - 1], [c, e] = cells[k + m];
        if (dx ? !(a === c && e === b + 1) : !(b === e && c === a + 1)) ok = false;
      }
      if (ok) res.push(cells.slice(k, k + n));
    }
    return res;
  };
  const used = new Set();
  const pickRun = (d, n) => {
    const opts = runs(sideCells(d), n, d).filter((r) => r.every(([i, j]) => !used.has(`${i},${j}`)
      && ![[-1, 0], [1, 0], [0, -1], [0, 1]].some(([a, b]) => used.has(`${i + a},${j + b}`))));
    if (!opts.length) return null;
    return opts[Math.floor(rand() * opts.length)];
  };
  // 大門（必要），後門（有時）
  const doorSides = [front, ...Object.keys(DIRS).filter((d) => d !== front)];
  let door = null;
  for (const d of doorSides) { door = pickRun(d, 2); if (door) break; }
  if (!door) return 'nodoor';
  for (const [i, j] of door) { F[y + j][x + i] = floor; used.add(`${i},${j}`); }
  if (chance(0.3)) { const back = pickRun({ n: 's', s: 'n', e: 'w', w: 'e' }[front], 2); if (back) for (const [i, j] of back) { F[y + j][x + i] = floor; used.add(`${i},${j}`); } }
  // 窗：大一點、少一點；每面牆最多一扇，有的牆不開窗
  for (const d of Object.keys(DIRS)) {
    const p = d === front ? (shop ? 1 : 0.75) : 0.4;
    if (!chance(p)) continue;
    const n = d === front && shop ? 4 : ri(2, 3);
    const r = pickRun(d, n) || pickRun(d, 2);
    if (r) for (const [i, j] of r) { F[y + j][x + i] = 'w'; used.add(`${i},${j}`); }
  }
  connectRooms(x, y, w, h, wall, floor, door);
  return true;
}

/** 從大門走得到每個房間：有封死的房間，就在隔間牆上打一個 2 格的門洞 */
function connectRooms(x, y, w, h, wall, floor, door) {
  const inside = (i, j) => i >= 0 && j >= 0 && i < w && j < h && F[y + j][x + i] === floor;
  const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let guard = 0; guard < 8; guard++) {
    const seen = new Set(door.map(([i, j]) => `${i},${j}`));
    const q = [...door];
    for (let k = 0; k < q.length; k++) {
      const [i, j] = q[k];
      for (const [dx, dy] of N4) {
        const a = i + dx, b = j + dy, key = `${a},${b}`;
        if (!seen.has(key) && inside(a, b)) { seen.add(key); q.push([a, b]); }
      }
    }
    let missing = false;
    for (let j = 0; j < h && !missing; j++) for (let i = 0; i < w; i++) if (inside(i, j) && !seen.has(`${i},${j}`)) { missing = true; break; }
    if (!missing) return;
    // 找一格隔間牆：一側走得到、對側走不到，連同牆上相鄰的一格一起打通
    let opened = false;
    for (let j = 1; j < h - 1 && !opened; j++) for (let i = 1; i < w - 1 && !opened; i++) {
      if (F[y + j][x + i] !== wall || ST[y + j][x + i]) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        const A = [i - dx, j - dy], B = [i + dx, j + dy];
        if (!inside(...A) || !inside(...B)) continue;
        if (seen.has(`${A[0]},${A[1]}`) === seen.has(`${B[0]},${B[1]}`)) continue;
        if (LV[y + A[1]][x + A[0]] !== LV[y + B[1]][x + B[0]]) continue;
        F[y + j][x + i] = floor;
        const [ni, nj] = [i + dy, j + dx]; // 沿著牆的下一格
        if (F[y + nj]?.[x + ni] === wall && inside(ni - dx, nj - dy) && inside(ni + dx, nj + dy)) F[y + nj][x + ni] = floor;
        opened = true;
        break;
      }
    }
    if (!opened) return;
  }
}

/** 一個街廓切成地塊（地塊之間留 2 格巷子），每塊蓋一間房子 */
function block(x, y, w, h, style) {
  const lots = [];
  // 整個街廓墊高或下沉一層（跟周圍街道之間變成擋土牆，可以翻越，路口自動放階梯）
  const r = rand(), off = r < (style.raise ?? 0.3) ? 1 : r > 1 - (style.sink ?? 0.1) ? -1 : 0;
  if (off) rect(x, y, w, h, (i, j) => { if (KIND[j][i] === 0 && walkable(i, j) && !ST[j][i]) LV[j][i] = Math.min(8, Math.max(1, LV[j][i] + off)); });
  const cut = (x, y, w, h) => {
    const maxW = style.maxW || 16, maxH = style.maxH || 14;
    if (w > maxW && (w >= h || h <= maxH)) {
      const a = Math.max(style.minW || 8, Math.floor(w * (0.35 + rand() * 0.3)));
      if (w - a - 2 >= (style.minW || 8)) { cut(x, y, a, h); cut(x + a + 2, y, w - a - 2, h); return; }
    }
    if (h > maxH) {
      const a = Math.max(style.minH || 7, Math.floor(h * (0.35 + rand() * 0.3)));
      if (h - a - 2 >= (style.minH || 7)) { cut(x, y, w, a); cut(x, y + a + 2, w, h - a - 2); return; }
    }
    lots.push([x, y, w, h]);
  };
  cut(x, y, w, h);
  let built = 0;
  for (let [lx, ly, lw, lh] of lots) {
    // 地塊被路、河切到就縮小
    while (lw >= 6 && lh >= 6 && !lotFree(lx, ly, lw, lh)) {
      if (!lotFree(lx, ly, lw, 1)) { ly++; lh--; } else if (!lotFree(lx, ly + lh - 1, lw, 1)) lh--;
      else if (!lotFree(lx, ly, 1, lh)) { lx++; lw--; } else if (!lotFree(lx + lw - 1, ly, 1, lh)) lw--;
      else break;
    }
    if (lw < 6 || lh < 6 || !lotFree(lx, ly, lw, lh)) continue;
    if (chance(style.yard ?? 0.12)) { yard(lx, ly, lw, lh); continue; }
    const front = style.front || nearestOpen(lx, ly, lw, lh);
    const shape = lw >= 10 && lh >= 9 && chance(style.L ?? 0.3) ? 'L' : 'rect';
    if (house(lx, ly, lw, lh, { ...style, front, shape }) === true) built++;
    else rect(lx, ly, lw, lh, (i, j) => { F[j][i] = ','; KIND[j][i] = 0; ST[j][i] = null; });
  }
  return built;
}
function nearestOpen(x, y, w, h) {
  const score = (d) => {
    let n = 0;
    const [dx, dy] = DIRS[d];
    const cells = d === 'n' || d === 's' ? Array.from({ length: w }, (_, i) => [x + i, d === 'n' ? y - 1 : y + h]) : Array.from({ length: h }, (_, j) => [d === 'w' ? x - 1 : x + w, y + j]);
    for (const [i, j] of cells) if (inb(i, j) && KIND[j][i] === 1) n += 2; else if (walkable(i, j)) n++;
    void dx; void dy;
    return n;
  };
  return Object.keys(DIRS).sort((a, b) => score(b) - score(a))[0];
}
const yards = [];
function yard(x, y, w, h) {
  rect(x, y, w, h, (i, j) => { if (F[j][i] === '.') F[j][i] = ','; });
  yards.push([x, y, w, h]);
}

// 特別的建築（先蓋）
const special = (x, y, w, h, o) => {
  if (!lotFree(x, y, w, h)) { console.warn('特別建築的地被占了', o.name, x, y); return; }
  const r = house(x, y, w, h, o);
  if (r !== true) console.warn('特別建築沒蓋成', o.name, r);
};
// 城堡
special(332, 38, 18, 21, { name: '主堡', wall: 'B', floor: 'a', front: 's' });
special(324, 39, 7, 12, { name: '禮拜堂', wall: 'B', floor: 'b', front: 's', split: false });
special(297, 39, 22, 17, { name: '大廳', wall: 'B', floor: 'b', front: 's' });
special(297, 60, 22, 16, { name: '兵營', wall: 'B', floor: '_', front: 'e' });
special(324, 77, 26, 12, { name: '馬廄', wall: 'T', floor: '_', front: 'n' });
// 教堂、燈塔、倉庫
special(158, 66, 24, 26, { name: '教堂', wall: 'B', floor: 'b', front: 's', split: false });
paint(340, 283, 12, 11, '%', 1, 0);
special(341, 284, 10, 9, { name: '燈塔', wall: 'B', floor: 'b', front: 'n', split: false });

// 街廓
const TOWN = { wall: 'B', floor: '_' }, WOOD = { wall: 'T', floor: '_' };
// 西區住宅（梯田，有些房子跨兩層）
for (const [y0, y1] of [[46, 95], [100, 127], [132, 163], [168, 195], [200, 215], [220, 225]]) {
  block(113, y0, 33, y1 - y0 + 1, { ...TOWN, maxW: 15, maxH: 26 });
  block(152, y0, 52, y1 - y0 + 1, { ...(y0 > 160 ? WOOD : TOWN), maxW: 14, maxH: 26 });
}
// 河東
for (const [y0, y1] of [[100, 127], [168, 195], [200, 215], [220, 225]]) block(216, y0, 20, y1 - y0 + 1, { ...WOOD, maxW: 12, maxH: 26 });
// 商業街兩側的店面（正面朝街、大窗當櫃台）
for (let y = 170; y < 224; y += 11) {
  block(226, y, 10, 9, { wall: 'T', floor: '_', front: 'e', shop: true, yard: 0, maxW: 12, maxH: 12, raise: 0, sink: 0 });
  block(244, y, 11, 9, { wall: 'B', floor: '_', front: 'w', shop: true, yard: 0, maxW: 12, maxH: 12, raise: 0, sink: 0 });
}
for (let y = 122; y < 139; y += 9) {
  block(259, y, 9, 8, { wall: 'B', floor: '_', front: 'e', shop: true, yard: 0, maxW: 12, maxH: 12, raise: 0, sink: 0 });
  block(276, y, 10, 8, { wall: 'T', floor: '_', front: 'w', shop: true, yard: 0, maxW: 12, maxH: 12, raise: 0, sink: 0 });
}
// 上城（大宅，有院子）
block(228, 48, 26, 27, { wall: 'B', floor: 'a', maxW: 18, maxH: 18, yard: 0.25, L: 0.5 });
block(260, 48, 29, 27, { wall: 'B', floor: 'a', maxW: 18, maxH: 18, yard: 0.25, L: 0.5 });
block(228, 81, 26, 31, { wall: 'B', floor: 'a', maxW: 18, maxH: 18, yard: 0.25, L: 0.5 });
block(260, 81, 29, 31, { wall: 'B', floor: 'a', maxW: 18, maxH: 18, yard: 0.25, L: 0.5 });
// 東區住宅：靠海那半邊高一層（海崖上）
rect(334, 122, 40, 83, (i, j) => { if (walkable(i, j) && KIND[j][i] !== 3 && !ST[j][i]) LV[j][i] += 1; });
for (const [y0, y1] of [[106, 112], [133, 163], [168, 195]]) {
  block(288, y0, 19, y1 - y0 + 1, { ...TOWN, maxW: 14, maxH: 26 });
  block(313, y0, eastX(y0) - 318, y1 - y0 + 1, { ...TOWN, maxW: 14, maxH: 26 });
}
block(276, 168, 30, 27, { ...TOWN, maxW: 14, maxH: 26 });
// 倉庫區、造船廠（大空間）
block(250, 201, 116, 24, { wall: 'T', floor: '_', maxW: 26, maxH: 24, minW: 14, yard: 0.1, split: false, front: 's', raise: 0, sink: 0 });
block(120, 201, 25, 24, { ...WOOD, maxW: 12 });
// 田園的農舍、漁村
for (const [x, y] of [[30, 70], [74, 92], [34, 120], [80, 180], [28, 196], [70, 130]]) block(x, y, ri(11, 15), ri(9, 12), { ...WOOD, yard: 0, front: null, raise: 0, sink: 0 });
for (let x = 26; x < 96; x += 16) block(x, 236, 12, 10, { ...WOOD, yard: 0.15, front: 's', raise: 0, sink: 0 });

const nearStair = (x, y) => [[0, -1], [0, 1], [-1, 0], [1, 0]].some(([a, b]) => inb(x + a, y + b) && ST[y + b][x + a]);
// 高差一層可以直接跨上去，不再自動放樓梯

// ---------- 高低交界不要是直線：把空地的高度圖扭曲一下，邊緣變得彎彎曲曲 ----------
// 只動戶外空地（不動建築、邊界、水、橋、棧橋、城牆、城堡、碼頭），樓梯附近 3 格保持原樣
const warpable = (x, y) => inb(x, y) && walkable(x, y) && !ST[y][x] && (KIND[y][x] === 0 || KIND[y][x] === 1)
  && !['h', '=', '~', 'd'].includes(F[y][x])
  && !(x >= 99 && x <= 113)                          // 西城牆與內側路
  && !(y < 244 && Math.abs(x - rx(y)) <= 6)          // 河岸步道（峽谷邊保持整齊）
  && !(x >= 286 && x <= 360 && y <= 114)             // 城堡
  && !(x >= 112 && y >= 224);                        // 港口碼頭
const nearStairR = (x, y, r) => { for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) if (inb(i, j) && ST[j][i] && ST[j][i] !== '/') return true; return false; };
function roughen() {
  const src = LV.map((row) => row.slice());
  let changed = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!warpable(x, y) || nearStairR(x, y, 3)) continue;
    // 兩層雜訊：大的彎曲（±4 格）加小的鋸齒（±1.5 格）
    const dx = (vnoise(x + 900, y, 11) - 0.5) * 8 + (vnoise(x + 300, y, 4) - 0.5) * 3;
    const dy = (vnoise(x, y + 700, 11) - 0.5) * 8 + (vnoise(x, y + 500, 4) - 0.5) * 3;
    const sx = Math.round(x + dx), sy = Math.round(y + dy);
    if (!warpable(sx, sy)) continue;
    if (src[sy][sx] !== src[y][x]) { LV[y][x] = src[sy][sx]; changed++; }
  }
  return changed;
}
const roughCells = roughen();

// ---------- 高差兩層以上的地方改成一階一階的單層平台（每階至少 2 格寬），可以直接跨上去 ----------
function terrace(r = 2) {
  let changed = 0, again = true;
  while (again) {
    again = false;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!warpable(x, y)) continue;
      let need = LV[y][x];
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (i * i + j * j > r * r + 1 || !warpable(x + i, y + j)) continue;
        need = Math.max(need, LV[y + j][x + i] - 1);
      }
      if (need > LV[y][x]) { LV[y][x] = need; changed++; again = true; }
    }
  }
  return changed;
}
const terraceCells = terrace();

// ---------- 物件 ----------
const taken = new Set();
const PROPS = [];
function prop(kind, x, y, turn = 0) {
  const { cells } = footprintCells(kind, x, y, turn);
  let lv = null;
  for (const [cx, cy, ch] of cells) {
    if (!flat(cx, cy) || taken.has(`${cx},${cy}`) || (ch !== '.' && nearStair(cx, cy))) return false;
    if (lv == null) lv = LV[cy][cx]; else if (LV[cy][cx] !== lv) return false;
    if (ch !== '.' && KIND[cy][cx] === 1 && !['stall', 'fountain', 'wagon', 'stack', 'bollard', 'lamp', 'banner'].includes(kind)) return false;
  }
  for (const [cx, cy] of cells) taken.add(`${cx},${cy}`);
  PROPS.push([kind, x, y, turn]);
  return true;
}
// 市集
prop('fountain', 259, 161);
for (const [x, y, t] of [[242, 144, 0], [248, 144, 0], [254, 144, 0], [266, 144, 0], [272, 144, 0], [242, 162, 2], [248, 162, 2], [266, 163, 2], [272, 163, 2], [280, 159, 1]]) prop('stall', x, y, t);
// 路燈：商業街、市集、港口
for (let y = 172; y < 224; y += 14) { prop('lamp', 236, y); prop('lamp', 242, y); }
for (let y = 116; y < 138; y += 10) prop('lamp', 268, y);
for (let x = 120; x < 360; x += 24) prop('lamp', x, 227);
// 港口：繫纜樁、貨堆、馬車
for (let x = 116; x < 362; x += 9) prop('bollard', x, 241);
for (let k = 0; k < 18; k++) prop('stack', ri(116, 360), ri(229, 236));
for (let k = 0; k < 6; k++) prop('wagon', ri(116, 360), ri(228, 234), ri(0, 3));
// 倉庫區、造船廠
for (let k = 0; k < 14; k++) prop('stack', ri(250, 364), ri(200, 224));
// 上城、院子、田園的樹
for (const [x, y, w, h] of yards) for (let k = 0; k < Math.max(1, (w * h) / 40); k++) prop('tree', ri(x + 1, x + w - 2), ri(y + 1, y + h - 2));
for (let k = 0; k < 70; k++) prop('tree', ri(24, 100), ri(50, 228));
for (let k = 0; k < 8; k++) prop('wagon', ri(30, 96), ri(60, 220), ri(0, 3));
// 城堡
for (const x of [300, 312, 340, 346]) prop('banner', x, 80);
prop('monument', 336, 62);
prop('fountain', 300, 57);
// 教堂前、上城
prop('monument', 168, 102);
for (let y = 50; y < 110; y += 12) prop('lamp', 255, y);
// 漁村
for (let k = 0; k < 8; k++) prop('stack', ri(24, 100), ri(248, 258));

const DISTRICTS = [
  { name: '港口碼頭', x: 200, y: 234, cover: 'wood' },
  { name: '倉庫與造船廠', x: 310, y: 212, cover: 'wood' },
  { name: '燈塔', x: 345, y: 274, cover: 'stone' },
  { name: '漁村', x: 60, y: 248, cover: 'wood' },
  { name: '城外田園', x: 58, y: 140, cover: 'farm' },
  { name: '礦場', x: 74, y: 28, cover: 'stone' },
  { name: '西區住宅', x: 150, y: 150, cover: 'wood' },
  { name: '教堂', x: 170, y: 80, cover: 'stone' },
  { name: '河谷', x: 206, y: 180, cover: 'stone' },
  { name: '商業街', x: 240, y: 196, cover: 'wood' },
  { name: '市集廣場', x: 260, y: 154, cover: 'wood' },
  { name: '上城', x: 256, y: 78, cover: 'stone' },
  { name: '東區住宅', x: 330, y: 165, cover: 'wood' },
  { name: '城堡', x: 312, y: 57, cover: 'stone' },
];
const EXTRACTS = [
  { x: 264, y: 262, name: '商船棧橋' },
  { x: 72, y: 14, name: '礦場山口' },
  { x: 24, y: 152, name: '西郊林道' },
  { x: 346, y: 66, name: '城堡密道' },
  { x: 40, y: 262, name: '漁村小船' },
  { x: 345, y: 280, name: '燈塔' },
];
const PLAYER_SPAWNS = [[30, 100], [72, 44], [36, 244], [186, 262], [150, 236], [355, 230], [257, 60], [120, 60]];

// ---------- 箱子與敵人 ----------
const shuffleR = (arr) => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
const inCastle = (x, y) => x >= 286 && x <= 360 && y <= 114;
const inUptown = (x, y) => x >= 226 && x < 290 && y >= 46 && y < 113;
const inHarbor = (x, y) => x >= 112 && y >= 201;
const pickKind = (x, y) => {
  const w = inCastle(x, y) ? [['weapon', 40], ['safe', 15], ['crate', 30], ['medical', 15]]
    : inUptown(x, y) ? [['safe', 25], ['crate', 40], ['medical', 15], ['weapon', 20]]
    : inHarbor(x, y) ? [['crate', 70], ['weapon', 15], ['medical', 10], ['safe', 5]]
    : [['crate', 55], ['medical', 20], ['weapon', 18], ['safe', 7]];
  let r = rand() * w.reduce((t, e) => t + e[1], 0);
  for (const [k, v] of w) { r -= v; if (r <= 0) return k; }
  return w[0][0];
};
const solidAt = (x, y) => !inb(x, y) || SOLID.has(F[y][x]);
const okCell = (x, y) => flat(x, y) && !taken.has(`${x},${y}`) && !nearStair(x, y);
/** 門口：牆與牆之間的地板（左右或上下都是牆） */
const doorway = (x, y) => (solidAt(x - 1, y) && solidAt(x + 1, y)) || (solidAt(x, y - 1) && solidAt(x, y + 1));
const nearDoor = (x, y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (flat(x + i, y + j) && doorway(x + i, y + j)) return true; return false; };
const CRATES = [];
const crateAt = [];
const farFrom = (list, x, y, d) => list.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 >= d * d);
{
  // 屋內靠牆（每格都至少有一邊貼牆），避開門口；戶外少量（碼頭、城堡）
  const cand = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 2; x++) {
    const kind = KIND[y][x];
    const indoor = kind === 2 && KIND[y][x + 1] === 2;
    const outdoorOk = (inHarbor(x, y) || inCastle(x, y)) && kind !== 2 && KIND[y][x + 1] !== 2;
    if (!indoor && !outdoorOk) continue;
    if (!okCell(x, y) || !okCell(x + 1, y) || LV[y][x] !== LV[y][x + 1]) continue;
    const against = (i) => solidAt(i, y - 1) || solidAt(i, y + 1);
    if (!(against(x) && against(x + 1)) && !solidAt(x - 1, y) && !solidAt(x + 2, y)) continue;
    if (nearDoor(x, y) || nearDoor(x + 1, y)) continue;
    cand.push([x, y, indoor]);
  }
  shuffleR(cand);
  cand.sort((a, b) => b[2] - a[2]); // 屋內優先
  for (const [x, y, indoor] of cand) {
    if (CRATES.length >= 175) break;
    if (!indoor && rand() < 0.85) continue;
    if (!farFrom(crateAt, x, y, 8)) continue;
    const kind = pickKind(x, y);
    const w = kind === 'crate' || kind === 'weapon' ? 2 : 1;
    CRATES.push([x, y, kind]);
    crateAt.push([x, y]);
    for (let i = 0; i < w; i++) taken.add(`${x + i},${y}`);
  }
}
// 敵人生成點：平均散布（彼此 13 格以上），城堡內城與上城有隊長
const ENEMY_SPAWNS = [[336, 50, 'guard'], [306, 46, 'guard'], [310, 88, 'guard'], [262, 60, 'guard'], [190, 232, 'guard']];
for (const [x, y] of ENEMY_SPAWNS) if (!okCell(x, y)) console.log(`⚠ 隊長點位不能站：(${x}, ${y})`);
{
  const cand = [];
  for (let y = 2; y < H - 2; y += 2) for (let x = 2; x < W - 2; x += 2) if (okCell(x, y) && okCell(x + 1, y) && okCell(x, y + 1)) cand.push([x, y]);
  shuffleR(cand);
  for (const [x, y] of cand) if (farFrom(ENEMY_SPAWNS, x, y, 13)) ENEMY_SPAWNS.push([x, y]);
}

// ---------- 輸出與檢查 ----------
const layout = F.map((r) => r.join('')).join('\n') + '\n';
const height = heightText(LV.map((r, y) => r.map((v, x) => ST[y][x] || levelCell(v))));
// 找路：從港口出發，看哪些地方走不到、會不會走到地圖邊緣；擋住路的箱子拿掉再算一次
const V = [[0, -1], [0, 1], [-1, 0], [1, 0]];
let t, seen, leak, errs;
for (let pass = 0; ; pass++) {
  t = parseTerrain(layout, height);
  placeObjects(t, PROPS, CRATES);
  updatePassability(t);
  seen = new Uint8Array(W * H);
  const q = [226 * W + 240];
  seen[q[0]] = 1;
  leak = null;
  for (let k = 0; k < q.length; k++) {
    const i = q[k], x = i % W, y = (i / W) | 0;
    if (x === 0 || y === 0 || x === W - 1 || y === H - 1) leak = leak || [x, y];
    for (let d = 0; d < 4; d++) {
      if (!t.passOrth[i * 4 + d]) continue;
      const j = (y + V[d][1]) * W + x + V[d][0];
      if (!seen[j]) { seen[j] = 1; q.push(j); }
    }
  }
  const lost = (x, y) => inb(x, y) && !t.solid[y * W + x] && !seen[y * W + x];
  const bad = CRATES.filter(([x, y, k]) => { const w = k === 'crate' || k === 'weapon' ? 2 : 1; for (let i = -1; i <= w; i++) for (let j = -1; j <= 1; j++) if (lost(x + i, y + j)) return true; return false; });
  if (!bad.length || pass > 5) break;
  for (const c of bad) CRATES.splice(CRATES.indexOf(c), 1);
}
errs = [...t.errors];
for (const e of EXTRACTS) if (t.solid[e.y * W + e.x]) errs.push(`撤離點「${e.name}」在實心格 (${e.x}, ${e.y})`);
for (const [x, y] of PLAYER_SPAWNS) if (t.solid[y * W + x]) errs.push(`出生點在實心格 (${x}, ${y})`);
for (const [x, y] of ENEMY_SPAWNS) if (t.solid[y * W + x] || !seen[y * W + x]) errs.push(`敵人點位不能用 (${x}, ${y})`);
let open = 0, reached = 0;
for (let i = 0; i < W * H; i++) if (!t.solid[i]) { open++; if (seen[i]) reached++; }
const unreachable = [...DISTRICTS, ...EXTRACTS.map((e) => ({ ...e, name: `撤離點 ${e.name}` })), ...PLAYER_SPAWNS.map(([x, y]) => ({ x, y, name: '出生點' }))]
  .filter((p) => !seen[p.y * W + p.x]);

mkdirSync(OUT, { recursive: true });
writeFileSync(resolve(OUT, 'layout.txt'), layout);
writeFileSync(resolve(OUT, 'height.txt'), height);
const js = (v) => JSON.stringify(v);
writeFileSync(resolve(OUT, 'objects.js'), `// 海崖港城的物件（由 tools/gen-harbor.mjs 產生初版，之後可直接修改）。座標為格子 x, y。
export const DISTRICTS = [
${DISTRICTS.map((d) => `  ${js(d)},`).join('\n')}
];

export const PLAYER_SPAWNS = ${js(PLAYER_SPAWNS)};

export const EXTRACTS = [
${EXTRACTS.map((e) => `  ${js(e)},`).join('\n')}
];

// [x, y, 種類]
export const CRATES = [
${Array.from({ length: Math.ceil(CRATES.length / 8) }, (_, k) => '  ' + CRATES.slice(k * 8, k * 8 + 8).map(js).join(', ') + ',').join('\n')}
];

// [x, y, 'guard'?]：guard 一定會生成衛兵隊長
export const ENEMY_SPAWNS = [
${Array.from({ length: Math.ceil(ENEMY_SPAWNS.length / 10) }, (_, k) => '  ' + ENEMY_SPAWNS.slice(k * 10, k * 10 + 10).map(js).join(', ') + ',').join('\n')}
];

// [種類, x, y, 轉向（×90°）]
export const PROPS = [
${Array.from({ length: Math.ceil(PROPS.length / 6) }, (_, k) => '  ' + PROPS.slice(k * 6, k * 6 + 6).map(js).join(', ') + ',').join('\n')}
];
`);

console.log(`地圖 ${W}×${H}，可走 ${open} 格，從港口走得到 ${reached} 格（${((reached / open) * 100).toFixed(1)}%）`);
console.log(`箱子 ${CRATES.length} 個，敵人點位 ${ENEMY_SPAWNS.length} 個，道具 ${PROPS.length} 個，交界扭曲改了 ${roughCells} 格，墊成單層平台 ${terraceCells} 格`);
if (leak) console.log(`⚠ 走得到地圖邊緣：(${leak[0]}, ${leak[1]})`);
if (unreachable.length) console.log('⚠ 走不到：' + unreachable.map((p) => `${p.name} (${p.x}, ${p.y})`).join('、'));
if (errs.length) console.log(`⚠ 地圖錯誤 ${errs.length} 個：\n  ` + errs.slice(0, 40).join('\n  '));
else console.log('沒有地圖錯誤');
