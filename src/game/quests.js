import { armoryItems } from '../core/armory.js';
import { CELL } from '../config.js';
import { QUESTS, QUEST, QUEST_NEAR, PLANT_TIME, TALK_RANGE, MODE_NAME, objNeed, fromStash, objOpen, requiresOf } from '../data/quests.js';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { ITEMS, KIND_NAME, BOSS_NAMES, hasDur, itemValue, makeItem, modCount, ownValue } from '../data/items.js';
import { orderFaults, orderKind, orderText } from '../data/customOrders.js';
import { OPERATION, operationOpen } from '../data/operations.js';
import { TRADER } from '../data/traders.js';
import { mapInfo } from '../data/map.js';
import { sendMail } from '../core/mail.js';
import { RETURN_LETTER, pull, returnPasses } from '../core/passes.js';
import { pocketGrid, stashOrMail } from '../core/save.js';
import { boxGrid, packGrid } from '../core/grid.js';
import { nestedSources } from '../core/slots.js';
import { grantProgress, mapOpen, openMap, speech, traderMet } from '../core/progress.js';
import { FACTIONS } from './factions.js';
import { QuestNpc } from './questNpc.js';

/**
 * 任務的存檔操作（接受、交付、補回任務物品）與戰局中的進度追蹤（QuestTracker）。
 * 任務資料與欄位說明在 data/quests.js；存檔：save.quests[id] = { state, prog }。
 * 上交類的目標可以分次交，prog 記的是已經交了幾個。
 */

// ---------- 文字 ----------
const itemName = (id) => ITEMS[id].name;
const mapName = (id) => mapInfo(id).name;

export function targetText(t) {
  if (!t) return '敵人';
  if (t.boss) return BOSS_NAMES[t.boss];
  if (t.faction) return FACTIONS[t.faction].name;
  return '敵人';
}

/** 敵人 e 符不符合擊殺目標 { faction } 或 { boss }；沒有指定 = 任何敵人 */
export function matchTarget(target, e) {
  if (target?.boss) return !!e.isBoss && e.typeId === target.boss;
  return !target?.faction || e.faction === target.faction;
}

/** 道具收在貼身鐵匣裡時的提醒 */
export const missingNote = (player, id) => (player.vault?.contents?.some((it) => it.id === id) ? `${itemName(id)}在貼身鐵匣裡，要先拿出來` : '');

/** 目標的說明文字 */
export function objText(o) {
  switch (o.type) {
    case 'pay': return `支付 $${o.amount.toLocaleString()}`;
    case 'handover': return `上交 ${itemName(o.item)} ×${o.count}`;
    case 'retrieve': return `在${mapName(o.map)}找到${itemName(o.item)}並帶出來（${o.area}）`;
    case 'custom': return `上交改好的${orderText(o)}`;
    case 'take': return `在${mapName(o.map)}拿到${itemName(o.item)}（${o.area}）`;
    case 'talk': return `在${mapName(o.map)}的${o.label}${o.item ? `把${itemName(o.item)}交給${o.who ?? QUEST_NPCS[o.npc].name}` : `和${o.who ?? QUEST_NPCS[o.npc].name}說話`}`;
    case 'visit': return `在${mapName(o.map)}找到：${o.label}`;
    case 'plant': return `在${mapName(o.map)}的${o.label}${o.verb ?? '安裝'}${itemName(o.item)}（按住 E ${o.time ?? PLANT_TIME} 秒）`;
    case 'transit': return `從${mapName(o.map)}的「${o.exit}」前往${mapName(o.to)}`;
    case 'operation': {
      const { map, name, items = [] } = OPERATION[o.op], find = items.filter((x) => x.area).map((x) => `先在${x.area}找到${itemName(x.item)}`);
      return `在${mapName(map)}完成特殊行動「${name}」${find.length ? `（${find.join('、')}）` : ''}`;
    }
    case 'kill': {
      const w = o.weapon ? `用${o.weapon.id ? itemName(o.weapon.id) : KIND_NAME[o.weapon.kind]}` : '';
      const boss = o.target?.boss;
      const body = boss ? `${w}擊敗 ${targetText(o.target)}` : `${w}擊殺 ${targetText(o.target)} ×${o.count}`;
      const mode = MODE_NAME[o.mode || 'normal'];
      return `${o.bare ? '不帶武器、盔甲、背包與符文進場，' : ''}${o.map ? `在${mapName(o.map)}` : ''}${body}${mode ? `（${mode}）` : ''}`;
    }
  }
  return '';
}

