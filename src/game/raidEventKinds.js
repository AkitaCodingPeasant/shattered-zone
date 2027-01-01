import { ARMY, BOSS_PASS, CARGO, CLASH, CONVOY, EVENTS, EXIT_SHUT, GARRISON, HEAVY_CARGO, LOCKDOWN, RAVENS, SIGHTING, TEMP_EXIT, WHITE_HUNT } from '../data/raidEvents.js';
import { isDay, passTime } from '../data/dayCycle.js';
import { BOSS_NAMES, rollTable } from '../data/items.js';
import { pick, rand, randInt, shuffle } from '../core/util.js';
import { CargoWagon, solidify } from './cargoWagon.js';
import { FACTIONS } from './factions.js';
import { MarchGroup } from './marchGroup.js';
import { attackAll, inRects } from './raidEvents.js';
import { operationTarget } from './operations.js';
import { Raven, WhiteRaven } from './raven.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const roll = ([a, b]) => rand(a, b);
const alive = (group) => !!group && group.units.length > 0; // 含一起走的 Boss

/**
 * 每種事件做什麼。d 是 RaidEvents（計時、生人、離場等共用零件），v 是指定的形式（模擬器用，平常是空的，自己抽）。
 *   static can(d)  現在能不能發生，省略＝都可以
 *   title、sub     畫面上的名稱與補充；liveTitle 正式開始時改用的名稱
 *   who            發起的陣營 [id, …]，橫幅會掛他們的旗；沒有陣營的省略
 *   start()        預告結束、正式開始
 *   update(dt)     每格呼叫，回傳 true = 事件結束
 *   end()          結束時恢復規則
 *   marks(live)    地圖標記，live 是不是已經開始；left() 剩幾秒；text() 右上角的說明
 *   onNoise(pos)   有人發出聲響
 */
class Kind {
  constructor(d, v) { this.d = d; this.v = v; this.raid = d.raid; this.t = 0; }
  start() {}

  /** 軍隊在地圖上的大概位置，每一項 units 畫一個圈。故意有誤差，也不是即時的 */
  troops(list) {
    const { elapsed } = this.raid;
    if (!this.seen || elapsed >= this.seenAt) {
      this.seenAt = elapsed + SIGHTING.every;
      this.seen = list.filter((units) => units.length).map((units) => {
        const pos = units.reduce((sum, e) => sum.add(e.pos), units[0].pos.clone().set(0, 0, 0)).divideScalar(units.length);
        const a = rand(0, Math.PI * 2), off = rand(0, SIGHTING.off);
        pos.x += Math.sin(a) * off;
        pos.z += Math.cos(a) * off;
        return { type: 'troops', pos, r: SIGHTING.r };
      });
    }
    return this.seen;
  }
}

// ---------- 車隊 ----------
/** 依路線帶著貨車走的隊伍；一般車隊與重兵車隊共用 */
class Convoy extends Kind {
  constructor(d, v) {
    super(d, v);
    this.pickRoute();
    this.faction = this.pickFaction();
    this.guards = null;
    this.wagon = null;
    this.idleT = 0;
  }

  static can(d) { return d.routes.some((r) => d.clear(r[0]) || d.clear(r.at(-1))); }

  pickFaction() {
    const { d, v } = this;
    return v.faction ?? (d.night ? 'merchant' : pick(d.map.convoy));
  }

  pickRoute() {
    const { d } = this;
    const options = d.routes.flatMap((r) => [r, [...r].reverse()]).filter((r) => r.length > 1);
    this.route = d.roadPath(...pick(options.filter((r) => d.clear(r[0]))) ?? options[0]);
  }

  get who() { return [this.faction]; }
  get title() { return `${this.faction === 'merchant' ? '黑商夜運' : `${FACTIONS[this.faction].name}車隊`}經過`; }
  size() {
    const { map } = this.d;
    return randInt(...(this.faction === 'merchant' ? CONVOY.nightGuards : map.big ? CONVOY.guards : CONVOY.ferryGuards));
  }
  elite() { return this.d.map.big ? 'elite' : null; } // 柳渡村是新手圖，不強化
  /** 撬開貨車拿到的東西 */
  cargo() { return rollTable(CARGO[this.faction]); }

  start() {
    this.d.squad({ faction: this.faction, size: this.size(), at: this.route[0], elite: this.elite(), march: { pace: CONVOY.pace, formation: 'convoy' } }, (group) => this.depart(group));
  }

  depart(group) {
    this.guards = this.owner = group;
    this.wagon = new CargoWagon(this.raid, this.route[0], { faction: this.faction, items: () => this.cargo() });
    this.wagon.giveTo(group);
    this.d.wagons.push(this.wagon);
    group.follow(this.route.slice(1));
  }

  update(dt) {
    const { owner, wagon, d } = this;
    this.t += dt;
    if (!wagon) return false;
    if (alive(owner)) {
      this.idleT = 0;
      owner.advance(dt);
      if (!owner.arrived && this.t < CONVOY.limit) return false;
      d.leave(owner);
      return true;
    }
    // 護衛全滅：貨車留在原地
    if (!this.idleT) d.msg('貨車沒有人看守了');
    this.idleT += dt;
    return wagon.opened || this.idleT > CONVOY.linger;
  }

  marks() {
    return [...(this.idleT ? [] : [{ type: 'route', points: this.route }]), ...(this.wagon ? [{ type: 'spot', icon: 'cart', label: this.title.replace(/經過$/, ''), pos: this.wagon.pos }] : [])];
  }
  text() { return this.idleT ? '貨車沒有人看守' : '護送中'; }
}

/** 重兵車隊：Boss 押送，中段多半有伏擊，打贏的一方把貨車拉走 */
class HeavyConvoy extends Convoy {
  static can(d) { return !!d.map.heavy && Convoy.can(d); }
  pickFaction() {
    const { heavy } = this.d.map, open = heavy.filter((h) => !h.boss || this.canEscort(h.boss));
    this.plan = heavy[this.v.heavy] ?? pick(open.length ? open : heavy);
    return this.plan.faction;
  }
  get title() { return `${FACTIONS[this.faction].name}重兵車隊`; }
  size() { return this.plan.guards; }
  elite() { return 'elite'; }
  cargo() { return [...HEAVY_CARGO[this.faction].flatMap((t) => rollTable(t)), ...super.cargo()]; }

