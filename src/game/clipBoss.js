import * as THREE from 'three';
import { angleDiff, clamp, rand } from '../core/util.js';
import { applyPose, clipPose, mixPose, stride } from './bossClips.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { poseChibi } from './chibi.js';
import { Enemy } from './enemy.js';
import { makeAimLine } from './models.js';

const FADE = 0.09; // 兩個動作之間的銜接時間
const NO_GUARD = { ranged: 0, melee: 0, magic: 0 };

export const flatDist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** 地上的圓形預警：半透明圓面加外框，半徑 1，用 scale 縮放。 */
export function makeCircleWarning(color = 0xff3a28, fill = 0.18) {
  const mat = (opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), mat(fill)), new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), mat(0.75)));
  for (const part of group.children) part.renderOrder = 5;
  group.visible = false;
  return group;
}

/**
 * 用影格動作（bossClips.js）的單人 Boss 共用骨架。act 是目前的動作 { kind, clip, t, … }，沒有動作時由子類別的 think() 決定下一步。
 * 子類別提供：clips 動作、stance() 沒出招時的姿勢、think(dt) 找下一招、advance(dt, a) 推進目前的招式。
 * 天生護甲來自兵種設定的 guard，act.exposed 為真時歸零。
 */
export class ClipBoss extends Enemy {
  constructor(raid, id, pos, faction, profile, clips) {
    super(raid, id, pos, faction, profile);
    this.name = BOSSES[id]?.name ?? this.name; // 手下不在 BOSSES，由子類別取名
    this.isBoss = true;
    this.clips = clips;
    this.act = null;
    this.gapT = 0;    // 下一次出招前還要走動多久
    this.alertAnim = 0;
    this.fade = null;
    this.warnings = {};
    this.aimLine = makeAimLine();
    raid.scene.add(this.aimLine);
  }

  makeModel() { return makeBossModel(this.typeId); }

  /** 破綻：護甲歸零。 */
  get vulnerable() { return !!this.act?.exposed; }
  get guard() { return this.vulnerable ? NO_GUARD : this.t.guard; }
  get noBackstab() { return true; }
  /** 刀槍與法術都打不斷他的動作。 */
  stagger() {}
  /** 不躲掩體，直接過去查看。 */
  reactToShot(from) { if (this.canReactToShot) this.enterSearch(from); }

  // ---------- 判斷 ----------
  /** 看得到目標，中間也沒有擋得住攻擊的掩體。 */
  get exposed() {
    const t = this.target;
    return !!t?.alive && this.sees && !this.raid.world.coverBetween(this.pos.x, this.pos.z, t.pos.x, t.pos.z);
  }
  straightTo(to, radius = this.radius) {
    const { world } = this.raid;
    return !world.bigGap(this.pos.y, to.y) && world.clearPath(this.pos, to, radius);
  }
  get healing() { return !!(this.target?.heal || this.target?.field?.heal); }

  // ---------- 動作 ----------
  /** 出招時要邊走邊做的，extra 給 steps: true，雙腳會照走路的步伐。 */
  play(kind, extra) {
    if (this.motion) this.fade = { from: this.motion, t: 0 };
    this.act = { kind, clip: this.clips[kind], t: 0, ...extra };
    this.path = [];
    this.repathT = 0;
    return this.act;
  }
  idle(gap) {
    if (this.motion) this.fade = { from: this.motion, t: 0 };
    this.gapT = Array.isArray(gap) ? rand(...gap) : gap;
    this.act = null;
  }

  doCombat(dt) {
    if (this.sees && this.target) this.lastKnown.copy(this.target.pos);
    if (this.act) {
      this.act.t += dt;
      this.advance(dt, this.act);
      return;
    }
    this.gapT -= dt;
    this.think(dt);
  }

  /** 跑向最後看到目標的位置，太久沒看到就放棄。 */
  pursue(dt, speed, giveUp) {
    this.lostT = this.sees ? 0 : this.lostT + dt;
    const arrived = this.chase(dt, this.lastKnown, speed);
    if (!this.sees && (arrived || this.lostT > giveUp)) this.enterSearch(this.lastKnown, true);
  }

