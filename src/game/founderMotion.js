import { applyPose, mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';
import { FOUNDER_CHARGE, FOUNDER_FIRE, FOUNDER_STUN } from '../data/founder.js';
import { setFounderProps, slingCannon } from './founderModel.js';

/** 鑄砲匠巴爾薩的動作，姿勢欄位見 bossClips.js。 */
const FIRE = FOUNDER_FIRE;
// 舉彈的分段：grab 抓住炸彈，up 離開背架，ready 舉到頭頂；丟出後 empty 秒背架是空的
const GRAB = 0.12, UP = 0.3, READY = 0.45, EMPTY = 0.55;
const STUN = { sit: 0.4, end: FOUNDER_STUN.time };

// 手砲架在右肩，左手扶著前方橫把。
const guard = {
  weapon: [0.33, y(0.9), 0.1], rot: [0, -0.04, 0], grip: 1, body: [0, -0.04, 0], torso: [0.03, -0.14, 0], look: [0.02, 0],
  footR: [0.05, 0, -0.13], footL: [-0.05, 0, 0.13],
};
// 平時：砲口朝天扛著，左手叉腰。
const resting = { weapon: [0.36, y(0.76), 0.2], rot: [-0.95, 0.12, 0], left: [-0.41, y(0.52), 0.12], torso: [-0.05, 0, 0], look: [-0.04, 0], footR: [0.04, 0, 0], footL: [-0.04, 0, 0] };
const running = { weapon: [0.36, y(0.82), 0.16], rot: [-0.4, -0.1, 0], left: [-0.42, y(0.62), 0.16], body: [0, -0.05, 0.05], torso: [0.24, 0, 0] };

const kicked = { ...guard, weapon: [0.34, y(0.95), -0.1], rot: [-0.24, -0.04, 0], body: [0, -0.07, -0.12], torso: [-0.2, -0.2, 0], look: [-0.06, 0] };
const fire = {
  name: '壓制開砲',
  frames: [[0, guard], ...Array.from({ length: FIRE.shots }, (_, i) => FIRE.raise + i * FIRE.every).flatMap((t) => [[t, guard], [t + 0.05, kicked, 'linear'], [t + 0.36, guard]]), [FIRE.raise + FIRE.shots * FIRE.every, guard]],
};

// 舉彈：手砲放到腰側，雙手伸到背後抓起炸彈，舉過頭頂。
const wide = { rot: [0, 0, 0], grip: 0, footR: [0.09, 0, -0.02], footL: [-0.09, 0, 0.02] };
const lowered = { ...guard, weapon: [0.43, y(0.5), 0.06], rot: [0.6, 0.1, 0], grip: 0, left: [-0.36, y(0.9), -0.2], torso: [0.12, 0, 0] };
const reach = { ...wide, weapon: [0.27, y(0.72), -0.5], left: [-0.27, y(0.72), -0.5], body: [0, -0.12, 0.05], torso: [0.12, 0, 0], look: [0.1, 0] };
const heave = { ...wide, weapon: [0.29, y(1.16), -0.42], left: [-0.29, y(1.16), -0.42], body: [0, -0.1, 0.02], torso: [-0.1, 0, 0] };
const overhead = { ...wide, weapon: [0.28, y(1.55), -0.13], left: [-0.28, y(1.55), -0.13], body: [0, 0.02, 0], torso: [-0.05, 0, 0], look: [-0.05, 0] };
const strain = (s) => ({ ...overhead, weapon: [0.28 + 0.015 * s, y(1.57), -0.13], left: [-0.28 + 0.015 * s, y(1.57), -0.13], body: [0.015 * s, 0, 0], torso: [-0.07, 0, 0.035 * s], look: [-0.08, 0] });
const leanBack = { ...overhead, weapon: [0.28, y(1.5), -0.3], left: [-0.28, y(1.5), -0.3], body: [0, -0.08, -0.08], torso: [-0.28, 0, 0] };
const tossed = { ...wide, weapon: [0.3, y(0.98), 0.62], left: [-0.3, y(0.98), 0.62], body: [0, -0.08, 0.14], torso: [0.42, 0, 0], footR: [0.07, 0, 0.2], footL: [-0.08, 0, -0.14] };
const reloadDip = { ...reach, weapon: [0.27, y(0.55), -0.46], left: [-0.27, y(0.55), -0.46], body: [0, -0.15, 0] };
const charging = (name, time) => {
  const swell = [];
  for (let t = READY + 0.2, side = 1; t < time - 0.3; t += 0.16, side = -side) swell.push([t, strain(side)]);
  return {
    name,
    frames: [[0, guard], [GRAB - 0.03, lowered], [GRAB + 0.05, reach], [UP, heave], [READY, overhead], ...swell, [time - 0.12, leanBack], [time + 0.04, tossed, 'in'], [time + 0.25, tossed],
      [time + EMPTY, reloadDip], [time + FOUNDER_CHARGE.end - 0.2, reach], [time + FOUNDER_CHARGE.end, guard]],
  };
};
const THROW_AT = { charge: FOUNDER_CHARGE.time, chargeHurt: FOUNDER_CHARGE.hurt };

// 被打斷：炸彈在手上炸開，一屁股坐倒，頭晃來晃去。
const blasted = { ...wide, weapon: [0.55, y(1.25), -0.1], left: [-0.55, y(1.25), -0.1], body: [0, -0.02, -0.14], torso: [-0.4, 0, 0], look: [-0.3, 0] };
const seated = { ...wide, weapon: [0.47, y(0.36), 0.06], left: [-0.47, y(0.36), 0.06], body: [0, -0.24, -0.16], torso: [0.1, 0, 0], look: [0.16, 0], footR: [0.12, 0.05, 0.36], footL: [-0.12, 0.05, 0.36] };
const dizzy = (s) => ({ ...seated, torso: [0.12, 0.05 * s, 0.13 * s], look: [0.18, 0.32 * s] });
const stun = {
  name: '被打斷、暈眩',
  frames: [[0, overhead], [0.08, blasted, 'linear'], [STUN.sit, { ...seated, body: [0, -0.28, -0.18] }, 'in'], [STUN.sit + 0.12, seated], ...[1, -1, 1, -1].map((s, i) => [0.85 + i * 0.44, dizzy(s)]), [STUN.end - 0.25, { ...guard, ...wide, weapon: [0.42, y(0.6), 0.1], left: [-0.38, y(0.6), 0.2], body: [0, -0.16, 0], torso: [0.3, 0, 0] }], [STUN.end, guard]],
};

export const FOUNDER_CLIPS = {
  fire, charge: charging('舉彈蓄力、丟出', THROW_AT.charge), chargeHurt: charging('舉彈蓄力（半血）', THROW_AT.chargeHurt), stun,
};

export function founderStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(resting, guard, moving ? Math.max(alert, 0.3) : alert);
  return moving ? stride(pose, gait, runs ? 1.2 : 0.5) : pose;
}

