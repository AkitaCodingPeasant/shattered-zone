import * as THREE from 'three';
import { angleDiff, clamp, turnToward } from '../core/util.js';
import { playTone, playWhoosh } from '../core/audio.js';
import { RUNES } from '../data/runes.js';
import { BOSSES, makeBossModel, poseIronFists } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { Enemy } from './enemy.js';
import { IRON_FIST_ATTACKS, ironFistFrame } from './ironFistMotion.js';
import { makeMeleeShape } from './models.js';
import { advanceQuakeLeap, startQuakeLeap } from './runes.js';

const PROFILE = {
  name: BOSSES.ironFist.name, hp: 250, speed: 4.4, run: 6.35, view: 28,
  fov: Math.PI * 0.85, reaction: 0.2, poise: 0.35, loot: 'captain',
  armor: ['armor_plate', 'helm_iron'],
};
const PUNCHES = [
  { damage: 48, pen: 4, width: 1.02, range: 1.72, knock: 4.3, stagger: 0.35 },
  { damage: 57, pen: 4, width: 1.42, range: 1.85, knock: 5.0, stagger: 0.45, heavy: true },
];
const DASH = { windup: 0.48, speed: 13.2, seconds: 1.14, maxTurn: 0.24, turnRate: 0.56, stun: 1.3 };
const SLAM = { ...RUNES.quake, radius: 2.65, dmgCenter: 64, dmgEdge: 39, knock: 4.8, blockWalls: true };
const LEASH = 40;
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

  scan() {
    if (this.state !== 'search') super.scan();
  }

  onAttacked(attacker) {
    if (this.state !== 'search') super.onAttacked(attacker);
  }

  enterCombat() {
    this.state = 'combat';
    this.lostT = 0;
  }

  enterSearch() {
    super.enterSearch(this.home);
    this.target = null;
    this.sees = false;
    this.attack = null;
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
    if (this.pos.distanceTo(this.home) > LEASH) { this.enterSearch(); return; }
    const target = this.target;
    if (!target || !this.sees) {
      this.lostT += dt;
      if (!target || this.lostT > 3.2 || this.chase(dt, this.lastKnown, this.t.run)) this.enterSearch();
      return;
    }
    this.lastKnown.copy(target.pos);
    this.lostT = 0;
    this.cooldown = Math.max(0, this.cooldown - dt);
    const distance = Math.hypot(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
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
      } else if (this.nextRanged === 'leap' && distance <= RUNES.quake.range + RUNES.quake.radius) {
        const to = world.leapTarget(this.pos.x, this.pos.z, target.pos.x, target.pos.z, RUNES.quake.range, this.radius);
        // 落點被高牆擋得太遠時先繞路，再確認震地擊能打到的位置。
        if (Math.hypot(to.x - target.pos.x, to.z - target.pos.z) <= RUNES.quake.radius + target.radius) {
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
        this.attack = { kind: 'dash', t: 0, heading: a.heading };
        playWhoosh(0.28 * this.nearPlayer());
      }
      return;
    }
    if (a.kind === 'dash') { this.advanceDash(a, world, Math.min(dt, DASH.seconds - oldT)); return; }

    const clip = IRON_FIST_ATTACKS[a.index];
    const rate = a.kind === 'slam' ? 1.6 : 1;
    const hit = clip.hitAt / rate;
    if (a.kind === 'leap') {
      const takeoff = hit - RUNES.quake.air;
      if (!this.leap && oldT <= takeoff && a.t >= takeoff) this.leap = startQuakeLeap(world, this.pos, a.to, RUNES.quake);
      if (this.leap) {
        this.jumpY = advanceQuakeLeap(world, this, this.leap, a.t - Math.max(oldT, takeoff));
        if (this.jumpY == null) {
          this.leap = null;
          this.drawY = this.pos.y;
          this.raid.quakeLand(this, this.pos, RUNES.quake);
        }
      }
    } else if (oldT < hit && a.t >= hit) {
      if (a.kind === 'slam') this.raid.quakeLand(this, this.pos, SLAM);
      else this.raid.meleeStrike(this, false, PUNCHES[a.index], this.yaw, 1, 1, 7, a.index);
    } else if (a.kind === 'punch' && a.t < hit - 0.095 && this.target?.alive) {
      this.face(this.yawTo(this.target.pos), dt, 3.0);
    }
    if (a.t >= clip.frames.at(-1)[0] / rate) this.endAttack(a.kind === 'punch' ? 0.34 : 0.8);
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
      this.endAttack(0.75);
      this.staggerT = DASH.stun;
      this.raid.effects.dust(this.pos);
      playTone(94, 0.18, 0.28 * this.nearPlayer(), 'triangle');
      if (this.nearPlayer() > 0) this.raid.ui.message('鐵拳撞牆暈眩', '#ffca78');
    } else if (target?.alive && Math.hypot(this.pos.x - target.pos.x, this.pos.z - target.pos.z) < 1.48 &&
      !world.bigGap(this.pos.y, target.pos.y) && world.hasLOS(this.pos.x, this.pos.z, target.pos.x, target.pos.z, this.pos.y)) {
      this.attack = { kind: 'slam', index: 2, t: 0 };
    } else if (a.t >= DASH.seconds) this.endAttack(0.75);
  }

  nearPlayer() { return Math.max(0, 1 - this.pos.distanceTo(this.raid.player.pos) / 24); }

  endAttack(cooldown) {
    this.attack = null;
    this.cooldown = cooldown;
  }

  stagger(time) {
    if (this.attack?.kind === 'dash' || this.airborne) return;
    super.stagger(time);
    this.endAttack(0.3);
  }

  attackMotion() {
    const a = this.attack;
    if (a?.index != null) return ironFistFrame(IRON_FIST_ATTACKS[a.index], a.t * (a.kind === 'slam' ? 1.6 : 1));
    return a?.kind === 'dashWindup' ? ironFistFrame(SLAM_MOVE, Math.min(0.29, a.t * 0.6)) : null;
  }

  attackWarn() { return this.attack?.kind === 'dashWindup' ? 0.35 + 0.65 * this.attack.t / DASH.windup : 0; }

  poseBody(dt, pose, attackMotion, moving) {
    const st = { time: this.raid.elapsed, moving: moving && !attackMotion ? 1 : 0, running: this.running, attackMotion };
    poseChibi(this.mesh, st);
    poseIronFists(this.mesh, st);
  }

  update(dt) {
    super.update(dt);
    const a = this.attack;
    for (const m of this.warnings) m.visible = false;
    if (!a || this.dead) return;
    if (a.kind === 'punch' && a.t < IRON_FIST_ATTACKS[a.index].hitAt) {
      const m = this.warnings[a.index];
      m.visible = true;
      m.position.copy(this.pos);
      m.rotation.y = this.yaw;
    } else if ((a.kind === 'slam' && a.t < SLAM_MOVE.hitAt / 1.6) || (a.kind === 'leap' && a.t < SLAM_MOVE.hitAt)) {
      const m = this.groundWarning;
      const p = a.to || this.pos;
      m.visible = true;
      m.position.set(p.x, this.raid.world.heightAt(p.x, p.z) + 0.07, p.z);
      m.scale.setScalar(a.to ? RUNES.quake.radius : SLAM.radius);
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
