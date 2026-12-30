import { CELL, PLAYER } from '../config.js';
import { playTone } from '../core/audio.js';
import { angleDiff } from '../core/util.js';
import { armorMove } from '../data/armor.js';
import {
  WINDPASS_BOSS_HP, HUNTER_SHOT, HUNTER_TIMING, HUNTER_BUTTSTROKE, HUNTER_AVOID_DISTANCE,
  FLAME_SQUAD, LEON_SCOUT, LEON_SKILL, LEON_RANGE, LEON_FOV, FLAME_RETURN_BUFFER, FLAME_WEAKENED_WINDUP, FLAME_MELEE, FLAME_GUARD_HOLD, FLANK_SHOOTER,
} from '../data/windpassBosses.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { makeCircleWarning } from './clipBoss.js';
import { Enemy, ENEMY_TYPES } from './enemy.js';
import { factionOf, sameCombatSide } from './factions.js';
import { FlameSquadIntel } from './flameSquadIntel.js';
import { findHunterRoute, horizontalDistance, hunterPathIsSafe } from './hunterRoutes.js';
import { muzzleOf, makeMeleeShape } from './models.js';
import { meleeMotion } from './meleeMotion.js';

const HUNTER = {
  ...ENEMY_TYPES.musketeer, name: BOSSES.hunter.name, weapon: BOSSES.hunter.weaponId,
  speed: PLAYER.speed, run: PLAYER.sprint, fov: Math.PI * 2, autoReload: false,
  hp: WINDPASS_BOSS_HP.hunter, view: HUNTER_SHOT.range, aimTime: HUNTER_TIMING.aim, perceiveInterval: 0, armor: [null, null],
  mods: null, ap: 0, crit: 0,
};
const LEON = {
  ...ENEMY_TYPES.crossbowman, name: BOSSES.leon.name, weapon: BOSSES.leon.weaponId,
  hp: WINDPASS_BOSS_HP.leon, view: LEON_RANGE, fov: LEON_FOV, band: [ENEMY_TYPES.crossbowman.band[0], LEON_RANGE],
  armor: ['armor_studded', 'helm_iron'], mods: null, ap: 0, crit: 0, attacks: { mercenary: true }, ...LEON_SKILL,
};
const whistle = (vol) => { playTone(1250, 0.16, vol * 0.5, 'sine'); setTimeout(() => playTone(1650, 0.28, vol * 0.4, 'sine'), 110); };

export class Hunter extends Enemy {
  constructor(raid, pos, site) {
    super(raid, 'hunter', pos, 'witch', HUNTER);
    this.name = HUNTER.name;
    this.isBoss = true;
    this.perceiveT = 0;
    this.weapon.ammoId = 'ball_ap';
    this.weapon.def = { ...this.weapon.def, range: HUNTER_SHOT.range, reload: HUNTER_TIMING.reload };
    this.sniperShot = { ...this.weapon.shot, ...HUNTER_SHOT };
    this.patrolPoints = (site.patrol ?? [site.boss]).map((cell) => raid.world.cellCenter(...cell));
    this.patrolIndex = 0;
    this.buttstroke = null;
    this.buttstrokeUsed = false;
    this.reloadMoveUntil = -Infinity;
    this.nextRouteAt = 0;
    this.stalledT = 0;
    this.blockedGoal = null;
    this.buttstrokeWarning = makeMeleeShape(HUNTER_BUTTSTROKE, 0xff2020, 0.3);
    this.buttstrokeWarning.visible = false;
    this.mesh.add(this.buttstrokeWarning);
    this.warningSegment = { from: pos.clone(), to: pos.clone() };
    // 杭特可能在玩家視野之外，預警線獨立於會被隱藏的角色模型。
    raid.scene.add(this.aimLine);
  }

  makeModel() { return makeBossModel('hunter'); }
  canHit(actor) { return this.arenaSide != null ? !sameCombatSide(this, actor) : factionOf(actor) === 'mercenary'; }
  hostileTo(actor) { return !!actor?.alive && this.canHit(actor); }
  onAttacked(attacker, blocked) {
    if (this.hostileTo(attacker)) super.onAttacked(attacker, blocked);
  }
  doPatrol(dt) { if (this.marching) this.followMarch(dt); else this.moveOnPatrolRoute(dt); }
  hear() {}
  attackWarn() { return 0; }
  get playerAimWarning() {
    return this.aimLine.visible && this.aimedActor === this.raid.player ? this.warningSegment : null;
  }

  canSee(target) {
    return Math.hypot(target.pos.x - this.pos.x, target.pos.z - this.pos.z) <= HUNTER_SHOT.range && super.canSee(target);
  }

  scan() {
    let closest = null;
    let closestDistance = Infinity;
    for (const actor of this.raid.actors) {
      if (!this.hostileTo(actor)) continue;
      const distance = horizontalDistance(this.pos, actor.pos);
      if (distance >= closestDistance || !this.canSee(actor)) continue;
      closest = actor;
      closestDistance = distance;
    }
    this.target = closest;
    this.sees = closest !== null;
    if (closest && this.state !== 'combat') this.enterCombat();
  }

