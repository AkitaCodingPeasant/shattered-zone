import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ARMOR as ARMOR_DEFS } from '../data/armor.js';
import { BOSS_WEAPON_LOOKS } from './bossGear.js';

const CENTER_Y = 0.8; // 翻滾時繞著這個高度旋轉

const M = {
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

function bowstring(x, tipZ, centerZ, y) {
  const segments = new THREE.Group();
  const reach = tipZ - centerZ;
  const length = Math.hypot(x, reach);
  for (const side of [-1, 1]) {
    const segment = box(0.018, 0.018, length, M.string, x * side / 2, y, (tipZ + centerZ) / 2);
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

/** 各武器的模型，+z 為武器朝向，原點在握把 */
function buildWeaponMesh(id) {
  const g = new THREE.Group();
  switch (id) {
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
  if (look) return makeWeaponMesh(look.base).add(look.deco());
  if (!weaponModels.has(id)) {
    const parts = buildWeaponMesh(id);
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
  return weaponModels.get(id).clone();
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
