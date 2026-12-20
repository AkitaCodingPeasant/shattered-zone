import { ITEMS, BOSS_NAMES, CAT_COLOR, CAT_NAME, KIND_NAME, SLOT_NAME, itemValue, engraveOf, effectiveDef, modSlotOf, modEffects, modCount } from '../data/items.js';
import { RUNES } from '../data/runes.js';
import { MODS, MOD_SLOTS } from '../data/mods.js';
import { fmt } from '../core/util.js';
import { ARMOR_SLOT_NAME, durOf, maxDurOf, repairCost } from '../data/armor.js';

const r1 = (v) => +v.toFixed(1);

function weaponStats(w, item) {
  if (w.kind === 'melee') {
    const c = w.combo;
    return `傷害 ${c.map((s) => Math.round(s.damage)).join('/')}｜${c[0].width ? '直線貫穿' : '扇形橫掃'} ${r1(c[0].range)}m｜穿甲 ${w.pen ?? 0}｜背刺 ×${r1(w.backstab)}${w.backstabPierce ? '（無視盔甲）' : ''}`;
  }
  const ammo = ammoText(item.ammo || w.ammo);
  if (w.kind === 'bow') return `傷害 ${Math.round(w.dmgMin)}～${Math.round(w.dmgMax)}（依拉弓程度）｜射程 ${r1(w.range)}m｜用${ammo}`;
  const mode = w.burst ? `${w.burst} 連發點射${w.lastBurstPen ? `（最後一發穿甲 +${w.lastBurstPen}）` : ''}` : w.auto ? '全自動' : w.cycle ? `單發・${w.kind === 'xbow' ? '上弦' : '拉栓'} ${r1(w.cycle)}s` : '單發';
  return `傷害 ${Math.round(w.damage)}${w.pellets > 1 ? '×' + w.pellets : ''}｜${mode}｜彈匣 ${w.mag}｜射程 ${r1(w.range)}m｜裝填 ${r1(w.reload)}s｜用${ammo}`;
}

const ammoText = (id) => `${ITEMS[id].name}（穿甲 ${ITEMS[id].ammo.pen}）`;

/** 彈藥效果說明 */
function ammoTip(a) {
  const out = [`穿甲 ${a.pen}`];
  if (a.dmg && a.dmg !== 1) out.push(`傷害 ×${a.dmg}`);
  if (a.pellets) out.push(`彈丸 ×${a.pellets}（總傷害不變，散得更開）`);
  return out.join('｜');
}

/** 配件（含刻印）可以裝在哪些武器上 */
export function modFitsText(id) {
  const d = ITEMS[id];
  const list = d.mod ? MODS[d.mod].weapons : engraveOf(id).weapons;
  return list.map((w) => ITEMS[w].name).join('、');
}

