import * as THREE from 'three';
import { WEAPON_BUILDERS, ball, box, flatProfile, group, hoop, rod, wrap } from './weaponArt.js';

/**
 * 聖劍．豔陽（開發者武器）的模型：白色鏤空劍身、金色護手與日輪、橘色火焰。
 * 火焰是一個網格，擺動寫在材質的著色器裡，時間自己走，所以遊戲、角色預覽和圖示都不用另外更新。
 */
const glowMat = (color, roughness, metalness, emissive) => new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive });
const WHITE = glowMat(0xfffaf0, 0.32, 0.12, 0x4a3c2c), PEARL = glowMat(0xe9dfcf, 0.45, 0.1, 0x2c2013);
const GOLD = glowMat(0xf6b930, 0.28, 0.4, 0x4a2a00), DEEP_GOLD = glowMat(0xc07f1c, 0.4, 0.4, 0x2a1400);
const SUN = glowMat(0xffa030, 0.15, 0, 0xff6a10), GRIP = glowMat(0xf2ebe0, 0.85, 0, 0x1c1610), SILK = glowMat(0xe8622a, 0.9, 0, 0x3a1000);
for (const m of [WHITE, PEARL, GOLD, DEEP_GOLD, SUN, GRIP, SILK]) m.userData.shared = true;

const BLADE_TIP = 1.56;
/** 發光點與火星的位置（武器座標的 z） */
export const SUN_SWORD_BLADE = [0.4, BLADE_TIP];

// ---------- 火焰 ----------
/** 揮砍時火焰拉長的程度 0～1，由 game/sunSword.js 設定 */
export const sunFlare = { value: 0 };
const flameTime = { get value() { return (performance.now() / 1000) % 3600; } };
const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
flameMat.userData.shared = true;
flameMat.onBeforeCompile = (shader) => {
  shader.uniforms.flameTime = flameTime;
  shader.uniforms.flameFlare = sunFlare;
  // flameRoot 火舌的根部，flameInfo = (離根部的比例 0～1, 每條火舌的亂數, 能不能伸縮)
  shader.vertexShader = `attribute vec3 flameRoot;
attribute vec3 flameInfo;
uniform float flameTime, flameFlare;
${shader.vertexShader}`.replace('#include <begin_vertex>', `
  float ft = flameTime * 7.0 + flameInfo.y * 40.0;
  float fk = flameInfo.x * flameInfo.z;
  float grow = 1.0 + fk * (0.26 * sin(ft) + 0.14 * sin(ft * 2.3 + 1.7) + flameFlare * 1.1);
  vec3 transformed = flameRoot + (position - flameRoot) * grow;
  transformed += fk * fk * vec3(0.05 * sin(ft * 0.8 + 2.0), 0.04 * sin(ft * 1.1), 0.03 * sin(ft * 1.4));`);
};
flameMat.customProgramCacheKey = () => 'sun-flame';

const OUTER = [[1, 0.42, 0.06, 0.85], [1, 0.3, 0.03, 0.7], [0.95, 0.14, 0.02, 0.1]];
const INNER = [[1, 0.95, 0.6, 1], [1, 0.72, 0.18, 0.9], [1, 0.45, 0.06, 0]];
const RINGS = [[0, 0.8], [0.16, 1], [0.34, 0.86], [0.52, 0.56], [0.7, 0.42], [0.86, 0.2], [1, 0]]; // 火舌的截面：[離根部的比例, 粗細]

/** 火舌：從 root 往 dir（[x, y, z]）伸出，途中彎向劍尖 */
function tongue(out, root, dir, len, width, seed, colors) {
  const o = new THREE.Vector3(...root), d = new THREE.Vector3(...dir).normalize();
  const side = new THREE.Vector3(0, 1, 0).cross(d);
  if (side.lengthSq() < 0.01) side.set(1, 0, 0);
  side.normalize();
  const up = d.clone().cross(side);
  const curl = new THREE.Vector3(0, 0, 1).addScaledVector(d, -d.z);
  const color = (t) => {
    const [a, b, k] = t < 0.5 ? [colors[0], colors[1], t * 2] : [colors[1], colors[2], t * 2 - 1];
    return a.map((v, i) => v + (b[i] - v) * k);
  };
  const point = (r, i) => {
    const [t, w] = RINGS[r], a = (i % 4) * Math.PI / 2;
    return o.clone().addScaledVector(d, len * t).addScaledVector(curl, len * 0.5 * t * t)
      .addScaledVector(side, Math.sin(t * 5.5 + seed * 6) * len * 0.11 * t) // S 形
      .addScaledVector(side, Math.cos(a) * width * w).addScaledVector(up, Math.sin(a) * width * w * 0.4);
  };
  const vertex = (r, i) => {
    out.pos.push(...point(r, i));
    out.root.push(...root);
    out.info.push(RINGS[r][0], seed, 1);
    out.color.push(...color(RINGS[r][0]));
  };
  for (let r = 0; r < RINGS.length - 1; r++) for (let i = 0; i < 4; i++) {
    for (const [a, b] of [[r, i], [r + 1, i], [r, i + 1], [r, i + 1], [r + 1, i], [r + 1, i + 1]]) vertex(a, b);
  }
}

