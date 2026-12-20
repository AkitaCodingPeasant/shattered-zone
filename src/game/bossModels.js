import * as THREE from 'three';
import { BOSS_NAMES } from '../data/items.js';
import { makeChibi, setChibiWeapon } from './chibi.js';
import {
  brightSilver, darkSilver, ironArmor, joshArmor, joshRepeater, mesh, rune, silver, slab, y,
} from './bossGear.js';

export const BOSSES = {
  josh: { name: BOSS_NAMES.josh, weaponId: 'repeater', color: '#f1c498' },
  ironFist: { name: BOSS_NAMES.ironFist, weaponId: null, color: '#a8d8ff' },
};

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
