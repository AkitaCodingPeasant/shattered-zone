import * as THREE from 'three';
import { CHASE, GUNNER, HOLD, OUTNUMBERED, PURSUIT, SEARCH, SPACING } from '../data/enemyAI.js';
import { GARRISON_POST } from '../data/raidEvents.js';
import { flat, pointTaken, searcherNear, searches, someoneElseChecks } from './enemySquad.js';
import { doIdle } from './enemyGroup.js';
import { holdPost } from './coverGunner.js';
import { stalk, strikeRange } from './pursuit.js';
import { keepStation, mayAdvance, stationStruck } from './station.js';
import { advanceBehindShield } from './shelter.js';
import { WARY_RANGE, WARY_WARN } from './factions.js';
import { angleDiff, rand, randInt } from '../core/util.js';

/**
 * 一般敵人的狀態機。
 *  RULES   由上往下，第一個成立的就是現在該在的狀態。條件只看記憶與選好的目標（e.foe），不在別處改狀態
 *  STATES  每個狀態的 enter／update／exit，只負責「怎麼做」，不判斷要打誰
 */
const RULES = [
  ['flee', (e) => e.f.flees && e.memory.threat && !e.foe?.visible],
  ['combat', (e) => e.foe?.visible],
  ['track', (e) => e.foe && !e.foe.lost],
  ['search', (e) => e.foe && searches(e)],
  ['guard', (e) => e.foe],
  ['suspect', (e) => e.memory.suspicion || e.memory.watch],
  ['return', (e) => e.state !== 'idle' && !e.atHome],
  ['idle', () => true],
];

export const nextState = (e) => RULES.find(([, when]) => when(e))[0];

const LOOK_TIME = [5, 8];     // 查看可疑來源、躲掩體的時間（秒）
const SPOT_LOOK = 1.2;        // 搜索時每個躲藏點停留多久（秒）
const GUARD_LINGER = 3;       // 看不到隊友搜索後再盯多久（秒）
const COVER_LIMIT = 600;      // 找掩體時單次尋路的格數上限
const FLEE_STEPS = [14, 8, 5];  // 逃跑落腳點的距離（公尺）
const FLEE_TRIES = 24;        // 一次最多替幾個落腳點算路
const FLEE_GAP = 3.5;         // 沒有更好的路時，最近可以離威脅多近地跑過去（公尺）
const FLEE_RETRY = 0.5;       // 找不到路時隔多久再找（秒）
const TRAPPED = 6;            // 無路可逃、威脅又在這個距離內就反擊（公尺）
const CORNERED = 2.5;         // 威脅追到這麼近就反擊（公尺）

const _spot = new THREE.Vector3();

const sees = (e, pos) => e.raid.world.hasSightLOS(e.pos.x, e.pos.z, pos.x, pos.z, e.pos.y, pos.y);

/** 站住、舉起武器看向 pos */
function watchPoint(e, dt, pos) {
  e.path = [];
  e.watching = true;
  e.face(e.yawTo(pos), dt, 5);
}

/** 隊友要去或站著的位置就算有人占了 */
const spotTaken = (e, p) => [...e.neighbors, ...e.allies].some((a) => a.alive && flat(a.holdSpot ?? a.path.at(-1) ?? a.pos, p) < SPACING.spot);

/** 退守時刀要靠過去的槍：最近的一個，而且不必往敵人的方向跑 */
function gunToJoin(e, from) {
  if (!(e.outnumbered || e.recovering) || !e.rushes) return null;
  const own = flat(e.pos, from);
  const guns = e.allies.filter((a) => a.alive && a.memory && !a.rushes && !a.f.flees && flat(a.pos, from) >= own * 0.8);
  return guns.length ? guns.reduce((a, b) => (flat(a.pos, e.pos) <= flat(b.pos, e.pos) ? a : b)) : null;
}

