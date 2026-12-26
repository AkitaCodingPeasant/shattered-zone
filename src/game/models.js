import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARMOR as ARMOR_DEFS } from '../data/armor.js';
import { BOSS_WEAPON_LOOKS } from './bossGear.js';

const CENTER_Y = 0.8; // 翻滾時繞著這個高度旋轉

const M = {
  blackStock: new THREE.MeshStandardMaterial({ color: 0x191a1d, roughness: 0.82 }),
  blackSteel: new THREE.MeshStandardMaterial({ color: 0x25282e, roughness: 0.51, metalness: 0.55 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.8 }),
  darkWood: new THREE.MeshStandardMaterial({ color: 0x4a3220, roughness: 0.8 }),
  walnut: new THREE.MeshStandardMaterial({ color: 0x855232, roughness: 0.72 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.4, metalness: 0.6 }),
  gunmetal: new THREE.MeshStandardMaterial({ color: 0x5a616c, roughness: 0.45, metalness: 0.55 }),
  recess: new THREE.MeshStandardMaterial({ color: 0x17191e, roughness: 0.95 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xb08a3a, roughness: 0.4, metalness: 0.7 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xd0d4da, roughness: 0.25, metalness: 0.8 }),
  string: new THREE.MeshBasicMaterial({ color: 0xe8e0c8 }),
  leather: new THREE.MeshStandardMaterial({ color: 0x3a2416, roughness: 0.9 }),
  fuller: new THREE.MeshStandardMaterial({ color: 0x8a9098, roughness: 0.35, metalness: 0.8 }),
  bone: new THREE.MeshStandardMaterial({ color: 0xd6c9a8, roughness: 0.7 }),
  // 神工武器
  gold: new THREE.MeshStandardMaterial({ color: 0xe8b23c, roughness: 0.28, metalness: 0.75 }),
  redwood: new THREE.MeshStandardMaterial({ color: 0x7c2320, roughness: 0.55 }),
  horn: new THREE.MeshStandardMaterial({ color: 0x2b211c, roughness: 0.4 }),
  blued: new THREE.MeshStandardMaterial({ color: 0x2c3f66, roughness: 0.35, metalness: 0.65 }),
  sapphire: new THREE.MeshStandardMaterial({ color: 0x2f74ff, roughness: 0.15, emissive: 0x0d2f80 }),
};
// 共用材質不要在戰局結束時被釋放
for (const m of Object.values(M)) m.userData.shared = true;

const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};
/** 沿 z 軸的圓柱 */
const rod = (r, len, mat, z, y = 0) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), mat);
  m.rotation.x = Math.PI / 2;
  m.position.set(0, y, z);
  return m;
};

/** 以俯視輪廓繪製有倒角的薄片，輪廓的第二軸對應 +z。 */
function flatProfile(points, thickness, bevel, material) {
  const shape = new THREE.Shape();
  shape.moveTo(...points[0]);
  for (const [x, z] of points.slice(1)) shape.lineTo(x, z);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
  });
  geo.translate(0, 0, -thickness / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

/** 槍托與握柄從側面塑形，俯視仍能看見與金屬部分分離的木質輪廓。 */
function sideProfile(points, width, bevel, material) {
  const stock = flatProfile(points, width, bevel, material);
  stock.rotation.set(0, Math.PI / 2, Math.PI / 2);
  return stock;
}

function bowstring(x, tipZ, centerZ, y, material = M.string) {
  const segments = new THREE.Group();
  const reach = tipZ - centerZ;
  const length = Math.hypot(x, reach);
  for (const side of [-1, 1]) {
    const segment = box(0.018, 0.018, length, material, x * side / 2, y, (tipZ + centerZ) / 2);
    segment.rotation.y = Math.atan2(x * side, reach);
    segments.add(segment);
  }
  return segments;
}

function crossbowLimbs(span, centerZ, sweep, draw, material) {
  const limbs = new THREE.Group();
  const tipZ = centerZ - sweep * 0.65;
  for (const side of [-1, 1]) {
    const profile = [
      [0, 0.045], [0.18, 0.045], [0.42, -0.25], [0.72, -0.94], [0.85, -0.97],
      [1, -0.65], [0.96, -0.53], [0.82, -0.73], [0.70, -0.61], [0.41, 0.026],
      [0.19, 0.30], [0, 0.30],
    ].map(([x, z]) => [x * span * side, centerZ + z * sweep]);
    const arm = flatProfile(profile, 0.042, 0.009, material);
    arm.position.y = 0.077;
    limbs.add(arm, box(0.063, 0.054, 0.061, M.brass, span * 0.97 * side, 0.078, tipZ));
  }
  limbs.add(bowstring(span * 0.97, tipZ, centerZ - draw, 0.104));
  return limbs;
}

/** 長劍：圓頭配重、纏皮握柄、彎角護手、帶血槽的錐形劍身（+z 為劍尖方向，原點在握把） */
function makeLongsword() {
  const g = new THREE.Group();
  // 配重球
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), M.brass);
  pommel.position.z = -0.13;
  // 握柄：纏皮＋兩道銅箍
  g.add(pommel, rod(0.022, 0.2, M.leather, -0.01), rod(0.026, 0.025, M.brass, -0.1), rod(0.026, 0.025, M.brass, 0.08));
  const guard = flatProfile([
    [-0.215, 0.182], [-0.18, 0.092], [-0.10, 0.073], [-0.048, 0.09], [0.048, 0.09],
    [0.10, 0.073], [0.18, 0.092], [0.215, 0.182], [0.152, 0.146], [0.075, 0.138],
    [0, 0.176], [-0.075, 0.138], [-0.152, 0.146],
  ], 0.036, 0.009, M.brass);
  g.add(guard);
  // 劍身：外形是從護手往劍尖收窄的輪廓，擠出成薄片並帶一點倒角（刃口）
  const blade = flatProfile([
    [-0.051, 0], [-0.071, 0.105], [-0.047, 0.75], [0, 1],
    [0.047, 0.75], [0.071, 0.105], [0.051, 0],
  ], 0.009, 0.008, M.steel);
  blade.position.z = 0.145;
  // 血槽：劍身中央一道較暗的細線，兩面都看得到
  g.add(blade, box(0.015, 0.026, 0.63, M.fuller, 0, 0, 0.53),
    box(0.066, 0.039, 0.048, M.iron, 0, 0, 0.155));
  return g;
}

/** 騎士長劍：藍寶石配重、金絲握柄、展翼形金護手、寬劍身配金色血槽 */
function makeKnightsword() {
  const g = new THREE.Group();
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), M.sapphire);
  gem.position.z = -0.145;
  g.add(gem, rod(0.036, 0.028, M.gold, -0.108), rod(0.023, 0.18, M.blued, -0.005));
  for (const z of [-0.06, -0.01, 0.04]) g.add(rod(0.026, 0.012, M.gold, z));
  // 護手：兩側各三根往劍尖張開的羽毛
  for (const side of [-1, 1]) {
    for (const [x, z, w] of [[0.27, 0.27, 0], [0.225, 0.19, -0.028], [0.17, 0.12, -0.052]]) {
      g.add(flatProfile([[0, 0.085 + w * 0.3], [x * 0.55, 0.075 + w * 0.3], [x, z], [x * 0.6, 0.125 + w * 0.3], [0, 0.135]]
        .map(([px, pz]) => [px * side, pz]), 0.034 + w * 0.2, 0.007, M.gold));
    }
  }
  const blade = flatProfile([
    [-0.06, 0], [-0.082, 0.12], [-0.066, 0.78], [0, 1.06], [0.066, 0.78], [0.082, 0.12], [0.06, 0],
  ], 0.01, 0.009, M.steel);
  blade.position.z = 0.13;
  const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.032, 0), M.sapphire);
  boss.position.set(0, 0.02, 0.112);
  g.add(blade, box(0.02, 0.031, 0.56, M.gold, 0, 0, 0.47), boss);
  return g;
}

/** 大劍：長握柄（雙手）、平直寬護手、刃根的護指凸耳、又長又寬的劍身 */
function makeGreatsword() {
  const g = new THREE.Group();
  const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.iron);
  pommel.position.z = -0.31;
  g.add(pommel, rod(0.024, 0.36, M.leather, -0.1), rod(0.029, 0.03, M.iron, -0.27), rod(0.029, 0.03, M.iron, 0.07));
  g.add(flatProfile([
    [-0.30, 0.085], [-0.33, 0.155], [-0.26, 0.135], [0.26, 0.135], [0.33, 0.155], [0.30, 0.085],
  ], 0.04, 0.01, M.iron));
  // 刃根（不開刃的一段）與兩側凸耳
  g.add(box(0.09, 0.022, 0.13, M.fuller, 0, 0, 0.2), box(0.2, 0.026, 0.026, M.iron, 0, 0, 0.28));
  const blade = flatProfile([
    [-0.06, 0], [-0.072, 0.1], [-0.056, 1.02], [0, 1.28], [0.056, 1.02], [0.072, 0.1], [0.06, 0],
  ], 0.011, 0.009, M.steel);
  blade.position.z = 0.26;
  g.add(blade, box(0.017, 0.03, 0.85, M.fuller, 0, 0, 0.8));
  return g;
}