  trackShot(fraction = 1) {
    const aim = this.raid.aimHeightFor(this);
    this.shotAim ??= aim.clone();
    // 換目標時直接瞄向新的敵人，避免插值瞄到兩個敵人中間。
    this.shotAim.lerp(aim, this.aimedActor === this.target ? fraction : 1);
    this.aimedActor = this.target;
    const distance = horizontalDistance(this.pos, this.shotAim);
    // 共用槍口在角色中心線右方，先補角度，讓預警線和彈道都通過瞄準點。
    this.yaw = this.yawTo(this.shotAim) - Math.asin(Math.min(1, 0.24 / Math.max(0.24, distance)));
    const muzzle = muzzleOf(this.pos, this.yaw);
    this.shotSlope = this.raid.slopeTo(muzzle, this.shotAim.x, this.shotAim.y, this.shotAim.z);
    const dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
    this.shotTargetDistance = (this.shotAim.x - muzzle.x) * dx + (this.shotAim.z - muzzle.z) * dz;
    const world = this.raid.world;
    const wall = world.shotDist(muzzle.x, muzzle.y, muzzle.z, dx, this.shotSlope, dz, HUNTER_SHOT.range);
    this.shotLength = Math.min(wall, world.coverDist(muzzle.x, muzzle.z, dx, dz, wall, this.pos.x, this.pos.z));
    return this.shotTargetDistance > 0 && this.shotLength >= this.shotTargetDistance &&
      this.raid.canReachImpact(this.pos, muzzle, dx, dz, this.shotSlope, this.shotTargetDistance);
  }

  doCombat(dt) {
    const target = this.sees ? this.target : null;
    if (target) {
      this.lastKnown.copy(target.pos);
      this.lostT = 0;
    } else this.lostT += dt;
    if (this.buttstroke !== null) {
      this.advanceButtstroke(dt);
      return;
    }
    if (this.aimT !== null) {
      const lockAt = this.aimDuration - HUNTER_TIMING.lockBeforeShot;
      if (this.aimT < lockAt) {
        const switched = target !== this.aimedActor;
        // 跨過熄線時刻的那一幀，取目標在鎖定時間點的位置。
        if (!target || !this.trackShot(Math.min(1, (lockAt - this.aimT) / dt))) {
          this.aimT = null;
          return;
        }
        if (switched) {
          this.aimT = 0;
          this.shotEvasionChecks = null;
          return;
        }
      }
      this.aimT += dt;
      if (this.aimT >= this.aimDuration) {
        const afterShot = Math.min(dt, this.aimT - this.aimDuration);
        const muzzle = muzzleOf(this.pos, this.yaw);
        this.weapon.fire();
        this.recoilAnim = 1;
        this.raid.fireHitscan(this, false, muzzle, this.yaw, 0, this.sniperShot, 1, null, this.shotSlope);
        this.aimT = null;
        this.weapon.startReload();
        this.reloadMoveUntil = this.raid.elapsed - afterShot + HUNTER_TIMING.reposition;
        this.nextRouteAt = this.raid.elapsed;
        this.moveWhileReloading(afterShot);
      }
      return;
    }
    if (!this.weapon.mag && !this.weapon.reloading) this.weapon.startReload();
    if (target) {
      if (this.weapon.ready() && this.trackShot()) {
        this.path = [];
        this.aimT = 0;
        this.shotEvasionChecks = null;
        return;
      }
      if (!this.buttstrokeUsed && horizontalDistance(this.pos, target.pos) <= HUNTER_BUTTSTROKE.range + 0.3) {
        this.yaw = this.yawTo(target.pos);
        this.buttstroke = 0;
        this.buttstrokeThreat = {};
        this.buttstrokeUsed = true;
        return;
      }
    }
    if (this.weapon.reloading) {
      this.moveWhileReloading(dt);
      return;
    }
    if (target && this.weapon.ready()) {
      this.moveOnPatrolRoute(dt);
      return;
    }
    if (!target && this.lostT >= HUNTER_TIMING.relocateAfterLost) {
      this.path = [];
      this.state = 'patrol';
      this.moveOnPatrolRoute(dt);
    }
  }

  moveWhileReloading(dt) {
    const remaining = this.reloadMoveUntil - (this.raid.elapsed - dt);
    if (remaining <= 0) {
      this.path = [];
      return;
    }
    this.moveOnPatrolRoute(Math.min(dt, remaining), remaining);
  }

  moveOnPatrolRoute(dt, remainingRun = null) {
    let goal = this.patrolPoints[this.patrolIndex];
    if (horizontalDistance(this.pos, goal) < CELL * 0.35) {
      this.patrolIndex = (this.patrolIndex + 1) % this.patrolPoints.length;
      goal = this.patrolPoints[this.patrolIndex];
      this.path = [];
    }
    const threats = this.raid.actors.filter((actor) => this.hostileTo(actor)).map((actor) => actor.pos);
    const nearby = threats.some((pos) => horizontalDistance(this.pos, pos) <= HUNTER_AVOID_DISTANCE);
    const speed = remainingRun !== null || nearby ? this.t.run : this.t.speed;
    if (this.path.length && !hunterPathIsSafe(this.pos, this.path, threats)) this.path = [];
    if (!this.path.length && this.raid.elapsed >= this.nextRouteAt) {
      this.path = findHunterRoute(this.raid.world, this.pos, goal, threats, {
        radius: this.radius, budget: speed * (remainingRun ?? HUNTER_TIMING.reposition),
        repositioning: remainingRun !== null, blockedGoal: this.blockedGoal,
      });
      this.nextRouteAt = this.raid.elapsed + 0.2;
    }
    if (!this.path.length || dt <= 0) return;
    const previousX = this.pos.x, previousZ = this.pos.z;
    const step = this.path[0];
    if (this.state === 'combat' && this.sees) this.face(this.yawTo(step), dt, 7);
    this.followPath(dt, speed);
    const walked = Math.hypot(this.pos.x - previousX, this.pos.z - previousZ);
    if (this.path[0] !== step || walked >= speed * dt * 0.25) {
      this.stalledT = 0;
      this.blockedGoal = null;
    } else {
      this.stalledT += dt;
      if (this.stalledT >= 0.2) {
        this.blockedGoal = this.path.at(-1);
        this.path = [];
        this.stalledT = 0;
        this.nextRouteAt = this.raid.elapsed;
      }
    }
  }