function flames() {
  const list = [];
  const add = (root, dir, len, width) => list.push([root, dir, len, width, (list.length * 0.618) % 1]);
  // 兩側刃緣：長短交錯，越靠近劍尖越往前竄
  const LENGTHS = [0.3, 0.17, 0.24, 0.14, 0.27, 0.18, 0.23, 0.15, 0.22];
  for (const s of [-1, 1]) LENGTHS.forEach((len, i) => {
    const z = 0.31 + i * 0.128 + (s > 0 ? 0.05 : 0), k = i / (LENGTHS.length - 1);
    add([s * (i ? 0.078 : 0.12), 0, z], [s * (1 - k * 0.45), i % 3 ? 0.12 : -0.08, 0.5 + k * 0.7], len * 1.25, 0.058); // 根部藏在劍身裡
  });
  // 劍尖
  add([0.03, 0, 1.47], [0.1, 0, 1], 0.32, 0.06);
  add([-0.06, 0, 1.36], [-0.35, 0.1, 1], 0.26, 0.05);
  add([0.09, 0, 1.38], [0.4, -0.1, 1], 0.22, 0.045);
  // 鏤空處的火流：一段接一段往劍尖流
  for (let i = 0; i < 8; i++) add([i % 2 ? 0.012 : -0.012, 0, 0.45 + i * 0.105], [i % 2 ? -0.08 : 0.08, i % 2 ? 0.16 : -0.12, 1], 0.25, 0.034);
  // 護手兩端與中央
  for (const s of [-1, 1]) {
    add([s * 0.39, 0, 0.12], [s, 0.1, 0.5], 0.2, 0.045);
    add([s * 0.33, 0.01, 0.15], [s * 0.4, 0.3, 1], 0.16, 0.036);
    add([s * 0.2, 0.01, 0.17], [s * 0.3, 0.4, 1], 0.13, 0.03);
  }
  const out = { pos: [], root: [], info: [], color: [] };
  for (const [root, dir, len, width, seed] of list) tongue(out, root, dir, len, width, seed, OUTER);
  for (const [root, dir, len, width, seed] of list) tongue(out, root, dir, len * 0.62, width * 0.58, seed, INNER); // 後畫，疊在外焰上
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  geo.setAttribute('flameRoot', new THREE.Float32BufferAttribute(out.root, 3));
  geo.setAttribute('flameInfo', new THREE.Float32BufferAttribute(out.info, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(out.color, 4));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, flameMat);
}

// ---------- 劍身 ----------
const both = (make) => [-1, 1].map(make);
const flip = (points, s) => points.map(([x, z]) => [x * s, z]);
const gemAt = (r, mat, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
};
// 俯視輪廓 [x, z]：刃根外擴、內凹、尖角外突，劍尖斜切偏向右側
const EDGE = [
  [0.095, 0.13], [0.066, 0.225], [0.165, 0.305], [0.092, 0.375], [0.104, 0.7], [0.116, 1.36], [0.05, BLADE_TIP],
  [-0.116, 1.33], [-0.104, 0.7], [-0.092, 0.375], [-0.165, 0.305], [-0.066, 0.225], [-0.095, 0.13],
];
const HOLE = [[0, 0.41], [0.042, 0.49], [0.048, 1.26], [0.028, 1.385], [-0.048, 1.25], [-0.042, 0.49]];
const HOLE_RIM = [[0, 0.385], [0.058, 0.482], [0.064, 1.268], [0.032, 1.42], [-0.064, 1.258], [-0.058, 0.482]];

/** 日輪：圓環加上長短交錯的光芒，平貼在 x–z 平面 */
function sunburst(z, r, n, long, short, thick, mat) {
  return Array.from({ length: n }, (_, i) => {
    const ray = flatProfile([[-r * 0.2, r * 0.7], [r * 0.2, r * 0.7], [0, i % 2 ? short : long]], thick, 0.003, mat);
    ray.rotation.y = (i / n) * Math.PI * 2;
    ray.position.z = z;
    return ray;
  });
}

