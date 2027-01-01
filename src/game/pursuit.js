import { CHASE, PURSUIT } from '../data/enemyAI.js';
import { ENEMY_STAMINA } from '../data/enemyCombat.js';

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
 *  quitUntil  放棄追擊到什麼時候；dropped 是看不到人才收手的（dropChase）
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
  tickChase(e, dt, flat(e.pos, f.actor.pos));
}

/**
 * 沒還手的玩家離開視線時，已經離崗位太遠、正在往回退的人就收手回崗位（每次思考、選目標之前呼叫）。
 * 不收手的話，會走回去找、看到人又往回退，在視野邊緣或掩體旁來回不停。衝刺中的人照常去查消失點。
 */
export function dropChase(e) {
  const f = e.foe;
  if (!f || f.visible || !e.easy || e.station || e.charging || letsGo(e, f) || e.memory.provokedBy(f) || flat(e.pos, e.origin) < PURSUIT.stray) return;
  quit(e, flat(e.pos, f.pos));
  e.quitNear = PURSUIT.charge;
  e.dropped = true;
}

/** 放棄追擊期間不理這個對手：看不到的一律不找；收手回崗位的人，遠遠看到也不理，靠近或動手才算 */
export function letsGo(e, f) {
  return e.raid.elapsed < e.quitUntil && applies(e, f) && !e.memory.provokedBy(f) &&
    (!f.visible || (e.dropped && flat(e.pos, f.actor.pos) > e.quitNear));
}

/** 對手看得到、沒還手，離自己 d 公尺：決定要不要衝、追不上時放棄 */
function tickChase(e, dt, d, patience = PURSUIT.patience) {
  const now = e.raid.elapsed;
  if (now < e.quitUntil) {
    if (d > e.quitNear) return;
    e.quitUntil = 0;
    e.charging = true;
  } else if (!e.charging) e.charging = d <= PURSUIT.charge;
  if (!e.charging || d <= strikeRange(e)) { e.chaseT = 0; return; }
  if ((e.chaseT += dt) >= patience) quit(e, d);
}

function quit(e, d) {
  const now = e.raid.elapsed;
  e.charging = e.dropped = false;
  e.chaseT = 0;
  e.quitAt = now;
  e.quitUntil = now + PURSUIT.rest;
  e.quitNear = Math.min(CHASE.closeRange, d - 1); // 放棄時本來就很近的話，要再靠近才算挑釁
  e.stopMoving();
}

/**
 * 傭兵的近戰用同一套規則（Mercenary.update 每格呼叫）。傭兵到處走、沒有崗位，origin 是開戰時的位置，追擊上限也從這裡量；
 * 有沒有還手看整隊：打過任何一個隊員都算。沒有體力的設定，只在這種追擊裡會力竭。
 */
export function updateMercenaryPursuit(e, dt) {
  const { raid } = e, now = raid.elapsed, { run, rest, restart } = ENEMY_STAMINA, keen = e.drill?.chase ?? 1; // 獵手追得比較久
  if (e.easy && e.running) {
    e.stamina = Math.max(0, e.stamina - dt / (run * keen));
    if (!e.stamina) e.winded = true;
  } else {
    e.stamina = Math.min(1, e.stamina + dt / rest);
    if (e.stamina >= restart) e.winded = false;
  }
  if (e.resting) e.origin.copy(e.pos);
  if (e.resting || e.target !== raid.player) { e.easy = e.charging = false; e.chaseT = 0; return; }
  e.easy = e.isMelee && !raid.arena && now - (e.squad.struckAt.get(raid.player) ?? -Infinity) >= CHASE.recentHit;
  if (!e.easy) { e.charging = true; e.chaseT = e.quitUntil = 0; return; }
  if (!e.sees || e.state !== 'combat') return;
  const d = flat(e.pos, raid.player.pos);
  tickChase(e, dt, d, PURSUIT.patience * keen);
  if (e.charging && d > CHASE.closeRange && flat(e.pos, e.origin) > CHASE.leash[2] * keen) quit(e, d);
}

/** 玩家沒還手時的移動速度：衝刺與力竭；看丟了就用走的過去查 */
export const easySpeed = (e) => (e.winded || !e.sees ? PURSUIT.walk : PURSUIT.run);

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
