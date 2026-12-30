/**
 * 戰局的環境音：風、溪河、海浪、火堆、夜裡的蟲鳴。全部合成，頻譜與起伏照真實錄音量測。
 * 波形由 core/ambientBeds.js 產生，依玩家周圍決定音量的是 game/ambience.js。
 *
 * BEDS 每種聲音的循環素材：
 *   rate     取樣率，低沉的聲音用低的就夠
 *   seconds  循環長度
 *   bands    噪音的頻譜 [中心頻率, 相對音量 dB]，一個八度一段
 *   swell    { depth 大小聲差幾 dB, cycles 一個循環裡起伏幾次（好幾個疊在一起才不規則） }
 *   pops     木柴爆裂聲 { rate 每秒幾下, vol 相對於噪音多大聲 }
 *   chirps   蟲鳴：每隻 { hz 音高, every 幾秒叫一聲, pulses 一聲有幾下, vol }
 *   level    整段的音量（均方根）。環境音要比腳步聲小，不能蓋掉敵人的聲音
 * AMBIENCE：
 *   every    幾秒重新看一次周圍；fade 音量變化的時間常數（秒）
 *   indoor   在室內時，外面的聲音剩多少
 *   wind     風在開闊處的基本音量，每高一層再加 perLevel，最多到 max
 *   water    多近聽得到水聲（公尺）；wide 附近的水佔這個比例以上就算海或大河，用海浪聲
 *   fire     多近聽得到火聲（公尺）；kinds 會發出聲音的火（地圖道具）
 *   crickets 夜裡腳邊草地與泥土越多越大聲；range 看多遠
 *   pan      聲音偏左右的上限，太強會不舒服
 */
export const BEDS = {
  wind: { rate: 16000, seconds: 18, level: 0.034, swell: { depth: 13, cycles: [2, 3, 4, 7] },
    bands: [[62, -24], [125, -20], [250, -10], [500, -3], [1000, -7], [2000, -24], [4000, -38]] },
  stream: { rate: 32000, seconds: 10, level: 0.04, swell: { depth: 4, cycles: [5, 9, 13] },
    bands: [[62, -22], [125, -20], [250, -18], [500, -11], [1000, -4], [2000, -8], [4000, -9], [8000, -14]] },
  waves: { rate: 24000, seconds: 21, level: 0.044, swell: { depth: 13, cycles: [2, 3, 5] },
    bands: [[62, -12], [125, -8], [250, -6], [500, -6], [1000, -8], [2000, -13], [4000, -20], [8000, -30]] },
  fire: { rate: 44100, seconds: 9, level: 0.034, swell: { depth: 6, cycles: [2, 3, 5] }, pops: { rate: 9, vol: 1 },
    bands: [[62, -26], [125, -24], [250, -24], [500, -23], [1000, -23], [2000, -24], [4000, -24], [8000, -25]] },
  crickets: { rate: 24000, seconds: 12, level: 0.011,
    chirps: [{ hz: 4820, every: 0.52, pulses: 3, vol: 1 }, { hz: 4450, every: 0.71, pulses: 4, vol: 0.45 }, { hz: 4180, every: 0.6, pulses: 3, vol: 0.3 }] },
};
export const AMBIENCE = {
  every: 0.3, fade: 0.7, indoor: 0.3, pan: 0.35,
  wind: { base: 0.45, perLevel: 0.05, max: 1 },
  water: { range: 18, wide: 0.3 },
  fire: { range: 9, kinds: ['fire', 'campfire', 'furnace', 'stove'] },
  crickets: { range: 5 },
};
