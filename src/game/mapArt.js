import * as THREE from 'three';
import { CELL, WALL_H } from '../config.js';
import { TERRAIN, LEVEL_H, WALL_STYLE, WALL_TYPE, surfaceLevel } from '../data/terrain.js';
import { addCover, COVER_H } from './coverArt.js';

const GROUND = ['#574f42', '#797774', '#82796a', '#505b44', '#80654b', '#5c6873', '#775d48', '#355b6a', '#726962', '#646554', '#6e675d', '#b5a27c'];
// 依 WALL_STYLE：[高度, 顏色]（廢墟牆的高度另外隨機）
const WALL_LOOK = [
  [2.94, 0x666d76], [3.3, 0x8d8a84], [WALL_H, 0xaaa39b], [WALL_H, 0xaf9a80], [WALL_H, 0x8c9bab], [WALL_H, 0x928e7f], [0.8, 0xb6aa97], // 矮掩體實際由 coverArt.js 畫
  [0, 0x6e655a], [0, 0x3f5a3a], // 高山、密林另外畫（addMountains、addForest）
];
const RIVER_DEPTH = 1.1;   // 河床比岸低多少
const WATER_DROP = 0.6;    // 水面比岸低多少
const DIR = { n: Math.PI, s: 0, e: Math.PI / 2, w: -Math.PI / 2 };
const PALETTE = {
  wood: 0x694d39, dark: 0x453833, plank: 0x957255, stone: 0x8c8580,
  stoneLight: 0xb1a89a, iron: 0x454953, brass: 0xab7b45, flame: 0xffb367,
  water: 0x4b7580, teal: 0x427371, ochre: 0xb58a50, red: 0x8c5348, leaf: 0x53674d,
};

function noise(x, y) {
  const bits = Math.imul(x + 1, 0x45d9f3b) ^ Math.imul(y + 1, 0x119de1f3);
  return ((bits ^ (bits >>> 13)) & 255) / 255;
}

function canvasTexture(canvas, anisotropy = 4) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  return texture;
}

const RISER = 0.19; // 一階台階大約多高（公尺）

/**
 * 階梯畫成台階（移動判定仍用平滑的斜線高度，差最多半階，看不出來）。
 * 共 n 階踏面、n+1 個豎板：第一個豎板在梯底邊上，最後一個在梯頂邊上。
 */
function stairSteps(map, i) {
  const rise = (map.top[i] - map.level[i]) * LEVEL_H;
  return Math.max(1, Math.round(rise / RISER) - 1);
}
function treadH(map, i, k, n) {
  return (map.level[i] + ((map.top[i] - map.level[i]) * (k + 1)) / (n + 1)) * LEVEL_H;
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
  const i = y * map.W + x;
  return ((map.level[i] + map.top[i]) / 2) * LEVEL_H;
}

function isWater(map, i) { return map.floor[i] === TERRAIN.water; }

const PX_PER_M = 10; // 地面貼圖每公尺幾個像素
const SUN_DIR = [0.83, -0.55]; // 太陽在水平面上的方向（跟遊戲的平行光一致：東北方）

