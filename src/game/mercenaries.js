import { CELL, EXTRACT_MIN_TRAVEL, EXTRACT_RADIUS, EXTRACT_TIME } from '../config.js';
import { armorDef, durOf } from '../data/armor.js';
import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { ITEMS } from '../data/items.js';
import {
  MERCENARY_EVASION_CHANCE, MERCENARY_EVASION_REACTION_WINDOW,
  MERCENARY_FIRST_AIM, MERCENARY_REACTION, rollMercenaryLoadout,
} from '../data/mercenaryLoadout.js';
import { pick, randInt, shuffle } from '../core/util.js';
import { Enemy, ENEMY_TYPES, STANDARD_ENEMY_MOVEMENT } from './enemy.js';
import { factionOf, sameCombatSide } from './factions.js';
import { SKILLS, Skill } from './skills.js';

const TEAM_LIMIT = 4;
const TEAM_SPACING = 4;
const CONTACT_MEMORY = 3;
const THINK_INTERVAL = 0.5;
const HUNT_FACTIONS = ['witch', 'raider', 'merchant', 'wanderer'];
const WEAPON_PROFILE = { gun: 'musketeer', bow: 'crossbowman', xbow: 'crossbowman' };
const SIDE_RUN = { ...SKILLS.dash, name: '側向加速', dur: SKILLS.roll.dur, dist: SKILLS.sprint.speed * SKILLS.roll.dur };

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

class Mercenary extends Enemy {
  constructor(raid, type, pos, squad) {
    const gear = rollMercenaryLoadout();
    const kind = ITEMS[gear.weapon].weapon.kind;
    const original = ENEMY_TYPES[type];
    const base = ENEMY_TYPES[WEAPON_PROFILE[kind] ?? (type === 'swordsman' ? 'swordsman' : 'bandit')];
    super(raid, type, pos, 'mercenary', {
      ...base, ...STANDARD_ENEMY_MOVEMENT, hp: original.hp,
      weapon: gear.weapon, armor: gear.armor, mods: gear.mods, ap: 0, skill: null, defensiveSkill: true,
      reaction: base.reaction * MERCENARY_REACTION, reactionMul: MERCENARY_REACTION, fov: Math.PI * 2,
    });
    this.spawnGear = gear;
    this.skill = new Skill(gear.evasion, 2, { ...(gear.evasion === 'sprint' ? SIDE_RUN : SKILLS[gear.evasion]), charges: 1 });
    if (gear.ammo) this.weapon.ammoId = gear.ammo;
    this.firstShot = true;
    this.squad = squad;
    this.squadId = squad.id;
    this.exitT = 0;
    this.extracted = false;
    this.travelGoal = null;
    this.pendingEvasion = null;
  }

  get alive() { return !this.dead && !this.extracted; }
  get aimDuration() { return super.aimDuration * (this.firstShot ? MERCENARY_FIRST_AIM : 1); }

  onAttack() {} // 共用的攻擊事件不含命中時間，傭兵由各種攻擊的預警排定閃避。

  tryShotEvasion(shooter, yaw, eta, lateral, clearance) {
    if (shooter.typeId === 'hunter') this.squad.observeSniper(shooter);
    return this.queueEvasion(yaw, eta, clearance, null, lateral);
  }

  tryMeleeEvasion(attacker, eta, clearance) {
    if (this.skill.id === 'sprint') return false;
    return this.queueEvasion(attacker.yaw, eta, clearance, attacker);
  }

  get canEvade() {
    return this.alive && this.skill.ready && this.aimT == null && this.staggerT <= 0;
  }

  queueEvasion(yaw, eta, clearance, attacker = null, lateral = 0) {
    if (this.pendingEvasion || !this.canEvade || Math.random() >= MERCENARY_EVASION_CHANCE) return false;
    const { def } = this.skill;
    // 把預計命中時刻對準閃避有效時段的中點。翻滾起手即無敵，其他位移要先離開攻擊範圍。
    const clearanceTime = def.iframes ? 0 : Math.min(def.dur, clearance * def.dur / def.dist);
    const lead = (clearanceTime + def.dur) / 2;
    const ideal = Math.max(0, eta - lead);
    const delay = Math.random() * MERCENARY_EVASION_REACTION_WINDOW;
    this.pendingEvasion = { at: this.raid.elapsed + ideal + delay, yaw, attacker, lateral };
    return true;
  }

