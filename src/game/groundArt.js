import * as THREE from 'three';
import { CELL } from '../config.js';
import { TERRAIN, isVoidFloor } from '../data/terrain.js';

/**
 * 地面材質：每種地面一張可無縫重複的細節貼圖（全部放在同一個貼圖陣列，換地面不必換材質），
 * 著色器依格子查要用哪一張。草地、泥土、岩地、沙灘的交界用雜訊推成不規則邊緣，
 * 也會稍微長進旁邊的石板路。整張地圖的明暗（高低、牆腳陰影、燈光、大片深淺）仍由 mapArt.js 畫成低解析的 map 貼圖。
 * 細節貼圖與雜訊只產生一次，跨戰局共用。
 */
const PX = 512;        // 細節貼圖邊長（像素）
const TILE = 8;        // 一張細節貼圖涵蓋幾公尺
const M = PX / TILE;   // 每公尺幾個像素
const NOISE_PX = 256;
const NOISE_NEAR = 16; // 邊緣雜訊幾公尺重複一次
export const SHADE_BASE = '#808080'; // map 貼圖的中性色：這個顏色＝細節貼圖原色
const SHADE_GAIN = 1 / 0.2159;       // SHADE_BASE 換成線性亮度的倒數

// ---------- 畫細節貼圖的工具 ----------
/** 固定種子的亂數，每次開遊戲畫出來都一樣 */
function randomFrom(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const rgba = ([r, g, b], a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
const hexRgb = (hex) => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
/** 顏色調亮（k > 0）或調暗（k < 0） */
const tone = (c, k) => c.map((v) => Math.max(0, Math.min(255, v * (1 + k))));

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
      at(-r * 0.3, r * 0.35, 1.08, 'rgba(18,16,18,0.38)');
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
function tufts(c, random, color, count, size) {
  for (let n = 0; n < count; n++) {
    const x = random() * PX, y = random() * PX, blades = [];
    for (let k = 0, m = 3 + (random() * 3 | 0); k < m; k++) blades.push([(random() - 0.5) * size * 1.3, -size * (0.5 + random() * 0.6), (random() - 0.42) * 0.55]);
    wrap(c, x, y, size * 1.5, () => {
      c.lineWidth = 2.2; c.lineCap = 'round';
      c.strokeStyle = 'rgba(16,24,18,0.25)'; c.beginPath();
      for (const [u, v] of blades) { c.moveTo(-1.5, 2); c.lineTo(u - 2, v * 0.7 + 2.5); }
      c.stroke();
      for (const [u, v, k] of blades) { c.strokeStyle = rgba(tone(color, k)); c.beginPath(); c.moveTo(u * 0.25, 0); c.quadraticCurveTo(u * 0.4, v * 0.6, u, v); c.stroke(); }
    });
  }
}
/** 一塊石板或磚：缺角、受光邊、背光邊、表面斑點 */
function stone(c, random, x, y, w, h, color, { gap = 2, chip = 5, bevel = 0.2, vary = 0.2 } = {}) {
  const k = (random() - 0.5) * vary, warm = (random() - 0.5) * vary * 0.35;
  const fill = tone(color, k).map((v, n) => v * (1 + (n - 1) * -warm));
  const cut = [0, 1, 2, 3].map(() => 1 + random() * chip), dots = [];
  for (let n = 0; n < w * h / 260; n++) dots.push([gap + random() * (w - gap * 2 - 4), gap + random() * (h - gap * 2 - 3), 1.5 + random() * 3, random()]);
  const [a, b, d, e] = cut, l = gap, t = gap, r = w - gap, m = h - gap;
  wrap(c, x + w / 2, y + h / 2, Math.max(w, h) / 2 + 2, () => {
    c.translate(-w / 2, -h / 2);
    c.beginPath();
    [[l + a, t], [r - b, t], [r, t + b], [r, m - d], [r - d, m], [l + e, m], [l, m - e], [l, t + a]].forEach(([u, v]) => c.lineTo(u, v));
    c.closePath(); c.fillStyle = rgba(fill); c.fill();
    c.save(); c.clip();
    for (const [u, v, s, q] of dots) { c.fillStyle = q < 0.55 ? `rgba(20,18,24,${0.05 + q * 0.13})` : `rgba(255,248,232,${(q - 0.5) * 0.2})`; c.fillRect(u, v, s, s * 0.7); }
    c.lineWidth = 3.4;
    c.strokeStyle = `rgba(255,246,226,${bevel})`; c.beginPath(); c.moveTo(l + a, t); c.lineTo(r - b, t); c.lineTo(r, t + b); c.lineTo(r, m - d); c.stroke();
    c.strokeStyle = `rgba(16,16,24,${bevel * 1.25})`; c.beginPath(); c.moveTo(l, t + a); c.lineTo(l, m - e); c.lineTo(l + e, m); c.lineTo(r - d, m); c.stroke();
    c.restore();
  });
}
/** 錯縫排列：每排高 h，塊寬在 [w0, w1] 之間；整排剛好接回起點 */
function courses(random, h, w0, w1, put) {
  for (let y = 0; y < PX; y += h) {
    const widths = [];
    let sum = 0;
    while (sum < PX - w0 / 2) { const w = w0 + random() * (w1 - w0); widths.push(w); sum += w; }
    let x = random() * w1;
    for (const w of widths) { const real = w * PX / sum; put(x % PX, y, real, h); x += real; }
  }
}
function planks(c, random, color, width, gap) {
  c.fillStyle = rgba(tone(color, -0.62)); c.fillRect(0, 0, PX, PX);
  courses(random, width, M * 1.7, M * 3.4, (x, y, w, h) => {
    const fill = tone(color, (random() - 0.5) * 0.18), grain = [];
    for (let n = 0; n < w * h / 420; n++) grain.push([random() * w, gap + random() * (h - gap * 2), 14 + random() * 50, random()]);
    const knot = random() < 0.16 ? [w * (0.2 + random() * 0.6), h * (0.35 + random() * 0.3)] : null;
    wrap(c, x + w / 2, y + h / 2, w / 2 + 2, () => {
      c.translate(-w / 2, -h / 2);
      c.beginPath(); c.rect(1, gap / 2, w - 2, h - gap); c.fillStyle = rgba(fill); c.fill(); c.clip();
      for (const [u, v, l, q] of grain) { c.fillStyle = q < 0.62 ? `rgba(40,24,16,${0.08 + q * 0.18})` : `rgba(255,222,176,${(q - 0.5) * 0.24})`; c.fillRect(u, v, l, 1.3); }
      if (knot) for (const [s, a] of [[5, 0.16], [2.6, 0.32]]) { c.fillStyle = `rgba(38,22,15,${a})`; c.beginPath(); c.ellipse(knot[0], knot[1], s * 1.7, s, 0, 0, 7); c.fill(); }
      c.fillStyle = 'rgba(255,226,184,0.2)'; c.fillRect(0, gap / 2, w, 1.8); c.fillRect(w - 3, 0, 2, h);
      c.fillStyle = 'rgba(24,14,12,0.26)'; c.fillRect(0, h - gap / 2 - 2.4, w, 2.4);
      c.fillStyle = 'rgba(26,20,20,0.6)';
      for (const u of [6, w - 8]) for (const v of [h * 0.28, h * 0.72]) c.fillRect(u - 1, v - 1, 2.6, 2.6);
    });
  });
}

// ---------- 各種地面 ----------
const fillAll = (c, color) => { c.fillStyle = rgba(color); c.fillRect(0, 0, PX, PX); };
const COLOR = Object.fromEntries(Object.entries({
  earth: '#5c5142', street: '#7d7b78', plaza: '#877e6e', garden: '#4d5b40', timber: '#87694d', armory: '#606c77',
  dock: '#7a624e', brick: '#7a645b', ruin: '#6a6c5a', rock: '#736b62', sand: '#b5a27c',
}).map(([k, v]) => [k, hexRgb(v)]));

const PAINT = {
  earth(c, random) {
    const base = COLOR.earth;
    fillAll(c, base);
    mottle(c, random, tone(base, -0.25), 18, 70, 0.22);
    mottle(c, random, tone(base, 0.25), 16, 60, 0.18);
    // 踩硬的土塊
    for (let n = 0; n < 44; n++) {
      const x = random() * PX, y = random() * PX, r = 8 + random() * 15, seed = 1 + (random() * 1e6 | 0), light = random() < 0.5;
      wrap(c, x, y, r * 1.2, () => { blob(c, randomFrom(seed), r, r * 0.55, 8, 0.5); c.fillStyle = light ? 'rgba(214,190,144,0.07)' : 'rgba(26,20,16,0.09)'; c.fill(); });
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
      for (const [u, v, w, h] of LAYOUTS[random() * LAYOUTS.length | 0]) stone(c, random, (x + u) * M, (y + v) * M, w * M, h * M, base, { gap: 1.5, chip: 6, bevel: 0.12, vary: 0.1 });
    }
    cracks(c, random, 4, 70, 0.22);
  },
  garden(c, random) {
    // 草地面積最大，保持素淨：柔和的深淺，加上少量低對比的草叢
    const base = COLOR.garden;
    fillAll(c, base);
    mottle(c, random, tone(base, -0.22), 18, 70, 0.22);
    mottle(c, random, tone(base, 0.2), 16, 70, 0.2);
    tufts(c, random, tone(base, -0.12), 46, 11);
    tufts(c, random, tone(base, 0.14), 34, 10);
  },
  timber: (c, random) => planks(c, random, COLOR.timber, PX / 20, 1.8),
  armory(c, random) {
    const base = COLOR.armory;
    fillAll(c, tone(base, -0.5));
    // 方正大石板，角落嵌小方石
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) stone(c, random, x * M, y * M, M, M, base, { gap: 1.4, chip: 2, bevel: 0.2, vary: 0.13 });
    for (let y = 0; y < TILE; y += 2) for (let x = 0; x < TILE; x += 2) {
      wrap(c, x * M, y * M, 14, () => {
        c.rotate(Math.PI / 4);
        c.fillStyle = rgba(tone(base, -0.55)); c.fillRect(-10, -10, 20, 20);
        c.fillStyle = rgba(tone(base, -0.22)); c.fillRect(-8, -8, 16, 16);
        c.fillStyle = 'rgba(230,238,255,0.16)'; c.fillRect(-8, -8, 16, 2);
      });
    }
    cracks(c, random, 6, 50, 0.25);
  },
  dock(c, random) {
    planks(c, random, COLOR.dock, M / 2, 4);
    mottle(c, random, [52, 58, 56], 20, 50, 0.2);
    cracks(c, random, 8, 34, 0.25);
  },
  brick(c, random) {
    const base = COLOR.brick;
    fillAll(c, tone(base, -0.3));
    // 人字形拼磚：每塊 1 × 0.5 公尺
    const h = M / 2;
    for (let y = -1; y < TILE * 2 + 1; y++) for (let x = 0; x < TILE * 2; x++) {
      const k = ((x - y) % 4 + 4) % 4;
      if (y < 0 || y >= TILE * 2) continue;
      if (k === 0) stone(c, random, x * h, y * h, h * 2, h, base, { gap: 1.2, chip: 3, bevel: 0.1, vary: 0.11 });
      else if (k === 2) stone(c, random, x * h, (y - 1) * h, h, h * 2, base, { gap: 1.2, chip: 3, bevel: 0.1, vary: 0.11 });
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
    mottle(c, random, tone(base, -0.35), 26, 64, 0.3);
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
    mottle(c, random, tone(base, -0.22), 24, 62, 0.28);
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
function sharedTextures() {
  if (shared) return shared;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = PX;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  const data = new Uint8Array(PX * PX * 4 * LAYERS.length);
  LAYERS.forEach((name, k) => {
    c.clearRect(0, 0, PX, PX);
    PAINT[name](c, randomFrom(101 + k * 977));
    data.set(c.getImageData(0, 0, PX, PX).data, k * PX * PX * 4);
  });
  const detail = new THREE.DataArrayTexture(data, PX, PX, LAYERS.length);
  detail.colorSpace = THREE.SRGBColorSpace;
  shared = { detail, noise: noiseTexture() };
  for (const t of Object.values(shared)) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
  }
  return shared;
}

/** RG：交界往哪裡推。四個方向都能接續 */
function noiseTexture() {
  const N = NOISE_PX, data = new Uint8Array(N * N * 4);
  const smooth = (t) => t * t * (3 - 2 * t);
  const channel = (k, octaves) => {
    const random = randomFrom(7 + k * 131);
    const grids = octaves.map(([cells, weight]) => [cells, weight, Float32Array.from({ length: cells * cells }, random)]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0;
      for (const [C, weight, g] of grids) {
        const u = x / N * C, w = y / N * C, i = Math.floor(u), j = Math.floor(w), fu = smooth(u - i), fv = smooth(w - j);
        const i1 = (i + 1) % C, j1 = (j + 1) % C;
        v += weight * ((g[j * C + i] * (1 - fu) + g[j * C + i1] * fu) * (1 - fv) + (g[j1 * C + i] * (1 - fu) + g[j1 * C + i1] * fu) * fv);
      }
      data[(y * N + x) * 4 + k] = v * 255;
    }
  };
  channel(0, [[14, 0.62], [40, 0.38]]);
  channel(1, [[14, 0.62], [40, 0.38]]);
  return new THREE.DataTexture(data, N, N);
}

const FIXED = 0, PAVED = 1, SOFT = 2;
const PUSH_SOFT = 2.6, PUSH_PAVED = 1.8; // 交界最多推移的公尺數是這個值的一半
const REACH = Math.ceil(PUSH_SOFT / 2 / CELL);
const SPREAD = { earth: SOFT, garden: SOFT, rock: SOFT, sand: SOFT, ruin: SOFT, street: PAVED, plaza: PAVED, brick: PAVED };

/**
 * 每格一個像素：R = 細節貼圖第幾張，G = 交界規則（固定、鋪面、自然），B = 高度層，A = 斜坡加 1、自然地面加 2。
 * 牆、階梯與不可走的地面不參與交界；不同高度的格子之間只有斜坡會互相混合，崖邊才不會沾到下面的地面。
 */
function cellTexture(map) {
  const data = new Uint8Array(map.W * map.H * 4);
  for (let i = 0; i < map.floor.length; i++) {
    const name = TERRAIN_NAME[map.floor[i]];
    data[i * 4] = Math.max(0, LAYERS.indexOf(name));
    data[i * 4 + 1] = map.wallType[i] || map.ramp[i] || isVoidFloor(map.floor[i]) ? FIXED : SPREAD[name] ?? FIXED;
    data[i * 4 + 2] = map.top[i];
    data[i * 4 + 3] = (map.slope[i] ? 1 : 0) + (data[i * 4 + 1] === SOFT ? 2 : 0);
  }
  // 推移範圍內沒有別種自然地面的格子不可能有交界，改成固定，著色器就能略過整段計算（地圖上大部分是這種）
  const { W, H } = map, rule = Uint8Array.from({ length: W * H }, (_, i) => data[i * 4 + 1]);
  const nearOther = (x, y, layer) => {
    for (let v = Math.max(0, y - REACH); v <= Math.min(H - 1, y + REACH); v++) for (let u = Math.max(0, x - REACH); u <= Math.min(W - 1, x + REACH); u++) {
      const j = v * W + u;
      if (rule[j] === SOFT && data[j * 4] !== layer) return true;
    }
    return false;
  };
  for (let i = 0; i < rule.length; i++) if (rule[i] && !nearOther(i % W, Math.floor(i / W), data[i * 4])) data[i * 4 + 1] = FIXED;
  const tex = new THREE.DataTexture(data, W, H);
  tex.needsUpdate = true;
  return tex;
}

/**
 * shade：整張地圖的明暗貼圖（以 SHADE_BASE 為中性色）。
 * 幾何要有 lip 屬性：階梯踏面上離前緣幾公尺，其他地方填大於 1 的值。
 */
export function makeGroundMaterial(map, shade) {
  const { detail, noise } = sharedTextures();
  const cells = cellTexture(map);
  const material = new THREE.MeshStandardMaterial({ map: shade, roughness: 0.98 });
  material.addEventListener('dispose', () => cells.dispose());
  const uniforms = { tDetail: { value: detail }, tGroundNoise: { value: noise }, tCells: { value: cells } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      attribute float lip;
      varying float vLip;
      varying vec2 vGround, vDetail;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vGround = position.xz;
      vDetail = abs(normal.y) < 0.3 ? vec2(position.x + position.z, position.y) : position.xz; // 階梯豎板用高度
      vLip = lip;
    `);
    shader.fragmentShader = `
      varying float vLip;
      varying vec2 vGround, vDetail;
      uniform highp sampler2DArray tDetail;
      uniform sampler2D tGroundNoise, tCells;
      vec4 groundCell(vec2 p) {
        return floor(texelFetch(tCells, clamp(ivec2(floor(p / ${CELL.toFixed(1)})), ivec2(0), textureSize(tCells, 0) - 1), 0) * 255.0 + 0.5);
      }
      // 這一點用哪種地面：往雜訊方向看過去，若是自然地面就蓋過來
      float groundAt(vec4 home, vec2 p) {
        vec4 other = groundCell(p);
        return other.w > 1.5 && (home.z == other.z || mod(home.w, 2.0) + mod(other.w, 2.0) > 0.5) ? other.x : home.x;
      }
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec2 dxGround = dFdx(vGround), dyGround = dFdy(vGround);
      vec2 detailUv = vDetail / ${TILE.toFixed(1)};
      vec4 home = groundCell(vGround);
      float kindA = home.x, kindB = home.x;
      if (home.y > 0.5) {
        vec2 push = textureLod(tGroundNoise, vGround / ${NOISE_NEAR.toFixed(1)}, 0.0).rg - 0.5;
        // 前後各取半個像素，交界才不會有鋸齒；蓋到鋪面上的範圍較窄
        vec2 halfPixel = (dxGround + dyGround) * 0.35, at = vGround + push * (home.y > 1.5 ? ${PUSH_SOFT.toFixed(1)} : ${PUSH_PAVED.toFixed(1)});
        kindA = groundAt(home, at - halfPixel);
        kindB = groundAt(home, at + halfPixel);
      }
      vec3 ground = texture(tDetail, vec3(detailUv, kindA)).rgb;
      if (kindB != kindA) ground = mix(ground, textureLod(tDetail, vec3(detailUv, kindB), 0.5).rgb, 0.5); // 只有交界的一兩個像素
      ground *= 1.0 + 0.55 * (1.0 - smoothstep(0.05, 0.075, vLip)); // 階梯前緣
      diffuseColor.rgb *= ground * ${SHADE_GAIN.toFixed(4)};
    `);
  };
  material.customProgramCacheKey = () => 'ground';
  return material;
}
