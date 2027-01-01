import * as THREE from 'three';
import { clamp, angleDiff, rand } from '../core/util.js';
import {
  BARON_AI, BARON_BREAK, BARON_BURST, BARON_CLEAVE, BARON_COMBO_CLEAVE, BARON_COUNTER, BARON_DODGE, BARON_GUN, BARON_HOP_SWEEP, BARON_MELEE, BARON_PROFILE,
  BARON_QUICK, BARON_RELOAD, BARON_ROLL, BARON_RUSH, BARON_SLIDE, BARON_STEP, BARON_SWEEP, BARON_VOLLEY,
} from '../data/baron.js';
import { BARON_CLIPS, baronMotionAt, baronSlide, baronVolley, clipDuration, poseBaron } from './baronMotion.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { CoverBreaker } from './coverBreak.js';
import { Enemy } from './enemy.js';
import { makeAimLine, muzzleOf, tintAimLine } from './models.js';
import { makeWarning } from './ronin.js';
import { blendRoninPose, captureRoninPose } from './roninMotion.js';

const TARGET_MARGIN = 0.2;  // 判定比地面預警多容許的身體寬度
const VELOCITY_LAG = 0.08;  // 估計目標速度的平滑時間
const MAX_LEAD = 9;         // 預判時採用的目標速度上限
const SLIDE_MUZZLE = 0.35;  // 滑鏟時槍口降低多少
const TWIST = 1.1;          // 齊射時腰部最多轉多少，超過就轉身
const STRAFE_LOOK = 0.8;    // 走位前先看前方這麼遠能不能走
const FADE = 0.09;          // 兩個動作之間的銜接時間
const STRIKES = { sweep: BARON_SWEEP, hopSweep: BARON_HOP_SWEEP, cleave: BARON_CLEAVE, comboCleave: BARON_COMBO_CLEAVE };
// 每招開火的段落：shots 這一段的開火時間，lock 開火前多久鎖定落點，lead 是否打移動方向前方
const GUN_ACTS = {
  burst: { ...BARON_BURST, groups: BARON_BURST.pairs.map((t, i) => ({ shots: [t, t + BARON_BURST.interval], lock: BARON_BURST.locks[i], lead: i > 0 })) },
  quick: { ...BARON_QUICK, groups: [{ shots: BARON_QUICK.shots, lock: BARON_QUICK.lock, lead: false }] },
  break: { ...BARON_BREAK, groups: [{ shots: BARON_BREAK.shots, lock: BARON_BREAK.lock, lead: false }] },
};

const BREAK_SHOT = { ...BARON_GUN.shot, smash: true };
const INTERRUPTIBLE = new Set(['rush', 'burst', 'quick', 'volley']); // 閃避反擊可以插進來的動作，打完會接回去
const WALK_FIRE = new Set(['burst', 'quick', 'volley']); // 開槍時可以走動的招式

const GROUND_STEPS = 32;    // 地面紅線分幾段貼合地形
const GROUND_WIDTH = 0.16;

/** 貼地的紅線，頂點由 layGroundLine 更新。 */
function makeGroundLine() {
  const geometry = new THREE.PlaneGeometry(1, 1, 1, GROUND_STEPS);
  const line = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    color: 0xff3030, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide,
  }));
  line.renderOrder = 5;
  line.frustumCulled = false;
  line.visible = false;
  return line;
}

/** 從 from 腳下沿地面鋪到 to 腳下。 */
function layGroundLine(line, from, to, world) {
  const dx = to.x - from.x, dz = to.z - from.z, d = Math.max(0.01, Math.hypot(dx, dz));
  const sx = -dz / d * GROUND_WIDTH / 2, sz = dx / d * GROUND_WIDTH / 2, { position } = line.geometry.attributes;
  for (let i = 0; i <= GROUND_STEPS; i++) {
    const k = i / GROUND_STEPS, x = from.x + dx * k, z = from.z + dz * k;
    const y = world.walkHeightAt(x, z, from.y + (to.y - from.y) * k) + 0.09;
    position.setXYZ(i * 2, x - sx, y, z - sz);
    position.setXYZ(i * 2 + 1, x + sx, y, z + sz);
  }
  position.needsUpdate = true;
  line.visible = true;
}

const _v = new THREE.Vector3();
const flatDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * 男爵・巴斯蒂安。act 是目前的動作，沒有動作時走位、找下一招。
 *  burst、quick、volley 開槍途中照樣走位
 *  burst（兩輪兩發點射）→ step（側向墊步換位）
 *  break（破掩射擊）：對手躲在矮掩體後時擲機率使用，站定開兩槍射穿掩體，預警線是黃色
 *  sweep、cleave（近身斧刃）；hopSweep（後跳橫掃）→ quick（快速兩發）
 *  奔跑中重新看到人 → slide（滑鏟射擊）
 *  看得到三人以上 → volley（齊射鎮壓）→ reload（換彈，途中只會走路）
 *  子彈剩不多：附近有敵人就 rush（衝鋒）→ slide → 斧刃範圍內有人就 comboCleave／hopSweep → reload，否則直接 reload
 *  被目前目標以外的人攻擊時，可能先 counter（閃避反擊），再接回原本的動作
 * 有 clip 的動作由 baronMotion.js 的影格決定姿勢與位移。
 */
