import * as THREE from 'three';
import { angleDiff, rand } from '../core/util.js';
import {
  FERRY_BAND, FERRY_BOLT, FERRY_BOW, FERRY_GUARDS, FERRY_SHIELD, FERRY_SHOVE, FERRY_SPEAR, FERRY_SPEAR_THRUST,
} from '../data/ferryKnight.js';
import { ClipBoss, flatDist } from './clipBoss.js';
import { Enemy } from './enemy.js';
import { FERRY_GUARD_CLIPS, ferryGuardStance } from './ferryGuardMotion.js';
import { muzzleOf } from './models.js';
import { makeWarning } from './ronin.js';

const GIVE_UP = 8;      // 找不到人多久放棄（秒）
const SPARK_GAP = 0.05; // 一次散彈只響一聲
const SPARK = 0x9fc0dc;

/** 地上的紅色範圍，越接近出手越亮。strikes 是招式代號 → 數值。艾德蒙也用。 */
export function showStrikeWarnings(unit, a, strikes) {
  for (const [kind, warning] of Object.entries(unit.warnings)) {
    const move = strikes[kind];
    warning.visible = a?.kind === kind && a.t < move.hit + move.active;
    if (!warning.visible) continue;
    const { x, y, z } = a.anchor ?? unit.pos;
    warning.position.set(x, y + 0.07, z);
    warning.rotation.y = unit.yaw;
    warning.material.opacity = a.struck ? 0.6 : (a.anchor ? 0.35 : 0.15) + 0.2 * a.t / move.hit;
  }
}

/** 艾德蒙手下的共用行為。band 是全隊共用的情報與名額（ferryKnight.js 的 FerryBand）。 */
class FerryGuard extends ClipBoss {
  /** id 模型代號、profile 兵種數值：別的陣營借用同一套打法時才給 */
  constructor(raid, role, pos, faction, band, strikes = {}, { id = `ferry_${role}`, profile = FERRY_GUARDS[role] } = {}) {
    super(raid, id, pos, faction, profile, FERRY_GUARD_CLIPS[role]);
    this.name = this.t.name;
    this.isBoss = false;
    this.role = role;
    this.band = band;
    this.strikes = strikes;
    for (const [kind, move] of Object.entries(strikes)) raid.scene.add(this.warnings[kind] = makeWarning(move));
  }

  stance(state, gait) { return ferryGuardStance(this.role)(state, gait); }
  get noBackstab() { return false; }
  /** 正在佔用近身出手的名額。 */
  get attacking() { return !!this.strikes[this.act?.kind]; }

  /** 手下打得斷。 */
  stagger(time) {
    Enemy.prototype.stagger.call(this, time);
    this.cancel();
  }
  cancel() { if (this.act) this.idle(0.4); }

  /** 交戰中被打到時不會瞬間轉身，繞背才有意義。 */
  onAttacked(attacker, blocked, dot) {
    const { yaw } = this, fighting = this.state === 'combat';
    super.onAttacked(attacker, blocked, dot);
    if (fighting) this.yaw = yaw;
  }

  update(dt) {
    this.band.sync(this);
    super.update(dt);
  }

  canSee(o) { return !this.outsideMarch(o) && super.canSee(o); }

  /** 守在原地，追丟了人就走回來。 */
  doPatrol(dt) {
    if (this.marching) { this.followMarch(dt); return; }
    if (flatDist(this.pos, this.home) > 0.6) this.chase(dt, this.home, this.t.speed);
  }

  doCombat(dt) {
    super.doCombat(dt);
    if (this.alive && !this.act) this.spread(dt);
  }

  /** 離隊友太近就往旁邊讓。 */
  spread(dt) {
    for (const mate of this.band.guards) {
      if (mate === this || !mate.alive || mate.role === 'bow') continue;
      const gap = this.role === 'shield' && mate.role === 'shield' ? FERRY_BAND.shieldSpacing : FERRY_BAND.spacing;
      const d = flatDist(this.pos, mate.pos);
      if (d < gap) this.walk(dt, d > 0.05 ? mate.yawTo(this.pos) : rand(-Math.PI, Math.PI), 1.4);
    }
  }

  /** 走到 to 旁邊 stop 公尺內回傳 true。直線走得到就直走，否則尋路。 */
  goTo(dt, to, speed, stop) {
    const d = flatDist(this.pos, to);
    if (d <= stop) { this.path = []; return true; }
    if (!this.straightTo(to)) { this.chase(dt, to, speed); return false; }
    const step = Math.min(speed * dt, d - stop * 0.5);
    this.path = [];
    this.running = speed >= this.t.run;
    this.stepAlong((to.x - this.pos.x) / d, (to.z - this.pos.z) / d, step);
    return false;
  }

