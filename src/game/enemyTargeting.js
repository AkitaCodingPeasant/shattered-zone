import { CHASE } from '../data/enemyAI.js';
import { handlers } from './enemySquad.js';
import { sameCombatSide } from './factions.js';
import { letsGo } from './pursuit.js';

const recent = (e, at) => e.raid.elapsed - at < CHASE.recentHit;

/** 這個敵人現在在忙什麼：0 正在打我方、1 沒在打人、2 已消失、3 正在跟別的陣營打 */
function engagement(e, f) {
  if (!f.visible) return 2;
  if (recent(e, f.hitUsAt)) return 0;
  const { actor } = f;
  if (!actor.sees || !actor.target?.alive) return 1;
  return sameCombatSide(e, actor.target) ? 0 : 3;
}

/** 刀槍各自的偏好，越小越優先 */
function preference(e, f) {
  const d = f.pos.distanceTo(e.pos);
  let score = d * (e.rushes ? 1 : 0.25);
  if (!e.rushes && f.visible) {
    if (d > e.weapon.def.range) score += 15;
    if (e.raid.world.coverBetween(e.pos.x, e.pos.z, f.pos.x, f.pos.z)) score += 12;
  }
  if (recent(e, f.hitMeAt)) score -= 6;
  if (f === e.foe) score -= 8;
  return score;
}

function allowed(e, f) {
  if (f.cleared || letsGo(e, f)) return false;
  if (!e.leashed) return true;
  // 追過頭了：不再追出去，只還擊眼前的敵人
  const d = f.pos.distanceTo(e.pos);
  return f.visible && d <= (e.rushes ? CHASE.closeRange : e.weapon.def.range);
}

/**
 * 還缺不缺人處理。隊友跟我打同一個敵人時，沒被那個敵人打、又離空缺較近的人去補。
 */
function needsMe(e, f, others) {
  if (others.length) return false;
  if (f === e.foe || !e.foe) return true;
  return !handlers(e, e.foe).some((a) => !recent(a, a.foe.hitMeAt) && a.pos.distanceTo(f.pos) < e.pos.distanceTo(f.pos));
}

/** 由前往後比，第一個不同的決定先後：正在打我、還沒人處理、對方在忙什麼、處理的人少、刀槍偏好 */
function rank(e, f) {
  const others = handlers(e, f);
  return [f.visible && recent(e, f.hitMeAt) ? 0 : 1, needsMe(e, f, others) ? 0 : 1, engagement(e, f), others.length, preference(e, f)];
}

function before(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** 從記憶中選出要處理的敵人，沒有就回傳 null */
export function chooseFoe(e) {
  const now = e.raid.elapsed;
  const current = e.foe && e.memory.foes.get(e.foe.actor) === e.foe && allowed(e, e.foe) ? e.foe : null;
  let options = [...e.memory.foes.values()].filter((f) => allowed(e, f));
  if (options.some((f) => f.visible)) {
    // 還有人看得見時，每個消失點最多一人處理
    options = options.filter((f) => f === current || !f.lost || !handlers(e, f).length);
  } else if (e.task) {
    const f = options.find((o) => o.actor === e.task.actor);
    if (f) return f;
  }
  // 目標只是被遮住、或剛換目標：只有正在打我而且看得到的人能搶走
  if (current && !current.lost && (!current.visible || now - e.foeSince < CHASE.switchLock)) {
    options = options.filter((f) => f === current || (f.visible && recent(e, f.hitMeAt)));
  }
  let best = null, bestRank = null;
  for (const f of options) {
    const r = rank(e, f);
    if (!best || before(r, bestRank)) { best = f; bestRank = r; }
  }
  return best;
}