  start() {
    super.start();
    this.ambushAt = null;
    if (Math.random() < CONVOY.ambush) this.setAmbush();
  }

  depart(group) {
    super.depart(group);
    if (this.plan.boss) this.boss = this.escortBoss(this.plan.boss, group);
    this.d.lure(this.route[Math.floor(this.route.length / 2)]);
  }

  /** 這局已經有同一位 Boss 時，死了、正在交戰或玩家看得到他就不能來 */
  canEscort(id) {
    const old = this.raid.bosses.find((b) => b.typeId === id);
    return !old || (old.alive && !old.sees && this.d.clear(old.pos, 45));
  }

  /** Boss 和他的手下跟著 group 走。這局已經有同一位時就由他來，不會出現兩個 */
  escortBoss(id, group) {
    if (!this.canEscort(id)) return null;
    const { raid, d } = this, old = raid.bosses.find((b) => b.typeId === id);
    let boss = old;
    const units = old ? [old, ...(old.members ?? []).filter((m) => m.alive)] : d.spawnBoss(id, group.rally);
    boss = units[0];
    for (const e of units) {
      if (old) { const to = raid.world.randomFloorNear(group.rally, 5) ?? group.rally; e.pos.copy(to); e.syncMesh(0, 0, 0); }
      e.path = [];
      e.marching = group;
      if (!e.gate) e.alwaysActive = true; // 奧德溫一隊的 alwaysActive 是唯讀，行軍時本來就不休眠
    }
    boss.home = group.rally;
    if ('ward' in boss) boss.ward = { pos: group.rally }; // 凱隆的護送對象
    group.boss = boss;
    group.followers = units.slice(1);
    return boss;
  }

  /** 在路線中段找一個離路十幾公尺、玩家看不到的地方埋伏 */
  setAmbush() {
    const { route, raid, d, plan } = this, lengths = [0];
    for (let i = 1; i < route.length; i++) lengths.push(lengths[i - 1] + flat(route[i - 1], route[i]));
    const want = lengths.at(-1) * roll(CONVOY.at), i = Math.max(1, lengths.findIndex((l) => l >= want));
    const at = route[i - 1].clone().lerp(route[i], (want - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1));
    at.y = raid.world.walkHeightAt(at.x, at.z, at.y);
    let spot = null;
    for (let n = 0; n < 40 && !spot; n++) {
      const p = raid.world.randomFloorNear(at, CONVOY.off[1]);
      if (p && flat(p, at) >= CONVOY.off[0] && d.clear(p)) spot = p;
    }
    if (!spot) return;
    d.squad({ faction: plan.foe, size: plan.foes, at: spot, elite: 'elite', march: { formation: 'wedge' } }, (group) => {
      this.foes = group;
      this.ambushAt = at;
      if (plan.foeBoss && Math.random() < plan.foeBossChance) this.escortBoss(plan.foeBoss, group);
    });
  }

  update(dt) {
    const { foes, wagon, d } = this;
    // 貨車走近：埋伏的人一起衝出來
    if (this.ambushAt && wagon && alive(this.guards) && alive(foes) && (flat(wagon.pos, this.ambushAt) < CONVOY.trigger || (!foes.calm && flat(wagon.pos, foes.rally) < CONVOY.trigger * 3))) {
      this.ambushAt = null;
      this.fighting = true;
      for (const e of foes.alive) e.notice('ally', wagon.pos);
      for (const e of this.guards.alive) e.notice('ally', foes.rally);
      foes.goTo(wagon.pos);
      d.msg('車隊遭到伏擊');
    }
    if (this.fighting) {
      foes.advance(dt);
      if (alive(this.guards) && alive(foes)) {
        if (foes.arrived && foes.calm && flat(foes.rally, wagon.pos) > 8) foes.goTo(wagon.pos);
        this.t += dt;
        if (this.t > CONVOY.limit) { d.leave(foes); this.fighting = false; }
        return false;
      }
      this.fighting = false;
      this.tidyT = CONVOY.tidy;
      if (alive(foes) && !wagon.opened) this.seize();
      if (alive(this.owner) && !wagon.opened) this.callRelief();
    }
    if (this.relief && !this.updateRelief(dt)) return false;
    if (wagon && !wagon.opened && this.owner === this.guards && !alive(this.guards) && alive(foes) && this.claim(dt)) return false;
    // 贏家先整理一下再上路
    if (this.tidyT > 0) {
      this.tidyT -= dt;
      this.t += dt;
      return alive(this.owner) ? false : super.update(dt);
    }
    return super.update(dt);
  }

  /** 護衛在伏擊前就全滅：伏擊方自己走去搶貨車。回傳 true = 還在路上，走不到就放棄 */
  claim(dt) {
    const { foes, wagon, d } = this;
    if (!this.idleT) {
      this.ambushAt = null;
      foes.pace = CONVOY.claim;
      foes.goTo(wagon.pos, { weights: d.road, limit: 200000 });
      d.msg(`貨車沒有人看守了，${FACTIONS[this.plan.foe].name}正趕去搶貨`);
    }
    this.idleT += dt;
    if (foes.failed || this.idleT > CONVOY.linger * 2) return false; // 路上會被別人打斷，多給一倍時間
    foes.advance(dt);
    if (foes.arrived && foes.calm) this.seize();
    return true;
  }

  /** 打贏的一方叫人來補齊倒下的（Boss 不補） */
  callRelief() {
    const { d, owner, wagon } = this, { far, pace, limit } = CONVOY.relief;
    const lost = [...owner.members, ...owner.followers].filter((e) => !e.alive).length, at = lost && d.entry(wagon.pos, { min: far });
    if (!at) return;
    const captain = !owner.alive.some((e) => e.typeId === 'captain');
    d.squad({ faction: owner === this.foes ? this.plan.foe : this.faction, size: lost, at, elite: 'elite', captain, march: { pace } }, (group) => {
      group.goTo(wagon.pos);
      this.relief = group;
      this.reliefT = limit;
      d.msg('援軍正在趕往貨車');
    });
  }

