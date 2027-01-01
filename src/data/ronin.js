/**
 * 浪人利西昂的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 *
 * PROFILE：Enemy 的兵種設定。speed 平時走路，run 在槍擊後，或看到對手治療時追擊使用。
 * ENRAGE：累計失去 lost 點生命後強化，所有刀招的傷害改為 damage，刀光帶黑色。衝擊波與槍擊不變。
 * PARRY：settle 最後一次彈反後多久開槍，maxWait 等待同一串來彈的上限，lead 還有多久會到的飛行物算同一串。
 *        strayTurn 彈開方向偏離來向的範圍，strayRange 彈開後飛多遠（不傷人）。
 * FOCUS：面對兩名以上對手時的仇恨（單挑不適用）。closer 別人的距離不到主目標的幾成才換人、stall 追多久沒拉近就放棄、
 *        gain 拉近幾公尺才算有進展、ignore 放棄後多久內不再選他、memory 多久沒看到就不算在場、volleyGap 兩次還擊至少隔多久、
 *        hide 所有人都追不到時躲多久、hideRange 找掩體的範圍、pounce 有人靠近到幾公尺就出來。
 * PRESS：不斷有子彈打來（高壓，彈反、撥開、墊步閃過都算）時，下一次用刀彈反就改成右手繼續彈刀、左手同時連射，直到壓力解除。
 *        after 連續多久觸發、gap 隔多久沒有來彈就重新計時、
 *        raise 抬槍時間、cooldown 兩輪連射的間隔、release 多久沒有來彈才收手。每輪發數、間隔與傷害同 VOLLEY。
 * GUARD：出刀途中用左手的槍管撥開主目標以外的人的射擊，刀招照常。raise 抬手、flick 撥開、end 收回身側的時間點。
 * VOLLEY：shots 發數、interval 間隔、open 從第一發起能被遠程打中的時間、duration 到收槍起跑、turn 連射中轉向速度。
 * STEP：跑步時閃避來彈的墊步，dist 距離、dur 時間、veer 偏離目標方向的角度、near 近於此距離改成 nearVeer 側移。
 * CHASE：reach 出招距離、maxTime 跑步追擊上限、gap 收招後再出招的間隔。
 *
 * MOVES：各種刀招，inner～range 內、正面 arc 扇形，或寬 width 長 range 的直線。
 *   ready 蓄力姿勢擺好的時間、hit 起手到命中、active 判定持續、end 整招結束、lock 停止追蹤玩家的時間、turn 追蹤轉速
 *   hop 出招前往後跳（time 時間、dist 距離、height 高度），落地才顯示預警
 *   rush 前衝（dist 距離、time 時間），判定跟著身體前進：刀尖在身前 blade 公尺，身後 rear 公尺內也算
 *   counter 是橫掃被近身躲開後的追加下劈，double 是下劈後的第二劈，riposte 是突刺被往後躲開後的追加橫掃
 *   penalty 懲罰招，刀光偏紅
 *   punish 前衝結束後的追加條件（id 招式）：玩家在正面左右各 spread 角度、front 公尺內，或不分方向 close 公尺內
 *   backTo 鎖定前調整到離玩家多遠，approach 太遠時最多逼近幾公尺，slide 落刀後再往前滑（dist 距離、time 時間）
 *   charge 起手時沿原本的朝向直衝（dist 距離、time 時間），不追蹤玩家，玩家擋在正前方時停在 gap 公尺外
 *   chain 命中後接下一招（id 招式、chance 機率、delay 命中後多久開始）
 */
