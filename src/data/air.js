/**
 * 艾爾的戰鬥數值與招式時間。距離為公尺，時間為秒，角度為弧度。
 *
 * AIR_PROFILE：Enemy 的兵種設定。guard 天生護甲，喝藥水與力竭時歸零。
 * AIR_MANA：所有招式與閃避共用的魔力。max 上限，regen 每秒自然回復（喝藥水與力竭時不回），cost 各動作的花費，cancel 在收招途中閃避要多花多少（出手前取消改閃避不加價，但那一招的魔力白花），
 *   flasks 藥水瓶數，一瓶補滿；喝完之後改成力竭，只恢復 rest。
 * AIR_AI：gap 收招後多久再出招，turn 平時轉速，strafe 對峙時繞行的速度，keep 比這更近就邊繞邊退開，far 超過這個距離用跑的，giveUp 多久沒看到人就放棄。
 * AIR_DODGE：踏空閃避，沒有無敵，靠移動離開彈道。dist 距離，short 空間不夠時改用的距離，margin 離彈道多遠才算安全，
 *   lead 飛行物還有多久會到才閃，swing 近戰還有多久會打中才閃，near 比這更近的槍來不及閃，
 *   arc 看得到多寬範圍飛來的東西，lean 太遠時往前斜、太近時往後斜的角度，next 閃完多久可以接下一招。
 * AIR_PICK：出招的選擇。各招的 range 使用距離與 chance 機率，dashTo 前衝一次多遠，rush 比這更遠就先前衝。
 * AIR_MOTES：身上飄散的魔力光點。max 同時最多幾顆，size 大小，colors 顏色，life 各自飄多久，drift、rise 往四周與往上飄的速度，
 *   burst 每次爆發散出幾顆、speed 散開的速度，perMeter 高速移動時每公尺幾顆，idle 魔力全滿時劍身每秒飄出幾顆（隨魔力減少），glow 出招時劍身每秒幾顆。
 *
 * 招式時間（動作也讀這些值）：
 * AIR_BLINK：time 爆發位移多久，end 站穩。
 * AIR_SLASH：瞬斬。hit 壓低身體到出劍，dash 衝刺多久，end 整招結束。AIR_CHAIN：折光連斬，hits 三刀各自出劍的時間（第三刀慢半拍）。
 * AIR_PALM：掌前衝擊。AIR_PIERCE：貫穿衝擊。hit 放出衝擊的時間，end 整招結束。
 * AIR_DRINK：喝藥水。grab 從腰間取下瓶子，sip 瓶口到嘴邊，toss 把空瓶甩掉（這時魔力才補滿），end 結束。
 * AIR_SPENT：魔力見底，以劍撐地喘氣。down 撐住地面，end 結束。
 *
 * 判定（AIR_HITS）：range 長度、width 直線寬度或 arc 扇形角度、damage 傷害、pen 穿甲、knock 擊退、kind 傷害種類。
 *   dash：瞬斬與連斬前兩刀，range 是劍在身前多遠，lunge 最多衝多遠，past 衝過目標身後多遠，lock 出劍前多久鎖死方向
 *   cleave：第三刀的落地劈砍，leap 最多跳多遠，stop 落在目標前多遠，rise 出劍前多久起跳（落點這時鎖定）
 *   palm、pierce：lock 放出前多久鎖死方向。pierce 穿過人與矮掩體，牆擋得住
 */
const deg = Math.PI / 180;

export const AIR_PROFILE = {
  hp: 300, speed: 4.6, run: 9.5, view: 36, fov: Math.PI * 0.95, reaction: 0.2, poise: 0.3,
  guard: { ranged: 1, melee: 1, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const AIR_MANA = { max: 10, regen: 1, cost: { blink: 1, blinkF: 1, slash: 1, chain: 3, palm: 2, pierce: 2 }, cancel: 1, flasks: 3, rest: 7 };

export const AIR_AI = { gap: [0.15, 0.55], turn: 11, strafe: 5, keep: 4.5, far: 9, giveUp: 8 };

export const AIR_DODGE = { dist: 4.2, short: 2.2, margin: 0.15, lead: 0.16, swing: 0.1, near: 1, arc: 200 * deg, lean: 0.45, next: 0.24 };

export const AIR_PICK = {
  palm: { range: 2.8, chance: 0.45 }, chain: { range: 6.5, chance: 0.4 }, slash: { range: 8 }, pierce: { range: 20, chance: 0.4 },
  dashTo: 5.5, rush: 10,
};

export const AIR_MOTES = {
  max: 260, size: 0.55, colors: [0x1f7dff, 0x3f9dff, 0x7cc8ff], life: [0.45, 1.2], drift: 0.5, rise: 0.7,
  burst: 18, speed: 3.2, perMeter: 7, idle: 12, glow: 40,
};

export const AIR_BLINK = { time: 0.16, end: 0.42 };
export const AIR_SLASH = { hit: 0.34, dash: 0.16, end: 0.92 };
export const AIR_CHAIN = { hits: [0.34, 0.8, 1.5], dash: 0.16, end: 2.2 };
export const AIR_PALM = { hit: 0.36, end: 0.9 };
export const AIR_PIERCE = { hit: 0.55, end: 1.2 };
export const AIR_DRINK = { grab: 0.22, sip: 0.45, toss: 0.95, end: 1.2 };
export const AIR_SPENT = { down: 0.3, end: 1.5 };

export const AIR_HITS = {
  dash: { damage: 35, pen: 5, range: 2.2, width: 1.5, knock: 0.8, kind: 'melee', lunge: 8, past: 1.8, lock: 0.16 },
  cleave: { damage: 50, pen: 5, range: 3, arc: 130 * deg, knock: 2, kind: 'melee', chop: true, leap: 6, stop: 1.4, rise: 0.3 },
  palm: { damage: 25, pen: 3, range: 4, arc: 100 * deg, knock: 6, kind: 'magic', lock: 0.1 },
  pierce: { damage: 45, pen: 6, range: 22, width: 1.1, knock: 2, kind: 'magic', lock: 0.18 },
};