/** 目標的短說明（戰局中的進度提示用） */
export function objBrief(o) {
  switch (o.type) {
    case 'handover': case 'retrieve': return itemName(o.item);
    case 'talk': return `和${o.who ?? QUEST_NPCS[o.npc].name}說話`;
    case 'visit': return o.label;
    case 'custom': return '上交改好的武器';
    case 'take': return `拿到${itemName(o.item)}`;
    case 'plant': return `${o.verb ?? '安裝'}${itemName(o.item)}`;
    case 'operation': return OPERATION[o.op].name;
    case 'kill': return `${o.target?.boss ? '擊敗' : '擊殺'}${targetText(o.target)}`;
  }
  return objText(o);
}

/** 目標全部達成、可以回報的任務，右下角通知的內容（ui/questToast.js） */
export const readyToast = (q) => ({ head: '目標達成', title: q.title, sub: `回報${TRADER[q.trader].person}` });

const GEAR = ['weapon', 'armor', 'pack', 'rune', 'engrave'];
/** 這身行頭算不算空手進場（kill 目標的 bare）。要在發放保底短刀之前看 */
export function isBare({ weapons, armor, runes, backpack, pockets, vault }) {
  const deep = (it) => (it ? [it, ...(it.contents || []).flatMap(deep)] : []);
  return ![...weapons, ...(armor || []), ...(runes || []), backpack, ...(pockets || []), vault].flatMap(deep).some((it) => GEAR.includes(ITEMS[it.id].cat));
}

/** 進度模式的補充說明（委託頁面用） */
export const MODE_HINT = {
  raid: '要在同一局內達成並成功撤離；沒做到的話，下一局從 0 開始',
  streak: '跨局累計；陣亡就歸 0',
};

// ---------- 存檔操作 ----------
const rec = (save, id) => (save.quests ||= {})[id] || null;

/** 'locked' 前置沒完成 / 'available' 可以接 / 'active' 進行中 / 'done' 完成 */
export function questStatus(save, q) {
  const r = rec(save, q.id);
  if (r) return r.state;
  const ready = requiresOf(q).every((id) => rec(save, id)?.state === 'done') && (!q.needsMap || mapOpen(save, q.needsMap));
  return ready ? 'available' : 'locked';
}

/** 現在可以接的任務 */
export const openQuests = (save) => QUESTS.filter((q) => questStatus(save, q) === 'available');

/** 認識的商人的所有任務（前置沒完成的不顯示）：進行中、可接、已完成 */
export function allQuests(save) {
  const order = { active: 0, available: 1, done: 2 };
  return QUESTS.filter((q) => traderMet(save, q.trader))
    .map((q) => ({ q, status: questStatus(save, q) }))
    .filter((x) => x.status !== 'locked')
    .sort((a, b) => order[a.status] - order[b.status]);
}

/** 任務要去的地圖 id（不重複）；不限地圖的是空的。轉移撤離點算出發的那張 */
export const questMaps = (q) => [...new Set(q.objectives.map((o) => (o.type === 'operation' ? OPERATION[o.op].map : o.map)).filter(Boolean))];

/** 一位商人的任務列表 */
export const traderQuests = (save, traderId) => allQuests(save).filter((x) => x.q.trader === traderId);

