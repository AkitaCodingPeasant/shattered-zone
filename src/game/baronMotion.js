import * as THREE from 'three';
import { y } from './bossGear.js';
import {
  BARON_BREAK, BARON_BURST, BARON_CLEAVE, BARON_COMBO_CLEAVE, BARON_COUNTER, BARON_HOP_SWEEP, BARON_QUICK, BARON_RELOAD, BARON_ROLL, BARON_SLIDE, BARON_STEP,
  BARON_SWEEP, BARON_VOLLEY,
} from '../data/baron.js';

/**
 * 男爵・巴斯蒂安的動作。每個姿勢的欄位（沒寫的用 ready 的值）：
 *   gun 武器原點，rot 武器的俯仰／左右／翻轉（+z 是槍口，斧刃朝 -y），gripR、gripL 雙手握在槍身的前後位置
 *   left 左手離開槍身時的位置，free 離開的程度（0 握槍、1 放開）
 *   body 身體位移，torso 上身的俯仰／左右／側傾，turn 腰部以上轉向（頭跟著轉）
 *   footR、footL 雙腳位移，spin 整個人往前翻的圈數，lean 上身後仰的角度（武器不跟著仰，斧刃仍然水平），glow 腥紅符文亮度，travel 整個人的位移 [左右, 前後]，由呼叫的人套用
 */
const ready = {
  gun: [0.27, y(0.74), 0.13], rot: [0.03, -0.1, 0], gripR: -0.03, gripL: 0.44,
  left: [-0.3, y(0.58), 0.12], free: 0,
  body: [0, 0, 0], torso: [0.05, 0.1, 0], turn: 0,
  footR: [0.03, 0, -0.08], footL: [-0.02, 0, 0.1], spin: 0, lean: 0, glow: 0, travel: [0, 0],
};
const aim = {
  gun: [0.235, y(0.94), 0.1], rot: [-0.06, 0, 0], body: [0, -0.02, 0], torso: [0.06, 0, 0],
  footR: [0.05, 0, -0.14], footL: [-0.03, 0, 0.17],
};

// 站立：斧槍拄在身側，左手背在身後，維持軍官的站姿。
const planted = {
  gun: [0.47, y(0.45), 0.2], rot: [-Math.PI / 2, 0, 0.5], gripR: 0.5, left: [-0.17, y(0.6), -0.1], free: 1,
  torso: [-0.03, 0, 0], footR: [0.03, 0, 0], footL: [-0.03, 0, 0],
};
// 走路：單手把斧槍扛在右肩，斧刃朝前上方。
const shouldered = {
  gun: [0.43, y(0.68), 0.32], rot: [-2.2, 0, -0.12], gripR: 0.06, left: [-0.235, y(0.55), 0.14], free: 1, torso: [0, 0, 0],
};
// 奔跑：雙手把槍斜提在腰側，上身前傾。
const running = {
  gun: [0.36, y(0.63), 0.06], rot: [-0.46, -0.5, 0], gripL: 0.46, body: [0, -0.04, 0.05], torso: [0.36, 0, 0],
};

// ---------- 招式 ----------
const { smoothstep } = THREE.MathUtils;
const B = BARON_BURST, S = BARON_SLIDE, V = BARON_VOLLEY, R = BARON_RELOAD, Q = BARON_QUICK;
const burstShots = B.pairs.flatMap((t) => [t, t + B.interval]);
const burst = {
  name: '點射', shots: burstShots,
  frames: [[0, ready], [B.raise * 0.7, aim], [burstShots.at(-1) + 0.12, aim], [burstShots.at(-1) + B.end, ready]],
};

// 後跳落地後立刻舉槍補兩發。
const quick = {
  name: '快速點射', shots: Q.shots,
  frames: [[0, ready], [Q.shots[0] * 0.6, aim], [Q.shots.at(-1) + 0.1, aim], [Q.shots.at(-1) + Q.end, ready]],
};

