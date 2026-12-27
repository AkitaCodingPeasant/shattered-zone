import * as THREE from 'three';
import { KATANA_YAW, y } from './bossGear.js';
import { makeWeaponMesh, TRIPLE_MUZZLES } from './models.js';
import { RONIN_MOVES } from '../data/ronin.js';

// 握點以腰部為原點。刀向依序為俯仰、左右、翻刃，身體與跨步使用共用姿勢欄位。
const ready = {
  grip: [0.31, y(0.686), 0.24], blade: [-0.62, 0, 0], align: 0,
  left: [-0.33, y(0.6), 0.05], body: [0, 0, 0], torso: [0, 0, 0],
  frontFoot: [0, 0, 0], backFoot: [0, 0, 0],
};
const low = {
  grip: [0.11, -0.13, 0.55], blade: [0.32, 0, -Math.PI / 2],
  torso: [0.14, -0.12, 0], body: [0, -0.06, 0.09], frontFoot: [0, 0, 0.18],
};
const extended = {
  grip: [0.22, 0.065, 0.69], blade: [-0.15, 0.24, -1.36],
  left: [-0.39, -0.12, -0.21], torso: [0.15, -0.35, 0],
  body: [0.02, -0.06, 0.18], frontFoot: [0, 0, 0.34], backFoot: [0, 0.025, -0.04],
};
const swept = {
  grip: [-0.22, -0.02, 0.49], blade: [0.08, -1.16, -Math.PI],
  left: [-0.38, -0.22, -0.11], torso: [0.06, -0.48, 0],
  body: [-0.05, -0.05, 0.05], frontFoot: [0, 0, 0.12],
};
const firing = {
  grip: [0.434, -0.16, 0.075], blade: [0.24, 1.64, 0.25],
  left: [-0.335, 0.14, 0.425], torso: [0, 0.16, 0], backFoot: [0, 0, 0.11],
};
const shotTimes = [0.34, 0.49, 0.64];
const drawHand = [-0.448, -0.19, 0.105];
const volleyFrames = [
  [0.32, firing],
  [0.8, firing],
  [0.99, { ...firing, left: drawHand }],
  [1.24, ready],
];

// 刀返收刀後直接向持刀側讓開，略過橫砍的收勢。
const parryFollowUp = [
  [0, ready],
  [0.16, { ...firing, left: drawHand }],
  ...volleyFrames,
];
export const RONIN_FOLLOW_DURATION = parryFollowUp.at(-1)[0];

export function roninFollowUpAt(elapsed) {
  if (elapsed < 0 || elapsed >= RONIN_FOLLOW_DURATION) return null;
  return { ...sample(parryFollowUp, elapsed), drawTime: elapsed };
}

export const RONIN_ATTACKS = [
  {
    name: '直劈',
    frames: [
      [0, ready],
      [0.31, { grip: [0.19, 0.49, 0.42], blade: [-1.83, 0, -1.57],
        torso: [-0.12, 0.04, 0], frontFoot: [0, 0.084, 0.052] }],
      [0.49, low],
      [0.59, low],
    ],
  },
  {
    name: '突刺',
    frames: [
      [0, low],
      [0.26, { grip: [0.39, 0.07, -0.085], blade: [0, -0.36, -1.36],
        torso: [-0.045, 0.24, 0], left: [-0.22, 0.04, 0.37], body: [0, -0.045, -0.084] }],
      [0.405, extended],
      [0.5, extended],
    ],
  },
  {
    name: '橫砍',
    frames: [
      [0, extended],
      [0.31, { grip: [0.45, 0.04, 0.18], blade: [-0.06, 1.36, -3.14],
        torso: [0, 0.4, 0], body: [0.05, -0.04, 0], frontFoot: [0, 0, 0.14] }],
      [0.51, swept],
      [0.59, swept],
    ],
  },
  {
    name: '三管連射',
    frames: [
      [0, swept],
      [0.16, { grip: [0.24, -0.19, 0.52], blade: [0.29, 0.23, -1.4],
        left: drawHand }],
      ...volleyFrames,
    ],
  },
];

