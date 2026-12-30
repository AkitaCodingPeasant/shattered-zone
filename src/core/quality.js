/**
 * 畫質設定（暫停選單的「顯示」）。存在這台電腦，三個存檔共用。只影響畫面，不影響視野與敵人的顯示規則。
 *
 * QUALITIES 的欄位：
 *   scale    3D 畫面的解析度倍率，介面文字不受影響；省略＝自動，持續掉幀時由 main.js 逐步調低
 *   shadows  陰影每秒更新幾次，0＝不畫陰影
 */
const KEY = 'grayzone_quality';

export const QUALITIES = {
  auto: { name: '自動', shadows: 30 },
  high: { name: '高', scale: 1, shadows: 30 },
  medium: { name: '中', scale: 0.85, shadows: 15 },
  low: { name: '低', scale: 0.7, shadows: 0 },
  lowest: { name: '極低', scale: 0.5, shadows: 0 },
};

const saved = localStorage.getItem(KEY);
let current = Object.hasOwn(QUALITIES, saved ?? '') ? saved : 'auto';

export const qualityId = () => current;
export const quality = () => QUALITIES[current];

export function setQuality(id) {
  current = id;
  localStorage.setItem(KEY, id);
}
