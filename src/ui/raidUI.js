import * as THREE from 'three';
import { ITEMS, weaponSlots, packOf, boxOf, hasDur } from '../data/items.js';
import { jamName } from '../data/durability.js';
import { EXTRACT_TIME, TRANSIT_COLOR } from '../config.js';
import { mapInfo } from '../data/map.js';
import { itemCell, iconHTML, ammoTip, durBar, durState } from './itemCell.js';
import { DragDrop } from './dragdrop.js';
import { modPanelHTML, reserveStats, statsHTML, clampModSel } from './modPanel.js';
import { AMMO_SLOT, ammoChoices } from '../core/loadedAmmo.js';
import { modCandidates, partPlace } from '../core/slots.js';
import { gridHTML, detailHTML, packInnerHTML, boxHTML } from './gridView.js';
import { compareOf } from './compare.js';
import { partHTML } from './partWin.js';
import { FloatWins } from './floatWin.js';
import { HelpPanel } from './helpPanel.js';
import { HintBar } from './hintBar.js';
import { questToast } from './questToast.js';
import { eventBanner, updateEventBanner, clearEventBanner } from './eventBanner.js';
import { clockText } from '../data/dayCycle.js';
import { Cinema } from './cinema.js';
import { Speaker } from './speaker.js';
import { RaidQuestPanel } from './raidQuests.js';
import { RaidMap } from './raidMap.js';
import { packGrid, boxGrid, holds } from '../core/grid.js';
import { hotbarHTML } from './hotbarView.js';
import { glyph } from './skillGlyphs.js';
import { keyNames } from '../game/keyUse.js';
import { ENGRAVES, RUNE_KEY_NAMES, RUNES } from '../data/runes.js';
import { ARMOR, ARMOR_SLOTS, ARMOR_SLOT_NAME } from '../data/armor.js';

/** 瞄準中的提示文字（依施放方式） */
const AIM_HINT = {
  target: '滑鼠移到敵人身上 · 左鍵確認 · 右鍵取消',
  point: '左鍵確認 · 右鍵取消',
};

const $ = (id) => document.getElementById(id);
const _warningStart = new THREE.Vector3(), _warningEnd = new THREE.Vector3();
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const GUN_FLASH_TIME = 0.13;
const DRAW_FLASH_TIME = 0.12; // 弓拉滿時準星閃綠光幾秒
const LOW_HP = 30;       // 生命低於這個百分比，血條轉紅
const WARM_FRAMES = 4; // 開場前幾幀先畫過受傷暗角等平常隱藏的元素（style.css 的 #hud.warm）
const INFO_TIME = 6;    // 按一下 O，時間、撤離點與任務顯示幾秒
const LAST_CALL = 60;   // Boss 戰模擬：剩餘時間在這個秒數內一律顯示倒數
const ACTION_ROWS = 5; // 互動清單一次最多顯示幾項
export const SLOT_LABELS = ['主武器 1', '主武器 2', '短武器'];

const renderedMarkup = new WeakMap();
const WHERE = { pocket: '口袋', pack: '背包', packslot: '背著', vault: '貼身鐵匣', armor: '穿著', rune: '符文手環' };

function weaponCells(weapons, src, held, active) {
  return weapons.map((it, i) => itemCell(it, src, i, { emptyLabel: SLOT_LABELS[i], cls: `${i === held ? 'cur' : ''} ${active(it)}` })).join('');
}

function armorCells(armor, backpack, armorSrc, packSrc, active) {
  return armor.map((it, i) => itemCell(it, armorSrc, i, { emptyLabel: ARMOR_SLOT_NAME[ARMOR_SLOTS[i]], cls: active(it) })).join('')
    + itemCell(backpack, packSrc, 0, { emptyLabel: '背包', cls: active(backpack) });
}

/** 戰鬥 HUD 的技能格：圖示、按鍵、魔力、倒數秒數（left） */
const skillCell = (key, icon, name, cls, { mana, left = 0 } = {}) => `<div class="rune ${cls}" title="${name}">${glyph(icon)}<span class="key">${key}</span>`
  + `${mana ? `<span class="mp">${mana}</span>` : ''}${left > 0 ? `<span class="cd">${left.toFixed(1)}</span>` : ''}</div>`;
const idOf = (table, def) => Object.keys(table).find((k) => table[k] === def);

function setMarkup(el, html) {
  if (renderedMarkup.get(el) === html) return;
  el.innerHTML = html;
  renderedMarkup.set(el, html);
}

/** 「被 誰 擊倒」與武器，陣亡鏡頭和結算畫面共用 */
export const killerHTML = ({ name, weapon }) => `<p>被 <b>${name}</b> 擊倒</p><small>${weapon}</small>`;