const esc = (s) => String(s).replace(/"/g, '&quot;');

/**
 * 產生一格物品的 HTML。
 * opts：emptyLabel 空格文字、cls 額外 class、price 顯示價格、attrs 額外屬性字串
 */
export function itemCell(item, src, idx, opts = {}) {
  const data = `data-src="${src}" data-idx="${idx}" ${opts.attrs || ''}`;
  if (!item) return `<div class="cell empty ${opts.cls || ''}" ${data}>${opts.emptyLabel ? `<span class="empty-label">${opts.emptyLabel}</span>` : ''}</div>`;
  const d = ITEMS[item.id];
  const value = opts.price ?? itemValue(item);
  let meta = '';
  let tip = '';
  const w = d.weapon && effectiveDef(item);
  const slot = modSlotOf(item.id);
  const rune = d.rune ? RUNES[d.rune] : engraveOf(item.id);
  if (w) {
    const n = modCount(item);
    meta = `${KIND_NAME[w.kind]}${w.mag ? ` ${item.mag ?? w.mag}/${w.mag}` : ''}`;
    const mods = n ? '\n配件：' + Object.values(item.mods).filter(Boolean).map((m) => ITEMS[m.id].name).join('、') : '';
    tip = `\n${weaponStats(w, item)}${mods}\n左鍵：改裝面板`;
    if (n) meta += `<span class="modded">改${n}</span>`;
  } else if (rune) {
    meta = `魔力 ${rune.mana}`;
    tip = `\n${rune.desc}\n魔力 ${rune.mana}${rune.cd ? `｜冷卻 ${rune.cd}s` : ''}`;
    if (d.engrave) tip += `\n刻印槽，可刻在：${modFitsText(item.id)}（Q 施放）`;
  } else if (slot) {
    meta = MOD_SLOTS[slot];
    tip = `\n${modEffects(item.id).map((e) => `${e.sign > 0 ? '＋' : e.sign < 0 ? '－' : '・'} ${e.text}`).join('\n')}\n${MOD_SLOTS[slot]}，可裝在：${modFitsText(item.id)}`;
  } else if (d.armor) {
    const a = d.armor;
    const dur = durOf(item), max = maxDurOf(item);
    const k = dur / a.dur;
    meta = `${a.slot === 'body' ? `射${a.ranged} 刃${a.melee}` : `射${a.ranged}`}${a.magic ? ` 魔${Math.round(a.magic * 100)}%` : ''}`
      + `<span class="dur ${dur <= 0 ? 'broken' : k < 0.4 ? 'low' : ''}">${dur <= 0 ? '損壞' : `${Math.ceil(dur)}/${Math.round(max)}`}</span>`;
    const res = [`抗射 ${a.ranged}`, a.slot === 'body' ? `抗刃 ${a.melee}` : null, `抗魔 ${Math.round(a.magic * 100)}%`].filter(Boolean).join('｜');
    const extra = [a.move !== 1 ? `移速 ×${a.move}` : null, a.view ? `視野 ${a.view}m` : null,
      a.skillCd ? `位移技能冷卻 ×${a.skillCd}（高速衝刺：耐力回復 ×${r1(1 / a.skillCd)}）` : null,
      a.poise ? `被擊退、踉蹌 ×${a.poise}` : null].filter(Boolean).join('｜');
    const cost = repairCost(item);
    tip = `\n${res}${extra ? `\n${extra}` : ''}\n耐久 ${Math.ceil(dur)}/${Math.round(max)}（原始 ${a.dur}）${dur <= 0 ? '\n已損壞：抗射、抗刃失效（抗魔仍有效）' : ''}`
      + `\n${a.slot === 'body' ? '一般命中、近戰看胸甲' : '被爆擊時看頭盔'}${cost ? `\n倉庫修理 $${fmt(cost)}（最大耐久會降低）` : ''}`;
  } else if (d.ammo) {
    meta = `×${item.qty} <span class="dur">穿${d.ammo.pen}</span>`;
    tip = `\n${ammoTip(d.ammo)}\n戰局中按 B 切換彈藥`;
  } else if (d.stack > 1 || item.qty > 1) meta = `×${item.qty}`;
  if (d.heal) tip += `\n回復 ${d.heal} HP${d.cures ? '，可以止血' : ''}`;
  const kind = w ? `${SLOT_NAME[w.slot]}・${KIND_NAME[w.kind]}` : d.armor ? ARMOR_SLOT_NAME[d.armor.slot] : CAT_NAME[d.cat];
  const relic = d.boss ? `\nBoss 遺物：${BOSS_NAMES[d.boss]}` : '';
  const title = `${d.name}（${kind}）${relic}\n價值 $${fmt(itemValue(item))}${tip}`;
  const broken = d.armor && durOf(item) <= 0 ? 'broken' : '';
  return `<div class="cell ${broken} ${d.boss ? 'relic' : ''} ${opts.cls || ''}" ${data} style="--c:${CAT_COLOR[d.cat]}" title="${esc(title)}">
    ${w ? `<span class="tag ${w.slot}">${w.slot === 'side' ? '短' : '主'}</span>` : ''}
    <div class="nm">${d.name}</div>
    <div class="meta">${meta}</div>
    <div class="val">$${fmt(value)}</div>
  </div>`;
}
