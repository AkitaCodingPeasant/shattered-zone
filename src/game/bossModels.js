import * as THREE from 'three';
import { BOSS_NAMES } from '../data/items.js';
import { makeChibi, setChibiArmor, setChibiWeapon } from './chibi.js';
import { outfitWindpassBoss } from './windpassBossModels.js';
import { outfitRonin } from './roninModel.js';
import { outfitWarden } from './wardenModel.js';
import { outfitBaron } from './baronModel.js';
import { outfitCollector } from './collectorModel.js';
import { outfitStagArcher } from './stagArcherModel.js';
import { applyPose, clipPose } from './bossClips.js';
import { outfitAir } from './airModel.js';
import { AIR_CLIPS, airStance, poseAir } from './airMotion.js';
import { outfitDuelist } from './duelistModel.js';
import { duelistStance } from './duelistMotion.js';
import { outfitApothecary } from './apothecaryModel.js';
import { apothecaryStance } from './apothecaryMotion.js';
import { outfitListener } from './listenerModel.js';
import { holdRaven, outfitRaven, RAVEN_HAIR } from './ravenModel.js';
import { listenerStance } from './listenerMotion.js';
import { outfitFounder } from './founderModel.js';
import { founderStance, poseFounder } from './founderMotion.js';
import { outfitFerryKnight } from './ferryKnightModel.js';
import { ferryKnightStance } from './ferryKnightMotion.js';
import { GATE_GUNNER } from '../data/gatekeeper.js';
import { outfitGatekeeper } from './gatekeeperModel.js';
import { GATEKEEPER_CLIPS, gatekeeperStance } from './gatekeeperMotion.js';
import { outfitFerryGuard, outfitRegularShield } from './ferryGuardModel.js';
import { ferryGuardStance } from './ferryGuardMotion.js';
import {
  brightSilver, cylinder, darkSilver, fuse, ironArmor, joshArmor, joshRepeater, material, mesh, navySteel, plate, rune, runeBlue, silver, slab, y,
} from './bossGear.js';

export const BOSSES = {
  josh: { name: BOSS_NAMES.josh, weaponId: 'repeater', color: '#f1c498' },
  ironFist: { name: BOSS_NAMES.ironFist, weaponId: null, color: '#a8d8ff' },
  hunter: { name: BOSS_NAMES.hunter, weaponId: 'musket', weaponLook: 'hunter_musket', color: '#d9d0c0' },
  leon: { name: BOSS_NAMES.leon, weaponId: 'heavyxbow', weaponLook: 'leon_crossbow', color: '#f7a68d' },
  ronin: { name: BOSS_NAMES.ronin, weaponLook: 'ronin_katana', color: '#d6d9e3' },
  warden: { name: BOSS_NAMES.warden, weaponId: 'rune_gun', weaponLook: 'rune_gun', color: '#91e4fe' },
  baron: { name: BOSS_NAMES.baron, weaponId: 'musket', weaponLook: 'baron_halberd', color: '#f08a80' },
  collector: { name: BOSS_NAMES.collector, weaponId: 'handxbow', weaponLook: 'collector_xbow', color: '#d8b46a' },
  duelist: { name: BOSS_NAMES.duelist, color: '#e59aa8' },
  // 不在本作當 Boss，模型留給過場
  apothecary: { name: BOSS_NAMES.apothecary, color: '#b9dc7a' },
  listener: { name: BOSS_NAMES.listener, color: '#e2c48c' },
  founder: { name: BOSS_NAMES.founder, color: '#f0b45a' },
  ferryKnight: { name: BOSS_NAMES.ferryKnight, color: '#8fd0cd' },
  gatekeeper: { name: BOSS_NAMES.gatekeeper, color: '#e0b060' },
  // 行為在 stagArcher.js；在斷風山驛押送獵團車隊，也在 Boss 模擬與競技場出現
  stagArcher: { name: BOSS_NAMES.stagArcher, weaponId: 'longbow', weaponLook: 'still_bow', color: '#a9cdb0' },
  // 只有模型與動作，戰鬥還沒做
  air: { name: BOSS_NAMES.air, color: '#9fdcff' },
};

