import { PLAYER } from '../config.js';
import { MELEE_ATTACKS } from './meleeAttacks.js';

export const WINDPASS_BOSS_HP = { hunter: 125, leon: 220 };

// timing 以秒為單位。shot 是這名 Boss 的最終射擊數值，普通燧發長槍照物品數值。
export const HUNTER_SHOT = { range: 100, damage: 75, pen: 4 };
export const HUNTER_TIMING = { aim: 0.35, lockBeforeShot: 0.15, reload: 2, reposition: 1.33, relocateAfterLost: 8 };
export const HUNTER_AVOID_DISTANCE = 50;
export const HUNTER_PREFERRED_DISTANCE = 80;
const buttstrokeBase = MELEE_ATTACKS.dagger[0];
export const HUNTER_BUTTSTROKE = {
  ...buttstrokeBase,
  name: '槍托推擊',
  arc: Math.PI * 2 / 3, windup: 0.075, recover: 0.14,
  windupPose: { ...buttstrokeBase.windupPose, grip: [0.04, -0.07, -0.12], blade: [0.11, 1.93, -0.08] },
  impactPose: { ...buttstrokeBase.impactPose, grip: [-0.035, -0.06, 0.25], blade: [0.02, 2.65, 0.13] },
  followPose: { ...buttstrokeBase.followPose, grip: [-0.10, -0.04, 0.16], blade: [0.06, 2.24, 0.18] },
};

// 接敵、追擊與返回使用以里昂為起點的可走距離。刀手奔跑速度已包含裝備減速。
export const FLAME_SQUAD = {
  blade: {
    base: 'bandit', name: '焚風刀手', hp: 100, weapon: 'saber', armor: ['armor_leather', 'helm_iron'], skill: 'roll',
    sprint: PLAYER.sprint * 1.05, engageDistance: 50, pursuitDistance: 75, returnDistance: 5,
  },
  axe: {
    base: 'captain', name: '焚風斧手', hp: 250, weapon: 'poleaxe', armor: ['armor_plate', 'helm_iron'],
    engageDistance: 15, pursuitDistance: 20, returnDistance: 10,
  },
};
// Boss 固定帶的小隊成員，順序對應召喚時的站位。
export const BOSS_SQUADS = {
  leon: ['blade', 'blade', 'axe', 'axe'],
  ferryKnight: ['shield', 'shield', 'bow', 'bow', 'spear', 'spear'], // 數值見 ferryKnight.js
  gatekeeper: Array(5).fill('gunner'), // 數值見 gatekeeper.js
};
export const LEON_RANGE = 50;
export const LEON_FOV = Math.PI * 4 / 3;
export const FLAME_RETURN_BUFFER = 2; // 超出歸隊目標多遠才會開始跟隨里昂（公尺）
export const FLAME_WEAKENED_WINDUP = 0.2;
