import * as THREE from 'three';
import { BOSS_WEAPON_LOOKS, brass, cord, cylinder, darkSilver, fuse, material, mesh, onBody, slab, stud, tapered, wrap, y } from './bossGear.js';

/**
 * 鑄砲匠巴爾薩：矮壯的光頭老砲匠，灰白大鬍子燒焦了末端，額上推著護目鏡，穿焦痕累累的皮圍裙。
 * 右肩扛自己鑄的青銅手砲，背架上扣著一顆和頭一樣大的炸彈。
 * 會變化的部分（砲管與炸彈的熱度、炸彈在背上或手上、滿臉焦黑）由 setFounderProps() 控制。
 */
const TAU = Math.PI * 2;
const SCALE = new THREE.Vector3(1.36, 1.1, 1.32);
const HEAD_SCALE = 1.06;             // 換算回世界大小後，頭比一般人大一點
const BOMB_R = 0.33;                 // 世界大小，和頭差不多
export const BOMB_LIFT = 0.13;       // 炸彈中心比雙手高多少
export const BACK_BOMB = [0, y(0.8), -0.5];

const bronze = material(0xb98238, 0.42, 0.5);
const bronzeDark = material(0x7d5426, 0.55, 0.45);
const iron = material(0x33353a, 0.6, 0.4);
const bore = material(0x120f0e, 1);
const apron = material(0x7a4e30, 0.94);
const apronEdge = material(0x513220, 0.95);
const scorch = material(0x2b1c15, 1);
const smudge = material(0x7a6357, 1);
const shirt = material(0x5c6a66, 0.95);
const trousers = material(0x3b3632, 0.96);
const glove = material(0x8f5f37, 0.95);
const gloveCuff = material(0x5b3a25, 0.95);
const wood = material(0x6a472c, 0.92);
const beard = material(0xada79c, 1);
const burnt = material(0x3a2c25, 1);
const lens = material(0x3d5560, 0.15, 0.4);
const nose = material(0xd48e74, 0.8);
const ear = material(0xdba083, 0.8);
const teeth = material(0xf0e9da, 0.8);
const shell = material(0x26272b, 0.45, 0.4);
const rope = material(0xb99f6d, 1);

const COLD = new THREE.Color(0x000000), HOT = new THREE.Color(0xe03a08), WHITE_HOT = new THREE.Color(0xff7a18);
const lathe = (pts, mat, seg = 24) => mesh(new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), seg).rotateX(Math.PI / 2), mat, 0, 0, 0);
const ring = (r, tube, mat, z) => mesh(new THREE.TorusGeometry(r, tube, 8, 24), mat, 0, 0, z);

/** 青銅手砲：握把在原點，砲管在上方 AXIS 高，+z 是砲口。 */
const AXIS = 0.17;
function cannon(...extra) {
  const g = new THREE.Group(), tube = new THREE.Group();
  tube.position.y = AXIS;
  tube.add(lathe([[0, -0.36], [0.1, -0.35], [0.15, -0.28], [0.158, -0.1], [0.142, 0.12], [0.122, 0.36], [0.13, 0.46], [0.185, 0.6], [0.2, 0.64], [0.19, 0.67], [0.135, 0.67], [0.115, 0.55]], bronze),
    lathe([[0.132, 0.665], [0.11, 0.5], [0, 0.42]], bore),
    ring(0.156, 0.017, bronzeDark, -0.22), ring(0.146, 0.015, bronzeDark, 0.1), ring(0.127, 0.015, bronzeDark, 0.38), ring(0.196, 0.018, bronzeDark, 0.635),
    // 補裂縫的鐵箍
    ring(0.155, 0.021, iron, -0.04), ring(0.141, 0.021, iron, 0.22));
  // 砲尾的獸頭：咬住砲管
  tube.add(mesh(new THREE.SphereGeometry(0.135, 14, 10).scale(1, 0.95, 0.9), bronzeDark, 0, 0, -0.36), mesh(new THREE.SphereGeometry(0.065, 10, 8).scale(1.2, 0.8, 1), bronze, 0, 0.02, -0.48));
  for (const s of [-1, 1]) tube.add(tapered([[s * 0.09, 0.08, -0.36], [s * 0.16, 0.15, -0.38], [s * 0.17, 0.22, -0.31]], 0.036, bronze), stud(0.022, brass, s * 0.07, 0.085, -0.45));
  g.add(tube, slab(0.05, 0.13, 0.07, 0.012, wood, 0, 0.01, 0), slab(0.06, 0.03, 0.16, 0.008, iron, 0, 0.06, 0.02),
    // 左手扶的橫把
    cylinder(0.018, 0.09, iron, 0, 0.025, 0.36), mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.16, 8).rotateZ(Math.PI / 2), wood, 0, -0.02, 0.36));
  if (extra.length) g.add(...extra);
  return fuse(g);
}
/** 砲管上的裂縫，從上方看得到 */
const crack = () => cord([[0.01, AXIS + 0.158, -0.17], [-0.02, AXIS + 0.158, -0.1], [0.022, AXIS + 0.152, -0.01], [-0.016, AXIS + 0.147, 0.07], [0.018, AXIS + 0.141, 0.15], [-0.01, AXIS + 0.134, 0.28]], 0.013, iron, 30);
const muzzleGlow = () => { const m = lathe([[0.128, 0.6], [0.108, 0.5], [0, 0.45]], iron); m.position.y = AXIS; return m; };

