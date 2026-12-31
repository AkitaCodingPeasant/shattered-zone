import * as THREE from 'three';
import { CELL } from '../config.js';
import { GAP_LEVELS, TERRAIN, LEVEL_H, WALL_STYLE, WALL_TYPE, surfaceLevel, isVoidFloor } from '../data/terrain.js';
import { mountainSurface, MOUNTAIN_PAD, terrainNoise as noise, wallBaseHeight, wallBodyHeight, WALL_CAP_HEIGHT, WALL_CAP_OFFSET } from '../data/wallGeometry.js';
import { abyssSurface } from '../data/abyssGeometry.js';
import { addAbyss, addSuspensionBridges } from './abyssArt.js';
import { addCover, COVER_H } from './coverArt.js';
import { addTexturedProps, TEXTURED_PROPS } from './propArt.js';
import { lampSpot } from './lampLight.js';
import { makeWater } from './waterArt.js';
import { addWaterfalls } from './waterfallArt.js';
import { makeGroundMaterial, SHADE_BASE } from './groundArt.js';
import { makeWallMaterial } from './wallArt.js';

export const WALL_COLORS = [0x666d76, 0x8d8a84, 0xaaa39b, 0xaf9a80, 0x8c9bab, 0x928e7f, 0xb6aa97];
const RIVER_DEPTH = 1.1;   // 河床比岸低多少
const WATER_DROP = 0.6;    // 水面比岸低多少
const DECK_DEPTH = 0.45;   // 深淵上的橋面厚度
const PALETTE = {
  wood: 0x694d39, dark: 0x453833, plank: 0x957255, stone: 0x8c8580,
  stoneLight: 0xb1a89a, iron: 0x454953, brass: 0xab7b45, flame: 0xffb367, ember: 0xe2561c,
  teal: 0x427371, ochre: 0xb58a50, red: 0x8c5348, leaf: 0x53674d,
};

function canvasTexture(canvas, anisotropy = 4) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

const RISER = 0.19; // 一階台階大約多高（公尺）

/** 階梯格 i 所在的整段直梯：back 是往梯底還有幾格，len 是整段幾格（分段規則同 data/terrain.js） */
function stairRun(map, i) {
  const { W, ramp, rampDir } = map, d = rampDir[i];
  const step = d === 0 ? -W : d === 1 ? W : d === 2 ? -1 : 1;
  const same = (j) => ramp[j] && rampDir[j] === d;
  let back = 0, fwd = 0;
  while (same(i - step * (back + 1))) back++;
  while (same(i + step * (fwd + 1))) fwd++;
  return { back, len: back + fwd + 1 };
}

/**
 * 階梯畫成台階（移動判定仍用平滑的斜線高度，差最多半階，看不出來）。
 * 整段樓梯一起分，格與格的交界才和其他台階一樣高：每格 n 階踏面，整段 n×len 階踏面、多一個豎板，
 * 第一個豎板在梯底邊上，最後一個在梯頂邊上。
 */
function stairSteps(map, i) {
  const { len } = stairRun(map, i), rise = (map.top[i] - map.level[i]) * len * LEVEL_H;
  return Math.max(1, Math.round((Math.round(rise / RISER) - 1) / len));
}
function treadH(map, i, k, n) {
  const { back, len } = stairRun(map, i), rise = map.top[i] - map.level[i];
  return (map.level[i] - rise * back + (rise * len * (back * n + k + 1)) / (n * len + 1)) * LEVEL_H;
}
/** 階梯格內往上的進度 p 與橫向位置 s → (u, v) */
function stairUV(d, p, s) {
  if (d === 0) return [s, 1 - p];
  if (d === 1) return [s, p];
  if (d === 2) return [1 - p, s];
  return [p, s];
}
function stairP(d, u, v) { return d === 0 ? 1 - v : d === 1 ? v : d === 2 ? 1 - u : u; }

/** 格內 (u, v) 畫出來的地面高度（公尺）：河道回傳河床，階梯回傳那一階踏面 */
function surfaceH(map, i, u, v) {
  if (isWater(map, i)) return map.level[i] * LEVEL_H - RIVER_DEPTH;
  if (map.ramp[i]) {
    const n = stairSteps(map, i);
    const k = Math.min(n - 1, Math.max(0, Math.floor(stairP(map.rampDir[i], u, v) * n)));
    return treadH(map, i, k, n);
  }
  return surfaceLevel(map, i, u, v) * LEVEL_H;
}
/** 沿某個邊，這一格高度會變的位置（0～1）：階梯側面是每階的分界 */
function edgeBreaks(map, i, d) {
  if (!map.ramp[i] || map.rampDir[i] >> 1 === d >> 1) return [];
  const n = stairSteps(map, i), out = [];
  const flip = map.rampDir[i] === 0 || map.rampDir[i] === 2;
  for (let k = 1; k < n; k++) out.push(flip ? 1 - k / n : k / n);
  return out;
}

/** 把四邊形加進幾何：頂點 a b c d（a-b 一邊、c-d 對邊），三角形朝向 want 法線 */
function pushQuad(positions, uvs, indices, quad, uvOf, want) {
  const n = positions.length / 3;
  for (const q of quad) { positions.push(...q); uvs.push(...uvOf(q)); }
  const [a, b, c] = quad;
  const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
  if (nx * want[0] + ny * want[1] + nz * want[2] >= 0) indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
  else indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
}

export function cellHeight(map, x, y) {
  return wallBaseHeight(map, y * map.W + x);
}

/** 水域格的水面高度 */
export function waterHeight(map, x, y) { return map.level[y * map.W + x] * LEVEL_H - WATER_DROP; }

/** 高山格整格由 addMountains 畫，地面與崖壁都跳過 */
function isMountain(map, i) { return map.wallType[i] > 0 && map.wallStyle[i] === WALL_STYLE.mountain; }
function isWater(map, i) { return map.floor[i] === TERRAIN.water; }
/** 深淵格整格由 addAbyss 畫 */
function isAbyss(map, i) { return map.floor[i] === TERRAIN.abyss; }

/** 階梯格 i 往方向 d（梯底或梯頂那側）的豎板是不是由地面畫：和其他台階同材質。旁邊是水或深淵時照崖壁畫 */
function stairEnd(map, i, d, j) {
  if (!map.ramp[i] || map.rampDir[i] >> 1 !== d >> 1) return false;
  return [i, j].every((c) => !isWater(map, c) && !isAbyss(map, c) && !isMountain(map, c));
}

const PX_PER_M = 4; // 地面明暗貼圖每公尺幾個像素（地面的紋路在 groundArt.js）
const FOOT_SHADE = 3; // 牆腳陰影寬幾個像素
const SUN_DIR = [0.83, -0.55]; // 太陽在水平面上的方向（跟遊戲的平行光一致：東北方）

