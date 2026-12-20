import { CELL, PLAYER } from '../config.js';
import { armorMove } from '../data/armor.js';
import {
  WINDPASS_BOSS_HP, HUNTER_SHOT, HUNTER_TIMING, HUNTER_BUTTSTROKE, HUNTER_AVOID_DISTANCE,
  FLAME_SQUAD, LEON_RANGE, FLAME_WEAKENED_WINDUP,
} from '../data/windpassBosses.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { Enemy, ENEMY_TYPES } from './enemy.js';
import { FlameSquadIntel } from './flameSquadIntel.js';
import { findHunterRoute, horizontalDistance, hunterPathIsSafe } from './hunterRoutes.js';
import { muzzleOf, makeMeleeShape } from './models.js';
import { meleeMotion } from './meleeMotion.js';

const HUNTER = {
  ...ENEMY_TYPES.musketeer, name: BOSSES.hunter.name, weapon: BOSSES.hunter.weaponId,
  speed: PLAYER.speed, run: PLAYER.sprint, fov: Math.PI * 2, autoReload: false,
  hp: WINDPASS_BOSS_HP.hunter, view: HUNTER_SHOT.range, aimTime: HUNTER_TIMING.aim, perceiveInterval: 0, armor: [null, null],
  mods: null, ap: 0, crit: 0, attacks: { mercenary: true },
};
const LEON = {
  ...ENEMY_TYPES.crossbowman, name: BOSSES.leon.name, weapon: BOSSES.leon.weaponId,
  hp: WINDPASS_BOSS_HP.leon, view: LEON_RANGE, band: [ENEMY_TYPES.crossbowman.band[0], LEON_RANGE],
  armor: ['armor_studded', 'helm_iron'], mods: null, ap: 0, crit: 0, attacks: { mercenary: true },
};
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
  doPatrol(dt) { this.moveOnPatrolRoute(dt); }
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
        return;
      }
      if (!this.buttstrokeUsed && horizontalDistance(this.pos, target.pos) <= HUNTER_BUTTSTROKE.range + 0.3) {
        this.yaw = this.yawTo(target.pos);
        this.buttstroke = 0;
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
  }

  makeModel() { return makeBossModel('leon'); }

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
    this.intel.invalidateSightings();
    const survivors = this.members.filter((member) => member.alive);
    for (const member of survivors) member.weapon.windupBonus = FLAME_WEAKENED_WINDUP;
    if (survivors.length) this.raid.ui.message('里昂已倒下，焚風小隊的出手變慢了', '#ffd27a');
  }
}

export class FlameSquadMember extends Enemy {
  constructor(raid, pos, role, leader) {
    const gear = FLAME_SQUAD[role];
    const base = ENEMY_TYPES[gear.base];
    const run = gear.sprint ? gear.sprint / armorMove(gear.armor.map((id) => ({ id }))) : base.run;
    super(raid, 'flameteam', pos, 'witch', {
      ...base, ...gear, run, skill: null, mods: null, attacks: LEON.attacks,
    });
    this.name = gear.name;
    this.role = role;
    this.leader = leader;
    this.alwaysActive = true;
    this.pursuitTarget = null;
    this.releasedTarget = null;
    this.guardPoint = null;
    this.viaLeader = false;
  }

  makeModel() { return makeBossModel('flameteam', this.weapon.id); }
  doPatrol(dt) {
    if (this.guardPoint && horizontalDistance(this.pos, this.guardPoint) > CELL * 0.35) {
      this.chase(dt, this.guardPoint, this.t.run);
    }
  }
  enterSearch() {} // 隊員只按照里昂的位置接敵與歸隊，不追槍聲或附近的支援警報。
  enterCombat() { this.scan(); }

  inRange(pos, limit) {
    return this.leader.intel.within(pos, limit);
  }

  canPursue(target) {
    return !!target?.alive && this.inRange(this.lastKnown, this.t.pursuitDistance) &&
      this.inRange(this.pos, this.t.pursuitDistance);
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
      if (this.inRange(this.pos, this.t.pursuitDistance)) {
        for (const [actor, seenAt] of sightings) {
          if (!this.hostileTo(actor)) continue;
          const limit = returning && actor !== this.releasedTarget ? this.t.pursuitDistance : this.t.engageDistance;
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
      } else if (!returning) {
        this.updateGuardPoint(sightings);
        if (!this.guardPoint && !this.inRange(this.pos, this.t.returnDistance)) this.returnToLeader();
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
      if (!this.hostileTo(actor)) continue;
      const distance = horizontalDistance(this.pos, seenAt);
      if (distance >= nearest || this.inRange(seenAt, this.t.pursuitDistance)) continue;
      const point = this.leader.intel.guardPoint(actor, seenAt);
      if (!point) continue;
      nearest = distance;
      next = point;
    }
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
    else this.chase(dt, this.leader.pos, this.t.run);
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
    const goal = this.viaLeader ? this.leader.pos : target;
    this.repathT -= dt;
    if (this.repathT <= 0) {
      this.repathT = 0.35 + Math.random() * 0.2;
      this.path = this.raid.world.findPath(this.pos, goal, this.radius) ?? [];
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
    const arrived = super.followPath(dt, speed);
    if (!previous || this.inRange(this.pos, this.t.pursuitDistance)) return arrived;
    this.pos.copy(previous);
    this.running = false;
    if (this.viaLeader || !this.inRange(previous, this.t.pursuitDistance)) this.returnToLeader();
    else {
      this.viaLeader = true;
      this.path = [];
      this.repathT = 0;
    }
    return true;
  }

  meleeCombat(dt, distance, desired) {
    // 刀手輪流起手。已經開始的攻擊由共用近戰流程播放完畢。
    if (this.role === 'blade' && this.leader.members.some((member) =>
      member !== this && member.alive && member.role === 'blade' && member.weapon.meleePose(member.t.windupMul)?.phase === 'windup')) {
      this.attackGap = Math.max(this.attackGap, 2 * dt);
    }
    super.meleeCombat(dt, distance, desired);
  }
}