  /** 援軍跑到貨車旁就併進隊伍；回傳 true 表示可以上路了 */
  updateRelief(dt) {
    const { relief, owner, wagon } = this;
    if (!alive(relief)) { this.relief = null; return true; }
    relief.advance(dt);
    this.reliefT -= dt;
    if (this.reliefT > 0 && !(relief.calm && flat(relief.rally, wagon.pos) < 12)) return false;
    relief.stop();
    this.relief = null;
    owner.take(relief.alive);
    return true;
  }

  /** 伏擊方搶到貨車，拉回自己的地盤 */
  seize() {
    const { d, plan, foes, wagon } = this;
    this.owner = foes;
    foes.pace = CONVOY.pace;
    wagon.giveTo(foes);
    d.msg(`${FACTIONS[plan.foe].name}搶走了貨車`);
    const den = d.at(d.map.dens[plan.foe]);
    this.route = [wagon.pos.clone(), den];
    foes.goTo(den, { weights: d.road, limit: 200000, done: () => { if (foes.path) this.route = [wagon.pos.clone(), ...foes.path]; } });
    this.t = Math.min(this.t, CONVOY.limit - CONVOY.haul); // 拉回去還要走一段
  }

  end() {
    if (this.foes !== this.owner && alive(this.foes)) this.d.leave(this.foes);
    if (alive(this.relief)) this.d.leave(this.relief);
  }
  text() {
    if (this.fighting) return '遭到伏擊';
    if (this.relief) return '等待援軍';
    return this.owner && this.owner === this.foes && !this.idleT ? `被${FACTIONS[this.plan.foe].name}搶走` : super.text();
  }
}

// ---------- Boss 過境 ----------
class BossPass extends Kind {
  static options(d) { return (d.map.passing ?? []).filter((id) => !d.raid.bosses.some((b) => b.typeId === id)); }
  static can(d) { return BossPass.options(d).length > 0; }
  constructor(d, v) {
    super(d, v);
    this.id = v.boss ?? pick(BossPass.options(d));
    const { garrisons = [] } = d.raid.mapInfo, areas = garrisons.map((g) => g.area);
    const spots = shuffle(d.doors.filter(({ pos, edge }) => !edge && d.clear(pos, BOSS_PASS.passers)));
    const open = spots.filter(({ pos }) => !inRects(pos, areas));
    this.pos = (open.find(({ pos }) => d.quiet(pos)) ?? open[0] ?? spots[0] ?? d.doors[0]).pos;
  }
  get title() { return `${BOSS_NAMES[this.id]}過境`; }
  start() {
    const { d, raid } = this, w = raid.world;
    const patrol = [this.pos, ...Array.from({ length: 3 }, () => w.randomFloorNear(this.pos, 30)).filter(Boolean)].map((p) => w.toCell(p.x, p.z));
    this.units = d.spawnBoss(this.id, this.pos, { patrol });
    d.lure(this.pos, 1);
  }
  update(dt) {
    const [boss] = this.units;
    this.t += dt;
    if (!boss.alive) { this.d.msg(`${BOSS_NAMES[this.id]}倒下了`, 'end'); return true; }
    if (this.t < BOSS_PASS.stay || boss.sees || !this.d.clear(boss.pos, 45)) return false;
    for (const e of this.units) if (e.alive) this.raid.withdraw(e);
    this.d.msg(`${BOSS_NAMES[this.id]}離開了`, 'end');
    return true;
  }
  marks() { return [{ type: 'circle', pos: this.pos, r: BOSS_PASS.circle }, { type: 'spot', icon: 'helm', label: this.title, pos: this.pos }]; }
  text() { return '在這一帶出沒'; }
}

// ---------- 渡鴉 ----------
/** 渡鴉一夥的共同設定：和誰都不是同伴，看到就殺，行動的目標除外 */
function outlaw(units, spares) {
  for (const e of units) {
    e.ownSide = 'raven';
    e.forced = true;
    e.spares = spares;
  }
}

class RavenHunt extends Kind {
  static can(d) { return d.night; }
  start() {
    const { d, raid } = this, count = this.v.count ?? randInt(...RAVENS.count);
    const at = d.entry(raid.player.pos, { min: 100 }) ?? d.doors[0].pos, units = [];
    d.jobs.push({
      left: count,
      add: () => {
        const pos = units.length ? raid.world.randomFloorNear(at, 4) ?? at : at;
        units.push(units.length ? units[0].makeMember('raven', pos) : new Raven(raid, pos, null));
      },
      done: () => {
        outlaw(units, (o) => operationTarget(raid, o));
        this.group = new MarchGroup(raid, at, units, { pace: RAVENS.pace });
        d.join(units);
      },
    });
    this.stay = roll(RAVENS.stay);
    this.visited = [];
  }
  update(dt) {
    const { group, d } = this;
    this.t += dt;
    if (!group) return false;
    if (!alive(group)) { d.msg('渡鴉全數倒下', 'end'); return true; }
    group.advance(dt);
    if (this.t > this.stay && group.calm) { d.msg('渡鴉撤退了', 'end'); d.leave(group, true); return true; }
    if (!group.path && group.calm && !this.raid.paths.pending(group)) group.goTo(this.nextStop());
    return false;
  }
  /** 全圖到處走：下一站離現在五十到一百多公尺，走過的先不去 */
  nextStop() {
    const { rally } = this.group, { garrisons = [] } = this.raid.mapInfo, guarded = [...this.d.map.keepout, ...garrisons.map((g) => g.area)];
    const spots = this.d.doors.map((x) => x.pos).filter((p) => !inRects(p, guarded)); // 不闖要塞和駐地
    const near = spots.filter((p) => flat(p, rally) > RAVENS.leg[0] && flat(p, rally) < RAVENS.leg[1]);
    const stop = pick(near.filter((p) => !this.visited.includes(p))) ?? pick(near.length ? near : spots);
    this.visited.push(stop);
    return stop;
  }
  text() { return '在全圖遊蕩，見人就殺'; }
}

