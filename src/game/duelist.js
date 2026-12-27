import * as THREE from 'three';
import { playTone } from '../core/audio.js';
import { randInt } from '../core/util.js';
import {
  DUELIST_AI, DUELIST_CHASE, DUELIST_COIL, DUELIST_COMBO, DUELIST_COUNTER, DUELIST_DODGE, DUELIST_FLECHE, DUELIST_LONG, DUELIST_PROFILE, DUELIST_RIPOSTE, DUELIST_SALUTE, DUELIST_SLIP, DUELIST_THRUST,
} from '../data/duelist.js';
import { ClipBoss, flatDist } from './clipBoss.js';
import { DUELIST_CLIPS, duelistStance } from './duelistMotion.js';
import { RAPIER_TIP } from './duelistModel.js';
import { makeWarning } from './ronin.js';

const MOVES = { thrust: DUELIST_THRUST, long: DUELIST_LONG, counter: DUELIST_COUNTER, fleche: DUELIST_FLECHE };
const GLINT = 0.24;   // 劍尖反光亮多久
const SLIP_ANGLES = [Math.PI / 2, -Math.PI / 2, 1, -1, 0.4, -0.4]; // 側閃依序嘗試的方位，以目標看向萊卡的方向為 0

function makeGlint() {
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const g = new THREE.Group();
  for (const turn of [0, Math.PI / 2]) for (const tilt of [0, Math.PI / 2]) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 1.5), mat);
    ray.rotation.set(0, turn, tilt);
    g.add(ray);
  }
  g.traverse((o) => { o.renderOrder = 9; });
  g.visible = false;
  return g;
}

/**
 * 決鬥者萊卡。沒有動作時走近、找下一招：
 *  coil（收劍，劍尖跟著目標）→ thrust（反光後 0.4 秒刺到）→ 再 coil 或 rest（收招破綻）
 *  salute（舉劍禮）：對方攻擊或用位移技能 → slip（側閃）→ counter（反刺）；忍住 → coil → long（長刺，落空會卡住）
 * 遠程武器只有在 rest 與刺空時打得中她（interceptRanged），其他時候會被閃掉，沒出招時還會順勢墊步逼近（dash）。
 * 對手拉開距離時用 fleche（跑動突刺）追。
 */
export class Duelist extends ClipBoss {
  constructor(raid, pos) {
    super(raid, 'duelist', pos, 'witch', DUELIST_PROFILE, DUELIST_CLIPS);
    this.hiddenT = 0;
    this.saluteAt = 0;     // 可以再次舉劍禮的時間
    this.chaseAt = 0;      // 可以再次跑動突刺的時間
    this.riposteAt = 0;
    this.wantSalute = false;
    this.circle = 1;       // 對峙時往哪一側繞
    this.warnings = Object.fromEntries(Object.entries(MOVES).map(([id, move]) => [id, makeWarning(move)]));
    raid.scene.add(...Object.values(this.warnings));
    this.glint = makeGlint();
    this.glint.position.z = RAPIER_TIP;
    this.mesh.userData.blade.add(this.glint);
  }

  stance(state, gait) { return duelistStance(state, gait); }
  get invuln() { return this.act?.kind === 'slip'; }

  /** 收招喘氣，或最後一刺落空時，遠程才打得中。 */
  get open() {
    const a = this.act, M = a && MOVES[a.kind];
    return !!a && (a.kind === 'rest' || (!!M && a.kind !== 'thrust' && a.kind !== 'fleche' && a.t >= M.hit + M.active && !a.hits.size));
  }
  get vulnerable() { return this.open; }
  interceptRanged(shooter) {
    if (this.state !== 'combat' || this.open) return null;
    this.onAttacked(shooter, true);
    return this.dodgeShot(shooter, DUELIST_DODGE, '萊卡看穿了槍口！等她收招或刺空再開槍');
  }

