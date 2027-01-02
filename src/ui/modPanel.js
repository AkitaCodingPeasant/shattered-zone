import { ITEMS, BOSS_NAMES, CAT_COLOR, KIND_NAME, SLOT_NAME, effectiveDef, weaponSlots, modEffects, itemValue, fixedEngraveOf, hasDur } from '../data/items.js';
import { fmt } from '../core/util.js';
import { MOD_SLOTS, FLAG_TEXT } from '../data/mods.js';
import { AMMO_SLOT, loadedAmmo } from '../core/loadedAmmo.js';
import { afterText, compareHead, compareRow, rowClass } from './compare.js';
import { FIXED } from '../core/slots.js';
import { itemCell, iconHTML, ammoTip, rarityColor, rarityPrefix, durLines } from './itemCell.js';

/**
 * 改裝面板（戰局背包與倉庫共用）：武器數值、配件槽、可用配件、按鈕。
 * 配件槽的格子 data-src="mod" data-idx=槽位序號；候選配件是它們原本所在的格子（背包／倉庫，或裡面的容器），
 * 另外帶 data-install=槽位序號，點擊就裝進該槽，也可以直接拖曳。
 * 武器內建的刻印也佔一格，但不是物品：沒有 data-src，所以拖不動、拆不掉。
 * 帶 data-part 的格子連點兩下，另開視窗檢視那件配件、刻印或彈藥（floatWin.js、partWin.js）。
 */

/** 槽位變少時，把選中的槽位拉回範圍內；沒有配件槽的遠程武器選彈匣 */
export function clampModSel(sel, weaponId) {
  if (sel === AMMO_SLOT) return sel;
  const n = weaponSlots(weaponId).length;
  return n || !ITEMS[weaponId].weapon.ammo ? Math.min(sel, Math.max(0, n - 1)) : AMMO_SLOT;
}

const DEG = 180 / Math.PI;
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const n0 = (v) => Math.round(v).toString();

// 瞄準相關（遠程武器）
const AIM = [
  ['瞄準視野', (d) => d.aimView, (v) => `${n0(v)}m`, 1],
  ['瞄準寬度', (d) => d.aimCone * DEG * 2, (v) => `${n0(v)}°`, 1],
  ['進入瞄準', (d) => d.aimTime, (v) => `${v.toFixed(2)}s`, -1],
  ['瞄準移速', (d) => d.aimMove * 100, (v) => `${n0(v)}%`, 1],
  ['腰射散佈', (d) => d.hipSpread * 100, (v) => `${n0(v)}%`, -1],
];

// 副攻擊。沒有的武器是 0，整列不顯示
const ALT = [
  ['副攻擊（Q）', (d) => d.alt?.damage ?? 0, (v, d) => (d.alt ? `${d.alt.name} ${n1(v)}・穿甲 ${d.alt.pen}・${d.alt.blunt ? '鈍器' : '利器'}` : '—'), 1],
  ['副攻擊前搖', (d) => d.alt?.windup ?? 0, (v) => (v ? `${v.toFixed(2)}s` : '—'), -1],
  ['副攻擊冷卻', (d) => d.alt?.cooldown ?? 0, (v, d) => (v ? `${n1(v)}s` : d.alt ? '無' : '—'), -1],
  ['副攻擊擊退', (d) => d.alt?.knock ?? 0, (v) => (v ? `${n1(v)}m` : '—'), 1],
];
const OPTIONAL = new Set(['彈速', '爆炸半徑', '爆炸傷害', '連發', '拉栓／上弦', ...ALT.map(([name]) => name)]); // 兩邊都沒有就不列

