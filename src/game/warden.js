import * as THREE from 'three';
import { playNoise, playTone } from '../core/audio.js';
import { clamp, rand } from '../core/util.js';
import { WARDEN_CHARGE, WARDEN_FIRE, WARDEN_PROFILE, WARDEN_SHOT, WARDEN_SUPPRESS } from '../data/warden.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { Enemy } from './enemy.js';
import { muzzleOf } from './models.js';
import { poseWardenRun } from './wardenModel.js';

const HUM_GAP = 0.1;      // 蓄力音效每隔多久升高一次
const VELOCITY_LAG = 0.1; // 估計目標速度的平滑時間
const CORNER_GAP = 0.1;   // 壓制走位時多久重新找一次轉角
const PRESS_STOP = 1.2;   // 壓制時離壓制點這麼近就不再前進
const PRESS_TURNS = [0, 1, -1, 2, -2].map((n) => n * Math.PI / 4); // 壓制時依序嘗試的前進方向
const STRAFE_LOOK = 0.6;  // 走位前先看前方這麼遠能不能走
const CORNER_STEP = 0.01; // 找轉角時每次偏多少弧度

const _aim = new THREE.Vector3();
const _muzzle = new THREE.Vector3();
const _step = new THREE.Vector3();

function playEnergyShot(vol) {
  // 每秒 12 發，尾音要短，連射才不會糊成一片
  playTone(130, 0.07, vol * 0.4, 'sawtooth');
  playTone(72, 0.1, vol * 0.9, 'triangle');
  playNoise({ vol: vol * 0.5, from: 700, to: 120, dur: 0.08, type: 'lowpass' });
}

/**
 * 狂怒費里。act 是目前的動作，沒有動作時跑向目標：
 *  charge（蓄力，不會中斷）→ fire（連射；目標躲起來後再壓制一小段）→ 跑步追擊
 */
export class Warden extends Enemy {
  constructor(raid, pos) {
    super(raid, 'warden', pos, 'raider', WARDEN_PROFILE);
    this.name = BOSSES.warden.name;
    this.isBoss = true;
    this.act = null;
    this.runAnim = 0;
    this.tracked = null;                   // 上一格看到的目標與位置，用來估計速度
    this.trackedPos = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.cornerT = 0;
    this.corner = null;                    // 目標躲起來時的壓制位置，重新看到就清掉
  }

  makeModel() { return makeBossModel('warden'); }

  get guard() { return this.t.guard; }
  get noBackstab() { return true; }
  /** 刀槍與法術都打不斷他的動作。 */
  stagger() {}

  /** 看得到目標，而且中間沒有擋得住能量砲的掩體。 */
  get exposed() {
    const t = this.target;
    return !!t?.alive && this.sees && !this.raid.world.coverBetween(this.pos.x, this.pos.z, t.pos.x, t.pos.z);
  }

  track(dt, exposed) {
    const t = exposed ? this.target : null;
    if (t && t === this.tracked && dt > 0) {
      _aim.copy(t.pos).sub(this.trackedPos).divideScalar(dt).setY(0).clampLength(0, WARDEN_SHOT.maxLead);
      this.velocity.lerp(_aim, 1 - Math.exp(-dt / VELOCITY_LAG));
    } else this.velocity.set(0, 0, 0);
    this.tracked = t;
    if (t) this.trackedPos.copy(t.pos);
  }

  /** 朝 yaw 發射時，彈道（含兩側空隙）能飛多遠才碰到牆或掩體。 */
  clearShot(yaw, slope, limit) {
    const { world } = this.raid;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    muzzleOf(this.pos, yaw, _muzzle);
    let clear = limit;
    for (const side of [0, -WARDEN_SUPPRESS.clearance, WARDEN_SUPPRESS.clearance]) {
      const x = _muzzle.x + dz * side, z = _muzzle.z - dx * side;
      clear = Math.min(clear, world.shotDist(x, _muzzle.y, z, dx, slope, dz, clear));
      clear = Math.min(clear, world.coverDist(x, z, dx, dz, clear, this.pos.x, this.pos.z));
    }
    return clear;
  }

