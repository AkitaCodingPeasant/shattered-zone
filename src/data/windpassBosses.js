import { PLAYER } from '../config.js';
import { MELEE_ATTACKS } from './meleeAttacks.js';

export const WINDPASS_BOSS_HP = { hunter: 125, leon: 320 };

// timing 以秒為單位。shot 是這名 Boss 的最終射擊數值，普通燧發長槍照物品數值。
export const HUNTER_SHOT = { range: 100, damage: 75, pen: 4 };
export const HUNTER_TIMING = { aim: 0.35, lockBeforeShot: 0.15, reload: 2, reposition: 1.33, relocateAfterLost: 8 };
export const HUNTER_AVOID_DISTANCE = 50;
export const HUNTER_PREFERRED_DISTANCE = 80;
const buttstrokeBase = MELEE_ATTACKS.dagger[0];
export const HUNTER_BUTTSTROKE = {
  ...buttstrokeBase,
  name: '槍托推擊', blunt: true,
  arc: Math.PI * 2 / 3, windup: 0.075, recover: 0.14,
  windupPose: { ...buttstrokeBase.windupPose, grip: [0.04, -0.07, -0.12], blade: [0.11, 1.93, -0.08] },
  impactPose: { ...buttstrokeBase.impactPose, grip: [-0.035, -0.06, 0.25], blade: [0.02, 2.65, 0.13] },
  followPose: { ...buttstrokeBase.followPose, grip: [-0.10, -0.04, 0.16], blade: [0.06, 2.24, 0.18] },
};

// 接敵、追擊與返回使用以里昂為起點的可走距離。刀手奔跑速度已包含裝備減速。
// reaction 反應時間、windupMul 近戰前搖倍率、attackGap 出手間隔、dodge 翻滾閃避的機率，欄位同 enemy.js 的兵種。
export const FLAME_SQUAD = {
  blade: {
    base: 'bandit', name: '焚風刀手', hp: 130, reaction: 0.35, windupMul: 1.7, attackGap: [0.35, 0.7], dodge: 0.5, weapon: 'saber', armor: ['armor_leather', 'helm_iron'], skill: 'roll',
    sprint: PLAYER.sprint * 1.05, engageDistance: 50, pursuitDistance: 75, returnDistance: 5,
  },
  axe: {
    base: 'captain', name: '焚風斧手', hp: 300, reaction: 0.3, windupMul: 1.45, attackGap: [0.4, 0.8], weapon: 'poleaxe', armor: ['armor_plate', 'helm_iron'],
    engageDistance: 15, pursuitDistance: 20, returnDistance: 10,
  },
  // damage 是每發弩箭的最終傷害（還沒扣護甲），取代武器本身的傷害；掉落的手弩維持原數值
  crossbow: {
    base: 'crossbowman', name: '焚風弩手', hp: 110, reaction: 0.35, weapon: 'handxbow', armor: ['armor_leather', 'helm_iron'],
    sprint: PLAYER.sprint * 1.1, engageDistance: 50, pursuitDistance: 75, returnDistance: 5,
    damage: 36, dmgMul: 1, crit: 0, ap: 0, view: 40, aimTime: 0.45, aimErr: 0.01,
  },
};
/**
 * 焚風弩手的繞側走位（距離公尺、角度弧度、時間秒）
 *  distances 射擊位置離目標多遠；front 目標朝里昂這個角度內算正面，不從這裡射；turn 每次至少換多大的角度
 *  tight、shift 窄處換不了角度時改用的距離，以及至少要離開原地多遠；replan 目標移動多遠就重新找位置
 *  hideReach 射完後在多遠內找掩蔽；avoid 路線盡量不靠近目標到這個距離內
 *  settle 到位後看不到目標多久就換位置；timeout 一次走位最多花多久；giveUp 全隊都看不到目標多久後歸隊
 */
export const FLANK_SHOOTER = {
  distances: [12, 16, 20], front: Math.PI * 5 / 18, turn: Math.PI / 3,
  tight: [8, 12, 16, 20], shift: 4, replan: 6,
  hideReach: [3, 6, 9, 12], avoid: 7, settle: 0.4, timeout: 7, giveUp: 6,
};
// Boss 固定帶的小隊成員，順序對應召喚時的站位。
export const BOSS_SQUADS = {
  leon: ['blade', 'blade', 'axe', 'axe', 'crossbow'],
  ferryKnight: ['shield', 'shield', 'bow', 'bow', 'spear', 'spear'], // 數值見 ferryKnight.js
  gatekeeper: Array(6).fill('gunner'), // 數值見 gatekeeper.js
};
// 里昂本人的射擊與走位，蓋在 enemy.js 的弩手設定上；dmgMul 乘在焚風的弩的傷害上
export const LEON_SKILL = { speed: 3.4, run: 5.4, reaction: 0.3, aimTime: 0.4, aimErr: 0.012, dmgMul: 0.85 };
/**
 * 里昂的探測箭：全隊看不到對手時，朝最後看到的位置射一箭，落點附近的人會被全隊看見
 *  lost 看丟多久後才射，memory 看丟超過這麼久就不射了；windup 舉弩預告多久（地上先出現紅圈）
 *  gap 兩箭至少隔多久，retry 被打斷後多久可以再試；range、speed、radius、dur 同 runes.js 的 ENGRAVES.scout
 */
export const LEON_SCOUT = { lost: 1.2, memory: 9, windup: 0.8, gap: 13, retry: 4, range: 40, speed: 45, radius: 10, dur: 5 };
export const LEON_RANGE = 50;
export const LEON_FOV = Math.PI * 4 / 3;
export const FLAME_RETURN_BUFFER = 2; // 超出歸隊目標多遠才會開始跟隨里昂（公尺）
export const FLAME_WEAKENED_WINDUP = 0.2;
export const FLAME_GUARD_HOLD = 3; // 斧手守界時看不到敵人後，再守幾秒才歸隊
/**
 * 刀手與斧手的近戰追擊（距離公尺、時間秒）
 *  stepIn 前搖時往前踏步的速度，佔奔跑速度的比例；minReach 貼到這麼近就不再往前
 *  waitReach 等待出手間隔時貼近到出手距離的幾成
 *  chainReach 對手離下一段攻擊範圍超過多遠就不接下一段
 */
export const FLAME_MELEE = { stepIn: 0.5, minReach: 1.3, waitReach: 0.85, chainReach: 0.5 };
