/**
 * 鑄砲匠巴爾薩的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 * 看得到人就開砲壓制，人躲起來就舉炸彈蓄力；舉著炸彈時被打中會炸在自己手上，暈眩。
 *
 * FOUNDER_PROFILE：Enemy 的兵種設定。guard 天生護甲，規則見 warden.js，暈眩時歸零。
 * FOUNDER_AI：gap 兩輪砲擊之間用走的（speed）多久，turn 平時轉速，keep 比這更遠時走近、比 close 近時後退、否則橫移，range 這個距離內才停下來開砲，
 *   lob 連續丟幾次炸彈都沒看到人就改成跑過去找，giveUp 跑過去後找不到人多久放棄。
 *   strafe 走動時每隔多久隨機換一次方向，veer 每次換方向時隨機偏多少角度。
 * FOUNDER_FIRE：壓制開砲。raise 架砲到第一發，every 每發間隔，shots 一輪幾發，end 最後一發後的收招，turn 瞄準轉速，walk 邊走邊開砲的速度，
 *   warn 開火前多久紅線變粗（只是提示，方向仍跟著人），blind 目標消失多久後停火。
 * FOUNDER_SHOT：砲彈。直接對準目標，只補飛行時間內的位移，maxLead 是補位移時採用的目標速度上限。轟得穿矮掩體與窗戶（smash），牆和樹擋得住。
 *   砲彈命中就爆炸，算鈍器（blunt）。splash 爆炸波及：radius 半徑，center、edge 中心與邊緣的傷害是砲彈傷害的幾倍。直接打中的人只吃砲彈傷害，不重複計算；牆擋得住。
 * FOUNDER_CHARGE：舉彈蓄力。hide 目標躲多久後開始，range 目標離多近才丟得到，arm 從這時起被打中會打斷，time 從開始到丟出，
 *   flight 飛行時間，arc 拋物線高度，end 丟出後的收招。
 * FOUNDER_BLAST：炸彈爆炸。範圍在開始蓄力時就定在目標腳下，不會再移動，牆擋不住。dmgCenter、dmgEdge 中心與邊緣的傷害，blunt 鈍器。
 * FOUNDER_STUN：炸彈在手上爆炸後的暈眩時間。
 */
export const FOUNDER_PROFILE = {
  hp: 300, speed: 3, run: 6, view: 40, fov: Math.PI * 0.85, reaction: 0.4, poise: 0.1,
  guard: { ranged: 5, melee: 5, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { player: true, mercenary: true },
};

export const FOUNDER_AI = { gap: [0.35, 0.6], turn: 6, keep: 12, close: 7, range: 38, giveUp: 8, lob: 2, strafe: [0.7, 1.4], veer: 0.4 };

export const FOUNDER_FIRE = { raise: 0.45, every: 0.6, shots: 4, end: 0.3, turn: 12, walk: 3, warn: 0.14, blind: 0.3 };

export const FOUNDER_SHOT = { damage: 60, pen: 4, speed: 120, range: 50, spread: 0.004, maxLead: 7.6, blunt: true, splash: { radius: 2, center: 0.6, edge: 0.3 } };

export const FOUNDER_CHARGE = { hide: 1, range: 28, arm: 0.3, time: 1.2, flight: 0.7, arc: 5, end: 1.05 };

export const FOUNDER_BLAST = { radius: 6, dmgCenter: 60, dmgEdge: 60, pen: 4, blunt: true, knock: 5, stagger: 0.4 };

export const FOUNDER_STUN = { time: 1.875 };