  /** 目標消失處旁邊、射得進去的開口（例如門內），而不是擋住他的門框或牆角。 */
  findCorner() {
    const S = WARDEN_SUPPRESS, last = this.lastKnown;
    const base = this.yawTo(last), dist = Math.hypot(last.x - this.pos.x, last.z - this.pos.z);
    muzzleOf(this.pos, base, _muzzle);
    const slope = this.raid.slopeTo(_muzzle, last.x, last.y + 1, last.z);
    let best = -Infinity, bestYaw = base;
    for (let off = 0; off <= S.angle; off += CORNER_STEP) {
      for (const turn of off ? [off, -off] : [0]) {
        const score = this.clearShot(base + turn, slope, dist + S.beyond) - off * dist * S.shift;
        if (score > best) { best = score; bestYaw = base + turn; }
      }
    }
    return new THREE.Vector3(this.pos.x + Math.sin(bestYaw) * dist, last.y, this.pos.z + Math.cos(bestYaw) * dist);
  }

  /** 能量砲要打的位置：看得到就預判移動，看不到就打他消失的轉角外側。 */
  aimPoint(exposed) {
    if (!exposed) return _aim.copy(this.corner ??= this.findCorner());
    this.corner = null;
    const t = this.target;
    return _aim.copy(t.pos).addScaledVector(this.velocity, this.pos.distanceTo(t.pos) / WARDEN_SHOT.speed);
  }

  doCombat(dt) {
    const exposed = this.exposed, t = this.target;
    this.track(dt, exposed);
    if (this.sees && t && (exposed || !this.act)) this.lastKnown.copy(t.pos);
    if (this.act?.kind === 'charge') { this.charge(dt, exposed); return; }
    if (this.act?.kind === 'fire') { this.shoot(dt, exposed); return; }

    if (exposed && this.pos.distanceTo(t.pos) <= WARDEN_CHARGE.range) { this.startCharge(); return; }
    this.lostT = this.sees ? 0 : this.lostT + dt;
    if (this.sees) this.face(this.yawTo(this.lastKnown), dt, WARDEN_CHARGE.turn);
    const arrived = this.chase(dt, this.lastKnown, this.t.run);
    if (exposed) {
      // 走不過去但打得到
      if (arrived && this.pos.distanceTo(t.pos) <= WARDEN_SHOT.range) this.startCharge();
    } else if (!this.sees && (arrived || this.lostT > 8)) this.enterSearch(this.lastKnown, true);
  }

  startCharge() {
    this.path = [];
    this.act = { kind: 'charge', t: 0, humT: 0 };
  }

  charge(dt, exposed) {
    const a = this.act;
    this.face(this.yawTo(this.aimPoint(exposed)), dt, WARDEN_CHARGE.turn);
    if ((a.humT -= dt) <= 0) {
      a.humT += HUM_GAP;
      const k = a.t / WARDEN_CHARGE.time;
      this.raid.enemySound(this, 'charge', this.pos, (vol) => playTone(70 + 200 * k * k, HUM_GAP * 1.6, vol * (0.5 + 0.5 * k), 'sawtooth'));
    }
    a.t += dt;
    if (a.t >= WARDEN_CHARGE.time) {
      this.act = { kind: 'fire', shotT: 0, seenT: 0, hiddenT: 0, suppress: rand(...WARDEN_FIRE.suppress) };
    }
  }

  /** 往 yaw 方向走一步。會撞牆，或走過去就射不到 target 時不走，回傳 false。 */
  stepWhileFiring(dt, yaw, target) {
    const { world } = this.raid, step = WARDEN_FIRE.move * dt;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const x = this.pos.x + dx * STRAFE_LOOK, z = this.pos.z + dz * STRAFE_LOOK;
    if (!world.clearPath(this.pos, _step.set(x, this.pos.y, z), this.radius) || world.coverBetween(x, z, target.x, target.z)) return false;
    world.move(this.pos, dx * step, dz * step, this.radius);
    return true;
  }

