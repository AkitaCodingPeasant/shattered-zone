import { mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';
import { GATEKEEPER_CHARGE as CHARGE, GATEKEEPER_COMMAND as COMMAND, GATEKEEPER_HAMMER as HAMMER, GATEKEEPER_HUNT as HUNT } from '../data/gatekeeper.js';

/**
 * 城堡守將奧德溫的姿勢與招式影格，欄位見 bossClips.js。
 * 出手與收招的時間讀 src/data/gatekeeper.js。
 */
// 守門：鎚頭拄地，雙手疊在握把上
const resting = { weapon: [0.1, y(0.86), 0.36], rot: [1.5, 0, 0], left: [-0.02, y(0.93), 0.36], torso: [-0.03, 0, 0], footR: [0.07, 0, 0], footL: [-0.07, 0, 0] };
// 備戰：戰鎚斜扛在右肩前，不擋住臉
const guard = { weapon: [0.43, y(0.56), 0.1], rot: [-0.92, 0.12, 0], grip: 1, body: [0, -0.05, 0], torso: [0.1, -0.18, 0], footR: [0.08, 0, -0.14], footL: [-0.06, 0, 0.16] };
const running = { ...guard, weapon: [0.44, y(0.56), 0], rot: [-0.55, 0.1, 0], body: [0, -0.08, 0.08], torso: [0.4, -0.06, 0], look: [-0.14, 0] };

// 下令：單手把鎚高舉過頭，左手往前一指
const raised = { ...guard, weapon: [0.4, y(1.28), 0.02], rot: [-1.35, 0, 0], grip: 0, left: [-0.34, y(0.7), 0.16], body: [0, 0.02, -0.04], torso: [-0.16, 0.05, 0], look: [-0.06, 0] };
const point = { ...raised, weapon: [0.4, y(0.86), 0.34], rot: [-0.12, 0, 0], left: [-0.4, y(0.58), 0.06], body: [0, -0.08, 0.1], torso: [0.24, -0.1, 0] };

// 衝撞：右肩在前、鎚收在身側
const coiled = { ...guard, weapon: [0.42, y(0.5), -0.3], rot: [0.1, -0.4, 0], grip: 0, left: [-0.3, y(0.78), 0.24], body: [0, -0.2, -0.14], torso: [0.42, 0.42, 0], look: [-0.2, -0.3], footR: [0.1, 0, -0.34], footL: [-0.08, 0, 0.24] };
const ram = { ...coiled, body: [0, -0.16, 0.16], torso: [0.62, 0.52, 0], look: [-0.35, -0.4], footR: [0.04, 0.1, -0.4], footL: [-0.04, 0.03, 0.36] };
const ram2 = { ...ram, footR: [0.04, 0.03, 0.36], footL: [-0.04, 0.1, -0.4] };
const skid = { ...ram, body: [0, -0.14, 0.04], torso: [0.1, 0.3, 0], footR: [0.1, 0, 0.3], footL: [-0.1, 0, -0.1] };
// 撞牆：往後彈開，單膝跪著搖頭
const bounced = { ...guard, weapon: [0.5, y(0.4), 0.1], rot: [0.5, 0.5, 0], grip: 0, left: [-0.4, y(0.9), 0.1], body: [0, 0, -0.16], torso: [-0.4, 0, 0.1], look: [-0.3, 0] };
const kneel = { ...bounced, weapon: [0.44, y(0.42), 0.3], rot: [0.75, 0.1, 0], left: [-0.2, y(0.86), 0.26], body: [0, -0.28, 0], torso: [0.42, 0.1, 0.08], look: [0.2, 0.25], footR: [0.12, 0, -0.36], footL: [-0.1, 0, 0.2] };
const kneel2 = { ...kneel, torso: [0.46, -0.06, -0.06], look: [0.2, -0.3] };

// 重鎚：扛到背後再砸下
const heaved = { ...guard, weapon: [0.2, y(1.14), -0.12], rot: [-2.2, 0, 0], body: [0, 0, -0.1], torso: [-0.3, -0.1, 0], look: [0.1, 0], footR: [0.09, 0, -0.26], footL: [-0.07, 0, 0.2] };
const smashed = { ...guard, weapon: [0.08, y(0.6), 0.36], rot: [0.42, 0, 0], body: [0, -0.24, 0.16], torso: [0.6, 0.1, 0], look: [-0.3, 0], footR: [0.09, 0, -0.28], footL: [-0.07, 0, 0.36] };
const tug = { ...smashed, weapon: [0.09, y(0.65), 0.28], body: [0, -0.18, 0.02], torso: [0.36, 0.02, 0.07] };

const STEP = 0.17; // 衝撞時一步多久
const blow = [[0, guard], [HAMMER.hit * 0.45, heaved], [HAMMER.hit * 0.75, heaved], [HAMMER.hit, smashed, 'in'], [HAMMER.hit + HAMMER.active, smashed]];
/** 鎚頭卡地 time 秒，拔兩次才拔出來 */
const stuck = (time) => {
  const from = HAMMER.hit + HAMMER.active, end = from + time;
  return [...blow, [end - time * 0.5, smashed], [end - time * 0.4, tug], [end - time * 0.3, smashed], [end - time * 0.16, tug], [end, guard]];
};
const dazed = (time) => [[0, ram], [0.14, bounced], [0.45, kneel], [time * 0.45, kneel2], [time * 0.65, kneel], [time - 0.35, kneel2], [time, guard]];

export const GATEKEEPER_CLIPS = {
  command: { name: '下令齊射', frames: [[0, guard], [0.3, raised], [COMMAND.hit - 0.06, raised], [COMMAND.hit + 0.08, point, 'in'], [COMMAND.hit + 0.3, point], [COMMAND.end, guard]] },
  stand: { name: '拄鎚站定', frames: [[0, guard], [0.55, resting]] },
  windup: { name: '衝撞蓄勢', frames: [[0, guard], [CHARGE.windup * 0.5, coiled], [CHARGE.windup, coiled]] },
  charge: { name: '破門衝撞', frames: Array.from({ length: Math.ceil(CHARGE.dist / CHARGE.speed / STEP) + 2 }, (_, i) => [i * STEP, i % 2 ? ram2 : ram, 'linear']) },
  brake: { name: '煞住', frames: [[0, ram], [0.2, skid], [CHARGE.end, guard]] },
  crash: { name: '撞牆暈住', frames: dazed(CHARGE.crash) },
  crashHunt: { name: '撞牆暈住（追擊）', frames: dazed(CHARGE.crash * HUNT.stuck) },
  hammer: { name: '重鎚命中', frames: [...blow, [HAMMER.hit + 0.35, smashed], [HAMMER.end, guard]] },
  stuck: { name: '重鎚卡地', frames: stuck(HAMMER.miss) },
  stuckHunt: { name: '重鎚卡地（追擊）', frames: stuck(HAMMER.miss * HUNT.stuck) },
};

export function gatekeeperStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(resting, guard, moving ? Math.max(alert, 0.6) : alert);
  return moving ? stride(pose, gait, runs ? 1 : 0.45) : pose;
}
