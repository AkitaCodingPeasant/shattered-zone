/**
 * 醫療包：有耐久，補多少血就扣多少，用完消失，不能修理。由 items.js 併進 ITEMS，使用的過程在 game/kitUse.js。
 *   kit.dur   耐久（全新時能補多少血）
 *   kit.open  打開要幾秒，這段時間還沒開始回血
 *   kit.rate  打開後每秒回多少血
 * 剩餘耐久存在物品實例的 left，全新的沒有這個欄位（合併補滿的有，仍算用過）。
 */
export const MEDKITS = {
  kit_basic:   { name: '簡易布包', value: 200, rarity: 1, size: [1, 1], kit: { dur: 50, open: 1, rate: 25 }, desc: '粗布裹著一捲繃帶和一小罐藥膏。' },
  kit_leather: { name: '皮革藥包', value: 1200, rarity: 2, size: [2, 1], kit: { dur: 450, open: 2.5, rate: 15 }, desc: '傭兵出遠門常帶的藥包，便宜又耐用。' },
  kit_fine:    { name: '精製藥包', value: 900, rarity: 3, size: [1, 1], kit: { dur: 200, open: 2, rate: 15 }, desc: '塞得下口袋的小皮盒，每一格都裝滿了。' },
  kit_roll:    { name: '戰地捲包', value: 3000, rarity: 3, size: [3, 1], kit: { dur: 500, open: 1.2, rate: 25 }, desc: '軍醫用的長捲包，一扯就開，伸手就拿得到。' },
  kit_chest:   { name: '軍醫藥箱', value: 4000, rarity: 4, size: [2, 2], kit: { dur: 1200, open: 3.5, rate: 15 }, desc: '釘了鐵角的藥箱，夠一整個小隊用上一天。' },
};

/** 止一次血扣的耐久 */
export const BLEED_COST = 5;
/** 撿到的醫療包都是用過的：剩下幾成（隨機） */
const FOUND_LEFT = [0.3, 1];

/** 剩下多少耐久 */
export const kitLeft = (it) => it.left ?? MEDKITS[it.id].kit.dur;
/** 用過的（不能拿去交付任務），兩包合併補滿的也算 */
export const kitOpened = (it) => !!MEDKITS[it.id] && it.left != null;

const kitFull = (it) => kitLeft(it) >= MEDKITS[it.id].kit.dur;
/** a 的耐久能不能倒進 b：同一種、兩包都不是滿的 */
export const kitsMerge = (a, b) => !!MEDKITS[a.id] && a.id === b.id && !kitFull(a) && !kitFull(b);
/** 把 a 的耐久倒進 b，補到滿為止。a 用光了回傳 true，由呼叫的人拿掉；登記的數字鍵在 b 沒有登記時移過去 */
export function mergeKits(a, b) {
  const all = kitLeft(a) + kitLeft(b), dur = MEDKITS[b.id].kit.dur;
  b.left = Math.min(all, dur);
  a.left = all - b.left;
  if (a.left > 0.01) return false;
  if (a.hot) b.hot ??= a.hot;
  return true;
}

/** 掉落的醫療包變成用過的，直接改傳入的物品；其他物品不動 */
export function wearFoundKit(it) {
  if (!MEDKITS[it.id]) return it;
  const [a, b] = FOUND_LEFT;
  it.left = Math.ceil(MEDKITS[it.id].kit.dur * (a + Math.random() * (b - a)));
  return it;
}

/** items 裡 id 這種醫療包總共剩多少耐久（還沒搜到的不算） */
export const kitTotal = (items, id) => items.reduce((sum, it) => sum + (it.id === id && !it.hidden ? kitLeft(it) : 0), 0);

/**
 * 從 items 挑一包來用：補滿 missing 血最快的那包；都補不滿就用剩最多的。一樣快的先用剩比較少的。沒有就是 null
 */
export function pickKit(items, missing) {
  const time = (it) => MEDKITS[it.id].kit.open + missing / MEDKITS[it.id].kit.rate;
  const kits = items.filter((it) => MEDKITS[it.id] && !it.hidden), enough = kits.filter((it) => kitLeft(it) >= missing);
  return enough.sort((a, b) => time(a) - time(b) || kitLeft(a) - kitLeft(b))[0] ?? kits.sort((a, b) => kitLeft(b) - kitLeft(a))[0] ?? null;
}

// ---------- 已刪除的繃帶與治療藥劑 ----------
export const OLD_MEDS = ['bandage', 'medkit'];
/** 舊存檔的補償 [[醫療包 id, 件數]]：2 捲繃帶換 1 個簡易布包；3 瓶藥劑換 1 個精製藥包，零頭每瓶換 3 個布包 */
export const oldMedsWorth = ({ bandage, medkit }) => [
  ['kit_fine', Math.floor(medkit / 3)], ['kit_basic', Math.ceil(bandage / 2) + (medkit % 3) * 3],
].filter(([, n]) => n > 0);
export const OLD_MEDS_LETTER = {
  title: '醫療用品更換',
  text: '繃帶與治療藥劑已經停用，改成可以重複使用的醫療包：補多少血就扣多少耐久，用完為止。\n你原本的 {清單} 已經收回，換成等值的醫療包放在附件裡。',
};
