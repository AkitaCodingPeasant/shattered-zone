// 位移和轉角都以角色的待機姿勢為基準，+z 朝前。
const longsword = [
  {
    name: '橫斬', damage: 34, range: 2.3, arc: 1.9, windup: 0.16, recover: 0.24,
    lunge: 0.32, knock: 0.42, stagger: 0.19, followTime: 0.09, front: 1,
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
    name: '直刺', damage: 38, range: 2.8, width: 0.5, windup: 0.20, recover: 0.32,
    lunge: 0.52, knock: 0.48, stagger: 0.21, followTime: 0.09, front: 0,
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
    name: '下劈', damage: 60, range: 2.4, arc: 0.95, windup: 0.35, recover: 0.53,
    lunge: 0.38, knock: 0.85, stagger: 0.34, heavy: true, chainAt: 0.78, followTime: 0.13, front: 1,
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
    name: '踏步貫刺', damage: 52, range: 3.4, width: 0.55, pierce: true, windup: 0.28, recover: 0.45,
    lunge: 0.68, knock: 0.8, stagger: 0.30, chainAt: 0.58, followTime: 0.12, front: 0,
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
    name: '低身切入', damage: 22, range: 1.6, arc: 1.3, windup: 0.10, recover: 0.17,
    lunge: 0.27, knock: 0.25, stagger: 0.15, followTime: 0.06, front: 1,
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
    name: '反手回切', damage: 23, range: 1.65, arc: 1.4, windup: 0.09, recover: 0.17,
    lunge: 0.24, knock: 0.28, stagger: 0.16, followTime: 0.06, front: 0,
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
    name: '跨步突刺', damage: 33, range: 1.8, width: 0.55, windup: 0.16, recover: 0.32,
    lunge: 0.46, knock: 0.60, stagger: 0.26, heavy: true, chainAt: 0.62, followTime: 0.08, front: 0,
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

// ---------- 變體武器（見 weaponVariants.js）：大多由底版連段調整數值，姿勢沿用 ----------
const r2 = (v) => Math.round(v * 100) / 100;
/**
 * 依底版連段產生新連段。o：dmg 傷害倍率、time 前搖收招倍率、range 距離加減、
 * hit 擊退與硬直倍率、shape 扇形角度與直線寬度倍率、bleed 命中流血；each(step, i) 再個別調整
 */
function variant(base, o, each = (s) => s) {
  return base.map((s, i) => each({
    ...s,
    damage: Math.round(s.damage * (o.dmg ?? 1)),
    range: r2(s.range + (o.range ?? 0)),
    windup: r2(s.windup * (o.time ?? 1)),
    recover: r2(s.recover * (o.time ?? 1)),
    knock: r2(s.knock * (o.hit ?? 1)),
    stagger: r2(s.stagger * (o.hit ?? 1)),
    ...(s.arc && { arc: r2(s.arc * (o.shape ?? 1)) }),
    ...(s.width && { width: r2(s.width * (o.shape ?? 1)) }),
    ...(o.bleed && { bleed: true }),
  }, i));
}

const greatsword = variant(longsword, { dmg: 1.4, time: 1.4, range: 0.5, hit: 1.4 });
const saber = variant(longsword, { dmg: 0.8, time: 0.8, bleed: true }, (s, i) => {
  if (i === 0) s.arc = 2.3;
  if (i === 1) s.range = 2.4;
  return s;
});
const boarspear = [0, 1].map(() => ({
  ...spear[0], name: '連刺', damage: 42, range: 2.9, windup: 0.2, recover: 0.3, lunge: 0.5,
}));
const poleaxe = [
  { ...spear[0], damage: 46 },
  {
    name: '舉斧劈', damage: 85, range: 3.0, arc: 0.8, windup: 0.45, recover: 0.70,
    lunge: 0.45, knock: 1.1, stagger: 0.45, heavy: true, chainAt: 0.8, followTime: 0.15, front: 1,
    windupPose: {
      grip: [0.02, 0.62, -0.22], blade: [-1.55, 0.06, -1.5],
      body: [0.03, 0.03, -0.16], torso: [-0.25, 0.15, 0.08],
      frontFoot: [0.13, 0.10, 0.14], backFoot: [-0.10, 0, -0.18],
    },
    impactPose: {
      grip: [-0.16, 0.22, 0.30], blade: [0.05, 0.0, -1.5],
      body: [0, -0.16, 0.24], torso: [0.25, 0, -0.04],
      frontFoot: [0.16, 0, 0.34], backFoot: [-0.10, 0, -0.18],
    },
    followPose: {
      grip: [-0.14, 0.18, 0.32], blade: [0.08, -0.02, -1.5],
      body: [0, -0.18, 0.26], torso: [0.28, 0, -0.03],
      frontFoot: [0.16, 0, 0.34], backFoot: [-0.10, 0, -0.18],
    },
  },
];
const stiletto = variant(dagger, { dmg: 0.8, shape: 0.7 });
const skinner = variant(dagger, { bleed: true });

export const MELEE_ATTACKS = { longsword, spear, dagger, greatsword, saber, poleaxe, boarspear, stiletto, skinner };