const ferryGuard = (kind, skin) => ({ chibi: { tunic: 0x857a60, skin, hair: 0 }, outfit: (char) => outfitFerryGuard(char, kind), stance: ferryGuardStance(kind) });

/** 用影格動作的 Boss 與手下（bossClips.js）：小人的選項、衣甲與沒出招時的姿勢；clips 給演出用（步驟的 act.clip） */
const CLIP_BOSSES = {
  air: { chibi: { tunic: 0x54402f, skin: 0, hair: 2, hairStyle: 'sweptMessy' }, outfit: outfitAir, stance: airStance, pose: poseAir, clips: AIR_CLIPS },
  duelist: { chibi: { tunic: 0x25262e, skin: 0, hair: 3, hairStyle: 'tied' }, outfit: outfitDuelist, stance: duelistStance },
  apothecary: { chibi: { tunic: 0x2b3a36, skin: 0, hair: 4, hairStyle: 'sidePart' }, outfit: outfitApothecary, stance: apothecaryStance },
  listener: { chibi: { tunic: 0x6e5340, skin: 2, hair: 4, hairStyle: 'shoulder' }, outfit: outfitListener, stance: listenerStance },
  founder: { chibi: { tunic: 0x5c6a66, skin: 0, hair: 4, hairStyle: 'cropped' }, outfit: outfitFounder, stance: founderStance, pose: poseFounder },
  ferryKnight: { chibi: { tunic: 0x1f6468, skin: 0, hair: 0 }, outfit: outfitFerryKnight, stance: ferryKnightStance },
  gatekeeper: { chibi: { tunic: 0x31383f, skin: 0, hair: 0 }, outfit: outfitGatekeeper, stance: gatekeeperStance, clips: GATEKEEPER_CLIPS },
  // 正規軍的盾兵（squadShield.js）：同一套盾與盔，換成鐵灰與紅，頭上插鎮壓部隊的羽飾
  regular_shield: { chibi: { tunic: 0x7f7d7a, skin: 1, hair: 0 }, outfit: outfitRegularShield, stance: ferryGuardStance('shield') },
  ferry_shield: ferryGuard('shield', 1), ferry_spear: ferryGuard('spear', 0), ferry_bow: ferryGuard('bow', 2),
};

const WINDPASS_APPEARANCES = {
  hunter: { tunic: 0x403832, accent: 0x55483b, skin: 1, hair: 2, hairStyle: 'sidePart' },
  leon: { tunic: 0x24242a, accent: 0x642822, skin: 2, hairStyle: 'tied' },
  flameteam: { tunic: 0x29262b, accent: 0x682724, skin: 1 },
};