  /** 朝 yaw 走一步，撞牆或前方有落差就不走，回傳 false。 */
  walk(dt, yaw, speed) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), { world } = this.raid;
    const ahead = new THREE.Vector3(this.pos.x + dx * 0.7, this.pos.y, this.pos.z + dz * 0.7);
    if (!world.clearPath(this.pos, ahead, this.radius)) return false;
    world.move(this.pos, dx * speed * dt, dz * speed * dt, this.radius);
    return true;
  }

  // ---------- 閃避來彈 ----------
  /** 閃過 shooter 的一發：空著手就順勢朝 yaw 墊步（def：dist、time），出招中只側身讓過。給 interceptRanged 回傳用。 */
  dodgeShot(shooter, def, hint) {
    const now = this.raid.elapsed, kind = this.act?.kind;
    if (now - (this.dodgedAt ?? -1) > 0.05) {
      this.dodgedAt = now;
      this.raid.effects.dust(this.pos);
      this.raid.enemySound(this, 'swing');
      this.hintOnce(shooter, hint);
      if (!kind) this.startDash(def);
    }
    return 'evade';
  }
  /** 同一場戰鬥只提醒玩家一次。 */
  hintOnce(shooter, text) {
    if (this.hinted || shooter !== this.raid.player) return;
    this.hinted = true;
    this.raid.ui.message(text, '#ffd58a');
  }
  startDash({ dist, time, veer, stop }) {
    const side = Math.random() < 0.5 ? 1 : -1, toward = this.yawTo(this.lastKnown), left = flatDist(this.pos, this.lastKnown) - stop;
    const length = Math.min(dist, Math.max(1.2, left)), near = left < 1.2;
    // 夠近時改成往旁邊閃，走不通就換邊
    for (const turn of near ? [side * 1.6, -side * 1.6] : [side * veer, -side * veer, 0]) {
      const yaw = toward + turn, to = new THREE.Vector3(this.pos.x + Math.sin(yaw) * length, this.pos.y, this.pos.z + Math.cos(yaw) * length);
      to.y = this.raid.world.walkHeightAt(to.x, to.z, this.pos.y);
      if (!this.straightTo(to)) continue;
      this.play('dash', { yaw, speed: length / time, time });
      return;
    }
  }
  advanceDash(dt, a) {
    this.raid.world.move(this.pos, Math.sin(a.yaw) * a.speed * dt, Math.cos(a.yaw) * a.speed * dt, this.radius);
    this.yaw = this.yawTo(this.lastKnown);
    if (a.t >= a.time) this.idle(0);
  }

  // ---------- 近戰 ----------
  /** 沿著面向前衝，從 a.t = start 起花 time 秒衝 dist 公尺，貼到對手就停。 */
  lunge(a, start, time, dist) {
    const moved = clamp((a.t - start) / time, 0, 1) * dist;
    if (moved <= (a.moved ?? 0)) return;
    this.raid.meleeLunge(this, false, this.yaw, moved - (a.moved ?? 0));
    a.moved = moved;
  }

  /** 判定持續期間每幀檢查，每名目標只會中一次。a.anchor 是判定原點，a.hits 是打中的人。 */
  strike(a, move) {
    const { raid } = this, { world } = raid, from = a.anchor;
    if (a.t < move.hit) { raid.warnMercenariesOfMelee(this, move, move.hit - a.t, a); return; }
    if (!a.struck) {
      a.struck = true;
      raid.effects.slash(from, this.yaw, move, 0xffd8c8, 1);
      raid.enemySound(this, 'swing');
    } else if (a.t >= move.hit + move.active) return;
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
  /** 從 from 朝 yaw 畫紅線，高低對準 spot，碰到牆為止。 */
  showAimLine(from, yaw, spot, range, locked) {
    const line = this.aimLine, slope = this.raid.slopeTo(from, spot.x, spot.y, spot.z), dx = Math.sin(yaw), dz = Math.cos(yaw), thick = locked ? 1.8 : 1;
    const length = Math.max(0.01, this.raid.world.shotDist(from.x, from.y, from.z, dx, slope, dz, range));
    line.visible = true;
    line.scale.set(thick, thick, Math.hypot(length, slope * length));
    line.rotation.set(-Math.atan(slope), yaw, 0, 'YXZ');
    line.position.set(from.x + dx * length / 2, from.y + slope * length / 2, from.z + dz * length / 2);
    line.material.opacity = locked ? 0.9 : 0.45;
  }
  updateAimLine() {}
  /** 出招用地面範圍、紅線與動作提示，不套用全身閃白。 */
  attackWarn() { return 0; }
  attackMotion() { return null; }

  /** 每幀都會呼叫，死亡後也會，用來更新預警與場上的東西。 */
  updateExtras() {}
  update(dt) {
    super.update(dt);
    this.aimLine.visible = false;
    this.updateExtras(dt, this.dead ? null : this.act);
  }

  poseBody(dt, pose, attackMotion, moving) {
    // 經過路徑點時會有一幀沒有前進，沿用上一幀的走跑，否則姿勢會閃一下
    const still = !moving && this.gaitWas?.moving, gaitNow = { moving, running: this.running };
    if (still) { moving = true; this.running = this.gaitWas.running; }
    this.gaitWas = gaitNow;
    const a = this.act, running = moving && this.running, time = this.raid.elapsed + this.animT0;
    const alert = this.watching || this.state !== 'patrol' ? 1 : 0;
    this.alertAnim += (alert - this.alertAnim) * (1 - Math.exp(-9 * dt));
    let motion = a?.clip ? clipPose(a.clip, a.t) : this.stance({ moving, running, alert: this.alertAnim }, this.mesh.userData.gait);
    const stepping = moving && (!a?.clip || !!a.steps);
    if (stepping && a?.steps) stride(motion, this.mesh.userData.gait, 0.5);
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t < FADE) motion = mixPose(this.fade.from, motion, this.fade.t / FADE);
      else this.fade = null;
    }
    poseChibi(this.mesh, { time, moving: moving ? 1 : 0, running });
    applyPose(this.mesh, motion, { time, stepping });
    // 轉完一圈和沒轉一樣，銜接下一個動作時才不會倒轉回來
    this.motion = { ...motion, whirl: angleDiff(0, motion.whirl) };
  }

  die() {
    this.act = null;
    this.jumpY = null;
    const { inner, head, feet } = this.mesh.userData;
    for (const part of [inner, head, feet]) part.quaternion.identity();
    super.die();
  }
}