function buildGround(scene, map) {
  const { W, H } = map;
  const step = PX_PER_M * CELL;
  const canvas = document.createElement('canvas');
  canvas.width = W * step;
  canvas.height = H * step;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const tile = map.floor[i];
      const u = x * step, v = y * step;
      ctx.fillStyle = GROUND[tile];
      ctx.fillRect(u, v, step, step);
      if (tile === TERRAIN.water) continue;
      const wood = tile === TERRAIN.timber || tile === TERRAIN.dock;
      const paved = tile === TERRAIN.street || tile === TERRAIN.plaza || tile === TERRAIN.armory
        || tile === TERRAIN.brick || tile === TERRAIN.ruin;
      // 木板每 0.5 公尺一條、石板每 1 公尺一排
      const rows = Math.max(1, Math.round((wood || !paved ? 2 : 1) * CELL));
      for (let row = 0; row < rows; row++) {
        const top = v + row * step / rows;
        const band = step / rows;
        const shade = (noise(x, y * rows + row) - 0.5) * (paved || wood ? 1 : 0.45);
        ctx.fillStyle = shade < 0 ? `rgba(0,0,0,${-shade * 0.15})` : `rgba(255,255,255,${shade * 0.16})`;
        ctx.fillRect(u, top, step, band);
        if (!wood && !paved) continue;
        const stagger = (y * rows + row) % 2 ? step / 2 : 0;
        ctx.fillStyle = wood ? 'rgba(38,27,23,0.46)' : 'rgba(40,44,49,0.28)';
        ctx.fillRect(u, top, step, 1);
        if (!wood || (x + row) % 2 === 0) ctx.fillRect(u + stagger, top, 1, band);
        ctx.fillStyle = wood ? 'rgba(192,143,92,0.27)' : 'rgba(227,211,187,0.13)';
        ctx.fillRect(u, top + 1, step, 1);
      }
      if (tile === TERRAIN.earth || tile === TERRAIN.garden || tile === TERRAIN.ruin || tile === TERRAIN.rock) {
        for (let n = 0; n < Math.max(1, 2 * CELL); n++) {
          ctx.fillStyle = n % 2 ? 'rgba(173,157,115,0.21)' : 'rgba(30,36,31,0.26)';
          ctx.fillRect(u + noise(x + n * 57, y) * (step - 3), v + noise(x, y + n * 39) * (step - 2), 2 + n % 2, 1);
        }
      }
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
      // 階梯：每階的前緣畫亮線、下一階的豎板處畫暗線
      const r = map.ramp[i];
      if (r) {
        const d = map.rampDir[i], n = stairSteps(map, i);
        for (let k = 0; k < n; k++) {
          const [u0, v0] = stairUV(d, k / n, 0), [u1, v1] = stairUV(d, (k + 1) / n, 1);
          const x0 = u + Math.min(u0, u1) * step, y0 = v + Math.min(v0, v1) * step;
          const w = Math.abs(u1 - u0) * step, h = Math.abs(v1 - v0) * step;
          ctx.fillStyle = k % 2 ? 'rgba(255,240,215,0.07)' : 'rgba(0,0,0,0.05)';
          ctx.fillRect(x0, y0, w, h);
          // 前緣（靠梯底那側）
          const [eu, ev] = stairUV(d, k / n, 0);
          const vert = d >= 2;
          ctx.fillStyle = 'rgba(255,244,222,0.38)';
          if (vert) ctx.fillRect(u + Math.min(Math.max(eu * step - (d === 2 ? 2 : 0), 0), step - 2), v, 2, step);
          else ctx.fillRect(u, v + Math.min(Math.max(ev * step - (d === 0 ? 2 : 0), 0), step - 2), step, 2);
        }
      }
      // 崖邊：比鄰格低 → 牆腳陰影（高的那側不畫亮邊）
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        if (map.wallType[j] || r || map.ramp[j] || map.slope[i] || map.slope[j]) continue;
        const diff = map.top[i] - (isWater(map, j) ? map.level[j] - 1 : map.top[j]);
        if (Math.abs(diff) < 0.5) continue;
        const ex = dx > 0 ? u + step : u, ey = dy > 0 ? v + step : v;
        if (diff < 0) {
          const g = dy ? ctx.createLinearGradient(0, ey, 0, ey - dy * 7) : ctx.createLinearGradient(ex, 0, ex - dx * 7, 0);
          g.addColorStop(0, 'rgba(0,0,0,0.42)');
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          if (dy) ctx.fillRect(u, dy > 0 ? ey - 7 : ey, step, 7); else ctx.fillRect(dx > 0 ? ex - 7 : ex, v, 7, step);
        }
      }
    }
  }
  const mainGate = map.gates.filter((gate) => gate.armory && gate.side === 'n').sort((a, b) => a.y - b.y)[0];
  if (mainGate) {
    const gateU = (mainGate.x + mainGate.width / 2) * step;
    const gateV = mainGate.y * step - 3 * PX_PER_M; // 門外 3 公尺
    ctx.fillStyle = 'rgba(54,66,77,0.68)';
    ctx.fillRect(gateU - 15, gateV - 11, 30, 20);
    ctx.fillRect(gateU - 10, gateV + 9, 20, 4);
    ctx.fillStyle = 'rgba(189,155,104,0.90)';
    ctx.fillRect(gateU - 12, gateV - 8, 24, 2);
    ctx.fillRect(gateU - 1, gateV - 5, 3, 16);
    ctx.fillRect(gateU - 6, gateV + 5, 13, 2);
  }
  // 燈下的暖光烘在共用地面貼圖，光源數量不隨區域增加。
  for (const p of map.props) {
    if (p.kind !== 'lamp') continue;
    const u = p.cx * step, v = p.cz * step;
    const R = 3.8 * PX_PER_M;
    const glow = ctx.createRadialGradient(u, v, 2, u, v, R);
    glow.addColorStop(0, 'rgba(255,166,74,0.45)');
    glow.addColorStop(0.45, 'rgba(238,132,56,0.22)');
    glow.addColorStop(1, 'rgba(238,132,56,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(u - R, v - R, R * 2, R * 2);
  }

  // 地面頂面：平地每格一個四邊形；階梯每階一塊踏面，階與階之間補豎板（梯底、梯頂邊上的豎板由崖壁補）
  const positions = [], uvs = [], indices = [];
  const uvAt = (q) => [q[0] / CELL / W, 1 - q[2] / CELL / H];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (isWater(map, i)) continue;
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
      for (let k = 0; k < n; k++) {
        const h = treadH(map, i, k, n);
        const q = [[k / n, 0], [k / n, 1], [(k + 1) / n, 0], [(k + 1) / n, 1]].map(([p, sv]) => P(...stairUV(d, p, sv), h));
        pushQuad(positions, uvs, indices, q, uvAt, [0, 1, 0]);
        if (k > 0) {
          const hb = treadH(map, i, k - 1, n);
          const [ua, va] = stairUV(d, k / n, 0), [ub, vb] = stairUV(d, k / n, 1);
          pushQuad(positions, uvs, indices, [P(ua, va, h), P(ub, vb, h), P(ua, va, hb), P(ub, vb, hb)], uvAt, down);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const floor = new THREE.Mesh(geometry,
    new THREE.MeshStandardMaterial({ map: canvasTexture(canvas, 8), roughness: 0.98 }));
  floor.name = 'ground';
  floor.receiveShadow = true;
  scene.add(floor);
}

/** 崖壁：每格的四個邊，沿邊取樣，比鄰格高的部分補上垂直面 */
function buildCliffs(scene, map) {
  const { W, H } = map;
  const positions = [], normals = [], uvs = [], colors = [], indices = [];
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
      if (isWater(map, i)) continue;
      const tile = map.floor[i];
      const hex = tile === TERRAIN.dock || tile === TERRAIN.timber ? 0x7b5d45
        : tile === TERRAIN.rock || tile === TERRAIN.earth ? 0x8a7a66
          : tile === TERRAIN.garden ? 0x7d7563 : 0x9a948c;
      for (const [dx, dy, mineAt, otherAt, nrm] of EDGES) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const j = ny * W + nx;
        const d = EDGES.findIndex((e) => e[0] === dx && e[1] === dy);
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
          if (ta - ba < 0.02 && tb - bb < 0.02) continue;
          const [ua, va] = mineAt(s0), [ub, vb] = mineAt(s1);
          const n = positions.length / 3;
          const along = (x + y) * CELL;
          for (const [u, v, h, w] of [[ua, va, ta, s0], [ub, vb, tb, s1], [ua, va, ba, s0], [ub, vb, bb, s1]]) {
            positions.push((x + u) * CELL, h, (y + v) * CELL);
            normals.push(...nrm);
            uvs.push((w * CELL + along) / 3, h / 1.5);
            tint.setHex(hex).offsetHSL(0, 0, (noise(x, y) - 0.5) * 0.06);
            colors.push(tint.r, tint.g, tint.b);
          }
          indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  const tex = masonryTexture();
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map: tex, vertexColors: true, roughness: 0.95, side: THREE.DoubleSide,
  }));
  mesh.name = 'cliffs';
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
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
  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: 0x456d85, roughness: 0.78 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.riverTime = time;
    shader.vertexShader = 'varying vec2 riverPosition;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      riverPosition = position.xz;
    `);
    shader.fragmentShader = 'varying vec2 riverPosition; uniform float riverTime;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 flow = riverPosition - vec2(0.0, riverTime * 0.70);
      float bend = sin(flow.x * 0.64 + flow.y * 0.53);
      float bands = sin(flow.y * 2.9 + bend * 1.35);
      float breakUp = sin(flow.x * 1.60 - flow.y * 0.88);
      float glint = smoothstep(0.71, 0.98, bands) * smoothstep(-0.25, 0.72, breakUp);
      diffuseColor.rgb *= 0.92 + 0.11 * bend;
      diffuseColor.rgb += vec3(0.041, 0.072, 0.090) * glint;
    `);
  };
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

function masonryTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const c = canvas.getContext('2d');
  c.fillStyle = '#8a8680';
  c.fillRect(0, 0, 96, 96);
  for (let row = 0; row < 4; row++) {
    for (let col = -1; col < 3; col++) {
      const x = col * 32 + (row % 2) * 16;
      const y = row * 24;
      const value = 176 + Math.floor(noise(col, row) * 35);
      c.fillStyle = `rgb(${value},${value},${value})`;
      c.fillRect(x + 1, y + 1, 31, 22);
      c.fillStyle = 'rgba(255,255,255,0.18)';
      c.fillRect(x + 2, y + 2, 29, 2);
    }
  }
  return canvasTexture(canvas);
}

const WINDOW_H = COVER_H;  // 窗台高度（跟矮掩體一樣高）
const WINDOW_DEPTH = 0.8;  // 窗台厚度（比整格牆薄，看得出是窗）
function isWallAt(map, x, y) {
  return x >= 0 && y >= 0 && x < map.W && y < map.H && map.wallType[y * map.W + x] > 0 && map.wallType[y * map.W + x] !== WALL_TYPE.cover;
}

const OUTSIDE_PAD = 26; // 高山、密林往地圖外延伸幾格（地圖邊緣才不會切一刀）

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

function rockTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const c = canvas.getContext('2d');
  c.fillStyle = '#c4c0ba';
  c.fillRect(0, 0, 64, 64);
  for (let k = 0; k < 140; k++) {
    c.fillStyle = noise(k, 3) < 0.5 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.12)';
    c.fillRect(Math.floor(noise(k, 5) * 64), Math.floor(noise(k, 9) * 64), 3 + Math.floor(noise(k, 11) * 6), 2 + Math.floor(noise(k, 13) * 3));
  }
  for (let k = 0; k < 6; k++) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(0, Math.floor(noise(k, 17) * 64), 64, 1); }
  return canvasTexture(canvas);
}
/** 平滑的低頻雜訊（0～1），讓山頂高低起伏 */
function smoothNoise(x, y, s) {
  const fx = x / s, fy = y / s, x0 = Math.floor(fx), y0 = Math.floor(fy), u = fx - x0, v = fy - y0;
  const k = (a, b) => noise(a + 500, b + 500);
  const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (k(x0, y0) * (1 - su) + k(x0 + 1, y0) * su) * (1 - sv) + (k(x0, y0 + 1) * (1 - su) + k(x0 + 1, y0 + 1) * su) * sv;
}