/** 躲到從 from 打不到、沒有隊友的地方（牆後或矮掩體後），到了之後看向 from。每 retryDelay 秒重找一次 */
function takeCover(e, dt, from) {
  if (e.raid.elapsed >= e.coverAt) {
    e.coverAt = e.raid.elapsed + CHASE.retryDelay;
    e.stopMoving();
    const find = (range, center) => e.raid.world.findCoverPath(e.pos, from, e.radius, range,
      { limit: COVER_LIMIT, taken: (p) => spotTaken(e, p), center });
    const gun = gunToJoin(e, from);
    e.path = (gun && find(OUTNUMBERED.rally, gun.pos)) ?? find(e.station ? GARRISON_POST.cover : e.view) ?? [];
  }
  if (e.path.length) e.followPath(dt, e.t.run, e.path.length === 1 ? 0.05 : undefined);
  else watchPoint(e, dt, from);
}

/**
 * 守點的人看不到對手：不出去找。被打過就躲進掩體盯著那邊，沒被打就退回範圍內看著，太久沒動靜才回崗位。
 * 對手動過手、隊友還看得到他時例外，照常過去支援。回傳 true = 這格處理完了
 */
export function holdStation(e, dt) {
  const f = e.foe;
  if (!e.station || !f || f.visible || !['track', 'search', 'guard'].includes(e.state)) return false;
  const age = e.raid.elapsed - f.infoAt;
  if (age < 0.6 && !f.blind && stationStruck(e, f.actor)) return false;
  if (age > GARRISON_POST.wait) { f.cleared = true; e.thinkSoon(); }
  else if (e.memory.tier(f) === 3) takeCover(e, dt, f.pos);
  else if (!keepStation(e, dt, f.pos)) watchPoint(e, dt, f.pos);
  return true;
}

/** 在 center 附近隨意查看 */
function lookAround(e, dt, center) {
  if (e.path.length) { e.followPath(dt, e.t.speed * 0.8); return; }
  e.yaw += dt * 1.5;
  e.idleT -= dt;
  if (e.idleT > 0) return;
  e.idleT = rand(0.8, 1.6);
  const spot = e.raid.world.randomFloorNear(center, CHASE.searchRadius);
  if (spot) e.raid.paths.request(e, e.pos, spot, e.radius, (path) => { e.path = path ?? []; });
}

/** 消失點附近、從消失點看不到的位置優先 */
function hidingSpots(e, center) {
  const { world } = e.raid;
  const spots = [];
  for (let i = 0; i < 12; i++) {
    const p = world.randomFloorNear(center, CHASE.searchRadius);
    if (p && spots.every((s) => s.distanceTo(p) > 2)) spots.push(p);
  }
  const open = (p) => world.hasSightLOS(center.x, center.z, p.x, p.z, center.y, p.y) ? 1 : 0;
  return spots.sort((a, b) => open(a) - open(b)).slice(0, randInt(...CHASE.searchSpots));
}

/** 戒備：盯著對方、舉起武器，被靠近就後退；警告時間到了對方還不走就開打 */
function stare(e, dt) {
  const o = e.memory.watch;
  const d = Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z);
  e.warnT = d < WARY_RANGE ? e.warnT + dt : 0;
  if (e.warnT >= WARY_WARN) { e.warnT = 0; e.confront(o); return; }
  watchPoint(e, dt, o.pos);
  e.backing = d < WARY_RANGE + (e.backing ? HOLD.stare : 1.5);
  if (e.backing) stepBack(e, dt, o.pos, 0.5);
}

function stepBack(e, dt, from, rate) {
  const yaw = e.yawTo(from), step = e.t.speed * rate * e.moveMul * dt;
  e.raid.world.move(e.pos, -Math.sin(yaw) * step, -Math.cos(yaw) * step, e.radius);
}

const idle = {
  enter(e) { e.post = null; e.origin.copy(e.pos); e.leashed = false; e.idleT = rand(1, 3); },
  update: doIdle,
  exit(e) { e.field?.stop(); e.regrouping = false; e.activity = null; e.origin.copy(e.pos); },
};

