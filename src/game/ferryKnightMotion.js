import { mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';
import { FERRY_KNIGHT_RUSH as RUSH, FERRY_KNIGHT_SWEEP as SWEEP, FERRY_KNIGHT_THRUST as THRUST } from '../data/ferryKnight.js';

/**
 * 渡口騎士艾德蒙的姿勢與招式影格，欄位見 bossClips.js。
 * 出手與收招的時間讀 src/data/ferryKnight.js。
 */
// 守在渡口：矛直立拄地，站得筆挺
const resting = { weapon: [0.45, y(0.72), 0.14], rot: [-1.54, 0, 0], left: [-0.38, y(0.5), 0.1], torso: [-0.03, 0, 0] };
// 備戰：側身，雙手持矛指向前方
const guard = { weapon: [0.33, y(0.62), -0.08], rot: [-0.05, -0.16, 0], grip: 1, body: [0, -0.05, 0], torso: [0.12, -0.28, 0], footR: [0.05, 0, -0.17], footL: [-0.04, 0, 0.17] };
const running = { ...guard, weapon: [0.36, y(0.56), -0.04], rot: [0, -0.12, 0], body: [0, -0.08, 0.08], torso: [0.42, -0.08, 0], look: [-0.12, 0] };

// 壓矛蓄勢：整個人伏低，矛尖對準目標
const coiled = { ...guard, weapon: [0.33, y(0.55), -0.4], rot: [0.03, -0.13, 0], body: [0, -0.25, -0.12], torso: [0.46, -0.32, 0], look: [-0.25, 0], footR: [0.08, 0, -0.36], footL: [-0.05, 0, 0.24] };
const rushing = { ...running, weapon: [0.33, y(0.52), -0.12], rot: [0.02, -0.13, 0], body: [0, -0.18, 0.14], torso: [0.66, -0.1, 0], look: [-0.35, 0], footR: [0.03, 0.1, -0.42], footL: [-0.03, 0.03, 0.36] };
const rushing2 = { ...rushing, footR: [0.03, 0.03, 0.36], footL: [-0.03, 0.1, -0.42] };
// 收矛：矛往後拉到底，露出明顯的停頓
const drawn = { ...guard, weapon: [0.37, y(0.74), -0.4], rot: [0.05, -0.12, 0], body: [0, -0.1, -0.16], torso: [0.04, -0.6, 0], look: [0, 0.1], footR: [0.07, 0, -0.32], footL: [-0.05, 0, 0.24] };
const thrust = { ...guard, weapon: [0.13, y(0.68), 0.4], rot: [0.13, -0.04, 0], body: [0, -0.2, 0.28], torso: [0.42, 0.34, 0], look: [-0.2, 0], footR: [0.06, 0, -0.32], footL: [-0.04, 0, 0.46] };
// 刺空：矛尖卡進地面，彎腰拔矛
const stuck = { ...thrust, weapon: [0.13, y(0.72), 0.32], rot: [0.44, -0.04, 0], body: [0, -0.22, 0.22], torso: [0.56, 0.2, 0] };
const tug = { ...stuck, weapon: [0.14, y(0.77), 0.24], body: [0, -0.15, 0.08], torso: [0.3, 0.1, 0.06] };

const wound = { ...guard, weapon: [0.36, y(0.72), 0.1], rot: [0.06, 1.25, 0], grip: 0, left: [-0.1, y(0.74), 0.36], body: [0, -0.12, 0], torso: [0.12, 0.5, 0] };
const swept = { ...wound, weapon: [0.12, y(0.7), 0.4], rot: [0.08, -1.2, 0], left: [-0.42, y(0.66), 0.02], body: [0, -0.14, 0.05], torso: [0.18, -0.5, 0] };

const STEP = 0.16; // 突進時一步多久
const jab = [[0, rushing], [THRUST.hit * 0.5, drawn], [THRUST.hit - 0.08, drawn], [THRUST.hit, thrust, 'in'], [THRUST.hit + THRUST.active, thrust]];

export const FERRY_KNIGHT_CLIPS = {
  windup: { name: '壓矛', frames: [[0, guard], [RUSH.windup / 2, coiled], [RUSH.windup, coiled]] },
  rush: { name: '突進', frames: Array.from({ length: Math.ceil(RUSH.dist / RUSH.speed / STEP) + 2 }, (_, i) => [i * STEP, i % 2 ? rushing2 : rushing, 'linear']) },
  thrust: { name: '貫刺命中', frames: [...jab, [THRUST.hit + THRUST.active + 0.17, thrust], [THRUST.end, guard]] },
  stuck: {
    name: '貫刺落空',
    frames: [...jab, [THRUST.hit + THRUST.active + 0.1, stuck], [THRUST.missEnd - 0.8, stuck], [THRUST.missEnd - 0.6, tug], [THRUST.missEnd - 0.44, stuck], [THRUST.missEnd - 0.24, tug], [THRUST.missEnd, guard]],
  },
  sweep: { name: '橫掃', frames: [[0, guard], [SWEEP.hit - 0.14, wound], [SWEEP.hit - 0.03, wound], [SWEEP.hit + SWEEP.active, swept, 'linear'], [SWEEP.hit + 0.4, swept], [SWEEP.end, guard]] },
};

export function ferryKnightStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(resting, guard, moving ? Math.max(alert, 0.35) : alert);
  return moving ? stride(pose, gait, runs ? 1 : 0.4) : pose;
}
