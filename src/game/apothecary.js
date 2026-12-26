import * as THREE from 'three';
import { playNoise, playTone } from '../core/audio.js';
import { clamp, rand } from '../core/util.js';
import {
  APOTHECARY_AI, APOTHECARY_BREAK, APOTHECARY_ESCAPE, APOTHECARY_FLASK, APOTHECARY_FOG, APOTHECARY_NEEDLE, APOTHECARY_PROFILE,
} from '../data/apothecary.js';
import { flask } from './apothecaryModel.js';
import { APOTHECARY_CLIPS, apothecaryStance, holdsFlask } from './apothecaryMotion.js';
import { ClipBoss, flatDist, makeCircleWarning } from './clipBoss.js';
import { muzzleOf } from './models.js';
import { PoisonFog } from './poisonFog.js';

const AWAY = [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]; // 後退時依序嘗試的方向，0 是正後方
const VEIL_PUFFS = 7;
function makeVeil() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xa6dc4c, transparent: true, opacity: 0, depthWrite: false });
  const group = new THREE.Group(), geo = new THREE.IcosahedronGeometry(1, 1);
  for (let i = 0; i < VEIL_PUFFS; i++) {
    const puff = new THREE.Mesh(geo, mat);
    puff.scale.set(0.3, 0.16, 0.3).multiplyScalar(0.8 + (i * 0.37 % 1) * 0.6);
    puff.renderOrder = 6;
    group.add(puff);
  }
  group.userData.mat = mat;
  return group;
}
const VELOCITY_LAG = 0.12;                         // 估計目標速度的平滑時間
const glass = (vol) => { playNoise({ vol, from: 5200, to: 1500, dur: 0.16, type: 'highpass' }); playTone(2100, 0.07, vol * 0.4, 'triangle'); };
const puff = (vol) => { playNoise({ vol, from: 2600, to: 700, dur: 0.12, type: 'bandpass' }); };

/**
 * 藥劑師賀朗特。沒有動作時保持距離走位、找下一招：
 *  flask（舉瓶後丟出，越過掩體；舉著時被打中 → stun）、needle（枴杖毒針）、escape（被貼近時砸瓶後跳）
 * 身邊繞著毒霧（veil），只有舉瓶與暈眩時遠程才打得進去。
 */
export class Apothecary extends ClipBoss {
  constructor(raid, pos) {
    super(raid, 'apothecary', pos, 'witch', APOTHECARY_PROFILE, APOTHECARY_CLIPS);
    this.fog = new PoisonFog(raid, this);
    this.flying = [];       // 飛行中的瓶子
    this.veil = makeVeil();
    this.veilK = 0;
    raid.scene.add(this.veil);
    this.hiddenT = 0;
    this.flaskAt = 0;       // 以下都是可以再次使用的時間
    this.needleAt = 0;
    this.escapeAt = 0;
    this.velocity = new THREE.Vector3();
    this.tracked = { who: null, pos: new THREE.Vector3() };
  }

  stance(state, gait) { return apothecaryStance(state, gait); }

  /** 毒霧散開，遠程打得進去：手上舉著瓶子，或瓶子剛碎在手上。 */
  get open() {
    const a = this.act;
    return a?.kind === 'stun' || (a?.kind === 'flask' && a.t >= APOTHECARY_FLASK.grab && !a.thrown);
  }
  interceptRanged(shooter) {
    if (this.state !== 'combat' || this.open) return null;
    this.onAttacked(shooter, true);
    this.veilK = 1.8;
    this.hintOnce(shooter, '護身毒霧腐蝕了彈藥！等賀朗特舉起藥瓶再打');
    return 'block';
  }

  track(dt) {
    const t = this.sees ? this.target : null, { velocity, tracked } = this;
    if (t && t === tracked.who && dt > 0) velocity.lerp(new THREE.Vector3().subVectors(t.pos, tracked.pos).divideScalar(dt).setY(0).clampLength(0, 9), 1 - Math.exp(-dt / VELOCITY_LAG));
    else velocity.set(0, 0, 0);
    tracked.who = t;
    if (t) tracked.pos.copy(t.pos);
  }