// 破掩射擊：沉下重心、符文發亮，站定瞄準後連開兩槍。
const K = BARON_BREAK;
const braced = { ...aim, body: [0, -0.07, 0], glow: 1, footR: [0.12, 0, -0.18], footL: [-0.1, 0, 0.2] };
const breaker = {
  name: '破掩射擊', shots: K.shots,
  frames: [[0, ready], [0.25, { ...braced, glow: 0.4 }], [K.shots[0], braced], [K.shots.at(-1) + 0.1, braced], [K.shots.at(-1) + K.end, ready]],
};

// 滑鏟：身體後仰壓低，前腳伸直、後腳屈起，槍身保持水平。
const slideLow = {
  gun: [0.25, y(0.93), 0.17], rot: [0.74, 0.12, 0], body: [0, -0.27, -0.12], torso: [-0.72, 0.12, 0.1],
  footR: [0.05, 0.05, 0.33], footL: [-0.02, 0.03, 0.6],
};
const slideEnd = S.enter + S.time;
const slideFrames = [[0, { ...running, travel: [0, 0] }],
  [S.enter, { ...slideLow, travel: [0, 0.5] }],
  [slideEnd, { ...slideLow, travel: [0, S.dist] }],
  [slideEnd + 0.17, { ...ready, body: [0, -0.24, 0.02], torso: [0.42, 0.1, 0], rot: [-0.52, -0.1, 0],
    footR: [0.06, 0, -0.24], footL: [-0.02, 0, 0.27], travel: [0, S.dist] }],
  [S.end, { ...ready, travel: [0, S.dist] }]];

/** count 是滑行途中開幾槍，平均分在 S.fire 之間。 */
export function baronSlide(count) {
  const [first, last] = S.fire;
  const shots = Array.from({ length: count }, (_, i) => first + (last - first) * (count > 1 ? i / (count - 1) : 0));
  return { name: '滑鏟射擊', shots, frames: slideFrames };
}

// 斧刃招式：右手移到槍身前段，左手握住槍托，用整把槍的長度去掄。
const pole = { gripR: 0.5, gripL: -0.14 };
const sweepLoaded = {
  ...pole, gun: [0.14, y(0.8), 0.26], rot: [-0.1, 1.85, -1.45], body: [0.05, -0.05, -0.05], torso: [0.02, 0.62, 0.06],
  footR: [0.1, 0, -0.2], footL: [-0.05, 0, 0.12],
};
const sweepMid = {
  ...pole, gun: [0.05, y(0.72), 0.36], rot: [0.12, 0.1, -Math.PI / 2], body: [0, -0.1, 0.1], torso: [0.16, 0, 0],
  footR: [0.08, 0.04, 0.08], footL: [-0.06, 0, 0.1],
};
const sweepDone = {
  ...pole, gun: [-0.04, y(0.7), 0.3], rot: [0.04, -1.75, -1.75], body: [-0.05, -0.1, 0.1], torso: [0.12, -0.66, -0.06],
  footR: [0.04, 0, 0.3], footL: [-0.08, 0, -0.04],
};
function sweepFrames({ ready: load, hit, active, end }) {
  return [[0, ready], [load, { ...sweepLoaded, glow: 0.7 }], [hit - active / 2, { ...sweepLoaded, glow: 1 }],
    [hit, { ...sweepMid, glow: 1 }, 'linear'], [hit + active / 2, { ...sweepDone, glow: 0.8 }, 'linear'],
    [end - 0.25, { ...sweepDone, glow: 0 }], [end, ready]];
}
const sweep = { name: '斧刃橫掃', frames: sweepFrames(BARON_SWEEP) };

