import * as THREE from 'three';
import { y } from './bossGear.js';
import { SHIELD_GRIP } from './collectorModel.js';
import { COLLECTOR_BASH, COLLECTOR_CHARGE, COLLECTOR_RELOAD, COLLECTOR_SPIN, COLLECTOR_VOLLEY } from '../data/collector.js';

/**
 * 徵收官歐德的動作。每個姿勢的欄位（沒寫的用 guard 的值，座標以腰部為原點）：
 *   shield、shieldRot 大盾中心與旋轉，左手跟著盾牌
 *   gun、rot 弩的握點與旋轉（+z 是箭頭），right 右手離開弩時的位置，free 離開的程度（0 握弩、1 放開）
 *   body 身體位移，torso 上身的俯仰／左右／側傾（盾牌與弩不跟著傾），whirl 整個人原地轉的角度
 *   footR、footL 雙腳位移
 */
const TAU = Math.PI * 2;
const guard = {
  shield: [-0.1, y(0.635), 0.5], shieldRot: [-0.04, 0.06, 0], gun: [0.56, y(0.8), 0.18], rot: [0, 0, 0],
  right: [0.56, y(0.7), 0.1], free: 0, body: [0, 0, 0], torso: [0.08, -0.12, 0], whirl: 0,
  footR: [0.04, 0, -0.1], footL: [-0.03, 0, 0.1],
};
// 沒有敵人時：大盾拄在身側，弩垂著。
const resting = {
  shield: [-0.46, y(0.585), 0.4], shieldRot: [0, -0.4, 0.03], gun: [0.46, y(0.6), 0.16], rot: [0.65, 0, 0], torso: [0, 0, 0],
  footR: [0.03, 0, 0], footL: [-0.03, 0, 0],
};
// 奔跑：盾牌頂在前面，上身壓低。
const running = {
  shield: [-0.06, y(0.64), 0.74], shieldRot: [-0.16, 0.03, 0], gun: [0.5, y(0.68), 0], rot: [0.35, -0.1, 0],
  body: [0, -0.06, 0.06], torso: [0.3, 0, 0],
};
// 架盾：插進地面，弩架在右上角的缺口。
const planted = {
  shield: [-0.1, y(0.52), 0.5], shieldRot: [0.05, 0, 0], gun: [0.13, y(1.13), 0.27], rot: [0, 0, 0],
  body: [0, -0.07, -0.02], torso: [0.14, 0, 0], footR: [0.09, 0, -0.2], footL: [-0.05, 0, 0.14],
};

const V = COLLECTOR_VOLLEY, C = COLLECTOR_CHARGE, B = COLLECTOR_BASH, S = COLLECTOR_SPIN, R = COLLECTOR_RELOAD;
const lifted = { ...planted, shield: [-0.1, y(0.8), 0.46], shieldRot: [-0.16, 0, 0], body: [0, 0.01, -0.03] };
const volley = {
  name: '架盾連射', shots: V.shots,
  frames: [[0, guard], [V.plant * 0.6, lifted], [V.plant, planted, 'in'], [V.shots.at(-1) + 0.12, planted], [V.end - 0.15, lifted], [V.end, guard]],
};

const brace = { ...running, body: [0, -0.12, -0.07], torso: [0.26, 0, 0], footR: [0.05, 0, -0.24], footL: [-0.03, 0, 0.1] };
const windup = { name: '衝鋒起手', frames: [[0, guard], [C.windup * 0.6, brace], [C.windup, brace]] };
const skidding = { ...guard, body: [0, -0.14, -0.1], torso: [-0.2, -0.1, 0], shieldRot: [-0.16, 0.06, 0], footR: [0.07, 0, 0.26], footL: [-0.05, 0, 0.34] };
const skid = { name: '衝過頭', frames: [[0, running], [0.12, skidding], [C.skid - 0.2, skidding], [C.skid, guard]] };