/** 軍刀：往刀背彎的單刃刀身、包住手指的護手弓 */
function makeSaber() {
  const g = new THREE.Group();
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M.brass);
  cap.position.z = -0.115;
  g.add(cap, rod(0.022, 0.18, M.leather, -0.02));
  // 護手：刃根的橫板＋刀刃那一側的護手弓
  g.add(box(0.12, 0.022, 0.035, M.brass, 0.02, 0, 0.08),
    box(0.016, 0.016, 0.2, M.brass, 0.075, 0, -0.015),
    box(0.06, 0.016, 0.016, M.brass, 0.048, 0, -0.11));
  const edge = [], spine = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8, z = 0.09 + 0.84 * t, c = -0.11 * t * t, w = 0.034 * (1 - 0.35 * t);
    edge.push([c + w, z]);
    spine.unshift([c - w * 0.8, z]);
  }
  edge.push([-0.13, 0.97]);
  g.add(flatProfile([...edge, ...spine], 0.008, 0.007, M.steel));
  return g;
}

/** 連弩的上弦拉桿：原點在轉軸 REPEATER_LEVER_PIVOT，繞 x 轉；把手在 REPEATER_LEVER_HANDLE */
export const REPEATER_LEVER_PIVOT = [0, 0.12, 0.6];
export const REPEATER_LEVER_HANDLE = [0, 0.2, -0.18];
export function makeRepeaterLever() {
  const g = new THREE.Group();
  g.position.set(...REPEATER_LEVER_PIVOT);
  const [, hy, hz] = REPEATER_LEVER_HANDLE;
  const len = Math.hypot(hy, hz);
  for (const side of [-1, 1]) {
    const arm = box(0.018, 0.018, len, M.iron, side * 0.065, hy / 2, hz / 2);
    arm.rotation.x = Math.atan2(hy, -hz);
    g.add(arm);
  }
  g.add(box(0.15, 0.028, 0.028, M.iron, 0, hy, hz));
  return g;
}

function makeRuneGun() {
  const gun = new THREE.Group();
  const silver = new THREE.MeshStandardMaterial({ color: 0xdce2ec, roughness: 0.36, metalness: 0.38 });
  const rune = new THREE.MeshStandardMaterial({ color: 0xe3faff, emissive: 0x69c9ff, emissiveIntensity: 0.86 });
  silver.userData.shared = rune.userData.shared = true;

  // 下彎的黑木槍托一路延伸到托槍手，銀色底板包住抵肩處。
  gun.add(
    sideProfile([[0.02, -0.36], [0.053, -0.28], [0.033, -0.09], [0.065, 0.09],
      [0.008, 0.63], [-0.042, 0.57], [-0.07, 0.14], [-0.064, -0.035],
      [-0.137, -0.19], [-0.178, -0.36]], 0.113, 0.013, M.blackStock),
    box(0.146, 0.222, 0.032, silver, 0, -0.079, -0.367),
    sideProfile([[0.043, -0.084], [0.157, 0.012], [0.157, 0.2], [0.117, 0.266],
      [-0.02, 0.256], [-0.046, 0.05]], 0.146, 0.008, silver),
    sideProfile([[-0.052, 0.008], [-0.115, 0.046], [-0.115, 0.151], [-0.047, 0.186],
      [-0.047, 0.162], [-0.097, 0.14], [-0.097, 0.054], [-0.052, 0.029]], 0.026, 0.003, M.gunmetal),
  );

  // 槍管沿 +Z，圓孔位在矩形端面上半部。
  gun.add(box(0.116, 0.206, 1.01, silver, 0, 0.088, 0.683));
  const rim = new THREE.Shape();
  rim.moveTo(-0.071, -0.118).lineTo(0.071, -0.118).lineTo(0.071, 0.118).lineTo(-0.071, 0.118);
  const bore = new THREE.Path();
  const boreOffset = 0.055;
  const boreRadius = 0.036;
  bore.absarc(0, boreOffset, boreRadius, 0, Math.PI * 2, true);
  rim.holes.push(bore);
  const muzzle = new THREE.Mesh(new THREE.ExtrudeGeometry(rim, {
    depth: 0.096, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1,
  }), silver);
  muzzle.position.set(0, 0.088, 1.166);
  const boreY = muzzle.position.y + boreOffset;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(boreRadius + 0.006, 0.006, 8, 32), M.blackSteel);
  collar.scale.z = 0.65;
  collar.position.set(0, boreY, 1.265);
  const liningMaterial = M.recess.clone();
  liningMaterial.side = THREE.BackSide;
  const lining = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.065, 24, 1, true), liningMaterial);
  lining.rotation.x = Math.PI / 2;
  lining.position.set(0, boreY, 1.228);
  gun.add(muzzle, collar, lining, box(0.08, 0.08, 0.012, M.recess, 0, boreY, 1.193),
    box(0.075, 0.009, 0.924, M.blackSteel, 0, 0.193, 0.702),
    box(0.016, 0.005, 0.9, rune, 0, 0.199, 0.702));
  for (const z of [0.26, 0.601, 1.142]) {
    gun.add(box(0.139, 0.228, 0.055, M.blackSteel, 0, 0.088, z));
  }

  // 兩側嵌板上的符文依序連向槍口。
  for (const side of [-1, 1]) {
    gun.add(box(0.009, 0.138, 0.484, M.recess, side * 0.06, 0.088, 0.872));
    const seal = box(0.012, 0.104, 0.104, M.blackSteel, side * 0.083, 0.061, 0.108);
    seal.rotation.x = Math.PI / 4;
    const core = box(0.014, 0.052, 0.052, rune, side * 0.09, 0.061, 0.108);
    core.rotation.x = Math.PI / 4;
    gun.add(seal, core);
    for (const z of [0.694, 0.812, 0.93, 1.048]) {
      gun.add(box(0.006, 0.096, 0.013, rune, side * 0.066, 0.088, z));
      for (const sign of [-1, 1]) {
        const stroke = box(0.006, 0.062, 0.014, rune, side * 0.066, 0.088 + sign * 0.021, z + 0.022);
        stroke.rotation.x = -sign * Math.PI / 4;
        gun.add(stroke);
      }
    }
  }
  return gun;
}

// 三管共用同一個正三角形截面，副手連射也依這個順序定位火光。
const barrelSpacing = 0.094;
const tripleBarrelEnd = 1.19;
export const TRIPLE_MUZZLES = [
  [0, 0.04 + barrelSpacing * Math.sqrt(3) / 2, tripleBarrelEnd],
  [-barrelSpacing / 2, 0.04, tripleBarrelEnd],
  [barrelSpacing / 2, 0.04, tripleBarrelEnd],
];

function makeTripleGun() {
  const gun = new THREE.Group();
  gun.add(
    // 胡桃木抵肩托往前收窄成握柄，再沿下排雙管延伸成護木。
    sideProfile([[0.008, -0.38], [0.04, -0.29], [0.025, -0.12], [0.061, 0.018],
      [0.026, 0.21], [0.014, 0.77], [-0.031, 0.805], [-0.058, 0.38],
      [-0.069, 0.048], [-0.052, -0.062], [-0.114, -0.19], [-0.178, -0.38]],
    0.127, 0.014, M.walnut),
    box(0.157, 0.213, 0.034, M.brass, 0, -0.085, -0.389),
    box(0.186, 0.171, 0.174, M.blackSteel, 0, 0.066, 0.042),
    box(0.168, 0.057, 0.038, M.brass, 0, -0.016, 0.766),
    sideProfile([[-0.027, 0.028], [-0.111, 0.062], [-0.109, 0.152], [-0.023, 0.179],
      [-0.023, 0.161], [-0.093, 0.141], [-0.094, 0.074], [-0.028, 0.046]], 0.02, 0.003, M.brass),
  );
  for (const [x, height, end] of TRIPLE_MUZZLES) {
    const barrel = new THREE.Group();
    barrel.position.set(x, height, 0);
    barrel.add(rod(0.043, end - 0.08, M.gunmetal, (end + 0.04) / 2),
      rod(0.047, 0.044, M.brass, 0.149), rod(0.047, 0.038, M.brass, 0.766),
      rod(0.047, 0.026, M.brass, end - 0.094),
      rod(0.046, 0.032, M.steel, end - 0.016), rod(0.032, 0.004, M.recess, end));
    gun.add(barrel);
  }
  return gun;
}