const suspect = {
  update(e, dt) {
    const s = e.memory.suspicion;
    if (!s) { if (e.memory.watch) stare(e, dt); return; }
    const done = () => { e.memory.suspicion = null; e.thinkSoon(); };
    s.t += dt;
    if (s.phase === 'turn') {
      watchPoint(e, dt, s.pos);
      if (s.t < e.reaction || Math.abs(angleDiff(e.yaw, e.yawTo(s.pos))) > 0.05) return;
      s.t = 0;
      s.phase = 'go';
      s.wait = rand(...LOOK_TIME);
      // 槍和拾荒者躲著看，刀過去查；已經離開戰位置太遠的刀也躲著看
      s.hide = !!e.station || !e.rushes || e.f.flees || e.leashed || e.pos.distanceTo(e.origin) > CHASE.leash[1];
      e.coverAt = 0;
    }
    // 守點的人聽到聲音只轉向查看
    if (e.station && s.kind !== 'shot') {
      watchPoint(e, dt, s.pos);
      if (s.t >= s.wait) done();
      return;
    }
    if (s.hide) {
      takeCover(e, dt, s.pos);
      if (s.t >= s.wait) done();
      return;
    }
    if (s.phase === 'go' && someoneElseChecks(e, s)) {
      watchPoint(e, dt, s.pos);
      if (s.t >= s.wait) done();
      return;
    }
    if (s.phase === 'go') {
      const tooFar = e.pos.distanceTo(e.origin) > CHASE.leash[1];
      if (tooFar || s.t > CHASE.searchTravel || e.chase(dt, s.pos, e.t.speed * 1.1)) {
        e.stopMoving();
        s.phase = 'look';
        s.t = 0;
        s.center = e.pos.clone();
      }
      return;
    }
    lookAround(e, dt, s.center);
    if (s.t >= s.wait) done();
  },
  exit(e) { e.warnT = 0; e.backing = false; },
};

const combat = {
  enter(e, from) {
    e.push = null;
    if (from !== 'track') e.attackGap = rand(0.2, 0.6);
    const { foe } = e, now = e.raid.elapsed;
    // 平時發現敵人要反應；警戒中較快；追蹤中或剛被打中不用
    const alert = from === 'suspect' || from === 'search' || from === 'guard';
    e.alertT = from === 'track' || now - foe.hitMeAt < 1 ? 0
      : alert ? 0.25 * e.mode.pace : e.reaction * (0.5 + e.pos.distanceTo(foe.pos) / e.view);
    e.coverAt = 0;
    // 鎮壓部隊的槍手：槍裡有彈就馬上開火；看到人時還在裝填的照一般節奏
    e.quick = !!e.t.quickShot?.[e.weapon.kind] && !e.isMelee && e.weapon.ready();
    if (e.quick) e.alertT = e.attackGap = 0;
  },
  update(e, dt) {
    const p = e.target;
    if (e.alertT > 0) { e.alertT -= dt; watchPoint(e, dt, p.pos); return; }
    const d = e.pos.distanceTo(p.pos), close = d <= CHASE.closeRange;
    // 守點：對手在範圍外又沒動手，只在原地應戰，不追出去
    const stay = !!e.station && !mayAdvance(e, p);
    e.holding = false;
    if (stay) {
      const strike = e.rushes && d <= strikeRange(e);
      if (!strike && e.aimT == null && keepStation(e, dt, p.pos)) return;
      if (!strike && e.rushes) { watchPoint(e, dt, p.pos); return; }
      e.holding = true;
    }
    if (!stay && e.isMelee && advanceBehindShield(e, dt, p.pos)) return;
    if (e.rushes) {
      if (stalk(e, dt, p.pos)) return;
      if (!close && e.aimT == null && ((!e.easy && e.givesUpChase(d)) || e.outnumbered || e.raid.elapsed < e.unreachableUntil)) { takeCover(e, dt, p.pos); return; }
      if (e.isMelee) e.meleeCombat(dt, d, e.yawTo(p.pos));
      else e.rangedCombat(dt, d, e.yawTo(p.pos));
      // 走不到：先躲起來，過一陣子再試
      if (e.blocked && !close) { e.unreachableUntil = e.raid.elapsed + CHASE.retryDelay; e.coverAt = 0; }
      return;
    }
    if (e.posts && !close && holdPost(e, dt, p.pos)) return;
    e.holding = stay || ((e.outnumbered || e.leashed) && !close);
    // 退守：先進掩體，之後看得到才開火
    if (e.outnumbered && !close && e.aimT == null && (e.path.length || e.raid.elapsed >= e.coverAt)) {
      takeCover(e, dt, p.pos);
      if (e.path.length) return;
    }
    e.rangedCombat(dt, d, e.yawTo(p.pos));
  },
  exit(e) { e.aimT = null; e.holding = e.backing = false; e.quick = false; },
};

