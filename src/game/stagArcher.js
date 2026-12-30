import * as THREE from 'three';
import { angleDiff, clamp, rand } from '../core/util.js';
import { STAG_AI, STAG_PROFILE, STAG_SHOT, STAG_SLIDE, STAG_TRAIL, STAG_VOLLEY } from '../data/stagArcher.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { Enemy } from './enemy.js';
import { fanOffsets, limitFanHits } from './fanShot.js';
import { makeAimLine, muzzleOf } from './models.js';

const SLIDE_TURNS = [0, 0.6, -0.6, 1.2, -1.2]; // 滑退方向和正後方的夾角，前面的走不通才試後面的
const VELOCITY_LAG = 0.1;                    // 估算對手速度的平滑時間
const _v = new THREE.Vector3();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * 風行者・凱隆：獵團的遠程 Boss。附近有敵人就先拉滿弓，一看到人就放箭；每隔幾秒連放三輪扇形散射，
 * 每輪順時針掃過去，補前一輪的空隙。射箭時也一直在移動。被逼近會往後滑，有人朝他開火時有機會往旁邊滑開，連滑兩次後要休息。
 * act 是目前的動作 { kind: 'volley' | 'recover' | 'slide', t, … }，沒有動作時橫移，弓拉滿就單射。
 */
export class StagArcher extends Enemy {
  constructor(raid, pos, site) {
    // 獵團平時和玩家中立，模擬時直接開打
    super(raid, 'stagArcher', pos, 'tribe', site?.simulationOnly ? { ...STAG_PROFILE, attacks: { player: true } } : STAG_PROFILE);
    this.name = BOSSES.stagArcher.name;
    this.isBoss = true;
    this.ward = null;       // 護送對象 { pos }，沒有就守著出生點
    this.act = null;
    this.velocity = new THREE.Vector3(); // 對手的移動速度，預判用
    this.tracked = { who: null, pos: new THREE.Vector3() };
    this.lead = this.pickLead();
    this.shotYaw = null;    // 單射的紅線方向，沒有就不畫
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.flipT = 0;
    this.gapT = 0;          // 下一次出手前還要多久
    this.drawn = 0;         // 拉弓進度 0～1
    this.nearFoe = false;   // 附近有沒有敵人（不必看得到）
    this.nearT = 0;
    this.seenT = 0;         // 連續看到對手多久
    this.volleyT = 0;
    this.slides = 0;        // 已經連滑幾次
    this.slideT = 0;        // 多久後可以再滑
    this.returning = false;
    this.warnings = Object.fromEntries(Array.from({ length: Math.max(...STAG_VOLLEY.counts) }, (_, i) => [i, makeAimLine()]));
    raid.scene.add(...Object.values(this.warnings));
  }

  makeModel() { return makeBossModel('stagArcher', BOSSES.stagArcher.weaponLook); }
  /** 紅線由 warnings 畫，不用一般射手的瞄準線 */
  buildAttackWarnings() {}

  get anchor() { return this.ward?.pos ?? this.home; }
  get aimingWhileMoving() { return this.drawn > 0 || (this.state === 'combat' && this.sees); }
  /** 拉弓進度，給姿勢與弓弦動畫用 */
  get drawK() {
    const a = this.act;
    if (a?.kind !== 'volley') return this.drawn;
    const time = a.wave ? STAG_VOLLEY.next : STAG_VOLLEY.windup;
    return clamp(1 - (a.start - a.t) / time, 0, 1);
  }
  attackWarn() { return 0; }

  // ---------- 狀態 ----------
  enterCombat() {
    if (this.state !== 'combat') {
      this.volleyT = STAG_VOLLEY.first;
      this.path = [];
      this.repathT = 0;
    }
    this.returning = false;
    super.enterCombat();
  }
  hear(pos) { if (!this.returning && flat(this.anchor, pos) < STAG_AI.leash) super.hear(pos); }

  /** 走回去的路上不理會人，被打到才會回頭 */
  canSee(o) { return !this.returning && super.canSee(o); }

  /** 離護送對象太遠：放下對手走回去 */
  giveUp() {
    this.act = null;
    this.target = null;
    this.sees = false;
    this.enterSearch(this.anchor);
    this.returning = true;
  }
  doSearch(dt) {
    if (!this.returning) { super.doSearch(dt); return; }
    if (flat(this.pos, this.anchor) > 4 && !this.chase(dt, this.anchor, this.t.run)) return;
    this.returning = false;
    this.state = 'patrol';
    this.path = [];
  }