/** 各武器的模型，+z 為武器朝向，原點在握把 */
function buildWeaponMesh(id) {
  const g = new THREE.Group();
  switch (id) {
    case 'hunter_musket': {
      const cock = box(0.035, 0.118, 0.034, M.blackSteel, 0.084, 0.092, 0.105);
      cock.rotation.x = -0.35;
      g.add(sideProfile([
        [0.019, -0.365], [0.044, -0.22], [0.038, -0.04], [0.063, 0.15], [0.026, 0.72],
        [-0.023, 0.84], [-0.065, 0.42], [-0.078, 0.06], [-0.093, -0.13], [-0.16, -0.35],
      ], 0.111, 0.012, M.blackStock),
      rod(0.035, 1.58, M.blackSteel, 0.86, 0.055), rod(0.043, 0.084, M.steel, 1.608, 0.055),
      rod(0.022, 0.006, M.recess, 1.651, 0.055), box(0.103, 0.078, 0.04, M.steel, 0, 0.012, 0.78),
      box(0.034, 0.057, 0.042, M.steel, 0, 0.095, 1.515),
      box(0.038, 0.092, 0.235, M.steel, 0.065, 0.012, 0.134), cock,
      box(0.108, 0.152, 0.024, M.steel, 0, -0.065, -0.355),
      box(0.078, 0.018, 0.25, M.blackSteel, 0, -0.118, 0.02),
      box(0.026, 0.06, 0.018, M.steel, 0, -0.088, 0.032));
      for (const side of [-1, 1]) {
        g.add(box(0.018, 0.024, 0.363, M.steel, side * 0.052, -0.041, 0.965),
          box(0.03, 0.041, 0.035, M.blackSteel, side * 0.052, -0.041, 1.145));
      }
      break;
    }
    case 'leon_crossbow': {
      const arm = [
        [0, 1.045], [0.15, 1.086], [0.32, 1.014], [0.47, 0.864], [0.643, 0.804], [0.603, 0.733],
        [0.467, 0.77], [0.276, 0.908], [0.133, 0.982], [0, 0.973],
      ];
      for (const side of [-1, 1]) {
        const upper = flatProfile(arm.map(([x, z]) => [x * side, z]), 0.069, 0.012, M.steel);
        const lower = flatProfile(arm.map(([x, z]) => [x * side * 0.87, z - 0.083]), 0.042, 0.009, M.blackSteel);
        upper.position.y = 0.102;
        lower.position.y = -0.029;
        g.add(upper, lower, box(0.061, 0.173, 0.096, M.blackSteel, side * 0.483, 0.044, 0.795),
          box(0.074, 0.151, 0.155, M.blackSteel, side * 0.105, 0.045, 0.995));
      }
      g.add(sideProfile([
        [0.041, -0.47], [0.11, -0.284], [0.08, -0.017], [0.13, 0.23], [0.107, 0.69],
        [0.105, 1.31], [-0.008, 1.4], [-0.064, 1.31], [-0.079, 0.77], [-0.107, 0.37],
        [-0.064, 0.019], [-0.135, -0.25], [-0.136, -0.47],
      ], 0.126, 0.016, M.blackStock), bowstring(0.607, 0.791, 0.66, 0.151, M.steel),
      box(0.041, 0.026, 1.108, M.steel, 0, 0.124, 0.758),
      box(0.133, 0.169, 0.045, M.steel, 0, -0.046, -0.456),
      box(0.093, 0.119, 0.088, M.blackSteel, 0, 0.048, 1.3),
      box(0.02, 0.025, 0.724, M.blackSteel, 0, 0.157, 0.945));
      const tip = flatProfile([[-0.039, 1.285], [0, 1.416], [0.039, 1.285]], 0.021, 0.004, M.steel);
      tip.position.y = 0.168;
      g.add(tip);
      break;
    }
    case 'rune_gun':
      return makeRuneGun();
    case 'triple_gun':
      return makeTripleGun();
    case 'musket':
      g.add(sideProfile([
        [0.012, -0.34], [0.043, -0.27], [0.034, -0.08], [0.063, 0.13], [0.032, 0.38], [0.006, 0.84],
        [-0.037, 0.88], [-0.059, 0.39], [-0.084, 0.12], [-0.068, -0.03], [-0.115, -0.15], [-0.172, -0.34],
      ], 0.117, 0.014, M.walnut),
      rod(0.035, 1.19, M.gunmetal, 0.66, 0.055), box(0.14, 0.087, 0.235, M.iron, 0, 0.05, 0.16),
      box(0.105, 0.114, 0.042, M.brass, 0, 0.039, 0.8), rod(0.025, 0.012, M.recess, 1.258, 0.055));
      break;
    case 'rifle': {
      // 拉栓步槍：細長槍托、整根槍管、方形機匣，右側一根拉栓把手（末端小球）
      g.add(sideProfile([
        [0.018, -0.34], [0.05, -0.26], [0.036, -0.06], [0.058, 0.12], [0.03, 0.62],
        [-0.03, 0.66], [-0.055, 0.14], [-0.07, 0.02], [-0.12, -0.14], [-0.18, -0.34],
      ], 0.11, 0.014, M.walnut),
      rod(0.03, 1.12, M.gunmetal, 0.62, 0.06), box(0.1, 0.09, 0.26, M.iron, 0, 0.065, 0.17),
      rod(0.022, 0.24, M.gunmetal, 0.29, 0.135), box(0.026, 0.05, 0.03, M.brass, 0, 0.1, 1.08),
      rod(0.022, 0.012, M.recess, 1.18, 0.06));
      const handle = box(0.12, 0.018, 0.018, M.gunmetal, 0.08, 0.09, 0.12);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), M.gunmetal);
      knob.position.set(0.145, 0.09, 0.12);
      g.add(handle, knob);
      break;
    }
    case 'blunderbuss': {
      g.add(sideProfile([
        [0.035, -0.27], [0.065, -0.20], [0.049, 0.01], [0.074, 0.18], [0.042, 0.55],
        [-0.058, 0.56], [-0.103, 0.23], [-0.071, 0.03], [-0.107, -0.11], [-0.18, -0.24],
      ], 0.143, 0.016, M.darkWood), rod(0.064, 0.42, M.iron, 0.34),
      box(0.17, 0.106, 0.2, M.brass, 0, 0.022, 0.23));
      const bell = new THREE.Mesh(new THREE.LatheGeometry([
        new THREE.Vector2(0.057, 0.44), new THREE.Vector2(0.065, 0.6),
        new THREE.Vector2(0.10, 0.76), new THREE.Vector2(0.171, 0.85),
        new THREE.Vector2(0.171, 0.885), new THREE.Vector2(0.128, 0.885),
        new THREE.Vector2(0.096, 0.80), new THREE.Vector2(0.067, 0.70),
      ], 10), M.brass);
      bell.rotation.x = Math.PI / 2;
      g.add(bell, rod(0.068, 0.018, M.recess, 0.7));
      break;
    }
    case 'doublebarrel': {
      g.add(sideProfile([
        [0.026, -0.31], [0.055, -0.23], [0.049, -0.07], [0.078, 0.13], [0.045, 0.59],
        [-0.025, 0.63], [-0.105, 0.23], [-0.078, -0.025], [-0.139, -0.12], [-0.154, -0.31],
      ], 0.163, 0.016, M.wood), box(0.228, 0.105, 0.214, M.iron, 0, 0.015, 0.22));
      for (const x of [-0.068, 0.068]) {
        const barrel = rod(0.051, 0.71, M.gunmetal, 0.60, 0.056);
        const face = rod(0.037, 0.013, M.recess, 0.958, 0.056);
        barrel.position.x = face.position.x = x;
        g.add(barrel, face);
      }
      break;
    }
    case 'flintpistol': {
      g.add(sideProfile([
        [-0.218, -0.23], [-0.136, -0.20], [-0.07, -0.13], [0.046, 0.015], [0.06, 0.25],
        [0.005, 0.29], [-0.057, 0.25], [-0.067, 0.08], [-0.122, 0.018], [-0.204, -0.105], [-0.238, -0.18],
      ], 0.099, 0.017, M.walnut),
      box(0.128, 0.067, 0.13, M.brass, 0, 0.04, 0.13),
      rod(0.049, 0.355, M.gunmetal, 0.251, 0.055), rod(0.031, 0.012, M.recess, 0.43, 0.055));
      break;
    }
    case 'longbow': {
      const part = new THREE.Group();
      for (const side of [-1, 1]) {
        const shape = [
          [0, 0.46], [0.17, 0.45], [0.35, 0.38], [0.51, 0.25], [0.65, 0.07], [0.72, -0.015],
          [0.67, 0.12], [0.545, 0.29], [0.39, 0.43], [0.18, 0.52], [0, 0.54],
        ].map(([x, z]) => [x * side, z]);
        part.add(flatProfile(shape, 0.043, 0.008, M.walnut));
      }
      part.add(box(0.24, 0.064, 0.107, M.leather, 0, 0, 0.5),
        box(1.42, 0.018, 0.018, M.string, 0, 0.01, -0.003));
      part.rotation.z = 0.28;
      g.add(part);
      g.position.x = -0.1;
      break;
    }
    case 'crossbow': {
      const stock = sideProfile([
        [0.024, -0.28], [0.072, -0.19], [0.054, -0.022], [0.105, 0.16], [0.088, 0.45],
        [0.083, 0.76], [-0.016, 0.805], [-0.069, 0.70], [-0.10, 0.39], [-0.057, 0.08], [-0.132, -0.22],
      ], 0.134, 0.017, M.walnut);
      const rail = flatProfile([
        [-0.042, 0.19], [-0.045, 0.67], [-0.025, 0.77], [0.025, 0.77], [0.045, 0.67], [0.042, 0.19],
      ], 0.019, 0.008, M.gunmetal);
      rail.position.y = 0.107;
      const boltTip = flatProfile([
        [-0.045, 0.764], [0, 0.837], [0.045, 0.764], [0.018, 0.78], [-0.018, 0.78],
      ], 0.022, 0.006, M.steel);
      boltTip.position.y = 0.133;
      g.add(stock, rail, crossbowLimbs(0.67, 0.694, 0.265, 0.37, M.gunmetal),
        box(0.18, 0.086, 0.113, M.brass, 0, 0.075, 0.678),
        box(0.031, 0.023, 0.46, M.wood, 0, 0.134, 0.55), boltTip);
      break;
    }
    case 'repeater':
    case 'repeater:body': {
      // 連弩：十字弩的同款弩身（深色木、鐵弩臂、較短），上面多一個弩匣與上弦拉桿
      const stock = sideProfile([
        [0.024, -0.26], [0.072, -0.18], [0.054, -0.02], [0.1, 0.15], [0.085, 0.42],
        [0.08, 0.68], [-0.016, 0.72], [-0.066, 0.64], [-0.096, 0.37], [-0.057, 0.08], [-0.128, -0.2],
      ], 0.13, 0.017, M.darkWood);
      const rail = flatProfile([
        [-0.04, 0.17], [-0.043, 0.6], [-0.024, 0.69], [0.024, 0.69], [0.043, 0.6], [0.04, 0.17],
      ], 0.019, 0.008, M.iron);
      rail.position.y = 0.105;
      g.add(stock, rail, crossbowLimbs(0.52, 0.62, 0.21, 0.24, M.iron),
        box(0.16, 0.08, 0.1, M.brass, 0, 0.075, 0.61));
      // 弩匣：木盒＋兩道銅箍，前端露出三支矢頭
      g.add(box(0.1, 0.13, 0.34, M.walnut, 0, 0.19, 0.4),
        box(0.112, 0.142, 0.03, M.brass, 0, 0.19, 0.28),
        box(0.112, 0.142, 0.03, M.brass, 0, 0.19, 0.52));
      for (const y of [0.15, 0.19, 0.23]) g.add(box(0.022, 0.022, 0.05, M.steel, 0, y, 0.585));
      if (id === 'repeater') g.add(makeRepeaterLever()); // 角色手上的連弩另外掛可以動的拉桿
      break;
    }
    case 'handxbow':
      g.add(sideProfile([
        [-0.172, -0.13], [-0.113, -0.117], [0.047, 0.013], [0.082, 0.21], [0.057, 0.403],
        [-0.031, 0.438], [-0.058, 0.245], [-0.07, 0.094], [-0.173, -0.055],
      ], 0.105, 0.016, M.wood), crossbowLimbs(0.322, 0.365, 0.112, 0.19, M.gunmetal),
      box(0.14, 0.058, 0.156, M.brass, 0, 0.056, 0.17));
      break;
    case 'longsword':
      g.add(makeLongsword());
      break;
    case 'spear': {
      const tip = flatProfile([
        [-0.028, 1.69], [-0.064, 1.765], [-0.097, 1.84], [-0.067, 1.941], [0, 2.1],
        [0.067, 1.941], [0.097, 1.84], [0.064, 1.765], [0.028, 1.69],
      ], 0.013, 0.015, M.steel);
      g.add(rod(0.031, 2.25, M.wood, 0.625), rod(0.043, 0.29, M.leather, 0),
        rod(0.047, 0.18, M.gunmetal, 1.68), rod(0.04, 0.064, M.brass, -0.475), tip);
      break;
    }
    case 'dagger': {
      const blade = flatProfile([
        [-0.035, 0.09], [-0.076, 0.17], [-0.08, 0.271], [-0.055, 0.371], [0.021, 0.505],
        [0.055, 0.348], [0.06, 0.22], [0.04, 0.09],
      ], 0.014, 0.013, M.steel);
      const guard = flatProfile([
        [-0.097, 0.122], [-0.105, 0.069], [-0.051, 0.053], [0.07, 0.066],
        [0.16, 0.125], [0.103, 0.137], [0.035, 0.104], [-0.046, 0.099],
      ], 0.033, 0.008, M.brass);
      g.add(rod(0.035, 0.143, M.leather, 0), rod(0.042, 0.045, M.brass, -0.07), guard, blade);
      break;
    }
    // ---------- 變體武器（見 data/weaponVariants.js） ----------
    case 'greatsword':
      g.add(makeGreatsword());
      break;
    case 'saber':
      g.add(makeSaber());
      break;
    case 'poleaxe': {
      // 長柄斧：長柄、一側斧刃、另一側尖鉤、頂端短矛尖（劈砍時整把翻轉，斧刃朝下）
      g.add(rod(0.03, 2.3, M.wood, 0.65), rod(0.042, 0.26, M.leather, 0),
        rod(0.04, 0.06, M.iron, -0.48), rod(0.04, 0.36, M.gunmetal, 1.6),
        flatProfile([
          [0.02, 1.53], [0.12, 1.52], [0.24, 1.42], [0.34, 1.39], [0.385, 1.58], [0.34, 1.77],
          [0.24, 1.75], [0.12, 1.65], [0.02, 1.64],
        ], 0.02, 0.01, M.steel),
        flatProfile([[-0.02, 1.55], [-0.18, 1.59], [-0.02, 1.63]], 0.03, 0.008, M.iron),
        flatProfile([[-0.03, 1.74], [-0.05, 1.84], [0, 2.0], [0.05, 1.84], [0.03, 1.74]], 0.014, 0.012, M.steel));
      break;
    }
    case 'boarspear': {
      // 獵豬矛：比長槍短，寬葉形矛頭下有一根橫檔
      g.add(rod(0.03, 1.85, M.wood, 0.45), rod(0.042, 0.26, M.leather, 0),
        rod(0.04, 0.06, M.brass, -0.47), rod(0.045, 0.16, M.gunmetal, 1.42),
        box(0.32, 0.03, 0.03, M.iron, 0, 0, 1.5),
        flatProfile([
          [-0.03, 1.52], [-0.09, 1.62], [-0.105, 1.72], [-0.06, 1.84], [0, 1.96],
          [0.06, 1.84], [0.105, 1.72], [0.09, 1.62], [0.03, 1.52],
        ], 0.014, 0.015, M.steel));
      break;
    }
    case 'stiletto': {
      // 破甲錐：細長三稜錐、小十字護手、圓頭
      const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.034, 8, 6), M.brass);
      pommel.position.z = -0.085;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.44, 3), M.steel);
      spike.rotation.x = Math.PI / 2;
      spike.position.z = 0.31;
      g.add(pommel, rod(0.03, 0.13, M.darkWood, 0), box(0.16, 0.024, 0.024, M.brass, 0, 0, 0.075), spike);
      break;
    }
    case 'skinner': {
      // 剝皮刀：骨柄、寬而上翹的刀腹
      g.add(rod(0.036, 0.15, M.bone, 0), rod(0.04, 0.03, M.brass, -0.08), box(0.08, 0.04, 0.03, M.brass, 0, 0, 0.085),
        flatProfile([
          [-0.035, 0.09], [-0.08, 0.15], [-0.1, 0.25], [-0.09, 0.34], [-0.045, 0.41], [0.03, 0.44],
          [0.045, 0.37], [0.04, 0.2], [0.035, 0.09],
        ], 0.012, 0.011, M.steel));
      break;
    }
    case 'carbine': {
      // 騎兵短銃：燧發長槍的短版，銅箍、側邊掛環
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 12), M.brass);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(0.085, 0.02, 0.12);
      g.add(sideProfile([
        [0.012, -0.3], [0.043, -0.24], [0.034, -0.07], [0.063, 0.12], [0.035, 0.3], [0.01, 0.5],
        [-0.035, 0.53], [-0.059, 0.33], [-0.084, 0.11], [-0.068, -0.03], [-0.11, -0.14], [-0.165, -0.3],
      ], 0.115, 0.014, M.walnut),
      rod(0.033, 0.8, M.gunmetal, 0.46, 0.055), box(0.14, 0.087, 0.2, M.iron, 0, 0.05, 0.15),
      box(0.1, 0.1, 0.035, M.brass, 0, 0.04, 0.45), rod(0.023, 0.012, M.recess, 0.866, 0.055),
      box(0.012, 0.02, 0.2, M.brass, 0.07, 0.02, 0.15), ring);
      break;
    }
    case 'deerrifle': {
      // 獵鹿步槍：木托包到槍口附近、銀色長槍管、上方望遠瞄具、前護木前端一圈皮革護墊
      g.add(sideProfile([
        [0.018, -0.36], [0.05, -0.28], [0.04, -0.06], [0.06, 0.12], [0.035, 0.95], [-0.025, 0.98],
        [-0.05, 0.6], [-0.06, 0.14], [-0.075, 0.02], [-0.13, -0.15], [-0.19, -0.36],
      ], 0.11, 0.014, M.walnut),
      rod(0.03, 1.2, M.steel, 0.7, 0.06), rod(0.022, 0.012, M.recess, 1.305, 0.06),
      box(0.13, 0.085, 0.12, M.leather, 0, 0.004, 0.84),
      box(0.1, 0.09, 0.26, M.iron, 0, 0.065, 0.17), rod(0.022, 0.24, M.steel, 0.29, 0.135),
      rod(0.03, 0.42, M.iron, 0.27, 0.19), rod(0.038, 0.06, M.iron, 0.06, 0.19), rod(0.042, 0.07, M.iron, 0.49, 0.19),
      rod(0.03, 0.01, M.recess, 0.53, 0.19),
      box(0.03, 0.06, 0.03, M.brass, 0, 0.14, 0.14), box(0.03, 0.06, 0.03, M.brass, 0, 0.14, 0.38));
      const handle = box(0.12, 0.018, 0.018, M.steel, 0.08, 0.09, 0.12);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), M.steel);
      knob.position.set(0.145, 0.09, 0.12);
      g.add(handle, knob);
      break;
    }
    case 'lightrifle': {
      // 輕型拉栓槍：短槍管、深色木托、下方方形彈匣、皮背帶
      g.add(sideProfile([
        [0.018, -0.3], [0.05, -0.23], [0.036, -0.05], [0.058, 0.12], [0.03, 0.5],
        [-0.03, 0.53], [-0.055, 0.14], [-0.07, 0.02], [-0.115, -0.12], [-0.17, -0.3],
      ], 0.105, 0.014, M.darkWood),
      rod(0.027, 0.85, M.gunmetal, 0.5, 0.06), rod(0.02, 0.012, M.recess, 0.93, 0.06),
      box(0.1, 0.09, 0.24, M.iron, 0, 0.065, 0.16), rod(0.02, 0.22, M.gunmetal, 0.27, 0.13),
      box(0.065, 0.11, 0.11, M.gunmetal, 0, -0.06, 0.2), box(0.022, 0.012, 0.7, M.leather, 0, -0.12, 0.1));
      const handle = box(0.11, 0.018, 0.018, M.gunmetal, 0.075, 0.09, 0.1);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 6), M.gunmetal);
      knob.position.set(0.135, 0.09, 0.1);
      g.add(handle, knob);
      break;
    }
    case 'boatgun': {
      // 船用喇叭槍：更長的黃銅槍管、鐵箍、特大喇叭口
      g.add(sideProfile([
        [0.035, -0.29], [0.068, -0.21], [0.05, 0.01], [0.078, 0.2], [0.045, 0.6],
        [-0.062, 0.61], [-0.11, 0.25], [-0.075, 0.03], [-0.112, -0.12], [-0.19, -0.26],
      ], 0.15, 0.016, M.darkWood), rod(0.07, 0.55, M.brass, 0.42),
      rod(0.078, 0.03, M.iron, 0.3), rod(0.078, 0.03, M.iron, 0.6),
      box(0.17, 0.106, 0.2, M.iron, 0, 0.022, 0.23));
      const bell = new THREE.Mesh(new THREE.LatheGeometry([
        new THREE.Vector2(0.065, 0.66), new THREE.Vector2(0.075, 0.8),
        new THREE.Vector2(0.13, 0.95), new THREE.Vector2(0.23, 1.04),
        new THREE.Vector2(0.23, 1.08), new THREE.Vector2(0.17, 1.08),
        new THREE.Vector2(0.12, 0.98), new THREE.Vector2(0.075, 0.88),
      ], 12), M.brass);
      bell.rotation.x = Math.PI / 2;
      g.add(bell, rod(0.075, 0.018, M.recess, 0.86));
      break;
    }
    case 'sawnoff': {
      // 短管雙管槍：手槍式握把、鋸短的並排雙管
      g.add(sideProfile([
        [-0.2, -0.2], [-0.12, -0.18], [-0.06, -0.1], [0.05, 0.02], [0.075, 0.18],
        [-0.03, 0.2], [-0.09, 0.09], [-0.13, 0.0], [-0.21, -0.09], [-0.24, -0.16],
      ], 0.15, 0.016, M.wood), box(0.2, 0.1, 0.16, M.iron, 0, 0.02, 0.17));
      for (const x of [-0.062, 0.062]) {
        const barrel = rod(0.048, 0.36, M.gunmetal, 0.42, 0.056);
        const face = rod(0.034, 0.013, M.recess, 0.6, 0.056);
        barrel.position.x = face.position.x = x;
        g.add(barrel, face);
      }
      break;
    }
    case 'twinpistol': {
      // 雙管手槍：上下兩根槍管、加高的銅槍機
      g.add(sideProfile([
        [-0.218, -0.23], [-0.136, -0.20], [-0.07, -0.13], [0.046, 0.015], [0.06, 0.25],
        [0.005, 0.29], [-0.057, 0.25], [-0.067, 0.08], [-0.122, 0.018], [-0.204, -0.105], [-0.238, -0.18],
      ], 0.099, 0.017, M.walnut),
      box(0.128, 0.11, 0.13, M.brass, 0, 0.06, 0.13),
      rod(0.042, 0.355, M.gunmetal, 0.251, 0.045), rod(0.042, 0.355, M.gunmetal, 0.251, 0.125),
      rod(0.026, 0.012, M.recess, 0.43, 0.045), rod(0.026, 0.012, M.recess, 0.43, 0.125));
      break;
    }
    case 'duelpistol': {
      // 決鬥手槍：細長的八角槍管、槍口銅環、修長的握把
      g.add(sideProfile([
        [-0.22, -0.24], [-0.14, -0.21], [-0.07, -0.13], [0.04, 0.01], [0.05, 0.3],
        [0.005, 0.34], [-0.05, 0.3], [-0.06, 0.08], [-0.12, 0.015], [-0.2, -0.11], [-0.24, -0.19],
      ], 0.09, 0.016, M.walnut),
      box(0.11, 0.06, 0.12, M.steel, 0, 0.04, 0.12),
      rod(0.036, 0.52, M.gunmetal, 0.33, 0.055), rod(0.042, 0.02, M.brass, 0.58, 0.055),
      rod(0.024, 0.012, M.recess, 0.593, 0.055), box(0.012, 0.02, 0.02, M.brass, 0, 0.1, 0.55),
      box(0.07, 0.05, 0.05, M.brass, 0, -0.23, -0.22));
      break;
    }
    case 'recurve': {
      // 反曲獵弓：比長弓短，弓梢往前反彎
      const part = new THREE.Group();
      for (const side of [-1, 1]) {
        const shape = [
          [0, 0.45], [0.15, 0.43], [0.3, 0.33], [0.41, 0.16], [0.45, 0.05], [0.5, 0.05], [0.55, 0.13],
          [0.53, 0.155], [0.49, 0.1], [0.47, 0.1], [0.44, 0.2], [0.33, 0.39], [0.16, 0.5], [0, 0.52],
        ].map(([x, z]) => [x * side, z]);
        part.add(flatProfile(shape, 0.04, 0.008, M.darkWood));
      }
      part.add(box(0.2, 0.06, 0.1, M.leather, 0, 0, 0.47),
        box(0.92, 0.018, 0.018, M.string, 0, 0.01, 0.045));
      part.rotation.z = 0.28;
      g.add(part);
      g.position.x = -0.1;
      break;
    }
    case 'warbow': {
      // 戰弓：比長弓更長更粗，握把纏繩、弓梢套角
      const part = new THREE.Group();
      for (const side of [-1, 1]) {
        const shape = [
          [0, 0.46], [0.17, 0.45], [0.35, 0.38], [0.51, 0.25], [0.65, 0.07], [0.72, -0.015],
          [0.67, 0.12], [0.545, 0.29], [0.39, 0.43], [0.18, 0.52], [0, 0.54],
        ].map(([x, z]) => [x * 1.15 * side, z]);
        part.add(flatProfile(shape, 0.055, 0.009, M.wood),
          box(0.06, 0.06, 0.06, M.bone, 0.8 * side, 0, 0.02));
      }
      part.add(box(0.26, 0.075, 0.12, M.leather, 0, 0, 0.5),
        box(0.03, 0.08, 0.13, M.string, -0.1, 0, 0.5), box(0.03, 0.08, 0.13, M.string, 0.1, 0, 0.5),
        box(1.64, 0.02, 0.02, M.string, 0, 0.01, -0.003));
      part.rotation.z = 0.28;
      g.add(part);
      g.position.x = -0.1;
      break;
    }
    case 'heavyxbow': {
      // 重弩：粗壯弩身、鋼製寬弩臂、前端踏環、尾端絞盤
      const stock = sideProfile([
        [0.024, -0.3], [0.08, -0.2], [0.06, -0.02], [0.115, 0.17], [0.098, 0.48],
        [0.093, 0.82], [-0.018, 0.87], [-0.075, 0.75], [-0.11, 0.42], [-0.062, 0.09], [-0.14, -0.24],
      ], 0.15, 0.018, M.walnut);
      const rail = flatProfile([
        [-0.045, 0.2], [-0.048, 0.72], [-0.028, 0.83], [0.028, 0.83], [0.048, 0.72], [0.045, 0.2],
      ], 0.02, 0.008, M.iron);
      rail.position.y = 0.117;
      const boltTip = flatProfile([
        [-0.05, 0.82], [0, 0.9], [0.05, 0.82], [0.02, 0.84], [-0.02, 0.84],
      ], 0.024, 0.006, M.steel);
      boltTip.position.y = 0.143;
      g.add(stock, rail, crossbowLimbs(0.8, 0.75, 0.3, 0.4, M.steel),
        box(0.22, 0.1, 0.13, M.iron, 0, 0.08, 0.74), box(0.035, 0.026, 0.5, M.wood, 0, 0.144, 0.59), boltTip,
        // 踏環
        box(0.02, 0.02, 0.16, M.iron, -0.08, 0.02, 0.93), box(0.02, 0.02, 0.16, M.iron, 0.08, 0.02, 0.93),
        box(0.18, 0.02, 0.02, M.iron, 0, 0.02, 1.01),
        // 絞盤：橫軸＋兩側搖把
        box(0.3, 0.05, 0.05, M.iron, 0, 0.06, -0.26),
        box(0.02, 0.02, 0.12, M.iron, -0.15, 0.06, -0.31), box(0.02, 0.02, 0.12, M.iron, 0.15, 0.06, -0.31));
      break;
    }
    case 'twinhandxbow': {
      // 雙臂手弩：上下疊兩組弩臂、加大的銅機匣
      const upper = crossbowLimbs(0.322, 0.365, 0.112, 0.19, M.gunmetal);
      upper.position.y = 0.075;
      g.add(sideProfile([
        [-0.172, -0.13], [-0.113, -0.117], [0.047, 0.013], [0.082, 0.21], [0.057, 0.403],
        [-0.031, 0.438], [-0.058, 0.245], [-0.07, 0.094], [-0.173, -0.055],
      ], 0.105, 0.016, M.darkWood), crossbowLimbs(0.322, 0.365, 0.112, 0.19, M.gunmetal), upper,
      box(0.14, 0.13, 0.17, M.brass, 0, 0.09, 0.17));
      break;
    }
    // ---------- 神工武器 ----------
    case 'knightsword':
      g.add(makeKnightsword());
      break;
    case 'gildeddouble': {
      // 鎏金雙管：深紅木托、整塊金機匣、烤藍雙管配金箍、金托底板
      g.add(sideProfile([
        [0.026, -0.33], [0.058, -0.24], [0.049, -0.07], [0.078, 0.13], [0.045, 0.62],
        [-0.025, 0.66], [-0.105, 0.23], [-0.078, -0.025], [-0.142, -0.13], [-0.16, -0.33],
      ], 0.163, 0.016, M.redwood), box(0.24, 0.115, 0.24, M.gold, 0, 0.018, 0.22),
      box(0.185, 0.2, 0.03, M.gold, 0, -0.066, -0.345), box(0.19, 0.07, 0.05, M.gold, 0, 0.0, 0.64),
      box(0.022, 0.03, 0.62, M.gold, 0, 0.108, 0.66));
      for (const x of [-0.068, 0.068]) {
        const cock = box(0.028, 0.075, 0.03, M.steel, x, 0.105, 0.13);
        cock.rotation.x = -0.4;
        g.add(cock);
        for (const p of [rod(0.051, 0.79, M.blued, 0.64, 0.056), rod(0.057, 0.03, M.gold, 0.42, 0.056),
          rod(0.057, 0.04, M.gold, 1.02, 0.056), rod(0.037, 0.013, M.recess, 1.037, 0.056)]) {
          p.position.x = x;
          g.add(p);
        }
      }
      break;
    }
    case 'hornbow': {
      // 角木長弓：黑角弓身、內側貼白骨、弓梢大幅反翹並套金
      const part = new THREE.Group();
      for (const side of [-1, 1]) {
        const at = (pts) => pts.map(([x, z]) => [x * side, z]);
        part.add(flatProfile(at([
          [0, 0.44], [0.18, 0.45], [0.36, 0.36], [0.5, 0.19], [0.6, 0.04], [0.68, 0.03], [0.79, 0.19],
          [0.755, 0.215], [0.67, 0.115], [0.63, 0.12], [0.555, 0.26], [0.4, 0.45], [0.19, 0.54], [0, 0.52],
        ]), 0.046, 0.009, M.horn),
        flatProfile(at([[0.1, 0.452], [0.19, 0.446], [0.36, 0.356], [0.5, 0.186], [0.585, 0.055],
          [0.6, 0.085], [0.515, 0.222], [0.37, 0.395], [0.19, 0.485], [0.1, 0.485]]), 0.06, 0.006, M.bone),
        box(0.07, 0.066, 0.05, M.gold, 0.755 * side, 0, 0.18), box(0.035, 0.075, 0.115, M.gold, 0.13 * side, 0, 0.495));
      }
      part.add(box(0.2, 0.07, 0.112, M.redwood, 0, 0, 0.485), box(1.3, 0.018, 0.018, M.string, 0, 0.01, 0.022));
      part.rotation.z = 0.28;
      g.add(part);
      g.position.x = -0.1;
      break;
    }
    case 'royalrifle': {
      // 王室拉栓槍：黑檀木托鑲金線、金機匣、烤藍長槍管、金拉栓球與槍口環
      g.add(sideProfile([
        [0.018, -0.36], [0.052, -0.27], [0.036, -0.06], [0.06, 0.12], [0.032, 0.74],
        [-0.03, 0.78], [-0.058, 0.14], [-0.07, 0.02], [-0.125, -0.15], [-0.19, -0.36],
      ], 0.11, 0.014, M.blackStock),
      rod(0.031, 1.2, M.blued, 0.68, 0.06), box(0.112, 0.095, 0.28, M.gold, 0, 0.066, 0.18),
      rod(0.024, 0.24, M.steel, 0.3, 0.138), box(0.132, 0.19, 0.028, M.gold, 0, -0.085, -0.37),
      box(0.13, 0.1, 0.035, M.gold, 0, 0.03, 0.5), box(0.13, 0.09, 0.035, M.gold, 0, 0.03, 0.75),
      rod(0.041, 0.05, M.gold, 1.26, 0.06), rod(0.022, 0.012, M.recess, 1.285, 0.06),
      box(0.02, 0.05, 0.03, M.gold, 0, 0.11, 1.22), box(0.142, 0.014, 0.2, M.gold, 0, -0.03, -0.2),
      box(0.06, 0.07, 0.12, M.gold, 0, -0.07, 0.2));
      const handle = box(0.12, 0.02, 0.02, M.steel, 0.08, 0.09, 0.12);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.034, 10, 8), M.gold);
      knob.position.set(0.15, 0.09, 0.12);
      g.add(handle, knob);
      break;
    }
    case 'royalpistol': {
      // 王室決鬥槍：白骨握把、上下兩根烤藍長槍管、金槍機與藍寶石握把底
      g.add(sideProfile([
        [-0.22, -0.24], [-0.14, -0.21], [-0.07, -0.13], [0.04, 0.01], [0.05, 0.3],
        [0.005, 0.34], [-0.05, 0.3], [-0.06, 0.08], [-0.12, 0.015], [-0.2, -0.11], [-0.24, -0.19],
      ], 0.095, 0.016, M.bone),
      box(0.13, 0.12, 0.15, M.gold, 0, 0.065, 0.12),
      rod(0.036, 0.48, M.blued, 0.32, 0.045), rod(0.036, 0.48, M.blued, 0.32, 0.12),
      box(0.095, 0.16, 0.03, M.gold, 0, 0.082, 0.55), box(0.09, 0.15, 0.025, M.gold, 0, 0.075, 0.33),
      rod(0.023, 0.012, M.recess, 0.566, 0.045), rod(0.023, 0.012, M.recess, 0.566, 0.12),
      box(0.105, 0.05, 0.075, M.gold, 0, -0.225, -0.21));
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.03, 0), M.sapphire);
      gem.position.set(0, -0.262, -0.225);
      g.add(gem);
      break;
    }
    default:
      break;
  }
  return g;
}

