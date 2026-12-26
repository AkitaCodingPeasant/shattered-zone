import { Y } from './chibiParts.js';

/**
 * 從趴倒的姿勢爬起來：動一下 → 雙手撐地 → 單膝跪著喘口氣 → 站起來晃一下站穩。
 * 影格格式與播放都沿用 fallMotion.js：makeRise() 回傳的東西直接交給 poseFall()。
 * 影格是 [結束秒數, 緩動, 變動的欄位]，第一格接在倒地姿勢後面，最後一格是站姿。
 */
const KEYS = [
  // 手指先動，手收到肩膀旁邊，頭稍微抬起
  [0.4, 'smooth', { spin: 0, turn: 0.75, nod: -0.16, handR: [0.4, Y(0.92), 0.2], handL: [-0.4, Y(0.8), 0.2] }],
  // 雙手撐起上半身，頭最後才抬
  [0.95, 'smooth', {
    tilt: 0.98, travel: 0.22, turn: 0.15, nod: -0.05, bend: -0.08, whirl: 0, handR: [0.34, Y(0.72), 0.36], handL: [-0.34, Y(0.66), 0.34],
    footR: [0.15, 0.1, -0.06, 0.8], footL: [-0.15, 0.1, -0.06, 0.8],
  }],
  [1.2, 'smooth', { tilt: 1.04, nod: 0.3, turn: -0.1 }],
  // 收起一隻腳，單膝跪著，左手還撐著地
  [1.7, 'smooth', {
    tilt: 0.34, travel: 0.12, bend: 0.28, side: -0.08, nod: 0.36, turn: 0, flat: 0, handR: [0.3, Y(0.42), 0.3], handL: [-0.36, Y(0.2), 0.4],
    footR: [0.15, 0.1, 0.2, 0], footL: [-0.14, 0.2, -0.24, 0.9],
  }],
  [2.05, 'smooth', { bend: 0.36, nod: 0.5 }],
  // 抓起掉在旁邊的武器
  [2.2, 'smooth', { drop: 0, arm: 0.6 }],
  // 一口氣站起來，身體還往前彎
  [2.5, 'smooth', {
    tilt: 0.02, travel: 0.02, bend: 0.26, side: 0.12, nod: 0.3, lean: 0.12, arm: 0.5, handR: [0.44, Y(0.72), 0.16], handL: [-0.42, Y(0.62), 0.2],
    footR: [0.17, 0.075, 0.08, 0], footL: [-0.16, 0.075, -0.06, 0],
  }],
  // 晃一下，甩甩頭
  [2.8, 'smooth', { bend: 0.06, side: -0.08, nod: 0.12, lean: -0.1, turn: 0.3 }],
  [3.0, 'smooth', { side: 0.02, turn: -0.25, nod: 0.05, arm: 0.35 }],
];
const END = 3.3;
const OPEN_EYES = [0.15, 0.55]; // 從第幾秒開始睜眼、幾秒全開

/** fall 是 makeFall() 的結果（要用 'front'），time 是整段長度，不填 = 3.3 秒 */
export function makeRise(fall, time = END) {
  const frames = [[0, 'in', fall.frames.at(-1)[2]]];
  for (const [t, ease, change] of KEYS) frames.push([t, ease, { ...frames.at(-1)[2], ...change }]);
  frames.push([END, 'smooth', fall.frames[0][2]]);
  return { ...fall, fly: null, frames, tempo: END / time, duration: time };
}

/** 閉眼程度：1 閉著、0 全開 */
export const riseEyes = (rise, t) => 1 - Math.min(1, Math.max(0, (t * rise.tempo - OPEN_EYES[0]) / (OPEN_EYES[1] - OPEN_EYES[0])));
