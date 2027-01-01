import { AIR_BLINK, AIR_CHAIN, AIR_DRINK, AIR_PALM, AIR_PIERCE, AIR_SLASH, AIR_SPENT } from '../data/air.js';
import { setAirMana } from './airModel.js';
import { applyPose, mixPose, stride } from './bossClips.js';
import { y } from './bossGear.js';

/** 艾爾的動作，姿勢欄位見 bossClips.js。魔力的光、披風與藥水瓶由 poseAir() 依動作和時間決定。 */
const TAU = Math.PI * 2;
const clamp01 = (v) => Math.min(1, Math.max(0, v));

// 平時單手把大劍扛在肩上；對敵時重心壓低，雙手握劍，劍尖斜指地面。要放魔力時副手才離開劍柄。
// look 是頭的絕對角度，不跟著上身前傾：0 就是平視，負的會仰頭。
const resting = { weapon: [0.37, y(0.68), 0.24], rot: [-2.3, -0.12, 0], left: [-0.35, y(0.58), 0.05] };
const guard = {
  weapon: [0.3, y(0.66), 0.3], rot: [0.4, 0.3, 0], left: [-0.3, y(0.78), 0.3], grip: 1, body: [0, -0.05, 0], torso: [0.1, 0.28, 0], look: [0, -0.1],
  footR: [0.04, 0, -0.14], footL: [-0.03, 0, 0.13],
};
// 跑步時身體壓得很低，劍拖在身後
const running = { weapon: [0.42, y(0.58), -0.16], rot: [0.12, 2.75, 0], left: [-0.38, y(0.66), -0.14], body: [0, -0.1, 0.08], torso: [0.5, 0, 0], look: [0.12, 0] };

// ---------- 瞬斬 ----------
// 劍收在副手側腰際，壓低身體，往外一記橫斬
const sheathed = { weapon: [-0.1, y(0.66), 0.32], grip: 1, rot: [0.1, -2.5, 0], left: [-0.34, y(0.58), 0.12], body: [0, -0.2, -0.08], torso: [0.42, -0.6, 0], look: [0.1, 0.1], footR: [0.04, 0, 0.24], footL: [-0.06, 0, -0.3] };
const drawn = { ...sheathed, weapon: [0.24, y(0.74), 0.58], rot: [0, 0, 0], left: [-0.36, y(0.66), -0.1], body: [0, -0.18, 0.2], torso: [0.42, 0, 0], look: [0.12, 0], footR: [0.04, 0, 0.42], footL: [-0.06, 0, -0.46] };
const swept = { ...drawn, weapon: [0.56, y(0.8), 0.12], rot: [-0.12, 2.0, 0], left: [-0.42, y(0.74), -0.3], torso: [0.3, 0.75, 0.06], look: [0.08, 0.1] };
const slashFrames = (hit, dash) => [[hit - 0.07, sheathed], [hit, sheathed], [hit + dash * 0.5, drawn, 'in'], [hit + dash, swept, 'linear']];
const S = AIR_SLASH;
const slash = { name: '瞬斬', frames: [[0, guard], ...slashFrames(S.hit, S.dash), [S.hit + S.dash + 0.2, swept], [S.end, guard]] };

// ---------- 折光連斬 ----------
// 第二刀借轉身反手斬回來，第三刀躍起停半拍再劈下
const turned = (pose) => ({ ...pose, whirl: TAU });
const wound = { ...swept, weapon: [0.5, y(0.9), -0.02], rot: [-0.1, 2.3, 0], body: [0, -0.14, 0], torso: [0.2, 0.7, 0.1] };
const backhand = { ...drawn, weapon: [0.1, y(0.86), 0.58], rot: [-0.05, 0, 0], torso: [0.3, 0, 0] };
const crossed = { ...drawn, weapon: [-0.3, y(0.88), 0.34], rot: [-0.15, -1.9, 0], left: [-0.4, y(0.6), -0.2], torso: [0.25, -0.7, -0.06], look: [0.08, -0.1], footR: [0.02, 0, 0.3], footL: [-0.05, 0, -0.3] };
const raised = { weapon: [0.2, y(1.32), -0.04], rot: [-2.25, 0, 0], left: [-0.3, y(0.95), 0.34], grip: 1, body: [0, 0.34, 0], torso: [-0.2, 0.25, 0], look: [0.25, 0], footR: [0.02, 0.24, -0.2], footL: [-0.02, 0.38, 0.12] };
const hovering = { ...raised, body: [0, 0.38, 0], footL: [-0.02, 0.44, 0.14] };
const cleaved = { weapon: [0.08, y(0.56), 0.6], rot: [0.2, 0, 0], left: [-0.38, y(0.7), -0.28], grip: 1, body: [0, -0.26, 0.14], torso: [0.62, -0.1, 0], look: [0.22, 0], footR: [0.04, 0, -0.34], footL: [-0.06, 0, 0.36] };
const C = AIR_CHAIN, [c1, c2, c3] = C.hits;
const chain = {
  name: '折光連斬',
  frames: [[0, guard], ...slashFrames(c1, C.dash), [c2 - 0.14, { ...wound }], [c2, turned(wound)], [c2 + C.dash * 0.5, turned(backhand), 'in'], [c2 + C.dash, turned(crossed), 'linear'], [c2 + C.dash + 0.08, turned(crossed)],
    [c3 - 0.24, turned(raised)], [c3 - 0.04, turned(hovering)], [c3 + 0.06, turned(cleaved), 'in'], [c3 + 0.38, turned(cleaved)], [C.end, turned(guard)]],
};

