import { BOUNTY, BOUNTY_NAMES, COURIER, COURIER_BAG, COURIER_KEYS, EASY_HAUL, HAUL, PRIZE, SCAVENGER, STANDOFF, STRANDED, strandedCargo } from '../data/localEvents.js';
import { CONVOY } from '../data/raidEvents.js';
import { makeItem, rollTable, rollWorn } from '../data/items.js';
import { pick, rand, shuffle } from '../core/util.js';
import { Camp } from './camp.js';
import { CargoWagon } from './cargoWagon.js';
import { enemyProfile } from './enemy.js';
import { EnemyGroup } from './enemyGroup.js';
import { FACTIONS } from './factions.js';
import { Grunt } from './grunt.js';
import { Friends } from './friends.js';
import { LocalKind } from './localKind.js';
import { MarchGroup } from './marchGroup.js';
import { createSquad } from './mercenaries.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const alive = (group) => group?.alive.length > 0;
const GRAB_REACH = 4;   // 傭兵隊長離屍體多近開始翻（公尺）
const CREW_REACH = 12;  // 回來修車的人離貨車多近就算到了（公尺）
const FADE = 45;        // 離場的人離玩家多遠、又看不到時就消失（公尺）

// ---------- 狹路相逢 ----------
class Standoff extends LocalKind {
  start() {
    const stages = this.stages(), foes = shuffle(pick(this.map.foes));
    this.phase = 'stare';
    this.sides = foes.map((faction, i) => ({ faction, stage: stages[i], group: null }));
    for (const s of this.sides) {
      this.d.squad({ faction: s.faction, size: STANDOFF.size, at: s.stage, march: { pace: 3.5 }, prepare: (units) => {
        // 開打前兩隊只對峙，不動手
        for (const e of units) { e.standoff = this; e.spares = (o) => this.phase === 'stare' && o.standoff === this; }
      } }, (g) => {
        s.group = g;
        g.heading = Math.atan2(this.site.x - s.stage.x, this.site.z - s.stage.z);
      });
    }
  }

  /** 中心兩側、彼此看得到的兩個站位 */
  stages() {
    const { world } = this.raid, half = STANDOFF.gap / 2, from = rand(0, Math.PI);
    for (const gap of [half, half * 0.7]) for (let i = 0; i < 12; i++) {
      const a = from + (i / 12) * Math.PI, spots = [1, -1].map((s) => {
        const [x, y] = world.toCell(this.site.x + Math.sin(a) * gap * s, this.site.z + Math.cos(a) * gap * s);
        return !world.isSolid(x, y) && world.cellCenter(x, y);
      });
      const [p, q] = spots;
      if (p && q && world.connected(p, this.site) && world.connected(q, this.site) && world.hasSightLOS(p.x, p.z, q.x, q.z, p.y, q.y)) return spots;
    }
    return [this.site, this.raid.world.randomFloorNear(this.site, half) ?? this.site];
  }

  update(dt) {
    this.t += dt;
    if (this.sides.some((s) => !s.group)) return false;
    const groups = this.sides.map((s) => s.group), left = groups.map((g) => g.alive.length);
    if (!left[0] && !left[1]) return true;
    if (this.phase === 'stare') {
      if (this.t < STANDOFF.stare && left.every((n) => n === STANDOFF.size)) return false;
      this.phase = 'fight';
      this.fightEnd = this.t + STANDOFF.limit;
    }
    if (this.phase === 'fight') {
      if (left[0] && left[1] && this.t < this.fightEnd) { this.chase(groups, dt); return false; }
      this.phase = 'loot';
      if (!left[0] || !left[1]) this.plunder(this.sides[left[0] ? 0 : 1]);
    }
    return this.t > STANDOFF.time;
  }

  /** 沒看到人的一隊去找對方 */
  chase(groups, dt) {
    groups.forEach((g, i) => {
      g.advance(dt);
      if (!g.calm || (g.path && !g.arrived) || this.raid.paths.pending(g)) return;
      const foe = groups[1 - i].alive.reduce((a, b) => (flat(a.pos, g.rally) <= flat(b.pos, g.rally) ? a : b));
      g.goTo(foe.pos);
    });
  }

  /** 贏家搜刮附近的屍體與箱子 */
  plunder(side) {
    const units = side.group.alive;
    for (const e of units) e.scavenges = true;
    side.group = new EnemyGroup(this.raid, this.site, units, 'loose');
  }

  end() {
    for (const { group } of this.sides) {
      if (!alive(group)) continue;
      const units = group.alive;
      for (const e of units) e.scavenges = false;
      this.d.leave(group instanceof MarchGroup ? group : new MarchGroup(this.raid, units[0].pos, units));
    }
  }

