import * as THREE from 'three';
import { CELL } from '../config.js';
import { OPERATIONS, CONFIRM_TIME, closesExtracts } from '../data/operations.js';
import { QUEST_NEAR } from '../data/quests.js';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { BOSS_NAMES, ITEMS } from '../data/items.js';
import { playTone } from '../core/audio.js';
import { missingNote, matchTarget, targetText } from './quests.js';
import { QuestNpc } from './questNpc.js';

/** o 是不是玩家正在進行的行動要對付（或護送）的人 */
export const operationTarget = (raid, o) => {
  const c = raid.operations?.run?.c;
  return !!c && o !== raid.player && (c.unit === o || (c.d.type === 'kill' && matchTarget(c.d.target, o)));
};

const RING_SEEN = 14;  // 沒有 NPC 的觸發點，多近才看得到地上的圈（公尺）
const COLOR = '#ffb45a';

/**
 * 每種階段的行為（欄位見 data/operations.js）。c 是目前階段 { d 資料, t 經過秒數, n 計數, … }
 *   enter(raid, c)  開始時做的事；回傳的函式在整個行動結束時執行，用來恢復規則。已經發生的事（例如 Boss 出現）不必恢復
 *   check(raid, c)  true = 完成；字串 = 不可能完成了，內容是失敗原因
 *   text(d)         預設的目標文字
 */
const STAGES = {
  reach: {
    text: (d) => `前往${d.label}`,
    check: (raid, c) => c.inside,
  },
  interact: {
    text: (d) => `${d.verb}${d.label}`,
    check: (raid, c) => c.n > 0,
  },
  kill: {
    text: (d) => `擊殺${targetText(d.target)}`,
    check: (raid, c) => {
      const need = c.d.count - c.n;
      if (need <= 0) return true;
      const left = raid.enemies.filter((e) => e.alive && !e.summoner && matchTarget(c.d.target, e)).length;
      return left < need && '目標已經不夠了';
    },
  },
  boss: {
    text: (d) => `擊敗${BOSS_NAMES[d.boss]}`,
    enter: (raid, c) => { [c.unit] = raid.releaseBoss({ id: c.d.boss, cell: c.d.cell, escort: c.d.escort, home: c.pos }); },
    check: (raid, c) => c.unit.dead,
  },
  survive: {
    text: () => '撐住',
    check: (raid, c) => c.t >= c.d.time,
  },
  extract: {
    text: (d) => `從${d.exit.name}撤離`,
    enter: (raid, c) => {
      const { exit, undo } = raid.openExtract(c.d.exit);
      c.exit = exit;
      return undo;
    },
    check: () => false, // 撤離時由 settle() 判定
  },
};

/** 階段的目標文字 */
export const stageText = (d) => d.text ?? STAGES[d.type].text(d);

/** 戰局裡的特殊行動：觸發點、目前進行的階段與結局 */
export class OperationTracker {
  /** test：開發模式試玩，包含 testOnly 的行動；owned(id) 玩家總共有幾件（同 QuestTracker）；only：只有這個行動，不管任務進度直接開放（特殊事件模擬器） */
  constructor(raid, { test = false, owned = () => 0, only = null } = {}) {
    this.raid = raid;
    this.only = only;
    this.owned = owned;
    this.run = null;     // 進行中：{ s, i 第幾階段, c 目前階段, undos }
    this.results = [];   // 這局結束的行動：{ name, ok }
    this.spots = OPERATIONS.filter((op) => (only ? op.id === only : op.map === raid.mapInfo.id && (!op.testOnly || test)))
      .map((op) => ({ op, pos: raid.world.cellCenter(op.trigger.x, op.trigger.y), shown: false, used: false, revealed: false, npc: null, ring: null }));
    this.refresh();
  }

  msg(text, color = COLOR) { this.raid.ui.message(text, color); }