  /** 散射一開始就會放完；其他動作被近戰打中會中斷 */
  stagger(time) {
    if (this.act?.kind === 'volley') return;
    this.act = null;
    this.drawn = 0;
    super.stagger(time);
  }

  // ---------- 戰鬥 ----------
  doCombat(dt) {
    const t = this.target;
    this.track(dt);
    this.shotYaw = null;
    this.gapT -= dt;
    this.volleyT -= dt;
    this.slideT -= dt;
    if (this.slideT < -STAG_SLIDE.rest) this.slides = 0; // 隔很久才又滑，重新算次數
    if (this.sees && t) { this.lastKnown.copy(t.pos); this.lostT = 0; } else this.lostT += dt;
    if (this.act) { this.act.t += dt; this[this.act.kind](dt, this.act); return; }
    if (flat(this.pos, this.anchor) > STAG_AI.leash) { this.giveUp(); return; }

    const { world } = this.raid, d = flat(this.pos, this.lastKnown), yaw = this.yawTo(this.lastKnown);
    if (!this.sees || !t) {
      if (this.chase(dt, this.lastKnown, this.t.run) || this.lostT > STAG_AI.giveUp) this.enterSearch(this.lastKnown, true);
      return;
    }
    const aim = this.yawTo(_v.copy(t.pos).addScaledVector(this.velocity, this.lead * d / STAG_SHOT.shot.speed));
    const wait = Math.max(this.gapT, (1 - this.drawn) * STAG_SHOT.draw, STAG_SHOT.lock - this.seenT); // 離放箭還有多久
    this.face(wait <= STAG_SHOT.warn ? aim : yaw, dt, STAG_AI.turn);
    if (d < STAG_SLIDE.near && this.trySlide(yaw)) return;
    const covered = world.coverBetween(this.pos.x, this.pos.z, t.pos.x, t.pos.z);
    if (covered || d > STAG_AI.far + 4) { this.seenT = 0; this.chase(dt, t.pos, this.t.run); return; }
    this.path = [];
    this.glide(dt, yaw, d, STAG_AI.glide * (this.drawn > 0 ? STAG_SHOT.slow : 1));
    const volley = this.volleyT <= 0 && d <= STAG_VOLLEY.range;
    if (!volley && wait <= STAG_SHOT.warn) this.shotYaw = aim;
    if (Math.abs(angleDiff(this.yaw, volley ? yaw : aim)) > 0.1) return;
    if (volley) {
      this.act = { kind: 'volley', t: 0, wave: 0, shot: 0, start: STAG_VOLLEY.windup, yaw };
      this.drawn = 0;
    } else if (wait <= 0) {
      this.loose(aim, STAG_SHOT.shot);
      this.drawn = 0;
      this.lead = this.pickLead();
      this.shotYaw = null;
      this.gapT = rand(...STAG_SHOT.gap);
    }
  }

  /** 下一箭預判多少（STAG_SHOT.aims） */
  pickLead() {
    let r = Math.random();
    return (STAG_SHOT.aims.find(([chance]) => (r -= chance) < 0) ?? STAG_SHOT.aims[0])[1];
  }
  /** 估算對手的移動速度 */
  track(dt) {
    const t = this.sees ? this.target : null, { velocity, tracked } = this;
    if (t && t === tracked.who && dt > 0) velocity.lerp(_v.subVectors(t.pos, tracked.pos).divideScalar(dt).setY(0).clampLength(0, STAG_SHOT.maxLead), 1 - Math.exp(-dt / VELOCITY_LAG));
    else velocity.set(0, 0, 0);
    tracked.who = t;
    if (t) tracked.pos.copy(t.pos);
  }

  /** 附近有敵人就拉弓、拉滿後一直拉著；沒有敵人就放下 */
  tickDraw(dt) {
    if ((this.nearT -= dt) <= 0) {
      this.nearT = 0.2;
      this.nearFoe = !this.returning && this.raid.actors.some((o) => o !== this && o.alive && flat(this.pos, o.pos) < STAG_SHOT.ready && this.hostileTo(o));
    }
    this.seenT = this.sees && this.state === 'combat' ? this.seenT + dt : 0;
    if (this.staggerT > 0 || this.act?.kind === 'volley' || this.act?.kind === 'recover') return;
    this.drawn = clamp(this.drawn + (this.nearFoe ? dt : -dt * 2) / STAG_SHOT.draw, 0, 1);
  }