  marks() { return [this.circle(STANDOFF.r), this.spot(this.site, { who: this.sides.map((s) => s.faction) })]; }
  left() { return this.phase === 'stare' ? STANDOFF.stare - this.t : null; }
  text() {
    const names = this.sides.map((s) => FACTIONS[s.faction].name);
    return { stare: `${names.join('與')}對峙中，即將開打`, fight: `${names.join('與')}交戰中`, loot: '贏家正在搜刮' }[this.phase];
  }
}

// ---------- 滿載的拾荒者 ----------
class Scavenger extends LocalKind {
  start() {
    const { raid } = this, table = this.map.easy ? EASY_HAUL : HAUL;
    const items = table.tables.flatMap((t) => rollWorn(t));
    if (Math.random() < (table.gem ?? 0)) items.push(makeItem(pick(table.gems)));
    const e = this.prey = new Grunt(raid, 'bandit', this.site, 'wanderer', { ...enemyProfile('bandit', 'wanderer', raid.difficulty), run: SCAVENGER.run });
    e.haul = { id: table.pack, items };
    e.forced = true;
    this.group = new EnemyGroup(raid, this.site, [e], 'loose');
    this.d.join([e]);
    this.pack = e.pack;   // 背簍；之後可能換人背
    this.phase = 'free';  // free 翻找 → hunted 傭兵來了 → carried 被傭兵拿走 → dropped 掉在地上
    this.robbers = null;
    this.asked = false;
    this.grabT = 0;
    this.lostT = 0;
  }

  update(dt) {
    this.t += dt;
    const { prey, robbers, raid } = this;
    if (this.phase === 'carried') return this.carried(dt);
    if (prey.dead) {
      if (prey.corpse?.body.backpack !== this.pack) return true; // 玩家拿走了
      if (robbers && this.grab(dt)) return false;
      this.lostT += dt;
      return this.lostT > SCAVENGER.linger * (this.coming ? 2 : 1);
    }
    if (prey.gone) return true;
    if (!this.asked && this.t > SCAVENGER.rob && raid.mapInfo.mercenaries) { this.asked = true; this.callRobbers(); }
    if (this.coming) return this.t > SCAVENGER.limit;
    return this.t > SCAVENGER.time;
  }

  /** 搶他的小隊還在路上 */
  get coming() { const s = this.robbers; return !!s && s.mission.kind === 'rob' && s.mission.state === 'active' && !s.exit && s.members.some((m) => m.alive); }

  /** 最近的一隊傭兵；附近沒有就從看不到的地方補進一隊，地圖人數滿了就沒人來 */
  callRobbers() {
    const { raid, prey, d } = this;
    const near = raid.mercenarySquads.filter((s) => s.leader?.alive && !s.withdrawing && !s.engaged && flat(s.leader.pos, prey.pos) < SCAVENGER.reach && raid.world.connected(s.leader.pos, prey.pos))
      .sort((a, b) => flat(a.leader.pos, prey.pos) - flat(b.leader.pos, prey.pos))[0];
    if (near) { this.send(near); return; }
    const room = raid.mapInfo.mercenaries[1] - raid.mercenaries.filter((m) => m.alive && !m.squad.friendly).length;
    const pos = room > 0 ? d.entry(prey.pos, { min: 60 }) : null;
    if (!pos) return;
    const [x, z] = raid.world.toCell(pos.x, pos.z), squad = createSquad(raid, `event-${Math.round(raid.elapsed)}`, { x, z, pos }, SCAVENGER.limit);
    d.jobs.push({
      left: Math.min(room, SCAVENGER.extra),
      add: () => squad.recruit(),
      done: () => {
        squad.leader = squad.members[0];
        raid.mercenarySquads.push(squad);
        raid.mercenaries.push(...squad.members);
        d.join(squad.members);
        this.send(squad);
      },
    });
  }

  send(squad) {
    this.robbers = squad;
    this.phase = 'hunted';
    squad.assign({ kind: 'rob', target: this.prey });
    this.d.msg('一隊傭兵盯上了拾荒者的背簍', 'danger');
  }

  /** 傭兵在屍體旁翻一下，整個背簍換到身上。回傳 true = 正在拿 */
  grab(dt) {
    const { robbers, raid, prey } = this, lead = robbers.leader, c = prey.corpse;
    if (!this.coming || !lead?.alive || lead.sees || flat(lead.pos, c.pos) > GRAB_REACH || raid.lootTarget === c) { this.grabT = 0; return false; }
    if ((this.grabT += dt) < SCAVENGER.grab) return true;
    raid.setBodyPack(c, lead.pack);
    lead.setPack(this.pack);
    this.carrier = lead;
    this.phase = 'carried';
    robbers.goHome();
    this.d.msg('傭兵搶到了背簍，正往撤離點走', 'danger');
    return true;
  }

