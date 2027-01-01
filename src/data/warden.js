/**
 * 狂怒費里的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 *
 * WARDEN_PROFILE：Enemy 的兵種設定。run 比玩家的奔跑（config.js 的 PLAYER.sprint）快。
 *   guard 天生護甲：ranged 抗射、melee 抗近戰（等級）、magic 抗魔（比例）。規則和盔甲相同，但不分頭部、不會壞、不掉落。
 * WARDEN_CHARGE：開火前的蓄力。time 時間、range 多近才停下來蓄力、turn 蓄力時的轉速。
 *   開始後就不會取消，目標躲起來也會蓄滿，再朝最後看到的位置壓制。
 * WARDEN_FIRE：rate 每秒發數。turn [剛開火, 最快] 轉速，目標持續暴露 ramp 秒後達到最快，躲起來就重新計算。
 *   suppress 目標躲起來後繼續射擊多久（隨機範圍），move 邊射邊走位的速度，strafe 每隔幾秒換一次左右方向，
 *   keep 比這更遠時會斜著靠近，否則只橫移（壓制時改往目標消失的地方推進），spread 散佈。
 * WARDEN_SUPPRESS：壓制時從目標消失的位置往兩側找射得過去的開口。angle 最多偏多少，beyond 希望射過消失位置多遠，
 *   clearance 彈道兩側要留的空隙，shift 每橫移 1 公尺扣的分數（越大越貼近消失的位置）。
 * WARDEN_SHOT：能量砲。damage 是魔法傷害（只看抗魔），speed 彈速，range 射程，maxLead 預判時採用的目標速度上限。
 */
export const WARDEN_PROFILE = {
  hp: 300, speed: 3.6, run: 8.4, view: 32, fov: Math.PI * 0.85, reaction: 0.25, poise: 0.2,
  guard: { ranged: 5, melee: 4, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const WARDEN_CHARGE = { time: 0.9, range: 25, turn: 6 };

export const WARDEN_FIRE = {
  rate: 12, turn: [Math.PI * 5 / 12, Math.PI], ramp: 3,
  suppress: [0.5, 2], move: 2.4, strafe: [0.8, 1.6], keep: 6, spread: 0.01,
};

export const WARDEN_SUPPRESS = { angle: 0.35, beyond: 2, clearance: 0.25, shift: 2 };

export const WARDEN_SHOT = { damage: 15, speed: 60, range: 45, maxLead: 9 };
