import * as THREE from 'three';
import { CELL } from '../config.js';
import { TERRAIN } from '../data/terrain.js';
import { terrainNoise } from '../data/wallGeometry.js';

/**
 * 地面材質：每種地面一張可無縫重複的細節貼圖（全部放在同一個貼圖陣列，換地面不必換材質），
 * 著色器依格子查要用哪一張，不同地面的交界就是格子的邊（硬邊界是刻意的）。整張地圖的明暗（高低、牆腳陰影、燈光、大片深淺）仍由 mapArt.js 畫成低解析的 map 貼圖。
 * 細節貼圖只產生一次，跨戰局共用。
 */
const PX = 512;        // 細節貼圖邊長（像素）
export const TILE = 8;        // 一張細節貼圖涵蓋幾公尺
export const M = PX / TILE;   // 每公尺幾個像素
export const SHADE_BASE = '#808080'; // map 貼圖的中性色：這個顏色＝細節貼圖原色
const SHADE_GREY = 0.2159;           // SHADE_BASE 的線性亮度

// ---------- 畫細節貼圖的工具 ----------
/** 固定種子的亂數，每次開遊戲畫出來都一樣 */
function randomFrom(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const rgba = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const hexRgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
/** 顏色調亮（k > 0）或調暗（k < 0） */
export const tone = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * (1 + k))));