// 玩家撿到的手砲：同一門砲，比他手上的小一號，抬到身側免得擋住臉
const CARRY = 0.92;
BOSS_WEAPON_LOOKS.founder_cannon = {
  base: 'musket',
  // 裂縫先合進砲身，兩邊的網格格式才一致
  build: () => { const g = new THREE.Group().add(cannon(crack())); g.scale.setScalar(CARRY); return g; },
  hold: { ready: [0.3, y(0.68), 0.14, 0], aim: [0.32, y(0.78), 0.1, 0], grip: { r: [0, 0, 0], l: [0, -0.02 * CARRY, 0.36 * CARRY] }, muzzle: [0, AXIS * CARRY, 0.68 * CARRY] },
};

/** 炸彈：殼要變色，和鐵箍、引信分開。 */
const bombShell = () => mesh(new THREE.SphereGeometry(BOMB_R, 26, 18), shell, 0, 0, 0);
const FUSE_TIP = [0.09, BOMB_R + 0.17, 0.03];
function bombTrim() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.TorusGeometry(BOMB_R + 0.004, 0.019, 6, 30).rotateX(Math.PI / 2), bronze, 0, 0, 0), cylinder(0.085, 0.07, bronze, 0, BOMB_R + 0.005, 0, 14),
    cord([[0, BOMB_R, 0], [0, BOMB_R + 0.1, 0], [0.05, BOMB_R + 0.16, 0.02], FUSE_TIP], 0.018, rope));
  for (let i = 0; i < 8; i++) g.add(stud(0.024, bronzeDark, Math.sin(i * TAU / 8) * (BOMB_R + 0.012), 0, Math.cos(i * TAU / 8) * (BOMB_R + 0.012)));
  return fuse(g);
}
/** 引信的火花 */
function spark() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide });
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(0.035, 0.3), mat);
    ray.rotation.set(i % 2 ? 0.7 : -0.5, i * 0.8, i * Math.PI / 4);
    g.add(ray);
  }
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat));
  g.position.set(...FUSE_TIP);
  return g;
}

