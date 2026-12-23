import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const HAIR_STYLES = {
  cropped: '平頭',
  sidePart: '側分短髮',
  tousled: '亂短髮',
  hoodTousled: '碎瀏海短髮',
  tied: '後梳束髮',
  shoulder: '肩長髮',
  parted: '中分長髮',
  ronin: '雙鬢馬尾',
  slickback: '後梳油頭',
};

export const HAIR_COLORS = [
  { name: '深栗色', hex: 0x4c2e21 },
  { name: '棕色', hex: 0x775032 },
  { name: '黑色', hex: 0x242026 },
  { name: '暖金色', hex: 0xb1834a },
  { name: '銀灰色', hex: 0x96959e },
  { name: '深灰色', hex: 0x484950 },
];

const geometryByStyle = new Map();
const materialByColor = new Map();
let roninTie;

function surface(positions, index) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

// 以頭部為基準，+z 是額頭。邊緣內縮進頭皮，讓髮際線貼合球形頭部。
// even：從頭頂到這個角度，各方位的網格間距相同，髮際線有轉角時才不會拉出摺痕。
function scalp(rim, height = 1, relief = null, even = 0) {
  const positions = [], index = [];
  const sides = even ? 160 : relief ? 80 : 40;
  const rows = relief ? 28 : 14;
  for (let row = 0; row <= rows; row++) {
    for (let side = 0; side < sides; side++) {
      const a = side * Math.PI * 2 / sides;
      const k = row / rows;
      const polar = Math.max(0.001, !even ? rim(a) * k
        : k < 0.5 ? even * k * 2 : THREE.MathUtils.lerp(even, rim(a), k * 2 - 1));
      const dx = Math.sin(polar) * Math.sin(a);
      const dy = Math.cos(polar) * height;
      const dz = Math.sin(polar) * Math.cos(a);
      let r = row === rows ? 0.294 : 0.314;
      if (relief && row < rows) r += relief(dx * r, dy * r, dz * r, polar, a);
      positions.push(r * dx, r * dy, r * dz);
      if (row) {
        const current = row * sides + side;
        const neighbor = row * sides + (side + sides - 1) % sides;
        index.push(neighbor - sides, neighbor, current - sides, current - sides, neighbor, current);
      }
    }
  }
  return surface(positions, index);
}

// 三道髮流從髮際往後收攏，在馬尾綁點前併回髮面。
function roninHairFlow(x, y, z) {
  const progress = THREE.MathUtils.clamp((0.269 - z) / 0.579, 0, 1);
  const spacing = THREE.MathUtils.lerp(0.12, 0.043, progress);
  const width = THREE.MathUtils.lerp(0.049, 0.026, progress);
  const fade = Math.sin(Math.PI * progress) ** 0.8 * THREE.MathUtils.smoothstep(y, 0.067, 0.19);
  let relief = 0;
  for (const line of [-1, 0, 1]) {
    const across = (x - line * spacing) / width;
    relief += Math.max(0, 1 - across ** 2) ** 2;
  }
  return 0.02 * fade * relief;
}

// 油頭的髮際線：橫過額頭（中央淺美人尖、兩側額角後退），到太陽穴轉角，鬢角垂直往下，
// 後方繞過耳朵的位置（只留空，沒有做耳朵），再從耳後往下接到後頸。數字是從正面算起的方位角。
function slickbackRim(a) {
  const side = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  const step = (at) => THREE.MathUtils.smoothstep(side, at - 0.05, at + 0.05);
  const forehead = 0.98 + 0.08 * Math.exp(-((side / 0.22) ** 2)) - 0.05 * Math.exp(-(((side - 0.68) / 0.2) ** 2))
    + 0.025 * Math.cos(a * 16);
  const sideburn = 1.76;
  const ear = 1.3 + 0.9 * Math.max(0, Math.abs(side - 1.62) - 0.12) ** 1.5;
  const nape = 1.98 + 0.25 * THREE.MathUtils.smoothstep(side, 1.95, 2.8);
  const { lerp } = THREE.MathUtils;
  return lerp(lerp(lerp(forehead, sideburn, step(1)), ear, step(1.31)), nape, step(1.95));
}