// 武器零件一起移動。同材質合成一個網格，戰局和角色共用其幾何。
const weaponModels = new Map();

export function makeWeaponMesh(id) {
  // Boss 武器：原型武器加上專屬外裝
  const look = BOSS_WEAPON_LOOKS[id];
  if (look?.deco) return makeWeaponMesh(look.base).add(look.deco());
  if (!weaponModels.has(id)) {
    const parts = look?.build ? look.build() : buildWeaponMesh(id);
    parts.updateMatrixWorld(true);
    const groups = new Map();
    parts.traverse((part) => {
      if (!part.isMesh) return;
      const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
      geometry.applyMatrix4(part.matrixWorld);
      if (geometry !== part.geometry) part.geometry.dispose();
      if (!groups.has(part.material)) groups.set(part.material, []);
      groups.get(part.material).push(geometry);
    });
    const model = new THREE.Group();
    for (const [material, geometries] of groups) {
      const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries);
      if (geometries.length > 1) for (const part of geometries) part.dispose();
      geometry.userData.shared = true;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      model.add(mesh);
    }
    weaponModels.set(id, model);
  }
  const model = weaponModels.get(id).clone();
  if (look?.mechanism) {
    const mechanism = look.mechanism();
    mechanism.name = '武器活動零件';
    model.add(mechanism);
  }
  return model;
}

