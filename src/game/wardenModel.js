import * as THREE from 'three';
import { brass, chain, cord, cylinder, darkSilver, fuse, material, mesh, onBody, plate, rune, slab, stud, tapered, wrap, y } from './bossGear.js';

const steel = material(0x5d6b7e, 0.52, 0.34);
const iron = material(0x222833, 0.63, 0.35);
const shadow = material(0x0b0e14, 0.94);
const horn = material(0xb8a98c, 0.6);
const rage = material(0x7d2426, 0.95);
const TAU = Math.PI * 2;
const crystal = material(0xbef6ff, 0.3);
crystal.emissive.setHex(0x46dafa);

/** 頭盔後半圈的護片（相對頭的中心） */
const wrapHead = (pts, mat) => {
  const part = mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), 16, 1.2, TAU - 2.4), mat, 0, 0, 0);
  return part;
};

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
  // 兩側的彎角套著銅箍，盔緣一圈鉚釘
  for (const side of [-1, 1]) {
    helmet.add(tapered([[side * 0.3, 0.12, -0.02], [side * 0.42, 0.15, -0.01], [side * 0.475, 0.27, 0.04], [side * 0.43, 0.42, 0.11]], 0.062, horn),
      mesh(new THREE.TorusGeometry(0.062, 0.015, 6, 14).rotateY(Math.PI / 2), brass, side * 0.335, 0.125, -0.018));
    for (const a of [1.35, 1.85, 2.35, 2.85]) helmet.add(stud(0.019, brass, side * Math.sin(a) * 0.335, 0.085, Math.cos(a) * 0.335));
  }
  helmet.add(wrapHead([[0.322, -0.2], [0.345, -0.15], [0.334, -0.1]], darkSilver));
  return fuse(helmet);
}

