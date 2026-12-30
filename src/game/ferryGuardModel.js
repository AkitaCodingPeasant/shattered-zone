import * as THREE from 'three';
import { FERRY_SHIELD } from '../data/ferryKnight.js';
import { brass, brightSilver, cord, cylinder, dome, fuse, material, mesh, onBody, plate, slab, stud, tapered, wrap, y } from './bossGear.js';
import { heron, ivory, lathe, mail, rope, slit, steel, steelDark, strap, teal, tealDark, wood } from './ferryKnightModel.js';
import { setChibiWeapon } from './chibi.js';
import { makeTroopPlume } from './troopBadge.js';

/**
 * 渡口騎士艾德蒙的手下：盾兵、槍兵、弩兵。和騎士同一套青綠、象牙白與蒼鷺紋章，裝備簡單得多。
 * 輪廓各自不同：盾兵是弧形大盾與平頂悶盔，槍兵是寬簷鐵盔，弩兵是兜帽加箭筒。
 */
const TAU = Math.PI * 2;
const SIDES = [-1, 1];
const quilt = material(0xa79b7c, 0.97); // 棉甲
const quiltDark = material(0x857a60, 0.97);

/** 大盾的弧度就是擋得住的角度，圓心在盾兵身上。 */
const SHIELD_ARC = FERRY_SHIELD.arc;
const SHIELD_R = 0.66, SHIELD_TALL = 1.24;
/** 原點是左手的握把，+z 是正面 */
function shield(crested) {
  const g = new THREE.Group(), body = new THREE.Group(), half = SHIELD_ARC / 2, h = SHIELD_TALL / 2;
  body.position.set(0, 0, 0.08 - SHIELD_R);
  g.add(body);
  const wall = (r0, r1, from, to, a, w, mat) => mesh(new THREE.LatheGeometry([[r0, from], [r1, from], [r1, to], [r0, to], [r0, from]].map(([r, v]) => new THREE.Vector2(r, v)), Math.max(2, Math.ceil(w * 9)), a - w / 2, w), mat, 0, 0, 0);
  const at = (a, r, v) => new THREE.Vector3(Math.sin(a) * r, v, Math.cos(a) * r);
  const front = (part, a, v, out = 0.05) => { part.position.copy(at(a, SHIELD_R + out, v)); part.rotation.y = a; return part; };
  body.add(wall(SHIELD_R, SHIELD_R + 0.035, -h, h, 0, SHIELD_ARC, teal), wall(SHIELD_R - 0.012, SHIELD_R + 0.002, -h, h, 0, SHIELD_ARC, wood),
    // 上下鐵緣、兩道白帶與中央鐵脊
    wall(SHIELD_R - 0.016, SHIELD_R + 0.052, -h - 0.01, -h + 0.06, 0, SHIELD_ARC, steelDark), wall(SHIELD_R - 0.016, SHIELD_R + 0.052, h - 0.05, h + 0.012, 0, SHIELD_ARC, steel));
  for (const s of SIDES) {
    body.add(wall(SHIELD_R, SHIELD_R + 0.04, -h + 0.06, h - 0.05, s * half * 0.72, 0.075, ivory), cord([at(s * half, SHIELD_R + 0.018, -h), at(s * half, SHIELD_R + 0.018, 0), at(s * half, SHIELD_R + 0.018, h)], 0.034, steel, 4));
    for (const v of [-0.4, 0, 0.4]) body.add(front(stud(0.024, brass, 0, 0, 0), s * half * 0.93, v, 0.045));
  }
  if (crested) {
    const crest = heron();
    crest.scale.setScalar(2.3);
    body.add(front(crest, -0.03, 0.06, 0.036));
  } else {
    // 三道人字紋，和正規軍的背旗相同
    for (const v of [0.24, 0.02, -0.2]) for (const s of SIDES) {
      const bar = front(slab(0.3, 0.09, 0.02, 0.005, ivory, 0, 0, 0), s * 0.19, v, 0.045);
      bar.rotation.set(0, s * 0.19, -s * 0.5, 'YXZ');
      body.add(bar);
    }
  }
  g.add(slab(0.18, 0.045, 0.05, 0.012, strap, 0, 0, 0));
  return fuse(g);
}

