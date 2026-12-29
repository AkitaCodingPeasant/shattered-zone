import * as THREE from 'three';
import { playNoise, playShot, playTone } from '../core/audio.js';
import { clamp, rand } from '../core/util.js';
import {
  FOUNDER_AI, FOUNDER_BLAST, FOUNDER_CHARGE, FOUNDER_FIRE, FOUNDER_PROFILE, FOUNDER_SHOT, FOUNDER_STUN,
} from '../data/founder.js';
import { ClipBoss, flatDist, makeCircleWarning } from './clipBoss.js';
import { bombModel } from './founderModel.js';
import { dressFounder, FOUNDER_CLIPS, founderStance } from './founderMotion.js';
import { muzzleOf } from './models.js';

const VELOCITY_LAG = 0.12; // 估計目標速度的平滑時間
const TURN_GAP = 0.5;      // 走動時被擋住要換邊，至少隔多久才能再換，免得左右抖
const HISS_GAP = 0.12;     // 引信聲每隔多久響一次
const SMOKE = 0x57504a;
const _v = new THREE.Vector3();
const boom = (vol, pan) => { playShot(vol, 0.45, 1, pan); playTone(52, 0.5, vol * 0.5, 'sine'); playNoise({ vol: vol * 0.5, from: 1200, to: 90, dur: 0.6, type: 'lowpass' }); };
const cannonShot = (vol, pan) => { playShot(vol, 0.55, 0.6, pan); playTone(78, 0.2, vol * 0.4, 'sine'); };

/**
 * 鑄砲匠巴爾薩：
 *  看得到目標 → fire（邊走邊連續開砲壓制，一路對準到開火）
 *  目標躲到牆或樹後面 → charge（舉起炸彈，丟向目標躲藏的位置）；舉著時被打中 → stun（炸在自己手上，護甲歸零）
 */
export class Founder extends ClipBoss {
  constructor(raid, pos) {
    super(raid, 'founder', pos, 'regular', FOUNDER_PROFILE, FOUNDER_CLIPS);
    this.hideT = 0;          // 目標消失多久
    this.rallied = null;     // 已經叫附近同伴一起打的目標
    this.lobs = 0;           // 沒看到人的情況下連續丟了幾次炸彈
    this.open = false;       // 看得到目標，而且砲彈打得到
    this.velocity = new THREE.Vector3();
    this.tracked = { who: null, pos: new THREE.Vector3() };
    this.strafeT = 0;        // 這個方向走了多久，走滿 strafeFor 就隨機換方向
    this.strafeFor = 0;
    this.strafeDir = 1;
    this.strafeVeer = 0;     // 偏離正常方向的角度
    this.flying = [];
    this.warnings = { blast: makeCircleWarning(0xff4a1c, 0.12) };
    this.warnings.blast.scale.setScalar(FOUNDER_BLAST.radius);
    raid.scene.add(this.warnings.blast);
  }

  stance(state, gait) { return founderStance(state, gait); }

  // ---------- 判斷 ----------
  track(dt) {
    const t = this.sees ? this.target : null, { velocity, tracked } = this;
    if (t && t === tracked.who && dt > 0) velocity.lerp(_v.subVectors(t.pos, tracked.pos).divideScalar(dt).setY(0).clampLength(0, FOUNDER_SHOT.maxLead), 1 - Math.exp(-dt / VELOCITY_LAG));
    else velocity.set(0, 0, 0);
    tracked.who = t;
    if (t) tracked.pos.copy(t.pos);
  }

  doCombat(dt) {
    // 正規軍平常只戒備玩家，巴爾薩一開打，附近的人就跟著打
    if (this.sees && this.target !== this.rallied) { this.rallied = this.target; this.raid.provoke(this, this.target); }
    this.track(dt);
    this.open = this.hasShot(this.target);
    if (this.open) this.hideT = this.lobs = 0;
    else this.hideT += dt;
    super.doCombat(dt);
  }

  /** 樹擋子彈但不擋視線，躲在樹後面也算躲起來；矮掩體會被轟穿，不算。 */
  hasShot(t, pos = this.pos) {
    if (!t?.alive || !this.sees) return false;
    const d = flatDist(pos, t.pos);
    if (d < 0.5) return true;
    return this.raid.world.shotDist(pos.x, pos.y + 1, pos.z, (t.pos.x - pos.x) / d, (t.pos.y - pos.y) / d, (t.pos.z - pos.z) / d, d) >= d;
  }

