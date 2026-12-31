/** Boss 挑戰的最快擊敗時間（秒）。不屬於任何存檔，存在這台電腦的瀏覽器裡：{ Boss 代號: 秒 } */
const KEY = 'grayzone_boss_records';

export function bossRecords() {
  try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; }
}

/** 記下一次擊敗，回傳 { best 最快時間, fresh 是不是新紀錄 } */
export function recordBoss(id, time) {
  const all = bossRecords(), fresh = !(all[id] <= time);
  if (fresh) localStorage.setItem(KEY, JSON.stringify({ ...all, [id]: time }));
  return { best: fresh ? time : all[id], fresh };
}

export const recordText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