/** 高山：每格一根岩柱，離可走的地方越遠越高；地圖外也延伸出去 */
function addMountains(scene, map) {
  const { W, H, wallStyle, wallType } = map;
  const isMt = (i) => wallType[i] && wallStyle[i] === WALL_STYLE.mountain;
  // 每格到最近的非高山格的距離（4 鄰）
  const dist = new Int16Array(W * H).fill(-1);
  const queue = [];
  for (let i = 0; i < W * H; i++) if (!isMt(i)) { dist[i] = 0; queue.push(i); }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (dist[j] < 0) { dist[j] = dist[i] + 1; queue.push(j); }
    }
  }
  const cells = [];
  forPadded(map, (x, y, i, out) => {
    if (!isMt(i)) return;
    const d = (dist[i] < 0 ? 40 : dist[i]) + out;
    const rise = Math.min(1, d / 16);
    const h = 2.6 + d * 0.85 * (1 - rise * 0.45) + smoothNoise(x, y, 9) * 5 * rise + noise(x, y) * 0.6;
    cells.push([x, y, Math.min(h, 22), cellHeight(map, i % W, (i / W) | 0)]);
  });
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, 1, CELL),
    new THREE.MeshStandardMaterial({ map: rockTexture(), roughness: 0.97 }), cells.length);
  const m = new THREE.Matrix4(), c = new THREE.Color();
  const rock = new THREE.Color(0x6e655a), high = new THREE.Color(0x9a948a), snow = new THREE.Color(0xdcdad4);
  cells.forEach(([x, y, h, g], n) => {
    m.makeScale(1, h, 1).setPosition((x + 0.5) * CELL, g + h / 2, (y + 0.5) * CELL);
    mesh.setMatrixAt(n, m);
    c.copy(rock).lerp(high, Math.min(1, h / 14));
    if (h > 15) c.lerp(snow, Math.min(1, (h - 15) / 4));
    c.offsetHSL(0, 0, (noise(x + 11, y) - 0.5) * 0.06);
    mesh.setColorAt(n, c);
  });
  mesh.name = 'mountains';
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}