  advanceButtstroke(dt) {
    const step = HUNTER_BUTTSTROKE;
    const before = this.buttstroke;
    if (before < step.windup) this.raid.warnOfMelee(this, step, step.windup - before, this.buttstrokeThreat);
    this.buttstroke += dt;
    if (before < step.windup && this.buttstroke >= step.windup) {
      this.raid.meleeStrike(this, false, step, this.yaw, ENEMY_TYPES.bandit.dmgMul, 1, 5);
    }
    if (this.buttstroke >= step.windup + step.recover) {
      this.buttstroke = null;
      this.path = [];
      this.nextRouteAt = this.raid.elapsed;
    }
  }

  attackMotion(pose) {
    if (this.buttstroke === null) return super.attackMotion(pose);
    const s = HUNTER_BUTTSTROKE;
    const windup = this.buttstroke < s.windup;
    return meleeMotion({ s, phase: windup ? 'windup' : 'recover', k: windup ? this.buttstroke / s.windup : (this.buttstroke - s.windup) / s.recover });
  }

  updateAimLine() {
    const line = this.aimLine;
    this.buttstrokeWarning.visible = this.buttstroke !== null && this.buttstroke < HUNTER_BUTTSTROKE.windup;
    line.visible = this.aimT !== null && this.aimT < this.aimDuration - HUNTER_TIMING.lockBeforeShot;
    if (!line.visible) return;
    const muzzle = muzzleOf(this.pos, this.yaw);
    const dx = Math.sin(this.yaw), dz = Math.cos(this.yaw), slope = this.shotSlope;
    const length = this.shotLength;
    line.scale.set(1.45, 1.45, Math.max(0.01, Math.hypot(length, slope * length)));
    line.rotation.set(-Math.atan(slope), this.yaw, 0, 'YXZ');
    line.position.set(muzzle.x + dx * length / 2, muzzle.y + slope * length / 2, muzzle.z + dz * length / 2);
    line.material.opacity = 0.85;
    this.raid.warnMercenariesOfGun(this, muzzle, this.yaw, slope, length);
    const end = Math.min(length, this.shotTargetDistance + 1);
    const start = Math.max(0, end - 7);
    this.warningSegment.from.set(muzzle.x + dx * start, muzzle.y + slope * start, muzzle.z + dz * start);
    this.warningSegment.to.set(muzzle.x + dx * end, muzzle.y + slope * end, muzzle.z + dz * end);
  }

  stagger(time) {
    super.stagger(time);
    this.buttstroke = null;
  }

  die() {
    super.die();
    this.buttstrokeWarning.visible = false;
  }
}

export class Leon extends Enemy {
  constructor(raid, pos) {
    super(raid, 'leon', pos, 'witch', LEON);
    this.isBoss = true;
    this.name = LEON.name;
    this.weapon.def = { ...this.weapon.def, range: LEON_RANGE };
    this.members = [];
    this.intel = new FlameSquadIntel(this);
    this.trace = null;   // 全隊最後一次看到的對手 { actor, pos, at }
    this.scouting = null; // 正在舉弩要射探測箭 { t, pos }
    this.scoutAt = 0;    // 下一次可以射探測箭的時間
    this.warnings = { scout: makeCircleWarning(0xff3a28, 0.08) };
    raid.scene.add(this.warnings.scout);
  }

  makeModel() { return makeBossModel('leon'); }
  /** 建立一名小隊成員，由 Raid 與召喚符文呼叫。 */
  makeMember(role, pos) {
    return new (role === 'crossbow' ? FlameCrossbow : FlameSquadMember)(this.raid, pos, role, this);
  }

  withinFacing(pos) {
    return Math.abs(angleDiff(this.yaw, this.yawTo(pos))) <= this.t.fov / 2;
  }

  canSee(actor) {
    return this.withinFacing(actor.pos) && super.canSee(actor);
  }

  scan() {
    const sightings = this.intel.sightings();
    let target = this.target?.alive && sightings.has(this.target) ? this.target : null;
    if (!target) {
      let nearest = Infinity;
      for (const [actor, seenAt] of sightings) {
        const distance = horizontalDistance(this.pos, seenAt);
        if (!actor.alive || distance >= nearest) continue;
        target = actor;
        nearest = distance;
      }
    }
    this.target = target;
    this.sees = !!target && this.canSee(target);
    if (target) {
      this.lastKnown.copy(sightings.get(target));
      this.trace = { actor: target, pos: this.lastKnown.clone(), at: this.raid.elapsed };
      if (this.state !== 'combat') this.enterCombat();
    }
  }