function shortSword() {
  const g = new THREE.Group(), blade = plate([[-0.042, 0.09], [-0.046, 0.5], [0, 0.64], [0.046, 0.5], [0.042, 0.09]], 0.012, 0.006, brightSilver, 0, 0, 0);
  blade.rotation.set(Math.PI / 2, 0, 0);
  const grip = cylinder(0.022, 0.17, strap, 0, 0, -0.01);
  grip.rotation.x = Math.PI / 2;
  g.add(blade, grip, slab(0.2, 0.036, 0.036, 0.01, brass, 0, 0, 0.08), stud(0.034, brass, 0, 0, -0.11));
  return fuse(g);
}

function plainSpear() {
  const g = new THREE.Group();
  const along = (r, from, to, mat) => { const c = cylinder(r, to - from, mat, 0, 0, (from + to) / 2); c.rotation.x = Math.PI / 2; return c; };
  const blade = plate([[-0.024, 1.13], [-0.056, 1.22], [0, 1.46], [0.056, 1.22], [0.024, 1.13]], 0.014, 0.008, brightSilver, 0, 0, 0);
  blade.rotation.x = Math.PI / 2;
  g.add(along(0.021, -0.75, 1.12, wood), along(0.03, 1.02, 1.15, steelDark), along(0.027, -0.09, 0.09, strap), along(0.027, 0.42, 0.6, strap), along(0.034, 0.92, 1.02, teal), along(0.028, -0.8, -0.73, steelDark), blade);
  return fuse(g);
}

/** 三個兵種的身體：棉甲打底，front 是前襟顏色 */
function body(kind) {
  const g = new THREE.Group(), heavy = kind === 'shield', bow = kind === 'bow';
  g.add(wrap([[0.355, 0.2], [0.34, 0.31], [0.312, 0.46]], 0, TAU, heavy ? mail : bow ? tealDark : quilt, 24),
    wrap([[0.31, 0.44], [0.33, 0.56], [0.332, 0.68], [0.3, 0.81], [0.21, 0.92]], 0, TAU, bow ? quilt : heavy ? steelDark : quilt, 26),
    wrap([[0.336, 0.43], [0.348, 0.455], [0.336, 0.482]], 0, TAU, strap, 26), slab(0.08, 0.065, 0.022, 0.008, brass, 0, y(0.455), 0.338));
  if (!heavy) {
    // 棉甲的直縫線
    for (let i = 0; i < 12; i++) { const a = (i + 0.5) * TAU / 12; g.add(cord([onBody(a, 0.313, 0.48), onBody(a, 0.334, 0.62), onBody(a, 0.31, 0.79)], 0.008, quiltDark, 6)); }
  }
  if (bow) {
    // 皮背心、箭筒與腰間的弩矢
    g.add(wrap([[0.34, 0.49], [0.35, 0.62], [0.34, 0.74], [0.3, 0.84]], Math.PI, 3.5, strap, 18));
    const quiver = new THREE.Group();
    quiver.position.set(0.36, y(0.4), -0.1);
    quiver.rotation.set(-0.35, 0, -0.14);
    quiver.add(cylinder(0.075, 0.3, strap, 0, 0, 0, 12), cylinder(0.081, 0.035, brass, 0, 0.13, 0, 12), cylinder(0.081, 0.03, brass, 0, -0.13, 0, 12));
    for (const [x, z, h] of [[0, 0, 0.23], [0.035, 0.02, 0.2], [-0.035, 0.015, 0.21], [0, -0.038, 0.19]]) quiver.add(cylinder(0.01, 0.2, wood, x, h - 0.08, z, 6), slab(0.045, 0.06, 0.006, 0.002, ivory, x, h, z));
    g.add(quiver);
  } else {
    // 戰袍前後片
    for (const a of [0, Math.PI]) g.add(wrap([[0.372, 0.17], [0.362, 0.31], [0.336, 0.46], [0.347, 0.57], [0.348, 0.69], [0.318, 0.81], [0.28, 0.87]], a, 1.05, teal, 10), wrap([[0.377, 0.165], [0.371, 0.215]], a, 1.07, ivory, 10));
    g.add(wrap([[0.352, 0.43], [0.36, 0.455], [0.35, 0.482]], 0, 1.3, strap, 10));
    if (!heavy) { const crest = heron(); crest.position.set(-0.012, y(0.67), 0.336); g.add(crest); }
  }
  for (const s of SIDES) {
    if (heavy) g.add(dome(0.145, steel, s * 0.325, 0.79, 0, 0.42, steelDark));
    else if (!bow) g.add(dome(0.125, steelDark, s * 0.31, 0.79, 0, 0.5, brass));
  }
  if (kind === 'spear') g.add(...[0.075, 0.09].map((r, i) => { const c = mesh(new THREE.TorusGeometry(r, 0.015, 6, 18), rope, -0.375 - i * 0.02, y(0.36), -0.08); c.rotation.y = Math.PI / 2 + 0.2; return c; }));
  return fuse(g);
}

