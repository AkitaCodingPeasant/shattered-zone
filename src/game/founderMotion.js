import { applyPose, mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';
import { setFounderProps, slingCannon } from './founderModel.js';

/**
 * 鑄砲匠巴爾薩的動作，姿勢欄位見 bossClips.js。
 * 目前只供角色預覽看外觀，時間是暫定的，數值定案後改讀 src/data/ 的資料。
 */
const FIRE = { every: 0.6, shots: 3 };
const CHARGE = { grab: 0.22, up: 0.55, ready: 0.75, throw: 2.55, end: 3.1, reload: 3.6 };
const STUN = { sit: 0.4, end: 2.9 };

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
  frames: [[0, guard], ...Array.from({ length: FIRE.shots }, (_, i) => 0.3 + i * FIRE.every).flatMap((t) => [[t, guard], [t + 0.05, kicked, 'linear'], [t + 0.36, guard]]), [0.3 + FIRE.shots * FIRE.every, guard]],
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
const swell = [];
for (let t = CHARGE.ready + 0.2, s = 1; t < CHARGE.throw - 0.3; t += 0.16, s = -s) swell.push([t, strain(s)]);
const charge = {
  name: '舉彈蓄力、丟出',
  frames: [[0, guard], [CHARGE.grab - 0.06, lowered], [CHARGE.grab + 0.06, reach], [CHARGE.up, heave], [CHARGE.ready, overhead], ...swell, [CHARGE.throw - 0.12, leanBack], [CHARGE.throw + 0.04, tossed, 'in'], [CHARGE.throw + 0.25, tossed],
    [CHARGE.end, reloadDip], [CHARGE.reload - 0.2, reach], [CHARGE.reload, guard]],
};

// 被打斷：炸彈在手上炸開，一屁股坐倒，頭晃來晃去。
const blasted = { ...wide, weapon: [0.55, y(1.25), -0.1], left: [-0.55, y(1.25), -0.1], body: [0, -0.02, -0.14], torso: [-0.4, 0, 0], look: [-0.3, 0] };
const seated = { ...wide, weapon: [0.47, y(0.36), 0.06], left: [-0.47, y(0.36), 0.06], body: [0, -0.24, -0.16], torso: [0.1, 0, 0], look: [0.16, 0], footR: [0.12, 0.05, 0.36], footL: [-0.12, 0.05, 0.36] };
const dizzy = (s) => ({ ...seated, torso: [0.12, 0.05 * s, 0.13 * s], look: [0.18, 0.32 * s] });
const stun = {
  name: '被打斷、暈眩',
  frames: [[0, overhead], [0.08, blasted, 'linear'], [STUN.sit, { ...seated, body: [0, -0.28, -0.18] }, 'in'], [STUN.sit + 0.12, seated], ...[1, -1, 1, -1].map((s, i) => [0.85 + i * 0.44, dizzy(s)]), [STUN.end - 0.25, { ...guard, ...wide, weapon: [0.42, y(0.6), 0.1], left: [-0.38, y(0.6), 0.2], body: [0, -0.16, 0], torso: [0.3, 0, 0] }], [STUN.end, guard]],
};

export const FOUNDER_CLIPS = { fire, charge, stun };

export function founderStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(resting, guard, moving ? Math.max(alert, 0.3) : alert);
  return moving ? stride(pose, gait, runs ? 1.2 : 0.5) : pose;
}

/** 動作進行到 t 秒時，炸彈在哪、多熱，砲管多紅。 */
export function founderProps(kind, t) {
  if (kind === 'fire') return { gun: Math.min(1, Math.max(0, (t - 0.25) / (FIRE.shots * FIRE.every)) * 0.8 + 0.1), laugh: true };
  if (kind === 'charge') {
    if (t < CHARGE.grab) return {};
    const heat = Math.min(1, Math.max(0, (t - CHARGE.up) / (CHARGE.throw - CHARGE.up)));
    if (t < CHARGE.throw) return { bomb: 'hands', heat, lit: t > CHARGE.up, laugh: t > CHARGE.up, slung: true };
    return { bomb: t < CHARGE.end ? null : 'back', slung: t < CHARGE.reload - 0.1, laugh: t < CHARGE.end };
  }
  if (kind === 'stun') return { bomb: t < 0.05 ? 'hands' : t < STUN.end - 0.2 ? null : 'back', heat: 1, burnt: t >= 0.05, slung: t < STUN.end - 0.15 };
  return {};
}

/** 擺姿勢並更新砲與炸彈。kind 是目前的動作，沒有動作就省略。 */
export function poseFounder(char, pose, { time = 0, stepping = false, kind = null, t = 0 } = {}) {
  applyPose(char, pose, { time, stepping });
  const props = founderProps(kind, t);
  slingCannon(char, !!props.slung);
  if (props.bomb === 'back' || !props.bomb) props.heat = 0;
  setFounderProps(char, { ...props, time });
}
