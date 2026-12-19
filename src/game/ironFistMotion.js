import { RUNES } from '../data/runes.js';

const zero = [0, 0, 0];
const ready = {
  l: zero, r: zero, lTurn: zero, rTurn: zero, body: zero, torso: zero,
  frontFoot: zero, backFoot: zero, head: zero,
};

export const IRON_FIST_ATTACKS = [
  {
    name: '左直拳', front: 0, hitAt: 0.26,
    frames: [
      [0, ready],
      [0.18, { l: [-0.046, 0.035, -0.13], r: [-0.025, 0.05, 0.035], torso: [-0.04, 0.24, 0.08],
        body: [-0.03, -0.025, -0.055], frontFoot: [-0.015, 0.04, 0.055] }],
      [0.26, { l: [0.165, 0.092, 0.42], lTurn: [0.12, -0.17, -0.16], r: [-0.055, 0.065, -0.05],
        torso: [0.16, -0.26, -0.08], body: [-0.072, -0.052, 0.16], frontFoot: [-0.04, 0, 0.23], backFoot: [0.012, 0.016, -0.06] }],
      [0.33, { l: [0.14, 0.078, 0.35], lTurn: [0.18, -0.13, -0.2], r: [-0.05, 0.055, -0.035],
        torso: [0.18, -0.27, -0.065], body: [-0.06, -0.058, 0.14], frontFoot: [-0.04, 0, 0.23], backFoot: [0.012, 0, -0.06] }],
      [0.57, ready],
    ],
  },
  {
    name: '右重拳', front: 1, hitAt: 0.42,
    frames: [
      [0, ready],
      [0.31, { r: [0.145, 0.12, -0.21], rTurn: [-0.28, 0.54, 0.25], l: [0.11, 0.03, 0.06],
        torso: [-0.07, 0.52, -0.13], body: [0.082, -0.08, -0.065], frontFoot: [0.09, 0.07, 0.1], backFoot: [-0.035, 0, -0.095] }],
      [0.42, { r: [-0.31, 0.048, 0.49], rTurn: [0.25, -0.55, -0.26], l: [0.035, 0.07, 0.005],
        torso: [0.22, -0.35, 0.18], body: [0.034, -0.095, 0.19], frontFoot: [0.13, 0, 0.255], backFoot: [-0.07, 0.04, -0.095] }],
      [0.52, { r: [-0.34, -0.045, 0.35], rTurn: [0.32, -0.63, -0.3], l: [0.03, 0.047, -0.01],
        torso: [0.26, -0.44, 0.16], body: [0.015, -0.105, 0.15], frontFoot: [0.13, 0, 0.255], backFoot: [-0.07, 0, -0.095] }],
      [0.83, ready],
    ],
  },
  {
    name: '雙拳下砸', front: 0, hitAt: 0.59,
    frames: [
      [0, ready],
      [0.45, { l: [-0.054, 0.56, 0.03], r: [0.052, 0.62, 0.044], lTurn: [-1.25, 0.03, -0.18], rTurn: [-1.25, -0.03, 0.18],
        torso: [-0.24, 0, 0.02], body: [0, 0.035, -0.1], frontFoot: [-0.115, 0, 0.11], backFoot: [0.115, 0, 0.09] }],
      [0.59, { l: [0.083, -0.48, 0.14], r: [-0.087, -0.42, 0.17], lTurn: [1.31, -0.04, -0.04], rTurn: [1.31, 0.04, 0.04],
        torso: [0.48, 0, 0.02], body: [0, -0.23, 0.155], frontFoot: [-0.115, 0, 0.17], backFoot: [0.115, 0, 0.15] }],
      [0.71, { l: [0.062, -0.38, 0.17], r: [-0.056, -0.33, 0.18], lTurn: [1, 0, 0], rTurn: [1, 0, 0],
        torso: [0.42, 0, 0], body: [0, -0.185, 0.13], frontFoot: [-0.115, 0, 0.17], backFoot: [0.115, 0, 0.15] }],
      [1.07, ready],
    ],
  },
];