function cuirass() {
  const armor = new THREE.Group();
  armor.add(wrap([[0.31, 0.26], [0.322, 0.45], [0.328, 0.62], [0.312, 0.76], [0.252, 0.88], [0.2, 0.94]], 0, TAU, iron, 24));
  // 胸腹：層層往下疊的厚片
  for (const [h, r, w] of [[0.5, 0.33, 2.7], [0.6, 0.336, 2.8], [0.7, 0.33, 2.7]]) {
    armor.add(wrap([[r + 0.004, h - 0.062], [r + 0.026, h - 0.045], [r + 0.008, h + 0.055]], 0, w, steel, 14),
      wrap([[r + 0.018, h - 0.068], [r + 0.03, h - 0.054], [r + 0.028, h - 0.038]], 0, w, darkSilver, 14));
    for (const s of [-1, 1]) { const at = onBody(s * (w / 2 - 0.14), r + 0.024, h); armor.add(stud(0.018, brass, at.x, at.y, at.z)); }
  }
  // 胸口的符文座
  const seat = [[-0.12, 0.09], [0.12, 0.09], [0.145, 0.01], [0, -0.13], [-0.145, 0.01]];
  armor.add(plate(seat, 0.05, 0.012, brass, 0, y(0.72), 0.335), plate(seat.map(([x, h]) => [x * 0.84, h * 0.84]), 0.05, 0.01, iron, 0, y(0.72), 0.35),
    rune(0.07, 0, y(0.72), 0.392), wrap([[0.255, 0.85], [0.29, 0.9], [0.31, 0.945]], 0, TAU, steel, 24), wrap([[0.306, 0.935], [0.322, 0.946], [0.31, 0.96]], 0, TAU, brass, 24));
  // 裙甲與撕裂的紅布
  [[0.4, 0.345, steel], [0.325, 0.365, iron], [0.25, 0.388, steel]].forEach(([h, r, mat]) => {
    armor.add(wrap([[r, h - 0.055], [r + 0.012, h - 0.04], [r - 0.018, h + 0.045]], 0, TAU, mat, 24), wrap([[r + 0.002, h - 0.06], [r + 0.015, h - 0.05], [r + 0.012, h - 0.036]], 0, TAU, darkSilver, 24));
  });
  for (const [a, w, low] of [[0, 0.3, 0.1], [0.27, 0.2, 0.15], [-0.27, 0.2, 0.13], [Math.PI, 0.32, 0.09], [Math.PI + 0.3, 0.22, 0.14], [Math.PI - 0.3, 0.22, 0.12]]) {
    armor.add(wrap([[0.418, low], [0.396, 0.27], [0.362, 0.425]], a, w, rage, 3));
  }
  armor.add(wrap([[0.36, 0.415], [0.37, 0.445], [0.352, 0.475]], 0, TAU, iron, 24), slab(0.13, 0.095, 0.03, 0.012, brass, 0, y(0.445), 0.36), slab(0.07, 0.045, 0.02, 0.006, iron, 0, y(0.445), 0.385));
  // 掙斷的鎖鏈：斜掛胸前，另一截垂在左腰
  armor.add(...chain([[-0.33, y(0.79), 0.19], [-0.2, y(0.62), 0.365], [0.06, y(0.545), 0.4], [0.27, y(0.6), 0.29]], 15, darkSilver),
    ...chain([[-0.3, y(0.44), 0.24], [-0.33, y(0.33), 0.28], [-0.325, y(0.2), 0.29]], 7, darkSilver));
  // 持銃側削低肩甲，留出架銃空間。
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.343, y(side > 0 ? 0.79 : 0.843), -0.025);
    shoulder.rotation.z = -side * 0.24;
    shoulder.add(slab(0.244, 0.16, 0.334, 0.039, steel, 0, 0, 0),
      slab(0.215, 0.05, 0.33, 0.022, iron, side * 0.045, -0.115, 0), slab(0.19, 0.05, 0.3, 0.022, steel, side * 0.065, -0.18, 0),
      slab(0.035, 0.192, 0.371, 0.016, brass, side * 0.082, 0.016, 0), slab(0.03, 0.17, 0.35, 0.012, darkSilver, side * -0.05, 0.02, 0));
    for (const z of [-0.12, 0.12]) shoulder.add(stud(0.02, brass, side * 0.02, 0.112, z), stud(0.016, brass, side * 0.165, -0.115, z));
    // 左肩三根尖刺
    if (side < 0) for (const [z, k] of [[-0.11, 0.8], [0, 1.1], [0.11, 0.8]]) {
      const spike = mesh(new THREE.ConeGeometry(0.036, 0.15 * k, 7).translate(0, 0.075 * k, 0), horn, side * 0.1, 0.1, z);
      spike.rotation.z = 0.45;
      shoulder.add(spike);
    }
    armor.add(shoulder);
  }
  // 背後的符文匣：外框、管線接到肩後
  armor.add(slab(0.372, 0.47, 0.155, 0.032, iron, 0, y(0.712), -0.28), slab(0.4, 0.05, 0.19, 0.014, steel, 0, y(0.52), -0.3), slab(0.33, 0.04, 0.05, 0.01, brass, 0, y(0.575), -0.39));
  for (const x of [-0.12, 0, 0.12]) {
    armor.add(slab(0.084, 0.386, 0.09, 0.012, darkSilver, x, y(0.779), -0.362),
      slab(0.036, 0.292, 0.015, 0.004, crystal, x, y(0.779), -0.421),
      slab(0.088, 0.049, 0.104, 0.009, brass, x, y(0.969), -0.362), cylinder(0.026, 0.05, darkSilver, x, y(1.01), -0.362, 8));
  }
  for (const s of [-1, 1]) {
    armor.add(cord([[s * 0.12, y(1.02), -0.362], [s * 0.2, y(1.06), -0.34], [s * 0.285, y(0.99), -0.24], [s * 0.3, y(0.89), -0.17]], 0.02, brass),
      slab(0.03, 0.36, 0.12, 0.01, steel, s * 0.2, y(0.74), -0.33));
  }
  return fuse(armor);
}

/** 符文發光的部分：槍管上緣的符文與背後的符文匣，平常隱藏，蓄力與開火時由 setRuneGlow(0～1) 控制。 */
const barrelGeometry = new THREE.BoxGeometry(0.045, 0.014, 0.92);
const stripGeometry = new THREE.BoxGeometry(0.05, 0.31, 0.02);
barrelGeometry.userData.shared = stripGeometry.userData.shared = true;

function addRuneGlow(u) {
  const glow = (geometry, x, h, z) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: 0xa8f4ff, transparent: true, depthWrite: false }));
    m.position.set(x, h, z);
    m.visible = false;
    return m;
  };
  const barrel = glow(barrelGeometry, 0, 0.203, 0.702);
  u.weaponMesh.add(barrel);
  const strips = [-0.12, 0, 0.12].map((x) => glow(stripGeometry, x, y(0.779), -0.435));
  u.inner.add(...strips);
  u.setRuneGlow = (k) => {
    for (const m of [barrel, ...strips]) {
      m.visible = k > 0.01;
      m.material.opacity = 0.25 + 0.7 * k;
    }
    barrel.scale.x = 1 + 2 * k; // 越蓄越寬，蓄滿時蓋住整條槍管上緣
  };
}

