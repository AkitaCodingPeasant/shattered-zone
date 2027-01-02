import { EXTRACT_RADIUS } from '../config.js';
import { FRIENDS } from '../data/localEvents.js';
import { roomFor } from '../core/slots.js';
import { setChibiPack } from './chibi.js';
import { rand } from '../core/util.js';
import { Skill } from './skills.js';
import { nearTriangle, redGround } from './groundWarnings.js';
import { meleeHandling, NORMAL_MODE, rollWeapon } from './enemy.js';
import { sameCombatSide } from './factions.js';
import { MERCENARY_TIERS } from '../data/mercenaryLoadout.js';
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

  // ---------- 遠程與近戰兩把武器 ----------
  /** 常換武器的人不合併模型 */
  get mergesModel() { return !this.spareItem; }

  /** 另外帶一把近戰武器：spareItem 是沒拿在手上的那一把，陣亡時一起掉落 */
  carryBlade({ blade, mods, modGrades, tier }) {
    const k = MERCENARY_TIERS[tier], { dmgMul, windupMul, attackGap } = meleeHandling(blade);
    this.spareItem = rollWeapon(blade, mods, modGrades);
    this.handlings = { gun: { dmgMul: this.t.dmgMul }, blade: { dmgMul, windupMul: windupMul * k.windup, attackGap: attackGap.map((t) => t * k.gap) } };
    this.swapAt = this.unseenT = 0;
  }

  /** 對手貼近就換近戰，拉開或看不到人就換回遠程 */
  chooseArm(dt) {
    const { swap } = FRIENDS, foe = this.target, w = this.weapon;
    this.unseenT = this.sees ? 0 : this.unseenT + dt;
    if (this.raid.elapsed < this.swapAt || w.melee || this.skill.active || this.staggerT > 0 || this.field?.heal || this.field?.searching) return;
    const fights = this.state === 'combat' && this.sees && foe?.alive, d = fights ? flat(foe.pos, this.pos) : Infinity;
    if (this.isMelee) {
      if (fights ? d > swap.sheath : this.unseenT > swap.unseen) this.swapArm();
      return;
    }
    const empty = w.usesMag && w.mag <= 0;
    if (d > (empty ? swap.empty : swap.draw) || this.mending) return;
    const { world } = this.raid;
    if (!world.bigGap(this.pos.y, foe.pos.y) && world.clearPath(this.pos, foe.pos, this.radius)) this.swapArm();
  }

  swapArm() {
    const { time, lock } = FRIENDS.swap, held = this.weapon.item;
    this.setLootWeapon(this.spareItem);
    this.spareItem = held;
    Object.assign(this.t, this.isMelee ? this.handlings.blade : this.handlings.gun);
    this.quick = false;
    this.attackGap = time;
    this.swapAt = this.raid.elapsed + lock;
    this.stopMoving();
  }

  update(dt) {
    if (this.spareItem && this.alive && dt > 0) this.chooseArm(dt);
    super.update(dt);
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
  get hpMul() { return this.squad?.betrayed ? super.hpMul : 1; } // 建構中還沒有 squad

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
  get full() { return !roomFor(this.bag, { id: 'kit_basic', qty: 1 }); }

  /** 直直走向 pos，越近越慢，才不會走走停停 */
  walkTo(dt, pos) {
    const dx = pos.x - this.pos.x, dz = pos.z - this.pos.z, d = Math.hypot(dx, dz), speed = Math.min(this.t.run, d * 2);
    this.path = [];
    this.travelGoal = null;
    this.repathT = 0;
    if (speed < 0.3) return;
    const step = speed * this.moveMul * dt;
    this.running = speed > this.t.speed * 1.2;
    this.face(Math.atan2(dx, dz), dt, 8);
    this.raid.world.move(this.pos, dx / d * step, dz / d * step, this.radius);
  }

  doPatrol(dt) {
    const order = this.sees ? null : this.squad.orderFor(this);
    if (!order) return;
    const { pos, stop = 1.5, go = stop, speed = this.t.speed, look, direct, repath = REPATH, weights } = order;
    if (direct) { this.walkTo(dt, pos); return; }
    const moving = this.path.length > 0;
    if (!pos || flat(pos, this.pos) <= (moving ? stop : go)) {
      this.path = [];
      this.travelGoal = null;
      if (look && flat(look, this.pos) > 0.5) this.face(this.yawTo(look), dt, 5);
      return;
    }
    this.repathT -= dt;
    if (this.repathT <= 0 && (!moving || weights || !this.travelGoal || flat(this.travelGoal, pos) > 1.5)) {
      this.repathT = repath;
      this.travelGoal = pos.clone();
      this.path = this.raid.world.findPath(this.pos, pos, this.radius, { weights: weights?.() }) || [];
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
 * regrouping：同行時玩家避戰走遠了，他放下對手、避開敵人繞路去會合。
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
    this.regrouping = false;
    this.attackedAt = -Infinity;  // 玩家最後一次攻擊的時間
    this.regroupAt = 0;           // 到這個時間才可以（再）避戰
    this.dangers = new Map();     // 看過的敵人 → 最後看到的位置，繞路時避開
    this.spared = new WeakMap();  // 避戰時放過的人 → 那時玩家對他造成的傷害，玩家再打他才又算敵人
  }

  recruit(opts) {
    const { raid, spawn, members } = this;
    const pos = members.length ? raid.world.randomFloorNear(spawn, 3) ?? spawn : spawn;
    const member = new Friend(raid, pos, this, { ...opts, hp: FRIENDS.hp, feather: FRIENDS.feather });
    if (opts.gear.blade) member.carryBlade(opts.gear);
    members.push(member);
    return member;
  }

  get alive() { return this.members.filter((m) => m.alive); }
  get withdrawing() { return !this.betrayed && (this.regrouping || (!!this.exit && !this.foes.size)); }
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
    this.joined = this.regrouping = false;
    this.exit = this.planning = null;
    this.mode = 'camp';
    this.spotted.clear();
    for (const m of this.alive) {
      m.clip.outline(true);
      m.fitHp();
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
    if (this.mode === 'escort' && dt > 0) { this.watchPlayer(dt); this.checkRegroup(); }
    if (!this.leader || raid.elapsed < this.nextLook) return;
    this.nextLook = raid.elapsed + THINK;
    if (this.betrayed) return;
    if (!this.regrouping) this.findFoes();
    if (this.mode === 'leave') {
      // 離開途中只管眼前的，追遠了就算了
      for (const o of this.foes) if (flat(o.pos, this.leader.pos) > THREAT_RANGE) this.foes.delete(o);
      for (const m of this.alive) if (m.resting && raid.events.clear(m.pos, VANISH)) raid.withdrawMercenary(m);
      return;
    }
    this.lookOut();
  }

  /** 正在打他們的人，還有正在打玩家的人（沒有一起行動時，要看得到玩家才幫）；一起行動時也包括玩家打傷的 */
  findFoes() {
    const { raid, joined, leader } = this, p = raid.player, helps = p.alive && (joined || this.alive.some((m) => m.canSee(p)));
    for (const o of raid.enemies) {
      if (!o.alive || o.squad === this || this.foes.has(o) || flat(o.pos, leader.pos) > THREAT_RANGE) continue;
      const { target } = o, aims = o.sees && target?.alive && o.hostileTo(target);
      if ((aims && (target.squad === this || (helps && target === p))) || (joined && o.fromPlayer > (this.spared.get(o) ?? 0) && flat(o.pos, p.pos) < THREAT_RANGE)) this.foes.add(o);
    }
  }

  // ---------- 避戰會合 ----------
  /** 同行時每一幀：玩家一陣子沒攻擊又走遠了，就放下對手去找他 */
  checkRegroup() {
    const { raid, leader: m } = this, p = raid.player, now = raid.elapsed, { calm, far, near } = FRIENDS.escort.regroup;
    if (raid.isExposed(p) || p.weapon?.melee) this.attackedAt = now;
    if (!m || this.betrayed) return;
    const gap = flat(m.pos, p.pos);
    if (this.regrouping) {
      this.noteDangers(m);
      if (gap < near || !p.alive) this.regrouping = false;
    } else if (p.alive && this.fighting && gap > far && now - this.attackedAt > calm && now >= this.regroupAt) this.breakOff(m);
  }

  breakOff(m) {
    this.dangers.clear();
    for (const o of this.foes) this.dangers.set(o, o.pos.clone());
    this.noteDangers(m);
    for (const o of this.raid.enemies) if (o.fromPlayer > 0) this.spared.set(o, o.fromPlayer);
    this.foes.clear();
    this.rivals.clear();
    this.regrouping = true;
    this.stuck = 0;
    m.grudge.clear();
    m.rally();
  }

  /** 看得到的敵人記下現在的位置，看不到的留著最後看到的位置 */
  noteDangers(m) {
    const now = this.raid.elapsed;
    if (now < (this.nextNote ?? 0)) return;
    this.nextNote = now + THINK;
    for (const o of this.dangers.keys()) if (!o.alive) this.dangers.delete(o);
    for (const o of this.raid.enemies) if (o.alive && o.squad !== this && o.hostileTo(m) && m.canSee(o)) this.dangers.set(o, o.pos.clone());
  }

  /** 敵人附近的路比較貴，找路時會繞開 */
  dangerWeights() {
    const { world } = this.raid, weights = new Map();
    for (const pos of this.dangers.values()) for (const [r, cost] of FRIENDS.escort.regroup.danger) world.pathWeights(pos, [pos], r, cost, weights);
    return weights;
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
  /** 隊員現在該去哪裡：{ pos 目的地、stop 走到多近停下、go 離多遠才再出發、speed、look 站定後看向哪裡、direct 不找路直接走過去、repath 多久可以重新找路 } */
  orderFor(m) {
    const { leader, mode, goal, raid } = this, player = raid.player.pos;
    if (this.betrayed) return null;
    if (this.exit) return { pos: this.exit.pos, stop: EXTRACT_RADIUS - m.radius };
    if (mode === 'meet' || mode === 'hold') return { look: player };
    if (mode === 'escort') return this.accompany(m);
    if (mode === 'camp') return m === leader ? { look: this.members[1]?.pos } : { pos: leader.pos, stop: 2.5, go: 4, look: leader.pos };
    if (m !== leader) return { pos: leader.pos, stop: 2 + this.members.indexOf(m), go: 5, speed: flat(m.pos, leader.pos) > STRAY ? m.t.run : m.t.speed };
    if (!goal) return null;
    if (mode === 'walk') return { pos: goal, stop: 3, speed: m.t.speed * 0.5 };
    return { pos: goal, stop: 1.2, look: goal };
  }

  /** 玩家正往哪裡走；idle 是停了幾秒 */
  watchPlayer(dt) {
    const { pos } = this.raid.player, was = this.pace ??= { x: pos.x, z: pos.z, dx: 0, dz: 0, idle: Infinity };
    const x = pos.x - was.x, z = pos.z - was.z, step = Math.hypot(x, z);
    was.x = pos.x;
    was.z = pos.z;
    if (step > 0.5 * dt) Object.assign(was, { dx: x / step, dz: z / step, idle: 0 });
    else was.idle += dt;
  }

  /** 同行：玩家走動就走在他旁邊，停下來就在附近閒晃；附近剛有敵人時只待在旁邊 */
  accompany(m) {
    const { raid, pace } = this, { world } = raid, player = raid.player.pos, { beside, stroll } = FRIENDS.escort;
    const gap = flat(player, m.pos), hurry = gap > 8 || (m.running && gap > 5);
    const open = (pos) => { pos.y = world.walkHeightAt(pos.x, pos.z, player.y); return world.standable(pos, m.radius) && world.clearPath(player, pos, m.radius); };
    if (this.regrouping) return { pos: player, stop: 2, speed: m.t.run, repath: FRIENDS.escort.regroup.repath, weights: () => this.dangerWeights() };
    if (!pace) return null;
    if (pace.idle < stroll.still) {
      m.stroll = null;
      const { dx, dz } = pace, side = Math.sign((m.pos.x - player.x) * dz - (m.pos.z - player.z) * dx) || 1;
      const at = (ahead, out) => { const pos = player.clone(); pos.x += dx * ahead + dz * side * out; pos.z += dz * ahead - dx * side * out; return pos; };
      // 走在旁邊；旁邊沒位置（沿著牆、過窄門）就跟在身後
      const spot = [at(...beside), at(-beside[1], 0)].find(open);
      // 走得直就直接走過去，不必一段一段找路
      if (spot && gap < 8 && world.clearPath(m.pos, spot, m.radius)) return { pos: spot, direct: true };
      return { pos: spot ?? player, stop: spot ? 0.6 : 2, speed: Math.min(m.t.run, flat(spot ?? player, m.pos) * 2), repath: 0.1 };
    }
    if (gap > stroll.near[1] + 1.5) return { pos: player, stop: stroll.near[1] - 1, speed: hurry ? m.t.run : m.t.speed };
    if (m.guarded) { m.stroll = null; return { look: null }; }
    const now = raid.elapsed;
    if (!m.stroll || now > m.stroll.until) {
      const a = Math.random() * Math.PI * 2, r = rand(...stroll.near), spot = player.clone();
      spot.x += Math.sin(a) * r;
      spot.z += Math.cos(a) * r;
      // 路線不要穿過玩家身上
      const wx = spot.x - m.pos.x, wz = spot.z - m.pos.z, t = Math.max(0, Math.min(1, ((player.x - m.pos.x) * wx + (player.z - m.pos.z) * wz) / (wx * wx + wz * wz || 1)));
      if (gap > 1.5 && Math.hypot(m.pos.x + wx * t - player.x, m.pos.z + wz * t - player.z) < 1.2) return null;
      if (!open(spot)) return null; // 下一幀換個方向再找
      const turn = Math.random() * Math.PI * 2, look = spot.clone();
      look.x += Math.sin(turn) * 5;
      look.z += Math.cos(turn) * 5;
      m.stroll = { pos: spot, look, until: now + flat(spot, m.pos) / (m.t.speed * stroll.pace) + rand(...stroll.pause) };
    }
    return { pos: m.stroll.pos, stop: 0.5, speed: m.t.speed * stroll.pace, look: m.stroll.look };
  }

  blocked(member) {
    if (member !== this.leader) return;
    this.stuck++;
    if (!this.regrouping || this.stuck < 3) return;
    this.regrouping = false; // 走不到玩家身邊：先照常應戰，等一下再試
    this.regroupAt = this.raid.elapsed + FRIENDS.escort.regroup.retry;
  }

  /** 告別，走去撤離點 */
  depart() {
    this.mode = 'leave';
    this.joined = this.regrouping = false;
    this.goal = null;
    this.spotted.clear();
    this.leaveAt = this.raid.elapsed;
    this.nextExitPlan = 0;
  }
}