  /** 看得到目標時邊射邊走位：左右橫移，離得遠就斜著靠近，走不過去就換邊。 */
  strafe(dt) {
    const F = WARDEN_FIRE, t = this.target.pos;
    if ((this.strafeT -= dt) <= 0) {
      this.strafeT = rand(...F.strafe);
      this.strafeDir = this.strafeDir ? -this.strafeDir : Math.random() < 0.5 ? -1 : 1;
    }
    const toTarget = this.yawTo(t), turn = this.pos.distanceTo(t) > F.keep ? Math.PI / 4 : Math.PI / 2;
    for (let tries = 0; tries < 2; tries++) {
      if (this.stepWhileFiring(dt, toTarget + this.strafeDir * turn, t)) return;
      this.strafeDir *= -1;
      this.strafeT = rand(...F.strafe);
    }
  }

  /** 壓制時邊射邊往目標消失的地方追，每一步都要維持射得到壓制點，直走不行就斜走或橫移。 */
  pressCorner(dt) {
    const point = this.corner ??= this.findCorner();
    if (this.pos.distanceTo(point) <= PRESS_STOP) return;
    const ahead = this.yawTo(point);
    if (!PRESS_TURNS.some((turn) => this.stepWhileFiring(dt, ahead + turn, point))) return;
    // 站的位置變了，射得進去的角度也跟著變
    if ((this.cornerT -= dt) <= 0) { this.cornerT = CORNER_GAP; this.corner = null; }
  }

  shoot(dt, exposed) {
    const a = this.act, F = WARDEN_FIRE;
    if (exposed) {
      if (a.hiddenT > 0) { a.hiddenT = 0; a.suppress = rand(...F.suppress); }
      a.seenT += dt;
    } else {
      a.seenT = 0;
      a.hiddenT += dt;
      if (a.hiddenT >= a.suppress) { this.act = null; return; }
    }
    const aim = this.aimPoint(exposed);
    const k = clamp(a.seenT / F.ramp, 0, 1);
    this.face(this.yawTo(aim), dt, F.turn[0] + (F.turn[1] - F.turn[0]) * k);
    if (exposed) this.strafe(dt); else this.pressCorner(dt);
    a.shotT -= dt;
    if (a.shotT > 0) return;
    a.shotT += 1 / F.rate;
    this.recoilAnim = 1;
    const muzzle = muzzleOf(this.pos, this.yaw);
    // 高度對準身體，水平方向只看他轉到哪裡
    const to = exposed ? this.raid.aimHeightFor(this).clone() : aim.clone().setY(aim.y + 1);
    this.raid.fireProjectile(this, false, muzzle, this.yaw, F.spread, {
      damage: WARDEN_SHOT.damage, kind: 'magic', speed: WARDEN_SHOT.speed, range: WARDEN_SHOT.range,
      type: 'energy', aim: to, fizzle: true, strict: true, sound: ['energy', playEnergyShot],
    });
  }

  /** 蓄力用符文的藍光提示，不套用全身閃白。 */
  attackWarn() { return 0; }

  poseBody(dt, pose, attackMotion, moving) {
    const aiming = !!this.act || this.watching;
    this.aimAnim += ((aiming ? 1 : 0) - this.aimAnim) * (1 - Math.exp(-10 * dt));
    this.recoilAnim *= Math.exp(-14 * dt);
    const running = moving && this.running && !this.act;
    // 把槍收到胸前比放下來架槍快一倍
    this.runAnim += ((running ? 1 : 0) - this.runAnim) * (1 - Math.exp((running ? -24 : -12) * dt));
    poseChibi(this.mesh, {
      time: this.raid.elapsed + this.animT0, moving: moving ? 1 : 0, running,
      aimK: this.aimAnim, recoil: this.recoilAnim * 0.6,
    });
    poseWardenRun(this.mesh, this.runAnim);
    const a = this.act;
    this.mesh.userData.setRuneGlow(!a ? 0 : a.kind === 'charge' ? a.t / WARDEN_CHARGE.time : 0.7 + 0.3 * this.recoilAnim);
  }

  die() {
    this.act = null;
    this.mesh.userData.setRuneGlow(0);
    super.die();
  }
}
