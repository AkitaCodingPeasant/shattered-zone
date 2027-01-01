import * as THREE from 'three';
import { CELL } from '../config.js';
import { isDay } from '../data/dayCycle.js';
import { BIG_EVENTS, ELITE, EVENT_GEAR, EVENTS, MAP_EVENTS, SMALL_EVENTS, SQUADS, TIMING } from '../data/raidEvents.js';
import { makeItem } from '../data/items.js';
import { rand, shuffle } from '../core/util.js';
import { eventBeats, playEventSound } from '../core/eventSounds.js';
import { enemyProfile } from './enemy.js';
import { Grunt } from './grunt.js';
import { FACTION_IDS, FACTIONS } from './factions.js';
import { MarchGroup } from './marchGroup.js';
import { SquadShield } from './squadShield.js';
import { hiddenFrom } from './reinforcements.js';
import { KINDS } from './raidEventKinds.js';
import { LocalEvents } from './localEvents.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const VANISH = 45;      // 離場的人離玩家多遠、又看不到時就消失（公尺）
const LEAVE_LIMIT = 120; // 走太久還沒離場的，只要看不到就消失（秒）
const CROWD_TIME = 0.5;
const BYPASS_COST = 60; // 車隊繞開的範圍，每格多算多少路
const COLOR = { danger: '#ff8a6a', chance: '#ffd27a', end: '#9fc8ff' };

const roll = ([a, b]) => rand(a, b);
/** 事件計時的存檔內容：大、小事件各累積了幾秒、多少秒時發生、這一輪發生過的大事件、上一件小事件、還有幾局遇不到奧托的熟人 */
export const freshEventClock = () => ({ big: 0, bigAt: roll(TIMING.big), small: 0, smallAt: roll(TIMING.small), done: [], last: null, shunned: 0 });

/**
 * 戰局隨機事件：計時、挑選、預告，以及各種事件共用的零件（分幀生人、從玩家看不到的地方進場、離場）。
 * 每種事件做什麼在 raidEventKinds.js，數值在 data/raidEvents.js。同時只有一件，也不和特殊行動重疊。
 */
export class RaidEvents {
  /** clock 存檔的計時（沒有就不會自己發生）；sim 特殊事件模擬器直接開始的事件 { id, variant } */
  constructor(raid, { clock = null, sim = null } = {}) {
    this.raid = raid;
    this.map = MAP_EVENTS[raid.mapInfo.id] ?? null;
    this.clock = clock && this.map ? { ...freshEventClock(), ...clock, done: [...clock.done ?? []] } : null;
    this.shunned = this.clock?.shunned > 0; // 打死過奧托的熟人，這一局遇不到他們
    if (this.shunned) this.clock.shunned--;
    this.saved = clock;     // 沒有事件的地圖原樣帶回
    this.run = null;        // 進行中 { id, def, variant, kind, t, left 預告剩幾秒 }
    this.sim = sim;
    this.jobs = [];         // 分幀建立的工作 { left, add, done }
    this.leavers = [];      // 正在離場的隊伍 { group, t }
    this.wagons = [];
    this.camps = [];        // 紮營的帳篷與營火（camp.js）
    this.sealed = null;     // 傭兵也不能用的撤離點：(名稱) => 真假
    this.portals = null;
    this.visitors = [];     // 事件的人，走近時會喚醒附近休眠的敵人
    this.crowds = [];       // 他們大概在哪些位置，每 CROWD_TIME 秒整理一次
    this.crowdAt = 0;
    this.fading = [];       // 單獨離場的人 { e, distance }
    this.local = new LocalEvents(this); // 走近才會發生的區域事件
  }

  /** 戰局結束時寫回存檔的計時 */
  get state() { return this.clock ?? this.saved; }
  /** 進行中的事件把天空變成哪種光線 */
  get sky() { return this.run?.live ? this.run.def.sky ?? null : null; }
  get night() { return this.raid.clock != null && !isDay(this.raid.clock); }

  /** pos 附近 range 公尺內有沒有事件的人 */
  near(pos, range) { return this.crowds.some((c) => flat(c, pos) < range); }

