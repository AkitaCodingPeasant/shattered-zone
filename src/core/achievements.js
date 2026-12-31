import { ACHIEVEMENTS, tiersOf } from '../data/achievements.js';
import { QUESTS } from '../data/quests.js';

/**
 * 成就的存檔：save.achievements = { counts 累積數字 { 項目: 數字 }, levels 已達成的等級 { 成就 id: 1～3 } }。
 * levels 只升不降，之後加了新任務或調整門檻也不會收回。
 * 總成就（主選單）另外記在這台電腦的瀏覽器裡，取所有存檔的最高等級，刪掉存檔也保留。
 */
const KEY = 'grayzone_achievements';

export const freshAchievements = () => ({ counts: {}, levels: {} });

const questsDone = (save, side) => QUESTS.filter((q) => !!q.side === side).every((q) => save.quests?.[q.id]?.state === 'done');

/** 不必累積、直接看存檔現況的項目 */
const FROM_SAVE = {
  map_harbor: (save) => +save.progress.maps.includes('harbor'),
  map_windpass: (save) => +save.progress.maps.includes('windpass'),
  quests_main: (save) => +questsDone(save, false),
  quests_side: (save) => +questsDone(save, true),
};

export const countOf = (save, a) => {
  const stat = a.stat ?? a.id;
  return FROM_SAVE[stat]?.(save) ?? save.achievements.counts[stat] ?? 0;
};

const numbers = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => Number.isFinite(v) && v > 0));
const cleanLevels = (o) => {
  const n = numbers(o);
  return Object.fromEntries(ACHIEVEMENTS.filter((a) => n[a.id]).map((a) => [a.id, Math.min(tiersOf(a).length, Math.floor(n[a.id]))]));
};

/** 讀存檔時呼叫：沒有成就的舊存檔用原本的統計補上，補發的不跳通知 */
export function loadAchievements(save) {
  const { extracted, kills, deaths, earned } = save.stats ?? {};
  const old = save.achievements;
  save.achievements = { counts: numbers(old ? old.counts : { extract: extracted, kills, deaths, earned }), levels: cleanLevels(old?.levels) };
  syncAchievements(save);
}

/** 依目前的數字更新等級，回傳這次新達成的 [{ a 成就, level }] */
export function syncAchievements(save) {
  const { levels } = save.achievements, gained = [];
  for (const a of ACHIEVEMENTS) {
    const n = countOf(save, a), level = tiersOf(a).filter((need) => n >= need).length;
    if (level > (levels[a.id] ?? 0)) { levels[a.id] = level; gained.push({ a, level }); }
  }
  return gained;
}

export function addCounts(save, delta) {
  const { counts } = save.achievements;
  for (const [key, n] of Object.entries(delta ?? {})) counts[key] = (counts[key] ?? 0) + n;
}

/** 總成就 { 成就 id: 等級 } */
export function totalLevels() {
  try { return cleanLevels(JSON.parse(localStorage.getItem(KEY))); } catch { return {}; }
}

/** 把一個存檔拿過的成就併進總成就 */
export function recordLevels(save) {
  const total = totalLevels();
  let changed = false;
  for (const [id, level] of Object.entries(save.achievements.levels)) if (level > (total[id] ?? 0)) { total[id] = level; changed = true; }
  if (changed) try { localStorage.setItem(KEY, JSON.stringify(total)); } catch { /* 空間不夠：下次開主選單再補 */ }
}

let listener = null;
/** 有新成就時通知介面：fn([{ a, level }]) */
export const onAchieved = (fn) => { listener = fn; };

/** 寫存檔前呼叫（core/save.js 的 writeSave）：更新等級、併進總成就，有新的就通知 */
export function settleAchievements(save) {
  const gained = syncAchievements(save);
  if (!gained.length) return;
  recordLevels(save);
  listener?.(gained);
}
