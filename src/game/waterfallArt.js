import * as THREE from 'three';
import { CELL } from '../config.js';
import { LEVEL_H, TERRAIN } from '../data/terrain.js';
import { patternTexture } from './waterArt.js';

/**
 * 瀑布：高處的河水緊鄰低 MIN_DROP 層以上的河水時自動產生，地圖不必另外標記。
 * 由三部分組成：往外拋出的水幕、落水處散開的白沫、水面上的水霧。都只是畫面，不影響通行、子彈與視線。
 */
const MIN_DROP = 3;      // 水位至少差幾層才算瀑布
const ROWS = 18;         // 水幕上下切幾段
const FOAM_REACH = 5.5;  // 白沫往外散開幾公尺
const MIST_HEIGHT = 3.4; // 水霧高幾公尺
const COLORS = { deep: 0x3f6f76, light: 0x8fb3b0, foam: 0xd3dfda };
const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // 水往哪個方向落下

/** 同方向、同高度、相鄰的崖邊合併成一道瀑布 */
export function findWaterfalls(map) {
  const { W, H, floor, level } = map, out = [];
  const drop = (x, y, dx, dy) => {
    const nx = x + dx, ny = y + dy;
    if (x < 0 || y < 0 || nx < 0 || ny < 0 || x >= W || y >= H || nx >= W || ny >= H) return null;
    const i = y * W + x, j = ny * W + nx;
    if (floor[i] !== TERRAIN.water || floor[j] !== TERRAIN.water || level[i] - level[j] < MIN_DROP) return null;
    return [level[i], level[j]];
  };
  for (const [dx, dy] of DIRS) {
    const ax = dy ? 1 : 0, ay = dy ? 0 : 1; // 沿著崖邊的方向
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const here = drop(x, y, dx, dy);
      if (!here) continue;
      const same = (k) => { const o = drop(x + ax * k, y + ay * k, dx, dy); return !!o && o[0] === here[0] && o[1] === here[1]; };
      if (same(-1)) continue;
      let n = 1;
      while (same(n)) n++;
      out.push({ x: x + (dx > 0 ? 1 : 0), y: y + (dy > 0 ? 1 : 0), dx, dy, ax, ay, length: n * CELL, top: here[0], low: here[1] });
    }
  }
  return out;
}

const buffers = () => ({ positions: [], flow: [], indices: [] });
/** 加一片 cols × rows 的網格。at(s, t) 回傳 [位置, 流動座標]，s、t 都是 0～1 */
function addGrid(g, cols, rows, at) {
  const base = g.positions.length / 3;
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
    const [p, f] = at(c / cols, r / rows);
    g.positions.push(...p); g.flow.push(...f);
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const n = base + r * (cols + 1) + c;
    g.indices.push(n, n + cols + 1, n + 1, n + 1, n + cols + 1, n + cols + 2);
  }
}

/** 共用的著色：body 算出 color 與 alpha。flow 是（沿崖邊幾公尺、進度、離側邊幾公尺、規模） */
function flowMaterial(base, time, body) {
  const uniforms = {
    fallTime: time, tPattern: { value: patternTexture() },
    ...Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [`${k}Color`, { value: new THREE.Color(v) }])),
  };
  base.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'attribute vec4 flow;\nvarying vec4 vFlow;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = flow;');
    shader.fragmentShader = `
      varying vec4 vFlow;
      uniform float fallTime;
      uniform sampler2D tPattern;
      uniform vec3 deepColor, lightColor, foamColor;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${body}`);
  };
  base.customProgramCacheKey = () => `waterfall ${body.length}`;
  return base;
}

const SHEET = `
  // 越往下流得越快：用下落時間當座標，水紋會自然拉長
  float fallen = sqrt(max(vFlow.y, 0.0));
  float run = fallen * (0.5 + vFlow.w * 0.09) - fallTime * 0.42;
  float broad = texture2D(tPattern, vec2(vFlow.x / 11.0, run * 0.32)).g;
  float strandA = texture2D(tPattern, vec2(vFlow.x / 5.0 + broad * 0.06, run * 0.45)).g;
  float strandB = texture2D(tPattern, vec2(vFlow.x / 2.3, run * 0.7 + 0.37)).g;
  // 兩側參差不齊
  if (vFlow.z < 0.08 + strandB * 0.5 * smoothstep(0.0, 0.25, vFlow.y)) discard;
  float strand = strandA * 0.6 + strandB * 0.4;
  vec3 water = mix(deepColor, lightColor, smoothstep(0.30, 0.62, strand));
  float white = smoothstep(0.56, 0.74, strand + vFlow.y * 0.10);
  white = max(white, smoothstep(0.80, 1.0, vFlow.y + strandB * 0.14));                // 底部打成白沫
  white = max(white, (1.0 - smoothstep(0.0, 0.05, vFlow.y)) * 0.45);                  // 崖邊翻出去的亮邊
  white = max(white, (1.0 - smoothstep(0.2, 0.8, vFlow.z)) * 0.5);
  diffuseColor.rgb = mix(water, foamColor, clamp(white, 0.0, 0.92));
`;
const FOAM = `
  float away = vFlow.y;
  float swirl = texture2D(tPattern, vec2(vFlow.x / 13.0, away * 0.42 - fallTime * 0.05)).g;
  float clump = texture2D(tPattern, vec2(vFlow.x / 5.0 + swirl * 0.2, away * 1.1 - fallTime * 0.10)).g;
  float reach = 1.0 - smoothstep(0.12, 1.0, away + (swirl - 0.5) * 0.5);
  float ends = smoothstep(0.0, 1.8, vFlow.z);
  float churn = 1.0 - smoothstep(0.10, 0.32, away + (swirl - 0.5) * 0.12);
  diffuseColor.rgb = foamColor;
  diffuseColor.a = clamp(churn * 0.8 + smoothstep(0.48, 0.72, clump) * reach * 0.6, 0.0, 0.88) * ends * (1.0 - smoothstep(0.85, 1.0, away));
`;
const MIST = `
  float cloudA = texture2D(tPattern, vec2(vFlow.x / 17.0 + fallTime * 0.012, vFlow.y * 0.22 - fallTime * 0.05 + vFlow.w)).g;
  float cloudB = texture2D(tPattern, vec2(vFlow.x / 9.0 - fallTime * 0.02, vFlow.y * 0.35 - fallTime * 0.08 + vFlow.w)).g;
  float body = smoothstep(0.30, 0.85, cloudA * 0.6 + cloudB * 0.4);
  diffuseColor.rgb = foamColor;
  diffuseColor.a = body * 0.6 * smoothstep(0.0, 0.12, vFlow.y) * (1.0 - smoothstep(0.25, 1.0, vFlow.y)) * smoothstep(0.0, 2.2, vFlow.z);
`;

