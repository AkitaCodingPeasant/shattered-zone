import { ITEMS, packCells, packOf, slotsFor } from '../data/items.js';
import { armorIndex, durOf, isBroken } from '../data/armor.js';

/**
 * 詳情視窗的對比：檢視沒有裝備著的武器、盔甲、背包時（口袋、背包裡的也算），和裝備中同類的那件比。
 * 每一列是「身上的 → 這件」，這件比較好標綠、比較差標紅。武器的數值列在 modPanel.js 的 statsHTML。
 */
/** 裝備中的欄位（src 開頭），裡面的東西不用比 */
const WORN = new Set(['weapon', 'armor', 'packslot']);

const melee = (id) => ITEMS[id].weapon.kind === 'melee';

/**
 * 身上能拿來比的 [{ item, held }]，最適合的排第一。gear：{ weapons, cur 拿在手上的欄位, armor, backpack }
 * 武器：同一欄位的優先，再來是拿在手上的；近戰和遠程不互比
 */
export function compareList(item, { weapons, cur = -1, armor, backpack }) {
  const d = ITEMS[item.id];
  if (d.weapon) {
    const fits = slotsFor(item.id);
    return weapons.map((w, i) => ({ item: w, held: i === cur, rank: (fits.includes(i) ? 2 : 0) + (i === cur ? 1 : 0) }))
      .filter((x) => x.item && x.item !== item && melee(x.item.id) === melee(item.id)).sort((a, b) => b.rank - a.rank);
  }
  const worn = d.armor ? armor[armorIndex(item.id)] : packOf(item) ? backpack : null;
  return worn && worn !== item ? [{ item: worn, held: false }] : [];
}

/** 這個視窗要比的 { list, sel 選中的物品 }；win.vs 是玩家點選的那件，不在身上了就回到預設 */
export function compareOf(win, base, gear) {
  const list = WORN.has(base) ? [] : compareList(win.item, gear);
  win.vsList = list;
  win.vsItem = (list.find((x) => x.item === win.vs) ?? list[0])?.item ?? null;
  return win.vsItem && { list, sel: win.vsItem };
}

/** 標出正在和哪件比；有好幾件可以比時點一下切換（floatWin.js） */
export function compareHead(vs) {
  if (!vs) return '';
  const name = ({ item, held }) => `${held ? '手上' : '身上'}・${ITEMS[item.id].name}`;
  return `<div class="mp-vs"><span>對比</span>${vs.list.length === 1 ? `<b>${name(vs.list[0])}</b>`
    : vs.list.map((x, i) => `<button data-vs="${i}" class="${x.item === vs.sel ? 'on' : ''}">${name(x)}</button>`).join('')}</div>`;
}

/** 「from → to」右邊那個數字的寫法：左邊已經寫了「每發」就不再重複 */
export const afterText = (from, to) => (from.startsWith('每發 ') ? to.replace('每發 ', '') : to);

/** 數值列的 class。副攻擊的內容較長，獨佔一整列 */
export const rowClass = (name) => (name === '副攻擊（Q）' ? 'st wide' : 'st');

/** 一列數值；good：1 越大越好、-1 越小越好、0 中性。a、b 是比較用的數字，from、to 是顯示的文字 */
export function compareRow(name, a, b, from, to, good) {
  const same = Math.abs(b - a) < 1e-6, st = rowClass(name);
  if (same && from === to) return `<div class="${st}"><span>${name}</span><b>${to}</b></div>`;
  return `<div class="${st}"><span>${name}</span><b class="was">${from}</b><i>→</i><b class="${same || !good ? 'mid' : (b > a) === (good > 0) ? 'up' : 'down'}">${afterText(from, to)}</b></div>`;
}

const times = (v) => `×${+v.toFixed(2)}`;
const level = (it, k) => (isBroken(it) ? 0 : ITEMS[it.id].armor[k]);
/** [名稱, 取值, 格式, good, 沒有這項效果時的值（兩件都沒有就不列；不填＝一定列出）] */
const ARMOR_ROWS = [
  ['抗射', (it) => level(it, 'ranged'), String, 1],
  ['抗近戰', (it) => (ITEMS[it.id].armor.slot === 'body' ? level(it, 'melee') : 0), String, 1, 0],
  ['抗魔', (it) => Math.round(ITEMS[it.id].armor.magic * 100), (v) => `${v}%`, 1],
  ['耐久', (it) => Math.ceil(durOf(it)), String, 1],
  ...[['移速', 'move', 1], ['技能冷卻', 'skillCd', -1], ['擊退、踉蹌', 'poise', -1], ['換彈時間', 'reload', -1], ['裝填時受傷', 'reloadGuard', -1], ['射擊擴散', 'bloom', -1], ['奔跑體力', 'stamina', 1]]
    .map(([name, k, good]) => [name, (it) => ITEMS[it.id].armor[k] ?? 1, times, good, 1]),
  ['視野', (it) => ITEMS[it.id].armor.view ?? 0, (v) => `${v > 0 ? '+' : ''}${v}m`, 1, 0],
  ['殘影', (it) => ITEMS[it.id].armor.afterimage ?? 0, (v) => (v ? `${v}s` : '—'), 1, 0],
  ['瞄準不減速', (it) => +!!ITEMS[it.id].armor.steady, (v) => (v ? '有' : '—'), 1, 0],
];
const PACK_ROWS = [['容量', packCells, (v) => `${v} 格`, 1]];

/** 盔甲、背包的對比表 */
export function gearCompareHTML(item, vs) {
  if (!vs) return '';
  const rows = (ITEMS[item.id].armor ? ARMOR_ROWS : PACK_ROWS).map(([name, get, text, good, none]) => {
    const a = get(vs.sel), b = get(item);
    return a === none && b === none ? '' : compareRow(name, a, b, text(a), text(b), good);
  });
  return `${compareHead(vs)}<div class="mp-stats">${rows.join('')}</div>`;
}
