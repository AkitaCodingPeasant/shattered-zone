import { MELEE_ALT, MELEE_STATS } from './meleeStats.js';

// 近戰招式的姿勢（關鍵影格），一段一組；傷害、距離、時間等數值在 meleeStats.js。
// followTime 是出刀後的跟隨動作秒數，front 是前腳（0 左 1 右）。
// 位移和轉角都以角色的待機姿勢為基準，+z 朝前。
const longsword = [
  {
    // 橫斬
    followTime: 0.09, front: 1,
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
    // 直刺
    followTime: 0.09, front: 0,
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
    // 下劈
    followTime: 0.13, front: 1,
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
    // 踏步貫刺
    followTime: 0.12, front: 0,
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
    // 低身切入
    followTime: 0.06, front: 1,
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
    // 反手回切
    followTime: 0.06, front: 0,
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
    // 跨步突刺
    followTime: 0.08, front: 0,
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

// ---------- 變體武器：姿勢沿用底版，只有長柄斧多一段劈砍 ----------
const poleaxe = [
  spear[0],
  {
    // 舉斧劈
    followTime: 0.15, front: 1,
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

/** 鎚、斧往下劈：把武器翻轉 90°，讓 -x 那側的鎚頭或斧刃朝下 */
const edgeDown = (s) => ({ ...s, ...Object.fromEntries(['windupPose', 'impactPose', 'followPose']
  .map((k) => [k, { ...s[k], blade: [s[k].blade[0], s[k].blade[1], 1.5] }])) });

/** 掄槍托：把槍甩到身側，托底朝前砸出去 */
const butt = [{
  ...dagger[0], followTime: 0.1,
  windupPose: { ...dagger[0].windupPose, grip: [0.04, -0.07, -0.12], blade: [0.11, 1.93, -0.08] },
  impactPose: { ...dagger[0].impactPose, grip: [-0.035, -0.06, 0.25], blade: [0.02, 2.65, 0.13] },
  followPose: { ...dagger[0].followPose, grip: [-0.10, -0.04, 0.16], blade: [0.06, 2.24, 0.18] },
}];

/** 推弩：弩收到胸前、弩頭抬高，整把往前推 */
const shove = [{
  ...dagger[0], followTime: 0.1,
  windupPose: { ...dagger[0].windupPose, grip: [-0.02, 0.02, -0.18], blade: [-0.35, 0.3, 0], torso: [-0.06, 0.28, 0.04] },
  impactPose: { ...dagger[0].impactPose, grip: [-0.12, 0.10, 0.36], blade: [-0.55, 0, 0] },
  followPose: { ...dagger[0].followPose, grip: [-0.10, 0.08, 0.26], blade: [-0.45, 0, 0], torso: [0.17, -0.06, -0.04] },
}];

/** 踢擊：武器收在身側，前腳抬起來蹬出去 */
const kick = [{
  followTime: 0.08, front: 1,
  windupPose: {
    grip: [0.05, 0.04, -0.10], blade: [-0.12, 0.25, 0.05],
    body: [-0.03, -0.03, -0.12], torso: [-0.12, 0.12, 0],
    frontFoot: [-0.02, 0.26, 0.10], backFoot: [-0.04, 0, -0.12],
  },
  impactPose: {
    grip: [0.08, 0.05, -0.12], blade: [-0.16, 0.32, 0.05],
    body: [-0.04, -0.04, 0.02], torso: [-0.34, -0.10, 0],
    frontFoot: [-0.06, 0.42, 0.92], backFoot: [-0.04, 0, -0.14],
  },
  followPose: {
    grip: [0.06, 0.04, -0.08], blade: [-0.10, 0.22, 0.03],
    body: [-0.02, -0.04, 0.08], torso: [-0.12, -0.05, 0],
    frontFoot: [-0.04, 0.26, 0.62], backFoot: [-0.04, 0, -0.14],
  },
}];

/** 橫掃：把長柄甩到身側，繞身前掃半圈 */
const sweep = [{
  ...longsword[0], followTime: 0.14,
  windupPose: { ...longsword[0].windupPose, grip: [0.14, 0.06, -0.16], blade: [0.06, 1.45, 0] },
  impactPose: { ...longsword[0].impactPose, grip: [-0.06, 0.06, 0.18], blade: [0.06, 0, 0] },
  followPose: { ...longsword[0].followPose, grip: [-0.30, 0.03, 0.12], blade: [0.06, -1.40, 0] },
}];

const POSES = {
  longsword, spear, dagger, poleaxe,
  greatsword: longsword, saber: longsword, knightsword: longsword, sun_sword: longsword,
  boarspear: [spear[0], spear[0]],
  heron_spear: spear, heron_dash: spear, leafspear: spear,
  stiletto: dagger, skinner: dagger, hornknife: dagger,
  warhammer: [longsword[0], edgeDown(longsword[2])],
  gate_hammer: [longsword[0], edgeDown(longsword[2])], gate_smash: [edgeDown(longsword[2])],
  rapier: [longsword[1], longsword[1], longsword[1]],
  hatchet: [dagger[0], edgeDown(longsword[2])],
  pitchfork: spear,
  kick, sweep, crush: [{}],
  butt, shove, bayonet: [{ ...spear[0], windupPose: { ...spear[0].windupPose, grip: [0.08, 0.1, -0.25] } }],
};

/** 武器 id → 連段（數值＋姿勢） */
export const MELEE_ATTACKS = Object.fromEntries(Object.entries(MELEE_STATS)
  .map(([id, steps]) => [id, steps.map((s, i) => ({ ...s, ...POSES[id][i] }))]));

/** 近戰武器的副攻擊：把 MELEE_ALT 那一段依武器的連段 combo、穿甲 pen 算成實際數值。沒有就是 undefined */
export function meleeAlt(id, { combo, pen }) {
  const kind = MELEE_ALT[id];
  if (!kind) return undefined;
  const { ofFirst, ofHeavy, penAdd, ...s } = MELEE_ATTACKS[kind][0];
  if (ofFirst) return { ...s, damage: Math.round(combo[0].damage * ofFirst) };
  if (!ofHeavy) return s;
  const heavy = combo[combo.length - 1];
  return { ...heavy, ...s, damage: Math.round(heavy.damage * ofHeavy), pen: pen + penAdd };
}
