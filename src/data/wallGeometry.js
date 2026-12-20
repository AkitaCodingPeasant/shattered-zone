import { WALL_H } from '../config.js';
import { LEVEL_H, WALL_STYLE } from './terrain.js';

// 牆身和壓頂的尺寸由場景與遮擋共用，單位為公尺。
export const WALL_CAP_HEIGHT = 0.14;
export const WALL_CAP_OFFSET = 0.075;
const WALL_HEIGHTS = [2.94, 3.3, WALL_H, WALL_H, WALL_H, WALL_H, 0.8, 0, 0];
const mountainDistances = new WeakMap();

export function terrainNoise(x, z) {
  const bits = Math.imul(x + 1, 0x45d9f3b) ^ Math.imul(z + 1, 0x119de1f3);
  return ((bits ^ (bits >>> 13)) & 255) / 255;
}

export function wallBodyHeight(style, x, z) {
  return style === WALL_STYLE.ruin ? 1.37 + terrainNoise(x + 27, z) * 0.96 : WALL_HEIGHTS[style];
}

function smoothNoise(x, z, size) {
  const fx = x / size, fz = z / size, x0 = Math.floor(fx), z0 = Math.floor(fz);
  const u = fx - x0, v = fz - z0;
  const sx = u * u * (3 - 2 * u), sz = v * v * (3 - 2 * v);
  const sample = (a, b) => terrainNoise(a + 500, b + 500);
  return (sample(x0, z0) * (1 - sx) + sample(x0 + 1, z0) * sx) * (1 - sz) +
    (sample(x0, z0 + 1) * (1 - sx) + sample(x0 + 1, z0 + 1) * sx) * sz;
}

/** 格子離可走山腳的距離。同一份資料用於畫岩柱和計算遮擋。 */
export function mountainDepths(map) {
  if (mountainDistances.has(map)) return mountainDistances.get(map);
  const { W, H, wallStyle, wallType } = map;
  const distances = new Int16Array(W * H).fill(-1);
  const queue = [];
  for (let i = 0; i < distances.length; i++) {
    if (wallType[i] && wallStyle[i] === WALL_STYLE.mountain) continue;
    distances[i] = 0;
    queue.push(i);
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % W, z = (i / W) | 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, nz = z + dz, j = nz * W + nx;
      if (nx < 0 || nx >= W || nz < 0 || nz >= H || distances[j] >= 0) continue;
      distances[j] = distances[i] + 1;
      queue.push(j);
    }
  }
  mountainDistances.set(map, distances);
  return distances;
}

export function mountainHeight(x, z, depth, outside = 0) {
  const d = (depth < 0 ? 40 : depth) + outside;
  const rise = Math.min(1, d / 16);
  return Math.min(22, 2.6 + d * 0.85 * (1 - rise * 0.45) + smoothNoise(x, z, 9) * 5 * rise + terrainNoise(x, z) * 0.6);
}

export function wallBaseHeight(map, i) {
  return (map.level[i] + map.top[i]) * LEVEL_H / 2;
}