/** 襯衫、皮圍裙、背帶與右肩的砲墊：巴爾薩和穿上遺物的玩家共用 */
function apronParts() {
  const g = new THREE.Group();
  g.add(wrap([[0.33, 0.42], [0.35, 0.54], [0.345, 0.68], [0.3, 0.82], [0.2, 0.93]], 0, TAU, shirt, 26),
    // 皮圍裙：前面一大片，下襬到膝蓋
    wrap([[0.395, 0.13], [0.372, 0.3], [0.356, 0.44], [0.368, 0.56], [0.36, 0.68], [0.318, 0.82]], 0, 2.35, apron, 18),
    wrap([[0.402, 0.12], [0.4, 0.155]], 0, 2.4, apronEdge, 18), wrap([[0.324, 0.8], [0.312, 0.838]], 0, 2.4, apronEdge, 18),
    wrap([[0.36, 0.43], [0.378, 0.46], [0.366, 0.5]], 0, TAU, apronEdge, 26), slab(0.12, 0.085, 0.03, 0.012, bronze, 0, y(0.465), 0.36),
    slab(0.2, 0.13, 0.02, 0.01, apronEdge, -0.03, y(0.29), 0.365));
  // 焦痕與火星燒的小洞
  for (const [a, r, h, s] of [[-0.55, 0.366, 0.62, 0.05], [0.4, 0.37, 0.58, 0.032], [0.75, 0.366, 0.35, 0.055], [-0.8, 0.374, 0.28, 0.04], [0.15, 0.36, 0.72, 0.028], [-0.25, 0.364, 0.7, 0.02], [0.55, 0.385, 0.2, 0.034]]) {
    const p = onBody(a, r, h), spot = mesh(new THREE.SphereGeometry(s, 8, 5).scale(1, 0.8, 0.22), scorch, p.x, p.y, p.z);
    spot.rotation.y = a;
    g.add(spot);
  }
  for (const s of [-1, 1]) {
    g.add(cord([onBody(s * 0.75, 0.322, 0.81), onBody(s * 1, 0.27, 0.92), onBody(s * 2.2, 0.27, 0.9), onBody(s * 2.7, 0.35, 0.66), onBody(s * 2.9, 0.362, 0.48)], 0.024, apronEdge, 24),
      mesh(new THREE.SphereGeometry(0.13, 14, 10).scale(1, 0.95, 1.05), shirt, s * 0.325, y(0.8), 0));
  }
  // 右肩的皮墊與青銅護板，用來架砲
  const pad = new THREE.Group();
  pad.position.set(0.33, y(0.885), -0.01);
  pad.rotation.z = -0.22;
  pad.add(slab(0.23, 0.045, 0.28, 0.025, apronEdge, 0, 0, 0), mesh(new THREE.SphereGeometry(0.13, 16, 8, 0, TAU, 0, Math.PI / 2).scale(0.92, 0.5, 1.12), bronzeDark, 0, 0.03, 0),
    mesh(new THREE.TorusGeometry(0.13, 0.014, 6, 22).rotateX(Math.PI / 2).scale(0.92, 1, 1.12), bronze, 0, 0.035, 0));
  g.add(pad);
  return g;
}

function outfit() {
  // 酒桶身材：深色寬褲，上身是襯衫與皮圍裙
  const g = apronParts();
  g.add(wrap([[0.29, 0.2], [0.325, 0.32], [0.335, 0.44]], 0, TAU, trousers, 24));
  // 腰間：左邊鐵鎚，右邊火鉗與小砲彈
  const hammer = new THREE.Group();
  hammer.position.set(-0.4, y(0.36), 0.1);
  hammer.rotation.set(0.12, 0, -0.16);
  hammer.add(cylinder(0.02, 0.3, wood, 0, -0.03, 0), slab(0.07, 0.085, 0.16, 0.014, iron, 0, 0.12, 0));
  g.add(hammer, cord([[0.36, y(0.48), -0.12], [0.41, y(0.3), -0.13], [0.39, y(0.14), -0.1]], 0.015, darkSilver), cord([[0.36, y(0.48), -0.12], [0.39, y(0.3), -0.18], [0.4, y(0.14), -0.15]], 0.015, darkSilver));
  for (const [a, h] of [[0.98, 0.4], [1.3, 0.385]]) { const p = onBody(a, 0.4, h); g.add(mesh(new THREE.SphereGeometry(0.062, 12, 9), iron, p.x, p.y, p.z)); }
  // 背架：托住炸彈的鐵圈與支柱
  const [, by, bz] = BACK_BOMB;
  for (const s of [-1, 1]) g.add(slab(0.05, 0.52, 0.04, 0.01, iron, s * 0.16, y(0.62), -0.345), cord([[s * 0.16, by - 0.2, -0.35], [s * 0.2, by - 0.3, -0.48], [s * 0.1, by - 0.31, -0.62]], 0.02, iron));
  g.add(slab(0.42, 0.045, 0.04, 0.01, iron, 0, y(0.44), -0.345), mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 22).rotateX(Math.PI / 2), iron, 0, by - 0.25, bz));
  return fuse(g);
}

/** 遺物「巴爾薩的圍裙」（格式同 chibi.js 的 BODY_LOOKS） */
let apronWear;
export const FOUNDER_BODY_LOOKS = {
  founderApron: { glove: 'leather', waist: null, build: () => [(apronWear ??= fuse(apronParts())).clone()] },
};