export const RONIN_PROFILE = {
  hp: 300, speed: 3.2, run: 8.5, view: 32, fov: Math.PI * 0.85, reaction: 0.25, poise: 0.3,
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const RONIN_ENRAGE = { lost: 100, damage: 60 };

export const RONIN_PARRY = {
  settle: 0.12, maxWait: 0.45, lead: 0.15, turn: 25,
  strayTurn: [0.6, 1.9], strayRange: 14,
};

export const RONIN_VOLLEY = {
  shots: 3, interval: 0.15, open: 0.4, duration: 0.65, turn: 2.5,
  shot: { damage: 20, pen: 3, range: 50 }, spread: 0.01,
};

export const RONIN_FOCUS = { closer: 0.7, stall: 3, gain: 1, ignore: 5, memory: 4, volleyGap: 2.5, hide: 4, hideRange: 14, pounce: 7 };

export const RONIN_PRESS = { after: 5, gap: 1, raise: 0.18, cooldown: 0.5, release: 0.6 };

export const RONIN_GUARD = { raise: 0.04, flick: 0.09, end: 0.18 };

export const RONIN_STEP = { dist: 2.2, dur: 0.11, veer: 0.35, near: 3.4, nearVeer: 1.3 };

/**
 * 走路接近時的繞側：連續墊步 steps 次，全程無敵，停在玩家左側或右側後立刻出招。
 * near～far 觸發距離，side 停在玩家身旁多遠，dur 每步時間，pause 兩步之間的停頓，cooldown 落地後多久才能再用，
 * bend 第一步往外繞開多少，maxStep 一步最多移動多遠，retry 兩側都站不了時多久再試。
 */
export const RONIN_FLANK = {
  near: 2.5, far: 6.5, side: 1.9, steps: 2, dur: 0.13, pause: 0.05, cooldown: 3, bend: 1.2, maxStep: 5.5, retry: 0.4,
};

/**
 * 近戰打到他時的後撤：chance 機率讓這一擊落空，連續墊步且全程無敵，結束後接 SNIPE。
 * dist 每步距離、dur 每步時間、pause 兩步之間的停頓。
 * patterns 三選一，數值是每一步相對於正後方的角度：後後、左後右後、右後左後。
 */
export const RONIN_RETREAT = {
  chance: 0.3, dist: 3.8, dur: 0.16, pause: 0.05, patterns: [[0, 0], [0.8, -0.8], [-0.8, 0.8]],
};

/**
 * 後撤後的單發槍擊，打完跑步追擊。時間都從後撤結束起算：flash 身體閃光多久、raised 舉好槍並出現紅線、
 * lock 停止追蹤玩家、fire 開火、end 收槍。turn 瞄準時的轉向速度。
 */
export const RONIN_SNIPE = {
  flash: 0.22, raised: 0.3, lock: 0.45, fire: 0.6, end: 0.8, turn: 20,
  shot: { damage: 35, pen: 3, range: 50 },
};

export const RONIN_CHASE = { reach: 2.2, maxTime: 6, gap: 0.2 };

const blade = { damage: 35, pen: 5, active: 0.25, knock: 0.6, turn: 9, ready: 0.1, lock: 0.15, hit: 0.4, end: 1.1 };
export const RONIN_MOVES = {
  slash: { ...blade, chop: true, inner: 1.2, range: 4.5, arc: Math.PI * 7 / 9, chain: { id: 'double', chance: 0.5, delay: 0.06 } },
  double: { ...blade, chop: true, inner: 1.2, range: 3.6, arc: Math.PI * 7 / 9, hit: 0.36, lock: 0, end: 1.05,
    charge: { dist: 2.5, time: 0.14, gap: 1.5 }, slide: { dist: 1.5, time: 0.12 } },
  thrust: { ...blade, width: 1, range: 6.5, hit: 0.35, active: 0.15, lock: 0.2, ready: 0.2,
    hop: { time: 0.2, dist: 2, height: 0.45 }, rush: { dist: 5, time: 0.15, blade: 1.5, rear: 0.6 },
    punish: { id: 'riposte', front: 5, spread: Math.PI / 3, close: 1.5 } },
  sweep: { ...blade, inner: 0, range: 3, arc: Math.PI * 4 / 3 },
  counter: { ...blade, chop: true, inner: 1.2, range: 3.6, arc: Math.PI * 7 / 9, turn: 24, backTo: 2, penalty: true },
  // 逼近到出刀前一刻，翻滾還在冷卻的玩家跑不出刀圈
  riposte: { ...blade, inner: 0, range: 3.6, arc: Math.PI * 4 / 3, ready: 0.07, lock: 0.2, hit: 0.22, end: 0.95, turn: 24,
    backTo: 1.5, approach: 4, penalty: true },
};

/**
 * 下劈命中時往前方與兩側斜前方放出的衝擊波，牆與高地擋得住。
 * angles 各道相對正面的角度，start 離浪人多遠開始，range 從起點飛多遠，width 寬度，knock 擊退強度。
 * speed 要慢到翻滾的無敵先結束，也要快到追得上接著往後跑的玩家。
 */
export const RONIN_WAVE = {
  angles: [0, -0.6, 0.6], start: 1.2, range: 11.8, speed: 18, width: 1.8,
  damage: 20, knock: 3.5, stagger: 0.35,
};

export const RONIN_OPENERS = ['slash', 'thrust', 'sweep'];