  gatherCrowds() {
    const { elapsed } = this.raid;
    if (elapsed < this.crowdAt) return;
    this.crowdAt = elapsed + CROWD_TIME;
    this.visitors = this.visitors.filter((e) => e.alive);
    this.crowds = [...new Map(this.visitors.map((e) => [`${e.pos.x >> 3},${e.pos.z >> 3}`, e.pos.clone()])).values()];
  }

  // ---------- 計時與挑選 ----------
  update(dt) {
    this.gatherCrowds();
    this.build();
    for (const w of this.wagons) w.update(dt);
    this.wagons = this.wagons.filter((w) => !w.gone);
    this.camps = this.camps.filter((c) => !c.update((pos, far) => this.clear(pos, far)));
    this.updateLeavers(dt);
    if (this.sim) {
      const { id, variant } = this.sim;
      this.sim = null;
      if (EVENTS[id]) this.begin(id, variant, true);
      else this.local.simulate(id, variant);
    }
    this.local.update(dt);
    if (this.run) this.updateRun(dt);
    this.tick(dt);
  }

  tick(dt) {
    const { clock, raid, run } = this;
    if (!clock || !raid.player.alive) return;
    if (this.map.big) clock.big += dt;
    if (!run?.def.big) clock.small += dt;
    if (run || raid.operations?.run) return;
    if (this.map.big && clock.big >= clock.bigAt) {
      if (raid.elapsed < TIMING.quiet || this.local.busy) return; // 等進行中的區域事件結束
      const left = BIG_EVENTS.filter((id) => !clock.done.includes(id));
      const id = this.choose(left.length ? left : BIG_EVENTS);
      if (!id) return;
      const { slot } = EVENTS[id];
      clock.done = [...(left.length ? clock.done : []), ...BIG_EVENTS.filter((o) => o === id || (slot && EVENTS[o].slot === slot))];
      clock.big = 0;
      clock.bigAt = roll(TIMING.big);
      this.begin(id);
    } else if (clock.small >= clock.smallAt) {
      const id = this.choose(this.map.small ?? SMALL_EVENTS, clock.last);
      clock.small = 0;
      clock.smallAt = roll(TIMING.small);
      if (!id) return;
      clock.last = id;
      this.begin(id);
    }
  }

  /** 從現在能發生的事件依權重挑一個，盡量不和上次一樣 */
  choose(ids, last = null) {
    const time = this.raid.clock == null ? null : this.night ? 'night' : 'day';
    const list = ids.map((id) => [id, (EVENTS[id].weight ?? 1) * (EVENTS[id][time] ?? 1)]).filter(([id, w]) => w > 0 && (KINDS[id].can?.(this) ?? true));
    const fresh = list.filter(([id]) => id !== last), pool = fresh.length ? fresh : list;
    let r = Math.random() * pool.reduce((s, [, w]) => s + w, 0);
    return (pool.find(([, w]) => (r -= w) < 0) ?? pool[0])?.[0] ?? null;
  }

  // ---------- 進行 ----------
  begin(id, variant = {}, sim = false) {
    const def = EVENTS[id], notice = def.notice ? (sim ? TIMING.simNotice : def.notice) : 0;
    const run = this.run = { id, def, variant, kind: null, t: 0, left: notice, live: !notice };
    run.kind = new KINDS[id](this, variant);
    run.title = run.kind.title ?? def.name;
    playEventSound(def.sound, def.strokes);
    // 預告時寫是哪個陣營（名稱裡已經有的不重複），開始後寫內容
    const who = (run.kind.who ?? []).map((f) => FACTIONS[f].name).filter((name) => !run.title.includes(name)).join('與');
    this.banner(run.title, notice ? who : run.kind.sub ?? '', { beats: eventBeats(def.sound, def.strokes) });
    if (run.live) run.kind.start();
  }