/** 平頂悶盔：一道橫眼縫 */
function bucketHelm() {
  const g = new THREE.Group();
  g.add(lathe([[0.3, -0.25], [0.33, -0.21], [0.338, 0.02], [0.33, 0.2], [0.29, 0.27], [0, 0.295]], steel), lathe([[0.31, -0.265], [0.342, -0.245], [0.338, -0.2]], steelDark), lathe([[0.336, 0.17], [0.343, 0.2], [0.33, 0.225]], brass));
  const face = new THREE.LatheGeometry([[0.34, 0.035], [0.342, 0.085]].map(([r, h]) => new THREE.Vector2(r, h)), 14, -0.85, 1.7);
  g.add(mesh(face, slit, 0, 0, 0), slab(0.05, 0.4, 0.03, 0.01, brass, 0, 0, 0.338));
  for (const s of SIDES) for (const [a, h] of [[0.3, -0.06], [0.48, -0.06], [0.3, -0.13], [0.48, -0.13]]) g.add(stud(0.014, slit, Math.sin(s * a) * 0.334, h, Math.cos(a) * 0.334));
  return fuse(g);
}
/** 寬簷鐵盔與護頸布 */
function kettleHat() {
  const g = new THREE.Group();
  g.add(lathe([[0.318, 0.09], [0.322, 0.15], [0.29, 0.26], [0.18, 0.35], [0, 0.385]], steel), lathe([[0.31, 0.13], [0.4, 0.095], [0.47, 0.05], [0.478, 0.035], [0.46, 0.035], [0.31, 0.09]], steelDark), lathe([[0.325, 0.125], [0.334, 0.15], [0.322, 0.18]], teal));
  const back = new THREE.LatheGeometry([[0.33, -0.25], [0.318, -0.05], [0.312, 0.1]].map(([r, h]) => new THREE.Vector2(r, h)), 18, 1.05, TAU - 2.1);
  g.add(mesh(back, mail, 0, 0, 0), tapered([[0, 0.37, 0], [0, 0.42, 0], [0, 0.47, 0]], 0.035, brass));
  return fuse(g);
}
/** 兜帽與遮住口鼻的布 */
function hood() {
  const g = new THREE.Group(), gap = 0.92;
  g.add(mesh(new THREE.LatheGeometry([[0.335, -0.26], [0.345, -0.1], [0.342, 0.06], [0.33, 0.16]].map(([r, h]) => new THREE.Vector2(r, h)), 22, gap, TAU - gap * 2), tealDark, 0, 0, 0),
    lathe([[0.33, 0.155], [0.285, 0.25], [0.18, 0.325], [0, 0.35]], tealDark), tapered([[0, 0.25, -0.2], [0, 0.24, -0.36], [0, 0.12, -0.45]], 0.14, tealDark),
    cord(Array.from({ length: 11 }, (_, i) => { const a = gap * (i / 5 - 1); return new THREE.Vector3(Math.sin(a) * 0.336, 0.17 - 0.03 * Math.abs(i / 5 - 1), Math.cos(a) * 0.336); }), 0.026, teal, 24),
    mesh(new THREE.LatheGeometry([[0.24, -0.23], [0.312, -0.13], [0.313, -0.055]].map(([r, h]) => new THREE.Vector2(r, h)), 16, -1.1, 2.2), teal, 0, 0, 0));
  for (const s of SIDES) g.add(cord([[s * 0.268, 0.15, 0.205], [s * 0.274, 0, 0.214], [s * 0.262, -0.23, 0.2]], 0.026, teal, 8));
  return fuse(g);
}
// 布料與鎖子甲內側也看得到
for (const mat of [mail, tealDark, teal]) mat.side = THREE.DoubleSide;