function sample(frames, elapsed) {
  const index = frames.findIndex(([time]) => time > elapsed);
  const [start, from] = frames[index - 1];
  const [end, to] = frames[index];
  const blend = THREE.MathUtils.smoothstep(elapsed, start, end);
  const motion = { front: 1, align: THREE.MathUtils.lerp(from.align ?? 1, to.align ?? 1, blend) };
  for (const key of ['grip', 'blade', 'left', 'body', 'torso', 'frontFoot', 'backFoot']) {
    const a = from[key] ?? ready[key], b = to[key] ?? ready[key];
    motion[key] = a.map((value, axis) => THREE.MathUtils.lerp(value, b[axis], blend));
  }
  return motion;
}

// 實戰招式各自從待機起手，蓄力後停住，讓玩家看清楚再出刀。
export const RONIN_SWING = 0.1;
function strikeFrames(index, { ready: loaded, hit, active, end }, from = ready) {
  const [, [, windup], [, impact]] = RONIN_ATTACKS[index].frames;
  return [[0, from], [loaded, windup], [hit - RONIN_SWING, windup], [hit, impact], [hit + active, impact], [end, ready]];
}

// 後跳時收刀縮腿，落地壓低身體，再整個人往前送出。
const thrustWindup = RONIN_ATTACKS[1].frames[1][1];
const hopping = { ...thrustWindup, torso: [-0.2, 0.24, 0], frontFoot: [0, 0.09, 0.15], backFoot: [0, 0.05, 0.06] };
const crouched = { ...thrustWindup, torso: [0.3, 0.3, 0], body: [0, -0.13, -0.06], frontFoot: [0, 0, 0.24], backFoot: [0, 0, -0.2] };
const lunging = { ...extended, torso: [0.36, -0.35, 0], body: [0.02, -0.1, 0.24], frontFoot: [0, 0, 0.36], backFoot: [0, 0.05, -0.26] };
function thrustFrames({ hop, hit, active, end }) {
  return [[0, ready], [hop.time * 0.4, hopping], [hop.time * 0.8, hopping], [hop.time + 0.03, crouched], [hit - 0.02, crouched],
    [hit + 0.03, lunging], [hit + active + 0.12, lunging], [end, ready]];
}
const strikes = {
  slash: strikeFrames(0, RONIN_MOVES.slash),
  thrust: thrustFrames(RONIN_MOVES.thrust),
  sweep: strikeFrames(2, RONIN_MOVES.sweep),
  double: strikeFrames(0, RONIN_MOVES.double, low),
  counter: strikeFrames(0, RONIN_MOVES.counter, swept),
  riposte: strikeFrames(2, RONIN_MOVES.riposte, lunging),
};

export function roninStrikeAt(id, elapsed) {
  const frames = strikes[id];
  return sample(frames, Math.min(elapsed, frames.at(-1)[0] - 1e-4));
}

// 打完甩掉刀上的血：刀舉到另一側，往下斜甩，停在身側低處。
const raisedAcross = {
  grip: [-0.06, 0.3, 0.42], blade: [-0.75, -0.9, -2.2],
  left: [-0.36, -0.16, -0.02], torso: [-0.05, -0.32, 0], frontFoot: [0, 0, 0.06],
};
const loweredBlade = {
  grip: [0.46, -0.2, 0.16], blade: [0.42, 0.62, -0.9],
  left: [-0.36, -0.16, 0.02], torso: [0.06, 0.22, 0], frontFoot: [0, 0, 0.1],
};
const flickFrames = [[0, ready], [0.4, raisedAcross], [0.62, raisedAcross], [0.74, loweredBlade], [1, loweredBlade]];
/** 甩血的瞬間（秒） */
export const RONIN_FLICK_AT = 0.72;
export const roninFlickAt = (elapsed) => sample(flickFrames, Math.min(elapsed, flickFrames.at(-1)[0] - 1e-4));

/** 實戰連射，以第一發開火為零點。 */
export function roninVolleyAt(elapsed) {
  const drawTime = Math.min(shotTimes[0] + elapsed, volleyFrames.at(-1)[0] - 1e-4);
  return { ...sample(volleyFrames, drawTime), drawTime };
}