// ---------- 上交 ----------
/** 要交東西的目標，可以分次交 */
export const turnsIn = (o) => fromStash(o) || o.type === 'custom';
/** 要玩家看過再交的：武器與盔甲。其他的（雜物、任務道具）自動扣 */
export const picksGear = (o) => o.type === 'custom' || (fromStash(o) && hasDur({ id: o.item }));
/** 已經交了幾個 */
export const givenOf = (save, q, i) => (turnsIn(q.objectives[i]) ? Math.min(objNeed(q.objectives[i]), rec(save, q.id)?.prog?.[i] || 0) : 0);

/** 倉庫裡的每一格，連同裡面的容器與背包：[[欄位名稱, Grid, 所在的容器]] */
const stashStores = (stash) => (stash ? nestedSources([['stash', stash]]) : []);
/** 交付時找東西的地方，先拿前面的：倉庫、口袋、背包、貼身鐵匣，都連同裡面的容器與背包。穿在身上的不算 */
function handStores(save, stash) {
  const lo = save.loadout;
  return [...stashStores(stash), ...nestedSources([['pocket', pocketGrid(lo.pockets || [])], ['pack', lo.backpack && packGrid(lo.backpack)], ['vault', lo.vault && boxGrid(lo.vault)]])];
}

/** 武器 it 不能交給目標 o 的原因，可以交是空字串 */
const whyNot = (it, o) => [it.safe && '已鎖定', ...(o.type === 'custom' ? [it.aid && '公會支援品不收', ...orderFaults(it, o)] : [])].filter(Boolean).join('、');

/**
 * 目標 o 可以交的東西 [{ it, g 所在的 Grid, src 欄位名稱, holder 所在的容器, why 不能交的原因 }]。
 * 武器與盔甲連不能交的也列出來（why），能交的在前，依建議的順序：沒改裝、沒投保、便宜的先；其他物品只列能交的。
 */
function choicesIn(stores, o) {
  const gear = picksGear(o), fits = (it) => (o.type === 'custom' ? orderKind(it, o) : it.id === o.item);
  const list = stores.flatMap(([src, g, holder]) => g.items.filter((it) => fits(it) && !g.isHidden(it) && (gear || g.usable(it)))
    .map((it) => ({ it, g, src, holder, why: gear ? whyNot(it, o) : '' })));
  if (!gear) return list;
  const value = o.type === 'custom' ? itemValue : ownValue, mods = (it) => (o.type === 'custom' ? 0 : modCount(it));
  return list.sort((a, b) => !!a.why - !!b.why || mods(a.it) - mods(b.it) || !!a.it.ins - !!b.it.ins || value(a.it) - value(b.it));
}
export const giveChoices = (save, o, stash) => choicesIn(handStores(save, stash), o);

const countIn = (stores, o) => choicesIn(stores, o).reduce((n, { it, why }) => n + (why ? 0 : it.qty), 0);
/** 現在拿得出幾個 */
export const giveCount = (save, o, stash) => countIn(handStores(save, stash), o);

/** 不用玩家選就填進交付格的武器、盔甲：沒投保、沒裝配件的。改槍委託只有剛好一把符合時才填 */
export function autoGear(choices, o, n) {
  const ok = choices.filter((x) => !x.why).map((x) => x.it);
  if (o.type === 'custom') return ok.length === 1 && !ok[0].ins ? ok : [];
  return ok.filter((it) => !it.ins && !modCount(it)).slice(0, n);
}

/** 交出目標 i 還缺的東西，有多少交多少。pick：玩家選的武器、盔甲（不給就用自動填的），其他物品是最多交幾個。回傳交了幾個 */
export function giveItems(save, q, i, stash, pick = null) {
  const o = q.objectives[i], r = rec(save, q.id), left = objNeed(o) - givenOf(save, q, i);
  if (r?.state !== 'active' || !turnsIn(o) || left <= 0) return 0;
  const choices = giveChoices(save, o, stash);
  let n = 0;
  if (picksGear(o)) {
    for (const it of [...new Set(pick ?? autoGear(choices, o, left))].slice(0, left)) {
      const x = choices.find((y) => y.it === it && !y.why);
      if (x?.g.remove(it)) n++;
    }
  } else {
    for (const { it, g } of choices) {
      const k = Math.min(it.qty, Math.min(left, pick ?? left) - n);
      n += k;
      if (k === it.qty) g.remove(it); else it.qty -= k;
    }
  }
  r.prog[i] = objNeed(o) - left + n;
  return n;
}