export class Baron extends Enemy {
  constructor(raid, pos) {
    super(raid, 'baron', pos, 'raider', BARON_PROFILE);
    this.name = BOSSES.baron.name;
    this.isBoss = true;
    this.act = null;
    this.mag = BARON_GUN.mag;
    this.breaker = new CoverBreaker(this);
    this.foes = [];           // 看得到的敵人，由近到遠
    this.gapT = 0;            // 下一次開槍前還要走動多久
    this.meleeAt = 0;         // 以下都是可以再次使用的時間
    this.cleaveAt = 0;
    this.slideAt = 0;
    this.stepAt = 0;
    this.rollAt = 0;
    this.counterAt = 0;
    this.volleyAt = null;     // 第一次進入交戰才開始計時
    this.pursuing = false;    // 正在奔跑追擊
    this.dodgeRolls = new Map(); // 每個射手最近一次的墊步判定
    this.tracked = null;
    this.trackedPos = new THREE.Vector3();
    this.velocity = new THREE.Vector3();
    this.fade = null;
    this.warnings = { sweep: makeWarning(BARON_SWEEP), cleave: makeWarning(BARON_CLEAVE) };
    this.aimLine = makeAimLine();
    this.lines = [];          // 齊射時每個目標一條紅線
    raid.scene.add(...Object.values(this.warnings), this.aimLine);
  }

  makeModel() { return makeBossModel('baron'); }

  get guard() { return this.t.guard; }
  get noBackstab() { return true; }
  /** 翻滾移動中無敵。 */
  get invuln() { return this.act?.kind === 'roll' && this.act.t < BARON_ROLL.time; }
  /** 給傭兵估計還有多久開火。 */
  get aimDuration() { return this.act?.nextShot ?? 0; }
  /** 刀槍與法術都打不斷他的動作。 */
  stagger() {}

  // ---------- 目標 ----------
  hittable(t) {
    return !!t?.alive && this.raid.canShoot(this.pos, t);
  }

  get breaksCover() { return this.act?.kind === 'break'; }

  /** 看得到目標，子彈也有機會打中。 */
  get exposed() { return this.sees && this.hittable(this.target); }

  scan() {
    super.scan();
    this.foes = this.raid.actors.filter((o) => this.hostileTo(o) && this.canSee(o))
      .sort((a, b) => flatDist(a.pos, this.pos) - flatDist(b.pos, this.pos));
    // 出招途中不換人；空檔時改打明顯更近的對手
    const [nearest] = this.foes;
    if (nearest && !this.act && this.target && flatDist(nearest.pos, this.pos) < flatDist(this.target.pos, this.pos) * 0.7) {
      this.target = nearest;
      this.sees = true;
    }
  }

  track(dt) {
    const t = this.sees ? this.target : null;
    if (t && t === this.tracked && dt > 0) {
      _v.copy(t.pos).sub(this.trackedPos).divideScalar(dt).setY(0).clampLength(0, MAX_LEAD);
      this.velocity.lerp(_v, 1 - Math.exp(-dt / VELOCITY_LAG));
    } else this.velocity.set(0, 0, 0);
    this.tracked = t;
    if (t) { this.trackedPos.copy(t.pos); this.lastKnown.copy(t.pos); }
  }

  // ---------- 動作切換 ----------
  setAct(act) {
    if (this.pose) this.fade = { from: this.pose, t: 0 };
    this.pose = null;
    if (act) { act.t = 0; act.travel = [0, 0]; }
    this.act = act;
    this.path = [];
    this.repathT = 0;
  }

  play(kind, clip, extra) { this.setAct({ kind, clip, duration: clipDuration(clip), moveYaw: this.yaw, scale: 1, ...extra }); }

  idle(gap = rand(...BARON_AI.gap)) {
    this.gapT = gap;
    this.setAct(null);
  }

  /** 一招打完：子彈不多就準備換彈，否則回到走位。 */
  afterShots() {
    if (this.mag <= BARON_GUN.low) this.lowAmmo();
    else this.idle();
  }

  lowAmmo() {
    // 躲在掩體後或剛離開視線的也算，會跑過去找射擊角度
    const near = (t) => !!t?.alive && flatDist(t.pos, this.pos) <= BARON_RUSH.range;
    const foe = near(this.target) ? this.target : this.foes.find(near);
    if (!foe) { this.startReload(); return; }
    this.target = foe;
    if (this.foes.includes(foe)) this.lastKnown.copy(foe.pos);
    this.setAct({ kind: 'rush' });
    this.raid.enemySound(this, 'rush');
  }

