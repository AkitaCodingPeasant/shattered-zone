import * as THREE from 'three';
import { brass, darkSilver, material, mesh, plate, rune, slab, stud, y } from './bossGear.js';

const steel = material(0x485362, 0.57, 0.34);
const iron = material(0x222833, 0.63, 0.35);
const shadow = material(0x0b0e14, 0.94);
const crystal = material(0xbef6ff, 0.3);
crystal.emissive.setHex(0x46dafa);

function helm() {
  const helmet = new THREE.Group();
  const profile = [[0.21, -0.278], [0.31, -0.19], [0.338, 0.08], [0.294, 0.22],
    [0.176, 0.309], [0, 0.34]].map(([r, h]) => new THREE.Vector2(r, h));
  const shell = new THREE.LatheGeometry(profile, 10, Math.PI / 10).toNonIndexed();
  shell.computeVertexNormals();
  const crest = plate([[-0.267, 0.178], [-0.174, 0.313], [0, 0.366], [0.17, 0.311],
    [0.303, 0.185], [0.266, 0.142], [0, 0.269], [-0.219, 0.154]], 0.061, 0.007, brass, 0, 0, 0);
  crest.rotation.y = -Math.PI / 2;
  helmet.add(mesh(shell, steel, 0, 0, 0), crest);
  const visor = [[-0.246, 0.13], [0, 0.225], [0.246, 0.13], [0.218, -0.119],
    [0, -0.292], [-0.218, -0.119]];
  helmet.add(plate(visor, 0.115, 0.018, iron, 0, 0, 0.264),
    plate(visor.map(([x, h]) => [x * 0.89, h * 0.9]), 0.018, 0.008, shadow, 0, 0, 0.337));
  // 單眼藏在兩片眉甲下方，面甲下緣像城門般收尖。
  for (const side of [-1, 1]) {
    const brow = slab(0.26, 0.056, 0.09, 0.012, darkSilver, side * 0.134, 0.113, 0.34);
    brow.rotation.z = side * 0.32;
    const cheek = plate([[0.06, -0.036], [0.234, 0.05], [0.211, -0.134], [0.044, -0.256]]
      .map(([x, h]) => [side * x, h]), 0.041, 0.009, steel, 0, 0, 0.35);
    helmet.add(brow, cheek, stud(0.023, brass, side * 0.17, -0.072, 0.381),
      slab(0.073, 0.216, 0.172, 0.023, iron, side * 0.309, -0.045, 0.039));
  }
  helmet.add(plate([[0, 0.086], [0.043, 0.005], [0, -0.099], [-0.043, 0.005]],
    0.012, 0.004, crystal, 0, 0, 0.364));
  return helmet;
}

function cuirass() {
  const armor = new THREE.Group();
  const shell = mesh(new THREE.CapsuleGeometry(0.281, 0.28, 5, 12), iron, 0, y(0.554), 0);
  shell.scale.set(1.14, 1, 0.95);
  armor.add(shell);
  for (const height of [0.31, 0.44, 0.57, 0.7]) {
    const width = 0.21 + height * 0.08;
    armor.add(plate([[-width, 0.108], [width, 0.108], [width * 0.92, -0.012],
      [0, -0.091], [-width * 0.92, -0.012]], 0.059, 0.012, steel, 0, y(height), 0.171 + height * 0.15));
  }
  armor.add(slab(0.35, 0.086, 0.066, 0.012, iron, 0, y(0.791), 0.277),
    rune(0.078, 0, y(0.72), 0.334));
  // 持銃側削低肩甲，留出架銃空間。
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.343, y(side > 0 ? 0.79 : 0.843), -0.025);
    shoulder.rotation.z = -side * 0.24;
    shoulder.add(slab(0.244, 0.16, 0.334, 0.039, steel, 0, 0, 0),
      slab(0.195, 0.045, 0.32, 0.021, darkSilver, side * 0.04, -0.115, 0),
      slab(0.035, 0.192, 0.371, 0.016, brass, side * 0.082, 0.016, 0));
    armor.add(shoulder);
  }
  armor.add(slab(0.372, 0.47, 0.155, 0.032, iron, 0, y(0.712), -0.28));
  for (const x of [-0.12, 0, 0.12]) {
    armor.add(slab(0.084, 0.386, 0.09, 0.012, darkSilver, x, y(0.779), -0.362),
      slab(0.036, 0.292, 0.015, 0.004, crystal, x, y(0.779), -0.421),
      slab(0.088, 0.049, 0.104, 0.009, brass, x, y(0.969), -0.362));
  }
  return armor;
}

/** 符文發光的部分：槍口光球與背後的符文匣，平常隱藏，蓄力與開火時由 setRuneGlow(0～1) 控制。 */
const orbGeometry = new THREE.SphereGeometry(0.12, 12, 10);
const stripGeometry = new THREE.BoxGeometry(0.05, 0.31, 0.02);
orbGeometry.userData.shared = stripGeometry.userData.shared = true;
const MUZZLE = [0, 0.143, 1.3]; // 符文銃槍口（武器座標，同 chibi.js 的 rune_gun）

function addRuneGlow(u) {
  const glow = (geometry, x, h, z) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xa8f4ff, transparent: true, depthWrite: false }));
    m.position.set(x, h, z);
    m.visible = false;
    return m;
  };
  const orb = glow(orbGeometry, ...MUZZLE);
  u.weaponMesh.add(orb);
  const strips = [-0.12, 0, 0.12].map((x) => glow(stripGeometry, x, y(0.779), -0.435));
  u.inner.add(...strips);
  u.setRuneGlow = (k) => {
    for (const m of [orb, ...strips]) {
      m.visible = k > 0.01;
      m.material.opacity = 0.25 + 0.7 * k;
    }
    orb.scale.setScalar(0.3 + 1.2 * k);
  };
}

let parts;
export function outfitWarden(char) {
  parts ??= {
    helmet: helm(), armor: cuirass(),
    glove: slab(0.126, 0.122, 0.128, 0.041, steel, 0, 0, 0),
    boot: slab(0.164, 0.154, 0.175, 0.029, steel, 0, 0.014, 0.01),
  };
  const u = char.userData;
  char.scale.set(1.28, 1.21, 1.23);
  u.head.scale.setScalar(0.92);
  u.armorGroup.visible = u.hairMesh.visible = false;
  for (const face of u.faceParts) face.visible = false;
  u.helmetMesh = parts.helmet.clone();
  u.head.add(u.helmetMesh);
  const armor = parts.armor.clone();
  u.inner.add(armor);
  u.bossArmorParts = [armor];
  for (const hand of Object.values(u.hands)) hand.add(parts.glove.clone());
  for (const boot of u.boots) boot.add(parts.boot.clone());
  // 長槍托抵在右肩前，留出厚胸甲與面甲的位置。
  u.hold.ready = [0.337, y(0.69), 0.42, 0.095];
  u.hold.aim = [0.328, y(0.958), 0.4, 0];
  if (u.weaponMesh) addRuneGlow(u);
}
