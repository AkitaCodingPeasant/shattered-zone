import { GROUP, SPACING } from '../data/enemyAI.js';
import { angleDiff, rand } from '../core/util.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const PLAN_INTERVAL = 0.5;   // 隔多久檢查一次要不要換地方（秒）

/** 隊伍類型：隊長的隊伍固定守點，其餘看陣營 */
const STYLES = { merchant: 'post', witch: 'route', raider: 'crates', wanderer: 'loose' };
export const groupStyle = (members) => (members.some((e) => e.typeId === 'captain') ? 'post' : STYLES[members[0].faction] ?? 'post');

/**
 * 一起出生的小隊，共用一個集合點 rally；隊員的 home 就是它，所以歸位＝回集合點。
 * 移動的是集合點，隊員各自跟上。小隊沒有心電感應，發現敵人仍要靠傳訊。
 *  post    固定守點
 *  route   沿短路線巡邏
 *  crates  在箱子之間移動，一人翻、其餘把風
 *  loose   各自散開，各翻各的
 *  sentry  站在原地看著同一個方向（劇情地圖指定）
 *  escort  跟著 leader（Boss）走，他開打就一起上（用 escortGroup 建立）
 *  march   隨機事件的行軍隊伍，活動寫在 marchGroup.js 的 activities
 */
export class EnemyGroup {
  constructor(raid, center, members, style) {
    this.raid = raid;
    this.base = center.clone();
    this.rally = center.clone();
    this.members = members;
    this.style = style;
    this.route = [this.base];    // route 用：走過的巡邏點
    this.visited = new Set();    // crates 用：這一輪去過的箱子
    this.leg = 0;
    this.restUntil = null;       // 全隊到齊後待到什麼時候
    this.planAt = 0;
    this.checkedAt = -1;
    this.asleep = false;
    this.wake = null;            // 劇情地圖：玩家走進 { x, z, r } 之前整隊不動（之後設回 null）
    for (const e of members) { e.group = this; e.home = this.rally; }
  }

  get alive() { return this.members.filter((e) => e.alive); }
  get spread() { return this.style === 'escort' ? GROUP.escortSpread : this.style === 'loose' ? GROUP.looseSpread : GROUP.spread; }
  /** 正在翻東西、或翻完還沒歸隊的人；同時只能有一個（loose 除外） */
  get looter() { return this.members.find((e) => e.alive && (e.field?.target || e.regrouping)); }

  allowsLoot(e, c) {
    if (this.style === 'loose') {
      return flat(c.pos, this.base) < GROUP.roam && !this.members.some((o) => o !== e && o.alive && o.field?.target === c);
    }
    return flat(c.pos, this.rally) < GROUP.lootReach && !this.looter;
  }

  /** 走不回集合點的人就地自成一隊 */
  split(e) {
    this.members = this.members.filter((o) => o !== e);
    e.regrouping = false;
    return new EnemyGroup(this.raid, e.pos, [e], this.style);
  }

  /** 全隊都離玩家很遠、沒事才一起暫停，免得隊伍被扯散 */
  get dormant() {
    if (this.leader?.alive) return false; // Boss 從遠處走過來時，手下要一起走
    if (this.wake) {
      const p = this.raid.player.pos, { x, z, r } = this.wake;
      if (Math.hypot(p.x - x, p.z - z) > r && this.members.every((e) => e.hp === e.maxHp)) return true;
      this.wake = null;
    }
    if (this.checkedAt !== this.raid.elapsed) {
      this.checkedAt = this.raid.elapsed;
      this.asleep = this.members.every((e) => !e.alive || e.quiet);
    }
    return this.asleep;
  }

  /** 全隊到齊、休息夠了就換下一個集合點 */
  plan() {
    const { raid } = this;
    if (raid.elapsed < this.planAt || (this.style !== 'route' && this.style !== 'crates')) return;
    this.planAt = raid.elapsed + PLAN_INTERVAL;
    if (raid.paths.pending(this)) return;
    if (this.alive.some((e) => e.state !== 'idle' || e.regrouping || e.field?.target || e.field?.heal)) { this.restUntil = null; return; }
    this.restUntil ??= raid.elapsed + rand(...GROUP.rest[this.style]);
    if (raid.elapsed < this.restUntil) return;
    const next = this.style === 'route' ? this.nextStop() : this.nextCrate();
    if (!next) return;
    const direct = flat(this.rally, next.pos);
    raid.paths.request(this, this.rally, next.pos, this.alive[0].radius, (path, reached) => {
      let from = this.rally, length = 0;
      for (const to of path ?? []) { length += flat(from, to); from = to; }
      if (!reached || length > Math.max(direct, GROUP.minLeg) * GROUP.detour) return;
      this.rally.copy(next.pos);
      this.restUntil = null;
      next.arrive?.();
    });
  }

  /** 先找出幾個巡邏點，之後照順序繞 */
  nextStop() {
    const { route, raid } = this;
    if (route.length < GROUP.stops) {
      const pos = raid.world.randomFloorNear(this.base, GROUP.roam);
      if (pos && flat(pos, this.base) <= GROUP.roam && route.every((p) => flat(p, pos) > GROUP.minLeg)) return { pos, arrive: () => { this.leg = route.push(pos) - 1; } };
      if (route.length < 2) return null;
    }
    this.leg = (this.leg + 1) % route.length;
    return flat(route[this.leg], this.rally) > 1 ? { pos: route[this.leg] } : null;
  }