  // ---------- 探測箭 ----------
  /** 全隊都看丟對手一下子了，而且射得到最後看到他的地方 */
  get wantsScout() {
    const { trace, raid: { elapsed } } = this, lost = trace ? elapsed - trace.at : 0;
    return !!trace?.actor.alive && lost >= LEON_SCOUT.lost && lost <= LEON_SCOUT.memory && elapsed >= this.scoutAt &&
      this.aimT == null && !this.weapon.reloading && !this.intel.sightings().size && horizontalDistance(this.pos, trace.pos) <= LEON_SCOUT.range;
  }

  /** 站定舉弩，時間到就射出。回傳 true 表示這一格在忙這件事 */
  scoutTurn(dt) {
    if (!this.scouting) {
      if (!this.wantsScout) return false;
      this.scouting = { t: 0, pos: this.trace.pos };
      this.path = [];
    }
    const shot = this.scouting;
    shot.t += dt;
    this.watching = true; // 舉弩的姿勢
    this.face(this.yawTo(shot.pos), dt, 9);
    if (shot.t < LEON_SCOUT.windup) return true;
    this.raid.scout.fire(this, shot.pos, LEON_SCOUT);
    this.raid.enemySound(this, 'projectile', this.pos, whistle);
    this.recoilAnim = 1;
    this.stopScout(LEON_SCOUT.gap);
    return true;
  }
  stopScout(wait) {
    this.scouting = null;
    this.scoutAt = this.raid.elapsed + wait;
  }

  stagger(time) {
    super.stagger(time);
    if (this.scouting) this.stopScout(LEON_SCOUT.retry);
  }

  update(dt) {
    super.update(dt);
    const ring = this.warnings.scout, shot = this.scouting;
    ring.visible = !!shot && this.alive;
    if (!ring.visible) return;
    const { dx, dz, dist } = this.raid.scout.aim(this, shot.pos, LEON_SCOUT), x = this.pos.x + dx * dist, z = this.pos.z + dz * dist;
    ring.position.set(x, this.raid.world.walkHeightAt(x, z, this.pos.y) + 0.07, z);
    ring.scale.setScalar(LEON_SCOUT.radius);
  }

  doSearch(dt) { if (!this.scoutTurn(dt)) super.doSearch(dt); }

  doCombat(dt) {
    if (this.scoutTurn(dt)) return;
    const reported = this.intel.sightings().get(this.target);
    if (reported && this.target.alive && !this.sees) {
      // 共享視野讓里昂知道要往哪裡看。要舉弩仍得有自己的視線。
      this.lastKnown.copy(reported);
      this.aimT = null;
      this.face(this.yawTo(reported), dt, 6);
      this.sees = this.canSee(this.target);
      if (!this.sees) {
        if (this.withinFacing(reported)) this.chase(dt, reported, this.t.speed);
        return;
      }
    }
    super.doCombat(dt);
  }

  rangedCombat(dt, distance, desired) {
    if (distance < this.t.band[0] && this.aimT == null) {
      const target = this.target.pos;
      const shield = this.members.filter((member) => member.alive && member.role === 'axe' &&
        this.intel.within(member.pos, member.t.returnDistance) &&
        member.pos.distanceToSquared(target) > distance ** 2)
        .sort((a, b) => a.pos.distanceToSquared(this.pos) - b.pos.distanceToSquared(this.pos))[0];
      if (shield && shield.pos.distanceToSquared(this.pos) > 1) {
        this.face(desired, dt, 6);
        this.chase(dt, shield.pos, this.t.run);
        return;
      }
    }
    super.rangedCombat(dt, distance, desired);
  }

  die() {
    super.die();
    this.scouting = null;
    this.warnings.scout.visible = false;
    this.intel.invalidateSightings();
    const survivors = this.members.filter((member) => member.alive);
    for (const member of survivors) member.weapon.windupBonus = FLAME_WEAKENED_WINDUP;
  }
}

export class FlameSquadMember extends Enemy {
  constructor(raid, pos, role, leader) {
    const gear = FLAME_SQUAD[role];
    const base = ENEMY_TYPES[gear.base];
    const run = gear.sprint ? gear.sprint / armorMove(gear.armor.map((id) => ({ id }))) : base.run;
    super(raid, 'flameteam', pos, 'witch', {
      ...base, ...gear, run, skill: gear.skill ?? null, dodge: gear.dodge ?? 0,
      mods: null, attacks: LEON.attacks,
    });
    this.name = gear.name;
    this.role = role;
    this.leader = leader;
    this.side = leader.members.some((member) => member.role === role) ? 1 : -1;
    this.alwaysActive = true;
    this.pursuitTarget = null;
    this.releasedTarget = null;
    this.guardPoint = null;
    this.viaLeader = false;
    this.guardLook = null; // 守界時面向的位置
    this.guardUntil = 0;   // 看不到人之後，守到什麼時候
    this.routed = false; // 上一次找路有沒有找到
  }

  makeModel() { return makeBossModel('flameteam', this.weapon.id); }
  doPatrol(dt) {
    if (this.guardPoint && horizontalDistance(this.pos, this.guardPoint) > CELL * 0.35) {
      this.chase(dt, this.guardPoint, this.t.run);
    } else if (this.guardPoint) {
      this.face(this.yawTo(this.guardLook), dt, 6);
    } else if (!this.guardPoint && this.teammateGap(this.pos) < CELL * 0.25) {
      this.chase(dt, this.rallyPoint(), this.t.speed);
    }
  }
  enterSearch() {} // 隊員只按照里昂的位置接敵與歸隊，不追槍聲或附近的支援警報。
  enterCombat() { this.scan(); }

