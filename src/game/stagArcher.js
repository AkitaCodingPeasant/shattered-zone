import * as THREE from 'three';
import { angleDiff, clamp, rand } from '../core/util.js';
import { STAG_AI, STAG_PROFILE, STAG_SHOT, STAG_SLIDE, STAG_VOLLEY } from '../data/stagArcher.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { Enemy } from './enemy.js';
import { makeAimLine, muzzleOf } from './models.js';

const SLIDE_TURNS = [0, 0.6, -0.6, 1.2, -1.2]; // 滑退方向和正後方的夾角，前面的走不通才試後面的
const SILENT = ['projectile', () => {}];       // 同一輪只有第一支箭出聲
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * 風行者・凱隆：獵團的遠程 Boss。在中距離滑步橫移、偶爾單射，每隔幾秒站定連放兩輪大角度散射，
 * 第二輪補第一輪的空隙，收勢時是破綻。被逼近會滑退，連滑兩次後要休息。
 * act 是目前的動作 { kind: 'shot' | 'volley' | 'recover' | 'slide', t, … }，沒有動作時只橫移。
 */
export class StagArcher extends Enemy {
  constructor(raid, pos, site) {
    // 獵團平時和玩家中立，模擬時直接開打
    super(raid, 'stagArcher', pos, 'tribe', site?.simulationOnly ? { ...STAG_PROFILE, attacks: { player: true } } : STAG_PROFILE);
    this.name = BOSSES.stagArcher.name;
    this.isBoss = true;
    this.ward = null;       // 護送對象 { pos }，沒有就守著出生點
    this.act = null;
    this.side = Math.random() < 0.5 ? 1 : -1;
    this.flipT = 0;
    this.gapT = 0;          // 下一次出手前還要多久
    this.volleyT = 0;
    this.slides = 0;        // 已經連滑幾次
    this.slideT = 0;        // 多久後可以再滑
    this.returning = false;
    this.warnings = Object.fromEntries(Array.from({ length: STAG_VOLLEY.count }, (_, i) => [i, makeAimLine()]));
    raid.scene.add(...Object.values(this.warnings));
  }

  makeModel() { return makeBossModel('stagArcher', BOSSES.stagArcher.weaponLook); }
  /** 紅線由 warnings 畫，不用一般射手的瞄準線 */
  buildAttackWarnings() {}

  get anchor() { return this.ward?.pos ?? this.home; }
  get aimingWhileMoving() { return this.state === 'combat' && this.sees; }
  /** 拉弓進度，給姿勢與弓弦動畫用 */
  get drawK() {
    const a = this.act;
    if (a?.kind === 'shot') return clamp(a.t / STAG_SHOT.draw, 0, 1);
    if (a?.kind !== 'volley') return 0;
    return clamp(a.wave ? (a.t - STAG_VOLLEY.windup) / STAG_VOLLEY.second : a.t / STAG_VOLLEY.windup, 0, 1);
  }
  attackWarn() { return 0; }