  think(dt) {
    const { target, raid: { elapsed: now } } = this;
    if (!this.exposed) {
      this.hiddenT += dt;
      if (this.sees) this.face(this.yawTo(target.pos), dt, DUELIST_AI.turn);
      this.pursue(dt, this.hiddenT >= DUELIST_AI.hide ? this.t.run : this.t.speed, DUELIST_AI.giveUp);
      return;
    }
    this.hiddenT = this.lostT = 0;
    const d = flatDist(this.pos, target.pos), yaw = this.yawTo(target.pos);
    this.face(yaw, dt, DUELIST_AI.turn);
    if (this.gapT <= 0 || this.healing) {
      if (this.wantSalute && !this.healing && d <= DUELIST_SALUTE.range && now >= this.saluteAt && this.straightTo(target.pos, 0.1)) { this.startSalute(); return; }
      if (d <= DUELIST_COMBO.start && this.straightTo(target.pos, 0.1)) {
        const shots = this.hp < this.maxHp * DUELIST_COMBO.hurtAt ? DUELIST_COMBO.hurt : DUELIST_COMBO.shots;
        this.startCoil('thrust', DUELIST_COIL.first, randInt(...shots));
        return;
      }
    }
    if (d >= DUELIST_CHASE.near && d <= DUELIST_CHASE.far && now >= this.chaseAt && this.straightTo(target.pos, 0.1)) {
      this.chaseAt = now + DUELIST_CHASE.cooldown;
      this.startCoil('fleche', DUELIST_CHASE.wait);
      return;
    }
    if (d > DUELIST_AI.keep + (this.gapT > 0 ? 1.4 : 0)) this.chase(dt, target.pos, d > DUELIST_AI.walk || this.healing ? this.t.run : this.t.speed);
    else {
      // 等出招時繞著對手走
      this.path = [];
      if (!this.walk(dt, yaw + this.circle * Math.PI / 2, this.t.speed * 0.5)) this.circle *= -1;
    }
  }

  advance(dt, a) {
    switch (a.kind) {
      case 'coil': this.advanceCoil(dt, a); break;
      case 'thrust': case 'long': case 'counter': case 'fleche': this.advanceThrust(a); break;
      case 'rest': if (a.t >= DUELIST_COMBO.rest) this.finish(); break;
      case 'salute': this.advanceSalute(dt, a); break;
      case 'dash': this.advanceDash(dt, a); break;
      case 'slip': this.advanceSlip(dt, a); break;
    }
  }

  finish() {
    this.wantSalute = Math.random() < DUELIST_SALUTE.chance;
    this.circle = Math.random() < 0.5 ? 1 : -1;
    this.idle(DUELIST_AI.gap);
  }

  // ---------- 刺擊 ----------
  startCoil(move, wait, left = 1) { this.play('coil', { move, wait, left }); }

  /** 劍尖反光之前一直追著目標，太早閃沒有用。 */
  advanceCoil(dt, a) {
    const yaw = this.yawTo(this.lastKnown), d = flatDist(this.pos, this.lastKnown);
    this.face(yaw, dt, DUELIST_COIL.turn);
    if (a.move === 'thrust' && d > DUELIST_COIL.near) this.walk(dt, yaw, Math.min(DUELIST_COIL.step, (d - DUELIST_COIL.near) / dt));
    if (a.t >= a.wait) this.startThrust(a.move, a.left);
  }

  /** 反光的瞬間鎖死方向。 */
  startThrust(kind, left = 1) {
    this.play(kind, { left, hits: new Set(), anchor: this.pos.clone() });
    this.raid.enemySound(this, 'parry', this.pos, (vol) => { playTone(2300, 0.16, vol * 0.8, 'sine'); playTone(3450, 0.1, vol * 0.4, 'sine'); });
  }

  advanceThrust(a) {
    const M = MOVES[a.kind], done = M.hit + M.active;
    this.lunge(a, M.hit, M.active, M.lunge);
    this.strike(a, M);
    if (this.dead) return;
    const missed = !!M.miss && a.t >= done && !a.hits.size;
    if (missed && !a.stuck) {
      a.stuck = true;
      a.clip = DUELIST_CLIPS.longMiss;
      this.raid.effects.dust(this.pos);
      this.raid.enemySound(this, 'bladeStuck');
    }
    if (a.t < (a.stuck ? M.miss : M.end)) return;
    if (a.left > 1) this.startCoil('thrust', Math.random() < DUELIST_COIL.slowChance ? DUELIST_COIL.slow : DUELIST_COIL.fast, a.left - 1);
    else if (a.kind === 'thrust') this.play('rest');
    else if (a.kind === 'fleche' && this.sees && flatDist(this.pos, this.lastKnown) <= DUELIST_CHASE.follow) this.startCoil('thrust', DUELIST_COIL.fast, DUELIST_CHASE.left);
    else this.finish();
  }