// ---------- 魔力衝擊 ----------
const gathered = { ...guard, grip: 0, weapon: [0.46, y(0.66), -0.12], rot: [0.4, 1.5, 0], left: [-0.26, y(0.72), 0.02], body: [0, -0.1, -0.1], torso: [0.02, -0.55, 0], look: [0, -0.1], footR: [0.03, 0, 0.1], footL: [-0.04, 0, -0.22] };
const pushed = { ...gathered, weapon: [0.48, y(0.64), -0.26], rot: [0.3, 2.1, 0], left: [-0.06, y(0.88), 0.78], body: [0, -0.13, 0.18], torso: [0.24, 0.55, 0], look: [0.05, 0.1], footR: [0.03, 0, -0.34], footL: [-0.04, 0, 0.38] };
const P = AIR_PALM;
const palm = { name: '掌前衝擊', frames: [[0, guard], [P.hit - 0.08, gathered], [P.hit, pushed, 'in'], [P.hit + 0.22, { ...pushed, body: [0, -0.12, 0.13] }], [P.end, guard]] };

// 劍平舉在臉旁，左掌沿著劍身把魔力推向劍尖，再一劍刺出去
const aimed = { weapon: [0.34, y(1.0), -0.16], rot: [0.02, -0.1, 0], left: [0.1, y(0.96), 0.28], body: [0, -0.14, -0.14], torso: [0, 0.6, 0], look: [0, 0.1], footR: [0.04, 0, -0.26], footL: [-0.05, 0, 0.2] };
const charged = { ...aimed, weapon: [0.35, y(1.0), -0.24], left: [0.12, y(0.97), 0.5], body: [0, -0.18, -0.2] };
const released = { weapon: [0.12, y(0.92), 0.76], rot: [0, 0, 0], left: [-0.4, y(0.74), -0.34], body: [0, -0.2, 0.26], torso: [0.3, -0.6, 0], look: [0.06, -0.1], footR: [0.04, 0, 0.46], footL: [-0.05, 0, -0.42] };
const X = AIR_PIERCE;
const pierce = { name: '貫穿衝擊', frames: [[0, guard], [0.18, aimed], [X.hit - 0.07, charged], [X.hit, released, 'in'], [X.hit + 0.28, { ...released, body: [0, -0.18, 0.2] }], [X.end, guard]] };

// ---------- 踏空閃避 ----------
// s：1 往主手側，-1 往副手側。身體朝去的方向倒，雙腳拖在後面
const B = AIR_BLINK;
const blink = (name, s) => {
  const leap = { ...guard, grip: 0, body: [s * 0.1, -0.12, 0.04], torso: [0.2, s * 0.25, -s * 0.5], look: [0.05, s * 0.1], left: [-0.36, y(0.82), s > 0 ? -0.1 : 0.2], weapon: [0.44, y(0.66), s > 0 ? 0.24 : -0.02], footR: [-s * 0.16, 0.08, -0.05], footL: [-s * 0.18, 0.05, 0.04] };
  const land = { ...guard, body: [0, -0.16, 0], torso: [0.24, 0.2, s * 0.14], footR: [s > 0 ? 0.16 : 0.04, 0, -0.1], footL: [s > 0 ? -0.04 : -0.16, 0, 0.1] };
  return { name, frames: [[0, guard], [0.04, leap], [B.time, leap], [B.time + 0.08, land], [B.end, guard]] };
};
const lunging = { ...running, body: [0, -0.16, 0.14], torso: [0.75, 0, 0], look: [0.3, 0], footR: [0.02, 0.1, -0.4], footL: [-0.02, 0.05, -0.22] };
const blinkF = { name: '踏空前衝', frames: [[0, guard], [0.05, lunging], [B.time, lunging], [B.time + 0.08, { ...guard, body: [0, -0.16, 0.04], torso: [0.3, 0.2, 0] }], [B.end, guard]] };