const FOOT_X = 0.20;
const FOOT_Y = 0.18 - CENTER_Y;
const FOOT_Z = 0.05;
const boot = sideProfile([
  [-0.15, -0.15], [0.105, -0.142], [0.154, -0.074], [0.134, 0.058],
  [0.045, 0.112], [0.017, 0.227], [-0.035, 0.252], [-0.15, 0.207],
], 0.20, 0.016, M.leather);
boot.updateMatrix();
const bootGeometry = boot.geometry.applyMatrix4(boot.matrix);
bootGeometry.userData.shared = true;

/**
 * 角色結構：
 *   group（腳底，負責位置與朝向）
 *   ├─ inner（上半身與武器，可以獨立扭轉）
 *   └─ feet（跟著角色朝向，翻滾時和上半身同步）
 */
export function makeCharacter(color, role) {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  inner.position.y = CENTER_Y;
  const feet = new THREE.Group();
  feet.position.y = CENTER_Y;
  const boots = [-FOOT_X, FOOT_X].map((x) => {
    const mesh = new THREE.Mesh(bootGeometry, M.leather);
    mesh.position.set(x, FOOT_Y, FOOT_Z);
    mesh.castShadow = true;
    return mesh;
  });
  feet.add(...boots);
  g.add(inner, feet);
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.7 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.31, 0.78, 7), bodyMat);
  body.position.y = 0.63 - CENTER_Y;
  // 頭與帽簷（戴頭盔時帽簷藏起來，見 setArmorModel）；盔甲外觀另外掛上
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 6), bodyMat);
  head.position.y = 1.29 - CENTER_Y;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 8), M.leather);
  brim.position.set(0, 1.21 - CENTER_Y, 0.04);
  brim.userData.hat = true;
  inner.add(body, head, brim);
  if (role === 'player') {
    const pack = box(0.53, 0.63, 0.24, M.wood, -0.12, 0.9 - CENTER_Y, -0.32);
    pack.rotation.z = -0.17;
    inner.add(pack);
  } else if (role === 'captain') {
    inner.add(box(0.56, 0.64, 0.2, bodyMat, 0, 0.79 - CENTER_Y, -0.3)); // 背後的披肩
  }
  for (const mesh of inner.children) mesh.castShadow = true;
  const pivot = new THREE.Group();
  pivot.position.set(0.24, 1.0 - CENTER_Y, 0.15);
  inner.add(pivot);
  g.userData = {
    inner, feet, boots, gait: { phase: 0, x: 0, z: 0 }, pivot, bodyMat, weaponId: null, weaponMesh: null,
  };
  return g;
}