  doCombat(dt) {
    this.track(dt);
    this.volleyAt ??= this.raid.elapsed + BARON_VOLLEY.opening;
    if (this.act) { this.advance(dt, this.act); return; }
    this.gapT -= dt;
    const now = this.raid.elapsed, { target } = this;
    if (!this.exposed) {
      if (this.breaker.tick(dt) && flatDist(target.pos, this.pos) <= BARON_GUN.shot.range) {
        this.play('break', BARON_CLIPS.break, { fired: 0, group: -1 });
        return;
      }
      this.lostT += dt;
      this.pursuing ||= this.lostT >= BARON_AI.lost;
      const arrived = this.chase(dt, this.lastKnown, this.pursuing ? this.t.run : this.t.speed);
      if (!this.sees && (arrived || this.lostT > BARON_AI.giveUp)) {
        this.pursuing = false;
        if (this.mag < BARON_GUN.mag) this.startReload();
        else this.enterSearch(this.lastKnown, true);
      }
      return;
    }
    const wasRunning = this.pursuing;
    this.pursuing = false;
    this.lostT = 0;
    const d = flatDist(target.pos, this.pos);
    this.face(this.yawTo(target.pos), dt, BARON_AI.turn);
    if (now >= this.volleyAt) {
      const targets = this.foes.filter((t) => this.hittable(t) && flatDist(t.pos, this.pos) <= BARON_GUN.shot.range);
      if (targets.length >= BARON_VOLLEY.minTargets) { this.startVolley(targets); return; }
    }
    if (now >= this.meleeAt && this.startMelee(d)) return;
    if (wasRunning && now >= this.slideAt && d >= BARON_SLIDE.near && d <= BARON_SLIDE.far && this.mag - BARON_SLIDE.shots > BARON_GUN.low &&
      this.raid.world.clearPath(this.pos, target.pos, this.radius)) {
      this.startSlide(BARON_SLIDE.shots);
      return;
    }
    if (this.gapT <= 0 && d <= BARON_GUN.shot.range && Math.abs(angleDiff(this.yaw, this.yawTo(target.pos))) < 0.4) {
      this.play('burst', BARON_CLIPS.burst, { fired: 0, group: -1 });
      return;
    }
    this.reposition(dt, d, this.t.speed);
  }

  /** 走位：太遠就接近，太近就後退，中間左右橫移。 */
  reposition(dt, d, speed) {
    const [near, far] = BARON_AI.keep;
    if (d > far) { this.chase(dt, this.target.pos, speed); return; }
    this.path = [];
    if ((this.strafeT -= dt) <= 0) {
      this.strafeT = rand(0.8, 1.6);
      this.strafeDir = this.strafeDir ? -this.strafeDir : Math.random() < 0.5 ? -1 : 1;
    }
    const toward = this.yawTo(this.target.pos), side = d < near ? 2.3 : Math.PI / 2, { world } = this.raid;
    const open = (turn) => {
      const yaw = toward + this.strafeDir * turn;
      _v.set(this.pos.x + Math.sin(yaw) * STRAFE_LOOK, this.pos.y, this.pos.z + Math.cos(yaw) * STRAFE_LOOK);
      return world.clearPath(this.pos, _v, this.radius);
    };
    // 這一側走不通就換邊，兩側都不通再試斜前、斜後與正後方
    let turn = [side, -side, 0.8, -0.8, 2.3, -2.3, Math.PI].find(open);
    if (turn == null) return;
    if (turn === -side) { this.strafeDir *= -1; this.strafeT = rand(0.8, 1.6); turn = side; }
    const yaw = toward + this.strafeDir * turn;
    world.move(this.pos, Math.sin(yaw) * speed * dt, Math.cos(yaw) * speed * dt, this.radius);
  }

  advance(dt, a) {
    a.t += dt;
    if (a.kind === 'rush') { this.advanceRush(dt, a); return; }
    if (a.clip) this.applyTravel(a);
    switch (a.kind) {
      case 'burst': case 'quick': case 'break': this.advanceGun(dt, a, GUN_ACTS[a.kind]); break;
      case 'slide': this.advanceSlide(dt, a); break;
      case 'volley': this.advanceVolley(dt, a); break;
      case 'sweep': case 'hopSweep': case 'cleave': case 'comboCleave': this.advanceStrike(dt, a, STRIKES[a.kind]); break;
      case 'step': this.advanceStep(dt, a); break;
      case 'counter': this.advanceCounter(dt, a); break;
      case 'roll': this.advanceRoll(dt, a); break;
      case 'reload': this.advanceReload(dt, a); break;
    }
  }

  /** 依影格的位移移動身體。往前的位移貼到對手就停。 */
  applyTravel(a) {
    const [side, forward] = baronMotionAt(a.clip, a.t).travel;
    const dx = (side - a.travel[0]) * a.scale, dz = (forward - a.travel[1]) * a.scale;
    a.travel = [side, forward];
    if (!dx && !dz) return;
    const s = Math.sin(a.moveYaw), c = Math.cos(a.moveYaw);
    if (dz > 0 && a.kind !== 'roll') this.raid.meleeLunge(this, false, a.moveYaw, dz);
    else this.raid.world.move(this.pos, dx * c + dz * s, dz * c - dx * s, this.radius);
  }

  // ---------- 開槍 ----------
  muzzle(yaw) {
    const m = muzzleOf(this.pos, yaw);
    if (this.act?.kind === 'slide') m.y -= SLIDE_MUZZLE;
    return m;
  }

  /** 從 yaw 方向的槍口瞄準 target 身體的上下斜率。 */
  slopeAt(yaw, target) {
    const { world } = this.raid, m = this.muzzle(yaw), body = target.mesh;
    const h = world.visibleBodyHeight(this.pos, body.position, body.scale.y) ?? 1;
    return this.raid.slopeTo(m, target.pos.x, body.position.y + h, target.pos.z);
  }

  shoot(yaw, slope) { this.raid.fireHitscan(this, false, this.muzzle(yaw), yaw, BARON_GUN.spread, this.breaksCover ? BREAK_SHOT : BARON_GUN.shot, 1, null, slope); }

  /** 開槍途中照樣走位，看不到目標時站定。 */
  moveWhileFiring(dt, speed) {
    if (this.sees && this.target?.alive) this.reposition(dt, flatDist(this.target.pos, this.pos), speed);
  }

