import * as THREE from 'three';
import { material, mesh, plate, slab, y } from './bossGear.js';

const wool = material(0x77797d, 0.96);
const lapel = material(0x44464c, 0.95);
const strap = material(0x141519, 0.88);
const buckle = material(0x66686e, 0.54, 0.34);
const cloth = material(0x727478, 0.97);
cloth.side = THREE.DoubleSide;

// 左右衣片從肩線接到衣襬，前方敞開，背面在膝下留衩。
function coatPanel(side) {
  const seams = [
    [0.97, 0.194, 0.159, 0.84, 0],
    [0.866, 0.311, 0.235, 0.66, 0],
    [0.72, 0.307, 0.253, 0.49, 0],
    [0.49, 0.302, 0.248, 0.35, 0],
    [0.33, 0.334, 0.267, 0.39, 0],
    [0.19, 0.373, 0.295, 0.48, 0.12],
    [0.09, 0.402, 0.321, 0.57, 0.23],
  ];
  const positions = [], index = [];
  const segments = 16;
  for (const [row, [height, width, depth, front, split]] of seams.entries()) {
    for (let col = 0; col <= segments; col++) {
      const t = col / segments;
      const a = THREE.MathUtils.lerp(front, Math.PI - split, t);
      const fold = Math.sin(t * Math.PI * 7) * 0.026 * split / 0.23;
      positions.push(side * (width + fold) * Math.sin(a), y(height), (depth + fold) * Math.cos(a));
      if (row && col) {
        const i = row * (segments + 1) + col;
        const prev = i - segments - 1;
        if (side > 0) index.push(prev - 1, prev, i, prev - 1, i, i - 1);
        else index.push(prev, prev - 1, i, i, prev - 1, i - 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return mesh(geometry, cloth, 0, 0, 0);
}

let coat, cuff;

export function outfitRonin(character) {
  const { inner, armorGroup, hands } = character.userData;
  armorGroup.visible = false;
  if (!coat) {
    coat = new THREE.Group();
    coat.add(coatPanel(-1), coatPanel(1));
    for (const side of [-1, 1]) {
      const mirror = (points) => points.map(([x, h]) => [side * x, y(h)]);
      coat.add(
        plate(mirror([[0.175, 1.011], [0.102, 0.955], [0.071, 0.752], [0.211, 0.868], [0.234, 0.925]]),
          0.036, 0.009, lapel, 0, 0, 0.227),
        plate(mirror([[0.187, 0.987], [0.145, 0.95], [0.095, 0.809], [0.178, 0.877], [0.211, 0.93]]),
          0.012, 0.004, wool, 0, 0, 0.249),
      );
    }
    for (const [height, width, angle] of [[0.685, 0.43, -0.14], [0.578, 0.46, -0.08], [0.47, 0.48, 0.04]]) {
      const belt = new THREE.Group();
      belt.position.set(0, y(height), 0.238);
      belt.rotation.z = angle;
      belt.add(plate([[-width / 2, 0.022], [-width * 0.38, 0.024], [width * 0.38, 0.024], [width / 2, 0.018],
        [width / 2, -0.022], [-width / 2, -0.022]], 0.027, 0.005, strap, 0, 0, 0.014));
      const claspX = width * 0.23;
      belt.add(slab(0.073, 0.052, 0.012, 0.004, buckle, claspX, 0, 0.033),
        slab(0.054, 0.032, 0.012, 0.003, strap, claspX, 0, 0.04));
      coat.add(belt);
    }
    const end = slab(0.054, 0.205, 0.023, 0.004, strap, -0.143, y(0.365), 0.244);
    end.rotation.z = -0.14;
    coat.add(end);
    cuff = new THREE.Group();
    cuff.add(mesh(new THREE.CylinderGeometry(0.083, 0.105, 0.146, 12).rotateX(Math.PI / 2), wool, 0, 0, -0.104),
      mesh(new THREE.CylinderGeometry(0.087, 0.09, 0.031, 12).rotateX(Math.PI / 2), strap, 0, 0, -0.05));
  }
  inner.add(coat.clone());
  for (const hand of Object.values(hands)) hand.add(cuff.clone());
}
