/**
 * 換彈、拉栓、上弦的聲音。
 *
 * SOUNDS：每個聲音由幾層噪音和音調疊成，由 core/audio.js 的 playLayers() 合成。
 *   at 延後幾秒、dur 長度、vol 音量（和其他層的比例）
 *   噪音層：from → to 濾波頻率（Hz）、q 越大越像單一音高、type 濾波種類（預設 bandpass）
 *   音調層：tone 頻率（Hz）、wave 波形（預設 sine）
 * RELOAD_CUES、CYCLE_CUES：[動作進度 0～1, 聲音]，依進度由小到大排。時間點對著 game/reloadMotion.js 的動作，改動作時要一起改。
 *   鍵是握法的 reload／cycle 名稱；default 給沒有專屬動作的武器。
 */
export const PLAYER_HANDLING_VOLUME = 0.32;

const noise = (from, to, dur, vol, at = 0, q = 1.5, type = 'bandpass') => ({ from, to, dur, vol, at, q, type });
const tone = (hz, dur, vol, at = 0, wave = 'sine') => ({ tone: hz, dur, vol, at, wave });
const ticks = (n, gap, make) => Array.from({ length: n }, (_, i) => make(i * gap, i)).flat();
/** 金屬敲擊「鏗」：極短的高頻起音，加上幾個不成整數倍的泛音（整數倍聽起來像樂器）。hz 越高越小件，dur 是餘音 */
const clang = (hz, vol, at = 0, dur = 0.09) => [
  noise(6500, 4200, 0.014, vol * 1.6, at, 0.8),
  tone(hz, dur, vol * 0.5, at), tone(hz * 1.52, dur * 0.8, vol * 0.42, at),
  tone(hz * 2.31, dur * 0.6, vol * 0.3, at), tone(hz * 3.43, dur * 0.4, vol * 0.2, at),
];
/** 小零件的「喀」 */
const click = (hz, vol, at = 0) => clang(hz, vol, at, 0.03);
/** 金屬滑動的短促「唰」 */
const slide = (from, to, dur, vol, at = 0) => noise(from, to, dur, vol, at, 3);

export const SOUNDS = {
  // 槍機：後拉、前推各一聲
  boltBack: clang(1750, 1),
  boltForward: [...clang(1350, 1.15), ...click(2600, 0.4, 0.022)],
  clipPress: [...ticks(4, 0.026, (at) => click(2900, 0.4, at)), ...clang(1600, 0.85, 0.11, 0.06)],
  round: [...click(2700, 0.5), ...clang(1900, 0.8, 0.055, 0.06)],
  // 前裝槍的通條與擊錘
  latch: click(2300, 0.8),
  rod: [slide(3200, 5600, 0.08, 0.8), ...clang(2500, 0.45, 0.07, 0.11)],
  ram: [slide(4200, 3000, 0.05, 0.5), ...clang(1500, 0.9, 0.05, 0.07)],
  cock: [...click(2500, 0.7), ...clang(1800, 0.95, 0.075, 0.05)],
  // 折開式
  breakOpen: [...click(2400, 0.7), ...clang(1450, 0.8, 0.045, 0.08)],
  breakShut: [...clang(1200, 1.25, 0, 0.1), ...click(2500, 0.5, 0.03)],
  shells: ticks(4, 0.065, (at, i) => clang([3100, 3700, 2800, 3400][i], 0.36 - i * 0.05, 0.12 + at, 0.08)),
  shellsIn: [...clang(2000, 0.7, 0, 0.05), ...clang(1750, 0.8, 0.065, 0.05)],
  // 轉輪
  drumOpen: [...click(2700, 0.6), ...clang(1700, 0.8, 0.04, 0.07)],
  drumSpin: ticks(9, 0.028, (at, i) => click(3000 - i * 60, 0.5 - i * 0.03, at)),
  drumShut: clang(1400, 1.2, 0, 0.09),
  // 弓弩的棘輪、扣弦與弩匣
  ratchet: ticks(6, 0.042, (at, i) => click(2100 + i * 90, 0.45, at)),
  stringLock: clang(1500, 1.05, 0, 0.08),
  quarrel: click(2400, 0.8),
  magOut: [...click(2500, 0.7), slide(3000, 4800, 0.06, 0.6, 0.02)],
  magIn: [...clang(1300, 1.15, 0, 0.09), ...click(2600, 0.5, 0.04)],
  leverPush: clang(1850, 0.75, 0, 0.06),
  leverPull: clang(1450, 1, 0, 0.08),
  winchTick: click(2300, 0.6),
};

const LEVER_TWICE = [[0.72, 'leverPush'], [0.78, 'leverPull'], [0.83, 'leverPush'], [0.89, 'leverPull']];
export const RELOAD_CUES = {
  muzzle: [[0.12, 'latch'], [0.51, 'rod'], [0.59, 'ram'], [0.71, 'ram'], [0.83, 'rod'], [0.94, 'cock']],
  break: [[0.13, 'breakOpen'], [0.18, 'shells'], [0.55, 'shellsIn'], [0.76, 'breakShut']],
  clip: [[0.22, 'boltBack'], [0.54, 'clipPress'], [0.77, 'boltForward']],
  crank: [[0.2, 'ratchet'], [0.42, 'stringLock'], [0.79, 'quarrel']],
  pull: [[0.17, 'ratchet'], [0.34, 'stringLock'], [0.77, 'quarrel']],
  magazine: [[0.15, 'magOut'], [0.56, 'magIn'], ...LEVER_TWICE],
  topLoad: [[0.56, 'magIn'], ...LEVER_TWICE],
  cylinder: [[0.12, 'drumOpen'], [0.24, 'shells'], [0.57, 'shellsIn'], [0.63, 'drumSpin'], [0.78, 'drumShut']],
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