// 梳痕從額頭順著頭頂往後，兩側的梳痕斜向耳後。
// 厚度看離髮際線多遠：邊緣貼著頭皮，避免像盔緣一樣厚，越往後越蓬。
function slickbackFlow(x, y, z, polar, a) {
  let edge = Infinity;
  for (let i = -12; i <= 12; i++) {
    const turn = i * 0.035;
    edge = Math.min(edge, Math.hypot(turn * Math.sin(polar), Math.max(0, slickbackRim(a + turn) - polar)));
  }
  const body = THREE.MathUtils.smoothstep(edge, 0, 0.42);
  const top = THREE.MathUtils.smoothstep(y, 0.02, 0.2);
  const line = x * 62 + (1 - top) * (y * 46 - z * 16) * Math.sign(x || 1);
  const comb = (0.5 + 0.5 * Math.cos(line)) ** 0.6;
  // 前額後方蓬起，往後腦收平
  const lift = 0.026 * top * THREE.MathUtils.smoothstep(z, -0.12, 0.12);
  return lift * body + THREE.MathUtils.lerp(0.009, 0.02, body) * comb - 0.017 * (1 - body) - 0.006 * body;
}

// 橢圓截面的髮束沿曲線收尖，順著梳髮方向做出表面起伏。
function strand(coords, width, depth) {
  const path = new THREE.CatmullRomCurve3(coords.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const rows = 10, sides = 10;
  const frame = path.computeFrenetFrames(rows, false);
  const positions = [], index = [];
  for (let row = 0; row <= rows; row++) {
    const t = row / rows, p = path.getPointAt(t);
    const taper = Math.max(0.023, Math.sin(Math.PI * t) ** 0.64 * (1.13 - 0.42 * t));
    const u = frame.normals[row], v = frame.binormals[row];
    for (let side = 0; side <= sides; side++) {
      const a = side * 2 * Math.PI / sides;
      const s = Math.cos(a) * width * taper, b = Math.sin(a) * depth * taper;
      positions.push(p.x + s * u.x + b * v.x, p.y + s * u.y + b * v.y, p.z + s * u.z + b * v.z);
      if (row && side) {
        const i = row * (sides + 1) + side, prev = i - sides - 1;
        index.push(prev - 1, prev, i - 1, prev, i, i - 1);
      }
    }
  }
  return surface(positions, index);
}

const BUILD = {
  cropped: () => [scalp((a) => 1.02 + 0.47 * (1 - Math.cos(a)) / 2, 0.995)],
  sidePart: () => [
    scalp((a) => 1.12 + 0.39 * (1 - Math.cos(a)) / 2 + 0.11 * Math.sin(a), 1.03),
    strand([[-0.245, 0.116, 0.185], [-0.105, 0.273, 0.19], [0.061, 0.284, 0.17], [0.233, 0.13, 0.205]], 0.078, 0.055),
    strand([[-0.2, 0.215, 0.13], [-0.06, 0.311, 0.044], [0.127, 0.286, 0.027], [0.267, 0.133, 0.075]], 0.065, 0.054),
  ],
  // 髮束從兜帽開口後方伸出，中央髮尖落在兩眼之間。
  hoodTousled: () => [
    scalp((a) => 1.21 + 0.52 * (1 - Math.cos(a)) / 2 + 0.18 * Math.sin(a) ** 2, 1.04),
    strand([[-0.106, 0.254, 0.153], [-0.052, 0.19, 0.268],
      [0.015, 0.124, 0.305], [-0.019, 0.039, 0.319]], 0.071, 0.05),
    strand([[0.032, 0.273, 0.144], [0.067, 0.205, 0.251],
      [0.108, 0.152, 0.282], [0.175, 0.094, 0.285]], 0.065, 0.052),
    strand([[-0.036, 0.258, 0.163], [-0.116, 0.181, 0.255],
      [-0.137, 0.123, 0.281], [-0.185, 0.066, 0.258]], 0.062, 0.048),
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.113, 0.236, 0.149], [s * 0.192, 0.14, 0.207],
        [s * 0.207, 0.057, 0.222], [s * 0.182, -0.057, 0.254]], 0.057, 0.046),
      strand([[s * 0.18, 0.185, 0.124], [s * 0.243, 0.031, 0.158],
        [s * 0.217, -0.123, 0.204]], 0.058, 0.041),
    ]),
  ],
  tousled: () => [
    scalp((a) => 1.21 + 0.32 * (1 - Math.cos(a)) / 2 + 0.08 * Math.cos(a * 3), 1.05),
    strand([[-0.19, 0.204, -0.045], [-0.15, 0.308, 0.025], [-0.21, 0.37, 0.125]], 0.074, 0.062),
    strand([[-0.055, 0.269, -0.104], [0.015, 0.341, -0.038], [0.093, 0.407, 0.09]], 0.094, 0.067),
    strand([[0.11, 0.253, -0.083], [0.185, 0.293, 0.004], [0.289, 0.317, 0.073]], 0.078, 0.062),
    strand([[0.105, 0.287, 0.13], [0.062, 0.25, 0.227], [-0.052, 0.096, 0.294]], 0.089, 0.056),
  ],
  tied: () => [
    scalp((a) => 0.96 + 0.94 * (1 - Math.cos(a)) / 2, 1.04),
    ...[-1, 1].map((s) => strand([[s * 0.14, 0.194, 0.219], [s * 0.155, 0.28, 0.045],
      [s * 0.119, 0.248, -0.178], [s * 0.067, 0.081, -0.304]], 0.083, 0.046)),
    strand([[0, 0.12, -0.276], [-0.017, 0.041, -0.347], [-0.054, -0.082, -0.398], [-0.094, -0.201, -0.422]], 0.09, 0.07),
    strand([[-0.16, 0.211, 0.196], [-0.235, 0.135, 0.214], [-0.263, 0.025, 0.156]], 0.05, 0.035),
  ],
  ronin: () => [
    // 額前留出完整髮際線，只在太陽穴兩側各留一束長髮。
    scalp((a) => 1.035 + 0.81 * (1 - Math.cos(a)) / 2 + 0.07 * Math.sin(a) ** 2, 1.065, roninHairFlow),
    ...[-1, 1].map((side) => strand([
      [side * 0.177, 0.211, 0.158], [side * 0.228, 0.091, 0.204],
      [side * 0.241, -0.075, 0.214], [side * 0.244, -0.273, 0.226], [side * 0.23, -0.411, 0.226],
    ], 0.057, 0.042)),
    strand([[0, 0.109, -0.289], [0, 0.079, -0.361], [0.009, -0.041, -0.426],
      [-0.014, -0.219, -0.419], [-0.055, -0.449, -0.369]], 0.091, 0.064),
  ],
  slickback: () => [
    scalp(slickbackRim, 1.03, slickbackFlow, 0.86),
    // 髮束從髮際線後方的髮面下長出來，越往後越厚，粗細和落點左右錯開
    strand([[0.012, 0.257, 0.165], [0.016, 0.312, 0.085], [0.003, 0.333, -0.04], [-0.01, 0.27, -0.185], [-0.005, 0.15, -0.286]], 0.052, 0.034),
    strand([[-0.072, 0.25, 0.155], [-0.088, 0.3, 0.07], [-0.1, 0.31, -0.05], [-0.092, 0.24, -0.195], [-0.07, 0.1, -0.298]], 0.049, 0.032),
    strand([[0.094, 0.244, 0.148], [0.112, 0.29, 0.06], [0.12, 0.3, -0.06], [0.106, 0.23, -0.2], [0.08, 0.08, -0.3]], 0.05, 0.032),
    strand([[-0.152, 0.215, 0.13], [-0.182, 0.243, 0.04], [-0.19, 0.232, -0.08], [-0.165, 0.145, -0.215], [-0.12, 0, -0.293]], 0.046, 0.03),
    strand([[0.168, 0.205, 0.122], [0.196, 0.232, 0.03], [0.2, 0.217, -0.09], [0.172, 0.128, -0.218], [0.125, -0.02, -0.29]], 0.045, 0.03),
    // 一束掠過耳朵上方，一束從耳後往下收
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.236, 0.172, 0.085], [s * 0.266, 0.165, 0], [s * 0.262, 0.12, -0.115], [s * 0.216, 0.02, -0.225]], 0.036, 0.024),
      strand([[s * 0.25, 0.07, -0.145], [s * 0.24, 0, -0.176], [s * 0.196, -0.08, -0.208], [s * 0.14, -0.15, -0.225]], 0.034, 0.02),
    ]),
  ],
  parted: () => [
    scalp((a) => 0.98 + 0.77 * (1 - Math.cos(a)), 1.06,
      (x, h) => 0.018 * Math.min(1, Math.abs(x) / 0.048) * Math.max(0, h / 0.33)),
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.008, 0.285, 0.14], [s * 0.103, 0.221, 0.219],
        [s * 0.217, 0.106, 0.214], [s * 0.254, -0.12, 0.203], [s * 0.23, -0.384, 0.227]], 0.067, 0.055),
      strand([[s * 0.08, 0.295, 0.05], [s * 0.29, 0.116, 0.08],
        [s * 0.306, -0.156, 0.073], [s * 0.336, -0.356, 0.103]], 0.082, 0.061),
    ]),
    ...Array.from({ length: 9 }, (_, i) => {
      const a = (i - 4) * 0.36, x = Math.sin(a), z = -Math.cos(a);
      return strand([[0.14 * x, 0.256, 0.14 * z], [0.293 * x, 0.034, 0.293 * z],
        [0.302 * x, -0.224, 0.306 * z], [0.33 * x, -0.475 + 0.08 * x * x, 0.394 * z]], 0.083, 0.075);
    }),
  ],
  shoulder: () => [
    scalp((a) => 1.17 + 1.42 * (1 - Math.cos(a)) / 2, 1.05),
    ...[-1, 1].flatMap((s) => [
      strand([[s * 0.115, 0.254, 0.139], [s * 0.257, 0.126, 0.147],
        [s * 0.295, -0.061, 0.108], [s * 0.223, -0.3, 0.097]], 0.092, 0.065),
      strand([[s * 0.164, 0.222, -0.125], [s * 0.235, 0.037, -0.237],
        [s * 0.246, -0.167, -0.233], [s * 0.183, -0.358, -0.206]], 0.112, 0.085),
    ]),
    strand([[0, 0.223, -0.193], [-0.024, -0.065, -0.284], [0.023, -0.262, -0.277],
      [-0.028, -0.366, -0.238]], 0.174, 0.076),
  ],
};

export function makeChibiHair(style, color) {
  if (!geometryByStyle.has(style)) {
    const parts = BUILD[style]();
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    geometry.userData.shared = true;
    geometryByStyle.set(style, geometry);
  }
  if (!materialByColor.has(color)) {
    const material = new THREE.MeshStandardMaterial({ color: HAIR_COLORS[color].hex, roughness: 0.84 });
    material.userData.shared = true;
    materialByColor.set(color, material);
  }
  const hair = new THREE.Mesh(geometryByStyle.get(style), materialByColor.get(color));
  hair.castShadow = true;
  if (style === 'ronin') {
    if (!roninTie) {
      const geometry = new THREE.SphereGeometry(0.05, 12, 8);
      const material = new THREE.MeshStandardMaterial({ color: 0x141519, roughness: 0.88 });
      geometry.userData.shared = material.userData.shared = true;
      roninTie = new THREE.Mesh(geometry, material);
      roninTie.position.set(0, 0.083, -0.332);
      roninTie.scale.set(1.03, 0.74, 0.83);
      roninTie.castShadow = true;
    }
    hair.add(roninTie.clone());
  }
  return hair;
}
