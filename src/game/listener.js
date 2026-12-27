import * as THREE from 'three';
import { playNoise, playTone } from '../core/audio.js';
import { rand } from '../core/util.js';
import {
  LISTENER_AI, LISTENER_BELLS, LISTENER_DODGE, LISTENER_HEARING, LISTENER_POUNCE, LISTENER_PROFILE, LISTENER_SONAR, LISTENER_SWEEP, LISTENER_THROW, LISTENER_TRACK,
} from '../data/listener.js';
import { ClipBoss, flatDist, makeCircleWarning } from './clipBoss.js';
import { bell } from './listenerModel.js';
import { holdsSpear, LISTENER_CLIPS, listenerStance } from './listenerMotion.js';
import { muzzleOf } from './models.js';
import { makeWarning } from './ronin.js';
import { advanceQuakeLeap, startQuakeLeap } from './runes.js';

const chime = (vol) => { playTone(1320, 0.7, vol * 0.6, 'sine'); playTone(1985, 0.5, vol * 0.4, 'sine'); playTone(2790, 0.3, vol * 0.25, 'triangle'); };
const whoosh = (vol) => playNoise({ vol, from: 900, to: 300, dur: 0.2, type: 'bandpass' });
const thud = (vol) => { playTone(82, 0.5, vol, 'sine'); playTone(330, 0.7, vol * 0.3, 'sine'); };
const NEAR_BELL = 2.2; // 兩個鈴之間至少隔多遠

/**
 * 聽風者索爾坎。看不見（sees 永遠是 false），只知道 mark：最後聽到聲音的位置，畫在地上給玩家看。
 * 沒有動作時走向 mark、找下一招：
 *  剛聽到聲音 → pounce（撲擊）、throw／volley（投矛）；身邊有人 → sweep（橫掃）
 *  安靜的時候 → bells（撒鈴）、sonar（頓矛聽音，連續幾次沒找到人就放棄）
 *  鈴在身邊響 → stun（耳鳴）
 * 從紅圈附近射來的遠程攻擊會被他聽見並閃開（interceptRanged），要先悄悄換位置。
 */
