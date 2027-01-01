import { ITEMS, usesLeft } from '../data/items.js';
import { HOT_COUNT, HOT_FIRST } from '../core/hotbar.js';
import { iconHTML } from './itemCell.js';

/** 戰局畫面下方的快捷欄 4～9（core/hotbar.js）：每格是登記的那一件，醫療包加上剩餘的耐久。背包與倉庫只在物品右上角標數字（itemCell） */
export const hotbarHTML = (items) => Array.from({ length: HOT_COUNT }, (_, i) => {
  const key = i + HOT_FIRST, it = items.find((o) => o.hot === key);
  return `<div class="hot ${it ? '' : 'none'}"${it ? ` title="${ITEMS[it.id].name}"` : ''}><span class="key">${key}</span>${it ? `${iconHTML(it)}${ITEMS[it.id].kit ? `<div class="durbar"><i style="width:${Math.round(usesLeft(it) * 100)}%"></i></div>` : ''}` : ''}</div>`;
}).join('');
