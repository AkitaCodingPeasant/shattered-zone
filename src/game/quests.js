import { CELL } from '../config.js';
import { QUESTS, QUEST, QUEST_NEAR, PLANT_TIME, MODE_NAME, objNeed } from '../data/quests.js';
import { ITEMS, KIND_NAME, BOSS_NAMES, makeItem } from '../data/items.js';
import { TRADER } from '../data/traders.js';
import { mapInfo } from '../data/map.js';
import { sendMail } from '../core/mail.js';
import { FACTIONS } from './factions.js';

/**
 * 任務的存檔操作（接受、交付、重寄任務物品）與戰局中的進度追蹤（QuestTracker）。
 * 任務資料與欄位說明在 data/quests.js；存檔：save.quests[id] = { state, prog }。
 */

// ---------- 文字 ----------
const itemName = (id) => ITEMS[id].name;
const mapName = (id) => mapInfo(id).name;

function targetText(t) {
  if (!t) return '敵人';
  if (t.boss) return BOSS_NAMES[t.boss];
  if (t.faction) return FACTIONS[t.faction].name;
  return '敵人';
}

/** 目標的說明文字 */
export function objText(o) {
  switch (o.type) {
    case 'handover': return `上交 ${itemName(o.item)} ×${o.count}`;
    case 'visit': return `在${mapName(o.map)}找到：${o.label}`;
    case 'plant': return `在${mapName(o.map)}的${o.label}安裝${itemName(o.item)}（按住 F ${o.time ?? PLANT_TIME} 秒）`;
    case 'kill': {
      const w = o.weapon ? `用${o.weapon.id ? itemName(o.weapon.id) : KIND_NAME[o.weapon.kind]}` : '';
      const boss = o.target?.boss;
      const body = boss ? `${w}擊敗 ${targetText(o.target)}` : `${w}擊殺 ${targetText(o.target)} ×${o.count}`;
      const mode = MODE_NAME[o.mode || 'normal'];
      return `${o.map ? `在${mapName(o.map)}` : ''}${body}${mode ? `（${mode}）` : ''}`;
    }
  }
  return '';
}

/** 進度模式的補充說明（委託頁面用） */
export const MODE_HINT = {
  raid: '要在同一局內達成並成功撤離；沒做到的話，下一局從 0 開始',
  streak: '跨局累計；沒有撤離（陣亡或時間耗盡）就歸 0',
};

// ---------- 存檔操作 ----------
const rec = (save, id) => (save.quests ||= {})[id] || null;

/** 'locked' 前置沒完成 / 'available' 可以接 / 'active' 進行中 / 'done' 完成 */
export function questStatus(save, q) {
  const r = rec(save, q.id);
  if (r) return r.state;
  return !q.requires || rec(save, q.requires)?.state === 'done' ? 'available' : 'locked';
}

/** 商人的任務列表（前置沒完成的不顯示）：進行中、可接、已完成 */
export function traderQuests(save, traderId) {
  const order = { active: 0, available: 1, done: 2 };
  return QUESTS.filter((q) => q.trader === traderId)
    .map((q) => ({ q, status: questStatus(save, q) }))
    .filter((x) => x.status !== 'locked')
    .sort((a, b) => order[a.status] - order[b.status]);
}

/** 目標目前的進度（上交物品看倉庫裡有幾個） */
export function objProgress(save, q, i, stash) {
  const o = q.objectives[i];
  if (o.type === 'handover') return Math.min(o.count, stash.count(o.item));
  return Math.min(objNeed(o), rec(save, q.id)?.prog?.[i] || 0);
}

export const canComplete = (save, q, stash) =>
  questStatus(save, q) === 'active' && q.objectives.every((o, i) => objProgress(save, q, i, stash) >= objNeed(o));

/** 寄出 [[id, 數量]] 的物品 */
const makeAll = (list) => (list || []).map(([id, n]) => makeItem(id, n));

export function acceptQuest(save, q) {
  if (questStatus(save, q) !== 'available') return false;
  save.quests[q.id] = { state: 'active', prog: q.objectives.map(() => 0) };
  if (q.give?.length) {
    sendMail(save, { from: q.trader, title: `任務物品：${q.title}`, text: q.accept.join('\n'), items: makeAll(q.give) });
  }
  return true;
}