  doCombat(dt) {
    this.track(dt);
    super.doCombat(dt);
  }

  think(dt) {
    if (!this.opened) { this.opened = true; this.flaskAt = this.raid.elapsed + APOTHECARY_AI.opening; }
    const { target, raid: { elapsed: now } } = this, ready = this.gapT <= 0 && now >= this.flaskAt && flatDist(this.pos, this.lastKnown) <= APOTHECARY_FLASK.range;
    if (!this.sees || !target) {
      this.hiddenT += dt;
      if (ready && this.hiddenT <= APOTHECARY_AI.lob) this.play('flask');
      else this.pursue(dt, this.t.run, APOTHECARY_AI.giveUp);
      return;
    }
    this.hiddenT = this.lostT = 0;
    const d = flatDist(this.pos, target.pos);
    this.face(this.yawTo(target.pos), dt, APOTHECARY_AI.turn);
    if (d <= APOTHECARY_ESCAPE.near && now >= this.escapeAt) { this.startEscape(); return; }
    if (ready) { this.play('flask'); return; }
    if (this.gapT <= 0 && now >= this.needleAt && this.exposed) { this.play('needle'); return; }
    this.keepDistance(dt, d);
  }

  keepDistance(dt, d) {
    const [near, far] = APOTHECARY_AI.keep, { target } = this;
    if (d > far) { this.chase(dt, target.pos, this.t.speed); return; }
    this.path = [];
    const away = this.yawTo(target.pos) + Math.PI;
    if (d < near && AWAY.some((turn) => this.walk(dt, away + turn, this.t.speed))) return;
    if ((this.strafeT -= dt) <= 0) {
      this.strafeT = rand(...APOTHECARY_AI.strafe);
      this.strafeDir = this.strafeDir ? -this.strafeDir : 1;
    }
    if (!this.walk(dt, away + this.strafeDir * Math.PI / 2, this.t.speed * 0.7)) this.strafeT = 0;
  }

  advance(dt, a) {
    switch (a.kind) {
      case 'flask': this.advanceFlask(dt, a); break;
      case 'needle': this.advanceNeedle(dt, a); break;
      case 'escape': this.advanceEscape(dt, a); break;
      case 'stun': if (a.t >= APOTHECARY_BREAK.stun) this.idle(APOTHECARY_AI.gap); break;
    }
  }

  // ---------- 藥瓶 ----------
  advanceFlask(dt, a) {
    const F = APOTHECARY_FLASK;
    if (a.t < F.raise) this.face(this.yawTo(this.lastKnown), dt, APOTHECARY_AI.turn);
    if (!a.raised && a.t >= F.grab) {
      a.raised = true;
      this.raid.enemySound(this, 'parry', this.pos, (vol) => playTone(1250, 0.1, vol * 0.6, 'triangle'));
    }
    if (!a.thrown && a.t >= F.raise) {
      a.thrown = true;
      this.flaskAt = this.raid.elapsed + F.cooldown;
      this.throwFlasks();
    }
    if (a.t >= F.end) this.idle(APOTHECARY_AI.gap);
  }

  /** 第一瓶丟向目標（看得到就預判移動），其餘封住他後退的路。 */
  throwFlasks() {
    const F = APOTHECARY_FLASK, count = this.hp < this.maxHp / 2 ? F.hurt : F.count, aim = this.lastKnown.clone();
    if (this.sees) aim.addScaledVector(this.velocity, F.lead);
    this.throwFlask(aim);
    // 正在移動就封他的去路，站著就封背後
    const { x, z } = this.velocity, back = Math.hypot(x, z) > 1.5 ? Math.atan2(x, z) : this.yawTo(this.lastKnown);
    for (let i = 1; i < count; i++) {
      const yaw = back + (count > 2 ? (i % 2 ? 1 : -1) * F.fan : 0);
      this.throwFlask(new THREE.Vector3(aim.x + Math.sin(yaw) * F.behind, aim.y, aim.z + Math.cos(yaw) * F.behind));
    }
    this.raid.enemySound(this, 'swing');
  }

