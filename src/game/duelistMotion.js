import { mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';
import { DUELIST_COIL, DUELIST_COMBO, DUELIST_COUNTER, DUELIST_DODGE, DUELIST_FLECHE, DUELIST_LONG, DUELIST_SALUTE, DUELIST_SLIP, DUELIST_THRUST } from '../data/duelist.js';

/** 決鬥者萊卡的動作，姿勢欄位見 bossClips.js。刺擊的影格時間從劍尖反光起算。 */
// 側身對敵：劍在前，左手揚在身後。
const guard = {
  weapon: [0.3, y(0.78), 0.36], rot: [-0.14, -0.12, 0], left: [-0.34, y(0.92), -0.24], torso: [0.02, -0.5, 0], look: [0, 0],
  footR: [0.02, 0, 0.17], footL: [-0.05, 0, -0.17],
};
const resting = { weapon: [0.36, y(0.6), 0.12], rot: [0.95, 0.15, 0], left: [-0.33, y(0.55), -0.05], torso: [0, -0.1, 0] };
const running = { weapon: [0.42, y(0.62), -0.1], rot: [0.5, 2.6, 0], left: [-0.34, y(0.78), 0.2], body: [0, -0.04, 0.05], torso: [0.34, 0, 0] };

const coiled = { ...guard, weapon: [0.36, y(0.95), -0.14], rot: [0.02, -0.04, 0], left: [-0.2, y(0.86), 0.36], body: [0, -0.09, -0.12], torso: [-0.02, 0.55, 0], footR: [0.03, 0, 0.12], footL: [-0.05, 0, -0.26] };
const extended = { ...guard, weapon: [0.12, y(0.9), 0.78], rot: [0.02, 0, 0], left: [-0.32, y(0.72), -0.52], body: [0, -0.15, 0.24], torso: [0.24, -0.72, 0], footR: [0.02, 0, 0.5], footL: [-0.05, 0, -0.34] };
const deep = { ...extended, weapon: [0.1, y(0.84), 0.9], left: [-0.34, y(0.8), -0.6], body: [0, -0.24, 0.34], torso: [0.36, -0.75, 0], footR: [0.02, 0, 0.62], footL: [-0.06, 0, -0.44] };
const back = { ...guard, body: [0, -0.03, -0.05] };

const stab = (name, M, reach) => ({
  name, frames: [[0, coiled], [M.hit - 0.07, { ...coiled, weapon: [0.37, y(0.95), -0.2] }], [M.hit, reach, 'in'], [M.hit + M.active + 0.08, reach], [M.end, back]],
});
const coil = { name: '收劍', frames: [[0, guard], [0.18, coiled], [DUELIST_COIL.slow, coiled]] };

// 長刺落空：劍尖插進地裡，拔了兩下才出來。
const L = DUELIST_LONG, start = L.hit + L.active;
const stuck = { ...deep, weapon: [0.12, y(0.6), 0.74], rot: [0.52, 0, 0], left: [-0.2, y(0.66), 0.4], body: [0, -0.22, 0.16], torso: [0.5, -0.4, 0] };
const tug = { ...stuck, weapon: [0.14, y(0.66), 0.6], rot: [0.44, 0, 0], left: [0.02, y(0.66), 0.56], body: [0, -0.16, -0.04], torso: [0.2, -0.3, 0] };
const longMiss = {
  name: '長刺落空',
  frames: [[0, coiled], [L.hit - 0.07, coiled], [L.hit, deep, 'in'], [start, deep], [start + 0.14, stuck], [start + 0.45, stuck], [start + 0.6, tug, 'in'], [start + 0.72, stuck], [start + 0.95, stuck],
    [start + 1.12, tug, 'in'], [L.miss - 0.2, { ...guard, body: [0, -0.02, -0.16], torso: [-0.12, -0.2, 0], weapon: [0.32, y(0.98), 0.2], rot: [-0.8, 0, 0] }], [L.miss, guard]],
};

// 舉劍禮：劍直立在臉前，最後往下一揮。
const S = DUELIST_SALUTE.time;
const upright = { ...guard, weapon: [0.08, y(0.9), 0.36], rot: [-1.5, 0, 0], left: [-0.32, y(0.5), -0.16], body: [0, 0.02, 0], torso: [-0.04, 0, 0], footR: [-0.05, 0, 0], footL: [0.05, 0, 0] };
const salute = { name: '舉劍禮', frames: [[0, guard], [0.2, upright], [S - 0.12, { ...upright, weapon: [0.08, y(0.94), 0.36] }], [S, { ...upright, weapon: [0.4, y(0.7), 0.3], rot: [0.5, 0.7, 0] }]] };

const slipping = { ...coiled, body: [0, -0.2, 0], torso: [0.3, 0.6, 0.25] };
const slip = { name: '側閃', frames: [[0, upright], [DUELIST_SLIP.time * 0.4, slipping], [DUELIST_SLIP.time, slipping]] };
const dash = { name: '閃過來彈', frames: [[0, guard], [DUELIST_DODGE.time * 0.4, { ...slipping, torso: [0.4, 0.2, -0.3] }], [DUELIST_DODGE.time, slipping]] };
// 收招：垂劍喘口氣，是主要的破綻。
const lowered = { ...guard, weapon: [0.38, y(0.6), 0.22], rot: [0.55, 0.2, 0], left: [-0.32, y(0.6), -0.1], body: [0, -0.07, -0.02], torso: [0.2, -0.2, 0], look: [0.12, 0] };
const rest = { name: '收招', frames: [[0, back], [0.25, lowered], [DUELIST_COMBO.rest - 0.25, lowered], [DUELIST_COMBO.rest, guard]] };

export const DUELIST_CLIPS = {
  coil, thrust: stab('連刺', DUELIST_THRUST, extended), rest, salute, long: stab('長刺', L, deep), longMiss, slip, dash, fleche: stab('跑動突刺', DUELIST_FLECHE, deep), counter: stab('反刺', DUELIST_COUNTER, deep),
};

export function duelistStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(resting, guard, moving ? Math.max(alert, 0.4) : alert);
  return moving ? stride(pose, gait, runs ? 1 : 0.4) : pose;
}
