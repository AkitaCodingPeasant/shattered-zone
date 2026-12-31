/**
 * 換彈、拉栓、上弦的聲音。
 *
 * SOUNDS：每個聲音由幾層噪音和音調疊成，由 core/audio.js 的 playLayers() 合成。
 *   at 延後幾秒、dur 長度、vol 音量（和其他層的比例）
 *   噪音層：from → to 濾波頻率（Hz）、q 越大越像單一音高、type 濾波種類（預設 bandpass）
 *     rise 幾秒漸強到最大聲，頻率也在這段升到 to、之後落回 from（揮砍用）；grit 用細碎的爆點代替噪音
 *   音調層：tone 頻率（Hz）、wave 波形（預設 sine）、to 結束時的頻率（不填就不變）
 *   金屬層：metal 音色下緣（Hz）、hits 每下碰撞、decay 每下幾毫秒衰減 20dB、ring 鈴聲頻率、sing 刀身餘音頻率，由 core/audio.js 的 metalBuffer() 合成
 *   嘎吱層：creak 音色下緣（Hz），由 creakBuffer() 合成
 * RELOAD_CUES、CYCLE_CUES：[動作進度 0～1, 聲音]，依進度由小到大排。時間點對著 game/reloadMotion.js 的動作，改動作時要一起改。
 *   鍵是握法的 reload／cycle 名稱；default 給沒有專屬動作的武器。
 */
export const PLAYER_HANDLING_VOLUME = 0.55;

const noise = (from, to, dur, vol, at = 0, q = 1.5, type = 'bandpass') => ({ from, to, dur, vol, at, q, type });
/** 單一音高：只用在低沉的弦振，中高頻用它會像水滴 */
const tone = (hz, dur, vol, at = 0, wave = 'sine') => ({ tone: hz, dur, vol, at, wave });
const ticks = (n, gap, make) => Array.from({ length: n }, (_, i) => make(i * gap, i)).flat();
// 一聲「鏗」由哪幾下碰撞組成：[第幾毫秒, 力道 dB]
const ONE = [[0, 0]];
const DOUBLE = [[0, -5], [13, 0]];                                         // 先碰到再撞實
const PULL = [[0, -22], [9, -15], [18, 0]];                               // 滑到底撞上
const SLAM = [[0, -12], [24, 0], [33, -10]];                              // 推到底撞實，閉鎖零件輕碰一下。重的碰撞不要連續超過兩下，會變成卡卡的顫動聲
/** 金屬撞擊：low 是音色下緣（Hz），越低越厚重 */
const clang = (low, vol, at = 0, hits = DOUBLE, decay = 20) => [{ metal: low, hits, decay, vol, at }];
/** 小零件的「喀」 */
const click = (low, vol, at = 0) => clang(low, vol, at, ONE, 9);
/** 彈殼落地：[第幾秒, 音量, 音高倍率]，間隔要不規則，等距會像機器在敲 */
const creak = (low, dur, vol, at = 0) => [{ creak: low, dur, vol, at }];
const drop = (list, make) => list.flatMap(([at, vol, pitch]) => make(at, vol, pitch));
/** 金屬滑動的短促「唰」 */
const slide = (from, to, dur, vol, at = 0) => noise(from, to, dur, vol, at, 1.2);

