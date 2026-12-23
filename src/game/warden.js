import * as THREE from 'three';
import { playNoise, playTone } from '../core/audio.js';
import { clamp, rand } from '../core/util.js';
import { WARDEN_CHARGE, WARDEN_FIRE, WARDEN_PROFILE, WARDEN_SHOT } from '../data/warden.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { Enemy } from './enemy.js';
import { muzzleOf } from './models.js';

const HUM_GAP = 0.1;      // 蓄力音效每隔多久升高一次
const VELOCITY_LAG = 0.1; // 估計目標速度的平滑時間

const _aim = new THREE.Vector3();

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
    this.tracked = null;                   // 上一格看到的目標與位置，用來估計速度
    this.trackedPos = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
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

  /** 能量砲要打的位置：看得到就預判移動，看不到就打最後看到的位置。 */
  aimPoint(exposed) {
    if (!exposed) return _aim.copy(this.lastKnown);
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
    if (exposed && this.pos.distanceTo(this.target.pos) > F.keep) {
      const step = F.advance * dt;
      this.raid.world.move(this.pos, Math.sin(this.yaw) * step, Math.cos(this.yaw) * step, this.radius);
    }
    a.shotT -= dt;
    if (a.shotT > 0) return;
    a.shotT += 1 / F.rate;
    this.recoilAnim = 1;
    const muzzle = muzzleOf(this.pos, this.yaw);
    // 高度對準身體，水平方向只看他轉到哪裡
    const to = exposed ? this.raid.aimHeightFor(this).clone() : aim.clone().setY(aim.y + 1);
    this.raid.fireProjectile(this, false, muzzle, this.yaw, F.spread, {
      damage: WARDEN_SHOT.damage, kind: 'magic', speed: WARDEN_SHOT.speed, range: WARDEN_SHOT.range,
      type: 'energy', aim: to, fizzle: true, sound: ['energy', playEnergyShot],
    });
  }

  /** 蓄力用符文的藍光提示，不套用全身閃白。 */
  attackWarn() { return 0; }

  poseBody(dt, pose, attackMotion, moving) {
    const aiming = !!this.act || this.watching;
    this.aimAnim += ((aiming ? 1 : 0) - this.aimAnim) * (1 - Math.exp(-10 * dt));
    this.recoilAnim *= Math.exp(-14 * dt);
    poseChibi(this.mesh, {
      time: this.raid.elapsed + this.animT0, moving: moving ? 1 : 0, running: moving && this.running && !this.act,
      aimK: this.aimAnim, recoil: this.recoilAnim * 0.6,
    });
    const a = this.act;
    this.mesh.userData.setRuneGlow(!a ? 0 : a.kind === 'charge' ? a.t / WARDEN_CHARGE.time : 0.7 + 0.3 * this.recoilAnim);
  }

  die() {
    this.act = null;
    this.mesh.userData.setRuneGlow(0);
    super.die();
  }
}
