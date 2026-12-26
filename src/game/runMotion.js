import * as THREE from 'three';
import { Y } from './chibiParts.js';

/**
 * 跑步動作：依手上的武器決定怎麼拿、身體多低、手怎麼擺。只影響畫面，移動速度在 config.js 與敵人資料。
 * poseChibi()、poseChibiFeet() 會呼叫這裡，有專屬跑姿的 Boss（userData.ownRun）不使用。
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
  // 弓：左手提弓，弓身橫放在身側，右手擺動
  bow: style({ lean: 0.34, hold: 'l', at: [-0.5, Y(0.58), 0.04], rot: [1.22, 0, 0.12], pump: 0.13, tilt: 0.09 }),
  // 手槍：槍口朝上收在肩旁
  pistol: style({ lean: 0.33, cadence: 1.03, at: [0.39, Y(0.8), 0.2], rot: [-1.12, 0.1, 0], pump: 0.07, tilt: 0.1, freePump: 0.26 }),
  // 匕首：壓低身體，雙手甩在身後，步子又快又碎
  dash: style({ lean: 0.56, bob: 0.045, sway: 0.03, twist: 0.06, cadence: 1.16, stride: 1.05, at: [0.44, Y(0.64), -0.22], rot: [-0.25, PI - 0.35, 0], pump: 0.045, tilt: 0.05, free: [0.44, Y(0.64), -0.22], freePump: 0.045 }),
  // 手斧：拿著斧頭大力擺臂
  pump: style({ lean: 0.35, cadence: 1.04, at: [0.46, Y(0.68), 0.09], rot: [-0.75, 0, 0], pump: 0.21, tilt: 0.3 }),
};

// 沒列在這裡的武器依握持方式（chibi.js 的 HOLDS）決定。有 base 的 Boss 武器跟著原型。
const BY_HOLD = { long: 'port', pistol: 'pistol', bow: 'bow', sword: 'tail', spear: 'spear', dagger: 'dash' };
const BY_WEAPON = {
  blunderbuss: 'low', doublebarrel: 'low', gildeddouble: 'low', boatgun: 'low', carbine: 'low',
  crossbow: 'low', heavyxbow: 'low', repeater: 'low',
  wallgun: 'shoulder', volleygun: 'shoulder', greatsword: 'shoulder', warhammer: 'shoulder', poleaxe: 'shoulder',
  saber: 'trail', rapier: 'lead', hatchet: 'pump',
};
export const runStyle = (weaponId, hold) => RUN_STYLES[BY_WEAPON[weaponId] ?? BY_HOLD[hold] ?? 'none'];

const ENTER = 13, LEAVE = 22, INTERRUPT = 45; // 進入、離開跑姿的速度；出手時最快
const HIP = 0.38; // 髖部在 inner 原點下方多遠
const clamp01 = (x) => Math.max(0, Math.min(1, x));

/** 更新跑姿的套用程度。時間沒有前進（定格、暫停）時直接到位。 */
export function updateRun(u, st, busy) {
  const want = st.running && !u.ownRun ? st.moving ?? 0 : 0;
  const now = st.time ?? 0, dt = now - u.run.time;
  u.run.time = now;
  if (!(dt > 0 && dt < 0.5)) u.run.k = want;
  else u.run.k += (want - u.run.k) * (1 - Math.exp(-(want ? ENTER : busy ? INTERRUPT : LEAVE) * dt));
  if (u.run.k < 0.002) u.run.k = 0;
  return u.run.k;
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
/** 把武器擺到跑步的位置，k 是套用程度 */
export function runWeapon(u, body, k) {
  const S = u.run.style, { pivot, hold } = u;
  const s = S.hold === 'r' ? 1 : -1;
  _hand.set(S.at[0], S.at[1] - 0.03 * body.hop, S.at[2] - s * S.pump * body.swing);
  _e.set(S.rot[0] - s * S.tilt * body.swing, S.rot[1] + S.drag * body.swing, S.rot[2]);
  _q.setFromEuler(_e);
  _hand.sub(_grip.fromArray(S.grip ?? hold.grip?.[S.hold] ?? [0, 0, 0]).applyQuaternion(_q));
  pivot.position.lerp(_hand, k);
  pivot.quaternion.slerp(_q, k);
}

/** 跑步時這隻手的位置（inner 座標）。回傳是否握著武器 */
export function runHand(u, side, body, out) {
  const S = u.run.style, { hold, pivot } = u;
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

/** 跑步的腳：騰空、後腳往後踢、腳尖轉向移動方向 */
export function runFoot(u, boot, side, k) {
  const { gait, run: { style: S } } = u;
  const swing = Math.cos(gait.phase), length = Math.hypot(gait.x, gait.z), amount = Math.min(1, length) * k;
  if (amount < 0.002) { boot.rotation.set(0, 0, 0); return; }
  const back = gait.z < -0.3 * length;
  const sign = back ? -1 : 1;
  const reach = side * swing * sign, lifted = Math.max(0, -side * Math.sin(gait.phase));
  boot.position.y += (0.055 * swing * swing + 0.09 * lifted) * S.stride * amount;
  boot.position.x += side * 0.07 * swing * gait.x * k * S.stride;
  boot.position.z += side * 0.07 * swing * gait.z * k * S.stride;
  const pitch = clamp01(-reach) * 0.55 + lifted * 0.75 - clamp01(reach) * 0.3;
  boot.rotation.set((back ? 0.4 : 1) * pitch * amount, Math.atan2(gait.x * sign, gait.z * sign) * Math.min(1, length) * k * 0.85, 0);
}
