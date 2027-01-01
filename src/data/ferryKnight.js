/**
 * 渡口騎士蒼鷺・艾德蒙與六名手下的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 * 艾德蒙單人不難打：壓矛 → 直線突進 → 貫刺，刺空時矛卡在地上就是破綻。難在同時應付架盾的小隊。
 *
 * 各兵種的 PROFILE：Enemy 的兵種設定。guard 天生護甲，規則見 warden.js。poise 是硬直時間的倍率（艾德蒙打不斷，不受影響）。
 *
 * FERRY_KNIGHT_AI：gap 兩次突進之間走動多久，turn 平時轉速，strafe 走動的速度，keep 比這更遠時走近，giveUp 找不到人多久放棄。
 * FERRY_KNIGHT_HARASS：還有手下活著時不打頭陣，改從側面干擾。gap 兩次突進之間隔多久，ring 和對手保持的距離，flank 站在手下正面往旁邊多少角度，
 *   engage 有手下離對手這麼近才開始干擾，behind 在那之前待在最前面的手下後方多遠。對手治療時不等 gap。
 * FERRY_KNIGHT_RUSH：windup 壓矛多久，speed 突進速度，dist 最遠衝多遠，stop 停在對手面前多遠，give 停下時離對手比這還遠就不出矛。突進不傷人、不轉向。
 * 招式共用欄位：hit 從動作開始到出手，active 判定持續多久，lock 出手前多久鎖定方向，range、width（直線）或 arc（扇形）判定範圍，
 *   lunge 出手時往前踏多遠，knock 擊退，end 動作結束，start 手下離對手多近才出招。
 * FERRY_KNIGHT_THRUST：lunge 戳的時候往前衝多遠，在 active 期間衝完，判定跟著矛尖前進，最遠到 range + lunge。往後退會被追上，要往左右閃。
 *   active 要比翻滾的無敵時間（0.35 秒）長，否則往後翻滾也躲得掉。end 刺中後的收招，missEnd 刺空後矛卡在地上直到拔出來，這段護甲歸零。
 *   兩次貫刺最短相隔 windup + hit + (end - hit)，要大於翻滾的冷卻時間 1 秒。
 * FERRY_KNIGHT_SWEEP：near 貫刺結束後對手還在這個距離內就橫掃。
 *
 * FERRY_BAND：attackers 同一時間最多幾人近身出手（艾德蒙出招時佔一個名額），share 看到人的隊友多久內的情報算數，
 *   shotGap 兩名弩兵的射擊至少隔多久，spacing 隊友之間至少隔多遠，shieldSpacing 兩面盾之間。
 * FERRY_SHIELD：arc 盾牌擋得住的角度（模型的弧度也用它），turn 轉身速度，跑得比他轉得快就能繞到側面，keep 走到離對手多近停下，far 比這更遠時用跑的，
 *   braceEnd 弩兵縮回後放下架盾的時間點，braceOut 放完。
 * 手下三人一隊（盾、槍、弩各一），隊友移動時跟在自己的盾兵後面。盾倒了，弩兵換一面盾躲，槍兵自己打。
 * FERRY_SPEAR：breakOut 盾兵離對手多近時槍兵才離隊出手，behind 沒輪到出手時躲在盾兵背後多遠（弩兵的後面），flank 每次改繞側邊的機率，
 *   dash 衝出去刺和跑回盾後的速度（比對手奔跑的 7.6 慢一點），round 繞側邊時先跑到對手旁邊的 [角度, 距離]，ring 沒有盾可躲時和對手保持的距離 [近, 遠]，close 輪到後最多追多久，gap 兩次出手間隔。
 * FERRY_BOW：behind 躲在盾兵背後多遠，peek 探頭時往旁邊移多遠，out 移出去、shot 射出、back 縮回、end 上完弦的時間點，lock 射出前多久鎖定方向，
 *   gap 兩次射擊之間另外等多久，keep 沒有盾可躲時和對手保持的距離 [近, 遠]。
 * FERRY_BOLT：弩矢。
 */
export const FERRY_KNIGHT_PROFILE = {
  hp: 180, speed: 3, run: 5.6, view: 34, fov: Math.PI * 0.85, reaction: 0.45, poise: 0,
  guard: { ranged: 2, melee: 2, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};
export const FERRY_KNIGHT_AI = { gap: [0.6, 1], turn: 7, strafe: 1.8, keep: 9, giveUp: 8 };
export const FERRY_KNIGHT_HARASS = { gap: [2, 3.2], ring: 9, flank: 1.5, engage: 9, behind: 3 };
export const FERRY_KNIGHT_RUSH = { windup: 0.5, speed: 12, dist: 14, stop: 2.5, give: 5.5 };
export const FERRY_KNIGHT_THRUST = { hit: 0.5, active: 0.42, lock: 0.2, range: 3.3, width: 1, lunge: 7.5, damage: 30, pen: 3, knock: 3, end: 1.45, missEnd: 2.25 };
export const FERRY_KNIGHT_SWEEP = { hit: 0.45, active: 0.15, lock: 0.2, range: 2.7, arc: Math.PI, near: 3, damage: 25, pen: 3, knock: 7, end: 1.15 };

export const FERRY_BAND = { attackers: 2, share: 0.6, shotGap: 0.9, spacing: 1.1, shieldSpacing: 4 };

const guardBase = { view: 30, fov: Math.PI * 0.8, reaction: 0.5, armor: [null, null], guard: { ranged: 1, melee: 1, magic: 0 }, loot: 'merc', attacks: { mercenary: true } };
export const FERRY_GUARDS = {
  shield: { ...guardBase, name: '渡口盾兵', hp: 85, speed: 3.4, run: 5.2, poise: 0.6 },
  spear: { ...guardBase, name: '渡口槍兵', hp: 85, speed: 3.4, run: 5.4, poise: 1 },
  bow: { ...guardBase, name: '渡口弩兵', hp: 85, speed: 3.4, run: 5.4, poise: 1 },
};

export const FERRY_SHIELD = { arc: Math.PI * 2 / 3, turn: 1.2, keep: 3.5, far: 14, braceEnd: 2.2, braceOut: 2.5 };
export const FERRY_SHOVE = { bash: true, start: 1.8, hit: 0.55, active: 0.1, lock: 0.15, range: 1.9, arc: Math.PI * 2 / 3, lunge: 0.3, damage: 12, pen: 2, knock: 6, end: 1.15, gap: [1.6, 2.4] };
export const FERRY_SPEAR = { breakOut: 7, behind: 1.9, flank: 0.5, round: [1.2, 3.2], dash: 7.2, start: 2.5, ring: [4.5, 6.5], close: 2.5, turn: 7, gap: [1.2, 2] };
export const FERRY_SPEAR_THRUST = { hit: 0.58, active: 0.08, lock: 0.15, range: 2.7, width: 0.7, lunge: 0.4, damage: 18, pen: 2, knock: 2, end: 1.25 };
export const FERRY_BOW = { behind: 1, peek: 0.95, out: 0.32, shot: 0.95, lock: 0.15, back: 1.42, end: 2.75, turn: 8, gap: [0.5, 1.2], range: 28, keep: [8, 15] };
export const FERRY_BOLT = { damage: 16, pen: 2, speed: 55, range: 40, spread: 0.012 };
