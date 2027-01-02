/**
 * 艾爾的聲音，層的格式見 weaponSounds.js，由 core/audio.js 的 playLayers() 合成。
 * 魔力放出當成空氣被猛然推開：低沉的一下加上很快收掉的悶響，1kHz 附近要少才不會變成「咻咻」；高音只用金屬餘音，不用純音。
 *
 * AIR_CUES：招式 → [[動作的第幾秒, 聲音種類（enemyAudio.js）, 聲音], …]，依時間由小到大排。
 *   出招前的蓄力不出聲。沒有聲音層的種類用 enemyAudio.js 自己的。
 */
import { AIR_BLINK, AIR_CHAIN, AIR_DRINK, AIR_HITS, AIR_PALM, AIR_PIERCE, AIR_SLASH, AIR_SPENT } from './air.js';
import { DRINK_CUES } from './bodySounds.js';
import { BOSS_SWING, GROUND } from './meleeSounds.js';

const noise = (from, to, dur, vol, at = 0, type = 'lowpass') => ({ from, to, dur, vol, at, q: 0.6, type });
const low = (from, to, dur, vol, at = 0) => ({ tone: from, to, dur, vol, at, wave: 'triangle' });
/** 魔力的微光：只有金屬餘音，沒有敲擊的起頭 */
const shimmer = (hz, rise, vol, at = 0) => ({ metal: hz, decay: 10, hits: [[0, 0]], sing: hz, singVol: 4, rise, vol, at });

/** 腳下爆發：很短的一聲悶響，接著身體破空 */
const BURST = [low(150, 48, 0.24, 0.5), noise(560, 200, 0.26, 2.6), noise(6200, 3400, 0.15, 0.2, 0, 'bandpass')];
const LANDING = [noise(420, 200, 0.14, 2), low(95, 55, 0.1, 0.3)];
const CUT = [...BOSS_SWING, ...BURST.map((l) => ({ ...l, vol: l.vol * 0.7 }))];
const PALM = [low(110, 34, 0.5, 0.8), noise(2400, 110, 0.4, 1.6), noise(1900, 800, 0.09, 0.7, 0, 'bandpass')];
const PIERCE = [
  noise(3600, 1700, 0.12, 1.1, 0, 'bandpass'), low(120, 30, 0.75, 0.9), noise(4200, 130, 0.6, 1.3),
  noise(7000, 2600, 0.35, 0.28, 0, 'bandpass'), shimmer(1700, 0.02, 0.4),
];
const REFILL = [{ ...low(95, 240, 0.5, 0.25), rise: 0.22 }, { ...noise(260, 850, 0.55, 1.1), rise: 0.2 }, shimmer(2100, 0.2, 1)];
/** 空瓶掉在地上彈兩下 */
const BOTTLE = [{ metal: 3600, decay: 12, hits: [[0, 0], [95, -7], [158, -13]], sing: 5200, vol: 0.22, at: 0.32 }];

const [cork, ...gulps] = DRINK_CUES.map(([, layers]) => layers);
const cut = (hit) => [hit, 'airBurst', CUT];
const blink = [[0, 'airBlink', BURST], [AIR_BLINK.time, 'airStep', LANDING]];
const [first, second, third] = AIR_CHAIN.hits;
export const AIR_CUES = {
  blink, blinkF: blink,
  slash: [cut(AIR_SLASH.hit)],
  chain: [cut(first), cut(second), [third - AIR_HITS.cleave.rise, 'airBlink', BURST], [third - 0.05, 'swing'], [third, 'groundHit']],
  palm: [[AIR_PALM.hit, 'airBurst', PALM]],
  pierce: [[AIR_PIERCE.hit, 'airPierce', PIERCE]],
  drink: [
    [AIR_DRINK.sip - 0.13, 'airDrink', cork], ...gulps.map((layers, i) => [AIR_DRINK.sip + 0.06 + i * 0.15, 'airDrink', layers]),
    [AIR_DRINK.toss, 'airBurst', REFILL], [AIR_DRINK.toss + 0.02, 'airDrink', BOTTLE],
  ],
  spent: [[AIR_SPENT.down, 'airDrink', GROUND.blade]],
};