/** 大片柔和的深淺，蓋掉地面紋路的重複感：每 9 公尺一個亂數，放大時自動平滑 */
function addBroadTone(ctx, W, H, step) {
  const size = 9, small = document.createElement('canvas');
  small.width = Math.ceil(W / size) + 1;
  small.height = Math.ceil(H / size) + 1;
  const c = small.getContext('2d');
  for (let y = 0; y < small.height; y++) for (let x = 0; x < small.width; x++) {
    const k = noise(x + 11, y + 5) - 0.5;
    c.fillStyle = k < 0 ? `rgba(24,28,34,${-k * 0.12})` : `rgba(255,240,205,${k * 0.1})`;
    c.fillRect(x, y, 1, 1);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, small.width * size * step, small.height * size * step);
}

function buildGround(scene, map) {
  const { W, H } = map;
  const step = PX_PER_M * CELL;
  const canvas = document.createElement('canvas');
  canvas.width = W * step;
  canvas.height = H * step;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = SHADE_BASE;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  addBroadTone(ctx, W, H, step);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (isVoidFloor(map.floor[i])) continue;
      const u = x * step, v = y * step;
      // 越高的地方稍微亮一點，一眼看出高低
      if (!map.slope[i]) {
        ctx.fillStyle = `rgba(255,240,220,${Math.min(0.17, map.top[i] * 0.019)})`;
        ctx.fillRect(u, v, step, step);
      } else {
        // 斜坡：亮度跟著高度連續變化，再加上迎光面亮、背光面暗（俯視時才看得出坡）
        const k = i * 4, c = map.corner;
        const gx = ((c[k + 1] + c[k + 3]) - (c[k] + c[k + 2])) / 2 * LEVEL_H / CELL;
        const gz = ((c[k + 2] + c[k + 3]) - (c[k] + c[k + 1])) / 2 * LEVEL_H / CELL;
        const half = step / 2;
        for (const [a, b, h] of [[0, 0, c[k]], [1, 0, c[k + 1]], [0, 1, c[k + 2]], [1, 1, c[k + 3]]]) {
          const mid = (h + (c[k] + c[k + 1] + c[k + 2] + c[k + 3]) / 4) / 2;
          ctx.fillStyle = `rgba(255,240,220,${Math.min(0.17, mid * 0.019)})`;
          ctx.fillRect(u + a * half, v + b * half, half, half);
        }
        const shade = Math.max(-0.3, Math.min(0.3, -(gx * SUN_DIR[0] + gz * SUN_DIR[1]) * 0.9));
        ctx.fillStyle = shade > 0 ? `rgba(255,246,225,${shade})` : `rgba(20,24,30,${-shade})`;
        ctx.fillRect(u, v, step, step);
      }
      // 崖邊：比鄰格低 → 牆腳陰影（高的那側不畫亮邊）
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (isAbyss(map, i) || isAbyss(map, j)) continue;
        if (map.wallType[j] || map.ramp[i] || map.ramp[j] || map.slope[i] || map.slope[j]) continue;
        const diff = map.top[i] - (isWater(map, j) ? map.level[j] - 1 : map.top[j]);
        if (Math.abs(diff) < 0.5) continue;
        const ex = dx > 0 ? u + step : u, ey = dy > 0 ? v + step : v;
        if (diff < 0) {
          const g = dy ? ctx.createLinearGradient(0, ey, 0, ey - dy * FOOT_SHADE) : ctx.createLinearGradient(ex, 0, ex - dx * FOOT_SHADE, 0);
          g.addColorStop(0, 'rgba(0,0,0,0.42)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          if (dy) ctx.fillRect(u, dy > 0 ? ey - FOOT_SHADE : ey, step, FOOT_SHADE); else ctx.fillRect(dx > 0 ? ex - FOOT_SHADE : ex, v, FOOT_SHADE, step);
        }
      }
    }
  }
  // 燈下的暖光烘在共用地面貼圖，光源數量不隨區域增加。
  const lights = map.props.flatMap((p) => (p.kind === 'lamp' ? [[...lampSpot(map, p), 3.8]] : p.kind === 'torch' || p.kind === 'walltorch' ? [[p.cx, p.cz, 2.8]]
    : p.kind === 'fire' || p.kind === 'campfire' ? [[p.cx, p.cz, 5], [p.cx, p.cz, 3]]
    : p.kind === 'lanterns' ? [-1.6, 1.6].map((o) => (p.turn % 2 ? [p.cx + o, p.cz, 2.8] : [p.cx, p.cz + o, 2.8])) : []));
  for (const [lx, lz, radius] of lights) {
    const u = lx * step, v = lz * step;
    const R = radius * PX_PER_M;
    const glow = ctx.createRadialGradient(u, v, 2, u, v, R);
    glow.addColorStop(0, 'rgba(255,166,74,0.45)');
    glow.addColorStop(0.45, 'rgba(238,132,56,0.22)');
    glow.addColorStop(1, 'rgba(238,132,56,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(u - R, v - R, R * 2, R * 2);
  }

  // 地面頂面：平地每格一個四邊形；階梯每階一塊踏面，階與階之間、梯底與梯頂都補豎板
  const positions = [], uvs = [], indices = [];
  const uvAt = (q) => [q[0] / CELL / W, 1 - q[2] / CELL / H];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (isWater(map, i) || isAbyss(map, i) || isMountain(map, i)) continue;
      const P = (u, v, h) => [(x + u) * CELL, h, (y + v) * CELL];
      if (map.slope[i]) {
        // 斜坡：切成 2×2 小塊，貼近四角內插的曲面
        for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
          const q = [[a / 2, b / 2], [(a + 1) / 2, b / 2], [a / 2, (b + 1) / 2], [(a + 1) / 2, (b + 1) / 2]];
          pushQuad(positions, uvs, indices, q.map(([u, v]) => P(u, v, surfaceH(map, i, u, v))), uvAt, [0, 1, 0]);
        }
        continue;
      }
      if (!map.ramp[i]) {
        const h = surfaceH(map, i, 0.5, 0.5);
        pushQuad(positions, uvs, indices, [P(0, 0, h), P(1, 0, h), P(0, 1, h), P(1, 1, h)], uvAt, [0, 1, 0]);
        continue;
      }
      const d = map.rampDir[i], n = stairSteps(map, i);
      const down = [-(d === 3) + (d === 2), 0, -(d === 1) + (d === 0)]; // 豎板朝梯底
      const fwd = d === 0 ? -W : d === 1 ? W : d === 2 ? -1 : 1;
      const riser = (p, h, hb) => {
        if (h - hb < 1e-3) return;
        const [ua, va] = stairUV(d, p, 0), [ub, vb] = stairUV(d, p, 1);
        pushQuad(positions, uvs, indices, [P(ua, va, h), P(ub, vb, h), P(ua, va, hb), P(ub, vb, hb)], uvAt, down);
      };
      for (let k = 0; k < n; k++) {
        const h = treadH(map, i, k, n);
        const q = [[k / n, 0], [k / n, 1], [(k + 1) / n, 0], [(k + 1) / n, 1]].map(([p, sv]) => P(...stairUV(d, p, sv), h));
        pushQuad(positions, uvs, indices, q, uvAt, [0, 1, 0]);
        if (k > 0) riser(k / n, h, treadH(map, i, k - 1, n));
      }
      // 格子邊上的豎板往格內縮一點點，著色器才會穩定取到這一格的地面種類
      const inset = 0.002, back = i - fwd, next = i + fwd;
      if (stairEnd(map, i, d ^ 1, back)) riser(inset, treadH(map, i, 0, n), surfaceH(map, back, ...stairUV(d, 1, 0.5)));
      if (stairEnd(map, i, d, next) && !map.ramp[next]) riser(1 - inset, surfaceH(map, next, 0.5, 0.5), treadH(map, i, n - 1, n));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const floor = new THREE.Mesh(geometry, makeGroundMaterial(map, canvasTexture(canvas)));
  floor.name = 'ground';
  floor.receiveShadow = true;
  scene.add(floor);
}

