import * as THREE from 'three';
import { angleDiff, clamp, rand } from '../core/util.js';
import {
  COLLECTOR_AI, COLLECTOR_BASH, COLLECTOR_BOLT, COLLECTOR_CHARGE, COLLECTOR_PROFILE, COLLECTOR_RELOAD, COLLECTOR_SHIELD, COLLECTOR_SPIN,
  COLLECTOR_VOLLEY,
} from '../data/collector.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { COLLECTOR_CLIPS, clipDuration, collectorMotionAt, collectorStance, mixCollector, poseCollector } from './collectorMotion.js';
import { Enemy } from './enemy.js';
import { makeAimLine, muzzleOf } from './models.js';
import { makeWarning } from './ronin.js';

const FADE = 0.09;        // 兩個動作之間的銜接時間
const SPARK_GAP = 0.05;   // 一次散彈只響一聲
const SPARK = 0x9fc0dc;
const MIN_BOLTS = COLLECTOR_VOLLEY.shots.length;
const STRIKES = { bash: COLLECTOR_BASH, spin: COLLECTOR_SPIN };

const flatDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * 徵收官歐德。act 是目前的動作，沒有動作時舉盾走近、找下一招：
 *  volley（架盾連射）、bash（盾擊接射擊）、spin（迴身掃盾）、reload（裝填）
 *  windup → charge（舉盾衝鋒）→ 追到就 bash，衝過頭就 skid
 * 大盾擋住正面的遠程與近戰（blocks），act.open 是盾牌擋不住的時段。
 */
export class Collector extends Enemy {
  constructor(raid, pos) {
    super(raid, 'collector', pos, 'witch', COLLECTOR_PROFILE);
    this.name = BOSSES.collector.name;
    this.isBoss = true;
    this.act = null;
    this.bolts = COLLECTOR_BOLT.mag;
    this.gapT = 0;       // 下一次出招前還要走動多久
    this.flankT = 0;     // 目標在側後方待了多久
    this.bashAt = 0;     // 以下都是可以再次使用的時間
    this.chargeAt = 0;
    this.spinAt = 0;
    this.sparkAt = 0;
    this.chasing = false; // 正在跑步追擊
    this.alertAnim = 0;
    this.fade = null;
    this.warnings = { bash: makeWarning(COLLECTOR_BASH), spin: makeWarning(COLLECTOR_SPIN) };
    this.aimLine = makeAimLine();
    raid.scene.add(...Object.values(this.warnings), this.aimLine);
  }

  makeModel() {
    const mesh = makeBossModel('collector');
    // 演出不會呼叫 poseBody，借用模型時靠這個拿好盾牌
    mesh.userData.ownPose = ({ time, moving, running }) =>
      poseCollector(mesh, collectorStance({ moving, running }, mesh.userData.gait), { time, stepping: moving });
    return mesh;
  }
  /** 瞄準線由這個類別自己畫，不用弩的預設預警。 */
  buildAttackWarnings() {}

  get guard() { return this.t.guard; }
  get noBackstab() { return true; }
  /** 刀槍與法術都打不斷他的動作。 */
  stagger() {}

  /** 不躲掩體，直接舉盾過去查看。 */
  reactToShot(from) { if (this.canReactToShot) this.enterSearch(from); }

  /** 交戰中被打到時不會瞬間轉身，繞背才有意義。 */
  onAttacked(attacker, blocked) {
    const { yaw } = this, fighting = this.state === 'combat';
    super.onAttacked(attacker, blocked);
    if (fighting) this.yaw = yaw;
  }

  // ---------- 大盾 ----------
  /** 從 from 來的攻擊會不會被大盾擋下。 */
  blocks(from) {
    const a = this.act;
    if (a?.open && a.t >= a.open[0] && a.t < a.open[1]) return false;
    return Math.abs(angleDiff(this.yaw, this.yawTo(from))) <= COLLECTOR_SHIELD.arc / 2;
  }

  blocked(attacker) {
    this.onAttacked(attacker, true);
    if (this.raid.elapsed < this.sparkAt) return;
    this.sparkAt = this.raid.elapsed + SPARK_GAP;
    this.raid.enemySound(this, 'block');
  }

