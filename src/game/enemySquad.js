import { CHASE, PATHING, SEARCH } from '../data/enemyAI.js';
import { angleDiff } from '../core/util.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function pathLength(from, path) {
  let sum = 0;
  for (const p of path) { sum += flat(from, p); from = p; }
  return sum;
}

/** 沿路線從終點往回走 back 公尺的位置，用來看最後從哪個方向進入 */
function approachPoint(from, path, back) {
  const points = [from, ...path];
  for (let i = points.length - 1; i > 0; i--) {
    const d = flat(points[i], points[i - 1]);
    if (d >= back) return points[i].clone().lerp(points[i - 1], back / d);
    back -= d;
  }
  return from;
}

/**
 * 搜索任務：同伴之間對同一個消失點只有一個。
 * 角色：front 走正面、flank 繞另一條路、probe 沒有刀時去查的槍、guard 盯守。
 */
export class SearchTask {
  constructor(raid, actor, pos) {
    this.raid = raid;
    this.actor = actor;
    this.pos = pos.clone();
    this.members = new Map(); // 敵人 → { role, route }
    this.spots = null;        // 還沒查的躲藏點，搜索的人分著查
    this.checking = 0;        // 正在查躲藏點的人數
    this.seenAt = raid.elapsed;
    this.eta = 0;
  }

  role(e) { return this.members.get(e)?.role; }
  get searchers() { return [...this.members].filter(([e, m]) => e.alive && m.role !== 'guard').map(([e]) => e); }

  add(e) {
    if (e.task && e.task !== this) e.task.leave(e);
    e.task = this;
    this.members.set(e, { role: 'guard', route: null });
  }

  /** 任務已經開始才加入：刀跟著走正面，槍盯守 */
  join(e) {
    this.add(e);
    if (e.isMelee) this.members.get(e).role = 'front';
  }

  leave(e) {
    this.members.delete(e);
    if (e.task === this) e.task = null;
  }

  /** 分工。所有刀去搜；沒有刀時由最快的槍去；其餘盯守 */
  plan() {
    const all = [...this.members.keys()].filter((e) => e.alive).sort((a, b) => flat(a.pos, this.pos) - flat(b.pos, this.pos));
    for (const e of all) Object.assign(this.members.get(e), { role: 'guard', route: null });
    if (all.length < 2) return;
    const knives = all.filter((e) => e.isMelee);
    const front = knives[0] ?? all[0];
    for (const e of knives) this.members.get(e).role = 'front';
    if (!knives.length) this.members.get(front).role = 'probe';
    this.eta = flat(front.pos, this.pos) / front.t.run;
    if (knives.length > 1) this.planFlank(front, knives.slice(1));
  }

  /** 正面路線變貴之後再找路，從不同方向進入就算包抄；找不到時往兩側散開 */
  planFlank(front, others) {
    const { paths, world } = this.raid;
    const goal = this.pos;
    paths.request({}, front.pos, goal, front.radius, (main, ok) => {
      if (!ok) return;
      const weights = world.pathWeights(front.pos, main, PATHING.avoidRadius, PATHING.avoidCost);
      const entry = approachPoint(front.pos, main, SEARCH.approach);
      const mainYaw = Math.atan2(entry.x - goal.x, entry.z - goal.z);
      const pool = others.slice(0, SEARCH.flankTries);
      const found = [];
      let left = pool.length;
      const finish = () => {
        if (--left) return;
        found.sort((a, b) => a.length - b.length);
        if (found.length) this.send(found[0].e, found[0].route);
        else this.spread(others, mainYaw);
      };
      for (const e of pool) {
        const from = e.pos.clone();
        paths.request({}, from, goal, e.radius, (direct, direct_ok) => {
          if (!direct_ok) { finish(); return; }
          paths.request({}, from, goal, e.radius, (route, reached) => {
            if (reached) {
              const length = pathLength(from, route), short = pathLength(from, direct);
              const side = approachPoint(from, route, SEARCH.approach);
              const turn = Math.abs(angleDiff(mainYaw, Math.atan2(side.x - goal.x, side.z - goal.z)));
              if (turn >= SEARCH.flankAngle && length <= short * SEARCH.detourRate && length <= short + SEARCH.detourMax) {
                found.push({ e, route, length });
              }
            }
            finish();
          }, weights);
        });
      }
    });
  }

  spread(others, mainYaw) {
    const { paths, world } = this.raid;
    others.slice(0, 2).forEach((e, i) => {
      // 先試離自己較近的一側
      const own = angleDiff(mainYaw, Math.atan2(e.pos.x - this.pos.x, e.pos.z - this.pos.z)) >= 0 ? 1 : -1;
      const side = this.sidePoint(world, mainYaw, i ? -own : own, e.radius);
      if (side) paths.request({}, e.pos, side, e.radius, (route, ok) => { if (ok) this.send(e, [...route, this.pos.clone()]); });
    });
  }

  /** 消失點側面、能直接走過去的位置 */
  sidePoint(world, mainYaw, sign, radius) {
    for (const dist of SEARCH.spreadDist) {
      for (const angle of SEARCH.spreadAngles) {
        const side = this.pos.clone();
        side.x += Math.sin(mainYaw + sign * angle) * dist;
        side.z += Math.cos(mainYaw + sign * angle) * dist;
        const [cx, cz] = world.toCell(side.x, side.z);
        if (!world.isSolid(cx, cz) && world.clearPath(side, this.pos, radius)) return side;
      }
    }
    return null;
  }

