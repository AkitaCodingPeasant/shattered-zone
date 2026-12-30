import * as THREE from 'three';
import { playNoise, playTone } from '../core/audio.js';
import { CELL } from '../config.js';
import { angleDiff, rand, shuffle } from '../core/util.js';
import {
  GATE_GUNNER, GATE_GUNNER_AI, GATE_SHOT, GATEKEEPER_AI, GATEKEEPER_CHARGE, GATEKEEPER_COMMAND, GATEKEEPER_HAMMER, GATEKEEPER_HUNT, GATEKEEPER_PROFILE,
} from '../data/gatekeeper.js';
import { makeGateGunner } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { ClipBoss, flatDist } from './clipBoss.js';
import { Enemy } from './enemy.js';
import { sameCombatSide } from './factions.js';
import { showStrikeWarnings } from './ferryGuard.js';
import { GATEKEEPER_CLIPS, gatekeeperStance } from './gatekeeperMotion.js';
import { setGatekeeperRage } from './gatekeeperModel.js';
import { muzzleOf } from './models.js';
import { makeWarning } from './ronin.js';

const FACTION = 'witch';
const STRIKES = { hammer: GATEKEEPER_HAMMER };
const RELOAD_MUL = 1.2; // 敵人裝填的時間倍率（見 enemy.js 的 startReload）
const SWITCH_FOE = 3;   // 原本的對手這麼久沒人看到，才改打別人（秒）
const LINE_CHECK = 0.15; // 每隔多久重算一次有幾把槍打得到人（秒）
const VOLLEY_LOAD = GATEKEEPER_COMMAND.hit - 0.1; // 下令時還在裝填，但開火前裝得好的也算進齊射
const SEARCH_AROUND = 7; // 追丟時在最後看到的位置附近幾公尺內找
const SHIFT_TRIES = 16;  // 開完槍找新位置時試幾個點
const MIN_SPREAD = 1.4; // 火槍手追擊時彼此至少隔多遠
const hornCall = (vol) => {
  for (const [delay, f, dur] of [[0, 147, 0.5], [420, 196, 1.3]]) setTimeout(() => { playTone(f, dur, vol, 'sawtooth'); playTone(f * 1.5, dur, vol * 0.4, 'triangle'); }, delay);
};
const crashSound = (vol) => { playNoise({ vol, from: 420, to: 60, dur: 0.4, type: 'lowpass' }); playTone(58, 0.45, vol * 0.5, 'sine'); playTone(310, 0.3, vol * 0.2, 'triangle'); };

/**
 * 奧德溫和火槍手共用的情報，並判斷對手有沒有離開中庭：
 *  待命（engaged 為 false，只理會進到中庭的人）→ 交戰 → 對手離開中庭一下子就 hunting（追擊）→ 回到中庭恢復交戰；甩掉視線夠久就退回待命
 * 押送車隊時（boss.marching）沒有中庭：以隊伍四周 GATEKEEPER_HUNT.field 公尺當範圍，看到誰都應戰，躲起來就不知道人在哪裡
 */
class GateWatch {
  /** arena 是中庭與四周迴廊的範圍 [x, y, 寬, 深]（格），沒有就不會追擊 */
  constructor(boss, arena) {
    this.boss = boss;
    this.raid = boss.raid;
    this.arena = arena;
    this.gunners = [];
    this.engaged = false;
    this.hunting = false;
    this.foe = null;
    this.seenAt = 0;       // 最後一次有人看到對手的時間
    this.known = new THREE.Vector3(); // 最後知道的位置
    this.crossT = 0;       // 對手離開（或追擊時回到）中庭多久
    this.tickedAt = -1;
    this.volleyAt = 0;     // 下一次可以下令齊射的時間
    this.hushUntil = 0;    // 在這之前火槍手不自行攻擊
    this.roundAt = 0;      // 下一輪輪射的時間
    this.openGuns = 0;     // 現在有幾把槍打得到對手
    this.lineT = 0;
  }

  get units() { return [this.boss, ...this.gunners].filter((u) => u.alive); }
  get alive() { return this.gunners.filter((g) => g.alive); }
  get seen() { return this.raid.elapsed - this.seenAt < 0.3; }

  get march() { return this.boss.marching ?? null; }