/** 後撤後的單發：舉槍停住瞄準，開火後把連射最後一發的收槍動作壓進 fire～end。 */
export function roninSnipeAt(elapsed, { raised, fire, end }) {
  const aimed = volleyFrames[0][0], shot = shotTimes.at(-1);
  const time = elapsed < fire ? aimed * Math.min(1, elapsed / raised) : shot + (RONIN_FOLLOW_DURATION - shot) * (elapsed - fire) / (end - fire);
  return roninFollowUpAt(Math.min(time, RONIN_FOLLOW_DURATION - 1e-4));
}

const comboDuration = RONIN_ATTACKS.reduce((sum, clip) => sum + clip.frames.at(-1)[0], 0);

export function roninMotionAt(time, selected = -1) {
  const single = RONIN_ATTACKS[selected];
  const duration = single ? single.frames.at(-1)[0] : comboDuration;
  let elapsed = time % (duration + 0.36);
  if (single && elapsed >= duration) {
    // 單招循環從收勢銜接回該招起點，避免中段招式跳回待機。
    return sample([single.frames.at(-1), [duration + 0.36, single.frames[0][1]]], elapsed);
  }
  for (const clip of RONIN_ATTACKS) {
    if (single && clip !== single) continue;
    const length = clip.frames.at(-1)[0];
    if (elapsed < length) {
      const motion = sample(clip.frames, elapsed);
      if (clip === RONIN_ATTACKS[3]) motion.drawTime = elapsed;
      return motion;
    }
    elapsed -= length;
  }
  return null;
}

const flashGeometry = new THREE.OctahedronGeometry(1);
const flashMaterial = new THREE.MeshBasicMaterial({ color: 0xffd181 });
flashGeometry.userData.shared = flashMaterial.userData.shared = true;

export function attachRoninGun(char) {
  const u = char.userData;
  if (u.tripleGun) return;
  const gun = makeWeaponMesh('triple_gun');
  gun.position.set(0, 0.02, 0.02);
  gun.visible = false;
  const flash = new THREE.Mesh(flashGeometry, flashMaterial);
  gun.add(flash);
  u.hands.l.add(gun);
  u.tripleGun = { gun, flash };
}

function drawGun(char, time) {
  attachRoninGun(char);
  const u = char.userData;
  const { gun, flash } = u.tripleGun;
  const draw = THREE.MathUtils.smoothstep(time, 0.16, 0.32) * (1 - THREE.MathUtils.smoothstep(time, 0.8, 0.99));
  const index = shotTimes.findLastIndex((shot) => shot <= time);
  const since = index < 0 ? Infinity : time - shotTimes[index];
  const kick = Math.exp(-since * 30);
  gun.visible = true;
  // 長槍從身側低位抬至肩前，限制下壓角度，避免拔槍時槍口穿地。
  u.hands.l.rotation.set(0.39 * (1 - draw) - kick * 0.085, -u.inner.rotation.y, 0, 'YXZ');
  u.hands.l.position.z -= kick * 0.068;
  flash.visible = since < 0.075;
  if (flash.visible) {
    flash.position.fromArray(TRIPLE_MUZZLES[index]);
    const size = 1 - since / 0.075;
    flash.scale.set(0.082 * size, 0.082 * size, 0.17 * size);
    flash.position.z += flash.scale.z;
  }
}

// 在共用步態之後覆蓋握法，避免跑步抬刀或讓頭跟著上身低垂。
export function poseRonin(char, running, motion) {
  const u = char.userData;
  const { inner, head, hands, pivot } = u;
  if (u.tripleGun) u.tripleGun.gun.visible = false;
  head.rotation.set(0, 0, 0);
  if (running) {
    const swing = Math.cos(u.gait.phase);
    inner.rotation.set(0.37, 0, 0.035 * swing);
    head.quaternion.copy(inner.quaternion).invert();
    pivot.position.set(0.416, -0.125 + 0.03 * swing, -0.13 - 0.09 * swing);
    pivot.rotation.set(0.49, Math.PI - 0.14, 0);
    pivot.rotateY(-KATANA_YAW);
    hands.r.position.copy(pivot.position);
    hands.r.rotation.set(0.12, 0, -0.24);
    hands.l.position.set(-0.367, -0.065, 0.16 + swing * 0.23);
  } else if (motion) {
    inner.position.x += motion.body[0];
    inner.position.y += motion.body[1];
    inner.position.z += motion.body[2];
    inner.rotation.set(...motion.torso);
    head.quaternion.copy(inner.quaternion).invert();
    pivot.position.fromArray(motion.grip);
    pivot.rotation.set(...motion.blade);
    pivot.rotateY(-KATANA_YAW * motion.align);
    hands.r.position.copy(pivot.position);
    hands.r.quaternion.copy(pivot.quaternion);
    hands.l.position.fromArray(motion.left);
    if (motion.drawTime >= 0.16 && motion.drawTime < 0.99) drawGun(char, motion.drawTime);
  }
}

