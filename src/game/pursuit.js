import { CHASE, PURSUIT } from '../data/enemyAI.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

/** 邊退邊走回 home，武器一直對著 look，不把背露給對手 */
export function fallBack(e, dt, home, look) {
  const { yaw } = e;
  e.watching = true;
  e.chase(dt, home, e.t.speed);
  e.yaw = yaw;
  e.face(e.yawTo(look), dt, 5);
}

/** 近戰或霰彈槍從多近開始出手（公尺） */
export const strikeRange = (e) => (e.isMelee ? e.weapon.def.combo[0].range + 0.3 : e.fireBand().far);

/**
 * 一般近戰（含霰彈槍）只對「沒還手的玩家」手下留情，讓玩家容易避戰。
 * 陣營互打、競技場、Boss 的手下、鎮壓部隊都照原本的強度。
 */
const applies = (e, f) => f.actor === e.raid.player && e.rushes && e.t.standard && !e.t.meleeTraits && !e.raid.arena && e.group.style !== 'escort';

/**
 * 每格更新追擊意願：
 *  easy       對手是沒還手的玩家：跑得比較慢，追不上會放棄。一被打就取消
 *  charging   已經衝出去了；false = 還在遠處用走的逼近
 *  quitUntil  放棄追擊到什麼時候
 */
export function updatePursuit(e, dt) {
  const f = e.foe, now = e.raid.elapsed;
  if (!f) {
    e.easy = e.charging = false;
    e.chaseT = 0;
    // 追過頭或放棄後往回走：看不到就算了，不要回到崗位又想起來再追出去
    if (e.leashed || now < e.quitUntil) for (const o of e.memory.foes.values()) if (!o.visible && applies(e, o) && !e.memory.provokedBy(o)) o.cleared = true;
    return;
  }
  e.easy = applies(e, f) && !e.memory.provokedBy(f);
  if (!e.easy) { e.charging = true; e.chaseT = e.quitUntil = 0; return; }
  e.recovering = false;
  if (!f.visible || (e.state === 'combat' && e.alertT > 0)) return;
  const d = flat(e.pos, f.actor.pos);
  if (now < e.quitUntil) {
    if (d > e.quitNear) return;
    e.quitUntil = 0;
    e.charging = true;
  } else if (!e.charging) e.charging = d <= PURSUIT.charge;
  if (!e.charging || d <= strikeRange(e)) { e.chaseT = 0; return; }
  if ((e.chaseT += dt) < PURSUIT.patience) return;
  e.charging = false;
  e.chaseT = 0;
  e.quitAt = now;
  e.quitUntil = now + PURSUIT.rest;
  e.quitNear = Math.min(CHASE.closeRange, d - 1); // 放棄時本來就很近的話，要再靠近才算挑釁
  e.stopMoving();
}

/** 看得到沒還手的玩家、又沒在衝：放棄後盯一下再退回崗位；還沒衝的用走的逼近，離崗位太遠就停。回傳 true = 這格處理完了 */
export function stalk(e, dt, foe) {
  if (!e.easy || e.charging) return false;
  const now = e.raid.elapsed, off = flat(e.pos, e.origin), quit = now < e.quitUntil;
  e.backing = quit ? now - e.quitAt > PURSUIT.stare && off > 1.5 : off > PURSUIT.stray + (e.backing ? 0 : 2);
  if (e.backing) { fallBack(e, dt, e.origin, foe); return true; }
  if (quit || off >= PURSUIT.stray) { e.path = []; e.watching = true; }
  else e.chase(dt, foe, PURSUIT.walk);
  e.face(e.yawTo(foe), dt, 5);
  return true;
}
