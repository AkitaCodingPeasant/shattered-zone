import { TROOP_COLORS } from '../game/troopBadge.js';

/**
 * 隨機事件橫幅的徽記，單位是 48×48。
 * 有陣營的事件用陣營旗：顏色與圖案和隊長背後那面（game/troopBadge.js）一樣，看到旗就對得上人。沒有陣營的事件用 SIGN。
 */
const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const LEAF = 'M0 1C-6-4-5-13 0-19 5-13 6-4 0 1z';
const CREST = {
  witch: '<path d="M0-14 3-3 14 0 3 3 0 14-3 3-14 0-3-3z"/>',
  tribe: `<g transform="translate(0 7)"><path d="${LEAF}"/><path d="${LEAF}" transform="rotate(52)"/><path d="${LEAF}" transform="rotate(-52)"/></g>`,
  raider: '<path d="M-10-10 10 10M10-10-10 10" fill="none" stroke="currentColor" stroke-width="5"/>',
  merchant: '<circle r="10.500" fill="none" stroke="currentColor" stroke-width="3"/><path d="M0-6 6 0 0 6-6 0z"/>',
  regular: '<path d="M-11-4 0-11 11-4M-11 4 0-3 11 4M-11 12 0 5 11 12" fill="none" stroke="currentColor" stroke-width="4"/>',
};
/** 燕尾旗，掛在橫桿上 */
function flag(faction) {
  const { flag: cloth, mark } = TROOP_COLORS[faction];
  return `<path d="M5 4h38v43l-19-7-19 7z" style="fill:${hex(cloth)}"/><path d="M2 1h44v4H2z"/><g transform="translate(24 22)" style="fill:${hex(mark)};color:${hex(mark)}">${CREST[faction]}</g>`;
}

const ARCH = '<path d="M4 46V22C4 10 13 2 24 2s20 8 20 20v24h-7V22c0-8-6-13-13-13s-13 5-13 13v24z"/>';
const SIGN = {
  // 落下的鐵閘
  exitShut: `${ARCH}<path d="M17 11v33M24 9v36M31 11v33M11 21h26M11 32h26" fill="none" stroke="currentColor" stroke-width="3"/>`,
  // 開著的門與往外的箭頭
  exitOpen: `${ARCH}<path d="M24 16l8 10h-5v18h-6V26h-5z"/>`,
  // 有角的頭盔
  bossPass: '<path d="M12 19C5 18 1 12 2 3c3 6 7 8 13 8zM36 19c7-1 11-7 10-16-3 6-7 8-13 8z"/><path fill-rule="evenodd" d="M24 5c9 0 14 6 14 15v14l-9 11h-3V28h-4v17h-3l-9-11V20C10 11 15 5 24 5zM14 21v5l8 1v-4zM34 21v5l-8 1v-4z"/>',
  // 展翅的渡鴉
  raven: '<path d="M24 8c3 0 5 2 5 5l4 2-4 1c0 2 0 3 1 4 5-6 10-9 17-10-1 4-3 6-5 7l2 1c-2 3-4 4-6 5l1 2c-3 3-6 4-9 4l5 13-7-4-4 5-4-5-7 4 5-13c-3 0-6-1-9-4l1-2c-2-1-4-2-6-5l2-1c-2-1-4-3-5-7 7 1 12 4 17 10 1-1 1-2 1-4 0-5 2-8 5-8z"/>',
  // 小帆船
  tempExit: '<path d="M25 2v28h17C41 18 35 8 25 2zM21 9C14 14 9 22 7 30h14zM2 34h44c-2 7-7 11-13 11H15C9 45 4 41 2 34z"/>',
  // 白羽毛
  whiteRaven: '<path d="M40 3C24 5 12 16 11 32l3.500-3-1.500 6 5-3.500-1 4.500C30 34 40 22 40 3z"/><path d="M36 9C26 18 16 30 7 46" fill="none" stroke="#0a0a0c" stroke-width="1.800"/><path d="M14.500 33.500L7 46" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>',
};

/** 徽記的 SVG 與寬高比。who 是發起的陣營（兩個就並排兩面旗），沒有就用 sign */
export function eventMark(sign, who = []) {
  const list = who.length ? who.map(flag) : [SIGN[sign]], w = list.length * 54 - 6;
  return { ratio: w / 48, svg: `<svg viewBox="0 0 ${w} 48">${list.map((s, i) => `<g transform="translate(${i * 54} 0)">${s}</g>`).join('')}</svg>` };
}
