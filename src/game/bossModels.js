import * as THREE from 'three';
import { CHIBI_CENTER_Y, makeChibi, setChibiWeapon } from './chibi.js';

export const BOSSES = {
  josh: { name: '賞金獵人賈許', weaponId: 'repeater', color: '#f1c498' },
  ironFist: { name: '鐵拳特西桑特', weaponId: null, color: '#a8d8ff' },
};

const y = (height) => height - CHIBI_CENTER_Y;
const material = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
const leather = material(0x462b22, 0.93);
const leatherEdge = material(0x815539, 0.84);
const brass = material(0xcb9b52, 0.46, 0.48);
const bluedSteel = material(0x496674, 0.57, 0.48);
const cloth = new THREE.MeshStandardMaterial({ color: 0xb96a47, roughness: 0.98, side: THREE.DoubleSide });
const binding = new THREE.MeshStandardMaterial({ color: 0xc38a59, roughness: 0.92, side: THREE.DoubleSide });
const silver = material(0xc2cdd6, 0.36, 0.58);
const brightSilver = material(0xe9f0f4, 0.28, 0.48);
const darkSilver = material(0x78899b, 0.52, 0.51);
const runeBlue = material(0x61baff, 0.34);
runeBlue.emissive.setHex(0x228aff);
runeBlue.emissiveIntensity = 0.7;

function mesh(geometry, mat, x, height, z) {
  geometry.userData.shared = true;
  mat.userData.shared = true;
  const part = new THREE.Mesh(geometry, mat);
  part.position.set(x, height, z);
  part.castShadow = true;
  return part;
}

function plate(points, depth, bevel, mat, x, height, z) {
  const shape = new THREE.Shape(points.map(([px, py]) => new THREE.Vector2(px, py)));
  return mesh(new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1,
  }), mat, x, height, z - depth / 2);
}

function slab(w, h, d, bevel, mat, x, height, z) {
  return plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
    d, bevel, mat, x, height, z);
}

function stud(r, mat, x, height, z) {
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

function joshArmor() {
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

function joshRepeater() {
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

function rune(size, x, height, z) {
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

function ironArmor() {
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

function ironHelmet() {
  const group = new THREE.Group();
  const shellBand = (profile, mat, opening = 0) => mesh(new THREE.LatheGeometry(
    profile.map(([radius, h]) => new THREE.Vector2(radius, h)), 28, opening / 2, Math.PI * 2 - opening),
  mat, 0, 0, 0);
  // 眉線和臉頰在十字開口處留空，直接露出頭部模型。
  const vertical = 0.54, horizontal = 1.98;
  group.add(
    shellBand([[0.222, -0.224], [0.268, -0.195]], darkSilver),
    shellBand([[0.268, -0.195], [0.302, -0.141], [0.319, -0.049]], silver, vertical),
    shellBand([[0.319, -0.049], [0.326, 0.096]], silver, horizontal),
    shellBand([[0.326, 0.096], [0.322, 0.117]], brightSilver, vertical),
    shellBand([[0.322, 0.117], [0.309, 0.177]], silver, vertical),
    shellBand([[0.309, 0.177], [0.254, 0.26], [0.168, 0.309], [0.07, 0.327], [0, 0.329]], silver),
    slab(0.035, 0.028, 0.174, 0.012, brightSilver, 0, 0.321, -0.028),
  );
  return group;
}

function ironGauntlet() {
  const group = new THREE.Group();
  group.add(slab(0.167, 0.155, 0.223, 0.033, darkSilver, 0, -0.01, -0.104),
    slab(0.203, 0.154, 0.155, 0.034, silver, 0, 0.012, 0.051));
  for (const x of [-0.072, -0.024, 0.024, 0.072]) {
    group.add(slab(0.033, 0.053, 0.071, 0.006, brightSilver, x, 0.094, 0.116));
  }
  const insignia = rune(0.054, 0, 0.126, 0.023);
  insignia.rotation.x = -Math.PI / 2;
  group.add(insignia);
  return group;
}

// 重建預覽時複製造型，讓幾何和材質在同一頁共用。
let joshParts, ironParts;
export function makeBossModel(id) {
  if (id === 'josh') {
    joshParts ??= { armor: joshArmor(), repeater: joshRepeater() };
    const char = makeChibi({ tunic: 0x423931, accent: 0x674630, skin: 1, hair: 0, hairStyle: 'tied' });
    char.userData.inner.add(joshParts.armor.clone());
    setChibiWeapon(char, BOSSES.josh.weaponId);
    char.userData.weaponMesh.add(joshParts.repeater.clone());
    return char;
  }
  ironParts ??= {
    armor: ironArmor(), helmet: ironHelmet(), fist: ironGauntlet(),
    boot: slab(0.145, 0.075, 0.167, 0.021, silver, 0, 0.004, 0.041),
  };
  const char = makeChibi({ tunic: 0x323d48, accent: 0x6e8495, skin: 1, hair: 0 });
  const { inner, head, hands, boots, hairMesh } = char.userData;
  char.scale.set(1.34, 1.25, 1.29);
  head.scale.set(1 / char.scale.x, 1 / char.scale.y, 1 / char.scale.z);
  head.position.y -= 0.08;
  hairMesh.visible = false;
  const helmet = ironParts.helmet.clone();
  head.add(helmet);
  char.userData.helmetMesh = helmet;
  inner.add(ironParts.armor.clone());
  hands.r.add(ironParts.fist.clone());
  hands.l.add(ironParts.fist.clone());
  for (const boot of boots) boot.add(ironParts.boot.clone());
  return char;
}

export function poseIronFists(char, st) {
  const { hands, gait, head } = char.userData;
  const motion = st.attackMotion;
  if (motion) head.rotation.set(...motion.head);
  else head.rotation.set(0, 0, 0);
  if (st.moving) {
    const stride = Math.cos(gait.phase);
    const run = st.running;
    for (const [key, side] of [['r', 1], ['l', -1]]) {
      const swing = -side * stride;
      hands[key].position.set(side * 0.433, y((run ? 0.62 : 0.54) + 0.045 * swing),
        0.035 + swing * (run ? 0.255 : 0.157));
      hands[key].rotation.set(-0.1 - swing * (run ? 0.58 : 0.36), -side * 0.11, side * -0.15);
    }
    return;
  }
  const { r, l } = hands;
  const bob = Math.sin(st.time * 3) * 0.016;
  r.position.set(0.365, y(0.77) + bob, 0.25);
  r.rotation.set(-0.18, -0.22, -0.12);
  if (st.cast == null) {
    l.position.set(-0.36, y(0.83) - bob, 0.28);
    l.rotation.set(-0.23, 0.22, 0.11);
  }
  if (motion) {
    for (const side of ['l', 'r']) {
      const hand = hands[side];
      const [x, y, z] = motion[side];
      const [pitch, yaw, roll] = motion[`${side}Turn`];
      hand.position.x += x;
      hand.position.y += y;
      hand.position.z += z;
      hand.rotation.x += pitch;
      hand.rotation.y += yaw;
      hand.rotation.z += roll;
    }
  }
}
