import * as THREE from 'three';
import { Y } from './chibiParts.js';

/**
 * 走路與跑步動作：依手上的武器決定怎麼拿、身體多低、手怎麼擺。只影響畫面，移動速度在 config.js 與敵人資料。
 * poseChibi()、poseChibiFeet() 會呼叫這裡，有專屬跑姿的 Boss（userData.ownRun）只使用走路。
 *
 * 走路分兩種：平常（玩家、交戰中的敵人）武器維持朝前，只依 WALK_STYLES 稍微改變角度；
 * 放鬆（st.calm：巡邏的敵人、演出角色）用 CALM_STYLES 扛著或垂著武器，欄位與 RUN_STYLES 相同。
 *
 * RUN_STYLES 的欄位（位置是 inner 座標，步伐 swing 為 1 時右腳在前、-1 時左腳在前）：
 *   lean 往移動方向前傾的角度，bob 每一步騰空的高度，sway 左右搖擺，twist 肩膀轉動，cadence 步頻倍率，stride 步幅倍率
 *   hold 拿武器的那隻手，at 那隻手的位置，grip 握在武器的哪裡（武器座標，不填用 chibi.js 的握點）
 *   rot 武器的 [俯仰, 左右, 翻轉]（0,0,0 是槍口朝前，俯仰負值抬高，左右 π 是朝後）
 *   pump 那隻手隨步伐前後擺的距離，tilt 武器隨步伐俯仰的角度，drag 武器左右晃的角度
 *   both 另一隻手也握著武器；否則那隻手空著擺動，free 是它的 [x, y, z]，freePump 擺動距離
 */
const PI = Math.PI;
const BASE = { lean: 0.3, bob: 0.07, sway: 0.05, twist: 0.13, cadence: 1, stride: 1, hold: 'r', pump: 0, tilt: 0, drag: 0, free: [0.43, Y(0.63), 0.04], freePump: 0.23 };
const style = (o) => ({ ...BASE, ...o });

export const RUN_STYLES = {
  // 空手：雙臂前後大力擺動
  none: style({ lean: 0.34, at: [0.4, Y(0.63), 0.04], rot: [0, 0, 0], pump: 0.23 }),
  // 長槍、步槍：槍身斜抱胸前，槍口朝左上
  port: style({ lean: 0.27, at: [0.21, Y(0.64), 0.37], rot: [-0.55, -1.08, 0], both: true, tilt: 0.05, drag: 0.09 }),
  // 短槍與弩：雙手壓在腰前，槍口朝左前下方
  low: style({ lean: 0.31, at: [0.31, Y(0.66), 0.17], rot: [0.06, -0.5, 0], both: true, tilt: 0.05, drag: 0.1, sway: 0.06 }),
  // 沉重的長武器：扛在右肩，步伐又慢又重
  shoulder: style({ lean: 0.22, bob: 0.05, sway: 0.1, twist: 0.08, cadence: 0.92, stride: 0.95, at: [0.41, Y(0.72), 0.29], rot: [-0.55, PI - 0.17, 0], pump: 0.03, tilt: 0.05, freePump: 0.2 }),
  // 雙手劍：雙手收在右腰，劍身拖在身後
  tail: style({ lean: 0.4, twist: 0.1, at: [0.42, Y(0.6), 0.12], rot: [0.18, PI - 0.3, 0], both: true, pump: 0.04, tilt: 0.05, drag: 0.07 }),
  // 單手刀：右手垂在身後，刀尖朝後，左手擺動
  trail: style({ lean: 0.4, cadence: 1.04, at: [0.45, Y(0.6), -0.08], rot: [0.2, PI - 0.38, 0], pump: 0.12, tilt: 0.1 }),
  // 刺劍：劍尖朝前壓低，隨時能刺
  lead: style({ lean: 0.36, cadence: 1.05, at: [0.42, Y(0.62), 0.1], rot: [-0.3, -0.12, 0], pump: 0.12, tilt: 0.08 }),
  // 長矛：右手提在矛身中段，與地面平行
  spear: style({ lean: 0.3, at: [0.47, Y(0.58), 0.02], grip: [0, 0, 0.36], rot: [-0.3, 0.05, 0], pump: 0.09, tilt: 0.06 }),
  // 弓：左手提弓，弓身順著身側前後擺放、前端微抬，弦朝外上方才不會碰到身體，右手擺動
  bow: style({ lean: 0.34, hold: 'l', at: [-0.52, Y(0.6), 0.04], rot: [1.251, 0.582, 1.291], pump: 0.1, tilt: 0.09 }),
  // 手槍：槍口朝上收在肩旁
  pistol: style({ lean: 0.33, cadence: 1.03, at: [0.39, Y(0.8), 0.2], rot: [-1.12, 0.1, 0], pump: 0.07, tilt: 0.1, freePump: 0.26 }),
  // 匕首：壓低身體，雙手甩在身後，步子又快又碎
  dash: style({ lean: 0.56, bob: 0.045, sway: 0.03, twist: 0.06, cadence: 1.16, stride: 1.05, at: [0.44, Y(0.64), -0.22], rot: [-0.25, PI - 0.35, 0], pump: 0.045, tilt: 0.05, free: [0.44, Y(0.64), -0.22], freePump: 0.045 }),
  // 手斧：拿著斧頭大力擺臂
  pump: style({ lean: 0.35, cadence: 1.04, at: [0.46, Y(0.68), 0.09], rot: [-0.75, 0, 0], pump: 0.21, tilt: 0.3 }),
};