  /** 掩體擋不住，牆擋得住。 */
  throwFlask(aim) {
    const { raid, pos } = this, F = APOTHECARY_FLASK;
    const yaw = this.yawTo(aim), dx = Math.sin(yaw), dz = Math.cos(yaw), wall = raid.world.rayDist(pos.x, pos.z, dx, dz, F.range + F.behind, pos.y);
    const d = Math.min(flatDist(pos, aim), Math.max(0.5, wall - 0.4)), to = new THREE.Vector3(pos.x + dx * d, 0, pos.z + dz * d);
    to.y = raid.world.walkHeightAt(to.x, to.z, this.lastKnown.y);
    const mesh = flask(), ring = makeCircleWarning(0xb6e04a, 0.1);
    mesh.scale.setScalar(1.5);
    ring.position.set(to.x, to.y + 0.07, to.z);
    ring.scale.setScalar(APOTHECARY_FOG.radius);
    ring.visible = true;
    raid.scene.add(mesh, ring);
    this.flying.push({ mesh, ring, from: new THREE.Vector3(pos.x + dx * 0.5, pos.y + 1.7, pos.z + dz * 0.5), to, t: 0 });
  }

  updateFlying(dt) {
    const F = APOTHECARY_FLASK;
    this.flying = this.flying.filter((f) => {
      f.t += dt;
      const k = f.t / F.flight;
      if (k < 1) {
        f.mesh.position.lerpVectors(f.from, f.to, k);
        f.mesh.position.y += F.arc * 4 * k * (1 - k);
        f.mesh.rotation.x += dt * 13;
        return true;
      }
      for (const o of [f.mesh, f.ring]) { o.removeFromParent(); this.raid.disposeModel(o); }
      this.burst(f.to, APOTHECARY_FOG);
      return false;
    });
  }

  burst(at, size) {
    if (!this.dead) this.fog.add(at, size); // 他倒下後才落地的瓶子不留毒霧
    this.raid.effects.impact(new THREE.Vector3(at.x, at.y + 0.3, at.z), 0xc6ea70);
    this.raid.enemySound(this, 'gun', at, (vol) => glass(vol * 0.6));
  }

  /** 舉著瓶子時被打中：瓶子碎在手上。 */
  damage(amount, attacker, opts = {}) {
    super.damage(amount, attacker, opts);
    const a = this.act;
    if (this.dead || opts.dot || !(amount > 0) || a?.kind !== 'flask' || a.thrown || a.t < APOTHECARY_FLASK.grab) return;
    this.flaskAt = this.raid.elapsed + APOTHECARY_BREAK.noFlask;
    this.play('stun', { exposed: true });
    this.burst(this.pos, APOTHECARY_BREAK);
    this.raid.ui.message('藥瓶碎在賀朗特手上！', '#c6ea70');
  }

  // ---------- 枴杖 ----------
  advanceNeedle(dt, a) {
    const N = APOTHECARY_NEEDLE, fired = a.fired ?? 0, next = N.aim + fired * N.interval;
    if (fired < N.shots) {
      a.locked = !!a.spot && a.t >= next - N.lock;
      if (!a.locked) {
        a.spot = this.sees && this.target?.alive ? this.raid.aimHeightFor(this).clone() : this.lastKnown.clone().setY(this.lastKnown.y + 1);
        if (fired && this.sees) a.spot.addScaledVector(this.velocity, N.lock + flatDist(this.pos, a.spot) / N.shot.speed);
        this.face(this.yawTo(a.spot), dt, N.turn);
      }
      if (a.t >= next) {
        a.fired = fired + 1;
        this.needleAt = this.raid.elapsed + N.cooldown;
        this.raid.fireProjectile(this, false, muzzleOf(this.pos, this.yaw), this.yaw, N.shot.spread, { ...N.shot, type: 'needle', aim: a.spot, status: N.status, sound: ['projectile', puff] });
        a.spot = null;
      }
    } else if (a.t >= next - N.interval + N.end) this.idle(APOTHECARY_AI.gap);
  }