// 後跳橫掃：刀揮出去的同時身體後仰往後跳，位移、離地高度與後仰疊加在橫掃的姿勢上。
const { jump: [leave, land], dist: hopDist, height: hopHeight, lean: hopLean } = BARON_HOP_SWEEP;
const hopSweep = {
  name: '後跳橫掃', frames: sweepFrames(BARON_HOP_SWEEP),
  offset(motion, t) {
    const k = THREE.MathUtils.clamp((t - leave) / (land - leave), 0, 1), lift = 4 * hopHeight * k * (1 - k);
    // 起跳瞬間仰到底，落地前才收回來
    const lean = hopLean * smoothstep(t, leave - 0.08, leave + 0.08) * (1 - smoothstep(t, land - 0.1, land + 0.06));
    motion.lean = lean;
    motion.footR[2] += lean * 0.35;
    motion.footL[2] += lean * 0.35;
    motion.travel[1] -= hopDist * k;
    motion.body[1] += lift;
    motion.gun[1] += lift * 0.3;
    motion.footR[1] += lift;
    motion.footL[1] += lift;
  },
};

const cleaveLoaded = {
  ...pole, gun: [0.3, y(1.08), 0.02], rot: [-2.25, 0.1, 0], body: [0, 0.03, -0.09], torso: [-0.22, 0.2, 0],
  footR: [0.06, 0, -0.18], footL: [-0.03, 0.12, 0.2],
};
const cleaveDown = {
  ...pole, gun: [0.17, y(0.68), 0.38], rot: [-0.25, -0.05, 0], body: [0, -0.16, 0.2], torso: [0.42, -0.14, 0],
  footR: [0.06, 0.02, -0.3], footL: [-0.05, 0, 0.42],
};
const wrench = { ...cleaveDown, rot: [-0.18, -0.05, 0.12], torso: [0.3, -0.05, 0], body: [0, -0.13, 0.12] };
const cleaveStart = ({ ready: load, hit, active, step }) => [
  [0, ready], [load, { ...cleaveLoaded, glow: 0.8 }], [hit - active, { ...cleaveLoaded, glow: 1, travel: [0, 0.15] }],
  [hit, { ...cleaveDown, glow: 1, travel: [0, step] }, 'in'],
];
const C = BARON_CLEAVE, stuckEnd = C.hit + C.stuck;
const cleave = {
  name: '斧刃下劈',
  frames: [...cleaveStart(C), [C.hit + 0.16, { ...cleaveDown, travel: [0, C.step] }],
    [stuckEnd - 0.22, { ...cleaveDown, travel: [0, C.step] }], [stuckEnd - 0.08, { ...wrench, travel: [0, C.step] }],
    [stuckEnd, { ...wrench, rot: [-0.55, -0.05, 0], travel: [0, C.step] }], [C.end, { ...ready, travel: [0, C.step] }]],
};
const CC = BARON_COMBO_CLEAVE;
const comboCleave = { name: '連招下劈', frames: [...cleaveStart(CC), [CC.end, { ...cleaveDown, travel: [0, CC.step] }]] };

// 墊步：side 1 往持槍側，-1 往另一側。上身往移動方向傾，外側腳先跨出去。
function stepClip(side) {
  const { time, dist, end } = BARON_STEP;
  const lead = side > 0 ? 'footR' : 'footL', trail = side > 0 ? 'footL' : 'footR';
  const push = { ...ready, body: [0.05 * side, -0.13, 0], torso: [0.12, 0.1, -0.2 * side],
    [lead]: [0.14 * side, 0.06, 0.03], [trail]: [-0.04 * side, 0, 0] };
  const glide = { ...ready, gun: [0.26, y(0.8), 0.13], body: [0.04 * side, -0.1, 0], torso: [0.14, 0.05, -0.34 * side],
    [lead]: [0.26 * side, 0.03, 0.05], [trail]: [-0.2 * side, 0.07, -0.05] };
  const land = { ...ready, body: [-0.02 * side, -0.15, 0], torso: [0.12, 0.08, 0.13 * side],
    [lead]: [0.17 * side, 0, 0.04], [trail]: [-0.1 * side, 0, -0.02] };
  return {
    name: side > 0 ? '右墊步' : '左墊步',
    frames: [[0, ready], [time * 0.24, { ...push, travel: [side * dist * 0.13, 0] }],
      [time * 0.65, { ...glide, travel: [side * dist * 0.78, 0] }, 'linear'],
      [time, { ...land, travel: [side * dist, 0] }], [end, { ...ready, travel: [side * dist, 0] }]],
  };
}

