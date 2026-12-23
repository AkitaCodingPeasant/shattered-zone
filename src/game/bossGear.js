import * as THREE from 'three';

/**
 * Boss 專屬裝備的外觀（Boss 模型與一般小人共用）。
 * 座標是小人 inner 的座標（CENTER_Y 與 chibi.js 相同），Boss 模型整體放大時跟著縮放。
 */
const CENTER_Y = 0.8;
export const y = (height) => height - CENTER_Y;
export const material = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const leather = material(0x462b22, 0.93);
export const leatherEdge = material(0x815539, 0.84);
export const brass = material(0xcb9b52, 0.46, 0.48);
export const bluedSteel = material(0x496674, 0.57, 0.48);
export const cloth = new THREE.MeshStandardMaterial({ color: 0xb96a47, roughness: 0.98, side: THREE.DoubleSide });
export const binding = new THREE.MeshStandardMaterial({ color: 0xc38a59, roughness: 0.92, side: THREE.DoubleSide });
export const silver = material(0xc2cdd6, 0.36, 0.58);
export const brightSilver = material(0xe9f0f4, 0.28, 0.48);
export const darkSilver = material(0x78899b, 0.52, 0.51);
export const runeBlue = material(0x61baff, 0.34);
runeBlue.emissive.setHex(0x228aff);
runeBlue.emissiveIntensity = 0.7;

export function mesh(geometry, mat, x, height, z) {
  geometry.userData.shared = true;
  mat.userData.shared = true;
  const part = new THREE.Mesh(geometry, mat);
  part.position.set(x, height, z);
  part.castShadow = true;
  return part;
}

export function plate(points, depth, bevel, mat, x, height, z) {
  const shape = new THREE.Shape(points.map(([px, py]) => new THREE.Vector2(px, py)));
  return mesh(new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1,
  }), mat, x, height, z - depth / 2);
}

export function slab(w, h, d, bevel, mat, x, height, z) {
  return plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
    d, bevel, mat, x, height, z);
}

export function stud(r, mat, x, height, z) {
  return mesh(new THREE.SphereGeometry(r, 8, 5), mat, x, height, z);
}

