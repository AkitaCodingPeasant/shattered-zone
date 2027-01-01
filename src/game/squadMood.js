import { TEMPERS, TEMPER_RULES as RULES } from '../data/mercenaryTempers.js';
import { rand } from '../core/util.js';
import { packGrid } from '../core/grid.js';
import { roomFor } from '../core/slots.js';
import { FACTIONS, factionOf, sameCombatSide } from './factions.js';
import { operationTarget } from './operations.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const FORGET = 5;        // 這麼久沒看到，就要重新觀察（秒）
const CRATE_REACH = 6;   // 敵人離箱子這麼近算擋路（公尺）
const OWN_VOICE = 8;     // 聲音離玩家這麼近，當成是玩家發出的（公尺）

/**
 * 傭兵小隊的性格（data/mercenaryTempers.js）：挑對手、聽到槍聲的反應、繞開不想惹的人。
 * 照現在的隊長，隊長倒下就換成下一個人的性格。沒有性格的小隊（模擬器、奧托的熟人）這裡什麼都不做。
 */
export class SquadMood {
  constructor(squad) {
    this.squad = squad;
    this.marks = new Map();     // 自己挑上的對手 → { at 最後看到的時間, opening 還沒動過手, shot 已經開過第一槍的隊員 }
    this.looked = new Map();    // 看到但還不敵對的人 → { from 從什麼時候開始看, at 最後看到的時間 }
    this.rolls = new WeakMap(); // 新手對每個人擲的骰子
    this.restUntil = 0;
    this.steerAt = 0;
    this.shunned = null;        // 剛繞開的地方 { pos, until }
    this.rumor = null;          // 等打完要過去看的槍聲 { pos, at }
    this.listening = null;      // 停下來聽的方向 { pos, until }
    this.listenAt = 0;
  }

  get temper() {
    const { leader, members } = this.squad;
    return TEMPERS[(leader ?? members[0])?.temper] ?? null;
  }
  /** 全隊剩下的生命比例，倒下的算 0 */
  get health() {
    let hp = 0, max = 0;
    for (const m of this.squad.members) { max += m.maxHp; if (m.alive) hp += m.hp; }
    return max ? hp / max : 0;
  }
  get nerve() { return this.temper?.nerve ?? 1; }
  /** 挑起的這一架打不下去了 */
  get broken() { return this.marks.size > 0 && this.health < this.temper?.brave; }

  /** 撤退：放棄挑上的對手，過一陣子才再找架打 */
  giveUp() {
    this.marks.clear();
    this.restUntil = this.squad.raid.elapsed + RULES.rest;
  }

  mark(actor) {
    this.marks.set(actor, { at: this.squad.raid.elapsed, opening: true, shot: new Set() });
    this.looked.delete(actor);
  }

  /** 每次思考呼叫：alive 活著的隊員，spare 扣掉眼前敵人後還剩多少戰力 */
  think(alive, spare, power) {
    const { temper, squad } = this, { raid, leader: lead } = squad, now = raid.elapsed;
    if (!temper) return;
    for (const [actor, m] of this.marks) {
      if (squad.contacts.has(actor)) m.at = now;
      if (!actor.alive || now - m.at > RULES.keep) this.marks.delete(actor);
    }
    const groups = this.survey(alive, power), unwanted = [];
    const ready = now >= this.restUntil && this.health > temper.brave;
    for (const g of groups) {
      const odds = ready ? this.oddsFor(g, alive) : null;
      if (odds == null || g.power * odds > spare) { unwanted.push(g); continue; }
      if (odds) spare -= g.power;
      for (const o of g.actors) this.mark(o);
    }
    if (!lead.resting || lead.sees || squad.mission.kind === 'rob') return;
    this.steer(unwanted);
    if (this.rumor && now - this.rumor.at > RULES.wait) {
      squad.goal = this.rumor.pos;
      this.rumor = null;
    }
    if (temper.leaves && squad.leaveAt > now && !roomFor(lead.bag, { id: 'kit_basic', qty: 1 })) squad.goHome();
  }

  /** 看得到、還不敵對的人，同一夥的算一組：[{ kind, actors, near 最近的離隊長多遠, power }] */
  survey(alive, power) {
    const { raid, leader: lead } = this.squad, now = raid.elapsed, groups = new Map();
    for (const [o, seen] of this.looked) if (!o.alive || now - seen.at > FORGET) this.looked.delete(o);
    for (const o of raid.actors) {
      if (!o.alive || sameCombatSide(lead, o) || lead.hostileTo(o)) continue;
      const player = o === raid.player;
      // 狙擊手杭特另外處理；事件的渡鴉、背著事件物資的人、玩家行動的目標與召喚出來的不挑
      if (!player && (o.typeId === 'hunter' || o.ownSide != null || o.haul || o.summoner || operationTarget(raid, o))) continue;
      if (!alive.some((m) => m.canSee(o))) continue;
      const faction = factionOf(o);
      const kind = player ? 'player' : o.isBoss ? 'boss' : faction === 'mercenary' ? 'squad' : faction === 'wanderer' ? 'wanderer' : 'grunt';
      const key = kind === 'grunt' ? faction : kind === 'squad' ? o.squadId : o;
      const seen = this.looked.get(o) ?? { from: now };
      seen.at = now;
      this.looked.set(o, seen);
      let g = groups.get(key);
      if (!g) groups.set(key, g = { kind, faction, actors: [], near: Infinity, power: 0 });
      g.actors.push(o);
      g.near = Math.min(g.near, flat(o.pos, lead.pos));
      g.power += power(o);
    }
    return [...groups.values()].sort((a, b) => a.near - b.near);
  }