// =========================================================
//  盔甲外觀（共用幾何與材質，掛在角色的 inner 上）
// =========================================================
const HEAD_Y = 1.29 - CENTER_Y;
const BODY_Y = 0.63 - CENTER_Y;
const AM = {};      // 盔甲材質
const ARMOR_LOOKS = {}; // look → () => Mesh[]（每次建立新的 Mesh，幾何與材質共用）
function armorMat(key, color, roughness, metalness = 0, emissive = 0) {
  if (!AM[key]) {
    AM[key] = new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive });
    AM[key].userData.shared = true;
  }
  return AM[key];
}
const GEO = new Map();
/** 共用幾何（依 key 快取） */
function geo(key, make) {
  let g = GEO.get(key);
  if (!g) { g = make(); g.userData.shared = true; GEO.set(key, g); }
  return g;
}
function piece(g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.castShadow = true;
  return mesh;
}
const torso = (r1, r2, h) => geo(`torso${r1},${r2},${h}`, () => new THREE.CylinderGeometry(r1, r2, h, 9));
const pauldron = (r) => geo(`pauldron${r}`, () => new THREE.SphereGeometry(r, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2));
const cap = (r, k = 0.5) => geo(`cap${r},${k}`, () => new THREE.SphereGeometry(r, 10, 7, 0, Math.PI * 2, 0, Math.PI * k));

