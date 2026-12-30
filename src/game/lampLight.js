import * as THREE from 'three';
import { CELL } from '../config.js';
import { LAMPS } from '../data/dayCycle.js';
import { LEVEL_H, isVoidFloor } from '../data/terrain.js';

/**
 * 路燈與火堆在夜晚照亮周圍。開局時把整張地圖的燈光算成一張俯視的貼圖，合成畫面時每個像素查一次（vision.js），
 * 地面、牆和角色一起變亮。不用 Three.js 的光源，所以花費和燈的數量無關，白天完全不查。
 * 貼圖的 R 是亮度，G 是燈腳下的高度（樓上的燈不照樓下）。燈光碰到牆就停。
 */
const PX = 2;           // 每公尺幾個像素
const RAYS = 180;       // 每盞燈往四周射幾條線找牆
const WALL_BITE = 0.8;  // 照進牆裡多深，牆的頂面與側面才會亮
const BODY = 1.05;      // 爐灶自己就擋光（佔 2×2 公尺），從它的外緣開始射線
const HALF_LEVEL = LEVEL_H / 2;

/**
 * 道具畫在哪裡（格）。路燈佔 2×2 格、柱子在正中央；其中有牆、水或比較低的格子時，往站得住的那幾格靠，
 * 才不會埋進牆裡或懸在崖外。模型、地面的光暈與照亮的範圍都用這個位置。其他道具就是佔地中心。
 */
export function lampSpot(map, { kind, cx, cz }) {
  if (kind !== 'lamp') return [cx, cz];
  let top = -Infinity, cells = [];
  for (const dz of [-0.5, 0.5]) for (const dx of [-0.5, 0.5]) {
    const i = Math.floor(cz + dz) * map.W + Math.floor(cx + dx), level = map.level[i];
    if (map.wallType[i] || isVoidFloor(map.floor[i]) || level < top) continue;
    if (level > top) { top = level; cells = []; }
    cells.push([dx, dz]);
  }
  if (!cells.length) return [cx, cz];
  const mean = (k) => cells.reduce((sum, c) => sum + c[k], 0) / cells.length;
  return [cx + mean(0), cz + mean(1)];
}

export function makeLampMap(world) {
  const { map } = world, W = Math.ceil(map.W * CELL * PX), H = Math.ceil(map.H * CELL * PX);
  const lamps = map.props.filter((p) => LAMPS[p.kind]);
  if (!lamps.length) return null;
  const data = new Uint8Array(W * H * 2), reach = new Float32Array(RAYS);
  for (const prop of lamps) {
    const { radius, power } = LAMPS[prop.kind], [cx, cz] = lampSpot(map, prop), x = cx * CELL, z = cz * CELL;
    const solid = world.sightOpaque[world.cellIndex(x, z)] === 1;
    const level = Math.round(world.heightAt(x, z) / HALF_LEVEL);
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2, sx = Math.sin(a), sz = Math.cos(a);
      const skip = solid ? BODY / Math.max(Math.abs(sx), Math.abs(sz)) : 0;
      reach[i] = skip + world.opaqueDist(x + sx * skip, z + sz * skip, sx, sz, radius, true) + WALL_BITE;
    }
    const from = (v) => Math.max(0, Math.floor((v - radius) * PX)), to = (v, max) => Math.min(max - 1, Math.ceil((v + radius) * PX));
    for (let v = from(z); v <= to(z, H); v++) {
      for (let u = from(x); u <= to(x, W); u++) {
        const dx = (u + 0.5) / PX - x, dz = (v + 0.5) / PX - z, d = Math.hypot(dx, dz);
        if (d >= radius || d > reach[Math.round((Math.atan2(dx, dz) / (Math.PI * 2) + 1) * RAYS) % RAYS]) continue;
        const k = 1 - d / radius, light = Math.round(255 * power * k * k * (3 - 2 * k)), i = (v * W + u) * 2;
        if (light <= data[i]) continue;
        data[i] = light;
        data[i + 1] = level;
      }
    }
  }
  const texture = new THREE.DataTexture(data, W, H, THREE.RGFormat);
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** 合成畫面用：這個世界位置被照亮後，顏色要乘多少 */
export const LAMP_GLSL = /* glsl */`
  uniform sampler2D tLamps;
  uniform float lampPower; // 0 = 白天或沒有燈
  uniform vec2 lampSize;   // 地圖大小（公尺）
  vec3 lampLight(vec3 wp) {
    if (lampPower <= 0.0) return vec3(1.0);
    vec2 lamp = texture2D(tLamps, wp.xz / lampSize).rg;
    float gap = abs(wp.y - 1.0 - lamp.g * 255.0 * ${HALF_LEVEL.toFixed(3)});
    return 1.0 + vec3(2.6, 1.35, 0.35) * lampPower * lamp.r * (1.0 - smoothstep(2.0, 4.0, gap));
  }
`;