/**
 * 平常走路時加在待機拿法上的變化：dip 俯仰（正值壓低）、turn 左右、drop 位置 [x, y, z]，
 * bob 隨步伐起伏、drag 左右晃、pump 單手武器前後擺、weight 腳步沉重的程度（身體起伏與搖擺）
 */
const WALK = { dip: 0, turn: 0, drop: [0, 0, 0], bob: 0.014, drag: 0.035, pump: 0, weight: 1 };
const walk = (o) => ({ ...WALK, ...o });
const WALK_STYLES = {
  none: walk({}),
  port: walk({ dip: 0.16, turn: -0.2, drop: [0.02, -0.02, 0.02] }),
  low: walk({ dip: 0.12, turn: -0.12, drop: [0.03, -0.03, 0], bob: 0.017 }),
  shoulder: walk({ dip: -0.12, turn: -0.12, drop: [0.03, -0.03, 0], bob: 0.024, drag: 0.06, weight: 1.5 }),
  tail: walk({ dip: 0.2, turn: 0.12, drop: [0.05, -0.05, -0.02], drag: 0.05 }),
  trail: walk({ dip: 0.5, turn: 0.2, drop: [0.09, -0.08, -0.06], pump: 0.05, drag: 0.03 }),
  lead: walk({ dip: 0.25, drop: [0.05, 0, 0.02], pump: 0.03, weight: 0.8 }),
  spear: walk({ dip: 0.02, turn: -0.08, drop: [0.04, -0.03, 0], drag: 0.045 }),
  bow: walk({ dip: 0.1, turn: -0.1, drop: [-0.02, -0.05, 0] }),
  pistol: walk({ dip: 0.22, drop: [0.05, -0.07, -0.05], pump: 0.045 }),
  dash: walk({ dip: 0.05, drop: [0.05, -0.02, -0.03], pump: 0.035, weight: 0.75 }),
  pump: walk({ dip: -0.1, drop: [0.08, -0.06, -0.08], pump: 0.07 }),
};
const CARRY_SHOULDER = style({ at: [0.4, Y(0.7), 0.28], rot: [-0.62, PI - 0.15, 0], pump: 0.015, tilt: 0.025, freePump: 0.15 });
const CALM_STYLES = {
  none: style({ at: [0.38, Y(0.58), 0.04], rot: [0, 0, 0], pump: 0.15, freePump: 0.15 }),
  port: CARRY_SHOULDER, shoulder: CARRY_SHOULDER, tail: CARRY_SHOULDER,
  low: style({ at: [0.31, Y(0.62), 0.16], rot: [0.32, -0.42, 0], both: true, tilt: 0.03, drag: 0.05 }),
  // 長矛當手杖，矛尖朝上
  spear: style({ at: [0.45, Y(0.66), 0.16], grip: [0, 0, 0.1], rot: [-1.42, 0, 0], pump: 0.05, tilt: 0.06, freePump: 0.15 }),
  bow: style({ hold: 'l', at: [-0.5, Y(0.58), 0.04], rot: [1.451, 0.524, 1.291], pump: 0.08, tilt: 0.05, freePump: 0.15 }),
};
// 單手武器垂在身側，刀尖或槍口斜向下
CALM_STYLES.trail = CALM_STYLES.lead = style({ at: [0.42, Y(0.58), 0.05], rot: [0.27, 0.12, 0], pump: 0.09, tilt: 0.08, freePump: 0.15 });
CALM_STYLES.pistol = CALM_STYLES.dash = CALM_STYLES.pump = style({ at: [0.4, Y(0.57), 0.06], rot: [0.85, 0.05, 0], pump: 0.11, tilt: 0.1, freePump: 0.15 });