  updateRun(dt) {
    const { run } = this;
    if (!run.live) {
      run.left -= dt;
      if (run.left > 0) return;
      run.live = true;
      run.title = run.kind.liveTitle ?? run.title;
      if (run.def.sound === 'horn') playEventSound('horn', 1);
      if (run.def.big || run.id === 'whiteRaven') this.banner(run.title, run.kind.sub ?? '', { beats: run.def.sound === 'horn' ? [0] : [] });
      run.kind.start();
      return;
    }
    run.t += dt;
    if (!run.kind.update(dt)) return;
    run.kind.end?.();
    this.run = null;
  }

  /** 畫面上方的橫幅，寫法見 ui/eventBanner.js。beats 每一聲的時刻；sign、tone 蓋掉這種事件原本的徽記與顏色 */
  banner(title, sub = '', { beats = [], sign = this.run.id, tone = this.run.def.tone } = {}) {
    const { run } = this, { def } = run;
    this.raid.ui.banner({
      sign, tone, title, sub, beats, who: run.kind.who, fading: def.sound === 'fading', style: run.id === 'whiteRaven' ? 'white' : def.big ? 'big' : 'small',
      left: () => (this.run === run && !run.live ? run.left : null),
    });
  }
  msg(text, tone = this.run?.def.tone) { this.raid.ui.message(text, COLOR[tone] ?? COLOR.end); }

  // ---------- 地點 ----------
  at([x, y]) {
    const { world } = this.raid;
    if (!world.isSolid(x, y)) return world.cellCenter(x, y);
    const free = world.nearestFree(x, y);
    return free && world.cellCenter(...free);
  }

  /** 車隊路線的兩端 [[起點, 終點], …] */
  get routes() { return (this.map.routes ?? []).map((ends) => ends.map((c) => this.at(c))); }
  /** 貨車尋路的權重（會記住算過的格子） */
  get road() { return (this.roadCost ??= roadWeights(this.raid.world, this.map.bypass)); }
  /** 從 a 到 b 的貨車路線，含起點。整張地圖長的路要算 10～65 毫秒，事件開始時算一次 */
  roadPath(a, b) { return [a, ...this.raid.world.findPath(a, b, 0.6, { weights: this.road, limit: 400000 }) ?? [b]]; }

  /** 在 pos 放一位 Boss（和隨從），回傳 [Boss, ...隨從]。patrol 是杭特的巡路點 */
  spawnBoss(id, pos, { patrol } = {}) {
    const { raid } = this, units = raid.spawnBoss(id, { boss: raid.world.toCell(pos.x, pos.z), patrol });
    for (const e of units) {
      raid.packEnemyLoot(e);
      raid.actors.push(e);
    }
    this.visitors.push(...units);
    return units;
  }

  /** 玩家看不到、離得夠遠 */
  clear(pos, distance = TIMING.clear) { return hiddenFrom(this.raid, pos, distance); }

  /** 可以進場、離場的地方：地圖邊緣的撤離點 edge，加上出生點與敵人點位 */
  get doors() {
    if (this.portals) return this.portals;
    const { world } = this.raid, { map } = world, list = [];
    const add = (x, y, edge) => { const pos = this.at([x, y]); if (pos && world.connected(this.raid.spawnPos, pos)) list.push({ pos, edge }); };
    for (const e of map.extracts) if (!e.keys) add(e.x, e.y, true);
    for (const [x, y] of map.playerSpawns) add(x, y, false);
    for (const [x, y] of map.enemySpawns) add(x, y, false);
    return (this.portals = list);
  }

  /** 附近沒有別人，不會一進場就和駐守的人打起來 */
  quiet(pos) { return !this.raid.actors.some((a) => a.alive && flat(a.pos, pos) < 28); }

  /** 要去 goal 的人從哪裡進場：離 goal min 公尺以上、玩家看不到的地方，挑最近的幾個之一。avoid 是別隊已經用掉的位置 */
  entry(goal, { min = 50, avoid = [], edge = false } = {}) {
    const open = this.doors.filter(({ pos, edge: e }) => (!edge || e) && this.clear(pos) && flat(pos, goal) >= min && avoid.every((p) => flat(p, pos) > 25))
      .sort((a, b) => flat(a.pos, goal) - flat(b.pos, goal));
    const calm = open.filter(({ pos }) => this.quiet(pos));
    return shuffle((calm.length ? calm : open).slice(0, 4))[0]?.pos ?? null;
  }

