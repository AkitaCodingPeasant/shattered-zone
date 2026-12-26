import * as THREE from 'three';
import { brass, cord, cylinder, darkSilver, fuse, material, mesh, plate, slab, stud, tapered, wrap, y } from './bossGear.js';

/** 徵收官歐德：闊邊鐵盔、灰鬍、厚長衣與鐵胸甲，背著上鎖的稅箱，大盾上釘滿稅單，中央漆著名冊上的紅圈。 */
const TAU = Math.PI * 2;
const SIDES = [-1, 1];
const iron = material(0x4a515b, 0.52, 0.4);
const steel = material(0x8a929c, 0.46, 0.4);
const coat = material(0x59524c, 0.95);
const hem = material(0x8a2a34, 0.94);
const strap = material(0x3b2920, 0.9);
const wood = [material(0x5d4230, 0.92), material(0x694b35, 0.92), material(0x543b2b, 0.92)];
const paper = material(0xd9cba6, 0.98);
const ink = material(0x4b4236, 0.98);
const redPaint = material(0xa32a2a, 0.85);
const grey = material(0x9b978f, 0.95);
const gold = material(0xc79b4c, 0.48, 0.36);
coat.side = hem.side = THREE.DoubleSide;

function helmet() {
  const g = new THREE.Group();
  const lathe = (pts, mat) => mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 24), mat, 0, 0, 0);
  g.add(lathe([[0.325, 0.07], [0.33, 0.13], [0.3, 0.24], [0.21, 0.335], [0.07, 0.385], [0, 0.39]], iron),
    lathe([[0.325, 0.12], [0.4, 0.095], [0.5, 0.035], [0.508, 0.022], [0.49, 0.015], [0.39, 0.065], [0.31, 0.08]], steel),
    lathe([[0.334, 0.1], [0.345, 0.125], [0.337, 0.155]], strap));
  const ridge = plate([[-0.31, 0.2], [-0.21, 0.335], [0, 0.42], [0.21, 0.335], [0.31, 0.2], [0, 0.34]], 0.04, 0.008, steel, 0, 0, 0);
  ridge.rotation.y = Math.PI / 2;
  // 帽徽：紅圈
  const badge = mesh(new THREE.TorusGeometry(0.042, 0.012, 6, 18), redPaint, 0, 0.17, 0.335);
  badge.rotation.x = -0.25;
  g.add(ridge, badge);
  for (let i = 0; i < 10; i++) g.add(stud(0.014, brass, Math.sin(i * TAU / 10) * 0.43, 0.082, Math.cos(i * TAU / 10) * 0.43));
  // 八字鬍與短鬚
  for (const s of SIDES) {
    g.add(tapered([[s * 0.01, -0.085, 0.298], [s * 0.075, -0.1, 0.3], [s * 0.14, -0.14, 0.27], [s * 0.18, -0.12, 0.25]], 0.034, grey),
      slab(0.022, 0.2, 0.03, 0.006, strap, s * 0.29, -0.06, 0.08));
  }
  g.add(mesh(new THREE.SphereGeometry(0.1, 12, 8).scale(1.1, 0.8, 0.7), grey, 0, -0.225, 0.205),
    // 盔簷下露出的灰髮：繞過後腦，兩側留到耳前
    mesh(new THREE.SphereGeometry(0.335, 24, 10, 0.15, Math.PI - 0.3, Math.PI * 0.36, Math.PI * 0.32).rotateY(Math.PI), grey, 0, 0, 0));
  return fuse(g);
}