// 閃避反擊：墊步途中就舉槍，落地立刻連開兩槍。
function counterClip(side) {
  const step = stepClip(side), { time } = BARON_STEP, { delay, interval, end } = BARON_COUNTER;
  const shots = [time + delay, time + delay + interval], { travel } = step.frames.at(-1)[1];
  return {
    name: side > 0 ? '右閃避反擊' : '左閃避反擊', shots,
    frames: [...step.frames.slice(0, -2), [time, { ...aim, body: [0, -0.12, 0], travel }],
      [shots[1] + 0.06, { ...aim, travel }], [shots[1] + end, { ...ready, travel }]],
  };
}

// 翻滾：斧槍橫抱在身前，和翻滾軸平行，才不會插進地面。
const tucked = {
  gun: [0.72, y(0.66), 0.27], rot: [0, -Math.PI / 2, 0.3], gripR: 0.44, gripL: 0.98, body: [0, -0.13, 0], torso: [0.62, 0, 0],
  footR: [0.02, 0.24, 0.16], footL: [-0.02, 0.24, 0.16],
};
const { time: rollTime, dist: rollDist, end: rollEnd } = BARON_ROLL;
const roll = {
  name: '翻滾',
  frames: [[0, ready], [rollTime * 0.22, { ...tucked, spin: 0.16, travel: [0, rollDist * 0.2] }],
    [rollTime * 0.8, { ...tucked, spin: 0.84, travel: [0, rollDist * 0.84] }, 'linear'],
    [rollTime, { ...ready, body: [0, -0.18, 0], torso: [0.32, 0.1, 0], rot: [-0.42, -0.1, 0], spin: 1, travel: [0, rollDist] }],
    [rollEnd, { ...ready, spin: 1, travel: [0, rollDist] }]],
};

// 換彈：斧槍豎起、槍口朝天，甩掉舊彈匣，左手從腰後抽出新彈匣，從前方用力拍進彈匣座，符文隨之亮起。
const upright = { gun: [0.3, y(0.86), 0.3], rot: [-1.05, -0.12, -0.12], gripR: -0.03, torso: [-0.06, -0.1, 0] };
const jerked = { ...upright, gun: [0.32, y(1), 0.26], rot: [-1.35, -0.12, -0.3], torso: [-0.16, -0.24, -0.06] };
const slammed = { ...upright, gun: [0.27, y(0.92), 0.22], rot: [-1.2, -0.12, -0.05], body: [0, -0.07, 0], torso: [0.12, 0.16, 0] };
const WELL = [0, -0.13, 0.17];     // 彈匣裝好時的中心，武器座標
const HAND_TO_MAG = 0.15;          // 左手拿著彈匣的底部
/** 左手把彈匣對準彈匣座、離裝好還有 away 公尺時的位置。 */
const handAt = ({ gun, rot }, away) => new THREE.Vector3(WELL[0], WELL[1] - HAND_TO_MAG - away, WELL[2])
  .applyEuler(new THREE.Euler(...rot)).add(new THREE.Vector3(...gun)).toArray();
