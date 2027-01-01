import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARMOR as ARMOR_DEFS } from '../data/armor.js';
import { BOSS_WEAPON_LOOKS } from './bossGear.js';
import { M, ball, box, buildWeapon, rod, sideProfile, WEAPON_BUILDERS } from './weaponArt.js';
import './sunSwordArt.js'; // 登記聖劍．豔陽的模型
import { applyModLooks, weaponLook } from './weaponModArt.js';

const CENTER_Y = 0.8; // 翻滾時繞著這個高度旋轉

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
  // 側板銅飾、護木下的導管、槍口的銅箍與托底鉚釘
  for (const side of [-1, 1]) {
    gun.add(box(0.008, 0.02, 0.2, M.brass, side * 0.079, 0.135, 0.1), box(0.008, 0.02, 0.2, M.brass, side * 0.079, -0.018, 0.12));
    for (const z of [0.32, 0.4, 0.48]) gun.add(box(0.01, 0.12, 0.022, M.brass, side * 0.06, 0.088, z));
    gun.add(ball(0.013, M.brass, side * 0.055, 0.0, -0.386), ball(0.013, M.brass, side * 0.055, -0.15, -0.386));
  }
  gun.add(rod(0.024, 0.62, M.brass, 0.86, -0.045), rod(0.032, 0.05, M.blackSteel, 0.56, -0.045), rod(0.032, 0.05, M.blackSteel, 1.15, -0.045),
    box(0.15, 0.03, 0.02, M.brass, 0, -0.032, 1.215), box(0.15, 0.022, 0.05, M.brass, 0, -0.03, 0.26));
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
  // 槍機側板的銀飾與槍托嵌片
  for (const side of [-1, 1]) {
    gun.add(box(0.008, 0.11, 0.12, M.silver, side * 0.095, 0.07, 0.042), box(0.01, 0.045, 0.045, M.brass, side * 0.099, 0.07, 0.042).rotateX(Math.PI / 4),
      box(0.006, 0.05, 0.12, M.silver, side * 0.078, -0.055, -0.27));
  }
  return gun;
}

WEAPON_BUILDERS.rune_gun = () => [makeRuneGun()];
WEAPON_BUILDERS.triple_gun = () => [makeTripleGun()];

// 武器零件一起移動。同材質合成一個網格，戰局和角色共用其幾何。
const weaponModels = new Map();
const partMatrix = new THREE.Matrix4();

/**
 * 武器模型。ref 是武器物品（裝著的配件會改外觀）或武器 id。
 * part 是 ':body' 時用 WEAPON_BUILDERS 裡沒有活動零件的版本（連弩）。
 */
export function makeWeaponMesh(ref, part = '') {
  const worn = weaponLook(ref), { id } = worn;
  const cacheKey = worn.key + part;
  // Boss 武器：原型武器加上專屬外裝
  const look = BOSS_WEAPON_LOOKS[id];
  if (look?.deco) return makeWeaponMesh(look.base).add(look.deco());
  if (!weaponModels.has(cacheKey)) {
    const parts = look?.build ? look.build() : applyModLooks(buildWeapon(id + part), worn);
    parts.updateMatrixWorld(true);
    const owners = new Map([[null, new Map()]]);
    parts.traverse((part) => {
      if (!part.isMesh) return;
      const geometry = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry;
      // 活動零件（weaponArt.js 的 joint）各自合併，幾何存成相對於轉軸的座標
      let owner = part;
      while (owner && !owner.userData.joint) owner = owner.parent;
      geometry.applyMatrix4(owner ? partMatrix.copy(owner.matrixWorld).invert().multiply(part.matrixWorld) : part.matrixWorld);
      if (!owners.has(owner)) owners.set(owner, new Map());
      const groups = owners.get(owner);
      if (geometry !== part.geometry) part.geometry.dispose();
      if (!groups.has(part.material)) groups.set(part.material, []);
      groups.get(part.material).push(geometry);
    });
    const model = new THREE.Group(), holders = new Map([[null, model]]);
    const holderOf = (owner) => {
      if (!holders.has(owner)) {
        const node = new THREE.Group();
        owner.matrixWorld.decompose(node.position, node.quaternion, node.scale);
        node.userData = { ...owner.userData };
        model.add(node);
        holders.set(owner, node);
      }
      return holders.get(owner);
    };
    for (const [owner, groups] of owners) for (const [material, geometries] of groups) {
      const geometry = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries);
      if (geometries.length > 1) for (const part of geometries) part.dispose();
      geometry.userData.shared = true;
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = !material.transparent; // 火焰沒有影子
      holderOf(owner).add(mesh);
    }
    weaponModels.set(cacheKey, model);
  }
  const model = weaponModels.get(cacheKey).clone();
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

/** 預警線的顏色：一般攻擊紅色；會射穿矮掩體的黃色，而且粗一倍 */
export function tintAimLine(line, breaks) {
  line.material.color.setHex(breaks ? 0xffd21f : 0xff3030);
  if (breaks) { line.scale.x *= 2; line.scale.y *= 2; }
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

const AIM_FAN_STEPS = 24; // 預警扇形分幾格，每條邊各自量到牆

/** 霰彈槍瞄準時的紅色預警扇形：原點在槍口、+z 朝前，形狀由 layAimFan 更新 */
export function makeAimFan() {
  const geo = new THREE.BufferGeometry(), index = [];
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((AIM_FAN_STEPS + 2) * 3), 3));
  for (let i = 1; i <= AIM_FAN_STEPS; i++) index.push(0, i, i + 1);
  geo.setIndex(index);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
  m.frustumCulled = false; // 頂點每幀都變，不另外算外框
  m.visible = false;
  return m;
}

/** 把扇形攤成左右各 spread 弧度，slope 是彈道的高低斜率，reach(角度) 回傳那個方向的水平距離 */
export function layAimFan(fan, spread, slope, reach) {
  const { position } = fan.geometry.attributes;
  for (let i = 0; i <= AIM_FAN_STEPS; i++) {
    const a = spread * (i / AIM_FAN_STEPS * 2 - 1), d = reach(a);
    position.setXYZ(i + 1, Math.sin(a) * d, slope * d, Math.cos(a) * d);
  }
  position.needsUpdate = true;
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

/** 敵人頭上的 ! / ? 提示。set 決定內容，show 決定玩家現在看不看得到，兩者都成立才顯示 */
export function makeIndicator() {
  // 一開始就帶貼圖：之後只換貼圖，不必因「有沒有貼圖」重新編譯著色器
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTexture('?', '#ffd34d'), depthTest: false, transparent: true }));
  sp.scale.set(0.9, 0.9, 0.9);
  sp.position.y = 2.3;
  sp.renderOrder = 10;
  sp.visible = false;
  let shown = true, active = false;
  const refresh = () => { sp.visible = shown && active; };
  sp.userData.show = (on) => { shown = on; refresh(); };
  sp.userData.set = (mode) => {
    active = !!mode;
    refresh();
    if (!mode) return;
    const tex = mode === 'alert' ? textTexture('!', '#ffd34d') : mode === 'combat' ? textTexture('!', '#ff4d4d') : textTexture('?', '#ffd34d');
    sp.material.map = tex;
  };
  return sp;
}
