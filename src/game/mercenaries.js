import { CELL, EXTRACT_MIN_TRAVEL, EXTRACT_RADIUS, EXTRACT_TIME } from '../config.js';
import { armorDef, durOf } from '../data/armor.js';
import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { ITEMS } from '../data/items.js';
import {
  MERCENARY_EVASION_REACTION_WINDOW, MERCENARY_GUARD as GUARD, MERCENARY_REACTION,
  MERCENARY_TIERS, MERCENARY_ROLL_ODDS, MERCENARY_BUILDS, rollMercenaryLoadout,
} from '../data/mercenaryLoadout.js';
import { rollTemper, TEMPERS, TEMPER_RULES } from '../data/mercenaryTempers.js';
import { SQUAD_FLOW } from '../data/reinforcements.js';
import { pick, rand, randInt, shuffle } from '../core/util.js';
import { Enemy, ENEMY_TYPES, STANDARD_ENEMY_MOVEMENT } from './enemy.js';
import { factionOf, sameCombatSide, WARY_RANGE } from './factions.js';
import { SKILLS, Skill } from './skills.js';
import { easySpeed, stalk, updateMercenaryPursuit } from './pursuit.js';
import { SquadMood } from './squadMood.js';
import { PATH_NODE_LIMIT } from './world.js';

export const TEAM_LIMIT = 4;
const TEAM_SPACING = 4;
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const CONTACT_MEMORY = 3;
const THINK_INTERVAL = 0.5;
const EXIT_PATH_RADIUS = 0.45; // 估算到撤離點的路線時，角色的半徑
const HUNT_FACTIONS = ['witch', 'raider', 'merchant', 'wanderer'];
const WEAPON_PROFILE = { gun: 'musketeer', bow: 'crossbowman', xbow: 'crossbowman' };

function power(actor) {
  const w = actor.weapon?.def;
  const hit = w?.combo?.[0]?.damage ?? (w?.damage ?? w?.dmgMax ?? 0) * (w?.pellets ?? 1);
  const armor = actor.armor?.reduce((sum, it) => {
    const d = armorDef(it);
    return sum + (d && durOf(it) > 0 ? (d.ranged + d.melee) / 2 : 0);
  }, 0) ?? 0;
  return Math.max(actor.hp, 0) * Math.sqrt(hit * (actor.t?.dmgMul ?? 1)) * (1 + armor / 5);
}

function walkablePoint(world, x, z) {
  const cell = world.isSolid(x, z) ? world.nearestFree(x, z) : [x, z];
  return cell ? world.cellCenter(...cell) : null;
}

function distanceToPath(from, path) {
  let distance = 0;
  for (const point of path) {
    distance += from.distanceTo(point);
    from = point;
  }
  return distance;
}

/** 依權重抽體格 */
function pickBuild() {
  let r = Math.random() * MERCENARY_BUILDS.reduce((sum, [, w]) => sum + w, 0);
  return MERCENARY_BUILDS.find(([, w]) => (r -= w) < 0) ?? MERCENARY_BUILDS[0];
}

export class Mercenary extends Enemy {
  /** gear 指定裝備（rollMercenaryLoadout 的格式）；hp 指定生命（沒填就抽體格）；feather 帽子上羽毛的顏色；temper 性格（data/mercenaryTempers.js）；drill 身手（沒填就照性格，邀打 Boss 的熟人用 data/localEvents.js 的 HUNT_DRILL） */
  constructor(raid, pos, squad, { gear = rollMercenaryLoadout(raid.difficulty.mercenaries), hp, feather, temper = null, drill = TEMPERS[temper]?.drill ?? null } = {}) {
    const kind = ITEMS[gear.weapon].weapon.kind;
    const [build, , type] = pickBuild(), k = MERCENARY_TIERS[gear.tier];
    const base = ENEMY_TYPES[WEAPON_PROFILE[kind] ?? type];
    super(raid, type, pos, 'mercenary', {
      ...base, ...STANDARD_ENEMY_MOVEMENT, hp: hp ?? build, name: null, feather,
      ...(base.aimTime && { aimTime: base.aimTime * k.aimTime * (drill?.aim ?? 1), aimErr: base.aimErr * k.aimErr * (drill?.error ?? 1) }),
      ...(base.windupMul && { windupMul: base.windupMul * k.windup, attackGap: base.attackGap.map((t) => t * k.gap) }),
      weapon: gear.weapon, armor: gear.armor, mods: gear.mods, modGrades: gear.modGrades, ap: 0, skill: null,
      reaction: base.reaction * MERCENARY_REACTION, reactionMul: MERCENARY_REACTION, fov: Math.PI * 2,
    });
    this.spawnGear = gear;
    this.temper = temper;
    this.drill = drill;
    this.skill = new Skill(gear.evasion, k.cooldown, { ...SKILLS[gear.evasion], charges: 1 });
    this.evasionChance = k.evasion * (this.skill.def.iframes ? MERCENARY_ROLL_ODDS : 1);
    if (gear.ammo) this.weapon.ammoId = gear.ammo;
    this.reactRange = k.react;
    this.calmAt = 0;              // 到這個時間解除戒備（raid.elapsed）
    this.wakeAt = 0;              // 到這個時間才完全進入戒備
    this.quick = false;           // 剛看到敵人，下一發用反應時間
    this.reactTime = 0;
    this.seenAt = -Infinity;      // 最後一次看到 seenFoe 的時間
    this.seenFoe = null;
    this.squad = squad;
    this.squadId = squad.id;
    this.exitT = 0;
    this.extracted = false;
    this.travelGoal = null;
    this.pendingEvasion = null;
    // 近戰追沒還手的玩家（pursuit.js）
    this.origin = this.pos.clone(); // 開戰時的位置
    this.easy = this.charging = this.winded = this.backing = false;
    this.stamina = 1;
    this.chaseT = this.quitAt = this.quitUntil = this.quitNear = 0;
  }