// 沒列在這裡的武器依握持方式（chibi.js 的 HOLDS）決定。有 base 的 Boss 武器跟著原型。
const BY_HOLD = { long: 'port', pistol: 'pistol', bow: 'bow', sword: 'tail', spear: 'spear', dagger: 'dash' };
const BY_WEAPON = {
  blunderbuss: 'low', pipegun: 'low', doublebarrel: 'low', gildeddouble: 'low', boatgun: 'low', carbine: 'low',
  crossbow: 'low', heavyxbow: 'low', windlassxbow: 'low', repeater: 'low',
  wallgun: 'shoulder', volleygun: 'shoulder', greatsword: 'shoulder', sun_sword: 'shoulder', warhammer: 'shoulder', poleaxe: 'shoulder',
  saber: 'trail', rapier: 'lead', hatchet: 'pump',
};
const CROSSBOWS = ['crossbow', 'heavyxbow', 'windlassxbow', 'repeater'];
/** 沒有防備時站著、走路都扛在肩上的武器：刀劍與長槍。其他武器站著用 chibi.js 的 restPose、走路用 CALM_STYLES */
const shoulders = (weaponId, hold) => hold === 'sword' || (hold === 'long' && !CROSSBOWS.includes(weaponId));
/** 站著不動時的步伐 */
export const STILL = { swing: 0, hop: 0 };
/** 這把武器的走路與跑步方式。restStyle：沒有防備時的扛法，不扛的是 null */
export function gaitStyles(weaponId, hold) {
  const id = BY_WEAPON[weaponId] ?? BY_HOLD[hold] ?? 'none';
  return { style: RUN_STYLES[id], walkStyle: WALK_STYLES[id], calmStyle: CALM_STYLES[id], restStyle: shoulders(weaponId, hold) ? CARRY_SHOULDER : null };
}

const WALK_RATE = 11, CALM_RATE = 7;
const ENTER = 13, LEAVE = 22, INTERRUPT = 45; // 進入、離開跑姿的速度；出手時最快
const HIP = 0.38; // 髖部在 inner 原點下方多遠
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** 更新跑步 k、走路 walk、放鬆 calm 的套用程度。時間沒有前進（定格、暫停）時直接到位。 */
export function updateRun(u, st, busy) {
  const want = st.running && !u.ownRun ? st.moving ?? 0 : 0;
  const now = st.time ?? 0, dt = now - u.run.time;
  u.run.time = now;
  const jump = !(dt > 0 && dt < 0.5);
  const follow = (key, target, rate) => {
    u.run[key] = jump ? target : u.run[key] + (target - u.run[key]) * (1 - Math.exp(-rate * dt));
    if (u.run[key] < 0.002) u.run[key] = 0;
  };
  follow('k', want, want ? ENTER : busy ? INTERRUPT : LEAVE);
  follow('walk', st.running ? 0 : st.moving ?? 0, WALK_RATE);
  const calm = st.calm && !busy && !st.running && st.moving ? 1 : 0;
  follow('calm', calm, busy ? INTERRUPT : CALM_RATE);
}

/** 走路的身體：每走一步重心移到踩地的腳上，肩膀與腳步反向 */
export function walkBody(u) {
  const { phase, x, z } = u.gait, { weight } = u.run.walkStyle;
  const length = Math.hypot(x, z), amount = Math.min(1, length);
  const nx = length ? x / length : 0, nz = length ? z / length : 0, sway = Math.sin(phase), back = nz < -0.3 ? -1 : 1;
  const swing = Math.cos(phase) * amount;
  return {
    swing, hop: 0, sway: sway * amount, step: Math.abs(sway) * amount,
    pitch: 0.075 * nz * amount * (nz < 0 ? 0.6 : 1), tilt: (-0.055 * nx - 0.05 * weight * sway) * amount,
    twist: (0.1 * Math.cos(phase) + 0.1 * nx) * amount * back,
    height: (0.034 * Math.abs(sway) - 0.012) * weight * amount, side: 0.026 * weight * sway * amount, front: 0.02 * nz * amount,
  };
}

/** 平常走路時武器的晃動，直接加在待機拿法的位置上。回傳俯仰、左右、翻轉的增量 */
export function walkSway(u, body, k, pos) {
  const W = u.run.walkStyle;
  pos.x += (W.drop[0] + 0.012 * body.sway) * k;
  pos.y += (W.drop[1] + W.bob * W.weight * body.step) * k;
  pos.z += (W.drop[2] - W.pump * body.swing) * k;
  return [(W.dip - 0.035 * body.step) * k, (W.turn + W.drag * body.swing) * k, 0.04 * body.sway * k];
}