  /** 繞著對手橫移，太近就斜退、太遠就斜進；走不通先換邊，兩邊都不通就直接前後走 */
  glide(dt, yaw, d, speed = STAG_AI.glide) {
    if ((this.flipT -= dt) <= 0) { this.flipT = rand(...STAG_AI.flip); this.side = -this.side; }
    const lean = d < STAG_AI.near ? 0.65 : d > STAG_AI.far ? -0.65 : 0;
    for (const turn of [this.side * (Math.PI / 2 + lean), -this.side * (Math.PI / 2 + lean), lean > 0 ? Math.PI : lean < 0 ? 0 : null]) {
      if (turn == null || !this.free(yaw + turn, 1.1)) continue;
      if (turn * this.side < 0 && Math.abs(turn) < Math.PI) { this.side = -this.side; this.flipT = rand(...STAG_AI.flip); }
      this.stepAlong(Math.sin(yaw + turn), Math.cos(yaw + turn), speed * this.moveMul * dt);
      return;
    }
  }
  free(yaw, dist) {
    const { world } = this.raid, to = new THREE.Vector3(this.pos.x + Math.sin(yaw) * dist, this.pos.y, this.pos.z + Math.cos(yaw) * dist);
    to.y = world.walkHeightAt(to.x, to.z, this.pos.y);
    return !world.bigGap(this.pos.y, to.y) && world.clearPath(this.pos, to, this.radius);
  }

  // ---------- 滑退 ----------
  trySlide(yaw) {
    if (this.slideT > 0) return false;
    const turn = SLIDE_TURNS.find((o) => this.free(yaw + Math.PI + o, STAG_SLIDE.dist));
    if (turn == null) return false;
    this.startSlide(yaw + Math.PI + turn);
    return true;
  }
  startSlide(yaw) {
    this.act = { kind: 'slide', t: 0, yaw };
    this.raid.effects.dust(this.pos);
    this.raid.enemySound(this, 'rush');
  }
  /** 有人朝自己開火：有機會往離彈道近的那一側滑開。先移開一小段，火槍才來得及躲；沒有無敵時間 */
  onAttack(attacker, origin, yaw, shot) {
    if (!shot || this.dead || this.act || this.state !== 'combat' || this.slideT > 0 || this.staggerT > 0) return;
    if (!this.hostileTo(attacker)) return;
    const dx = this.pos.x - origin.x, dz = this.pos.z - origin.z, d = Math.hypot(dx, dz);
    if (d > STAG_SHOT.ready || Math.abs(angleDiff(yaw, Math.atan2(dx, dz))) * d > 1.5 || Math.random() > STAG_SLIDE.dodge) return;
    if (!this.canSee(attacker)) return;
    const near = dx * Math.cos(yaw) - dz * Math.sin(yaw) >= 0 ? 1 : -1;
    const side = [near, -near].find((s) => this.free(yaw + s * Math.PI / 2, STAG_SLIDE.dist));
    if (!side) return;
    this.startSlide(yaw + side * Math.PI / 2);
    this.act.t = STAG_SLIDE.step;
    this.stepAlong(Math.sin(this.act.yaw), Math.cos(this.act.yaw), STAG_SLIDE.dist / STAG_SLIDE.time * STAG_SLIDE.step);
  }
  slide(dt, a) {
    this.stepAlong(Math.sin(a.yaw), Math.cos(a.yaw), STAG_SLIDE.dist / STAG_SLIDE.time * dt);
    this.face(this.yawTo(this.lastKnown), dt, STAG_AI.turn * 1.5);
    if (Math.random() < dt * 20) this.raid.effects.dust(this.pos);
    if (a.t < STAG_SLIDE.time) return;
    const spent = ++this.slides >= STAG_SLIDE.count;
    if (spent) this.slides = 0;
    this.slideT = spent ? STAG_SLIDE.rest : STAG_SLIDE.gap;
    this.act = null;
  }

