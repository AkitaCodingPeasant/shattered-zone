import { mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';

/** 渡口騎士手下的姿勢與招式影格，欄位見 bossClips.js。目前只供角色預覽，時間暫定。盾牌固定在左手上。 */

// ---------- 盾兵 ----------
const shieldRest = { weapon: [0.44, y(0.5), 0.12], rot: [0.75, 0, 0], left: [-0.16, y(0.66), 0.4] };
const shieldGuard = { weapon: [0.47, y(0.68), -0.1], rot: [-1.15, 0, 0], left: [0, y(0.7), 0.44], body: [0, -0.05, 0], torso: [0.06, 0, 0], footR: [0.05, 0, -0.16], footL: [-0.04, 0, 0.1] };
// 架盾：盾緣頂在地上，整個人縮到盾後，頂得住也擋得到後面的弩兵
const braced = { ...shieldGuard, left: [0, y(0.78), 0.46], body: [0, -0.16, -0.02], torso: [0.12, 0, 0], footR: [0.09, 0, -0.3], footL: [-0.05, 0, 0.12] };
const hoisted = { ...shieldGuard, left: [0, y(0.86), 0.42], body: [0, 0.02, -0.04] };
const pulled = { ...shieldGuard, left: [0, y(0.76), 0.32], body: [0, -0.1, -0.12], footR: [0.06, 0, -0.26] };
const shoved = { ...shieldGuard, left: [0, y(0.8), 0.62], body: [0, -0.06, 0.18], torso: [0.2, 0, 0], footR: [0.05, 0, -0.24], footL: [-0.04, 0, 0.34] };
const shieldRun = { ...shieldGuard, left: [0, y(0.74), 0.5], torso: [0.16, 0, 0], body: [0, -0.08, 0.05] };

// ---------- 槍兵 ----------
const spearRest = { weapon: [0.42, y(0.68), 0.12], rot: [-1.54, 0, 0], left: [-0.36, y(0.5), 0.08] };
const spearGuard = { weapon: [0.31, y(0.66), -0.06], rot: [-0.04, -0.14, 0], grip: 1, body: [0, -0.04, 0], torso: [0.1, -0.24, 0], footR: [0.05, 0, -0.14], footL: [-0.04, 0, 0.14] };
const spearRun = { ...spearGuard, weapon: [0.34, y(0.6), -0.02], body: [0, -0.06, 0.06], torso: [0.32, -0.08, 0] };
const cocked = { ...spearGuard, weapon: [0.35, y(0.74), -0.36], body: [0, -0.08, -0.12], torso: [0.04, -0.5, 0], footR: [0.06, 0, -0.26], footL: [-0.04, 0, 0.18] };
const lunged = { ...spearGuard, weapon: [0.13, y(0.7), 0.34], rot: [0.08, -0.03, 0], body: [0, -0.14, 0.2], torso: [0.32, 0.28, 0], footR: [0.05, 0, -0.26], footL: [-0.04, 0, 0.36] };

// ---------- 弩兵 ----------
const bowRest = { weapon: [0.24, y(0.56), 0.2], rot: [0.5, -0.5, 0], grip: 1 };
// 躲在盾後：蹲低，弩斜舉在胸前
const hidden = { weapon: [0.17, y(0.66), 0.17], rot: [-0.85, -0.3, 0], grip: 1, body: [0, -0.27, 0], torso: [0.2, 0, 0], look: [-0.1, 0], footR: [0.07, 0, -0.16], footL: [-0.07, 0, 0.1] };
const bowRun = { weapon: [0.24, y(0.62), 0.2], rot: [-0.25, -0.55, 0], grip: 1, body: [0, -0.06, 0.05], torso: [0.32, 0, 0] };
// 探頭：身體往旁邊滑出盾牌，只露出來瞄準、射擊
const PEEK = 0.72;
const peek = (s, lift = 0, back = 0) => ({ weapon: [0.13, y(0.9), 0.24 - back], rot: [-lift, -0.08, 0], grip: 1, body: [s * PEEK, -0.06, 0.02 - back * 0.5], torso: [0.08 - back, 0, -s * 0.16], footR: [s * PEEK + (s > 0 ? 0.08 : -0.1), 0, 0], footL: [s * PEEK + (s > 0 ? 0.1 : -0.08), 0, 0.05] });
// 蹲回盾後上弦：弩口朝下頂著地，左手往上拉
const cranking = (pull) => ({ ...hidden, weapon: [0.12, y(0.72), 0.26], rot: [1.15, 0, 0], grip: 0, left: [-0.06, y(0.5 + pull * 0.24), 0.4 - pull * 0.08], torso: [0.3, 0, 0], look: [0.2, 0] });
const peekShot = (s) => [[0, hidden], [0.32, peek(s)], [0.95, peek(s)], [0.99, peek(s, 0.12, 0.08), 'linear'], [1.15, peek(s)], [1.42, hidden],
  [1.65, cranking(0)], [2, cranking(1)], [2.15, cranking(0)], [2.5, cranking(1)], [2.75, hidden]];

export const FERRY_GUARD_CLIPS = {
  shield: {
    brace: { name: '架盾', frames: [[0, shieldGuard], [0.22, hoisted], [0.36, braced, 'in'], [2.2, braced], [2.5, shieldGuard]] },
    shove: { name: '盾推', frames: [[0, shieldGuard], [0.35, pulled], [0.45, pulled], [0.55, shoved, 'in'], [0.8, shoved], [1.15, shieldGuard]] },
  },
  spear: { thrust: { name: '踏步刺', frames: [[0, spearGuard], [0.35, cocked], [0.5, cocked], [0.58, lunged, 'in'], [0.85, lunged], [1.25, spearGuard]] } },
  bow: { right: { name: '從右側探頭射擊', frames: peekShot(1) }, left: { name: '從左側探頭射擊', frames: peekShot(-1) } },
};

const STANCES = { shield: [shieldRest, shieldGuard, shieldRun], spear: [spearRest, spearGuard, spearRun], bow: [bowRest, hidden, bowRun] };
export const ferryGuardStance = (kind) => ({ moving, running, alert = 1 }, gait) => {
  const [rest, guard, run] = STANCES[kind];
  const pose = running ? mixPose(run, run, 0) : mixPose(rest, guard, alert);
  return moving ? stride(pose, gait, running ? 0.9 : 0.35) : pose;
};