function outfit() {
  const g = new THREE.Group();
  g.add(wrap([[0.36, 0.17], [0.345, 0.3], [0.322, 0.46], [0.318, 0.62], [0.3, 0.76], [0.23, 0.9]], 0, TAU, coat, 24),
    wrap([[0.366, 0.165], [0.362, 0.2]], 0, TAU, hem, 24),
    // 鐵胸甲與護頸
    wrap([[0.335, 0.5], [0.35, 0.6], [0.345, 0.72], [0.3, 0.83]], 0, 2.5, iron, 14), wrap([[0.342, 0.49], [0.354, 0.5], [0.348, 0.525]], 0, 2.5, steel, 14),
    wrap([[0.25, 0.84], [0.285, 0.89], [0.3, 0.94]], 0, TAU, steel, 24),
    // 腰帶
    wrap([[0.342, 0.42], [0.352, 0.45], [0.338, 0.485]], 0, TAU, strap, 24), slab(0.115, 0.09, 0.03, 0.01, gold, 0, y(0.452), 0.345));
  for (const s of SIDES) {
    const pad = new THREE.Group();
    pad.position.set(s * 0.325, y(0.815), 0);
    pad.rotation.z = -s * 0.36;
    pad.add(slab(0.2, 0.07, 0.28, 0.03, iron, 0, 0, 0), slab(0.18, 0.05, 0.25, 0.02, steel, s * 0.05, -0.07, 0), slab(0.2, 0.014, 0.05, 0.004, gold, 0, 0.052, 0));
    g.add(pad, slab(0.05, 0.34, 0.03, 0.006, strap, s * 0.17, y(0.72), -0.305));
  }
  // 背後的稅箱：鐵箍、大鎖，上面綁著兩捲名冊
  g.add(slab(0.43, 0.3, 0.2, 0.018, wood[0], 0, y(0.68), -0.4), slab(0.45, 0.04, 0.22, 0.008, iron, 0, y(0.8), -0.4), slab(0.45, 0.04, 0.22, 0.008, iron, 0, y(0.56), -0.4));
  for (const s of SIDES) g.add(slab(0.045, 0.31, 0.215, 0.006, iron, s * 0.13, y(0.68), -0.4));
  g.add(slab(0.09, 0.09, 0.04, 0.01, gold, 0, y(0.69), -0.515), slab(0.018, 0.034, 0.012, 0.003, ink, 0, y(0.68), -0.54));
  for (const [z, h] of [[-0.35, 0.87], [-0.45, 0.87]]) {
    const roll = cylinder(0.05, 0.42, paper, 0, y(h), z, 12);
    roll.rotation.z = Math.PI / 2;
    const tie = cylinder(0.053, 0.03, redPaint, 0, y(h), z, 12);
    tie.rotation.z = Math.PI / 2;
    g.add(roll, tie);
  }
  // 腰側錢袋與印章
  const purse = mesh(new THREE.SphereGeometry(0.075, 12, 9).scale(1, 1.15, 0.85), strap, -0.33, y(0.36), 0.12);
  g.add(purse, cord([[-0.36, y(0.45), 0.12], [-0.33, y(0.43), 0.17], [-0.29, y(0.45), 0.15]], 0.012, gold),
    cylinder(0.03, 0.1, gold, 0.34, y(0.37), 0.1), cylinder(0.045, 0.03, redPaint, 0.34, y(0.31), 0.1));
  return fuse(g);
}

export const SHIELD_GRIP = [0.02, 0.02, -0.12]; // 左手握盾的位置（盾牌座標）
const RADIUS = 0.8, PLANK = 0.19, TALL = 1.16;