  update(dt) {
    if (this.pendingEvasion && this.pendingEvasion.at <= this.raid.elapsed) {
      const { yaw, attacker, lateral } = this.pendingEvasion;
      this.pendingEvasion = null;
      if (this.canEvade && (!attacker || attacker.alive)) this.startEvasion(yaw, attacker, lateral);
    }
    super.update(dt);
  }

  startEvasion(yaw, attacker, lateral) {
    let choices;
    if (attacker) {
      const dx = this.pos.x - attacker.pos.x, dz = this.pos.z - attacker.pos.z;
      choices = [dx || dz ? Math.atan2(dx, dz) : yaw + Math.PI];
    } else if (this.skill.id === 'roll') {
      choices = [this.yaw];
    } else {
      const side = lateral === 0 ? (Math.random() < 0.5 ? -1 : 1) : Math.sign(lateral);
      const offset = side * Math.PI / 2;
      choices = [yaw + offset, yaw - offset];
    }
    const world = this.raid.world;
    for (const direction of choices) {
      const dx = Math.sin(direction), dz = Math.cos(direction);
      const goal = this.pos.clone();
      goal.x += dx * this.skill.def.dist;
      goal.z += dz * this.skill.def.dist;
      if (!world.clearPath(this.pos, goal, this.radius) || world.collide(goal.clone(), this.radius)) continue;
      if (!this.skill.start(dx, dz)) return false;
      this.field?.stop();
      this.weapon.cancel();
      this.path = [];
      this.repathT = 0;
      return true;
    }
    return false;
  }

  hostileTo(actor) {
    return !!actor?.alive && !sameCombatSide(this, actor) &&
      (super.hostileTo(actor) || this.squad.wantsFight(actor));
  }

  provokedBy(attacker) {
    super.provokedBy(attacker);
    if (attacker?.alive && !sameCombatSide(this, attacker) && attacker.squadId != null) {
      this.squad.rivals.add(attacker.squadId);
    }
  }

  scan() {
    this.squad.observe(this);
    if (!this.squad.withdrawing) { super.scan(); return; }
    this.target = null;
    this.sees = false;
  }

  enterCombat() {
    if (this.squad.withdrawing) { this.aimT = null; return; }
    if (this.state !== 'combat') this.firstShot = true;
    super.enterCombat();
  }

  fire(muzzle, shot) {
    super.fire(muzzle, shot);
    this.firstShot = false;
  }

  enterSearch(pos, reached) {
    if (!this.squad.withdrawing) super.enterSearch(pos, reached);
  }

  rally() {
    this.field?.stop();
    this.weapon?.cancel();
    this.state = 'patrol';
    this.sees = false;
    this.target = null;
    this.aimT = null;
    this.path = [];
    this.travelGoal = null;
    this.repathT = 0;
  }

  doPatrol(dt) {
    const s = this.squad;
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
      this.travelGoal = goal.pos.clone();
      this.path = this.raid.world.findPath(this.pos, goal.pos, this.radius) || [];
      if (!this.path.length && s.leader === this) s.blockedGoal(goal.pos);
    }
    this.followPath(dt, s.withdrawing ? this.t.run : this.t.speed);
  }
}

class MercenarySquad {
  constructor(raid, id, spawn, waypoints, exits, mission) {
    this.raid = raid;
    this.id = id;
    this.spawn = spawn;
    this.members = [];
    this.leader = null;
    this.waypoints = waypoints;
    this.route = [];
    this.exit = null;
    this.exits = exits;
    this.retreat = null;
    this.retreatSniper = null;
    this.rivals = new Set();
    this.contacts = new Map();
    this.mission = mission;
    this.goal = null;
    this.nextThink = 0;
    this.nextExitPlan = 0;
  }

