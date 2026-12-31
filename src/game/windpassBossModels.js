import * as THREE from 'three';
import {
  brightSilver, cord, cylinder, darkSilver, dome, fuse, material, mesh, onBody, onRibbon, plate, ribbon, silver, slab, stud, wrap, y,
} from './bossGear.js';

const blackIron = material(0x23252b, 0.58, 0.5);
const blackCloth = material(0x202127, 0.96);
const maskShadow = material(0x111217, 0.94);
const leather = material(0x382e2a, 0.88);
const coatCloth = new THREE.MeshStandardMaterial({ color: 0x4a4238, roughness: 1, side: THREE.DoubleSide });
const buckskin = material(0x7d5f3f, 0.92);
const fur = material(0x9a8c78, 1);
const antler = material(0xd8cba8, 0.7);
const moss = [material(0x5d6641, 1), material(0x77704a, 1), material(0x6f6455, 1)];
const ember = material(0xff8a3c, 0.5);
ember.emissive.setHex(0xe0480e);
ember.emissiveIntensity = 0.9;
const TAU = Math.PI * 2;
const ashCloth = new THREE.MeshStandardMaterial({ color: 0x5b5045, roughness: 1, side: THREE.DoubleSide });
const emberCloth = new THREE.MeshStandardMaterial({ color: 0x872a23, roughness: 1, side: THREE.DoubleSide });
const burntHem = new THREE.MeshStandardMaterial({ color: 0x3d1d1d, roughness: 1, side: THREE.DoubleSide });

// 高領從肩頭立起，後領護到耳下，前襟斜開到下巴下方。
function hunterCollar() {
  const group = new THREE.Group();
  const vertices = [], faces = [];
  const edge = [];
  const segments = 24;
  for (let row = 0; row <= 2; row++) {
    const rise = row / 2;
    const opening = 0.46 + rise * 0.48;
    for (let i = 0; i <= segments; i++) {
      const angle = opening + (Math.PI * 2 - opening * 2) * i / segments;
      const radius = 0.252 + rise * 0.055 + Math.sin(rise * Math.PI) * 0.016;
      const height = y(0.835 + rise * (1.04 - Math.cos(angle) * 0.128 - 0.835));
      const point = [radius * Math.sin(angle), height, radius * Math.cos(angle) - 0.012];
      vertices.push(...point);
      if (row === 2) edge.push(new THREE.Vector3(...point));
      if (!row || !i) continue;
      const b = row * (segments + 1) + i;
      const a = b - segments - 1;
      faces.push(a - 1, a, b, a - 1, b, b - 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  group.add(mesh(geometry, ashCloth, 0, 0, 0),
    mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge), segments, 0.012, 6, false), leather, 0, 0, 0));
  return group;
}

/** 背後的披風；glow 是下襬滾邊上緣的發光細線 */
function cloak(cloth, edging, length, width, bias = 0, glow = null) {
  const positions = [], faces = [];
  const columns = 20, rows = 12;
  for (let j = 0; j <= rows; j++) {
    const v = j / rows;
    for (let i = 0; i <= columns; i++) {
      const u = i / columns;
      const angle = (u - 0.5) * (2.5 - v * 0.5);
      const fold = Math.cos(u * 7 * Math.PI) * (0.013 + v * 0.03);
      positions.push(Math.sin(angle) * (width + v * 0.12) + bias * (0.5 + v),
        y(0.95 - v * (length + 0.035 * Math.cos(u * 9 * Math.PI)) - 0.09 * Math.abs(u * 2 - 1)),
        -(0.325 + v * 0.125 + fold) * Math.cos(angle));
      if (!j || !i) continue;
      const b = j * (columns + 1) + i;
      const a = b - columns - 1;
      faces.push(a - 1, a, b, a - 1, b, b - 1);
    }
  }
  const surface = new THREE.BufferGeometry();
  surface.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  surface.setIndex(faces);
  surface.computeVertexNormals();
  const cape = new THREE.Group();
  const split = faces.length - columns * 6 * 2;
  if (glow) {
    const start = (rows - 2) * (columns + 1);
    cape.add(cord(Array.from({ length: columns + 1 }, (_, i) => {
      const k = (start + i) * 3;
      return [positions[k], positions[k + 1], positions[k + 2] - 0.004];
    }), 0.0075, glow, 40));
  }
  [[cloth, faces.slice(0, split)], [edging, faces.slice(split)]].forEach(([mat, indices]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', surface.getAttribute('position'));
    geometry.setAttribute('normal', surface.getAttribute('normal'));
    geometry.setIndex(indices);
    cape.add(mesh(geometry, mat, 0, 0, 0));
  });
  return cape;
}