function ironHelmet() {
  const group = new THREE.Group();
  const mask = material(0x08090c, 0.96);
  const innerRim = material(0x536171, 0.65, 0.42);
  const blued = material(0x303e52, 0.52, 0.38);
  const satin = material(0xbac9d9, 0.48, 0.31);
  const sides = 12;
  const angle = Math.PI * 2 / sides;
  const recess = 0.035;
  const bands = [
    [[[0, -0.305], [0.219, -0.305], [0.274, -0.25]], blued, 0],
    [[[0.274, -0.25], [0.282, -0.234], [0.274, -0.225]], darkSilver, 0],
    [[[0.274, -0.225], [0.335, -0.143], [0.349, -0.042]], satin, 1],
    [[[0.349, -0.042], [0.357, 0.073]], blued, 3],
    [[[0.357, 0.073], [0.365, 0.101]], brightSilver, 1],
    [[[0.365, 0.101], [0.34, 0.178]], satin, 1],
    [[[0.34, 0.178], [0.329, 0.189], [0.319, 0.189]], blued, 0],
    [[[0.319, 0.189], [0.281, 0.253], [0.214, 0.31], [0.121, 0.352], [0, 0.369]], silver, 0],
  ];
  const rimVertices = [];
  const rimPoint = ([radius, height], side) => [radius * Math.sin(side * angle), height, radius * Math.cos(side * angle)];
  const addRim = (outerA, outerB) => {
    const innerA = [outerA[0], outerA[1], outerA[2] - recess];
    const innerB = [outerB[0], outerB[1], outerB[2] - recess];
    rimVertices.push(...outerA, ...outerB, ...innerB, ...outerA, ...innerB, ...innerA);
  };

  bands.forEach(([profile, steel, openingSides], index) => {
    const points = profile.map(([radius, height]) => new THREE.Vector2(radius, height));
    const addPanels = (mat, count, start, z = 0) => {
      const lathe = new THREE.LatheGeometry(points, count, start * angle, count * angle);
      const panels = lathe.toNonIndexed();
      panels.computeVertexNormals();
      group.add(mesh(panels, mat, 0, 0, z));
    };
    const half = openingSides / 2;
    addPanels(steel, sides - openingSides, half || -0.5);
    if (!openingSides) return;
    addPanels(mask, openingSides, -half, -recess);

    // 十字外緣接到內層面罩，開口相通的地方保留挖空。
    for (let i = 1; i < profile.length; i++) {
      addRim(rimPoint(profile[i], -half), rimPoint(profile[i - 1], -half));
      addRim(rimPoint(profile[i - 1], half), rimPoint(profile[i], half));
    }
    const below = bands[index - 1][2] / 2;
    const above = bands[index + 1][2] / 2;
    for (let side = -half; side < half; side++) {
      if (side < -below || side >= below) addRim(rimPoint(profile[0], side), rimPoint(profile[0], side + 1));
      if (side < -above || side >= above) addRim(rimPoint(profile.at(-1), side + 1), rimPoint(profile.at(-1), side));
    }
  });
  const rimGeometry = new THREE.BufferGeometry();
  rimGeometry.setAttribute('position', new THREE.Float32BufferAttribute(rimVertices, 3));
  rimGeometry.computeVertexNormals();
  group.add(mesh(rimGeometry, innerRim, 0, 0, 0));

  // 面罩深處的藍光雙眼
  for (const side of [-1, 1]) {
    const eye = slab(0.062, 0.016, 0.006, 0.003, runeBlue, side * 0.095, 0.03, 0.318);
    eye.rotation.z = side * 0.14;
    group.add(eye);
  }

  // 單片低盔脊延續盔頂弧線，正面以十字凹槽為主。
  const ridge = plate([
    [-0.298, 0.201], [-0.209, 0.317], [-0.103, 0.368], [0, 0.39],
    [0.103, 0.368], [0.209, 0.317], [0.298, 0.201], [0, 0.32],
  ], 0.076, 0.005, darkSilver, 0, 0, 0);
  ridge.rotation.y = -Math.PI / 2;
  group.add(ridge);
  for (const side of [-1, 1]) {
    const guard = new THREE.Group();
    guard.position.set(side * 0.334, 0.035, 0.008);
    guard.rotation.y = side * Math.PI / 2;
    guard.add(
      plate([[-0.107, 0.063], [0, 0.127], [0.107, 0.063], [0.092, -0.079],
        [0, -0.189], [-0.092, -0.079]], 0.048, 0.009, blued, 0, 0, 0),
      mesh(new THREE.CylinderGeometry(0.082, 0.094, 0.035, 8).rotateX(Math.PI / 2), satin, 0, 0, 0.046),
      mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.016, 8).rotateX(Math.PI / 2), innerRim, 0, 0, 0.069),
    );
    group.add(guard);
  }
  return fuse(group);
}