  /** 遠程攻擊碰到身體時由 Raid 詢問，回傳 'block' 表示被大盾擋下。 */
  interceptRanged(shooter, from) {
    if (!this.blocks(from)) return null;
    this.blocked(shooter);
    return 'block';
  }

  /** 近戰碰到身體時由 Raid 詢問，回傳 true 表示這一擊落空。 */
  evadeMelee(attacker) {
    if (!this.blocks(attacker.pos)) return false;
    const yaw = this.yawTo(attacker.pos);
    this.raid.effects.impact(new THREE.Vector3(this.pos.x + Math.sin(yaw) * 0.8, this.pos.y + 1, this.pos.z + Math.cos(yaw) * 0.8), SPARK);
    this.blocked(attacker);
    return true;
  }

  // ---------- 判斷 ----------
  /** 看得到目標，中間也沒有擋得住弩箭的掩體。 */
  get exposed() {
    const t = this.target;
    return !!t?.alive && this.sees && !this.raid.world.coverBetween(this.pos.x, this.pos.z, t.pos.x, t.pos.z);
  }

  /** 弩口偏在身側，擦到轉角也會被擋，架盾前先確認這條線射得到。 */
  get lineClear() {
    const { raid, target } = this, { world } = raid, yaw = this.yawTo(target.pos), m = muzzleOf(this.pos, yaw), aim = raid.aimHeightFor(this);
    const dx = Math.sin(yaw), dz = Math.cos(yaw), d = Math.max(0, flatDist(m, target.pos) - 0.4);
    return world.shotDist(m.x, m.y, m.z, dx, raid.slopeTo(m, aim.x, aim.y, aim.z), dz, d) >= d - 0.01 &&
      world.coverDist(m.x, m.z, dx, dz, d, this.pos.x, this.pos.z) >= d;
  }

  /** 走得到 to 的直線路徑。 */
  straightTo(to, radius = this.radius) {
    const { world } = this.raid;
    return !world.bigGap(this.pos.y, to.y) && world.clearPath(this.pos, to, radius);
  }

  /** 目標偏離正面的角度。 */
  offset() { return Math.abs(angleDiff(this.yaw, this.yawTo(this.lastKnown))); }

  setAct(act) {
    if (this.motion) this.fade = { from: this.motion, t: 0 };
    if (act) act.t = 0;
    this.act = act;
    this.path = [];
    this.repathT = 0;
  }

  play(kind, extra) { this.setAct({ kind, clip: COLLECTOR_CLIPS[kind], ...extra }); }

  idle(gap = rand(...COLLECTOR_AI.gap)) {
    this.gapT = gap;
    this.setAct(null);
  }

  doCombat(dt) {
    const { target, raid: { elapsed: now } } = this;
    if (this.sees && target) this.lastKnown.copy(target.pos);
    const d = flatDist(this.lastKnown, this.pos), flanked = this.sees && d <= COLLECTOR_SPIN.near && this.offset() > COLLECTOR_SPIN.side;
    this.flankT = flanked ? this.flankT + dt : Math.max(0, this.flankT - dt);
    if (this.act) { this.advance(dt, this.act); return; }
    this.gapT -= dt;
    if (flanked && this.flankT >= COLLECTOR_SPIN.after && now >= this.spinAt && this.straightTo(target.pos, 0.1)) { this.startSpin(); return; }
    if (!this.exposed) { this.pursue(dt); return; }

    const wasChasing = this.chasing;
    this.chasing = false;
    this.lostT = 0;
    this.face(this.yawTo(target.pos), dt, COLLECTOR_AI.turn);
    const off = this.offset();
    if (d <= COLLECTOR_BASH.start && off <= COLLECTOR_BASH.front && now >= this.bashAt && this.straightTo(target.pos, 0.1)) { this.startBash(); return; }
    if (this.bolts < MIN_BOLTS) { this.startReload(); return; }
    const healing = !!(target.heal || target.field?.heal);
    if (d >= COLLECTOR_CHARGE.near && off < 0.5 && (healing || (now >= this.chargeAt && (wasChasing || d > COLLECTOR_CHARGE.far))) && this.straightTo(target.pos)) {
      this.play('windup');
      this.raid.enemySound(this, 'rush');
      return;
    }
    const V = COLLECTOR_VOLLEY;
    if (this.gapT <= 0 && d >= V.near && d <= V.far && off < 0.35 && this.lineClear) { this.play('volley', { fired: 0, aim: null }); return; }
    if (d > COLLECTOR_AI.stop) this.chase(dt, target.pos, this.t.speed);
  }