/** 依武器種類列出要顯示的數值：[名稱, 取值, 格式, good(1 越大越好 / -1 越小越好 / 0 中性)] */
function statDefs(kind) {
  const move = ['持握移速', (d) => (d.move ?? 1) * 100, (v) => `${n0(v)}%`, 1];
  const noise = ['噪音', (d) => d.noise, (v) => `${n0(v)}m`, -1];
  if (kind === 'melee') {
    const c0 = (d) => d.combo[0];
    return [
      ['傷害', (d) => d.combo.reduce((s, x) => s + x.damage, 0), (v, d) => d.combo.map((x) => n0(x.damage)).join('/'), 1],
      ['攻擊距離', (d) => c0(d).range, (v) => `${n1(v)}m`, 1],
      ['判定', (d) => c0(d).width ?? c0(d).arc * DEG, (v, d) => (c0(d).width ? `寬 ${n1(v)}m` : `${n0(v)}°`), 1],
      ['前搖', (d) => c0(d).windup, (v) => `${v.toFixed(2)}s`, -1],
      ['收招', (d) => c0(d).recover, (v) => `${v.toFixed(2)}s`, -1],
      ['擊退', (d) => c0(d).knock ?? (c0(d).heavy ? 1 : 0.5), (v) => `${n1(v)}m`, 1],
      ['穿甲', (d) => d.pen ?? 0, (v, d) => `${n0(v)} 級・${c0(d).blunt ? '鈍器' : '利器'}`, 1],
      ['背刺', (d) => d.backstab, (v, d) => `×${n1(v)}${d.backstabPierce ? '（無視盔甲）' : ''}`, 1],
      noise, move, ...ALT,
    ];
  }
  if (kind === 'bow') {
    return [
      ['傷害', (d) => d.dmgMax, (v, d) => `${n0(d.dmgMin)}～${n0(v)}`, 1],
      ['拉弓時間', (d) => d.draw, (v) => `${v.toFixed(2)}s`, -1],
      ['箭速', (d) => d.speedMax, (v) => `${n0(v)}m/s`, 1],
      ['散佈（拉滿）', (d) => d.spreadMin * DEG, (v) => `${v.toFixed(2)}°`, -1],
      ['射程', (d) => d.range, (v) => `${n0(v)}m`, 1],
      ['後座', (d) => d.recoilV, (v) => n1(v), -1],
      noise, move, ...AIM,
    ];
  }
  return [
    ['傷害', (d) => d.damage * (d.pellets || 1), (v, d) => (d.pellets > 1 ? `${n0(d.damage)}×${d.pellets}` : n0(d.damage)), 1],
    kind === 'xbow' ? ['箭速', (d) => d.speed, (v) => `${n0(v)}m/s`, 1] : ['彈速', (d) => d.speed ?? 0, (v) => (v ? `${n0(v)}m/s` : '瞬間'), 1],
    ['爆炸半徑', (d) => d.splash?.radius ?? 0, (v) => (v ? `${n1(v)}m` : '—'), 1],
    ['爆炸傷害', (d) => (d.splash ? d.damage * d.splash.center : 0), (v, d) => (v ? `${n0(v)}～${n0(d.damage * d.splash.edge)}・鈍器` : '—'), 1],
    ['散佈', (d) => d.spread * DEG, (v) => `${v.toFixed(2)}°`, -1],
    ['射擊擴散', (d) => (d.bloom || 0) * DEG, (v) => `每發 +${v.toFixed(1)}°`, -1],
    ['射程', (d) => d.range, (v) => `${n0(v)}m`, 1],
    ['彈匣', (d) => d.mag, (v) => n0(v), 1],
    ['射速', (d) => d.rpm, (v) => `${n0(v)}/分`, 1],
    ['連發', (d) => d.burst || 0, (v) => (v ? `${v} 發` : '—'), 0],
    ['拉栓／上弦', (d) => d.cycle || 0, (v) => (v ? `${n1(v)}s` : '—'), -1],
    ['換彈時間', (d) => d.reload, (v, d) => (d.reloadEach ? `每發 ${v.toFixed(2)}s` : `${n1(v)}s`), -1],
    ['後座', (d) => d.recoilV, (v) => n1(v), -1],
    noise, move, ...AIM, ...ALT,
  ].filter(Boolean);
}

/**
 * 和另一把武器比：每一列「身上的 → 這把」；另一把沒有的項目只列這把的。
 * 分不出好壞的標中性：一把不用拉栓（單發、連射），或一把逐發裝填、一把整匣裝填
 */
function compareRows(cur, base) {
  const other = new Map(statDefs(base.kind).map((s) => [s[0], s]));
  return statDefs(cur.kind).map(([name, get, text, good]) => {
    const from = other.get(name);
    const b = get(cur), a = from ? from[1](base) : b;
    if (OPTIONAL.has(name) && !a && !b) return '';
    const to = text(b, cur), was = from ? from[2](a, base) : to;
    const unlike = (!['連發', '爆炸半徑', '爆炸傷害'].includes(name) && OPTIONAL.has(name) && (!a || !b)) || (name === '換彈時間' && !base.reloadEach !== !cur.reloadEach);
    return compareRow(name, a, b, was, to, unlike ? 0 : good);
  }).join('');
}

