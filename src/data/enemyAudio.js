import { BOSS_SWING, GROUND, HEAVY_HIT, SHIELD_BLOCK } from './meleeSounds.js';

/** 聲音的衰減半徑（公尺）、近距離音量及選用的合成音色。方位提示用同一組音量。centered 表示不分左右。 */
export const ENEMY_AUDIO = {
  gun: { range: 100, volume: 0.6 },
  projectile: { range: 60, volume: 0.4 },
  charge: { range: 80, volume: 0.22 },
  energy: { range: 100, volume: 0.45 },
  horn: { range: 180, volume: 0.32 },
  parry: { range: 68, volume: 0.24 },
  swing: { range: 20, volume: 0.5, centered: true, layers: BOSS_SWING }, // Boss 揮擊
  meleeSwing: { range: 20, volume: 0.5, centered: true }, // 一般敵人揮武器，依武器不同，聲音在 meleeSounds.js
  melee: { range: 40, volume: 0.5 }, // 近戰命中與砸地，依武器不同，聲音在 meleeSounds.js
  block: { range: 52, volume: 0.42, layers: SHIELD_BLOCK },
  slam: { range: 50, volume: 0.75, layers: GROUND.stomp },             // 拳頭、撲擊砸地
  groundHit: { range: 50, volume: 0.7, layers: GROUND.heavy }, // 重武器砸在地上
  bladeStuck: { range: 44, volume: 0.6, layers: GROUND.blade }, // 刺空插進地面
  impact: { range: 48, volume: 0.42, layers: HEAVY_HIT },
  rush: { range: 48, volume: 0.28, noise: { from: 400, to: 1400, dur: 0.2, type: 'lowpass' } },
  walk: { range: 16, volume: 0.11 }, // 走路與奔跑依地面不同，聲音在 bodySounds.js
  run: { range: 26, volume: 0.18 },
  reload: { range: 24, volume: 0.17, noise: { from: 1700, to: 650, dur: 0.07, q: 2 } },
  handling: { range: 24, volume: 0.48 }, // 換彈、拉栓，聲音在 weaponSounds.js
  search: { range: 16, volume: 0.22 }, // 依容器材質不同，聲音在 bodySounds.js
  heal: { range: 16, volume: 0.25 }, // 依治療物品不同，聲音在 bodySounds.js
  // 艾爾，聲音在 airSounds.js
  airBlink: { range: 48, volume: 0.42 },
  airStep: { range: 20, volume: 0.25 },
  airGather: { range: 40, volume: 0.4 },
  airBurst: { range: 55, volume: 0.5 },
  airPierce: { range: 90, volume: 0.55 },
  airDrink: { range: 30, volume: 0.45 },
  armorBreak: { range: 32, volume: 0.1, tone: [260, 0.12, 'sawtooth'] },
};

export const MIN_AUDIBLE_GAIN = 0.02;
/** 敵人聲音在正左、正右時偏向那一耳的程度（0 = 不分左右，1 = 另一耳完全聽不到）。太大會像聲音塞在一邊耳朵 */
export const MAX_PAN = 0.45;