  inside(pos) {
    if (this.march) return flatDist(pos, this.march.rally) <= GATEKEEPER_HUNT.field;
    if (!this.arena) return true;
    const [x, y, w, h] = this.arena;
    return pos.x >= x * CELL && pos.x < (x + w) * CELL && pos.z >= y * CELL && pos.z < (y + h) * CELL;
  }

  engage(foe) {
    if (!foe?.alive) return;
    if (!this.engaged) {
      this.engaged = true;
      this.crossT = 0;
      this.volleyAt = this.raid.elapsed + 0.8;
      if (this.march) for (const g of this.gunners) g.holdHere();
    }
    this.foe = foe;
    this.seenAt = this.raid.elapsed;
    this.known.copy(foe.pos);
  }

  /** 每幀由活著的隊員呼叫，同一幀只算一次 */
  tick(dt) {
    const { raid } = this;
    if (this.tickedAt === raid.elapsed) return;
    this.tickedAt = raid.elapsed;
    const units = this.units, fighting = units.find((u) => u.state === 'combat' && u.target?.alive);
    if (!this.engaged) {
      if (!fighting) return;
      this.engage(fighting.target);
    }
    const lost = raid.elapsed - this.seenAt;
    if (!this.foe?.alive || lost > SWITCH_FOE) {
      const other = units.find((u) => u.sees && u.target?.alive)?.target;
      if (other) this.foe = other;
    }
    const { foe } = this;
    if (!foe?.alive) { this.standDown(); return; }
    const inside = this.inside(foe.pos);
    // 中庭四面都有人盯著，躲在柱子後面也知道人在哪裡
    if ((inside && !this.march) || units.some((u) => u.target === foe && u.sees)) {
      this.seenAt = raid.elapsed;
      this.known.copy(foe.pos);
    } else if (lost > (this.march ? GATEKEEPER_HUNT.escortGiveUp : GATEKEEPER_HUNT.giveUp)) { this.standDown(); return; }
    if ((this.lineT -= dt) <= 0) {
      this.lineT = LINE_CHECK;
      this.openGuns = this.alive.filter((g) => g.hasLine(foe)).length;
    }
    this.fireRound();
    this.crossT = inside === this.hunting ? this.crossT + dt : 0;
    if (!this.hunting && this.crossT >= GATEKEEPER_HUNT.grace) this.hunt(true);
    else if (this.hunting && this.crossT >= GATEKEEPER_HUNT.back) this.hunt(false);
    for (const u of units) {
      if (u.target !== foe) {
        u.target = foe;
        u.sees = false;
        u.perceiveT = 0;
      }
      u.lastKnown.copy(this.known);
      if (u.state !== 'combat') u.enterCombat();
    }
  }

  hunt(on) {
    this.hunting = on;
    this.crossT = 0;
    for (const u of this.units) u.setHunt(on);
    if (!on) return;
    const { boss, raid } = this;
    if (boss.alive) raid.enemySound(boss, 'horn', boss.pos, hornCall);
  }

  /** 沒有對手了：全部走回原位待命。血量不恢復，倒下的火槍手也不補 */
  standDown() {
    if (this.hunting) this.hunt(false);
    this.engaged = false;
    this.foe = null;
    for (const u of this.units) u.rest();
  }

  /** 待命時只理會走進中庭的人，免得隔著拱門被引出來 */
  notices(o) { return this.engaged || !!this.march || this.inside(o.pos); }

  /** 對手躲起來了：最多只剩一把槍打得到他；槍手倒光後看奧德溫自己看不看得到 */
  get hidden() {
    const guns = this.alive.length;
    return guns ? this.openGuns < Math.min(2, guns) : !this.boss.sees;
  }

