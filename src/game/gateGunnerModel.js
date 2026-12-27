import * as THREE from 'three';
import { GATE_GUNNER } from '../data/gatekeeper.js';
import { cord, cylinder, dome, fuse, material, mesh, onBody, plate, ribbon, slab, streamer, stud, tapered, wrap, y } from './bossGear.js';
import { makeChibi, setChibiArmor, setChibiWeapon } from './chibi.js';
import { at, crimson, crimsonDark, gold, horn, iron, ironDark, ironEdge, lathe, portcullis, slit, strap, wood } from './gatekeeperModel.js';

/**
 * 奧德溫手下的城堡火槍手：和守將同一套黑鐵、深紅、鐵閘紋章，但只穿半身甲。
 * 輪廓靠寬簷平頂鐵盔、單邊肩甲、左肩短披風與斜背的火藥罐和守將區分。
 */
const TAU = Math.PI * 2;
const SIDES = [-1, 1];
const mail = material(0x5c656c, 0.8, 0.35); // 比守將的亮，頸後才不會像黑色長髮
mail.side = THREE.DoubleSide;

/** 寬簷平頂鐵盔，座標以頭的中心為原點。下半臉是鐵面甲，眼睛露在外面 */
function helmet() {
  const g = new THREE.Group();
  g.add(lathe([[0.328, 0.09], [0.334, 0.19], [0.312, 0.285], [0.265, 0.318], [0, 0.33]], iron),
    lathe([[0.32, 0.135], [0.4, 0.115], [0.455, 0.078], [0.462, 0.064], [0.45, 0.062], [0.32, 0.095]], ironDark), lathe([[0.452, 0.06], [0.47, 0.07], [0.452, 0.084]], ironEdge),
    lathe([[0.335, 0.15], [0.346, 0.166], [0.335, 0.184]], gold));
  // 盔頂的十字加強條，和守將的巨盔一樣
  g.add(cord([at(0, 0.34, 0.17), at(0, 0.318, 0.285), at(0, 0.18, 0.336), at(0, -0.18, 0.336), at(0, -0.318, 0.285), at(0, -0.34, 0.17)], 0.02, gold, 24),
    cord([at(Math.PI / 2, 0.34, 0.17), at(Math.PI / 2, 0.318, 0.285), at(Math.PI / 2, 0.18, 0.336), at(Math.PI / 2, -0.18, 0.336), at(Math.PI / 2, -0.318, 0.285), at(Math.PI / 2, -0.34, 0.17)], 0.016, ironEdge, 24));
  // 面甲與護頸鎖甲
  const shell = (pts, a, w, mat) => { const m = mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 20, a - w / 2, w), mat, 0, 0, 0); return m; };
  g.add(shell([[0.25, -0.235], [0.322, -0.15], [0.33, -0.065]], 0, 2.5, iron), shell([[0.325, -0.27], [0.33, -0.08], [0.322, 0.1]], Math.PI, TAU - 2.3, mail),
    cord(Array.from({ length: 11 }, (_, i) => at((i / 5 - 1) * 1.25, 0.332, -0.065)), 0.016, ironEdge, 24), cord([at(0, 0.336, -0.07), at(0, 0.328, -0.15), at(0, 0.262, -0.232)], 0.015, gold, 8));
  for (const s of SIDES) for (const [a, h, r] of [[0.22, -0.115, 0.33], [0.4, -0.115, 0.33], [0.31, -0.165, 0.316]]) g.add(stud(0.014, slit, ...at(s * a, r, h)));
  // 左側的深紅羽飾，從上方看也認得出來
  g.add(stud(0.036, gold, -0.325, 0.18, -0.06), ...[[0, 0], [0.07, 0.05], [-0.06, 0.09]].map(([out, back]) => tapered([[-0.32, 0.17, -0.06], [-0.36 - out, 0.27, -0.16 - back], [-0.35 - out * 1.5, 0.29 - back, -0.32 - back], [-0.32 - out * 1.6, 0.2 - back, -0.44 - back]], 0.055, crimson, 12, 7)));
  return fuse(g);
}