Object.assign(ARMOR_LOOKS, {
  // ---- 胸甲 ----
  leather: () => {
    const m = armorMat('leather', 0x7a5232, 0.85);
    return [
      piece(torso(0.43, 0.35, 0.56), m, 0, BODY_Y + 0.08, 0),
      piece(torso(0.37, 0.37, 0.07), armorMat('belt', 0x2e1d12, 0.8), 0, BODY_Y - 0.2, 0),
    ];
  },
  studded: () => {
    const m = armorMat('studded', 0x4b3322, 0.8);
    const stud = armorMat('stud', 0xc9a24a, 0.35, 0.7);
    const g = geo('stud', () => new THREE.SphereGeometry(0.035, 5, 4));
    const out = [piece(torso(0.44, 0.35, 0.58), m, 0, BODY_Y + 0.08, 0)];
    for (const side of [-1, 1]) {
      out.push(piece(pauldron(0.17), m, side * 0.36, BODY_Y + 0.36, 0, 0, 0, -side * 0.3));
      for (const z of [-0.08, 0.08]) out.push(piece(g, stud, side * 0.36, BODY_Y + 0.52, z));
    }
    for (const a of [-0.5, 0, 0.5]) out.push(piece(g, stud, Math.sin(a) * 0.44, BODY_Y + 0.3, Math.cos(a) * 0.44));
    return out;
  },
  chain: () => {
    const m = armorMat('chain', 0x7c838b, 0.7, 0.3);
    return [
      piece(torso(0.44, 0.37, 0.7), m, 0, BODY_Y + 0.02, 0),
      piece(torso(0.3, 0.42, 0.14), m, 0, BODY_Y + 0.42, 0), // 鎖子護頸
    ];
  },
  plate: () => {
    const m = armorMat('plate', 0xd6dae0, 0.35, 0.4);
    const out = [
      piece(torso(0.46, 0.37, 0.6), m, 0, BODY_Y + 0.08, 0),
      piece(torso(0.39, 0.39, 0.06), armorMat('plateTrim', 0x8a6a2e, 0.4, 0.7), 0, BODY_Y - 0.2, 0),
    ];
    for (const side of [-1, 1]) out.push(piece(pauldron(0.22), m, side * 0.38, BODY_Y + 0.36, 0, 0, 0, -side * 0.35));
    return out;
  },
  robe: () => {
    const m = armorMat('robe', 0xc7cde0, 0.6, 0.1, 0x1a2030);
    const trim = armorMat('robeTrim', 0xe2e6f0, 0.25, 0.8, 0x223355);
    return [
      piece(torso(0.42, 0.5, 0.9), m, 0, BODY_Y - 0.04, 0),
      piece(torso(0.44, 0.44, 0.05), trim, 0, BODY_Y + 0.36, 0),
      piece(torso(0.51, 0.51, 0.05), trim, 0, BODY_Y - 0.45, 0),
    ];
  },
  // ---- 頭盔 ----
  cap: () => [piece(cap(0.285, 0.5), armorMat('cap', 0x7a5232, 0.85), 0, HEAD_Y + 0.02, 0)],
  iron: () => {
    const m = armorMat('ironHelm', 0x9aa0a8, 0.45, 0.4);
    return [
      piece(cap(0.295, 0.52), m, 0, HEAD_Y + 0.01, 0),
      piece(torso(0.31, 0.31, 0.05), m, 0, HEAD_Y + 0.02, 0),
      piece(geo('nasal', () => new THREE.BoxGeometry(0.05, 0.2, 0.05)), m, 0, HEAD_Y - 0.04, 0.29),
    ];
  },
  great: () => {
    const m = armorMat('greatHelm', 0xd6dae0, 0.35, 0.4);
    return [
      piece(torso(0.3, 0.31, 0.46), m, 0, HEAD_Y + 0.02, 0),
      piece(cap(0.3, 0.3), m, 0, HEAD_Y + 0.2, 0),
      piece(geo('visor', () => new THREE.BoxGeometry(0.34, 0.04, 0.04)), armorMat('visor', 0x111216, 0.9), 0, HEAD_Y + 0.06, 0.3),
      piece(geo('crest', () => new THREE.BoxGeometry(0.05, 0.08, 0.42)), armorMat('crest', 0xa3202c, 0.8), 0, HEAD_Y + 0.31, 0),
    ];
  },
  circlet: () => [
    piece(geo('circlet', () => new THREE.TorusGeometry(0.27, 0.028, 6, 18)), armorMat('silver', 0xdde2ec, 0.25, 0.9), 0, HEAD_Y + 0.1, 0, Math.PI / 2),
    piece(geo('gem', () => new THREE.OctahedronGeometry(0.06)), armorMat('gem', 0x6fb0ff, 0.2, 0.3, 0x2050a0), 0, HEAD_Y + 0.12, 0.27),
  ],
});

