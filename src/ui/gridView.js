import { ITEMS, itemValue, packOf } from '../data/items.js';
import { fmt } from '../core/util.js';
import { needsOf } from '../game/needs.js';
import { gearCompareHTML } from './compare.js';
import { itemCell, describeItem, iconHTML, rarityColor } from './itemCell.js';

/**
 * 格子欄位的 HTML（倉庫、口袋、背包、容器）。
 * 有隔間的背包（grid.opts.sections）：每個隔間加外框，隔間以外的格子留白、不能放。
 * 先鋪 w×h 個空格（拖放的目標，data-idx = 格子序號），物品再蓋在上面（data-idx = 左上角的格子序號）。
 * 算件數的容器（grid.opts.count）：每件一個大格子，不照物品大小。
 * opts：
 *   active      要加外框的物品（詳情視窗打開的；可以是物品或判斷函式）
 *   revealed    剛揭示的物品（播出現動畫）
 *   searching   正在搜索的物品（顯示進度條）；其他看不到的物品顯示「?」
 *   price       (物品) => 價格：格子上顯示價格而不是數量（商人貨架）
 *   swap        (物品) => 是不是以物易物：是的話價格改成交換圖示（商人貨架）
 *   offer       (物品) => { ok, tag, why }：不能買的變暗，tag 標在左上角（商人貨架，見 core/progress.js）
 *   lock        true：標出固定（it.lock）與鎖定（it.safe）的物品（倉庫）
 *   view        只看一部分物品（Grid.compact 的排法）：空格不是拖放目標，整塊的欄位名稱是 filter（放不進去），
 *               物品仍帶真正所在的 data-src 與格子序號（收在容器裡的是 in.…），所以照樣能拿走、看詳情
 *   needs       目前有用途的物品（game/needs.js 的 neededItems）：加藍框
 *   hot         true：標出快捷欄的數字鍵 it.hot（口袋、背包）
 */
export function gridHTML(grid, src, opts = {}) {
  const { view } = opts, { w } = grid, h = view?.h ?? grid.h;
  const isActive = typeof opts.active === 'function' ? opts.active : (it) => it === opts.active;
  const { sections } = grid.opts;
  const usable = (x, y) => !sections || sections.some(([sx, sy, sw, sh]) => x >= sx && x < sx + sw && y >= sy && y < sy + sh);
  let html = '';
  for (let i = 0; i < w * h; i++) {
    if (!usable(i % w, Math.floor(i / w))) { html += `<div class="void" style="grid-column:${(i % w) + 1};grid-row:${Math.floor(i / w) + 1}"></div>`; continue; }
    if (view) { html += `<div class="cell empty gbg" style="grid-column:${(i % w) + 1};grid-row:${Math.floor(i / w) + 1}"></div>`; continue; }
    const over = Math.floor(i / w) >= (grid.limit ?? Infinity) ? ' over' : ''; // 超出倉庫等級的列：只能拿走
    html += `<div class="cell empty gbg${over}" data-src="${src}" data-idx="${i}" style="grid-column:${(i % w) + 1};grid-row:${Math.floor(i / w) + 1}"></div>`;
  }
  for (const [x, y, sw, sh] of sections ?? []) html += `<div class="sect" style="grid-column:${x + 1}/span ${sw};grid-row:${y + 1}/span ${sh}"></div>`;
  for (const it of view ? view.spots.keys() : grid.items) {
    const [iw, ih] = grid.size(it), spot = view?.spots.get(it), { x, y } = spot ?? it;
    const idx = spot?.idx ?? it.y * w + it.x;
    const place = `grid-column:${x + 1}/span ${iw};grid-row:${y + 1}/span ${ih};`;
    if (grid.isHidden(it)) {
      html += it === opts.searching
        ? `<div class="cell searching gi" data-src="${src}" data-idx="${idx}" style="${place}"><div class="nm">搜索中…</div><div class="search-bar"><i></i></div></div>`
        : `<div class="cell unknown gi" data-src="${src}" data-idx="${idx}" style="${place}"><span>?</span></div>`;
      continue;
    }
    const offer = opts.offer?.(it);
    const cls = [isActive(it) ? 'active' : '', opts.lock && (it.safe ? 'pinned safe' : it.lock ? 'pinned' : ''), it === opts.revealed ? 'revealed' : '', offer && !offer.ok ? 'locked' : '', needsOf(opts.needs, it) ? 'wanted' : ''].join(' ');
    html += itemCell(it, spot?.src ?? src, idx, { grid: { x, y, w: iw, h: ih }, cls, price: opts.price ? opts.price(it) : undefined, swap: opts.swap?.(it), tag: offer?.tag, note: spot?.holder ? `在${ITEMS[spot.holder.id].name}裡` : offer?.why, hot: opts.hot && it.hot });
  }
  return `<div class="igrid${grid.opts.count ? ' count' : ''}" data-src="${view ? 'filter' : src}" data-w="${w}" data-h="${h}" style="--w:${w};--h:${h}">${html}</div>`;
}

