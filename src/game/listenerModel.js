import * as THREE from 'three';
import { brass, chain, cord, cylinder, dome, fuse, material, mesh, ribbon, slab, streamer, stud, tapered, wrap, y } from './bossGear.js';

/** 聽風者索爾坎：蒙眼的格森斯老獵人。灰狼毛披肩、獸皮裙、骨牙項鍊，腰間掛滿銅鈴，背著一捆投矛。 */
const TAU = Math.PI * 2;
const hide = material(0x6e5340, 0.96);
const dark = material(0x3f2e26, 0.95);
const fur = material(0x8d8980, 1);
const furTip = material(0xb7b2a6, 1);
const bone = material(0xe0d6ba, 0.8);
const wood = material(0x6a4a30, 0.9);
const wrapCloth = material(0x9c3b2e, 0.95);
const blind = material(0x4d2a26, 0.95);
const beard = material(0xc9c5bb, 1);

/** 投矛：握點在原點，+z 是矛尖。 */
export function javelin() {
  const g = new THREE.Group(), z = (part) => { part.rotation.x = Math.PI / 2; return part; };
  g.add(z(cylinder(0.02, 1.5, wood, 0, 0, 0.1)), mesh(new THREE.ConeGeometry(0.05, 0.27, 4).rotateX(Math.PI / 2).scale(1, 0.45, 1), bone, 0, 0, 0.97), z(cylinder(0.029, 0.1, wrapCloth, 0, 0, 0.82)),
    z(cylinder(0.026, 0.17, dark, 0, 0, 0)), z(cylinder(0.025, 0.04, brass, 0, 0, -0.63)));
  return fuse(g);
}

/** 銅鈴：腰間掛的小鈴與撒在地上的大鈴共用。 */
export function bell(size = 1) {
  const g = new THREE.Group(), pts = [[0, 0.19], [0.045, 0.185], [0.075, 0.13], [0.09, 0.05], [0.125, 0]].map(([r, h]) => new THREE.Vector2(r * size, h * size));
  const body = mesh(new THREE.LatheGeometry(pts.reverse(), 16), brass, 0, 0, 0);
  g.add(body, stud(0.032 * size, dark, 0, 0.005 * size, 0), mesh(new THREE.TorusGeometry(0.03 * size, 0.01 * size, 6, 12), brass, 0, 0.215 * size, 0));
  return fuse(g);
}

function outfit() {
  const g = new THREE.Group();
  g.add(wrap([[0.29, 0.34], [0.302, 0.5], [0.302, 0.66], [0.27, 0.82], [0.2, 0.93]], 0, TAU, hide, 24),
    // 獸皮裙：前後兩片，邊緣參差
    wrap([[0.375, 0.17], [0.34, 0.3], [0.302, 0.45]], 0, 2.1, dark, 14), wrap([[0.385, 0.13], [0.345, 0.28], [0.302, 0.45]], Math.PI, 2.9, dark, 16),
    wrap([[0.31, 0.42], [0.32, 0.455], [0.31, 0.49]], 0, TAU, wrapCloth, 24), ribbon(0.33, 0.64, -0.17, 0.03, dark));
  // 狼毛披肩：兩圈毛尖疊在肩上
  g.add(wrap([[0.375, 0.72], [0.36, 0.8], [0.29, 0.9], [0.2, 0.98]], 0, TAU, fur, 24));
  for (let i = 0; i < 22; i++) {
    const a = i / 22 * TAU, r = 0.36 + (i % 3) * 0.012;
    for (const [h, mat, k] of [[0.79, fur, 1], [0.88, furTip, 0.8]]) {
      const at = a + (k < 1 ? 0.14 : 0), tuft = mesh(new THREE.ConeGeometry(0.052 * k, 0.17 * k, 5), mat, Math.sin(at) * r * k * 1.03, y(h), Math.cos(at) * r * k * 0.95);
      tuft.rotation.set(Math.PI - 0.5, at, 0, 'YXZ');
      g.add(tuft);
    }
  }
  // 骨牙項鍊
  g.add(cord([[-0.2, y(0.93), 0.2], [-0.1, y(0.81), 0.33], [0, y(0.775), 0.35], [0.1, y(0.81), 0.33], [0.2, y(0.93), 0.2]], 0.011, dark));
  for (const [x, h, z] of [[-0.13, 0.83, 0.32], [-0.068, 0.785, 0.345], [0, 0.765, 0.355], [0.068, 0.785, 0.345], [0.13, 0.83, 0.32]]) g.add(tapered([[x, y(h), z], [x * 1.05, y(h - 0.05), z + 0.02], [x * 0.95, y(h - 0.1), z + 0.012]], 0.019, bone));
  // 腰間一圈銅鈴
  for (const a of [-1.9, -1.35, -0.85, 0.85, 1.35, 1.9]) {
    const b = bell(0.52);
    b.position.set(Math.sin(a) * 0.345, y(0.31 + 0.02 * Math.cos(a * 5)), Math.cos(a) * 0.32);
    g.add(b);
  }
  // 背上的投矛捆
  const quiver = new THREE.Group();
  quiver.position.set(0.02, y(0.66), -0.36);
  quiver.rotation.z = -0.42;
  quiver.add(cylinder(0.095, 0.44, dark, 0, -0.06, 0), cylinder(0.102, 0.04, wrapCloth, 0, 0.13, 0), cylinder(0.102, 0.04, wrapCloth, 0, -0.24, 0));
  for (const [x, z, up] of [[0, 0, 0.1], [0.045, 0.02, 0], [-0.045, 0.015, 0.05], [0.01, -0.045, -0.04]]) quiver.add(cylinder(0.014, 0.95, wood, x, 0.1 + up, z, 6), mesh(new THREE.ConeGeometry(0.034, 0.17, 4), bone, x, 0.66 + up, z));
  g.add(quiver, dome(0.12, hide, 0.32, 0.8, 0, 0.45, dark), ...chain([[-0.3, y(0.45), 0.13], [-0.36, y(0.34), 0.1], [-0.3, y(0.45), -0.1]], 8, brass, 0.015));
  return fuse(g);
}