/** 拿取道具的目標：道具已經放到定點，或還在手上才算；弄丟了要重新拿。owned 是手上有幾件 */
const takeDone = (q, prog, item, owned) => owned > 0 || q.objectives.some((x, j) => x.type === 'plant' && x.item === item && prog?.[j] >= 1);

/** 目標目前的進度（要上交的是已經交的加上拿得出來的） */
export function objProgress(save, q, i, stash) {
  const o = q.objectives[i];
  if (o.type === 'take') return takeDone(q, rec(save, q.id)?.prog, o.item, ownedCount(save, o.item)) ? 1 : 0;
  if (o.type === 'pay') return Math.min(o.amount, save.money);
  if (turnsIn(o)) { const given = givenOf(save, q, i); return given >= objNeed(o) ? given : Math.min(objNeed(o), given + giveCount(save, o, stash)); }
  return Math.min(objNeed(o), rec(save, q.id)?.prog?.[i] || 0);
}

export const canComplete = (save, q, stash) =>
  questStatus(save, q) === 'active' && q.objectives.every((o, i) => objProgress(save, q, i, stash) >= objNeed(o));

/** 寄出 [[id, 數量]] 的物品 */
const makeAll = (list) => (list || []).map(([id, n]) => makeItem(id, n));

export function acceptQuest(save, q) {
  if (questStatus(save, q) !== 'available') return false;
  save.quests[q.id] = { state: 'active', prog: q.objectives.map((o) => (o.type === 'transit' && mapOpen(save, o.to) ? 1 : 0)) };
  const give = (q.give || []).filter(([id]) => !ITEMS[id].pass || !mapOpen(save, ITEMS[id].pass.to)); // 去過的地方不用再給通行證
  if (give.length) {
    sendMail(save, { from: q.trader, title: `委託：${q.title}`, text: speech(save, q.trader, q.accept.join('\n')), items: makeAll(give) });
  }
  return true;
}

/** 交付：把還沒交的一次交齊、錢直接入帳、物品寄到信箱，並給信任與解鎖。gear：目標序號 → 玩家選的武器、盔甲 */
export function completeQuest(save, q, stash, gear = {}, force = false) {
  if (!force && (!canComplete(save, q, stash) || q.objectives.some((o, i) => picksGear(o) && givenOf(save, q, i) + (gear[i]?.length ?? 0) < objNeed(o)))) return false;
  for (const [i, o] of q.objectives.entries()) {
    giveItems(save, q, i, stash, gear[i]);
    if (o.type === 'pay') save.money = Math.max(0, save.money - o.amount); // 強制交付時可能不夠付
  }
  save.quests[q.id].state = 'done';
  const rw = q.rewards || {};
  save.money += rw.money || 0;
  grantProgress(save, q.trader, rw);
  const items = makeAll(rw.items);
  const lines = q.complete.map((p) => speech(save, q.trader, p));
  if (rw.money) lines.push(`（報酬 $${rw.money.toLocaleString()} 已入帳）`);
  if (items.length || rw.money) sendMail(save, { from: q.trader, title: `任務完成：${q.title}`, text: lines.join('\n'), items });
  return true;
}

/** Dev 測試用：不管目標有沒有達成，直接交付進行中的任務。手上有的上交物品照扣，轉移撤離點的目的地也照樣開放 */
export function forceQuest(save, q, stash) {
  if (questStatus(save, q) !== 'active') return false;
  save.quests[q.id].prog = q.objectives.map((o, i) => (turnsIn(o) ? givenOf(save, q, i) : objNeed(o)));
  for (const o of q.objectives) if (o.type === 'transit') { openMap(save, o.to); returnPasses(save, o.to); }
  return completeQuest(save, q, stash, {}, true);
}