  get alive() { return !this.dead && !this.extracted; }
  get mergesModel() { return true; }
  get ambushes() { return !(this.weapon.def.pellets > 1) && !this.drill?.rush; }
  get mode() { return this.raid.mode; }
  get aimDuration() {
    return this.opening ? Math.max(this.shotTime, TEMPER_RULES.warn) : this.shotTime;
  }
  get shotTime() {
    const { weapon: w } = this;
    if (w?.kind === 'bow') return Math.max(GUARD.bow * this.mode.pace, (this.aimT ?? 0) + (w.def.draw - w.draw) * this.mode.pace);
    return this.quick ? this.reactTime : super.aimDuration;
  }
  /** 主動打玩家的第一槍：紅線亮久一點，讓玩家來得及閃 */
  get opening() {
    if (this.target !== this.raid.player) return false;
    const mark = this.squad.mood?.marks.get(this.target);
    return !!mark?.opening && !mark.shot.has(this);
  }
  get aimLineLead() { return this.opening ? TEMPER_RULES.warn : super.aimLineLead; }
  get drawK() { return this.weapon?.kind === 'bow' ? this.weapon.drawK : 0; }
  /** 戒備中：剛接觸過敵人 */
  get guarded() { return this.raid.elapsed < this.calmAt; }
  /** 頭上不顯示驚嘆號與問號，玩家從武器姿勢判斷：戒備中一直舉著，否則放下 */
  get mood() { return null; }
  get raisesWeapon() { return this.guarded || this.aimT != null || this.watching; }
  get relaxed() { return !this.guarded && !this.watching; }
  get guardsBlade() { return this.guarded; }
  get restsWeapon() { return !this.raisesWeapon; }

  tickBody(dt) {
    super.tickBody(dt);
    this.tickDraw(dt);
  }

  /** 戒備中一直拉著弓，放箭後馬上再拉；閃避、硬直、用藥與搜刮時放下 */
  tickDraw(dt) {
    const w = this.weapon;
    if (w?.kind !== 'bow') return;
    const holds = this.raisesWeapon && !this.skill.active && this.staggerT <= 0 && !this.field?.heal && !this.field?.searching;
    w.draw = holds ? Math.min(w.def.draw, w.draw + dt / this.mode.pace) : 0;
  }

  onAttack() {} // 共用的攻擊事件不含命中時間，傭兵由各種攻擊的預警排定閃避。

  tryShotEvasion(shooter, yaw, eta, lateral, clearance) {
    if (shooter.typeId === 'hunter') this.squad.observeSniper(shooter);
    return this.queueEvasion(yaw, eta, clearance, null, lateral);
  }

  tryMeleeEvasion(attacker, eta, clearance) {
    return this.queueEvasion(attacker.yaw, eta, clearance, attacker);
  }

  get canEvade() {
    return this.alive && this.skill.ready && this.aimT == null && this.staggerT <= 0;
  }

  /** 察覺攻擊時會閃的機率、抽中後最多慢多久（秒） */
  get evadeOdds() { return this.evasionChance * this.mode.evasion; }
  get evadeDelay() { return MERCENARY_EVASION_REACTION_WINDOW; }

  /** 命中前多久開始閃：把預計命中時刻對準閃避有效時段的中點。翻滾起手即無敵，其他位移要先離開攻擊範圍 */
  evadeLead(clearance) {
    const { def } = this.skill;
    return ((def.iframes ? 0 : Math.min(def.dur, clearance * def.dur / def.dist)) + def.dur) / 2;
  }

  queueEvasion(yaw, eta, clearance, attacker = null, lateral = 0) {
    if (this.pendingEvasion || !this.canEvade || Math.random() >= this.evadeOdds) return false;
    const ideal = Math.max(0, eta - this.evadeLead(clearance));
    const delay = Math.random() * this.evadeDelay;
    this.pendingEvasion = { at: this.raid.elapsed + ideal + delay, yaw, attacker, lateral };
    return true;
  }

  update(dt) {
    if (this.pendingEvasion && this.pendingEvasion.at <= this.raid.elapsed) {
      const { yaw, attacker, lateral } = this.pendingEvasion;
      this.pendingEvasion = null;
      if (this.canEvade && (!attacker || attacker.alive)) this.startEvasion(yaw, attacker, lateral);
    }
    if (this.alive) updateMercenaryPursuit(this, dt);
    super.update(dt);
  }