  /** 近戰招式：出手前 lock 秒鎖定方向，之後不再轉身。做完回傳 true。 */
  swing(dt, a, move, turn) {
    if (a.t < move.hit - move.lock) this.face(this.yawTo(this.lastKnown), dt, turn);
    else {
      a.anchor ??= this.pos.clone();
      this.lunge(a, move.hit, move.active, move.lunge);
      this.strike(a, move);
    }
    return a.t >= move.end;
  }

  updateExtras(dt, a) { showStrikeWarnings(this, a, this.strikes); }
}

/** 盾兵：舉盾慢慢逼近，正面擋住遠程與近戰。身後的弩兵探頭時停下來架盾，被貼上就推開。 */
export class ShieldGuard extends FerryGuard {
  constructor(raid, pos, faction, band, own) {
    super(raid, 'shield', pos, faction, band, { shove: FERRY_SHOVE }, own);
    this.sparkAt = 0;
  }

  // ---------- 大盾 ----------
  /** 從 from 來的攻擊會不會被盾擋下。 */
  blocks(from) { return this.staggerT <= 0 && Math.abs(angleDiff(this.yaw, this.yawTo(from))) <= FERRY_SHIELD.arc / 2; }
  blocked(attacker) {
    this.onAttacked(attacker, true);
    if (this.raid.elapsed < this.sparkAt) return;
    this.sparkAt = this.raid.elapsed + SPARK_GAP;
    this.raid.enemySound(this, 'block');
  }
  /** 遠程攻擊碰到身體時由 Raid 詢問，回傳 'block' 表示被盾擋下。 */
  interceptRanged(shooter, from) {
    if (!this.blocks(from)) return null;
    this.blocked(shooter);
    return 'block';
  }
  /** 近戰碰到身體時由 Raid 詢問，回傳 true 表示這一擊落空。 */
  evadeMelee(attacker) {
    if (!this.blocks(attacker.pos)) return false;
    const yaw = this.yawTo(attacker.pos);
    this.raid.effects.impact(new THREE.Vector3(this.pos.x + Math.sin(yaw) * 0.7, this.pos.y + 1, this.pos.z + Math.cos(yaw) * 0.7), SPARK);
    this.blocked(attacker);
    return true;
  }

  /** 躲在這面盾後面的弩兵正在探頭。 */
  get covering() { return this.band.guards.some((g) => g.alive && g.cover === this && g.peeking); }

  /** 離對手 d 公尺時的推進速度 */
  paceAt(d) { return d > FERRY_SHIELD.far ? this.t.run : this.t.speed; }

  think(dt) {
    const S = FERRY_SHIELD, to = this.lastKnown, d = flatDist(this.pos, to);
    if (this.covering) { this.play('brace'); return; }
    if (!this.exposed) { this.pursue(dt, this.paceAt(d), GIVE_UP); return; }
    this.lostT = 0;
    this.face(this.yawTo(to), dt, S.turn);
    if (d <= FERRY_SHOVE.start && this.gapT <= 0 && this.band.hasOpening && Math.abs(angleDiff(this.yaw, this.yawTo(to))) < 0.5 && this.straightTo(to, 0.1)) {
      this.play('shove', { hits: new Set(), anchor: null });
      return;
    }
    this.goTo(dt, to, this.paceAt(d), this.t.keep ?? S.keep);
  }

  advance(dt, a) {
    if (a.kind === 'shove') {
      if (this.swing(dt, a, FERRY_SHOVE, FERRY_SHIELD.turn)) this.idle(FERRY_SHOVE.gap);
      return;
    }
    this.face(this.yawTo(this.lastKnown), dt, FERRY_SHIELD.turn);
    if (!this.covering) a.t = Math.max(a.t, FERRY_SHIELD.braceEnd);
    else a.t = Math.min(a.t, FERRY_SHIELD.braceEnd);
    if (a.t >= FERRY_SHIELD.braceOut) this.idle(this.gapT);
  }

  /** 倒下時盾牌脫手，平躺在身前的地上。 */
  die() {
    super.die();
    const { shield } = this.mesh.userData, { world, scene } = this.raid;
    this.clip.untrack(shield);
    scene.attach(shield);
    const x = this.pos.x + Math.sin(this.yaw) * 0.9, z = this.pos.z + Math.cos(this.yaw) * 0.9;
    shield.position.set(x, world.walkHeightAt(x, z, this.pos.y) + 0.28, z);
    shield.rotation.set(-Math.PI / 2, 0, this.yaw + 0.5, 'YXZ');
    shield.updateMatrixWorld(true);
  }
}