  /** 最近的、這一輪還沒去過的箱子；屍體要有人看得到才會過去 */
  nextCrate() {
    const { raid, visited, alive } = this;
    const options = raid.containers.filter((c) => c.kind !== 'pile' && c.kind !== 'grave' && !c.lock && flat(c.pos, this.base) < GROUP.roam && flat(c.pos, this.rally) > GROUP.spread
      && (!c.body || alive.some((e) => flat(c.pos, e.pos) < e.view && raid.world.hasSightLOS(e.pos.x, e.pos.z, c.pos.x, c.pos.z, e.pos.y))));
    const fresh = options.filter((c) => !visited.has(c));
    if (!fresh.length) { visited.clear(); return null; }
    const crate = fresh.reduce((a, b) => (flat(a.pos, this.rally) <= flat(b.pos, this.rally) ? a : b));
    // 走不到的也算去過，免得一直重試
    visited.add(crate);
    const pos = raid.world.randomFloorNear(crate.pos, GROUP.crateGap);
    // 鎖在門後的箱子走不到
    return pos && flat(pos, this.base) <= GROUP.roam && raid.world.connected(this.rally, pos) ? { pos } : null;
  }
}

/** 讓 members 當 leader 的手下：集合點就是他的位置 */
export function escortGroup(raid, leader, members) {
  const group = new EnemyGroup(raid, leader.pos, members, 'escort');
  group.leader = leader;
  group.rally = leader.pos;
  for (const e of members) e.home = group.rally;
  return group;
}

// ---------- 待機活動：回傳 true = 正在做這件事 ----------
export function heal(e, dt) { return !!e.field?.updateHeal(dt); }

/** 翻東西；翻完一定先歸隊，才輪到下一次 */
function loot(e, dt) {
  if (!e.field || e.regrouping) return false;
  const had = e.field.target;
  const busy = e.field.updateLoot(dt);
  if (had && !e.field.target) e.regrouping = true;
  return busy;
}

/** 離集合點太遠就跟上，走到夠近才停 */
function regroup(e, dt) {
  const { group } = e;
  const d = flat(e.pos, group.rally);
  if (d > group.spread + GROUP.slack) e.regrouping = true;
  if (!e.regrouping) return false;
  if (d < group.spread * GROUP.settle) { e.regrouping = false; e.stopMoving(); return false; }
  if (e.chase(dt, group.rally, e.t.speed * (group.style === 'escort' ? 1 : GROUP.pace)) && e.blocked) group.split(e);
  return true;
}

/** 把風：每人顧一個方向，站著不走動 */
function lookout(e, dt) {
  const { looter } = e.group;
  if (!looter || looter === e) return false;
  if (e.path.length) e.stopMoving();
  watchSector(e, dt);
  return true;
}

function watchSector(e, dt) {
  const { alive } = e.group;
  if (alive.length < 2) { sway(e, dt); return; }
  const sector = (alive.indexOf(e) / alive.length) * Math.PI * 2 + e.group.base.x;
  const yaw = sector + Math.sin(e.raid.elapsed * 0.5 + sector) * (Math.PI / alive.length);
  if (Math.abs(angleDiff(e.yaw, yaw)) > 0.02) e.face(yaw, dt, 2);
}

function sway(e, dt) { e.yaw += Math.sin(e.raid.elapsed * 0.8 + e.group.base.x) * dt * 0.6; }

/** 在集合點附近換位置；look 是站著時的動作 */
function stroll(e, dt, rest, look) {
  if (e.path.length) { e.followPath(dt, e.t.speed * GROUP.pace); return; }
  look(e, dt);
  if ((e.idleT -= dt) > 0 || !e.t.speed) return;
  e.idleT = rand(...rest);
  const spot = e.raid.world.randomFloorNear(e.group.rally, e.group.spread);
  if (!spot || e.neighbors.some((o) => o.alive && flat(o.pos, spot) < SPACING.spot)) return;
  e.raid.paths.request(e, e.pos, spot, e.radius, (path, reached) => { if (reached && e.state === 'idle') e.path = path; });
}

function standPost(e, dt) { stroll(e, dt, GROUP.postRest, watchSector); return true; }
/** Boss 開打了，手下過去支援 */
function support(e) {
  const { leader } = e.group;
  if (!leader.alive || leader.state !== 'combat' || !leader.target) return false;
  e.notice('ally', leader.lastKnown);
  return true;
}

function sentry(e, dt) { sway(e, dt); return true; }
function loiter(e, dt) { stroll(e, dt, GROUP.loiterRest, sway); return true; }

/** 各類隊伍的活動，由上往下做第一件能做的事 */
const ACTIVITIES = {
  post: [['治療', heal], ['翻找', loot], ['歸隊', regroup], ['把風', lookout], ['駐守', standPost]],
  sentry: [['治療', heal], ['歸隊', regroup], ['站哨', sentry]],
  escort: [['支援', support], ['治療', heal], ['歸隊', regroup], ['閒晃', loiter]],
  route: [['治療', heal], ['歸隊', regroup], ['閒晃', loiter]],
  crates: [['治療', heal], ['翻找', loot], ['歸隊', regroup], ['把風', lookout], ['閒晃', loiter]],
  loose: [['治療', heal], ['翻找', loot], ['歸隊', regroup], ['閒晃', loiter]],
};

export function doIdle(e, dt) {
  e.group.plan();
  e.activity = (e.group.activities ?? ACTIVITIES[e.group.style]).find(([, act]) => act(e, dt))[0];
}