/** 存檔裡（倉庫、背包與容器內容、身上、信箱）這種物品有幾個 */
export function ownedCount(save, id) {
  const lo = save.loadout;
  const top = [...save.stash, ...(save.table || []), ...(save.sale || []), ...(lo.pockets || []), lo.backpack, lo.vault, ...(lo.weapons || []), ...(lo.runes || []), ...(lo.armor || []), ...armoryItems(save),
    ...(save.mail || []).flatMap((m) => m.items)].filter(Boolean);
  const deep = (it) => [it, ...(it.contents || []).flatMap(deep)];
  const all = top.flatMap(deep);
  return all.reduce((s, it) => s + (it.id === id ? it.qty : 0), 0);
}

/** 遺失了的任務物品 [[id, 數量]]（還有沒完成的目標要用到才算） */
function lostQuestItems(save, q) {
  if (questStatus(save, q) !== 'active' || !q.give) return [];
  const prog = rec(save, q.id).prog;
  const left = (id) => q.objectives.filter((o, i) => (prog[i] || 0) < 1 &&
    (o.type === 'plant' || o.type === 'talk' ? o.item === id : o.type === 'transit' && ITEMS[id].pass?.to === o.to)).length;
  return q.give.map(([id, n]) => [id, Math.min(n, left(id)) - ownedCount(save, id)]).filter(([, n]) => n > 0);
}

/** 弄丟的任務物品直接補回倉庫，放不下的寄到信箱；墓碑裡的同款拿掉，才不會撿到兩份。回傳補回的物品 */
export function returnQuestItems(save) {
  const items = makeAll(QUESTS.flatMap((q) => lostQuestItems(save, q)));
  if (!items.length) return items;
  const back = new Set(items.map((it) => ITEMS[it.id])), { grave } = save;
  for (const list of [grave?.pockets, grave?.backpack?.contents]) pull(list, (d) => back.has(d));
  stashOrMail(save, items, RETURN_LETTER);
  return items;
}

// ---------- 戰局中的追蹤 ----------
/**
 * 戰局中追蹤進行中任務的目標：擊殺、到達地點、安裝物品、和任務 NPC 說話、完成特殊行動，以及「接近提示」的地點。
 * 建立時把要帶出來的道具擺進場景。owned(id) 回傳玩家總共有幾件（倉庫、身上、信箱），有了就不再出現。
 * 結束時 result(outcome) 依進度模式算出要寫回存檔的進度。
 */