/** 頭部零件：耳朵、大鼻子、護目鏡、鬍子。座標以頭的中心為原點。 */
function headgear() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.056, 12, 9), nose, 0, -0.045, 0.305));
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.SphereGeometry(0.06, 10, 8).scale(0.55, 1, 0.8), ear, s * 0.3, -0.02, 0.0),
      // 濃眉
      tapered([[s * 0.055, 0.118, 0.272], [s * 0.12, 0.116, 0.262], [s * 0.205, 0.05, 0.24]], 0.03, beard),
      // 護目鏡
      mesh(new THREE.TorusGeometry(0.072, 0.02, 8, 20).rotateX(-0.68), bronze, s * 0.092, 0.2, 0.232), mesh(new THREE.CylinderGeometry(0.066, 0.066, 0.03, 18).rotateX(Math.PI / 2 - 0.68), lens, s * 0.092, 0.2, 0.232),
      // 八字鬍，尾端燒焦捲起
      tapered([[s * 0.015, -0.095, 0.31], [s * 0.1, -0.115, 0.31], [s * 0.2, -0.13, 0.26], [s * 0.27, -0.07, 0.24]], 0.048, beard), mesh(new THREE.SphereGeometry(0.02, 8, 6), burnt, s * 0.268, -0.072, 0.241));
  }
  const strap = mesh(new THREE.TorusGeometry(0.297, 0.017, 6, 30).rotateX(Math.PI / 2 - 0.36), apronEdge, 0, 0.09, 0);
  g.add(strap, slab(0.05, 0.022, 0.02, 0.006, bronze, 0, 0.2, 0.262));
  // 大鬍子：一圈鬍束，末端燒焦往上捲
  g.add(mesh(new THREE.SphereGeometry(0.24, 18, 12).scale(1.12, 0.72, 0.72), beard, 0, -0.2, 0.13));
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.34, x = Math.sin(a), z = Math.cos(a), len = 0.24 - Math.abs(i) * 0.028, side = i % 2 ? 1 : -1;
    const root = [x * 0.23, -0.19, 0.03 + z * 0.23], mid = [x * 0.3, -0.27 - len * 0.45, 0.05 + z * 0.31], tip = [x * 0.3 + side * 0.035, -0.27 - len, 0.07 + z * 0.33];
    g.add(tapered([root, mid, tip], 0.076, beard),
      // 焦黑的末端捲起來
      tapered([[mid[0] + side * 0.015, mid[1] - 0.05, mid[2] + 0.004], tip, [tip[0] + side * 0.05, tip[1] + 0.005, tip[2] + 0.02], [tip[0] + side * 0.055, tip[1] + 0.045, tip[2] + 0.015]], 0.047, burnt));
  }
  return fuse(g);
}
/** 大笑的嘴 */
function mouth() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.SphereGeometry(0.078, 16, 12).scale(1.25, 0.85, 0.45), scorch, 0, -0.185, 0.315), slab(0.125, 0.028, 0.014, 0.004, teeth, 0, -0.152, 0.342));
  return fuse(g);
}
/** 被自己的炸彈炸到：臉上的焦黑 */
function soot() {
  const g = new THREE.Group();
  // 三團煙燻：頭頂偏右、左臉頰、右眼旁
  for (const [a, h, s] of [[1.3, 0.22, 0.12], [0.85, 0.255, 0.09], [1.9, 0.18, 0.1], [2.3, 0.24, 0.08], [-0.85, 0.0, 0.085], [-1.1, 0.06, 0.09], [-0.72, 0.055, 0.045], [0.68, -0.01, 0.055], [0.85, 0.03, 0.07], [-2.6, 0.17, 0.11], [-2.2, 0.21, 0.08]]) {
    const r = Math.sqrt(Math.max(0, 0.303 ** 2 - h ** 2)), spot = mesh(new THREE.SphereGeometry(s, 10, 7).scale(1, 0.8, 0.16), smudge, Math.sin(a) * r, h, Math.cos(a) * r);
    spot.lookAt(new THREE.Vector3(Math.sin(a) * r * 2, h * 2, Math.cos(a) * r * 2));
    g.add(spot);
  }
  return fuse(g);
}

/** 丟出去的炸彈：燒到最紅，引信噴著火花。 */
export function bombModel() {
  const g = new THREE.Group(), body = parts.shell.clone();
  setHeat(hot(body), 1);
  g.add(body, parts.trim.clone(), spark());
  return g;
}

const hot = (o) => { o.material = o.material.clone(); o.material.userData = {}; return o.material; };
function setHeat(mat, k) {
  mat.emissive.copy(COLD).lerp(HOT, Math.min(1, k * 2)).lerp(WHITE_HOT, Math.max(0, k * 2 - 1));
  mat.emissiveIntensity = 0.25 + 0.5 * k;
}