  // ---------- 觸發點 ----------
  /** 讓剛開放的行動出現：NPC 或地上的圈，以及要找的道具 */
  refresh() {
    const { raid } = this;
    for (const s of this.spots) {
      const { op } = s, { trigger } = op;
      if (s.shown || (op.quest && !this.only && !raid.quests?.opensOperation(op))) continue;
      s.shown = true;
      s.revealed = trigger.mark === 'show';
      if (trigger.npc) s.npc = new QuestNpc(raid, trigger.npc, s.pos, trigger.face);
      else s.ring = this.addRing(s.pos);
      for (const { item, spots } of op.items ?? []) if (!this.owned(item)) raid.placeQuestItem(item, spots);
    }
  }

  addRing(pos) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 32), new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(pos).y += 0.05;
    ring.visible = false;
    this.raid.scene.add(ring);
    return ring;
  }

  /** 第一個不符合的前置條件的說明，全部符合回傳空字串 */
  unmet(op) {
    const { player, doors } = this.raid;
    for (const { item, count = 1, door } of op.needs ?? []) {
      if (item && player.bag.count(item) < count) return missingNote(player, item) || `需要 ${ITEMS[item].name}${count > 1 ? ` ×${count}` : ''}`;
      if (door && !doors.some((d) => d.name === door && d.open)) return `要先打開${door}`;
    }
    return '';
  }

  /** 開始前的說明頁：內容、失敗條件，以及會用掉的道具與關閉的撤離點 */
  briefing(op) {
    const used = (op.needs ?? []).filter((n) => n.use).map((n) => ITEMS[n.item].name);
    return {
      name: `特殊行動・${op.name}`,
      text: [op.brief, op.fail && `失敗條件：${op.fail}。`, closesExtracts(op) && '進行中其他撤離點會關閉。',
        used.length && `會用掉${used.join('、')}。`, '開始後不能放棄。'].filter(Boolean).join('<br>'),
    };
  }

  /** 互動項目（格式見 interactions.js） */
  actions() {
    const { raid } = this, { dialogue } = raid, out = [];
    for (const s of this.spots) {
      if (!s.shown || s.used || !dialogue.inReach(s.pos)) continue;
      const { op } = s, { trigger } = op, name = trigger.npc ? QUEST_NPCS[trigger.npc].name : trigger.label;
      const note = this.run ? '先完成目前的特殊行動' : this.unmet(op);
      out.push(dialogue.opening({
        ref: s, name, npc: trigger.npc, pos: s.pos, pages: [...(trigger.lines ?? []), this.briefing(op)],
        open: trigger.npc ? `和${name}說話` : trigger.text, note, ok: !note, close: '開始行動', hold: CONFIRM_TIME,
        done: () => { if (!this.run && !this.unmet(op)) this.start(s); },
      }));
    }
    const c = this.run?.c;
    if (c?.d.type === 'interact' && c.inside) {
      out.push({ ref: c, text: `${c.d.verb}${c.d.label}`, d: dialogue.distance(c.pos), ok: true, hold: c.d.time, run: () => { c.n++; } });
    }
    return out;
  }

  // ---------- 進行 ----------
  /** from：從第幾階段開始（特殊事件模擬器），不檢查也不消耗前置道具 */
  start(s, from = null) {
    const { raid } = this, { op } = s;
    for (const { item, count = 1, use } of op.needs ?? []) if (use && from == null) raid.player.bag.consume(item, count);
    raid.ui.invDirty = true;
    s.used = true;
    this.run = { s, i: (from ?? 0) - 1, c: null, undos: closesExtracts(op) ? [raid.closeExtracts()] : [] };
    this.msg(`特殊行動開始：${op.name}`);
    playTone(330, 0.12, 0.1, 'triangle');
    playTone(495, 0.25, 0.1, 'triangle');
    if (!from) raid.cutscenes.emit('operation', { op: op.id, at: 'start' }, { npc: s.npc });
    this.advance();
  }

  advance() {
    const { raid, run } = this, d = run.s.op.stages[++run.i];
    if (!d) { this.end(true); return; }
    const c = run.c = { d, t: 0, n: 0, inside: false };
    if (d.x != null) c.pos = raid.world.cellCenter(d.x, d.y);
    const undo = STAGES[d.type].enter?.(raid, c);
    if (undo) run.undos.push(undo);
    if (d.say) this.msg(d.say);
    raid.cutscenes.emit('operation', { op: run.s.op.id, at: run.i }, { npc: run.s.npc, boss: c.unit });
  }

  /** 恢復規則並記下結果；已經發生的事都保留 */
  end(ok, why = '') {
    const { raid, run } = this, { op } = run.s;
    this.run = null;
    for (const undo of run.undos.reverse()) undo();
    this.results.push({ name: op.name, ok });
    this.msg(ok ? `特殊行動完成：${op.name}` : `特殊行動失敗：${op.name}${why ? `（${why}）` : ''}`, ok ? '#ffd27a' : '#ff8a6a');
    if (ok) raid.quests?.onOperation(op.id);
    raid.cutscenes.emit('operation', { op: op.id, at: ok ? 'success' : 'fail' }, { npc: run.s.npc });
  }

  update(dt) {
    const { raid } = this, p = raid.player.pos;
    this.refresh();
    for (const s of this.spots) {
      s.npc?.update(dt, p);
      if (!s.shown || s.used || s.revealed || s.op.trigger.mark !== 'near') continue;
      if (Math.hypot(s.pos.x - p.x, s.pos.z - p.z) > QUEST_NEAR) continue;
      s.revealed = true;
      this.msg(`附近就是${s.op.trigger.label}，已標在小地圖上`);
    }
    if (!this.run) return;
    const { c } = this.run, { d } = c;
    c.t += dt;
    if (c.pos) c.inside = Math.hypot(c.pos.x - p.x, c.pos.z - p.z) <= d.r * CELL && Math.abs(c.pos.y - p.y) < 1.2;
    const state = STAGES[d.type].check(raid, c);
    if (state === true) this.advance();
    else if (state) this.end(false, state);
    else if (d.limit && c.t >= d.limit) this.end(false, '超過時間');
  }

  /** 玩家擊殺敵人 e */
  onKill(e) {
    const c = this.run?.c;
    if (c?.d.type === 'kill' && matchTarget(c.d.target, e)) c.n++;
  }

  /** 陣亡或戰局結束時，還沒完成的行動在這裡判定；exit 是玩家離開的撤離點 */
  settle(outcome, exit) {
    if (!this.run) return;
    const ok = outcome === 'extracted' && exit === this.run.c.exit;
    this.end(ok, ok ? '' : outcome === 'extracted' ? '提早撤離' : '陣亡');
  }

  // ---------- 畫面 ----------
  updateVisibility(sight) {
    const { world, player } = this.raid;
    for (const { npc, ring, pos, used } of this.spots) {
      npc?.updateVisibility(sight);
      if (ring) {
        ring.visible = !used && Math.hypot(pos.x - player.pos.x, pos.z - player.pos.z) < RING_SEEN
          && world.hasSightLOS(player.pos.x, player.pos.z, pos.x, pos.z, player.pos.y);
      }
    }
  }

  /** 小地圖要標的地點 { pos, r（公尺）}：目前階段的目的地；沒有行動時標觸發點 */
  zones() {
    const c = this.run?.c;
    if (this.run) return c.pos ? [{ pos: c.pos, r: c.d.r * CELL, name: this.run.s.op.name }] : [];
    return this.spots.filter((s) => s.revealed && !s.used).map(({ pos, op }) => ({ pos, r: 0, name: op.name }));
  }

  /** HUD 的目前目標 { name, text, count 進度文字, left 剩餘秒數 } */
  hud() {
    if (!this.run) return null;
    const { s, i, c } = this.run, { d } = c, limit = d.type === 'survive' ? d.time : d.limit;
    return {
      name: s.op.name, step: `${i + 1}/${s.op.stages.length}`, text: stageText(d),
      count: d.type === 'kill' ? `${c.n}/${d.count}` : '', left: limit ? Math.max(0, Math.ceil(limit - c.t)) : null,
    };
  }

  dispose() { for (const { npc } of this.spots) npc?.dispose(); }
}