// 盾擊：盾牌先往後收，再整個人撞出去；補射時盾往左甩開。
const drawn = { ...guard, shield: [-0.14, y(0.68), 0.36], shieldRot: [0.1, 0.3, 0], body: [0, -0.1, -0.1], torso: [0.02, -0.36, 0], footR: [0.05, 0, -0.24], footL: [-0.03, 0, 0.04] };
const rammed = { ...guard, shield: [-0.02, y(0.74), 0.78], shieldRot: [-0.2, -0.1, 0], body: [0, -0.07, 0.2], torso: [0.3, 0.26, 0], footR: [0.05, 0.03, -0.26], footL: [-0.03, 0, 0.36] };
const aside = { ...guard, shield: [-0.5, y(0.68), 0.32], shieldRot: [0, -0.75, 0.06], gun: [0.2, y(0.94), 0.36], body: [0, -0.04, 0.08], torso: [0.08, 0.16, 0], footL: [-0.04, 0, 0.26] };
const exposed = { ...aside, shield: [-0.58, y(0.6), 0.1], shieldRot: [0.1, -1.15, 0.2], gun: [0.42, y(0.76), 0.14], rot: [0.3, 0.2, 0], body: [0.03, -0.13, 0.03], torso: [0.34, -0.2, -0.12] };
const bashFrames = [[0, guard], [B.ready, drawn], [B.hit - 0.05, drawn], [B.hit + 0.04, rammed, 'in'], [B.hit + B.active, rammed], [B.shot - 0.1, aside], [B.shot + 0.06, aside]];
const bash = { name: '盾擊接射擊', shots: [B.shot], frames: [...bashFrames, [B.end, guard]] };
const bashMiss = { name: '盾擊撞空', shots: [B.shot], frames: [...bashFrames, [B.miss + 0.12, exposed], [B.missEnd - 0.22, exposed], [B.missEnd, guard]] };

// 迴身掃盾：先反向蓄力，再帶著盾牌轉一整圈。
const coiled = { ...guard, shield: [0, y(0.7), 0.52], shieldRot: [0, 0.4, 0], gun: [0.52, y(0.66), -0.12], rot: [0.6, 0.3, 0], body: [0, -0.13, 0], torso: [0.12, 0.2, 0], whirl: -0.55 };
const swinging = { ...guard, shield: [-0.34, y(0.72), 0.62], shieldRot: [0, -0.45, 0], body: [0, -0.09, 0], torso: [0.16, 0, -0.12], whirl: Math.PI };
const spun = { ...exposed, whirl: TAU };
const spin = {
  name: '迴身掃盾',
  frames: [[0, guard], [S.ready, coiled], [S.hit - 0.05, coiled], [S.hit + S.active / 2, swinging, 'linear'], [S.hit + S.active, { ...swinging, whirl: TAU * 0.96 }, 'linear'],
    [S.open, spun], [S.end - 0.18, spun], [S.end, { ...guard, whirl: TAU }]],
};

// 裝填：半蹲躲在盾後，弩貼近胸前，右手到腰後取弩匣再壓上弩身。
const tucked = { ...planted, gun: [0.26, y(0.7), 0], rot: [-0.95, -0.3, 0], body: [0, -0.17, -0.02], torso: [0.24, 0, 0] };
const belt = [0.42, y(0.42), -0.06], over = [0.3, y(1.02), 0], pressed = [0.24, y(0.92), 0.06];
const reload = {
  name: '裝填',
  frames: [[0, guard], [0.2, tucked], [0.5, { ...tucked, right: belt, free: 1 }], [0.68, { ...tucked, right: belt, free: 1 }], [0.95, { ...tucked, right: over, free: 1 }],
    [1.05, { ...tucked, right: pressed, free: 1 }, 'in'], [1.18, { ...tucked, right: pressed, free: 1 }], [1.32, tucked], [R.time, guard]],
};

export const COLLECTOR_CLIPS = { volley, windup, skid, bash, bashMiss, spin, reload };
export const clipDuration = (clip) => clip.frames.at(-1)[0];

const EASE = { smooth: (x) => x * x * (3 - 2 * x), linear: (x) => x, in: (x) => x * x };
const { lerp, clamp } = THREE.MathUtils;
export function mixCollector(from, to, k) {
  const motion = {};
  for (const [key, base] of Object.entries(guard)) {
    const a = from[key] ?? base, b = to[key] ?? base;
    motion[key] = Array.isArray(base) ? a.map((v, i) => lerp(v, b[i], k)) : lerp(a, b, k);
  }
  return motion;
}

