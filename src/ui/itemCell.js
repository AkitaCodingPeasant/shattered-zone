import { ITEMS, BOSS_NAMES, RARITY, rarityOf, CAT_COLOR, CAT_NAME, KIND_NAME, SLOT_NAME, itemValue, itemSize, packOf, packSections, packCells, boxOf, engraveOf, fixedEngraveOf, effectiveDef, modSlotOf, modEffects, modCount, usesLeft, usesText, hasDur, repairPrice } from '../data/items.js';
import { mapInfo } from '../data/map.js';
import { RUNES } from '../data/runes.js';
import { MODS, MOD_SLOTS } from '../data/mods.js';
import { STATUS } from '../data/status.js';
import { BLEED_COST } from '../data/medkits.js';
import { fmt } from '../core/util.js';
import { iconAttrs } from './itemIcons.js';
import { sourcesOf } from '../data/containers.js';
import { CRAFT_STATIONS, recipesUsing } from '../data/recipes.js';
import { upgradesUsing } from '../data/hideout.js';
import { usedInBarter } from '../data/traders.js';
import { ARMOR_SLOT_NAME, baseDur, durOf, maxDurOf } from '../data/armor.js';
import { WORN, WORN_BAD, durK, isScrap, jamChance, jamName, wornMelee, wornSpread } from '../data/durability.js';

const r1 = (v) => +v.toFixed(1);

function weaponStats(w, item) {
  if (w.kind === 'melee') {
    const c = w.combo;
    return `傷害 ${c.map((s) => Math.round(s.damage)).join('/')}｜${c[0].width ? '直線貫穿' : '扇形橫掃'} ${r1(c[0].range)}m${w.cast ? `｜${w.cast.name} ${Math.round(w.cast.damage)}` : ''}｜穿甲 ${w.pen ?? 0}｜背刺 ×${r1(w.backstab)}${w.backstabPierce ? '（無視盔甲）' : ''}`;
  }
  const ammo = ammoText(item.ammo || w.ammo);
  if (w.kind === 'bow') return `傷害 ${Math.round(w.dmgMin)}～${Math.round(w.dmgMax)}（依拉弓程度）｜射程 ${r1(w.range)}m｜用${ammo}`;
  const mode = w.burst ? `${w.burst} 連發點射${w.lastBurstPen ? `（最後一發穿甲 +${w.lastBurstPen}）` : ''}` : w.auto ? '全自動' : w.cycle ? `單發・${w.kind === 'xbow' ? '上弦' : '拉栓'} ${r1(w.cycle)}s` : '單發';
  return `傷害 ${Math.round(w.damage)}${w.pellets > 1 ? '×' + w.pellets : ''}｜${mode}｜彈匣 ${w.mag}｜射程 ${r1(w.range)}m｜裝填 ${w.reloadEach ? `每發 ${+w.reload.toFixed(2)}` : r1(w.reload)}s｜用${ammo}`;
}

const ammoText = (id) => `${ITEMS[id].name}（穿甲 ${ITEMS[id].ammo.pen}）`;

/** 容器說明裡「只能放」的名稱，沒列的用 CAT_NAME */
const BOX_CAT_NAME = { pack: '空的背包', head: '帽子與頭盔', body: '胸甲與衣服' };

