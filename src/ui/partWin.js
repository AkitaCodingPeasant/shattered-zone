import { ITEMS, effectiveDef, fixedEngraveOf, weaponSlots } from '../data/items.js';
import { AMMO_SLOT, loadedAmmo } from '../core/loadedAmmo.js';
import { FIXED } from '../core/slots.js';
import { detailHTML } from './gridView.js';
import { iconHTML } from './itemCell.js';

/**
 * 裝在武器上的配件、刻印、彈藥的檢視視窗：在改裝面板的配件槽上連點兩下打開（floatWin.js 的 openPart）。
 * win.host 是裝著它的武器，win.item 是那件配件；武器內建的刻印不是物品，用 { fixedEngrave } 代替；
 * 彈匣裡的彈藥也不是物品，用 { id, qty, loaded: true } 代替，內容每次重畫時跟著武器更新。
 */
const fixedParts = new WeakMap(), ammoParts = new WeakMap(); // 武器 → 它的內建刻印、彈藥，每次都給同一個，視窗才認得

/** 武器 host 上第 at 個位置的配件（at 是槽位序號、FIXED 或 AMMO_SLOT） */
export function partAt(host, at) {
  if (at === AMMO_SLOT) {
    if (!ammoParts.has(host)) ammoParts.set(host, { loaded: true });
    return refreshAmmo(ammoParts.get(host), host);
  }
  if (at !== FIXED) return host.mods?.[weaponSlots(host.id)[at]] ?? null;
  if (!fixedParts.has(host)) fixedParts.set(host, { fixedEngrave: ITEMS[host.id].fixedEngrave });
  return fixedParts.get(host);
}

function refreshAmmo(part, host) {
  const { id, qty } = loadedAmmo(host);
  return Object.assign(part, { id, qty: qty || 1 }); // 弓不算數量，當成一支
}

const n1 = (v) => (Math.round(v * 10) / 10).toString();

/** 內建刻印：效果；武器自己的招式（strike）附上套用配件後的數值 */
function fixedHTML(host) {
  const eng = fixedEngraveOf(host.id), s = eng.strike && effectiveDef(host).cast;
  const stats = [['魔力', eng.mana], ...(s ? [
    ['傷害', Math.round(s.damage)], ['擊退', `${n1(s.knock)}m`], ['前搖', `${s.windup.toFixed(2)}s`],
    ['收招', `${s.recover.toFixed(2)}s${s.missRecover ? `（刺空 ${s.missRecover.toFixed(2)}s）` : ''}`],
  ] : [])];
  return `
    <div class="mp-head">
      <b>${eng.name}</b><span class="dim">刻印・${ITEMS[host.id].name}內建，不能拆換</span>
      <button class="mp-x" data-act="close">✕</button>
    </div>
    ${iconHTML({ fixedEngrave: ITEMS[host.id].fixedEngrave }, { cls: 'dt-icon' })}
    <div class="dt-lines"><div>${eng.desc}</div></div>
    <div class="mp-stats">${stats.map(([k, v]) => `<div class="st"><span>${k}</span><b>${v}</b></div>`).join('')}</div>
    <div class="mp-btns"><button data-act="close">關閉</button></div>`;
}

/** 配件視窗的內容。detach：拆下按鈕的文字，不能拆就不填 */
export function partHTML({ item, host }, detach = null) {
  if (item.fixedEngrave) return fixedHTML(host);
  if (item.loaded) {
    refreshAmmo(item, host);
    detach &&= loadedAmmo(host).cap ? '退出彈藥' : null; // 弓沒有彈匣，沒有東西可退
  }
  return detailHTML(item, { where: `裝在${ITEMS[host.id].name}上`, buttons: [...(detach ? [{ act: 'detach', label: detach }] : []), { act: 'close', label: '關閉' }] });
}
