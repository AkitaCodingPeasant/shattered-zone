import * as THREE from 'three';
import { DUMMY_STATS } from '../data/hideout.js';
import { cyl, mat, part, sphere, torus } from './chibiParts.js';
import { Enemy } from './enemy.js';
import { updateStatusMark } from './status.js';

const PROFILE = { name: '訓練假人', hp: 1e9, view: 0, armor: [null, null], poise: 0 };
const TILT = 0.32;   // 被打中時最多往後倒幾弧度
const _hit = new THREE.Color(0x8a2a1c), _none = new THREE.Color(0);

/** 稻草假人：木樁插在地上，稻草身體與橫木掛在 body，被打時只有 body 搖晃 */
function makeModel() {
  const root = new THREE.Group(), body = new THREE.Group();
  const wood = mat('dummy-wood', 0x7a5634), straw = mat('dummy-straw', 0xd2b05e, { r: 1 }), sack = mat('dummy-sack', 0xc4ab82, { r: 1 });
  const rope = mat('dummy-rope', 0x6f5130, { r: 1 }), ink = mat('dummy-ink', 0x3a2a20);
  root.add(part(cyl(0.34, 0.4, 0.1, 10), wood, 0, 0.05, 0));
  body.add(
    part(cyl(0.06, 0.07, 1.1, 8), wood, 0, 0.55, 0),
    part(cyl(0.27, 0.31, 0.55, 12), straw, 0, 0.72, 0),
    part(cyl(0.045, 0.045, 1.05, 8), wood, 0, 0.88, 0, 0, 0, Math.PI / 2),
    part(cyl(0.085, 0.1, 0.26, 8), straw, 0.4, 0.88, 0, 0, 0, Math.PI / 2),
    part(cyl(0.085, 0.1, 0.26, 8), straw, -0.4, 0.88, 0, 0, 0, -Math.PI / 2),
    part(torus(0.3, 0.025), rope, 0, 0.55, 0, Math.PI / 2),
    part(torus(0.285, 0.025), rope, 0, 0.88, 0, Math.PI / 2),
    part(sphere(0.27), sack, 0, 1.25, 0),
    part(torus(0.14, 0.025), rope, 0, 1.02, 0, Math.PI / 2),
    part(sphere(0.035), ink, 0.1, 1.28, 0.25),
    part(sphere(0.035), ink, -0.1, 1.28, 0.25),
  );
  root.add(body);
  root.userData.body = body;
  return root;
}

/**
 * 訓練場的假人：打不死、不移動、不還手，也不會察覺任何人。命中判定、狀態效果與背刺和一般敵人相同。
 * 傷害先累加，每一幀由 takeHits() 取走，所以散彈同一發的彈丸會合成一個數字。
 */
export class TrainingDummy extends Enemy {
  constructor(raid, pos, yaw) {
    super(raid, 'dummy', pos, 'raider', PROFILE);
    this.name = PROFILE.name;
    this.yaw = yaw;
    this.hits = { direct: null, dot: 0 };
    this.stats = null; // { total 累計, first 第一下的傷害, start, last 第一下與最後一下的時間, idle 多久沒被打 }
    this.tilt = 0;
    this.tiltYaw = 0;
    this.lit = false;
    this.syncMesh();
  }

  makeModel() { return makeModel(); }
  hostileTo() { return false; }
  get resting() { return false; } // 正面不算背刺，要繞到背後
  get canReactToShot() { return false; }
  reactToShot() {}
  hear() {}
  onAttack() {}
  onAttacked() {}
  enterSearch() {}
  enterCombat() {}
  provokedBy() {}
  stagger() {}

  damage(amount, attacker = null, opts = {}) {
    if (opts.dot) this.hits.dot += amount;
    else {
      const hit = this.hits.direct ??= { amount: 0, crit: false, armored: true };
      hit.amount += amount;
      hit.crit ||= !!opts.crit;
      hit.armored &&= !!opts.armored; // 有一顆打穿就不算被擋下
      const from = opts.attackFrom ?? attacker?.pos;
      if (from) this.tiltYaw = Math.atan2(this.pos.x - from.x, this.pos.z - from.z) - this.yaw;
      this.tilt = 1;
    }
  }

  /** 取走這一幀累積的傷害並記進統計：[{ amount, crit, armored, dot }] */
  takeHits(now) {
    const { direct, dot } = this.hits, out = [];
    if (direct) out.push(direct);
    if (dot) out.push({ amount: dot, dot: true });
    if (!out.length) return out;
    this.hits = { direct: null, dot: 0 };
    const sum = out.reduce((n, h) => n + h.amount, 0);
    const s = this.stats ??= { total: 0, first: sum, start: now, last: now, idle: 0 };
    s.total += sum;
    s.last = now;
    s.idle = 0;
    return out;
  }

  /** 每秒傷害：從第一下算到最後一下。第一下是起點，不算進去；只打一下時沒有 */
  get dps() {
    const s = this.stats, time = s ? s.last - s.start : 0;
    return time > 0.05 ? (s.total - s.first) / time : null;
  }

  update(dt) {
    this.status.update(dt);
    const w = this.raid.player.weapon;
    if (this.stats && !w?.reloading && !w?.cycling && (this.stats.idle += dt) >= DUMMY_STATS.reset) this.stats = null;
    this.tilt = Math.max(0, this.tilt - dt / DUMMY_STATS.hurt);
    this.syncMesh();
  }

  syncMesh() {
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = this.yaw;
    const { body } = this.mesh.userData;
    const lean = Math.sin(this.tilt * Math.PI * 2.5) * this.tilt * TILT;
    body.rotation.set(Math.cos(this.tiltYaw) * lean, 0, -Math.sin(this.tiltYaw) * lean);
    const lit = this.tilt > 0.7;
    if (lit !== this.lit) {
      this.lit = lit;
      for (const m of this.clip.mats.values()) m.emissive?.copy(lit ? _hit : _none);
    }
    this.indicator?.userData.set(null);
    if (this.statusMark) updateStatusMark(this.statusMark, this.status);
  }
}
