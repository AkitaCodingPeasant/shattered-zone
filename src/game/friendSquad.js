import { EXTRACT_RADIUS } from '../config.js';
import { FRIENDS } from '../data/localEvents.js';
import { ITEMS } from '../data/items.js';
import { rand } from '../core/util.js';
import { roomFor } from '../core/slots.js';
import { setChibiPack } from './chibi.js';
import { Skill } from './skills.js';
import { nearTriangle, redGround } from './groundWarnings.js';
import { NORMAL_MODE } from './enemy.js';
import { sameCombatSide } from './factions.js';
import { Mercenary, MercenarySquad } from './mercenaries.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const THINK = 0.25;       // 多久找一次威脅、更新共享的視野（秒）
const THREAT_RANGE = 45;  // 理會多近的威脅（公尺）
const REPATH = 0.5;       // 重新尋路的間隔（秒）
const ONE_HIT = 0.4;      // 這麼短時間內的命中算同一下（霰彈、連段）
const STRAY = 14;         // 隊員離領隊超過這麼遠就用跑的（公尺）
const AWAY = Array.from({ length: 24 }, (_, i) => [Math.sin(i / 12 * Math.PI), Math.cos(i / 12 * Math.PI)]); // 離開紅色範圍時試的方向
const VANISH = 45;        // 告別後離玩家這麼遠、又看不到就離場（公尺）

/** 奧托的熟人：不會主動打玩家，也不會傷到玩家；誤傷他幾下以內不計較，打過頭或打死人才翻臉 */
class Friend extends Mercenary {
  constructor(raid, pos, squad, opts) {
    super(raid, pos, squad, opts);
    this.swapsPack = true;
    this.clip.outline(false); // 不是敵人，不描紅色輪廓
    this.hardSkill = this.skill;     // 一般傭兵的次數與冷卻，翻臉後換回來
    this.skill = new Skill(this.skill.id);
    this.fleeing = null;             // 閃避還在冷卻，先用跑的 { x, z, until }
  }

  /** 對話人像（ui/speaker.js）用的模型：長相和身上的裝備都和本人一樣。裝備換了 portraitKey 就會變 */
  get portraitKey() { return [this.mesh.userData.weaponKey, ...this.armor.map((it) => it?.id), this.pack?.id].join(); }
  makePortrait() {
    const { skinIndex: skin, hairColor: hair, hairStyle } = this.mesh.userData;
    const mesh = this.makeModel({ skin, hair, hairStyle });
    setChibiPack(mesh, this.pack?.id ?? null);
    return mesh;
  }

  /** 是玩家或玩家召喚的 */
  ofPlayer(o) { const p = this.raid.player; return o === p || (!!o && o.summoner === p); }
  /** 還當玩家是自己人 */
  get trusts() { return !this.squad.betrayed; }
  /** 幫玩家的人不因難度變弱，翻臉後才照難度 */
  get mode() { return this.trusts ? NORMAL_MODE : super.mode; }

  canHit(o) { return !(this.trusts && this.ofPlayer(o)); }

  hostileTo(o) {
    if (!o?.alive || o === this || sameCombatSide(this, o)) return false;
    if (this.ofPlayer(o)) return !this.trusts;
    return this.squad.foes.has(o) || this.grudge.has(o) || (o.squadId != null && this.squad.rivals.has(o.squadId));
  }

  /** 和玩家一起行動時不先惹事 */
  waryOf(o) { return !this.squad.joined && !this.ofPlayer(o) && super.waryOf(o); }
  provokedBy(o) { if (!this.trusts || !this.ofPlayer(o)) super.provokedBy(o); }
  hear(pos) { if (!this.trusts) super.hear(pos); }
  reactToShot(from, shooter = null) { if (!this.trusts || !this.ofPlayer(shooter)) super.reactToShot(from); }

  onAttacked(attacker, blocked = false, dot = false) {
    if (this.trusts && this.ofPlayer(attacker)) {
      if (!blocked && !dot) this.squad.struck();
      if (this.trusts) return;
    }
    super.onAttacked(attacker, blocked, dot);
  }

