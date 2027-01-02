import { WALL_H } from '../config.js';
import { LEVEL_H, TERRAIN, WALL_STYLE } from './terrain.js';
import { abyssSurface } from './abyssGeometry.js';

// 牆身和壓頂的尺寸由場景與遮擋共用，單位為公尺。
export const WALL_CAP_HEIGHT = 0.14;
export const WALL_CAP_OFFSET = 0.075;
const WALL_HEIGHTS = [2.94, 3.3, WALL_H, WALL_H, WALL_H, WALL_H, 0.8, 0, 0];
const mountainSurfaces = new WeakMap();

export function terrainNoise(x, z) {
  const bits = Math.imul(x + 1, 0x45d9f3b) ^ Math.imul(z + 1, 0x119de1f3);
  return ((bits ^ (bits >>> 13)) & 255) / 255;
}

export function wallBodyHeight(style, x, z) {
  return style === WALL_STYLE.ruin ? 1.37 + terrainNoise(x + 27, z) * 0.96 : WALL_HEIGHTS[style];
}

export function smoothNoise(x, z, size) {
  const fx = x / size, fz = z / size, x0 = Math.floor(fx), z0 = Math.floor(fz);
  const u = fx - x0, v = fz - z0;
  const sx = u * u * (3 - 2 * u), sz = v * v * (3 - 2 * v);
  const sample = (a, b) => terrainNoise(a + 500, b + 500);
  return (sample(x0, z0) * (1 - sx) + sample(x0 + 1, z0) * sx) * (1 - sz) +
    (sample(x0, z0 + 1) * (1 - sx) + sample(x0 + 1, z0 + 1) * sx) * sz;
}

/**
 * 高山的階梯狀岩層。畫面、彈道與遮擋共用，單位為公尺。
 * 底座取最近的非高山格高度，配置圖只要畫 M，不必管高度圖填多少。
 * MOUNTAIN_PAD：往地圖外延伸幾格，沿用最近的邊緣格
 * FOOT_LEVELS：山腳至少高出旁邊地面幾層　TIER_LEVELS：每階幾層（玩家只能翻一層）
 * SLOPE：往內每格平均升幾層　　　　　　　FRONT_SLOPE：山在可走地面南方（靠鏡頭側）時的坡度比例
 * PEAK_LEVELS：最多比底座高幾層
 */
export const MOUNTAIN_PAD = 26;
const FOOT_LEVELS = 2, TIER_LEVELS = 2, SLOPE = 0.9, FRONT_SLOPE = 0.65, PEAK_LEVELS = 26;