  get replacingBlades() {
    return this.role === 'axe' && !this.leader.members.some((member) => member.role === 'blade' && member.alive);
  }

  get pursuitDistance() {
    return this.replacingBlades ? FLAME_SQUAD.blade.pursuitDistance : this.t.pursuitDistance;
  }

  update(dt) {
    if (this.role === 'axe' && this.alive) {
      // 共用移動會乘上護甲係數，因此先抵銷它以達到玩家的基礎奔跑速度。
      this.t.run = this.replacingBlades ? PLAYER.sprint / this.moveMul : ENEMY_TYPES[this.t.base].run;
    }
    super.update(dt);
  }

  inRange(pos, limit) {
    return this.leader.intel.within(pos, limit);
  }

  canPursue(target) {
    return !!target?.alive && this.inRange(this.lastKnown, this.pursuitDistance) &&
      this.inRange(this.pos, this.pursuitDistance);
  }

  scan() {
    const sightings = this.leader.intel.sightings();
    const tracked = sightings.get(this.pursuitTarget);
    if (tracked) this.lastKnown.copy(tracked);
    if (this.pursuitTarget && !this.canPursue(this.pursuitTarget)) this.returnToLeader();
    if (!this.pursuitTarget) {
      if (this.state === 'search' && this.inRange(this.pos, this.t.returnDistance)) this.holdPosition();

      let nearest = Infinity;
      const returning = this.state === 'search';
      if (this.inRange(this.pos, this.pursuitDistance)) {
        for (const [actor, seenAt] of sightings) {
          if (!actor.alive) continue;
          const limit = returning && actor !== this.releasedTarget ? this.pursuitDistance : this.t.engageDistance;
          const distance = horizontalDistance(this.pos, seenAt);
          if (distance >= nearest || !this.inRange(seenAt, limit)) continue;
          nearest = distance;
          this.pursuitTarget = actor;
          this.lastKnown.copy(seenAt);
        }
      }
      if (this.pursuitTarget) {
        this.guardPoint = null;
        this.viaLeader = false;
        this.path = [];
        this.repathT = 0;
        super.enterCombat();
      } else {
        // 追出界線的斧手直接去守界，不必先跑回里昂身邊
        this.updateGuardPoint(sightings);
        if (returning && this.guardPoint) this.holdPosition();
      }
      if (!this.pursuitTarget && this.state !== 'search') {
        if (!this.guardPoint && !this.inRange(this.pos, this.t.returnDistance + FLAME_RETURN_BUFFER)) this.returnToLeader();
      }
    }
    this.target = this.pursuitTarget;
    this.sees = !!this.target && this.canSee(this.target);
  }

  updateGuardPoint(sightings) {
    if (this.role !== 'axe') return;
    let next = null;
    let nearest = Infinity;
    for (const [actor, seenAt] of sightings) {
      if (!actor.alive) continue;
      const distance = horizontalDistance(this.pos, seenAt);
      if (distance >= nearest || this.inRange(seenAt, this.t.engageDistance)) continue;
      const point = this.leader.intel.guardPoint(actor, seenAt, this.side);
      if (!point) continue;
      nearest = distance;
      next = point;
      this.guardLook = seenAt;
      this.guardUntil = this.raid.elapsed + FLAME_GUARD_HOLD;
    }
    if (!next && this.guardPoint && this.raid.elapsed < this.guardUntil) return; // 剛看丟，再守一下
    if (next === this.guardPoint) return;
    this.guardPoint = next;
    this.viaLeader = false;
    this.path = [];
    this.repathT = 0;
  }

  holdPosition() {
    this.state = 'patrol';
    this.path = [];
    this.releasedTarget = null;
    this.viaLeader = false;
    this.repathT = 0;
  }

  returnToLeader() {
    this.releasedTarget = this.pursuitTarget ?? this.releasedTarget;
    this.target = this.pursuitTarget = null;
    this.sees = false;
    this.state = 'search';
    this.guardPoint = null;
    this.viaLeader = false;
    this.weapon.melee = null;
    this.path = [];
    this.repathT = 0;
  }

  doSearch(dt) {
    if (this.inRange(this.pos, this.t.returnDistance)) this.holdPosition();
    else this.chase(dt, this.rallyPoint(), this.t.run);
  }

  doCombat(dt) {
    const target = this.pursuitTarget;
    if (!this.canPursue(target)) {
      this.returnToLeader();
      this.doSearch(dt);
      return;
    }
    if (this.weapon.melee) {
      this.meleeAttacking(dt);
      return;
    }
    if (this.sees) this.meleeCombat(dt, this.pos.distanceTo(target.pos), this.yawTo(target.pos));
    else if (horizontalDistance(this.pos, this.lastKnown) <= CELL * 0.35 &&
      !this.leader.intel.sightings().has(target)) this.returnToLeader();
    else this.chase(dt, this.lastKnown, this.t.run);
  }