function ironGauntlet() {
  const group = new THREE.Group();
  group.add(slab(0.182, 0.17, 0.09, 0.034, silver, 0, -0.008, -0.17), slab(0.15, 0.14, 0.15, 0.03, navySteel, 0, -0.01, -0.07),
    slab(0.203, 0.154, 0.155, 0.034, silver, 0, 0.012, 0.051), slab(0.21, 0.05, 0.05, 0.014, darkSilver, 0, 0.012, 0.15));
  for (const x of [-0.072, -0.024, 0.024, 0.072]) {
    group.add(slab(0.033, 0.058, 0.08, 0.007, brightSilver, x, 0.094, 0.121), slab(0.03, 0.05, 0.02, 0.006, brightSilver, x, 0.02, 0.17));
  }
  // 手腕兩側的推桿
  for (const s of [-1, 1]) {
    const rod = cylinder(0.018, 0.17, brightSilver, s * 0.108, 0.03, -0.085, 8);
    rod.rotation.x = Math.PI / 2;
    group.add(rod);
  }
  const insignia = rune(0.054, 0, 0.126, 0.023);
  insignia.rotation.x = -Math.PI / 2;
  group.add(insignia);
  return fuse(group);
}

function ironBoot() {
  const group = new THREE.Group();
  group.add(slab(0.145, 0.075, 0.167, 0.021, silver, 0, 0.004, 0.041), slab(0.12, 0.05, 0.05, 0.016, brightSilver, 0, 0.012, 0.135),
    slab(0.13, 0.05, 0.13, 0.018, navySteel, 0, 0.075, 0.0));
  return fuse(group);
}

// 重建預覽時複製造型，讓幾何和材質在同一頁共用。
let joshParts, ironParts;
/** 奧德溫的火槍手：weapon、armor 是身上的物品，屍體被搜刮時跟著脫掉 */
export function makeGateGunner(weapon = GATE_GUNNER.weapon, armor = GATE_GUNNER.armor.map((id) => ({ id }))) {
  const char = makeChibi({ tunic: 0x4a1a24, accent: 0xd9ab52 });
  setChibiArmor(char, armor);
  setChibiWeapon(char, weapon);
  return char;
}

/** 渡鴉：手上拿 weapon、背上背 spare（武器 id）；white 是白渡鴉 */
export function makeRaven(weapon = 'crossbow', spare = 'longsword', hair = RAVEN_HAIR[0], white = false) {
  const char = makeChibi({ plain: true, tunic: 0x15171c, skin: 0, hair: 0 });
  outfitRaven(char, [weapon, spare], hair, white);
  setChibiWeapon(char, weapon);
  holdRaven(char, weapon);
  return char;
}

