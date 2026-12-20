import { MELEE_ATTACKS } from './meleeAttacks.js';

export const WINDPASS_BOSS_HP = { hunter: 125, leon: 220 };

// timing 以秒為單位。shot 是這名 Boss 的最終射擊數值，普通燧發長槍照物品數值。
export const HUNTER_SHOT = { range: 100, damage: 75, pen: 4 };
export const HUNTER_TIMING = { aim: 0.75, lockBeforeShot: 0.25, relocateAfterLost: 8 };
const buttstrokeBase = MELEE_ATTACKS.dagger[0];
export const HUNTER_BUTTSTROKE = {
  ...buttstrokeBase,
  name: '槍托推擊',
  windupPose: { ...buttstrokeBase.windupPose, grip: [0.04, -0.07, -0.12], blade: [0.11, 1.93, -0.08] },
  impactPose: { ...buttstrokeBase.impactPose, grip: [-0.035, -0.06, 0.25], blade: [0.02, 2.65, 0.13] },
  followPose: { ...buttstrokeBase.followPose, grip: [-0.10, -0.04, 0.16], blade: [0.06, 2.24, 0.18] },
};

// base 沿用現有兵種的移速與攻擊節奏，再依小隊職責指定血量與裝備。
export const FLAME_SQUAD = {
  blade: { base: 'bandit', name: '焚風刀手', hp: 100, weapon: 'saber', armor: ['armor_leather', 'helm_iron'] },
  axe: { base: 'captain', name: '焚風斧手', hp: 250, weapon: 'poleaxe', armor: ['armor_plate', 'helm_iron'] },
};
export const LEON_RANGE = 50;
export const FLAME_WEAKENED_WINDUP = 0.2;