  // ---------- 閃避：察覺到的攻擊一定閃，優先於其他行動 ----------
  get canEvade() { return this.trusts ? this.alive && this.skill.ready && this.staggerT <= 0 : super.canEvade; }
  get evadeOdds() { return this.trusts ? 1 : super.evadeOdds; }
  get evadeDelay() { return this.trusts ? 0 : super.evadeDelay; }

  /** 沒有無敵的位移要在命中前整段走完，一次不夠遠就留兩次的時間 */
  evadeLead(clearance) {
    const { def, charges } = this.skill;
    if (!this.trusts || def.iframes) return super.evadeLead(clearance);
    return Math.min(charges, Math.ceil(clearance / def.dist)) * def.dur + FRIENDS.evade.early;
  }

  /** 已經來不及等下一幀：馬上閃。沒有無敵的可能一次躲不開，還打得到就再問 */
  queueEvasion(...args) {
    const ok = super.queueEvasion(...args), plan = this.pendingEvasion;
    if (!ok || !this.trusts) return ok;
    if (plan.at <= this.raid.elapsed) {
      this.pendingEvasion = null;
      this.startEvasion(plan.yaw, plan.attacker, plan.lateral);
    }
    return this.skill.def.iframes ? true : 'later';
  }

  /** 瞄準、揮刀、用藥都放下，裝填邊閃邊繼續 */
  leap(dx, dz) {
    if (!this.trusts) return super.leap(dx, dz);
    if (!this.skill.start(dx, dz)) return false;
    this.dropAction();
    return true;
  }

  /** 四周都不夠寬時，挑空間最大的方向；翻滾有無敵，原地滾也躲得掉 */
  startEvasion(yaw, attacker, lateral) {
    if (super.startEvasion(yaw, attacker, lateral)) return true;
    if (!this.trusts) return false;
    const yaws = this.evasionYaws(yaw, attacker, lateral), { dist, iframes } = this.skill.def;
    for (const k of [0.7, 0.4, 0.2]) for (const a of yaws) if (this.open(Math.sin(a), Math.cos(a), dist * k)) return this.leap(Math.sin(a), Math.cos(a));
    return iframes && this.leap(Math.sin(yaws[0]), Math.cos(yaws[0]));
  }

  tryShotEvasion(shooter, yaw, eta, lateral, clearance) {
    if (!this.trusts || (this.canEvade && !this.pendingEvasion)) return super.tryShotEvasion(shooter, yaw, eta, lateral, clearance);
    const side = Math.sign(lateral) || 1;
    return this.runFrom(Math.cos(yaw) * side, -Math.sin(yaw) * side);
  }

  tryMeleeEvasion(attacker, eta, clearance) {
    if (!this.trusts || (this.canEvade && !this.pendingEvasion)) return super.tryMeleeEvasion(attacker, eta, clearance + (this.trusts ? FRIENDS.evade.margin + ((attacker.weapon?.melee && attacker.weapon.meleeStep.lunge) || 0) : 0));
    const dx = this.pos.x - attacker.pos.x, dz = this.pos.z - attacker.pos.z, d = Math.hypot(dx, dz) || 1;
    return this.runFrom(dx / d, dz / d);
  }

  /** 現在閃不了：先往 x, z 方向跑，並要求下一幀再問一次 */
  runFrom(x, z) {
    if (!this.pendingEvasion) this.fleeing = { x, z, until: this.raid.elapsed + 0.1 };
    return 'later';
  }

  /** 正後方或正側面有牆時改走斜的；翻滾先往旁邊，不要滾進對手懷裡 */
  evasionYaws(yaw, attacker, lateral) {
    const first = super.evasionYaws(yaw, attacker, lateral);
    if (!this.trusts) return first;
    if (attacker) return [0, 0.8, -0.8, 1.57, -1.57].map((turn) => first[0] + turn);
    const side = (Math.sign(lateral) || 1) * Math.PI / 2;
    return [side, -side, side * 1.5, -side * 1.5, side / 2, -side / 2].map((turn) => yaw + turn);
  }

  open(x, z, dist) {
    const { world } = this.raid, to = this.pos.clone();
    to.x += x * dist;
    to.z += z * dist;
    to.y = world.walkHeightAt(to.x, to.z, this.pos.y);
    return world.standable(to, this.radius) && world.clearPath(this.pos, to, this.radius);
  }