/** 密林：每格一團樹冠，地圖外也延伸出去 */
function addForest(scene, map) {
  const { wallStyle, wallType } = map;
  const crowns = [], trunks = [];
  forPadded(map, (x, y, i) => {
    if (!wallType[i] || wallStyle[i] !== WALL_STYLE.forest) return;
    if (noise(x + 3, y + 7) < 0.35) return; // 不要每格都種，看起來比較自然
    const g = cellHeight(map, i % map.W, (i / map.W) | 0);
    const s = 1.7 + noise(x, y + 1) * 1.1;
    const ox = (noise(x + 5, y) - 0.5) * 0.6, oz = (noise(x, y + 5) - 0.5) * 0.6;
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
  crowns.forEach(([x, y, z, s, k], n) => {
    q.setFromEuler(e.set(0, k * 6.28, 0));
    crown.setMatrixAt(n, m.compose(p.set(x * CELL, y, z * CELL), q, sc.set(s, s * 0.9, s)));
    crown.setColorAt(n, c.setHex(leaves[Math.floor(k * leaves.length)]));
  });
  trunks.forEach(([x, g, z], n) => trunk.setMatrixAt(n, m.makeTranslation(x * CELL, g + 0.9, z * CELL)));
  crown.name = 'forest';
  crown.castShadow = crown.receiveShadow = trunk.castShadow = true;
  scene.add(crown, trunk);
}

function addWalls(scene, map) {
  const indices = [];
  map.wallType.forEach((type, i) => {
    // 矮掩體另外畫（coverArt.js），高山、密林也是
    if (type && type !== WALL_TYPE.cover && map.wallStyle[i] !== WALL_STYLE.mountain && map.wallStyle[i] !== WALL_STYLE.forest) indices.push(i);
  });
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, 1, CELL),
    new THREE.MeshStandardMaterial({ map: masonryTexture(), roughness: 0.92 }), indices.length);
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL - 0.025, 0.14, CELL - 0.025),
    new THREE.MeshStandardMaterial({ roughness: 0.82 }), indices.length);
  const matrix = new THREE.Matrix4();
  const tint = new THREE.Color();

  for (const [n, i] of indices.entries()) {
    const x = i % map.W, y = Math.floor(i / map.W);
    const style = map.wallStyle[i];
    const gx = (x + 0.5) * CELL, gz = (y + 0.5) * CELL;
    const ground = cellHeight(map, x, y);
    tint.setHex(WALL_LOOK[style][1]).offsetHSL(0, 0, (noise(x, y) - 0.5) * 0.075);
    if (map.wallType[i] === WALL_TYPE.window) {
      // 窗戶：牆上一段及腰的窗台，比牆薄，上面一條木窗台板
      const along = isWallAt(map, x - 1, y) || isWallAt(map, x + 1, y); // 牆沿東西向
      const sx = along ? 1 : WINDOW_DEPTH / CELL, sz = along ? WINDOW_DEPTH / CELL : 1;
      matrix.makeScale(sx, WINDOW_H, sz).setPosition(gx, ground + WINDOW_H / 2, gz);
      body.setMatrixAt(n, matrix);
      body.setColorAt(n, tint);
      matrix.makeScale(sx * 1.04, 1, sz * 1.25).setPosition(gx, ground + WINDOW_H + 0.075, gz);
      caps.setMatrixAt(n, matrix);
      caps.setColorAt(n, tint.setHex(PALETTE.wood));
      continue;
    }
    const height = style === WALL_STYLE.ruin ? 1.37 + noise(x + 27, y) * 0.96 : WALL_LOOK[style][0];
    matrix.makeScale(1, height, 1).setPosition(gx, ground + height / 2, gz);
    body.setMatrixAt(n, matrix);
    body.setColorAt(n, tint);
    matrix.makeTranslation(gx, ground + height + 0.075, gz);
    caps.setMatrixAt(n, matrix);
    caps.setColorAt(n, tint.offsetHSL(0, -0.025, 0.018));
  }
  body.castShadow = body.receiveShadow = caps.receiveShadow = true;
  scene.add(body, caps);
}

const BOX = 'box';
const POST = 'post';
const LEAVES = 'leaves';
const GLOW = 'glow';