  /** 打得到人、within 秒內裝填得好的火槍手 */
  ready(within = 0) { return this.alive.filter((g) => (g.weapon.ready() || (g.weapon.reloading && g.weapon.reloadT <= within)) && !g.volley && g.aimT == null && g.hasLine(this.foe) && g.staggerT <= 0); }
  /** 湊得到人齊射：至少兩把槍，只剩一人時一把 */
  get canVolley() { return this.raid.elapsed >= this.volleyAt && this.ready(VOLLEY_LOAD).length >= Math.min(2, Math.max(1, this.alive.length)); }
  /** 剛下令齊射：沒輪到開火的人也先停手 */
  get hushed() { return this.raid.elapsed < this.hushUntil; }
  /** 輪射：每隔一段時間挑幾名打得到人的一起瞄準、同時開火。快要齊射時先停，留時間裝填；口令遲遲沒來就繼續 */
  fireRound() {
    const now = this.raid.elapsed, left = this.volleyAt - now;
    if (now < this.roundAt || this.hushed || !this.boss.alive || this.hunting) return;
    if (left > -1 && left < GATE_GUNNER.aimTime + GATE_GUNNER_AI.reload * RELOAD_MUL - VOLLEY_LOAD) return;
    const picked = shuffle(this.ready()).slice(0, GATE_GUNNER_AI.pair);
    if (!picked.length) return;
    this.roundAt = now + GATE_GUNNER_AI.round;
    for (const g of picked) g.takeAim();
  }
}

/** 奧德溫和火槍手共用：待命時的反應與走回原位 */
const watchman = (Base) => class extends Base {
  /** 走回原位的路上不能因為離玩家太遠而停下 */
  get alwaysActive() { return !!this.marching || this.gate.engaged || flatDist(this.pos, this.home) > 1; }
  canSee(o) { return !this.outsideMarch(o) && this.gate.notices(o) && super.canSee(o); }
  hear(pos) { if (this.gate.march || this.gate.inside(pos)) super.hear(pos); }
  /** 被擦過的子彈驚動：知道是誰開的槍就直接應戰 */
  reactToShot(from, shooter = null) {
    if (this.dead || this.gate.engaged) return;
    if (shooter && this.hostileTo(shooter)) this.gate.engage(shooter);
  }
  onAttacked(attacker, blocked) {
    super.onAttacked(attacker, blocked);
    if (!this.dead && attacker?.alive && !sameCombatSide(this, attacker) && !this.gate.engaged) this.gate.engage(attacker);
  }
  doPatrol(dt) {
    if (this.marching) { this.followMarch(dt); return; }
    if (flatDist(this.pos, this.home) > 0.5) this.chase(dt, this.home, this.t.speed);
    else this.face(this.homeYaw, dt, 3);
  }
  goPatrol() {
    this.state = 'patrol';
    this.target = null;
    this.sees = false;
    this.path = [];
    this.repathT = 0;
  }
  /** 追丟了：跑到最後知道的位置，再在附近找 */
  scour(dt) {
    const { known } = this.gate;
    if (!this.scourAt || flatDist(this.scourAt, known) > 0.5) { // 有新的消息
      this.scourAt = known.clone();
      this.scourTo = known.clone();
    }
    if (this.chase(dt, this.scourTo, this.t.run)) this.scourTo = this.raid.world.randomFloorNear(known, SEARCH_AROUND) ?? known.clone();
  }
};

/**
 * 城堡守將鐵閘・奧德溫，守在中庭。出招：
 *  看得到人 → command（舉鎚下令，火槍手一起開火；舉著的時候是破綻）
 *  人躲起來 → windup → charge（直線衝撞）→ 撞上牆或柱子就 crash（暈住），沒撞到就 brake
 *  貼近了 → hammer（重鎚），砸空就卡在地上
 * 玩家離開中庭會進入追擊，見 GateWatch。
 */
export class Gatekeeper extends watchman(ClipBoss) {
  constructor(raid, pos, site) {
    super(raid, 'gatekeeper', pos, FACTION, { ...GATEKEEPER_PROFILE }, GATEKEEPER_CLIPS);
    this.members = [];
    this.gate = new GateWatch(this, site?.arena ?? null);
    this.homeYaw = 0; // 面向南拱門
    this.hideT = 0;
    this.flushing = false; // 要去把躲著的人撞出來
    this.last = null;      // 上一招
    this.chargeAt = 0;  // 沒有躲藏時，下一次可以衝撞的時間
    this.rage = 0;
    this.warnings = { hammer: makeWarning(GATEKEEPER_HAMMER), lane: makeWarning({ width: GATEKEEPER_CHARGE.width, range: 1 }) };
    raid.scene.add(...Object.values(this.warnings));
  }

  makeMember(role, pos) {
    const gunner = new GateGunner(this.raid, pos, this.gate);
    this.gate.gunners.push(gunner);
    return gunner;
  }

  /** 入場演出結束：立刻開打 */
  begin(foe) { this.gate.engage(foe); }