  chase(dt, target, speed) {
    // 若近路會跨出追擊界線，先沿可走路線靠回里昂，再從範圍內前進。
    if (this.viaLeader && horizontalDistance(this.pos, this.leader.pos) <= CELL * 0.5) {
      this.viaLeader = false;
      this.repathT = 0;
    }
    this.repathT -= dt;
    const pursuing = this.state === 'combat' && (target === this.lastKnown || target === this.target?.pos);
    // 目標一直後退時，舊路徑會提早走完；馬上重新找路，不要站著等下一次。找不到路時照常等，以免每幀都找。
    const ranOut = pursuing && !this.path.length && this.routed;
    if (this.repathT <= 0 || ranOut) {
      this.repathT = 0.35 + Math.random() * 0.2;
      const flank = pursuing && !this.viaLeader ? this.flankPoint(target) : null;
      // 已經站在包抄位置就直接朝目標走
      const goal = this.viaLeader ? this.leader.pos : flank && horizontalDistance(this.pos, flank) > CELL * 0.35 ? flank : target;
      this.path = this.raid.world.findPath(this.pos, goal, this.radius) ?? [];
      this.routed = this.path.length > 0;
    }
    return this.followPath(dt, speed);
  }

  followPath(dt, speed) {
    const step = this.path[0];
    if (step && this.state !== 'combat' && horizontalDistance(this.pos, step) > CELL * 0.35) {
      this.yaw = this.yawTo(step);
    }
    const limited = this.state === 'combat' || this.guardPoint;
    const previous = limited ? this.pos.clone() : null;
    const arrived = this.steerAroundSquadmate(dt, speed, step) ? false : super.followPath(dt, speed);
    if (!previous || this.inRange(this.pos, this.pursuitDistance)) return arrived;
    this.pos.copy(previous);
    this.running = false;
    if (this.viaLeader || !this.inRange(previous, this.pursuitDistance)) this.returnToLeader();
    else {
      this.viaLeader = true;
      this.path = [];
      this.repathT = 0;
    }
    return true;
  }

  pointFrom(origin, angle, distance) {
    const point = origin.clone();
    point.x += Math.sin(angle) * distance;
    point.z += Math.cos(angle) * distance;
    point.y = this.raid.world.walkHeightAt(point.x, point.z, origin.y);
    return point;
  }

  teammateGap(point) {
    let gap = Infinity;
    for (const member of [this.leader, ...this.leader.members]) {
      if (member === this || !member.alive) continue;
      gap = Math.min(gap, horizontalDistance(point, member.pos) - member.radius - this.radius);
    }
    return gap;
  }

  rallyPoint() {
    const { leader, raid } = this;
    const angle = leader.yaw + (this.role === 'axe' ? 0 : Math.PI) + this.side * Math.PI / 4;
    const point = this.pointFrom(leader.pos, angle, CELL * 2);
    return raid.world.clearPath(leader.pos, point, this.radius) && raid.world.standable(point, this.radius)
      ? point : leader.pos;
  }

  flankPoint(target) {
    const world = this.raid.world;
    const fromLeader = Math.atan2(this.leader.pos.x - target.x, this.leader.pos.z - target.z);
    const spread = this.role === 'blade' ? Math.PI / 2 : Math.PI / 5;
    const reach = (this.weapon.def.combo[0].range + 0.3) * 0.85 - CELL * 0.4;
    for (const offset of [spread, spread / 2]) {
      const point = this.pointFrom(target, fromLeader + this.side * offset, reach);
      if (world.standable(point, this.radius) && world.clearPath(target, point, this.radius) &&
          this.inRange(point, this.pursuitDistance)) return point;
    }
    return null;
  }

  steerAroundSquadmate(dt, speed, step) {
    const gap = this.teammateGap(this.pos);
    if (!step || gap >= CELL * 0.25 || horizontalDistance(this.pos, step) <= CELL * 0.35) return false;
    const world = this.raid.world;
    const forward = this.yawTo(step), distance = speed * this.moveMul * dt;
    const straightGap = this.teammateGap(this.pointFrom(this.pos, forward, distance));
    for (const offset of [this.side * Math.PI / 3, -this.side * Math.PI / 3]) {
      const point = this.pointFrom(this.pos, forward + offset, distance);
      if (this.teammateGap(point) < Math.max(straightGap, gap + distance * 0.1) ||
          !world.clearPath(this.pos, point, this.radius) || !world.standable(point, this.radius)) continue;
      world.move(this.pos, point.x - this.pos.x, point.z - this.pos.z, this.radius);
      this.running = speed === this.t.run;
      return true;
    }
    // 窄路沒有側向空間時沿原路通過，不讓友軍變成新的碰撞牆。
    return false;
  }

  startDodge(angle) {
    const world = this.raid.world;
    for (const direction of [angle, angle + Math.PI]) {
      const point = this.pointFrom(this.pos, direction, this.skill.def.dist);
      const middle = this.pos.clone().lerp(point, 0.5);
      if (this.teammateGap(point) < 0 || !world.standable(point, this.radius) ||
          !world.clearPath(this.pos, point, this.radius) ||
          !this.inRange(middle, this.pursuitDistance) || !this.inRange(point, this.pursuitDistance)) continue;
      return super.startDodge(direction);
    }
    return false;
  }

  /** 前搖時往前踏步的速度 */
  get stepInSpeed() { return this.t.run * this.moveMul * FLAME_MELEE.stepIn; }

  /**
   * 等待出手的空檔繼續貼近，免得停在揮砍距離邊緣，玩家退一步就又要起跑。
   * 對手正在後退時，先扣掉前搖期間會被拉開的距離再出手，才不會每刀都揮空。
   */
  outOfReach(d, reach) {
    if (this.attackGap > 0) return d > reach * FLAME_MELEE.waitReach;
    const windup = this.weapon.def.combo[0].windup * this.t.windupMul + (this.weapon.windupBonus ?? 0);
    return d > Math.max(FLAME_MELEE.minReach, reach - Math.max(0, this.retreat.speed - this.stepInSpeed) * windup);
  }

