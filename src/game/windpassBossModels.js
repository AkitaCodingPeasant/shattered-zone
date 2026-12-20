import * as THREE from 'three';
import { brightSilver, darkSilver, material, mesh, plate, silver, slab, stud, y } from './bossGear.js';

const blackIron = material(0x23252b, 0.58, 0.5);
const blackCloth = material(0x202127, 0.96);
const maskShadow = material(0x111217, 0.94);
const leather = material(0x382e2a, 0.88);
const ashCloth = new THREE.MeshStandardMaterial({ color: 0x5b5045, roughness: 1, side: THREE.DoubleSide });
const emberCloth = new THREE.MeshStandardMaterial({ color: 0x872a23, roughness: 1, side: THREE.DoubleSide });
const burntHem = new THREE.MeshStandardMaterial({ color: 0x3d1d1d, roughness: 1, side: THREE.DoubleSide });

// 兜帽在眼睛前方留開口，帽頂和後腦仍有完整布面。
function hood(mat, tall = false) {
  const rows = [
    [-0.27, 0.24, 0.65], [-0.13, 0.331, 0.96], [0.06, 0.351, 0.99],
    [0.19, 0.328, 0.7], [0.27, 0.255, 0], [tall ? 0.375 : 0.345, 0.08, 0], [tall ? 0.39 : 0.352, 0, 0],
  ];
  const vertices = [], faces = [];
  const segments = 24;
  rows.forEach(([height, radius, opening], row) => {
    for (let i = 0; i <= segments; i++) {
      const angle = opening + (Math.PI * 2 - opening * 2) * i / segments;
      vertices.push(radius * Math.sin(angle), height, radius * Math.cos(angle) - Math.max(0, height - 0.17) * 0.4);
      if (!row || !i) continue;
      const b = row * (segments + 1) + i;
      const a = b - segments - 1;
      faces.push(a - 1, a, b, a - 1, b, b - 1);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return mesh(geometry, mat, 0, 0, 0);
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
  const head = new THREE.Group(), body = new THREE.Group();
  const faceWrap = plate([[-0.24, 0.025], [-0.13, 0.08], [0.13, 0.08], [0.24, 0.025],
    [0.15, -0.099], [0, -0.145], [-0.15, -0.099]], 0.073, 0.017, leather, 0, -0.135, 0.247);
  head.add(hood(ashCloth, true), faceWrap);
  const strap = slab(0.061, 0.38, 0.041, 0.009, leather, -0.053, y(0.64), 0.244);
  strap.rotation.z = -0.63;
  body.add(cloak(ashCloth, blackCloth, 0.47, 0.36, -0.065), strap, fastener(-0.19, 0.83),
    slab(0.13, 0.136, 0.101, 0.016, leather, -0.205, y(0.42), 0.19));
  const scarfTail = plate([[-0.036, 0.09], [0.038, 0.086], [0.025, -0.145], [-0.02, -0.112]],
    0.011, 0.004, ashCloth, -0.23, y(0.8), -0.247);
  scarfTail.rotation.set(0.28, -0.18, -0.53);
  body.add(scarfTail);
  for (const x of [-0.05, 0.012, 0.074]) {
    const caseTube = mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.11, 8), darkSilver, x, y(0.49), 0.246);
    caseTube.rotation.z = -0.28;
    body.add(caseTube);
  }
  return { head, body };
}

function leon() {
  const head = new THREE.Group(), body = new THREE.Group();
  const collar = mesh(new THREE.CylinderGeometry(0.251, 0.289, 0.167, 16, 1, true, Math.PI * 0.29, Math.PI * 1.42),
    emberCloth, 0, y(0.936), 0);
  const brow = plate([[-0.25, 0.035], [-0.17, 0.075], [0, 0.092], [0.17, 0.075], [0.25, 0.035],
    [0.15, 0.015], [0, -0.035], [-0.15, 0.015]], 0.045, 0.008, blackIron, 0, 0.156, 0.224);
  head.add(brow, stud(0.036, silver, 0, 0.176, 0.262));
  body.add(cloak(emberCloth, burntHem, 0.58, 0.42, -0.13), collar, breastplate(true), fastener(-0.19, 0.855));
  return { head, body };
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
const cachedOutfits = new Map();

export function outfitWindpassBoss(char, id) {
  if (!cachedOutfits.has(id)) cachedOutfits.set(id, outfits[id]());
  const outfit = cachedOutfits.get(id);
  const { head, inner, gear, hairMesh, faceParts } = char.userData;
  for (const part of gear) part.visible = false;
  if (id !== 'leon') hairMesh.visible = false;
  if (id === 'flameteam') for (const part of faceParts) part.visible = false;
  head.add(outfit.head.clone());
  inner.add(outfit.body.clone());
}