  /** 每一幀先看要不要躲：站在紅色範圍裡就離開，閃避還在冷卻就用跑的。回傳 true = 這一幀用來躲 */
  avoid(dt) {
    if (!this.trusts) return false;
    if (this.leaveRed(dt)) return true;
    const run = this.fleeing;
    if (!run || run.until < this.raid.elapsed || !this.open(run.x, run.z, 0.6)) return false;
    this.dash(dt, run.x, run.z);
    return true;
  }

  leaveRed(dt) {
    const red = redGround(this), { x: px, z: pz } = this.pos, { redGap, redRun } = FRIENDS.evade;
    const inside = (x, z) => red.some((t) => nearTriangle(t, x, z, redGap));
    if (!red.length || !inside(px, pz)) return false;
    let best = null;
    for (const [x, z] of AWAY) {
      let out = 0.3;
      while (out < 8 && inside(px + x * out, pz + z * out)) out += 0.3;
      if ((!best || out < best.out) && this.open(x, z, out)) best = { x, z, out };
    }
    if (!best) return false;
    const { x, z, out } = best;
    if (out > this.t.run * this.moveMul * redRun && this.canEvade && this.open(x, z, this.skill.def.dist) && this.skill.start(x, z)) {
      this.pendingEvasion = null;
      this.dropAction();
    } else this.dash(dt, x, z);
    return true;
  }

  /** 放下手上的事往 x, z 跑，裝填不中斷 */
  dash(dt, x, z) {
    this.dropAction();
    const step = this.t.run * this.moveMul * dt;
    this.running = true;
    this.raid.world.move(this.pos, x * step, z * step, this.radius);
  }

  dropAction() {
    this.field?.stop();
    this.aimT = null;
    this.weapon.burstLeft = 0;
    this.weapon.melee = null;
    this.path = [];
    this.repathT = 0;
  }

  /** 背包和口袋都塞滿了 */
  get full() { return !roomFor(this.bag, { id: 'bandage', qty: 1 }); }

  // ---------- 身手（drill）：邀你打 Boss 的隊伍邊打邊走位 ----------
  /** 裝填、受傷用藥時躲到掩體後，好了才出來 */
  doCombat(dt) {
    const w = this.weapon, now = this.raid.elapsed;
    if (!this.drill || w.melee) { super.doCombat(dt); return; }
    // 受傷又有藥：躲 rest 秒，隔一樣久才會再躲
    if (!this.mending && this.hp < this.maxHp * this.drill.heal && now > (this.mendAt ?? 0) && this.bag.items().some((it) => ITEMS[it.id].heal)) {
      this.mending = true;
      this.mendAt = now + this.drill.rest;
    }
    if (this.mending && (now > this.mendAt || (this.hp >= this.maxHp * 0.95 && !this.field.heal))) {
      this.mending = false;
      this.field.stop();
      this.mendAt = now + this.drill.rest;
    }
    if (!this.mending && (this.isMelee || !w.reloading)) { this.shelter = null; super.doCombat(dt); return; }
    if (this.sees) this.lastKnown.copy(this.target.pos);
    this.lostT = 0;
    this.aimT = null;
    this.shelter ??= this.raid.world.findCoverPath(this.pos, this.lastKnown, this.radius, this.drill.cover) ?? [];
    if (this.shelter.length) {
      this.path = this.shelter;
      this.followPath(dt, this.t.run);
    } else {
      this.face(this.yawTo(this.lastKnown), dt, 6);
      if (this.sees) this.sidestep(dt);
      else if (this.mending) this.field.updateHeal(dt);
    }
  }

  rangedCombat(dt, d, desired) {
    super.rangedCombat(dt, d, desired);
    if (this.drill && !this.path.length && (this.aimT != null || !this.weapon.ready())) this.sidestep(dt);
  }