  /** 閃避可以走的方向，依序嘗試 */
  evasionYaws(yaw, attacker, lateral) {
    if (attacker) {
      const dx = this.pos.x - attacker.pos.x, dz = this.pos.z - attacker.pos.z;
      return [dx || dz ? Math.atan2(dx, dz) : yaw + Math.PI];
    }
    const side = lateral === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(lateral);
    const offset = side * Math.PI / 2;
    // 往左右閃；兩側都被擋住時，翻滾有無敵，可以順著彈道往後滾
    return [yaw + offset, yaw - offset, ...(this.skill.def.iframes ? [yaw] : [])];
  }

  startEvasion(yaw, attacker, lateral) {
    const choices = this.evasionYaws(yaw, attacker, lateral);
    const world = this.raid.world;
    for (const direction of choices) {
      const dx = Math.sin(direction), dz = Math.cos(direction);
      const goal = this.pos.clone();
      goal.x += dx * this.skill.def.dist;
      goal.z += dz * this.skill.def.dist;
      if (!world.clearPath(this.pos, goal, this.radius) || !world.standable(goal, this.radius)) continue;
      return this.leap(dx, dz);
    }
    return false;
  }

  /** 往 dx, dz 閃，中斷手上的事 */
  leap(dx, dz) {
    if (!this.skill.start(dx, dz)) return false;
    this.field?.stop();
    this.weapon.cancel();
    this.aimT = null;
    this.path = [];
    this.repathT = 0;
    return true;
  }

  hostileTo(actor) {
    return !!actor?.alive && !sameCombatSide(this, actor) &&
      (super.hostileTo(actor) || this.squad.wantsFight(actor));
  }

  /** 和氣的（yields）遇到玩家：先僵持一下，之後各走各的 */
  waryOf(o) {
    if (o !== this.raid.player || !this.squad.mood.temper?.yields || this.hostileTo(o)) return super.waryOf(o);
    const [stay, gap] = TEMPER_RULES.yield, since = this.raid.elapsed - (this.yieldAt ?? -Infinity);
    return since < stay || since > stay + gap;
  }

  /** 和氣的看著玩家、舉著武器後退，不會因為被靠近就開火 */
  doWatch(dt) {
    const o = this.watch;
    if (o !== this.raid.player || !this.squad.mood.temper?.yields) return super.doWatch(dt);
    if (!this.waryOf(o)) { this.watch = null; return false; }
    const [stay, gap] = TEMPER_RULES.yield, now = this.raid.elapsed;
    if (now - (this.yieldAt ?? -Infinity) > stay + gap) this.yieldAt = now;
    this.field?.stop();
    this.path = [];
    this.watching = true;
    const yaw = this.yawTo(o.pos);
    this.face(yaw, dt, 5);
    if (this.pos.distanceTo(o.pos) < WARY_RANGE + 1.5) {
      const step = this.t.speed * 0.5 * dt;
      this.raid.world.move(this.pos, -Math.sin(yaw) * step, -Math.cos(yaw) * step, this.radius);
    }
    if (now + dt - this.yieldAt >= stay) this.squad.mood.steerFrom(o.pos); // 僵持完就走開
    return true;
  }

  clearShot() { return !TEMPERS[this.temper]?.careful || this.noBystander(); }

  hear(pos) {
    if (!this.squad.mood.temper) super.hear(pos);
    else if (this.alive && (this.state === 'patrol' || this.state === 'search') && this.squad.mood.hear(this, pos)) super.hear(pos);
  }

  provokedBy(attacker) {
    super.provokedBy(attacker);
    if (attacker?.alive && !sameCombatSide(this, attacker) && attacker.squadId != null) {
      this.squad.rivals.add(attacker.squadId);
    }
  }

  scan() {
    this.squad.observe(this);
    if (this.squad.withdrawing) {
      this.target = null;
      this.sees = false;
      return;
    }
    // 主動探點：戒備中正走向敵人可能的位置
    const peeking = this.guarded && !this.sees && this.path.length > 0 && (this.state === 'search' || this.state === 'combat');
    super.scan();
    if (!this.sees) return;
    const now = this.raid.elapsed;
    const fresh = this.target !== this.seenFoe || now - this.seenAt > GUARD.resight;
    this.seenFoe = this.target;
    this.seenAt = now;
    this.squad.alarm();
    if (fresh) this.reactTo(this.target, peeking);
  }

  /** 剛看到（或重新看到）foe：拿著上膛的遠程武器就搶第一發 */
  reactTo(foe, peeking) {
    const w = this.weapon;
    this.quick = !!w && !this.isMelee && w.ready();
    if (!this.quick) return;
    const [fast, slow] = w.kind === 'gun' ? GUARD.gun : GUARD.bolt;
    this.reactTime = (fast + (slow - fast) * rand(...this.reactRange) - (peeking ? GUARD.peek : 0)) * this.mode.pace * (this.drill?.react ?? 1);
    this.field?.stop();
    this.enterCombat();
    this.path = [];
    this.aimT = null;
    this.attackGap = this.squad.takeTurn(this, foe, Math.max(this.raid.elapsed, this.wakeAt)) - this.raid.elapsed;
  }

