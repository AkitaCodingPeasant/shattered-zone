/**
 * 玩家的偏好設定（暫停選單的「聲音與滑鼠」）。存在這台電腦，三個存檔共用。
 *   volume       整體音量 0～1
 *   ambience     環境音 0～1，再乘上整體音量
 *   sensitivity  滑鼠靈敏度倍率，瞄準與戰局中的游標都適用
 */
const KEY = 'grayzone_settings';
export const SETTINGS = {
  volume: { name: '音量', min: 0, max: 1, step: 0.05, value: 1 },
  ambience: { name: '環境音', min: 0, max: 1, step: 0.05, value: 1 },
  sensitivity: { name: '滑鼠靈敏度', min: 0.3, max: 2.5, step: 0.05, value: 1 },
};

let saved = {};
try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* 讀不出來就用預設 */ }
export const settings = Object.fromEntries(Object.entries(SETTINGS).map(([id, { min, max, value }]) =>
  [id, Number.isFinite(saved[id]) ? Math.max(min, Math.min(max, saved[id])) : value]));

const listeners = [];
export const onSetting = (fn) => listeners.push(fn);

export function setSetting(id, value) {
  settings[id] = value;
  localStorage.setItem(KEY, JSON.stringify(settings));
  for (const fn of listeners) fn(id, value);
}