  /** 面向對手橫移，隨機換邊，撞牆就往回走；太近就斜著往後退 */
  sidestep(dt) {
    const { strafe, turn } = this.drill, step = this.t.speed * this.moveMul * strafe * dt;
    this.sideT = (this.sideT ?? 0) - dt;
    if (this.sideT <= 0) { this.sideT = rand(...turn); this.side = Math.random() < 0.5 ? -1 : 1; }
    const near = !this.isMelee && this.target && flat(this.target.pos, this.pos) < this.fireBand().near;
    const a = this.yaw + (near ? Math.PI * 0.75 : Math.PI / 2) * this.side, { x, z } = this.pos;
    this.raid.world.move(this.pos, Math.sin(a) * step, Math.cos(a) * step, this.radius);
    if (Math.hypot(this.pos.x - x, this.pos.z - z) < step * 0.3) this.side = -this.side;
  }

  doPatrol(dt) {
    const order = this.sees ? null : this.squad.orderFor(this);
    if (!order) return;
    const { pos, stop = 1.5, go = stop, speed = this.t.speed, look } = order;
    const moving = this.path.length > 0;
    if (!pos || flat(pos, this.pos) <= (moving ? stop : go)) {
      this.path = [];
      this.travelGoal = null;
      if (look && flat(look, this.pos) > 0.5) this.face(this.yawTo(look), dt, 5);
      return;
    }
    this.repathT -= dt;
    if (this.repathT <= 0 && (!moving || !this.travelGoal || flat(this.travelGoal, pos) > 1.5)) {
      this.repathT = REPATH;
      this.travelGoal = pos.clone();
      this.path = this.raid.world.findPath(this.pos, pos, this.radius) || [];
      if (!this.path.length) this.squad.blocked(this);
    }
    this.followPath(dt, speed);
  }
}

/**
 * 奧托的熟人的小隊。要去哪裡、做什麼由事件（friends.js）決定，寫在 mode：
 *   camp   原地休息；walk 走向 goal；meet 玩家在旁邊，停下來
 *   lead   帶玩家去打 Boss（goal）；hold 停下來等玩家；fight 開打；loot 領隊去搜 Boss（goal）
 *   escort 跟著玩家；leave 走去撤離點
 * joined：正和玩家一起行動，會共享視野、幫玩家打在打的對手。
 */
export class FriendSquad extends MercenarySquad {
  constructor(...args) {
    super(...args);
    this.friendly = true;
    this.mode = 'camp';
    this.joined = false;
    this.betrayed = false;
    this.killed = false;      // 玩家打死過這一隊的人
    this.foes = new Set();    // 認定的敵人
    this.spotted = new Set(); // 他們看得到、要告訴玩家的對象
    this.strikes = [];
    this.stuck = 0;           // 連續幾次走不到目的地
    this.nextLook = 0;
  }

  recruit(opts) {
    const { raid, spawn, members } = this;
    const pos = members.length ? raid.world.randomFloorNear(spawn, 3) ?? spawn : spawn;
    const member = new Friend(raid, pos, this, { ...opts, hp: FRIENDS.hp, feather: FRIENDS.feather });
    members.push(member);
    return member;
  }

  get alive() { return this.members.filter((m) => m.alive); }
  get withdrawing() { return !!this.exit && !this.betrayed; }
  /** 手上正忙著打，或還在找人 */
  get fighting() { return this.members.some((m) => m.alive && (m.sees || !m.resting)); }

  // ---------- 和玩家的關係 ----------
  /** 被玩家打中一下 */
  struck() {
    const now = this.raid.elapsed, { strikes } = this;
    if (now - (strikes.at(-1) ?? -Infinity) < ONE_HIT) return;
    this.strikes = [...strikes.filter((t) => now - t < FRIENDS.forgive), now];
    if (this.strikes.length >= FRIENDS.patience[this.fighting ? 1 : 0]) this.betray();
    else this.onWarn?.();
  }

  betray() {
    if (this.betrayed) return;
    const p = this.raid.player;
    this.betrayed = true;
    this.joined = false;
    this.exit = null;
    this.mode = 'camp';
    this.spotted.clear();
    for (const m of this.alive) {
      m.clip.outline(true);
      m.skill = m.hardSkill;
      m.pendingEvasion = m.fleeing = null;
      m.rally();
      m.provokedBy(p);
      m.lastKnown.copy(p.pos);
      m.enterSearch(p.pos);
    }
    this.onBetray?.();
  }

  /** 有隊員倒下 */
  onLoss(killer) {
    const p = this.raid.player;
    if (killer !== p && killer?.summoner !== p) return;
    this.killed = true;
    this.onMurder?.();
    this.betray();
  }

