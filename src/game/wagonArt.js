// 篷布馬車的外觀：木板車斗、帆布車篷、四個輻條輪。造型刻意簡單，跟其他道具一致。
// 整台合併成一個幾何、共用一張貼圖，全地圖的馬車只用一個 InstancedMesh。
// 佔地在 data/footprints.js（2×2 格），模型以範圍中心為原點，+z 是車尾。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SIZE = 128;
// 貼圖分區（像素：x, y, 寬, 高）
const AREA = {
  planks: [0, 0, 64, 64],  // 車斗：三片橫向木板
  beam: [64, 0, 32, 32],   // 深色木料：車架、車輪
  hole: [96, 0, 32, 32],   // 車篷開口
  cloth: [0, 64, 128, 64], // 車篷：左右＝車頭到車尾
};
const BAYS = 3; // 車篷分幾段（段與段之間是篷架）

function wagonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d');
  const fill = (color, x, y, w, h) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  ['#8d6446', '#7f583c', '#956b4b'].forEach((color, r) => {
    fill(color, 0, r * 21.4, 64, 21.4);
    fill('#4c3324', 0, (r + 1) * 21.4 - 2, 64, 2);
  });
  fill('#5f412e', 64, 0, 32, 32);
  fill('#33281f', 96, 0, 32, 32);
  fill('#cbb992', 0, 64, 128, 64);
  for (let k = 0; k <= BAYS; k++) fill('#ab9670', 2 + (k * 124) / BAYS - 3, 64, 6, 64); // 篷架
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** 把 0～1 的 UV 縮進貼圖分區（四邊留 2 像素避免滲色） */
function mapTo(geometry, name) {
  const [x, y, w, h] = AREA[name], uv = geometry.attributes.uv;
  for (let k = 0; k < uv.count; k++) {
    uv.setXY(k, (x + 2 + uv.getX(k) * (w - 4)) / SIZE, 1 - (y + 2 + (1 - uv.getY(k)) * (h - 4)) / SIZE);
  }
  return geometry;
}

const box = (name, [w, h, d], [x, y, z], pitch = 0) =>
  mapTo(new THREE.BoxGeometry(w, h, d).rotateX(pitch).translate(x, y, z), name);

function wheel(radius, x, z) {
  const parts = [new THREE.TorusGeometry(radius - 0.05, 0.05, 4, 12)];
  for (let k = 0; k < 3; k++) parts.push(new THREE.BoxGeometry(radius * 1.8, 0.06, 0.05).rotateZ((k * Math.PI) / 3));
  parts.push(new THREE.CylinderGeometry(0.08, 0.08, 0.16, 6).rotateX(Math.PI / 2));
  return parts.map((g) => mapTo(g.rotateY(Math.PI / 2).translate(x, radius, z), 'beam'));
}

/** 車篷：半圓拱，兩端用布封起來，中間留深色開口 */
function cover() {
  const arch = (radius, length) => new THREE.CylinderGeometry(radius, radius, length, 10, 1, false, -Math.PI / 2, Math.PI)
    .rotateX(-Math.PI / 2).scale(1, 1.35, 1).translate(0, 0.98, 0.14);
  const cloth = arch(0.6, 1.4), uv = cloth.attributes.uv;
  const sideCount = 22; // 弧面的頂點（11 × 2）；其餘是兩端封口
  for (let k = 0; k < uv.count; k++) {
    if (k < sideCount) uv.setXY(k, uv.getY(k), uv.getX(k));
    else uv.setXY(k, 0.17, 0.5); // 封口用素色布
  }
  return [mapTo(cloth, 'cloth'), mapTo(arch(0.4, 1.42), 'hole')];
}

function wagonGeometry() {
  const parts = [
    ...cover(),
    box('planks', [1.14, 0.42, 1.76], [0, 0.78, 0]),
    box('beam', [1.24, 0.07, 1.86], [0, 0.98, 0]),
    box('beam', [1.44, 0.1, 0.1], [0, 0.4, -0.5]),
    box('beam', [1.44, 0.1, 0.1], [0, 0.4, 0.5]),
    box('beam', [0.5, 0.2, 1.3], [0, 0.5, 0]),
  ];
  for (const s of [-1, 1]) {
    parts.push(box('beam', [0.08, 0.08, 0.62], [s * 0.26, 0.33, -1.02], -0.85)); // 車轅
    parts.push(...wheel(0.4, s * 0.74, -0.5), ...wheel(0.4, s * 0.74, 0.5));
  }
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** items：[{ x, y, z, yaw }]（公尺，y＝地面高度） */
export function addWagons(scene, items) {
  if (!items.length) return;
  const material = new THREE.MeshStandardMaterial({ map: wagonTexture(), roughness: 0.92, flatShading: true });
  const mesh = new THREE.InstancedMesh(wagonGeometry(), material, items.length);
  const matrix = new THREE.Matrix4();
  items.forEach(({ x, y, z, yaw }, k) => mesh.setMatrixAt(k, matrix.makeRotationY(yaw).setPosition(x, y, z)));
  mesh.name = 'wagons';
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
