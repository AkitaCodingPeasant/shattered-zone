import * as THREE from 'three';
import { material, mesh, plate, slab, y } from './bossGear.js';

const wool = material(0x77797d, 0.96);
const lapel = material(0x44464c, 0.95);
lapel.side = THREE.DoubleSide;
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

// 領口沿頸側斜向胸口，翻折的尖角朝肩外。
function coatLapel(side) {
  const points = [
    [0.093, 0.982, 0.174], [0.158, 1.008, 0.103], [0.248, 0.927, 0.183],
    [0.168, 0.918, 0.237], [0.239, 0.883, 0.202], [0.086, 0.751, 0.258],
    [0.108, 0.862, 0.256],
  ].map(([x, height, z]) => [side * x, y(height), z]);
  const shape = points.map(([x, height]) => new THREE.Vector2(x, height));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points.flat(), 3));
  geometry.setIndex(THREE.ShapeUtils.triangulateShape(shape, []).flat());
  geometry.computeVertexNormals();
  return mesh(geometry, lapel, 0, 0, 0);
}

function roninScabbard() {
  const lacquer = material(0x25272d, 0.48);
  const fitting = material(0x474b54, 0.44, 0.43);
  const sheath = new THREE.Group();
  sheath.name = '右腰刀鞘';
  sheath.position.set(0.37, y(0.487), 0.193);
  sheath.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.13, -0.31, -1).normalize());
  sheath.add(
    plate([[-0.066, 0], [-0.061, 0.35], [-0.048, 0.72], [-0.025, 1.02], [0.025, 1.235],
      [0.061, 1.256], [0.103, 1.23], [0.085, 1.02], [0.058, 0.72], [0.052, 0.35], [0.066, 0]],
    0.074, 0.013, lacquer, 0, 0, 0),
    slab(0.146, 0.065, 0.092, 0.009, fitting, 0, 0.018, 0),
    slab(0.102, 0.006, 0.049, 0.006, strap, 0, -0.025, 0),
    slab(0.133, 0.047, 0.095, 0.009, strap, -0.003, 0.191, 0),
    plate([[0.009, 1.169], [0.025, 1.237], [0.061, 1.258], [0.103, 1.234], [0.096, 1.171]],
      0.079, 0.01, fitting, 0, 0, 0),
  );
  return sheath;
}

let coat, cuff;

export function outfitRonin(character) {
  const { inner, armorGroup, hands } = character.userData;
  armorGroup.visible = false;
  if (!coat) {
    coat = new THREE.Group();
    coat.add(coatPanel(-1), coatPanel(1), coatLapel(-1), coatLapel(1), roninScabbard());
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
    const hanger = slab(0.182, 0.061, 0.053, 0.008, strap, 0.276, y(0.466), 0.193);
    hanger.rotation.set(0, 0.31, 0.085);
    coat.add(end, hanger);
    cuff = new THREE.Group();
    cuff.add(mesh(new THREE.CylinderGeometry(0.083, 0.105, 0.146, 12).rotateX(Math.PI / 2), wool, 0, 0, -0.104),
      mesh(new THREE.CylinderGeometry(0.087, 0.09, 0.031, 12).rotateX(Math.PI / 2), strap, 0, 0, -0.05));
  }
  inner.add(coat.clone());
  for (const hand of Object.values(hands)) hand.add(cuff.clone());
}