  get withdrawing() { return !!(this.retreat || this.exit); }

  allowsLoot(member, c) {
    return !this.withdrawing && c.pos.distanceTo(member.pos) <= TEAM_SPACING + EXTRACT_RADIUS &&
      (member === this.leader || member.pos.distanceTo(this.leader.pos) <= TEAM_SPACING * 2);
  }

  isMissionTarget(actor) {
    const m = this.mission;
    return m.state === 'active' &&
      ((m.kind === 'hunt' && !actor.isBoss && factionOf(actor) === m.faction) ||
       (m.kind === 'boss' && actor.isBoss && actor.typeId === m.bossId));
  }

  wantsFight(actor) {
    return this.isMissionTarget(actor) || (actor.squadId != null && this.rivals.has(actor.squadId));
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
        time: this.raid.elapsed,
        pos: actor.pos.clone(),
        power: power(actor),
        rival: rival ? actor.squadId : null,
        hostile: member.hostileTo(actor),
      });
    }
  }

  observeSniper(actor) {
    this.contacts.set(actor, { time: this.raid.elapsed, pos: actor.pos.clone(), power: power(actor), hostile: true });
  }

  onKill(actor) {
    if (!this.isMissionTarget(actor)) return;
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
    if (this.exit) return;
    if (raid.elapsed >= this.nextExitPlan && this.planExtraction(alive)) return;

    for (const [actor, contact] of this.contacts) {
      if (!actor.alive || raid.elapsed - contact.time > CONTACT_MEMORY) this.contacts.delete(actor);
    }
    const contacts = [...this.contacts.values()];
    const hostile = contacts.filter((c) => c.hostile || this.rivals.has(c.rival));
    const sniper = [...this.contacts].find(([actor]) => actor.typeId === 'hunter');
    if (this.retreatSniper && this.retreatSniper !== sniper?.[0]) {
      this.retreat = null;
      this.retreatSniper = null;
    }
    if (sniper) {
      const [actor, threat] = sniper;
      if (this.retreatSniper === actor && this.retreat && this.shelteredFrom(threat.pos, this.retreat)) return;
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
    if (!this.retreat && hostile.reduce((sum, c) => sum + c.power, 0) > ownPower) {
      const threat = hostile.reduce((a, b) => a.pos.distanceTo(lead.pos) < b.pos.distanceTo(lead.pos) ? a : b);
      this.retreat = this.retreatPoint(threat.pos);
      if (this.retreat) {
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
    for (const [id, strength] of rivalPower) {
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

  shelteredFrom(threat, pos) {
    const world = this.raid.world;
    return !world.hasLOS(threat.x, threat.z, pos.x, pos.z, threat.y, pos.y) ||
      world.coverBetween(threat.x, threat.z, pos.x, pos.z);
  }

  coverRetreatPoint(threat) {
    const { pos, radius } = this.leader;
    if (this.shelteredFrom(threat, pos)) return pos.clone();
    const world = this.raid.world, points = [];
    for (const reach of [TEAM_SPACING / 2, TEAM_SPACING, TEAM_SPACING * 2]) {
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        const [x, z] = world.toCell(pos.x + Math.sin(a) * reach, pos.z + Math.cos(a) * reach);
        if (world.isSolid(x, z)) continue;
        const point = world.cellCenter(x, z);
        if (!this.shelteredFrom(threat, point)) continue;
        if (world.clearPath(pos, point, radius)) return point;
        points.push(point);
      }
    }
    for (const point of points.slice(0, 6)) {
      const path = world.findPath(pos, point, radius);
      if (path?.length && path.at(-1).distanceTo(point) < CELL * 0.35) return point;
    }
    return null;
  }

  planDestination() {
    const lead = this.leader;
    const m = this.mission;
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

  planExtraction(alive) {
    const raid = this.raid;
    const from = this.leader.pos;
    const speed = Math.min(...alive.map((m) => m.t.speed * m.moveMul));
    this.nextExitPlan = raid.elapsed + EXTRACT_TIME;
    const beeline = Math.min(...this.exits.map((e) => e.pos.distanceTo(from)));
    const map = raid.world;
    if (!this.exits.length || raid.time > Math.max(beeline * 2, Math.hypot(map.W, map.H) * CELL) / speed + EXTRACT_TIME * 2) return false;
    let best = null, distance = Infinity, complete = false;
    for (const exit of this.exits) {
      const path = raid.world.findPath(from, exit.pos) || [];
      const end = path.at(-1) ?? from;
      const reachesExit = raid.inExtractZone(end, exit);
      if (!path.length && !reachesExit) continue;
      // 長距離 A* 可能先回傳部分路線，隊伍走進下一區後會繼續尋路。
      const length = distanceToPath(from, path) + (reachesExit ? 0 : end.distanceTo(exit.pos));
      if ((reachesExit && !complete) || (reachesExit === complete && length < distance)) {
        best = exit;
        distance = length;
        complete = reachesExit;
      }
    }
    if (!best || raid.time > distance / speed + EXTRACT_TIME * 2) return false;
    this.exit = best;
    for (const member of alive) member.rally();
    return true;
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
    sites: shuffle(sites.filter((s) => s.map === raid.mapInfo.id && !s.simulationOnly)
      .map((s) => walkablePoint(raid.world, ...s.boss)).filter(Boolean)),
  })).filter((m) => m.sites.length);
  if (bosses.length) missions.push(pick(bosses));
  return { ...pick(missions), state: 'active' };
}

export function spawnMercenarySquads(raid, map, playerSpawn, bossSites, pickType) {
  const { world } = raid;
  const waypoints = map.districts.map(({ x, y }) => walkablePoint(world, x, y)).filter(Boolean);
  if (!waypoints.length) waypoints.push(...map.enemySpawns.map(([x, z]) => walkablePoint(world, x, z)).filter(Boolean));
  const [px, pz] = playerSpawn;
  const candidates = [...shuffle([...map.playerSpawns]), ...shuffle([...map.enemySpawns])]
    .filter(([x, z]) => Math.hypot(x - px, z - pz) * CELL > 40 &&
      bossSites.every(([, site]) => Math.hypot(x - site.boss[0], z - site.boss[1]) * CELL > 9));
  const count = raid.mapInfo.mercenaries ?? [0, 0];
  const squads = [];
  const used = new Set();
  let left = randInt(...count);
  for (const [x, z] of candidates) {
    if (!left) break;
    const at = walkablePoint(world, x, z);
    if (!at) continue;
    const cell = world.cellIndex(at.x, at.z);
    if (used.has(cell)) continue;
    used.add(cell);
    const far = map.extracts.filter((e) => Math.hypot(e.x - x, e.y - z) * CELL > EXTRACT_MIN_TRAVEL);
    const exits = (far.length ? shuffle(far).slice(0, 2) : [...map.extracts]
      .sort((a, b) => Math.hypot(b.x - x, b.y - z) - Math.hypot(a.x - x, a.y - z)).slice(0, 2))
      .map((e) => ({ ...e, pos: world.cellCenter(e.x, e.y) }));
    const squad = new MercenarySquad(raid, `mercenary-${squads.length + 1}`, at, waypoints, exits, assignMission(raid, waypoints));
    const size = randInt(1, Math.min(left, TEAM_LIMIT));
    for (let i = 0; i < size; i++) {
      const pos = i ? world.randomFloorNear(at, TEAM_SPACING) ?? at : at;
      squad.members.push(new Mercenary(raid, pickType(), pos, squad));
    }
    squad.leader = squad.members[0];
    squads.push(squad);
    left -= size;
  }
  return squads;
}

export function spawnSimulationMercenaries(raid, test, pickType) {
  if (!test.hostile || !test.site.mercenaries?.length) return [];
  const positions = test.site.mercenaries.map((cell) => raid.world.cellCenter(...cell));
  const squad = new MercenarySquad(raid, 'mercenary-simulation', positions[0], [], [], { kind: 'loot', state: 'active' });
  squad.members = positions.map((pos) => new Mercenary(raid, pickType(), pos, squad));
  squad.leader = squad.members[0];
  return [squad];
}