/** 彈反甩刀時同步抬槍，progress 到 1 即可開火。邊彈反邊連射時會超過 1，每 0.18 秒加 1，第一發在 1。 */
export function poseRoninDraw(char, progress) {
  char.userData.hands.l.position.lerp(new THREE.Vector3(...firing.left), THREE.MathUtils.smoothstep(progress, 0, 1));
  drawGun(char, progress <= 1 ? 0.16 + 0.16 * progress : Math.min(0.8, shotTimes[0] + (progress - 1) * 0.18));
}

// 槍管撥彈的三種架勢：hand 左手位置，aim 槍口方向（俯仰、左右），flick 撥開時左右擺動多少。槍身一律打橫，不像要開槍。
const guards = {
  front: { hand: [-0.2, 0.1, 0.52], aim: [-0.35, 1.25], flick: 0.6 },
  gunSide: { hand: [-0.52, 0.12, 0.2], aim: [-0.5, 0.25], flick: 0.6 },
  swordSide: { hand: [0.02, 0.2, 0.5], aim: [-0.45, 1.6], flick: 0.5 },
  back: { hand: [-0.42, 0.34, -0.12], aim: [-0.5, 2.5], flick: 0.5 },
};
const guardEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const guardTurn = new THREE.Quaternion();

/** 疊在刀招上的左手動作，只動左手與頭。turn 是來彈相對於正面的角度，swing 撥的方向（1／-1），low 壓低槍管（突刺的刀橫在胸前，不壓低會疊在一起）。 */
export function poseRoninGuard(char, { t, turn, swing, low }, { raise, flick, end }) {
  attachRoninGun(char);
  const { inner, head, hands, tripleGun: { gun, flash } } = char.userData;
  const { smoothstep } = THREE.MathUtils;
  const side = Math.abs(turn), pose = side > 2.1 ? guards.back : side < 0.7 ? guards.front : turn < 0 ? guards.gunSide : guards.swordSide;
  const weight = smoothstep(t, 0, raise) * (1 - smoothstep(t, flick, end));
  const sway = swing * pose.flick * (smoothstep(t, raise * 0.5, flick) - 0.5);
  const drop = low && pose !== guards.back ? 1 : 0;
  hands.l.position.lerp(new THREE.Vector3(...pose.hand).add(new THREE.Vector3(0, -0.3 * drop, 0.05 * drop)), weight);
  guardTurn.setFromEuler(guardEuler.set(pose.aim[0] + 0.3 * drop, pose.aim[1] + sway, 0));
  hands.l.quaternion.slerp(guardTurn, weight);
  gun.visible = weight > 0.15;
  flash.visible = false;
  head.quaternion.copy(inner.quaternion).invert().multiply(guardTurn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, THREE.MathUtils.clamp(turn, -0.6, 0.6) * weight));
}

const posedParts = ({ inner, head, pivot, hands, boots }) => [inner, head, pivot, hands.r, hands.l, ...boots];

/** 記下目前姿勢，out 可重複使用上一幀的紀錄。 */
export function captureRoninPose(char, out = null) {
  const parts = posedParts(char.userData);
  out ??= parts.map(() => ({ position: new THREE.Vector3(), quaternion: new THREE.Quaternion() }));
  parts.forEach((part, i) => {
    out[i].position.copy(part.position);
    out[i].quaternion.copy(part.quaternion);
  });
  return out;
}

/** 換動作時從上一個姿勢銜接，progress 從 0 到 1。 */
export function blendRoninPose(char, from, progress) {
  posedParts(char.userData).forEach((part, i) => {
    part.position.lerp(from[i].position, 1 - progress);
    part.quaternion.slerp(from[i].quaternion, 1 - progress);
  });
}