/** 槍兵：平常躲在自己隊的盾兵背後。盾兵接近對手、又輪到名額時才衝出來，從盾旁或側邊踏步刺一下，刺完跑回盾後。 */
class SpearGuard extends FerryGuard {
  constructor(raid, pos, faction, band) {
    super(raid, 'spear', pos, faction, band, { thrust: FERRY_SPEAR_THRUST });
    this.closeT = 0; // 輪到出手，還可以追多久
    this.via = null; // 繞側邊時先經過的位置
    this.side = band.guards.some((g) => g.role === 'spear') ? 1 : -1; // 兩人往不同方向繞
    this.choosePlan();
  }

  get attacking() { return this.closeT > 0 || super.attacking; }
  cancel() {
    this.closeT = 0;
    super.cancel();
  }

  /** 下一次從正面（盾旁）還是側邊出手。 */
  choosePlan() { this.flanking = Math.random() < FERRY_SPEAR.flank; }

  /** 盾兵背後、對手看不到的位置：在對手和盾兵的連線上。對手繞出盾牌擋得住的角度，就只能躲到邊緣為止。 */
  shelterBy(shield) {
    const half = FERRY_SHIELD.arc / 2, off = angleDiff(shield.yaw, shield.yawTo(this.lastKnown));
    const yaw = shield.yaw + THREE.MathUtils.clamp(off, -half, half), { behind } = FERRY_SPEAR;
    return new THREE.Vector3(shield.pos.x - Math.sin(yaw) * behind, shield.pos.y, shield.pos.z - Math.cos(yaw) * behind);
  }

  /** 躲到盾兵背後，離得遠就用跑的。 */
  hide(dt, shield) {
    const spot = this.shelterBy(shield);
    this.goTo(dt, spot, flatDist(this.pos, spot) > 0.5 ? FERRY_SPEAR.dash : this.t.speed, 0.12);
  }

  /** 開始出手：繞側邊的先跑到對手旁邊的 via，正面的直接衝。 */
  startClosing(to) {
    const [angle, dist] = FERRY_SPEAR.round, yaw = Math.atan2(this.pos.x - to.x, this.pos.z - to.z) + this.side * angle;
    this.closeT = FERRY_SPEAR.close;
    this.via = this.flanking ? new THREE.Vector3(to.x + Math.sin(yaw) * dist, to.y, to.z + Math.cos(yaw) * dist) : null;
    if (this.via && !this.straightTo(this.via)) this.via = null;
  }

  think(dt) {
    const S = FERRY_SPEAR, lead = this.band.leaderOf(this);
    if (lead && this.closeT <= 0) {
      this.lostT = this.sees || this.band.knows ? 0 : this.lostT + dt;
      if (this.lostT > GIVE_UP) { this.enterSearch(this.lastKnown, true); return; }
      this.face(this.yawTo(this.lastKnown), dt, S.turn);
      if (this.gapT <= 0 && this.exposed && flatDist(lead.pos, this.target.pos) <= S.breakOut && this.band.hasOpening) this.startClosing(this.target.pos);
      else this.hide(dt, lead);
      return;
    }
    if (!this.exposed) { this.closeT = 0; this.pursue(dt, this.t.run, GIVE_UP); return; }
    this.lostT = 0;
    const to = this.target.pos, d = flatDist(this.pos, to), yaw = this.yawTo(to), [near, far] = S.ring;
    this.face(yaw, dt, S.turn);
    if (this.closeT <= 0 && this.gapT <= 0 && d <= far + 1 && this.band.hasOpening) this.startClosing(to);
    if (this.closeT > 0) {
      this.closeT -= dt;
      if (this.via && this.goTo(dt, this.via, S.dash, 0.5)) this.via = null;
      if (d <= S.start && Math.abs(angleDiff(this.yaw, yaw)) < 0.4 && this.straightTo(to, 0.1)) {
        this.closeT = 0;
        this.play('thrust', { hits: new Set(), anchor: null });
      } else if (this.closeT <= 0) this.idle(S.gap);
      else if (!this.via) this.goTo(dt, to, S.dash, S.start * 0.8);
      return;
    }
    if (d > far) this.goTo(dt, to, this.t.run, near);
    else if (!this.walk(dt, yaw + this.side * (d < near ? 2.5 : Math.PI / 2), d < near ? this.t.speed : this.t.speed * 0.6)) this.side *= -1;
  }

