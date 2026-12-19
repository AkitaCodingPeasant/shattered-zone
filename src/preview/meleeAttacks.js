// 位移和轉角都以角色的待機姿勢為基準，+z 朝前。
const ready = {
  grip: [0, 0, 0], blade: [0, 0, 0], body: [0, 0, 0], torso: [0, 0, 0],
  frontFoot: [0, 0, 0], backFoot: [0, 0, 0],
};

const longsword = [
  {
    name: '橫斬', range: 2.3, arc: 1.9, windup: 0.16, recover: 0.23, followTime: 0.09, front: 1,
    windupPose: {
      grip: [0.17, 0.12, -0.20], blade: [0.22, 1.53, -0.18],
      body: [-0.08, -0.04, -0.05], torso: [-0.08, 0.57, 0.13],
      frontFoot: [0.12, 0.05, 0.11], backFoot: [-0.08, 0, -0.10],
    },
    impactPose: {
      grip: [-0.08, 0.11, 0.20], blade: [0.32, 0.02, 0.22],
      body: [0.04, -0.08, 0.12], torso: [0.15, 0.03, -0.12],
      frontFoot: [0.17, 0, 0.22], backFoot: [-0.08, 0, -0.10],
    },
    followPose: {
      grip: [-0.38, 0.03, 0.18], blade: [0.42, -1.48, 0.42],
      body: [0.10, -0.07, 0.16], torso: [0.17, -0.53, -0.14],
      frontFoot: [0.17, 0, 0.22], backFoot: [-0.08, 0.035, -0.10],
    },
  },
  {
    name: '直刺', range: 2.8, width: 0.5, windup: 0.20, recover: 0.32, followTime: 0.09, front: 0,
    windupPose: {
      grip: [-0.05, 0.10, -0.27], blade: [0.43, 0.18, 0.18],
      body: [0.06, -0.09, -0.13], torso: [0.08, 0.42, 0.04],
      frontFoot: [-0.02, 0.10, 0.14], backFoot: [0.09, 0, -0.25],
    },
    impactPose: {
      grip: [-0.24, 0.14, 0.47], blade: [0.16, 0.05, -0.05],
      body: [-0.035, -0.13, 0.27], torso: [0.29, -0.02, -0.06],
      frontFoot: [-0.04, 0, 0.39], backFoot: [0.09, 0.045, -0.25],
    },
    followPose: {
      grip: [-0.21, 0.12, 0.42], blade: [0.20, 0.04, -0.08],
      body: [-0.04, -0.13, 0.31], torso: [0.26, 0, -0.06],
      frontFoot: [-0.04, 0, 0.39], backFoot: [0.09, 0.035, -0.22],
    },
  },
  {
    name: '下劈', range: 2.4, arc: 0.95, windup: 0.35, recover: 0.53, followTime: 0.13, front: 1,
    windupPose: {
      grip: [0.01, 0.65, -0.13], blade: [-1.74, 0.08, -0.32],
      body: [0.02, 0.03, -0.14], torso: [-0.27, 0.17, 0.10],
      frontFoot: [0.13, 0.10, 0.14], backFoot: [-0.10, 0, -0.16],
    },
    impactPose: {
      grip: [-0.23, 0.26, 0.35], blade: [0.48, 0.01, 0.07],
      body: [0, -0.15, 0.22], torso: [0.38, 0, -0.05],
      frontFoot: [0.16, 0, 0.32], backFoot: [-0.10, 0, -0.16],
    },
    followPose: {
      grip: [-0.19, 0.22, 0.38], blade: [0.48, -0.03, 0.11],
      body: [0, -0.17, 0.24], torso: [0.43, 0, -0.04],
      frontFoot: [0.16, 0, 0.32], backFoot: [-0.10, 0, -0.16],
    },
  },
];

const spear = [
  {
    name: '踏步貫刺', range: 3.4, width: 0.55, windup: 0.28, recover: 0.45, followTime: 0.12, front: 0,
    windupPose: {
      grip: [0.12, 0.10, -0.43], blade: [0.06, -0.27, 0.12],
      body: [0.07, -0.10, -0.18], torso: [-0.05, 0.27, 0.07],
      frontFoot: [-0.04, 0.09, 0.15], backFoot: [0.11, 0, -0.28],
    },
    impactPose: {
      grip: [-0.15, 0.14, 0.42], blade: [-0.13, 0.08, -0.08],
      body: [-0.04, -0.14, 0.36], torso: [0.24, -0.08, -0.04],
      frontFoot: [-0.09, 0, 0.49], backFoot: [0.11, 0.06, -0.28],
    },
    followPose: {
      grip: [-0.15, 0.12, 0.35], blade: [-0.10, 0.07, -0.08],
      body: [-0.04, -0.14, 0.32], torso: [0.21, -0.07, -0.04],
      frontFoot: [-0.09, 0, 0.49], backFoot: [0.11, 0.025, -0.22],
    },
  },
];