  stance(state, gait) { return gatekeeperStance(state, gait); }
  get hunting() { return this.gate.hunting; }

  setHunt(on) { this.t.run = on ? GATEKEEPER_HUNT.run : GATEKEEPER_PROFILE.run; }
  rest() {
    if (this.act) this.idle(0);
    this.goPatrol();
  }

  update(dt) {
    if (this.alive) this.gate.tick(dt);
    super.update(dt);
  }

  doCombat(dt) {
    this.hideT = this.gate.hidden ? this.hideT + dt : 0;
    super.doCombat(dt);
  }

  think(dt) {
    const A = GATEKEEPER_AI, C = GATEKEEPER_CHARGE, watch = this.gate, now = this.raid.elapsed;
    const { foe, hunting } = watch;
    if (!foe) return;
    if (hunting && !watch.seen) { this.scour(dt); return; }
    const to = foe.pos, d = flatDist(to, this.pos), yaw = this.yawTo(to), straight = this.straightTo(to), level = !this.raid.world.bigGap(this.pos.y, to.y);
    const ready = this.gapT <= 0;
    this.trackRetreat(dt, foe);
    this.rushing = d > (this.rushing ? A.walk : A.far);
    // 躲起來、槍手倒光或追擊中才衝撞；走直線到得了人才衝，否則先繞過去
    const hidden = this.hideT >= A.hide, pressing = !watch.alive.length || hunting;
    if (hidden) this.flushing = true; // 記得要把躲著的人逼出來，繞到看得見的地方就衝
    if (ready && !hunting && !this.flushing && this.last !== 'command' && watch.canVolley) { this.startCommand(); return; }
    if (ready && level && d <= A.near && this.exposed) {
      this.face(yaw, dt, A.turn);
      if (Math.abs(angleDiff(this.yaw, yaw)) < 0.6) this.play('hammer', { hits: new Set(), anchor: null });
      return;
    }
    if (ready && straight && d >= C.min && d <= C.max && (hidden || this.flushing || (pressing && now >= this.chargeAt))) {
      this.play('windup');
      this.raid.enemySound(this, 'rush');
      return;
    }
    if (straight && level && d < A.near * 0.8) {
      this.path = [];
      this.face(yaw, dt, A.turn);
      this.followRetreat(dt, yaw);
      return;
    }
    this.chase(dt, to, hunting || this.flushing || this.rushing ? this.t.run : this.t.speed);
    if (this.exposed) this.face(yaw, dt, A.turn);
  }

  startCommand() {
    const G = GATEKEEPER_COMMAND, watch = this.gate;
    this.play('command', { exposed: true });
    watch.volleyAt = this.raid.elapsed + G.gap;
    watch.hushUntil = this.raid.elapsed + G.hit + G.hush;
    for (const g of watch.alive) g.aimT = null;
    watch.ready(VOLLEY_LOAD).forEach((g, i) => g.order(watch.foe, G.hit + i * G.ripple));
    this.raid.enemySound(this, 'horn', this.pos, (vol) => { playTone(220, 0.16, vol * 0.8, 'sawtooth'); playTone(165, 0.3, vol * 0.6, 'sawtooth'); });
  }

  advance(dt, a) {
    const C = GATEKEEPER_CHARGE, H = GATEKEEPER_HAMMER;
    switch (a.kind) {
      case 'command':
        this.face(this.yawTo(this.lastKnown), dt, GATEKEEPER_AI.turn);
        if (a.t >= GATEKEEPER_COMMAND.end) this.next();
        break;
      case 'windup':
        if (a.t < C.windup - C.lock) this.face(this.yawTo(this.lastKnown), dt, GATEKEEPER_AI.turn);
        if (a.t >= C.windup) this.play('charge', { moved: 0, hits: new Set() });
        break;
      case 'charge': this.advanceCharge(dt, a); break;
      case 'brake': if (a.t >= C.end) this.next(); break;
      case 'crash': if (a.t >= a.time) this.next(); break;
      case 'hammer': this.advanceHammer(dt, a, H); break;
    }
  }

  next() {
    this.last = this.act.kind;
    if (this.last !== 'command') this.flushing = false;
    this.hideT = 0;
    this.idle(rand(...GATEKEEPER_AI.gap) * (this.hunting ? GATEKEEPER_HUNT.gap : 1));
  }

