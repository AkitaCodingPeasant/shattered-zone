import * as THREE from 'three';
import { playLayers } from '../core/audio.js';
import { BARREL_CLANG, PARRY_CLANG } from '../data/meleeSounds.js';
import { angleDiff, pick } from '../core/util.js';
import {
  RONIN_CHASE, RONIN_ENRAGE, RONIN_FLANK, RONIN_FOCUS, RONIN_GUARD, RONIN_MOVES, RONIN_OPENERS, RONIN_PARRY, RONIN_PRESS, RONIN_PROFILE, RONIN_RETREAT, RONIN_SNIPE, RONIN_STEP, RONIN_VOLLEY, RONIN_WAVE,
} from '../data/ronin.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { Enemy } from './enemy.js';
import { makeAimLine } from './models.js';
import {
  attachRoninGun, blendRoninPose, captureRoninPose, poseRonin, poseRoninDraw, poseRoninGuard, RONIN_SWING, roninSnipeAt, roninStrikeAt, roninVolleyAt,
} from './roninMotion.js';
import { PENALTY as RONIN_PENALTY, RoninEffects } from './roninEffects.js';

const TARGET_MARGIN = 0.2; // 判定比地面預警多容許的身體寬度
const SWEEP_TIME = 0.3;    // 甩刀動作長度，和玩家的刀返一致
const FADE = { parry: 0.05, gun: 0.06, attack: 0.05, flank: 0.04, retreat: 0.04, snipe: 0.06 };

/** 地面預警：+z 朝前，扇形可以留出貼身的安全區。 */
export function makeWarning({ inner = 0, range, arc, width }) {
  const geometry = width
    ? new THREE.PlaneGeometry(width, range).rotateX(-Math.PI / 2).translate(0, 0, range / 2)
    : new THREE.RingGeometry(Math.max(inner, 0.3), range, 40, 1, -Math.PI / 2 - arc / 2, arc).rotateX(-Math.PI / 2);
  const warning = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0xff3a28, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide,
  }));
  warning.renderOrder = 5;
  warning.visible = false;
  return warning;
}

/**
 * 浪人利西昂。act 是目前的動作，沒有動作時走向玩家：
 *  走近時 flank（無敵墊步繞側）→ attack
 *  近戰打到他時可能 retreat（無敵墊步後撤）→ snipe（紅線單發）→ run
 *  parry（彈反）→ gun（三連射）→ run（追擊）⇄ step（墊步）→ attack（刀招）→ 走路
 *  走路時看到對手治療會直接 run
 *  對手有兩名以上時（mobbed）：target 是主目標，只追他；rival 是剛才開火的人，彈反後朝他還擊，不追過去。
 *  主目標以外的人打斷不了刀招，改用左手槍管撥開（guard，和 act 同時進行）。所有人都追不到就 hide 躲到掩體後
 */
export class Ronin extends Enemy {
  constructor(raid, pos) {
    super(raid, 'ronin', pos, 'raider', RONIN_PROFILE);
    this.name = BOSSES.ronin.name;
    this.isBoss = true;
    this.act = null;
    this.cooldown = 0;
    this.stepSide = 1;
    this.flankAt = 0; // 可以再次繞側的時間
    this.rival = null;
    this.barrel = null;
    this.known = new Map();   // 對手 → 最後一次看到或被他打的時間
    this.givenUp = new Map(); // 追不到的對手 → 何時可以再選他
    this.pursuit = null;      // { target, best 最近距離, t 多久沒拉近 }
    this.volleyAt = 0;        // 圍攻時可以再次停下來還擊的時間
    this.shotAt = -99;        // 最後一次有子彈打來的時間
    this.pressFrom = 0;       // 這一波不間斷的射擊從何時開始
    this.fade = null;
    this.warnings = Object.fromEntries(Object.entries(RONIN_MOVES).map(([id, move]) => [id, makeWarning(move)]));
    this.aimLine = makeAimLine();
    raid.scene.add(...Object.values(this.warnings), this.aimLine);
    this.fx = new RoninEffects(raid, this.mesh);
  }

  makeModel() {
    const model = makeBossModel('ronin');
    attachRoninGun(model); // 開場就掛上，讓視野裁切與著色器預熱都涵蓋火槍
    return model;
  }

  /** 繞側與後撤途中刀槍與法術都打不到。 */
  get invuln() { return this.act?.kind === 'flank' || this.act?.kind === 'retreat'; }

  /** 失去一定生命後強化：刀招更痛，刀光帶黑色。 */
  get enraged() { return this.maxHp - this.hp >= RONIN_ENRAGE.lost * this.hpMul; }

  get aimDuration() { return RONIN_SNIPE.fire; }

  /** 刀槍都打不斷他的動作。 */
  stagger() {}