const atBelt = [-0.4, y(0.42), -0.08];
const reload = {
  name: '換彈',
  frames: [[0, ready], [R.eject - 0.05, { ...upright, left: handAt(upright, 0.12), free: 1 }],
    [R.eject + 0.04, { ...jerked, left: [-0.3, y(0.7), 0.3], free: 1 }, 'in'],
    [R.grab, { ...upright, torso: [0.06, 0.34, 0.06], left: atBelt, free: 1 }],
    [R.insert - 0.12, { ...upright, torso: [-0.08, -0.12, 0], left: handAt(upright, 0.34), free: 1 }],
    [R.insert, { ...slammed, left: handAt(slammed, 0), free: 1, glow: 0.3 }, 'in'],
    [R.insert + 0.05, { ...slammed, left: handAt(slammed, 0), free: 1, glow: 1 }],
    [R.insert + 0.16, { ...upright, left: handAt(upright, 0), free: 1, glow: 1 }], [R.time, ready]],
};

export const VOLLEY_PREVIEW = [-1.05, -0.62, -0.2, 0.28, 0.66, 1.08];
/** 齊射鎮壓。targets 是每個目標相對於身體正面的角度，依序轉腰點名，每人連開 perTarget 槍。
 * 回傳的 light 是紅線逐一亮起的間隔，raise 是第一發的時間。 */
export function baronVolley(targets) {
  const light = Math.min(V.light, V.maxLight / targets.length), raise = targets.length * light + V.hold;
  const shots = targets.flatMap((_, i) => Array.from({ length: V.perTarget }, (_, n) => raise + (i * V.perTarget + n) * V.interval));
  const stance = { ...aim, body: [0, -0.07, 0], glow: 1, footR: [0.14, 0, -0.16], footL: [-0.12, 0, 0.18] };
  const last = shots.at(-1);
  const frames = [[0, ready], [0.27, { ...stance, glow: 0.35 }], [raise - 0.05, { ...stance, turn: targets[0] }]];
  targets.forEach((turn, i) => {
    const first = shots[i * V.perTarget], done = shots[(i + 1) * V.perTarget - 1];
    frames.push([first, { ...stance, turn }], [done + 0.02, { ...stance, turn }]);
  });
  frames.push([last + 0.14, { ...stance, glow: 0.3, turn: targets.at(-1) }], [last + V.end, ready]);
  return { name: '齊射鎮壓', shots, frames, light, raise };
}

export const BARON_CLIPS = {
  burst, quick, break: breaker, slide: baronSlide(S.shots), volley: baronVolley(VOLLEY_PREVIEW), sweep, hopSweep, cleave, comboCleave,
  stepRight: stepClip(1), stepLeft: stepClip(-1), counterRight: counterClip(1), counterLeft: counterClip(-1), roll, reload,
};
export const BARON_CLIP_IDS = Object.keys(BARON_CLIPS);

const EASE = { smooth: (x) => x * x * (3 - 2 * x), linear: (x) => x, in: (x) => x * x };
const lerp = THREE.MathUtils.lerp;
function mix(from, to, k) {
  const motion = {};
  for (const [key, base] of Object.entries(ready)) {
    const a = from[key] ?? base, b = to[key] ?? base;
    motion[key] = Array.isArray(base) ? a.map((v, i) => lerp(v, b[i], k)) : lerp(a, b, k);
  }
  return motion;
}

export const clipDuration = (clip) => clip.frames.at(-1)[0];

/** 某一招在起手後 elapsed 秒的姿勢。影格第三欄是銜接到這一格的速度曲線。 */
export function baronMotionAt(clip, elapsed) {
  const { frames, shots } = clip;
  const t = THREE.MathUtils.clamp(elapsed, 0, clipDuration(clip) - 1e-4);
  const index = frames.findIndex(([time]) => time > t);
  const [start, from] = frames[index - 1], [end, to, ease = 'smooth'] = frames[index];
  const motion = mix(from, to, EASE[ease]((t - start) / (end - start)));
  clip.offset?.(motion, t);
  const shot = shots ? shots.findLast((time) => time <= t) : null;
  motion.shotAge = shot == null ? Infinity : t - shot;
  motion.magazine = clip === reload && t > R.grab && t < R.insert;
  motion.ejectAge = clip === reload ? t - R.eject : -1;
  return motion;
}