  // ---------- 狀態 ----------
  enterCombat() {
    if (this.state !== 'combat') {
      this.gapT = rand(0.3, 0.7);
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
    super.stagger(time);
  }

  // ---------- 戰鬥 ----------
  doCombat(dt) {
    const t = this.target;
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
    this.face(yaw, dt, STAG_AI.turn);
    if (d < STAG_SLIDE.near && this.trySlide(yaw)) return;
    const covered = world.coverBetween(this.pos.x, this.pos.z, t.pos.x, t.pos.z);
    if (covered || d > STAG_AI.far + 4) { this.chase(dt, t.pos, this.t.run); return; }
    this.path = [];
    this.glide(dt, yaw, d);
    if (Math.abs(angleDiff(this.yaw, yaw)) > 0.3) return;
    if (this.volleyT <= 0 && d <= STAG_VOLLEY.range) this.act = { kind: 'volley', t: 0, wave: 0, yaw };
    else if (this.gapT <= 0) this.act = { kind: 'shot', t: 0, yaw };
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
    this.act = { kind: 'slide', t: 0, yaw: yaw + Math.PI + turn };
    this.raid.effects.dust(this.pos);
    this.raid.enemySound(this, 'rush');
    return true;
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
  shot(dt, a) {
    if (!this.sees || !this.target) { this.act = null; return; }
    const want = this.yawTo(this.target.pos), S = STAG_SHOT;
    if (a.t < S.draw - S.lock) this.face(want, dt, STAG_AI.turn);
    this.glide(dt, want, flat(this.pos, this.target.pos), STAG_AI.glide * S.slow);
    if (a.t < S.draw) return;
    this.loose(this.yaw, S.shot);
    this.act = null;
    this.gapT = rand(...S.gap);
  }

  /** 這一輪每支箭和正面的夾角：第二輪落在第一輪的空隙 */
  offsets(wave) {
    const { count, arc } = STAG_VOLLEY, step = arc / (count - 1);
    return Array.from({ length: count - wave }, (_, i) => (i + wave / 2) * step - arc / 2);
  }
  volley(dt, a) {
    const V = STAG_VOLLEY;
    if (!a.wave && a.t < V.lock && this.sees && this.target) a.yaw = this.yawTo(this.target.pos);
    this.face(a.yaw, dt, STAG_AI.turn * 2);
    if (a.t < V.windup + a.wave * V.second) return;
    this.yaw = a.yaw;
    this.looseFan(a.yaw, this.offsets(a.wave));
    if (a.wave) this.act = { kind: 'recover', t: 0 };
    else a.wave = 1;
  }
  recover(dt, a) {
    if (a.t < STAG_VOLLEY.end) return;
    this.act = null;
    this.volleyT = rand(...STAG_VOLLEY.cooldown);
    this.gapT = rand(...STAG_SHOT.gap);
  }

  loose(yaw, shot, sound) {
    const muzzle = muzzleOf(this.pos, this.yaw);
    this.raid.fireProjectile(this, false, muzzle, yaw, shot.spread, { ...shot, type: 'arrow', aim: this.aimSpot(), sound });
    this.recoilAnim = 1;
    return this.raid.projectiles.at(-1);
  }
  looseFan(yaw, offsets) {
    const arrows = offsets.map((o, i) => [yaw + o, this.loose(yaw + o, STAG_VOLLEY.shot, i ? SILENT : undefined)]);
    // 貼身時箭還沒散開：每個人只留最接近的幾支，其餘放過他
    for (const t of this.raid.targetsFor(this, null)) {
      if (flat(this.pos, t.pos) > 6) continue;
      const at = this.yawTo(t.pos);
      arrows.sort(([a], [b]) => Math.abs(angleDiff(at, a)) - Math.abs(angleDiff(at, b)));
      for (const [, p] of arrows.slice(STAG_VOLLEY.maxHits)) p.evadedBy ??= t;
    }
  }
  /** 瞄準高度：對手的胸口 */
  aimSpot() {
    const p = this.sees && this.target ? this.target.pos : this.lastKnown;
    return new THREE.Vector3(p.x, p.y + 1, p.z);
  }

  // ---------- 畫面 ----------
  update(dt) {
    super.update(dt);
    if (this.state !== 'combat') this.act = null;
    this.showWarnings(this.dead ? null : this.act);
  }
  showWarnings(a) {
    const lines = Object.values(this.warnings);
    for (const line of lines) line.visible = false;
    if (a?.kind !== 'shot' && a?.kind !== 'volley') return;
    const from = muzzleOf(this.pos, this.yaw), k = this.drawK, spot = this.aimSpot();
    const single = a.kind === 'shot', { range } = (single ? STAG_SHOT : STAG_VOLLEY).shot, base = single ? this.yaw : a.yaw;
    const slope = this.raid.slopeTo(from, spot.x, spot.y, spot.z);
    (single ? [0] : this.offsets(a.wave)).forEach((offset, i) => {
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
    this.showWarnings(null);
    super.die();
  }
}