  advance(dt, a) {
    if (!this.swing(dt, a, FERRY_SPEAR_THRUST, FERRY_SPEAR.turn)) return;
    this.choosePlan();
    this.idle(FERRY_SPEAR.gap);
  }
}

/** 弩兵：跟在盾兵背後，只有射擊時往旁邊探出來。沒有盾可躲時邊退邊射。 */
class BowGuard extends FerryGuard {
  constructor(raid, pos, faction, band) {
    super(raid, 'bow', pos, faction, band);
    this.cover = null;
  }

  get exposed() { return !!this.target?.alive && this.sees && this.raid.canShoot(this.pos, this.target); }

  /** 從開始探頭到縮回盾後。 */
  get peeking() { return !!this.act && this.act.t < FERRY_BOW.back; }

  /** 盾兵背後的位置。 */
  get shelter() {
    const { pos, yaw } = this.cover;
    return new THREE.Vector3(pos.x - Math.sin(yaw) * FERRY_BOW.behind, pos.y, pos.z - Math.cos(yaw) * FERRY_BOW.behind);
  }
  /** 往 side（1 右、-1 左、0 原地）探頭後的位置。 */
  peekSpot(side) {
    const out = side * FERRY_BOW.peek;
    return new THREE.Vector3(this.pos.x + Math.cos(this.yaw) * out, this.pos.y, this.pos.z - Math.sin(this.yaw) * out);
  }

  doCombat(dt) {
    this.cover = this.band.coverFor(this);
    super.doCombat(dt);
  }

  think(dt) {
    const B = FERRY_BOW, to = this.lastKnown, d = flatDist(this.pos, to), yaw = this.yawTo(to), now = this.raid.elapsed;
    let ready = true;
    this.lostT = this.sees || this.band.knows ? 0 : this.lostT + dt;
    if (this.cover && this.lostT > GIVE_UP) { this.enterSearch(to, true); return; }
    if (this.cover) {
      const { shelter } = this;
      ready = this.goTo(dt, shelter, flatDist(this.pos, shelter) > 1.2 ? this.t.run : this.t.speed, 0.25);
    } else if (!this.exposed) { this.pursue(dt, this.t.speed, GIVE_UP); return; }
    this.face(yaw, dt, B.turn);
    if (ready && this.exposed && this.gapT <= 0 && d <= B.range && now >= this.band.shotAt && Math.abs(angleDiff(this.yaw, yaw)) < 0.3) {
      const first = Math.random() < 0.5 ? 1 : -1, side = this.cover ? [first, -first].find((s) => this.straightTo(this.peekSpot(s))) : 0;
      if (side != null) {
        this.band.shotAt = now + FERRY_BAND.shotGap;
        this.play(side < 0 ? 'left' : 'right', { spot: this.peekSpot(side), steps: true, fired: false });
        return;
      }
    }
    if (this.cover) return;
    if (d < B.keep[0]) this.walk(dt, yaw + Math.PI, this.t.speed) || this.walk(dt, yaw + Math.PI / 2, this.t.speed);
    else if (d > B.keep[1]) this.goTo(dt, to, this.t.speed, B.keep[0]);
  }

  advance(dt, a) {
    const B = FERRY_BOW;
    a.locked = a.t >= B.shot - B.lock && !a.fired;
    if (!a.locked) this.face(this.yawTo(this.lastKnown), dt, B.turn);
    if (!a.locked && !a.fired) a.aim = this.sees && this.target?.alive ? this.raid.aimHeightFor(this).clone() : this.lastKnown.clone().setY(this.lastKnown.y + 1);
    if (a.t < B.shot) this.goTo(dt, a.spot, B.peek / B.out, 0.02);
    else if (!a.fired) {
      a.fired = true;
      this.raid.fireProjectile(this, false, muzzleOf(this.pos, this.yaw), this.yaw, FERRY_BOLT.spread, { ...FERRY_BOLT, type: 'bolt', aim: a.aim });
      this.raid.enemySound(this, 'reload');
    } else if (this.cover) this.goTo(dt, this.shelter, this.t.speed, 0.1);
    else if (flatDist(this.pos, this.lastKnown) < B.keep[0]) this.walk(dt, this.yaw + Math.PI, this.t.speed * 0.6);
    if (a.t >= B.end) this.idle(B.gap);
  }

  updateExtras(dt, a) {
    if (!a || a.fired || a.t < FERRY_BOW.out || !a.aim) return;
    this.showAimLine(muzzleOf(this.pos, this.yaw), this.yaw, a.aim, FERRY_BOLT.range, a.locked);
  }
}

export const FERRY_GUARD_TYPES = { shield: ShieldGuard, spear: SpearGuard, bow: BowGuard };