  // ---------- 分幀生人 ----------
  build() {
    const job = this.jobs[0];
    if (!job) return;
    if (job.left-- > 0) job.add();
    else { this.jobs.shift(); job.done(); }
  }

  /** 事件的士兵。elite 見 data/raidEvents.js 的 ELITE；attacks、wary 蓋在陣營表之上 */
  soldier(type, faction, pos, { elite = null, attacks = null, wary = null, boost = ELITE[elite] } = {}) {
    const { raid } = this, base = raid.difficulty;
    const t = enemyProfile(type, faction, { ...base, reaction: 1, gear: { ...EVENT_GEAR, ...base.gear } }), k = boost;
    if (k) {
      t.reaction *= k.reaction;
      t.reactionMul = k.reaction;
      if (t.aimTime) t.aimTime *= k.aimTime;
      if (t.aimErr) t.aimErr *= k.aimErr;
      if (t.windupMul) t.windupMul *= k.windup;
      if (t.attackGap) t.attackGap = t.attackGap.map((v) => v * k.gap);
      t.dodge = Math.max(t.dodge ?? 0, k.dodge);
      t.hp = Math.round(t.hp * (k.hp ?? 1));
      t.name = k.name + (t.name ?? '士兵');
      t.badge = k.badge;
      t.quickShot = k.quickShot;
      t.meleeTraits = k.melee;
    }
    const e = new Grunt(raid, type, pos, faction, { ...t, attacks, wary });
    e.forced = true; // 事件的人：打他們不會讓整張地圖的同陣營記仇
    return e;
  }

  /**
   * 建立一隊並進場，一幀一個人。done(group)。
   * at 進場位置；size 人數；march 給 MarchGroup 的選項；carry 隊長身上多帶的物品（id 或物品清單）；leader 隊長的強化（格式同 ELITE）；
   * prepare(units) 進場前再調整；shield 多帶一名盾兵，近戰兵躲在他後面推進
   */
  squad({ faction, size, at, elite, attacks, wary, march = {}, carry = null, captain = true, shield = false, leader = null, prepare = null }, done = () => {}) {
    const { raid } = this, types = SQUADS[faction], units = [];
    let bearer = null;
    if (shield) this.jobs.push({ left: 1, add: () => { bearer = new SquadShield(raid, at, faction, { elite, attacks, wary }); }, done: () => {} });
    this.jobs.push({
      left: size,
      add: () => {
        const n = units.length, type = n === 0 && captain ? types[0] : types[1 + (n + (captain ? -1 : 0)) % (types.length - 1)];
        units.push(this.soldier(type, faction, n ? raid.world.randomFloorNear(at, 4) ?? at : at, { elite, attacks, wary, ...(leader && !n && { boost: leader }) }));
      },
      done: () => {
        const group = new MarchGroup(raid, at, units, march);
        prepare?.(units);
        this.join(units);
        if (bearer) {
          this.join([bearer]);
          bearer.lead(group);
        }
        if (carry) units[0].unpackedLoot.push(...(Array.isArray(carry) ? carry : [makeItem(carry)]));
        done(group);
      },
    });
  }

  join(units) {
    this.raid.join(units);
    this.visitors.push(...units);
    for (const e of units) e.truce = null; // 不認據點的通行證
  }

  // ---------- 離場 ----------
  /** 走到最近的出口離場；途中只要玩家看不到就消失 */
  leave(group, run = false) {
    if (!group || this.leavers.some((l) => l.group === group)) return;
    group.parked = false;
    group.station = null;
    if (run) group.pace = 5;
    const door = this.doors.filter((d) => d.edge).sort((a, b) => flat(a.pos, group.rally) - flat(b.pos, group.rally))[0];
    if (door) group.goTo(door.pos);
    this.leavers.push({ group, t: 0 });
  }

  /** 單獨一個人：沒事而且玩家看不到時消失 */
  fade(e, distance) { this.fading.push({ e, distance }); }