/** 去查消失點的速度：玩家沒還手就用走的 */
const lookSpeed = (e) => (e.easy ? PURSUIT.walk : e.rushes ? e.t.run : e.t.speed);

/** 前往消失點；包抄的人先走完指定的路線 */
function approach(e, dt, f, speed) {
  const duty = e.task?.members.get(e);
  if (duty?.route) {
    e.path = duty.route;
    if (e.followPath(dt, speed)) { duty.route = null; e.stopMoving(); }
    return false;
  }
  if (!e.isMelee) e.watching = true;
  return pointTaken(e, f.pos) || e.chase(dt, f.pos, speed);
}

/** 找一個離消失點 near～far 公尺、看得到它、沒有隊友的位置，走最少路 */
function angleSpot(e, center, [near, far]) {
  const { world } = e.raid;
  let best = null, bestScore = Infinity;
  for (const r of [far - 0.5, (near + far) / 2, near + 0.7, near * 0.7]) {
    for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12;
      const [cx, cz] = world.toCell(center.x + Math.sin(a) * r, center.z + Math.cos(a) * r);
      if (world.isSolid(cx, cz)) continue;
      const p = world.cellCenter(cx, cz);
      if (!world.hasSightLOS(p.x, p.z, center.x, center.z, p.y, center.y)) continue;
      const score = flat(p, e.pos) + (world.clearPath(e.pos, p, e.radius) ? 0 : 8) + (flat(p, center) < near ? 20 : 0) + (spotTaken(e, p) ? 12 : 0);
      if (score < bestScore) { best = p; bestScore = score; }
    }
  }
  return best;
}

/**
 * 交戰中正要換到射擊位置（e.push，由 rangedCombat 設定）時視線斷了：把這段路走完。
 * 立刻改成盯著消失點的話，會退回剛才看得到的地方、看到人又再出發，在牆角來回不停。
 * 回傳 true = 還在走
 */
function pressOn(e, dt, f) {
  const { push } = e;
  if (!push) return false;
  const done = e.station || e.leashed || e.raid.elapsed > push.until || flat(e.pos, f.pos) < push.stop;
  if (!done && !e.chase(dt, push.pos, e.t.speed)) { e.watching = true; return true; }
  e.push = null;
  e.stopMoving();
  return false;
}

/**
 * 盯著消失點：平時保持 guardBand，有隊友在搜時靠近到 escortBand，移動中也看著它。
 * 一開始就太近的，要先退到 guardBand 才會再跟著隊友靠近。
 * 回傳 true = 找不到任何看得到它的位置。
 */
function holdAngle(e, dt, f) {
  const d = flat(e.pos, f.pos), visible = sees(e, f.pos);
  if (d >= CHASE.guardBand[0]) e.holdFar = true;
  // 開始跟進後就跟到沒人在搜為止，不因隊友走遠走近而來回切換
  e.escorting = e.holdFar && (searcherNear(e, f.pos) || (e.escorting && !!e.task?.searchers.some((s) => s !== e)));
  const band = e.escorting ? CHASE.escortBand : CHASE.guardBand;
  if (e.holdSpot && (e.holdBand !== band || flat(e.holdGoal, f.pos) > 1)) { e.holdSpot = null; e.stopMoving(); }
  if (!e.holdSpot) {
    if (visible && d <= band[1] && d >= band[0]) { watchPoint(e, dt, f.pos); return false; }
    e.holdSpot = angleSpot(e, f.pos, band);
    e.holdBand = band;
    e.holdGoal = f.pos.clone();
    if (!e.holdSpot) { watchPoint(e, dt, f.pos); return true; }
  }
  const yaw = e.yaw;
  const arrived = e.chase(dt, e.holdSpot, e.t.speed);
  if (visible) { e.yaw = yaw; e.face(e.yawTo(f.pos), dt, 5); }
  e.watching = true;
  if (arrived) {
    // 退到最遠也只能到這裡的，就算退好了
    e.holdFar = true;
    if (!visible || d > band[1] + 1) e.holdSpot = null;
  }
  return false;
}