  think(dt) {
    const { target } = this;
    if (!this.open) {
      // 丟得到就站在原地等著丟，不去牆角繞圈；連丟幾次都沒把人逼出來才走過去找
      if (target?.alive && this.lobs < FOUNDER_AI.lob && flatDist(this.pos, target.pos) <= FOUNDER_CHARGE.range) {
        this.lostT = 0;
        this.path = [];
        this.face(this.yawTo(this.lastKnown), dt, FOUNDER_AI.turn);
        if (this.hideT >= FOUNDER_CHARGE.hide) this.startCharge();
        return;
      }
      this.pursue(dt, this.t.run, FOUNDER_AI.giveUp);
      return;
    }
    this.lostT = 0;
    const d = flatDist(this.pos, target.pos), yaw = this.yawTo(target.pos);
    this.face(yaw, dt, FOUNDER_AI.turn);
    if (d > FOUNDER_AI.range) { this.chase(dt, target.pos, this.t.run); return; }
    if (this.gapT <= 0) { this.play('fire', { shots: 0, steps: true }); return; }
    this.path = [];
    this.roam(dt, this.t.speed);
  }

  /** 看著目標隨意走動：以橫移為主，遠了順便逼近、近了順便後退。走不通或會走到打不到人的地方就換邊。 */
  roam(dt, speed) {
    const { target, pos } = this, d = flatDist(pos, target.pos);
    this.strafeT += dt;
    if (this.strafeT >= this.strafeFor) this.newStrafe(Math.random() < 0.5 ? 1 : -1);
    const turn = (d > FOUNDER_AI.keep ? 1 : d < FOUNDER_AI.close ? 2.3 : Math.PI / 2) + this.strafeVeer;
    const yaw = this.yawTo(target.pos) + this.strafeDir * turn;
    const ahead = _v.set(pos.x + Math.sin(yaw) * 0.7, pos.y, pos.z + Math.cos(yaw) * 0.7);
    if (!this.hasShot(target, ahead) || !this.walk(dt, yaw, speed)) {
      if (this.strafeT > TURN_GAP) this.newStrafe(-this.strafeDir);
    }
  }

  newStrafe(dir) {
    this.strafeDir = dir;
    this.strafeVeer = rand(-FOUNDER_AI.veer, FOUNDER_AI.veer);
    this.strafeFor = rand(...FOUNDER_AI.strafe);
    this.strafeT = 0;
  }

  advance(dt, a) {
    switch (a.kind) {
      case 'fire': this.advanceFire(dt, a); break;
      case 'charge': this.advanceCharge(dt, a); break;
      case 'stun': if (a.t >= FOUNDER_STUN.time) { this.hideT = 0; this.idle(0); } break;
    }
  }

  rest() {
    this.idle(FOUNDER_AI.gap);
  }

  // ---------- 壓制 ----------
  advanceFire(dt, a) {
    const F = FOUNDER_FIRE, next = F.raise + a.shots * F.every;
    if (this.hideT > F.blind) { this.idle(0); return; }
    if (this.open) this.roam(dt, F.walk);
    if (a.shots >= F.shots) {
      if (a.t >= next - F.every + F.end) this.rest();
      return;
    }
    a.warn = a.t >= next - F.warn;
    // 一路對準到開火那一刻，只補砲彈飛行時間內的位移
    a.spot = this.sees && this.target?.alive ? this.raid.aimHeightFor(this).clone() : this.lastKnown.clone().setY(this.lastKnown.y + 1);
    a.spot.addScaledVector(this.velocity, flatDist(this.pos, a.spot) / FOUNDER_SHOT.speed);
    this.face(this.yawTo(a.spot), dt, F.turn);
    if (a.t < next) return;
    a.shots++;
    const muzzle = muzzleOf(this.pos, this.yaw);
    this.raid.fireProjectile(this, false, muzzle, this.yaw, FOUNDER_SHOT.spread, { ...FOUNDER_SHOT, type: 'cannonball', aim: a.spot, smash: true, fizzle: true, sound: ['gun', cannonShot] });
    this.raid.effects.muzzle(muzzle, false);
    this.raid.effects.smoke(muzzle, this.yaw);
    a.spot = null;
  }

  // ---------- 炸彈 ----------
  startCharge() {
    this.lobs++;
    this.play('charge', { time: FOUNDER_CHARGE.time, spot: this.target.pos.clone(), hissT: 0 });
  }

  /** 舉著炸彈，這時被打中就會炸在手上。 */
  get armed() {
    const a = this.act;
    return !!a?.spot && !!a.time && a.t >= FOUNDER_CHARGE.arm && !a.thrown;
  }