const NATURAL_FLOORS = new Set([TERRAIN.earth, TERRAIN.garden, TERRAIN.rock, TERRAIN.sand, TERRAIN.ruin, TERRAIN.water]);
const ROCK_COLOR = 0xa1988c;
const ROCK_TILE = [8, 4.5]; // 岩壁貼圖一張涵蓋幾公尺（寬、高）
const rockUV = (along, h) => [along / ROCK_TILE[0], h / ROCK_TILE[1]];

/** 背光的岩面補一點底光，岩層才不會糊成一片黑 */
const rockGlow = (tex) => ({ emissive: 0x2b2926, emissiveMap: tex });

/** 岩壁：高低起伏的岩層、斜裂縫和碎稜面，左右上下都能接續 */
function cliffTexture() {
  const W = 512, H = 288, canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d');
  let seed = 23;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const grey = (v, a = 1) => `rgba(${v},${Math.round(v * 0.975)},${Math.round(v * 0.94)},${a})`;
  // 超出邊緣的部分在對側再畫一次
  const wrapped = (draw) => { for (const x of [-W, 0, W]) for (const y of [-H, 0, H]) { c.save(); c.translate(x, y); draw(); c.restore(); } };
  const shape = (points, fill) => { c.fillStyle = fill; c.beginPath(); points.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fill(); };
  c.fillStyle = grey(190); c.fillRect(0, 0, W, H);
  // 岩層：厚薄不一，邊界是不規則的折線
  const bands = [0, 40, 66, 112, 142, 190, 218, 256];
  const lines = bands.map((y) => {
    const points = [];
    for (let x = 0; x < W; x += 14 + random() * 34) points.push([x, y + (random() - 0.5) * 17]);
    return [...points, [W, points[0][1]]];
  });
  const values = bands.map(() => 172 + random() * 48);
  lines.forEach((line, k) => {
    const next = k + 1 < lines.length ? lines[k + 1] : lines[0].map(([x, y]) => [x, y + H]);
    wrapped(() => shape([...line, ...[...next].reverse()], grey(Math.round(values[k]))));
  });
  // 碎稜面：不規則四邊形，明暗交錯
  for (let k = 0; k < 150; k++) {
    const x = random() * W, y = random() * H, w = 12 + random() * 42, h = 8 + random() * 24, lean = (random() - 0.5) * 18;
    const fill = random() < 0.5 ? grey(70, 0.07 + random() * 0.13) : grey(250, 0.07 + random() * 0.15);
    const points = [[x + lean, y], [x + w * (0.7 + random() * 0.3) + lean, y + random() * h * 0.4], [x + w, y + h], [x + w * random() * 0.35, y + h * (0.65 + random() * 0.3)]];
    wrapped(() => shape(points, fill));
  }
  // 層與層之間：下緣陰影、上緣受光
  lines.forEach((line) => wrapped(() => {
    for (const [dy, width, color] of [[2, 4, grey(50, 0.3)], [-2, 2, grey(255, 0.2)]]) {
      c.strokeStyle = color; c.lineWidth = width; c.beginPath();
      line.forEach(([x, y], k) => (k ? c.lineTo(x, y + dy) : c.moveTo(x, y + dy)));
      c.stroke();
    }
  }));
  // 斜裂縫
  for (let k = 0; k < 20; k++) {
    let x = random() * W, y = random() * H;
    const points = [[x, y]], lean = (random() - 0.5) * 12;
    for (let j = 0, n = 2 + Math.floor(random() * 3); j < n; j++) points.push([x += lean + (random() - 0.5) * 12, y += 9 + random() * 15]);
    wrapped(() => { c.strokeStyle = grey(40, 0.42); c.lineWidth = 1.5; c.beginPath(); points.forEach(([a, b], j) => (j ? c.lineTo(a, b) : c.moveTo(a, b))); c.stroke(); });
  }
  return canvasTexture(canvas, 8);
}

