import * as THREE from 'three';
import { angleDiff, clamp, turnToward } from '../core/util.js';
import { RUNES } from '../data/runes.js';
import { BOSSES, makeBossModel, poseIronFists } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { Enemy } from './enemy.js';
import {
  IRON_FIST_ATTACKS, IRON_FIST_STUN_DURATION, IRON_FIST_TAKEOFF, ironFistAttackTime, ironFistFrame, ironFistStunMotionAt,
} from './ironFistMotion.js';
import { makeMeleeShape } from './models.js';
import { chargeWave, takeoffDust, wallCrash } from './quakeArt.js';
import { advanceQuakeLeap, startQuakeLeap } from './runes.js';

const PROFILE = {
  name: BOSSES.ironFist.name, hp: 375, speed: 4.4, run: 6.35, view: 28,
  fov: Math.PI * 0.85, reaction: 0.2, poise: 0.35, loot: 'captain',
  armor: ['armor_plate', 'helm_iron'],
  attacks: { mercenary: true }, // 獵巫者對傭兵只是戒備，鐵拳看到就打
};
const PUNCHES = [
  { bash: true, fist: true, damage: 65, pen: 5, width: 1.02, range: 1.72, knock: 6.8, stagger: 0.35 },
  { bash: true, fist: true, damage: 65, pen: 5, width: 1.42, range: 1.85, knock: 7.5, stagger: 0.45, heavy: true },
];
const DASH = { windup: 0.27, speed: 13.2, seconds: 1.14, maxTurn: 0.24, turnRate: 0.56 };
const GROUND_HIT = {
  radius: 2.65, dmgCenter: 60, dmgEdge: 60, knock: 8.3, stagger: 0.6, noise: 25, blockWalls: true,
  kind: 'melee', pen: 5,
};
const RETALIATION_TIME = 5;
const SLAM_MOVE = IRON_FIST_ATTACKS[2];