  advanceCharge(dt, a) {
    this.face(this.yawTo(a.spot), dt, FOUNDER_AI.turn);
    if (!a.thrown) {
      if (a.t >= FOUNDER_CHARGE.arm && (a.hissT -= dt) <= 0) {
        a.hissT += HISS_GAP;
        const k = a.t / a.time;
        this.raid.enemySound(this, 'charge', this.pos, (vol) => {
          playNoise({ vol: vol * (0.25 + 0.4 * k), from: 3500 + 2500 * k, to: 3000, dur: HISS_GAP * 1.4, type: 'highpass' });
          playTone(150 + 420 * k * k, HISS_GAP * 1.5, vol * 0.45 * k, 'sawtooth');
        });
      }
      if (a.t >= a.time) {
        a.thrown = true;
        this.throwBomb(a.spot);
      }
    }
    if (a.t >= a.time + FOUNDER_CHARGE.end) { this.hideT = 0; this.idle(0); }
  }

  throwBomb(to) {
    const mesh = bombModel(), { pos, yaw, raid } = this;
    raid.scene.add(mesh);
    this.flying.push({ mesh, from: new THREE.Vector3(pos.x + Math.sin(yaw) * 0.6, pos.y + 1.7, pos.z + Math.cos(yaw) * 0.6), to: to.clone(), t: 0 });
    raid.enemySound(this, 'swing');
  }

  updateFlying(dt) {
    this.flying = this.flying.filter((f) => {
      f.t += dt;
      const k = f.t / FOUNDER_CHARGE.flight;
      if (k < 1) {
        f.mesh.position.lerpVectors(f.from, f.to, k);
        f.mesh.position.y += FOUNDER_CHARGE.arc * 4 * k * (1 - k);
        f.mesh.rotation.x += dt * 9;
        return true;
      }
      f.mesh.removeFromParent();
      this.raid.disposeModel(f.mesh);
      this.explode(f.to, FOUNDER_BLAST.radius);
      this.raid.groundImpact(this, f.to, { ...FOUNDER_BLAST, kind: 'ranged' });
      return false;
    });
  }

  explode(at, radius) {
    const { effects } = this.raid, low = new THREE.Vector3(at.x, at.y + 0.5, at.z);
    effects.impact(low, 0xffb040);
    effects.muzzle(low, false);
    for (let i = 0; i < 9; i++) {
      const angle = i * 2.4, r = Math.sqrt(i / 9) * radius * 0.75, spot = new THREE.Vector3(at.x + Math.sin(angle) * r, at.y + 0.4, at.z + Math.cos(angle) * r);
      effects.smoke(spot, angle, i % 3 ? SMOKE : 0xe08a3c);
      if (i % 2) effects.dust(spot);
    }
    this.raid.enemySound(this, 'gun', at, boom);
  }

  damage(amount, attacker, opts = {}) {
    const { armed } = this;
    super.damage(amount, attacker, opts);
    if (this.dead || !armed || opts.dot || !(amount > 0)) return;
    this.play('stun', { exposed: true });
    this.explode(new THREE.Vector3(this.pos.x, this.pos.y + 1.6, this.pos.z), 1.2);
    this.raid.ui.message('炸彈在巴爾薩手上爆炸了！', '#ffb45a');
  }

  // ---------- 畫面 ----------
  updateExtras(dt, a) {
    this.updateFlying(dt);
    const { blast } = this.warnings, spot = a?.time ? a.spot : null, flying = this.flying[0];
    blast.visible = !!flying || (!!spot && !a.thrown);
    if (blast.visible) {
      const at = flying?.to ?? spot, k = flying ? 1 : clamp(a.t / a.time, 0, 1);
      blast.position.set(at.x, at.y + 0.07, at.z);
      blast.children[0].material.opacity = 0.1 + 0.25 * k;
      blast.children[1].material.opacity = 0.55 + 0.4 * k * Math.abs(Math.sin(this.raid.elapsed * (6 + 14 * k)));
    }
    if (a?.kind === 'fire' && a.spot) this.showAimLine(muzzleOf(this.pos, this.yaw), this.yaw, a.spot, FOUNDER_SHOT.range, a.warn);
  }

  poseBody(dt, pose, attackMotion, moving) {
    super.poseBody(dt, pose, attackMotion, moving);
    dressFounder(this.mesh, this.act?.kind, this.act?.t, this.raid.elapsed);
  }

  die() {
    super.die();
    dressFounder(this.mesh);
  }
}
