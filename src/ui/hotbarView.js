import { ITEMS } from '../data/items.js';
import { HOT_FIRST } from '../core/hotbar.js';
import { iconHTML } from './itemCell.js';

/** 快捷欄 4～9（core/hotbar.js）：戰局畫面下方、背包與倉庫共用。count(id) 身上有幾個，沒有的變暗 */
export const hotbarHTML = (bar, count) => bar.map((id, i) => {
  const n = id ? count(id) : 0;
  return `<div class="hot ${id ? (n ? '' : 'out') : 'none'}"${id ? ` title="${ITEMS[id].name}"` : ''}><span class="key">${i + HOT_FIRST}</span>${id ? `${iconHTML({ id })}<em>${n}</em>` : ''}</div>`;
}).join('');
