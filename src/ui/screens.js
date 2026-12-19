import { STASH_SLOTS, BAG_SLOTS } from '../config.js';
import { ARMOR_SLOT_NAME, ARMOR_SLOTS, armorFits, armorIndex, repairCost, repair } from '../data/armor.js';
import { ITEMS, SHOP, buyPrice, makeItem, itemValue, WEAPON_IDS, AMMO_IDS, ARMOR_IDS, RUNE_ITEM_IDS, ENGRAVE_ITEM_IDS, MOD_ITEM_IDS, slotsFor, fitsSlot, modFits, modSlotOf, weaponSlots, effectiveDef } from '../data/items.js';
import { RUNE_KEY_NAMES } from '../data/runes.js';
import { SKILLS, SKILL_IDS } from '../game/skills.js';
import { MAPS, DEFAULT_MAP } from '../data/maps/index.js';
import { Inventory } from '../core/inventory.js';
import { canMoveItem, moveItem, transfer, invList, weaponModList, itemDropTarget } from '../core/slots.js';
import { writeSave, defaultSave } from '../core/save.js';
import { fmt } from '../core/util.js';
import { itemCell } from './itemCell.js';
import { DragDrop } from './dragdrop.js';
import { modPanelHTML, statsHTML } from './modPanel.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['menu', 'boss-sim', 'stash', 'result', 'pause'];
const SLOT_LABELS = ['主武器 1', '主武器 2', '短武器'];
const RESTOCK_AMMO = 80; // 補齊時每種彈藥補到的數量

export function showScreen(name) {
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== name);
}

/**
 * 倉庫畫面：整理裝備、改裝、買賣、出發。
 * 欄位：stash 倉庫 / bag 背包 / weapon 出戰武器 / armor 盔甲（0 胸甲、1 頭盔）/ rune 符文手環 / mod 改裝面板的配件槽 / shop 商店（拖進去 = 出售）
 */