  // ---------- 主目標 ----------
  /** 最近還有兩名以上對手在場。單挑時所有仇恨規則都不啟用。 */
  get mobbed() {
    let count = 0;
    for (const [o, at] of this.known) {
      if (!o.alive || this.raid.elapsed - at > RONIN_FOCUS.memory) this.known.delete(o);
      else count++;
    }
    return count > 1;
  }

  distTo(o) { return Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z); }

  scan() {
    super.scan();
    const now = this.raid.elapsed;
    this.foes = this.raid.actors.filter((o) => this.hostileTo(o) && this.canSee(o)).sort((a, b) => this.distTo(a) - this.distTo(b));
    for (const o of this.foes) this.known.set(o, now);
    // 出招與彈反途中不換人
    if (this.mobbed && (!this.act || this.act.kind === 'run')) this.pickTarget();
  }

  /** 追最近的人；目前的主目標要遠很多才換。放棄過的人先跳過，全都放棄時維持原樣。 */
  pickTarget() {
    const usable = this.foes.filter((o) => !(this.givenUp.get(o) > this.raid.elapsed)), [nearest] = usable;
    if (!nearest || nearest === this.target) return;
    if (usable.includes(this.target) && this.distTo(nearest) >= this.distTo(this.target) * RONIN_FOCUS.closer) return;
    this.target = nearest;
    this.sees = true;
    this.lastKnown.copy(nearest.pos);
    this.path = [];
  }

  /** 追趕時每幀呼叫：太久沒拉近距離就放棄，改追別人；沒有別人可追就躲起來。回傳 true 表示已換成其他動作。 */
  trackPursuit(dt) {
    const { target } = this, { stall, gain, ignore } = RONIN_FOCUS;
    if (!target?.alive || !this.mobbed) { this.pursuit = null; return false; }
    const d = this.distTo(target);
    if (this.pursuit?.target !== target || d < this.pursuit.best - gain) this.pursuit = { target, best: d, t: 0 };
    else this.pursuit.t += dt;
    if (this.pursuit.t < stall) return false;
    this.pursuit = null;
    this.givenUp.set(target, this.raid.elapsed + ignore);
    this.pickTarget();
    return this.target === target && this.startHide();
  }

  startHide() {
    const { world } = this.raid, { foes } = this;
    this.givenUp.clear();
    if (!foes.length) return false;
    const exposed = (point) => foes.some((o) => !world.shelteredFrom(o.pos, point));
    if (!exposed(this.pos)) return false;
    const path = world.findCoverPath(this.pos, foes[0].pos, this.radius, RONIN_FOCUS.hideRange, { taken: exposed });
    if (!path?.length) return false;
    this.setAct({ kind: 'hide', t: 0 });
    this.path = path;
    return true;
  }

  advanceHide(dt, a) {
    a.t += dt;
    if (this.path.length) this.followPath(dt, this.t.run, this.path.length === 1 ? 0.05 : undefined);
    else this.face(this.yawTo(this.lastKnown), dt, 7);
    const near = this.foes.find((o) => o.alive && this.distTo(o) <= RONIN_FOCUS.pounce);
    if (near) { this.target = near; this.lastKnown.copy(near.pos); }
    if (near || a.t >= RONIN_FOCUS.hide) this.setAct(null);
  }

  reactToShot(from) {
    if (this.canReactToShot) this.enterSearch(from);
  }

  setAct(act) {
    if (this.pose) this.fade = { from: this.pose, t: 0, dur: FADE[act?.kind] ?? 0.12 };
    this.pose = null;
    this.act = act;
    this.jumpY = null; // 後跳中途被打斷就落回地面
    this.path = [];
    this.repathT = 0;
  }

  /**
   * 遠程攻擊碰到身體時由 Raid 詢問。
   * 回傳 'deflect' 彈開、'evade' 穿過去，null 表示槍擊的破綻中，照常受傷。
   */
  interceptRanged(shooter, from) {
    const kind = this.act?.kind, now = this.raid.elapsed;
    if (now - this.shotAt > RONIN_PRESS.gap) this.pressFrom = now;
    this.shotAt = now;
    if (kind === 'gun' && this.act.t < RONIN_VOLLEY.open) return null;
    if (kind === 'snipe' && this.act.fired) return null;
    this.known.set(shooter, now);
    this.onAttacked(shooter);
    if (kind === 'attack' && this.target?.alive && shooter !== this.target) { this.guardWithBarrel(from); return 'deflect'; }
    const { mobbed } = this;
    if (!mobbed || !this.target?.alive) {
      this.target = shooter;
      this.lastKnown.copy(shooter.pos);
    }
    if (kind === 'run') { this.startStep(); return 'evade'; }
    if (kind === 'step') {
      // 同一發散彈的其他彈丸不另外排下一次墊步。
      if (this.act.t > 0) this.act.again = true;
      return 'evade';
    }
    this.rival = shooter;
    if (kind !== 'parry') this.setAct({ kind: 'parry', since: 0 });
    this.act.since = 0;
    if (now - this.pressFrom >= RONIN_PRESS.after) this.act.press ??= { t: 0, fired: 0 };
    this.act.yaw = this.yawTo(from);
    this.raid.enemySound(this, 'parry', this.pos, (vol, pan) => playLayers(PARRY_CLANG, vol * 1.6, pan));
    return 'deflect';
  }

  /** 出刀途中用左手的槍管撥開。刀正在揮出時不加手部動作，看起來是刀光劈開的。 */
  guardWithBarrel(from) {
    const { hit, active } = RONIN_MOVES[this.act.id], { t } = this.act, yaw = this.yawTo(from), old = this.barrel;
    if (t <= hit - RONIN_SWING || t >= hit + active) {
      // 手還舉著就反方向再撥一次，不必重新抬手
      this.barrel = { t: old ? Math.min(old.t, RONIN_GUARD.raise) : 0, turn: angleDiff(this.yaw, yaw), swing: old ? -old.swing : 1, low: this.act.id === 'thrust' };
    }
    this.raid.effects.impact(new THREE.Vector3(this.pos.x + Math.sin(yaw) * 0.6, this.pos.y + 1.1, this.pos.z + Math.cos(yaw) * 0.6), 0xffd27a);
    this.raid.enemySound(this, 'parry', this.pos, (vol, pan) => playLayers(BARREL_CLANG, vol * 1.3, pan));
  }

  /** 同一串點射還沒打完，或下一支箭快到了。 */
  moreIncoming() {
    if (this.rival?.alive && this.rival.weapon?.burstLeft > 0) return true;
    return this.raid.projectiles.some((p) => {
      if (p.stray || p.shooter !== this.rival) return false;
      const d = this.raid.rangedHitDist(p, p.dx, p.dz, p.slope, this);
      return d != null && d <= p.speed * RONIN_PARRY.lead;
    });
  }

  doCombat(dt) {
    if (this.act) { this.advance(dt, this.act); return; }
    this.cooldown = Math.max(0, this.cooldown - dt);
    const target = this.target;
    if (!target || !this.sees) {
      this.lostT += dt;
      const arrived = this.chase(dt, this.lastKnown, this.t.speed);
      if (arrived || this.lostT > 8) this.enterSearch(this.lastKnown, true);
      return;
    }
    this.lostT = 0;
    this.lastKnown.copy(target.pos);
    this.face(this.yawTo(target.pos), dt, 7);
    // 玩家與傭兵的治療狀態分別記在本人與 field；看到就衝上去打斷。
    if (this.trackPursuit(dt)) return;
    if (target.heal || target.field?.heal) { this.setAct({ kind: 'run', t: 0 }); return; }
    if (this.startFlank()) return;
    if (!this.canStrike()) this.chase(dt, target.pos, this.t.speed);
    else if (this.cooldown <= 0) this.startAttack(pick(RONIN_OPENERS));
  }

  canStrike() {
    const { pos, target, raid: { world } } = this;
    return !!target?.alive && Math.hypot(target.pos.x - pos.x, target.pos.z - pos.z) <= RONIN_CHASE.reach &&
      !world.bigGap(pos.y, target.pos.y) && world.clearPath(pos, target.pos, 0.1);
  }

  advance(dt, a) {
    switch (a.kind) {
      case 'parry': {
        a.since += dt;
        if (a.press) { this.advancePress(dt, a); break; }
        this.face(a.yaw, dt, RONIN_PARRY.turn);
        const waiting = a.since < RONIN_PARRY.maxWait && this.moreIncoming();
        if (a.since >= RONIN_PARRY.settle && !waiting) {
          if (this.mobbed && this.raid.elapsed < this.volleyAt) { this.setAct({ kind: 'run', t: 0 }); break; }
          this.volleyAt = this.raid.elapsed + RONIN_VOLLEY.duration + RONIN_FOCUS.volleyGap;
          this.yaw = this.yawTo(this.gunAim);
          this.setAct({ kind: 'gun', t: 0, fired: 0 });
          this.advanceVolley(0, this.act);
        }
        break;
      }
      case 'gun': this.advanceVolley(dt, a); break;
      case 'run': this.advanceRun(dt, a); break;
      case 'step': this.advanceStep(dt, a); break;
      case 'flank': this.advanceFlank(dt, a); break;
      case 'retreat': this.advanceRetreat(dt, a); break;
      case 'snipe': this.advanceSnipe(dt, a); break;
      case 'attack': this.advanceAttack(dt, a); break;
      case 'hide': this.advanceHide(dt, a); break;
    }
  }

  /** 還擊的對象：剛才開火的人，他死了就打主目標。 */
  get gunFoe() { return this.rival?.alive ? this.rival : this.target?.alive ? this.target : null; }
  get gunAim() { return this.gunFoe?.pos ?? this.lastKnown; }

  /** 朝還擊對象開一槍。瞄準高度由 Raid 依 target 計算，所以借用一下。 */
  shootBack(spread) {
    const { target } = this, { shot } = RONIN_VOLLEY;
    this.target = this.gunFoe ?? target;
    this.raid.fireHitscan(this, false, this.gunMuzzle(), this.yaw, spread, shot, 1);
    if (!this.dead && target?.alive) this.target = target;
  }

  /** 高壓：右手的刀繼續彈開來彈，左手一輪一輪連射。每輪瞄準剛才開火的人。 */
  advancePress(dt, a) {
    const { press } = a, { raise, cooldown, release } = RONIN_PRESS, { shots, interval, spread } = RONIN_VOLLEY;
    if (!press.fired) press.foe = this.gunFoe;
    this.rival = press.foe?.alive ? press.foe : this.rival;
    this.face(this.yawTo(this.gunAim), dt, RONIN_PARRY.turn);
    press.t += dt;
    while (press.fired < shots && press.t >= raise + press.fired * interval) {
      press.fired++;
      this.shootBack(spread);
      if (this.dead) return;
    }
    if (press.fired < shots) return;
    if (a.since >= release) {
      this.pressFrom = this.raid.elapsed;
      this.setAct(this.target?.alive ? { kind: 'run', t: 0 } : null);
    } else if (press.t >= raise + (shots - 1) * interval + cooldown) Object.assign(press, { t: raise, fired: 0 });
  }

  gunMuzzle() {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return new THREE.Vector3(this.pos.x + s * 0.9 - c * 0.18, this.pos.y + 1.05, this.pos.z + c * 0.9 + s * 0.18);
  }

  advanceVolley(dt, a) {
    const { shots, interval, duration, turn, spread } = RONIN_VOLLEY;
    a.t += dt;
    if (a.fired < shots) this.face(this.yawTo(this.gunAim), dt, turn);
    while (a.fired < shots && a.t >= a.fired * interval) {
      a.fired++;
      this.shootBack(spread);
      if (this.dead) return; // 玩家可能把子彈彈回來
    }
    if (a.t >= duration) this.setAct(this.target?.alive ? { kind: 'run', t: 0 } : null);
  }

  advanceRun(dt, a) {
    a.t += dt;
    if (this.trackPursuit(dt)) return;
    if (this.canStrike()) { this.startAttack(pick(RONIN_OPENERS)); return; }
    if (this.sees && this.target) {
      this.lastKnown.copy(this.target.pos);
      this.face(this.yawTo(this.lastKnown), dt, 12);
    }
    const arrived = this.chase(dt, this.lastKnown, this.t.run);
    if (a.t >= RONIN_CHASE.maxTime || !this.target?.alive || (arrived && !this.sees)) this.setAct(null);
  }

  startStep() {
    const time = this.act.t; // 墊步不重設追擊時間
    const near = this.pos.distanceTo(this.lastKnown) < RONIN_STEP.near;
    this.stepSide *= -1;
    const yaw = this.yawTo(this.lastKnown) + this.stepSide * (near ? RONIN_STEP.nearVeer : RONIN_STEP.veer);
    this.setAct({ kind: 'step', t: 0, runTime: this.act.runTime ?? time, dx: Math.sin(yaw), dz: Math.cos(yaw), again: false });
    this.raid.effects.dust(this.pos);
    this.raid.enemySound(this, 'rush');
  }

  advanceStep(dt, a) {
    const { dist, dur } = RONIN_STEP;
    const step = dist * Math.min(dt, dur - a.t) / dur;
    a.t += dt;
    this.running = true;
    this.face(this.yawTo(this.lastKnown), dt, 12);
    this.raid.world.move(this.pos, a.dx * step, a.dz * step, this.radius);
    if (a.t < dur) return;
    if (a.again) this.startStep();
    else this.setAct({ kind: 'run', t: a.runTime });
  }

  /** 玩家面向 yaw 時，身旁 side 側（1 右、-1 左）的落點，走不到或站不了回傳 null。 */
  flankSpot(side, yaw) {
    const { pos } = this.target, { world } = this.raid;
    // 面向 +z 時右手邊是 -x
    const spot = new THREE.Vector3(pos.x - Math.cos(yaw) * side * RONIN_FLANK.side, pos.y, pos.z + Math.sin(yaw) * side * RONIN_FLANK.side);
    spot.y = world.walkHeightAt(spot.x, spot.z, pos.y);
    return !world.bigGap(spot.y, pos.y) && world.clearPath(spot, pos, 0.1) ? spot : null;
  }

  startFlank() {
    const { pos, target, raid } = this, { near, far, bend, retry } = RONIN_FLANK;
    const d = Math.hypot(target.pos.x - pos.x, target.pos.z - pos.z);
    if (raid.elapsed < this.flankAt || d < near || d > far) return false;
    const first = Math.random() < 0.5 ? 1 : -1;
    for (const side of [first, -first]) {
      const spot = this.flankSpot(side, target.yaw);
      if (!spot) continue;
      // 第一步到半路並往外繞，第二步才切到身旁。
      const mid = pos.clone().lerp(spot, 0.5);
      const out = new THREE.Vector3(spot.x - target.pos.x, 0, spot.z - target.pos.z).normalize();
      mid.addScaledVector(out, bend);
      mid.y = raid.world.walkHeightAt(mid.x, mid.z, pos.y);
      if (!raid.world.clearPath(pos, mid, this.radius) || !raid.world.clearPath(mid, spot, this.radius)) continue;
      this.setAct({ kind: 'flank', side, facing: target.yaw, step: 0, t: 0, to: mid });
      this.showDodge();
      return true;
    }
    this.flankAt = raid.elapsed + retry;
    return false;
  }

  showDodge() {
    this.fx.kick(this.pos);
    this.fx.afterimage();
    this.raid.enemySound(this, 'rush');
  }

  advanceFlank(dt, a) {
    const { steps, dur, pause, maxStep, cooldown } = RONIN_FLANK, { raid, target } = this;
    const before = a.t;
    a.t += dt;
    this.running = true;
    if (target?.alive) this.face(this.yawTo(target.pos), dt, 20);
    const last = a.step === steps - 1;
    // 最後一步跟著玩家目前的位置修正落點；左右以觸發時的面向為準，玩家跟著轉身也不會繞到正面。
    if (last && target?.alive) a.to = this.flankSpot(a.side, a.facing) ?? a.to;
    const left = dur - before;
    if (left > 0) {
      const move = a.to.clone().sub(this.pos).setY(0).multiplyScalar(Math.min(1, dt / left)).clampLength(0, maxStep * dt / dur);
      raid.world.move(this.pos, move.x, move.z, this.radius);
    }
    if (before < dur / 2 && a.t >= dur / 2) this.fx.afterimage();
    if (!last) {
      if (a.t < dur + pause) return;
      Object.assign(a, { step: a.step + 1, t: 0, to: this.pos.clone() });
      this.showDodge();
      return;
    }
    if (a.t < dur) return;
    this.flankAt = raid.elapsed + cooldown;
    if (this.canStrike()) {
      this.yaw = this.yawTo(target.pos);
      this.startAttack(pick(RONIN_OPENERS));
    } else this.setAct(null);
  }

  /** 近戰碰到身體時由 Raid 詢問，回傳 true 表示後撤躲開這一擊。彈反後必定開槍，所以彈反與槍擊途中不後撤。 */
  evadeMelee(attacker) {
    const kind = this.act?.kind;
    this.known.set(attacker, this.raid.elapsed);
    if (!kind || kind === 'run' || kind === 'hide') this.target = attacker;
    if (kind === 'parry' || kind === 'gun' || kind === 'snipe' || Math.random() >= RONIN_RETREAT.chance) return false;
    this.onAttacked(attacker);
    this.target = attacker;
    this.lastKnown.copy(attacker.pos);
    const { patterns, dist } = RONIN_RETREAT, { world } = this.raid;
    const away = this.yawTo(attacker.pos) + Math.PI;
    const open = patterns.filter((angles) => {
      let from = this.pos;
      return angles.every((angle) => {
        const to = new THREE.Vector3(from.x + Math.sin(away + angle) * dist, from.y, from.z + Math.cos(away + angle) * dist);
        to.y = world.walkHeightAt(to.x, to.z, from.y);
        const clear = world.clearPath(from, to, this.radius);
        from = to;
        return clear;
      });
    });
    this.setAct({ kind: 'retreat', from: attacker, away, angles: pick(open.length ? open : patterns), step: 0, t: 0 });
    this.showDodge();
    return true;
  }

  advanceRetreat(dt, a) {
    const { dist, dur, pause } = RONIN_RETREAT;
    const before = a.t;
    a.t += dt;
    this.running = true;
    this.face(this.yawTo(a.from.pos), dt, 20);
    const share = (Math.min(a.t, dur) - Math.min(before, dur)) / dur;
    const yaw = a.away + a.angles[a.step];
    if (share > 0) this.raid.world.move(this.pos, Math.sin(yaw) * dist * share, Math.cos(yaw) * dist * share, this.radius);
    const last = a.step === a.angles.length - 1;
    if (a.t < (last ? dur : dur + pause)) return;
    if (last) {
      this.setAct({ kind: 'snipe', t: 0, slope: 0, fired: false });
      this.fx.flare(this.pos, RONIN_SNIPE.flash);
      this.raid.enemySound(this, 'reload');
      return;
    }
    a.step++;
    a.t = 0;
    this.showDodge();
  }

  advanceSnipe(dt, a) {
    const { lock, fire, end, turn, shot } = RONIN_SNIPE, { raid } = this;
    a.t += dt;
    if (a.t < lock) {
      if (this.sees && this.target) this.lastKnown.copy(this.target.pos);
      this.face(this.yawTo(this.lastKnown), dt, turn);
      const muzzle = this.gunMuzzle(), aim = raid.aimHeightFor(this);
      a.slope = raid.slopeTo(muzzle, aim.x, aim.y, aim.z);
    }
    if (!a.fired && a.t >= fire) {
      a.fired = true;
      raid.fireHitscan(this, false, this.gunMuzzle(), this.yaw, 0, shot, 1, null, a.slope);
      if (this.dead) return; // 玩家可能把子彈彈回來
    }
    if (a.t >= end) this.setAct(this.target?.alive ? { kind: 'run', t: 0 } : null);
  }

  /** 瞄準紅線：舉好槍才出現，到牆為止，鎖定方向後變粗變亮。 */
  updateAimLine() {
    const a = this.act?.kind === 'snipe' ? this.act : null, line = this.aimLine;
    line.visible = !this.dead && !!a && !a.fired && a.t >= RONIN_SNIPE.raised;
    this.aimT = line.visible ? a.t : null; // 傭兵依剩餘時間決定何時閃避
    if (!line.visible) return;
    const muzzle = this.gunMuzzle(), { slope } = a, locked = a.t >= RONIN_SNIPE.lock;
    const dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
    const length = Math.max(0.01, this.raid.world.shotDist(muzzle.x, muzzle.y, muzzle.z, dx, slope, dz, RONIN_SNIPE.shot.range));
    line.scale.set(locked ? 1.8 : 1, locked ? 1.8 : 1, Math.hypot(length, slope * length));
    line.rotation.set(-Math.atan(slope), this.yaw, 0, 'YXZ');
    line.position.set(muzzle.x + dx * length / 2, muzzle.y + slope * length / 2, muzzle.z + dz * length / 2);
    line.material.opacity = locked ? 0.9 : 0.5;
    this.raid.warnMercenariesOfGun(this, muzzle, this.yaw, slope, length);
  }

  /** 後撤落地時全身閃白光，提示接下來要開槍。 */
  attackWarn() {
    const a = this.act;
    return a?.kind === 'snipe' ? Math.max(0, 1 - a.t / RONIN_SNIPE.flash) : 0;
  }

  startAttack(id) { this.pursuit = null; this.setAct({ kind: 'attack', id, t: 0, anchor: null, hits: new Set() }); }

  advanceAttack(dt, a) {
    const move = RONIN_MOVES[a.id], { raid, target } = this;
    const before = a.t;
    a.t += dt;
    if (a.t < move.hit) {
      if (!target?.alive) return;
      if (a.t < move.lock) {
        this.face(this.yawTo(target.pos), dt, move.turn);
        if (move.backTo) this.adjustDistance(target, dt, move);
      }
      if (move.charge) this.charge(before, a, target, move.charge);
      if (move.hop) this.hop(before, a, move);
      if (before < move.ready && a.t >= move.ready) this.fx.glint(move.penalty);
      raid.warnOfMelee(this, move, move.hit - a.t, a);
      return;
    }
    if (!a.anchor) {
      a.anchor = this.pos.clone();
      this.jumpY = null;
      this.showStrike(a, move);
      raid.enemySound(this, 'swing');
      if (a.id === 'slash') {
        raid.enemySound(this, 'groundHit');
        this.releaseWaves(a);
      }
      a.chains = !!move.chain && this.sees && Math.random() < move.chain.chance;
    }
    if (a.chains && target?.alive && a.t >= move.hit + move.chain.delay) {
      this.strike(a, move, a.anchor);
      this.startAttack(move.chain.id);
      this.fx.kick(this.pos);
      this.fx.afterimage();
      return;
    }
    if (move.slide) this.slide(before, a, move);
    if (move.rush) {
      this.advanceRush(before, a, move);
      if (!a.checked && a.t >= move.hit + move.rush.time) {
        a.checked = true;
        if (this.caughtAhead(a, move.punish)) {
          this.startAttack(move.punish.id);
          this.fx.kick(this.pos);
          this.fx.afterimage();
          return;
        }
      }
    }
    else if (before < move.hit + move.active) this.strike(a, move, a.anchor);
    else if (!a.checked) {
      a.checked = true;
      if (a.id === 'sweep' && this.slippedInside(a, move)) { this.startAttack('counter'); return; }
    }
    if (a.t >= move.end) {
      this.cooldown = RONIN_CHASE.gap;
      this.setAct(null);
    }
  }

  showStrike(a, move) {
    const { fx, pos, yaw } = this;
    if (a.id === 'thrust') { fx.kick(pos); return; }
    this.showBlade(pos, move);
    if (move.chop) fx.land(pos, yaw);
    else fx.sweepDust(pos, yaw);
  }

  /** 攻擊範圍與刀光；懲罰招偏紅；強化後是黑色刀光配白刃口。他的刀光比別人多一層點綴。 */
  showBlade(from, move) {
    const color = move.penalty ? RONIN_PENALTY : null;
    this.raid.effects.slash(from, this.yaw, { ...move, heavy: true }, color, 1, this.enraged);
    this.fx.flourish(from, this.yaw, move, color, this.enraged);
  }

  /** 三道衝擊波與刀共用命中名單，同一次下劈只會傷到每個目標一次。 */
  releaseWaves(a) {
    const { raid, pos, yaw } = this, { angles, start } = RONIN_WAVE;
    for (const angle of angles) {
      const heading = yaw + angle;
      // 貼著牆時波會從牆後冒出來，直接不放這一道。
      if (raid.world.rayDist(pos.x, pos.z, Math.sin(heading), Math.cos(heading), start, pos.y) < start) continue;
      const { mesh, onMove } = this.fx.groundWave();
      raid.launchWave(this, RONIN_WAVE, heading, mesh, { start, hit: a.hits, lift: 0.12, onMove });
    }
    raid.enemySound(this, 'rush');
  }

  /** 突刺前往後跳開，背後有牆就跳得比較短。 */
  hop(before, a, { hop: { time, dist, height } }) {
    if (before === 0) this.fx.kick(this.pos);
    const share = (Math.min(a.t, time) - Math.min(before, time)) / time;
    if (share > 0) this.raid.world.move(this.pos, -Math.sin(this.yaw) * dist * share, -Math.cos(this.yaw) * dist * share, this.radius);
    const k = a.t / time;
    this.jumpY = k < 1 ? this.pos.y + 4 * height * k * (1 - k) : null;
  }

  /** 前衝會穿過玩家，撞到牆就停下。判定只在身體附近，衝過之後不會再打中後方。 */
  advanceRush(before, a, move) {
    const { dist, time, blade, rear } = move.rush;
    const share = (Math.min(a.t, move.hit + time) - Math.min(Math.max(before, move.hit), move.hit + time)) / time;
    if (share <= 0) return;
    const from = this.pos.clone(), s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const ghost = Math.floor((a.t - move.hit) / time * 3);
    if (ghost !== a.ghost && ghost < 3) { a.ghost = ghost; this.fx.afterimage(); }
    if (!a.blocked) a.blocked = this.raid.world.move(this.pos, s * dist * share, c * dist * share, this.radius, true);
    const moved = Math.hypot(this.pos.x - from.x, this.pos.z - from.z);
    const tail = new THREE.Vector3(from.x - s * rear, from.y, from.z - c * rear);
    this.strike(a, { ...move, range: rear + moved + blade }, tail, from);
    if ((a.t >= move.hit + time || a.blocked) && !a.lanced) {
      a.lanced = true;
      this.showBlade(a.anchor, { range: Math.hypot(this.pos.x - a.anchor.x, this.pos.z - a.anchor.z) + blade, width: move.width });
    }
  }

  /** 第二劈起手時沿第一劈的方向直衝，不轉向。 */
  charge(before, a, target, { dist, time, gap }) {
    const share = (Math.min(a.t, time) - Math.min(before, time)) / time;
    if (share <= 0) return;
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const dx = target.pos.x - this.pos.x, dz = target.pos.z - this.pos.z;
    const along = dx * s + dz * c, blocked = along > 0 && Math.abs(dx * c - dz * s) < this.radius + target.radius;
    const step = blocked ? Math.min(dist * share, Math.max(0, along - gap)) : dist * share;
    if (step > 0) this.raid.world.move(this.pos, s * step, c * step, this.radius);
  }

  /** 落刀後順勢往前滑，貼到對手就停。 */
  slide(before, a, { hit, slide: { dist, time } }) {
    const share = (Math.min(a.t, hit + time) - Math.min(Math.max(before, hit), hit + time)) / time;
    if (share > 0) this.raid.meleeLunge(this, false, this.yaw, dist * share);
  }

  /** 接續的刀招先退開或逼近到固定距離，讓貼身的玩家也必須穿過浪人。 */
  adjustDistance(target, dt, { backTo, approach = 0, lock }) {
    const dx = this.pos.x - target.pos.x, dz = this.pos.z - target.pos.z;
    const d = Math.hypot(dx, dz);
    const step = d < backTo ? Math.min(backTo - d, backTo / lock * dt) : -Math.min(d - backTo, approach / lock * dt);
    if (!step) return;
    const [x, z] = d > 0.05 ? [dx / d, dz / d] : [-Math.sin(this.yaw), -Math.cos(this.yaw)];
    this.raid.world.move(this.pos, x * step, z * step, this.radius);
  }

  inMove(pos, from, { inner = 0, range, arc, width }) {
    const dx = pos.x - from.x, dz = pos.z - from.z;
    if (width) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
      const along = dx * s + dz * c;
      return along > -0.3 && along < range + TARGET_MARGIN && Math.abs(dx * c - dz * s) < width / 2 + TARGET_MARGIN + 0.1;
    }
    const d = Math.hypot(dx, dz);
    return d >= inner && d < range + TARGET_MARGIN && Math.abs(angleDiff(this.yaw, Math.atan2(dx, dz))) < arc / 2;
  }

  /** 判定持續期間每幀檢查，每名目標只會中一次。area 是範圍原點，from 用來檢查牆與高低差。 */
  strike(a, move, area, from = area) {
    const { raid } = this, { world } = raid;
    const damage = this.enraged ? RONIN_ENRAGE.damage : move.damage;
    for (const t of raid.targetsFor(this, from)) {
      if (a.hits.has(t) || t.invuln || t.airborne || !this.inMove(t.pos, area, move) || world.bigGap(from.y, t.pos.y) ||
        !world.hasLOS(from.x, from.z, t.pos.x, t.pos.z, from.y)) continue;
      a.hits.add(t);
      const hit = raid.hitTarget(t, damage, this, from, { kind: 'melee', pen: move.pen });
      raid.showMeleeHit(t, Math.atan2(t.pos.x - from.x, t.pos.z - from.z), move, hit);
      if (!hit) continue;
      raid.enemySound(this, 'impact', t.pos);
      raid.knockFrom(t, t.pos.x - from.x, t.pos.z - from.z, move.knock);
    }
  }

  /** 橫掃沒砍中，玩家卻留在刀圈內或繞到背後，代表是往浪人身上閃。 */
  slippedInside(a, { range, arc }) {
    const t = this.target;
    if (!t?.alive || t.airborne || a.hits.has(t) || !this.sees) return false;
    const d = Math.hypot(t.pos.x - a.anchor.x, t.pos.z - a.anchor.z);
    const behind = Math.abs(angleDiff(this.yaw, Math.atan2(t.pos.x - a.anchor.x, t.pos.z - a.anchor.z))) >= arc / 2;
    return d < range || (behind && d < range + 1.2);
  }

  /** 突刺沒刺中，玩家卻還在刀尖前方或貼身處，代表是往後閃。側閃的玩家在身旁，不會觸發。 */
  caughtAhead(a, { front, spread, close }) {
    const t = this.target, { pos, raid: { world } } = this;
    if (!t?.alive || t.airborne || a.hits.has(t)) return false;
    const d = Math.hypot(t.pos.x - pos.x, t.pos.z - pos.z);
    const ahead = d <= front && Math.abs(angleDiff(this.yaw, this.yawTo(t.pos))) <= spread;
    return (ahead || d <= close) && !world.bigGap(pos.y, t.pos.y) && world.clearPath(pos, t.pos, 0.1);
  }

  attackMotion() {
    const a = this.act;
    if (a?.kind === 'gun') return roninVolleyAt(a.t);
    if (a?.kind === 'snipe') return roninSnipeAt(a.t, RONIN_SNIPE);
    return a?.kind === 'attack' ? roninStrikeAt(a.id, a.t) : null;
  }

  poseBody(dt, pose, attackMotion, moving) {
    const parry = this.act?.kind === 'parry' ? this.act : null;
    poseChibi(this.mesh, {
      time: this.raid.elapsed, moving: moving && !attackMotion ? 1 : 0, running: this.running,
      parry: parry && { sweep: Math.min(1, parry.since / SWEEP_TIME) },
    });
    poseRonin(this.mesh, moving && this.running, attackMotion);
    if (parry) poseRoninDraw(this.mesh, parry.press ? parry.press.t / RONIN_PRESS.raise : Math.min(1, parry.since / RONIN_PARRY.settle));
    if (this.barrel) {
      this.barrel.t += dt;
      if (this.barrel.t < RONIN_GUARD.end) poseRoninGuard(this.mesh, this.barrel, RONIN_GUARD);
      else this.barrel = null;
    }
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t < this.fade.dur) blendRoninPose(this.mesh, this.fade.from, this.fade.t / this.fade.dur);
      else this.fade = null;
    }
    this.pose = captureRoninPose(this.mesh, this.pose);
  }

  update(dt) {
    super.update(dt);
    this.updateWarnings();
    const a = this.act?.kind === 'attack' ? this.act : null, move = a && RONIN_MOVES[a.id];
    // 下劈不畫刀身的殘光
    const cutting = !this.dead && !!a && !move.chop && a.t > move.hit - RONIN_SWING && a.t < move.hit + (move.rush ? move.active : 0.04);
    this.fx.update(dt, cutting, move?.penalty, this.enraged);
  }

  updateWarnings() {
    const a = this.act?.kind === 'attack' ? this.act : null;
    for (const [id, warning] of Object.entries(this.warnings)) {
      const move = RONIN_MOVES[id];
      warning.visible = !this.dead && a?.id === id && a.t >= (move.hop?.time ?? 0) && a.t < move.hit + move.active;
      if (!warning.visible) continue;
      const { x, y, z } = a.anchor ?? this.pos;
      warning.position.set(x, y + 0.07, z);
      warning.rotation.y = this.yaw;
      warning.material.opacity = a.anchor ? 0.6 : 0.15 + 0.3 * a.t / move.hit;
    }
  }

  die() {
    this.act = this.barrel = null;
    this.jumpY = null;
    poseRonin(this.mesh, false, null);
    super.die();
    this.updateWarnings();
  }
}
