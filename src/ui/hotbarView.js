import { ITEMS } from '../data/items.js';
import { kitTotal } from '../data/medkits.js';
import { HOT_FIRST } from '../core/hotbar.js';
import { iconHTML } from './itemCell.js';

/** 快捷欄 4～9（core/hotbar.js）：戰局畫面下方、背包與倉庫共用。items 是身上的東西；數字是那種醫療包總共剩多少耐久，沒有的變暗 */
export const hotbarHTML = (bar, items) => bar.map((id, i) => {
  const n = id ? Math.ceil(kitTotal(items, id)) : 0;
  return `<div class="hot ${id ? (n ? '' : 'out') : 'none'}"${id ? ` title="${ITEMS[id].name}"` : ''}><span class="key">${i + HOT_FIRST}</span>${id ? `${iconHTML({ id })}<em>${n}</em>` : ''}</div>`;
}).join('');