export class StashScreen {
  constructor(getSave, setSave, onDeploy) {
    this.getSave = getSave;
    this.setSave = setSave;
    this.onDeploy = onDeploy;
    this.modPanel = null; // 改裝面板打開的武器
    this.modSel = 0;
    const root = $('stash');

    this.dd = new DragDrop(root, {
      canDrag: (src, idx) => src !== 'shop' && !!this.list(this.ctx(), src)?.get(idx),
      canDrop: (src, idx, dst, didx) => this.canDrop(src, idx, dst, didx),
      drop: (src, idx, dst, didx) => this.mutate((c) => this.drop(c, src, idx, dst, didx)),
      dropOutside: () => {},
      isOutside: () => false,
      click: (kind, src, idx, cell) => {
        if (kind === 'primary' && cell.dataset.install != null) this.mutate((c) => this.install(c, src, idx, +cell.dataset.install));
        else if (kind === 'primary' && src === 'mod') { this.modSel = idx; this.render(); }
        else this.mutate((c) => this.action(c, kind, src, idx));
      },
    });
    // 改裝面板的按鈕、數值預覽
    const panel = $('stash-mod');
    panel.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (b) this.mutate((c) => this.panelAction(c, b.dataset.act));
    });
    panel.addEventListener('mouseover', (e) => {
      const cell = e.target.closest('[data-install]');
      const stats = panel.querySelector('.mp-stats');
      if (!this.modPanel || !stats) return;
      const it = cell && this.list(this.ctx(), cell.dataset.src)?.get(+cell.dataset.idx);
      const key = it ? `${cell.dataset.src}${cell.dataset.idx}` : '';
      if (key === this.previewKey) return;
      this.previewKey = key;
      stats.innerHTML = statsHTML(this.modPanel, it ? { slot: weaponSlots(this.modPanel.id)[+cell.dataset.install], id: it.id } : null);
    });

    // 位移技能選擇
    $('skill-select').addEventListener('click', (e) => {
      const card = e.target.closest('[data-skill]');
      if (!card) return;
      const save = this.getSave();
      save.skill = card.dataset.skill;
      writeSave(save);
      this.render();
    });
    // 地圖選擇
    $('map-select').addEventListener('click', (e) => {
      const card = e.target.closest('[data-map]');
      if (!card) return;
      const save = this.getSave();
      save.map = card.dataset.map;
      writeSave(save);
      this.render();
    });
    // Demo：補齊所有武器、符文、刻印、配件與彈藥（免費）
    $('btn-restock').addEventListener('click', () => this.mutate(({ stash, bag, weapons, runes }) => {
      const all = [...stash.slots, ...bag.slots, ...weapons, ...runes].filter(Boolean);
      const owned = new Set([...all, ...all.flatMap((it) => Object.values(it.mods || {}))].filter(Boolean).map((it) => it.id));
      let added = 0;
      for (const id of WEAPON_IDS) if (!owned.has(id) && stash.add(makeItem(id)) === 0) added++;
      const armor = this.getSave().loadout.armor || [];
      for (const it of armor) if (it) owned.add(it.id);
      for (const id of [...RUNE_ITEM_IDS, ...ENGRAVE_ITEM_IDS, ...MOD_ITEM_IDS, ...ARMOR_IDS]) if (!owned.has(id)) stash.add(makeItem(id));
      for (const id of AMMO_IDS) {
        const need = RESTOCK_AMMO - stash.count(id);
        if (need > 0) stash.add(makeItem(id, need));
      }
      this.flash(added ? `補齊了 ${added} 把武器與彈藥` : '武器已齊全，彈藥已補滿');
    }));

    // 修理：倉庫、背包、身上所有損壞的盔甲（先修身上的；錢不夠就修到不夠為止）
    $('btn-repair').addEventListener('click', () => this.mutate((c) => {
      let n = 0, spent = 0, short = false;
      for (const it of this.damagedArmor(c)) {
        const cost = repairCost(it);
        if (c.save.money < cost) { short = true; continue; }
        c.save.money -= cost;
        spent += cost;
        repair(it);
        n++;
      }
      this.flash(n ? `修好 ${n} 件盔甲，花費 $${fmt(spent)}${short ? '（資金不足，還有沒修的）' : ''}` : short ? '資金不足' : '沒有需要修理的盔甲');
    }));
    $('btn-deploy').addEventListener('click', () => this.onDeploy());
    $('btn-bag-to-stash').addEventListener('click', () => this.mutate(({ stash, bag }) => {
      for (let i = 0; i < bag.size; i++) stash.moveFrom(bag, i);
    }));
    $('btn-sell-loot').addEventListener('click', () => this.mutate(({ stash, save }) => {
      let total = 0;
      stash.slots.forEach((it, i) => {
        if (it && ITEMS[it.id].cat === 'loot') { total += itemValue(it); stash.slots[i] = null; }
      });
      save.money += total;
      this.flash(total ? `賣出雜物，獲得 $${fmt(total)}` : '沒有可賣的雜物');
    }));
    $('btn-sort').addEventListener('click', () => this.mutate(({ stash }) => stash.sort()));
    $('btn-reset').addEventListener('click', () => {
      if (!confirm('確定要清除存檔重新開始？')) return;
      this.setSave(defaultSave());
      writeSave(this.getSave());
      this.modPanel = null;
      this.render();
    });
  }

  /** 存檔包成 Inventory（直接用存檔裡的物品物件，不複製） */
  ctx() {
    const save = this.getSave();
    const runes = save.loadout.runes || (save.loadout.runes = [null, null, null]);
    const armor = save.loadout.armor || (save.loadout.armor = [null, null]);
    return {
      save,
      armor,
      stash: new Inventory(STASH_SLOTS, save.stash),
      bag: new Inventory(BAG_SLOTS, save.loadout.bag),
      weapons: save.loadout.weapons,
      runes,
    };
  }

  /** 操作存檔，完成後寫回並重畫 */
  mutate(fn) {
    const c = this.ctx();
    fn(c);
    c.save.stash = c.stash.slots.slice();
    c.save.loadout.bag = c.bag.slots.slice();
    writeSave(c.save);
    this.render();
  }

  list(c, src) {
    switch (src) {
      case 'stash': return invList(c.stash);
      case 'bag': return invList(c.bag);
      case 'weapon': return {
        get: (i) => c.weapons[i] || null,
        set: (i, it) => { c.weapons[i] = it; },
        accepts: (it, i) => fitsSlot(it.id, i),
      };
      case 'rune': return {
        get: (i) => c.runes[i] || null,
        set: (i, it) => { c.runes[i] = it; },
        accepts: (it) => ITEMS[it.id].cat === 'rune',
      };
      case 'armor': return {
        get: (i) => c.armor[i] || null,
        set: (i, it) => { c.armor[i] = it; },
        accepts: (it, i) => armorFits(it.id, i),
      };
      case 'mod': return this.modPanel && this.modList(c, this.modPanel);
    }
    return null;
  }

  /** 所有需要修理的盔甲（身上的排前面） */
  damagedArmor(c) {
    return [...c.armor, ...c.bag.slots, ...c.stash.slots].filter((it) => it && ITEMS[it.id].armor && repairCost(it) > 0);
  }

  /** 武器 w 的配件槽；彈匣超過新容量的彈藥退回倉庫（滿了放背包） */
  modList(c, w) {
    return weaponModList(w, () => {
      const def = effectiveDef(w);
      if (def.mag && w.mag > def.mag) {
        const ammo = w.ammo || def.ammo;
        const left = c.stash.add(makeItem(ammo, w.mag - def.mag));
        if (left) c.bag.add(makeItem(ammo, left));
        w.mag = def.mag;
      }
    }, { swapFallback: c.stash.slots.includes(null) ? c.stash : c.bag });
  }

  canDrop(src, idx, dst, didx) {
    if (src === dst && idx === didx) return false;
    const c = this.ctx();
    const from = this.list(c, src);
    const a = from && from.get(idx);
    if (dst === 'shop') return !!a; // 出售
    const [to, ti] = itemDropTarget(this.list(c, dst), didx, a, (w) => this.modList(c, w));
    return canMoveItem(from, idx, to, ti);
  }

  drop(c, src, idx, dst, didx) {
    if (dst === 'shop') { this.sell(c, src, idx); return; }
    const from = this.list(c, src);
    const [to, ti] = itemDropTarget(this.list(c, dst), didx, from?.get(idx), (w) => this.modList(c, w));
    if (!moveItem(from, idx, to, ti)) this.flash('放不進這裡');
  }

  sell(c, src, idx) {
    const l = this.list(c, src);
    const it = l && l.get(idx);
    if (!it) return;
    const v = itemValue(it);
    c.save.money += v;
    l.set(idx, null);
    this.flash(`賣出 ${ITEMS[it.id].name}，獲得 $${fmt(v)}`);
  }

  /** 改裝面板的候選配件：裝進第 slotIdx 槽 */
  install(c, src, idx, slotIdx) {
    if (this.modPanel) moveItem(this.list(c, src), idx, this.list(c, 'mod'), slotIdx);
  }

  /** 配件快速安裝：優先出戰武器的空槽，否則換掉第一把能裝的 */
  quickInstall(c, src, idx) {
    const it = this.list(c, src).get(idx);
    const slot = modSlotOf(it.id);
    const fits = c.weapons.filter((w) => w && modFits(it.id, w.id));
    const w = fits.find((x) => !(x.mods && x.mods[slot])) || fits[0];
    if (!w) return false;
    moveItem(this.list(c, src), idx, this.modList(c, w), weaponSlots(w.id).indexOf(slot));
    this.flash(`${ITEMS[it.id].name}裝在${ITEMS[w.id].name}上`);
    return true;
  }

  /** 武器放進出戰欄：有空的對應欄位就放，否則和第一個對應欄位交換 */
  equipWeapon(c, src, idx) {
    const it = this.list(c, src).get(idx);
    const slots = slotsFor(it.id);
    const s = slots.find((i) => !c.weapons[i]) ?? slots[0];
    moveItem(this.list(c, src), idx, this.list(c, 'weapon'), s);
  }

  /** 點擊。primary 左鍵 / secondary 右鍵（移動） */
  action(c, kind, src, idx) {
    const { save, stash, bag } = c;
    if (src === 'shop') {
      const s = SHOP[idx];
      const price = buyPrice(s);
      if (save.money < price) { this.flash('資金不足'); return; }
      if (stash.add(makeItem(s.id, s.qty)) > 0) { this.flash('倉庫已滿'); return; }
      save.money -= price;
      this.flash(`購買 ${ITEMS[s.id].name}${s.qty > 1 ? ' ×' + s.qty : ''}`);
      return;
    }
    const l = this.list(c, src);
    const it = l && l.get(idx);
    if (!it) return;
    const cat = ITEMS[it.id].cat;
    // 左鍵點武器：打開改裝面板
    if (cat === 'weapon' && kind === 'primary') { this.modPanel = it; this.modSel = 0; return; }
    if (src === 'stash') {
      if (cat === 'weapon') { this.equipWeapon(c, src, idx); return; }
      if (cat === 'rune') {
        const s = c.runes.findIndex((r) => !r);
        if (s >= 0) { moveItem(l, idx, this.list(c, 'rune'), s); return; }
      }
      if (cat === 'armor') { moveItem(l, idx, this.list(c, 'armor'), armorIndex(it.id)); return; }
      if (modSlotOf(it.id) && this.quickInstall(c, src, idx)) return;
      if (!transfer(l, idx, bag)) this.flash('背包已滿');
    } else if (src === 'bag' && cat === 'weapon') {
      this.equipWeapon(c, src, idx);
    } else if (src === 'bag' && cat === 'armor') {
      moveItem(l, idx, this.list(c, 'armor'), armorIndex(it.id));
    } else if (src === 'bag' || src === 'weapon' || src === 'rune' || src === 'mod' || src === 'armor') {
      if (!transfer(l, idx, stash)) this.flash('倉庫已滿');
    }
  }

  panelAction(c, act) {
    const w = this.modPanel;
    if (act === 'close' || !w) { this.modPanel = null; return; }
    const loc = this.locate(c, w);
    if (!loc) return;
    if (act === 'equip') this.equipWeapon(c, loc.src, loc.idx);
    else if (act === 'unequip' && !transfer(this.list(c, 'weapon'), loc.idx, c.stash)) this.flash('倉庫已滿');
  }

  /** 武器現在在哪一格 */
  locate(c, w) {
    const wi = c.weapons.indexOf(w);
    if (wi >= 0) return { src: 'weapon', idx: wi };
    const si = c.stash.slots.indexOf(w);
    if (si >= 0) return { src: 'stash', idx: si };
    const bi = c.bag.slots.indexOf(w);
    if (bi >= 0) return { src: 'bag', idx: bi };
    return null;
  }

  flash(text) {
    const el = $('stash-toast');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  renderModPanel(c) {
    const el = $('stash-mod');
    const w = this.modPanel;
    const loc = w && this.locate(c, w);
    $('shop-area').classList.toggle('hidden', !!loc);
    if (!loc) {
      this.modPanel = null;
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    const where = loc.src === 'weapon' ? SLOT_LABELS[loc.idx] : loc.src === 'stash' ? '倉庫' : '背包';
    const buttons = [loc.src === 'weapon' ? { act: 'unequip', label: '卸到倉庫' } : { act: 'equip', label: '裝備' }, { act: 'close', label: '關閉' }];
    const slots = weaponSlots(w.id);
    this.modSel = Math.min(this.modSel, Math.max(0, slots.length - 1));
    const key = slots[this.modSel];
    const candidates = [];
    if (key) {
      for (const src of ['bag', 'stash']) {
        c[src].slots.forEach((it, i) => { if (it && modFits(it.id, w.id, key)) candidates.push({ src, idx: i, item: it }); });
      }
    }
    el.innerHTML = modPanelHTML({ item: w, where, editable: true, sel: this.modSel, candidates, buttons });
    el.classList.remove('hidden');
    this.previewKey = '';
  }

  render() {
    const c = this.ctx();
    const save = c.save;
    const st = save.stats;
    $('stash-money').textContent = `$${fmt(save.money)}`;
    $('stash-stats').textContent = `出擊 ${st.raids}｜撤離 ${st.extracted}｜陣亡 ${st.deaths}｜擊殺 ${st.kills}`;
    const open = this.modPanel;
    $('stash-grid').innerHTML = c.stash.slots.map((it, i) => itemCell(it, 'stash', i, { cls: it && it === open ? 'active' : '' })).join('');
    $('stash-count').textContent = `${c.stash.usedSlots()}/${STASH_SLOTS}`;
    $('load-weapons').innerHTML = c.weapons
      .map((w, i) => itemCell(w, 'weapon', i, { emptyLabel: SLOT_LABELS[i], cls: w && w === open ? 'active' : '' }))
      .join('');
    $('load-armor').innerHTML = c.armor
      .map((a, i) => itemCell(a, 'armor', i, { emptyLabel: ARMOR_SLOT_NAME[ARMOR_SLOTS[i]] }))
      .join('');
    const repairTotal = this.damagedArmor(c).reduce((s, it) => s + repairCost(it), 0);
    $('btn-repair').textContent = repairTotal ? `修理盔甲 $${fmt(repairTotal)}` : '盔甲完好';
    $('btn-repair').disabled = !repairTotal;
    $('load-runes').innerHTML = c.runes
      .map((r, i) => itemCell(r, 'rune', i, { emptyLabel: `符文 ${RUNE_KEY_NAMES[i]}` }))
      .join('');
    $('map-select').innerHTML = MAPS.map((m) => `
      <div class="skill-card ${(save.map || DEFAULT_MAP) === m.id ? 'on' : ''}" data-map="${m.id}">
        <b>${m.name}</b><span>${m.desc}（戰局 ${Math.round(m.raidTime / 60)} 分鐘、約 ${m.enemyCount} 名敵人）</span>
      </div>`).join('');
    $('skill-select').innerHTML = SKILL_IDS.map((id) => `
      <div class="skill-card ${save.skill === id ? 'on' : ''}" data-skill="${id}">
        <b>${SKILLS[id].name}</b><span>${SKILLS[id].desc}</span>
      </div>`).join('');
    $('load-bag').innerHTML = c.bag.slots.map((it, i) => itemCell(it, 'bag', i, { cls: it && it === open ? 'active' : '' })).join('');
    $('load-count').textContent = `${c.bag.usedSlots()}/${BAG_SLOTS}`;
    const loadValue = c.bag.totalValue() + [...c.weapons, ...c.runes, ...c.armor].reduce((s, w) => s + itemValue(w), 0);
    $('load-value').textContent = `出戰裝備價值 $${fmt(loadValue)}（陣亡將全部失去）`;
    $('shop-grid').innerHTML = SHOP.map((s, i) => itemCell(makeItem(s.id, s.qty), 'shop', i, { price: buyPrice(s) })).join('');
    this.renderModPanel(c);
    this.dd.refresh();
  }
}

export function renderResult(res, bossTest = false) {
  $('btn-result-ok').textContent = bossTest ? '回到模擬設定' : '回到倉庫';
  if (bossTest) {
    const down = res.outcome === 'bossDown';
    $('result-title').textContent = down
      ? (res.bossDefeatedByPlayer ? `你擊敗了${res.bossName}` : `${res.bossName}已被其他陣營擊敗`)
      : (res.outcome === 'mia' ? '模擬時間到' : '模擬結束');
    $('result-title').className = down ? 'ok' : 'fail';
    $('result-body').innerHTML = `<div class="row"><span>測試時間</span><b>${Math.round(res.elapsed)} 秒</b></div>
      <div class="row"><span>擊殺數</span><b>${res.kills}</b></div>`;
    return;
  }
  const ok = res.outcome === 'extracted';
  const title = ok ? '撤離成功' : res.outcome === 'mia' ? '行動失敗：時間耗盡' : '行動失敗：陣亡';
  $('result-title').textContent = title;
  $('result-title').className = ok ? 'ok' : 'fail';
  const m = Math.floor(res.elapsed / 60), s = Math.floor(res.elapsed % 60);
  const gain = res.endValue - res.startValue;
  $('result-body').innerHTML = `
    <div class="row"><span>存活時間</span><b>${m}:${String(s).padStart(2, '0')}</b></div>
    <div class="row"><span>擊殺數</span><b>${res.kills}</b></div>
    <div class="row"><span>帶入價值</span><b>$${fmt(res.startValue)}</b></div>
    ${ok
      ? `<div class="row"><span>帶出價值</span><b>$${fmt(res.endValue)}</b></div>
         <div class="row big"><span>本局收益</span><b class="${gain >= 0 ? 'pos' : 'neg'}">${gain >= 0 ? '+' : ''}$${fmt(gain)}</b></div>`
      : `<div class="row big"><span>損失</span><b class="neg">-$${fmt(res.endValue)}</b></div>
         <p class="note">身上所有裝備與物資都已遺失。</p>`}
  `;
}
