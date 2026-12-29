import { angleDiff, rand } from '../core/util.js';
import {
  FERRY_BAND, FERRY_KNIGHT_AI, FERRY_KNIGHT_HARASS, FERRY_KNIGHT_PROFILE, FERRY_KNIGHT_RUSH, FERRY_KNIGHT_SWEEP, FERRY_KNIGHT_THRUST,
} from '../data/ferryKnight.js';
import { ITEMS } from '../data/items.js';
import { ClipBoss, flatDist } from './clipBoss.js';
import { FERRY_GUARD_TYPES, showStrikeWarnings } from './ferryGuard.js';
import { findKey } from './keyUse.js';
import { FERRY_KNIGHT_CLIPS, ferryKnightStance } from './ferryKnightMotion.js';
import { makeWarning } from './ronin.js';

const FACTION = 'witch';
const PASSES = Object.keys(ITEMS).filter((id) => ITEMS[id].pass?.boss === 'ferryKnight');
// 貫刺從出手位置到最遠處的整條路，畫預警與通知傭兵閃避用
const THRUST_LANE = { ...FERRY_KNIGHT_THRUST, range: FERRY_KNIGHT_THRUST.range + FERRY_KNIGHT_THRUST.lunge };
const STRIKES = { thrust: FERRY_KNIGHT_THRUST, sweep: FERRY_KNIGHT_SWEEP };

/** 艾德蒙和手下共用的情報、近身名額與射擊間隔。 */
class FerryBand {
  constructor(boss) {
    this.boss = boss;
    this.guards = [];
    this.seen = null; // 最近一次有人看到對手：{ target, pos, at }
    this.shotAt = 0;  // 下一名弩兵可以射擊的時間
    this.broken = false; // 玩家先動手了，這一局通行證不再有用
    this.checked = { at: -1, has: false };
  }

  /** 玩家（和他召喚的東西）帶著通行證，全隊放行。模擬器裡一律照打。 */
  lets(actor) {
    const { raid, arenaSide } = this.boss, p = raid.player;
    if (this.broken || raid.bossTest || arenaSide != null || !p || (actor !== p && actor?.summoner !== p)) return false;
    if (this.checked.at !== raid.elapsed) this.checked = { at: raid.elapsed, has: !!findKey(p, PASSES) };
    return this.checked.has;
  }
  /** 隊上有人被打了。 */
  struck(attacker) { if (this.lets(attacker)) this.broken = true; }

  /** 剛剛還有人看到對手。 */
  get knows() { return !!this.seen?.target.alive && this.boss.raid.elapsed - this.seen.at < FERRY_BAND.share; }

  /** 有人看得到對手，全隊就知道他在哪裡。 */
  sync(unit) {
    if (!unit.alive) return;
    const now = unit.raid.elapsed, { seen } = this;
    if (unit.sees && unit.target?.alive) {
      if (unit.state === 'combat') this.seen = { target: unit.target, pos: unit.target.pos.clone(), at: now };
    } else if (this.knows) {
      unit.target = seen.target;
      unit.lastKnown.copy(seen.pos);
      if (unit.state !== 'combat') unit.enterCombat();
    }
  }

  /** 每三人一隊：第 n 面盾、第 n 支槍、第 n 把弩是同一隊。 */
  add(guard) {
    guard.team = this.guards.filter((g) => g.role === guard.role).length;
    this.guards.push(guard);
  }
  /** 帶隊的盾兵，倒了就沒有。 */
  leaderOf(guard) { return this.guards.find((g) => g.role === 'shield' && g.team === guard.team && g.alive) ?? null; }
  get alive() { return this.guards.filter((g) => g.alive); }

  /** 還有沒有近身出手的名額。 */
  get hasOpening() {
    const busy = this.guards.filter((g) => g.alive && g.state === 'combat' && g.attacking).length;
    return busy < FERRY_BAND.attackers - (this.boss.alive && this.boss.act ? 1 : 0);
  }