function gauntlet() {
  const g = new THREE.Group();
  g.add(slab(0.126, 0.122, 0.128, 0.041, steel, 0, 0, 0), slab(0.15, 0.145, 0.06, 0.024, iron, 0, 0, -0.105), slab(0.165, 0.16, 0.025, 0.012, brass, 0, 0, -0.15));
  for (const x of [-0.052, 0, 0.052]) g.add(slab(0.034, 0.034, 0.05, 0.008, darkSilver, x, 0.075, 0.05));
  return fuse(g);
}
function sabaton() {
  const g = new THREE.Group();
  g.add(slab(0.164, 0.154, 0.175, 0.029, steel, 0, 0.014, 0.01), slab(0.15, 0.07, 0.06, 0.02, darkSilver, 0, -0.02, 0.12), slab(0.18, 0.03, 0.19, 0.01, brass, 0, 0.09, 0.005));
  return fuse(g);
}

let helmet;
/** 頭盔外觀（格式同 gateGunnerModel.js 的 GATE_HEAD_LOOKS）：玩家撿到的獨眼重盔和費里同一頂 */
export const WARDEN_HEAD_LOOKS = {
  wardenHelm: (headY) => { const m = (helmet ??= helm()).clone(); m.position.y = headY; return [m]; },
};

let parts;
export function outfitWarden(char) {
  parts ??= {
    helmet: (helmet ??= helm()), armor: cuirass(),
    glove: gauntlet(), boot: sabaton(),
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
  u.bossArmorParts = [armor, u.helmetMesh]; // 倒下後換成實際掉落的外觀
  u.stuckArmor = [armor]; // 重甲不會掉，一直留在屍體上
  for (const hand of Object.values(u.hands)) hand.add(parts.glove.clone());
  for (const boot of u.boots) boot.add(parts.boot.clone());
  // 長槍托抵在右肩前，留出厚胸甲與面甲的位置。
  u.hold.ready = [0.337, y(0.69), 0.42, 0.095];
  u.hold.aim = [0.328, y(0.958), 0.4, 0];
  if (u.weaponMesh) addRuneGlow(u);
}

const RUN_GRIPS = { r: new THREE.Vector3(0, -0.02, 0), l: new THREE.Vector3(0, -0.02, 0.58) }; // 抱槍時的握點（武器座標）
const X = new THREE.Vector3(1, 0, 0), Y_AXIS = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const _pos = new THREE.Vector3(), _grip = new THREE.Vector3();
const _q = new THREE.Quaternion(), _turn = new THREE.Quaternion(), _euler = new THREE.Euler();

/** 奔跑：上身前傾，隨腳步左右晃動，雙手把符文銃橫抱在胸前。接在 poseChibi 之後呼叫，k 是套用程度（0～1）。 */
export function poseWardenRun(char, k) {
  const { inner, head, hands, pivot, gait, hold } = char.userData;
  head.rotation.set(0, 0, 0);
  if (k < 0.001) return;
  const sway = Math.sin(gait.phase), swing = Math.cos(gait.phase), stomp = Math.abs(sway);
  _euler.set(0.4 + 0.05 * stomp, 0.13 * swing, 0.13 * sway);
  inner.quaternion.slerp(_q.setFromEuler(_euler), k);
  inner.position.x += (0.075 * sway - inner.position.x) * k;
  inner.position.z += 0.06 * k;
  // 頭只抵消一部分前傾，維持壓低身子往前看的樣子
  head.rotation.set(-0.27 * k, -0.1 * swing * k, -0.07 * sway * k);
  // 槍口朝左、略微上揚，重量讓槍身慢半拍跟著身體晃
  _pos.set(0.33 + 0.025 * swing, y(0.7) + 0.035 * stomp, 0.47);
  _q.setFromAxisAngle(Z, -0.2 - 0.09 * swing)
    .multiply(_turn.setFromAxisAngle(X, 0.12 * sway))
    .multiply(_turn.setFromAxisAngle(Y_AXIS, -Math.PI / 2));
  pivot.position.lerp(_pos, k);
  pivot.quaternion.slerp(_q, k);
  pivot.updateMatrix();
  for (const side of ['r', 'l']) {
    _grip.fromArray(hold.grip[side]).lerp(RUN_GRIPS[side], k);
    hands[side].position.copy(_grip).applyMatrix4(pivot.matrix);
    hands[side].quaternion.copy(pivot.quaternion);
  }
}