const ATTACK_RATE = { punch: 2, slam: 4, leap: 2 };
const leapImpact = IRON_FIST_ATTACKS[2].hitAt;
const leapWindup = leapImpact - RUNES.quake.air;
export const IRON_FIST_TAKEOFF = leapWindup / ATTACK_RATE.leap;
const leapLanding = IRON_FIST_TAKEOFF + RUNES.quake.air;
export const IRON_FIST_STUN_DURATION = 1.3;
const wallStun = {
  front: 0,
  frames: [
    [0, ready],
    [0.12, { l: [-0.12, 0.06, -0.13], r: [0.11, 0.08, -0.17], lTurn: [-0.32, 0, 0.25], rTurn: [-0.31, 0, -0.27],
      body: [0, -0.065, -0.15], torso: [-0.44, 0.12, 0.12], head: [-0.19, 0.12, 0.16],
      frontFoot: [-0.072, 0.047, 0.08], backFoot: [0.115, 0, -0.21] }],
    [0.34, { l: [0.205, 0.27, 0.007], r: [0.085, -0.21, -0.08], lTurn: [-0.66, 0.24, 0.4],
      body: [-0.078, -0.16, -0.035], torso: [0.24, -0.11, 0.22], head: [0.23, -0.26, -0.2],
      frontFoot: [-0.09, 0, 0.14], backFoot: [0.13, 0, -0.2] }],
    [0.72, { l: [0.16, 0.24, 0.03], r: [0.059, -0.27, -0.05], lTurn: [-0.47, 0.29, 0.28],
      body: [0.055, -0.18, -0.07], torso: [0.28, 0.1, -0.16], head: [0.31, 0.3, 0.21],
      frontFoot: [-0.09, 0, 0.14], backFoot: [0.13, 0, -0.2] }],
    [1.07, { l: [0.055, 0.09, -0.02], r: [0.03, -0.12, -0.06],
      body: [0.022, -0.071, -0.04], torso: [0.12, -0.025, 0.047], head: [0.085, -0.11, -0.085],
      frontFoot: [-0.056, 0, 0.07], backFoot: [0.065, 0.035, -0.086] }],
    [IRON_FIST_STUN_DURATION, ready],
  ],
};

export function ironFistStunMotionAt(elapsed) {
  return ironFistFrame(wallStun, elapsed);
}

const previewMoves = IRON_FIST_ATTACKS.map((clip, index) => {
  const kind = index === 2 ? 'leap' : 'punch';
  const airborne = kind === 'leap' ? RUNES.quake.air : 0;
  return { clip, kind, duration: (clip.frames.at(-1)[0] - airborne) / ATTACK_RATE[kind] + airborne };
});

/** 縮短跳躍的蓄力和收招，滯空時間沿用玩家震地擊。 */
export function ironFistAttackTime(kind, elapsed) {
  if (kind !== 'leap' || elapsed < IRON_FIST_TAKEOFF) return elapsed * ATTACK_RATE[kind];
  if (elapsed < leapLanding) return leapWindup + elapsed - IRON_FIST_TAKEOFF;
  return leapImpact + (elapsed - leapLanding) * ATTACK_RATE.leap;
}

/** 直接從預覽時間取樣，單招、完整連段和定格使用同一組姿勢。 */
export function ironFistMotionAt(time, selected = -1) {
  const moves = selected < 0 ? previewMoves : previewMoves.slice(selected, selected + 1);
  const duration = moves.reduce((sum, move) => sum + move.duration, 0);
  let elapsed = time % (duration + 0.56);
  for (const move of moves) {
    if (elapsed >= move.duration) {
      elapsed -= move.duration;
      continue;
    }
    return ironFistFrame(move.clip, ironFistAttackTime(move.kind, elapsed));
  }
  return null;
}

export function ironFistFrame({ frames, front }, elapsed) {
  const index = frames.findIndex(([t]) => t > elapsed);
  if (index < 1) return null;
  const [start, from] = frames[index - 1], [stop, to] = frames[index];
  const k = (elapsed - start) / (stop - start);
  const blend = index === 2 ? k * k : k * k * (3 - 2 * k);
  const motion = { front, grip: zero, blade: zero };
  for (const [part, rest] of Object.entries(ready)) {
    const a = from[part] ?? rest, b = to[part] ?? rest;
    motion[part] = a.map((value, axis) => value + (b[axis] - value) * blend);
  }
  return motion;
}
