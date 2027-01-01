import * as THREE from 'three';
import { CHASE, GUNNER, HOLD, OUTNUMBERED, PURSUIT, SHOTGUN, SPACING } from '../data/enemyAI.js';
import { ENEMY_EVADE, ENEMY_STAMINA, MELEE_PRESS } from '../data/enemyCombat.js';
import { angleDiff, rand } from '../core/util.js';
import { Enemy, DORMANT_RANGE } from './enemy.js';
import { EnemyMemory } from './enemyMemory.js';
import { EnemyGroup } from './enemyGroup.js';
import { holdStation, nextState, STATES } from './enemyStates.js';
import { chooseFoe } from './enemyTargeting.js';
import { organize } from './enemySquad.js';
import { dropChase, updatePursuit } from './pursuit.js';
import { followShield } from './shelter.js';
import { sameCombatSide, STRAY_PROVOKE, WARY_WATCH } from './factions.js';

const _side = new THREE.Vector3();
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
    this.leashed = false;         // 追過頭了，不再追出去（交火中不受限）
    this.leashLimit = CHASE.leash[2]; // 目前的追擊上限；放棄目標後沿用，不會突然縮短
    this.outnumbered = false;     // 劣勢退守中
    this.holding = false;         // 只還擊、不前進
    this.push = null;             // 正要換過去的射擊位置 { pos, stop, until }，視線斷了也會走完
    this.blocked = false;         // 走不到目前的目的地
    this.unreachableUntil = 0;
    this.coverAt = 0;
    this.shareT = rand(0, CHASE.shareInterval);
    this.regrouping = false;      // 正在走回集合點
    this.activity = null;         // 待機中正在做的事（除錯顯示用）
    this.neighbors = [];          // 身邊的同陣營，走位時避開
    this.ranging = 0;             // 正在前進（1）或後退（-1）調整距離
    this.closing = false;         // 刀正在逼近
    this.backing = false;         // 戒備後退中
    this.holdSpot = null;         // 盯守的位置
    this.holdFar = false;         // 已經退到盯守距離
    this.escorting = false;       // 正跟著搜索的隊友靠近
    this.allies = [];             // 現在聯絡得到的同伴
    this.task = null;             // 參與中的搜索任務
    this.posts = null;            // 據點槍手可用的掩體中心（coverGunner.js）
    this.post = null;             // 正在用的那一處
    this.spot = null;
    this.spots = null;
    this.searchFoe = null;
    this.hideT = 0;               // 盾兵已經夠近、卻還躲在後面多久了
    this.brokeOut = false;        // 已經離開盾兵背後衝出去（shelter.js）
    this.quick = false;           // 剛看到敵人，下一發馬上射出（t.quickShot）
    this.stamina = 1;
    this.winded = false;          // 跑到力竭，只能用走的
    this.recovering = false;      // 力竭又追不上，先退到掩體
    this.easy = false;            // 對手是沒還手的玩家，追得比較鬆（pursuit.js）
    this.charging = false;        // 已經衝出去了
    this.dropped = false;         // 退回崗位時看不到人，收手了
    this.chaseT = 0;              // 連續追了多久都沒進到出手距離
    this.quitAt = this.quitUntil = this.quitNear = 0; // 放棄追擊的時間、到什麼時候、靠多近會再追
    this.zoneOpen = false;        // 守點時：對手在範圍內（station.js）
    this.fallingBack = false;     // 守點時：正在退回守點
    // 沒有編隊的人自成一隊，守在出生的位置
    this.group = new EnemyGroup(this.raid, this.pos, [this], 'post');
  }

  get mergesModel() { return true; }
  get mode() { return this.raid.mode; }
  get aimDuration() { return this.quick ? this.t.quickShot[this.weapon.kind] * this.mode.pace : super.aimDuration * (this.posts ? GUNNER.aim : 1); }
  /** 用刀的打法（近戰與霰彈槍）：主動逼近、親自去查消失點 */
  get ambushes() { return !this.rushes; }
  get rushes() { return this.isMelee || this.weapon.def.pellets > 1; }
  get station() { return this.group.station; }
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
  /** hearRange：只理會這個距離內的聲音（行軍中的大軍） */
  hear(pos) { if (!this.dead && !this.f.flees && !(this.pos.distanceTo(pos) > this.hearRange)) this.notice('noise', pos); }
  reactToShot(from, shooter = null) {
    if (shooter) this.memory.attackedBy(shooter);
    this.notice('shot', from);
  }
  /** Boss 等舊流程的同伴呼叫支援 */
  enterSearch(pos) { this.notice('ally', pos); }

  notice(kind, pos) {
    if (this.dead || this.foe?.visible || this.group.wake) return;
    this.memory.suspect(kind, new THREE.Vector3().copy(pos));
    if (this.resting) this.thinkSoon();
  }

  onAttacked(attacker, blocked = false, repeat = false) {
    if (this.dead || !attacker?.alive || sameCombatSide(this, attacker)) return;
    this.truce?.struck(attacker);
    if (!this.hostileTo(attacker)) {
      const stray = attacker !== this.raid.player && attacker.target !== this;
      if (stray && blocked) return;
      if (!stray || Math.random() < STRAY_PROVOKE) this.raid.provoke(this, attacker);
      else this.provokedBy(attacker);
    }
    this.field?.stop();
    this.memory.hit(attacker, repeat);
    // 追過頭往回走時被打：先轉身看，看到人就重新追擊，看不到就躲。已經在躲又中彈，表示躲錯邊，改用新猜的位置
    if (this.leashed && !repeat) {
      const { suspicion, foes } = this.memory, { pos } = foes.get(attacker);
      if (suspicion?.kind === 'shot') suspicion.pos.copy(pos);
      else this.notice('shot', pos);
    }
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
    if (this.truce?.active) m.forget(raid.player);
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
      this.raid.world.hasSightLOS(this.pos.x, this.pos.z, o.pos.x, o.pos.z, this.pos.y, o.pos.y);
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

  /** 打出攻擊：聯絡得到的同伴立刻一起對付這個目標，原本只是戒備的也會加入 */
  onStruck() {
    const { foe } = this;
    if (!foe?.actor.alive) return;
    for (const ally of this.linked) {
      if (!ally.memory || ally.memory.foes.get(foe.actor)?.visible || ally.truce?.lets(foe.actor)) continue;
      const joined = !ally.hostileTo(foe.actor);
      if (joined) ally.provokedBy(foe.actor);
      const known = ally.memory.foes.has(foe.actor);
      ally.memory.told(foe);
      // 因戒備而起的，同伴也一樣容易解除
      if (!known && (joined || foe.wary)) ally.memory.foes.get(foe.actor).wary = foe.wary;
      ally.memory.suspicion = null;
      ally.thinkSoon();
    }
  }

  fire(...args) {
    super.fire(...args);
    this.quick = false;
    this.onStruck();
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
    if (!OUTNUMBERED.types.includes(this.typeId) || (this.isMelee && this.group.vanguard)) return; // 有盾兵的隊伍，近戰兵不退守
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
    this.neighbors = this.raid.enemies.filter((o) => o !== this && o.alive && sameCombatSide(this, o) && o.pos.distanceTo(this.pos) < 6);
    this.memory.update(!!this.foe);
    this.updateLeash();
    dropChase(this);
    const foe = chooseFoe(this);
    if (foe !== this.foe) {
      this.foe = foe;
      this.foeSince = this.raid.elapsed;
      this.aimT = null;
      this.charging = false;
      this.chaseT = 0;
      this.stopMoving();
    }
    // 沿用的戰鬥動作、模型與預警讀這三個欄位；只在這裡寫入
    this.target = foe?.actor ?? null;
    this.sees = !!foe?.visible;
    if (foe) this.lastKnown.copy(foe.pos);
    else this.outnumbered = false;
    organize(this);
    this.setState(nextState(this));
    if (this.state !== 'combat') { this.ranging = 0; this.closing = false; }
  }

  /** 追擊上限只管對方沒還手的追逐；交火中一律繼續打，停火 CHASE.recentHit 秒後才算追過頭 */
  updateLeash() {
    if (this.station) { this.leashed = false; return; } // 守點的隊伍用自己的範圍
    const { vanguard } = this.group; // 跟著盾兵推進時不受追擊上限限制
    if (this.memory.underFire || (this.isMelee && vanguard?.alive && !vanguard.resting)) { this.leashed = false; return; }
    if (this.resting) return;
    const d = this.pos.distanceTo(this.origin);
    if (this.foe) this.leashLimit = CHASE.leash[this.memory.tier(this.foe)];
    if (d > this.leashLimit) this.leashed = true;
    else if (d < this.leashLimit / 2) this.leashed = false;
  }

  setState(next) {
    if (next === this.state) return;
    const from = this.state;
    STATES[from].exit?.(this);
    this.state = next;
    this.holdSpot = null;
    this.stopMoving();
    STATES[next].enter?.(this, from);
  }

  // ---------- 4. 行動 ----------
  update(dt) {
    if (this.dead) return;
    this.tickStamina(dt);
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
    else {
      updatePursuit(this, dt);
      this.act(dt);
      if (this.pos.x === x && this.pos.z === z && this.aimT == null) this.makeRoom(dt);
    }
    this.syncMesh(dt, this.pos.x - x, this.pos.z - z);
  }

  /** 執行目前狀態的行動；渡鴉用自己的打法取代其中幾種 */
  act(dt) {
    if (holdStation(this, dt) || followShield(this, dt)) return;
    STATES[this.state].update(this, dt);
  }

  // ---------- 走位 ----------
  /** 走路時往旁邊讓開隊友；旁邊沒空間就照原路走，可以短暫穿過 */
  stepAlong(dx, dz, step) {
    let sx = 0, sz = 0, behind = false;
    for (const o of this.neighbors) {
      const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z, d = Math.hypot(ox, oz);
      if (!o.alive || d >= SPACING.walk) continue;
      const push = 1 - d / SPACING.walk;
      // 只取橫向；完全重疊或前後對齊時，由編號決定各讓哪一邊
      let side = ox * -dz + oz * dx;
      if (Math.abs(side) < 0.15) side = this.raid.enemies.indexOf(this) < this.raid.enemies.indexOf(o) ? 1 : -1;
      sx += -dz * Math.sign(side) * push;
      sz += dx * Math.sign(side) * push;
      const ahead = -(ox * dx + oz * dz);
      if (ahead > 0.2 || (d < 0.2 && side < 0)) behind = true;
    }
    if (sx || sz) {
      const nx = dx + sx * SPACING.steer, nz = dz + sz * SPACING.steer, n = Math.hypot(nx, nz);
      const to = _side.copy(this.pos);
      to.x += nx / n;
      to.z += nz / n;
      if (this.raid.world.clearPath(this.pos, to, this.radius)) { dx = nx / n; dz = nz / n; }
      if (behind) step *= SPACING.followRate;
    }
    super.stepAlong(dx, dz, step);
  }

  /** 隊友佔著 p 附近：走到旁邊就算到，不必硬擠上去。要翻東西的人例外，得走到箱子旁 */
  besideCrowded(p) {
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < SPACING.stand && !this.field?.target
      && this.neighbors.some((o) => o.alive && Math.hypot(p.x - o.pos.x, p.z - o.pos.z) < SPACING.walk);
  }

  /** 主動逼近的人才算體力；鎮壓部隊（meleeTraits）不會累。看的是上一格有沒有在跑 */
  tickStamina(dt) {
    if (!this.t.standard || !this.rushes || this.t.meleeTraits) return;
    const { run, rest, restart } = ENEMY_STAMINA;
    if (this.running && this.state !== 'flee') {
      this.stamina = Math.max(0, this.stamina - dt / run);
      if (!this.stamina) this.winded = true;
    } else {
      this.stamina = Math.min(1, this.stamina + dt / rest);
      if (this.stamina >= restart) this.winded = this.recovering = false;
    }
  }

  /** 力竭時離對手太遠就先退開，回復後才再上。d 是與對手的距離 */
  givesUpChase(d) {
    this.recovering = this.winded && d > (this.recovering ? CHASE.closeRange : ENEMY_STAMINA.retreat);
    return this.recovering;
  }

  followPath(dt, speed, arrival) {
    const rush = speed === this.t.run;
    if (rush && this.easy) speed = this.winded ? PURSUIT.walk : PURSUIT.run;
    else if (rush && this.winded) speed = this.t.speed;
    const [to, next] = this.path;
    if (to && this.besideCrowded(to) && (!next || this.raid.world.clearPath(this.pos, next, this.radius))) arrival = SPACING.stand;
    const done = super.followPath(dt, speed, arrival);
    if (rush && this.easy && !this.winded && !done) this.running = true;
    return done;
  }

  /**
   * 站著時跟隊友太近：慢慢往外挪開，不影響面向。
   * 把每個隊友的方向加總，夾在中間時會互相抵消，不會左右來回。
   */
  makeRoom(dt) {
    let sx = 0, sz = 0;
    for (const o of this.neighbors) {
      const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z, d = Math.hypot(ox, oz);
      if (!o.alive || d >= SPACING.stand) continue;
      const push = SPACING.stand - d;
      // 完全重疊時，由編號決定各往哪一邊
      if (d < 0.05) sx += this.raid.enemies.indexOf(this) < this.raid.enemies.indexOf(o) ? push : -push;
      else { sx += (ox / d) * push; sz += (oz / d) * push; }
    }
    const n = Math.hypot(sx, sz);
    if (n < 0.05) return;
    const step = this.t.speed * 0.5 * this.moveMul * dt * Math.min(1, n / 0.3) / n;
    // 正在對峙的槍手：不會為了讓位退進牆角後面，看不到人又走回來
    if (this.state === 'combat' && this.sees && !this.rushes) this.sidle(Math.atan2(sx, sz), step * n);
    else this.raid.world.move(this.pos, sx * step, sz * step, this.radius);
  }

  // ---------- 近戰出手與閃避 ----------
  /** 快出刀時方向鎖定 */
  windupTurn(left) {
    const lock = this.weapon.meleeStep?.width ? MELEE_PRESS.thrustLock : MELEE_PRESS.swingLock;
    return this.t.standard && left <= lock ? 0 : super.windupTurn(left);
  }

  meleeAttacking(dt) {
    if (this.t.standard) this.pressIn(dt);
    super.meleeAttacking(dt);
  }

  /** 前搖時跟著往前踏，直線後退拉不開距離 */
  pressIn(dt) {
    const pose = this.weapon.meleePose(this.t.windupMul);
    if (pose?.phase !== 'windup' || !this.target?.alive) return;
    const { speed, stop, minGap } = MELEE_PRESS, { x, z } = this.target.pos;
    if (Math.hypot(x - this.pos.x, z - this.pos.z) <= Math.max(minGap, pose.s.range * stop)) return;
    const step = speed * this.moveMul * dt;
    this.raid.world.move(this.pos, Math.sin(this.yaw) * step, Math.cos(this.yaw) * step, this.radius);
  }

  /** 交戰中的對手出手：有機率用位移技能閃開。瞄準、出招與收招中不能閃 */
  onAttack(attacker, origin, yaw, shot) {
    const { skill, weapon } = this, E = ENEMY_EVADE;
    if (!this.t.standard || this.dead || !skill?.ready || this.staggerT > 0 || weapon?.melee || this.aimT != null) return;
    if (this.state !== 'combat' || !this.sees || this.target !== attacker) return;
    const dx = this.pos.x - origin.x, dz = this.pos.z - origin.z, away = Math.atan2(dx, dz);
    if (Math.hypot(dx, dz) > (shot ? E.shotRange : E.meleeRange) || Math.abs(angleDiff(yaw, away)) > 0.3) return;
    if (Math.random() >= (this.t.dodge ?? (this.isMelee ? E.melee : E.ranged)) * this.mode.evasion) return;
    // 射擊往左右閃，揮砍往後閃；被擋住就換邊
    const side = Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2;
    const angle = (shot ? [side, -side] : [0, side, -side]).map((a) => away + a).find((a) => this.roomTo(a, skill.def.dist));
    if (angle == null || !this.startDodge(angle)) return;
    this.path = [];
  }

  roomTo(angle, dist) {
    const { world } = this.raid, to = _side.copy(this.pos);
    to.x += Math.sin(angle) * dist;
    to.z += Math.cos(angle) * dist;
    to.y = world.walkHeightAt(to.x, to.z, this.pos.y);
    return world.standable(to, this.radius) && world.clearPath(this.pos, to, this.radius);
  }

  outOfReach(d, reach) { return (this.closing = d > reach + (this.closing ? 0 : HOLD.reach)); }

  rangeMove(d, near, far) {
    if (d > far || (this.ranging > 0 && d > far * HOLD.far)) this.ranging = 1;
    else if (d < near || (this.ranging < 0 && d < near * HOLD.near)) this.ranging = -1;
    else this.ranging = 0;
    return this.ranging;
  }

  get dormant() { return this.group.dormant; }

  fireBand() {
    if (!this.rushes) return super.fireBand();
    const far = this.weapon.def.range * SHOTGUN.far;
    return { near: SHOTGUN.near, far, reach: far, speed: this.t.run };
  }

  /** 離玩家很遠而且沒事，可以暫停更新；歸位途中也算。傭兵或隨機事件的人走近就醒來 */
  get quiet() {
    if (!this.resting || this.foe || this.memory.suspicion || this.perceiveT <= 0) return false;
    const p = this.raid.player.pos, near = this.view * 1.15;
    return Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > Math.max(DORMANT_RANGE, near) && !this.raid.nearbyMercenary(this.pos, near) && !this.raid.events?.near(this.pos, near);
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
    if (Math.hypot(goal.x - this.pos.x, goal.z - this.pos.z) < 0.5 || this.besideCrowded(goal)) { this.path = []; this.blocked = false; return true; }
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
  clearShot() { return this.noBystander(); }

  die() {
    this.raid.paths.cancel(this);
    this.task?.lost(this);
    super.die();
  }
}