/**
 * 依盔甲 [胸甲, 頭盔] 換上外觀；戴頭盔時藏起帽子（帽簷、陣營的帽子、頭巾、兜帽），披風保留。
 * 盔甲物品的 id 對應 armor.js 的 ARMOR[id].look。
 */
export function setArmorModel(char, armor) {
  const u = char.userData;
  if (u.armorGroup) u.inner.remove(u.armorGroup);
  const g = new THREE.Group();
  let helmet = false;
  for (const it of armor || []) {
    const def = it && ARMOR_DEFS[it.id];
    const make = def && ARMOR_LOOKS[def.look];
    if (!make) continue;
    g.add(...make());
    if (def.slot === 'head') helmet = true;
  }
  u.inner.add(g);
  u.armorGroup = g;
  u.inner.traverse((o) => { if (o.userData.hat) o.visible = !helmet; });
}

export function poseFeet(char, dt = 0, dx = 0, dz = 0, roll = 0) {
  const { feet, boots, gait } = char.userData;
  const distance = Math.hypot(dx, dz);
  const speed = dt > 0 ? distance / dt : 0;
  let targetX = 0, targetZ = 0;
  if (speed > 0.08) {
    const c = Math.cos(char.rotation.y), s = Math.sin(char.rotation.y);
    const stride = Math.min(1.15, speed / 4) / distance;
    targetX = (c * dx - s * dz) * stride;
    targetZ = (s * dx + c * dz) * stride;
    const cycle = 1.85 + 0.16 * speed;
    gait.phase = (gait.phase + distance / cycle * Math.PI * 2) % (Math.PI * 2);
  }

  const blend = dt > 0 ? 1 - Math.exp(-22 * dt) : 1;
  gait.x += (targetX - gait.x) * blend;
  gait.z += (targetZ - gait.z) * blend;
  feet.rotation.x = roll;
  const swing = Math.cos(gait.phase);
  const lift = -Math.sin(gait.phase) * Math.hypot(gait.x, gait.z) * 0.18;
  const stance = FOOT_X + 0.04 * Math.abs(gait.x);
  for (let i = 0; i < boots.length; i++) {
    const side = i === 0 ? -1 : 1;
    boots[i].position.set(side * (stance + 0.13 * swing * gait.x),
      FOOT_Y + Math.max(0, side * lift), FOOT_Z + side * 0.30 * swing * gait.z);
  }
}

export function setWeaponModel(char, id) {
  const u = char.userData;
  if (u.weaponId === id) return;
  if (u.weaponMesh) u.pivot.remove(u.weaponMesh);
  u.weaponMesh = id ? makeWeaponMesh(id) : null;
  if (u.weaponMesh) u.pivot.add(u.weaponMesh);
  u.weaponId = id;
}

const easeOut = (x) => 1 - (1 - x) ** 3;
const SWEEP_TIME = 0.07; // 出刀那一揮的秒數，與揮砍特效一致

/**
 * 揮砍動畫：前搖把武器拉到一側、身體跟著扭；出刀時快速掃到另一側；收刀慢慢回正。
 * 奇數段與偶數段方向相反（正手、反手）。
 */
export function poseWeapon(char, pose) {
  const u = char.userData;
  const p = u.pivot;
  p.rotation.set(0, 0, 0);
  p.position.z = 0.15;
  u.inner.rotation.y = 0;
  if (!pose) return;
  const side = pose.step % 2 === 0 ? 1 : -1;
  if (pose.s.width) {
    // 突刺：後拉 → 刺出 → 收回，身體跟著往前送
    if (pose.phase === 'windup') {
      p.position.z = 0.15 - 0.4 * easeOut(pose.k);
      u.inner.rotation.y = 0.25 * pose.k;
    } else {
      const q = Math.min(1, (pose.k * pose.s.recover) / SWEEP_TIME);
      p.position.z = q < 1 ? -0.25 + 1.0 * easeOut(q) : 0.75 - 0.6 * ((pose.k * pose.s.recover - SWEEP_TIME) / Math.max(0.01, pose.s.recover - SWEEP_TIME));
      u.inner.rotation.y = 0.25 * (1 - easeOut(q));
    }
    return;
  }
  const A = (pose.s.arc || 1.5) / 2 + 0.35; // 揮幅：比判定範圍再大一點
  const twist = pose.s.heavy ? 0.45 : 0.3;
  if (pose.phase === 'windup') {
    const e = easeOut(pose.k);
    p.rotation.y = side * A * e;
    p.rotation.z = side * 0.35 * e; // 劍身稍微立起
    u.inner.rotation.y = side * twist * e;
  } else {
    const tt = pose.k * pose.s.recover;
    if (tt < SWEEP_TIME) {
      const e = easeOut(tt / SWEEP_TIME);
      p.rotation.y = side * A * (1 - 2 * e);
      p.rotation.z = side * 0.35 * (1 - 2 * e);
      u.inner.rotation.y = side * twist * (1 - 2 * e);
    } else {
      const r = 1 - easeOut((tt - SWEEP_TIME) / Math.max(0.01, pose.s.recover - SWEEP_TIME));
      p.rotation.y = -side * A * r;
      p.rotation.z = -side * 0.35 * r;
      u.inner.rotation.y = -side * twist * r;
    }
  }
}

/** 槍口在世界座標的位置 */
export function muzzleOf(pos, yaw, out = new THREE.Vector3()) {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  return out.set(pos.x + s * 0.9 + c * 0.24, (pos.y || 0) + 1.0, pos.z + c * 0.9 - s * 0.24);
}

/** 近戰範圍形狀（平放在地上，+z 朝前）：扇形或長條 */
export function makeMeleeShape(step, color, opacity) {
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  let mesh;
  if (step.width) {
    mesh = new THREE.Mesh(new THREE.PlaneGeometry(step.width, step.range), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.z = step.range / 2;
  } else {
    mesh = new THREE.Mesh(new THREE.RingGeometry(0.3, step.range, 24, 1, -Math.PI / 2 - step.arc / 2, step.arc), mat);
    mesh.rotation.x = -Math.PI / 2;
  }
  mesh.position.y = 0.05;
  mesh.renderOrder = 5;
  return mesh;
}

/** 火槍手瞄準時的紅色預警線（長度 1，由外部縮放） */
export function makeAimLine() {
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, 0.04, 1),
    new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  m.visible = false;
  return m;
}

const indicatorTex = {};
function textTexture(ch, color) {
  const key = ch + color;
  if (indicatorTex[key]) return indicatorTex[key];
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d');
  c.font = 'bold 54px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.lineWidth = 6;
  c.strokeStyle = '#000';
  c.strokeText(ch, 32, 34);
  c.fillStyle = color;
  c.fillText(ch, 32, 34);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.shared = true;
  return (indicatorTex[key] = t);
}

/** 敵人頭上的 ! / ? 提示 */
export function makeIndicator() {
  // 一開始就帶貼圖：之後只換貼圖，不必因「有沒有貼圖」重新編譯著色器
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture('?', '#ffd34d'), depthTest: false, transparent: true }));
  sp.scale.set(0.9, 0.9, 0.9);
  sp.position.y = 2.3;
  sp.renderOrder = 10;
  sp.visible = false;
  sp.userData.set = (mode) => {
    if (!mode) { sp.visible = false; return; }
    sp.visible = true;
    const tex = mode === 'alert' ? textTexture('!', '#ffd34d') : mode === 'combat' ? textTexture('!', '#ff4d4d') : textTexture('?', '#ffd34d');
    sp.material.map = tex;
  };
  return sp;
}