/** 數值表：預覽配件時顯示「目前 → 預覽」並依好壞上色；沒在預覽而有 vs（身上的武器）時顯示「身上的 → 這把」 */
export function statsHTML(item, preview = null, vs = null) {
  const cur = effectiveDef(item);
  const next = preview ? effectiveDef(item, preview) : cur;
  const rows = vs && !preview ? compareRows(cur, effectiveDef(vs)) : statDefs(cur.kind).map(([name, get, fmt, good]) => {
    const a = get(cur), b = get(next);
    if (OPTIONAL.has(name) && !a && !b) return '';
    const diff = Math.abs(b - a) > 1e-6;
    const cls = !diff ? '' : good === 0 ? 'mid' : (b > a) === (good > 0) ? 'up' : 'down';
    return `<div class="${rowClass(name)}"><span>${name}</span><b>${fmt(a, cur)}</b>${diff ? `<i>→</i><b class="${cls}">${afterText(fmt(a, cur), fmt(b, next))}</b>` : ''}</div>`;
  }).join('');
  const flags = Object.keys(next.flags || {}).map((f) => {
    const isNew = !(cur.flags && cur.flags[f]);
    return `<div class="flag ${isNew && preview ? 'up' : ''}">★ ${FLAG_TEXT[f]}</div>`;
  });
  const lost = Object.keys(cur.flags || {}).filter((f) => !(next.flags && next.flags[f])).map((f) => `<div class="flag down">✕ ${FLAG_TEXT[f]}</div>`);
  // 遠程：目前裝的彈藥與穿甲等級（傷害欄位是彈藥修正前的武器數值）
  const ammoId = cur.ammo && (item.ammo || cur.ammo);
  const ammo = ammoId ? `<div class="st"><span>彈藥</span><b>${ITEMS[ammoId].name}・穿甲 ${ITEMS[ammoId].ammo.pen}</b></div>` : '';
  return ammo + rows + flags.join('') + lost.join('');
}

/**
 * 數值表先留好這一槽所有候選配件裡最高的高度。有的配件預覽時會多幾行（例如「★ 命中造成流血」），
 * 不留的話下面的候選配件會被推開、預覽跟著取消，整個視窗來回抖動。slot 是槽位名稱
 */
export function reserveStats(win, slot, candidates) {
  const stats = win.el.querySelector('.mp-stats');
  const ids = [...new Set(candidates.map((c) => c.item.id))];
  if (!stats || !ids.length) return;
  const { item, vsItem } = win;
  const key = JSON.stringify([item.id, item.mods, item.ammo, slot, ids, vsItem?.id, vsItem?.mods]);
  if (win.reserved?.key !== key) { // 要實際排版才知道高度，內容沒變就沿用
    const now = stats.innerHTML;
    const heights = ids.map((id) => { stats.innerHTML = statsHTML(item, { slot, id }); return stats.offsetHeight; });
    stats.innerHTML = now;
    win.reserved = { key, h: Math.max(stats.offsetHeight, ...heights) };
  }
  stats.style.minHeight = `${win.reserved.h}px`;
}

/** 內建刻印的格子 */
function fixedCell(d, eng) {
  return `<div class="mslot" data-part="${FIXED}"><span class="sname">${MOD_SLOTS.engrave}（Q）</span>
    <div class="cell has-ic fixed-engrave" style="--c:${CAT_COLOR.engrave}" title="${eng.name}">
      ${iconHTML({ fixedEngrave: d.fixedEngrave })}<div class="nm">${eng.name}</div><div class="badge">固定</div>
    </div></div>`;
}

/** 武器裡的彈藥，畫成一格配件；換彈時下面的進度條由 raidUI.js 更新 */
function ammoCell(ammo, src, selected) {
  const name = !ammo.cap ? '箭矢' : `${ammo.cap === 1 ? '槍膛' : '彈匣'} ${ammo.qty}/${ammo.cap}`;
  const item = ammo.qty || !ammo.cap ? { id: ammo.id, qty: ammo.qty } : null;
  return `<div class="mslot ammo-slot ${selected ? 'sel' : ''}"${item ? ` data-part="${AMMO_SLOT}"` : ''}><span class="sname">${name}</span>${itemCell(item, src, 0, { emptyLabel: '空', noBadge: true })}<div class="ammo-load"><i></i></div></div>`;
}

/** 選中彈匣：目前彈藥的效果、可以換的彈藥 */
function ammoDetail(ammo, { editable, loadable, loadHint, choices }) {
  const cells = choices.map((c) => itemCell(c.item, c.src, c.idx, { attrs: `data-install="${AMMO_SLOT}"` })).join('');
  return `<h4>${ITEMS[ammo.id].name} <span class="dim small">${ammoTip(ITEMS[ammo.id].ammo)}</span></h4>`
    + (loadable ? `<h4>可用彈藥 <span class="dim small">左鍵裝填${ammo.cap ? '，不同種的會先換掉' : ''}</span></h4>`
      + (cells ? `<div class="grid g3">${cells}</div>` : '<p class="dim small">沒有其他能裝的彈藥</p>')
      : editable && loadHint ? `<p class="dim small">${loadHint}</p>` : '');
}