/** 三名白渡鴉：各從地圖的一個角落進場（離玩家最近的角落不用），各自去找最近的人，直到倒下 */
class WhiteHunt extends Kind {
  /** 預告完抵達時也要還是夜晚 */
  static can({ raid }) { return raid.clock == null || !isDay(passTime(raid.clock, EVENTS.whiteRaven.notice)); }
  constructor(d, v) {
    super(d, v);
    this.liveTitle = '白渡鴉來了';
    this.sub = `${WHITE_HUNT.count} 名，從不同角落進場`;
    this.hunters = [];
  }
  start() {
    const { d, raid } = this;
    for (const at of this.corners()) d.jobs.push({
      left: 1,
      add: () => this.hunters.push(new WhiteHunter(d, at)),
      done: () => d.join([this.hunters.at(-1).unit]),
    });
  }
  /** 每個角落離地圖角最近、玩家看不到的進場點，依離玩家的遠近由遠到近取 */
  corners() {
    const { d, raid } = this, { W, H } = raid.world.map, used = [];
    const corners = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, z]) => ({ x, z }))
      .sort((a, b) => flat(b, raid.player.pos) - flat(a, raid.player.pos)).slice(0, WHITE_HUNT.count);
    for (const corner of corners) {
      const sorted = d.doors.map((x) => x.pos).filter((p) => used.every((u) => flat(u, p) > 40)).sort((a, b) => flat(a, corner) - flat(b, corner));
      const at = sorted.find((p) => d.clear(p)) ?? sorted[0];
      if (at) used.push(at);
    }
    return used;
  }
  update(dt) {
    if (this.d.jobs.length) return false;
    for (const h of this.hunters) h.update(dt);
    const left = this.hunters.filter((h) => h.unit.alive);
    if (left.length < this.hunters.length) {
      this.d.msg(left.length ? `一名白渡鴉倒下了，還剩 ${left.length} 名` : '白渡鴉全數倒下', 'end');
      this.hunters = left;
    }
    return !left.length;
  }
  text() { return `還有 ${this.hunters.length || WHITE_HUNT.count} 名，見人就殺`; }
}

/** 一名白渡鴉：一直走向離自己最近的人 */
class WhiteHunter {
  constructor(d, at) {
    const { raid } = d, e = new WhiteRaven(raid, at, null);
    outlaw([e], (o) => !!o.isBoss || !!o.leader?.isBoss || operationTarget(raid, o));
    this.d = d;
    this.raid = raid;
    this.unit = e;
    this.group = new MarchGroup(raid, at, [e], { pace: WHITE_HUNT.pace });
    this.skip = new Map(); // 走不到的人 → 多久後再試
    this.t = this.nextLook = this.closeT = 0;
    this.prey = null;
  }
  update(dt) {
    const { unit, group, raid } = this;
    if (!unit.alive) return;
    group.advance(dt);
    this.t += dt;
    if (this.t < this.nextLook || !group.calm) { if (!group.calm) this.closeT = 0; return; }
    this.nextLook = this.t + WHITE_HUNT.every;
    const prey = this.nearest();
    if (!prey) return;
    // 走到旁邊還是碰不到：隔著牆或上鎖的門，先找別人
    if (prey === this.prey && (this.closeT += WHITE_HUNT.every) > WHITE_HUNT.stall && flat(unit.pos, this.stallAt) < 6) { this.giveUp(prey); return; }
    if (prey !== this.prey || flat(unit.pos, this.stallAt) >= 6) { this.closeT = 0; this.stallAt = unit.pos.clone(); }
    if (prey === this.prey && group.path && flat(this.goal, prey.pos) < 6) return;
    if (raid.paths.pending(group)) return;
    this.prey = prey;
    this.goal = prey.pos.clone();
    if (flat(group.rally, unit.pos) > 12) group.rally.copy(unit.pos);
    group.goTo(prey.pos, { done: (reached) => { if (!reached) this.giveUp(prey); } });
  }
  giveUp(prey) { this.skip.set(prey, this.t + WHITE_HUNT.skip); this.prey = null; this.group.stop(); }
  nearest() {
    let best = null, near = Infinity;
    for (const o of this.raid.actors) {
      if (!o.alive || !this.unit.hostileTo(o) || (this.skip.get(o) ?? 0) > this.t) continue;
      const d = flat(o.pos, this.unit.pos);
      if (d < near) { best = o; near = d; }
    }
    return best;
  }
}

// ---------- 撤離點 ----------
/** 不用鑰匙的撤離點；transits 含轉移撤離點 */
const freeExits = (raid, transits = true) => raid.extracts.filter((ex) => !ex.keys && !ex.closed && (transits || !ex.to));
/** 現在沒開的撤離點與臨時接應點 */
function spareExits(d) {
  const { raid, map } = d, names = new Set(raid.extracts.map((ex) => ex.name));
  return [...raid.world.map.extracts.filter((e) => !e.keys && !e.to).map(({ name }) => ({ name })), ...(map.spots ?? [])].filter((e) => !names.has(e.name))
    .filter((e) => { const at = e.x == null ? raid.world.map.extracts.find((o) => o.name === e.name) : e; return raid.world.connected(raid.spawnPos, d.at([at.x, at.y])); });
}

class ExitShut extends Kind {
  static targets(d) { return freeExits(d.raid, false).filter((ex) => flat(ex.pos, d.raid.player.pos) > EXIT_SHUT.far); }
  static can(d) {
    const left = freeExits(d.raid).length - 1;
    return ExitShut.targets(d).length > 0 && (left >= EXIT_SHUT.keep || (left === EXIT_SHUT.keep - 1 && spareExits(d).length > 0));
  }
  constructor(d, v) {
    super(d, v);
    this.exit = pick(ExitShut.targets(d)) ?? d.raid.extracts[0];
    const short = freeExits(d.raid).length - 1 < EXIT_SHUT.keep; // 關了就不夠，一定要另開一處
    const move = v.mode ? v.mode === 'move' : short || Math.random() < EXIT_SHUT.forever;
    this.time = move ? null : roll(EXIT_SHUT.time);
    this.opens = move && (short || v.mode || Math.random() < EXIT_SHUT.reopen) ? pick(spareExits(d)) : null;
  }
  get title() { return `${this.exit.name}即將封閉`; }
  get liveTitle() { return this.time ? `${this.exit.name}暫時封閉` : `${this.exit.name}封閉`; }
  get sub() { return this.time ? '暫時' : ''; }
  start() {
    const { d, raid, exit } = this;
    raid.setExtractClosed(exit, true);
    d.sealed = (name) => name === exit.name;
    d.msg(this.time ? `${exit.name}暫時封閉` : `${exit.name}封閉了`);
    if (this.opens) {
      this.fresh = raid.openExtract(this.opens).exit;
      d.banner(`${this.fresh.name}開放`, '可以從這裡撤離', { sign: 'exitOpen', tone: 'chance' });
    }
  }
  update(dt) {
    this.t += dt;
    if (this.time == null) return this.t > 30;
    if (this.t < this.time) return false;
    this.raid.setExtractClosed(this.exit, false);
    this.d.msg(`${this.exit.name}重新開放`, 'end');
    return true;
  }
  end() { if (this.time != null) this.d.sealed = null; }
  left() { return this.time && this.time - this.t; }
  text() { return this.fresh ? `改由${this.fresh.name}撤離` : this.time ? '重新開放' : '不再開放'; }
  marks(live) { return [...(live ? [] : [{ type: 'circle', pos: this.exit.pos, r: 8, label: '即將封閉' }]), ...(this.fresh ? [{ type: 'circle', pos: this.fresh.pos, r: 8, tone: 'chance' }] : [])]; }
}