/** 交付：扣掉上交的物品、錢直接入帳、物品寄到信箱 */
export function completeQuest(save, q, stash) {
  if (!canComplete(save, q, stash)) return false;
  for (const o of q.objectives) if (o.type === 'handover') stash.consume(o.item, o.count);
  save.quests[q.id].state = 'done';
  const rw = q.rewards || {};
  save.money += rw.money || 0;
  const items = makeAll(rw.items);
  const lines = [...q.complete];
  if (rw.money) lines.push(`（報酬 $${rw.money.toLocaleString()} 已入帳）`);
  if (items.length || rw.money) sendMail(save, { from: q.trader, title: `任務完成：${q.title}`, text: lines.join('\n'), items });
  return true;
}

/** 存檔裡（倉庫、背包與容器內容、身上、信箱）這種物品有幾個 */
export function ownedCount(save, id) {
  const lo = save.loadout;
  const top = [...save.stash, ...(lo.pockets || []), lo.backpack, lo.vault, ...(lo.weapons || []), ...(lo.runes || []), ...(lo.armor || []),
    ...(save.mail || []).flatMap((m) => m.items)].filter(Boolean);
  const deep = (it) => [it, ...(it.contents || []).flatMap(deep)];
  const all = top.flatMap(deep);
  return all.reduce((s, it) => s + (it.id === id ? it.qty : 0), 0);
}

/** 遺失了、需要重寄的任務物品 [[id, 數量]]（還有沒完成的目標要用到才算） */
export function lostQuestItems(save, q) {
  if (questStatus(save, q) !== 'active' || !q.give) return [];
  const prog = rec(save, q.id).prog;
  return q.give.filter(([id]) => q.objectives.some((o, i) => o.item === id && o.type === 'plant' && (prog[i] || 0) < 1))
    .map(([id, n]) => [id, n - ownedCount(save, id)]).filter(([, n]) => n > 0);
}

export function resendQuestItems(save, q) {
  const lost = lostQuestItems(save, q);
  if (!lost.length) return false;
  sendMail(save, { from: q.trader, title: `重新寄送：${q.title}`, text: `${TRADER[q.trader].person}：「又弄丟了？這次收好。」`, items: makeAll(lost) });
  return true;
}

// ---------- 戰局中的追蹤 ----------
/**
 * 戰局中追蹤進行中任務的目標：擊殺、到達地點、安裝物品，以及「接近提示」的地點。
 * 結束時 result(outcome) 依進度模式算出要寫回存檔的進度。
 */
export class QuestTracker {
  constructor(raid, quests, mapId, stash = null) {
    this.raid = raid;
    this.mapId = mapId;
    this.stash = stash;
    this.active = [];
    this.objs = [];
    this.plantT = 0;
    this.plantAt = null; // 目前站在哪個安裝地點：{ t, hasItem }
    for (const [qid, st] of Object.entries(quests || {})) {
      const q = QUEST[qid];
      if (!q || st.state !== 'active') continue;
      const objectives = q.objectives.map((o, i) => {
        const need = objNeed(o);
        if (o.type === 'handover') return { o, need };
        const start = o.mode === 'raid' ? 0 : Math.min(need, st.prog?.[i] || 0);
        const t = { q, i, o, need, start, cur: start, done: start >= need, here: !o.map || o.map === mapId };
        if ((o.type === 'visit' || o.type === 'plant') && t.here) {
          t.pos = raid.world.cellCenter(o.x, o.y);
          t.r = o.r * CELL;
          t.revealed = o.mark === 'show';
        }
        this.objs.push(t);
        return t;
      });
      this.active.push({ q, objectives });
    }
  }

  /** 這局有沒有要追蹤的東西（HUD 用） */
  get any() { return this.objs.some((t) => t.here && !t.done); }

  msg(text, color = '#e8c470') { this.raid.ui.message(text, color); }

  progress(t, n) {
    if (t.done) return;
    t.cur = Math.min(t.need, t.cur + n);
    this.raid.ui.invDirty = true;
    if (t.cur >= t.need) {
      t.done = true;
      this.msg(`任務「${t.q.title}」目標達成${t.o.mode === 'raid' ? '（記得撤離）' : ''}`, '#ffd27a');
    } else this.msg(`任務「${t.q.title}」${t.cur}/${t.need}`);
  }

