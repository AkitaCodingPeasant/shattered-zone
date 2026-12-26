import { mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';
import { LISTENER_BELLS, LISTENER_DODGE, LISTENER_POUNCE, LISTENER_SONAR, LISTENER_SWEEP, LISTENER_THROW } from '../data/listener.js';

/** 聽風者索爾坎的動作，姿勢欄位見 bossClips.js。 */
const TAU = Math.PI * 2;
// 微駝著背，投矛當手杖拄著。
const resting = { weapon: [0.42, y(0.74), 0.16], rot: [-1.52, 0, 0], left: [-0.34, y(0.56), 0.08], body: [0, -0.03, 0], torso: [0.14, 0, 0], look: [0.06, 0] };
// 側耳聽聲音：左手攏在耳邊。
const listening = { ...resting, left: [-0.42, y(1.12), 0.06], torso: [0.14, 0.3, 0.12], look: [0, -0.55] };
const guard = { weapon: [0.36, y(0.72), 0.02], rot: [-0.06, -0.12, 0], left: [-0.32, y(0.72), 0.26], body: [0, -0.07, 0], torso: [0.2, -0.25, 0], footR: [0.04, 0, -0.14], footL: [-0.04, 0, 0.14] };
const running = { weapon: [0.44, y(0.58), 0], rot: [0.06, 0.05, 0], left: [-0.36, y(0.74), 0.16], body: [0, -0.1, 0.08], torso: [0.46, 0, 0] };

const T = LISTENER_THROW;
const raised = { ...guard, weapon: [0.36, y(1.2), -0.2], rot: [-0.05, 0, 0], left: [-0.18, y(0.98), 0.5], body: [0, -0.02, -0.12], torso: [-0.12, 0.45, 0], footR: [0.05, 0, -0.26], footL: [-0.04, 0, 0.2] };
const released = { ...guard, weapon: [0.18, y(0.96), 0.68], rot: [0.4, 0, 0], left: [-0.36, y(0.62), -0.16], body: [0, -0.08, 0.16], torso: [0.36, -0.55, 0], footR: [0.05, 0, 0.18], footL: [-0.04, 0, 0.1] };
const redraw = { ...raised, weapon: [0.3, y(1.16), -0.3], rot: [-0.5, 0, 0] };
const throwing = (count) => {
  const frames = [[0, guard], [0.24, raised]];
  for (let i = 0; i < count; i++) {
    const t = T.aim + i * T.next;
    if (i) frames.push([t - T.next + 0.2, redraw], [t - 0.14, raised]);
    frames.push([t - 0.05, raised], [t + 0.04, released, 'in']);
  }
  const last = T.aim + (count - 1) * T.next;
  return [...frames, [last + 0.18, released], [last + T.end, guard]];
};

const P = LISTENER_POUNCE, land = P.windup + P.air;
const crouched = { ...guard, weapon: [0.36, y(0.6), -0.04], body: [0, -0.28, -0.06], torso: [0.5, -0.2, 0], look: [-0.3, 0], footR: [0.07, 0, -0.2], footL: [-0.07, 0, 0.16] };
const airborne = { ...guard, weapon: [0.12, y(1.25), 0.2], rot: [0.7, 0, 0], grip: 1, body: [0, 0.05, 0], torso: [-0.2, 0, 0], footR: [0.05, 0.12, -0.2], footL: [-0.05, 0.2, 0.06] };
const planted = { ...guard, weapon: [0.1, y(0.74), 0.4], rot: [1.15, 0, 0], grip: 1, body: [0, -0.28, 0.06], torso: [0.6, 0, 0], footR: [0.08, 0, -0.26], footL: [-0.07, 0, 0.24] };
const pounce = { name: '撲擊', frames: [[0, guard], [P.windup * 0.6, crouched], [P.windup, crouched], [P.windup + 0.12, airborne], [land - 0.08, airborne], [land + 0.02, planted, 'in'], [land + P.end - 0.35, planted], [land + P.end, guard]] };

const S = LISTENER_SWEEP;
const wound = { ...guard, weapon: [0.4, y(0.74), -0.08], rot: [0.03, 1.3, 0], left: [-0.28, y(0.78), 0.3], body: [0, -0.12, 0], torso: [0.14, 0, 0], whirl: 0.9 };
const swung = { ...wound, weapon: [0.44, y(0.72), 0.2], rot: [0.04, 0.9, 0], left: [-0.42, y(0.8), 0], body: [0, -0.1, 0], torso: [0.16, 0, 0.14] };
const sweep = {
  name: '近身橫掃',
  frames: [[0, guard], [S.ready, wound], [S.hit - 0.04, wound], [S.hit + S.active, { ...swung, whirl: 0.9 - TAU * 0.85 }, 'linear'], [S.hit + S.active + 0.2, { ...swung, whirl: -TAU, body: [0, -0.18, 0] }], [S.end - 0.2, { ...swung, whirl: -TAU, body: [0, -0.18, 0] }], [S.end, { ...guard, whirl: -TAU }]],
};

const B = LISTENER_BELLS;
const gathering = { ...guard, left: [-0.24, y(0.4), 0.22], torso: [0.26, 0.4, 0] };
const scattered = { ...guard, left: [-0.4, y(0.96), 0.56], body: [0, -0.04, 0.05], torso: [0.12, -0.4, 0] };
const bells = { name: '撒鈴', frames: [[0, guard], [B.cast - 0.18, gathering], [B.cast - 0.08, gathering], [B.cast + 0.04, scattered, 'in'], [B.cast + 0.2, scattered], [B.end, guard]] };

const N = LISTENER_SONAR;
const hoisted = { ...resting, weapon: [0.36, y(1.12), 0.26], left: [-0.3, y(0.86), 0.24], body: [0, 0.04, 0], torso: [-0.12, 0, 0], look: [-0.2, 0] };
const struck = { ...resting, weapon: [0.36, y(0.62), 0.3], left: [-0.42, y(1.12), 0.06], body: [0, -0.15, 0.02], torso: [0.32, 0, 0], look: [0.1, 0] };
const sonar = { name: '頓矛聽音', frames: [[0, resting], [N.plant - 0.22, hoisted], [N.plant - 0.1, hoisted], [N.plant, struck, 'in'], [N.end - 0.2, { ...struck, look: [0.1, -0.5] }], [N.end, resting]] };

// 耳鳴：雙手摀耳，左右搖晃。
const deaf = { ...guard, weapon: [0.42, y(1.14), 0.04], rot: [-1.35, 0, 0.2], left: [-0.42, y(1.14), 0.04], body: [0, -0.16, 0], torso: [0.42, 0, 0], look: [0.3, 0] };
const swayed = (s) => ({ ...deaf, body: [0.05 * s, -0.2, 0], torso: [0.5, 0.12 * s, 0.17 * s], look: [0.36, 0.2 * s] });
const stun = { name: '耳鳴', frames: [[0, guard], [0.14, deaf, 'linear'], ...[1, -1, 1].map((s, i) => [0.45 + i * 0.4, swayed(s)]), [B.stun - 0.15, deaf], [B.stun, guard]] };

const ducked = { ...guard, body: [0, -0.24, 0.06], torso: [0.5, 0.2, 0.3], look: [-0.2, 0] };
const dash = { name: '聽聲閃彈', frames: [[0, guard], [LISTENER_DODGE.time * 0.4, ducked], [LISTENER_DODGE.time, ducked]] };

export const LISTENER_CLIPS = { dash, throw: { name: '投矛', frames: throwing(1) }, volley: { name: '連投三支', frames: throwing(3) }, pounce, sweep, bells, sonar, stun };

/** hearing 0～1：停下來側耳聽的程度 */
export function listenerStance({ moving, running: runs, alert = 1, hearing = 0 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(mixPose(resting, guard, moving ? Math.max(alert, 0.5) : alert), listening, moving ? 0 : hearing);
  return moving ? stride(pose, gait, runs ? 1 : 0.4) : pose;
}

/** 剛丟出去、還沒抽出下一支時，手上沒有矛。 */
export function holdsSpear(kind, t) {
  if (kind !== 'throw' && kind !== 'volley') return true;
  const sent = kind === 'throw' ? 0 : Math.min(2, Math.floor((t - T.aim) / T.next)), since = t - T.aim - sent * T.next;
  return t < T.aim || since > 0.2;
}