class TempExit extends Kind {
  static can(d) { return spareExits(d).length > 0; }
  constructor(d, v) {
    super(d, v);
    this.spot = pick(spareExits(d));
    this.title = `臨時撤離點：${this.spot.name}`;
    this.sub = `${Math.round(TEMP_EXIT.time / 60)} 分鐘`;
  }
  start() {
    Object.assign(this, this.raid.openExtract(this.spot));
    this.d.lure(this.exit.pos, 1);
  }
  update(dt) {
    this.t += dt;
    if (this.t < TEMP_EXIT.time) return false;
    this.d.msg(`${this.spot.name}離開了`, 'end');
    return true;
  }
  end() { this.undo(); }
  left() { return TEMP_EXIT.time - this.t; }
  text() { return `${this.spot.name}開放中`; }
  marks() { return this.exit ? [{ type: 'circle', pos: this.exit.pos, r: 8 }] : []; }
}

// ---------- 全面封鎖、重兵駐守 ----------
/** 全面封鎖：所有撤離點關閉（要鑰匙的密道照開），四隊人從不同方向進來搜索 */
class Lockdown extends Kind {
  constructor(d, v) {
    super(d, v);
    this.who = ['regular'];
    this.sub = '所有撤離點關閉，士兵全區搜索';
    this.groups = [];
  }

  start() {
    const { d, raid } = this, used = [];
    this.shut = raid.extracts.filter((ex) => !ex.keys && !ex.closed);
    for (const ex of this.shut) raid.setExtractClosed(ex, true);
    d.sealed = () => true;
    this.stops = d.doors.map((x) => x.pos);
    this.visited = new Set();
    for (let i = 0; i < LOCKDOWN.squads; i++) {
      // 輪流靠近四個方向：依角度把地圖邊緣的入口分開
      const edge = d.doors.filter((x) => x.edge && d.clear(x.pos) && used.every((p) => flat(p, x.pos) > 25)).sort((a, b) => this.spread(b.pos, used) - this.spread(a.pos, used));
      const at = edge[0]?.pos ?? d.entry(raid.player.pos, { avoid: used });
      if (!at) continue;
      used.push(at);
      d.squad({ faction: 'regular', size: LOCKDOWN.size, at, elite: 'suppress', attacks: attackAll('regular'), march: { pace: 3 }, carry: 'paybag' }, (g) => this.groups.push(g));
    }
  }
  spread(pos, used) { return used.length ? Math.min(...used.map((p) => flat(p, pos))) : Math.random(); }

  update(dt) {
    const { raid, d } = this;
    this.t += dt;
    for (const g of this.groups) {
      g.advance(dt);
      if (alive(g) && g.calm && !g.path && !raid.paths.pending(g)) g.goTo(this.nextStop(g));
    }
    if (d.jobs.length) return false;
    return this.t > LOCKDOWN.time || (this.t > 60 && !this.groups.some(alive));
  }

  /** 下一個搜索地點：沒有別隊去過、離現在幾十公尺的 */
  nextStop(g) {
    const [min, max] = LOCKDOWN.leg, near = this.stops.filter((p) => flat(p, g.rally) > min && flat(p, g.rally) < max);
    const stop = pick(near.filter((p) => !this.visited.has(p))) ?? pick(near.length ? near : this.stops);
    this.visited.add(stop);
    return stop;
  }

  /** 最近的一隊過去查看槍聲 */
  onNoise(pos) {
    if (this.t < (this.noiseAt ?? 0)) return;
    const g = this.groups.filter((x) => alive(x) && x.calm && flat(x.rally, pos) < LOCKDOWN.hear).sort((a, b) => flat(a.rally, pos) - flat(b.rally, pos))[0];
    if (!g) return;
    this.noiseAt = this.t + 6;
    g.goTo(this.raid.world.randomFloorNear(pos, 6) ?? pos);
  }

  end() {
    const { d, raid } = this;
    d.sealed = null;
    for (const ex of this.shut ?? []) raid.setExtractClosed(ex, false);
    for (const g of this.groups) if (alive(g)) d.leave(g);
    d.msg('封鎖解除，撤離點重新開放', 'end');
  }
  left() { return LOCKDOWN.time - this.t; }
  text() { return '撤離點全部關閉'; }
  marks(live) { return live && !this.d.jobs.length ? this.troops(this.groups.map((g) => g.alive)) : []; }
}

/** 重兵駐守：撤離點照開，每一個（不管這一局有沒有開放）都有一隊鎮壓部隊（含一名盾兵）和一箱軍需品，要鑰匙的和轉移撤離點沒有 */
class Garrison extends Kind {
  constructor(d, v) {
    super(d, v);
    this.who = ['regular'];
    this.sub = '撤離點照開，但都有守軍';
    this.groups = [];
    this.crates = [];
    const { world } = d.raid;
    this.sites = world.map.extracts.filter((e) => !e.keys && !e.to).map((e) => world.cellCenter(e.x, e.y));
    this.waiting = []; // 玩家就在旁邊、暫時沒辦法派兵的撤離點
  }

  start() { this.waiting = this.sites.filter((site) => !this.post(site)); }