WEAPON_BUILDERS.sun_sword = () => [group(
  // 劍身：白刃、珍珠色內層、鏤空的金邊
  flatProfile(EDGE, 0.012, 0.009, WHITE, [HOLE]),
  flatProfile(EDGE.map(([x, z]) => [x * 0.8, 0.15 + (z - 0.13) * 0.955]), 0.036, 0.003, PEARL, [HOLE]),
  flatProfile(HOLE_RIM, 0.044, 0.004, GOLD, [HOLE]),
  // 兩片刃上的金色刻紋與小寶石
  ...both((s) => [0.56, 0.74, 0.92, 1.1].map((z, i) => group(
    gemAt(0.014, i % 2 ? SUN : GOLD, s * 0.077, 0, z, 0.7, 1.7, 1.7), box(0.007, 0.043, 0.09, GOLD, s * 0.077, 0, z + 0.09)))),
  // 尖角的金色包邊
  ...both((s) => flatProfile(flip([[0.108, 0.262], [0.176, 0.307], [0.118, 0.352], [0.13, 0.307]], s), 0.034, 0.005, GOLD)),
  // 刃根的太陽寶石與日芒
  ...sunburst(0.3, 0.07, 16, 0.125, 0.09, 0.05, GOLD), hoop(0.052, 0.012, DEEP_GOLD, 0, 0).rotateX(Math.PI / 2).translateY(0.3),
  gemAt(0.05, SUN, 0, 0, 0.3, 0.9, 0.85, 1.25),
  // 護手：中央往握柄收成 V 形，兩端收尖，疊上一層往劍尖展開的羽翼
  flatProfile([[0, 0.02], [0.075, 0.075], [0.3, 0.068], [0.42, 0.1], [0.3, 0.145], [0.1, 0.15], [0, 0.2],
    [-0.1, 0.15], [-0.3, 0.142], [-0.42, 0.1], [-0.3, 0.068], [-0.075, 0.075]], 0.05, 0.01, GOLD),
  flatProfile([[0, 0.05], [0.07, 0.092], [0.3, 0.088], [0.36, 0.102], [0.3, 0.12], [0.08, 0.13], [0, 0.17],
    [-0.08, 0.13], [-0.3, 0.12], [-0.36, 0.102], [-0.3, 0.088], [-0.07, 0.092]], 0.062, 0.003, DEEP_GOLD),
  ...both((s) => [[0.33, 0.25, 0.05], [0.26, 0.225, 0.042], [0.19, 0.2, 0.034]].map(([x, z, w]) =>
    flatProfile(flip([[x - 0.12, 0.115], [x - 0.03, 0.13], [x + 0.045, z], [x - 0.05, 0.13 + w]], s), 0.03 + w * 0.3, 0.005, GOLD))),
  ...both((s) => [gemAt(0.026, SUN, s * 0.3, 0, 0.104, 1.5, 1.9, 0.75), gemAt(0.022, SUN, s * 0.18, 0, 0.108, 1.4, 2.1, 0.75), ball(0.02, DEEP_GOLD, s * 0.425, 0, 0.1)]).flat(),
  gemAt(0.045, SUN, 0, 0, 0.108, 0.8, 1.2, 1.1),
  // 握柄：白皮革、金線，尾端日輪配重與兩條絲帶
  rod(0.027, 0.32, GRIP, -0.115), wrap(0.031, -0.26, 0.03, GRIP, 6), ...[-0.255, -0.206, -0.157, -0.108, -0.06, -0.011].map((z) => {
    const ring = hoop(0.031, 0.005, GOLD, z);
    ring.rotation.x = 0.35;
    return ring;
  }),
  rod(0.038, 0.026, GOLD, 0.03), rod(0.037, 0.024, GOLD, -0.275),
  ...sunburst(-0.335, 0.04, 12, 0.085, 0.062, 0.02, GOLD), ball(0.043, DEEP_GOLD, 0, 0, -0.335), gemAt(0.036, SUN, 0, 0, -0.335, 0.8, 1.5, 0.8),
  ...both((s) => flatProfile(flip([[0.01, -0.35], [0.035, -0.36], [0.05, -0.47], [0.085, -0.57], [0.05, -0.56], [0.025, -0.47]], s), 0.004, 0.002, SILK)),
), flames()];