  stopMoving() { this.path = []; this.repathT = 0; }

  followPath(dt, speed, arrival) {
    if (!this.easy || speed !== this.t.run) return super.followPath(dt, speed, arrival);
    const pace = easySpeed(this), done = super.followPath(dt, pace, arrival);
    if (!done && pace > this.t.speed) this.running = true;
    return done;
  }

  /** 子彈從身邊飛過（交戰中也會通知） */
  noteShot(shooter) { this.squad.struckAt.set(shooter, this.raid.elapsed); }

  onAttacked(attacker, ...rest) {
    if (attacker && !rest[1]) this.noteShot(attacker); // 流血不算
    const mark = this.squad.mood.marks.get(attacker);
    if (mark) mark.opening = false; // 對方已經還手，不用再讓
    if (this.alive && attacker?.alive && !sameCombatSide(this, attacker)) this.squad.alarm();
    super.onAttacked(attacker, ...rest);
  }

  reactToShot(from) {
    if (this.canReactToShot) this.squad.alarm();
    super.reactToShot(from);
  }

  enterCombat() {
    if (this.squad.withdrawing) { this.aimT = null; return; }
    super.enterCombat();
  }

  fire(muzzle, shot) {
    const { aimErr } = this.t;
    if (this.quick) this.t.aimErr = (aimErr ?? 0) + GUARD.spread; // 搶快的第一發比較不準
    super.fire(muzzle, shot);
    this.t.aimErr = aimErr;
    this.quick = false;
    this.squad.mood.marks.get(this.target)?.shot.add(this);
  }

  enterSearch(pos, reached) {
    if (this.squad.withdrawing) return;
    this.quick = false;
    super.enterSearch(pos, reached);
  }

  rally() {
    this.field?.stop();
    this.weapon?.cancel();
    this.state = 'patrol';
    this.shotThreat = null;
    this.sees = false;
    this.target = null;
    this.aimT = null;
    this.quick = false;
    this.path = [];
    this.travelGoal = null;
    this.repathT = 0;
  }

  // ---------- 身手（drill）：依性格，或邀玩家打 Boss 的熟人 ----------
  /** 看丟目標先守 hold 秒；裝填、受傷用藥時躲到掩體後，好了才出來 */
  doCombat(dt) {
    const w = this.weapon, now = this.raid.elapsed;
    // 近戰對沒還手的玩家：還沒衝就用走的逼近；已經放棄、又看不到人，就回去做原本的事
    if (this.easy && !w.melee) {
      if (this.sees && stalk(this, dt, this.target.pos)) { this.lastKnown.copy(this.target.pos); this.lostT = 0; return; }
      if (!this.sees && now < this.quitUntil) { this.rally(); return; }
    }
    if (this.drill?.hold && !this.isMelee && !this.sees && this.lostT < this.drill.hold) {
      this.lostT += dt;
      this.aimT = null;
      this.path = [];
      this.face(this.yawTo(this.lastKnown), dt, 6);
      return;
    }
    if (!this.drill?.cover || w.melee) { super.doCombat(dt); return; }
    // 受傷又有藥：躲 rest 秒，隔一樣久才會再躲
    if (!this.mending && this.hp < this.maxHp * this.drill.heal && now > (this.mendAt ?? 0) && this.bag.items().some((it) => ITEMS[it.id].kit)) {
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
    if (this.drill?.strafe && !this.path.length && (this.aimT != null || !this.weapon.ready())) this.sidestep(dt);
  }

  /** 面向對手橫移，隨機換邊，撞牆或會走進牆角後面就往回走；太近就斜著往後退 */
  sidestep(dt) {
    const { strafe, turn } = this.drill, step = this.t.speed * this.moveMul * strafe * dt;
    this.sideT = (this.sideT ?? 0) - dt;
    if (this.sideT <= 0) { this.sideT = rand(...turn); this.side = Math.random() < 0.5 ? -1 : 1; }
    const near = !this.isMelee && this.target && flat(this.target.pos, this.pos) < this.fireBand().near;
    const a = this.yaw + (near ? Math.PI * 0.75 : Math.PI / 2) * this.side, { x, z } = this.pos;
    if (!this.sidle(a, step) || Math.hypot(this.pos.x - x, this.pos.z - z) < step * 0.3) this.side = -this.side;
  }

  fireBand() {
    const b = super.fireBand(), { band = 1, rush } = this.drill ?? {};
    return { ...b, near: b.near * band, far: Math.min(b.far * band, b.reach), speed: rush ? this.t.run : b.speed };
  }

  doPatrol(dt) {
    const s = this.squad, ear = s.withdrawing ? null : s.mood.ear;
    if (ear && !this.sees) { this.path = []; this.face(this.yawTo(ear), dt, 5); return; }
    const goal = s.destinationFor(this);
    if (!goal || this.sees) return;
    const distance = this.pos.distanceTo(goal.pos);
    if (distance <= goal.radius && (!s.exit || this.raid.inExtractZone(this.pos, s.exit))) {
      this.path = [];
      if (s.exit && s.leader !== this) this.face(s.leader.yaw, dt, 5);
      return;
    }

    this.repathT -= dt;
    if (this.repathT <= 0 && (!this.path.length || !this.travelGoal || this.travelGoal.distanceTo(goal.pos) > goal.radius)) {
      this.repathT = THINK_INTERVAL;
      this.findWay(goal.pos);
    }
    this.followPath(dt, s.withdrawing ? this.t.run : this.t.speed);
  }

  /** 找去 pos 的路。大地圖的長路線一條要算 10 毫秒以上，排隊算才不會整隊擠在同一幀 */
  findWay(pos) {
    const { paths } = this.raid;
    if (paths.pending(this)) return;
    const goal = pos.clone();
    paths.request(this, this.pos, pos, this.radius, (path) => {
      if (!this.alive || this.sees || this.state !== 'patrol') return;
      this.travelGoal = goal;
      this.path = path ?? [];
      if (!this.path.length && this.squad.leader === this) this.squad.blockedGoal(pos);
    }, null, PATH_NODE_LIMIT);
  }
}

export class MercenarySquad {
  /** stay：再待幾秒就撤離（模擬器的小隊沒有撤離點，不會離開） */
  constructor(raid, id, spawn, waypoints, exits, mission, stay = Infinity) {
    this.raid = raid;
    this.leaveAt = raid.elapsed + stay;
    this.id = id;
    this.spawn = spawn;
    this.members = [];
    this.leader = null;
    this.waypoints = waypoints;
    this.route = [];
    this.exit = null;
    this.planning = null; // 正在規劃撤離，見 planExtraction()
    this.exits = exits;
    this.retreat = null;
    this.retreatSniper = null;
    this.rivals = new Set();
    this.contacts = new Map();
    this.struckAt = new WeakMap(); // 敵人 → 最後一次打中隊員或子彈擦過的時間
    this.turns = new Map(); // 敵人 → { by, at } 最近一個對他舉槍的隊員與時間
    this.mission = mission;
    this.goal = null;
    this.mood = new SquadMood(this);
    this.nextThink = 0;
    this.nextExitPlan = 0;
  }