  /** 派一隊到撤離點。看不到的地方直接站好，否則從別處走過來；都不行回傳 false，之後再試 */
  post(site) {
    const { d } = this, near = !d.clear(site), at = near ? d.entry(site, { min: 20 }) : site;
    if (!at) return false;
    d.squad({ faction: 'regular', size: GARRISON.size, at, elite: 'suppress', attacks: attackAll('regular'), march: { pace: 3 }, shield: true }, (g) => {
      this.groups.push(g);
      if (near) { g.goTo(site, { limit: 80000 }); g.onSite = () => this.settle(g, site); } else this.settle(g, site);
    });
    return true;
  }

  /** 到了撤離點：放下軍需箱、原地駐守 */
  settle(group, site) {
    group.onSite = null;
    group.parked = true;
    group.station = { pos: site.clone(), group };
    this.crates.push(supplyCrate(this.raid, site, () => alive(group), GARRISON.crate));
  }

  update(dt) {
    this.t += dt;
    for (const g of this.groups) {
      g.advance(dt);
      if (g.arrived && g.onSite) g.onSite();
    }
    if (this.waiting.length && this.t > (this.retryAt ?? 0)) {
      this.retryAt = this.t + 3;
      this.waiting = this.waiting.filter((site) => !this.post(site));
    }
    return !this.d.jobs.length && this.t > GARRISON.time;
  }

  end() {
    const { d } = this;
    for (const g of this.groups) if (alive(g)) d.leave(g);
    for (const c of this.crates) if (c.guard()) d.jobs.push({ left: 0, done: () => c.takeAway() }); // 一幀收一箱
    d.msg('駐軍撤離', 'end');
  }
  left() { return GARRISON.time - this.t; }
  text() { return '撤離點照開，各有守軍'; }
  marks() { return this.sites.map((pos) => ({ type: 'circle', pos, r: 12, flagged: true })); }
}

/**
 * 放軍需箱的位置 { pos, solid 要不要擋路 }：離 site min～max 公尺、走得到、在所有撤離圈外、沒有壓到人。
 * 擋路的箱子四周八格都要是空地，才不會堵住通道或把人夾住。附近太窄就改放不擋路的，可以遠到 max 的兩倍，盡量不碰到撤離圈
 */
function crateSpot(raid, site, [min, max]) {
  const { world } = raid, [sx, sy] = world.toCell(site.x, site.z), exits = world.map.extracts.map((e) => world.cellCenter(e.x, e.y));
  const open = [], tight = [], reach = max * 2;
  for (let y = sy - reach; y <= sy + reach; y++) for (let x = sx - reach; x <= sx + reach; x++) {
    if (world.isSolid(x, y)) continue;
    const pos = world.cellCenter(x, y), far = Math.min(...exits.map((e) => flat(e, pos)));
    if (!world.connected(site, pos)) continue;
    tight.push({ pos, far, near: flat(pos, site) });
    if (far < min || flat(pos, site) > max || Math.abs(pos.y - site.y) > 1.2 || raid.actors.some((a) => a.alive && flat(a.pos, pos) < 2)) continue;
    let free = true;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) free &&= world.canRaiseCover(x + dx, y + dy) && Math.abs(world.cellHeight(x + dx, y + dy) - pos.y) < 0.1;
    if (free) open.push(pos);
  }
  if (open.length) return { pos: pick(open), solid: true };
  const outside = tight.filter((o) => o.far >= min).sort((a, b) => a.near - b.near)[0];
  return { pos: (outside ?? tight.sort((a, b) => b.far - a.far)[0])?.pos ?? site, solid: false };
}

/** 地上的軍需箱；held() 還有守軍時打不開。ring 離 site 多遠 [最近, 最遠]，省略＝就在旁邊 */
function supplyCrate(raid, site, held, ring = null) {
  const { pos, solid } = ring ? crateSpot(raid, site, ring) : { pos: raid.world.randomFloorNear(site, 3) ?? site, solid: true };
  const c = raid.addContainer('weapon', pos, rollTable(CARGO.supply), '軍需箱', undefined, { yaw: rand(-0.4, 0.4) });
  const unblock = solid ? solidify(raid, pos, [[0, 0]]) : () => {};
  c.guard = () => (held() ? '守軍還在' : '');
  c.takeAway = () => {
    unblock();
    raid.containers = raid.containers.filter((o) => o !== c);
    raid.scene.remove(c.mesh); // 箱子的模型是共用的，不釋放
  };
  return c;
}

// ---------- 大軍壓境 ----------
class Army extends Kind {
  constructor(d, v) {
    super(d, v);
    this.faction = v.faction ?? pick(['regular', 'tribe']);
    const { map } = d.raid.world;
    // 從離玩家遠的那一側進來
    this.dir = d.raid.player.pos.x > map.W / 2 ? 1 : -1;
    this.who = [this.faction];
    this.title = `${FACTIONS[this.faction].name}大軍壓境`;
    this.sub = this.dir > 0 ? '由西往東推進' : '由東往西推進';
    this.half = (ARMY.lanes - 1) * ARMY.gap / 2;
    this.mid = map.H / 2;
    this.steps = Math.floor((map.W - 30) / ARMY.step);
    this.squads = [];
  }

  /** 第 lane 路的第 k 步要去哪裡；那一帶站不了人、是城堡或要塞就沒有 */
  target(lane, k) {
    const { world } = this.raid, { map } = world, x = this.dir > 0 ? 15 + k * ARMY.step : map.W - 15 - k * ARMY.step;
    const y = this.mid - this.half + lane * ARMY.gap;
    for (let r = 0; r <= 16; r += 2) for (let a = 0; a < (r ? 12 : 1); a++) {
      const cx = Math.round(x + Math.sin(a * Math.PI / 6) * r), cy = Math.round(y + Math.cos(a * Math.PI / 6) * r);
      if (!world.inBounds(cx, cy) || world.isSolid(cx, cy)) continue;
      const pos = world.cellCenter(cx, cy);
      if (world.connected(this.raid.spawnPos, pos) && !inRects(pos, this.d.map.keepout)) return pos;
    }
    return null;
  }

