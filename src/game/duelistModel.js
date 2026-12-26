import * as THREE from 'three';
import { brass, brightSilver, cord, cylinder, darkSilver, dome, fuse, material, mesh, onBody, slab, streamer, stud, wrap, y } from './bossGear.js';

/** 決鬥者萊卡：黑色束腰軍外套配銀扣，左肩一片酒紅短披風，高領與細劍。 */
const TAU = Math.PI * 2;
const coat = material(0x25262e, 0.9);
const lining = material(0x7a2036, 0.94);
const trim = material(0xb9b2a4, 0.6, 0.2);
const leather = material(0x3a2a24, 0.88);
const linen = material(0xe6e0d2, 0.96);
const blade = material(0xe4edf4, 0.22, 0.55);

export const RAPIER_TIP = 1.26;
/** 細劍：握點在原點，+z 是劍尖。 */
export function rapier() {
  const g = new THREE.Group(), z = (part) => { part.rotation.x = Math.PI / 2; return part; };
  g.add(z(mesh(new THREE.CylinderGeometry(0.004, 0.019, 1.1, 6), blade, 0, 0, 0.71)), z(cylinder(0.02, 0.17, leather, 0, 0, 0.01)), stud(0.036, brass, 0, 0, -0.1),
    mesh(new THREE.SphereGeometry(0.095, 16, 8, 0, TAU, 0, Math.PI / 2).rotateX(-Math.PI / 2).scale(1, 1, 0.62), brightSilver, 0, 0, 0.13), z(cylinder(0.024, 0.05, brass, 0, 0, 0.17)),
    slab(0.27, 0.018, 0.018, 0.005, darkSilver, 0, 0, 0.12), stud(0.017, brass, 0.14, 0, 0.12), stud(0.017, brass, -0.14, 0, 0.12),
    cord([[0, -0.085, 0.13], [0, -0.115, 0.04], [0, -0.03, -0.095]], 0.009, brightSilver));
  return fuse(g);
}

function outfit() {
  const g = new THREE.Group();
  g.add(wrap([[0.292, 0.36], [0.296, 0.46], [0.288, 0.58], [0.3, 0.72], [0.262, 0.84], [0.2, 0.94]], 0, TAU, coat, 24),
    // 前短後長的燕尾下襬，露出紅色內裡
    wrap([[0.37, 0.13], [0.335, 0.28], [0.295, 0.44]], Math.PI, 3.5, coat, 18), wrap([[0.362, 0.135], [0.328, 0.28], [0.29, 0.43]], Math.PI, 3.44, lining, 18),
    wrap([[0.374, 0.124], [0.37, 0.15]], Math.PI, 3.52, trim, 18),
    // 高領與領巾
    wrap([[0.215, 0.88], [0.24, 0.95], [0.25, 1.0]], Math.PI, 5, coat, 18), wrap([[0.246, 0.985], [0.257, 1.002]], Math.PI, 5, trim, 18),
    mesh(new THREE.SphereGeometry(0.075, 12, 8).scale(1.1, 1.15, 0.6), linen, 0, y(0.87), 0.225), slab(0.08, 0.13, 0.03, 0.012, linen, 0, y(0.785), 0.272), stud(0.02, lining, 0, y(0.885), 0.275),
    // 腰帶
    wrap([[0.304, 0.43], [0.31, 0.46], [0.302, 0.495]], 0, TAU, leather, 24), slab(0.075, 0.075, 0.02, 0.008, brightSilver, 0, y(0.462), 0.305));
  // 兩排銀扣與橫繡
  for (const [h, r] of [[0.55, 0.3], [0.64, 0.303], [0.73, 0.306]]) {
    g.add(wrap([[r, h - 0.007], [r + 0.006, h], [r, h + 0.007]], 0, 0.86, trim, 6));
    for (const a of [-0.44, 0.44]) { const at = onBody(a, r + 0.006, h); g.add(stud(0.019, brightSilver, at.x, at.y, at.z)); }
  }
  // 左肩的短披風：前緣扣在胸前，垂到腰下
  const cape = [[0.445, 0.36], [0.432, 0.52], [0.405, 0.68], [0.345, 0.83], [0.235, 0.95]];
  g.add(wrap(cape, -1.95, 2.35, lining, 16), wrap([[0.45, 0.345], [0.446, 0.385]], -1.95, 2.37, trim, 16),
    dome(0.135, coat, -0.3, 0.83, 0, 0.4, brass), cord([onBody(-0.75, 0.31, 0.87), onBody(-0.2, 0.32, 0.8), onBody(0.35, 0.29, 0.87)], 0.012, brass), stud(0.032, brass, ...onBody(-0.75, 0.32, 0.87).toArray()),
    dome(0.115, coat, 0.295, 0.83, 0, 0.42, trim));
  // 左腰的劍鞘
  const sheath = new THREE.Group();
  sheath.position.set(-0.33, y(0.42), -0.06);
  sheath.rotation.set(0.6, 0, 0);
  sheath.add(cylinder(0.025, 0.5, leather, 0, -0.2, 0), cylinder(0.031, 0.05, brass, 0, 0.04, 0), cylinder(0.028, 0.06, brass, 0, -0.44, 0));
  g.add(sheath);
  return fuse(g);
}

/** 髮帶：後腦綁一條酒紅緞帶 */
function ribbonTie() {
  const g = new THREE.Group();
  g.add(streamer([[-0.03, -0.06, -0.33], [-0.07, -0.16, -0.4], [-0.08, -0.3, -0.42]], 0.05, 0.07, lining), streamer([[0.03, -0.06, -0.33], [0.07, -0.15, -0.41], [0.1, -0.27, -0.44]], 0.05, 0.07, lining),
    stud(0.035, lining, 0, -0.05, -0.33));
  return fuse(g);
}

let parts;
export function outfitDuelist(char) {
  parts ??= {
    outfit: outfit(), rapier: rapier(), tie: ribbonTie(),
    cuff: fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.094, 12, 9), linen, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.095, 0.118, 0.09, 12).rotateX(Math.PI / 2), coat, 0, 0, -0.1),
      mesh(new THREE.TorusGeometry(0.1, 0.012, 6, 16), trim, 0, 0, -0.06))),
    boot: fuse(new THREE.Group().add(cylinder(0.088, 0.15, leather, 0, 0.11, -0.02), cylinder(0.096, 0.03, trim, 0, 0.18, -0.02))),
  };
  const u = char.userData;
  char.scale.set(1.05, 1.15, 1.05);
  u.armorGroup.visible = false;
  u.inner.add(parts.outfit.clone());
  u.head.add(parts.tie.clone());
  u.blade = parts.rapier.clone();
  u.pivot.add(u.blade);
  for (const hand of Object.values(u.hands)) hand.add(parts.cuff.clone());
  for (const boot of u.boots) boot.add(parts.boot.clone());
}
