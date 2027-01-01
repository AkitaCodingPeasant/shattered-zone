/**
 * 徵收官歐德的戰鬥數值。距離為公尺，時間為秒（從起手算起），角度為弧度。
 *
 * COLLECTOR_PROFILE：Enemy 的兵種設定。run 是衝鋒與追擊速度，比玩家的奔跑（config.js 的 PLAYER.sprint）快。
 *   guard 天生護甲，規則見 warden.js。autoReload 關掉，裝填由 COLLECTOR_RELOAD 決定。
 * COLLECTOR_SHIELD：arc 大盾擋住正面多寬的遠程與近戰。符文與刻印的魔法傷害不受影響。
 * COLLECTOR_AI：turn 舉盾時的轉速、gap 收招後多久再出招、stop 走到離目標多近就停、
 *   hide 看不到目標多久後改用跑的、giveUp 追不到多久後放棄。
 * COLLECTOR_BOLT：弩箭。mag 弩匣容量，spread 散佈。
 * COLLECTOR_VOLLEY：架盾連射。plant 盾牌插地、不再轉身的時間，shots 每支箭的射出時間，lock 射出前多久鎖定方向，
 *   arc 往正面左右各能偏多少，near～far 使用距離。
 * COLLECTOR_CHARGE：舉盾衝鋒。near 至少多遠才衝、far 比這更遠就優先衝，windup 起跑前的停頓，turn 衝刺中的轉速，
 *   pass 目標偏離正面多少算衝過頭，skid 煞車時間，maxTime 最多衝多久。目標治療時不受 cooldown 限制。
 * COLLECTOR_BASH：盾擊。start 多近出招、front 目標要在正面多少角度內，lock 鎖定方向的時間，從 hit 起花 active 秒往前衝 lunge 公尺，
 *   盾牌碰到（身前 reach 公尺內）才算打中；地上的預警是整條路線，長 range（= lunge + reach）寬 width。衝刺比玩家奔跑快，後退躲不掉。shot 補射的時間、shotLock 補射前多久鎖定，turn 補射前的轉速，
 *   end 打中時的收招時間；沒打中改成 missEnd，miss 起盾牌甩開、正面擋不住。
 * COLLECTOR_SPIN：迴身掃盾。目標在側後方（偏離正面超過 side）、near 公尺內累計 after 秒後使出，掃一整圈。open 起盾牌收不回來。
 * COLLECTOR_RELOAD：time 裝填時間、turn 裝填時的轉速，盾牌仍舉著。
 */
const deg = Math.PI / 180;

export const COLLECTOR_PROFILE = {
  hp: 300, speed: 3.2, run: 8, view: 32, fov: Math.PI * 0.85, reaction: 0.25, poise: 0.15,
  guard: { ranged: 2, melee: 2, magic: 0 },
  weapon: 'collector_xbow', autoReload: false, armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const COLLECTOR_SHIELD = { arc: 150 * deg };

export const COLLECTOR_AI = { turn: 120 * deg, gap: [0.35, 0.75], stop: 2.2, hide: 0.5, giveUp: 8 };

export const COLLECTOR_BOLT = { mag: 6, damage: 25, pen: 3, speed: 75, range: 45, spread: 0.008 };

export const COLLECTOR_VOLLEY = {
  plant: 0.2, shots: [0.5, 0.85, 1.2], lock: 0.1, arc: 45 * deg, near: 3.4, far: 28, end: 1.6,
};

export const COLLECTOR_CHARGE = {
  near: 5, far: 12, windup: 0.35, turn: 50 * deg, pass: 75 * deg, skid: 0.55, maxTime: 2.6, cooldown: 5,
};

const shieldHit = { bash: true, damage: 45, pen: 4, knock: 5 };
export const COLLECTOR_BASH = {
  ...shieldHit, start: 3.4, front: 35 * deg, range: 6.8, width: 1.8, ready: 0.2, lock: 0.25, hit: 0.4, active: 0.3, lunge: 5.2, reach: 1.6,
  shot: 1, shotLock: 0.1, turn: 200 * deg, end: 1.4, miss: 1.05, missEnd: 1.85, cooldown: 1.4,
};

export const COLLECTOR_SPIN = {
  ...shieldHit, range: 2.8, arc: Math.PI * 2, side: 75 * deg, near: 3, after: 0.7, ready: 0.3, hit: 0.45, active: 0.18,
  open: 0.65, end: 1.05, cooldown: 3,
};

export const COLLECTOR_RELOAD = { time: 1.5, turn: 60 * deg };