const track = {
  enter(e) { e.coverAt = 0; e.holdSpot = null; e.holdFar = false; e.escorting = false; },
  update(e, dt) {
    const f = e.foe;
    const lose = () => { f.lost = true; e.thinkSoon(); };
    // 已經放棄追擊，對方又離開視線：不去找
    if (e.easy && e.raid.elapsed < e.quitUntil) { f.cleared = true; e.thinkSoon(); return; }
    // 據點槍手：視線斷了先守在掩體，不急著追
    if (e.posts && !f.blind && e.raid.elapsed - f.infoAt < GUNNER.memory && holdPost(e, dt, f.pos)) return;
    // 盾兵還在推進：繼續跟在他後面
    if (e.isMelee && e.group.vanguard?.state === 'combat' && advanceBehindShield(e, dt, f.pos)) return;
    // 盾兵倒了：直接衝過去，不包圍也不守著
    if (e.isMelee && e.group.shieldDown) { if (approach(e, dt, f, e.t.run)) lose(); return; }
    if (e.outnumbered || e.recovering || e.raid.elapsed < e.unreachableUntil) { takeCover(e, dt, f.pos); return; }
    if (searches(e)) {
      if (approach(e, dt, f, lookSpeed(e))) lose();
      return;
    }
    // 不知道是誰打的：先躲好
    if (f.blind) { takeCover(e, dt, f.pos); return; }
    if (pressOn(e, dt, f)) return;
    if (holdAngle(e, dt, f)) lose();
    else if (sees(e, f.pos) && (f.watchT += dt) >= CHASE.gunWatch) lose();
  },
};

const search = {
  enter(e) { e.searchPhase = 'go'; e.searchT = CHASE.searchTravel; e.searchFoe = e.foe; e.spot = null; },
  update(e, dt) {
    const f = e.foe;
    // 換了消失點就重新開始
    if (e.searchFoe !== f) search.enter(e);
    const { task } = e;
    const done = () => { f.cleared = true; task?.report(e); e.thinkSoon(); };
    if (!e.isMelee) e.watching = true;
    if ((e.searchT -= dt) <= 0) { done(); return; }
    if (e.searchPhase === 'go') {
      if (!approach(e, dt, f, lookSpeed(e))) return;
      e.searchPhase = 'look';
      e.searchT = e.easy ? PURSUIT.searchTime : CHASE.searchTime;
      // 一起搜的人分著查
      e.spots = task ? (task.spots ??= hidingSpots(e, f.pos)) : hidingSpots(e, f.pos);
      e.idleT = SPOT_LOOK;
      return;
    }
    if (e.idleT > 0) { e.idleT -= dt; e.yaw += dt * 2.5; return; }
    if (!e.spot) {
      if (!e.spots.length) {
        // 隊友還在查最後一處就等他
        if (task?.checking) watchPoint(e, dt, f.pos);
        else done();
        return;
      }
      e.spot = e.spots.shift();
      if (task) task.checking++;
    }
    if (e.chase(dt, e.spot, e.t.speed)) {
      e.spot = null;
      if (task) task.checking--;
      e.stopMoving();
      e.idleT = SPOT_LOOK;
    }
  },
  exit(e) {
    if (e.spot && e.task) e.task.checking--;
    e.spot = null;
  },
};

