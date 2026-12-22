import * as THREE from 'three';
import { CHASE, OUTNUMBERED } from '../data/enemyAI.js';
import { rand } from '../core/util.js';
import { Enemy, DORMANT_RANGE } from './enemy.js';
import { EnemyMemory } from './enemyMemory.js';
import { nextState, STATES } from './enemyStates.js';
import { chooseFoe } from './enemyTargeting.js';
import { organize } from './enemySquad.js';
import { sameCombatSide, STRAY_PROVOKE, WARY_WATCH } from './factions.js';

const MOODS = { combat: 'combat', track: 'search', search: 'search', guard: 'search', flee: 'alert' };

/**
 * 一般敵人。每次思考固定四步：記憶（enemyMemory）→ 選目標（enemyTargeting）→ 狀態（enemyStates 的 RULES）→ 行動。
 * 外界的事件（被打、聽到、流彈、隊友回報）只寫入記憶。戰鬥動作與外觀沿用 Enemy。
 * Boss 與傭兵仍使用 Enemy 自己的狀態流程。
 */
export class Grunt extends Enemy {
  constructor(...args) {
    super(...args);
    this.state = 'idle';
    this.memory = new EnemyMemory(this);
    this.foe = null;              // 正在處理的敵人（記憶中的一筆）
    this.foeSince = 0;
    this.origin = this.pos.clone(); // 離開待機時的位置，追擊上限從這裡量
    this.leashed = false;         // 追過頭了，不再追出去
    this.outnumbered = false;     // 劣勢退守中
    this.holding = false;         // 只還擊、不前進
    this.blocked = false;         // 走不到目前的目的地
    this.unreachableUntil = 0;
    this.coverAt = 0;
    this.shareT = rand(0, CHASE.shareInterval);
    this.allies = [];             // 現在聯絡得到的同伴
    this.task = null;             // 參與中的搜索任務
    this.lastHit = null;
    this.spot = null;
    this.spots = null;
    this.searchFoe = null;
  }

  get resting() { return this.state === 'idle' || this.state === 'return'; }
  get wideView() { return this.state === 'combat' || this.state === 'track' || this.state === 'flee'; }
  get canReactToShot() { return this.alive; }
  get atHome() { return Math.hypot(this.home.x - this.pos.x, this.home.z - this.pos.z) < CHASE.homeRadius; }
  get mood() {
    if (this.state === 'combat' && this.alertT > 0) return 'alert';
    if (this.state === 'suspect') return !this.memory.suspicion ? null : this.memory.suspicion.phase === 'look' ? 'search' : 'alert';
    return MOODS[this.state] ?? null;
  }

  // ---------- 1. 記憶：事件只寫入記憶 ----------
  hear(pos) { if (!this.dead && !this.f.flees) this.notice('noise', pos); }
  reactToShot(from) { this.notice('shot', from); }
  /** Boss 等舊流程的同伴呼叫支援 */
  enterSearch(pos) { this.notice('ally', pos); }

  notice(kind, pos) {
    if (this.dead || this.foe?.visible) return;
    this.memory.suspect(kind, new THREE.Vector3().copy(pos));
    if (this.resting) this.thinkSoon();
  }

  onAttacked(attacker, blocked = false, repeat = false) {
    if (this.dead || !attacker?.alive || sameCombatSide(this, attacker)) return;
    if (!this.hostileTo(attacker)) {
      const stray = attacker !== this.raid.player && attacker.target !== this;
      if (stray && blocked) return;
      if (!stray || Math.random() < STRAY_PROVOKE) this.raid.provoke(this, attacker);
      else this.provokedBy(attacker);
    }
    this.field?.stop();
    this.memory.hit(attacker, repeat);
    this.lastHit = { at: this.raid.elapsed, pos: this.memory.foes.get(attacker).pos };
    this.thinkSoon();
  }

  /** 戒備的對象不肯離開：開打，但對方沒出手的話很容易解除 */
  confront(o) {
    this.provokedBy(o);
    this.memory.see(o).wary = true;
    this.thinkSoon();
  }

  cornered(o) {
    this.raid.provoke(this, o);
    this.memory.see(o);
    this.thinkSoon();
  }