/** 某一招在起手後 elapsed 秒的姿勢。影格第三欄是銜接到這一格的速度曲線。 */
export function collectorMotionAt(clip, elapsed) {
  const { frames, shots } = clip, t = clamp(elapsed, 0, clipDuration(clip) - 1e-4);
  const index = frames.findIndex(([time]) => time > t);
  const [start, from] = frames[index - 1], [end, to, ease = 'smooth'] = frames[index];
  const motion = mixCollector(from, to, EASE[ease]((t - start) / (end - start)));
  const shot = shots?.findLast((time) => time <= t);
  motion.shotAge = shot == null ? Infinity : t - shot;
  return motion;
}

const PREVIEW = ['volley', 'reload', 'windup', 'skid', 'bash', 'bashMiss', 'spin'];
/** 預覽用：循環播放單招，或把全部招式接在一起。 */
export function collectorPreviewAt(time, id = null) {
  const ids = id ? [id] : PREVIEW, pause = 0.45;
  let t = time % ids.reduce((sum, key) => sum + clipDuration(COLLECTOR_CLIPS[key]) + pause, 0);
  for (const key of ids) {
    const length = clipDuration(COLLECTOR_CLIPS[key]) + pause;
    if (t < length) return collectorMotionAt(COLLECTOR_CLIPS[key], t);
    t -= length;
  }
  return null;
}

/** 沒有出招時的姿勢：警戒程度 alert（0 拄盾休息、1 舉盾），以及跑步。 */
export function collectorStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixCollector(running, running, 0) : mixCollector(resting, guard, moving ? Math.max(alert, 0.5) : alert);
  if (!moving) return pose;
  const sway = Math.sin(gait.phase), bounce = Math.abs(sway), k = runs ? 1 : 0.45;
  pose.body[1] += 0.07 * k * bounce;
  pose.torso[2] += 0.08 * k * sway;
  pose.shield[1] += 0.035 * k * bounce;
  pose.shieldRot[2] += 0.05 * k * sway;
  pose.gun[1] += 0.03 * k * bounce;
  return pose;
}

const UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _torso = new THREE.Quaternion(), _undo = new THREE.Quaternion(), _euler = new THREE.Euler(0, 0, 0, 'YXZ'), _v = new THREE.Vector3();

/**
 * 擺姿勢，接在 poseChibi 與 poseChibiFeet 之後呼叫。m 是上面函式的結果，
 * st.aim 是弩與頭偏離身體正面的角度，st.stepping 表示雙腳照走路的步伐。
 */
export function poseCollector(char, m, { time = 0, aim = 0, stepping = false } = {}) {
  const { inner, head, pivot, hands, feet, boots, shield } = char.userData;
  const kick = Math.exp(-(m.shotAge ?? Infinity) * 18);
  _torso.setFromEuler(_euler.set(...m.torso));
  _undo.copy(_torso).invert();
  inner.quaternion.setFromAxisAngle(UP, m.whirl).multiply(_torso);
  inner.position.set(m.body[0], 0.8 + m.body[1] + Math.sin(time * 2.2) * 0.005, m.body[2]);
  head.quaternion.setFromAxisAngle(UP, aim).premultiply(_undo);

  // 盾牌與弩只跟著身體移動，不跟著上身傾斜
  shield.position.fromArray(m.shield).applyQuaternion(_undo);
  shield.quaternion.setFromEuler(_euler.set(...m.shieldRot)).premultiply(_undo);
  hands.l.position.fromArray(SHIELD_GRIP).applyQuaternion(shield.quaternion).add(shield.position);
  hands.l.quaternion.copy(shield.quaternion);

  pivot.position.set(m.gun[0], m.gun[1], m.gun[2] - 0.07 * kick).applyQuaternion(_undo);
  pivot.quaternion.setFromEuler(_euler.set(m.rot[0] - 0.12 * kick, m.rot[1] + aim, m.rot[2])).premultiply(_undo);
  hands.r.position.set(0, -0.05, -0.06).applyQuaternion(pivot.quaternion).add(pivot.position).lerp(_v.fromArray(m.right).applyQuaternion(_undo), m.free);
  hands.r.quaternion.copy(pivot.quaternion).slerp(_q.identity(), m.free);

  feet.quaternion.setFromAxisAngle(UP, m.whirl);
  if (stepping) return;
  boots.forEach((boot, i) => {
    const [x, h, z] = i ? m.footR : m.footL;
    boot.position.set((i ? 0.13 : -0.13) + x, y(0.075) + h, 0.03 + z);
  });
}