  carried(dt) {
    const { carrier } = this;
    if (carrier.extracted) { this.d.msg('傭兵帶著背簍離開了', 'end'); return true; }
    if (!carrier.dead) return this.t > SCAVENGER.limit * 2;
    this.lostT += dt;
    return carrier.corpse?.body.backpack !== this.pack || this.lostT > SCAVENGER.linger;
  }

  end() {
    if (this.robbers?.mission.target === this.prey) this.robbers.goHome();
    const { prey } = this;
    if (prey.alive) this.d.fade(prey, FADE);
  }

  marks() {
    if (this.carrier) return [this.spot(this.carrier.pos, { label: '被搶走的背簍' })];
    const { dead, pos } = this.prey;
    return [this.circle(dead ? 8 : SCAVENGER.r, pos), this.spot(pos, dead ? { label: '掉在地上的背簍' } : {})];
  }
  left() { return this.phase === 'free' && this.raid.mapInfo.mercenaries && !this.prey.dead && !this.asked ? SCAVENGER.rob - this.t : null; }
  text() {
    if (this.carrier) return this.carrier.dead ? '背簍掉在傭兵的屍體上' : '傭兵帶著背簍往撤離點走';
    if (this.prey.dead) return '背簍掉在地上';
    if (this.coming) return '傭兵正要來搶他的背簍';
    return this.left() != null ? '還沒有人盯上他' : '正在附近翻找';
  }
}

// ---------- 拋錨的貨車 ----------
class Stranded extends LocalKind {
  start() {
    const { easy } = this.map;
    this.faction = pick(this.map.wagon);
    this.wagon = new CargoWagon(this.raid, this.site, { faction: this.faction, items: () => rollTable(strandedCargo(this.faction, easy)) });
    this.d.wagons.push(this.wagon);
    this.d.squad({ faction: this.faction, size: easy ? STRANDED.easyGuards : STRANDED.guards, at: this.site, captain: false, march: { formation: 'convoy' } }, (g) => { this.guards = g; this.wagon.giveTo(g); });
    this.phase = 'broken'; // broken 等人 → fixing 修車 → moving 拉走
    this.lostT = 0;
  }

  update(dt) {
    this.t += dt;
    const { wagon, d } = this;
    if (wagon.opened) return true;
    if (!this.guards) return false;
    if (!this.called && this.t > STRANDED.back) this.call();
    if (this.phase === 'fixing') {
      if (!alive(this.crew)) return this.abandoned(dt);
      if ((this.fixT += dt) < STRANDED.fix) return false;
      this.phase = 'moving';
      this.crew.pace = CONVOY.pace;
      d.msg('貨車修好了，正要離開', 'end');
      return true;
    }
    this.crew?.advance(dt);
    if (alive(this.crew) && this.crew.calm && this.crew.units.some((e) => flat(e.pos, this.site) < CREW_REACH) && flat(this.crew.rally, this.site) < 2) this.repair();
    if (this.called && !this.crew) return false; // 還在進場
    if (alive(this.crew) && this.t < STRANDED.back + STRANDED.late) return false;
    return this.called ? !alive(this.guards) ? this.abandoned(dt) : this.t > STRANDED.back + STRANDED.late : false;
  }

  /** 車主帶人回來 */
  call() {
    this.called = true;
    const at = this.d.entry(this.site, { min: 50 });
    if (!at) { this.crew = this.guards; return; }
    this.d.squad({ faction: this.faction, size: this.map.easy ? STRANDED.easyCrew : STRANDED.crew, at, march: { pace: 3.2, formation: 'convoy' } }, (g) => { this.crew = g; g.goTo(this.site); });
    this.d.msg('貨車的主人帶著人手回來了', 'danger');
  }

  /** 到齊了，兩隊併成一隊開始修車 */
  repair() {
    this.phase = 'fixing';
    this.fixT = 0;
    if (this.guards !== this.crew) this.crew.take(this.guards.alive);
    this.guards = this.crew; // 之後只有一隊
    this.crew.stop();
    this.wagon.giveTo(this.crew);
  }

  abandoned(dt) { return (this.lostT += dt) > STRANDED.linger; }

  end() {
    for (const g of [this.crew, this.guards]) if (alive(g)) this.d.leave(g);
  }