  /** 目標躲起來了：先舉盾走過去，太久就用跑的。 */
  pursue(dt) {
    this.lostT += dt;
    this.chasing ||= this.lostT >= COLLECTOR_AI.hide;
    if (this.sees) this.face(this.yawTo(this.lastKnown), dt, COLLECTOR_AI.turn);
    const arrived = this.chase(dt, this.lastKnown, this.chasing ? this.t.run : this.t.speed);
    if (this.sees || (!arrived && this.lostT <= COLLECTOR_AI.giveUp)) return;
    this.chasing = false;
    if (this.bolts < COLLECTOR_BOLT.mag) this.startReload();
    else this.enterSearch(this.lastKnown, true);
  }

  advance(dt, a) {
    a.t += dt;
    switch (a.kind) {
      case 'volley': this.advanceVolley(dt, a); break;
      case 'windup':
        this.face(this.yawTo(this.lastKnown), dt, COLLECTOR_AI.turn);
        if (a.t >= COLLECTOR_CHARGE.windup) this.setAct({ kind: 'charge' });
        break;
      case 'charge': this.advanceCharge(dt, a); break;
      case 'skid': if (a.t >= clipDuration(a.clip)) this.idle(); break;
      case 'bash': this.advanceBash(dt, a); break;
      case 'spin': this.advanceStrike(dt, a, COLLECTOR_SPIN); if (a.t >= COLLECTOR_SPIN.end) this.idle(); break;
      case 'reload': this.advanceReload(dt, a); break;
    }
  }

  // ---------- 弩 ----------
  /** 瞄準點：看得到就對準身體，看不到就打最後看到的位置。 */
  aimSpot() {
    return this.sees && this.target?.alive ? this.raid.aimHeightFor(this).clone() : this.lastKnown.clone().setY(this.lastKnown.y + 1);
  }

  /** 朝 yaw 射出一支箭。spot 決定上下角度。 */
  shoot(yaw, spot) {
    this.bolts--;
    this.raid.fireProjectile(this, false, muzzleOf(this.pos, yaw), yaw, COLLECTOR_BOLT.spread, { ...COLLECTOR_BOLT, type: 'bolt', aim: spot });
  }

  /** 盾牌插地後身體不再轉動，只有弩在射界內對準目標目前的位置，每支箭射出前才鎖定。 */
  advanceVolley(dt, a) {
    const V = COLLECTOR_VOLLEY;
    if (a.t < V.plant) this.face(this.yawTo(this.lastKnown), dt, COLLECTOR_AI.turn);
    else if (!a.planted) {
      a.planted = true;
      this.raid.effects.dust(this.pos);
      this.raid.enemySound(this, 'impact');
    }
    const next = V.shots[a.fired];
    if (next != null) {
      a.locked = a.aim != null && a.t >= next - V.lock;
      if (!a.locked) {
        a.aim = clamp(angleDiff(this.yaw, this.yawTo(this.lastKnown)), -V.arc, V.arc);
        a.spot = this.aimSpot();
      }
      if (a.t >= next) {
        a.fired++;
        this.shoot(this.yaw + a.aim, a.spot);
      }
    } else a.locked = false;
    if (a.t >= V.end) this.idle();
  }

  startReload() {
    this.play('reload');
    this.raid.enemySound(this, 'reload');
  }

  advanceReload(dt, a) {
    if (this.sees) this.face(this.yawTo(this.lastKnown), dt, COLLECTOR_RELOAD.turn);
    if (a.t < COLLECTOR_RELOAD.time) return;
    this.bolts = COLLECTOR_BOLT.mag;
    this.raid.enemySound(this, 'reload');
    this.idle(0.15);
  }