  /** 玩家擊殺敵人 e；weaponId 是造成最後一次非魔法傷害的武器（魔法傷害 null） */
  onKill(e, weaponId) {
    for (const t of this.objs) {
      const o = t.o;
      if (t.done || o.type !== 'kill' || !t.here) continue;
      const tg = o.target;
      if (tg?.boss && !(e.isBoss && e.typeId === tg.boss)) continue;
      if (tg?.faction && e.faction !== tg.faction) continue;
      if (o.weapon) {
        if (!weaponId) continue;
        if (o.weapon.id && weaponId !== o.weapon.id) continue;
        if (o.weapon.kind && ITEMS[weaponId].weapon.kind !== o.weapon.kind) continue;
      }
      this.progress(t, 1);
    }
  }

  update(dt, input) {
    const p = this.raid.player;
    this.plantAt = null;
    if (!p.alive) return;
    for (const t of this.objs) {
      if (t.done || !t.pos) continue;
      const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
      if (!t.revealed && d <= QUEST_NEAR) {
        t.revealed = true;
        this.msg(`任務「${t.q.title}」：附近就是${t.o.label}，已標在小地圖上`);
      }
      if (d > t.r) continue;
      if (t.o.type === 'visit') { this.progress(t, 1); continue; }
      // 安裝物品：身上有那件物品才能按住 F
      const hasItem = p.bag.count(t.o.item) > 0;
      this.plantAt = { t, hasItem };
    }
    const at = this.plantAt;
    if (at && at.hasItem && input.isDown('KeyF') && !this.raid.invOpen) {
      this.plantT += dt;
      if (this.plantT >= (at.t.o.time ?? PLANT_TIME)) {
        p.bag.consume(at.t.o.item, 1);
        this.raid.ui.invDirty = true;
        this.plantT = 0;
        this.progress(at.t, 1);
      }
    } else this.plantT = 0;
  }

  /** HUD 提示列：{ text, prog } 或 null */
  prompt() {
    const at = this.plantAt;
    if (!at) return null;
    const name = itemName(at.t.o.item);
    if (!at.hasItem) return { text: this.raid.player.vault?.contents?.some((it) => it.id === at.t.o.item) ? `${name}在貼身鐵匣裡，先拿出來才能安裝` : `需要 ${name} 才能安裝`, prog: 0 };
    const time = at.t.o.time ?? PLANT_TIME;
    return this.plantT > 0 ? { text: `安裝 ${name}…`, prog: this.plantT / time } : { text: `[F 按住] 安裝 ${name}`, prog: 0 };
  }

  /** 小地圖要標的地點 */
  zones() { return this.objs.filter((t) => t.pos && t.revealed && !t.done); }

  /** HUD 的任務清單：這張地圖相關、還沒完成的目標 */
  lines() {
    return this.objs.filter((t) => t.here && (!t.done || t.o.mode === 'raid'))
      .map((t) => ({ title: t.q.title, text: objText(t.o), cur: t.cur, need: t.need, done: t.done }));
  }

  /** 背包任務頁包含所有已接任務的目標，上交進度以倉庫為準 */
  inventoryGroups() {
    return this.active.map(({ q, objectives }) => ({
      q,
      objectives: objectives.map(({ o, cur, need, here }) => {
        if (o.type !== 'handover') return { o, cur, need, here };
        const stored = this.stash?.count(o.item) ?? 0;
        const carried = this.raid.player.bag.count(o.item);
        return { o, cur: Math.min(stored, need), need, stored, carried };
      }),
    }));
  }

  /** 戰局結束：依進度模式算出寫回存檔的進度 { 任務 id: { 目標序號: 進度 } } */
  result(outcome) {
    const ok = outcome === 'extracted';
    const out = {};
    for (const t of this.objs) {
      const mode = t.o.mode || 'normal';
      let v = t.cur;
      if (mode === 'raid') v = ok && t.done ? t.need : 0;
      else if (mode === 'streak' && !ok && !t.done) v = 0;
      (out[t.q.id] ||= {})[t.i] = v;
    }
    return out;
  }
}

/** 戰局結果寫回存檔 */
export function applyQuestResult(save, result) {
  for (const [qid, patch] of Object.entries(result || {})) {
    const r = save.quests?.[qid];
    if (!r || r.state !== 'active') continue;
    for (const [i, v] of Object.entries(patch)) r.prog[i] = v;
  }
}