  /** 還剩幾秒要離開 */
  get timeLeft() { return this.leaveAt - this.raid.elapsed; }

  /** 加入一名隊員，第一個站在進場位置，其餘在旁邊 */
  recruit() {
    const { raid, spawn, members } = this;
    const pos = members.length ? raid.world.randomFloorNear(spawn, TEAM_SPACING) ?? spawn : spawn;
    members.push(new Mercenary(raid, pos, this, { temper: rollTemper() }));
  }

  get withdrawing() { return !!(this.retreat || this.exit); }

  /** 正在交戰或戒備 */
  get engaged() { return this.members.some((m) => m.alive && (m.sees || m.guarded)); }

  /** 改派任務；done 之後可以叫他們馬上撤離 */
  assign(mission) { this.mission = { state: 'active', ...mission }; this.goal = null; }
  goHome() { this.mission = { kind: 'loot', state: 'done' }; this.goal = null; this.leaveAt = this.raid.elapsed; this.nextExitPlan = 0; }

  /** 接觸到敵人：全隊進入（或維持）戒備 */
  alarm() {
    const now = this.raid.elapsed;
    for (const m of this.members) {
      if (!m.guarded) m.wakeAt = now + rand(...GUARD.wake) * m.mode.pace * (m.drill?.react ?? 1);
      m.calmAt = now + GUARD.calm;
    }
  }

  /** member 最早在 at 對 foe 舉槍；隊友剛舉過就往後錯開。回傳實際的時間 */
  takeTurn(member, foe, at) {
    const last = this.turns.get(foe);
    if (last && last.by !== member) at = Math.max(at, last.at + rand(...GUARD.stagger));
    if (!last || at >= last.at) this.turns.set(foe, { by: member, at });
    return at;
  }

  allowsLoot(member, c) {
    if (this.mission.kind === 'rob' && c === this.mission.target.corpse) return false; // 整個背簍一起拿走，不翻
    return !this.withdrawing && !this.mood.shuns(c.pos) && c.pos.distanceTo(member.pos) <= TEAM_SPACING + EXTRACT_RADIUS &&
      (member === this.leader || member.pos.distanceTo(this.leader.pos) <= TEAM_SPACING * 2);
  }

  isMissionTarget(actor) {
    const m = this.mission;
    return m.state === 'active' &&
      ((m.kind === 'hunt' && !actor.isBoss && factionOf(actor) === m.faction) ||
       (m.kind === 'boss' && actor.isBoss && actor.typeId === m.bossId) ||
       (m.kind === 'rob' && actor === m.target));
  }

  wantsFight(actor) {
    return this.isMissionTarget(actor) || this.mood.marks.has(actor) || (actor.squadId != null && this.rivals.has(actor.squadId));
  }