  meleeAttacking(dt) {
    const { weapon: w, target } = this;
    const distance = target ? horizontalDistance(this.pos, target.pos) : 0;
    if (distance > FLAME_MELEE.minReach && w.meleePose(this.t.windupMul)?.phase === 'windup') {
      const step = Math.min(distance - FLAME_MELEE.minReach, this.stepInSpeed * dt);
      this.stepAlong(Math.sin(this.yaw), Math.cos(this.yaw), step);
    }
    super.meleeAttacking(dt);
    // 對手已經退到下一段也構不到的地方，就收刀去追，不要原地接著揮
    if (w.melee?.queued && distance > w.def.combo[w.melee.step + 1].range + FLAME_MELEE.chainReach) w.melee.queued = false;
  }

  meleeCombat(dt, distance, desired) {
    this.trackRetreat(dt, this.target);
    if (this.teammateGap(this.pos) < 0) {
      const point = this.flankPoint(this.target.pos);
      if (point && horizontalDistance(this.pos, point) > CELL * 0.35) {
        this.chase(dt, point, this.t.run);
        return;
      }
    }
    // 已經貼近又還不能出手：用對手後退的速度跟著，不要一下跑一下停。
    if (distance > FLAME_MELEE.minReach && !this.outOfReach(distance, (this.weapon.def.combo[0].range + 0.3) * 0.85)) {
      this.followRetreat(dt, desired);
    }
    // 刀手輪流起手。已經開始的攻擊由共用近戰流程播放完畢。
    if (this.role === 'blade' && this.leader.members.some((member) =>
      member !== this && member.alive && member.role === 'blade' && member.weapon.meleePose(member.t.windupMul)?.phase === 'windup')) {
      this.attackGap = Math.max(this.attackGap, 2 * dt);
    }
    super.meleeCombat(dt, distance, desired);
  }
}

/**
 * 焚風弩手：繞到目標側面站定射一發，馬上躲進掩蔽裝填，再從另一個角度射。
 * 接敵、追擊與歸隊的範圍和刀手一樣以里昂為起點。
 */
class FlameCrossbow extends FlameSquadMember {
  constructor(raid, pos, role, leader) {
    super(raid, pos, role, leader);
    this.weapon.def = { ...this.weapon.def, damage: this.t.damage };
    this.plan = null;        // { spot 射擊位置, hide 先去的掩蔽（沒有就是 null）, seenAt 規劃時目標的位置, until, waited }
    this.nextPlanAt = 0;
    this.shotBearing = null; // 上一發是從目標的哪個方向射的
  }

  /** 里昂倒下後和其他隊員一樣出手變慢 */
  get aimDuration() { return this.t.aimTime + (this.weapon.windupBonus ?? 0); }

  /** 待命時站在里昂正後方，兩側是刀手的位置 */
  rallyPoint() {
    const { leader, raid } = this;
    const point = this.pointFrom(leader.pos, leader.yaw + Math.PI, CELL * 2);
    return raid.world.clearPath(leader.pos, point, this.radius) && raid.world.standable(point, this.radius)
      ? point : leader.pos;
  }

  returnToLeader() {
    super.returnToLeader();
    this.aimT = null;
    this.plan = null;
    this.shotBearing = null;
    this.lostT = 0;
  }

  doCombat(dt) {
    const target = this.pursuitTarget;
    this.lostT = this.leader.intel.sightings().has(target) ? 0 : this.lostT + dt;
    if (!this.canPursue(target) || this.lostT > FLANK_SHOOTER.giveUp) {
      this.returnToLeader();
      this.doSearch(dt);
      return;
    }
    if (this.aimT !== null) {
      this.aimAtTarget(dt, target);
      return;
    }
    const { elapsed } = this.raid;
    const { plan } = this;
    const moved = plan && !plan.hide && horizontalDistance(plan.seenAt, this.lastKnown) > FLANK_SHOOTER.replan;
    if ((!plan || moved || elapsed > plan.until) && elapsed >= this.nextPlanAt) this.makePlan(false);
    if (!this.plan) {
      // 四周沒有合適的側面位置（例如窄走道）：看得到就在原地射，看不到就靠過去
      if (this.sees) this.takeAim(dt, target);
      else this.runTo(dt, this.lastKnown.clone());
      return;
    }
    if (this.plan.hide) this.takeCover(dt);
    else this.takePosition(dt, target);
  }

  aimAtTarget(dt, target) {
    if (!this.sees) {
      this.aimT = null;
      this.plan = null;
      return;
    }
    this.face(this.yawTo(target.pos), dt, 3);
    this.aimT += dt;
    if (this.aimT < this.aimDuration) return;
    this.fire();
    this.aimT = null;
    this.shotBearing = Math.atan2(this.pos.x - target.pos.x, this.pos.z - target.pos.z);
    this.makePlan(true);
  }

  takeAim(dt, target) {
    const desired = this.yawTo(target.pos);
    this.path = [];
    this.face(desired, dt, 9);
    if (!this.weapon.ready() || Math.abs(angleDiff(this.yaw, desired)) > 0.2) return;
    this.aimT = 0;
    this.shotEvasionChecks = null;
  }

