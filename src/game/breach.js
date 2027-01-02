import * as THREE from 'three';
import { playTone, playWhoosh } from '../core/audio.js';
import { MELEE_ATTACKS } from '../data/meleeAttacks.js';
import { swingSound } from '../data/meleeSounds.js';
import { WAVE_COLOR } from './swordWave.js';

/**
 * 破陣刻印（數值見 runes.js 的 ENGRAVES.breach）：前搖 → 沿鎖定的方向衝刺，把路上的人往前撞開 → 停下的地方旋斬一圈 → 收招。
 * 狀態放在 player.spell：t 經過秒數、dir 鎖定的方向、dist 已衝的距離、hit 撞過的人、landT 旋斬開始的時間（還沒到是 null）。
 */
const REACH = 0.5;      // 身體前方多遠就算撞到
const STUCK = 0.4;      // 這一幀前進不到預定的幾成就算被擋住（斜擦過牆邊會滑過去）
const MIN_STEP = 0.01;  // 前搖剛結束的那一幀可能幾乎沒走，太短就不判斷有沒有被擋住
const STREAK_GAP = 0.45; // 每衝幾公尺留下一束殘光
const HOLD = 0.72;      // meleeMotion() 前搖播到這裡剛好是收劍蓄勢的姿勢，衝刺中停在這裡

export function startBreach(def, yaw) {
  return { def, t: 0, dir: yaw, dist: 0, streak: 0, hit: new Set(), landT: null,
    s: { ...MELEE_ATTACKS.longsword[0], windup: def.windup, recover: def.recover - def.spin } };
}

/** 衝刺中：不能走路 */
export const breachRushing = (sp) => sp?.dir != null && sp.t >= sp.def.windup && sp.landT == null;
/** 前搖到旋斬轉完為止都不能轉向 */
export const breachLocked = (sp) => sp?.dir != null && (sp.landT == null || sp.t - sp.landT < sp.def.spin);
/** 旋斬時身體多轉的角度，和刀光同步 */
export const breachTurn = (sp) => (sp?.dir != null && sp.landT != null ? -Math.PI * 2 * Math.min(1, (sp.t - sp.landT) / sp.def.spin) : 0);

/** 給 meleeMotion() 的姿勢：蓄勢 → 旋斬時劍伸直 → 收招 */
export function breachPose({ def, t, landT, s }) {
  if (landT == null) return { phase: 'windup', k: Math.min(1, t / def.windup) * HOLD, step: 0, s };
  return { phase: 'recover', k: Math.max(0, Math.min(1, (t - landT - def.spin) / s.recover)), step: 0, s };
}

/** 每幀推進，結束時回傳 false */
export function updateBreach(raid, owner, sp, dt) {
  const { def } = sp, before = sp.t;
  sp.t += dt;
  if (sp.landT != null) return sp.t - sp.landT < def.recover;
  if (sp.t < def.windup) return true;
  if (before < def.windup) playWhoosh(0.35);
  const dx = Math.sin(sp.dir), dz = Math.cos(sp.dir), { x, z } = owner.pos;
  const step = Math.min((def.range / def.rush) * Math.min(dt, sp.t - def.windup), def.range - sp.dist);
  raid.world.move(owner.pos, dx * step, dz * step, owner.radius);
  const gone = (owner.pos.x - x) * dx + (owner.pos.z - z) * dz;
  sp.dist += step;
  shove(raid, owner, sp, dx, dz);
  streaks(raid, owner, sp, dx, dz);
  if ((step > MIN_STEP && gone < step * STUCK) || sp.dist >= def.range - 1e-3) {
    sp.landT = sp.t;
    spin(raid, owner, sp);
  }
  return true;
}

/** 對手構得到嗎：不在空中、同一高度、中間沒有牆 */
const reachable = (raid, owner, t) => !t.invuln && !t.airborne && !raid.world.bigGap(owner.pos.y, t.pos.y) &&
  raid.world.hasLOS(owner.pos.x, owner.pos.z, t.pos.x, t.pos.z, owner.pos.y);
const chest = (t) => new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z);

/** 撞開身前的人：沒有傷害，每人只撞一次 */
function shove(raid, owner, sp, dx, dz) {
  const { def } = sp;
  for (const t of raid.targetsFor(owner)) {
    if (sp.hit.has(t)) continue;
    const rx = t.pos.x - owner.pos.x, rz = t.pos.z - owner.pos.z;
    if (rx * dx + rz * dz < -0.1 || Math.hypot(rx, rz) > owner.radius + t.radius + REACH || !reachable(raid, owner, t)) continue;
    sp.hit.add(t);
    t.onAttacked?.(owner); // 沒有傷害也算被攻擊：會察覺、會記仇
    raid.knockFrom(t, dx, dz, def.shove, def.shoveStagger);
    raid.effects.meleeHit(chest(t), sp.dir, { bash: true, heavy: true }, WAVE_COLOR, { tint: WAVE_COLOR });
    playTone(120, 0.16, 0.22, 'square');
    raid.shake = Math.min(raid.shake + 0.3, 0.8);
  }
}

/** 終點的旋斬：牆擋得住，掩體擋不住 */
function spin(raid, owner, sp) {
  const { def, dir } = sp, look = { range: def.radius, arc: Math.PI * 2, heavy: true };
  // 刀光從正前方開始繞，和身體一起轉
  for (const style of ['zone', 'spin']) raid.effects.trail(style, owner.pos, dir - Math.PI, look, WAVE_COLOR, 1);
  raid.effects.dust(owner.pos);
  raid.playMelee(owner, swingSound(owner.weapon, { heavy: true }).layers);
  playWhoosh(0.35);
  raid.makeNoise(owner.pos, def.noise);
  let hits = 0;
  for (const t of raid.targetsFor(owner)) {
    const rx = t.pos.x - owner.pos.x, rz = t.pos.z - owner.pos.z, d = Math.hypot(rx, rz);
    if (d > def.radius + t.radius || !reachable(raid, owner, t)) continue;
    const yaw = d > 0.05 ? Math.atan2(rx, rz) : dir;
    raid.applyDamage(t, def.damage, owner, { kind: 'magic' });
    raid.knockFrom(t, Math.sin(yaw), Math.cos(yaw), def.knock, def.stagger);
    raid.effects.meleeHit(chest(t), yaw, { heavy: true }, raid.hitColor(false));
    hits++;
  }
  if (!hits) return;
  playTone(200, 0.1, 0.18, 'square');
  raid.shake = Math.min(raid.shake + 0.45, 0.8);
}

/** 衝過的路上留下幾道藍色殘光 */
function streaks(raid, owner, sp, dx, dz) {
  if (sp.dist < sp.streak) return;
  sp.streak = sp.dist + STREAK_GAP;
  const along = new THREE.Vector3(dx, 0, dz);
  for (const [side, y] of [[-0.35, 0.45], [0.3, 0.8], [-0.1, 1.2]]) {
    const at = new THREE.Vector3(owner.pos.x + dz * side - dx * 0.7, owner.pos.y + y, owner.pos.z - dx * side - dz * 0.7);
    raid.effects.gash(at, along, 1.5, { width: 0.16, life: 0.3, color: WAVE_COLOR });
  }
  raid.effects.dust(owner.pos);
}