/** water：水面比岸低幾公尺；time：和河水共用的流動時間 */
export function addWaterfalls(scene, map, { waterDrop, time }) {
  const falls = findWaterfalls(map);
  if (!falls.length) return;
  const sheet = buffers(), foam = buffers(), mist = buffers(), rocks = [];
  for (const f of falls) {
    const topY = f.top * LEVEL_H - waterDrop, lowY = f.low * LEVEL_H - waterDrop, drop = topY - lowY;
    const throwOut = Math.min(1.7, 0.42 * Math.sqrt(drop)); // 落到底時離崖壁多遠
    const place = (along, out, y) => [f.x * CELL + f.ax * along + f.dx * out, y, f.y * CELL + f.ay * along + f.dy * out];
    const cols = Math.max(2, Math.round(f.length * 2));
    addGrid(sheet, cols, ROWS, (s, t) => {
      const along = s * f.length, side = Math.min(along, f.length - along);
      const bulge = 0.88 + 0.24 * Math.sin(along * 2.1 + f.x) * Math.sin(along * 0.9 + 1.3);
      if (t === 0) return [place(along, -0.25, topY + 0.02), [along, 0, side, drop]];
      const p = (t - 1 / ROWS) / (1 - 1 / ROWS);
      return [place(along, 0.1 + throwOut * Math.sqrt(p) * bulge, topY + 0.04 - (drop + 0.1) * p), [along, p, side, drop]];
    });
    const wide = f.length + 3;
    addGrid(foam, Math.round(wide), 4, (s, t) => {
      const along = s * wide - 1.5;
      return [place(along, t * FOAM_REACH, lowY + 0.05), [along, t, Math.min(s, 1 - s) * wide, 0]];
    });
    const high = Math.min(MIST_HEIGHT, drop * 0.7);
    for (let k = 0; k < 3; k++) addGrid(mist, 4, 4, (s, t) => {
      const along = s * wide - 1.5;
      return [place(along, throwOut + k * 0.9 + t * 0.8, lowY + t * high * (1 - k * 0.2)), [along, t, Math.min(s, 1 - s) * wide, k * 0.31]];
    });
    // 落水處兩側露出水面的石頭
    [[-0.2, 1.1, 0.85], [0.9, 2.3, 0.5], [f.length + 0.1, 0.9, 0.95], [f.length - 0.8, 2.1, 0.55]].forEach(([along, out, r], n) => {
      const [x, , z] = place(along, out, 0), i = Math.floor(z / CELL) * map.W + Math.floor(x / CELL);
      if (map.floor[i] === TERRAIN.water && map.level[i] === f.low) rocks.push([x, lowY, z, r, n + along]);
    });
  }
  const add = (name, g, material, order) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
    geometry.setAttribute('flow', new THREE.Float32BufferAttribute(g.flow, 4));
    geometry.setIndex(g.indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.renderOrder = order;
    scene.add(mesh);
    return mesh;
  };
  add('waterfall', sheet, flowMaterial(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), time, SHEET), 0).receiveShadow = true;
  const soft = () => new THREE.MeshLambertMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  add('waterfallFoam', foam, flowMaterial(soft(), time, FOAM), -2);
  add('waterfallMist', mist, flowMaterial(soft(), time, MIST), -1);
  if (!rocks.length) return;
  const stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x6d6a68, flatShading: true }), rocks.length);
  const dummy = new THREE.Object3D();
  rocks.forEach(([x, y, z, r, turn], n) => {
    dummy.position.set(x, y + r * 0.1, z);
    dummy.rotation.set(turn * 0.7, turn * 1.9, 0);
    dummy.scale.set(r * 1.25, r * 0.85, r);
    dummy.updateMatrix();
    stones.setMatrixAt(n, dummy.matrix);
  });
  stones.name = 'waterfallRocks';
  stones.castShadow = stones.receiveShadow = true;
  stones.computeBoundingSphere();
  scene.add(stones);
}