  start() {
    const { d } = this, middle = Math.floor(ARMY.lanes / 2);
    for (let lane = 0; lane < ARMY.lanes; lane++) {
      const path = Array.from({ length: this.steps + 1 }, (_, k) => this.target(lane, k));
      const k = path.findIndex((p) => p && d.clear(p));
      if (k < 0) continue;
      const s = { lane, path, k, group: null, wagon: null, lag: lane === middle, stepT: 0, wait: ARMY.wait, aidT: 0 };
      this.squads.push(s);
      d.squad({ faction: this.faction, size: ARMY.size, at: path[k], elite: 'elite', attacks: attackAll(this.faction), march: { pace: ARMY.pace, formation: s.lag ? 'convoy' : 'wedge' } }, (group) => {
        s.group = group;
        for (const e of group.members) e.hearRange = ARMY.hear;
        if (s.lag) this.addWagon(s);
      });
    }
  }

  /** 中間那一隊看著輜重車，走在隊伍後面一點 */
  addWagon(s) {
    s.wagon = new CargoWagon(this.raid, s.group.rally, { faction: this.faction, label: '輜重車', items: () => rollTable(CARGO.army), onPry: () => this.callBack(s.wagon.pos) });
    s.wagon.giveTo(s.group);
    this.d.wagons.push(s.wagon);
  }

  /** 有人撬輜重車：最近的一隊回頭 */
  callBack(pos) {
    const s = this.live.filter((x) => x.group.calm && x.aidT <= 0).sort((a, b) => flat(a.group.rally, pos) - flat(b.group.rally, pos))[0];
    if (!s || this.live.some((x) => x.aidT > 0 && flat(x.aidPos, pos) < 5)) return;
    this.aid(s, pos, ARMY.aid * 2);
  }
  aid(s, pos, time) {
    s.aidT = time;
    s.aidPos = pos.clone();
    s.helper = true; // 來支援的隊伍不再往外叫人，才不會一隊接一隊全部跑過來
    s.group.goTo(pos);
  }

  get live() { return this.squads.filter((s) => alive(s.group)); }

  update(dt) {
    const { d } = this;
    this.t += dt;
    if (d.jobs.length) return false;
    const { live } = this;
    if (!live.length) { d.msg('大軍被擊潰了', 'end'); return true; }
    // 前線：走得最慢的那一隊推進到幾公尺。交戰、支援中或卡太久的不等
    const front = Math.min(...live.filter((s) => !s.lag && !s.done && s.group.calm && s.aidT <= 0 && s.stepT < s.wait).map((s) => this.progress(s)));
    for (const s of live) this.move(s, front, dt);
    for (const s of live) if (!s.group.calm) this.callNeighbors(s, live);
    if (this.t < ARMY.limit && !live.every((s) => s.done)) return false;
    for (const s of live) d.leave(s.group);
    d.msg('大軍離開了', 'end');
    return true;
  }

  move(s, front, dt) {
    const { group } = s;
    group.advance(dt);
    s.stepT += dt;
    if (s.aidT > 0) {
      if ((s.aidT -= dt) > 0 || !group.calm) return;
      s.helper = false;
      this.go(s); // 支援完，回到自己的路線
    }
    if (s.done || !group.calm || this.raid.paths.pending(group)) return;
    if (group.arrived || group.failed || !s.moving) {
      // 領先前線太多就停下來等；輜重車固定落後一步
      if (this.progress(s) > front + (s.lag ? -ARMY.step : ARMY.step / 2)) {
        if (group.arrived) s.stepT = 0;
        return;
      }
      const next = s.path.findIndex((p, i) => i > s.k && p);
      if (next < 0) { s.done = true; return; }
      s.wait = ARMY.wait * (next - s.k);
      s.k = next;
      s.stepT = 0;
      this.go(s);
    }
  }
  /** 這一隊推進了幾公尺 */
  progress(s) { const { x } = s.group.rally; return this.dir > 0 ? x : this.raid.world.map.W - x; }

  /** 往目前這一步走；太繞就放棄，等下一步 */
  go(s) {
    s.moving = true;
    const to = s.path[s.k], far = flat(s.group.rally, to);
    s.group.goTo(to, { weights: s.wagon ? this.d.road : null, limit: far > ARMY.step * 2 ? 80000 : undefined, done: (reached, length) => {
      if (!reached || length > Math.max(ARMY.detour, far * 2)) { s.group.stop(); s.group.failed = true; }
    } });
  }

  /** 只有左右相鄰的兩隊會來支援 */
  callNeighbors(s, live) {
    const foe = s.group.alive.find((e) => e.foe?.visible)?.foe;
    if (!foe || s.helper || this.t < (s.calledAt ?? 0)) return;
    s.calledAt = this.t + ARMY.aid;
    for (const o of live) if (Math.abs(o.lane - s.lane) === 1 && !o.wagon && o.aidT <= 0 && o.group.calm) this.aid(o, foe.pos, ARMY.aid);
  }

  /** 前線目前推到哪裡（公尺） */
  get frontX() {
    const { map } = this.raid.world, xs = this.live.filter((s) => !s.wagon).map((s) => s.group.rally.x);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : this.dir > 0 ? 15 : map.W - 15;
  }
  marks(live) {
    const { W } = this.raid.world.map, x = live ? this.frontX : this.dir > 0 ? 0 : W;
    return [{ type: 'band', x, dir: this.dir, from: this.mid - this.half - 20, to: this.mid + this.half + 20, end: this.dir > 0 ? W : 0, live, label: this.title }];
  }
  text() { return this.sub; }
}

// ---------- 邊境衝突 ----------
class Clash extends Kind {
  constructor(d, v) {
    super(d, v);
    const p = d.raid.player.pos, { fronts } = d.map;
    const far = fronts.filter((f) => f.sides.every((c) => d.clear(d.at(c), 60)));
    this.front = fronts[v.front] ?? pick(far.length ? far : [[...fronts].sort((a, b) => flat(d.at(b.sides[0]), p) - flat(d.at(a.sides[0]), p))[0]]);
    this.title = `邊境衝突：${this.front.name}`;
    this.who = ['regular', 'tribe'];
    this.sub = '正規軍與獵團';
    const stage = shuffle(this.front.sides.map((c) => d.at(c)));
    this.sides = ['regular', 'tribe'].map((faction, i) => ({ faction, stage: stage[i], groups: [], backup: false }));
    this.center = stage[0].clone().lerp(stage[1], 0.5);
    this.center.y = d.raid.world.walkHeightAt(this.center.x, this.center.z, stage[0].y);
    this.phase = 'gather';
  }