// ---------- 藥水與力竭 ----------
const D = AIR_DRINK;
const lowered = { ...resting, torso: [0.06, -0.15, 0], footR: [0.03, 0, -0.06], footL: [-0.03, 0, 0.08] };
const reach = { ...lowered, left: [0.24, y(0.46), 0.37], torso: [0.18, 0.1, 0], look: [0.25, 0.2] };
const sipping = { ...lowered, left: [-0.01, y(0.97), 0.45], body: [0, 0, -0.03], torso: [-0.14, 0, 0], look: [-0.38, 0] };
const tossed = { ...lowered, left: [-0.5, y(0.72), 0.06], torso: [0.08, -0.3, 0], look: [0.05, 0] };
const drink = { name: '喝藥水', frames: [[0, guard], [D.grab - 0.03, reach], [D.grab + 0.03, reach], [D.sip, sipping], [D.toss - 0.1, { ...sipping, look: [-0.48, 0] }], [D.toss + 0.06, tossed], [D.end, guard]] };

const leaning = { weapon: [0.3, y(1.0), 0.42], rot: [1.42, 0, 0], left: [-0.1, y(0.6), 0.34], grip: 1, body: [0, -0.16, 0.04], torso: [0.5, 0, 0.05], look: [0.3, 0], footR: [0.05, 0, -0.18], footL: [-0.05, 0, 0.14] };
const panting = { ...leaning, body: [0, -0.19, 0.04], torso: [0.56, 0, 0.05] };
const Z = AIR_SPENT, breath = (Z.end - 0.2 - Z.down) / 4;
const spent = { name: '魔力見底', frames: [[0, guard], [Z.down, leaning], ...[panting, leaning, panting, leaning].map((pose, i) => [Z.down + breath * (i + 1), pose]), [Z.end, guard]] };

export const AIR_CLIPS = { slash, chain, palm, pierce, blinkL: blink('踏空閃避（副手側）', -1), blinkR: blink('踏空閃避（主手側）', 1), blinkF, drink, spent };

export function airStance({ moving, running: runs, alert = 1 }, gait) {
  const pose = runs ? mixPose(running, running, 0) : mixPose(resting, guard, alert);
  return moving ? stride(pose, gait, runs ? 1 : 0.4) : pose;
}

// ---------- 隨動作變化的部分 ----------
/** 腳下爆發的時間 */
const BURSTS = { slash: [S.hit], chain: [c1, c2, c3 - 0.34, c3 - 0.03], blinkL: [0.02], blinkR: [0.02], blinkF: [0.02], palm: [P.hit], pierce: [X.hit] };
const BURST_TIME = 0.28;
/** 越來越亮，放出後很快熄掉 */
const charge = (t, from, at, fade = 0.14) => (t < at ? clamp01((t - from) / (at - from)) ** 2 : clamp01(1 - (t - at) / fade));
const LIGHT = {
  slash: (t) => ({ blade: charge(t, 0.08, S.hit + S.dash, 0.2) }),
  chain: (t) => ({ blade: Math.max(...C.hits.map((at) => charge(t, at - 0.18, at + C.dash, 0.2))) }),
  palm: (t) => ({ hand: charge(t, 0.04, P.hit) }),
  pierce: (t) => ({ hand: charge(t, 0.1, X.hit - 0.06, 0.06), blade: charge(t, 0.16, X.hit, 0.22) }),
};

/** 姿勢之外，再帶動披風、魔力的光與藥水瓶。kind、t 是目前的動作與時間，沒出招時省略 */
export function poseAir(char, m, { time = 0, stepping = false, kind = null, t = 0 } = {}) {
  applyPose(char, m, { time, stepping });
  const { cape, vial, flask, run } = char.userData;
  const since = Math.min(Infinity, ...(BURSTS[kind] ?? []).map((at) => t - at).filter((d) => d >= 0));
  setAirMana(char, { ...LIGHT[kind]?.(t), burst: since < BURST_TIME ? since / BURST_TIME : null });
  // 爆發的瞬間披風往後掀，再慢慢落下。身體前傾時披風照樣垂向地面
  const gust = since < Infinity ? Math.min(1, since / 0.05) * Math.exp(-Math.max(0, since - 0.12) * 5) : 0;
  const fast = stepping ? 0.25 + 0.55 * run.k : 0;
  cape.rotation.x = Math.max(0.02, 0.95 * gust + fast - 0.35 * Math.max(0, m.torso[0])) + 0.03 * Math.sin(time * (stepping ? 9 : 2)) * (stepping || gust ? 1 : 0.4);
  cape.rotation.z = -0.5 * m.torso[2] + 0.05 * Math.sin(time * 6) * (stepping ? 1 : 0.2);
  const holding = kind === 'drink' && t >= D.grab && t < D.toss + 0.03;
  flask.visible = holding;
  flask.rotation.x = holding ? -1.9 * clamp01((t - D.sip + 0.12) / 0.15) : 0;
  vial.visible = !holding;
}