  marks() { return [this.circle(STRANDED.r), this.spot(this.wagon.pos, { who: this.faction })]; }
  left() { return this.phase === 'fixing' && alive(this.crew) ? STRANDED.fix - this.fixT : this.called ? null : STRANDED.back - this.t; }
  text() {
    if (this.phase === 'fixing') return alive(this.crew) ? '正在修車，修好就會拉走' : '貨車沒有人看守';
    const guarded = !this.guards || alive(this.guards) ? '只有少數人留守' : '貨車沒有人看守';
    if (this.called && this.crew && !alive(this.crew)) return guarded;
    return `${guarded}，${this.called ? '車主正帶人趕回來' : '車主就快回來'}`;
  }
}

// ---------- 趕路的信差 ----------
class Courier extends LocalKind {
  start() {
    this.faction = pick(this.map.courier);
    this.route = this.plan();
    const [count, rest] = COURIER.stops;
    this.length = this.route.reduce((n, p, i) => (i ? n + flat(p, this.route[i - 1]) : 0), 0);
    this.stops = Array.from({ length: count }, (_, i) => this.length * (i + 1) / (count + 1));
    const pace = Math.max(COURIER.pace[0], Math.min(COURIER.pace[1], this.length / (rand(...COURIER.time) - count * rest)));
    this.restT = 0;
    this.walked = 0;
    this.d.squad({ faction: this.faction, size: COURIER.guards + 1, at: this.route[0], captain: false, march: { pace }, prepare: ([courier]) => {
      this.courier = courier;
      courier.name = `${FACTIONS[this.faction].name}・信差`;
      courier.haul = { id: COURIER_BAG.pack, items: [makeItem(pick(COURIER_KEYS)), ...rollWorn(COURIER_BAG.table)] };
    } }, (g) => { this.group = g; g.follow(this.route.slice(1)); });
  }

  /** 往一段距離外的空地走；挑繞路不太遠的 */
  plan() {
    const [min, max] = COURIER.leg, { l, d, site } = this;
    let best = null;
    for (let i = 0; i < 4; i++) {
      const goal = l.search((pos) => flat(pos, site) >= min && flat(pos, site) <= max);
      if (!goal) continue;
      const path = d.roadPath(site, goal), length = path.reduce((n, p, k) => (k ? n + flat(p, path[k - 1]) : 0), 0);
      if (!best || length < best.length) best = { path, length };
      if (length <= COURIER.length) break;
    }
    return best?.path ?? [site, this.raid.world.randomFloorNear(site, 20) ?? site];
  }

  update(dt) {
    this.t += dt;
    const { group } = this;
    if (!group) return false;
    if (!this.courier.alive || group.arrived) return true;
    if (this.restT > 0 && group.calm) this.restT -= dt;
    else {
      const { x, z } = group.rally;
      group.advance(dt);
      this.walked += Math.hypot(group.rally.x - x, group.rally.z - z);
      if (this.walked >= this.stops[0]) { this.stops.shift(); this.restT = COURIER.stops[1]; }
    }
    return this.t > COURIER.time[1] * 1.5;
  }

  end() { if (alive(this.group)) this.d.leave(this.group); }
  marks() { return [{ type: 'route', points: this.route }, this.spot(this.group?.rally ?? this.site, { who: this.faction, label: `${FACTIONS[this.faction].name}信差` })]; }
  text() { return `${FACTIONS[this.faction].name}的信差${this.restT > 0 ? '停下來休息' : '正在趕路'}`; }
}

// ---------- 懸賞要犯 ----------
class Bounty extends LocalKind {
  start() {
    this.faction = pick(this.map.bounty);
    this.name = pick(BOUNTY_NAMES[this.faction]);
    this.camp = new Camp(this.raid, this.site);
    this.d.camps.push(this.camp);
    this.d.squad({ faction: this.faction, size: BOUNTY.size, at: this.camp.seats[0]?.pos ?? this.site, leader: BOUNTY.boost, carry: [makeItem('bounty_bag'), ...rollWorn(PRIZE)], prepare: ([boss]) => {
      this.boss = boss;
      boss.name = this.name;
    } }, (g) => { this.group = g; this.camp.settle(g); });
  }

  get title() { return `懸賞要犯：${this.name}`; }
  update(dt) {
    this.t += dt;
    return !!this.group && (!this.boss.alive || this.t > BOUNTY.time);
  }
  end() {
    this.camp.strike(this.group);
    if (alive(this.group)) this.d.leave(this.group);
  }
  marks() { return [this.circle(BOUNTY.r), this.spot(this.camp.pos, { who: this.faction, label: `懸賞要犯 ${this.name}` })]; }
  left() { return BOUNTY.time - this.t; }
  text() { return '帶著手下紮營，之後離開'; }
}

export const LOCAL_KINDS = { standoff: Standoff, scavenger: Scavenger, stranded: Stranded, courier: Courier, bounty: Bounty, friends: Friends };