/** 崖壁：每格的四個邊，沿邊取樣，比鄰格高的部分補上垂直面 */
function buildCliffs(scene, map) {
  const { W, H } = map;
  // 天然地面的崖面用岩石紋理，街道、磚地等人工地面用磚牆
  const buffers = () => ({ positions: [], normals: [], uvs: [], colors: [], indices: [] });
  const built = buffers(), natural = buffers();
  const abyss = abyssSurface(map);
  const tint = new THREE.Color();
  // 邊：[鄰格偏移, 本格邊上位置 s → (u, v), 鄰格對應位置, 法線]
  const EDGES = [
    [0, -1, (s) => [s, 0], (s) => [s, 1], [0, 0, -1]],
    [0, 1, (s) => [s, 1], (s) => [s, 0], [0, 0, 1]],
    [-1, 0, (s) => [0, s], (s) => [1, s], [-1, 0, 0]],
    [1, 0, (s) => [1, s], (s) => [0, s], [1, 0, 0]],
  ];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (isWater(map, i) || isAbyss(map, i) || isMountain(map, i)) continue;
      const tile = map.floor[i], rocky = NATURAL_FLOORS.has(tile);
      const { positions, normals, uvs, colors, indices } = rocky ? natural : built;
      const hex = tile === TERRAIN.dock || tile === TERRAIN.timber ? 0x7b5d45
        : tile === TERRAIN.rock || tile === TERRAIN.earth ? ROCK_COLOR
          : tile === TERRAIN.garden ? 0x8e887c : 0x9a948c;
      for (const [dx, dy, mineAt, otherAt, nrm] of EDGES) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        const d = EDGES.findIndex((e) => e[0] === dx && e[1] === dy);
        if (stairEnd(map, i, d, j) || stairEnd(map, j, d, i)) continue; // 台階的豎板由地面畫
        const cuts = [0, ...new Set([...edgeBreaks(map, i, d), ...edgeBreaks(map, j, d ^ 1)])].sort((p, q) => p - q);
        cuts.push(1);
        for (let k = 0; k + 1 < cuts.length; k++) {
          const s0 = cuts[k], s1 = cuts[k + 1];
          if (s1 - s0 < 1e-4) continue;
          let ta, tb, ba, bb;
          if (map.ramp[i] || map.ramp[j]) {
            // 台階高度在一段內不變：取中點
            const sm = (s0 + s1) / 2;
            ta = tb = surfaceH(map, i, ...mineAt(sm));
            ba = bb = Math.min(ta, surfaceH(map, j, ...otherAt(sm)));
          } else {
            // 平地、斜坡：兩端各自取高度（斜坡旁的崖壁頂端跟著坡度）
            ta = surfaceH(map, i, ...mineAt(s0)); tb = surfaceH(map, i, ...mineAt(s1));
            ba = Math.min(ta, surfaceH(map, j, ...otherAt(s0))); bb = Math.min(tb, surfaceH(map, j, ...otherAt(s1)));
          }
          if (abyss?.span(i)) { ba = Math.max(ba, ta - DECK_DEPTH); bb = Math.max(bb, tb - DECK_DEPTH); }
          else if (abyss && !Number.isNaN(abyss.at(nx, ny))) ba = bb = Math.min(ta, tb, abyss.at(nx, ny));
          if (ta - ba < 0.02 && tb - bb < 0.02) continue;
          const [ua, va] = mineAt(s0), [ub, vb] = mineAt(s1);
          const n = positions.length / 3;
          const along = (x + y) * CELL;
          for (const [u, v, h, w] of [[ua, va, ta, s0], [ub, vb, tb, s1], [ua, va, ba, s0], [ub, vb, bb, s1]]) {
            positions.push((x + u) * CELL, h, (y + v) * CELL);
            normals.push(...nrm);
            uvs.push(...(rocky ? rockUV(w * CELL + along, h) : [(w * CELL + along) / 4, h / 2]));
            tint.setHex(hex).offsetHSL(0, 0, (noise(x, y) - 0.5) * 0.06);
            colors.push(tint.r, tint.g, tint.b);
          }
          indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
        }
      }
    }
  }
  for (const [name, g, tex] of [['cliffs', built, masonryTexture()], ['rockCliffs', natural, cliffTexture()]]) {
    if (!g.indices.length) continue;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const geometry = new THREE.BufferGeometry();
    for (const [key, list, size] of [['position', g.positions, 3], ['normal', g.normals, 3], ['uv', g.uvs, 2], ['color', g.colors, 3]]) geometry.setAttribute(key, new THREE.Float32BufferAttribute(list, size));
    geometry.setIndex(g.indices);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      map: tex, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, ...(name === 'rockCliffs' && rockGlow(tex)),
    }));
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function addRiver(scene, map) {
  const positions = [], indices = [];
  const sea = map.outside === 'sea';
  for (let y = 0; y < map.H; y++) {
    for (let x = 0; x < map.W; x++) {
      const i = y * map.W + x;
      if (!isWater(map, i)) continue;
      if (sea && map.level[i] === 0) continue; // 海平面的水由整片海面畫
      const h = map.level[i] * LEVEL_H - WATER_DROP;
      const n = positions.length / 3;
      for (const [cx, cz] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) positions.push(cx * CELL, h, cz * CELL);
      indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // 地圖外：海圖是海；其他地圖沿用邊緣那一格，河流流出地圖的地方才不會有岸
  const { material, time } = makeWater(map, (x, y) => {
    const cx = Math.min(map.W - 1, Math.max(0, x)), cy = Math.min(map.H - 1, Math.max(0, y));
    return (sea && (cx !== x || cy !== y)) || isWater(map, cy * map.W + cx);
  });
  const water = new THREE.Mesh(geometry, material);
  water.name = 'river';
  water.receiveShadow = true;
  scene.add(water);
  if (sea) {
    // 一整片海：蓋住地圖外面，地圖裡被地面擋住（地面都在 0 以上）
    const M = OUTSIDE_PAD * 40;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(map.W * CELL + M * 2, map.H * CELL + M * 2), material);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(map.W * CELL / 2, -WATER_DROP, map.H * CELL / 2);
    plane.name = 'sea';
    plane.receiveShadow = true;
    scene.add(plane);
  }
  return time;
}

/** 人工地面的崖壁用的磚面：一張 4 排 × 3 塊，左右上下都能接續；缺角、受光邊、背光邊和淡斑 */
function masonryTexture() {
  const S = 192, BW = S / 3, BH = S / 4, canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const c = canvas.getContext('2d');
  let seed = 41;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  c.fillStyle = '#77736d';
  c.fillRect(0, 0, S, S);
  for (let row = 0; row < 4; row++) for (let col = 0; col < 3; col++) {
    const value = 172 + random() * 44, warm = random() * 9;
    const cut = [0, 1, 2, 3].map(() => 1 + random() * 6);
    const dots = Array.from({ length: 13 }, () => [3 + random() * (BW - 10), 3 + random() * (BH - 8), 2 + random() * 5, random()]);
    const l = 1.5, t = 1.5, r = BW - 1.5, b = BH - 1.5;
    // 跨過右邊界的磚在左側再畫一次
    for (const ox of row % 2 ? [0, -S] : [0]) {
      c.save();
      c.translate(col * BW + (row % 2) * BW / 2 + ox, row * BH);
      c.beginPath();
      [[l + cut[0], t], [r - cut[1], t], [r, t + cut[1]], [r, b - cut[2]], [r - cut[2], b], [l + cut[3], b], [l, b - cut[3]], [l, t + cut[0]]].forEach(([x, y]) => c.lineTo(x, y));
      c.closePath();
      c.fillStyle = `rgb(${value + warm | 0},${value | 0},${value - warm | 0})`;
      c.fill(); c.clip();
      for (const [x, y, w, q] of dots) { c.fillStyle = `rgba(255,255,255,${q * 0.1})`; c.fillRect(x, y, w, 2.5); }
      c.fillStyle = 'rgba(255,255,255,0.24)'; c.fillRect(0, t, BW, 3);
      c.fillStyle = 'rgba(28,26,34,0.24)'; c.fillRect(0, b - 4, BW, 4); c.fillRect(l, 0, 2.5, BH);
      c.restore();
    }
  }
  return canvasTexture(canvas);
}

const WINDOW_H = COVER_H;  // 窗台高度（跟矮掩體一樣高）
const WINDOW_DEPTH = 0.8;  // 窗台厚度（比整格牆薄，看得出是窗）
function isWallAt(map, x, y) {
  return x >= 0 && y >= 0 && x < map.W && y < map.H && map.wallType[y * map.W + x] > 0 && map.wallType[y * map.W + x] !== WALL_TYPE.cover;
}

const OUTSIDE_PAD = MOUNTAIN_PAD; // 高山、密林往地圖外延伸幾格（地圖邊緣才不會切一刀）

/** 地圖內外每一格（含外圍 OUTSIDE_PAD 格）：地圖外的格子沿用最近的邊緣格 */
function forPadded(map, fn) {
  const { W, H } = map;
  for (let y = -OUTSIDE_PAD; y < H + OUTSIDE_PAD; y++) {
    for (let x = -OUTSIDE_PAD; x < W + OUTSIDE_PAD; x++) {
      const cx = Math.min(W - 1, Math.max(0, x)), cy = Math.min(H - 1, Math.max(0, y));
      fn(x, y, cy * W + cx, Math.max(Math.abs(x - cx), Math.abs(y - cy)));
    }
  }
}

/** 高山頂面：細碎的石斑，沒有明顯方向，重複時看不出接縫 */
function rockTexture() {
  const size = 256, canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d');
  c.fillStyle = '#d8d4cd';
  c.fillRect(0, 0, size, size);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 420; k++) {
    const x = random() * size, y = random() * size, w = 3 + random() * 7, h = 2 + random() * 3;
    c.fillStyle = random() < 0.55 ? `rgba(60,50,40,${0.1 + random() * 0.14})` : `rgba(255,255,255,${0.1 + random() * 0.16})`;
    for (const ox of [0, -size]) for (const oy of [0, -size]) c.fillRect(Math.round(x + ox), Math.round(y + oy), Math.round(w), Math.round(h));
  }
  return canvasTexture(canvas);
}
/** 高山：階梯狀岩層，岩壁和天然斷崖同一種材質，高處積雪；地圖外也延伸出去 */
function addMountains(scene, map, cliff, stone) {
  const { W, H } = map, surface = mountainSurface(map), abyss = abyssSurface(map);
  const side = { positions: [], normals: [], uvs: [], colors: [], indices: [] }, top = { positions: [], normals: [], uvs: [], colors: [], indices: [] };
  const quad = (g, points, normal, uvOf, colorOf) => {
    const n = g.positions.length / 3;
    points.forEach((p, k) => { g.positions.push(...p); g.normals.push(...normal); g.uvs.push(...uvOf(p)); const c = colorOf(k); g.colors.push(c.r, c.g, c.b); });
    g.indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
  };
  const wall = new THREE.Color(ROCK_COLOR), wallHigh = new THREE.Color(0xb3ada4), rock = new THREE.Color(0x857b6e), high = new THREE.Color(0xa8a298), snow = new THREE.Color(0xf2f1ec);
  const tone = new THREE.Color(), shade = new THREE.Color();
  // [鄰格偏移, 邊的兩端, 法線]
  const EDGES = [[0, -1, 1, 0, 0, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 1, 1, 0]];
  forPadded(map, (x, y, i) => {
    if (!isMountain(map, i)) return;
    const h = surface.at(x, y), rise = surface.rise(x, y);
    if (Number.isNaN(h)) return;
    const up = Math.min(1, rise / 16), grain = (noise(x + 40, y + 40) - 0.5) * 0.05;
    tone.copy(rock).lerp(high, up).lerp(snow, Math.min(1, Math.max(0, (rise - 11 + (noise(x + 60, y + 60) - 0.5) * 1.5) / 4))).offsetHSL(0, 0, grain);
    // 靠著更高一階的角落壓暗，層次才分得開
    const corners = [[0, 0], [1, 0], [0, 1], [1, 1]];
    const dark = corners.map(([u, v]) => [[u - 1, v - 1], [u, v - 1], [u - 1, v], [u, v]].some(([a, b]) => surface.at(x + a, y + b) > h + 0.1));
    quad(top, corners.map(([u, v]) => [(x + u) * CELL, h, (y + v) * CELL]), [0, 1, 0], (p) => [p[0] / 12, p[2] / 12], (k) => shade.copy(tone).multiplyScalar(dark[k] ? 0.68 : 1));
    tone.copy(wall).lerp(wallHigh, up).offsetHSL(0, 0, grain);
    for (const [dx, dy, ua, va, ub, vb] of EDGES) {
      const nx = x + dx, ny = y + dy;
      let low = surface.at(nx, ny);
      // 旁邊不是高山：往下畫到地面以下，河岸和梯子旁也不會露縫
      if (Number.isNaN(low) && abyss) low = abyss.at(nx, ny);
      if (Number.isNaN(low)) low = (nx >= 0 && ny >= 0 && nx < W && ny < H ? map.level[ny * W + nx] * LEVEL_H : 0) - RIVER_DEPTH;
      if (h - low < 0.02) continue;
      quad(side, [[ua, va, h], [ub, vb, h], [ua, va, low], [ub, vb, low]].map(([u, v, e]) => [(x + u) * CELL, e, (y + v) * CELL]),
        [dx, 0, dy], (p) => rockUV(p[0] + p[2], p[1]), () => tone);
    }
  });
  if (!top.indices.length) return;
  for (const [name, g, tex] of [['mountains', side, cliff], ['mountainTops', top, stone]]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    const geometry = new THREE.BufferGeometry();
    for (const [key, list, size] of [['position', g.positions, 3], ['normal', g.normals, 3], ['uv', g.uvs, 2], ['color', g.colors, 3]]) geometry.setAttribute(key, new THREE.Float32BufferAttribute(list, size));
    geometry.setIndex(g.indices);
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 0.96, ...(name === 'mountains' && rockGlow(tex)) }));
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