/** 回傳 { at(x, y)：山頂高度（不是高山則為 NaN）, rise(x, y)：比山腳高幾公尺 }，座標可超出地圖 MOUNTAIN_PAD 格 */
export function mountainSurface(map) {
  const key = map.shape ?? map; // 同一張地圖每場共用（map.js 的 terrainOf）
  if (mountainSurfaces.has(key)) return mountainSurfaces.get(key);
  const P = MOUNTAIN_PAD, { W, H, wallStyle, wallType } = map, GW = W + P * 2, GH = H + P * 2, N = GW * GH;
  const inside = new Uint8Array(N), foot = new Int32Array(N).fill(-1), queue = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const mx = Math.min(W - 1, Math.max(0, x - P)), my = Math.min(H - 1, Math.max(0, y - P)), i = my * W + mx, k = y * GW + x;
    if (wallType[i] && wallStyle[i] === WALL_STYLE.mountain) inside[k] = 1;
    else if (mx === x - P && my === y - P) { foot[k] = k; queue.push(k); }
  }
  // 每格找最近的山腳（往外擴散時帶著來源，距離用直線算，輪廓才會圓）
  const dist2 = (k, f) => (k % GW - f % GW) ** 2 + (((k / GW) | 0) - ((f / GW) | 0)) ** 2;
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q], x = k % GW, y = (k / GW) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy, j = ny * GW + nx;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || !inside[j]) continue;
      if (foot[j] >= 0 && dist2(j, foot[j]) <= dist2(j, foot[k])) continue;
      foot[j] = foot[k];
      queue.push(j);
    }
  }
  // 山腳旁是深淵時，底座取深淵的崖頂
  const abyss = abyssSurface(map);
  const groundLevel = (x, y) => (map.floor[y * W + x] === TERRAIN.abyss ? abyss.bank(x, y) / LEVEL_H : map.top[y * W + x]);
  const footLevel = (k) => groundLevel(foot[k] % GW - P, ((foot[k] / GW) | 0) - P);
  // 底座在不同高度的山腳之間漸變，不會在山裡裂出一道崖
  let base = new Float32Array(N);
  for (let k = 0; k < N; k++) if (inside[k] && foot[k] >= 0) base[k] = footLevel(k);
  const R = 5;
  for (const step of [1, GW, 1, GW]) {
    const next = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      if (!inside[k] || foot[k] < 0) continue;
      const along = step === 1 ? k % GW : (k / GW) | 0, last = step === 1 ? GW - 1 : GH - 1;
      let sum = 0, n = 0;
      for (let o = -Math.min(R, along); o <= Math.min(R, last - along); o++) {
        const j = k + o * step;
        if (inside[j] && foot[j] >= 0) { sum += base[j]; n++; }
      }
      next[k] = sum / n;
    }
    base = next;
  }
  let tops = new Float32Array(N).fill(NaN);
  // 山腳要高過緊鄰的每一塊地面，夾在兩種高度之間時以高的為準
  const minimum = (k) => {
    let level = footLevel(k);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = k % GW - P + dx, y = ((k / GW) | 0) - P + dy;
      if (x >= 0 && y >= 0 && x < W && y < H && !inside[k + dy * GW + dx]) level = Math.max(level, groundLevel(x, y));
    }
    return Math.ceil((level + FOOT_LEVELS) / TIER_LEVELS) * TIER_LEVELS;
  };
  for (let k = 0; k < N; k++) {
    if (!inside[k] || foot[k] < 0) continue;
    const x = k % GW, y = (k / GW) | 0, d = Math.sqrt(dist2(k, foot[k]));
    const front = Math.max(0, (y - ((foot[k] / GW) | 0)) / d);
    const wave = (smoothNoise(x, y, 13) - 0.5) * 9 * Math.min(1, d / 7) + (smoothNoise(x + 90, y, 5) - 0.5) * 3 * Math.min(1, d / 3);
    const rise = Math.min(PEAK_LEVELS + wave, FOOT_LEVELS + (d - 1) * SLOPE * (1 - (1 - FRONT_SLOPE) * front) + wave);
    tops[k] = Math.max(minimum(k), Math.floor((base[k] + rise) / TIER_LEVELS) * TIER_LEVELS);
  }
  // 取周圍的中位數，去掉單格的凸起和坑洞
  const smooth = tops.slice();
  for (let k = 0; k < N; k++) {
    if (Number.isNaN(tops[k])) continue;
    const x = k % GW, y = (k / GW) | 0, near = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const v = x + dx >= 0 && x + dx < GW && y + dy >= 0 && y + dy < GH ? tops[k + dy * GW + dx] : NaN;
      if (!Number.isNaN(v)) near.push(v);
    }
    smooth[k] = Math.max(minimum(k), near.sort((p, q) => p - q)[near.length >> 1]);
  }
  tops = smooth;
  const index = (x, y) => (x < -P || y < -P || x >= W + P || y >= H + P ? -1 : (y + P) * GW + x + P);
  const surface = {
    at: (x, y) => { const k = index(x, y); return k < 0 ? NaN : tops[k] * LEVEL_H; },
    rise: (x, y) => { const k = index(x, y); return (tops[k] - base[k]) * LEVEL_H; },
  };
  mountainSurfaces.set(key, surface);
  return surface;
}

export function wallBaseHeight(map, i) {
  return (map.level[i] + map.top[i]) * LEVEL_H / 2;
}