  start() {
    const used = [];
    for (const side of this.sides) {
      const foe = this.sides.find((s) => s !== side);
      const at = this.entryFor(side, foe, used);
      used.push(at);
      side.entry = at;
      for (let i = 0; i < 3; i++) this.send(side, 5, (g) => g.goTo(this.spot(side, i)));
      this.crate(side);
    }
    this.d.lure(this.center);
  }

  /** 從自己那一側、玩家看不到的地方進場，不從對面穿過去 */
  entryFor(side, foe, used) {
    const { d } = this;
    const own = d.doors.filter(({ pos }) => d.clear(pos) && flat(pos, side.stage) > 45 && flat(pos, side.stage) + 15 < flat(pos, foe.stage) && used.every((p) => flat(p, pos) > 40))
      .sort((a, b) => flat(a.pos, side.stage) - flat(b.pos, side.stage));
    const calm = own.filter(({ pos }) => d.quiet(pos));
    return pick((calm.length ? calm : own).slice(0, 3))?.pos ?? d.entry(side.stage, { avoid: used }) ?? side.stage;
  }

  send(side, size, done) {
    const wary = side.faction === 'tribe' ? { player: true } : null; // 不主動打玩家，靠近才會
    this.d.squad({ faction: side.faction, size, at: this.raid.world.randomFloorNear(side.entry, 6) ?? side.entry, elite: 'elite', wary, march: { pace: 4 } }, (g) => {
      side.groups.push(g);
      // 開打前兩軍只對峙，不動手
      for (const e of g.members) e.spares = (o) => this.holding && (o.faction === 'regular' || o.faction === 'tribe') && !!o.forced;
      done(g);
    });
  }

  get holding() { return this.phase === 'gather' || this.phase === 'stare'; }

  /** 陣地上三隊一字排開 */
  spot(side, i) {
    const { stage } = side, { world } = this.raid, yaw = Math.atan2(this.center.x - stage.x, this.center.z - stage.z), off = (i - 1) * 8;
    const pos = stage.clone();
    pos.x += Math.cos(yaw) * off;
    pos.z -= Math.sin(yaw) * off;
    const [x, y] = world.toCell(pos.x, pos.z);
    const at = world.inBounds(x, y) ? this.d.at([x, y]) : null;
    return at && world.connected(at, stage) ? at : stage;
  }

  crate(side) { side.crate = supplyCrate(this.raid, side.stage, () => side.groups.some((g) => g.alive.some((e) => flat(e.pos, side.stage) < 30))); }

  update(dt) {
    const { d } = this;
    this.t += dt;
    for (const s of this.sides) for (const g of s.groups) g.advance(dt);
    if (d.jobs.length) return false;
    const [a, b] = this.sides.map((s) => s.groups.reduce((n, g) => n + g.alive.length, 0));
    if (this.holding) for (const s of this.sides) for (const g of s.groups) if (g.arrived) g.heading = Math.atan2(this.center.x - g.rally.x, this.center.z - g.rally.z);
    if (this.phase === 'gather') {
      const ready = this.sides.every((s) => s.groups.filter((g) => alive(g) && !g.arrived && !g.failed).length === 0);
      if (ready || this.t > CLASH.gather || !a || !b) { this.phase = 'stare'; this.t = 0; }
    } else if (this.phase === 'stare') {
      if (this.t > CLASH.stare) this.charge();
    } else if (this.phase === 'fight') this.fight(a, b);
    else if (this.t > CLASH.clean || !(a + b)) return true;
    else this.patrol();
    return false;
  }

  charge() {
    this.phase = 'fight';
    this.t = 0;
    this.d.banner(`${this.front.name}開戰`, this.sub);
    for (const s of this.sides) for (const g of s.groups) if (alive(g)) g.goTo(this.center);
  }

  fight(a, b) {
    const { d, sides } = this, left = [a, b];
    // 人數先掉到一半的一方增援，整場只有一次
    if (!sides.some((s) => s.backup)) {
      const i = a <= CLASH.half && a <= b ? 0 : b <= CLASH.half ? 1 : -1;
      if (i >= 0 && left[i] > 0) {
        sides[i].backup = true;
        d.msg(`${FACTIONS[sides[i].faction].name}增援抵達`);
        if (!d.clear(sides[i].entry)) sides[i].entry = d.entry(sides[i].stage) ?? sides[i].entry;
        this.send(sides[i], CLASH.more, (g) => g.goTo(this.center));
        return;
      }
    }
    if (!a || !b || this.t > CLASH.limit) {
      this.phase = 'clean';
      this.t = 0;
      if (a || b) d.msg(a && b ? '雙方停火' : `${FACTIONS[sides[a ? 0 : 1].faction].name}守住了${this.front.name}`, 'end');
      return;
    }
    // 沒看到人的隊伍去找對方最近的一隊
    for (const s of sides) {
      const foes = sides.find((o) => o !== s).groups.flatMap((g) => g.alive);
      for (const g of s.groups) {
        if (!alive(g) || !g.calm || (g.path && !g.arrived) || this.raid.paths.pending(g)) continue;
        const foe = foes.reduce((x, y) => (flat(x.pos, g.rally) <= flat(y.pos, g.rally) ? x : y));
        g.goTo(foe.pos);
      }
    }
  }

  /** 贏家在戰場上來回清理 */
  patrol() {
    for (const s of this.sides) for (const g of s.groups) {
      if (alive(g) && g.calm && !g.path && !this.raid.paths.pending(g)) g.goTo(this.raid.world.randomFloorNear(this.center, 22) ?? this.center);
    }
  }

  end() { for (const s of this.sides) for (const g of s.groups) if (alive(g)) this.d.leave(g); }
  marks() { return [{ type: 'circle', pos: this.center, r: 38 }, { type: 'spot', icon: 'swords', label: '邊境衝突', pos: this.center, who: this.who }]; }
  text() { return { gather: '兩軍集結中', stare: '兩軍對峙', fight: '交戰中', clean: '戰鬥結束，清理戰場' }[this.phase]; }
}

export const KINDS = { convoy: Convoy, heavyConvoy: HeavyConvoy, bossPass: BossPass, raven: RavenHunt, whiteRaven: WhiteHunt, exitShut: ExitShut, tempExit: TempExit, lockdown: Lockdown, garrison: Garrison, army: Army, clash: Clash };
