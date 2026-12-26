import * as THREE from 'three';
import { cord, cylinder, dome, fuse, material, mesh, plate, slab, streamer, stud, wrap, y } from './bossGear.js';

const wool = material(0x77797d, 0.96);
const lapel = material(0x44464c, 0.95);
lapel.side = THREE.DoubleSide;
const strap = material(0x141519, 0.88);
const buckle = material(0x66686e, 0.54, 0.34);
const kimono = material(0x34383f, 0.95);
const ice = material(0x6f93ab, 0.95);
const pale = material(0xc9ccd0, 0.95);
const lacquer = material(0x3a3f49, 0.5, 0.1);
const lamellar = material(0x59616e, 0.5, 0.25);
const cloth = material(0x727478, 0.97);
cloth.side = THREE.DoubleSide;

// 左右衣片從肩線接到衣襬，前方敞開，背面在膝下留衩。每列：高度、寬、深、前緣角度、後衩。
const seams = [
  [0.97, 0.194, 0.159, 0.84, 0],
  [0.866, 0.311, 0.24, 0.66, 0],
  [0.72, 0.314, 0.268, 0.49, 0],
  [0.49, 0.316, 0.272, 0.35, 0],
  [0.33, 0.345, 0.285, 0.39, 0],
  [0.19, 0.383, 0.308, 0.48, 0.12],
  [0.09, 0.412, 0.333, 0.57, 0.23],
];
function coatPanel(side) {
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

/** 大衣的滾邊與下襬補片 */
function coatTrim(side) {
  const front = seams.map(([h, w, d, a]) => [side * w * Math.sin(a) * 1.01, y(h), d * Math.cos(a) * 1.01]);
  const [h, w, d, a0, split] = seams.at(-1), [h1, w1, d1] = seams.at(-2);
  const parts = [cord(front, 0.0105, lapel, 24),
    cord(Array.from({ length: 25 }, (_, i) => {
      const t = i / 24, a = THREE.MathUtils.lerp(a0, Math.PI - split, t), fold = Math.sin(t * Math.PI * 7) * 0.026;
      return [side * (w + fold) * Math.sin(a), y(h), (d + fold) * Math.cos(a)];
    }), 0.0115, lapel, 48)];
  // 縫補的深色布片
  for (const [a, k, tilt] of side > 0 ? [[1.25, 0.55, 0.12], [2.35, 0.2, -0.1]] : [[1.7, 0.35, -0.14]]) {
    const x = w1 + (w - w1) * k, z = d1 + (d - d1) * k;
    const patch = slab(0.09, 0.075, 0.006, 0.003, lapel, side * Math.sin(a) * (x + 0.018), y(h1 + (h - h1) * k + 0.02), Math.cos(a) * (z + 0.018));
    patch.rotation.set(-0.3, side * a, tilt, 'YXZ');
    parts.push(patch);
  }
  return parts;
}

/** 大衣裡的交領短衣、圍巾飄帶、左肩的漆甲與腰側短刀 */
function garments() {
  const g = new THREE.Group();
  g.add(wrap([[0.272, 0.25], [0.285, 0.42], [0.284, 0.66], [0.262, 0.8], [0.19, 0.93]], 0, Math.PI * 2, kimono, 24));
  // 交領：白色內襯壓在深色衣襟上
  for (const [s, z, mat, r] of [[1, 0.262, pale, 0.017], [-1, 0.272, pale, 0.017], [1, 0.25, lapel, 0.026], [-1, 0.262, lapel, 0.026]]) {
    const out = mat === pale ? 0 : 0.032;
    g.add(cord([[s * (0.115 + out), y(0.93), 0.12], [s * (0.085 + out), y(0.84), z - 0.02], [-s * (0.05 - out), y(0.7), z + 0.012]], r, mat, 12));
  }
  // 圍巾：前面打結，兩條長尾從左肩往後飄
  const scarf = mesh(new THREE.TorusGeometry(0.2, 0.05, 8, 22).rotateX(Math.PI / 2), ice, 0, y(0.945), -0.005);
  scarf.scale.set(1.08, 0.9, 1);
  g.add(scarf, streamer([[-0.12, y(0.96), -0.2], [-0.2, y(0.86), -0.34], [-0.24, y(0.68), -0.42], [-0.3, y(0.46), -0.52]], 0.085, 0.13, ice),
    streamer([[-0.07, y(0.95), -0.21], [-0.1, y(0.82), -0.35], [-0.13, y(0.66), -0.42], [-0.12, y(0.53), -0.49]], 0.07, 0.11, ice),
    streamer([[-0.296, y(0.478), -0.514], [-0.303, y(0.45), -0.524]], 0.135, 0.135, pale), streamer([[-0.12, y(0.552), -0.482], [-0.12, y(0.526), -0.494]], 0.115, 0.115, pale));
  // 左肩：漆甲片用淡藍繩子編起來
  g.add(dome(0.155, lacquer, -0.315, 0.83, -0.005, 0.42, lamellar));
  [[0.392, 0.765, 0.24], [0.42, 0.695, 0.26], [0.442, 0.625, 0.27]].forEach(([x, h, w], i) => {
    const lame = new THREE.Group();
    lame.position.set(-x, y(h), -0.005);
    lame.rotation.set(0, -Math.PI / 2, 0);
    lame.rotateX(-0.32);
    lame.add(slab(w, 0.066, 0.016, 0.009, i % 2 ? lacquer : lamellar, 0, 0, 0), slab(w * 0.92, 0.01, 0.006, 0.002, ice, 0, 0.014, 0.019));
    for (const k of [-0.36, -0.12, 0.12, 0.36]) lame.add(slab(0.012, 0.05, 0.006, 0.002, ice, k * w, -0.008, 0.02));
    g.add(lame);
  });
  // 左腰短刀與小布袋
  const short = new THREE.Group();
  short.position.set(-0.345, y(0.47), 0.03);
  short.rotation.set(0.95, 0, 0.12);
  short.add(slab(0.036, 0.36, 0.058, 0.012, lacquer, 0, -0.1, 0), slab(0.09, 0.018, 0.09, 0.008, buckle, 0, 0.095, 0),
    slab(0.03, 0.15, 0.042, 0.01, ice, 0, 0.18, 0), slab(0.034, 0.02, 0.046, 0.006, buckle, 0, 0.262, 0));
  const purse = stud(0.052, ice, 0.262, y(0.4), 0.235);
  purse.scale.y = 1.15;
  g.add(short, purse, cylinder(0.02, 0.035, pale, 0.262, y(0.462), 0.235, 8));
  return g;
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
  const fitting = material(0x474b54, 0.44, 0.43);
  const sheath = new THREE.Group();
  sheath.name = '背上刀鞘';
  // 鞘口越過右肩，鞘身貼著背部，兩道束帶包住刀鞘並嵌入大衣。
  sheath.position.set(0.455, y(1.285), -0.304);
  sheath.rotation.z = 2.53;
  sheath.add(
    plate([[-0.066, 0], [-0.061, 0.35], [-0.048, 0.72], [-0.025, 1.02], [0.025, 1.235],
      [0.061, 1.256], [0.103, 1.23], [0.085, 1.02], [0.058, 0.72], [0.052, 0.35], [0.066, 0]],
    0.074, 0.013, lacquer, 0, 0, 0),
    slab(0.146, 0.065, 0.092, 0.009, fitting, 0, 0.018, 0),
    slab(0.102, 0.006, 0.049, 0.006, strap, 0, -0.025, 0),
    slab(0.14, 0.056, 0.176, 0.01, strap, 0, 0.62, 0.031),
    slab(0.13, 0.053, 0.164, 0.009, strap, 0.019, 0.9, 0.026),
    plate([[0.009, 1.169], [0.025, 1.237], [0.061, 1.258], [0.103, 1.234], [0.096, 1.171]],
      0.079, 0.01, fitting, 0, 0, 0),
    // 鞘口纏著淡藍色繩
    ...[0.1, 0.135, 0.17, 0.205].map((h) => slab(0.136, 0.017, 0.096, 0.006, ice, 0.002, h, 0)),
    slab(0.022, 0.15, 0.012, 0.004, ice, 0.05, 0.28, -0.052), slab(0.022, 0.12, 0.012, 0.004, ice, 0.02, 0.265, -0.054),
  );
  return sheath;
}

let coat, cuff, gaiter;

export function outfitRonin(character) {
  const { inner, armorGroup, hands, boots } = character.userData;
  armorGroup.visible = false;
  if (!coat) {
    coat = new THREE.Group();
    coat.add(coatPanel(-1), coatPanel(1), coatLapel(-1), coatLapel(1), ...coatTrim(-1), ...coatTrim(1), garments(), roninScabbard());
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
      mesh(new THREE.CylinderGeometry(0.087, 0.09, 0.031, 12).rotateX(Math.PI / 2), strap, 0, 0, -0.05), slab(0.075, 0.02, 0.1, 0.008, lamellar, 0, 0.1, -0.11));
    // 綁腿
    gaiter = new THREE.Group();
    gaiter.add(cylinder(0.08, 0.15, kimono, 0, 0.115, -0.02), ...[0.07, 0.115, 0.16].map((h) => cylinder(0.086, 0.018, pale, 0, h, -0.02)));
    coat = fuse(coat);
    cuff = fuse(cuff);
    gaiter = fuse(gaiter);
  }
  inner.add(coat.clone());
  for (const hand of Object.values(hands)) hand.add(cuff.clone());
  for (const boot of boots) boot.add(gaiter.clone());
}
