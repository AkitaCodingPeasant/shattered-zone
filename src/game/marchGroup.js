import * as THREE from 'three';
import { angleDiff } from '../core/util.js';
import { EnemyGroup, heal } from './enemyGroup.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const REACH = 9;         // 隊員離集合點多近算跟上（公尺）
const FOLLOW = 0.6;      // 幾成的人跟上才繼續走
const PATIENCE = 20;     // 等脫隊的人最多等多久（秒）
const PATH_LIMIT = 20000; // 一段路線最多展開幾格
const SLOT_TIME = 0.4;   // 多久重算一次隊形位置（秒）
/** 隊形：每個人站在集合點的 [右方, 前方] 幾公尺 */
const FORMATIONS = {
  wedge: [[0, 1.5], [-2, 0], [2, 0], [-4, -1.5], [4, -1.5], [0, -2.5], [-2, -4], [2, -4]],
  convoy: [[-1.4, 4], [1.6, 4.4], [-2.6, 0.8], [2.6, 0.6], [-2.4, -2.4], [2.4, -2.6], [0, -4.6], [0, 6.8], [-4, 2.6], [4, 2.4], [-4, -1], [4, -1.2]],
};

/**
 * 行軍的隊伍：集合點沿著路線一直往前移，隊員各自站在隊形的位置上跟著走。
 * 有人遇敵就整隊停下，打完歸隊再繼續；離玩家再遠也不休眠（parked 之後才會）。
 * advance(dt) 由事件每格呼叫。
 */
export class MarchGroup extends EnemyGroup {
  /** pace 集合點前進的速度（公尺／秒）；formation 見 FORMATIONS */
  constructor(raid, pos, members, { pace = 2, formation = 'wedge' } = {}) {
    super(raid, pos, members, 'march');
    this.activities = [['治療', heal], ['行軍', march]];
    this.pace = pace;
    this.formation = FORMATIONS[formation];
    this.heading = 0;
    this.path = null;      // 剩下的路線點
    this.arrived = false;
    this.failed = false;   // 最近一次 goTo 走不到
    this.waitT = 0;
    this.boss = null;      // 一起走的 Boss（用自己的行為，跟著集合點走）
    this.followers = [];   // Boss 的手下，站在隊伍後面的位置
    this.vanguard = null;  // 走在最前面的盾兵（squadShield.js），也算在 followers 裡
    this.station = null;   // 守住的位置 { pos, group }（station.js），離場時清掉
    this.parked = false;   // 固定駐守：離玩家遠就跟一般敵人一樣休眠
  }

  get dormant() { return this.parked && !(this.vanguard?.alive && !this.vanguard.resting) && super.dormant; }
  /** 帶頭的盾兵倒了 */
  get shieldDown() { return !!this.vanguard?.dead; }
  /** 還在趕路 */
  get busy() { return !!this.path; }
  allowsLoot() { return false; }
  split(e) { e.regrouping = false; return this; } // 走散的人等一下再跟
  plan() {}
  /** 沒有人在交戰、搜索 */
  get calm() { return this.alive.every((e) => e.resting) && this.followers.every((e) => !e.alive || e.resting) && !(this.boss?.alive && this.boss.sees); }
  get units() { return [...this.alive, ...[this.boss, ...this.followers].filter((e) => e?.alive)]; }

  /** 收編別隊的人 */
  take(units) {
    this.members = [...this.alive, ...units];
    for (const e of units) { e.group = this; e.home = this.rally; }
  }

  /** 出發去 pos。done(走得到, 路線長度)；weights 讓路線避開某些格子（World.findPath） */
  goTo(pos, { weights = null, limit = PATH_LIMIT, done = null } = {}) {
    this.arrived = this.failed = false;
    this.path = null;
    const ok = this.raid.paths.request(this, this.rally, pos, 0.6, (path, reached) => {
      let length = 0, from = this.rally;
      for (const p of path ?? []) { length += flat(from, p); from = p; }
      this.failed = !path?.length;
      this.path = path?.length ? [...path] : null;
      this.reached = reached;
      done?.(reached, length);
    }, weights, limit);
    if (!ok) { this.failed = true; done?.(false, 0); }
  }

  /** 照現成的路線走 */
  follow(path) { this.raid.paths.cancel(this); this.path = [...path]; this.arrived = this.failed = false; this.reached = true; }
  stop() { this.raid.paths.cancel(this); this.path = null; }

  advance(dt) {
    if (!this.path || !this.calm) return;
    const units = this.units, near = units.filter((e) => flat(e.pos, this.rally) < REACH).length;
    if (near < Math.ceil(units.length * FOLLOW) && (this.waitT += dt) < PATIENCE) return;
    if (this.waitT >= PATIENCE + 6 || near >= units.length * FOLLOW) this.waitT = 0;
    let step = this.pace * dt;
    const { rally, path } = this;
    while (step > 0 && path.length) {
      const to = path[0], d = flat(rally, to);
      if (d <= step) { rally.copy(to); path.shift(); step -= d; continue; }
      const k = step / d;
      this.heading = Math.atan2(to.x - rally.x, to.z - rally.z);
      rally.set(rally.x + (to.x - rally.x) * k, rally.y + (to.y - rally.y) * k, rally.z + (to.z - rally.z) * k);
      rally.y = this.raid.world.walkHeightAt(rally.x, rally.z, rally.y);
      step = 0;
    }
    if (!path.length) { this.path = null; this.arrived = true; }
  }

  /** e 在隊形裡的位置；那裡站不了人就用集合點 */
  slotOf(e) {
    if (e.slotAt?.group === this && this.raid.elapsed < e.slotAt.until) return e.slotAt.pos;
    const front = this.vanguard?.alive ? 1 : 0;
    const n = e === this.vanguard ? 0 : front + (this.followers.includes(e) ? this.alive.length + this.followers.indexOf(e) : Math.max(0, this.alive.indexOf(e)));
    const [x, z] = this.formation[n % this.formation.length], { world } = this.raid;
    const sin = Math.sin(this.heading), cos = Math.cos(this.heading);
    const pos = new THREE.Vector3(this.rally.x + sin * z - cos * x, this.rally.y, this.rally.z + cos * z + sin * x);
    pos.y = world.walkHeightAt(pos.x, pos.z, this.rally.y);
    if (Math.abs(pos.y - this.rally.y) > 1.2 || !world.standable(pos, e.radius) || !world.clearPath(this.rally, pos, 0.3)) pos.copy(this.rally);
    e.slotAt = { group: this, pos, until: this.raid.elapsed + SLOT_TIME };
    return pos;
  }
}

/** 走到自己的位置；落後越多走越快 */
function march(e, dt) {
  const { group } = e, to = group.slotOf(e), d = flat(e.pos, to);
  const [start, stop] = e.slotAt?.look == null ? [2, 0.9] : [0.7, 0.3]; // 有指定座位的要站準一點
  if (d > (e.marching ? stop : start)) {
    e.marching = true;
    e.chase(dt, to, d > 14 ? e.t.run : e.t.speed * (d > 6 ? 1 : d > 3 ? 0.75 : 0.5));
    return true;
  }
  if (e.marching) { e.marching = false; e.stopMoving(); }
  const n = group.alive.indexOf(e), look = e.slotAt?.look ?? group.heading + (n % 2 ? 0.5 : -0.5) * Math.ceil(n / 2) * 0.8 + Math.sin(e.raid.elapsed * 0.5 + n) * 0.3;
  if (Math.abs(angleDiff(e.yaw, look)) > 0.05) e.face(look, dt, 2);
  return true;
}
