import * as THREE from 'three';
import { GUNNER } from '../data/enemyAI.js';
import { rand } from '../core/util.js';

/**
 * 據點槍手（劇情地圖的 posts）：以指定的幾處射不穿的掩體為據點，躲在後面裝填，探頭瞄準、開火再縮回去，
 * 每打幾發或射線被擋住就換到另一處。對手逼近或附近沒有可用的掩體時，回到一般的遠程打法。
 * 掩體要用不擋視線的（貨堆、樹）。看不到對手一陣子（GUNNER.memory）後照一般規則去搜索。
 */
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** 掩體 c 對付 foe 時躲的位置與兩側探頭的位置；站不住或躲不住回傳 null */
function plan(e, c, foe) {
  const { world } = e.raid, d = flat(c, foe);
  if (d < GUNNER.leave) return null;
  const ux = (c.x - foe.x) / d, uz = (c.z - foe.z) / d;
  const at = (back, side) => {
    const p = new THREE.Vector3(c.x + ux * back - uz * side, e.pos.y, c.z + uz * back + ux * side);
    p.y = world.heightAt(p.x, p.z);
    return p;
  };
  const open = (p) => !world.isSolid(Math.floor(p.x), Math.floor(p.z));
  const hide = at(GUNNER.back, 0);
  if (!open(hide) || !world.shelteredFrom(foe, hide)) return null;
  const peeks = [1, -1].map((s) => at(GUNNER.back * 0.6, s * GUNNER.side))
    .filter((p) => open(p) && !world.shelteredFrom(foe, p) && world.clearPath(hide, p, e.radius));
  return { c, hide, peeks };
}

const takenBy = (e, c) => e.raid.enemies.some((o) => o !== e && o.alive && o.post && flat(o.post.c, c) < GUNNER.apart);

/** 挑最近、探頭打得到人的掩體；leaving 是剛離開的那一處 */
function choose(e, foe, leaving = null) {
  let best = null, bestScore = Infinity;
  for (const c of e.posts) {
    if (c === leaving || takenBy(e, c)) continue;
    const p = plan(e, c, foe);
    if (!p) continue;
    const score = flat(e.pos, p.hide) + Math.abs(flat(c, foe) - GUNNER.range) * 0.5 + (p.peeks.length ? 0 : 30);
    if (score < bestScore) { best = p; bestScore = score; }
  }
  return best && { ...best, phase: 'hide', t: rand(...GUNNER.hide), waited: 0, shots: Math.floor(rand(...GUNNER.shots)) };
}

/** 交戰中每幀呼叫；回傳 false = 這一刻不適合守掩體，改用一般打法 */
export function holdPost(e, dt, foe) {
  const { raid } = e, now = raid.elapsed;
  if (e.post && flat(e.post.c, foe) < GUNNER.leave) e.post = null;
  if (!e.post) {
    if (now < (e.postAt ?? 0)) return false;
    e.postAt = now + GUNNER.retry;
    e.post = choose(e, foe);
    if (!e.post) return false;
    e.post.t = 0; // 剛交火：一到位就探頭
    e.aimT = null;
    e.stopMoving();
  }
  e.holding = false;
  const { post } = e, move = () => { e.post = choose(e, foe, post.c) ?? choose(e, foe); e.aimT = null; e.stopMoving(); };

  if (post.phase === 'hide') {
    // 對手繞到側面：重新算躲的位置
    if (now >= (post.checkAt ?? 0)) {
      post.checkAt = now + GUNNER.retry;
      const p = plan(e, post.c, foe);
      if (!p) { move(); return true; }
      Object.assign(post, p);
    }
    const there = flat(e.pos, post.hide) < 0.5 || e.chase(dt, post.hide, e.t.run);
    if (!there) return true;
    e.face(e.yawTo(foe), dt, 6);
    post.t -= dt;
    if (post.t > 0 || !e.weapon.ready()) return true;
    if (!post.peeks.length || post.shots <= 0) { move(); return true; }
    post.phase = 'peek';
    post.peek = post.peeks[Math.floor(Math.random() * post.peeks.length)];
    post.waited = 0;
    e.stopMoving();
    return true;
  }

  // 探頭：走到側面站定瞄準，打完或被打中就縮回去
  const back = () => { post.phase = 'hide'; post.t = rand(...GUNNER.hide); e.aimT = null; e.stopMoving(); };
  if (e.aimT != null) {
    e.face(e.yawTo(foe), dt, GUNNER.track);
    e.aimT += dt;
    if (e.aimT >= e.aimDuration) { e.fire(); post.shots--; back(); }
    return true;
  }
  const d = flat(e.pos, post.peek);
  if (d > 0.15) {
    const step = Math.min(d, e.t.run * e.moveMul * dt);
    raid.world.move(e.pos, ((post.peek.x - e.pos.x) / d) * step, ((post.peek.z - e.pos.z) / d) * step, e.radius);
  }
  const yaw = e.yawTo(foe);
  e.face(yaw, dt, 8);
  post.waited += dt;
  if (d <= 0.4 && e.sees && !raid.world.shelteredFrom(foe, e.pos) && e.weapon.ready() && e.clearShot()) { e.aimT = 0; e.shotEvasionChecks = null; }
  else if (post.waited > GUNNER.patience) { post.shots = 0; back(); }
  return true;
}