/** 這一刻的步伐。gait.x、gait.z 是角色自己座標的移動方向：玩家面向滑鼠，常常側著跑或倒著跑。 */
export function runBody(u) {
  const S = u.run.style, { phase, x, z } = u.gait;
  const swing = Math.cos(phase), length = Math.hypot(x, z);
  const amount = Math.min(1, length), nx = length ? x / length : 0, nz = length ? z / length : 0;
  const hop = swing * swing; // 兩腳前後張開時騰空最高
  const lean = S.lean * amount;
  // 倒著跑時只稍微往後仰
  const pitch = lean * nz * (nz < 0 ? 0.4 : 1), tilt = -lean * nx * 0.8;
  return {
    swing, hop, pitch, tilt: tilt + S.sway * Math.sin(phase),
    twist: S.twist * swing * (nz < -0.3 ? -1 : 1) + 0.3 * nx * amount * (nz < -0.3 ? -1 : 1),
    // 前傾繞著髖部轉，上身往前送，腰才會留在腳上方
    height: S.bob * hop - 0.02 - HIP * (1 - Math.cos(pitch)), side: 0.03 * Math.sin(phase) - HIP * Math.sin(tilt), front: HIP * Math.sin(pitch),
  };
}

const _hand = new THREE.Vector3(), _grip = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
/** 把武器擺到 S 的位置，k 是套用程度 */
export function carryWeapon(u, S, body, k) {
  const { pivot, hold } = u;
  const s = S.hold === 'r' ? 1 : -1;
  _hand.set(S.at[0], S.at[1] - 0.03 * body.hop, S.at[2] - s * S.pump * body.swing);
  _e.set(S.rot[0] - s * S.tilt * body.swing, S.rot[1] + S.drag * body.swing, S.rot[2]);
  _q.setFromEuler(_e);
  _hand.sub(_grip.fromArray(S.grip ?? hold.grip?.[S.hold] ?? [0, 0, 0]).applyQuaternion(_q));
  pivot.position.lerp(_hand, k);
  pivot.quaternion.slerp(_q, k);
}

/** 照 S 拿武器時這隻手的位置（inner 座標）。回傳是否握著武器 */
export function carryHand(u, S, side, body, out) {
  const { hold, pivot } = u;
  const s = side === 'r' ? 1 : -1;
  const grip = side === S.hold ? S.grip ?? hold.grip?.[side] : S.both && hold.grip?.[side];
  if (grip) {
    out.fromArray(grip).applyMatrix4(pivot.matrix);
    return true;
  }
  const [x, h, z] = side === S.hold ? S.at : S.free, pump = side === S.hold ? S.pump : S.freePump;
  const forward = -s * body.swing;
  // 往前擺時手抬高並往身體中間收
  out.set(s * (Math.abs(x) - 0.07 * Math.max(0, forward)), h + 0.09 * Math.max(0, forward) * Math.min(1, pump / 0.2), z + pump * forward);
  return false;
}

/** 走路時腳跟先著地、腳尖蹬地；跑步時騰空、後腳往後踢。腳尖都轉向移動方向 */
export function moveFoot(u, boot, side) {
  const { k, walk: w } = u.run;
  const { gait, run: { style: S } } = u;
  const swing = Math.cos(gait.phase), length = Math.hypot(gait.x, gait.z), amount = Math.min(1, length) * k;
  if (length * (k + w) < 0.002) { boot.rotation.set(0, 0, 0); return; }
  const back = gait.z < -0.3 * length;
  const sign = back ? -1 : 1;
  const reach = side * swing * sign, lifted = Math.max(0, -side * Math.sin(gait.phase));
  boot.position.y += (0.055 * swing * swing + 0.09 * lifted) * S.stride * amount;
  boot.position.x += side * 0.07 * swing * gait.x * k * S.stride;
  boot.position.z += side * 0.07 * swing * gait.z * k * S.stride;
  const pitch = (clamp01(-reach) * 0.55 + lifted * 0.75 - clamp01(reach) * 0.3) * k
    + (clamp01(-reach) * 0.38 + lifted * 0.28 - clamp01(reach) * 0.3) * w;
  // 橫著走時腳尖只轉一部分
  const turn = Math.atan2(gait.x * sign, gait.z * sign) * (0.85 * k + 0.6 * w);
  boot.rotation.set((back ? 0.4 : 1) * pitch * Math.min(1, length), turn * Math.min(1, length), 0);
}