/**
 * 密林：地圖外也延伸出去。整格都擋路，所以看得到的範圍要對得上：
 *   邊緣（周圍八格有任何一格不是密林）每格必種，樹幹靠近格子中央、樹冠較小，腳邊再加一叢矮灌木
 *   往內第二圈樹冠也收一點，才不會越過邊緣蓋到走得到的地面
 *   內部走不到，隨機跳過一些格子，看起來比較自然
 * 灌木不列在 cutaway.js 的 TARGETS：樹淡成半透明時，仍看得出哪裡擋路
 */
function addForest(scene, map) {
  const { wallStyle, wallType, W, H } = map;
  const crowns = [], trunks = [], shrubs = [];
  const isForest = (x, y) => {
    const i = Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x));
    return wallType[i] > 0 && wallStyle[i] === WALL_STYLE.forest;
  };
  /** 周圍 r 格內有沒有不是密林的格子 */
  const nearOpen = (x, y, r) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!isForest(x + dx, y + dy)) return true;
    return false;
  };
  forPadded(map, (x, y, i) => {
    if (!wallType[i] || wallStyle[i] !== WALL_STYLE.forest) return;
    const edge = nearOpen(x, y, 1);
    if (!edge && noise(x + 3, y + 7) < 0.35) return;
    const g = cellHeight(map, i % W, (i / W) | 0);
    const size = noise(x, y + 1), jitter = edge ? 0.2 : 0.6;
    const s = edge ? 1.15 + size * 0.45 : nearOpen(x, y, 2) ? 1.7 + size * 0.5 : 1.7 + size * 1.1;
    const ox = (noise(x + 5, y) - 0.5) * jitter, oz = (noise(x, y + 5) - 0.5) * jitter;
    if (edge) shrubs.push([x + 0.5, g, y + 0.5, noise(x + 13, y + 2)]);
    crowns.push([x + 0.5 + ox, g + 1.6 + s * 0.6, y + 0.5 + oz, s, noise(x + 9, y + 9)]);
    trunks.push([x + 0.5 + ox, g, y + 0.5 + oz]);
  });
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.95, 0),
    new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), crowns.length);
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.18, 1.8, 6),
    new THREE.MeshStandardMaterial({ color: PALETTE.wood, roughness: 0.95 }), trunks.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3();
  const c = new THREE.Color();
  const leaves = [0x3f5a3a, 0x4b6340, 0x35503a, 0x556b45];
  const leaf = (k) => c.setHex(leaves[Math.min(leaves.length - 1, Math.floor(k * leaves.length))]);
  crowns.forEach(([x, y, z, s, k], n) => {
    q.setFromEuler(e.set(0, k * 6.28, 0));
    crown.setMatrixAt(n, m.compose(p.set(x * CELL, y, z * CELL), q, sc.set(s, s * 0.9, s)));
    crown.setColorAt(n, leaf(k));
  });
  trunks.forEach(([x, g, z], n) => trunk.setMatrixAt(n, m.makeTranslation(x * CELL, g + 0.9, z * CELL)));
  // 灌木：大致填滿一格，高約 0.5 公尺；太矮，不投影子
  const shrub = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), crown.material, shrubs.length);
  shrubs.forEach(([x, g, z, k], n) => {
    q.setFromEuler(e.set(0, k * 6.28, 0));
    shrub.setMatrixAt(n, m.compose(p.set(x * CELL, g + 0.1, z * CELL), q, sc.set(0.62, 0.38 + k * 0.1, 0.62)));
    shrub.setColorAt(n, leaf(k));
  });
  crown.name = 'forest';
  trunk.name = 'forestTrunks';
  shrub.name = 'forestShrubs';
  crown.castShadow = crown.receiveShadow = trunk.castShadow = shrub.receiveShadow = true;
  scene.add(crown, trunk, shrub);
}

