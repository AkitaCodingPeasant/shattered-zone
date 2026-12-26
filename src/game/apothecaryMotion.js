import { mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';
import { APOTHECARY_BREAK, APOTHECARY_ESCAPE, APOTHECARY_FLASK, APOTHECARY_NEEDLE } from '../data/apothecary.js';

/** 藥劑師賀朗特的動作，姿勢欄位見 bossClips.js。 */
// 拄著枴杖站得筆直，左手背在身後。
const resting = { weapon: [0.36, y(0.66), 0.24], rot: [1.42, 0, 0], left: [-0.2, y(0.56), -0.32], torso: [-0.03, 0, 0] };
const guard = { weapon: [0.34, y(0.7), 0.26], rot: [0.85, -0.1, 0], left: [-0.33, y(0.66), 0.2], torso: [0.03, -0.12, 0], footR: [0.02, 0, 0.08], footL: [-0.02, 0, -0.08] };
const running = { weapon: [0.4, y(0.64), 0.02], rot: [0.55, -0.2, 0], left: [-0.36, y(0.7), 0.12], body: [0, -0.04, 0.04], torso: [0.28, 0, 0] };

const F = APOTHECARY_FLASK;
const reaching = { ...guard, left: [-0.12, y(0.6), 0.3], torso: [0.1, -0.2, 0] };
const raised = { ...guard, left: [-0.36, y(1.42), -0.06], body: [0, 0.02, -0.06], torso: [-0.14, 0.32, 0], look: [-0.14, -0.1], footL: [-0.03, 0, -0.2], footR: [0.02, 0, 0.16] };
const thrown = { ...guard, left: [-0.02, y(0.92), 0.66], body: [0, -0.05, 0.1], torso: [0.24, -0.45, 0], footL: [-0.03, 0, 0.2] };
const flask = { name: '擲瓶', frames: [[0, guard], [F.grab, reaching], [0.3, raised], [F.raise - 0.1, { ...raised, left: [-0.38, y(1.46), -0.14], torso: [-0.18, 0.42, 0] }], [F.raise + 0.02, thrown, 'in'], [F.raise + 0.14, thrown], [F.end, guard]] };

const N = APOTHECARY_NEEDLE;
const aimed = { ...guard, weapon: [0.2, y(0.98), 0.32], rot: [0, 0, 0], grip: 1, torso: [0.05, -0.3, 0], look: [0.03, 0], footR: [0.03, 0, -0.14], footL: [-0.02, 0, 0.16] };
const recoiled = { ...aimed, weapon: [0.21, y(1), 0.22], rot: [-0.14, 0, 0], torso: [-0.02, -0.3, 0] };
const needle = { name: '枴杖毒針', frames: [[0, guard], [0.18, aimed], ...Array.from({ length: N.shots }, (_, i) => N.aim + i * N.interval).flatMap((t) => [[t, aimed], [t + 0.05, recoiled, 'linear'], [t + 0.18, aimed]]), [N.aim + (N.shots - 1) * N.interval + N.end, guard]] };

const E = APOTHECARY_ESCAPE;
const lifted = { ...guard, left: [-0.24, y(1.25), 0.18], torso: [-0.05, 0.1, 0] };
const smashed = { ...guard, left: [-0.1, y(0.3), 0.42], body: [0, -0.18, 0.04], torso: [0.5, -0.1, 0] };
const leaping = { ...guard, weapon: [0.46, y(0.8), 0.1], left: [-0.46, y(0.84), 0.12], body: [0, 0.04, 0], torso: [0.26, 0, 0], footR: [0.02, 0.1, 0.24], footL: [-0.02, 0.14, 0.12] };
const landed = { ...guard, body: [0, -0.16, 0], torso: [0.3, 0, 0], footR: [0.04, 0, 0.16], footL: [-0.04, 0, -0.2] };
const escape = { name: '脫身', frames: [[0, guard], [0.16, lifted], [E.smash, smashed, 'in'], [E.hop[0], smashed], [E.hop[0] + 0.1, leaping], [E.hop[1] - 0.05, leaping], [E.hop[1] + 0.05, landed], [E.end, guard]] };

// 瓶子碎在手上：摀著臉咳嗽，靠枴杖撐著。
const B = APOTHECARY_BREAK.stun;
const burst = { ...guard, left: [-0.42, y(1.2), 0.02], body: [0, -0.03, -0.12], torso: [-0.3, 0.2, -0.1], look: [-0.2, 0.3] };
const cough = { ...guard, weapon: [0.3, y(0.62), 0.42], rot: [1.45, 0, 0], left: [-0.03, y(0.94), 0.36], body: [0, -0.14, 0], torso: [0.42, 0, 0.05], look: [0.2, 0] };
const hack = { ...cough, body: [0, -0.2, 0.03], torso: [0.6, 0.05, -0.05], look: [0.32, 0] };
const stun = {
  name: '瓶子碎在手上',
  frames: [[0, raised], [0.08, burst, 'linear'], [0.35, cough], ...Array.from({ length: Math.floor((B - 0.76) / 0.42) }, (_, i) => [[0.6 + i * 0.42, hack], [0.76 + i * 0.42, cough]]).flat(), [B - 0.2, cough], [B, guard]],
};

export const APOTHECARY_CLIPS = { flask, needle, escape, stun };

export function apothecaryStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(resting, guard, moving ? Math.max(alert, 0.5) : alert);
  return moving ? stride(pose, gait, runs ? 1 : 0.4) : pose;
}

/** 動作途中左手有沒有拿著瓶子。 */
export const holdsFlask = (kind, t) => (kind === 'flask' && t >= F.grab && t < F.raise) || (kind === 'escape' && t < E.smash);