const glove = (cuff) => fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.095, 12, 9), strap, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.09, 0.115, 0.1, 12).rotateX(Math.PI / 2), cuff, 0, 0, -0.1)));

const SCALES = { shield: [1.12, 1.1, 1.1], spear: [1, 1.08, 1], bow: [0.96, 1, 0.96] };
const HEADS = { shield: bucketHelm, spear: kettleHat, bow: hood };
const parts = {};
/** 正規軍的配色：青綠換成軍紅、象牙白換成淺鐵灰、蒼鷺紋章拿掉 */
const armyRed = material(0x9a4030, 0.95), armyIron = material(0xc9cbc6, 0.8);
const ARMY = new Map([[teal, armyRed], [tealDark, material(0x5e2a22, 0.96)], [ivory, armyIron]]);
armyRed.side = THREE.DoubleSide;
/** 渡口盾兵的裝備換成正規軍配色，頭上插羽飾 */
export function outfitRegularShield(char) {
  outfitFerryGuard(char, 'shield', false);
  const { inner, head } = char.userData;
  inner.traverse((o) => { if (o.isMesh && ARMY.has(o.material)) o.material = ARMY.get(o.material); });
  const plume = makeTroopPlume('regular');
  plume.position.set(0, 0.28, -0.05);
  head.add(plume);
}

/** kind：'shield' 盾兵、'spear' 槍兵、'bow' 弩兵；crest 盾上要不要有蒼鷺紋章 */
export function outfitFerryGuard(char, kind, crest = true) {
  parts[kind] ??= { body: body(kind), head: HEADS[kind](), glove: glove(kind === 'shield' ? steel : kind === 'spear' ? steelDark : tealDark) };
  const own = parts[kind], u = char.userData;
  char.scale.set(...SCALES[kind]);
  u.armorGroup.visible = u.hairMesh.visible = false;
  if (kind === 'shield') for (const part of u.faceParts) part.visible = false;
  u.inner.add(own.body.clone());
  u.head.add(own.head.clone());
  for (const hand of Object.values(u.hands)) hand.add(own.glove.clone());
  if (kind === 'shield') {
    const pavise = crest ? 'pavise' : 'plainPavise';
    parts[pavise] ??= shield(crest);
    parts.sword ??= shortSword();
    u.shield = parts[pavise].clone();
    u.hands.l.add(u.shield);
    u.pivot.add(parts.sword.clone());
  } else if (kind === 'spear') {
    parts.pike ??= plainSpear();
    u.pivot.add(parts.pike.clone());
    u.leftGrip = [0, 0, 0.48];
  } else {
    setChibiWeapon(char, 'crossbow');
    u.leftGrip = [0, -0.03, 0.36];
  }
}