  // ---------- 衝鋒 ----------
  advanceCharge(dt, a) {
    const C = COLLECTOR_CHARGE, { world } = this.raid;
    this.running = true;
    this.face(this.yawTo(this.lastKnown), dt, C.turn);
    const d = flatDist(this.lastKnown, this.pos), off = this.offset();
    if (this.exposed && d <= COLLECTOR_BASH.start && off <= COLLECTOR_BASH.front && this.straightTo(this.target.pos, 0.1)) {
      this.chargeAt = this.raid.elapsed + C.cooldown;
      this.startBash();
      return;
    }
    const step = this.t.run * dt, { x, z } = this.pos;
    world.move(this.pos, Math.sin(this.yaw) * step, Math.cos(this.yaw) * step, this.radius);
    if (Math.random() < 0.3) this.raid.effects.dust(this.pos);
    const stuck = Math.hypot(this.pos.x - x, this.pos.z - z) < step * 0.4;
    if (!stuck && off <= C.pass && d > 0.6 && a.t < C.maxTime) return;
    this.chargeAt = this.raid.elapsed + C.cooldown;
    this.play('skid');
    this.raid.effects.dust(this.pos);
  }

  // ---------- 盾牌攻擊 ----------
  startBash() {
    this.bashAt = this.raid.elapsed + COLLECTOR_BASH.missEnd + COLLECTOR_BASH.cooldown;
    this.play('bash', { hits: new Set(), moved: 0, shot: false });
    this.raid.enemySound(this, 'rush');
  }

  startSpin() {
    this.flankT = 0;
    this.spinAt = this.raid.elapsed + COLLECTOR_SPIN.end + COLLECTOR_SPIN.cooldown;
    this.play('spin', { hits: new Set(), anchor: this.pos.clone(), open: [COLLECTOR_SPIN.open, COLLECTOR_SPIN.end] });
    this.raid.enemySound(this, 'rush');
  }

  advanceBash(dt, a) {
    const B = COLLECTOR_BASH;
    if (a.t < B.lock) this.face(this.yawTo(this.lastKnown), dt, COLLECTOR_AI.turn);
    else a.anchor ??= this.pos.clone(); // 判定從出招位置算起
    const dash = clamp((a.t - B.hit) / B.active, 0, 1) * B.lunge;
    if (dash > a.moved) {
      this.raid.meleeLunge(this, false, this.yaw, dash - a.moved);
      a.moved = dash;
      this.raid.effects.dust(this.pos);
    }
    // 判定跟著盾牌往前推，被牆擋住就打不到後面
    this.advanceStrike(dt, a, a.anchor ? { ...B, range: flatDist(this.pos, a.anchor) + B.reach } : B);
    if (this.dead) return;
    const missed = !a.hits.size;
    if (missed && a.t >= B.hit + B.active && !a.open) {
      a.open = [B.miss, B.missEnd];
      a.clip = COLLECTOR_CLIPS.bashMiss;
    }
    if (!a.shot && a.t > B.hit + B.active && this.bolts > 0) {
      a.locked = a.spot != null && a.t >= B.shot - B.shotLock;
      if (!a.locked) {
        this.face(this.yawTo(this.lastKnown), dt, B.turn);
        a.spot = this.aimSpot();
        a.aim = 0;
      }
      if (a.t >= B.shot) {
        a.shot = true;
        a.locked = false;
        this.shoot(this.yaw, a.spot);
      }
    }
    if (a.t >= (missed ? B.missEnd : B.end)) this.idle();
  }