  /** 點射：每一輪開火前先鎖定落點，紅線變粗，之後不再追蹤；自己走動時槍口仍對著那個落點。 */
  advanceGun(dt, a, gun) {
    if (gun.move) this.moveWhileFiring(dt, gun.move);
    const target = this.target;
    const index = Math.floor(a.fired / 2), group = gun.groups[index];
    if (group && this.mag > 0) {
      const [first] = group.shots;
      a.nextShot = first;
      if (a.group !== index) {
        const lockAt = first - group.lock;
        const aim = _v.copy(this.sees && target ? target.pos : this.lastKnown);
        if (group.lead) aim.addScaledVector(this.velocity, group.lock + (group.shots[1] - first) / 2);
        const yaw = this.yawTo(aim);
        this.face(yaw, dt, gun.turn);
        if (target?.alive) a.slope = this.slopeAt(this.yaw, target);
        if (a.t >= lockAt) {
          a.group = index;
          const m = this.muzzle(this.yaw), d = flatDist(aim, this.pos);
          a.point = new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * d, 0, this.pos.z + Math.cos(this.yaw) * d);
          a.point.y = m.y + (a.slope ?? 0) * flatDist(a.point, m);
        }
      } else {
        this.yaw = this.yawTo(a.point);
        a.slope = this.raid.slopeTo(this.muzzle(this.yaw), a.point.x, a.point.y, a.point.z);
      }
      while (this.mag > 0 && a.fired < 2 * (index + 1) && a.t >= group.shots[a.fired - 2 * index]) {
        a.fired++;
        this.mag--;
        this.shoot(this.yaw, a.slope ?? 0);
        if (this.dead) return; // 玩家可能把子彈彈回來
      }
    } else this.face(this.yawTo(this.lastKnown), dt, gun.turn);
    if (a.t < a.duration) return;
    if (a.finisher) this.startReload();
    else if (a.kind === 'burst' && this.mag > BARON_GUN.low) this.startStep(this.sideStep());
    else this.afterShots();
  }

  startSlide(shots, finisher = false) {
    const d = flatDist(this.lastKnown, this.pos), { dist, gap, minDist } = BARON_SLIDE;
    this.yaw = this.yawTo(this.lastKnown);
    this.slideAt = this.raid.elapsed + BARON_SLIDE.cooldown;
    this.play('slide', baronSlide(shots), { finisher, fired: 0, nextShot: BARON_SLIDE.fire[0], scale: clamp(d - gap, minDist, dist) / dist, startYaw: this.yaw });
    this.raid.effects.dust(this.pos);
    this.raid.enemySound(this, 'rush');
  }

  advanceSlide(dt, a) {
    const { shots } = a.clip, end = BARON_SLIDE.enter + BARON_SLIDE.time, { turn, maxTurn, lock } = BARON_SLIDE;
    if (!a.locked) {
      // 對準整串子彈打到一半時，目標會走到的位置，滑行方向跟著小幅修正
      const at = (shots[0] + shots.at(-1)) / 2;
      _v.copy(this.lastKnown).addScaledVector(this.velocity, Math.max(0, at - a.t));
      this.face(a.startYaw + clamp(angleDiff(a.startYaw, this.yawTo(_v)), -maxTurn, maxTurn), dt, turn);
      a.moveYaw = this.yaw;
      a.locked = a.t >= shots[0] - lock;
    }
    if (a.t < end) {
      if (Math.random() < 0.4) this.raid.effects.dust(this.pos);
    }
    // 鎖定後只朝滑行的前方開槍，槍口高低仍配合地形
    a.slope = this.target?.alive ? this.slopeAt(this.yaw, this.target) : 0;
    while (a.fired < shots.length && a.t >= shots[a.fired]) {
      a.fired++;
      this.mag--;
      this.shoot(this.yaw, a.slope);
      if (this.dead) return;
    }
    if (a.finisher && a.t >= end) this.startFinisher();
    else if (a.t >= a.duration) this.afterShots();
  }

  // ---------- 齊射鎮壓 ----------
  startVolley(targets) {
    let roll = rand(0, BARON_VOLLEY.orders.reduce((sum, [, w]) => sum + w, 0));
    const [order] = BARON_VOLLEY.orders.find(([, w]) => (roll -= w) < 0) ?? BARON_VOLLEY.orders[0];
    if (order !== 'near') {
      // 從最近的人開始繞一圈。俯視畫面上，yaw 增加是逆時針
      const from = this.yawTo(targets[0].pos), full = Math.PI * 2, sign = order === 'counter' ? 1 : -1;
      const around = new Map(targets.map((t) => [t, t === targets[0] ? 0 : (sign * angleDiff(from, this.yawTo(t.pos)) + full) % full]));
      targets.sort((a, b) => around.get(a) - around.get(b));
    }
    this.volleyAt = this.raid.elapsed + BARON_VOLLEY.cooldown;
    this.play('volley', baronVolley(targets.map(() => 0)), {
      order, fired: 0, turn: 0, marks: targets.map((target) => ({ target, yaw: this.yawTo(target.pos), slope: 0, end: target.pos.clone() })),
    });
    while (this.lines.length < targets.length) {
      const line = makeGroundLine();
      line.userData.harmless = true; // 這是瞄準線，閃避看 warnOfGun
      this.warnings[`volley${this.lines.length}`] = line; // 掛在 warnings，召喚結束時一起清掉
      this.lines.push(line);
      this.raid.scene.add(line);
    }
    this.raid.enemySound(this, 'reload');
  }

  advanceVolley(dt, a) {
    const { interval, perTarget, lock, move } = BARON_VOLLEY, { raise } = a.clip;
    this.moveWhileFiring(dt, move);
    const startOf = (i) => raise + i * perTarget * interval;
    a.marks.forEach((mark, i) => {
      const locked = a.t >= startOf(i) - lock || !mark.target.alive;
      if (!locked) mark.end.copy(mark.target.pos);
      mark.yaw = this.yawTo(mark.end); // 鎖定後落點不變，自己走動時仍對著它
      if (!locked) mark.slope = this.slopeAt(mark.yaw, mark.target);
    });
    const current = clamp(Math.floor((a.t - raise + interval / 2) / (perTarget * interval)), 0, a.marks.length - 1);
    const { yaw } = a.marks[current];
    const over = angleDiff(this.yaw, yaw);
    if (Math.abs(over) > TWIST) this.face(yaw - Math.sign(over) * TWIST, dt, 30);
    a.turn += (clamp(angleDiff(this.yaw, yaw), -TWIST, TWIST) - a.turn) * (1 - Math.exp(-40 * dt));
    while (a.fired < a.clip.shots.length && a.t >= a.clip.shots[a.fired]) {
      const mark = a.marks[Math.floor(a.fired++ / perTarget)];
      if (!mark.target.alive) continue;
      this.shoot(mark.yaw, mark.slope);
      if (this.dead) return;
    }
    if (a.t >= a.duration) this.startReload();
  }

  // ---------- 斧刃 ----------
  startMelee(d) {
    const { target, pos, raid: { world, elapsed } } = this, M = BARON_MELEE;
    const inSweep = d <= BARON_SWEEP.range;
    const inCleave = d <= BARON_CLEAVE.range && elapsed >= this.cleaveAt && Math.abs(angleDiff(this.yaw, this.yawTo(target.pos))) < M.front;
    if ((!inSweep && !inCleave) || world.bigGap(pos.y, target.pos.y) || !world.clearPath(pos, target.pos, 0.1)) return false;
    if (inCleave && (!inSweep || Math.random() < M.cleave)) {
      this.cleaveAt = elapsed + M.cleaveCooldown;
      this.startStrike('cleave');
    } else this.startStrike(Math.random() < M.hop ? 'hopSweep' : 'sweep');
    return true;
  }

  startStrike(kind, finisher = false) { this.play(kind, BARON_CLIPS[kind], { finisher, anchor: null, hits: new Set() }); }

  /** 斧刃 range 公尺內砍得到的最近敵人。 */
  foeWithin(range) {
    const { world, actors } = this.raid;
    const reach = (t) => flatDist(t.pos, this.pos);
    return actors.filter((t) => this.hostileTo(t) && reach(t) <= range &&
      !world.bigGap(this.pos.y, t.pos.y) && world.clearPath(this.pos, t.pos, 0.1)).sort((a, b) => reach(a) - reach(b))[0];
  }

  /** 衝鋒的收尾：斧刃範圍內有人才出手，否則直接換彈。 */
  startFinisher() {
    const foe = this.foeWithin(BARON_COMBO_CLEAVE.range);
    if (!foe) { this.startReload(); return; }
    this.target = foe;
    this.lastKnown.copy(foe.pos);
    // 橫掃構不到的距離只能用下劈起手
    this.startStrike(flatDist(foe.pos, this.pos) > BARON_HOP_SWEEP.range || Math.random() < BARON_RUSH.cleave ? 'comboCleave' : 'hopSweep', true);
  }

  advanceStrike(dt, a, move) {
    const { raid } = this;
    if (!a.anchor) {
      this.face(this.yawTo(this.lastKnown), dt, move.turn);
      a.moveYaw = this.yaw;
      if (a.t >= move.lock) a.anchor = this.pos.clone(); // 前踏與後跳都以這裡為判定原點
    }
    if (a.t < move.hit) raid.warnOfMelee(this, move, move.hit - a.t, a);
    else {
      if (!a.struck) {
        a.struck = true;
        raid.effects.slash(a.anchor, this.yaw, move, 0xff6a5a, 1, move.width ? 'chop' : 'arc'); // 直線招式是斧槍下劈
        raid.enemySound(this, 'swing');
        if (a.kind === 'cleave' || a.kind === 'comboCleave') raid.enemySound(this, 'groundHit');
        this.strike(a, move);
        if (this.dead) return;
      } else if (a.t < move.hit + move.active) this.strike(a, move);
    }
    if (a.t < a.duration) return;
    this.meleeAt = raid.elapsed + BARON_AI.meleeGap;
    if (a.kind === 'comboCleave') {
      // 下劈把人打飛後，旁邊沒有別人就不空揮
      const foe = this.foeWithin(BARON_HOP_SWEEP.range);
      if (!foe) { this.startReload(); return; }
      this.target = foe;
      this.lastKnown.copy(foe.pos);
      this.startStrike('hopSweep', true);
    }
    else if (a.kind === 'hopSweep' && this.mag > 0) this.play('quick', BARON_CLIPS.quick, { fired: 0, group: -1, finisher: a.finisher });
    else if (a.kind === 'hopSweep') this.startReload();
    else this.afterShots();
  }

  inMove(pos, from, { range, arc, width }) {
    const dx = pos.x - from.x, dz = pos.z - from.z;
    if (width) {
      const s = Math.sin(this.yaw), c = Math.cos(this.yaw), along = dx * s + dz * c;
      return along > -0.3 && along < range + TARGET_MARGIN && Math.abs(dx * c - dz * s) < width / 2 + TARGET_MARGIN + 0.1;
    }
    const d = Math.hypot(dx, dz);
    return d < range + TARGET_MARGIN && (d < 0.6 || Math.abs(angleDiff(this.yaw, Math.atan2(dx, dz))) < arc / 2);
  }

  /** 判定持續期間每幀檢查，每名目標只會中一次。 */
  strike(a, move) {
    const { raid } = this, { world } = raid, from = a.anchor;
    for (const t of raid.targetsFor(this, from)) {
      if (a.hits.has(t) || t.invuln || t.airborne || !this.inMove(t.pos, from, move) || world.bigGap(from.y, t.pos.y) ||
        !world.hasLOS(from.x, from.z, t.pos.x, t.pos.z, from.y)) continue;
      a.hits.add(t);
      const hit = raid.hitTarget(t, move.damage, this, from, { kind: 'melee', pen: move.pen });
      raid.effects.impact(new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z), hit ? raid.hitColor(false) : 0x9a9a9a);
      if (!hit) continue;
      raid.enemySound(this, 'impact', t.pos);
      raid.knockFrom(t, t.pos.x - from.x, t.pos.z - from.z, move.knock);
    }
  }

  // ---------- 低彈量衝鋒與換彈 ----------
  advanceRush(dt, a) {
    if (this.sees) this.face(this.yawTo(this.lastKnown), dt, 12);
    const d = flatDist(this.lastKnown, this.pos), { world } = this.raid;
    if (this.exposed && d <= BARON_RUSH.slideAt && !world.bigGap(this.pos.y, this.lastKnown.y) && world.clearPath(this.pos, this.lastKnown, this.radius)) {
      if (d < BARON_RUSH.tooClose || !this.mag) this.startFinisher();
      else this.startSlide(this.mag, true);
      return;
    }
    const arrived = this.chase(dt, this.lastKnown, this.t.run);
    if (a.t >= BARON_RUSH.maxTime || !this.target?.alive || (arrived && !this.exposed)) this.startReload();
  }

  startReload() {
    this.play('reload', BARON_CLIPS.reload, {});
    this.raid.enemySound(this, 'reload');
  }

  advanceReload(dt, a) {
    if (a.t >= BARON_RELOAD.insert && !a.inserted) {
      a.inserted = true;
      this.raid.enemySound(this, 'reload');
    }
    if (this.exposed) {
      this.face(this.yawTo(this.lastKnown), dt, BARON_AI.turn);
      const d = flatDist(this.lastKnown, this.pos);
      if (d <= BARON_AI.keep[1]) this.reposition(dt, d, BARON_RELOAD.move);
    }
    if (a.t < a.duration) return;
    this.mag = BARON_GUN.mag;
    this.idle();
  }

  // ---------- 墊步與翻滾 ----------
  /** 往 yaw 方向移動 dist，走得到多遠（0～1）。 */
  roomTo(yaw, dist) {
    const { world } = this.raid;
    for (const k of [1, 0.75, 0.5, 0.25]) {
      const to = new THREE.Vector3(this.pos.x + Math.sin(yaw) * dist * k, this.pos.y, this.pos.z + Math.cos(yaw) * dist * k);
      to.y = world.walkHeightAt(to.x, to.z, this.pos.y);
      if (!world.bigGap(to.y, this.pos.y) && world.clearPath(this.pos, to, this.radius)) return k;
    }
    return 0;
  }

  /** 選墊步的左右：優先走得遠、落點仍看得到目標的一側。veer 往前偏的角度。 */
  sideStep(veer = 0, to = this.lastKnown) {
    const { world } = this.raid, face = this.yawTo(to);
    const options = [1, -1].map((side) => {
      const yaw = face + side * (Math.PI / 2 - veer), room = this.roomTo(yaw, BARON_STEP.dist);
      const x = this.pos.x + Math.sin(yaw) * BARON_STEP.dist * room, z = this.pos.z + Math.cos(yaw) * BARON_STEP.dist * room;
      const clear = world.hasLOS(x, z, to.x, to.z, this.pos.y, to.y) && !world.coverBetween(x, z, to.x, to.z);
      return { side, room, veer, score: room + (clear ? 1 : 0) + Math.random() * 0.5 };
    });
    return options[0].score > options[1].score ? options[0] : options[1];
  }

  startStep({ side, room, veer }, resume = null) {
    this.stepAt = this.raid.elapsed + BARON_DODGE.cooldown;
    const face = this.yawTo(this.lastKnown);
    this.play('step', side > 0 ? BARON_CLIPS.stepRight : BARON_CLIPS.stepLeft, { scale: room, resume, moveYaw: face - side * veer });
    this.raid.effects.dust(this.pos);
    this.raid.enemySound(this, 'rush');
  }

  advanceStep(dt, a) {
    this.face(this.yawTo(this.lastKnown), dt, 12);
    if (a.resume && a.t >= BARON_STEP.time) {
      const { resume } = a;
      if (resume.rush == null) { this.setAct(null); this.pursuing = resume.pursuing; return; }
      this.setAct({ kind: 'rush' });
      this.act.t = resume.rush; // 墊步不重設衝鋒時間
    } else if (a.t >= a.duration) this.idle();
  }

  /**
   * 閃避反擊（被動）：attacker 不是目前的目標時，擲機率墊步閃掉並朝他補兩槍。
   * 換彈、滑鏟、斧刃、墊步與翻滾途中不觸發。回傳 null 表示不適用，改走一般的閃避判定。
   */
  tryCounter(attacker) {
    const { target } = this, now = this.raid.elapsed;
    if (!attacker?.alive || this.state !== 'combat' || !target?.alive || attacker === target) return null;
    if (now < this.counterAt || (this.act && !INTERRUPTIBLE.has(this.act.kind))) return null;
    if (Math.random() >= BARON_COUNTER.chance) return false;
    // 照常記仇，但不因此更換目標
    const { yaw } = this, known = this.lastKnown.clone();
    this.onAttacked(attacker);
    this.target = target;
    this.lastKnown.copy(known);
    this.yaw = yaw;
    this.counterAt = now + BARON_COUNTER.cooldown;
    const { side, room } = this.sideStep(0, attacker.pos), { act } = this;
    const resume = { act, t: act?.t, travel: act?.travel, pursuing: this.pursuing };
    const clip = side > 0 ? BARON_CLIPS.counterRight : BARON_CLIPS.counterLeft;
    this.play('counter', clip, { foe: attacker, resume, fired: 0, nextShot: clip.shots[0], scale: room, moveYaw: this.yawTo(attacker.pos) });
    this.raid.effects.dust(this.pos);
    this.raid.enemySound(this, 'rush');
    return true;
  }

  advanceCounter(dt, a) {
    const { foe, clip: { shots } } = a, { lock, turn } = BARON_COUNTER;
    if (a.fired < shots.length) {
      if (foe.alive && a.t < shots[0] - lock) {
        this.face(this.yawTo(foe.pos), dt, turn);
        a.slope = this.slopeAt(this.yaw, foe);
      } else a.locked = true;
      while (a.fired < shots.length && a.t >= shots[a.fired]) {
        a.fired++;
        this.shoot(this.yaw, a.slope ?? 0);
        if (this.dead) return;
      }
    } else this.face(this.yawTo(this.lastKnown), dt, turn);
    if (a.t >= a.duration) this.resumeAct(a.resume);
  }

  /** 接回閃避反擊前的動作。點射與齊射退回一小段，讓紅線重新出現再開火。 */
  resumeAct({ act, t, travel, pursuing }) {
    this.setAct(act);
    this.pursuing = pursuing;
    if (!act) return;
    act.travel = travel;
    let next = act.clip?.shots[act.fired];
    if (act.kind === 'burst' || act.kind === 'quick') {
      const index = Math.floor(act.fired / 2), group = GUN_ACTS[act.kind].groups[index];
      if (group && this.mag > 0) {
        [next] = group.shots;
        act.group = index - 1; // 這一輪重新鎖定
      }
    }
    act.t = next == null ? t : Math.min(t, Math.max(0, next - BARON_COUNTER.resume));
  }

  /** 沒有在出招或換彈，才閃得掉攻擊。 */
  get free() { return !this.act || this.act.kind === 'rush'; }

  /** 遠程攻擊碰到身體時由 Raid 詢問。回傳 'evade' 表示墊步閃掉這一發。 */
  interceptRanged(shooter) {
    const now = this.raid.elapsed, D = BARON_DODGE;
    const last = this.dodgeRolls.get(shooter);
    // 散彈的彈丸和一次連射的子彈共用同一次判定
    if (last && now - last.t <= D.same) return last.evade ? 'evade' : null;
    const counter = this.tryCounter(shooter);
    if (counter != null) {
      this.dodgeRolls.set(shooter, { t: now, evade: counter });
      return counter ? 'evade' : null;
    }
    if (!this.free || now < this.stepAt) return null;
    const running = this.act?.kind === 'rush' || this.pursuing;
    const evade = Math.random() < (running ? D.running : shooter === this.raid.player ? D.player : D.npc);
    this.dodgeRolls.set(shooter, { t: now, evade });
    if (!evade) return null;
    this.onAttacked(shooter);
    this.startStep(this.sideStep(running ? D.veer : 0), running ? { pursuing: this.pursuing, rush: this.act?.t } : null);
    return 'evade';
  }

  /** 近戰碰到身體時由 Raid 詢問，回傳 true 表示翻滾躲開這一擊。 */
  evadeMelee(attacker) {
    const now = this.raid.elapsed;
    const counter = this.tryCounter(attacker);
    if (counter != null) return counter;
    if (!this.free || now < this.rollAt) return false;
    this.onAttacked(attacker);
    this.rollAt = now + BARON_DODGE.roll;
    const away = this.yawTo(attacker.pos) + Math.PI;
    const [best] = BARON_DODGE.rollAngles.map((angle) => ({ yaw: away + angle, room: this.roomTo(away + angle, BARON_ROLL.dist) }))
      .sort((a, b) => b.room - a.room);
    this.play('roll', BARON_CLIPS.roll, { moveYaw: best.yaw, scale: best.room });
    this.raid.effects.dust(this.pos);
    this.raid.enemySound(this, 'rush');
    return true;
  }

  advanceRoll(dt, a) {
    this.face(a.t < BARON_ROLL.time ? a.moveYaw : this.yawTo(this.lastKnown), dt, a.t < BARON_ROLL.time ? 30 : 14);
    if (a.t >= a.duration) this.idle(0.1);
  }

  // ---------- 畫面 ----------
  drawLine(line, yaw, slope, bright, opacity) {
    const m = this.muzzle(yaw), dx = Math.sin(yaw), dz = Math.cos(yaw);
    const length = Math.max(0.01, this.raid.world.shotDist(m.x, m.y, m.z, dx, slope, dz, BARON_GUN.shot.range));
    line.visible = true;
    line.scale.set(bright ? 1.8 : 1, bright ? 1.8 : 1, Math.hypot(length, slope * length));
    line.rotation.set(-Math.atan(slope), yaw, 0, 'YXZ');
    line.position.set(m.x + dx * length / 2, m.y + slope * length / 2, m.z + dz * length / 2);
    line.material.opacity = opacity;
    return { m, length };
  }

  updateAimLine() {
    const a = this.act, line = this.aimLine;
    this.aimT = null;
    line.visible = false;
    this.lines.forEach((l) => { l.visible = false; });
    if (this.dead || !a) return;
    if (a.kind === 'volley') {
      // 依開火順序逐一亮起，全亮才開火；打完的那條熄掉
      a.marks.forEach((mark, i) => {
        if (!mark.target.alive || a.t < a.clip.light * (i + 1) || a.fired >= (i + 1) * BARON_VOLLEY.perTarget) return;
        layGroundLine(this.lines[i], this.pos, mark.end, this.raid.world);
        const next = a.clip.shots[Math.max(a.fired, i * BARON_VOLLEY.perTarget)];
        this.raid.warnOfGun(this, this.muzzle(mark.yaw), mark.yaw, BARON_GUN.shot.range, Math.max(0, next - a.t));
      });
      return;
    }
    const firing = a.kind === 'slide' && a.fired < a.clip.shots.length; // 滑鏟整串同方向，紅線留到打完
    if (a.slope == null || (a.t >= a.nextShot && !firing) || (!this.mag && a.kind !== 'counter')) return;
    const locked = a.locked || a.group >= 0 && a.fired === a.group * 2;
    const { m, length } = this.drawLine(line, this.yaw, a.slope, locked, locked ? 0.9 : 0.45);
    tintAimLine(line, this.breaksCover);
    this.aimT = a.t; // 傭兵依剩餘時間決定何時閃避
    this.raid.warnMercenariesOfGun(this, m, this.yaw, a.slope, length);
  }

  /** 範圍內有高一階的地面時，預警抬到那個高度，才不會埋進台階。 */
  warningHeight(x, y, z, { range, width }) {
    const { world } = this.raid;
    let top = y;
    for (const turn of width ? [0] : [-1, 0, 1]) {
      for (const k of [0.35, 0.7, 1]) {
        const h = world.walkHeightAt(x + Math.sin(this.yaw + turn) * range * k, z + Math.cos(this.yaw + turn) * range * k, y);
        if (h > top && !world.bigGap(y, h)) top = h;
      }
    }
    return top;
  }

  updateWarnings() {
    const a = this.act, move = STRIKES[a?.kind];
    for (const [id, warning] of [['sweep', this.warnings.sweep], ['cleave', this.warnings.cleave]]) {
      warning.visible = !this.dead && !!move && !!move.width === (id === 'cleave') && a.t < move.hit + move.active;
      if (!warning.visible) continue;
      const { x, y, z } = a.anchor ?? this.pos;
      warning.position.set(x, this.warningHeight(x, y, z, move) + 0.07, z);
      warning.rotation.y = this.yaw;
      warning.material.opacity = a.struck ? 0.6 : 0.15 + 0.3 * a.t / move.hit;
    }
  }

  update(dt) {
    super.update(dt);
    this.updateWarnings();
  }

  /** 出招用斧槍符文的紅光與地面、紅線提示，不套用全身閃白。 */
  attackWarn() { return 0; }
  attackMotion() { return null; }

  poseBody(dt, pose, attackMotion, moving) {
    const a = this.act, motion = a?.clip ? baronMotionAt(a.clip, a.t) : null;
    if (a?.kind === 'volley') motion.turn = a.turn;
    const running = moving && this.running;
    const aiming = !motion && !running && (this.watching || (this.state === 'combat' && this.sees));
    this.aimAnim += ((aiming ? 1 : 0) - this.aimAnim) * (1 - Math.exp(-10 * dt));
    const time = this.raid.elapsed + this.animT0;
    poseChibi(this.mesh, { time, moving: moving ? 1 : 0, running });
    poseBaron(this.mesh, { time, motion, moving, running, aimK: this.aimAnim, walking: a?.kind === 'reload' || (moving && WALK_FIRE.has(a?.kind)) });
    this.mesh.userData.baron.tracer.visible = false; // 曳光由 Raid 依實際彈道畫
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t < FADE) blendRoninPose(this.mesh, this.fade.from, this.fade.t / FADE);
      else this.fade = null;
    }
    this.pose = captureRoninPose(this.mesh, this.pose);
  }

  die() {
    this.act = null;
    const u = this.mesh.userData;
    u.inner.quaternion.identity();
    u.head.quaternion.identity();
    u.feet.rotation.x = 0;
    u.setRuneGlow(0);
    for (const part of Object.values(u.baron)) part.visible = false;
    super.die();
    this.updateAimLine();
    this.updateWarnings();
  }
}