let parts;
export function outfitFounder(char) {
  parts ??= {
    outfit: outfit(), headgear: headgear(), mouth: mouth(), soot: soot(), cannon: cannon(), crack: crack(), muzzle: muzzleGlow(), shell: bombShell(), trim: bombTrim(),
    glove: fuse(new THREE.Group().add(mesh(new THREE.SphereGeometry(0.108, 14, 10), glove, 0, 0, 0), mesh(new THREE.CylinderGeometry(0.1, 0.128, 0.1, 14).rotateX(Math.PI / 2), gloveCuff, 0, 0, -0.105))),
    boot: fuse(new THREE.Group().add(cylinder(0.1, 0.12, apronEdge, 0, 0.1, -0.02, 12), mesh(new THREE.SphereGeometry(0.06, 10, 7).scale(1.2, 0.8, 1), iron, 0, 0.0, 0.075))),
  };
  const u = char.userData, add = (to, part) => { const o = part.clone(); to.add(o); return o; };
  char.scale.copy(SCALE);
  u.head.scale.set(HEAD_SCALE / SCALE.x, HEAD_SCALE / SCALE.y, HEAD_SCALE / SCALE.z);
  u.head.position.y -= 0.015;
  u.armorGroup.visible = false;
  u.hairMesh.visible = false;
  add(u.inner, parts.outfit);
  add(u.head, parts.headgear);
  u.mouth = add(u.head, parts.mouth);
  u.soot = add(u.head, parts.soot);

  // 手砲有兩份：手上的，和雙手舉炸彈時掛在腰側的
  const heatMats = [], gun = () => {
    const g = add(new THREE.Group(), parts.cannon);
    for (const part of [parts.crack, parts.muzzle]) heatMats.push(hot(add(g, part)));
    g.scale.set(1 / SCALE.x, 1 / SCALE.y, 1 / SCALE.z).multiplyScalar(1.22);
    return g;
  };
  u.cannon = gun();
  u.pivot.add(u.cannon);
  u.slung = gun();
  u.slung.position.set(...SLUNG.pos);
  u.slung.rotation.set(...SLUNG.rot, 0, 'YXZ');
  u.inner.add(u.slung);
  u.leftGrip = [0, -0.02, 0.34];

  u.bomb = new THREE.Group();
  u.bomb.scale.set(1 / SCALE.x, 1 / SCALE.y, 1 / SCALE.z);
  u.bombHeat = hot(add(u.bomb, parts.shell));
  add(u.bomb, parts.trim);
  u.spark = spark();
  u.bomb.add(u.spark);
  u.inner.add(u.bomb);
  u.gunHeat = heatMats;
  u.bossArmorParts = [u.cannon, u.slung]; // 倒下後換成實際掉落的武器

  for (const hand of Object.values(u.hands)) add(hand, parts.glove);
  for (const boot of u.boots) add(boot, parts.boot);
  setFounderProps(char);
}

/** 雙手離開手砲時，手砲掛在右腰的位置 */
export const SLUNG = { pos: [0.45, y(0.37), 0.02], rot: [0.75, 0.1] };

const _mid = new THREE.Vector3();
/**
 * 擺好姿勢之後呼叫。bomb：'back' 背上、'hands' 雙手之間、null 已經丟出去或炸掉。
 * heat 炸彈的熱度、gun 砲管的熱度（0～1），lit 引信點著，laugh 張嘴大笑，burnt 滿臉焦黑。
 */
export function setFounderProps(char, { bomb = 'back', heat = 0, gun = 0, lit = false, laugh = false, burnt: sooty = false, time = 0 } = {}) {
  const u = char.userData, held = bomb === 'hands', { r, l } = u.hands;
  u.bomb.visible = !!bomb;
  if (held) {
    u.bomb.position.copy(_mid.addVectors(r.position, l.position).multiplyScalar(0.5));
    u.bomb.position.y += BOMB_LIFT;
  } else u.bomb.position.set(...BACK_BOMB);
  setHeat(u.bombHeat, heat);
  for (const mat of u.gunHeat) setHeat(mat, gun);
  u.spark.visible = lit;
  if (lit) {
    u.spark.scale.setScalar(0.75 + 0.45 * Math.abs(Math.sin(time * 31)) + 0.5 * heat);
    u.spark.rotation.y = time * 17;
  }
  u.mouth.visible = laugh;
  u.soot.visible = sooty;
}
/** 雙手空出來時，手砲掛到腰側。 */
export function slingCannon(char, slung) {
  char.userData.cannon.visible = !slung;
  char.userData.slung.visible = slung;
}