  // ---------- 射箭 ----------
  /** 這一輪每支箭和正面的夾角，從正上方看是順時針 */
  offsets(wave) {
    const n = STAG_VOLLEY.counts[wave];
    return fanOffsets(n, -STAG_VOLLEY.step * (n - 1));
  }
  /** 散射與收勢時也繞著對手走 */
  drift(dt) { this.glide(dt, this.yawTo(this.lastKnown), flat(this.pos, this.lastKnown), STAG_AI.glide * STAG_VOLLEY.slow); }
  volley(dt, a) {
    const V = STAG_VOLLEY;
    if (!a.wave && a.t < V.lock && this.sees && this.target) a.yaw = this.yawTo(this.target.pos);
    this.face(a.yaw, dt, STAG_AI.turn * 2);
    this.drift(dt);
    const offsets = this.offsets(a.wave);
    while (a.shot < offsets.length && a.t >= a.start + V.sweep * a.shot / (offsets.length - 1)) this.looseFan(a.yaw, offsets, a.shot++);
    if (a.shot < offsets.length) return;
    if (a.wave === V.counts.length - 1) this.act = { kind: 'recover', t: 0 };
    else Object.assign(a, { wave: a.wave + 1, shot: 0, start: a.start + V.sweep + V.next });
  }
  recover(dt, a) {
    this.drift(dt);
    if (a.t < STAG_VOLLEY.end) return;
    this.act = null;
    this.volleyT = rand(...STAG_VOLLEY.cooldown);
    this.gapT = rand(...STAG_SHOT.gap);
  }

  loose(yaw, shot) {
    const muzzle = muzzleOf(this.pos, this.yaw);
    this.raid.fireProjectile(this, false, muzzle, yaw, shot.spread, { ...shot, type: 'arrow', aim: this.aimSpot() });
    this.recoilAnim = 1;
    const arrow = this.raid.projectiles.at(-1);
    this.raid.effects.arrowTrail(arrow, STAG_TRAIL);
    return arrow;
  }
  /** 射出這一輪的第 n 支 */
  looseFan(yaw, offsets, n) {
    this.yaw = yaw;
    const arrow = this.loose(yaw + offsets[n], STAG_VOLLEY.shot);
    limitFanHits(this.raid, this, offsets.map((o, i) => [yaw + o, i === n ? arrow : null]), STAG_VOLLEY.maxHits);
  }
  /** 瞄準高度：對手的胸口 */
  aimSpot() {
    const p = this.sees && this.target ? this.target.pos : this.lastKnown;
    return new THREE.Vector3(p.x, p.y + 1, p.z);
  }

  // ---------- 畫面 ----------
  update(dt) {
    if (!this.dead) this.tickDraw(dt);
    super.update(dt);
    if (this.state !== 'combat') { this.act = null; this.shotYaw = null; }
    this.showWarnings();
  }
  /** 紅線：散射時每支箭一條；單射在放箭前一刻才亮一條 */
  showWarnings() {
    const a = this.act, volley = a?.kind === 'volley';
    const lines = Object.values(this.warnings);
    for (const line of lines) line.visible = false;
    if (this.dead || !(volley || (!a && this.shotYaw != null))) return;
    const from = muzzleOf(this.pos, this.yaw), k = this.drawK, spot = this.aimSpot();
    const { range } = (volley ? STAG_VOLLEY : STAG_SHOT).shot, base = volley ? a.yaw : this.shotYaw;
    const slope = this.raid.slopeTo(from, spot.x, spot.y, spot.z);
    (volley ? this.offsets(a.wave).slice(a.shot) : [0]).forEach((offset, i) => {
      const yaw = base + offset, dx = Math.sin(yaw), dz = Math.cos(yaw), line = lines[i], thick = k > 0.8 ? 1.8 : 1;
      const len = Math.max(0.01, this.raid.world.shotDist(from.x, from.y, from.z, dx, slope, dz, range));
      line.visible = true;
      line.scale.set(thick, thick, Math.hypot(len, slope * len));
      line.rotation.set(-Math.atan(slope), yaw, 0, 'YXZ');
      line.position.set(from.x + dx * len / 2, from.y + slope * len / 2, from.z + dz * len / 2);
      line.material.opacity = 0.25 + 0.6 * k;
    });
  }
  poseBody(dt, pose, attackMotion, moving) {
    super.poseBody(dt, pose, attackMotion, moving);
    const { inner } = this.mesh.userData, a = this.act;
    // 滑退時身體前傾，收勢時低頭喘息
    if (a?.kind === 'slide') inner.rotation.x += 0.3 * Math.sin(Math.PI * clamp(a.t / STAG_SLIDE.time, 0, 1));
    else if (a?.kind === 'recover') inner.rotation.x += 0.22 * Math.sin(Math.PI * clamp(a.t / STAG_VOLLEY.end, 0, 1));
  }
  die() {
    this.act = null;
    super.die();
    this.showWarnings();
  }
}