/** 超出邊緣的部分在對側再畫一次；(x, y, r) 是圖形的中心與半徑 */
function wrap(c, x, y, r, draw) {
  for (const ox of [-PX, 0, PX]) {
    if (x + ox + r < 0 || x + ox - r > PX) continue;
    for (const oy of [-PX, 0, PX]) {
      if (y + oy + r < 0 || y + oy - r > PX) continue;
      c.save(); c.translate(x + ox, y + oy); draw(); c.restore();
    }
  }
}
/** 以原點為中心的不規則多邊形 */
function blob(c, random, rx, ry, points = 8, rough = 0.3) {
  c.beginPath();
  for (let k = 0; k < points; k++) {
    const a = k / points * Math.PI * 2, r = 1 - rough / 2 + (random() - 0.5) * rough;
    c.lineTo(Math.cos(a) * rx * r, Math.sin(a) * ry * r);
  }
  c.closePath();
}
/** 柔邊的深淺斑塊 */
function mottle(c, random, color, count, size, alpha) {
  for (let n = 0; n < count; n++) {
    const x = random() * PX, y = random() * PX, r = size * (0.5 + random());
    wrap(c, x, y, r, () => {
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, rgba(color, alpha)); g.addColorStop(1, rgba(color, 0));
      c.fillStyle = g; c.fillRect(-r, -r, r * 2, r * 2);
    });
  }
}
/** 小石頭：東北受光、西南有影子（跟太陽方向一致） */
function pebbles(c, random, color, count, min, max) {
  for (let n = 0; n < count; n++) {
    const x = random() * PX, y = random() * PX, r = min + random() * (max - min), seed = 1 + (random() * 1e6 | 0), k = (random() - 0.5) * 0.3;
    wrap(c, x, y, r + 4, () => {
      const at = (dx, dy, s, fill) => { c.save(); c.translate(dx, dy); blob(c, randomFrom(seed), r * s, r * s * 0.8, 7); c.fillStyle = fill; c.fill(); c.restore(); };
      at(-r * 0.3, r * 0.35, 1.08, 'rgba(18,16,18,0.16)');
      at(0, 0, 1, rgba(tone(color, k - 0.1)));
      at(r * 0.16, -r * 0.16, 0.62, rgba(tone(color, k + 0.18)));
    });
  }
}
/** 折線裂縫，旁邊一道受光的細邊 */
function cracks(c, random, count, length, alpha, width = 1.6) {
  for (let n = 0; n < count; n++) {
    const x = random() * PX, y = random() * PX, path = [[0, 0]];
    let a = random() * Math.PI * 2, px = 0, py = 0;
    for (let k = 0; k < 5; k++) { a += (random() - 0.5) * 1.3; const l = length * (0.12 + random() * 0.16); path.push([px += Math.cos(a) * l, py += Math.sin(a) * l]); }
    wrap(c, x, y, length * 1.5, () => {
      for (const [d, color] of [[1.4, `rgba(255,248,230,${alpha * 0.4})`], [0, `rgba(20,18,20,${alpha})`]]) {
        c.strokeStyle = color; c.lineWidth = width; c.beginPath(); path.forEach(([u, v]) => c.lineTo(u - d, v + d)); c.stroke();
      }
    });
  }
}
/** 草葉：一撮三到五根往上散開 */
function tuft(c, random, color, x, y, size) {
  const blades = [];
  for (let k = 0, m = 3 + (random() * 3 | 0); k < m; k++) blades.push([(random() - 0.5) * size * 1.3, -size * (0.5 + random() * 0.6), random() * 0.2]);
  wrap(c, x, y, size * 1.5, () => {
    c.lineWidth = 2.2; c.lineCap = 'round';
    for (const [u, v, k] of blades) { c.strokeStyle = rgba(tone(color, k)); c.beginPath(); c.moveTo(u * 0.25, 0); c.quadraticCurveTo(u * 0.4, v * 0.6, u, v); c.stroke(); }
  });
}
function tufts(c, random, color, count, size) {
  for (let n = 0; n < count; n++) tuft(c, random, color, random() * PX, random() * PX, size);
}
/** 一塊石板或磚：缺角、受光邊、背光邊、表面淡斑（不要深色斑點，看起來像髒污） */
export function stone(c, random, x, y, w, h, color, { gap = 2, chip = 5, bevel = 0.2, vary = 0.2 } = {}) {
  const k = (random() - 0.5) * vary, warm = (random() - 0.5) * vary * 0.35;
  const fill = tone(color, k).map((v, n) => v * (1 + (n - 1) * -warm));
  const cut = [0, 1, 2, 3].map(() => 1 + random() * chip), dots = [];
  for (let n = 0; n < w * h / 700; n++) dots.push([gap + random() * (w - gap * 2 - 4), gap + random() * (h - gap * 2 - 3), 1.5 + random() * 3, random()]);
  const [a, b, d, e] = cut, l = gap, t = gap, r = w - gap, m = h - gap;
  wrap(c, x + w / 2, y + h / 2, Math.max(w, h) / 2 + 2, () => {
    c.translate(-w / 2, -h / 2);
    c.beginPath();
    [[l + a, t], [r - b, t], [r, t + b], [r, m - d], [r - d, m], [l + e, m], [l, m - e], [l, t + a]].forEach(([u, v]) => c.lineTo(u, v));
    c.closePath(); c.fillStyle = rgba(fill); c.fill();
    c.save(); c.clip();
    for (const [u, v, s, q] of dots) { c.fillStyle = `rgba(255,248,232,${q * 0.07})`; c.fillRect(u, v, s, s * 0.7); }
    c.lineWidth = 3.4;
    c.strokeStyle = `rgba(255,246,226,${bevel})`; c.beginPath(); c.moveTo(l + a, t); c.lineTo(r - b, t); c.lineTo(r, t + b); c.lineTo(r, m - d); c.stroke();
    c.strokeStyle = `rgba(16,16,24,${bevel * 1.25})`; c.beginPath(); c.moveTo(l, t + a); c.lineTo(l, m - e); c.lineTo(l + e, m); c.lineTo(r - d, m); c.stroke();
    c.restore();
  });
}
/** 錯縫排列：每排高 h，塊寬在 [w0, w1] 之間；整排剛好接回起點 */
export function courses(random, h, w0, w1, put) {
  for (let y = 0; y < PX; y += h) {
    const widths = [];
    let sum = 0;
    while (sum < PX - w0 / 2) { const w = w0 + random() * (w1 - w0); widths.push(w); sum += w; }
    let x = random() * w1;
    for (const w of widths) { const real = w * PX / sum; put(x % PX, y, real, h); x += real; }
  }
}
export function planks(c, random, color, width, gap) {
  c.fillStyle = rgba(tone(color, -0.62)); c.fillRect(0, 0, PX, PX);
  courses(random, width, M * 1.7, M * 3.4, (x, y, w, h) => {
    const fill = tone(color, (random() - 0.5) * 0.18), grain = [];
    for (let n = 0; n < w * h / 420; n++) grain.push([random() * w, gap + random() * (h - gap * 2), 14 + random() * 50, random()]);
    wrap(c, x + w / 2, y + h / 2, w / 2 + 2, () => {
      c.translate(-w / 2, -h / 2);
      c.beginPath(); c.rect(1, gap / 2, w - 2, h - gap); c.fillStyle = rgba(fill); c.fill(); c.clip();
      for (const [u, v, l, q] of grain) { c.fillStyle = q < 0.62 ? `rgba(40,24,16,${0.05 + q * 0.1})` : `rgba(255,222,176,${(q - 0.5) * 0.24})`; c.fillRect(u, v, l, 1.3); }
      c.fillStyle = 'rgba(255,226,184,0.2)'; c.fillRect(0, gap / 2, w, 1.8); c.fillRect(w - 3, 0, 2, h);
      c.fillStyle = 'rgba(24,14,12,0.26)'; c.fillRect(0, h - gap / 2 - 2.4, w, 2.4);
    });
  });
}