/** 戰局中的 HUD 與背包介面 */
export class RaidUI {
  constructor() {
    this.el = {
      killer: $('killer'), hud: $('hud'), inv: $('inv'), timer: $('timer'), extracts: $('extracts'), msgs: $('msgs'), bossStatus: $('boss-test-status'),
      actions: $('actions'), ammoPick: $('ammo-pick'), speech: $('speech'), prompt: $('prompt'), promptText: $('prompt-text'), promptBar: $('prompt-bar'),
      hpBar: $('hp-bar'), hpText: $('hp-text'), wName: $('w-name'), wAmmo: $('w-ammo'), wSlots: $('w-slots'),
      vignette: $('vignette'), gunFlash: $('gun-flash'), sniperWarning: $('sniper-warning'), crosshair: $('crosshair'), crosshairRl: document.querySelector('#crosshair .rl'),
      invWeapons: $('inv-weapons'), invWins: $('inv-wins'), buffs: $('buffs'), invBag: $('inv-bag'), invBagInfo: $('inv-bag-info'), invPockets: $('inv-pockets'),
      invLootCol: $('inv-loot-col'), invLoot: $('inv-loot'), invLootTitle: $('inv-loot-title'),
      invValue: $('inv-value'), invVault: $('inv-vault'), invVaultInfo: $('inv-vault-info'),
      manaBar: $('mana-bar'), staminaBar: $('stamina-bar'), manaText: $('mana-text'), skillHud: $('skill-hud'), runes: $('runes'), hotbar: $('hotbar'), runeAim: $('rune-aim'), invRunes: $('inv-runes'), invArmor: $('inv-armor'), armorHud: $('armor-hud'),
    };
    this.raid = null;
    this.dmgFlash = 0;
    this.critFlash = 0; // 爆擊時準星閃金色的剩餘秒數
    this.drawFlash = 0; // 弓拉滿時準星閃綠光的剩餘秒數
    this.drawFull = false;
    this.invDirty = false;
    this.msgList = [];
    this.quests = new RaidQuestPanel($('inv-quests'));
    this.hints = new HintBar($('tip'));
    this.cinema = new Cinema();
    this.speaker = new Speaker($('speaker'));
    this.map = new RaidMap();
    this.infoT = 0; // 右上角資訊還要顯示幾秒
    this.fw = new FloatWins(this.el.invWins, { onChange: () => this.renderInv() }); // 詳情視窗：win.item、win.modSel 改裝面板選中的槽位

    this.help = new HelpPanel($('btn-inv-help'));
    this.help.setPage('raid');

    // 物品格：雙擊、中鍵（詳情）、右鍵（使用或換上）、Shift＋左鍵（搬移，拖曳是拆分）、Alt＋左鍵（只裝備）、
    // 左鍵拖曳（R 旋轉）、Delete 丟在地上、4～9 放進快捷欄
    const live = () => this.raid && this.raid.invOpen;
    this.dd = new DragDrop(this.el.inv, {
      canDrag: (src, idx) => live() && this.raid.canDrag(src, idx),
      item: (src, idx) => (live() ? this.raid.dragItem(src, idx) : null),
      canDrop: (src, idx, dst, didx, o) => live() && this.raid.canDrop(src, idx, dst, didx, o),
      autoGrid: (src) => live() && !!this.raid.invList(src)?.auto,
      drop: (src, idx, dst, didx, o) => live() && this.raid.invDrop(src, idx, dst, didx, o),
      dropOutside: (src, idx, n) => live() && this.raid.invDropOutside(src, idx, n),
      discard: (src, idx, n) => live() && this.raid.invDiscard(src, idx, n),
      canSplit: () => true,
      key: (code, src, idx) => live() && this.raid.invKey(code, src, idx),
      isOutside: (el) => !!el && !el.closest('.inv-panel, .inv-bar, .fwin'),
      click: (kind, src, idx, cell) => {
        if (!live()) return;
        const win = this.fw.winOf(cell);
        if (kind === 'middle') { if (win && /^(mod|ammo)\./.test(src)) this.fw.openPart(win.item, src.startsWith('mod.') ? idx : AMMO_SLOT); else this.raid.invAction('detail', src, idx); }
        else if (kind === 'primary' && cell.dataset.install != null) this.raid.invAction('install', src, idx, cell.dataset.install === AMMO_SLOT ? AMMO_SLOT : +cell.dataset.install, win);
        else if (kind === 'primary' && src.startsWith('mod.') && win) { win.modSel = idx; this.renderInv(); }
        else if (kind !== 'primary' || src.startsWith(`${AMMO_SLOT}.`)) this.raid.invAction(kind, src, idx);
      },
    });
    // 詳情視窗的按鈕
    this.el.invWins.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      const win = this.fw.winOf(e.target);
      if (b && win && live()) this.raid.invAction('panel', null, 0, b.dataset.act, win);
    });
    // 滑鼠移到候選配件上：預覽裝上後的數值
    this.el.invWins.addEventListener('mouseover', (e) => {
      const win = this.fw.winOf(e.target);
      const stats = win && win.el.querySelector('.mp-stats');
      if (!this.raid || !stats || win.host || !ITEMS[win.item.id].weapon) return;
      const w = win.item;
      const c = e.target.closest(`[data-install]:not([data-install="${AMMO_SLOT}"])`);
      const it = c && this.raid.invList(c.dataset.src)?.get(+c.dataset.idx);
      const key = it ? `${c.dataset.src}${c.dataset.idx}` : '';
      if (key === win.previewKey) return;
      win.previewKey = key;
      stats.innerHTML = statsHTML(w, it ? { slot: weaponSlots(w.id)[+c.dataset.install], id: it.id } : null, win.vsItem);
    });
    $('btn-take-all').addEventListener('click', () => this.raid && this.raid.takeAll());
    $('btn-close-inv').addEventListener('click', () => this.raid && this.raid.closeInv());
  }

  bind(raid) {
    this.raid = raid;
    this.gunFlashT = 0;
    this.warmFrames = WARM_FRAMES;
    this.el.killer.classList.add('hidden');
    $('btn-take-all').classList.toggle('hidden', raid.mapInfo.id === 'opening'); // 新手關要學著自己挑
    this.el.hud.classList.add('warm');
    this.el.gunFlash.style.opacity = 0;
    this.el.sniperWarning.classList.add('hidden');
    this.el.bossStatus.classList.toggle('hidden', !raid.bossTest);
    if (raid.bossDisplay) this.el.bossStatus.textContent = `${raid.bossDisplay.name} · 外觀展示`;
    else if (raid.bossTest) this.el.bossStatus.textContent = `${raid.boss.name} ${raid.boss.hp} / ${raid.boss.maxHp}`;
    this.hints.reset();
    this.msgList = [];
    this.el.msgs.innerHTML = '';
    this.el.hud.classList.remove('hidden');
    this.el.hud.classList.toggle('story', !!raid.mapInfo.story);
    this.el.inv.classList.add('hidden');
    document.body.classList.add('in-raid');
    this.infoT = 0;
    this.map.bind(raid);
  }

  unbind() {
    clearEventBanner();
    this.hints.reset();
    this.speaker.forget();
    this.raid = null;
    this.el.hud.classList.add('hidden');
    this.el.sniperWarning.classList.add('hidden');
    this.el.inv.classList.add('hidden');
    document.body.classList.remove('in-raid');
  }

  /** 左上角訊息。同樣的內容還在畫面上時不再加一則，只重新計時並移到最下面 */
  message(text, color = '#e8e8e8') {
    const i = this.msgList.findIndex((m) => m.div.textContent === text);
    if (i >= 0) {
      const [m] = this.msgList.splice(i, 1);
      m.t = 5;
      m.div.style.color = color;
      if (m.div !== this.el.msgs.lastChild) this.el.msgs.appendChild(m.div);
      this.msgList.push(m);
      return;
    }
    const div = document.createElement('div');
    div.className = 'msg';
    div.style.color = color;
    div.textContent = text;
    this.el.msgs.appendChild(div);
    this.msgList.push({ div, t: 5 });
    while (this.msgList.length > 6) this.msgList.shift().div.remove();
  }

  /** 任務推進：提示欄顯示幾秒（內容見 hintBar.js） */
  notice(n) { this.hints.notice(n); }

  /** 隨機事件的鐘聲或號角：畫面上方的橫幅 */
  banner(b) { eventBanner(b); }

  /** 任務完成：右下角通知 */
  toast(t) { questToast(t); }

  flashDamage(amount) {
    this.dmgFlash = Math.min(1, this.dmgFlash + amount / 30);
  }

  flashGun() {
    this.gunFlashT = GUN_FLASH_TIME;
  }

  update(dt) {
    const r = this.raid;
    if (!r) return;
    const p = r.player;
    const el = this.el;
    if (this.warmFrames > 0 && --this.warmFrames === 0) el.hud.classList.remove('warm');

    // 訊息淡出
    for (let i = this.msgList.length - 1; i >= 0; i--) {
      const m = this.msgList[i];
      m.t -= dt;
      m.div.style.opacity = Math.min(1, m.t);
      if (m.t <= 0) { m.div.remove(); this.msgList.splice(i, 1); }
    }

    // 生命值
    const hpPct = (p.hp / p.maxHp) * 100;
    el.hpBar.style.width = `${hpPct}%`;
    el.hpBar.parentElement.parentElement.classList.toggle('low', hpPct <= LOW_HP);
    el.hpText.textContent = Math.ceil(p.hp);

    // 體力：力竭時變紅，回復到能再跑才恢復
    el.staminaBar.style.width = `${p.stamina * 100}%`;
    el.staminaBar.classList.toggle('winded', p.winded);

    // 魔力與符文
    const rb = p.runes;
    el.manaBar.style.width = `${(rb.mana / rb.maxMana) * 100}%`;
    el.manaText.textContent = Math.floor(rb.mana);
    // 持續中的效果剩餘秒數顯示在對應的格子上
    const buffLeft = (def) => (def.bossSummon ? r.summons.remaining(def.bossSummon) : def === RUNES.reveal ? r.revealT
      : def === RUNES.mend && p.mend ? p.mend.left / p.mend.rate : 0);
    const runes = rb.slots.map((it, i) => {
      const def = rb.defOf(i);
      if (!def) return '';
      const cd = rb.cd[i], buff = buffLeft(def);
      const cls = rb.aim === i ? 'aiming' : buff > 0 ? 'active buff' : cd > 0 ? 'cooling' : rb.mana < def.mana ? 'nomana' : 'ready';
      return skillCell(RUNE_KEY_NAMES[i], def.bossSummon ? 'summon' : idOf(RUNES, def), def.name, cls, { mana: def.mana, left: cd > 0 ? cd : buff });
    });
    // 跟著武器變的招式往左長，換武器時其他格子不會移動
    const cw = p.weapon, arms = [];
    if (cw?.def.bladeParry) {
      const cd = p.parryCooldown;
      arms.push(skillCell('右鍵', 'parry', '刀返', p.parry ? 'active buff' : cd > 0 ? 'cooling' : 'ready', { left: cd }));
    }
    if (cw?.def.aimShot) arms.push(skillCell('右鍵', 'aim', '瞄準射擊', p.aiming ? 'active buff' : 'ready'));
    const eng = p.engrave;
    if (eng) {
      const flow = p.flow && p.flow.def === eng ? p.flow.t : 0;
      const cls = flow > 0 || p.spell || cw.melee?.cast ? 'active buff' : rb.mana < eng.mana ? 'nomana' : 'ready';
      arms.push(skillCell('Q', idOf(ENGRAVES, eng), eng.name, `engrave ${cls}`, { mana: eng.mana, left: flow }));
    }
    const alt = !eng && cw?.def.alt;
    if (alt) {
      // 沒有冷卻的（刺刀）只剩打完這一下的零頭，不顯示；別把槍留下的冷卻還是要顯示
      const rest = alt.cooldown ? 0 : alt.windup + alt.recover;
      const cd = cw.melee?.alt || p.altCooldown <= rest ? 0 : p.altCooldown;
      arms.push(skillCell('Q', alt.glyph, alt.name, cw.melee?.alt ? 'active buff' : cd > 0 ? 'cooling' : 'ready', { left: cd }));
    }
    setMarkup(el.runes, `<div class="arms">${arms.join('')}</div>${runes.join('')}`);
    // 位移技能：每次一段，用掉的那段隨冷卻補滿，滿了才亮
    const sk = p.skill;
    setMarkup(el.skillHud, glyph(sk.id) + Array.from({ length: sk.maxCharges }, (_, i) => {
      const on = i < sk.charges, k = on ? 1 : sk.def.refillAll || i === sk.charges ? 1 - sk.cdK : 0;
      return `<span class="bar"><i class="${on ? 'on' : ''}" style="width:${(k * 100).toFixed(1)}%"></i></span>`;
    }).join(''));
    // BUFF／DEBUFF
    setMarkup(el.buffs, p.status.summary().map((e) => `<div class="buff ${e.def.type}" style="--c:${e.def.color}" title="${e.def.name}：${e.def.desc}">`
      + `<b>${e.def.icon}</b>${e.stacks > 1 ? `<span>×${e.stacks}</span>` : ''}<i>${e.left.toFixed(1)}</i></div>`).join(''));
    el.runeAim.classList.toggle('hidden', !rb.aiming);
    if (rb.aiming) el.runeAim.textContent = AIM_HINT[rb.aimDef?.type] || '左鍵確認 · 右鍵取消';

    // 快捷欄：都還沒指定就不顯示
    el.hotbar.classList.toggle('hidden', !p.bag.items().some((it) => it.hot));
    setMarkup(el.hotbar, hotbarHTML(p.bag.items()));

    // 盔甲耐久
    setMarkup(el.armorHud, p.armor.map((it, i) => {
      const slot = ARMOR_SLOTS[i];
      if (!it) return `<span class="ap none">${glyph(slot)}</span>`;
      return `<span class="ap ${durState(it)}" title="${ARMOR[it.id].name}">${glyph(slot)}<span class="bar">${durBar(it)}</span></span>`;
    }).join(''));

    // 武器
    const w = p.weapon;
    if (w) {
      el.wName.textContent = ITEMS[w.id].name;
      const stock = p.ammoFor(w), reserve = stock === Infinity ? '∞' : stock; // 藏身處的彈藥無限
      const ammoName = w.def.ammo ? `<span class="ammo-name">${ITEMS[w.ammoId].name}・穿甲 ${ITEMS[w.ammoId].ammo.pen} <small>[B]</small></span>` : '';
      if (w.kind === 'melee') setMarkup(el.wAmmo, p.aiming ? `<b>∞</b><span class="ammo-name">穿甲 ${w.def.aimShot.pen}</span>` : '<span class="melee">近戰</span>');
      else if (w.jammed) setMarkup(el.wAmmo, `<span class="jammed">${jamName(w.def)}</span>${ammoName}`);
      else if (w.reloading) setMarkup(el.wAmmo, `<span class="reloading">${w.swapping ? `換成 ${ITEMS[w.swapTo].name}…` : `裝填中…${w.def.reloadEach ? ` ${w.mag}/${w.def.mag}` : ''}`}</span>${ammoName}`);
      else if (w.kind === 'bow') setMarkup(el.wAmmo, `<b class="${reserve === 0 ? 'empty' : ''}">${reserve}</b> <small>支</small>${ammoName}`);
      else setMarkup(el.wAmmo, `<b class="${w.mag === 0 ? 'empty' : ''}">${w.mag}</b> <small>/ ${reserve}</small>${ammoName}`);
    } else {
      el.wName.textContent = '空手';
      setMarkup(el.wAmmo, '—');
    }
    setMarkup(el.wSlots, p.weapons
      .map((it, i) => `<span class="${i === p.cur ? 'on' : ''} ${it ? hasDur(it) ? durState(it) : '' : 'none'}"${it ? ` title="${ITEMS[it.id].name}"` : ''}><b>${i + 1}</b>${it ? iconHTML(it) : ''}</span>`)
      .join(''));

    // 上方中間：戰局是現在幾點，Boss 戰模擬是剩餘時間
    const t = Math.max(0, Math.ceil(r.time)), timed = t < Infinity;
    if (r.clock != null) el.timer.textContent = r.events?.sky ? '血色長夜' : clockText(r.clock);
    else if (timed) el.timer.textContent = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    el.timer.classList.toggle('danger', t <= LAST_CALL);
    this.infoT = r.input.wasPressed('KeyO') && !r.invOpen ? INFO_TIME : Math.max(0, this.infoT - dt);
    el.timer.classList.toggle('on', (r.clock != null && this.infoT > 0) || (timed && (this.infoT > 0 || t <= LAST_CALL)));
    el.extracts.classList.toggle('on', this.infoT > 0);
    if (r.bossTest && r.boss) {
      const b = r.boss;
      const detail = b.dead ? '已擊敗' : b.staggerT > 0 ? '硬直' : b.weapon?.reloading ? '裝填' : b.retreating ? '後撤射擊' :
        b.route?.kind === 'cover' ? '退入掩體' : b.route?.kind === 'angle' ? '換射角' :
        b.state === 'search' ? '搜索／返回' : b.state === 'patrol' ? '巡邏' : '交戰';
      el.bossStatus.textContent = `${b.name} ${Math.max(0, Math.ceil(b.hp))} / ${b.maxHp} · ${detail}`;
    }

    if (this.infoT > 0) this.updateInfo();

    // 提示列
    let prompt = null, prog = 0;
    if (!p.alive) prompt = null;
    else if (r.extractZone) { prompt = `撤離中… ${Math.max(0, EXTRACT_TIME - r.extractT).toFixed(1)}s`; prog = r.extractT / EXTRACT_TIME; }
    else if (p.heal) { prompt = ITEMS[p.heal.id].name; prog = p.heal.progress; }
    else if (w?.clearing) { prompt = `排除${jamName(w.def)}…`; prog = w.clearProgress; }
    else if (w && w.reloading) { prompt = w.swapping ? `換成 ${ITEMS[w.swapTo].name}…` : '裝填中…'; prog = w.reloadProgress; }
    else if (w && w.kind === 'bow' && w.draw > 0) { prompt = w.drawK >= 1 ? '拉滿！' : '拉弓…'; prog = w.drawK; }
    el.prompt.classList.toggle('hidden', !prompt);
    if (prompt) {
      el.promptText.textContent = prompt;
      el.promptBar.parentElement.style.visibility = prog > 0 ? 'visible' : 'hidden';
      el.promptBar.style.width = `${Math.min(1, prog) * 100}%`;
      el.promptBar.classList.toggle('healing', !r.extractZone && !!p.heal?.opened); // 打開了、開始回血
      el.promptBar.classList.toggle('full', prompt === '拉滿！');
    }

    this.updateActions(!!prompt);
    this.updateAmmoPick(p, !!prompt);
    if (r.invOpen) this.updateAmmoLoad(w);
    const speech = !r.invOpen && r.dialogue.speech();
    el.speech.classList.toggle('hidden', !speech);
    el.hud.classList.toggle('talking', !!speech); // 對話框占住畫面下方，其他面板先收起來
    this.speaker.update(dt, speech);
    if (speech) setMarkup(el.speech, `<b>${speech.name}</b><p>${speech.text}</p>`);

    // 新手引導與任務進度
    this.hints.update(dt, r, { quiet: !!speech || document.body.classList.contains('cinema'), actions: p.ammoPick ? el.ammoPick : el.actions });

    // 陣亡：被誰、用什麼擊倒
    const by = !r.arena && !p.alive && (!r.killCam || r.killCam.revealed) ? r.killedBy : null;
    if (by) setMarkup(el.killer, killerHTML(by));
    el.killer.classList.toggle('hidden', !by);

    // 受傷暗角
    this.dmgFlash = Math.max(0, this.dmgFlash - dt * 1.5);
    const low = r.killCam?.arrived ? 0 : p.hp < 30 ? 0.35 + Math.sin(r.elapsed * 5) * 0.1 : 0;
    el.vignette.style.opacity = Math.min(1, this.dmgFlash + low);
    el.gunFlash.style.opacity = (this.gunFlashT / GUN_FLASH_TIME) ** 2;
    this.gunFlashT = Math.max(0, this.gunFlashT - dt);

    this.updateSniperWarning();
    const { x, y } = r.input.mouse;
    el.crosshair.style.transform = `translate(${x}px, ${y}px)`;
    // 準星：四條線的間距 = 子彈在準星距離上可能偏離的範圍（近戰、空手固定）
    const ranged = !!w && (w.kind !== 'melee' || (w.canAim && p.aimK > 0));
    const gap = ranged ? Math.min(140, 3 + r.spreadPixels(p.spreadOf(w))) : 5;
    el.crosshair.style.setProperty('--g', `${gap.toFixed(1)}px`);
    this.critFlash = Math.max(0, this.critFlash - dt);
    el.crosshair.classList.toggle('crit', this.critFlash > 0);
    const drawFull = w?.kind === 'bow' && w.drawK >= 1;
    this.drawFlash = drawFull && !this.drawFull ? DRAW_FLASH_TIME : Math.max(0, this.drawFlash - dt);
    this.drawFull = drawFull;
    const drawn = this.drawFlash > 0 && this.critFlash <= 0;
    el.crosshair.classList.toggle('drawn', drawn);
    el.crosshair.classList.toggle('target', (ranged || !!w?.def.bladeParry) && !!r.aimTarget && this.critFlash <= 0 && !drawn);
    el.crosshair.classList.toggle('hidden', r.invOpen || !p.alive);
    // 換彈、排除啞火：準心換成環形進度條
    const reloading = !!w && (w.reloading || w.clearing);
    el.crosshair.classList.toggle('reloading', reloading);
    if (reloading) el.crosshairRl.style.setProperty('--p', (w.clearing ? w.clearProgress : w.reloadProgress).toFixed(3));
    // 瞄準時的準心樣式由瞄具決定（沒裝瞄具 = 四條線）
    const rt = ranged && p.aimK > 0.5 ? w.def.reticle : 'lines';
    if (rt !== this.reticle) {
      el.crosshair.classList.remove(`rt-${this.reticle}`);
      el.crosshair.classList.add(`rt-${rt}`);
      this.reticle = rt;
    }

    updateEventBanner(dt);
    this.map.update(dt);
    if (r.invOpen) this.updateSearchBar();
    if (this.invDirty && r.invOpen) this.renderInv();
    this.invDirty = false;
  }

  /** 右上角：特殊行動、撤離點方向（畫面上方 = -Z）、任務目標 */
  updateInfo() {
    const r = this.raid, p = r.player;
    const op = r.operations?.hud(), events = r.events?.hud() ?? [];
    setMarkup(this.el.extracts, events.map((ev) => `<div class="op ${ev.tone}"><b>${ev.name}</b>
      <div>${ev.text}${ev.left != null ? ` <b>${Math.floor(ev.left / 60)}:${String(ev.left % 60).padStart(2, '0')}</b>` : ''}</div></div>`).join('') + (op ? `<div class="op"><b>特殊行動・${op.name}</b> <small>${op.step}</small>
      <div>${op.text} ${op.count}${op.left != null ? ` <b>${Math.floor(op.left / 60)}:${String(op.left % 60).padStart(2, '0')}</b>` : ''}</div></div>` : '')
      + r.extracts.map((ex) => {
      if (ex.closed) return `<div class="ex closed">${ex.name} 關閉中</div>`;
      const dx = ex.pos.x - p.pos.x, dz = ex.pos.z - p.pos.z;
      const d = Math.hypot(dx, dz);
      const a = Math.atan2(dx, -dz) + r.view.yaw; // 箭頭是畫面上的方向
      const arrow = ARROWS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
      return `<div class="ex"${ex.to ? ` style="color:${TRANSIT_COLOR}"` : ''}><span class="arrow">${arrow}</span> ${ex.name} <b>${Math.round(d)}m</b>${ex.to ? `<div class="need">前往${mapInfo(ex.to).name}</div>` : ''}${ex.keys && !r.world.connected(r.spawnPos, ex.pos) ? `<div class="need">需要${keyNames(ex.keys)}</div>` : ''}</div>`;
    }).join('') + (r.quests ? r.quests.lines().map((q) =>
      `<div class="qline ${q.done ? 'done' : ''}">${q.title}：${q.text} <b>${q.done ? '✔' : `${q.cur}/${q.need}`}</b></div>`).join('') : ''));
  }

  // 只把玩家附近的末段預警畫在視野合成之外，避免細線被陰影吞掉。
  updateSniperWarning() {
    const r = this.raid, el = this.el.sniperWarning;
    const warning = r.player.alive ? r.bosses.find((boss) => boss.playerAimWarning)?.playerAimWarning : null;
    el.classList.toggle('hidden', !warning);
    if (!warning) return;
    _warningStart.copy(warning.from).project(r.camera);
    _warningEnd.copy(warning.to).project(r.camera);
    const x = (_warningStart.x + 1) * innerWidth / 2;
    const y = (1 - _warningStart.y) * innerHeight / 2;
    const dx = (_warningEnd.x - _warningStart.x) * innerWidth / 2;
    const dy = (_warningStart.y - _warningEnd.y) * innerHeight / 2;
    el.style.width = `${Math.max(3, Math.hypot(dx, dy))}px`;
    el.style.transform = `translate(${x}px, ${y - 1.5}px) rotate(${Math.atan2(dy, dx)}rad)`;
  }

  /** 互動清單：選中的那一項標 E，超過 ACTION_ROWS 項時只顯示選中項附近 */
  updateActions(raised) {
    const { list, sel, holding, progress } = this.raid.interactions, el = this.el.actions;
    const show = !!sel && !this.raid.player.ammoPick; // 選彈藥時滾輪歸彈藥清單用
    el.classList.toggle('hidden', !show);
    if (!show) return;
    const n = list.length, from = Math.max(0, Math.min(list.indexOf(sel) - (ACTION_ROWS >> 1), n - ACTION_ROWS));
    setMarkup(el, list.slice(from, from + ACTION_ROWS).map((a) => `<div class="act ${a === sel ? 'on' : ''} ${a.ok ? '' : 'no'}">`
      + `<kbd>${a === sel ? (a.hold && a.ok ? '按住 E' : 'E') : ''}</kbd><span>${a.text}</span>${a.note ? `<small>${a.note}</small>` : ''}</div>`).join('')
      + (n > ACTION_ROWS ? `<div class="tip">共 ${n} 項</div>` : ''));
    el.classList.toggle('raised', raised);
    el.classList.toggle('holding', !!holding);
    el.style.setProperty('--k', progress.toFixed(3));
  }

  /** 按 B 打開的彈藥清單 */
  updateAmmoPick(p, raised) {
    const { ammoPick: pick } = p, el = this.el.ammoPick;
    el.classList.toggle('hidden', !pick);
    if (!pick) return;
    const { w } = pick, kinds = p.ammoKinds(w);
    setMarkup(el, kinds.map((id) => {
      const n = p.bag.count(id), loaded = id === w.ammoId;
      return `<div class="act ${id === pick.id ? 'on' : ''} ${n ? '' : 'no'}"><kbd>${id === pick.id ? 'B' : ''}</kbd><span>${ITEMS[id].name}</span>`
        + `<em>${ammoTip(ITEMS[id].ammo)}</em><small>${loaded ? (w.usesMag ? `槍內 ${w.mag}・` : '使用中・') : ''}剩 ${n === Infinity ? '∞' : n}</small></div>`;
    }).join('') + `<div class="tip">${kinds.length > 1 ? '滑鼠滾輪選擇 · B 或左鍵換上 · 右鍵取消' : '身上沒有其他種類的彈藥'}</div>`);
    el.classList.toggle('raised', raised);
  }

  /** 詳情視窗的彈匣格：手上武器換彈的進度 */
  updateAmmoLoad(w) {
    for (const win of this.fw.wins) {
      const bar = win.el.querySelector('.ammo-load');
      if (bar) bar.firstChild.style.width = win.item === w?.item && w.reloading ? `${w.reloadProgress * 100}%` : '0';
    }
  }

  // ---------- 背包 ----------
  openInv({ showQuests = false } = {}) {
    this.quests.open(showQuests);
    this.el.inv.classList.remove('hidden');
    this.renderInv();
  }
  closeInv() { this.dd.cancel(); this.help.close(); this.el.inv.classList.add('hidden'); }

  renderInv() {
    const r = this.raid;
    if (!r) return;
    const p = r.player, { needs } = r;
    const el = this.el;
    const open = (it) => this.fw.has(it);
    const act = (it) => (it && open(it) ? 'active' : '');
    r.tidyHot();
    el.invWeapons.innerHTML = weaponCells(p.weapons, 'weapon', p.cur, act);
    el.invArmor.innerHTML = armorCells(p.armor, p.backpack, 'armor', 'packslot', act);
    el.invRunes.innerHTML = p.runes.slots.map((it, i) => itemCell(it, 'rune', i, { emptyLabel: `符文 ${RUNE_KEY_NAMES[i]}`, cls: act(it) })).join('');
    el.invPockets.innerHTML = gridHTML(p.pockets, 'pocket', { needs, active: open, hot: true });
    const pack = p.bag.pack;
    const worn = r.wornSearch(); // 身上沒搜完的背包：眼前的容器搜完才輪到
    el.invBag.innerHTML = pack ? gridHTML(pack, 'pack', { needs, active: open, hot: true, revealed: r.revealedItem, searching: worn }) : '<p class="dim small">沒有背包：只有口袋能放東西</p>';
    el.invBagInfo.textContent = pack ? `${ITEMS[p.backpack.id].name} ${pack.usedCells()}/${pack.cells}${worn ? '（搜索中…）' : ''}` : '';
    const vault = boxGrid(p.vault);
    el.invVault.innerHTML = vault ? gridHTML(vault, 'vault', { needs, active: open }) : '<p class="dim small">沒有裝備鐵匣</p>';
    el.invVaultInfo.textContent = vault ? `${ITEMS[p.vault.id].name} ${vault.usedCells()}/${vault.w * vault.h}` : '';
    el.invValue.textContent = `攜帶價值 $${p.carriedValue().toLocaleString()}`;
    const loot = r.lootTarget;
    el.invLootCol.classList.toggle('hidden', !loot);
    let searchOpts = { needs, active: open };
    if (loot) {
      const searching = r.nextSearchItem(loot);
      el.invLootTitle.textContent = !searching && loot.searched ? loot.label : `${loot.label}（搜索中…）`;
      // 還沒搜到的物品顯示成「?」，正在搜的那件顯示進度
      searchOpts = { needs, active: open, revealed: r.revealedItem, searching };
      const contents = gridHTML(loot.grid, 'loot', searchOpts);
      const body = loot.body;
      const bodyPack = r.invList('bodyPack')?.grid;
      el.invLoot.innerHTML = body ? `<div class="gear-cols"><div class="gear-l">
        <h3>武器</h3>
        <div class="grid wslots">${weaponCells(body.weapons, 'bodyWeapon', body.heldSlot, act)}</div>
        <h3>盔甲・背包</h3>
        <div class="grid eslots">${armorCells(body.armor, body.backpack, 'bodyArmor', 'bodyPackSlot', act)}</div>
        </div><div class="gear-r"><h3>口袋</h3>
        ${contents}
        ${bodyPack ? `<h3>背包 <span class="dim">${ITEMS[body.backpack.id].name} ${bodyPack.usedCells()}/${bodyPack.cells}</span></h3>
        ${gridHTML(bodyPack, 'bodyPack', searchOpts)}` : ''}
        ${loot.overflow && !loot.overflow.isEmpty() ? `<h3>散落物品</h3>${gridHTML(loot.overflow, 'bodyOverflow', searchOpts)}` : ''}
      </div></div>` : contents;
    }
    r.revealedItem = null; // 出現動畫只播一次
    this.quests.render(r.quests);
    this.renderWins(searchOpts);
    this.updateSearchBar();
    this.dd.refresh();
  }

  /** 詳情視窗：跟隨物品目前所在的位置（不見了就關掉）；武器顯示改裝面板 */
  renderWins(searchOpts) {
    const r = this.raid, p = r.player, loot = r.lootTarget;
    for (const win of [...this.fw.wins]) {
      if (win.host) {
        const at = partPlace(win);
        if (at == null) win.host = null; // 拆下來了：當成一般物品
        else if (!r.locate(win.host)) { this.fw.close(win); continue; }
        else { this.fw.setContent(win, partHTML(win, r.modList(win.host).readonly ? null : '拆到背包')); continue; }
      }
      const it = win.item;
      const loc = r.locate(it);
      if (!loc) { this.fw.close(win); continue; }
      const base = loc.src.split('.')[0];
      const where = base === 'weapon' ? SLOT_LABELS[loc.idx] : base === 'loot' ? loot.label
        : base === 'open' ? `${holds(p.vault, this.fw.get(loc.src.slice(5)).item) ? '貼身鐵匣' : loot.label}・${ITEMS[this.fw.get(loc.src.slice(5)).item.id].name}`
        : base === 'in' ? `${WHERE[loc.src.slice(3).split('/')[0]]}・${ITEMS[loc.holder.id].name}`
        : base === 'bodyWeapon' ? `${loot.label}・${SLOT_LABELS[loc.idx]}`
        : base === 'bodyArmor' ? `${loot.label}・${ARMOR_SLOT_NAME[ARMOR_SLOTS[loc.idx]]}`
        : base === 'bodyOverflow' ? `${loot.label}・散落物品`
        : base === 'bodyPack' || base === 'bodyPackSlot' ? `${loot.label}・背包` : WHERE[base];
      const buttons = r.detailButtons(it, loc);
      const box = !!boxOf(it) && holds(p.vault, it); // 鐵匣裡的容器：可以打開格子
      win.el.classList.toggle('box-win', box && !win.info);
      const vs = compareOf(win, base, p);
      if (ITEMS[it.id].weapon) {
        const editable = base === 'weapon' || base === 'pocket' || base === 'pack';
        const detachable = !r.modList(it).readonly;
        const slots = weaponSlots(it.id);
        win.modSel = clampModSel(win.modSel, it.id);
        const key = slots[win.modSel];
        const candidates = editable && key ? modCandidates(it.id, key, r.nestRoots()) : [];
        this.fw.setContent(win, modPanelHTML({ item: it, where, editable, detachable, sel: win.modSel, candidates, buttons, vs, modSrc: `mod.${win.id}`,
          loadable: base === 'weapon', loadHint: '裝備到身上才能裝填', ammoChoices: ammoChoices(it, [['pocket', p.pockets], ['pack', p.bag.pack]]) }), () => reserveStats(win, key, candidates));
      } else if (box && !win.info) {
        this.fw.setContent(win, boxHTML(it, boxGrid(it), `open.${win.id}`, { needs: r.needs, active: (x) => this.fw.has(x) }));
      } else {
        const inner = packOf(it) && it === p.backpack ? '<p class="dim small">內容物在左邊的「背包」欄</p>'
          : base === 'bodyPackSlot' ? `<p class="dim small">內容物在${loot.kind === 'grave' ? '墓碑' : '屍體'}的「背包」欄</p>`
          : packOf(it) && (base === 'loot' || base === 'bodyOverflow') ? packInnerHTML(it, packGrid(it), `open.${win.id}`, searchOpts) : '';
        this.fw.setContent(win, detailHTML(it, { where, buttons, inner, vs, needs: r.needs, flip: box }));
      }
      if (boxOf(it) && !win.fitted) { win.fitted = true; this.fw.fit(win); } // 鐵匣在畫面下方，視窗要拉回畫面內
      win.previewKey = '';
    }
  }

  updateSearchBar() {
    const width = `${this.raid.searchProgress * 100}%`;
    for (const bar of this.el.inv.querySelectorAll('.search-bar i')) bar.style.width = width;
  }
}