// 格式為 [形狀, 色票, 寬高深, 局部位置, 前後傾角, 左右傾角]。
const MODELS = {
  tree: [
    [POST, 'wood', [0.29, 1.54, 0.29], [0, 0.77, 0]],
    [LEAVES, 'leaf', [1.24, 1.17, 1.15], [0, 1.88, 0]],
    [LEAVES, 'leaf', [0.88, 0.82, 0.86], [-0.36, 1.68, 0.19]],
  ],
  stall: [
    [BOX, 'wood', [1.58, 0.74, 0.8], [0, 0.38, 0.28]],
    [BOX, 'dark', [1.65, 0.12, 0.88], [0, 0.78, 0.28]],
    [BOX, 'wood', [0.1, 1.83, 0.1], [-0.68, 0.91, -0.51]],
    [BOX, 'wood', [0.1, 1.83, 0.1], [0.68, 0.91, -0.51]],
    [BOX, 'teal', [1.77, 0.12, 1.45], [0, 1.66, 0], -0.23],
    [BOX, 'ochre', [0.21, 0.02, 1.45], [-0.53, 1.73, 0], -0.23],
    [BOX, 'ochre', [0.21, 0.02, 1.45], [0.53, 1.73, 0], -0.23],
    [BOX, 'ochre', [1.77, 0.22, 0.10], [0, 1.41, 0.73]],
  ],
  wagon: [
    [BOX, 'wood', [1.52, 0.45, 1.48], [0, 0.68, 0]],
    [BOX, 'plank', [1.07, 0.24, 1.27], [0, 0.91, -0.04]],
    [POST, 'dark', [0.64, 0.19, 0.64], [-0.74, 0.32, 0.44], 0, Math.PI / 2],
    [POST, 'dark', [0.64, 0.19, 0.64], [0.74, 0.32, 0.44], 0, Math.PI / 2],
    [POST, 'dark', [0.64, 0.19, 0.64], [-0.74, 0.32, -0.44], 0, Math.PI / 2],
    [POST, 'dark', [0.64, 0.19, 0.64], [0.74, 0.32, -0.44], 0, Math.PI / 2],
  ],
  fountain: [
    [POST, 'stoneLight', [1.88, 0.26, 1.88], [0, 0.13, 0]],
    [POST, 'stone', [1.65, 0.24, 1.65], [0, 0.34, 0]],
    [POST, 'water', [1.39, 0.035, 1.39], [0, 0.47, 0]],
    [POST, 'stoneLight', [0.28, 0.75, 0.28], [0, 0.59, 0]],
  ],
  monument: [
    [BOX, 'stone', [1.57, 0.27, 1.5], [0, 0.135, 0]],
    [BOX, 'stoneLight', [1.15, 0.23, 1.13], [0, 0.38, 0]],
    [POST, 'stone', [0.61, 1.08, 0.61], [0, 1.02, 0]],
    [BOX, 'stoneLight', [0.77, 0.18, 0.77], [0, 1.63, 0]],
  ],
  stack: [
    [BOX, 'wood', [1.6, 0.62, 1.52], [0, 0.31, 0]],
    [BOX, 'plank', [0.83, 0.54, 0.81], [-0.27, 0.87, 0.21]],
    [POST, 'dark', [0.57, 0.92, 0.57], [0.43, 0.8, -0.39]],
  ],
  banner: [
    [POST, 'dark', [0.105, 2.8, 0.105], [-0.66, 1.4, 0.72]],
    [BOX, 'ochre', [0.94, 0.085, 0.1], [-0.2, 2.54, 0.72]],
    [BOX, 'red', [0.74, 0.95, 0.08], [-0.2, 2.03, 0.72]],
    [BOX, 'ochre', [0.18, 0.36, 0.085], [-0.2, 2.05, 0.72]],
  ],
  lamp: [
    [POST, 'iron', [0.13, 2.29, 0.13], [-0.69, 1.145, -0.7]],
    [BOX, 'iron', [0.29, 0.10, 0.29], [-0.69, 2.21, -0.7]],
    [GLOW, 'flame', [0.23, 0.32, 0.23], [-0.69, 2.37, -0.7]],
    [BOX, 'iron', [0.31, 0.11, 0.31], [-0.69, 2.59, -0.7]],
  ],
  bollard: [
    [POST, 'wood', [0.31, 0.91, 0.31], [0.76, 0.455, 0.56]],
    [POST, 'iron', [0.35, 0.14, 0.35], [0.76, 0.72, 0.56]],
  ],
};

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

  for (const { kind, turn, cx, cz } of map.props) {
    const yaw = turn * Math.PI / 2, cos = Math.cos(yaw), sin = Math.sin(yaw);
    const ground = cellHeight(map, Math.floor(cx), Math.floor(cz));
    for (const [shape, color, [w, h, d], [dx, height, dz], pitch = 0, roll = 0] of MODELS[kind]) {
      let ink = PALETTE[color];
      if (kind === 'stall' && color === 'teal' && turn !== 0) ink = PALETTE.red;
      add(shape, ink, cx * CELL + dx * cos + dz * sin, ground + height,
        cz * CELL + dz * cos - dx * sin, w, h, d, yaw, pitch, roll);
    }
  }

  for (const gate of map.gates) {
    const yaw = DIR[gate.side];
    const horizontal = gate.side === 'n' || gate.side === 's';
    const span = gate.width * CELL;
    const x = (gate.x + (horizontal ? gate.width : 1) / 2) * CELL;
    const z = (gate.y + (horizontal ? 1 : gate.width) / 2) * CELL;
    const g = cellHeight(map, gate.x, gate.y);
    add(BOX, gate.armory ? 0xc0b396 : PALETTE.stone, x, g + 0.012, z, span, 0.024, Math.min(0.86, CELL * 0.86), yaw);
    for (const side of [-1, 1]) {
      const offset = (span / 2 + (gate.armory ? 0.18 : 0.04)) * side;
      const face = CELL / 2 - 0.08; // 牆的外緣
      const px = x + offset * Math.cos(yaw) + Math.sin(yaw) * face;
      const pz = z - offset * Math.sin(yaw) + Math.cos(yaw) * face;
      if (gate.armory) {
        add(BOX, PALETTE.stoneLight, px, g + 1.38, pz, 0.48, 2.76, 0.53, yaw);
        add(BOX, PALETTE.stone, px, g + 2.82, pz, 0.64, 0.16, 0.68, yaw);
      } else {
        add(BOX, PALETTE.stoneLight, px, g + 1.10, pz, 0.24, 2.2, 0.30, yaw);
      }
    }
  }

  // 橋：臨水的邊加欄杆，每格一根柱子
  for (let y = 0; y < map.H; y++) {
    for (let x = 0; x < map.W; x++) {
      const i = y * map.W + x;
      if (!map.bridge[i]) continue;
      const timber = map.floor[i] === TERRAIN.dock;
      const color = timber ? PALETTE.dark : PALETTE.stoneLight;
      const g = cellHeight(map, x, y);
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const j = (y + dy) * map.W + x + dx;
        if (map.floor[j] !== TERRAIN.water) continue;
        const ex = (x + 0.5 + dx * 0.45) * CELL, ez = (y + 0.5 + dy * 0.45) * CELL;
        const along = dy ? [CELL, 0.18] : [0.18, CELL];
        add(BOX, color, ex, g + (timber ? 0.82 : 0.55), ez, along[0], 0.18, along[1]);
        add(BOX, color, ex - (dy ? CELL / 2 - 0.13 : 0), g + 0.43, ez - (dx ? CELL / 2 - 0.13 : 0), 0.26, 0.86, 0.26);
      }
    }
  }

  const geometries = {
    [BOX]: new THREE.BoxGeometry(1, 1, 1),
    [POST]: new THREE.CylinderGeometry(0.47, 0.5, 1, 8),
    [LEAVES]: new THREE.IcosahedronGeometry(0.95, 0),
    [GLOW]: new THREE.BoxGeometry(1, 1, 1),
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

export function buildMapArt(scene, map) {
  const all = new THREE.Group();
  buildGround(all, map);
  buildCliffs(all, map);
  const riverTime = addRiver(all, map);
  addWalls(all, map);
  addMountains(all, map);
  addForest(all, map);
  addCover(all, map, (x, y) => cellHeight(map, x, y));
  addScenery(all, map);
  for (const obj of [...all.children]) {
    if (obj.isInstancedMesh && obj.count > 64) scene.add(chunkInstanced(obj));
    else if (obj.isMesh && (obj.name === 'ground' || obj.name === 'cliffs')) scene.add(chunkMesh(obj));
    else scene.add(obj);
  }
  return riverTime;
}