  /** 沿著蓄勢時鎖定的方向直衝，撞到的人被推開，自己繼續衝到底或撞上東西 */
  advanceCharge(dt, a) {
    const C = GATEKEEPER_CHARGE, { raid } = this, { world, effects } = raid, dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
    const step = Math.min(C.speed * dt, C.dist - a.moved), { x, z } = this.pos;
    world.move(this.pos, dx * step, dz * step, this.radius);
    a.moved += step;
    if (Math.random() < 0.5) effects.dust(this.pos);
    for (const t of raid.targetsFor(this, this.pos)) {
      const rx = t.pos.x - this.pos.x, rz = t.pos.z - this.pos.z, ahead = rx * dx + rz * dz, side = Math.abs(rx * dz - rz * dx);
      if (a.hits.has(t) || t.invuln || t.airborne || ahead < -0.4 || ahead > 1.3 || side > C.width / 2 + 0.3 || world.bigGap(this.pos.y, t.pos.y)) continue;
      a.hits.add(t);
      const hit = raid.hitTarget(t, C.damage, this, this.pos, { kind: 'melee', pen: C.pen });
      effects.impact(new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z), hit ? raid.hitColor(false) : 0x9a9a9a);
      if (hit) { raid.enemySound(this, 'impact', t.pos); raid.knockFrom(t, dx, dz, C.knock); }
    }
    const blocked = step > 1e-4 && Math.hypot(this.pos.x - x, this.pos.z - z) < step * 0.4;
    if (!blocked && a.moved < C.dist - 1e-3) return;
    this.chargeAt = raid.elapsed + C.gap;
    if (!blocked) { this.play('brake'); return; }
    const time = C.crash * (this.hunting ? GATEKEEPER_HUNT.stuck : 1);
    this.play('crash', { exposed: true, time, clip: this.clips[this.hunting ? 'crashHunt' : 'crash'] });
    raid.enemySound(this, 'slam', this.pos, crashSound);
    for (let k = 0; k < 4; k++) effects.dust(this.pos);
  }

  advanceHammer(dt, a, H) {
    if (a.t < H.hit - H.lock) { this.face(this.yawTo(this.lastKnown), dt, GATEKEEPER_AI.turn); return; }
    a.anchor ??= this.pos.clone();
    this.lunge(a, H.hit - H.lock, H.lock, H.lunge);
    if (a.t < H.hit) a.anchor.copy(this.pos);
    this.strike(a, H);
    if (a.t < H.hit + H.active) return;
    if (!a.landed) {
      a.landed = true;
      const head = new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * 1.9, this.pos.y, this.pos.z + Math.cos(this.yaw) * 1.9);
      this.raid.enemySound(this, 'groundHit', head);
      for (let k = 0; k < 3; k++) this.raid.effects.dust(head);
      if (!a.hits.size) {
        a.exposed = true;
        a.until = H.hit + H.active + H.miss * (this.hunting ? GATEKEEPER_HUNT.stuck : 1);
        a.clip = this.clips[this.hunting ? 'stuckHunt' : 'stuck'];
      } else a.until = H.end;
    }
    if (a.t >= a.until) this.next();
  }

  updateExtras(dt, a) {
    const C = GATEKEEPER_CHARGE, { lane } = this.warnings;
    showStrikeWarnings(this, a, STRIKES);
    lane.visible = a?.kind === 'windup' || a?.kind === 'charge';
    if (lane.visible) {
      const left = C.dist - (a.moved ?? 0), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      const length = Math.max(0.5, this.raid.world.shotDist(this.pos.x, this.pos.y + 0.6, this.pos.z, sin, 0, cos, left));
      lane.position.set(this.pos.x, this.pos.y + 0.07, this.pos.z);
      lane.rotation.y = this.yaw;
      lane.scale.z = length;
      lane.material.opacity = a.kind === 'charge' ? 0.4 : 0.15 + 0.25 * a.t / C.windup;
    }
    this.rage += ((this.hunting && this.alive ? 1 : 0) - this.rage) * (1 - Math.exp(-6 * dt));
    setGatekeeperRage(this.mesh, this.rage);
  }
}

/**
 * 高台上的火槍手：聽到口令就一起開火（order），兩次齊射之間輪流瞄準開火（takeAim，由 GateWatch.fireRound 排）。開完槍邊裝填邊在附近換個位置，再繼續瞄著人。
 * 有人貼近、奧德溫倒下或追擊時不再等口令；追擊時會離開高台。
 */
