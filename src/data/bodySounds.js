/**
 * 腳步、治療與搜索的聲音，層的格式見 weaponSounds.js，由 core/audio.js 的 playLayers() 合成。長度與音色參考真實錄音。
 *
 * stepSound(奔跑, 踩在草地或泥土)：走路或奔跑的一步。奔跑的摩擦聲在草地與泥土上較大（RUN_STEP_SOFT），其他地面較小（RUN_STEP_HARD），踏步聲一樣。
 *   每一步一段柔和的摩擦聲（前後步重疊成連續的），加上一下輕輕的踏步聲。只有踏步聲太吵，只有摩擦聲太沙。
 * KIT_POSE：使用醫療包的動作進度，HEAL_CUES 是對應的聲音 [進度, 聲音]，依進度由小到大排。
 *   raise 前幾秒把手抬起來 → 慢慢打開到 open → 回血時在 open～loop 之間循環，每 turn 秒一圈 → 剩 close 秒時跳到 end 收尾到 1。
 *   loop、end 和 open 都差 1/3 的倍數，剛好是 game/chibi.js 治療動作左手繞一整圈，接起來才不會跳。
 * DRINK_CUES：喝藥水的聲音，格式和 HEAL_CUES 相同：拔瓶塞，再吞三口。
 * openSound、rummageSound：打開與翻找容器，依材質不同，每次隨機組合。
 */
export const PLAYER_STEP_VOLUME = 0.1; // 走路與奔跑共用，走路的聲音本身就比較輕
export const PLAYER_HEAL_VOLUME = 0.28;

const noise = (from, to, dur, vol, at = 0, q = 0.5, type = 'bandpass') => ({ from, to, dur, vol, at, q, type });
const grit = (from, to, dur, vol, at = 0) => ({ grit: true, from, to, dur, vol, at, q: 0.6, type: 'bandpass' });
const tone = (from, to, dur, vol, at = 0, wave = 'sine') => ({ tone: from, to, dur, vol, at, wave });

/**
 * 悶悶的摩擦聲，像布靴擦過泥土。用 lowpass 切掉高頻，亮的頻段一多就太沙（試過 2900Hz，太沙）。
 * rise、dur 要比一步的間隔（跑步約 0.2 秒、走路約 0.33 秒）長，前後步才會重疊成連續的聲音
 */
const rustle = (rise, dur, bands) => bands.map(([hz, vol]) => ({ from: hz * 0.85, to: hz * 1.1, rise, dur, vol, at: 0, q: 0.5, type: 'lowpass' }));
/** 輕輕的踏步聲，疊在摩擦聲上。只留低頻，音量要小，太大聲就會吵 */
const thud = (hz, vol) => [noise(hz, hz * 0.55, 0.11, vol), tone(70, 42, 0.1, vol * 0.2, 0, 'triangle')];
const RUN_STEP_SOFT = [...rustle(0.16, 0.7, [[420, 0.4], [1300, 0.24]]), ...thud(320, 0.75)];
const RUN_STEP_HARD = [...rustle(0.16, 0.7, [[420, 0.24], [1300, 0.14]]), ...thud(320, 0.75)];
const WALK_STEP = [...rustle(0.24, 1.1, [[360, 0.19], [1100, 0.11]]), ...thud(240, 0.5)];
export const stepSound = (running, soft) => (!running ? WALK_STEP : soft ? RUN_STEP_SOFT : RUN_STEP_HARD);

/** 布料摩擦：漸強後很快收掉 */
const wrap = (hz, vol) => [
  { from: hz * 0.6, to: hz, rise: 0.12, dur: 0.3, vol, at: 0, q: 0.6, type: 'bandpass' },
  { from: hz * 0.2, to: hz * 0.3, rise: 0.1, dur: 0.26, vol: vol * 0.7, at: 0, q: 0.6, type: 'bandpass' },
  grit(hz * 1.1, hz * 0.8, 0.3, vol * 1.3, 0.05),
];
const TEAR = [grit(5200, 6800, 0.42, 1.9), noise(3800, 6000, 0.2, 0.35, 0, 0.7)];
const KNOT = [...wrap(3000, 0.4), noise(700, 260, 0.1, 1, 0.16, 0.7, 'lowpass'), tone(150, 80, 0.1, 0.4, 0.16, 'triangle')];
const BUCKLE = [{ metal: 2600, hits: [[0, 0], [70, -8]], decay: 14, sing: 3100, vol: 0.2, at: 0 }, ...wrap(2600, 0.4)];

