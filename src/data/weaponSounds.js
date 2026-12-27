/**
 * 換彈、拉栓、上弦的聲音。
 *
 * SOUNDS：每個聲音由幾層噪音和音調疊成，由 core/audio.js 的 playLayers() 合成。
 *   at 延後幾秒、dur 長度、vol 音量（和其他層的比例）
 *   噪音層：from → to 濾波頻率（Hz）、q 越大越像單一音高、type 濾波種類（預設 bandpass）
 *   音調層：tone 頻率（Hz）、wave 波形（預設 triangle）
 * RELOAD_CUES、CYCLE_CUES：[動作進度 0～1, 聲音]，依進度由小到大排。時間點對著 game/reloadMotion.js 的動作，改動作時要一起改。
 *   鍵是握法的 reload／cycle 名稱；default 給沒有專屬動作的武器。
 */
export const PLAYER_HANDLING_VOLUME = 0.55;

const noise = (from, to, dur, vol, at = 0, q = 1.5, type = 'bandpass') => ({ from, to, dur, vol, at, q, type });
const tone = (hz, dur, vol, at = 0, wave = 'triangle') => ({ tone: hz, dur, vol, at, wave });
const ticks = (n, gap, make) => Array.from({ length: n }, (_, i) => make(i * gap, i)).flat();

export const SOUNDS = {
  // 金屬槍機
  boltTurn: [noise(3400, 2600, 0.035, 1.3, 0, 2), tone(1250, 0.035, 0.24)],
  boltBack: [noise(1500, 2700, 0.07, 0.6), noise(2000, 900, 0.05, 1.3, 0.055), tone(430, 0.06, 0.35, 0.055)],
  boltForward: [noise(2700, 1500, 0.07, 0.6), noise(1700, 700, 0.06, 1.5, 0.055), tone(330, 0.07, 0.4, 0.055)],
  boltLock: [noise(3000, 1800, 0.035, 1.1, 0, 2), tone(900, 0.04, 0.22)],
  clipPress: [...ticks(5, 0.028, (at) => noise(2600, 2000, 0.02, 0.6, at, 3)), noise(1300, 600, 0.06, 1.2, 0.15), tone(260, 0.06, 0.3, 0.15)],
  round: [noise(2300, 1500, 0.035, 0.8, 0, 2), noise(1300, 700, 0.05, 1, 0.05), tone(520, 0.05, 0.3, 0.05)],
  // 前裝槍
  butt: [noise(500, 160, 0.08, 1.1, 0, 1, 'lowpass'), tone(110, 0.08, 0.5)],
  tear: [noise(3800, 5600, 0.09, 0.5, 0, 1)],
  pour: [noise(4200, 3000, 0.16, 0.28, 0, 1), noise(3600, 2600, 0.12, 0.2, 0.08, 1)],
  rod: [noise(1800, 3400, 0.11, 1.6, 0, 4), tone(1900, 0.08, 0.12, 0.06, 'sine')],
  ram: [noise(1200, 700, 0.09, 0.55, 0, 3), noise(800, 260, 0.07, 1.4, 0.07), tone(170, 0.08, 0.5, 0.07)],
  cock: [noise(2600, 1800, 0.03, 0.9, 0, 2), noise(2200, 1100, 0.04, 1.3, 0.07, 2), tone(700, 0.04, 0.25, 0.07)],
  // 折開式
  breakOpen: [noise(2400, 1400, 0.035, 1, 0, 2), noise(700, 300, 0.09, 1.1, 0.06), tone(210, 0.08, 0.35, 0.06)],
  breakShut: [noise(1900, 500, 0.08, 1.9), tone(240, 0.09, 0.6), noise(3000, 2000, 0.03, 0.8, 0.035, 2)],
  shells: ticks(4, 0.065, (at, i) => [tone([3100, 3900, 2700, 3500][i], 0.07, 0.16 - i * 0.025, 0.12 + at, 'sine'), noise(4200, 3200, 0.02, 0.35, 0.12 + at, 3)]),
  shellsIn: [noise(1500, 700, 0.06, 1.1), tone(300, 0.05, 0.3), noise(1600, 800, 0.05, 0.9, 0.06)],
  // 轉輪
  drumOpen: [noise(2800, 1700, 0.035, 1.1, 0, 2), tone(620, 0.05, 0.25, 0.01)],
  drumSpin: ticks(9, 0.03, (at, i) => noise(3000 - i * 80, 2400, 0.02, 1.8 - i * 0.08, at, 3)),
  drumShut: [noise(2100, 800, 0.06, 1.6), tone(380, 0.07, 0.45)],
  // 弓弩
  stringDraw: [noise(260, 520, 0.28, 2.4, 0, 6), ...ticks(6, 0.045, (at) => noise(1500, 1100, 0.02, 1.4, at, 3))],
  stringLock: [noise(1700, 700, 0.05, 1.4), tone(290, 0.07, 0.45)],
  quarrel: [noise(1100, 600, 0.05, 0.9), tone(480, 0.04, 0.22)],
  magOut: [noise(2000, 1200, 0.035, 1.5, 0, 2), noise(700, 1300, 0.09, 1.2, 0.03)],
  magIn: [noise(1100, 380, 0.08, 1.7), tone(180, 0.08, 0.5), noise(2400, 1600, 0.03, 0.8, 0.05, 2)],
  leverPush: [noise(900, 1700, 0.06, 1.3, 0, 2), noise(1700, 1000, 0.035, 1.5, 0.05, 2)],
  leverPull: [noise(1700, 900, 0.05, 0.7, 0, 2), noise(1500, 600, 0.05, 1.4, 0.045), tone(310, 0.06, 0.4, 0.045)],
  winchTick: [noise(2100, 1500, 0.025, 1.8, 0, 3), tone(820, 0.03, 0.25)],
};