class GateGunner extends watchman(Enemy) {
  constructor(raid, pos, watch) {
    super(raid, 'gateGunner', pos, FACTION, { ...GATE_GUNNER });
    this.gate = watch;
    this.name = GATE_GUNNER.name;
    this.weapon.def = { ...this.weapon.def, reload: GATE_GUNNER_AI.reload };
    this.post = this.home.clone(); // 現在守的位置，開完槍就換（shift）
    this.blindT = 0;    // 站定後打不到人多久了
    this.volley = null; // 收到的口令：{ foe, t, at 開火時間, yaw、slope 鎖定的方向 }
    const [x, y, w, h] = watch.arena ?? [watch.boss.home.x, watch.boss.home.z, 0, 0];
    this.homeYaw = Math.atan2((x + w / 2) * CELL - pos.x, (y + h / 2) * CELL - pos.z); // 面向中庭
    this.shotDef = { ...this.weapon.shot, ...GATE_SHOT };
    raid.scene.add(this.aimLine); // 人被牆擋住時紅線照樣看得到
    // 演出中站定後舉槍
    this.mesh.userData.ownPose = ({ time, moving, aimK }) => { if (!moving) poseChibi(this.mesh, { time, moving: 0, aimK, calm: aimK < 0.5 }); };
  }

  makeModel() { return makeGateGunner(this.weapon.item, this.armor); }
  get aimDuration() { return this.free ? GATE_GUNNER_AI.aimTime : super.aimDuration; }
  /** 不等口令，自己開火 */
  get free() { return this.gate.hunting || !this.gate.boss.alive; }

  /** 押送途中遇敵：就地列陣 */
  holdHere() {
    this.home = this.pos.clone();
    this.post.copy(this.home);
  }

  setHunt(on) {
    this.t.run = on ? GATE_GUNNER_AI.run : GATE_GUNNER.run;
    this.volley = null;
    this.post.copy(this.home);
  }
  rest() {
    this.volley = null;
    this.aimT = null;
    this.post.copy(this.home);
    this.goPatrol();
  }

  update(dt) {
    if (this.alive) this.gate.tick(dt);
    super.update(dt);
  }

  stagger(time) {
    this.volley = null;
    super.stagger(time);
  }

  /** 子彈飛得到對手：中間沒有牆、柱子、樹或離自己太遠的掩體 */
  hasLine(foe) { return this.sees && this.target === foe && this.lineFrom(this.pos, foe); }
  lineFrom(pos, foe) {
    const { world } = this.raid, d = flatDist(pos, foe.pos);
    if (d < 0.5) return true;
    return !world.coverBetween(pos.x, pos.z, foe.pos.x, foe.pos.z) &&
      world.shotDist(pos.x, pos.y + 1, pos.z, (foe.pos.x - pos.x) / d, (foe.pos.y - pos.y) / d, (foe.pos.z - pos.z) / d, d) >= d;
  }

  /** 換個位置：同一層、走直線到得了、不和同伴擠在一起，優先挑打得到人的 */
  shift(foe) {
    this.blindT = 0;
    const { world } = this.raid, { shift: [near, far], roam } = GATE_GUNNER_AI, to = new THREE.Vector3();
    let spare = null;
    for (let i = 0; i < SHIFT_TRIES; i++) {
      const a = rand(0, Math.PI * 2), r = rand(near, far);
      to.set(this.pos.x + Math.sin(a) * r, this.pos.y, this.pos.z + Math.cos(a) * r);
      if (flatDist(to, this.home) > roam || Math.abs(world.heightAt(to.x, to.z) - this.home.y) > 0.05 || !world.clearPath(this.pos, to, this.radius + 0.1)) continue;
      if (this.gate.alive.some((g) => g !== this && flatDist(g.post, to) < MIN_SPREAD)) continue;
      if (this.lineFrom(to, foe)) { this.post.copy(to); return; }
      spare ??= to.clone();
    }
    if (spare) this.post.copy(spare);
  }

  order(foe, at) { this.volley = { foe, t: 0, at, yaw: null, slope: 0 }; this.path = []; this.aimT = null; }