function addWalls(scene, map) {
  const indices = [];
  map.wallType.forEach((type, i) => {
    // 矮掩體另外畫（coverArt.js），高山、密林也是
    if (type && type !== WALL_TYPE.cover && map.wallStyle[i] !== WALL_STYLE.mountain && map.wallStyle[i] !== WALL_STYLE.forest) indices.push(i);
  });
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, 1, CELL),
    makeWallMaterial(map, CELL), indices.length);
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL - 0.025, WALL_CAP_HEIGHT, CELL - 0.025),
    new THREE.MeshStandardMaterial({ roughness: 0.82 }), indices.length);
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();

  for (const [n, i] of indices.entries()) {
    const x = i % map.W, y = Math.floor(i / map.W);
    const style = map.wallStyle[i];
    const gx = (x + 0.5) * CELL, gz = (y + 0.5) * CELL;
    const ground = cellHeight(map, x, y);
    tint.setHex(WALL_COLORS[style]).offsetHSL(0, 0, (noise(x, y) - 0.5) * 0.02);
    if (map.wallType[i] === WALL_TYPE.window) {
      // 窗戶：牆上一段及腰的窗台，比牆薄，上面一條木窗台板
      const along = isWallAt(map, x - 1, y) || isWallAt(map, x + 1, y); // 牆沿東西向
      const sx = along ? 1 : WINDOW_DEPTH / CELL, sz = along ? WINDOW_DEPTH / CELL : 1;
      matrix.makeScale(sx, WINDOW_H, sz).setPosition(gx, ground + WINDOW_H / 2, gz);
      body.setMatrixAt(n, matrix);
      body.setColorAt(n, tint);
      matrix.makeScale(sx * 1.04, 1, sz * 1.25).setPosition(gx, ground + WINDOW_H + WALL_CAP_OFFSET, gz);
      caps.setMatrixAt(n, matrix);
      caps.setColorAt(n, tint.setHex(PALETTE.wood));
      continue;
    }
    const height = wallBodyHeight(style, x, y);
    matrix.makeScale(1, height, 1).setPosition(gx, ground + height / 2, gz);
    body.setMatrixAt(n, matrix);
    body.setColorAt(n, tint);
    matrix.makeTranslation(gx, ground + height + WALL_CAP_OFFSET, gz);
    caps.setMatrixAt(n, matrix);
    caps.setColorAt(n, tint.offsetHSL(0, -0.025, 0.018));
  }
  body.name = 'walls';
  caps.name = 'wallCaps';
  body.castShadow = body.receiveShadow = caps.receiveShadow = true;
  scene.add(body, caps);
}

const BOX = 'box';
const POST = 'post';
const LEAVES = 'leaves';
const GLOW = 'glow';
const ROOF = 'roof'; // 四角錐