/** 動作進行到 t 秒時，炸彈在哪、多熱，砲管多紅。 */
export function founderProps(kind, t) {
  if (kind === 'fire') return { gun: Math.min(1, Math.max(0, (t - FIRE.raise) / (FIRE.shots * FIRE.every)) * 0.8 + 0.1), laugh: true };
  if (THROW_AT[kind]) {
    const time = THROW_AT[kind];
    if (t < GRAB) return {};
    if (t < time) return { bomb: 'hands', heat: Math.min(1, Math.max(0, (t - UP) / (time - UP))), lit: t > UP, laugh: t > UP, slung: true };
    return { bomb: t < time + EMPTY ? null : 'back', slung: t < time + FOUNDER_CHARGE.end - 0.1, laugh: t < time + EMPTY };
  }
  if (kind === 'stun') return { bomb: t < STUN.end - 0.2 ? null : 'back', burnt: true, slung: t < STUN.end - 0.15 };
  return {};
}

/** 擺好姿勢之後更新砲、炸彈與臉。kind 是目前的動作，沒有動作就省略。 */
export function dressFounder(char, kind = null, t = 0, time = 0) {
  const props = founderProps(kind, t);
  slingCannon(char, !!props.slung);
  setFounderProps(char, { ...props, time });
}

export function poseFounder(char, pose, { time = 0, stepping = false, kind = null, t = 0 } = {}) {
  applyPose(char, pose, { time, stepping });
  dressFounder(char, kind, t, time);
}
