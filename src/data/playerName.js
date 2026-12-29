/**
 * 玩家的名字（save.name）與商人怎麼稱呼他。名字在序章登記，之後可以在藏身處的鏡子改，存檔清單也用它當標題。
 * 台詞裡寫 {名字} 會換成名字，寫 {稱呼} 會依那位商人的信任等級換成 CALLS 的叫法（core/progress.js 的 speech）。
 */
export const DEFAULT_NAME = '傑森';
export const SUN_NAME = '埃喀齊塔'; // 取這個名字會收到聖劍．豔陽（core/devGift.js）
export const NAME_MAX = 8; // 最多幾個字
const CALLS = { 1: '新來的', 2: '那個傭兵' }; // 信任等級 → 叫法，更高的等級直接叫名字

/** 整理玩家輸入的名字：拿掉會弄壞介面的符號與多餘空白，太長截斷，空的用 fallback */
export const cleanName = (text, fallback = DEFAULT_NAME) => [...String(text ?? '').replace(/[<>&"'`{}]/g, '').replace(/\s+/g, ' ').trim()].slice(0, NAME_MAX).join('').trim() || fallback;

/** 商人在這個信任等級怎麼叫他 */
export const callName = (name, level) => CALLS[level] ?? name;