  /** 要不要打這一組：不打回傳 null，要打回傳自己的戰力得是對方的幾倍（0 = 不計較） */
  oddsFor(g, alive) {
    const { temper, squad } = this, { raid, leader: lead } = squad, p = raid.player;
    const rule = temper.fights[g.kind], first = g.actors[0];
    if (!rule || g.near > (rule.range ?? Infinity) || alive.length < (rule.size ?? 1)) return null;
    if (g.kind === 'player' && raid.mode.hunted === false) return null;
    if (g.kind !== 'player' && g.near > RULES.blocks && flat(lead.pos, p.pos) > RULES.far) return null;
    if (FACTIONS[g.faction]?.unites && !temper.reckless) return null;
    // 玩家正在打的 Boss，最多一隊過來插手
    if (g.kind === 'boss' && (first.fromPlayer > 0 || first.target === p) && raid.mercenarySquads.some((s) => s !== squad && s.leader && s.mood.marks.has(first))) return null;
    if (rule.watch && raid.elapsed - this.looked.get(first).from < rule.watch) return null;
    const helping = g.actors.some((o) => o.sees && o.target === p) && flat(lead.pos, p.pos) < RULES.help;
    switch (rule.when) {
      case 'weak': if (!this.weak(g, alive.length >= rule.crowd)) return null; break;
      case 'laden': if (!first.pack || packGrid(first.pack).cells < rule.cells) return null; break;
      case 'blocking': if (g.actors.length > rule.max || !this.blocksCrate(g)) return null; break;
      case 'foe': if (!FACTIONS[g.faction].attacks.player) return null; if (helping) return RULES.helpOdds; break;
      case 'helping': if (!helping) return null; break;
      case 'nervous': if (!this.nervous(first, rule.chance)) return null; break;
    }
    return rule.odds ?? 0;
  }

  /** 有便宜可撿：受傷、正在和別人打；玩家另外算正在搜刮或用藥、我方人多，一般敵人另外算落單 */
  weak({ kind, actors }, crowd) {
    const { raid } = this.squad, p = raid.player;
    if (actors.some((o) => o.hp < o.maxHp * RULES.hurt)) return true;
    if (kind === 'player') return crowd || !!p.heal || !!raid.lootTarget || raid.enemies.some((o) => o.alive && o.sees && o.target === p && flat(o.pos, p.pos) < RULES.help);
    if (kind === 'grunt' && actors.length === 1) return true;
    return actors.some((o) => o.sees && o.target?.alive && o.target.squad !== this.squad);
  }

  blocksCrate({ actors }) {
    return this.squad.raid.containers.some((c) => !c.body && !c.lock && !c.searched && actors.some((o) => flat(o.pos, c.pos) < CRATE_REACH));
  }

  nervous(actor, chance) {
    if (!this.rolls.has(actor)) this.rolls.set(actor, Math.random() < chance);
    return this.rolls.get(actor);
  }

  /** 繞開不想打的人：往反方向換一個目的地 */
  steer(groups) {
    const { avoid } = this.temper, { raid } = this.squad;
    if (raid.elapsed < this.steerAt) return;
    const g = groups.find(({ kind, near }) => kind !== 'wanderer' && near < ((kind === 'player' ? avoid.player : avoid.others) ?? 0));
    if (g) this.steerFrom(g.actors[0].pos);
  }

  steerFrom(pos) {
    const { squad } = this, { raid, leader: lead } = squad, to = squad.retreatPoint(pos);
    this.steerAt = raid.elapsed + RULES.steer;
    this.shunned = { pos: pos.clone(), until: raid.elapsed + RULES.steer * 2 };
    if (!to) return;
    squad.goal = to;
    lead.field?.stop();
    lead.path = [];
    lead.repathT = 0;
  }

  /** 剛繞開的地方附近先不搜 */
  shuns(pos) { return !!this.shunned && this.squad.raid.elapsed < this.shunned.until && flat(this.shunned.pos, pos) < RULES.shun; }

  /** 隊員聽到聲音。回傳 true = 照原本的方式過去查看 */
  hear(member, pos) {
    const { squad } = this, { raid } = squad, now = raid.elapsed, p = raid.player.pos;
    if (now < RULES.grace.time && flat(pos, p) < OWN_VOICE && flat(member.pos, p) > RULES.grace.range) return false;
    let { noise } = this.temper;
    if (noise === 'nervous') noise = Math.random() < 0.5 ? 'go' : 'away';
    if (noise === 'go') return true;
    if (!squad.leader?.alive || squad.withdrawing || squad.members.some((m) => m.alive && m.sees)) return false; // 是自己人在開火
    if (noise === 'wait') this.rumor = { pos: pos.clone(), at: now };
    else if (noise === 'away') { if (now >= this.steerAt && squad.mission.kind !== 'rob') this.steerFrom(pos); }
    else if (now >= this.listenAt) {
      this.listening = { pos: pos.clone(), until: now + rand(...RULES.listen) };
      this.listenAt = this.listening.until + RULES.listenGap;
    }
    return false;
  }

  /** 正在停下來聽的方向 */
  get ear() { return this.listening && this.squad.raid.elapsed < this.listening.until ? this.listening.pos : null; }
}