/** 大盾：五片木板彎成弧形，右上角留缺口架弩。原點在盾牌中心，+z 是正面。 */
function shield() {
  const g = new THREE.Group();
  const front = (part, x, h, out = 0.032) => {
    const a = x / RADIUS;
    part.position.set(Math.sin(a) * (RADIUS + out), h, Math.cos(a) * (RADIUS + out) - RADIUS);
    part.rotation.y = a;
    return part;
  };
  for (let i = -2; i <= 2; i++) {
    const notch = i === 1 ? 0.17 : 0, h = TALL - notch, x = i * PLANK;
    g.add(front(slab(PLANK - 0.004, h, 0.045, 0.006, wood[(i + 5) % 3], 0, 0, 0), x, -notch / 2, 0),
      front(slab(PLANK + 0.02, 0.06, 0.075, 0.012, iron, 0, 0, 0), x, -TALL / 2, 0), front(slab(PLANK + 0.02, 0.05, 0.075, 0.012, iron, 0, 0, 0), x, TALL / 2 - notch, 0),
      front(slab(PLANK + 0.012, 0.065, 0.02, 0.005, iron, 0, 0, 0), x, -0.33), front(slab(PLANK + 0.012, 0.065, 0.02, 0.005, iron, 0, 0, 0), x, 0.3));
    for (const r of [-0.33, 0.3]) g.add(front(stud(0.021, brass, 0, 0, 0), x, r, 0.048));
  }
  for (const s of SIDES) g.add(front(slab(0.045, TALL + 0.04, 0.08, 0.012, iron, 0, 0, 0), s * PLANK * 2.48, 0, 0));
  // 紅圈與中央鐵脊
  g.add(front(mesh(new THREE.TorusGeometry(0.19, 0.027, 8, 32), redPaint, 0, 0, 0), 0, -0.01, 0.036), front(slab(0.075, 0.24, 0.05, 0.02, steel, 0, 0, 0), 0, -0.01, 0.035));
  // 釘在盾上的稅單與封蠟
  for (const [x, h, w, tall, tilt] of [[-0.27, 0.1, 0.17, 0.23, 0.09], [0.28, -0.14, 0.16, 0.22, -0.12], [-0.25, -0.19, 0.14, 0.17, -0.07], [-0.08, 0.42, 0.16, 0.15, 0.05]]) {
    const note = new THREE.Group();
    note.add(slab(w, tall, 0.006, 0.002, paper, 0, 0, 0));
    for (let i = 0; i < 4; i++) note.add(slab(w * (i % 2 ? 0.55 : 0.72), 0.009, 0.004, 0.001, ink, i % 2 ? -w * 0.07 : 0, tall * (0.27 - i * 0.15), 0.007));
    note.add(stud(0.022, redPaint, w * 0.25, -tall * 0.34, 0.007), stud(0.014, darkSilver, 0, tall * 0.43, 0.007));
    const holder = front(new THREE.Group().add(note), x, h, 0.05);
    note.rotation.z = tilt;
    g.add(holder);
  }
  // 背面握把
  g.add(slab(0.16, 0.05, 0.05, 0.012, strap, SHIELD_GRIP[0], SHIELD_GRIP[1], SHIELD_GRIP[2]), slab(0.04, 0.07, 0.1, 0.008, iron, -0.07, 0.02, -0.07), slab(0.04, 0.07, 0.1, 0.008, iron, 0.11, 0.02, -0.07));
  return fuse(g);
}

let parts;
export function outfitCollector(char) {
  parts ??= {
    helmet: helmet(), outfit: outfit(), shield: shield(),
    glove: fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.097, 12, 9), strap, 0, 0, 0),
      mesh(new THREE.CylinderGeometry(0.096, 0.122, 0.1, 12).rotateX(Math.PI / 2), iron, 0, 0, -0.1))),
    boot: fuse(new THREE.Group().add(slab(0.16, 0.16, 0.17, 0.03, iron, 0, 0.03, 0), slab(0.15, 0.06, 0.07, 0.02, steel, 0, -0.01, 0.12))),
  };
  const u = char.userData;
  char.scale.set(1.22, 1.24, 1.2);
  u.head.scale.setScalar(0.93);
  u.armorGroup.visible = u.hairMesh.visible = false;
  u.head.add(parts.helmet.clone());
  u.inner.add(parts.outfit.clone());
  u.shield = parts.shield.clone();
  u.inner.add(u.shield);
  for (const hand of Object.values(u.hands)) hand.add(parts.glove.clone());
  for (const boot of u.boots) boot.add(parts.boot.clone());
}