// 音色與節奏參考真實步槍的拉栓錄音量測
export const SOUNDS = {
  // 槍機：後拉、前推各一聲，前推較亮較重
  boltBack: clang(1000, 0.95, 0, PULL),
  boltForward: clang(1300, 1, 0, SLAM, 14),
  clipPress: [...ticks(4, 0.03, (at) => click(1500, 0.35, at)), ...clang(950, 0.75, 0.125)],
  round: [...click(1500, 0.45), ...clang(1100, 0.65, 0.055)],
  // 前裝槍的通條與擊錘
  latch: click(1200, 0.6),
  rod: [slide(2600, 5200, 0.1, 0.6), ...clang(1700, 0.35, 0.08)],
  ram: [slide(3600, 2600, 0.06, 0.4), ...clang(900, 0.75, 0.05)],
  cock: [...click(1300, 0.5), ...clang(1100, 0.8, 0.07, DOUBLE, 13)],
  fizzle: [noise(5200, 1500, 0.32, 0.8, 0.02, 0.7), noise(900, 300, 0.12, 0.5, 0.01, 0.8, 'lowpass')], // 啞火：火藥池「嘶」地燒掉
  // 折開式
  breakOpen: [...click(1300, 0.5), ...clang(850, 0.7, 0.045)],
  breakShut: clang(950, 1, 0, [[0, -7], [11, 0], [22, -14]], 18),
  // 雙管的紙殼：悶而短；轉輪的銅殼：細碎的叮噹，六發散著落下
  hulls: drop([[0, 0.3, 1], [0.045, 0.24, 1.15], [0.13, 0.12, 1.05]], (at, vol, pitch) => clang(1500 * pitch, vol, at, ONE, 8)),
  casings: drop([[0, 0.26, 1], [0.034, 0.2, 1.17], [0.052, 0.24, 0.91], [0.105, 0.17, 1.08], [0.128, 0.13, 1.25], [0.21, 0.09, 0.97], [0.26, 0.06, 1.13]],
    (at, vol, pitch) => [{ metal: 2700, hits: ONE, decay: 8, ring: 4300 * pitch, vol, at }]),
  shellsIn: [...clang(1200, 0.55, 0, ONE, 14), ...clang(1000, 0.65, 0.065, ONE, 14)],
  // 轉輪
  drumOpen: [...click(1400, 0.5), ...clang(1000, 0.65, 0.04)],
  drumSpin: ticks(9, 0.028, (at, i) => click(1700, 0.42 - i * 0.03, at)),
  drumShut: clang(950, 0.95, 0, DOUBLE, 16),
  // 弓弩的棘輪、扣弦與弩匣
  ratchet: [...creak(300, 0.26, 0.27), ...ticks(6, 0.042, (at, i) => click(1300 + i * 40, 0.4, at))],
  stringLock: [...clang(800, 0.95, 0, DOUBLE, 15), noise(420, 130, 0.07, 0.9, 0.012, 0.8, 'lowpass')],
  quarrel: [slide(1500, 2600, 0.07, 0.35), ...click(900, 0.6, 0.06)],
  // 拉滿弓的提示：清脆的「喀噠」，要從嘎吱聲裡跳出來
  fullDraw: [...clang(1500, 0.6, 0, ONE, 14), ...clang(2100, 0.9, 0.055, ONE, 22)],
  // 射擊：弦打到底的爆響＋弓臂的悶震＋箭矢破空，弦振拖一小段低音
  bowShot: [...clang(620, 0.8, 0, [[0, -4], [7, 0]], 7), noise(380, 90, 0.11, 1.5, 0, 0.8, 'lowpass'), noise(6200, 2200, 0.2, 0.75, 0.006, 0.7), tone(112, 0.26, 0.42), tone(167, 0.17, 0.2)],
  xbowShot: [...click(1500, 0.5), ...clang(700, 1, 0.004, [[0, -3], [6, 0], [19, -12]], 9), noise(460, 110, 0.1, 1.7, 0.004, 0.8, 'lowpass'), noise(5600, 2000, 0.14, 0.65, 0.01, 0.7), tone(96, 0.14, 0.4, 0.004)],
  xbowLight: [...click(1700, 0.45), ...clang(950, 0.8, 0.003, [[0, -3], [5, 0]], 7), noise(620, 160, 0.07, 1.1, 0.003, 0.8, 'lowpass'), noise(6400, 2600, 0.11, 0.5, 0.008, 0.7), tone(138, 0.09, 0.25, 0.003)],
  xbowHeavy: [...click(1300, 0.55), ...clang(560, 1.15, 0.005, [[0, -4], [8, 0], [24, -10]], 12), noise(360, 75, 0.15, 2.2, 0.005, 0.8, 'lowpass'), noise(5200, 1500, 0.18, 0.8, 0.012, 0.7), tone(74, 0.2, 0.55, 0.005)],
  magOut: [...click(1300, 0.55), slide(2400, 4200, 0.07, 0.5, 0.02)],
  magIn: clang(850, 0.95, 0, [[0, -8], [10, 0], [21, -14]], 18),
  leverPush: clang(1200, 0.6, 0, ONE, 14),
  leverPull: clang(950, 0.85, 0, DOUBLE, 16),
  winchTick: click(1300, 0.45),
};

const LEVER_TWICE = [[0.72, 'leverPush'], [0.78, 'leverPull'], [0.83, 'leverPush'], [0.89, 'leverPull']];
export const RELOAD_CUES = {
  muzzle: [[0.12, 'latch'], [0.51, 'rod'], [0.59, 'ram'], [0.71, 'ram'], [0.83, 'rod'], [0.94, 'cock']],
  break: [[0.13, 'breakOpen'], [0.44, 'hulls'], [0.55, 'shellsIn'], [0.76, 'breakShut']],
  clip: [[0.22, 'boltBack'], [0.54, 'clipPress'], [0.77, 'boltForward']],
  crank: [[0.2, 'ratchet'], [0.42, 'stringLock'], [0.79, 'quarrel']],
  pull: [[0.17, 'ratchet'], [0.34, 'stringLock'], [0.77, 'quarrel']],
  magazine: [[0.15, 'magOut'], [0.56, 'magIn'], ...LEVER_TWICE],
  topLoad: [[0.56, 'magIn'], ...LEVER_TWICE],
  cylinder: [[0.12, 'drumOpen'], [0.34, 'casings'], [0.57, 'shellsIn'], [0.63, 'drumSpin'], [0.78, 'drumShut']],
  feed: [[0.7, 'round']],
  default: [[0.1, 'boltBack'], [0.9, 'boltForward']],
};
export const CYCLE_CUES = {
  bolt: [[0.4, 'boltBack'], [0.64, 'boltForward']], // 兩聲靠近，聽起來是快速的「鏗鏗」
  lever: [[0.2, 'leverPush'], [0.55, 'leverPull']],
  winch: [...Array.from({ length: 8 }, (_, i) => [0.22 + i * 0.07, 'winchTick']), [0.78, 'stringLock']],
  string: [[0.22, 'ratchet'], [0.62, 'stringLock'], [0.72, 'quarrel']],
  default: [[0.4, 'boltBack'], [0.64, 'boltForward']],
};

/** 排除啞火、卡弦，給沒有拉栓、上弦動作的武器；有的沿用 CYCLE_CUES */
export const CLEAR_CUES = {
  gun: [[0.3, 'latch'], [0.72, 'cock']],
  xbow: CYCLE_CUES.string,
};

/** 拉弓的嘎吱聲：seconds 是拉滿要幾秒，拉得越久的弓越大把，聲音越低 */
export const drawSound = (seconds) => creak(Math.round(330 - 110 * Math.min(1.3, seconds)) * 2, seconds, 0.3);

/** 弓弩射擊聲的名稱：弓一種，弩分手弩、一般、重弩 */
export function launchSound(type, weapon) {
  if (type === 'arrow') return 'bowShot';
  return weapon?.slot === 'side' ? 'xbowLight' : weapon?.damage >= 90 ? 'xbowHeavy' : 'xbowShot';
}
export const PLAYER_LAUNCH_VOLUME = 0.6;