  scan() {
    const { memory: m, raid } = this;
    const view = this.view * this.awarenessScale * 1.15;
    m.beginScan();
    m.watch = null;
    if (m.threat) m.threat.visible = false;
    let watchD = Infinity, threatD = Infinity;
    for (const o of raid.actors) {
      if (o === this || !o.alive) continue;
      const d = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z);
      if (d > view) continue;
      if (this.hostileTo(o)) {
        if (this.canSee(o)) m.see(o);
      } else if (this.fears(o)) {
        if (d < threatD && this.canSee(o)) {
          threatD = d;
          m.threat = { actor: o, pos: o.pos.clone(), at: raid.elapsed, visible: true };
        }
      } else if (d <= WARY_WATCH && d < watchD && this.waryOf(o) && this.canSee(o)) {
        watchD = d;
        m.watch = o;
      }
    }
    if (!m.watch) this.warnT = 0;
  }

  // ---------- 溝通：看得到彼此才傳，且只傳親眼看見的 ----------
  linkedTo(o) {
    return o !== this && o.alive && sameCombatSide(this, o) && o.pos.distanceTo(this.pos) <= CHASE.linkRange &&
      this.raid.world.hasLOS(this.pos.x, this.pos.z, o.pos.x, o.pos.z, this.pos.y, o.pos.y);
  }

  get linked() { return this.raid.enemies.filter((o) => this.linkedTo(o)); }

  share() {
    if (this.resting) { this.allies = []; return; }
    const allies = this.allies = this.linked;
    const seen = [...this.memory.foes.values()].filter((f) => f.visible && !f.wary);
    for (const ally of allies) {
      if (!ally.memory) continue;
      for (const f of seen) {
        if (!ally.hostileTo(f.actor)) continue;
        ally.memory.told(f);
        if (ally.resting) ally.thinkSoon();
      }
    }
    this.countSides(allies.length + 1);
  }

  /** 擊殺後告訴同伴不用再找 */
  reportKill(actor) {
    for (const o of [this, ...this.linked]) {
      o.memory?.forget(actor);
      if (o.memory) o.thinkSoon();
    }
  }

  /** 正在互相打的第三方不算在敵方人數內 */
  countSides(ours) {
    if (!OUTNUMBERED.types.includes(this.typeId)) return;
    let foes = 0;
    for (const f of this.memory.foes.values()) {
      const { actor } = f;
      if (f.lost || f.cleared || !actor.alive) continue;
      const busy = f.visible && actor.sees && actor.target?.alive && !sameCombatSide(this, actor.target);
      if (!busy) foes++;
    }
    this.outnumbered = foes / ours >= (this.outnumbered ? OUTNUMBERED.leave : OUTNUMBERED.enter);
  }

  // ---------- 2～3. 選目標、決定狀態 ----------
  thinkSoon() { this.perceiveT = 0; }

  think() {
    this.perceiveT = this.t.perceiveInterval ?? 0.12;
    this.scan();
    this.memory.update(!!this.foe);
    this.updateLeash();
    const foe = chooseFoe(this);
    if (foe !== this.foe) {
      this.foe = foe;
      this.foeSince = this.raid.elapsed;
      this.aimT = null;
      this.stopMoving();
    }
    // 沿用的戰鬥動作、模型與預警讀這三個欄位；只在這裡寫入
    this.target = foe?.actor ?? null;
    this.sees = !!foe?.visible;
    if (foe) this.lastKnown.copy(foe.pos);
    else this.outnumbered = false;
    organize(this);
    this.setState(nextState(this));
  }

  updateLeash() {
    if (this.resting) return;
    const d = this.pos.distanceTo(this.origin);
    const limit = CHASE.leash[this.foe ? this.memory.tier(this.foe) : 2];
    if (d > limit) this.leashed = true;
    else if (d < limit / 2) this.leashed = false;
  }

  setState(next) {
    if (next === this.state) return;
    const from = this.state;
    STATES[from].exit?.(this);
    this.state = next;
    this.stopMoving();
    STATES[next].enter?.(this, from);
  }

  // ---------- 4. 行動 ----------
  update(dt) {
    if (this.dead) return;
    this.running = false;
    this.watching = false;
    this.status.update(dt);
    if (this.dead || this.dormant) return;
    this.tickBody(dt);
    this.perceiveT -= dt;
    // 揮砍到一半要打完
    const swinging = !!this.weapon.melee;
    if (!swinging && (this.perceiveT <= 0 || (this.target && !this.target.alive))) this.think();
    if ((this.shareT -= dt) <= 0) { this.shareT = CHASE.shareInterval; this.share(); }
    if (this.tickBusy(dt)) return;

    const x = this.pos.x, z = this.pos.z;
    if (swinging) this.meleeAttacking(dt);
    else STATES[this.state].update(this, dt);
    this.syncMesh(dt, this.pos.x - x, this.pos.z - z);
  }

  /** 離玩家很遠、沒事的敵人暫停更新；歸位途中也算 */
  get dormant() {
    if (!this.resting || this.foe || this.memory.suspicion || this.perceiveT <= 0) return false;
    const p = this.raid.player.pos, near = this.view * 1.15;
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > Math.max(DORMANT_RANGE, near) && !this.raid.nearbyMercenary(this.pos, near);
  }

  stopMoving() {
    this.path = [];
    this.repathT = 0;
    this.blocked = false;
    this.raid.paths.cancel(this);
  }

  /** 走向 goal，路線由尋路排隊計算。回傳 true = 到了，或走到底仍到不了（blocked） */
  chase(dt, goal, speed) {
    if (this.holding) { this.path = []; return false; }
    if (Math.hypot(goal.x - this.pos.x, goal.z - this.pos.z) < 0.5) { this.path = []; return true; }
    const { paths } = this.raid;
    this.repathT -= dt;
    if ((this.repathT <= 0 || !this.path.length) && !paths.pending(this)) {
      this.repathT = rand(0.35, 0.55);
      const queued = paths.request(this, this.pos, goal, this.radius, (path, reached, limited) => {
        this.path = path ?? [];
        this.blocked = !reached && !limited;
      });
      if (!queued) this.blocked = true;
    }
    if (this.path.length) this.followPath(dt, speed);
    return this.blocked && !this.path.length;
  }

  /** 射線上有不該打的第三方就先不開火 */
  clearShot() {
    const { pos, target } = this;
    const dx = target.pos.x - pos.x, dz = target.pos.z - pos.z, d = Math.hypot(dx, dz) || 1;
    return !this.raid.actors.some((o) => {
      if (o === this || o === target || !o.alive || sameCombatSide(this, o) || this.hostileTo(o)) return false;
      const ox = o.pos.x - pos.x, oz = o.pos.z - pos.z;
      const along = (ox * dx + oz * dz) / d;
      return along > 0 && along < d && Math.abs(ox * dz - oz * dx) / d < 0.7;
    });
  }

  die() {
    this.raid.paths.cancel(this);
    this.task?.lost(this);
    super.die();
  }
}