function fastener(x, height) {
  const pin = slab(0.061, 0.061, 0.026, 0.008, silver, x, y(height), 0.254);
  pin.rotation.z = Math.PI / 4;
  return pin;
}

/** 焚風小隊的黑鐵甲：銀邊胸甲、裙甲與前襟；heavy 是里昂的，肩上多出翼片 */
function breastplate(heavy) {
  const group = new THREE.Group();
  group.add(wrap([[0.3, 0.41], [0.312, 0.52], [0.314, 0.66], [0.292, 0.79], [0.225, 0.89], [0.18, 0.94]], 0, TAU, blackIron, 24));
  const panels = [
    [-0.217, 0.134], [-0.13, 0.185], [0.13, 0.185], [0.217, 0.134],
    [0.19, -0.067], [0, -0.145], [-0.19, -0.067],
  ];
  const grow = (k, kh) => panels.map(([x, h]) => [x * k, h * kh]);
  group.add(plate(panels, 0.068, 0.017, heavy ? silver : darkSilver, 0, y(0.67), 0.237),
    plate(grow(0.89, 0.85), 0.035, 0.014, blackIron, 0, y(0.68), 0.28));
  const ridge = plate([[0, 0.13], [0.026, 0.02], [0, -0.115], [-0.026, 0.02]], 0.014, 0.004, heavy ? brightSilver : darkSilver, 0, y(0.69), 0.312);
  group.add(ridge);
  // 胸前往兩側的斜紋
  for (const s of [-1, 1]) {
    group.add(plate([[0.045, 0.02], [0.155, 0.1], [0.165, 0.072], [0.045, -0.03]].map(([x, h]) => [x * s, h]), 0.01, 0.003, heavy ? silver : darkSilver, 0, y(0.69), 0.31));
    if (heavy) group.add(plate([[0.04, -0.045], [0.14, 0.03], [0.135, 0.004], [0.035, -0.07]].map(([x, h]) => [x * s, h]), 0.008, 0.002, ember, 0, y(0.69), 0.31));
  }
  // 裙甲、腰帶、前襟
  for (const [h, r] of heavy ? [[0.37, 0.335], [0.3, 0.358], [0.23, 0.38]] : [[0.36, 0.335], [0.28, 0.36]]) {
    group.add(wrap([[r + 0.004, h - 0.045], [r - 0.024, h + 0.045]], Math.PI, TAU - 0.62, blackIron, 20),
      wrap([[r + 0.008, h - 0.05], [r + 0.006, h - 0.034]], Math.PI, TAU - 0.62, darkSilver, 20));
  }
  group.add(wrap([[0.312, 0.4], [0.32, 0.43], [0.31, 0.462]], 0, TAU, leather, 24),
    wrap([[0.375, heavy ? 0.12 : 0.17], [0.35, 0.28], [0.326, 0.41]], 0, 0.56, emberCloth), wrap([[0.379, heavy ? 0.112 : 0.162], [0.372, heavy ? 0.155 : 0.2]], 0, 0.57, burntHem));
  const buckle = slab(0.062, 0.062, 0.02, 0.008, silver, 0, y(0.431), 0.316);
  buckle.rotation.z = Math.PI / 4;
  group.add(buckle);
  for (const side of [-1, 1]) {
    const at = onBody(side * 0.8, 0.31, 0.8);
    group.add(stud(0.018, silver, at.x, at.y, at.z), dome(heavy ? 0.15 : 0.13, blackIron, side * 0.375, 0.735, -0.01, 0.6, darkSilver),
      dome(heavy ? 0.178 : 0.155, blackIron, side * 0.315, 0.82, -0.01, 0.42, heavy ? silver : darkSilver));
    if (!heavy) continue;
    // 三片往外上揚的翼
    [[-0.115, 0.82, darkSilver], [0, 1, silver], [0.1, 0.72, darkSilver]].forEach(([z, k, mat]) => {
      const wing = plate([[0.02, -0.02], [0.12, 0.012], [0.225, 0.09], [0.275, 0.2], [0.17, 0.118], [0.06, 0.078]].map(([x, h]) => [x * k * side, h * k]),
        0.022, 0.006, mat, side * 0.26, y(0.93), z - 0.01);
      group.add(wing);
    });
  }
  return group;
}

