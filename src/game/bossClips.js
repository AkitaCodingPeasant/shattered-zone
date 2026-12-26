import * as THREE from 'three';
import { y } from './bossGear.js';

/**
 * 用影格擺姿勢的 Boss 共用的部分（萊卡、賀朗特、索爾坎）：影格內插與套用到小人身上。
 * 每個姿勢的欄位（沒寫的用 BASE 的值，座標以腰部為原點）：
 *   weapon、rot 武器握點與旋轉（+z 是尖端），右手固定握在這裡
 *   left 左手位置，grip 左手改握在武器上的程度（0 用 left、1 握在 userData.leftGrip）
 *   body 身體位移，torso 上身的俯仰／左右／側傾（雙手不跟著傾），look 頭的俯仰與左右，whirl 整個人原地轉的角度
 *   footR、footL 雙腳位移
 * 一段動作（clip）是 { name, frames: [[時間, 姿勢, 速度曲線], …] }，曲線是銜接到這一格的方式（smooth、linear、in）。
 */
export const BASE = {
  weapon: [0.36, y(0.7), 0.18], rot: [0.2, 0, 0], left: [-0.36, y(0.62), 0.1], grip: 0,
  body: [0, 0, 0], torso: [0, 0, 0], look: [0, 0], whirl: 0, footR: [0, 0, 0], footL: [0, 0, 0],
};

const { lerp, clamp } = THREE.MathUtils;
const EASE = { smooth: (x) => x * x * (3 - 2 * x), linear: (x) => x, in: (x) => x * x };

export function mixPose(from, to, k) {
  const out = {};
  for (const [key, base] of Object.entries(BASE)) {
    const a = from[key] ?? base, b = to[key] ?? base;
    out[key] = Array.isArray(base) ? a.map((v, i) => lerp(v, b[i], k)) : lerp(a, b, k);
  }
  return out;
}

export const clipDuration = (clip) => clip.frames.at(-1)[0];

export function clipPose({ frames }, elapsed) {
  const t = clamp(elapsed, 0, frames.at(-1)[0] - 1e-4), index = frames.findIndex(([time]) => time > t);
  const [start, from] = frames[index - 1], [end, to, ease = 'smooth'] = frames[index];
  return mixPose(from, to, EASE[ease]((t - start) / (end - start)));
}

/** 預覽用：循環播放一段，或依序播放全部。回傳 { id, t, pose }。 */
export function previewClips(clips, time, id = null) {
  const ids = id ? [id] : Object.keys(clips), pause = 0.4;
  let t = time % ids.reduce((sum, key) => sum + clipDuration(clips[key]) + pause, 0);
  for (const key of ids) {
    const length = clipDuration(clips[key]) + pause;
    if (t < length) return { id: key, t, pose: clipPose(clips[key], t) };
    t -= length;
  }
  return null;
}

/** 走路與跑步時跟著腳步起伏。 */
export function stride(pose, gait, k) {
  const sway = Math.sin(gait.phase), bounce = Math.abs(sway);
  pose.body[1] += 0.06 * k * bounce;
  pose.torso[2] += 0.07 * k * sway;
  pose.weapon[1] += 0.03 * k * bounce;
  pose.weapon[2] -= 0.05 * k * sway;
  pose.left[1] += 0.03 * k * bounce;
  pose.left[2] += 0.12 * k * sway;
  return pose;
}

const UP = new THREE.Vector3(0, 1, 0);
const _torso = new THREE.Quaternion(), _undo = new THREE.Quaternion(), _euler = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3();

/** 套用姿勢，接在 poseChibi 與 poseChibiFeet 之後呼叫。stepping 表示雙腳照走路的步伐。 */
export function applyPose(char, m, { time = 0, stepping = false } = {}) {
  const { inner, head, pivot, hands, feet, boots, leftGrip } = char.userData;
  _torso.setFromEuler(_euler.set(...m.torso));
  _undo.copy(_torso).invert();
  inner.quaternion.setFromAxisAngle(UP, m.whirl).multiply(_torso);
  inner.position.set(m.body[0], 0.8 + m.body[1] + Math.sin(time * 2.2) * 0.005, m.body[2]);
  head.quaternion.setFromEuler(_euler.set(m.look[0], m.look[1], 0)).premultiply(_undo);

  pivot.position.fromArray(m.weapon).applyQuaternion(_undo);
  pivot.quaternion.setFromEuler(_euler.set(...m.rot)).premultiply(_undo);
  hands.r.position.copy(pivot.position);
  hands.r.quaternion.copy(pivot.quaternion);
  hands.l.position.fromArray(m.left).applyQuaternion(_undo);
  if (leftGrip) hands.l.position.lerp(_v.fromArray(leftGrip).applyQuaternion(pivot.quaternion).add(pivot.position), m.grip);
  hands.l.quaternion.identity().slerp(pivot.quaternion, m.grip);

  feet.quaternion.setFromAxisAngle(UP, m.whirl);
  if (stepping) return;
  boots.forEach((boot, i) => {
    const [x, h, z] = i ? m.footR : m.footL;
    boot.position.set((i ? 0.13 : -0.13) + x, y(0.075) + h, 0.03 + z);
  });
}