export class QuestTracker {
  constructor(raid, quests, mapId, stash = null, owned = () => 0) {
    this.raid = raid;
    this.saved = quests || {};
    this.mapId = mapId;
    this.stash = stash;
    this.storedOf = new Map(); // 目標 → 倉庫裡能交的數量，見 stored()
    this.owned = owned;
    this.active = [];
    this.objs = [];
    this.plantAt = null; // 目前站在哪個安裝地點：{ t, hasItem }
    this.npcs = new Map(); // 對話目標 → QuestNpc
    this.announced = new Set(); // 這局已經通知過「目標達成」的任務 id
    this.carryT = 0;
    for (const [qid, st] of Object.entries(quests || {})) {
      const q = QUEST[qid];
      if (!q || st.state !== 'active') continue;
      const objectives = q.objectives.map((o, i) => {
        const need = objNeed(o);
        if (o.type === 'pay') return { o, cur: 0, need, here: true }; // 回倉庫才付
        if (fromStash(o)) {
          const here = !o.map || o.map === mapId;
          const open = objOpen(o, (j) => (st.prog?.[j] || 0) >= objNeed(q.objectives[j]));
          const given = Math.min(need, st.prog?.[i] || 0);
          if (o.type === 'retrieve' && here && open && owned(o.item) + given < need) raid.placeQuestItem(o.item, o.spots);
          return { o, need, here, open, given, most: null }; // most：這局身上最多帶過幾件，null = 還沒數過
        }
        if (o.type === 'custom') return { o, cur: st.prog?.[i] || Math.min(1, this.stored(o)), need, here: true }; // 回倉庫才交
        const taken = o.type === 'take' && takeDone(q, st.prog, o.item, owned(o.item));
        const start = o.type === 'take' ? Number(taken) : o.mode === 'raid' ? 0 : Math.min(need, st.prog?.[i] || 0);
        if (o.type === 'take' && !taken && o.map === mapId) raid.placeQuestItem(o.item, o.spots);
        const t = { q, i, o, need, start, cur: start, done: start >= need, here: !o.map || o.map === mapId };
        if (o.bare && t.here && !raid.bareEntry) { t.here = false; t.geared = true; } // 帶了裝備進場，這局不算
        if (o.type === 'operation') t.here = OPERATION[o.op].map === mapId;
        if (o.x != null && t.here) {
          t.pos = raid.world.cellCenter(o.x, o.y);
          t.r = o.type === 'talk' ? TALK_RANGE : o.r * CELL;
          t.revealed = o.mark === 'show';
        }
        this.objs.push(t);
        return t;
      });
      this.active.push({ q, objectives });
    }
    this.placeNpcs();
  }

  /** 倉庫裡有幾個可以交給目標 o。戰局中倉庫不會變，每個目標只數一次：要翻遍所有容器，每 0.25 秒重數會拖慢戰鬥 */
  stored(o) {
    if (!this.storedOf.has(o)) this.storedOf.set(o, countIn(this.stores ??= stashStores(this.stash), o));
    return this.storedOf.get(o);
  }

  /** 開放條件（after）達成了沒 */
  isOpen(t) { return objOpen(t.o, (i) => this.objs.some((x) => x.q === t.q && x.i === i && x.done)); }

  /** 這局能不能觸發特殊行動 op（任務進行中且目標已開放，或任務已完成） */
  opensOperation(op) {
    return operationOpen(op, this.saved[op.quest]?.state, (i) => this.objs.some((x) => x.q.id === op.quest && x.i === i && x.done));
  }

  /** 特殊行動成功 */
  onOperation(id) { for (const t of this.objs) if (t.o.type === 'operation' && t.o.op === id && this.isOpen(t)) this.progress(t, 1); }

  /** 讓開放中的對話目標的 NPC 出現；appear：局內才出現的加一陣煙 */
  placeNpcs(appear = false) {
    for (const t of this.objs) {
      if (t.o.type !== 'talk' || !t.here || t.done || this.npcs.has(t) || !this.isOpen(t)) continue;
      this.npcs.set(t, new QuestNpc(this.raid, t.o.npc, t.pos, t.o.face));
      if (appear) this.raid.effects.smoke(t.pos.clone().setY(t.pos.y + 0.8), t.o.face);
    }
  }

  /** 目標 t 達成後才開放的帶出道具，這時擺出來 */
  openFinds(t) {
    for (const x of this.active.find(({ q }) => q === t.q).objectives) {
      if (x.o.type !== 'retrieve' || x.o.after !== t.i) continue;
      x.open = true;
      if (x.here && this.owned(x.o.item) < x.need) this.raid.placeQuestItem(x.o.item, x.o.spots);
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
      this.placeNpcs(true);
      this.openFinds(t);
    }
    if (t.done && this.ready(t.q)) {
      this.announced.add(t.q.id);
      this.raid.ui.toast(readyToast(t.q));
    } else this.notice(t.q, t.o, t.cur, t.need, t.done && t.o.mode === 'raid' ? '撤離才算完成' : '');
  }

  /** 推進了一步：顯示在提示欄 */
  notice(q, o, cur, need, note = '') { this.raid.ui.notice({ title: q.title, text: objBrief(o), cur, need, note }); }