  takeCover(dt) {
    const { hide, spot } = this.plan;
    if (horizontalDistance(this.pos, hide) > CELL * 0.4 && !this.runTo(dt, hide)) return;
    // 裝填好的時候剛好跑到下一個位置，不在掩蔽後多等
    if (this.weapon.reloadT > horizontalDistance(this.pos, spot) / (this.t.run * this.moveMul)) return;
    this.plan.hide = null;
    this.path = [];
    this.repathT = 0;
  }

  takePosition(dt, target) {
    const { plan } = this;
    if (horizontalDistance(this.pos, plan.spot) > CELL * 0.4 && !this.runTo(dt, plan.spot)) return;
    if (this.sees && horizontalDistance(this.pos, target.pos) < this.weapon.def.range) {
      this.takeAim(dt, target);
      return;
    }
    this.face(this.yawTo(this.lastKnown), dt, 9);
    plan.waited += dt;
    if (plan.waited > FLANK_SHOOTER.settle) this.plan = null;
  }

  /** 跑向指定位置，面朝跑的方向。回傳 true = 到了或走不過去 */
  runTo(dt, goal) {
    const arrived = this.chase(dt, goal, this.t.run);
    if (this.path[0]) this.face(this.yawTo(this.path[0]), dt, 12);
    return arrived;
  }

  makePlan(afterShot) {
    const { elapsed } = this.raid;
    const seenAt = this.lastKnown.clone();
    this.nextPlanAt = elapsed + 0.4;
    this.path = [];
    this.repathT = 0;
    // 走道和小房間換不了角度時，至少離開原地再射
    const spot = this.findFlank(seenAt) ?? this.findFlank(seenAt, true);
    this.plan = spot && {
      spot, seenAt, hide: afterShot ? this.findShelter(seenAt, spot) : null,
      until: elapsed + FLANK_SHOOTER.timeout, waited: 0,
    };
  }

  /** 走得到的路線，走不到回傳 null */
  routeTo(goal) {
    const path = this.raid.world.findPath(this.pos, goal, this.radius);
    return path?.length && horizontalDistance(path.at(-1), goal) < CELL * 0.35 ? path : null;
  }

  /** 找射得到目標的側面或背面位置：和上一發的角度錯開，路線短、少暴露、不貼近目標的優先 */
  findFlank(seenAt, tight = false) {
    const { world } = this.raid;
    const front = Math.atan2(this.leader.pos.x - seenAt.x, this.leader.pos.z - seenAt.z);
    const spots = [];
    for (let i = 0; i < 24; i++) {
      const bearing = i * Math.PI / 12;
      if (!tight && Math.abs(angleDiff(front, bearing)) < FLANK_SHOOTER.front) continue;
      if (!tight && this.shotBearing !== null && Math.abs(angleDiff(this.shotBearing, bearing)) < FLANK_SHOOTER.turn) continue;
      for (const distance of tight ? FLANK_SHOOTER.tight : FLANK_SHOOTER.distances) {
        const point = this.pointFrom(seenAt, bearing, distance);
        if (tight && horizontalDistance(this.pos, point) < FLANK_SHOOTER.shift) continue;
        if (!world.standable(point, this.radius) || world.bigGap(point.y, seenAt.y) ||
            world.shelteredFrom(point, seenAt)) continue;
        spots.push({ point, near: horizontalDistance(this.pos, point) + Math.random() * 4 });
      }
    }
    spots.sort((a, b) => a.near - b.near);
    let best = null, bestCost = Infinity;
    for (const { point } of spots.slice(0, 6)) {
      const path = this.inRange(point, this.pursuitDistance) && this.routeTo(point);
      if (!path) continue;
      const cost = this.routeCost(path, seenAt);
      if (cost < bestCost) { best = point; bestCost = cost; }
    }
    return best;
  }

  /** 路線長度，暴露在目標眼前的路段算兩倍，貼近目標的路段再加重 */
  routeCost(path, seenAt) {
    const { world } = this.raid;
    let cost = 0, start = this.pos;
    for (const end of path) {
      const length = horizontalDistance(start, end), steps = Math.max(1, Math.ceil(length / 2));
      for (let i = 1; i <= steps; i++) {
        const point = start.clone().lerp(end, i / steps);
        const weight = (world.shelteredFrom(seenAt, point) ? 1 : 2) +
          (horizontalDistance(point, seenAt) < FLANK_SHOOTER.avoid ? 6 : 0);
        cost += length / steps * weight;
      }
      start = end;
    }
    return cost;
  }

  /** 找附近目標射不到的位置，順路的優先；空地上找不到就回傳 null，直接跑向下一個角度 */
  findShelter(seenAt, spot) {
    const { world } = this.raid;
    const points = [];
    for (const reach of FLANK_SHOOTER.hideReach) {
      for (let i = 0; i < 12; i++) {
        const point = this.pointFrom(this.pos, i * Math.PI / 6, reach);
        if (!world.standable(point, this.radius) || !world.shelteredFrom(seenAt, point) ||
            horizontalDistance(point, seenAt) < FLANK_SHOOTER.avoid) continue;
        points.push({ point, cost: reach + horizontalDistance(point, spot) * 0.5 });
      }
    }
    points.sort((a, b) => a.cost - b.cost);
    return points.slice(0, 5).find(({ point }) => this.inRange(point, this.pursuitDistance) && this.routeTo(point))?.point ?? null;
  }
}