export class IronFist extends Enemy {
  constructor(raid, pos) {
    super(raid, 'ironFist', pos, 'witch', PROFILE);
    this.name = PROFILE.name;
    this.isBoss = true;
    this.radius = 0.48; // 保留通過一格寬街巷的能力
    this.nextRanged = 'dash';
    this.nextPunch = 0;
    this.attack = null;
    this.leap = null;
    this.cooldown = 0;
    this.retaliateUntil = 0;
    this.wallStunUntil = 0;
    const punchWarnings = PUNCHES.map((step) => new THREE.Group().add(makeMeleeShape(step, 0xff593f, 0.3)));
    this.groundWarning = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xff6240, transparent: true, opacity: 0.8, depthWrite: false }));
    this.warnings = [...punchWarnings, this.groundWarning];
    for (const m of this.warnings) { m.visible = false; raid.scene.add(m); }
  }

  makeModel() { return makeBossModel('ironFist'); }
  get airborne() { return !!this.leap; }

  // 鐵拳單獨行動，只有自己看到或受到的攻擊會開始交戰。
  hear() {}

  onAttacked(attacker, blocked) {
    super.onAttacked(attacker, blocked);
    if (attacker?.alive && this.target === attacker && this.state === 'combat') {
      this.retaliateUntil = this.raid.elapsed + RETALIATION_TIME;
    }
  }

  enterCombat() {
    if (this.state !== 'combat') {
      this.path = [];
      this.repathT = 0;
    }
    this.state = 'combat';
  }

  enterSearch() {
    super.enterSearch(this.home);
    this.target = null;
    this.sees = false;
    this.attack = null;
    this.retaliateUntil = 0;
    this.nextRanged = 'dash';
    this.nextPunch = 0;
  }

  doSearch(dt) {
    if (this.pos.distanceTo(this.home) > 0.65) {
      if (this.path.length) this.followPath(dt, this.t.speed);
      else if ((this.repathT -= dt) <= 0) {
        this.path = this.raid.world.findPath(this.pos, this.home, this.radius) || [];
        this.repathT = 0.55;
      }
      return;
    }
    this.state = 'patrol';
    this.path = [];
    this.idleT = 1;
  }

  doCombat(dt) {
    if (this.attack) { this.advanceAttack(dt); return; }
    const target = this.target;
    const distance = target ? Math.hypot(target.pos.x - this.pos.x, target.pos.z - this.pos.z) : Infinity;
    const inRange = distance <= this.view * 1.15;
    if (!target || (!inRange && this.raid.elapsed >= this.retaliateUntil)) { this.enterSearch(); return; }
    this.cooldown = Math.max(0, this.cooldown - dt);
    if (!inRange || !this.sees) {
      this.chase(dt, inRange ? target.pos : this.lastKnown, this.t.run);
      return;
    }
    this.lastKnown.copy(target.pos);
    const yaw = this.yawTo(target.pos);
    this.face(yaw, dt, 9);
    const world = this.raid.world;
    const punch = distance <= 1.93 && !world.bigGap(this.pos.y, target.pos.y) && world.clearPath(this.pos, target.pos, 0.1);
    if (punch && this.cooldown <= 0) {
      const index = this.nextPunch;
      this.nextPunch = 1 - index;
      this.attack = { kind: 'punch', index, t: 0 };
    } else if (!punch && this.cooldown <= 0 && Math.abs(angleDiff(this.yaw, yaw)) < 0.45) {
      if (this.nextRanged === 'dash' && distance <= DASH.speed * DASH.seconds + 1.45) {
        this.nextRanged = 'leap';
        this.attack = { kind: 'dashWindup', t: 0, heading: this.yaw };
      } else if (this.nextRanged === 'leap' && distance <= RUNES.quake.range + GROUND_HIT.radius) {
        const to = world.leapTarget(this.pos.x, this.pos.z, target.pos.x, target.pos.z, RUNES.quake.range, this.radius);
        // 落點被高牆擋得太遠時先繞路，再確認震地擊能打到的位置。
        if (Math.hypot(to.x - target.pos.x, to.z - target.pos.z) <= GROUND_HIT.radius + target.radius) {
          this.nextRanged = 'dash';
          this.attack = { kind: 'leap', index: 2, t: 0, to };
        }
      }
    }
    if (this.attack) this.path = [];
    else if (!punch) this.chase(dt, target.pos, this.t.run);
  }

  advanceAttack(dt) {
    const a = this.attack, world = this.raid.world;
    const oldT = a.t;
    a.t += dt;
    if (a.kind === 'dashWindup') {
      if (a.t >= DASH.windup) {
        const dash = this.attack = { kind: 'dash', t: 0, heading: a.heading };
        chargeWave(this.raid.effects, this, () => this.attack === dash && !this.dead);
        this.raid.enemySound(this, 'rush');
      }
      return;
    }
    if (a.kind === 'dash') { this.advanceDash(a, world, Math.min(dt, DASH.seconds - oldT)); return; }

    const clip = IRON_FIST_ATTACKS[a.index];
    const time = ironFistAttackTime(a.kind, a.t);
    const previousTime = ironFistAttackTime(a.kind, oldT);
    if (a.kind === 'punch' && previousTime < clip.hitAt) {
      const rate = ironFistAttackTime(a.kind, 1);
      this.raid.warnOfMelee(this, PUNCHES[a.index], (clip.hitAt - previousTime) / rate, a);
    }
    if (a.kind === 'leap') {
      const takeoff = IRON_FIST_TAKEOFF;
      if (!this.leap && oldT <= takeoff && a.t >= takeoff) {
        this.leap = startQuakeLeap(world, this.pos, a.to, RUNES.quake);
        takeoffDust(this.raid.effects, this.pos);
      }
      if (this.leap) {
        this.jumpY = advanceQuakeLeap(world, this, this.leap, a.t - Math.max(oldT, takeoff));
        if (this.jumpY == null) {
          this.leap = null;
          this.drawY = this.pos.y;
          this.raid.groundImpact(this, this.pos, GROUND_HIT);
        }
      }
    } else if (time >= clip.hitAt && previousTime < clip.hitAt) {
      if (a.kind === 'slam') this.raid.groundImpact(this, this.pos, GROUND_HIT);
      else this.raid.meleeStrike(this, false, PUNCHES[a.index], this.yaw, 1, 1, 7, a.index);
    } else if (a.kind === 'punch' && time < clip.hitAt - 0.095 && this.target?.alive) {
      this.face(this.yawTo(this.target.pos), dt, 3.0);
    }
    if (time >= clip.frames.at(-1)[0]) this.endAttack(a.kind === 'punch' ? 0.16 : 0.38);
  }

  advanceDash(a, world, dt) {
    const target = this.target;
    if (target?.alive && this.sees) {
      const offset = clamp(angleDiff(a.heading, this.yawTo(target.pos)), -DASH.maxTurn, DASH.maxTurn);
      this.yaw = turnToward(this.yaw, a.heading + offset, DASH.turnRate * dt);
    }
    this.running = true;
    const step = DASH.speed * dt;
    if (world.move(this.pos, Math.sin(this.yaw) * step, Math.cos(this.yaw) * step, this.radius, true)) {
      this.endAttack(0.38);
      this.staggerT = IRON_FIST_STUN_DURATION;
      this.wallStunUntil = this.raid.elapsed + IRON_FIST_STUN_DURATION;
      wallCrash(this.raid.effects, this.pos, this.yaw);
      this.raid.enemySound(this, 'impact');
    } else if (target?.alive && Math.hypot(this.pos.x - target.pos.x, this.pos.z - target.pos.z) < 1.48 &&
      !world.bigGap(this.pos.y, target.pos.y) && world.hasLOS(this.pos.x, this.pos.z, target.pos.x, target.pos.z, this.pos.y)) {
      this.attack = { kind: 'slam', index: 2, t: 0 };
    } else if (a.t >= DASH.seconds) this.endAttack(0.38);
  }

  endAttack(cooldown) {
    this.attack = null;
    this.cooldown = cooldown;
  }

  stagger(time) {
    if (this.attack?.kind === 'dash' || this.airborne) return;
    super.stagger(time);
    this.endAttack(0.2);
  }

  attackMotion() {
    if (this.raid.elapsed < this.wallStunUntil) {
      return ironFistStunMotionAt(IRON_FIST_STUN_DURATION - (this.wallStunUntil - this.raid.elapsed));
    }
    const a = this.attack;
    if (a?.index != null) return ironFistFrame(IRON_FIST_ATTACKS[a.index], ironFistAttackTime(a.kind, a.t));
    return a?.kind === 'dashWindup' ? ironFistFrame(SLAM_MOVE, 0.29 * a.t / DASH.windup) : null;
  }

  attackWarn() { return this.attack?.kind === 'dashWindup' ? 0.35 + 0.65 * this.attack.t / DASH.windup : 0; }

  poseBody(dt, pose, attackMotion, moving) {
    const heal = this.field?.healProgress ?? null;
    const st = { time: this.raid.elapsed, moving: moving && !attackMotion ? 1 : 0, running: this.running, attackMotion, heal };
    poseChibi(this.mesh, st);
    if (heal == null) poseIronFists(this.mesh, st);
  }

  update(dt) {
    super.update(dt);
    const a = this.attack;
    for (const m of this.warnings) m.visible = false;
    if (a?.index == null || this.dead || ironFistAttackTime(a.kind, a.t) >= IRON_FIST_ATTACKS[a.index].hitAt) return;
    if (a.kind === 'punch') {
      const m = this.warnings[a.index];
      m.visible = true;
      m.position.copy(this.pos);
      m.rotation.y = this.yaw;
    } else {
      const m = this.groundWarning;
      const p = a.to || this.pos;
      m.visible = true;
      m.position.set(p.x, this.raid.world.walkHeightAt(p.x, p.z, this.pos.y) + 0.07, p.z);
      m.scale.setScalar(GROUND_HIT.radius);
    }
  }

  die() {
    if (this.airborne) {
      const world = this.raid.world;
      const [x, z] = world.toCell(this.pos.x, this.pos.z);
      if (world.isSolid(x, z)) {
        const cell = world.nearestFree(x, z);
        if (cell) this.pos.copy(world.cellCenter(...cell));
      }
      this.pos.y = world.heightAt(this.pos.x, this.pos.z);
    }
    this.attack = this.leap = null;
    this.jumpY = null;
    for (const m of this.warnings) m.visible = false;
    super.die();
  }
}