/**
 * item：武器；where：所在位置的文字；editable / detachable：能否安裝／拆卸
 * loadable：能否在這裡裝填，不能時顯示 loadHint；ammoChoices：能裝填的彈藥（core/loadedAmmo.js）
 * sel：選中的槽位序號或 AMMO_SLOT；candidates：能裝進選中槽的配件（core/slots.js 的 modCandidates）；buttons：[{ act, label }]
 * inner：按鈕上面額外的 HTML（以物易物的材料）
 * vs：對比（compare.js 的 compareOf）
 * modSrc：配件槽格子的 data-src（多個視窗時各自不同）
 */
export function modPanelHTML({ item, where, editable, detachable = editable, sel, candidates, buttons, modSrc = 'mod', loadable = editable, loadHint = '', ammoChoices = [], inner = '', vs = null }) {
  const d = ITEMS[item.id];
  const w = d.weapon;
  const slots = weaponSlots(item.id);
  const fixed = fixedEngraveOf(item.id);
  const ammo = loadedAmmo(item);
  const slotCells = (ammo ? ammoCell(ammo, modSrc.replace('mod', AMMO_SLOT), sel === AMMO_SLOT) : '') + (fixed ? fixedCell(d, fixed) : '') + slots.map((k, i) => {
    const m = item.mods && item.mods[k];
    return `<div class="mslot ${i === sel ? 'sel' : ''}"${m ? ` data-part="${i}"` : ''}><span class="sname">${MOD_SLOTS[k]}${k === 'engrave' ? '（Q）' : ''}</span>`
      + itemCell(m, modSrc, i, { emptyLabel: '空' }) + '</div>';
  }).join('');
  const selKey = slots[sel];
  const selMod = selKey && item.mods && item.mods[selKey];
  const effects = selMod && !ITEMS[selMod.id].engrave ? modEffects(selMod.id) : []; // 刻印的說明在它自己的視窗
  const slotHint = !slots.length && !ammo ? '雙擊檢視' : editable ? '左鍵選槽 · 雙擊檢視 · 右鍵拆下 · 可拖曳' : detachable ? '雙擊檢視 · 右鍵拆到背包 · 也可拖曳' : '雙擊檢視配件';
  let cands = '';
  if (editable && selKey) {
    cands = candidates.length
      ? `<div class="grid g3">${candidates.map((c) => itemCell(c.item, c.src, c.idx, { note: c.note, attrs: `data-install="${sel}"` })).join('')}</div>`
      : `<p class="dim small">沒有能裝在「${MOD_SLOTS[selKey]}」的配件</p>`;
  }
  return `
    <div class="mp-head">
      <b class="${d.boss ? 'relic' : ''}"${rarityColor(d) ? ` style="color:${rarityColor(d)}"` : ''}>${d.name}</b><span class="dim">${rarityPrefix(d)}${SLOT_NAME[w.slot]}・${KIND_NAME[w.kind]}・${where}</span>
      <button class="mp-x" data-act="close">✕</button>
    </div>
    ${iconHTML(item, { cls: 'dt-icon' })}
    ${d.boss ? `<div class="dt-relic">★ Boss 遺物：${BOSS_NAMES[d.boss]}</div>` : ''}
    <div class="dt-value">價值 <b>$${fmt(itemValue(item))}</b>${effectiveDef(item).mag ? `・彈匣 ${item.mag ?? effectiveDef(item).mag}/${effectiveDef(item).mag}` : ''}</div>
    ${[...(hasDur(item) ? durLines(item) : []), ...(item.ins ? ['已投保：弄丟會找回來'] : []), ...(item.aid ? ['公會支援品：不能賣、不能投保'] : [])].map((t) => `<div class="dim small">${t}</div>`).join('')}
    ${compareHead(vs)}
    <div class="mp-stats">${statsHTML(item, null, vs?.sel)}</div>
    ${slotCells ? `<h4>配件槽 <span class="dim small">${slotHint}</span></h4>
    <div class="mp-slots">${slotCells}</div>` : '<p class="dim small">這把武器沒有配件槽</p>'}
    ${ammo && sel === AMMO_SLOT ? ammoDetail(ammo, { editable, loadable, loadHint, choices: ammoChoices }) : ''}
    ${effects.length ? `<div class="mp-effects">${effects.map((e) => `<span class="${e.sign > 0 ? 'up' : e.sign < 0 ? 'down' : 'mid'}">${e.text}</span>`).join('')}</div>` : ''}
    ${editable && selKey ? `<h4>可用配件・${MOD_SLOTS[selKey]} <span class="dim small">滑鼠移上去預覽數值，左鍵裝上</span></h4>${cands}` : ''}
    ${inner}
    <div class="mp-btns">${buttons.map((b) => `<button data-act="${b.act}" class="${b.cls || ''}">${b.label}</button>`).join('')}</div>`;
}