  /** 輪到自己開火：站定瞄準 */
  takeAim() {
    this.path = [];
    this.post.copy(flatDist(this.pos, this.home) <= GATE_GUNNER_AI.roam ? this.pos : this.home); // 還在回迴廊的路上：開完繼續走
    this.aimT = 0;
  }
  /** 平時由 GateWatch 決定誰開火，不等口令時才自己決定 */
  clearShot() { return this.free; }

  doCombat(dt) {
    const { foe } = this.gate;
    if (!foe) return;
    if (this.volley) { this.advanceVolley(dt, this.volley); return; }
    if (this.free) {
      if (this.sees) super.doCombat(dt);
      else { this.aimT = null; this.scour(dt); }
      this.spreadOut(dt);
      return;
    }
    if (!this.sees) this.aimT = null;
    // 守在高台時有人殺上來：退開保持距離，開火一樣等輪到自己
    const near = this.sees && flatDist(this.pos, this.home) <= GATE_GUNNER_AI.roam + GATE_GUNNER_AI.close && flatDist(foe.pos, this.pos) <= GATE_GUNNER_AI.close && !this.raid.world.bigGap(this.pos.y, foe.pos.y);
    if (near || this.aimT != null) { super.doCombat(dt); return; }
    const off = flatDist(this.pos, this.post);
    if (off > 0.5) this.chase(dt, this.post, off > GATE_GUNNER_AI.roam ? this.t.run : GATE_GUNNER_AI.walk);
    else {
      this.path = [];
      this.blindT = this.hasLine(foe) ? 0 : this.blindT + dt;
      if (this.blindT >= GATE_GUNNER_AI.blind) this.shift(foe);
    }
    this.face(this.yawTo(foe.pos), dt, 6);
  }

  advanceVolley(dt, v) {
    const { raid } = this, { foe } = v;
    v.t += dt;
    if (!foe.alive) { this.volley = null; return; }
    if (v.t < v.at - GATEKEEPER_COMMAND.lock) {
      this.face(this.yawTo(foe.pos), dt, 12);
      return;
    }
    if (v.yaw == null) {
      const from = muzzleOf(this.pos, this.yaw), spot = raid.aimHeightFor(this);
      v.yaw = this.yaw = Math.atan2(spot.x - from.x, spot.z - from.z);
      v.spot = spot.clone();
    }
    this.yaw = v.yaw;
    if (v.t < v.at) return;
    const from = muzzleOf(this.pos, this.yaw);
    this.volley = null;
    if (!this.weapon.ready()) return;
    this.weapon.fire();
    this.recoilAnim = 1;
    raid.fireHitscan(this, false, from, v.yaw, GATE_SHOT.spread, this.shotDef, 1, null, raid.slopeTo(from, v.spot.x, v.spot.y, v.spot.z));
    this.shift(foe);
  }

  fire() {
    super.fire(undefined, this.shotDef);
    this.attackGap = rand(...GATE_GUNNER_AI.gap);
    if (!this.free && this.target) this.shift(this.target);
  }

  /** 追擊時不要疊在一起 */
  spreadOut(dt) {
    for (const g of this.gate.alive) {
      if (g === this) continue;
      const dx = this.pos.x - g.pos.x, dz = this.pos.z - g.pos.z, d = Math.hypot(dx, dz);
      if (d < 1e-3 || d >= MIN_SPREAD) continue;
      const k = (1 - d / MIN_SPREAD) * 2 * dt / d;
      this.raid.world.move(this.pos, dx * k, dz * k, this.radius);
    }
  }

  updateAimLine() {
    const v = this.volley, line = this.aimLine;
    if (!v && this.aimT == null) { line.visible = false; return; }
    const from = muzzleOf(this.pos, this.yaw), locked = v ? v.yaw != null : this.aimDuration - this.aimT < 0.25;
    const spot = v?.spot ?? this.raid.aimHeightFor(this);
    ClipBoss.prototype.showAimLine.call(this, from, this.yaw, spot, GATE_SHOT.range, locked);
    this.raid.warnOfGun(this, from, this.yaw, GATE_SHOT.range, Math.max(0, v ? v.at - v.t : this.aimDuration - this.aimT));
  }

  /** 舉槍等口令時也維持瞄準姿勢 */
  attackWarn(pose) { return this.volley ? 0 : super.attackWarn(pose); }
}