// ---------- 各種地面 ----------
export const fillAll = (c, color) => { c.fillStyle = rgba(color); c.fillRect(0, 0, PX, PX); };
// 每種地面整張貼圖的平均色。畫完會自動校正到這個顏色，所以改紋路不會讓地面變亮或變暗。
const COLOR = Object.fromEntries(Object.entries({
  earth: '#574f42', street: '#777572', plaza: '#7f7768', garden: '#505b44', timber: '#7c6147', armory: '#5c6771',
  dock: '#745a45', brick: '#706861', ruin: '#636454', rock: '#6e675d', sand: '#b5a27c',
}).map(([k, v]) => [k, hexRgb(v)]));

/**
 * 草地：邊緣清楚的大色塊，加上幾叢聚在一起的小草。
 * 色塊都不碰到貼圖邊緣，邊緣一律是底色，所以三張可以任意相鄰，大片草地才看不出重複。
 */
function grass(c, variant) {
  const base = COLOR.garden, light = rgba(tone(base, 0.055)), dark = rgba(tone(base, -0.06));
  fillAll(c, base);
  // 一片＝幾個同色多邊形疊在一起，輪廓才不會每片都像
  const patch = (random, x, y, size, fill) => {
    for (let n = 0; n < 4; n++) {
      const r = size * (0.55 + random() * 0.45), u = x + (random() - 0.5) * size * 1.7, v = y + (random() - 0.5) * size * 1.1;
      const seed = 1 + (random() * 1e6 | 0), points = 6 + (random() * 3 | 0), flat = 0.6 + random() * 0.3, turn = (random() - 0.5) * 0.9;
      wrap(c, u, v, r * 1.15, () => { c.rotate(turn); blob(c, randomFrom(seed), r, r * flat, points, 0.35); c.fillStyle = fill; c.fill(); });
    }
  };
  const own = randomFrom(700 + variant * 977);
  // 中心離邊緣夠遠，整片都在貼圖裡
  const inner = () => PX * 0.3 + own() * PX * 0.4;
  patch(own, inner(), inner(), M * 1.1, dark);
  patch(own, inner(), inner(), M * 1.15, light);
  if (variant !== 2) patch(own, inner(), inner(), M * 0.8, variant === 1 ? dark : light);
  // 以下都離邊緣遠一點，不必跨張接續
  const spot = (margin) => margin + own() * (PX - margin * 2);
  // 短草葉：顏色很接近底色，近看有細節、遠看不搶眼
  for (let n = 0; n < 46; n++) tuft(c, own, tone(base, 0.07), spot(16), spot(16), 7 + own() * 3);
  // 小草三五撮一叢
  for (let n = 0; n < 5; n++) {
    const x = spot(50), y = spot(50);
    for (let k = 0, m = 3 + (own() * 3 | 0); k < m; k++) tuft(c, own, tone(base, 0.18), x + (own() - 0.5) * 60, y + (own() - 0.5) * 40, 9 + own() * 4);
  }
  // 點綴：每張只放一種，一小群
  const x = spot(80), y = spot(80);
  for (let n = 0; n < 5; n++) {
    const u = x + (own() - 0.5) * 90, v = y + (own() - 0.5) * 60;
    if (variant === 2) {
      // 小石頭
      const r = 3 + own() * 3;
      c.save(); c.translate(u, v);
      blob(c, own, r, r * 0.75, 7); c.fillStyle = 'rgb(122,120,108)'; c.fill();
      c.restore();
    } else {
      // 小花：兩張不同顏色
      c.fillStyle = variant === 1 ? 'rgb(168,164,140)' : 'rgb(158,140,84)';
      for (const [du, dv] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) c.fillRect(u + du - 1.2, v + dv - 1.2, 2.4, 2.4);
    }
  }
}