  send(e, route) {
    const m = this.members.get(e);
    if (!m || !e.alive || m.role !== 'front' || flat(e.pos, this.pos) < SEARCH.approach) return;
    m.role = 'flank';
    m.route = route.map((p) => p.clone());
    e.stopMoving();
  }

  /** 查完：告訴聯絡得到的隊友，其他人靠自己的時限結束 */
  report(from) {
    for (const e of [...this.members.keys()]) {
      if (e !== from && !e.linkedTo(from)) continue;
      const f = e.memory.foes.get(this.actor);
      if (f && !f.visible) f.cleared = true;
      // 同一處附近的消失點也算查過
      for (const o of e.memory.foes.values()) if (!o.visible && flat(o.pos, this.pos) < SEARCH.mergeRadius) o.cleared = true;
      this.leave(e);
      e.thinkSoon();
    }
  }

  /** 搜索的人死了：看得到彼此的還有兩人才再派，否則盯守 */
  lost(dead) {
    const searching = this.role(dead) !== 'guard';
    if (dead.spot) { this.spots?.push(dead.spot); this.checking--; dead.spot = null; }
    this.leave(dead);
    if (searching && !this.searchers.length) this.plan();
  }
}

const knowsVisible = (e) => [...e.memory.foes.values()].some((f) => f.visible || (!f.cleared && e.raid.elapsed - f.infoAt < SEARCH.assignDelay));

/** 目標被遮住而且沒有隊友看得到時分工。最先發現的人是召集人，只分配聯絡得到的同伴 */
export function organize(e) {
  const f = e.foe, { task } = e;
  if (!f || f.visible || f.cleared) { task?.leave(e); return; }
  if (task?.actor === f.actor && task.pos.distanceTo(f.pos) < SEARCH.moved) return;
  task?.leave(e);
  if (e.raid.elapsed - f.infoAt < SEARCH.assignDelay || f.blind || e.outnumbered || knowsVisible(e)) return;
  const free = e.allies.filter((a) => a.memory && a.alive && !a.outnumbered && a.hostileTo(f.actor) && !knowsVisible(a));
  const running = free.map((a) => a.task).find((t) => t?.actor === f.actor && t.pos.distanceTo(f.pos) < SEARCH.moved);
  if (running) { running.join(e); return; }
  // 只能轉告自己親眼看見的；其他人要本來就知道這個目標
  const team = [e, ...free.filter((a) => f.own || a.memory.foes.has(f.actor))];
  if (team.length > 1) convene(e, team);
}

function convene(e, team) {
  const points = [];
  const known = [...e.memory.foes.values()].filter((f) => !f.visible && !f.cleared)
    .sort((a, b) => (b.hitUsAt - a.hitUsAt) || (b.infoAt - a.infoAt));
  for (const f of known) if (points.every((p) => flat(p.pos, f.pos) >= SEARCH.mergeRadius)) points.push(f);
  const count = Math.max(1, Math.min(points.length, Math.floor(team.length / 2)));
  const tasks = points.slice(0, count).map((f) => ({ f, task: new SearchTask(e.raid, f.actor, f.pos), size: 0 }));
  // 刀先平均分到各組，槍再補滿，都以距離近的優先
  for (const group of [team.filter((a) => a.isMelee), team.filter((a) => !a.isMelee)]) {
    const left = [...group];
    while (left.length) {
      const t = tasks.reduce((a, b) => (b.size < a.size ? b : a));
      left.sort((a, b) => flat(a.pos, t.f.pos) - flat(b.pos, t.f.pos));
      const a = left.shift();
      if (!a.memory.foes.has(t.f.actor)) {
        a.memory.told(t.f);
        a.memory.foes.get(t.f.actor).infoAt = t.f.infoAt;
      }
      t.task.add(a);
      t.size++;
      a.thinkSoon();
    }
  }
  for (const t of tasks) t.task.plan();
}

/** 已經有隊友站在消失點上，後到的在旁邊停下就好 */
export function pointTaken(e, pos) {
  return flat(e.pos, pos) < SEARCH.standOff && !!e.task?.searchers.some((s) => s !== e && flat(s.pos, pos) < 1);
}

/** 要不要親自去查消失點 */
export function searches(e) { return e.task ? e.task.role(e) !== 'guard' : e.isMelee; }

/** 自己看得到有隊友正在 P 點附近搜，而且比自己更近 */
export function searcherNear(e, pos) {
  const own = flat(e.pos, pos);
  return !!e.task?.searchers.some((s) => s !== e && flat(s.pos, pos) < Math.min(own, SEARCH.escortDist) && e.linkedTo(s));
}

/** 隊友幾秒內會到 P 點 */
export function searcherSoon(e, pos, time) {
  return !!e.task?.searchers.some((s) => s !== e && flat(s.pos, pos) / s.t.run < time && e.linkedTo(s));
}

/** 同一個可疑來源只派最近的一把刀 */
export function someoneElseChecks(e, s) {
  const own = flat(e.pos, s.pos);
  return e.allies.some((a) => {
    const o = a.memory?.suspicion;
    return a.alive && a.isMelee && !a.f.flees && a.state === 'suspect' && o && flat(o.pos, s.pos) < SEARCH.sameSource &&
      (o.phase === 'look' || flat(a.pos, s.pos) < own);
  });
}

/** 隊友中有幾個人在處理這個敵人 */
export const handlers = (e, f) => e.allies.filter((a) => a.alive && a.foe?.actor === f.actor && !a.foe.cleared);

export { flat };