  observe(member) {
    for (const actor of this.raid.actors) {
      if (!actor.alive || sameCombatSide(member, actor)) continue;
      if (actor.typeId === 'hunter' && member.canSee(actor)) {
        this.observeSniper(actor);
        continue;
      }
      const rival = factionOf(actor) === 'mercenary' && actor.squadId != null;
      if (!rival && !member.hostileTo(actor)) continue;
      if (!member.canSee(actor)) continue;
      this.contacts.set(actor, {
        actor,
        time: this.raid.elapsed,
        pos: actor.pos.clone(),
        power: power(actor),
        rival: rival ? actor.squadId : null,
        hostile: member.hostileTo(actor),
      });
    }
  }

  observeSniper(actor) {
    this.contacts.set(actor, { actor, time: this.raid.elapsed, pos: actor.pos.clone(), power: power(actor), hostile: true });
  }

  onKill(actor) {
    if (!this.isMissionTarget(actor) || this.mission.kind === 'rob') return; // 搶劫要拿到東西才算完
    this.mission.state = 'done';
    this.goal = null;
  }

  update(dt) {
    const alive = this.members.filter((m) => m.alive);
    this.leader = alive[0] ?? null;
    if (!this.leader) return;
    if (this.raid.elapsed >= this.nextThink) {
      this.nextThink = this.raid.elapsed + THINK_INTERVAL;
      this.think(alive);
    }
    if (!this.exit) return;
    for (const member of alive) {
      member.exitT = this.raid.inExtractZone(member.pos, this.exit) ? member.exitT + dt : 0;
      if (member.exitT >= EXTRACT_TIME) this.raid.withdrawMercenary(member);
    }
  }

  think(alive) {
    const raid = this.raid;
    const lead = this.leader;
    // 撤離點被封閉：先回去做原本的事，過一陣子再規劃
    if (this.exit && raid.events?.shutFor(this.exit)) {
      this.exit = null;
      this.nextExitPlan = raid.elapsed + 20;
    }
    if (this.exit) return;
    if (raid.elapsed >= this.nextExitPlan) this.planExtraction(alive);

    for (const [actor, contact] of this.contacts) {
      if (!actor.alive || raid.elapsed - contact.time > CONTACT_MEMORY) this.contacts.delete(actor);
    }
    for (const actor of this.turns.keys()) if (!actor.alive) this.turns.delete(actor);
    const contacts = [...this.contacts.values()];
    const hostile = contacts.filter((c) => c.hostile || this.rivals.has(c.rival));
    const sniper = [...this.contacts].find(([actor]) => actor.typeId === 'hunter');
    if (this.retreatSniper && this.retreatSniper !== sniper?.[0]) {
      this.retreat = null;
      this.retreatSniper = null;
    }
    if (sniper) {
      const [actor, threat] = sniper;
      if (this.retreatSniper === actor && this.retreat && raid.world.shelteredFrom(threat.pos, this.retreat)) return;
      const cover = this.coverRetreatPoint(threat.pos);
      const point = cover ?? this.retreatPoint(threat.pos);
      if (point) {
        const changed = this.retreatSniper !== actor || !this.retreat || this.retreat.distanceTo(point) > lead.radius;
        this.retreatSniper = actor;
        if (changed) {
          this.retreat = point;
          this.goal = null;
          for (const member of alive) member.rally();
        }
        return;
      }
    }
    const ownPower = alive.filter((a) => a.pos.distanceTo(lead.pos) <= lead.view).reduce((sum, a) => sum + power(a), 0);
    // 自己挑的對手不嚇人，打到撐不下去才跑
    const { mood } = this, risk = hostile.reduce((sum, c) => sum + (mood.marks.has(c.actor) ? 0 : c.power), 0);
    if (!this.retreat && hostile.length && (risk > ownPower * mood.nerve || mood.broken)) {
      const threat = hostile.reduce((a, b) => a.pos.distanceTo(lead.pos) < b.pos.distanceTo(lead.pos) ? a : b);
      this.retreat = this.retreatPoint(threat.pos);
      if (this.retreat) {
        mood.giveUp();
        for (const member of alive) member.rally();
        if (this.mission.kind === 'boss' && this.goal === this.mission.sites[0]) this.mission.sites.shift();
        this.goal = null;
        return;
      }
    }
    if (this.retreat) {
      if (hostile.length && lead.pos.distanceTo(this.retreat) > EXTRACT_RADIUS) return;
      this.retreat = null;
    }
    const rivalPower = new Map();
    for (const c of contacts) {
      if (c.rival != null && !this.rivals.has(c.rival)) rivalPower.set(c.rival, (rivalPower.get(c.rival) ?? 0) + c.power);
    }
    let remaining = ownPower - hostile.reduce((sum, c) => sum + c.power, 0);
    if (mood.temper) mood.think(alive, remaining, power);
    else for (const [id, strength] of rivalPower) {
      if (strength >= remaining) continue;
      this.rivals.add(id);
      remaining -= strength;
    }
    if (!lead.sees && lead.state === 'patrol') this.planDestination();
  }