// 披風由左肩扣到背後，寬度與褶線往下散開。
function capeSurface(start, end, mat) {
  const positions = [], faces = [];
  const across = 18, down = 14;
  for (let row = 0; row <= down; row++) {
    const v = start + (end - start) * row / down;
    for (let col = 0; col <= across; col++) {
      const u = col / across;
      const x = -0.25 + u * 0.36 + v * (-0.31 + u * 0.48);
      const length = 0.77 - 0.20 * u + 0.025 * Math.cos(u * Math.PI * 3);
      const height = y(0.99 - u * 0.09 - v * length);
      const z = -0.09 - 0.35 * Math.sin(v * Math.PI / 2) - 0.14 * Math.sin(u * Math.PI)
        + Math.cos(u * Math.PI * 7) * (0.016 + 0.038 * v);
      positions.push(x, height, z);
      if (row && col) {
        const i = row * (across + 1) + col, prev = i - across - 1;
        faces.push(prev - 1, prev, i, prev - 1, i, i - 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return mesh(geo, mat, 0, 0, 0);
}

export function joshArmor() {
  const group = new THREE.Group();
  const base = mesh(new THREE.CapsuleGeometry(0.273, 0.24, 5, 12), leather, 0, y(0.57), 0);
  base.scale.set(1.02, 1, 0.92);
  group.add(base, capeSurface(0, 0.944, cloth), capeSurface(0.944, 1, binding));
  const shoulder = mesh(new THREE.SphereGeometry(0.146, 12, 8), cloth, -0.259, y(0.9), 0.008);
  shoulder.scale.set(0.96, 0.46, 1.55);
  shoulder.rotation.z = 0.25;
  group.add(shoulder);
  for (let row = 0; row < 3; row++) {
    const width = 0.37 - row * 0.033;
    const band = plate([[-width / 2, 0.025], [-width * 0.44, -0.029], [0, -0.043],
      [width * 0.44, -0.029], [width / 2, 0.025]], 0.023, 0.008, bluedSteel, 0, y(0.74 - row * 0.073), 0.244);
    group.add(band);
    for (const s of [-1, 1]) group.add(stud(0.016, brass, s * width * 0.4, band.position.y, 0.263));
  }
  const strap = slab(0.04, 0.36, 0.027, 0.005, leatherEdge, -0.107, y(0.71), 0.278);
  strap.rotation.z = -0.48;
  const fold = plate([[-0.105, 0.085], [-0.03, 0.1], [0.065, -0.045], [0.045, -0.098], [-0.08, -0.041]],
    0.027, 0.01, cloth, -0.237, y(0.84), 0.22);
  group.add(strap, fold, stud(0.044, brass, -0.187, y(0.829), 0.257), stud(0.022, leather, -0.187, y(0.829), 0.293));
  group.add(slab(0.096, 0.14, 0.073, 0.014, leather, 0.216, y(0.43), 0.138));
  return group;
}

export function joshRepeater() {
  const group = new THREE.Group();
  // 弩匣與弩臂的外裝沿用既有握點與拉桿的活動空間。
  group.add(slab(0.115, 0.124, 0.188, 0.012, brass, 0, 0.185, 0.402));
  for (const side of [-1, 1]) {
    group.add(slab(0.012, 0.064, 0.154, 0.006, bluedSteel, side * 0.071, 0.185, 0.405));
    const limb = slab(0.188, 0.031, 0.067, 0.012, bluedSteel, side * 0.142, 0.115, 0.567);
    limb.rotation.y = side * 0.26;
    group.add(limb, stud(0.025, brass, side * 0.212, 0.122, 0.562));
  }
  group.add(slab(0.117, 0.102, 0.049, 0.01, bluedSteel, 0, -0.024, -0.234));
  return group;
}

export function rune(size, x, height, z) {
  const sign = new THREE.Group();
  const diamond = [[0, size], [-size * 0.61, 0], [0, -size], [size * 0.61, 0]];
  for (let i = 0; i < diamond.length; i++) {
    const [ax, ay] = diamond[i], [bx, by] = diamond[(i + 1) % diamond.length];
    const stroke = mesh(new THREE.BoxGeometry(Math.hypot(bx - ax, by - ay), size * 0.15, 0.007),
      runeBlue, (ax + bx) / 2, (ay + by) / 2, 0);
    stroke.rotation.z = Math.atan2(by - ay, bx - ax);
    sign.add(stroke);
  }
  sign.add(stud(size * 0.19, runeBlue, 0, 0, 0.003));
  sign.position.set(x, height, z);
  return sign;
}

export function ironArmor() {
  const group = new THREE.Group();
  const chest = [[-0.21, 0.19], [0.21, 0.19], [0.26, 0.09], [0.22, -0.11], [0.12, -0.19],
    [-0.12, -0.19], [-0.22, -0.11], [-0.26, 0.09]];
  const shell = mesh(new THREE.CapsuleGeometry(0.28, 0.29, 5, 12), darkSilver, 0, y(0.56), 0);
  shell.scale.set(1.1, 1, 0.94);
  group.add(shell, plate(chest, 0.11, 0.035, silver, 0, y(0.65), 0.21),
    plate(chest.map(([x, h]) => [x * 0.67, h * 0.61]), 0.028, 0.015, brightSilver, 0, y(0.66), 0.298),
    rune(0.069, 0, y(0.66), 0.333));
  for (const side of [-1, 1]) {
    const pauldron = slab(0.208, 0.102, 0.318, 0.044, silver, side * 0.312, y(0.809), -0.014);
    pauldron.rotation.z = side * -0.28;
    const edge = slab(0.172, 0.053, 0.284, 0.027, brightSilver, side * 0.337, y(0.739), -0.01);
    edge.rotation.z = side * -0.26;
    group.add(pauldron, edge);
  }
  group.add(slab(0.324, 0.1, 0.108, 0.023, silver, 0, y(0.42), 0.194));

  return group;
}

// ---------- 給一般小人穿戴（Boss 遺物） ----------
let gear;
const gearParts = () => (gear ??= { joshCloak: joshArmor(), ironPlate: ironArmor(), joshRepeater: joshRepeater() });

/**
 * Boss 胸甲外觀：look → { glove 手套、waist 腰帶半徑（null = 不加陣營腰帶）、build }。
 * 賈許的披風本身就有皮帶與扣環，克西桑特的板甲有自己的腰甲，所以都不加陣營腰帶。
 */
export const BOSS_BODY_LOOKS = {
  joshCloak: { glove: 'leather', waist: null, build: () => [gearParts().joshCloak.clone()] },
  ironPlate: { glove: 'gauntlet', waist: null, build: () => [gearParts().ironPlate.clone()] },
};

function hunterSight() {
  const sight = new THREE.Group();
  const aperture = mesh(new THREE.TorusGeometry(0.035, 0.009, 6, 16), brightSilver, 0, 0.084, 0);
  sight.add(slab(0.029, 0.066, 0.02, 0.004, silver, 0, 0.033, 0), aperture);
  sight.position.set(0, 0.093, 0.32);
  sight.rotation.x = Math.PI / 2;
  return sight;
}

export const LEON_CRANK_CENTER = [0, 0.061, -0.111];
export const LEON_CRANK_RADIUS = 0.088;

function leonCrank() {
  const crank = new THREE.Group();
  crank.position.set(...LEON_CRANK_CENTER);
  for (const side of [-1, 1]) {
    const gear = new THREE.Group();
    const hub = mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.036, 16), darkSilver, 0, 0, 0);
    hub.rotation.z = Math.PI / 2;
    gear.position.x = side * 0.101;
    gear.add(hub);
    for (let i = 0; i < 10; i++) {
      const tooth = slab(0.032, 0.026, 0.024, 0.003, silver, 0, 0.059, 0);
      const a = i * Math.PI / 5;
      tooth.position.set(0, 0.059 * Math.cos(a), 0.059 * Math.sin(a));
      tooth.rotation.x = a;
      gear.add(tooth);
    }
    gear.add(slab(0.035, LEON_CRANK_RADIUS, 0.026, 0.005, silver, side * 0.024, LEON_CRANK_RADIUS / 2, 0),
      slab(0.073, 0.03, 0.03, 0.005, darkSilver, side * 0.066, LEON_CRANK_RADIUS, 0));
    crank.add(gear);
  }
  return crank;
}

function roninBladeSurfaces(steel, silverEdge) {
  const sections = [
    // 刀尖方向、刀背、刃面交界、刃口、半厚度。
    [0.203, -0.059, 0.016, 0.048, 0.016],
    [0.428, -0.064, 0.005, 0.037, 0.016],
    [0.706, -0.083, -0.017, 0.015, 0.015],
    [0.99, -0.12, -0.056, -0.024, 0.013],
    [1.255, -0.168, -0.102, -0.069, 0.01],
  ].map(([z, spine, bevel, edge, thickness]) => [
    [spine, -thickness, z], [bevel, -thickness * 0.38, z], [edge, 0, z],
    [bevel, thickness * 0.38, z], [spine, thickness, z],
  ]);
  const blackFaces = [], silverFaces = [];
  const tip = [-0.151, 0, 1.405];
  const base = sections[0];

  // 銀刃、刀身與刀背共用截面邊界，各面只畫一次。
  for (let side = 0; side < base.length; side++) {
    const next = (side + 1) % base.length;
    const faces = side === 1 || side === 2 ? silverFaces : blackFaces;
    for (let row = 1; row < sections.length; row++) {
      const [prev, curr] = [sections[row - 1], sections[row]];
      faces.push(prev[side], prev[next], curr[side], prev[next], curr[next], curr[side]);
    }
    const last = sections.at(-1);
    faces.push(last[side], last[next], tip);
  }
  blackFaces.push(base[0], base[3], base[1], base[0], base[4], base[3]);
  silverFaces.push(base[1], base[3], base[2]);

  return [[blackFaces, steel], [silverFaces, silverEdge]].map(([faces, mat]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(faces.flatMap(([x, , z]) => [x, z]), 2));
    geometry.computeVertexNormals();
    return mesh(geometry, mat, 0, 0, 0);
  });
}

export const KATANA_YAW = 0.43;

function roninKatana() {
  const blade = material(0x1c2027, 0.44, 0.43);
  const wrap = material(0x171719, 0.96);
  const raySkin = material(0x595956, 0.91);
  const edge = new THREE.MeshStandardMaterial({
    color: 0xf6f9ff, roughness: 0.29, metalness: 0.24, emissive: 0x747d8c, emissiveIntensity: 0.25,
  });
  const sword = new THREE.Group();
  const guard = mesh(new THREE.CylinderGeometry(0.097, 0.094, 0.035, 12).rotateX(Math.PI / 2), blade, 0, 0, 0.131);
  guard.scale.y = 0.78;
  sword.add(...roninBladeSurfaces(blade, edge), guard, slab(0.119, 0.047, 0.065, 0.005, darkSilver, -0.0055, 0, 0.175),
    slab(0.075, 0.067, 0.34, 0.009, wrap, 0, 0, -0.054),
    slab(0.079, 0.072, 0.038, 0.008, blade, 0, 0, -0.224));
  for (const z of [-0.185, -0.128, -0.071, -0.014, 0.043, 0.1]) {
    for (const side of [-1, 1]) {
      const diamond = slab(0.023, 0.023, 0.005, 0.001, raySkin, 0, side * 0.035, z);
      diamond.rotation.set(Math.PI / 2, Math.PI / 4, 0);
      sword.add(diamond);
    }
  }
  sword.rotation.y = KATANA_YAW;
  return sword;
}

/** 男爵的腥紅斧槍：黑鐵長管火槍，槍管下裝細長斧刃，刃尖伸過槍口。+z 為槍口，斧刃朝 -y。 */
function baronHalberdGun() {
  const black = material(0x2b2a2e, 0.8);
  const iron = material(0x555a65, 0.48, 0.4);
  const gold = material(0xc79b4c, 0.45, 0.38);
  const blade = material(0x6a717d, 0.42, 0.38);
  const edge = material(0xe2e6ec, 0.28, 0.45);
  const crimson = material(0xff5a50, 0.4);
  crimson.emissive.setHex(0xe01822);
  crimson.emissiveIntensity = 0.9;
  const g = new THREE.Group();
  // 側面輪廓，點為 [前後, 高低]
  const side = (points, width, bevel, mat, x = 0) => {
    const part = plate(points, width, bevel, mat, 0, 0, 0);
    part.geometry.translate(0, 0, -width / 2);
    part.position.set(x, 0, 0);
    part.rotation.y = -Math.PI / 2;
    return part;
  };
  const tube = (r, from, to, mat, h = 0.062, segments = 8) => mesh(
    new THREE.CylinderGeometry(r, r, to - from, segments).rotateX(Math.PI / 2), mat, 0, h, (from + to) / 2);
  g.add(
    side([[-0.4, 0.02], [-0.28, 0.048], [-0.08, 0.036], [0.1, 0.07], [0.62, 0.03], [0.66, -0.035],
      [0.2, -0.066], [0, -0.066], [-0.16, -0.1], [-0.4, -0.165]], 0.1, 0.014, black),
    slab(0.13, 0.215, 0.032, 0.006, gold, 0, -0.073, -0.408),
    slab(0.128, 0.128, 0.27, 0.01, iron, 0, 0.056, 0.14),
    slab(0.07, 0.13, 0.115, 0.008, iron, 0, -0.105, 0.17), // 彈匣座
    tube(0.044, 0.2, 1.42, iron), tube(0.053, 1.38, 1.46, gold), tube(0.03, 1.458, 1.466, black),
  );
  for (const z of [0.36, 0.64, 0.86, 1.2]) g.add(tube(0.054, z - 0.02, z + 0.02, gold));
  // 斧刃：細長不對稱，後端收成短鉤，前端沿著槍管伸過槍口成尖
  g.add(
    side([[0.8, 0.05], [0.93, 0.05], [0.97, -0.055], [1.2, -0.055], [1.23, 0.05], [1.33, 0.05], [1.4, -0.045], [1.6, -0.062],
      [1.76, -0.1], [1.6, -0.165], [1.4, -0.215], [1.16, -0.238], [0.94, -0.222], [0.74, -0.165], [0.7, -0.125], [0.79, -0.095]], 0.026, 0.008, blade),
    side([[1.86, -0.095], [1.66, -0.19], [1.42, -0.256], [1.16, -0.284], [0.91, -0.268], [0.69, -0.205], [0.63, -0.115],
      [0.74, -0.158], [0.94, -0.212], [1.16, -0.228], [1.4, -0.205], [1.6, -0.155]], 0.011, 0.006, edge),
  );
  for (const s of [-1, 1]) {
    g.add(slab(0.012, 0.075, 0.17, 0.004, gold, s * 0.074, 0.058, 0.14));
    // 斧面的腥紅符文：菱形後方拖一道短紋，前方兩道刻線順著刃尖收窄
    g.add(side([[1.02, -0.14], [1.09, -0.095], [1.16, -0.14], [1.09, -0.188]], 0.004, 0.002, crimson, s * 0.024),
      side([[0.86, -0.137], [0.985, -0.152], [0.985, -0.13]], 0.004, 0.002, crimson, s * 0.024),
      side([[1.195, -0.152], [1.195, -0.128], [1.42, -0.125], [1.42, -0.14]], 0.004, 0.002, crimson, s * 0.024),
      side([[1.455, -0.138], [1.455, -0.122], [1.62, -0.113]], 0.004, 0.002, crimson, s * 0.024));
    for (const z of [0.45, 0.54, 0.73]) g.add(slab(0.008, 0.02, 0.055, 0.002, crimson, s * 0.043, 0.062, z));
  }
  g.add(slab(0.014, 0.008, 0.98, 0.002, crimson, 0, 0.107, 0.86));
  return g;
}

let sight, crank;
/**
 * Boss 武器外觀：base 提供握法與基本動作。build 自製整把模型，deco 疊加外裝，mechanism 是活動零件。
 */
export const BOSS_WEAPON_LOOKS = {
  josh_repeater: { base: 'repeater', deco: () => gearParts().joshRepeater.clone() },
  hunter_musket: {
    base: 'musket', mechanism: () => (sight ??= hunterSight()).clone(),
    hold: { muzzle: [0, 0.055, 1.653] },
    pose: (part, st) => { part.rotation.x = (1 - (st.aimK ?? 0)) * Math.PI / 2; },
  },
  leon_crossbow: {
    base: 'heavyxbow', mechanism: () => (crank ??= leonCrank()).clone(),
    hold: { cycle: 'winch' },
    pose: (part, st, angle) => { part.rotation.x = angle; },
  },
  baron_halberd: {
    base: 'musket', build: baronHalberdGun,
    hold: { muzzle: [0, 0.062, 1.47] },
  },
  ronin_katana: {
    base: 'saber', build: roninKatana,
    hold: { ready: [0.31, y(0.686), 0.24, -0.62], aim: [0.31, y(0.686), 0.24, -0.62] },
  },
};
