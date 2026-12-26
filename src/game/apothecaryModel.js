import * as THREE from 'three';
import { brass, chain, cord, cylinder, darkSilver, fuse, material, mesh, onBody, onRibbon, ribbon, slab, stud, wrap, y } from './bossGear.js';

/** 藥劑師賀朗特：白髮、單眼眼鏡，墨綠長大衣，胸前一排藥瓶，背著蒸餾瓶架，拿毒針枴杖。 */
const TAU = Math.PI * 2;
const coat = material(0x2b3a36, 0.93);
const lapel = material(0x1b2523, 0.93);
const vest = material(0x7a6a4e, 0.92);
const linen = material(0xe2ddcf, 0.96);
const leather = material(0x3d2b22, 0.9);
const ebony = material(0x1c1718, 0.55, 0.1);
const cork = material(0x9b7750, 0.95);
const lens = material(0xcfe9f2, 0.15, 0.3);
const glow = (color, power) => { const m = material(color, 0.3); m.emissive.setHex(color); m.emissiveIntensity = power; return m; };
export const venom = glow(0x9bd13c, 0.45);
const violet = glow(0x8a62c4, 0.35);
const whiteHair = material(0xe9e7e2, 0.9);
whiteHair.userData.shared = true;

/** 藥瓶：手上拿的、丟出去的都是這個。 */
export function flask() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.085, 14, 10), venom, 0, 0, 0), cylinder(0.03, 0.08, venom, 0, 0.1, 0), cylinder(0.036, 0.03, cork, 0, 0.15, 0), cylinder(0.04, 0.014, brass, 0, 0.125, 0));
  return fuse(g);
}

/** 毒針枴杖：握點在杖頭，+z 是針口。 */
function cane() {
  const g = new THREE.Group(), z = (part) => { part.rotation.x = Math.PI / 2; return part; };
  g.add(z(cylinder(0.022, 0.74, ebony, 0, 0, 0.36)), mesh(new THREE.SphereGeometry(0.06, 14, 10).scale(1, 0.95, 1.15), darkSilver, 0, 0, -0.04), z(cylinder(0.031, 0.05, brass, 0, 0, 0.05)),
    z(cylinder(0.029, 0.1, darkSilver, 0, 0, 0.7)), z(cylinder(0.028, 0.03, brass, 0, 0, 0.33)), stud(0.017, venom, 0, 0.032, 0.05), stud(0.015, violet, 0, 0, -0.112));
  return fuse(g);
}

function outfit() {
  const g = new THREE.Group();
  g.add(wrap([[0.27, 0.32], [0.283, 0.5], [0.285, 0.68], [0.255, 0.84], [0.19, 0.93]], 0, TAU, vest, 24),
    // 大衣前襟敞開，下襬到腳踝
    wrap([[0.4, 0.09], [0.365, 0.25], [0.325, 0.44], [0.312, 0.62], [0.305, 0.76], [0.262, 0.87], [0.21, 0.95]], Math.PI, TAU - 1.05, coat, 26),
    wrap([[0.406, 0.08], [0.4, 0.115]], Math.PI, TAU - 1.03, lapel, 26), wrap([[0.318, 0.45], [0.328, 0.475], [0.318, 0.5]], Math.PI, TAU - 1.2, leather, 24),
    wrap([[0.225, 0.89], [0.262, 0.95], [0.275, 1.02]], Math.PI, 4.7, lapel, 18),
    slab(0.12, 0.07, 0.03, 0.012, linen, 0, y(0.9), 0.215), cord([[-0.05, y(0.88), 0.24], [0.02, y(0.84), 0.262], [0.05, y(0.88), 0.24]], 0.018, violet));
  for (const s of [-1, 1]) {
    g.add(cord([[s * 0.13, y(0.95), 0.17], [s * 0.15, y(0.75), 0.262], [s * 0.165, y(0.48), 0.275], [s * 0.2, y(0.1), 0.335]], 0.02, lapel), stud(0.017, brass, s * 0.045, y(0.7), 0.285), stud(0.017, brass, s * 0.045, y(0.58), 0.285));
  }
  // 斜背帶上的藥瓶
  const strap = [0.335, 0.62, 0.15], spots = [-0.62, -0.32, -0.02, 0.28, 0.58];
  g.add(ribbon(...strap, 0.034, leather));
  spots.forEach((a, i) => g.add(...onRibbon(...strap, [a], () => new THREE.CylinderGeometry(0.024, 0.024, 0.085, 8), i % 2 ? violet : venom),
    ...onRibbon(...strap, [a], () => new THREE.CylinderGeometry(0.016, 0.018, 0.03, 8).translate(0, 0.056, 0), cork)));
  // 背後的木架：兩個大玻璃瓶以銅管相連
  g.add(slab(0.4, 0.42, 0.05, 0.012, leather, 0, y(0.68), -0.35), slab(0.44, 0.04, 0.17, 0.01, ebony, 0, y(0.49), -0.42), slab(0.44, 0.03, 0.12, 0.01, brass, 0, y(0.72), -0.42));
  for (const [s, mat] of [[-1, venom], [1, violet]]) {
    g.add(mesh(new THREE.SphereGeometry(0.095, 14, 10), mat, s * 0.108, y(0.61), -0.45), cylinder(0.035, 0.18, mat, s * 0.108, y(0.76), -0.45), cylinder(0.042, 0.035, cork, s * 0.108, y(0.86), -0.45));
  }
  g.add(cord([[-0.108, y(0.87), -0.45], [-0.09, y(0.98), -0.46], [0.09, y(0.98), -0.46], [0.108, y(0.87), -0.45]], 0.013, brass),
    // 腰間掛的皮包與懷錶鍊
    slab(0.13, 0.14, 0.075, 0.016, leather, 0.335, y(0.38), 0.06), slab(0.135, 0.05, 0.08, 0.014, ebony, 0.335, y(0.43), 0.062), stud(0.014, brass, 0.38, y(0.4), 0.1),
    ...chain([onBody(0.12, 0.292, 0.6), onBody(0.3, 0.3, 0.53), onBody(0.5, 0.292, 0.6)].map((p) => p.toArray()), 7, brass, 0.012));
  return fuse(g);
}

/** 單眼眼鏡：左眼，附鏡鏈 */
function monocle() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(0.058, 0.011, 8, 22), brass, 0.1, 0.012, 0.302), mesh(new THREE.CircleGeometry(0.052, 18), lens, 0.1, 0.012, 0.3),
    cord([[0.155, -0.01, 0.29], [0.2, -0.12, 0.24], [0.19, -0.24, 0.18]], 0.006, brass));
  return fuse(g);
}

let parts;
export function outfitApothecary(char) {
  parts ??= {
    outfit: outfit(), cane: cane(), flask: flask(), monocle: monocle(),
    glove: fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.095, 12, 9), ebony, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.095, 0.122, 0.1, 12).rotateX(Math.PI / 2), coat, 0, 0, -0.1))),
  };
  const u = char.userData;
  char.scale.set(1.06, 1.18, 1.06);
  u.armorGroup.visible = false;
  u.hairMesh.traverse((o) => { if (o.isMesh) o.material = whiteHair; });
  u.inner.add(parts.outfit.clone());
  u.head.add(parts.monocle.clone());
  u.pivot.add(parts.cane.clone());
  u.leftGrip = [0, -0.03, 0.34];
  u.flask = parts.flask.clone();
  u.flask.position.set(0, 0.1, 0.05);
  u.flask.visible = false;
  for (const hand of Object.values(u.hands)) hand.add(parts.glove.clone());
  u.hands.l.add(u.flask);
}