  retreatPoint(threat) {
    const lead = this.leader;
    const away = lead.pos.clone().sub(threat);
    if (away.lengthSq() > 0) {
      const target = lead.pos.clone().add(away.setLength(lead.view));
      const [x, z] = this.raid.world.toCell(target.x, target.z);
      const point = walkablePoint(this.raid.world, x, z);
      if (point && point.distanceTo(threat) > lead.pos.distanceTo(threat)) return point;
    }
    const distance = lead.pos.distanceTo(threat);
    return this.waypoints.find((p) => p.distanceTo(threat) > distance && p.distanceTo(lead.pos) <= lead.view * 2) ??
      this.waypoints.find((p) => p.distanceTo(threat) > distance);
  }

  coverRetreatPoint(threat) {
    const { pos, radius } = this.leader;
    const path = this.raid.world.findCoverPath(pos, threat, radius, TEAM_SPACING * 2);
    return path ? path.at(-1) ?? pos.clone() : null;
  }

  planDestination() {
    const lead = this.leader;
    const m = this.mission;
    // 搶拾荒者：目標會跑，倒下後走到他的屍體旁（localEventKinds.js）
    if (m.state === 'active' && m.kind === 'rob') {
      const to = m.target.corpse?.pos ?? m.target.pos;
      if (!this.goal || this.goal.distanceTo(to) > lead.radius) this.goal = to.clone();
      return;
    }
    if (this.goal && lead.pos.distanceTo(this.goal) > EXTRACT_RADIUS) return;
    if (m.state === 'active' && m.kind === 'visit') {
      if (this.goal === m.pos) m.state = 'done';
      else { this.goal = m.pos; return; }
    }
    if (m.state === 'active' && m.kind === 'boss') {
      if (this.goal === m.sites[0]) m.sites.shift();
      if (m.sites.length) { this.goal = m.sites[0]; return; }
      m.state = 'failed';
    }
    if (!this.route.length) this.route = shuffle([...this.waypoints]);
    this.goal = null;
    while (this.route.length && !this.goal) {
      const next = this.route.pop();
      if (lead.pos.distanceTo(next) > EXTRACT_RADIUS) this.goal = next;
    }
  }

  /**
   * 時間快到了就挑最近的撤離點離開，挑好才設定 this.exit。
   * 每個撤離點都要算一條橫跨地圖的路，所以排隊一條一條算；直線距離已經比找到的路還遠的就不用算。
   */
  planExtraction(alive) {
    const raid = this.raid;
    if (this.planning) return;
    const from = this.leader.pos.clone();
    const speed = Math.min(...alive.map((m) => m.t.speed * m.moveMul));
    this.nextExitPlan = raid.elapsed + EXTRACT_TIME;
    const beeline = (e) => e.pos.distanceTo(from);
    const exits = this.exits.filter((e) => !raid.events?.shutFor(e)).sort((a, b) => beeline(a) - beeline(b));
    const map = raid.world;
    if (!exits.length || this.timeLeft > Math.max(beeline(exits[0]) * 2, Math.hypot(map.W, map.H) * CELL) / speed + EXTRACT_TIME * 2) return;
    const plan = this.planning = {};
    let best = null, distance = Infinity, complete = false;
    const finish = () => {
      if (this.planning !== plan) return; // 中途改變主意
      this.planning = null;
      if (!best || this.exit || !this.leader?.alive || raid.events?.shutFor(best)) return;
      const spare = this.timeLeft - distance / speed - EXTRACT_TIME * 2;
      // 還早：走遠了路會變長，所以剩下的時間過一半再看一次
      if (spare > 0) { this.nextExitPlan = raid.elapsed + Math.max(EXTRACT_TIME, spare / 2); return; }
      this.exit = best;
      for (const member of this.members) if (member.alive) member.rally();
    };
    const next = () => {
      const exit = exits.shift();
      if (!exit || (complete && beeline(exit) - EXTRACT_RADIUS >= distance)) { finish(); return; }
      raid.paths.request({}, from, exit.pos, EXIT_PATH_RADIUS, (found) => {
        const path = found ?? [], end = path.at(-1) ?? from;
        const reachesExit = raid.inExtractZone(end, exit);
        if (path.length || reachesExit) {
          // 長距離 A* 可能先回傳部分路線，隊伍走進下一區後會繼續尋路。
          const length = distanceToPath(from, path) + (reachesExit ? 0 : end.distanceTo(exit.pos));
          if ((reachesExit && !complete) || (reachesExit === complete && length < distance)) {
            best = exit;
            distance = length;
            complete = reachesExit;
          }
        }
        next();
      }, null, PATH_NODE_LIMIT);
    };
    next();
  }

  destinationFor(member) {
    if (this.exit) return { pos: this.exit.pos, radius: EXTRACT_RADIUS - member.radius };
    if (this.retreatSniper && this.retreat) return { pos: this.retreat, radius: member.radius };
    if (member !== this.leader && this.leader) {
      return { pos: this.leader.pos, radius: TEAM_SPACING * (1 + this.members.indexOf(member) / TEAM_LIMIT) };
    }
    const pos = this.retreat || this.goal;
    return pos ? { pos, radius: EXTRACT_RADIUS } : null;
  }