const PAINT = {
  earth(c, random) {
    const base = COLOR.earth;
    fillAll(c, base);
    mottle(c, random, tone(base, -0.25), 18, 70, 0.1);
    mottle(c, random, tone(base, 0.25), 16, 60, 0.18);
    // 踩硬的土塊
    for (let n = 0; n < 44; n++) {
      const x = random() * PX, y = random() * PX, r = 8 + random() * 15, seed = 1 + (random() * 1e6 | 0), light = random() < 0.5;
      wrap(c, x, y, r * 1.2, () => { blob(c, randomFrom(seed), r, r * 0.55, 8, 0.5); c.fillStyle = light ? 'rgba(214,190,144,0.07)' : 'rgba(214,190,144,0.035)'; c.fill(); });
    }
    pebbles(c, random, [118, 107, 92], 20, 2, 4.4);
  },
  street(c, random) {
    const base = COLOR.street;
    fillAll(c, tone(base, -0.28));
    courses(random, M / 2, M * 0.45, M * 0.95, (x, y, w, h) => stone(c, random, x, y, w, h, base, { gap: 1.4, chip: 6, bevel: 0.1, vary: 0.1 }));
  },
  plaza(c, random) {
    const base = COLOR.plaza;
    fillAll(c, tone(base, -0.32));
    // 大小石板拼成 2×2 公尺的單元，每個單元隨機換一種拼法
    const LAYOUTS = [
      [[0, 0, 2, 1], [0, 1, 1, 1], [1, 1, 1, 1]], [[0, 0, 1, 1], [1, 0, 1, 2], [0, 1, 1, 1]],
      [[0, 0, 1, 2], [1, 0, 1, 1], [1, 1, 1, 1]], [[0, 0, 1, 1], [1, 0, 1, 1], [0, 1, 2, 1]], [[0, 0, 2, 2]],
    ];
    for (let y = 0; y < TILE; y += 2) for (let x = 0; x < TILE; x += 2) {
      for (const [u, v, w, h] of LAYOUTS[random() * LAYOUTS.length | 0]) stone(c, random, (x + u) * M, (y + v) * M, w * M, h * M, base, { gap: 1.5, chip: 2, bevel: 0.12, vary: 0.1 });
    }
    cracks(c, random, 4, 70, 0.22);
  },
  // 三張草地可以任意相鄰（見 grass），garden 之後要連著放
  garden: (c) => grass(c, 1),
  garden2: (c) => grass(c, 2),
  garden3: (c) => grass(c, 3),
  timber: (c, random) => planks(c, random, COLOR.timber, PX / 20, 1.8),
  armory(c, random) {
    const base = COLOR.armory;
    fillAll(c, tone(base, -0.3));
    // 方正大石板，角落嵌小方石
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) stone(c, random, x * M, y * M, M, M, base, { gap: 1.4, chip: 2, bevel: 0.2, vary: 0.13 });
    for (let y = 0; y < TILE; y += 2) for (let x = 0; x < TILE; x += 2) {
      wrap(c, x * M, y * M, 14, () => {
        c.rotate(Math.PI / 4);
        c.fillStyle = rgba(tone(base, -0.3)); c.fillRect(-10, -10, 20, 20);
        c.fillStyle = rgba(tone(base, -0.1)); c.fillRect(-8, -8, 16, 16);
        c.fillStyle = 'rgba(230,238,255,0.16)'; c.fillRect(-8, -8, 16, 2);
      });
    }
    cracks(c, random, 6, 50, 0.25);
  },
  dock(c, random) {
    planks(c, random, COLOR.dock, M / 2, 4);
  },
  brick(c, random) {
    const base = COLOR.brick;
    fillAll(c, tone(base, -0.3));
    // 人字形拼磚：每塊 1 × 0.5 公尺
    const h = M / 2;
    for (let y = -1; y < TILE * 2 + 1; y++) for (let x = 0; x < TILE * 2; x++) {
      const k = ((x - y) % 4 + 4) % 4;
      if (y < 0 || y >= TILE * 2) continue;
      if (k === 0) stone(c, random, x * h, y * h, h * 2, h, base, { gap: 1.2, chip: 1, bevel: 0.1, vary: 0.11 });
      else if (k === 2) stone(c, random, x * h, (y - 1) * h, h, h * 2, base, { gap: 1.2, chip: 1, bevel: 0.1, vary: 0.11 });
    }
  },
  ruin(c, random) {
    const base = COLOR.ruin;
    fillAll(c, [87, 83, 69]);
    mottle(c, random, tone(COLOR.garden, 0.05), 24, 50, 0.4);
    pebbles(c, random, base, 36, 2, 5);
    // 破碎的石板，缺了一部分，露出底下的土與草
    courses(random, M, M * 0.8, M * 1.5, (x, y, w, h) => {
      if (random() < 0.2) return;
      if (random() < 0.4) {
        const cut = w * (0.35 + random() * 0.3), drop = h * random() * 0.3;
        stone(c, random, x, y, cut, h - drop, base, { gap: 2.4, chip: 8, bevel: 0.11, vary: 0.12 });
        stone(c, random, x + cut, y + drop, w - cut, h - drop, base, { gap: 2.4, chip: 9, bevel: 0.11, vary: 0.12 });
      } else stone(c, random, x, y, w, h, base, { gap: 2.4, chip: 8, bevel: 0.11, vary: 0.12 });
    });
    cracks(c, random, 9, 60, 0.28);
    tufts(c, random, tone(COLOR.garden, 0.15), 22, 9);
  },
  rock(c, random) {
    const base = COLOR.rock;
    fillAll(c, base);
    mottle(c, random, tone(base, -0.35), 26, 64, 0.1);
    mottle(c, random, tone(base, 0.3), 24, 56, 0.24);
    // 不規則的岩面：每塊一側受光、一側背光
    for (let n = 0; n < 46; n++) {
      const x = random() * PX, y = random() * PX, r = 20 + random() * 36, seed = 1 + (random() * 1e6 | 0), k = (random() - 0.5) * 0.12;
      wrap(c, x, y, r * 1.2, () => {
        const face = (dx, dy, fill) => { c.save(); c.translate(dx, dy); blob(c, randomFrom(seed), r, r * 0.68, 6, 0.55); c.fillStyle = fill; c.fill(); c.restore(); };
        face(-2, 2.4, 'rgba(24,20,22,0.16)');
        face(1.4, -1.6, 'rgba(255,240,214,0.1)');
        face(0, 0, rgba(tone(base, k), 0.8));
      });
    }
    cracks(c, random, 9, 90, 0.24, 1.9);
    pebbles(c, random, tone(base, 0.05), 14, 2, 5);
  },
  sand(c, random) {
    const base = COLOR.sand;
    fillAll(c, base);
    mottle(c, random, tone(base, -0.22), 24, 62, 0.1);
    mottle(c, random, tone(base, 0.16), 24, 60, 0.3);
    // 風吹的沙紋：頻率取整數才接得起來
    const K = Math.PI * 2 / PX;
    for (let y = 0; y < PX; y += 16) {
      for (const [d, color] of [[2, 'rgba(92,72,48,0.17)'], [0, 'rgba(255,240,206,0.18)']]) for (const oy of [-PX, 0, PX]) {
        c.strokeStyle = color; c.lineWidth = 2; c.beginPath();
        for (let x = 0; x <= PX; x += 8) c.lineTo(x, y + oy + d + Math.sin(x * K * 2 + y * K) * 9 + Math.sin(x * K * 5 + y * K * 3) * 4);
        c.stroke();
      }
    }
    pebbles(c, random, [168, 152, 124], 14, 1.8, 4);
  },
};
const LAYERS = Object.keys(PAINT);
const TERRAIN_NAME = Object.fromEntries(Object.entries(TERRAIN).map(([name, id]) => [id, name]));