const guard = {
  enter(e) {
    e.searchFoe = e.foe;
    e.searchT = e.task ? e.task.eta + SEARCH.extraGuard : CHASE.guardTime;
    e.holdSpot = null;
  },
  update(e, dt) {
    const f = e.foe;
    if (e.searchFoe !== f) guard.enter(e);
    if ((e.searchT -= dt) <= 0) { f.cleared = true; e.thinkSoon(); return; }
    if (f.blind || e.outnumbered) { watchPoint(e, dt, f.pos); return; }
    // 看得到隊友在搜就繼續掩護
    if (searcherNear(e, f.pos)) e.searchT = Math.max(e.searchT, GUARD_LINGER);
    if (holdAngle(e, dt, f)) { f.cleared = true; e.thinkSoon(); }
  },
};

const goHome = {
  update(e, dt) {
    // 走不回集合點就留在這裡單獨行動
    if (e.chase(dt, e.home, e.t.speed) && e.blocked) e.group.split(e);
  },
};

/** 逃跑落腳點：優先選所有威脅都看不到的地方，其次離得遠 */
function fleeSpots(e, threats) {
  const { world } = e.raid;
  const list = [];
  for (const step of FLEE_STEPS) {
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8;
      const [cx, cz] = world.toCell(e.pos.x + Math.sin(a) * step, e.pos.z + Math.cos(a) * step);
      if (world.isSolid(cx, cz)) continue;
      const pos = world.cellCenter(cx, cz);
      let score = 0;
      for (const t of threats) {
        const d = t.distanceTo(pos);
        score += Math.min(d, 25) + (world.hasSightLOS(t.x, t.z, pos.x, pos.z, t.y, pos.y) ? 0 : 12);
        if (d < t.distanceTo(e.pos)) score -= 15;
      }
      list.push({ pos, score });
    }
  }
  return list.sort((a, b) => b.score - a.score).slice(0, FLEE_TRIES).map((s) => s.pos);
}

/** 路線途中離威脅最近多少公尺 */
function closestTo(e, path, threat) {
  let from = e.pos, gap = Infinity;
  for (const to of path) {
    const n = Math.max(1, Math.ceil(from.distanceTo(to)));
    for (let k = 1; k <= n; k++) gap = Math.min(gap, _spot.lerpVectors(from, to, k / n).distanceTo(threat));
    from = to;
  }
  return gap;
}

const flee = {
  enter(e) { e.spots = null; e.coverAt = 0; e.detour = null; },
  update(e, dt) {
    const { threat, foes } = e.memory;
    if (!threat) return;
    if (threat.visible && e.pos.distanceTo(threat.pos) < CORNERED) { e.cornered(threat.actor); return; }
    if (e.path.length) { e.followPath(dt, e.t.run); return; }
    if (e.raid.paths.pending(e)) return;
    if (e.raid.elapsed < e.coverAt) { watchPoint(e, dt, threat.pos); return; }
    // 已經躲到威脅看不到的地方就停下來等
    if (!threat.visible && !sees(e, threat.pos)) { watchPoint(e, dt, threat.pos); return; }
    if (!e.spots) e.spots = fleeSpots(e, [threat.pos, ...[...foes.values()].filter((f) => !f.cleared).map((f) => f.pos)]);
    const spot = e.spots.shift();
    if (!spot) {
      e.spots = null;
      // 沒有夠安全的路：走離威脅最遠的那條，總比站著好
      if (e.detour) { e.path = e.detour.path; e.detour = null; return; }
      e.coverAt = e.raid.elapsed + FLEE_RETRY;
      // 無路可逃而且對方已經很近：反擊
      if (threat.visible && e.pos.distanceTo(threat.pos) < TRAPPED) e.cornered(threat.actor);
      return;
    }
    e.raid.paths.request(e, e.pos, spot, e.radius, (path, reached) => {
      if (!reached || !path?.length) return;
      const gap = closestTo(e, path, threat.pos);
      if (gap < Math.min(threat.pos.distanceTo(e.pos) * 0.7, 6)) {
        if (gap >= FLEE_GAP && gap > (e.detour?.gap ?? 0)) e.detour = { path, gap };
        return;
      }
      e.path = path;
      e.spots = e.detour = null;
    });
  },
  // 安全了：把集合點改到這裡，全隊過來會合，不走回危險的地方
  exit(e) { e.home.copy(e.pos); },
};

export const STATES = { idle, suspect, combat, track, search, guard, return: goHome, flee };