  // ---------- 舉劍禮 ----------
  startSalute() {
    this.wantSalute = false;
    this.saluteAt = this.raid.elapsed + DUELIST_SALUTE.cooldown;
    this.play('salute', { busy: this.dodging(this.target) });
    this.raid.enemySound(this, 'parry', this.pos, (vol) => { playTone(780, 0.5, vol * 0.7, 'sine'); playTone(1170, 0.6, vol * 0.4, 'sine'); });
  }

  /** 對方正在用位移技能，或用符文、刻印出手。 */
  dodging(t) { return !!t && !!(t.skill?.active || t.skill?.holding || t.runes?.airborne || t.runes?.charge || t.spell); }

  advanceSalute(dt, a) {
    this.face(this.yawTo(this.lastKnown), dt, DUELIST_AI.turn);
    const busy = this.dodging(this.target);
    if (a.t >= DUELIST_SALUTE.grace && busy && !a.busy) { this.startSlip(); return; }
    // 開始前就在做的動作不算，要等它做完
    a.busy &&= busy;
    if (a.t >= DUELIST_SALUTE.time) this.startCoil('long', DUELIST_SALUTE.wait);
  }

  /** 舉劍禮期間，對手一出手就反擊。這會在命中判定之前呼叫，所以那一下打不到。 */
  onAttack(attacker) {
    const a = this.act;
    if (!this.dead && a?.kind === 'salute' && a.t >= DUELIST_SALUTE.grace && attacker === this.target) this.startSlip();
  }

  /** 連段的後幾下不會觸發 onAttack，所以命中時再判斷一次。平時也有機率側閃反刺。 */
  evadeMelee(attacker) {
    if (this.state !== 'combat' || attacker !== this.target) return false;
    const a = this.act, now = this.raid.elapsed;
    if (a?.kind === 'salute' ? a.t < DUELIST_SALUTE.grace : (a && a.kind !== 'coil') || now < this.riposteAt || Math.random() >= DUELIST_RIPOSTE.chance) return false;
    this.riposteAt = now + DUELIST_RIPOSTE.cooldown;
    this.startSlip();
    return true;
  }

  startSlip() {
    const { target, pos, raid } = this, S = DUELIST_SLIP, base = Math.atan2(pos.x - target.pos.x, pos.z - target.pos.z), first = Math.random() < 0.5 ? 1 : -1;
    let to = pos.clone();
    for (const angle of SLIP_ANGLES) {
      const yaw = base + angle * first, spot = new THREE.Vector3(target.pos.x + Math.sin(yaw) * S.side, 0, target.pos.z + Math.cos(yaw) * S.side);
      spot.y = raid.world.walkHeightAt(spot.x, spot.z, pos.y);
      if (flatDist(pos, spot) > S.maxDist || !this.straightTo(spot)) continue;
      to = spot;
      break;
    }
    this.play('slip', { from: pos.clone(), to });
    raid.effects.dust(pos);
    raid.enemySound(this, 'rush');
  }

  advanceSlip(dt, a) {
    const left = DUELIST_SLIP.time - a.t + dt;
    if (left > 0) {
      const k = Math.min(1, dt / left);
      this.raid.world.move(this.pos, (a.to.x - this.pos.x) * k, (a.to.z - this.pos.z) * k, this.radius);
    }
    this.yaw = this.yawTo(this.lastKnown);
    if (a.t < DUELIST_SLIP.time) return;
    this.raid.effects.dust(this.pos);
    this.startThrust('counter');
  }

  // ---------- 畫面 ----------
  updateExtras(dt, a) {
    for (const [kind, warning] of Object.entries(this.warnings)) {
      const M = MOVES[kind];
      warning.visible = a?.kind === kind && a.t < M.hit + M.active;
      if (!warning.visible) continue;
      warning.position.set(a.anchor.x, a.anchor.y + 0.07, a.anchor.z);
      warning.rotation.y = this.yaw;
      warning.material.opacity = a.struck ? 0.6 : 0.2 + 0.3 * a.t / M.hit;
    }
    const k = a && MOVES[a.kind] ? 1 - a.t / GLINT : 0;
    this.glint.visible = k > 0;
    if (k > 0) {
      this.glint.scale.setScalar(0.35 + 0.95 * Math.sin(Math.PI * Math.min(1, k + 0.15)));
      this.glint.rotation.z += dt * 5;
    }
  }
}