/** 彈藥效果說明 */
export function ammoTip(a) {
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

/** 耐久的狀態，也是介面上的顏色：broken 壞了、bad 很舊、low 開始變差（盔甲是快壞了，只提醒、不影響效果），正常是空字串 */
export function durState(item) {
  const k = durK(item), armor = !!ITEMS[item.id].armor;
  return k <= 0 ? 'broken' : armor ? (k < 0.4 ? 'low' : '') : k < WORN_BAD ? 'bad' : k < WORN ? 'low' : '';
}

/** 耐久的說明（每行一筆） */
export function durLines(item) {
  const d = ITEMS[item.id], dur = durOf(item), cost = repairPrice(item), lines = [`耐久 ${Math.ceil(dur)}/${Math.round(maxDurOf(item))}（原始 ${baseDur(item)}）`];
  if (d.armor) {
    if (dur <= 0) lines.push('已損壞：抗射、抗刃失效（抗魔仍有效）');
  } else if (durState(item)) {
    const def = effectiveDef(item), jam = jamChance(def, item);
    if (def.kind === 'melee') lines.push(`鈍了：傷害 ×${wornMelee(item).toFixed(2)}`);
    else lines.push(`太舊了：散佈 ×${wornSpread(item).toFixed(2)}${jam ? `，每發 ${(jam * 100).toFixed(1)}% ${jamName(def)}` : ''}`);
  }
  if (cost) lines.push(`倉庫修理 $${fmt(cost)}（最大耐久會降低）`);
  else if (isScrap(item)) lines.push('太破舊，不能再修理');
  return lines;
}

const esc = (s) => String(s).replace(/"/g, '&quot;');

/**
 * 物品的說明：kind 種類文字、relic Boss 遺物文字、meta 格子上的小字、lines 詳細說明（每行一筆）
 */
export function describeItem(item) {
  const d = ITEMS[item.id];
  let meta = '';
  const lines = [];
  const w = d.weapon && effectiveDef(item);
  const slot = modSlotOf(item.id);
  const rune = d.rune ? RUNES[d.rune] : engraveOf(item.id);
  const pack = packOf(item), box = boxOf(item);
  if (w) {
    const n = modCount(item);
    meta = `${KIND_NAME[w.kind]}${w.mag ? ` ${item.mag ?? w.mag}/${w.mag}` : ''}`;
    lines.push(weaponStats(w, item));
    if (w.aimShot) lines.push(`按住右鍵瞄準、左鍵射擊：傷害 ${w.aimShot.damage}｜單發・不用彈藥｜射程 ${w.aimShot.range}m｜穿甲 ${w.aimShot.pen}`);
    if (n) lines.push('配件：' + Object.values(item.mods).filter(Boolean).map((m) => rarityPrefix(ITEMS[m.id]) + ITEMS[m.id].name).join('、'));
    const fixed = fixedEngraveOf(item.id);
    if (fixed) lines.push(`內建「${fixed.name}」（Q 施放，魔力 ${fixed.mana}，不可拆）：${fixed.desc}`);
    if (n) meta += `<span class="modded">改${n}</span>`;
  } else if (rune) {
    meta = `魔力 ${rune.mana}`;
    lines.push(rune.desc, `魔力 ${rune.mana}${rune.cd ? `｜冷卻 ${rune.cd}s` : ''}`);
    if (d.engrave) lines.push(`刻印槽，可刻在：${modFitsText(item.id)}（Q 施放）`);
    if (rune.bossSummon) lines.push('裝在符文手環上，以 Z／X／C 施放。由 Dev 軍械庫發放，可重複使用。');
  } else if (slot) {
    meta = MOD_SLOTS[slot];
    lines.push(...modEffects(item.id).map((e) => `<span class="${e.sign > 0 ? 'up' : e.sign < 0 ? 'down' : 'mid'}">${e.sign > 0 ? '＋' : e.sign < 0 ? '－' : '・'} ${e.text}</span>`), `${MOD_SLOTS[slot]}，可裝在：${modFitsText(item.id)}`);
  } else if (d.armor) {
    const a = d.armor;
    const dur = durOf(item), max = maxDurOf(item);
    meta = `${a.slot === 'body' ? `射${a.ranged} 刃${a.melee}` : `射${a.ranged}`}${a.magic ? ` 魔${Math.round(a.magic * 100)}%` : ''}`
      + `<span class="dur ${durState(item)}">${dur <= 0 ? '損壞' : `${Math.ceil(dur)}/${Math.round(max)}`}</span>`;
    const res = [`抗射 ${a.ranged}`, a.slot === 'body' ? `抗刃 ${a.melee}` : null, `抗魔 ${Math.round(a.magic * 100)}%`].filter(Boolean).join('｜');
    const extra = [a.move !== 1 ? `移速 ×${a.move}` : null, a.view ? `視野 ${a.view > 0 ? '+' : ''}${a.view}m` : null,
      a.skillCd ? `位移技能冷卻 ×${a.skillCd}` : null,
      a.poise ? `被擊退、踉蹌 ×${a.poise}` : null,
      a.reload ? `換彈時間 ×${a.reload}` : null,
      a.reloadGuard ? `裝填時受到的傷害 ×${a.reloadGuard}（流血除外）` : null,
      a.steady ? '瞄準、拉弓時不減速' : null,
      a.bloom ? `連續開火時，每發增加的射擊擴散 ×${a.bloom}` : null,
      a.stamina ? `奔跑體力 ×${+a.stamina.toFixed(2)}` : null,
      a.afterimage ? `殘影 ${a.afterimage} 秒：敵人離開視線後，紅色輪廓繼續顯示（可與其他殘影裝備疊加）` : null].filter(Boolean).join('｜');
    lines.push(res);
    if (extra) lines.push(extra);
    lines.push(...durLines(item));
    lines.push(a.slot === 'body' ? '一般命中、近戰看胸甲' : '被爆擊時看頭盔');
  } else if (d.ammo) {
    meta = `×${item.qty} <span class="dur">穿${d.ammo.pen}</span>`;
    lines.push(ammoTip(d.ammo), '戰局中按 B 選擇，或在武器詳情的彈匣格更換');
  } else if (pack) {
    const used = (item.contents || []).reduce((s, c) => { const [cw, ch] = itemSize(c); return s + cw * ch; }, 0);
    const cells = packCells(item), sects = packSections(item);
    meta = `${sects ? `${cells} 格` : `${pack[0]}×${pack[1]}`}<span class="dur">${used}/${cells}</span>`;
  } else if (box) {
    const [bw, bh] = box.size;
    const n = item.contents?.length || 0;
    meta = box.count ? `${n}/${bw * bh}` : `${bw}×${bh}`;
    lines.push(...(box.count ? [`可以放 ${bw * bh} 件，已放 ${n} 件（不論大小）`] : []), ...(box.vault
      ? ['裝在身上的鐵匣欄。陣亡時，匣子和裡面的東西都會保留', '放不下武器、盔甲、背包和其他鐵匣，可以放容器', '戰局中隨時可以放入、取出；裡面的彈藥和醫療用品要先拿出來才能用']
      : [`只能放：${box.cats.map((c) => (BOX_CAT_NAME[c] ?? CAT_NAME[c])).join('、')}${box.only1x1 ? '（1×1 的）' : ''}`, d.noVault ? '只能放在倉庫裡，不能賣給商人' : '只能放在倉庫或貼身鐵匣裡，不能放進背包']));
  } else if (d.key) {
    const uses = usesText(item);
    meta = uses || '不限次數';
    lines.push(uses ? `剩餘次數 ${uses}，用完就會消失` : '不限使用次數', '帶在身上就能開鎖；放在貼身鐵匣，或收在鐵匣裡的容器也可以');
  } else if (d.stack > 1 || item.qty > 1) meta = `×${item.qty}`;
  if (d.kit) {
    meta = usesText(item);
    lines.push(`耐久 ${usesText(item)}，回復 1 HP 扣 1`, `打開 ${d.kit.open} 秒｜每秒回復 ${d.kit.rate} HP`, `可以止血（扣 ${BLEED_COST}）｜隨時可以中斷，用完就會消失`);
  }
  if (d.potion) lines.push(STATUS[d.potion.status].desc, `${d.potion.drink} 秒喝完，效果不會被打斷，再喝一瓶只重設時間`);
  if (item.ins) lines.push('已投保：陣亡弄丟會找回來');
  if (item.aid) lines.push('公會支援品：不能賣、不能投保');
  if (d.desc) lines.push(d.desc);
  if (d.blessing) lines.push(`帶在身上時：生命上限 ${d.blessing.hp}｜每 ${d.blessing.every} 秒回復 ${d.blessing.heal} HP、${d.blessing.mana} 魔力｜移動速度 +${Math.round((d.blessing.move - 1) * 100)}%${d.blessing.stamina ? '｜奔跑不耗體力' : ''}${d.blessing.freeSkill ? '｜位移技能沒有冷卻' : ''}`);
  if (d.weapon && d.devOnly) lines.push('開發者武器：不能賣給商人');
  if (d.cat === 'loot') {
    const from = sourcesOf(item.id), ups = upgradesUsing(item.id);
    const uses = [...recipesUsing(item.id).map((r) => `在${CRAFT_STATIONS[r.station]}製作${ITEMS[r.out[0]].name}`),
      ...(ups.length ? [`擴建${ups.join('、')}`] : []), ...(usedInBarter(item.id) ? ['和商人交換'] : [])];
    if (from.length) lines.push(`常見於：${from.join('、')}`);
    if (uses.length) lines.push(`用途：${uses.join('；')}`);
  }
  if (d.pass) lines.push(`帶在身上時，${d.pass.place}的守軍不會攻擊你；你先動手就失效`, `抵達${mapInfo(d.pass.to).name}時收回`);
  if (d.keepOnDeath) lines.push('陣亡時會回到倉庫');
  if (d.quest) lines.push(d.noVault ? '任務物品：不能賣給商人，也不能放進貼身鐵匣；弄丟了，下次進戰局可以再找到' : '任務物品：不能賣給商人；遺失了可以找委託人重寄');
  const kind = w ? `${SLOT_NAME[w.slot]}・${KIND_NAME[w.kind]}` : d.armor ? ARMOR_SLOT_NAME[d.armor.slot]
    : rune?.bossSummon ? '召喚護符' : box?.vault ? '貼身鐵匣' : CAT_NAME[d.cat];
  const relic = d.boss ? `Boss 遺物：${BOSS_NAMES[d.boss]}` : '';
  return { d, w, meta, lines, kind: rarityPrefix(d) + kind, relic };
}

/** 物品的稀有度顏色（沒有分級的回傳 null）；彈藥的顏色表示穿甲等級 */
export const rarityColor = (d) => RARITY[rarityOf(d)]?.color ?? null;

/** 物品格的名稱顏色：稀有度；沒有分級的（任務物品）依種類 */
export const itemColor = (d) => rarityColor(d) ?? CAT_COLOR[d.cat];

/** 名稱前的稀有度標示，例如「名匠・」；彈藥的顏色只表示穿甲，不標 */
export const rarityPrefix = (d) => (rarityOf(d) && !d.ammo ? `${RARITY[rarityOf(d)].name}・` : '');

/**
 * 物品圖示的 <img>（沒有圖示回傳空字串）。
 * rot：物品轉了 90°，cells 是不轉時的 [寬, 高] 格數（圖片照原方向的大小畫，再用 CSS 轉過來）
 */
export function iconHTML(item, { rot = false, cls = 'ic' } = {}) {
  const src = iconAttrs(item);
  if (!src) return '';
  if (!rot) return `<img class="${cls}" ${src} alt="" draggable="false">`;
  const [w, h] = ITEMS[item.id].size;
  const len = (n) => `calc(var(--cs) * ${n} + ${(n - 1) * 2}px)`;
  return `<img class="${cls} rot" ${src} alt="" draggable="false" style="width:${len(w)};height:${len(h)}">`;
}

/** 以物易物的圖示：一來一往兩個箭頭 */
const SWAP_ICON = '<svg viewBox="0 0 20 16" width="20" height="16"><path d="M2 5h13M11.5 1.5 15 5l-3.5 3.5M18 11H5M8.5 7.5 5 11l3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * 產生一格物品的 HTML：圖示、名稱、數量（詳細資訊雙擊看詳情面板）。
 * opts：emptyLabel 空格文字、cls 額外 class、price 顯示價格（商店）、swap 改顯示交換圖示（以物易物）、attrs 額外屬性字串
 *       noBadge 不顯示右下角的數量、hot 快捷欄的數字鍵（標在右上角）
 *       grid { x, y, w, h }：放在格子欄位裡（.igrid），佔的格子範圍
 */
export function itemCell(item, src, idx, opts = {}) {
  const g = opts.grid;
  const place = g ? `grid-column:${g.x + 1}/span ${g.w};grid-row:${g.y + 1}/span ${g.h};` : '';
  const data = `data-src="${src}" data-idx="${idx}" ${opts.attrs || ''}`;
  if (!item) return `<div class="cell empty ${opts.cls || ''}" ${data}${place ? ` style="${place}"` : ''}>${opts.emptyLabel ? `<span class="empty-label">${opts.emptyLabel}</span>` : ''}</div>`;
  const d = ITEMS[item.id];
  const icon = iconHTML(item, { rot: !!(g && item.r) });
  const worn = hasDur(item) ? durState(item) : '', broken = worn === 'broken' ? worn : '';
  const small = g && g.w * g.h === 1 && !ITEMS[item.id].pack;
  const big = g && Math.min(g.w, g.h) >= 2 && g.w * g.h > 4; // 比 2×2 大的
  // 右下角：商店價格、可堆疊物品的數量、鑰匙剩餘次數（醫療包的耐久看底部那一條，數字在詳情）
  const badge = opts.noBadge ? '' : opts.swap ? SWAP_ICON : opts.price != null ? `$${fmt(opts.price)}` : d.stack > 1 || item.qty > 1 ? `×${item.qty}` : d.kit ? '' : usesText(item);
  // 底部一條耐久，全長是原始耐久；全新的武器、貨架上的醫療包不畫
  const k = hasDur(item) ? durK(item) : d.kit ? usesLeft(item) : 1, dur = d.armor || k < 1 || (d.kit && opts.price == null) ? k : null;
  const cls = ['cell', g ? 'gi' : '', small ? 's1' : '', big ? 'big' : '', icon ? 'has-ic' : 'no-ic', broken, d.boss ? 'relic' : '', opts.cls || ''].join(' ');
  return `<div class="${cls}" ${data} style="--c:${itemColor(d)};${place}" title="${esc(opts.note ? `${d.name}：${opts.note}` : d.name)}">
    ${icon}
    ${item.ins ? '<div class="ins-tag" title="已投保">保</div>' : ''}
    ${opts.tag ? `<div class="offer-tag">${opts.tag}</div>` : ''}
    ${opts.hot ? `<div class="hot-tag">${opts.hot}</div>` : ''}
    <div class="nm">${d.name}</div>
    ${badge ? `<div class="badge${opts.swap ? ' swap' : ''}">${badge}</div>` : ''}
    ${dur != null ? `<div class="durbar ${worn}"><i style="width:${Math.round(dur * 100)}%"></i></div>` : ''}
  </div>`;
}