  // ---------- 小隊的判斷（取代傭兵的任務與撤退） ----------
  observe() {}
  observeSniper() {}
  onKill() {}
  allowsLoot(member, c) {
    return this.mode === 'escort' && c.claim === this && flat(this.raid.player.pos, member.pos) < FRIENDS.escort.loot;
  }

  think() {
    for (const o of this.turns.keys()) if (!o.alive) this.turns.delete(o);
    for (const o of this.foes) if (!o.alive) this.foes.delete(o);
    if (this.mode !== 'leave' || this.betrayed) return;
    const { raid } = this;
    if (this.exit && raid.events?.shutFor(this.exit)) this.exit = null;
    if (!this.exit && raid.elapsed >= this.nextExitPlan) this.planExtraction(this.alive);
  }

  update(dt) {
    super.update(dt);
    const { raid } = this;
    if (!this.leader || raid.elapsed < this.nextLook) return;
    this.nextLook = raid.elapsed + THINK;
    if (this.betrayed) return;
    if (this.mode === 'leave') {
      for (const m of this.alive) if (m.resting && raid.events.clear(m.pos, VANISH)) raid.withdrawMercenary(m);
      return;
    }
    this.findFoes();
    this.lookOut();
  }

  /** 正在打他們的人；一起行動時，也包括正在打玩家的、玩家打傷的 */
  findFoes() {
    const { raid, joined, leader } = this, p = raid.player;
    for (const o of raid.enemies) {
      if (!o.alive || o.squad === this || this.foes.has(o) || flat(o.pos, leader.pos) > THREAT_RANGE) continue;
      const { target } = o, aims = o.sees && target?.alive && o.hostileTo(target);
      if ((aims && (target.squad === this || (joined && target === p))) || (joined && o.fromPlayer > 0 && flat(o.pos, p.pos) < THREAT_RANGE)) this.foes.add(o);
    }
  }

  /** 玩家在 FRIENDS.share 公尺內、中間沒有牆的隊員，把看得到的人告訴玩家 */
  lookOut() {
    this.spotted.clear();
    if (!this.joined) return;
    const { raid } = this, p = raid.player;
    const near = this.alive.filter((m) => flat(m.pos, p.pos) <= FRIENDS.share && raid.world.hasSightLOS(p.pos.x, p.pos.z, m.pos.x, m.pos.z, p.pos.y, m.pos.y));
    for (const o of raid.enemies) if (o.alive && o.squad !== this && near.some((m) => m.canSee(o))) this.spotted.add(o);
  }

  // ---------- 移動 ----------
  /** 隊員現在該去哪裡：{ pos 目的地、stop 走到多近停下、go 離多遠才再出發、speed、look 站定後看向哪裡 } */
  orderFor(m) {
    const { leader, mode, goal, raid } = this, player = raid.player.pos;
    if (this.betrayed) return null;
    if (this.exit) return { pos: this.exit.pos, stop: EXTRACT_RADIUS - m.radius };
    if (mode === 'meet' || mode === 'hold') return { look: player };
    if (mode === 'escort') {
      const [stop, go] = FRIENDS.escort.near, gap = flat(player, m.pos);
      return { pos: player, stop, go, speed: gap > go + 1 || (m.running && gap > stop + 1) ? m.t.run : m.t.speed };
    }
    if (mode === 'camp') return m === leader ? { look: this.members[1]?.pos } : { pos: leader.pos, stop: 2.5, go: 4, look: leader.pos };
    if (m !== leader) return { pos: leader.pos, stop: 2 + this.members.indexOf(m), go: 5, speed: flat(m.pos, leader.pos) > STRAY ? m.t.run : m.t.speed };
    if (!goal) return null;
    if (mode === 'walk') return { pos: goal, stop: 3, speed: m.t.speed * 0.5 };
    return { pos: goal, stop: 1.2, look: goal };
  }

  blocked(member) { if (member === this.leader) this.stuck++; }

  /** 告別，走去撤離點 */
  depart() {
    this.mode = 'leave';
    this.joined = false;
    this.goal = null;
    this.spotted.clear();
    this.leaveAt = this.raid.elapsed;
    this.nextExitPlan = 0;
  }
}
