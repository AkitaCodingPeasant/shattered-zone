import { ELITE, GARRISON_POST, GARRISON_SHIELD } from '../data/raidEvents.js';
import { rand } from '../core/util.js';
import { FERRY_SHIELD, FERRY_SHOVE } from '../data/ferryKnight.js';
import { flatDist } from './clipBoss.js';
import { ShieldGuard } from './ferryGuard.js';
import { keepStation, mayAdvance } from './station.js';

/** 盾兵從隊友那裡得到的情報：有人看得到對手，他就知道對手在哪裡。介面同 ferryKnight.js 的 FerryBand */
class SquadBand {
  constructor() { this.guards = []; this.group = null; }
  get hasOpening() { return true; }
  get spotted() { return this.group?.alive.find((e) => e.state === 'combat' && e.foe?.visible && e.foe.actor.alive)?.foe ?? null; }
  get knows() { return !!this.spotted; }
  sync(unit) {
    if (!unit.alive || (unit.sees && unit.target?.alive)) return;
    const foe = this.spotted;
    if (!foe) return;
    unit.target = foe.actor;
    unit.lastKnown.copy(foe.actor.pos);
    if (unit.state !== 'combat') unit.enterCombat();
  }
}

/**
 * 事件隊伍的盾兵：打法和渡口盾兵相同（ferryGuard.js），走在隊伍最前面，近戰兵躲在他背後推進（shelter.js）。
 * 一律用走的逼近，不跑。建立後要 lead(group) 才會跟著隊伍。
 */
export class SquadShield extends ShieldGuard {
  constructor(raid, pos, faction, { elite = null, attacks = null, wary = null } = {}) {
    const k = ELITE[elite], base = GARRISON_SHIELD;
    super(raid, pos, faction, new SquadBand(), { id: 'regular_shield', profile: {
      ...base, attacks: attacks ?? undefined, wary, name: (k?.name ?? '') + base.name, hp: Math.round(base.hp * (k?.hp ?? 1)), reaction: base.reaction * (k?.reaction ?? 1),
    } });
    this.name = `${this.f.name}・${this.t.name}`;
    this.forced = true;
    this.band.guards.push(this);
    this.tellT = 0;
    this.struckAt = new WeakMap(); // 每個人最後一次打我、或子彈從我身邊飛過的時間
  }

  // ---------- 守點（station.js） ----------
  get station() { return this.marching?.station; }
  onAttacked(attacker, blocked, dot) {
    if (attacker && !dot) this.struckAt.set(attacker, this.raid.elapsed);
    super.onAttacked(attacker, blocked, dot);
  }
  reactToShot(from, shooter = null) {
    if (shooter) this.struckAt.set(shooter, this.raid.elapsed);
    super.reactToShot(from, shooter);
  }

  think(dt) {
    if (!this.station) { super.think(dt); return; }
    const { target, lastKnown } = this, known = !!target?.alive && (this.sees || this.band.knows);
    if (known && (flatDist(this.pos, target.pos) <= FERRY_SHOVE.start || mayAdvance(this, target))) { super.think(dt); return; }
    // 對手在範圍外沒動手，或看不到人：舉盾守著，不追出去
    this.lostT = known ? 0 : this.lostT + dt;
    if (this.lostT > GARRISON_POST.wait) { this.state = 'patrol'; this.path = []; return; }
    if (!keepStation(this, dt, lastKnown)) { this.path = []; this.face(this.yawTo(lastKnown), dt, FERRY_SHIELD.turn); }
  }

  /** 守點時聽到聲音或追丟了人，只轉向那邊看 */
  enterSearch(pos, reached = false) { super.enterSearch(pos, reached || !!this.station); }
  doSearch(dt) {
    if (!this.station) { super.doSearch(dt); return; }
    this.face(this.yawTo(this.lastKnown), dt, FERRY_SHIELD.turn);
    if ((this.searchT -= dt) <= 0) this.state = 'patrol';
  }

  /** 沒有固定駐守時不休眠 */
  get alwaysActive() { return !!this.marching && !this.marching.parked; }
  paceAt() { return this.t.speed; }

  update(dt) {
    super.update(dt);
    if (this.dead || this.state !== 'combat' || !this.sees || (this.tellT -= dt) > 0) return;
    this.tellT = rand(0.2, 0.3);
    this.tell(this.target);
  }

  /** 把對手的位置告訴全隊 */
  tell(actor) {
    if (!actor?.alive) return;
    const news = { actor, pos: actor.pos, hitUsAt: this.struckAt.get(actor) ?? -Infinity };
    for (const e of this.band.group?.alive ?? []) {
      if (!e.hostileTo(actor)) continue;
      e.memory.told(news);
      if (e.resting) e.thinkSoon();
    }
  }

  /** 倒下時全隊都知道是誰，近戰兵從現在的位置重新算追擊上限，直接衝過去 */
  die() {
    super.die();
    for (const e of this.band.group?.alive ?? []) e.origin.copy(e.pos);
    this.tell(this.target);
  }

  lead(group) {
    this.marching = this.band.group = group;
    this.home = group.rally;
    group.vanguard = this;
    group.followers = [this];
  }
}