const LEVER_TWICE = [[0.7, 'leverPush'], [0.76, 'leverPull'], [0.81, 'leverPush'], [0.87, 'leverPull']];
export const RELOAD_CUES = {
  muzzle: [[0.12, 'butt'], [0.32, 'tear'], [0.42, 'pour'], [0.51, 'rod'], [0.59, 'ram'], [0.71, 'ram'], [0.83, 'rod'], [0.94, 'cock']],
  break: [[0.13, 'breakOpen'], [0.18, 'shells'], [0.55, 'shellsIn'], [0.76, 'breakShut']],
  clip: [[0.13, 'boltTurn'], [0.18, 'boltBack'], [0.53, 'clipPress'], [0.72, 'boltForward'], [0.81, 'boltLock']],
  crank: [[0.2, 'stringDraw'], [0.42, 'stringLock'], [0.79, 'quarrel']],
  pull: [[0.17, 'stringDraw'], [0.34, 'stringLock'], [0.77, 'quarrel']],
  magazine: [[0.15, 'magOut'], [0.56, 'magIn'], ...LEVER_TWICE],
  topLoad: [[0.56, 'quarrel'], ...LEVER_TWICE],
  cylinder: [[0.12, 'drumOpen'], [0.24, 'shells'], [0.57, 'shellsIn'], [0.63, 'drumSpin'], [0.78, 'drumShut']],
  feed: [[0.7, 'round']],
  default: [[0.1, 'boltTurn'], [0.9, 'boltLock']],
};
export const CYCLE_CUES = {
  bolt: [[0.18, 'boltTurn'], [0.3, 'boltBack'], [0.52, 'boltForward'], [0.72, 'boltLock']],
  lever: [[0.2, 'leverPush'], [0.55, 'leverPull']],
  winch: [...Array.from({ length: 8 }, (_, i) => [0.22 + i * 0.07, 'winchTick']), [0.78, 'stringLock']],
  string: [[0.22, 'stringDraw'], [0.62, 'stringLock'], [0.7, 'quarrel']],
  default: [[0.4, 'boltBack'], [0.7, 'boltForward']],
};