export class Listener extends ClipBoss {
  constructor(raid, pos) {
    super(raid, 'listener', pos, 'raider', LISTENER_PROFILE, LISTENER_CLIPS);
    this.mark = pos.clone();
    this.heardAt = -Infinity;
    this.known = null;     // 這一次聲音之前，他以為對手在哪（同一瞬間的槍聲不算事先知道）
    this.drift = new THREE.Vector3(); // 從連續的聲音推算出的移動速度
    this.pulses = 0;       // 上次出招後聽到幾次聲音
    this.maskUntil = 0;    // 鈴聲蓋過其他聲音到什麼時候
    this.pollT = 0;
    this.close = null;     // 近到聽得見呼吸的人
    this.dodging = new Set();
    this.misses = 0;       // 頓矛聽音連續幾次沒找到人
    this.sonarAt = 0;
    this.bells = [];
    this.bellsAt = 0;      // 以下都是可以再次使用的時間
    this.throwAt = 0;
    this.pounceAt = 0;
    this.sweepAt = 0;
    this.hearing = 0;
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 72).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd58a, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
    wave.visible = false;
    wave.userData.harmless = true; // 只用來偵測，會閃紅色範圍的敵人不用躲
    this.warnings = { mark: makeCircleWarning(0xff3a28, 0.1), pounce: makeCircleWarning(), sweep: makeWarning(LISTENER_SWEEP), wave };
    raid.scene.add(...Object.values(this.warnings));
  }

  stance(state, gait) { return listenerStance({ ...state, hearing: this.hearing }, gait); }
  get airborne() { return !!this.act?.leap; }

  // ---------- 聽覺 ----------
  scan() {
    if (this.target && !this.target.alive) this.target = null;
    this.sees = false;
    this.threat = this.watch = null;
  }

  /** 聽到 pos 有聲音：紅圈移過去，開始交戰。who 是發出聲音的人，不知道就省略。 */
  heard(pos, who = null) {
    const now = this.raid.elapsed;
    if (this.dead || now < this.maskUntil || this.act?.kind === 'stun') return;
    const since = now - this.heardAt;
    if (since > 0.02) {
      this.known = this.state === 'combat' ? this.mark.clone() : null;
      if (since <= LISTENER_TRACK.window) this.drift.subVectors(pos, this.mark).setY(0).divideScalar(Math.max(since, 0.2)).clampLength(0, LISTENER_TRACK.max);
      else this.drift.set(0, 0, 0);
    }
    this.mark.copy(pos);
    this.lastKnown.copy(pos);
    this.heardAt = now;
    this.pulses++;
    this.misses = 0;
    if (who) this.target = who;
    this.path = [];
    if (this.state !== 'combat') { this.gapT = this.t.reaction; this.enterCombat(); }
  }

  /** 只聽得出大概方向：離得越遠越不準。 */
  guess(from) {
    const off = Math.min(LISTENER_HEARING.hurtMax, flatDist(this.pos, from) * LISTENER_HEARING.hurt), a = rand(-Math.PI, Math.PI);
    return new THREE.Vector3(from.x + Math.sin(a) * off, from.y, from.z + Math.cos(a) * off);
  }

  /** 他以為對手在的位置，連續出聲時往前推 time 秒。 */
  ahead(time) { return this.raid.elapsed - this.heardAt <= LISTENER_TRACK.window ? this.mark.clone().addScaledVector(this.drift, time) : this.mark.clone(); }

  interceptRanged(shooter) {
    const a = this.act;
    if (this.state !== 'combat' || a?.kind === 'stun' || a?.landed) return null;
    // 槍聲比子彈先處理，known 才是開槍前的紅圈；弩箭飛行中他也還沒更新
    const before = this.raid.elapsed - this.heardAt <= 0.02 ? this.known : this.mark;
    if (!before || flatDist(before, shooter.pos) > LISTENER_DODGE.known) return null;
    if (this.hostileTo(shooter)) this.heard(shooter.pos, shooter);
    return this.dodgeShot(shooter, LISTENER_DODGE, '索爾坎聽見你在哪了！悄悄換個位置再開槍');
  }

  hear(pos) { this.heard(pos); }
  hearReload(who) { if (this.hostileTo(who) && flatDist(this.pos, who.pos) <= LISTENER_HEARING.reload) this.heard(who.pos, who); }
  reactToShot(from) { this.heard(this.guess(from)); }
  onAttacked(attacker, blocked, dot) {
    super.onAttacked(attacker, blocked, dot);
    // 流血之類的持續傷害不會洩漏位置
    if (!dot && attacker?.alive && this.hostileTo(attacker)) this.heard(this.guess(attacker.pos), attacker);
  }

  /** 每幀聽附近的人：翻滾立刻聽到，奔跑每隔 poll 秒更新一次位置。 */
  listen(dt) {
    const H = LISTENER_HEARING, { raid } = this, poll = (this.pollT -= dt) <= 0;
    if (poll) this.pollT = H.poll;
    let near = H.breath;
    this.close = null;
    for (const o of raid.actors) {
      if (o === this || !o.alive || !this.hostileTo(o)) continue;
      const d = flatDist(this.pos, o.pos), moving = !!(o.skill?.moving || o.runes?.airborne || o.runes?.charge);
      if (moving && !this.dodging.has(o) && d <= H.dodge) this.heard(o.pos, o);
      if (moving) this.dodging.add(o); else this.dodging.delete(o);
      if (poll && d <= H.run && (o === raid.player ? o.sprinting : o.running)) this.heard(o.pos, o);
      if (d <= near && this.straightTo(o.pos, 0.1)) { near = d; this.close = o; }
    }
    if (this.close && this.state !== 'combat') this.heard(this.close.pos, this.close);
  }

  update(dt) {
    if (!this.dead) this.listen(dt);
    super.update(dt);
  }

  // ---------- 判斷 ----------
  think(dt) {
    const { raid: { elapsed: now, world }, mark, pos } = this, quiet = now - this.heardAt, d = flatDist(pos, mark);
    const fresh = this.pulses > 0 && quiet <= LISTENER_AI.fresh;
    if (!fresh) this.pulses = 0;
    if (this.close && now >= this.sweepAt) { this.startSweep(); return; }
    if (this.gapT <= 0) {
      if (fresh) {
        if (d <= LISTENER_POUNCE.range && now >= this.pounceAt && !world.bigGap(pos.y, mark.y)) { this.pulses = 0; this.play('pounce'); return; }
        if (d <= LISTENER_THROW.range && now >= this.throwAt && this.lineTo(mark)) {
          const loud = this.pulses >= LISTENER_AI.loud;
          this.pulses = 0;
          this.play(loud ? 'volley' : 'throw', { count: loud ? 3 : 1, sent: 0 });
          return;
        }
      } else {
        if (now >= this.bellsAt && this.bells.length + LISTENER_BELLS.count <= LISTENER_BELLS.max) { this.play('bells'); return; }
        if (now - Math.max(this.heardAt, this.sonarAt) >= LISTENER_SONAR.silence) { this.play('sonar', { checked: new Set() }); return; }
      }
    }
    if (d > LISTENER_AI.near) this.chase(dt, mark, fresh && d > 4 ? this.t.run : this.t.speed);
    else if (this.path.length) this.path = [];
  }

  /** 投矛飛得到 spot：中間沒有牆，也沒有擋得住的掩體。 */
  lineTo(spot) {
    const { world } = this.raid, yaw = this.yawTo(spot), d = flatDist(this.pos, spot);
    return !world.coverBetween(this.pos.x, this.pos.z, spot.x, spot.z) && world.shotDist(this.pos.x, this.pos.y + 1, this.pos.z, Math.sin(yaw), (spot.y - this.pos.y) / Math.max(d, 0.1), Math.cos(yaw), d) >= d - 0.6;
  }

  advance(dt, a) {
    switch (a.kind) {
      case 'throw': case 'volley': this.advanceThrow(dt, a); break;
      case 'pounce': this.advancePounce(dt, a); break;
      case 'sweep': this.advanceSweep(dt, a); break;
      case 'bells': this.advanceBells(dt, a); break;
      case 'sonar': this.advanceSonar(dt, a); break;
      case 'dash': this.advanceDash(dt, a); break;
      case 'stun': if (a.t >= LISTENER_BELLS.stun) this.idle(LISTENER_AI.gap); break;
    }
  }

  // ---------- 投矛 ----------
  advanceThrow(dt, a) {
    const T = LISTENER_THROW, next = T.aim + a.sent * T.next;
    if (a.sent < a.count) {
      a.locked = a.spot && a.t >= next - T.lock;
      if (!a.locked) a.spot = this.ahead(T.lock + flatDist(this.pos, this.mark) / T.shot.speed);
      this.face(this.yawTo(a.spot), dt, LISTENER_AI.turn * 1.5);
      if (a.t >= next) {
        const m = muzzleOf(this.pos, this.yaw);
        a.sent++;
        this.raid.fireProjectile(this, false, m, this.throwYaw(m, a.spot), T.shot.spread, { ...T.shot, type: 'javelin', aim: a.spot.clone().setY(a.spot.y + 1), sound: ['projectile', whoosh] });
        a.spot = null;
      }
    } else if (a.t >= T.aim + (a.count - 1) * T.next + T.end) {
      this.throwAt = this.raid.elapsed + T.cooldown;
      this.idle(LISTENER_AI.gap);
    }
  }
  /** 手在身體右側，離得夠遠就從出手的位置對準紅圈。 */
  throwYaw(from, spot) { return flatDist(this.pos, spot) > 2 ? Math.atan2(spot.x - from.x, spot.z - from.z) : this.yaw; }

  // ---------- 撲擊 ----------
  advancePounce(dt, a) {
    const P = LISTENER_POUNCE, { raid } = this;
    if (a.t < P.windup - P.lock || !a.spot) {
      this.face(this.yawTo(this.mark), dt, LISTENER_AI.turn);
      const aim = this.ahead(LISTENER_TRACK.lead), to = raid.world.leapTarget(this.pos.x, this.pos.z, aim.x, aim.z, P.range, this.radius);
      a.spot = new THREE.Vector3(to.x, raid.world.walkHeightAt(to.x, to.z, this.pos.y), to.z);
    }
    if (a.t < P.windup) return;
    if (!a.leap && !a.landed) {
      a.leap = startQuakeLeap(raid.world, this.pos, a.spot, P);
      raid.effects.dust(this.pos);
      raid.enemySound(this, 'rush');
    }
    if (a.leap) {
      this.jumpY = advanceQuakeLeap(raid.world, this, a.leap, dt);
      if (this.jumpY != null) return;
      a.leap = null;
      a.landed = a.t;
      a.exposed = true;
      raid.groundImpact(this, this.pos, { ...P, dmgCenter: P.damage, dmgEdge: P.damage, kind: 'melee', blockWalls: true });
    } else if (a.t >= a.landed + P.end) {
      this.pounceAt = raid.elapsed + P.cooldown;
      this.idle(LISTENER_AI.gap);
    }
  }

  // ---------- 近身橫掃 ----------
  startSweep() {
    this.play('sweep', { hits: new Set(), who: this.close });
    this.sweepAt = this.raid.elapsed + LISTENER_SWEEP.end + LISTENER_SWEEP.cooldown;
    this.raid.enemySound(this, 'rush');
  }
  advanceSweep(dt, a) {
    const S = LISTENER_SWEEP;
    if (a.t < S.lock) this.face(this.yawTo(a.who.pos), dt, LISTENER_AI.turn);
    else a.anchor ??= this.pos.clone();
    if (a.anchor) this.strike(a, S);
    if (!this.dead && a.t >= S.end) this.idle(LISTENER_AI.gap);
  }

  // ---------- 銅鈴 ----------
  advanceBells(dt, a) {
    this.face(this.yawTo(this.mark), dt, LISTENER_AI.turn);
    if (!a.cast && a.t >= LISTENER_BELLS.cast) {
      a.cast = true;
      this.bellsAt = this.raid.elapsed + LISTENER_BELLS.cooldown;
      this.scatterBells();
    }
    if (a.t >= LISTENER_BELLS.end) this.idle(LISTENER_AI.gap);
  }

  scatterBells() {
    const B = LISTENER_BELLS, { raid, mark, pos } = this, { world } = raid, spots = [];
    for (let tries = 0; tries < 30 && spots.length < B.count; tries++) {
      const angle = rand(-Math.PI, Math.PI), r = rand(...B.spread), to = new THREE.Vector3(mark.x + Math.sin(angle) * r, mark.y, mark.z + Math.cos(angle) * r);
      to.y = world.walkHeightAt(to.x, to.z, mark.y);
      if (flatDist(to, pos) < B.clear || world.bigGap(to.y, mark.y) || !world.clearPath(mark, to, 0.2)) continue;
      if ([...spots, ...this.bells.map((b) => b.to)].some((o) => flatDist(o, to) < NEAR_BELL)) continue;
      spots.push(to);
    }
    for (const to of spots) {
      const mesh = bell(1.7), ring = makeCircleWarning(0xffc860, 0.05);
      ring.scale.setScalar(B.trip);
      ring.position.set(to.x, to.y + 0.06, to.z);
      raid.scene.add(mesh, ring);
      this.bells.push({ mesh, ring, to, from: new THREE.Vector3(pos.x, pos.y + 1.2, pos.z), t: 0, inside: null });
    }
    raid.enemySound(this, 'parry', pos, (vol) => chime(vol * 0.35));
  }

  removeBell(b) {
    this.bells = this.bells.filter((o) => o !== b);
    for (const o of [b.mesh, b.ring]) { o.removeFromParent(); this.raid.disposeModel(o); }
  }

  updateBells(dt) {
    const B = LISTENER_BELLS;
    for (const b of [...this.bells]) {
      b.t += dt;
      const k = Math.min(1, b.t / B.flight);
      b.mesh.position.lerpVectors(b.from, b.to, k);
      b.mesh.position.y += 4 * k * (1 - k) * 1.4;
      b.mesh.rotation.z = k < 1 ? b.t * 12 : 0.12 * Math.sin(this.raid.elapsed * 2 + b.to.x);
      if (k < 1 || this.dead) continue;
      b.ring.visible = true;
      const inside = new Set(this.raid.actors.filter((o) => o.alive && !o.airborne && this.hostileTo(o) && flatDist(o.pos, b.to) <= B.trip && !this.raid.world.bigGap(o.pos.y, b.to.y)));
      // 落地時就站在旁邊的人，要先離開再靠近才會響
      const who = b.inside && [...inside].find((o) => !b.inside.has(o));
      b.inside = inside;
      if (who) this.ringBell(b, who.pos, who);
    }
  }

  /** 鈴響一次就壞。離索爾坎夠近會害他耳鳴，否則把他引到 pos。 */
  ringBell(b, pos, who = null) {
    const { raid } = this, near = flatDist(this.pos, b.to) <= LISTENER_BELLS.near && !this.airborne;
    raid.effects.shockwave(b.to, 1.8);
    raid.enemySound(this, 'gun', b.to, (vol) => chime(vol));
    const at = pos.clone();
    this.removeBell(b);
    if (this.act?.kind === 'stun') return;
    if (near) {
      this.maskUntil = 0;
      this.pulses = 0;
      if (this.state !== 'combat') this.heard(at, who);
      this.play('stun', { exposed: true });
      raid.ui.message('鈴聲讓索爾坎耳鳴！', '#ffd58a');
      return;
    }
    this.maskUntil = 0;
    this.heard(at, who);
    this.maskUntil = raid.elapsed + LISTENER_BELLS.mask;
  }

  /** 飛行物經過鈴旁邊就算射中。 */
  onShotPassed(shooter, origin, dx, dz, distance) {
    if (shooter === this) return;
    for (const b of [...this.bells]) {
      if (b.t < LISTENER_BELLS.flight) continue;
      const rx = b.to.x - origin.x, rz = b.to.z - origin.z, along = rx * dx + rz * dz;
      if (along >= 0 && along <= distance + 0.5 && Math.abs(rx * dz - rz * dx) <= LISTENER_BELLS.hit && !this.raid.world.bigGap(origin.y - 1, b.to.y)) this.ringBell(b, b.to);
    }
  }

  // ---------- 頓矛聽音 ----------
  advanceSonar(dt, a) {
    const S = LISTENER_SONAR, { raid, pos } = this, { world } = raid;
    if (a.t < S.plant) return;
    if (!a.struck) {
      a.struck = true;
      raid.effects.dust(pos);
      raid.enemySound(this, 'gun', pos, thud);
    }
    const reach = Math.min(S.radius, (a.t - S.plant) * S.speed);
    for (const o of raid.actors) {
      if (!o.alive || a.checked.has(o) || !this.hostileTo(o) || flatDist(pos, o.pos) > reach) continue;
      a.checked.add(o);
      if (!world.hasLOS(pos.x, pos.z, o.pos.x, o.pos.z, pos.y) || world.coverBetween(pos.x, pos.z, o.pos.x, o.pos.z)) continue;
      a.found = true;
      this.heard(o.pos, o);
      if (o === raid.player) raid.ui.message('索爾坎聽見你了！', '#ff8a6a');
    }
    if (a.t < S.end) return;
    this.sonarAt = raid.elapsed;
    this.idle(a.found ? 0 : LISTENER_AI.gap);
    if (a.found || ++this.misses < LISTENER_AI.giveUp) return;
    this.misses = 0;
    this.target = null;
    this.enterSearch(this.mark, true);
  }

  // ---------- 畫面 ----------
  updateExtras(dt, a) {
    this.updateBells(dt);
    const { mark, pounce, sweep, wave } = this.warnings, now = this.raid.elapsed, since = now - this.heardAt;
    const idle = !a && this.state === 'combat' && since > LISTENER_AI.fresh;
    this.hearing += ((idle ? 1 : 0) - this.hearing) * (1 - Math.exp(-6 * dt));
    mark.visible = !this.dead && this.state === 'combat' && a?.kind !== 'stun';
    if (mark.visible) {
      mark.position.set(this.mark.x, this.mark.y + 0.06, this.mark.z);
      mark.scale.setScalar(0.8 * (1 + 0.9 * Math.exp(-since * 7)));
      mark.children[1].material.opacity = since < LISTENER_AI.fresh ? 0.95 : 0.5;
    }
    pounce.visible = a?.kind === 'pounce' && !!a.spot && !a.landed;
    if (pounce.visible) {
      pounce.position.set(a.spot.x, a.spot.y + 0.07, a.spot.z);
      pounce.scale.setScalar(LISTENER_POUNCE.radius);
    }
    sweep.visible = a?.kind === 'sweep' && a.t < LISTENER_SWEEP.hit + LISTENER_SWEEP.active;
    if (sweep.visible) {
      const { x, y, z } = a.anchor ?? this.pos;
      sweep.position.set(x, y + 0.07, z);
      sweep.rotation.y = this.yaw;
      sweep.material.opacity = a.struck ? 0.6 : 0.15 + 0.3 * a.t / LISTENER_SWEEP.hit;
    }
    const spread = a?.kind === 'sonar' ? (a.t - LISTENER_SONAR.plant) * LISTENER_SONAR.speed : 0;
    wave.visible = spread > 0 && spread < LISTENER_SONAR.radius;
    if (wave.visible) {
      wave.position.set(this.pos.x, this.pos.y + 0.1, this.pos.z);
      wave.scale.setScalar(spread);
      wave.material.opacity = 0.85 * (1 - 0.7 * spread / LISTENER_SONAR.radius);
    }
    this.mesh.userData.spear.visible = !a || holdsSpear(a.kind, a.t);
    if (a?.spot && (a.kind === 'throw' || a.kind === 'volley')) {
      const m = muzzleOf(this.pos, this.yaw);
      this.showAimLine(m, this.throwYaw(m, a.spot), a.spot.clone().setY(a.spot.y + 1), LISTENER_THROW.shot.range, a.locked);
    }
  }

  die() {
    super.die();
    for (const b of [...this.bells]) this.removeBell(b);
  }
}