function headgear() {
  const g = new THREE.Group(), band = mesh(new THREE.CylinderGeometry(0.317, 0.312, 0.1, 28, 1, true), blind, 0, 0.02, 0);
  g.add(band, mesh(new THREE.TorusGeometry(0.3, 0.012, 6, 28).rotateX(Math.PI / 2), wrapCloth, 0, 0.07, 0), mesh(new THREE.TorusGeometry(0.298, 0.012, 6, 28).rotateX(Math.PI / 2), wrapCloth, 0, -0.03, 0),
    // 眼罩上畫的白色耳紋
    mesh(new THREE.TorusGeometry(0.038, 0.009, 6, 16, 4.6), bone, 0, 0.02, 0.317), stud(0.012, bone, 0, 0.02, 0.32),
    streamer([[-0.04, 0.01, -0.31], [-0.09, -0.1, -0.38], [-0.1, -0.26, -0.4]], 0.06, 0.09, blind), streamer([[0.04, 0.01, -0.31], [0.08, -0.08, -0.39], [0.12, -0.2, -0.43]], 0.06, 0.09, blind));
  // 白鬍編成一束，綁著骨環
  g.add(mesh(new THREE.SphereGeometry(0.15, 14, 9).scale(1.15, 0.75, 0.75), beard, 0, -0.19, 0.2), tapered([[0, -0.2, 0.29], [0, -0.33, 0.34], [0, -0.46, 0.33]], 0.07, beard), cylinder(0.05, 0.035, bone, 0, -0.34, 0.335));
  // 兩側大耳與獸角耳飾
  for (const s of [-1, 1]) g.add(tapered([[s * 0.29, 0.04, 0], [s * 0.38, 0.09, -0.03], [s * 0.46, 0.18, -0.07]], 0.055, hide), tapered([[s * 0.31, -0.05, 0.02], [s * 0.34, -0.13, 0.02], [s * 0.31, -0.2, 0.03]], 0.02, bone));
  return fuse(g);
}

let parts;
export function outfitListener(char) {
  parts ??= {
    outfit: outfit(), headgear: headgear(), javelin: javelin(),
    wrist: fuse(new THREE.Group().add(mesh(new THREE.CylinderGeometry(0.088, 0.105, 0.12, 12).rotateX(Math.PI / 2), dark, 0, 0, -0.1), mesh(new THREE.TorusGeometry(0.093, 0.014, 6, 16), wrapCloth, 0, 0, -0.06))),
    boot: fuse(new THREE.Group().add(cylinder(0.094, 0.13, hide, 0, 0.1, -0.02), mesh(new THREE.TorusGeometry(0.092, 0.026, 6, 16).rotateX(Math.PI / 2), fur, 0, 0.16, -0.02))),
  };
  const u = char.userData;
  char.scale.set(1.12, 1.14, 1.12);
  u.armorGroup.visible = false;
  u.inner.add(parts.outfit.clone());
  u.head.add(parts.headgear.clone());
  u.spear = parts.javelin.clone();
  u.pivot.add(u.spear);
  u.leftGrip = [0, 0, 0.4];
  for (const hand of Object.values(u.hands)) hand.add(parts.wrist.clone());
  for (const boot of u.boots) boot.add(parts.boot.clone());
}