// 格式為 [形狀, 色票, 寬高深, 局部位置, 前後傾角, 左右傾角]。攤位、馬車、貨堆等有貼圖的在 propArt.js。
const MODELS = {
  tree: [
    [POST, 'wood', [0.29, 1.54, 0.29], [0, 0.77, 0]],
    [LEAVES, 'leaf', [1.24, 1.17, 1.15], [0, 1.88, 0]],
    [LEAVES, 'leaf', [0.88, 0.82, 0.86], [-0.36, 1.68, 0.19]],
  ],
  // 路燈：石座木柱，頂端是有小屋頂的提燈；柱子在正中央，才會和照亮的範圍對齊
  lamp: [
    [BOX, 'stone', [0.44, 0.2, 0.44], [0, 0.1, 0]],
    [BOX, 'dark', [0.17, 1.9, 0.17], [0, 1.05, 0]],
    [BOX, 'wood', [0.56, 0.09, 0.12], [0, 1.88, 0]], [BOX, 'wood', [0.12, 0.09, 0.56], [0, 1.88, 0]],
    [BOX, 'wood', [0.4, 0.06, 0.4], [0, 1.99, 0]],
    [GLOW, 'flame', [0.32, 0.42, 0.32], [0, 2.23, 0]],
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, z]) => [BOX, 'dark', [0.06, 0.46, 0.06], [x * 0.17, 2.25, z * 0.17]]),
    [ROOF, 'wood', [0.44, 0.2, 0.44], [0, 2.57, 0]],
  ],
  // 立式火把：插在地上的木棍，頂端的鐵籃燒著浸油的布
  torch: [
    [POST, 'wood', [0.11, 1.5, 0.11], [0, 0.75, 0]], [POST, 'dark', [0.3, 0.12, 0.3], [0, 0.06, 0]],
    [POST, 'iron', [0.25, 0.2, 0.25], [0, 1.54, 0]],
    [GLOW, 'ember', [0.19, 0.18, 0.19], [0, 1.68, 0], 0.4],
    [GLOW, 'flame', [0.13, 0.32, 0.13], [0, 1.84, 0], 0.12, 0.08],
  ],
  // 壁掛火把：北邊是牆，火把從鐵架往外斜
  walltorch: [
    [BOX, 'iron', [0.16, 0.34, 0.06], [0, 1.45, -0.47]], [BOX, 'iron', [0.07, 0.07, 0.24], [0, 1.52, -0.37]],
    [POST, 'wood', [0.09, 0.7, 0.09], [0, 1.56, -0.28], 0.38],
    [POST, 'iron', [0.18, 0.12, 0.18], [0, 1.88, -0.15], 0.38],
    [GLOW, 'ember', [0.16, 0.16, 0.16], [0, 1.98, -0.12], 0.3],
    [GLOW, 'flame', [0.12, 0.3, 0.12], [0, 2.13, -0.1], 0.08, 0.08],
  ],
  // 營火：一圈石頭，中間的木柴靠成錐形
  campfire: [
    ...Array.from({ length: 10 }, (_, k) => { const a = k * Math.PI / 5; return [BOX, k % 3 ? 'stone' : 'stoneLight', [0.3, 0.2 + 0.05 * (k % 2), 0.26], [0.74 * Math.sin(a), 0.1, 0.74 * Math.cos(a)], 0.1 * (k % 3), 0.12 * (k % 2)]; }),
    [BOX, 'dark', [1.0, 0.06, 1.0], [0, 0.03, 0]],
    [BOX, 'wood', [0.13, 0.85, 0.13], [0, 0.35, 0.2], -0.6], [BOX, 'wood', [0.13, 0.85, 0.13], [0, 0.35, -0.2], 0.6],
    [BOX, 'dark', [0.13, 0.85, 0.13], [0.2, 0.35, 0], 0, 0.6], [BOX, 'dark', [0.13, 0.85, 0.13], [-0.2, 0.35, 0], 0, -0.6],
    [GLOW, 'ember', [0.62, 0.2, 0.62], [0, 0.14, 0]],
    [GLOW, 'ember', [0.34, 0.5, 0.34], [0.03, 0.42, 0.04], 0.1, -0.1],
    [GLOW, 'flame', [0.24, 0.62, 0.24], [-0.04, 0.62, 0], 0.1, 0.12],
    [GLOW, 'flame', [0.15, 0.4, 0.15], [0.14, 0.5, -0.1], -0.12, -0.18],
  ],
  // 火堆：還在燒的斷木。地上的火光烘在地面貼圖
  fire: [
    [BOX, 'dark', [0.95, 0.16, 0.2], [0, 0.1, 0.12], 0, 0.12], [BOX, 'dark', [0.2, 0.16, 0.9], [0.1, 0.14, 0], 0.1],
    [GLOW, 'ember', [0.5, 0.3, 0.46], [0, 0.26, 0]],
    [GLOW, 'flame', [0.34, 0.52, 0.32], [0.05, 0.46, 0], 0.12, 0.1],
    [GLOW, 'flame', [0.18, 0.4, 0.18], [-0.17, 0.4, 0.08], -0.1, -0.16],
  ],
  // 遮陽棚：貼在店面外牆，北邊是牆。棚布下垂，前緣有一塊招牌
  awning: [
    [BOX, 'teal', [3.7, 0.07, 1.0], [0, 2.34, -0.05], 0.42],
    [BOX, 'ochre', [0.16, 0.08, 1.02], [-0.9, 2.35, -0.05], 0.42],
    [BOX, 'ochre', [0.16, 0.08, 1.02], [0.9, 2.35, -0.05], 0.42],
    [BOX, 'wood', [3.7, 0.08, 0.08], [0, 2.56, -0.48]],
    [BOX, 'plank', [1.1, 0.42, 0.07], [0, 2.86, -0.4]],
  ],
  // 燈串：南北向橫跨 7 公尺寬的街道
  lanterns: [
    [BOX, 'dark', [0.2, 3.6, 0.2], [0, 1.8, -3.4]], [BOX, 'dark', [0.2, 3.6, 0.2], [0, 1.8, 3.4]],
    [BOX, 'dark', [0.05, 0.05, 3.5], [0, 3.35, -1.7], 0.12], [BOX, 'dark', [0.05, 0.05, 3.5], [0, 3.35, 1.7], -0.12],
    ...[-2.4, -1.2, 0, 1.2, 2.4].flatMap((z) => [[BOX, 'brass', [0.26, 0.06, 0.26], [0, 3.12, z]], [GLOW, 'flame', [0.22, 0.28, 0.22], [0, 2.94, z]]]),
  ],
  bollard: [
    [POST, 'wood', [0.31, 0.91, 0.31], [0.76, 0.455, 0.56]],
    [POST, 'iron', [0.35, 0.14, 0.35], [0.76, 0.72, 0.56]],
  ],
};

const AWNING_COLORS = [PALETTE.teal, PALETTE.red, PALETTE.ochre, PALETTE.leaf];