  blockedGoal(pos) {
    if (pos === this.retreat) { this.retreat = null; return; }
    if (pos === this.exit?.pos) {
      this.exits = this.exits.filter((e) => e !== this.exit);
      this.exit = null;
      this.nextExitPlan = 0;
      return;
    }
    if (this.mission.kind === 'visit' && pos === this.mission.pos) this.mission.state = 'failed';
    if (this.mission.kind === 'boss' && pos === this.mission.sites[0]) this.mission.sites.shift();
    if (pos === this.goal) this.goal = null;
  }
}

function assignMission(raid, waypoints) {
  const factions = HUNT_FACTIONS.filter((f) => raid.enemies.some((e) => e.faction === f));
  const missions = [{ kind: 'loot' }];
  if (factions.length) missions.push({ kind: 'hunt', faction: pick(factions) });
  if (waypoints.length) missions.push({ kind: 'visit', pos: pick(waypoints) });
  const bosses = Object.entries(BOSS_SPAWNS).map(([bossId, sites]) => ({
    kind: 'boss', bossId,
    sites: shuffle(sites.filter((s) => s.map === raid.mapInfo.id && !s.simulationOnly && s.chance > 0)
      .map((s) => walkablePoint(raid.world, ...s.boss)).filter(Boolean)),
  })).filter((m) => m.sites.length);
  if (bosses.length) missions.push(pick(bosses));
  return { ...pick(missions), state: 'active' };
}

/** 小隊可以進場的位置，隨機排序，出生點優先：[{ x, z, pos }] */
export function squadSpots(raid) {
  const { world } = raid, { playerSpawns, enemySpawns } = world.map;
  return [...shuffle([...playerSpawns]), ...shuffle([...enemySpawns])]
    .filter(([x, z]) => raid.bossSites.every(([, site]) => Math.hypot(x - site.boss[0], z - site.boss[1]) * CELL > 9))
    .map(([x, z]) => ({ x, z, pos: walkablePoint(world, x, z) })).filter(({ pos }) => pos);
}

/** 建立一隊還沒有隊員的傭兵，用 squad.recruit() 逐一加入。stay：再待幾秒就撤離；Squad：小隊的類別 */
export function createSquad(raid, number, { x, z, pos }, stay, Squad = MercenarySquad) {
  const { world } = raid, { map } = world;
  const waypoints = map.districts.map((d) => walkablePoint(world, d.x, d.y)).filter(Boolean);
  if (!waypoints.length) waypoints.push(...map.enemySpawns.map(([ex, ez]) => walkablePoint(world, ex, ez)).filter(Boolean));
  const open = map.extracts.filter((e) => !e.keys && !e.to); // 傭兵沒有鑰匙，也不搭轉移撤離點
  const far = open.filter((e) => Math.hypot(e.x - x, e.y - z) * CELL > EXTRACT_MIN_TRAVEL);
  const exits = (far.length ? shuffle(far).slice(0, 2) : [...open]
    .sort((a, b) => Math.hypot(b.x - x, b.y - z) - Math.hypot(a.x - x, a.y - z)).slice(0, 2))
    .map((e) => ({ ...e, pos: world.cellCenter(e.x, e.y) }));
  return new Squad(raid, `mercenary-${number}`, pos, waypoints, exits, assignMission(raid, waypoints), stay);
}

/** 開局就在場的小隊。每隊進度不同，有的一開始就要撤離 */
export function spawnMercenarySquads(raid, playerSpawn) {
  const { world } = raid, [px, pz] = playerSpawn;
  const squads = [], used = new Set();
  let left = randInt(...raid.mapInfo.mercenaries ?? [0, 0]);
  for (const spot of squadSpots(raid)) {
    if (!left) break;
    if (Math.hypot(spot.x - px, spot.z - pz) * CELL <= 40) continue;
    const cell = world.cellIndex(spot.pos.x, spot.pos.z);
    if (used.has(cell)) continue;
    used.add(cell);
    const squad = createSquad(raid, squads.length + 1, spot, Math.random() < SQUAD_FLOW.leaving ? 0 : rand(...SQUAD_FLOW.left));
    const size = randInt(1, Math.min(left, TEAM_LIMIT));
    for (let i = 0; i < size; i++) squad.recruit();
    squad.leader = squad.members[0];
    squads.push(squad);
    left -= size;
  }
  return squads;
}

export function spawnSimulationMercenaries(raid, test) {
  if (!test.hostile || !test.site.mercenaries?.length) return [];
  const positions = test.site.mercenaries.map((cell) => raid.world.cellCenter(...cell));
  const squad = new MercenarySquad(raid, 'mercenary-simulation', positions[0], [], [], { kind: 'loot', state: 'active' });
  squad.members = positions.map((pos) => new Mercenary(raid, pos, squad));
  squad.leader = squad.members[0];
  return [squad];
}