  /** 弩兵要躲的盾兵：先跟自己隊的盾，倒了就換一面，優先挑後面沒人的。 */
  coverFor(bow) {
    if (bow.cover?.alive) return bow.cover;
    const own = this.leaderOf(bow);
    if (own) return own;
    const users = (shield) => this.guards.filter((g) => g !== bow && g.alive && g.cover === shield).length;
    const shields = this.guards.filter((g) => g.role === 'shield' && g.alive);
    return shields.sort((a, b) => users(a) - users(b) || flatDist(a.pos, bow.pos) - flatDist(b.pos, bow.pos))[0] ?? null;
  }
}

/**
 * 渡口騎士蒼鷺・艾德蒙。還有手下活著時跟在後面，等手下接敵後繞到側邊找機會突進（harass）；手下全倒才正面單挑。出招流程：
 *  windup（壓矛）→ rush（直線突進，不傷人）→ thrust（貫刺，刺空就卡矛）→ 對手還貼著就 sweep（橫掃）
 */
export class FerryKnight extends ClipBoss {
  constructor(raid, pos) {
    super(raid, 'ferryKnight', pos, FACTION, FERRY_KNIGHT_PROFILE, FERRY_KNIGHT_CLIPS);
    this.members = [];
    this.band = new FerryBand(this);
    this.strafe = 1;
    this.warnings = { thrust: makeWarning(THRUST_LANE), sweep: makeWarning(FERRY_KNIGHT_SWEEP) };
    raid.scene.add(...Object.values(this.warnings));
  }

  makeMember(role, pos) {
    const guard = new FERRY_GUARD_TYPES[role](this.raid, pos, FACTION, this.band);
    this.band.add(guard);
    return guard;
  }

  stance(state, gait) { return ferryKnightStance(state, gait); }

  // 通行證，手下的規則相同（ferryGuard.js）
  hostileTo(o) { return !this.band?.lets(o) && super.hostileTo(o); }
  provokedBy(attacker) { if (!this.band.lets(attacker)) super.provokedBy(attacker); }
  onAttacked(attacker, blocked, dot) { this.band.struck(attacker); super.onAttacked(attacker, blocked, dot); }
  damage(amount, attacker, opts) { this.band.struck(attacker); super.damage(amount, attacker, opts); }

  update(dt) {
    this.band.sync(this);
    super.update(dt);
  }

  /** 守在原地，追丟了人就走回來。 */
  doPatrol(dt) {
    if (flatDist(this.pos, this.home) > 0.6) this.chase(dt, this.home, this.t.speed);
  }

  think(dt) {
    const A = FERRY_KNIGHT_AI, R = FERRY_KNIGHT_RUSH;
    const mates = this.band.alive;
    if (!this.exposed) { this.pursue(dt, mates.length ? this.t.speed : this.t.run, A.giveUp); return; } // 讓盾兵走在前面
    this.lostT = 0;
    const to = this.target.pos, d = flatDist(to, this.pos), yaw = this.yawTo(to);
    this.face(yaw, dt, A.turn);
    if (mates.length && !this.harass(dt, mates, to)) return;
    const straight = this.straightTo(to, d <= R.stop ? 0.1 : this.radius); // 已經貼著人就不用衝，旁邊有東西也照樣出矛
    if ((this.gapT <= 0 || mates.length) && straight && d <= R.dist + R.stop && Math.abs(angleDiff(this.yaw, yaw)) < 0.3) {
      this.play('windup');
      this.raid.enemySound(this, 'rush');
      return;
    }
    if (mates.length) return;
    if (d > A.keep || !straight) this.chase(dt, to, this.gapT > 0 ? this.t.speed : this.t.run);
    else {
      this.path = [];
      if (!this.walk(dt, yaw + this.strafe * Math.PI / 2, A.strafe)) this.strafe *= -1;
    }
  }