/** 杭特：長外套、毛領、斜背彈帶，披風上縫滿偽裝布條 */
function hunter() {
  const body = new THREE.Group();
  const gap = 0.52;
  const coat = [[0.392, 0.115], [0.36, 0.27], [0.314, 0.43], [0.318, 0.6], [0.3, 0.76], [0.235, 0.88]];
  body.add(wrap(coat, Math.PI, TAU - gap, coatCloth, 24), wrap([[0.396, 0.108], [0.386, 0.155]], Math.PI, TAU - gap, leather, 24),
    // 外套裡的皮背心
    wrap([[0.302, 0.3], [0.31, 0.45], [0.311, 0.6], [0.293, 0.76], [0.232, 0.88], [0.18, 0.94]], 0, TAU, buckskin, 24),
    ...[-gap / 2, gap / 2].map((a) => cord(coat.map(([r, h]) => onBody(a, r + 0.002, h)), 0.013, leather)),
    ...[0.52, 0.62, 0.72].map((h) => { const at = onBody(0, 0.31, h); return stud(0.016, antler, at.x, at.y, at.z); }),
    wrap([[0.32, 0.395], [0.33, 0.428], [0.323, 0.462]], 0, TAU, leather, 24), slab(0.07, 0.06, 0.02, 0.006, silver, 0, y(0.429), 0.325));
  // 斜背彈帶
  const strap = [0.342, 0.625, 0.17], spots = [-0.46, -0.26, -0.06, 0.14, 0.34, 0.54];
  body.add(ribbon(...strap, 0.032, buckskin),
    ...onRibbon(...strap, spots, () => new THREE.CylinderGeometry(0.0165, 0.0165, 0.082, 8), darkSilver),
    ...onRibbon(...strap, spots, () => new THREE.SphereGeometry(0.0165, 8, 5).translate(0, 0.042, 0), antler));
  body.add(cloak(ashCloth, blackCloth, 0.47, 0.36, -0.065), hunterCollar());
  // 偽裝布條：一排排錯開，縫在披風與肩上
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 8; i++) {
      const u = (i + (row % 2 ? 0.5 : 0)) / 8 * 1.86 - 0.87, v = 0.06 + row * 0.2, a = u * (1.22 - v * 0.2);
      const len = 0.115 + ((i * 7 + row * 3) % 5) * 0.012;
      const strip = slab(0.05, len, 0.006, 0.003, moss[(i * 2 + row) % 3],
        Math.sin(a) * (0.375 + v * 0.13) - 0.065 * (0.5 + v), y(0.88 - v * 0.48 - 0.07 * u * u), -(0.36 + v * 0.13 + 0.012) * Math.cos(a) - 0.012);
      strip.rotation.set(0.42, a + Math.PI, ((i * 5 + row) % 7 - 3) * 0.05, 'YXZ');
      body.add(strip);
    }
  }
  // 肩上的毛皮：一圈厚毛領，外緣垂下短毛束
  const ruff = mesh(new THREE.TorusGeometry(0.262, 0.05, 7, 26, TAU - 1.3).rotateX(Math.PI / 2).rotateY(Math.PI * 1.5 + 0.65 + Math.PI), fur, 0, y(0.862), -0.012);
  ruff.scale.set(1.08, 0.85, 1);
  body.add(ruff);
  for (let i = 0; i < 24; i++) {
    const a = 0.72 + (TAU - 1.44) * i / 23, long = 0.085 + (i * 5 % 4) * 0.01;
    const tuft = mesh(new THREE.ConeGeometry(0.044, long, 5).rotateX(Math.PI - 0.5), fur, Math.sin(a) * 0.318, y(0.835), Math.cos(a) * 0.298 - 0.012);
    tuft.rotation.y = a;
    body.add(tuft);
  }
  // 左肩的鹿角別針
  const pin = new THREE.Group();
  pin.position.set(-0.185, y(0.8), 0.282);
  for (const s of [-1, 1]) {
    pin.add(cord([[0, -0.02, 0], [s * 0.045, 0.012, 0.012], [s * 0.058, 0.075, 0.008]], 0.0095, antler, 10),
      cord([[s * 0.047, 0.02, 0.012], [s * 0.086, 0.042, 0.016]], 0.0075, antler, 4));
  }
  pin.add(stud(0.02, silver, 0, -0.02, 0.008));
  body.add(pin);
  // 腰側：獵刀、瞄具筒與小包
  const knife = new THREE.Group();
  knife.position.set(0.345, y(0.36), 0.05);
  knife.rotation.z = 0.2;
  knife.add(slab(0.028, 0.2, 0.055, 0.008, leather, 0, -0.03, 0), slab(0.03, 0.03, 0.07, 0.005, silver, 0, 0.085, 0), cylinder(0.019, 0.09, antler, 0, 0.14, 0, 8));
  const tube = new THREE.Group();
  tube.position.set(-0.345, y(0.36), 0.02);
  tube.rotation.set(0.3, 0, -0.15);
  tube.add(cylinder(0.05, 0.2, buckskin, 0, 0, 0), cylinder(0.055, 0.03, silver, 0, 0.1, 0), cylinder(0.055, 0.03, leather, 0, -0.09, 0));
  body.add(knife, tube, slab(0.11, 0.105, 0.06, 0.014, leather, -0.21, y(0.375), 0.27), slab(0.114, 0.04, 0.064, 0.01, buckskin, -0.21, y(0.415), 0.272));
  return { body: fuse(body) };
}