  updateLeavers(dt) {
    this.fading = this.fading.filter(({ e, distance }) => {
      if (e.alive && e.resting && this.clear(e.pos, distance)) this.raid.withdraw(e);
      return e.alive;
    });
    this.leavers = this.leavers.filter((l) => {
      const { group } = l;
      l.t += dt;
      group.advance(dt);
      if (group.calm || l.t > LEAVE_LIMIT) {
        for (const e of group.units) if (this.clear(e.pos, VANISH) || (group.arrived && this.clear(e.pos, 12))) this.raid.withdraw(e);
        const { wagon } = group;
        if (wagon && !wagon.gone && wagon.owner === group && !group.units.length && this.clear(wagon.pos, VANISH)) wagon.remove();
      }
      return group.units.length > 0;
    });
  }

  // ---------- 給畫面用 ----------
  /** 地圖標記：{ type 'circle' 範圍|'route' 要走的路|'spot' 事件的圖示|'troops'|'band', tone, who 插哪個陣營的旗（可以是清單）, icon, label, … }，畫法見 ui/mapInk.js */
  marks() { return [...this.run?.kind.marks?.(this.run.live).map((m) => ({ tone: this.run.def.tone, who: this.run.kind.who?.[0], ...m })) ?? [], ...this.local.marks()]; }

  /** 右上角的說明 [{ name, text, left 剩餘秒數, tone }] */
  hud() {
    const { run } = this;
    if (!run) return this.local.hud();
    const left = run.live ? run.kind.left?.() ?? null : run.left;
    return [{ name: run.title, text: run.live ? run.kind.text?.() ?? '' : '即將開始', left: left == null ? null : Math.max(0, Math.ceil(left)), tone: run.def.tone }, ...this.local.hud()];
  }

  /** 互動項目（格式見 interactions.js） */
  actions() { return [...this.wagons.map((w) => w.action()).filter(Boolean), ...this.local.actions()]; }

  /** 有人發出聲響：玩家的槍聲會引來封鎖中的搜索隊 */
  onNoise(pos) { this.run?.live && this.run.kind.onNoise?.(pos); }

  /** 附近的傭兵小隊趕去湊熱鬧（柳渡村沒有傭兵） */
  lure(pos, count = 2) {
    const squads = this.raid.mercenarySquads.filter((s) => s.leader && !s.withdrawing).sort((a, b) => flat(a.leader.pos, pos) - flat(b.leader.pos, pos));
    for (const s of squads.slice(0, count)) { s.mission = { kind: 'visit', pos: pos.clone(), state: 'active' }; s.goal = null; }
  }

  /** 傭兵現在能不能用這個撤離點 */
  shutFor(exit) { return !!this.sealed?.(exit.name); }

  dispose() {
    this.jobs = [];
    this.run = null;
  }
}

/** 看到誰都打（自己陣營除外） */
export const attackAll = (faction) => Object.fromEntries(['player', ...FACTION_IDS].filter((id) => id !== faction).map((id) => [id, true]));

/** 尋路的權重：離牆近的格子比較貴，貨車才會走路中間 */
export function roadWeights(world, bypass = []) {
  const { W } = world, cost = new Map(), cells = world.map.W * world.map.H;
  return { size: 1, get(node) {
    if (node >= cells) return 1.5;
    let c = cost.get(node);
    if (c === undefined) {
      c = 1;
      const x = node % W, z = (node / W) | 0;
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) if (world.isSolid(x + dx, z + dz)) c += 1;
      c = Math.min(7, c);
      if (bypass.some(([bx, by, w, h]) => x >= bx && x < bx + w && z >= by && z < by + h)) c += BYPASS_COST;
      cost.set(node, c);
    }
    return c;
  } };
}

export const inRects = (pos, rects = []) => rects.some(([x, y, w, h]) => pos.x >= x * CELL && pos.x < (x + w) * CELL && pos.z >= y * CELL && pos.z < (y + h) * CELL);
export const point = (x, z) => new THREE.Vector3(x, 0, z);