const pauseAfter = 0.3;
const comboDuration = BARON_CLIP_IDS.reduce((sum, id) => sum + clipDuration(BARON_CLIPS[id]) + pauseAfter, 0);
/** 預覽用：循環播放單招，或把全部招式接在一起，位移會累加。 */
export function baronPreviewAt(time, id = null) {
  if (id) {
    const clip = BARON_CLIPS[id], length = clipDuration(clip) + 0.6;
    return baronMotionAt(clip, time % length);
  }
  let elapsed = time % comboDuration;
  const offset = [0, 0];
  for (const clipId of BARON_CLIP_IDS) {
    const clip = BARON_CLIPS[clipId], length = clipDuration(clip) + pauseAfter;
    if (elapsed < length) {
      const motion = baronMotionAt(clip, elapsed);
      motion.travel = motion.travel.map((v, i) => v + offset[i]);
      return motion;
    }
    baronMotionAt(clip, Infinity).travel.forEach((v, i) => { offset[i] += v; });
    elapsed -= length;
  }
  return null;
}

const GRAVITY = 14; // 舊彈匣落下的速度
const X = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0);
const _q = new THREE.Quaternion(), _torso = new THREE.Quaternion(), _level = new THREE.Quaternion(), _euler = new THREE.Euler(), _v = new THREE.Vector3();

const _spin = new THREE.Quaternion();
/** 退掉的舊彈匣：從彈匣座往前彈出，落地後留到換彈結束前縮小消失。位置以退出當下的世界座標計算，人走開也不會跟著移動。 */
function poseSpent(char, spent, age) {
  if (age < 0) { spent.visible = false; return; }
  const u = char.userData, { eject } = spent.userData;
  if (!spent.visible) {
    spent.visible = true;
    char.updateMatrixWorld(true);
    eject.from = u.pivot.localToWorld(new THREE.Vector3(...WELL));
    eject.velocity = new THREE.Vector3(-0.7, 1.2, 2.2).applyQuaternion(char.quaternion);
    eject.floor = char.getWorldPosition(_v).y + 0.07;
  }
  const { from, velocity, floor } = eject;
  // 落地的時間，之後停在原地
  const t = Math.min(age, (velocity.y + Math.sqrt(velocity.y ** 2 + 2 * GRAVITY * Math.max(0, from.y - floor))) / GRAVITY);
  _v.copy(from).addScaledVector(velocity, t);
  _v.y -= GRAVITY * t * t / 2;
  spent.position.copy(char.worldToLocal(_v));
  spent.quaternion.copy(char.quaternion).invert().multiply(_spin.setFromEuler(_euler.set(Math.PI / 2 + t * 9, 0.6, 0)));
  spent.scale.setScalar(THREE.MathUtils.clamp((R.time - R.eject - age) / 0.15, 0.01, 1));
}

function locomotion(st, gait) {
  if (!st.moving) return st.aimK ? mix(planted, aim, st.aimK) : mix(planted, planted, 0);
  const sway = Math.sin(gait.phase), swing = Math.cos(gait.phase), bounce = Math.abs(sway);
  const pose = mix(st.running ? running : shouldered, aim, st.aimK ?? 0);
  if (st.running) {
    pose.body[0] += 0.05 * sway;
    pose.body[1] += 0.085 * bounce;
    pose.torso[1] += 0.12 * swing;
    pose.torso[2] += 0.08 * sway;
    pose.gun[1] += 0.03 * bounce;
    pose.rot[1] -= 0.09 * swing;
  } else {
    // 步伐沉穩：幾乎不左右晃，只有空著的左手隨腳步擺動
    pose.body[1] += 0.022 * bounce;
    pose.torso[1] += 0.05 * swing;
    pose.left[2] += 0.12 * swing;
    pose.gun[1] += 0.008 * swing;
  }
  return pose;
}

