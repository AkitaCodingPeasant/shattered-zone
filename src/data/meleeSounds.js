/**
 * 近戰的揮砍與命中聲，層的格式見 weaponSounds.js，由 core/audio.js 的 playLayers() 合成。
 * 音色與長度參考真實錄音：揮砍是漸強再漸弱；打到肉是低沉的一擊加上高頻細碎的濕聲，中頻要少；
 * 打到鎧甲是全頻段的短促撞擊；刀劍相擊的能量在 4～8kHz，餘音較久。
 *
 * SWINGS：rise 幾秒到最響（出刀前這麼早開始播，最響時剛好打中）、dur 長度、bands [中心頻率, 音量]
 * STYLES：武器 id → 揮砍種類與命中種類。沒列到的近戰武器當成劍，不是近戰武器（拳頭、槍托）用 fist
 */
export const PLAYER_MELEE_VOLUME = 0.6;

const SWINGS = {
  knife: { rise: 0.07, dur: 0.34, bands: [[260, 0.9], [800, 0.75], [2000, 0.32]] },
  sword: { rise: 0.11, dur: 0.6, bands: [[95, 2.4], [300, 1.1], [850, 0.75], [1900, 0.16]] },
  spear: { rise: 0.09, dur: 0.48, bands: [[90, 2.2], [260, 1.2], [700, 0.7], [1500, 0.14]] },
  heavy: { rise: 0.16, dur: 0.8, bands: [[75, 3.6], [190, 1.9], [480, 0.9], [1100, 0.2]] },
  fist: { rise: 0.06, dur: 0.4, bands: [[90, 2], [280, 1.1], [700, 0.5]] },
};
const STYLES = {
  dagger: ['knife', 'cut'], stiletto: ['knife', 'stab'], skinner: ['knife', 'cut'],
  spear: ['spear', 'stab'], heron_spear: ['spear', 'stab'], boarspear: ['spear', 'stab'], pitchfork: ['spear', 'stab'],
  hatchet: ['sword', 'chop'], poleaxe: ['heavy', 'chop'], greatsword: ['heavy', 'chop'],
  warhammer: ['heavy', 'blunt'], gate_hammer: ['heavy', 'blunt'],
};
const styleOf = (weapon) => (weapon?.kind === 'melee' ? STYLES[weapon.id] ?? ['sword', 'cut'] : ['fist', 'blunt']);

function swing({ rise, dur, bands }, { stab, heavy }) {
  // 刺擊比較短、比較尖；重擊比較慢、比較低
  const time = (stab ? 0.85 : 1) * (heavy ? 1.2 : 1), pitch = (stab ? 1.2 : 1) * (heavy ? 0.82 : 1);
  return {
    lead: rise * time,
    layers: bands.map(([hz, vol]) => ({ from: hz * pitch * 0.6, to: hz * pitch * 1.25, rise: rise * time, dur: dur * time, vol: vol * (heavy ? 1.2 : 1), at: 0, q: 0.8, type: 'bandpass' })),
  };
}
const cache = new Map();
/** 揮砍聲：{ lead 要提早幾秒播, layers } */
export function swingSound(weapon, step) {
  const [kind] = styleOf(weapon), stab = !!step.width, heavy = !!step.heavy, key = `${kind}|${stab}|${heavy}`;
  if (!cache.has(key)) cache.set(key, swing(SWINGS[kind], { stab, heavy }));
  return cache.get(key);
}

/** 低沉的一擊：往下滑的低音，加上悶悶的噪音 */
const thump = (hz, dur, vol) => [
  { tone: hz * 1.7, to: hz * 0.7, wave: 'triangle', dur, vol: vol * 0.62, at: 0 },
  { from: hz * 9, to: hz * 2, dur: dur * 0.6, vol: vol * 1.7, at: 0, q: 0.7, type: 'lowpass' },
];
/** 細碎的爆點：濕濕的撕裂聲（高頻）或骨頭碎裂聲（中頻） */
const grit = (from, to, dur, vol, at = 0) => ({ grit: true, from, to, dur, vol, at, q: 0.6, type: 'bandpass' });
/** 全頻段的一下撞擊，蓋住金屬共鳴的音高 */
const crack = (hz, dur, vol) => ({ from: hz, to: hz * 0.5, dur, vol, at: 0, q: 0.3, type: 'bandpass' });
const clang = (low, decay, vol, hits = [[0, 0]], sing = 0) => ({ metal: low, decay, hits, sing, vol, at: 0 });

const FLESH = {
  cut: [...thump(78, 0.42, 0.5), grit(5200, 3400, 0.55, 1.9, 0.004)],
  stab: [...thump(95, 0.3, 0.42), grit(2600, 1500, 0.3, 1.9), grit(5600, 4200, 0.4, 1.2, 0.03)],
  chop: [...thump(64, 0.55, 0.68), crack(900, 0.07, 0.56), grit(4800, 2800, 0.6, 1.9, 0.004)],
  blunt: [...thump(56, 0.6, 0.8), crack(700, 0.09, 0.8), grit(1700, 800, 0.35, 1.5, 0.004)],
};
const ARMOR = {
  cut: [clang(560, 32, 0.5, [[0, 0], [17, -10]], 3300), crack(3600, 0.28, 0.8), ...thump(90, 0.28, 0.42)],
  stab: [clang(800, 26, 0.5, [[0, 0], [12, -8]], 3900), crack(4200, 0.22, 0.8), ...thump(100, 0.22, 0.36)],
  chop: [clang(400, 40, 0.55, [[0, 0], [21, -9]], 2700), crack(2800, 0.32, 0.88), ...thump(74, 0.38, 0.56)],
  blunt: [clang(290, 48, 0.55, [[0, 0], [26, -10]], 1900), crack(1800, 0.32, 0.96), ...thump(62, 0.5, 0.72)],
};
/** 打穿鎧甲：砍到肉的聲音外加一點金屬碰撞 */
const PIERCED = Object.fromEntries(Object.keys(FLESH).map((k) => [k, [...FLESH[k], { ...ARMOR[k][0], sing: 0, vol: 0.22 }]]));

/** 命中聲。blocked：被盔甲擋下，pierced：打穿了盔甲 */
export function hitLayers(weapon, step, { blocked, pierced }) {
  const kind = styleOf(weapon)[1], type = step.width && kind !== 'blunt' ? 'stab' : kind;
  return (blocked ? ARMOR : pierced ? PIERCED : FLESH)[type];
}

/** Boss 專用揮擊與盾牌等沒有指定武器的近戰聲 */
export const BOSS_SWING = swing(SWINGS.heavy, {}).layers.map((l) => ({ ...l, rise: 0.05, dur: 0.6 })); // 出手當下才播，漸強要短
export const HEAVY_HIT = FLESH.blunt;
export const SHIELD_BLOCK = [clang(380, 45, 0.6, [[0, 0], [19, -11]], 1500), crack(1300, 0.24, 0.72), ...thump(80, 0.32, 0.5)];
/** 刀返彈開子彈：清亮的「鏘」 */
export const PARRY_CLANG = [{ ...clang(2100, 16, 0.75, [[0, 0], [9, -8]], 4300), singVol: 3.2 }];