function addScenery(scene, map) {
  const parts = new Map();
  const rotation = new THREE.Quaternion();
  const transform = new THREE.Matrix4();
  const euler = new THREE.Euler();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const tint = new THREE.Color();
  const add = (kind, color, x, y, z, w, h, d, yaw = 0, pitch = 0, roll = 0) => {
    if (!parts.has(kind)) parts.set(kind, []);
    parts.get(kind).push({ color, x, y, z, w, h, d, yaw, pitch, roll });
  };

  const textured = new Map([...TEXTURED_PROPS].map((kind) => [kind, []]));
  for (const prop of map.props) {
    const { kind, turn } = prop, [cx, cz] = lampSpot(map, prop);
    const yaw = turn * Math.PI / 2, cos = Math.cos(yaw), sin = Math.sin(yaw);
    const ground = cellHeight(map, Math.floor(cx), Math.floor(cz));
    const skin = kind === 'stall' && turn ? 'stallRed' : kind; // 轉過方向的攤位用紅棚布
    if (textured.has(skin)) { textured.get(skin).push({ x: cx * CELL, y: ground, z: cz * CELL, yaw }); continue; }
    for (const [shape, color, [w, h, d], [dx, height, dz], pitch = 0, roll = 0] of MODELS[kind]) {
      let ink = PALETTE[color];
      if (kind === 'awning' && color === 'teal') ink = AWNING_COLORS[Math.floor(noise(Math.floor(cx) * 3, Math.floor(cz) + 11) * 0.999 * AWNING_COLORS.length)];
      add(shape, ink, cx * CELL + dx * cos + dz * sin, ground + height,
        cz * CELL + dz * cos - dx * sin, w, h, d, yaw, pitch, roll);
    }
  }

  for (const [kind, items] of textured) addTexturedProps(scene, kind, items);

  const suspended = addSuspensionBridges(map, (color, x, y, z, w, h, d, yaw, pitch) => add(BOX, color, x, y, z, w, h, d, yaw, pitch));
  // 橋：臨水、臨深淵，或外側地面低到走不下去的邊加欄杆，每格一根柱子，尾端補一根
  const needsRail = (x, y, dx, dy) => {
    const nx = x + dx, ny = y + dy, i = y * map.W + x, j = ny * map.W + nx;
    if (x < 0 || y < 0 || x >= map.W || y >= map.H || !map.bridge[i] || suspended.has(i)) return false;
    if (nx < 0 || ny < 0 || nx >= map.W || ny >= map.H) return false;
    if (isVoidFloor(map.floor[j])) return true;
    return !map.wallType[j] && !map.ramp[i] && !map.slope[i] && !map.ramp[j] && !map.slope[j] && map.level[i] - map.level[j] >= GAP_LEVELS;
  };
  for (let y = 0; y < map.H; y++) {
    for (let x = 0; x < map.W; x++) {
      const i = y * map.W + x;
      if (!map.bridge[i] || suspended.has(i)) continue;
      const timber = map.floor[i] === TERRAIN.dock;
      const color = timber ? PALETTE.dark : PALETTE.stoneLight;
      const g = cellHeight(map, x, y);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        if (!needsRail(x, y, dx, dy)) continue;
        const ex = (x + 0.5 + dx * 0.45) * CELL, ez = (y + 0.5 + dy * 0.45) * CELL;
        const along = dy ? [CELL, 0.18] : [0.18, CELL];
        add(BOX, color, ex, g + (timber ? 0.82 : 0.55), ez, along[0], 0.18, along[1]);
        const post = (s) => add(BOX, color, ex + (dy ? s * (CELL / 2 - 0.13) : 0), g + 0.43, ez + (dx ? s * (CELL / 2 - 0.13) : 0), 0.26, 0.86, 0.26);
        post(-1);
        if (!needsRail(x + Math.abs(dy), y + Math.abs(dx), dx, dy)) post(1);
      }
    }
  }

  const geometries = {
    [BOX]: new THREE.BoxGeometry(1, 1, 1),
    [POST]: new THREE.CylinderGeometry(0.47, 0.5, 1, 8),
    [LEAVES]: new THREE.IcosahedronGeometry(0.95, 0),
    [GLOW]: new THREE.BoxGeometry(1, 1, 1),
    [ROOF]: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4),
  };
  for (const [shape, entries] of parts) {
    const luminous = shape === GLOW;
    const mat = luminous ? new THREE.MeshBasicMaterial() : new THREE.MeshStandardMaterial({ roughness: 0.92 });
    const mesh = new THREE.InstancedMesh(geometries[shape], mat, entries.length);
    for (const [i, part] of entries.entries()) {
      rotation.setFromEuler(euler.set(part.pitch, part.yaw, part.roll, 'YXZ'));
      transform.compose(position.set(part.x, part.y, part.z), rotation, scale.set(part.w, part.h, part.d));
      mesh.setMatrixAt(i, transform);
      mesh.setColorAt(i, tint.setHex(part.color));
    }
    mesh.castShadow = mesh.receiveShadow = !luminous;
    scene.add(mesh);
    delete geometries[shape];
  }
  for (const geometry of Object.values(geometries)) geometry.dispose();
}

// ---- 分塊：整張地圖做成一個大網格時，鏡頭外、陰影範圍外的部分也會被畫；切成小塊才能各自剔除 ----
const CHUNK = 24; // 每塊幾公尺
const chunkKey = (x, z) => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
const copyFlags = (from, to) => { to.castShadow = from.castShadow; to.receiveShadow = from.receiveShadow; to.renderOrder = from.renderOrder; };

/** 一般網格：依三角形中心分到各塊（共用材質） */
function chunkMesh(mesh) {
  const geo = mesh.geometry, idx = geo.index.array, pos = geo.attributes.position.array;
  const groups = new Map();
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const key = chunkKey((pos[a] + pos[b] + pos[c]) / 3, (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(idx[t], idx[t + 1], idx[t + 2]);
  }
  const group = new THREE.Group();
  group.name = mesh.name;
  for (const tris of groups.values()) {
    const remap = new Map(), order = [];
    const local = tris.map((v) => { let n = remap.get(v); if (n == null) { n = order.length; remap.set(v, n); order.push(v); } return n; });
    const part = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(geo.attributes)) {
      const s = attr.itemSize, arr = new attr.array.constructor(order.length * s);
      order.forEach((v, k) => { for (let j = 0; j < s; j++) arr[k * s + j] = attr.array[v * s + j]; });
      part.setAttribute(name, new THREE.BufferAttribute(arr, s, attr.normalized));
    }
    part.setIndex(local);
    const m = new THREE.Mesh(part, mesh.material);
    m.name = mesh.name;
    copyFlags(mesh, m);
    group.add(m);
  }
  geo.dispose();
  return group;
}

/** 實例網格：依每個實例的位置分到各塊（共用幾何與材質） */
function chunkInstanced(mesh) {
  const groups = new Map(), m = new THREE.Matrix4(), p = new THREE.Vector3(), c = new THREE.Color();
  for (let n = 0; n < mesh.count; n++) {
    mesh.getMatrixAt(n, m);
    p.setFromMatrixPosition(m);
    const key = chunkKey(p.x, p.z);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = []));
    g.push(n);
  }
  const group = new THREE.Group();
  group.name = mesh.name;
  for (const list of groups.values()) {
    const part = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length);
    list.forEach((n, k) => {
      mesh.getMatrixAt(n, m);
      part.setMatrixAt(k, m);
      if (mesh.instanceColor) { mesh.getColorAt(n, c); part.setColorAt(k, c); }
    });
    part.computeBoundingSphere();
    part.name = mesh.name;
    copyFlags(mesh, part);
    group.add(part);
  }
  return group;
}

/** whole：整張地圖會同時入鏡（選地圖的全景），不分塊，少很多繪製次數 */
export function buildMapArt(scene, map, { whole = false } = {}) {
  const all = new THREE.Group();
  buildGround(all, map);
  buildCliffs(all, map);
  const riverTime = addRiver(all, map);
  addWaterfalls(all, map, { waterDrop: WATER_DROP, time: riverTime });
  addWalls(all, map);
  const cliff = cliffTexture(), stone = rockTexture();
  addMountains(all, map, cliff, stone);
  addAbyss(all, map, { cliff, stone, rockUV, time: riverTime });
  addForest(all, map);
  addCover(all, map, (x, y) => cellHeight(map, x, y));
  addScenery(all, map);
  for (const obj of [...all.children]) {
    if (whole) scene.add(obj);
    else if (obj.isInstancedMesh && obj.count > 64) scene.add(chunkInstanced(obj));
    else if (obj.isMesh && ['ground', 'cliffs', 'rockCliffs', 'mountains', 'mountainTops', 'abyss'].includes(obj.name)) scene.add(chunkMesh(obj));
    else scene.add(obj);
  }
  return riverTime;
}