  /** 任務 q 的目標是不是都達成、可以直接回去回報了（要活著撤離才算的還不算） */
  ready(q) {
    return this.active.find((x) => x.q === q).objectives.every(({ o, cur, need, done, given }) => (o.type === 'pay' ? false
      : o.type === 'custom' ? cur >= need
      : fromStash(o) ? given + this.stored(o) >= need : done && o.mode !== 'raid'));
  }

  /** 撿到要上交或帶出來的物品也算推進。丟掉再撿不重複提示 */
  checkCarried() {
    for (const t of this.objs) if (t.o.type === 'take' && !t.done && this.raid.player.bag.count(t.o.item)) this.progress(t, 1);
    for (const { q, objectives } of this.active) for (const x of objectives) {
      if (!fromStash(x.o) || !x.here) continue;
      const n = this.raid.player.bag.count(x.o.item), stored = x.given + this.stored(x.o);
      const first = x.most == null;
      if (!first && n <= x.most) continue;
      const before = stored + (x.most ?? 0);
      x.most = n;
      if (!first && before < x.need) this.notice(q, x.o, Math.min(x.need, stored + n), x.need, stored + n >= x.need ? '帶著撤離' : '');
    }
  }

  /** 玩家擊殺敵人 e；weaponId 是造成最後一次非魔法傷害的武器（魔法傷害 null） */
  onKill(e, weaponId) {
    for (const t of this.objs) {
      const o = t.o;
      if (t.done || o.type !== 'kill' || !t.here) continue;
      if (!matchTarget(o.target, e)) continue;
      if (o.weapon) {
        if (!weaponId) continue;
        if (o.weapon.id && weaponId !== o.weapon.id) continue;
        if (o.weapon.kind && ITEMS[weaponId].weapon.kind !== o.weapon.kind) continue;
      }
      this.progress(t, 1);
    }
  }

  update(dt) {
    const p = this.raid.player;
    this.plantAt = null;
    for (const npc of this.npcs.values()) npc.update(dt, p.pos);
    if (!p.alive) return;
    if ((this.carryT -= dt) <= 0) {
      this.carryT = 0.25;
      this.checkCarried();
    }
    for (const t of this.objs) {
      if (t.done || !t.pos || !this.isOpen(t)) continue;
      const d = Math.hypot(t.pos.x - p.pos.x, t.pos.z - p.pos.z);
      if (!t.revealed && d <= QUEST_NEAR) {
        t.revealed = true;
        this.msg(`任務「${t.q.title}」：附近就是${t.o.label}，已標在小地圖上`);
      }
      if (d > t.r || t.o.type === 'talk') continue;
      if (t.o.type === 'visit') { this.progress(t, 1); continue; }
      // 安裝物品：身上有那件物品才能安裝
      const hasItem = p.bag.count(t.o.item) > 0;
      this.plantAt = { t, hasItem };
    }
  }

  /** 安裝任務物品的互動項目（格式見 interactions.js），不在安裝地點回傳 null */
  plantAction() {
    if (!this.plantAt) return null;
    const { t, hasItem } = this.plantAt, { player } = this.raid, id = t.o.item;
    return {
      ref: t, text: `${t.o.verb ?? '安裝'} ${itemName(id)}`, note: hasItem ? '' : missingNote(player, id) || '身上沒有這件物品',
      d: Math.hypot(t.pos.x - player.pos.x, t.pos.z - player.pos.z), ok: hasItem, hold: t.o.time ?? PLANT_TIME,
      run: () => {
        if (t.done || player.bag.count(id) < 1) return;
        player.bag.consume(id, 1);
        this.raid.ui.invDirty = true;
        this.progress(t, 1);
      },
    };
  }

