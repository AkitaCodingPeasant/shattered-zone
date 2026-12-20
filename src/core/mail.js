import { itemSize } from '../data/items.js';
import { Grid, packItems } from './grid.js';

/**
 * 信箱：存在 save.mail（新的在前）。只有商人或系統能寄進來，玩家只能把附件拿走，不能放進去。
 * 一封信：{ id, from 寄件人（商人 id 或 'system'）, title, text, items 附件（帶 x、y 的格子物品）, read 已讀 }
 * 附件在寄出時自動排進 MAIL_W 寬的格子，高度跟著內容。
 */
export const MAIL_W = 6;

/** 一封信的附件格子（直接包住 mail.items） */
export function mailGrid(mail) {
  const bottom = mail.items.reduce((m, it) => Math.max(m, it.y + itemSize(it)[1]), 0);
  return new Grid(MAIL_W, Math.max(1, bottom), mail.items);
}

/** 寄一封信；items 是物品實例（沒有位置，會自動排好） */
export function sendMail(save, { from = 'system', title, text = '', items = [] }) {
  save.mail ||= [];
  save.mailSeq = (save.mailSeq || 0) + 1;
  const mail = { id: save.mailSeq, from, title, text, items: [], read: false };
  const g = new Grid(MAIL_W, 999, mail.items);
  packItems(g, items);
  save.mail.unshift(mail);
  return mail;
}

/** 還沒讀的信件數 */
export const unreadMail = (save) => (save.mail || []).filter((m) => !m.read).length;
