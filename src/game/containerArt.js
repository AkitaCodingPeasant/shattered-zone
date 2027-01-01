import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONTAINERS } from '../data/containers.js';

/**
 * 戰局箱子的外觀（遊戲與地圖預覽共用）。每種箱子合併成本體與蓋子兩個幾何，顏色寫在頂點上、共用材質。
 * 原點在佔地中心的地面，正面朝 +z。蓋子的部分在搜完後會變灰，遠遠就看得出搜過了。
 */
const HALF = Math.PI / 2;
const WOOD = 0x7a5637, WOOD_LIGHT = 0xa37a50, WOOD_DARK = 0x553a26, IRON = 0x353640, BRASS = 0xb98d46;
const STONE = 0x9a9c98, STONE_DARK = 0x63665f;
const LINEN = 0xb09a72, LINEN_DARK = 0x8d7852, ROPE = 0x6b5434;

const box = (w, h, d, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => [new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz];
const cyl = (r0, r1, h, color, x = 0, y = 0, z = 0, rx = 0, rz = 0, seg = 12) => [new THREE.CylinderGeometry(r1, r0, h, seg), color, x, y, z, rx, 0, rz];
const ball = (r, sy, color, x, y, z) => [new THREE.SphereGeometry(r, 10, 7).scale(1, sy, 1), color, x, y, z];

/** 原本的方箱：箱身、兩條束帶、鎖片；蓋子是一片板子 */
const chest = ([w, h, d], color, lid, trim) => ({
  body: [box(w, h, d, color, 0, h / 2), box(w * 0.19, h * 0.26, 0.09, trim, 0, h * 0.82, d / 2),
    ...[-1, 1].map((s) => box(0.12, 0.13, d * 1.04, trim, s * w * 0.31, h))],
  lid: [box(w * 1.02, 0.08, d * 1.02, lid, 0, h)],
});

/** 一只木桶（底半徑 r），桶身中段略鼓 */
const keg = (r, h, x, z) => ({
  body: [cyl(r * 0.86, r, h / 2, WOOD, x, h / 4, z), cyl(r, r * 0.86, h / 2, WOOD, x, h * 0.75, z),
    ...[0.2, 0.8].map((k) => cyl(r * 0.98, r * 0.98, 0.07, IRON, x, h * k, z))],
  lid: [cyl(r * 0.78, r * 0.78, 0.05, WOOD_LIGHT, x, h, z)],
});
const join = (...parts) => ({ body: parts.flatMap((p) => p.body), lid: parts.flatMap((p) => p.lid) });

/** 一只束口的麻布袋，k 是大小 */
const bag = (x, y, z, k) => ({
  body: [ball(0.44 * k, 0.72, LINEN, x, y + 0.27 * k, z), cyl(0.15 * k, 0.09 * k, 0.16 * k, LINEN_DARK, x, y + 0.62 * k, z), cyl(0.1 * k, 0.1 * k, 0.05, ROPE, x, y + 0.6 * k, z)],
  lid: [cyl(0.09 * k, 0.17 * k, 0.1 * k, LINEN_DARK, x, y + 0.72 * k, z)],
});

const BUILD = {
  crate: (s) => chest(s, WOOD, WOOD_LIGHT, IRON),
  medical: (s) => {
    const m = chest(s, 0x676f69, 0xc7ba9d, 0x53635e);
    m.body.push(box(0.36, 0.11, 0.04, 0xb23229, 0, s[1] * 0.42, s[2] / 2 + 0.01), box(0.11, 0.36, 0.04, 0xb23229, 0, s[1] * 0.42, s[2] / 2 + 0.01));
    return m;
  },
  weapon: (s) => chest(s, 0x3f4a39, 0x788261, IRON),
  // 保險箱：正面一扇厚門、圓盤把手
  safe: ([w, h, d]) => ({
    body: [box(w, h, d, 0x383c48, 0, h / 2), box(w * 0.78, h * 0.74, 0.07, 0x4c515f, 0, h * 0.5, d / 2), cyl(0.15, 0.15, 0.08, 0x9b7545, 0.08, h * 0.52, d / 2 + 0.07, HALF),
      ...[0.3, 0.7].map((k) => box(0.09, 0.14, 0.1, 0x9b7545, -w * 0.39, h * k, d / 2 + 0.02))],
    lid: [box(w * 1.03, 0.08, d * 1.03, 0x9b7545, 0, h)],
  }),
  barrel: ([, h]) => join(keg(0.42, h, -0.43, 0), keg(0.38, h * 0.84, 0.42, 0.04)),
  // 麻布袋堆：兩袋並排、一袋疊在上面，束口用麻繩綁起來
  sack: () => join(bag(-0.4, 0, 0.02, 1), bag(0.4, 0, 0.05, 0.94), bag(0.02, 0.36, -0.1, 0.8)),
  // 櫥櫃：上層開放，擺著碗罐；下層兩扇門
  cupboard: ([w, h, d]) => ({
    body: [box(w, h * 0.5, d, WOOD, 0, h * 0.25), box(w, h * 0.5, 0.08, WOOD_DARK, 0, h * 0.75, -d / 2 + 0.04),
      ...[-1, 1].flatMap((s) => [box(0.08, h * 0.5, d * 0.8, WOOD, s * (w / 2 - 0.04), h * 0.75, -d * 0.1),
        box(w * 0.42, h * 0.36, 0.05, WOOD_LIGHT, s * w * 0.23, h * 0.25, d / 2), box(0.06, 0.06, 0.06, BRASS, s * 0.09, h * 0.27, d / 2 + 0.05)]),
      cyl(0.13, 0.11, 0.24, 0x8c6a4e, -0.5, h * 0.5 + 0.12, 0), cyl(0.1, 0.13, 0.2, 0x5b7480, -0.12, h * 0.5 + 0.1, 0.03), cyl(0.15, 0.17, 0.12, 0xb9ad94, 0.4, h * 0.5 + 0.06, 0)],
    lid: [box(w * 1.05, 0.08, d * 0.95, WOOD_LIGHT, 0, h, -d * 0.05)],
  }),
  // 衣櫃：兩扇高門，頂上有飾板
  wardrobe: ([w, h, d]) => ({
    body: [box(w, h, d, 0x5d3b2c, 0, h / 2), box(w * 1.04, 0.12, d * 1.04, WOOD_DARK, 0, 0.06),
      ...[-1, 1].flatMap((s) => [box(w * 0.43, h * 0.76, 0.06, 0x84583e, s * w * 0.235, h * 0.52, d / 2), box(0.05, 0.2, 0.07, BRASS, s * 0.08, h * 0.54, d / 2 + 0.05)])],
    lid: [box(w * 1.08, 0.1, d * 1.1, 0x9a6a48, 0, h)],
  }),
  // 書桌：桌面、兩側抽屜，桌上有紙和墨水瓶
  bureau: ([w, h, d]) => ({
    body: [...[-1, 1].flatMap((s) => [box(w * 0.3, h * 0.9, d * 0.9, WOOD_DARK, s * w * 0.32, h * 0.45),
      ...[0.24, 0.52, 0.8].flatMap((k) => [box(w * 0.25, h * 0.23, 0.05, WOOD, s * w * 0.32, h * 0.9 * k, d * 0.45), box(0.1, 0.05, 0.05, BRASS, s * w * 0.32, h * 0.9 * k, d * 0.45 + 0.04)])]),
      box(w * 0.4, h * 0.7, 0.06, WOOD_DARK, 0, h * 0.5, -d * 0.38),
      box(0.42, 0.02, 0.3, 0xe3d6b0, -0.1, h + 0.05, 0.05, 0, 0.2), box(0.3, 0.07, 0.22, 0x7a3530, 0.52, h + 0.07, -0.05, 0, -0.25), cyl(0.06, 0.05, 0.12, 0x20242c, -0.56, h + 0.1, -0.1)],
    lid: [box(w, 0.08, d, WOOD_LIGHT, 0, h)],
  }),
  // 工具箱：敞口長箱、橫桿提把，露出槌子與鋸柄
  toolbox: ([w, h, d]) => ({
    body: [box(w, h * 0.62, d, 0x6b4630, 0, h * 0.31), ...[-1, 1].map((s) => box(0.09, h * 1.05, d * 0.5, WOOD_DARK, s * (w / 2 - 0.05), h * 0.53)),
      box(0.62, 0.06, 0.06, WOOD_LIGHT, -0.22, h * 0.68, 0.2, 0, 0.12), box(0.13, 0.14, 0.26, 0x7d858d, -0.52, h * 0.7, 0.24, 0, 0.12),
      box(0.5, 0.04, 0.16, 0xa9b0b6, 0.3, h * 0.66, -0.2, 0, -0.15), box(0.16, 0.08, 0.2, 0x8f3b2c, 0.58, h * 0.68, -0.24, 0, -0.15),
      ...[-1, 1].map((s) => box(0.1, h * 0.64, d * 1.04, IRON, s * w * 0.3, h * 0.31))],
    lid: [cyl(0.05, 0.05, w, WOOD_LIGHT, 0, h, 0, 0, HALF, 8), box(w * 0.9, 0.03, d * 0.86, 0x835a3c, 0, h * 0.62)],
  }),
  // 彈藥箱：扁長鐵皮箱，兩側提把，正面一排黃銅彈頭標記
  ammo: ([w, h, d]) => ({
    body: [box(w, h, d, 0x4b4a3a, 0, h / 2), ...[-1, 1].map((s) => box(0.08, 0.1, d * 0.5, IRON, s * (w / 2 + 0.04), h * 0.68)),
      ...[-0.24, -0.08, 0.08, 0.24].map((x) => box(0.07, 0.24, 0.05, BRASS, x, h * 0.46, d / 2 + 0.01)), ...[-1, 1].map((s) => box(0.1, h * 0.3, 0.07, IRON, s * w * 0.36, h * 0.86, d / 2))],
    lid: [box(w * 1.03, 0.1, d * 1.05, 0x8a8053, 0, h)],
  }),
  // 符文匣：深藍小匣、銀色包邊，正面一枚發亮的菱形
  runebox: ([w, h, d]) => ({
    body: [box(w, h * 0.72, d, 0x2f3b5c, 0, h * 0.36), ...[-1, 1].flatMap((x) => [-1, 1].map((z) => box(0.1, h * 0.78, 0.1, 0xaab4c4, x * (w / 2 - 0.03), h * 0.39, z * (d / 2 - 0.03)))),
      box(0.24, 0.24, 0.06, 0x8fe0ff, 0, h * 0.42, d / 2, 0, 0, Math.PI / 4)],
    lid: [box(w * 1.06, 0.1, d * 1.08, 0xaab4c4, 0, h * 0.77), box(w * 0.7, 0.14, d * 0.7, 0x44547f, 0, h * 0.88)],
  }),
};

function merge(parts) {
  const color = new THREE.Color(), place = new THREE.Object3D();
  const list = parts.map(([geo, hex, x, y, z, rx = 0, ry = 0, rz = 0]) => {
    place.position.set(x, y, z);
    place.rotation.set(rx, ry, rz);
    place.updateMatrix();
    geo.applyMatrix4(place.matrix);
    color.setHex(hex);
    const n = geo.attributes.position.count, rgb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(rgb, i * 3);
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    return geo;
  });
  const out = mergeGeometries(list);
  for (const geo of list) geo.dispose();
  out.userData.shared = true;
  return out;
}

const shapes = new Map(); // 種類 → { body, lid }，跨戰局共用
let mats = null;
const materials = () => (mats ||= Object.fromEntries([['normal', { color: 0xffffff, vertexColors: true }], ['searched', { color: 0x555555 }]].map(([key, opt]) => {
  const m = new THREE.MeshStandardMaterial({ ...opt, roughness: 0.78 });
  m.userData.shared = true;
  return [key, m];
})));

/** 屍體太多時代替屍體的遺物袋（raid.tidyBodies） */
export const makeRemainsMesh = () => makeShape('remains', () => bag(0, 0, 0, 0.8));

/** 玩家的墓碑（core/grave.js）：土堆前立一塊圓頂石碑，碑面刻一把劍 */
export const makeGraveMesh = () => makeShape('grave', () => ({
  body: [[new THREE.SphereGeometry(0.62, 12, 6, 0, Math.PI * 2, 0, HALF).scale(0.85, 0.3, 1.15), 0x5d4a36, 0, 0, 0.3],
    box(0.96, 0.16, 0.42, STONE_DARK, 0, 0.08, -0.42), box(0.76, 0.8, 0.2, STONE, 0, 0.56, -0.42),
    box(0.07, 0.5, 0.03, STONE_DARK, 0, 0.66, -0.31), box(0.3, 0.07, 0.03, STONE_DARK, 0, 0.78, -0.31)],
  lid: [cyl(0.38, 0.38, 0.2, STONE, 0, 0.96, -0.42, HALF, 0, 20)],
}));

export const makeContainerMesh = (kind) => makeShape(kind, () => BUILD[kind](CONTAINERS[kind].size));

function makeShape(kind, build) {
  if (!shapes.has(kind)) {
    const { body, lid } = build();
    shapes.set(kind, { body: merge(body), lid: merge(lid) });
  }
  const { body, lid } = shapes.get(kind);
  const g = new THREE.Group();
  const lidMesh = new THREE.Mesh(lid, materials().normal);
  g.add(new THREE.Mesh(body, materials().normal), lidMesh);
  for (const m of g.children) m.castShadow = m.receiveShadow = true;
  g.userData.lid = lidMesh;
  return g;
}

/** 搜完了：蓋子變灰 */
export function markSearched(mesh) {
  if (mesh.userData.lid) mesh.userData.lid.material = materials().searched;
}

/**
 * 箱子的面向。家具擺正，南邊貼牆就轉過去面向北；其他箱子隨意歪一點。
 * solid(x, y) 這一格能不能走；rnd 0～1 的亂數
 */
export function containerYaw({ kind, x, y }, solid, rnd) {
  if (!CONTAINERS[kind].furniture) return (rnd - 0.5) * 0.6;
  const wall = (cy) => solid(x, cy) && solid(x + 1, cy);
  return wall(y + 1) && !wall(y - 1) ? Math.PI : 0;
}