export function makeBossModel(id, weaponId = BOSSES[id]?.weaponLook) {
  const own = CLIP_BOSSES[id];
  if (own) {
    const char = makeChibi({ plain: true, ...own.chibi });
    own.outfit(char);
    char.userData.ownRun = char.userData.ownOutfit = true;
    // 演出不會呼叫 poseBody，借用模型時靠這個擺姿勢
    char.userData.ownPose = ({ time, moving, running, clip, t }) => (own.pose ?? applyPose)(char,
      clip ? clipPose(own.clips[clip], t) : own.stance({ moving, running }, char.userData.gait), { time, stepping: moving && !clip, ...(clip && { kind: clip, t }) });
    return char;
  }
  if (id === 'gate_gunner') return makeGateGunner();
  if (id === 'raven' || id === 'whiteRaven') return makeRaven(weaponId, undefined, undefined, id === 'whiteRaven');
  if (id === 'warden') {
    const char = makeChibi({ plain: true, tunic: 0x232631, skin: 1, hair: 2 });
    setChibiWeapon(char, weaponId);
    outfitWarden(char);
    char.userData.ownRun = true;
    return char;
  }
  if (id === 'baron') {
    const char = makeChibi({ plain: true, tunic: 0x363741, skin: 0, hair: 4, hairStyle: 'slickback' });
    setChibiWeapon(char, weaponId);
    outfitBaron(char);
    char.userData.ownRun = true;
    return char;
  }
  if (id === 'collector') {
    const char = makeChibi({ plain: true, tunic: 0x3a3f46, accent: 0x7c2630, skin: 0, hair: 4 });
    setChibiWeapon(char, weaponId ?? null);
    outfitCollector(char);
    char.userData.ownRun = true;
    return char;
  }
  if (id === 'stagArcher') {
    const char = makeChibi({ plain: true, tunic: 0x2f4a3c, skin: 0, hair: 0, hairStyle: 'antlered' });
    outfitStagArcher(char);
    setChibiWeapon(char, weaponId ?? null);
    return char;
  }
  if (id === 'ronin') {
    const char = makeChibi({ plain: true, tunic: 0x38393e, skin: 1, hair: 5, hairStyle: 'ronin' });
    char.scale.set(1.06, 1.14, 1.05);
    outfitRonin(char);
    char.userData.ownRun = true;
    setChibiWeapon(char, weaponId ?? null);
    return char;
  }
  if (Object.hasOwn(WINDPASS_APPEARANCES, id)) {
    const char = makeChibi({ plain: true, hair: 0, ...WINDPASS_APPEARANCES[id], faction: 'witch' });
    if (id === 'hunter') char.scale.set(0.97, 1.045, 0.98);
    if (id === 'leon') char.scale.set(1.13, 1.075, 1.09);
    outfitWindpassBoss(char, id);
    setChibiWeapon(char, weaponId ?? null);
    return char;
  }
  if (id === 'josh') {
    joshParts ??= { armor: joshArmor(), repeater: joshRepeater() };
    const char = makeChibi({ plain: true, tunic: 0x423931, accent: 0x674630, skin: 1, hair: 0, hairStyle: 'tied' });
    const armor = joshParts.armor.clone();
    char.userData.inner.add(armor);
    char.userData.bossArmorParts = char.userData.stuckArmor = [armor]; // 沒掉披風時留在屍體上
    setChibiWeapon(char, BOSSES.josh.weaponId);
    char.userData.weaponMesh.add(joshParts.repeater.clone());
    return char;
  }
  ironParts ??= {
    armor: ironArmor(), helmet: ironHelmet(), fist: ironGauntlet(),
    boot: ironBoot(),
  };
  const char = makeChibi({ plain: true, tunic: 0x323d48, accent: 0x6e8495, skin: 1, hair: 0 });
  const { inner, head, hands, boots } = char.userData;
  char.userData.ownRun = true;
  char.userData.armorGroup.visible = false; // 板甲有自己的腰甲，不用陣營腰帶
  char.scale.set(1.34, 1.25, 1.29);
  head.scale.set(1 / char.scale.x, 1 / char.scale.y, 1 / char.scale.z);
  head.position.y -= 0.08;
  const helmet = ironParts.helmet.clone();
  head.add(helmet);
  char.userData.helmetMesh = helmet;
  setIronHelmetVisible(char, true);
  const armor = ironParts.armor.clone();
  const fists = [ironParts.fist.clone(), ironParts.fist.clone()];
  const bootPlates = boots.map((boot) => {
    const plate = ironParts.boot.clone();
    boot.add(plate);
    return plate;
  });
  inner.add(armor);
  hands.r.add(fists[0]);
  hands.l.add(fists[1]);
  char.userData.bossArmorParts = char.userData.stuckArmor = [armor, ...fists, ...bootPlates]; // 沒掉板甲時整套留在屍體上
  return char;
}

export function setIronHelmetVisible(char, visible) {
  const { helmetMesh, hairMesh, faceParts } = char.userData;
  helmetMesh.visible = visible;
  hairMesh.visible = !visible;
  for (const part of faceParts) part.visible = !visible;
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