/**
 * 擺姿勢，接在 poseChibi 與 poseChibiFeet 之後呼叫。
 * st.motion 是 baronMotionAt() 的結果，沒有時依 moving、running、aimK 擺站立、扛槍走路、奔跑或瞄準。
 * st.walking 表示動作途中仍在走路（換彈、邊走邊開槍），雙腳保留步伐。
 */
export function poseBaron(char, st) {
  const u = char.userData;
  const { inner, head, pivot, hands, feet, boots, gait } = u;
  const m = st.motion ?? locomotion(st, gait);
  const since = m.shotAge ?? Infinity;
  const kick = Math.exp(-since * 20);

  const breath = st.motion || st.moving ? 0 : Math.sin((st.time ?? 0) * 2.2) * 0.006;
  _torso.setFromEuler(_euler.set(m.torso[0] - 0.07 * kick, m.torso[1], m.torso[2]));
  // 後仰疊在最外層，_level 讓武器抵銷它
  _level.setFromAxisAngle(X, m.lean).multiply(_torso).premultiply(_q.copy(_torso).invert());
  _torso.premultiply(_q.setFromAxisAngle(X, -m.lean));
  _q.setFromAxisAngle(UP, m.turn);
  inner.quaternion.setFromAxisAngle(X, m.spin * Math.PI * 2).multiply(_q).multiply(_torso);
  inner.position.set(m.body[0], 0.8 + m.body[1] + breath, m.body[2] - 0.03 * kick);
  // 頭抵消上身的傾斜，視線維持水平；翻滾時才跟著縮起來
  const tuck = Math.sin(Math.min(1, m.spin) * Math.PI);
  head.quaternion.copy(_torso).invert().slerp(_q.identity(), 0.12 + 0.88 * Math.abs(tuck));

  pivot.position.set(m.gun[0], m.gun[1], m.gun[2] - 0.075 * kick);
  pivot.rotation.set(m.rot[0] - 0.05 * kick, m.rot[1], m.rot[2]);
  pivot.quaternion.premultiply(_level);
  pivot.updateMatrix();
  hands.r.position.set(0, -0.025, m.gripR).applyMatrix4(pivot.matrix);
  hands.r.quaternion.copy(pivot.quaternion);
  hands.l.position.set(0, -0.025, m.gripL).applyMatrix4(pivot.matrix).lerp(_v.fromArray(m.left), m.free);
  hands.l.quaternion.copy(pivot.quaternion).slerp(_q.identity(), m.free);

  if (st.motion && !st.walking) {
    feet.rotation.x = m.spin * Math.PI * 2;
    boots.forEach((boot, i) => {
      const [x, h, z] = i ? m.footR : m.footL;
      boot.position.set((i ? 0.13 : -0.13) + x, y(0.075) + h, 0.03 + z);
    });
  } else if (!st.moving && !st.walking) {
    boots.forEach((boot, i) => { boot.position.x = i ? 0.15 : -0.15; });
  }

  u.setRuneGlow(Math.max(m.glow, Math.min(1, kick * 1.2)));
  const { flash, tracer, magazine, spent } = u.baron;
  magazine.visible = !!m.magazine;
  if (magazine.visible) {
    // 彈匣和槍身同方向，才能直直推進彈匣座
    magazine.quaternion.copy(hands.l.quaternion).invert().multiply(pivot.quaternion);
    magazine.position.set(0, HAND_TO_MAG, 0).applyQuaternion(magazine.quaternion);
  }
  poseSpent(char, spent, m.ejectAge ?? -1);
  flash.visible = since < 0.06;
  tracer.visible = since < 0.05;
  if (flash.visible) {
    const size = 1 - since / 0.06;
    flash.scale.set(0.1 * size + 0.02, 0.1 * size + 0.02, 0.24 * size + 0.02);
    tracer.scale.set(1, 1, 1.6 + 26 * since);
  }
}