function leonMask() {
  const mask = new THREE.Group();
  const backing = mesh(new THREE.SphereGeometry(0.296, 18, 12), blackCloth, 0, 0, -0.015);
  mask.add(backing, plate([
    [0, 0.286], [0.17, 0.272], [0.255, 0.195], [0.27, 0.031], [0.23, -0.16], [0.11, -0.263],
    [0, -0.302], [-0.11, -0.263], [-0.23, -0.16], [-0.27, 0.031], [-0.255, 0.195], [-0.17, 0.272],
  ], 0.07, 0.022, blackIron, 0, 0, 0.239));
  for (const side of [-1, 1]) {
    const half = (points, depth, bevel, mat, z) =>
      plate(points.map(([x, h]) => [x * side, h]), depth, bevel, mat, 0, 0, z);
    mask.add(
      half([[0.03, 0.148], [0.146, 0.226], [0.31, 0.325], [0.28, 0.181], [0.214, 0.119], [0.044, 0.068]],
        0.034, 0.006, silver, 0.312),
      half([[0.047, 0.066], [0.217, 0.107], [0.181, 0.048], [0.069, 0.017]],
        0.017, 0.003, maskShadow, 0.323),
      half([[0.04, -0.083], [0.195, 0.035], [0.239, 0.071], [0.238, -0.071],
        [0.159, -0.209], [0.043, -0.273], [0.072, -0.154]],
        0.038, 0.008, darkSilver, 0.291),
      half([[0.081, -0.172], [0.178, -0.072], [0.201, -0.062], [0.147, -0.173], [0.085, -0.21]],
        0.013, 0.004, brightSilver, 0.318),
      half([[0.075, 0.052], [0.185, 0.082], [0.172, 0.06], [0.086, 0.036]], 0.008, 0.002, ember, 0.342),
      stud(0.017, brightSilver, side * 0.224, 0.011, 0.322));
  }
  mask.add(plate([[0, 0.318], [0.049, 0.197], [0.04, 0.003], [0.062, -0.084],
    [0, -0.241], [-0.062, -0.084], [-0.04, 0.003], [-0.049, 0.197]],
  0.038, 0.006, brightSilver, 0, 0, 0.335),
  plate([[0, 0.249], [0.026, 0.214], [0, 0.157], [-0.026, 0.214]], 0.016, 0.003, ember, 0, 0, 0.364));
  return fuse(mask);
}

function leon() {
  const body = new THREE.Group();
  const collar = mesh(new THREE.CylinderGeometry(0.251, 0.289, 0.167, 16, 1, true, Math.PI * 0.29, Math.PI * 1.42),
    emberCloth, 0, y(0.936), 0);
  // 立領邊緣的銀線
  const rim = cord(Array.from({ length: 21 }, (_, i) => {
    const a = Math.PI * 0.29 + Math.PI * 1.42 * i / 20;
    return [Math.sin(a) * 0.251, y(1.02), Math.cos(a) * 0.251];
  }), 0.01, silver, 32);
  body.add(cloak(emberCloth, burntHem, 0.62, 0.42, -0.06, ember), collar, rim, breastplate(true), fastener(-0.19, 0.845), fastener(0.19, 0.845),
    cord([[-0.18, y(0.845), 0.275], [0, y(0.805), 0.325], [0.18, y(0.845), 0.275]], 0.009, silver));
  return { head: leonMask(), body: fuse(body) };
}

