export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 兩個角度間的最短差值（-PI ~ PI） */
export const angleDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

/** 以固定角速度轉向目標角度 */
export function turnToward(cur, target, maxStep) {
  const d = angleDiff(cur, target);
  if (Math.abs(d) <= maxStep) return target;
  return cur + Math.sign(d) * maxStep;
}

export const fmt = (n) => Math.round(n).toLocaleString('en-US');

export const deepClone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));

/**
 * 模型的顯示高度：往上走（階梯、斜坡）直接貼地，翻上一層時很快地爬上去，往下（跳下一層）帶重力落下。
 * 實際判定都用 ent.pos.y，這裡只影響畫面。
 */
const GRAVITY = 28;
const CLIMB_SPEED = 6; // 翻上去的速度（公尺／秒）
export function drawHeight(ent, dt) {
  const g = ent.pos.y;
  if (ent.drawY != null && dt && g > ent.drawY + 0.25) { ent.fallV = 0; ent.drawY = Math.min(g, ent.drawY + CLIMB_SPEED * dt); return ent.drawY; }
  if (ent.drawY == null || g >= ent.drawY || !dt) { ent.drawY = g; ent.fallV = 0; return g; }
  ent.fallV = (ent.fallV || 0) + GRAVITY * dt;
  ent.drawY = Math.max(g, ent.drawY - ent.fallV * dt);
  if (ent.drawY === g) ent.fallV = 0;
  return ent.drawY;
}

/**
 * 擊退：給 ent 一個初速，指數衰減，總位移約等於 dist。
 * ent 需要 kbX / kbZ 欄位；每幀呼叫 stepKnock 推進。
 */
const KB_DECAY = 16;
export function addKnock(ent, dx, dz, dist) {
  const len = Math.hypot(dx, dz) || 1;
  ent.kbX = (ent.kbX || 0) + (dx / len) * dist * KB_DECAY;
  ent.kbZ = (ent.kbZ || 0) + (dz / len) * dist * KB_DECAY;
}
/** 被打退時這一幀幾乎沒有前進，也就是正面撞上東西時回傳 true */
export function stepKnock(ent, world, dt) {
  if (!ent.kbX && !ent.kbZ) return false;
  const { x, z } = ent.pos, { kbX, kbZ } = ent;
  world.move(ent.pos, kbX * dt, kbZ * dt, ent.radius);
  const stopped = (ent.pos.x - x) * kbX + (ent.pos.z - z) * kbZ < (kbX * kbX + kbZ * kbZ) * dt * 0.4;
  const f = Math.exp(-KB_DECAY * dt);
  ent.kbX *= f; ent.kbZ *= f;
  if (Math.hypot(ent.kbX, ent.kbZ) < 0.05) ent.kbX = ent.kbZ = 0;
  return stopped;
}

/**
 * 把 table 裡符合 test 的項目藏起來：table[id] 照常拿得到，但 Object.keys／entries／values 與展開都列不出來。
 * 開發者物品用這個，任何「從全部裡面抽一個」的程式就不可能抽到。回傳藏起來的 id
 */
export function hideEntries(table, test) {
  const ids = Object.keys(table).filter((id) => test(table[id]));
  for (const id of ids) Object.defineProperty(table, id, { enumerable: false });
  return ids;
}