  /** 干擾：手下接敵前待在他們後面，接敵後繞到側邊。現在可以突進時回傳 true。 */
  harass(dt, mates, to) {
    const H = FERRY_KNIGHT_HARASS, front = Math.min(...mates.map((g) => flatDist(g.pos, to))), engaged = front <= H.engage;
    const x = mates.reduce((sum, g) => sum + g.pos.x, 0) / mates.length, z = mates.reduce((sum, g) => sum + g.pos.z, 0) / mates.length;
    const side = Math.atan2(x - to.x, z - to.z) + (engaged ? this.strafe * H.flank : 0), dist = engaged ? H.ring : front + H.behind;
    const dx = to.x + Math.sin(side) * dist - this.pos.x, dz = to.z + Math.cos(side) * dist - this.pos.z;
    if (Math.hypot(dx, dz) > 0.6 && !this.walk(dt, Math.atan2(dx, dz), engaged ? this.t.run : this.t.speed)) this.strafe *= -1;
    return engaged && (this.gapT <= 0 || this.healing) && this.band.hasOpening;
  }

  advance(dt, a) {
    const R = FERRY_KNIGHT_RUSH, T = FERRY_KNIGHT_THRUST, S = FERRY_KNIGHT_SWEEP;
    switch (a.kind) {
      case 'windup':
        this.face(this.yawTo(this.lastKnown), dt, FERRY_KNIGHT_AI.turn);
        if (a.t >= R.windup) this.play('rush', { moved: 0 });
        break;
      case 'rush': this.advanceRush(dt, a); break;
      case 'thrust': {
        this.swing(dt, a, T);
        if (a.t >= T.hit + T.active && !a.hits.size && !a.exposed) {
          a.exposed = true;
          a.clip = this.clips.stuck;
          this.raid.effects.dust(this.pos);
          this.raid.enemySound(this, 'bladeStuck');
        }
        if (a.t < (a.hits.size ? T.end : T.missEnd)) break;
        if (this.exposed && flatDist(this.target.pos, this.pos) <= S.near) this.startStrike('sweep');
        else this.rest();
        break;
      }
      case 'sweep':
        this.swing(dt, a, S);
        if (a.t >= S.end) this.rest();
        break;
    }
  }

  rest() {
    this.strafe = Math.random() < 0.5 ? 1 : -1;
    this.idle(rand(...(this.band.alive.length ? FERRY_KNIGHT_HARASS : FERRY_KNIGHT_AI).gap));
  }

  startStrike(kind) { this.play(kind, { hits: new Set(), anchor: null }); }

  /** 出手前 lock 秒鎖定方向與判定原點，之後不再轉身。 */
  swing(dt, a, move) {
    if (a.t < move.hit - move.lock) { this.face(this.yawTo(this.lastKnown), dt, FERRY_KNIGHT_AI.turn); return; }
    a.anchor ??= this.pos.clone();
    if (!move.lunge) { this.strike(a, move); return; }
    if (!a.hits.size) this.lunge(a, move.hit, move.active, move.lunge); // 刺中就停下來
    this.strike(a, a.t < move.hit ? THRUST_LANE : { ...move, range: move.range + (a.moved ?? 0) });
  }

  /** 沿著壓矛時對準的方向直衝，衝到對手面前、衝過頭、撞牆或衝滿距離就停。 */
  advanceRush(dt, a) {
    const R = FERRY_KNIGHT_RUSH, { world, effects } = this.raid, dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
    const step = Math.min(R.speed * dt, R.dist - a.moved), { x, z } = this.pos, to = this.lastKnown;
    const near = () => flatDist(to, this.pos) <= R.stop || (to.x - this.pos.x) * dx + (to.z - this.pos.z) * dz <= 1;
    let done = near();
    if (!done) {
      world.move(this.pos, dx * step, dz * step, this.radius);
      a.moved += step;
      if (Math.random() < 0.4) effects.dust(this.pos);
      done = near() || a.moved >= R.dist - 1e-3 || Math.hypot(this.pos.x - x, this.pos.z - z) < step * 0.4;
    }
    if (!done) return;
    effects.dust(this.pos);
    if (flatDist(to, this.pos) <= R.give) this.startStrike('thrust');
    else this.rest();
  }

  updateExtras(dt, a) { showStrikeWarnings(this, a, STRIKES); }
}