export const KIT_POSE = { raise: { k: 0.15, sec: 0.3 }, open: 0.2, loop: 0.2 + 1 / 3, end: 0.2 + 2 / 3, turn: 0.8, close: 0.25 };
export const HEAL_CUES = [[0.02, BUCKLE], [0.175, TEAR], [0.21, wrap(3400, 0.45)], [0.377, wrap(3800, 0.45)], [0.88, KNOT]];

const CORK = [tone(420, 900, 0.05, 0.7), noise(1500, 700, 0.06, 0.7, 0, 1.2)];
/** 吞一口：短短一聲往上滑的低音 */
const gulp = (hz) => [tone(hz, hz * 1.9, 0.09, 0.55), noise(hz * 3, hz * 1.6, 0.1, 0.5, 0.02, 1.4, 'lowpass')];
export const DRINK_CUES = [[0.12, CORK], [0.38, gulp(170)], [0.56, gulp(155)], [0.74, gulp(180)]];

// ---------- 搜索容器 ----------
export const PLAYER_SEARCH_VOLUME = 0.2;
export const RUMMAGE_GAP = [0.26, 0.5]; // 每翻一下隔幾秒，間隔要不規則
/** 容器種類 → 材質，沒列到的是木頭 */
const MATERIALS = { sack: 'cloth', wardrobe: 'cloth', body: 'cloth', pile: 'cloth', grave: 'cloth', toolbox: 'metal', medical: 'metal', ammo: 'metal', weapon: 'metal', safe: 'metal' };

const rand = (a, b) => a + Math.random() * (b - a);
const KNOCKS = {
  wood: (at, vol) => { const hz = rand(300, 620); return [noise(hz, hz * 0.7, 0.13, vol * 1.5, at, 1.6), noise(hz * 4, hz * 3, 0.05, vol * 0.5, at, 0.8), grit(hz * 5, hz * 3, 0.14, vol * 0.7, at + 0.01)]; },
  cloth: (at, vol) => { const hz = rand(1900, 3600); return [...wrap(hz, vol * 0.5).map((l) => ({ ...l, at: l.at + at })), noise(rand(260, 420), 180, 0.12, vol * 0.7, at + 0.08, 0.8)]; },
  // 音色只從幾種裡挑，金屬波形才能重複使用
  metal: (at, vol) => [{ metal: [1100, 1500, 2000][Math.floor(Math.random() * 3)], hits: [[0, 0]], decay: 16, vol: vol * 0.42, at }, noise(rand(420, 640), 320, 0.1, vol * 0.9, at, 1), grit(3600, 2600, 0.12, vol * 0.6, at + 0.01)],
};
const OPENINGS = {
  wood: () => [{ creak: 520, dur: 0.28, vol: 0.4, at: 0 }, ...KNOCKS.wood(0.24, 0.9)],
  cloth: () => KNOCKS.cloth(0, 1.1),
  metal: () => [{ metal: 1500, hits: [[0, -4], [48, 0]], decay: 14, vol: 0.6, at: 0 }, noise(420, 240, 0.12, 0.8, 0.06, 1)],
};
const materialOf = (kind) => MATERIALS[kind] ?? 'wood';
/** 打開容器 */
export const openSound = (kind) => OPENINGS[materialOf(kind)]();
/** 翻一下：一到三個輕重不同的碰撞或摩擦，裡面混一點布料聲 */
export function rummageSound(kind) {
  const m = materialOf(kind), layers = KNOCKS.cloth(0, m === 'cloth' ? 0.9 : 0.45);
  for (let n = m === 'cloth' ? 1 : 1 + Math.floor(Math.random() * 2), at = rand(0, 0.06); n > 0; n--, at += rand(0.07, 0.17)) layers.push(...KNOCKS[m](at, rand(0.45, 1)));
  return layers;
}
