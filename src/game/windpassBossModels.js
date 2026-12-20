import * as THREE from 'three';
import { brightSilver, darkSilver, material, mesh, plate, silver, slab, stud, y } from './bossGear.js';

const blackIron = material(0x23252b, 0.58, 0.5);
const blackCloth = material(0x202127, 0.96);
const maskShadow = material(0x111217, 0.94);
const leather = material(0x382e2a, 0.88);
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

function cloak(cloth, edging, length, width, bias = 0) {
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
        -(0.19 + v * 0.25 + fold) * Math.cos(angle));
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
  const split = faces.length - columns * 6;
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

function breastplate(heavy) {
  const group = new THREE.Group();
  const panels = [
    [-0.217, 0.134], [-0.13, 0.185], [0.13, 0.185], [0.217, 0.134],
    [0.19, -0.067], [0, -0.145], [-0.19, -0.067],
  ];
  group.add(plate(panels, 0.068, 0.017, darkSilver, 0, y(0.66), 0.207),
    plate(panels.map(([x, h]) => [x * 0.89, h * 0.85]), 0.035, 0.014, blackIron, 0, y(0.67), 0.25));
  const ridge = plate([[0, 0.1], [0.02, 0], [0, -0.115], [-0.02, 0]], 0.014, 0.003,
    darkSilver, 0, y(0.69), 0.278);
  group.add(ridge);
  for (const side of [-1, 1]) {
    const pauldron = slab(heavy ? 0.21 : 0.148, 0.091, 0.28, 0.029, blackIron, side * 0.28, y(0.84), -0.024);
    pauldron.rotation.z = -side * 0.36;
    group.add(pauldron, stud(0.018, silver, side * 0.22, y(0.81), 0.248));
  }
  return group;
}

function hunter() {
  const body = new THREE.Group();
  const strap = slab(0.061, 0.38, 0.041, 0.009, leather, -0.053, y(0.64), 0.244);
  strap.rotation.z = -0.63;
  body.add(cloak(ashCloth, blackCloth, 0.47, 0.36, -0.065), hunterCollar(), strap, fastener(-0.19, 0.83),
    slab(0.13, 0.136, 0.101, 0.016, leather, -0.205, y(0.42), 0.19));
  for (const x of [-0.05, 0.012, 0.074]) {
    const caseTube = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.11, 8), darkSilver, x, y(0.49), 0.246);
    caseTube.rotation.z = -0.28;
    body.add(caseTube);
  }
  return { body };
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
      stud(0.017, brightSilver, side * 0.224, 0.011, 0.322));
  }
  mask.add(plate([[0, 0.318], [0.049, 0.197], [0.04, 0.003], [0.062, -0.084],
    [0, -0.241], [-0.062, -0.084], [-0.04, 0.003], [-0.049, 0.197]],
  0.038, 0.006, brightSilver, 0, 0, 0.335),
  plate([[0, 0.249], [0.026, 0.214], [0, 0.157], [-0.026, 0.214]], 0.016, 0.003, burntHem, 0, 0, 0.364));
  return mask;
}

function leon() {
  const body = new THREE.Group();
  const collar = mesh(new THREE.CylinderGeometry(0.251, 0.289, 0.167, 16, 1, true, Math.PI * 0.29, Math.PI * 1.42),
    emberCloth, 0, y(0.936), 0);
  body.add(cloak(emberCloth, burntHem, 0.58, 0.42, -0.13), collar, breastplate(true), fastener(-0.19, 0.855));
  return { head: leonMask(), body };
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
      stud(0.013, brightSilver, side * 0.204, 0.107, 0.303));
  }
  mask.add(plate([[0, 0.19], [0.045, 0.014], [0, -0.19], [-0.045, 0.014]], 0.038, 0.004, brightSilver, 0, 0, 0.312));
  const cowl = mesh(new THREE.SphereGeometry(0.315, 18, 12), blackCloth, 0, 0.016, -0.035);
  head.add(cowl, mask);
  body.add(cloak(emberCloth, burntHem, 0.75, 0.4), breastplate(false), fastener(-0.18, 0.84), fastener(0.18, 0.84));
  for (const side of [-1, 1]) {
    const drape = mesh(new THREE.SphereGeometry(0.15, 14, 8), emberCloth, side * 0.254, y(0.849), -0.018);
    drape.scale.set(0.73, 0.57, 1.34);
    body.add(drape);
  }
  return { head, body };
}

const outfits = { hunter, leon, flameteam: squadMember };

// ---------- 給一般小人穿戴（焚風、杭特的掉落裝備） ----------
let wearParts;
const wearable = () => (wearParts ??= {
  hunterCoat: hunter().body, leonCloak: leon().body, leonMask: leonMask(), flameMask: squadMember().head,
});
/** 胸甲外觀（格式同 chibi.js 的 BODY_LOOKS）：大衣、披風本身有扣帶與胸甲，不加陣營腰帶 */
export const WINDPASS_BODY_LOOKS = {
  hunterCoat: { glove: 'leather', waist: null, build: () => [wearable().hunterCoat.clone()] },
  leonCloak: { glove: 'leather', waist: null, build: () => [wearable().leonCloak.clone()] },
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
  for (const part of gear) part.visible = false;
  if (id === 'flameteam') hairMesh.visible = false;
  if (outfit.head) {
    for (const part of faceParts) part.visible = false;
    head.add(outfit.head.clone());
  }
  const body = outfit.body.clone();
  inner.add(body);
  // 死亡掉落換裝時要拆掉的原始外觀（raid.onEnemyKilled）
  char.userData.bossArmorParts = [body];
  if (outfit.head) char.userData.bossArmorParts.push(head.children[head.children.length - 1]);
}