  // ---------- 脫身 ----------
  startEscape() {
    this.escapeAt = this.raid.elapsed + APOTHECARY_ESCAPE.cooldown;
    this.play('escape');
  }

  /** 後跳的落點：往遠離目標的方向，走不通就偏一點，再不行就跳近一點。 */
  hopSpot() {
    const { world } = this.raid, away = this.yawTo(this.lastKnown) + Math.PI, { x, y, z } = this.pos;
    for (const dist of [APOTHECARY_ESCAPE.dist, APOTHECARY_ESCAPE.dist * 0.55]) {
      for (const turn of AWAY) {
        const to = new THREE.Vector3(x + Math.sin(away + turn) * dist, y, z + Math.cos(away + turn) * dist);
        to.y = world.walkHeightAt(to.x, to.z, y);
        if (this.straightTo(to)) return to;
      }
    }
    return this.pos.clone();
  }

  advanceEscape(dt, a) {
    const E = APOTHECARY_ESCAPE, [start, land] = E.hop;
    this.face(this.yawTo(this.lastKnown), dt, APOTHECARY_AI.turn);
    if (!a.smashed && a.t >= E.smash) {
      a.smashed = true;
      this.burst(this.pos, E);
    }
    if (a.t >= start) {
      a.from ??= this.pos.clone();
      a.to ??= this.hopSpot();
      const k = clamp((a.t - start) / (land - start), 0, 1);
      if (!a.landed) {
        this.raid.world.move(this.pos, a.from.x + (a.to.x - a.from.x) * k - this.pos.x, a.from.z + (a.to.z - a.from.z) * k - this.pos.z, this.radius);
        this.jumpY = this.pos.y + E.height * 4 * k * (1 - k);
      }
      if (k >= 1 && !a.landed) {
        a.landed = true;
        this.jumpY = null;
        this.raid.effects.dust(this.pos);
      }
    }
    if (a.t >= E.end) this.idle(0.1);
  }

  // ---------- 畫面 ----------
  updateExtras(dt, a) {
    this.updateFlying(dt);
    this.fog.update(dt);
    this.mesh.userData.flask.visible = !!a && holdsFlask(a.kind, a.t);
    if (a?.kind === 'needle' && a.spot) this.showAimLine(muzzleOf(this.pos, this.yaw), this.yaw, a.spot, APOTHECARY_NEEDLE.shot.range, a.locked);
    this.updateVeil(dt);
  }

  updateVeil(dt) {
    const { veil } = this, on = !this.dead && this.state === 'combat' && !this.open ? 1 : 0;
    this.veilK += (on - this.veilK) * (1 - Math.exp(-(on ? 5 : 16) * dt));
    veil.visible = this.mesh.visible && this.veilK > 0.03;
    if (!veil.visible) return;
    veil.position.copy(this.mesh.position);
    veil.userData.mat.opacity = Math.min(0.75, 0.4 * this.veilK);
    veil.children.forEach((puff, i) => {
      const angle = i * Math.PI * 2 / VEIL_PUFFS + this.raid.elapsed * 2.4;
      puff.position.set(Math.sin(angle) * 0.85, 0.75 + 0.45 * Math.sin(i * 2.1 + this.raid.elapsed * 1.7), Math.cos(angle) * 0.85);
    });
  }

  die() {
    super.die();
    this.fog.scatter();
  }
}