  /** 和附近的任務 NPC 說話的互動項目：說完才算達成 */
  talkAction() {
    const { dialogue } = this.raid;
    const t = [...this.npcs.keys()].find((x) => !x.done && dialogue.inReach(x.pos));
    if (!t) return null;
    const npc = this.npcs.get(t), { name } = npc, { player } = this.raid, { item } = t.o;
    const ready = !item || player.bag.count(item) > 0;
    return dialogue.opening({ ref: t, ok: ready, note: ready ? '' : missingNote(player, item) || '身上沒有要交的物品', name, npc: t.o.npc, pos: t.pos, pages: t.o.lines, open: `和${name}說話`, done: () => {
      if (item) player.bag.consume(item, 1);
      this.progress(t, 1);
      this.raid.cutscenes.emit('talk', { quest: t.q.id, goal: t.i }, { npc });
    } });
  }

  /** 依玩家的視野顯示 NPC */
  updateVisibility(sight) { for (const npc of this.npcs.values()) npc.updateVisibility(sight); }

  dispose() { for (const npc of this.npcs.values()) npc.dispose(); }

  /** 小地圖要標的地點 */
  zones() { return this.objs.filter((t) => t.pos && t.revealed && !t.done && this.isOpen(t)); }

  /** HUD 的任務清單：這張地圖相關、還沒完成的目標 */
  lines() {
    const finds = this.active.flatMap(({ q, objectives }) => objectives
      .filter(({ o, need, here, open, given }) => o.type === 'retrieve' && here && open && given + this.stored(o) < need)
      .map(({ o, need }) => {
        const carried = Math.min(need, this.raid.player.bag.count(o.item));
        return { title: q.title, text: carried >= need ? `帶著${itemName(o.item)}撤離` : objText(o), cur: carried, need, done: carried >= need };
      }));
    return this.objs.filter((t) => t.here && (!t.done || t.o.mode === 'raid') && this.isOpen(t))
      .map((t) => ({ title: t.q.title, text: objText(t.o), cur: t.cur, need: t.need, done: t.done })).concat(finds);
  }

  /** 背包任務頁：要去這張地圖或不限地圖的已接任務，上交與帶出道具的進度以倉庫為準 */
  inventoryGroups() {
    return this.active.filter(({ q }) => {
      const maps = questMaps(q);
      return !maps.length || maps.includes(this.mapId);
    }).map(({ q, objectives }) => ({
      q,
      objectives: objectives.map(({ o, cur, need, here, geared, given }) => {
        if (!fromStash(o)) return { o, cur, need, here, geared };
        const stored = this.stored(o);
        const carried = this.raid.player.bag.count(o.item);
        return { o, cur: Math.min(given + stored, need), need, here, given, stored, carried };
      }),
    }));
  }

  /** 正要從這個撤離點完成轉移目標的任務 id */
  leavingBy(exit) {
    return this.objs.find((t) => t.o.type === 'transit' && t.here && !t.done && t.o.exit === exit.name)?.q.id;
  }

  /** 戰局結束：依進度模式算出寫回存檔的進度 { 任務 id: { 目標序號: 進度 } } */
  result(outcome, exit = null) {
    const ok = outcome === 'extracted';
    if (ok) for (const t of this.objs) if (t.o.type === 'transit' && t.here && t.o.exit === exit?.name) t.cur = t.need;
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

/** 這一局第一次抵達、有抵達演出的轉移目標（要在 applyQuestResult 之前算）：{ q, scene }，沒有就是 null */
export function arrivalScene(save, result) {
  for (const [qid, patch] of Object.entries(result || {})) {
    const r = save.quests?.[qid], q = QUEST[qid];
    if (!q || r?.state !== 'active') continue;
    const o = q.objectives.find((x, i) => x.arrival && patch[i] >= objNeed(x) && !(r.prog[i] >= objNeed(x)));
    if (o) return { q, scene: o.arrival };
  }
  return null;
}

/** 戰局結果寫回存檔 */
export function applyQuestResult(save, result) {
  for (const [qid, patch] of Object.entries(result || {})) {
    const r = save.quests?.[qid];
    if (!r || r.state !== 'active') continue;
    for (const [i, v] of Object.entries(patch)) r.prog[i] = v;
  }
}