  /** 判定持續期間每幀檢查，每名目標只會中一次。 */
  advanceStrike(dt, a, move) {
    const { raid } = this, { world } = raid;
    if (a.t < move.hit) { raid.warnMercenariesOfMelee(this, move, move.hit - a.t, a); return; }
    if (!a.struck) {
      a.struck = true;
      if (move.arc) raid.effects.slash(a.anchor, this.yaw, move, 0xe8c890, 1);
      raid.enemySound(this, 'swing');
    } else if (a.t >= move.hit + move.active) return;
    const from = a.anchor;
    for (const t of raid.targetsFor(this, from)) {
      if (a.hits.has(t) || t.invuln || t.airborne || world.bigGap(from.y, t.pos.y) || !raid.meleeReach({ pos: from }, t, move, this.yaw) ||
        !world.hasLOS(from.x, from.z, t.pos.x, t.pos.z, from.y)) continue;
      a.hits.add(t);
      const hit = raid.hitTarget(t, move.damage, this, from, { kind: 'melee', pen: move.pen });
      raid.effects.impact(new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z), hit ? raid.hitColor(false) : 0x9a9a9a);
      if (!hit) continue;
      raid.enemySound(this, 'impact', t.pos);
      raid.knockFrom(t, t.pos.x - from.x, t.pos.z - from.z, move.knock);
    }
  }

  // ---------- 畫面 ----------
  updateAimLine() {
    const a = this.act, line = this.aimLine;
    line.visible = !this.dead && a?.spot != null && a.aim != null && (a.kind === 'volley' ? a.fired < COLLECTOR_VOLLEY.shots.length : !a.shot);
    if (!line.visible) return;
    const yaw = this.yaw + a.aim, m = muzzleOf(this.pos, yaw), slope = this.raid.slopeTo(m, a.spot.x, a.spot.y, a.spot.z);
    const dx = Math.sin(yaw), dz = Math.cos(yaw), thick = a.locked ? 1.8 : 1;
    const length = Math.max(0.01, this.raid.world.shotDist(m.x, m.y, m.z, dx, slope, dz, COLLECTOR_BOLT.range));
    line.scale.set(thick, thick, Math.hypot(length, slope * length));
    line.rotation.set(-Math.atan(slope), yaw, 0, 'YXZ');
    line.position.set(m.x + dx * length / 2, m.y + slope * length / 2, m.z + dz * length / 2);
    line.material.opacity = a.locked ? 0.9 : 0.45;
  }

  updateWarnings() {
    const a = this.act;
    for (const [kind, warning] of Object.entries(this.warnings)) {
      const move = STRIKES[kind];
      warning.visible = !this.dead && a?.kind === kind && a.t < move.hit + move.active;
      if (!warning.visible) continue;
      const { x, y, z } = a.anchor ?? this.pos;
      warning.position.set(x, y + 0.07, z);
      warning.rotation.y = this.yaw;
      warning.material.opacity = a.struck ? 0.6 : 0.15 + 0.3 * a.t / move.hit;
    }
  }

  update(dt) {
    super.update(dt);
    this.updateWarnings();
  }

  /** 出招用地面範圍與紅線提示，不套用全身閃白。 */
  attackWarn() { return 0; }
  attackMotion() { return null; }

  poseBody(dt, pose, attackMotion, moving) {
    const a = this.act, running = moving && this.running, time = this.raid.elapsed + this.animT0;
    const alert = this.watching || this.state !== 'patrol' ? 1 : 0;
    this.alertAnim += (alert - this.alertAnim) * (1 - Math.exp(-9 * dt));
    let motion = a?.clip ? collectorMotionAt(a.clip, a.t) : collectorStance({ moving, running, alert: this.alertAnim }, this.mesh.userData.gait);
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t < FADE) {
        const { shotAge } = motion;
        motion = { ...mixCollector(this.fade.from, motion, this.fade.t / FADE), shotAge };
      } else this.fade = null;
    }
    poseChibi(this.mesh, { time, moving: moving ? 1 : 0, running });
    poseCollector(this.mesh, motion, { time, aim: a?.kind === 'volley' ? a.aim ?? 0 : 0, stepping: moving && !a?.clip });
    // 轉完一圈和沒轉一樣，銜接下一個動作時才不會倒轉回來
    this.motion = { ...motion, whirl: angleDiff(0, motion.whirl) };
  }

  /** 倒下時大盾脫手，平躺在身前的地上。 */
  dropShield() {
    const { shield } = this.mesh.userData, { world, scene } = this.raid;
    this.clip.untrack(shield);
    scene.attach(shield);
    const x = this.pos.x + Math.sin(this.yaw) * 1.1, z = this.pos.z + Math.cos(this.yaw) * 1.1;
    shield.position.set(x, world.walkHeightAt(x, z, this.pos.y) + 0.1, z);
    shield.rotation.set(-Math.PI / 2, 0, this.yaw + 0.5, 'YXZ');
    shield.updateMatrixWorld(true);
  }

  die() {
    this.act = null;
    const { inner, head, feet } = this.mesh.userData;
    for (const part of [inner, head, feet]) part.quaternion.identity();
    super.die();
    this.dropShield();
    this.updateAimLine();
    this.updateWarnings();
  }
}