function squadMember() {
  const head = new THREE.Group(), body = new THREE.Group();
  const mask = new THREE.Group();
  mask.add(plate([[-0.245, 0.135], [-0.139, 0.241], [0.139, 0.241], [0.245, 0.135],
    [0.24, -0.115], [0.137, -0.222], [0, -0.285], [-0.137, -0.222], [-0.24, -0.115]],
  0.085, 0.024, darkSilver, 0, 0, 0.239));
  for (const side of [-1, 1]) {
    const half = (points, depth, bevel, mat, z) =>
      plate(points.map(([x, h]) => [x * side, h]), depth, bevel, mat, 0, 0, z);
    mask.add(
      half([[0, 0.23], [0.14, 0.205], [0.225, 0.12], [0.186, 0.067], [0, 0.094]], 0.026, 0.007, silver, 0.286),
      half([[0.039, 0.069], [0.193, 0.047], [0.175, 0.006], [0.064, 0.012]], 0.014, 0.004, maskShadow, 0.297),
      half([[0, 0.02], [0.213, -0.012], [0.206, -0.104], [0.103, -0.206], [0, -0.257]], 0.034, 0.009, silver, 0.278),
      half([[0.075, 0.046], [0.165, 0.036], [0.155, 0.022], [0.085, 0.026]], 0.006, 0.002, ember, 0.314),
      stud(0.013, brightSilver, side * 0.204, 0.107, 0.303));
  }
  mask.add(plate([[0, 0.19], [0.045, 0.014], [0, -0.19], [-0.045, 0.014]], 0.038, 0.004, brightSilver, 0, 0, 0.312));
  const cowl = mesh(new THREE.SphereGeometry(0.315, 18, 12), blackCloth, 0, 0.016, -0.035);
  head.add(cowl, mask);
  body.add(cloak(emberCloth, burntHem, 0.75, 0.4), breastplate(false), fastener(-0.18, 0.84), fastener(0.18, 0.84));
  // 肩頭露出的紅布與兜帽後緣
  for (const side of [-1, 1]) {
    const drape = mesh(new THREE.SphereGeometry(0.12, 14, 8), emberCloth, side * 0.225, y(0.9), -0.03);
    drape.scale.set(0.8, 0.5, 1.4);
    body.add(drape);
  }
  head.add(cord(Array.from({ length: 13 }, (_, i) => {
    const a = -1.5 + 3 * i / 12;
    return [Math.sin(a) * 0.322, Math.cos(a) * 0.322 + 0.016, 0.03];
  }), 0.016, emberCloth, 24));
  return { head: fuse(head), body: fuse(body) };
}

const outfits = { hunter, leon, flameteam: squadMember };

// ---------- 給一般小人穿戴（焚風、杭特的掉落裝備） ----------
let wearParts;
const wearable = () => (wearParts ??= {
  hunterCoat: hunter().body, leonCloak: leon().body, leonMask: leonMask(), flameMask: squadMember().head,
});
/** 胸甲外觀（格式同 chibi.js 的 BODY_LOOKS） */
export const WINDPASS_BODY_LOOKS = {
  hunterCoat: { glove: 'leather', build: () => [wearable().hunterCoat.clone()] },
  leonCloak: { glove: 'leather', build: () => [wearable().leonCloak.clone()] },
};
/**
 * 頭部外觀：headY 是頭的中心高度（面具的座標相對頭中心）。面具遮住整張臉（見 chibi.js 的 FACE_COVER）。
 */
export const WINDPASS_HEAD_LOOKS = {
  leonMask: (headY) => { const m = wearable().leonMask.clone(); m.position.y = headY; return [m]; },
  flameMask: (headY) => { const m = wearable().flameMask.clone(); m.position.y = headY; return [m]; },
};
const cachedOutfits = new Map();

export function outfitWindpassBoss(char, id) {
  if (!cachedOutfits.has(id)) cachedOutfits.set(id, outfits[id]());
  const outfit = cachedOutfits.get(id);
  const { head, inner, gear, hairMesh, faceParts } = char.userData;
  // 不用獵巫者的尖帽與披風；拿掉帽子標記，死後換裝才不會又冒出來
  for (const part of gear) { part.visible = false; delete part.userData.hat; }
  if (id === 'flameteam') hairMesh.visible = false;
  if (outfit.head) {
    for (const part of faceParts) part.visible = false;
    head.add(outfit.head.clone());
  }
  const body = outfit.body.clone();
  inner.add(body);
  // 死亡掉落換裝時要拆掉的原始外觀（raid.onEnemyKilled）
  char.userData.bossArmorParts = [body];
  char.userData.stuckArmor = [body]; // 沒掉披風、大衣時留在屍體上
  if (outfit.head) char.userData.bossArmorParts.push(head.children[head.children.length - 1]);
}
