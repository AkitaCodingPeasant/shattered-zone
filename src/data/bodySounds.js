/**
 * 腳步與治療的聲音，層的格式見 weaponSounds.js，由 core/audio.js 的 playLayers() 合成。長度與音色參考真實錄音。
 *
 * RUN_STEP、WALK_STEP：腳跟著地一下，約 0.05 秒後腳掌再輕輕一下。
 * HEAL_CUES：治療物品 id → [使用進度 0～1, 聲音]，依進度由小到大排；沒列到的用 bandage。
 *   繃帶的三次纏繞對著 game/chibi.js 治療動作左手繞的三圈。
 */
export const PLAYER_STEP_VOLUME = 0.3;
export const PLAYER_HEAL_VOLUME = 0.5;

const noise = (from, to, dur, vol, at = 0, q = 0.5, type = 'bandpass') => ({ from, to, dur, vol, at, q, type });
const grit = (from, to, dur, vol, at = 0) => ({ grit: true, from, to, dur, vol, at, q: 0.6, type: 'bandpass' });
const tone = (from, to, dur, vol, at = 0, wave = 'sine') => ({ tone: from, to, dur, vol, at, wave });

export const RUN_STEP = [
  noise(1000, 550, 0.09, 1.3), noise(3200, 2000, 0.07, 0.55), tone(130, 70, 0.09, 0.22, 0, 'triangle'),
  noise(1700, 1100, 0.08, 0.32, 0.05), grit(2600, 1500, 0.12, 0.5, 0.045),
];
export const WALK_STEP = [noise(650, 380, 0.1, 0.8), tone(110, 65, 0.09, 0.35, 0, 'triangle'), noise(1300, 900, 0.08, 0.18, 0.07)];

/** 布料摩擦：漸強後很快收掉 */
const wrap = (hz, vol) => [
  { from: hz * 0.6, to: hz, rise: 0.12, dur: 0.3, vol, at: 0, q: 0.6, type: 'bandpass' },
  { from: hz * 0.2, to: hz * 0.3, rise: 0.1, dur: 0.26, vol: vol * 0.7, at: 0, q: 0.6, type: 'bandpass' },
  grit(hz * 1.1, hz * 0.8, 0.3, vol * 1.3, 0.05),
];
/** 吞一口：音高往上滑的悶聲 */
const gulp = (hz, vol) => [tone(hz, hz * 1.9, 0.11, vol), noise(hz * 1.6, hz * 2.4, 0.09, vol * 1.1, 0.01, 2), tone(hz * 0.6, hz * 0.4, 0.09, vol * 0.7, 0.09)];

const TEAR = [grit(5200, 6800, 0.42, 1.9), noise(3800, 6000, 0.2, 0.35, 0, 0.7)];
const KNOT = [...wrap(3000, 0.4), noise(700, 260, 0.1, 1, 0.16, 0.7, 'lowpass'), tone(150, 80, 0.1, 0.4, 0.16, 'triangle')];
const CORK = [tone(330, 760, 0.05, 0.8), noise(1200, 700, 0.05, 1, 0, 1.2), grit(5200, 3600, 0.2, 0.5, 0.04)];
const FLASK = [{ metal: 2600, hits: [[0, 0], [70, -8]], decay: 14, sing: 3100, vol: 0.32, at: 0 }, noise(500, 240, 0.08, 0.7, 0, 0.7, 'lowpass')];

export const HEAL_CUES = {
  bandage: [[0.02, TEAR], [0.2, wrap(3400, 0.5)], [0.44, wrap(3900, 0.55)], [0.66, wrap(3500, 0.5)], [0.86, KNOT]],
  medkit: [[0.05, CORK], [0.24, gulp(250, 0.62)], [0.39, gulp(275, 0.66)], [0.53, gulp(245, 0.62)], [0.68, gulp(290, 0.6)], [0.88, FLASK]],
};