/**
 * 非武器物品的詳情面板（武器用 modPanel）。
 * where：所在位置；buttons：[{ act, label, cls? }]；inner：額外的 HTML（例如背包內容）；
 * needs：目前有用途的物品（game/needs.js 的 neededItems），列出這件用在哪裡；vs：對比（compare.js 的 compareOf）；flip：標題列多一個切換回格子的按鈕（容器）
 */
export function detailHTML(item, { where, buttons, inner = '', flip = false, vs = null, needs = null }) {
  const { d, lines, kind, relic } = describeItem(item);
  const need = needsOf(needs, item);
  return `
    <div class="mp-head">
      <b class="${d.boss ? 'relic' : ''}"${rarityColor(d) ? ` style="color:${rarityColor(d)}"` : ''}>${d.name}</b><span class="dim">${kind}・${where}</span>
      ${flip ? flipButton('格子') : ''}<button class="mp-x" data-act="close">✕</button>
    </div>
    ${iconHTML(item, { cls: 'dt-icon' })}
    ${relic ? `<div class="dt-relic">★ ${relic}</div>` : ''}
    <div class="dt-lines">${lines.map((l) => `<div>${l}</div>`).join('')}</div>
    ${need ? `<div class="dt-needs"><h4>需要用到<span>倉庫有 ${need.stored}</span></h4>${need.uses.map((u) => `<div><span>${u.text}</span><b>×${u.n}</b></div>`).join('')}</div>` : ''}
    ${gearCompareHTML(item, vs)}
    <div class="dt-value">價值 <b>$${fmt(itemValue(item))}</b>${item.qty > 1 ? `（×${item.qty}）` : ''}</div>
    ${inner}
    <div class="mp-btns">${buttons.map((b) => `<button data-act="${b.act}" class="${b.cls || ''}">${b.label}</button>`).join('')}</div>`;
}

const flipButton = (label) => `<button class="mp-flip" data-act="flip">${label}</button>`;

/** 打開的容器：只有標題列和格子，標題列的按鈕整理內容物、切換到詳情頁 */
export function boxHTML(item, grid, src, opts) {
  return `
    <div class="mp-head">
      <b style="color:${rarityColor(ITEMS[item.id])}">${ITEMS[item.id].name}</b>
      <button class="mp-flip" data-act="tidy">整理</button>${flipButton('詳情')}<button class="mp-x" data-act="close">✕</button>
    </div>
    ${gridHTML(grid, src, opts)}`;
}

/** 背包、容器詳情裡的內容格子 */
export function packInnerHTML(item, grid, src, opts) {
  return `<h4>內容物</h4>${gridHTML(grid, src, opts)}`;
}

/** 還沒買下的背包：只給看大小與隔間，格子不接受點擊和拖放 */
export function packPreviewHTML(grid) {
  return `<div class="grid-preview">${gridHTML(grid, 'preview')}</div>`;
}

export const isPack = (it) => !!(it && packOf(it));
export const catOf = (it) => ITEMS[it.id].cat;