const dagger = [
  {
    name: '低身切入', range: 1.7, arc: 1.3, windup: 0.10, recover: 0.17, followTime: 0.06, front: 1,
    windupPose: {
      grip: [0.13, -0.13, -0.12], blade: [0.55, 1.09, -0.23],
      body: [-0.04, -0.16, 0.01], torso: [0.17, 0.42, 0.10],
      frontFoot: [0.08, 0.06, 0.10], backFoot: [-0.08, 0, -0.10],
    },
    impactPose: {
      grip: [-0.08, -0.07, 0.19], blade: [0.15, 0.02, 0.29],
      body: [0.05, -0.17, 0.16], torso: [0.25, 0.02, -0.12],
      frontFoot: [0.11, 0, 0.23], backFoot: [-0.08, 0.03, -0.10],
    },
    followPose: {
      grip: [-0.33, 0.00, 0.15], blade: [0.04, -1.04, 0.37],
      body: [0.04, -0.13, 0.15], torso: [0.17, -0.34, -0.10],
      frontFoot: [0.11, 0, 0.23], backFoot: [-0.08, 0.02, -0.08],
    },
  },
  {
    name: '反手回切', range: 1.7, arc: 1.3, windup: 0.09, recover: 0.17, followTime: 0.06, front: 0,
    windupPose: {
      grip: [-0.35, 0.12, 0.01], blade: [-0.39, -1.26, 0.24],
      body: [0.05, -0.07, 0.01], torso: [0.05, -0.41, -0.14],
      frontFoot: [-0.07, 0.065, 0.11], backFoot: [0.07, 0, -0.13],
    },
    impactPose: {
      grip: [-0.03, 0.09, 0.22], blade: [0.19, -0.05, -0.42],
      body: [-0.05, -0.09, 0.12], torso: [0.16, 0.02, 0.09],
      frontFoot: [-0.10, 0, 0.23], backFoot: [0.07, 0.02, -0.13],
    },
    followPose: {
      grip: [0.22, 0.07, 0.14], blade: [0.26, 1.02, -0.52],
      body: [-0.08, -0.08, 0.12], torso: [0.16, 0.36, 0.11],
      frontFoot: [-0.10, 0, 0.23], backFoot: [0.07, 0.02, -0.10],
    },
  },
  {
    name: '跨步突刺', range: 1.8, width: 0.55, windup: 0.16, recover: 0.32, followTime: 0.08, front: 0,
    windupPose: {
      grip: [0.04, -0.10, -0.25], blade: [0.17, 0.18, -0.12],
      body: [0.05, -0.12, -0.13], torso: [0.06, 0.36, 0.06],
      frontFoot: [-0.02, 0.08, 0.13], backFoot: [0.08, 0, -0.20],
    },
    impactPose: {
      grip: [-0.20, 0.12, 0.37], blade: [0.00, 0.09, 0.13],
      body: [-0.06, -0.18, 0.26], torso: [0.34, -0.09, -0.11],
      frontFoot: [-0.06, 0, 0.34], backFoot: [0.08, 0.045, -0.20],
    },
    followPose: {
      grip: [-0.22, 0.11, 0.34], blade: [0.03, 0.09, 0.15],
      body: [-0.07, -0.17, 0.27], torso: [0.30, -0.09, -0.10],
      frontFoot: [-0.06, 0, 0.34], backFoot: [0.08, 0.03, -0.17],
    },
  },
];

export const MELEE_ATTACKS = { longsword, spear, dagger };

/** 同一時間點會得到同一個架勢，慢速播放和定格共用。 */
export function meleeAttackAt(attacks, time, selected = -1) {
  const move = attacks[selected];
  const duration = move ? move.windup + move.recover : attacks.reduce((total, step) => total + step.windup + step.recover, 0);
  let elapsed = time % (duration + 0.55);
  if (elapsed >= duration) return null;

  let index = move ? selected : 0;
  while (index < attacks.length - 1) {
    const step = attacks[index];
    const stepDuration = step.windup + step.recover;
    if (elapsed < stepDuration) break;
    elapsed -= stepDuration;
    index++;
  }

  const attack = attacks[index];
  const { windup, recover, followTime, windupPose, impactPose, followPose } = attack;
  const loadTime = windup * 0.72;
  const followEnd = windup + followTime;
  const poses = [ready, windupPose, impactPose, followPose, ready];
  const times = [0, loadTime, windup, followEnd, windup + recover];
  const next = times.findIndex((end, i) => i > 0 && elapsed < end);
  if (next < 0) return null;
  const from = poses[next - 1];
  const to = poses[next];
  const progress = (elapsed - times[next - 1]) / (times[next] - times[next - 1]);
  const blend = next === 2 ? progress * progress : progress * progress * (3 - 2 * progress);
  const motion = { front: attack.front };
  for (const part of Object.keys(ready)) {
    motion[part] = from[part].map((value, axis) => value + (to[part][axis] - value) * blend);
  }
  const impactAge = elapsed - windup;
  const opacity = impactAge < 0 ? 0.08 + 0.18 * elapsed / windup : 0.62 * Math.max(0, 1 - impactAge / 0.18);
  return { index, motion, opacity };
}