function outfit() {
  const g = new THREE.Group();
  // 鎖甲下襬、深紅軍衣與黑鐵胸甲
  g.add(wrap([[0.37, 0.2], [0.352, 0.31], [0.322, 0.47]], 0, TAU, mail, 26), wrap([[0.32, 0.45], [0.33, 0.6], [0.3, 0.8], [0.22, 0.92]], 0, TAU, crimsonDark, 26),
    wrap([[0.336, 0.47], [0.354, 0.57], [0.358, 0.68], [0.33, 0.79], [0.275, 0.86]], 0, 2.7, iron, 18), wrap([[0.336, 0.47], [0.348, 0.6], [0.345, 0.7], [0.31, 0.82]], Math.PI, 2.5, ironDark, 16),
    wrap([[0.28, 0.85], [0.292, 0.872], [0.272, 0.888]], 0, 2.6, gold, 18));
  // 前襟滾金邊，胸口是鐵閘紋章
  g.add(wrap([[0.402, 0.15], [0.392, 0.28], [0.362, 0.46]], 0, 0.72, crimson, 8), wrap([[0.408, 0.145], [0.402, 0.178]], 0, 0.74, gold, 8));
  const crest = portcullis(0.15, gold, 0.013);
  crest.position.copy(onBody(-0.3, 0.372, 0.685));
  crest.rotation.y = -0.3;
  g.add(crest);
  g.add(wrap([[0.35, 0.445], [0.365, 0.47], [0.352, 0.5]], 0, TAU, strap, 26), slab(0.1, 0.075, 0.026, 0.01, gold, 0, y(0.472), 0.35));

  // 左肩（扛槍時朝前的那側）兩層肩甲，右肩只有皮墊，方便抵槍托
  const pad = new THREE.Group();
  pad.position.set(-0.335, y(0.8), 0);
  pad.rotation.z = 0.36;
  pad.add(dome(0.158, iron, 0, 0.8, 0, 0, gold));
  for (const [i, mat] of [ironDark, iron].entries()) pad.add(mesh(new THREE.CylinderGeometry(0.15 - i * 0.012, 0.164 - i * 0.012, 0.055, 16, 1, true).scale(1, 1, 1.15), mat, 0, -0.03 - i * 0.046, 0));
  for (const a of [-0.6, 0, 0.6]) pad.add(stud(0.016, gold, -Math.cos(a) * 0.155, 0.026, Math.sin(a) * 0.175));
  g.add(pad, dome(0.128, strap, 0.315, 0.79, 0, 0.45, ironEdge));

  // 斜背帶與一排木製火藥罐，右腰是角製火藥筒與彈袋
  g.add(ribbon(0.374, 0.66, 0.15, 0.03, strap));
  for (const a of [-0.62, 0.02, 0.36, 0.7, 1.02]) {
    const p = onBody(a, 0.405, 0.6 - 0.15 * Math.sin(a));
    g.add(cylinder(0.026, 0.09, wood, p.x, p.y, p.z, 8), cylinder(0.029, 0.022, gold, p.x, p.y + 0.05, p.z, 8));
  }
  const pouch = slab(0.13, 0.12, 0.07, 0.016, strap, 0.36, y(0.37), 0.14);
  pouch.rotation.y = 1.15;
  g.add(pouch, stud(0.018, gold, 0.4, y(0.36), 0.165), tapered([[0.385, y(0.42), -0.02], [0.43, y(0.33), -0.08], [0.4, y(0.27), -0.18]], 0.045, horn, 12, 8), stud(0.03, gold, 0.385, y(0.425), -0.02));

  // 左肩短披風：比守將的短，印同一個鐵閘徽記
  g.add(streamer([[-0.1, y(0.9), -0.29], [-0.11, y(0.7), -0.395], [-0.12, y(0.5), -0.44], [-0.13, y(0.33), -0.48]], 0.46, 0.6, crimsonDark, 14), streamer([[-0.13, y(0.355), -0.475], [-0.13, y(0.32), -0.485]], 0.59, 0.605, gold, 3));
  const badge = portcullis(0.2, gold, 0.013);
  badge.position.set(-0.115, y(0.62), -0.445);
  badge.rotation.set(-0.2, Math.PI, 0);
  g.add(badge);
  return fuse(g);
}

const cuff = () => fuse(new THREE.Group().add(mesh(new THREE.CylinderGeometry(0.088, 0.118, 0.11, 12).rotateX(Math.PI / 2), iron, 0, 0, -0.1), mesh(new THREE.TorusGeometry(0.118, 0.011, 6, 16), gold, 0, 0, -0.155),
  slab(0.12, 0.024, 0.09, 0.01, ironDark, 0, 0.085, 0.01)));
const greave = () => fuse(new THREE.Group().add(cylinder(0.098, 0.13, ironDark, 0, 0.1, -0.02, 12), plate([[-0.05, 0.03], [0.05, 0.03], [0.055, 0.15], [0, 0.19], [-0.055, 0.15]], 0.02, 0.008, iron, 0, 0, 0.075)));

let parts;
/** weapon、armor 是身上的物品。屍體被搜刮時，拿走胸甲或頭盔就露出底下的衣服或臉 */
export function makeGateGunner(weapon = GATE_GUNNER.weapon, armor = GATE_GUNNER.armor.map((id) => ({ id }))) {
  parts ??= { helmet: helmet(), outfit: outfit(), cuff: cuff(), greave: greave() };
  const char = makeChibi({ tunic: 0x4a1a24, accent: 0xd9ab52 }), u = char.userData;
  const body = [parts.outfit.clone()], head = parts.helmet.clone();
  u.inner.add(body[0]);
  u.head.add(head);
  for (const hand of Object.values(u.hands)) body.push(parts.cuff.clone()), hand.add(body.at(-1));
  for (const boot of u.boots) boot.add(parts.greave.clone());
  u.uniform = (worn) => {
    const dressed = worn[0]?.id === GATE_GUNNER.armor[0], capped = worn[1]?.id === GATE_GUNNER.armor[1];
    for (const part of body) part.visible = dressed;
    head.visible = capped;
    u.armorGroup.visible = !dressed;
    u.headGear.visible = !capped;
  };
  setChibiArmor(char, armor);
  setChibiWeapon(char, weapon);
  return char;
}