let shared = null;

const toLinear = Float32Array.from({ length: 256 }, (_, v) => (v <= 10 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
const toByte = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

/** 把像素的平均色（線性亮度）校正成 target；整段用同一個比例，明暗對比不變 */
function matchAverage(pixels, target) {
  for (let ch = 0; ch < 3; ch++) {
    let sum = 0;
    for (let i = ch; i < pixels.length; i += 4) sum += toLinear[pixels[i]];
    const k = toLinear[Math.round(target[ch])] / (sum / (pixels.length / 4));
    const table = Uint8Array.from({ length: 256 }, (_, v) => Math.min(255, Math.round(toByte(toLinear[v] * k))));
    for (let i = ch; i < pixels.length; i += 4) pixels[i] = table[pixels[i]];
  }
}

/**
 * 把一組畫法 { 名稱: (c, random) => … } 各畫成一層，做成貼圖陣列（wallArt.js 也用）。
 * average(名稱)：這一層的平均色。連續幾層回傳同一個顏色物件時一起校正，它們相鄰才不會有色差。
 */
export function detailTexture(paint, seed, average) {
  const names = Object.keys(paint);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(PX * PX * 4 * names.length);
  names.forEach((name, k) => {
    c.save();
    paint[name](c, randomFrom(seed + k * 977));
    c.restore();
    data.set(c.getImageData(0, 0, PX, PX).data, k * PX * PX * 4);
  });
  const layer = PX * PX * 4;
  for (let from = 0, to; from < names.length; from = to) {
    const target = average(names[from]);
    for (to = from + 1; to < names.length && average(names[to]) === target;) to++;
    matchAverage(data.subarray(from * layer, to * layer), target);
  }
  const detail = new THREE.DataArrayTexture(data, PX, PX, names.length);
  detail.colorSpace = THREE.SRGBColorSpace;
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
  detail.magFilter = THREE.LinearFilter;
  detail.minFilter = THREE.LinearMipmapLinearFilter;
  detail.generateMipmaps = true;
  detail.needsUpdate = true;
  return detail;
}

/** 每格一個像素：用細節貼圖的第幾張 */
function cellTexture(map) {
  const layers = Uint8Array.from(map.floor, (id, i) => {
    const layer = Math.max(0, LAYERS.indexOf(TERRAIN_NAME[id]));
    if (id !== TERRAIN.garden) return layer;
    // 每 TILE 公尺換一張草地
    const x = Math.floor((i % map.W) * CELL / TILE), y = Math.floor(Math.floor(i / map.W) * CELL / TILE);
    return layer + Math.min(2, Math.floor(terrainNoise(x, y) * 3));
  });
  const tex = new THREE.DataTexture(layers, map.W, map.H, THREE.RedFormat);
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

/** shade：整張地圖的明暗貼圖（以 SHADE_BASE 為中性色） */
export function makeGroundMaterial(map, shade) {
  const detail = (shared ??= detailTexture(PAINT, 101, (name) => COLOR[name.replace(/\d+$/, '')]));
  const cells = cellTexture(map);
  const material = new THREE.MeshStandardMaterial({ map: shade, roughness: 0.98 });
  material.addEventListener('dispose', () => cells.dispose());
  const uniforms = { tDetail: { value: detail }, tCells: { value: cells } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      varying vec2 vGround, vDetail;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vGround = position.xz;
      vDetail = abs(normal.y) < 0.3 ? vec2(position.x + position.z, position.y) : position.xz; // 階梯豎板用高度
    `);
    shader.fragmentShader = `
      varying vec2 vGround, vDetail;
      uniform highp sampler2DArray tDetail;
      uniform sampler2D tCells;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      ivec2 cell = clamp(ivec2(floor(vGround / ${CELL.toFixed(1)})), ivec2(0), textureSize(tCells, 0) - 1);
      float layer = floor(texelFetch(tCells, cell, 0).r * 255.0 + 0.5);
      vec3 ground = texture(tDetail, vec3(vDetail / ${TILE.toFixed(1)}, layer)).rgb;
      // 明暗貼圖比中性色亮的部分是疊上去的白光或燈光，深色地面也要提亮：取相乘與疊色的平均
      vec3 shade = diffuseColor.rgb;
      vec3 glow = max(shade - ${SHADE_GREY}, 0.0) / ${(1 - SHADE_GREY).toFixed(4)};
      vec3 lit = ground * shade / ${SHADE_GREY};
      diffuseColor.rgb = mix(lit, ground * min(shade / ${SHADE_GREY}, 1.0) + glow * (1.0 - ground), 0.5);
    `);
  };
  material.customProgramCacheKey = () => 'ground';
  return material;
}
