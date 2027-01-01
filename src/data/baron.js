/**
 * 男爵・巴斯蒂安的戰鬥數值。距離為公尺，時間為秒，角度為弧度；招式內的時間都從該招起手算起。
 *
 * PROFILE：Enemy 的兵種設定。guard 天生護甲：ranged 抗射、melee 抗近戰（等級）、magic 抗魔（比例），不會壞、不分頭部。
 *   npcDealt、npcTaken：和玩家以外的角色交手時，造成與受到的傷害倍率（由 raid.applyDamage 套用）。
 *   attacks 陣營表之外額外主動攻擊的陣營，hatedBy 反過來看到他就會主動攻擊的陣營（和黑商是死敵）。
 * GUN：shot 每發子彈（damage 傷害、pen 穿甲、range 射程），mag 彈匣，low 剩幾發以下就準備換彈，spread 散佈。
 * AI：gap 兩招之間走動多久，keep 走動時想維持的距離 [近, 遠]，lost 看不到人多久後改用跑的，giveUp 多久後放棄，
 *   turn 平時轉速，meleeGap 近戰收招後多久能再出近戰。
 *
 * BURST 點射：raise 舉槍到第一發，pairs 每輪連射的起點，interval 同一輪兩發的間隔，end 最後一發到收槍。
 *   locks 每輪開火前多久鎖定落點，turn 瞄準轉速，move 開槍途中的走位速度（QUICK、VOLLEY 也有）。第一輪打目標現在的位置，第二輪打移動方向前方。
 * QUICK 後跳橫掃落地後的快速點射：shots 開火時間，lock、turn、end 的意思同上。
 * BREAK 破掩射擊（黃線，射穿矮掩體與窗戶）：站定後連開兩槍，欄位意思同 QUICK；多常使用看 combatRules.js 的 COVER_BREAK。
 * SLIDE 滑鏟射擊：enter 壓低身體，time 滑行時間，dist 滑行距離，fire 第一發與最後一發的時間，end 整招結束（含起身破綻）。
 *   shots 一般發數，near～far 觸發距離，cooldown 冷卻，gap 滑到離目標多近，minDist 最少滑多遠。
 *   起滑後以 turn 的轉速修正方向，對準目標開槍時會走到的位置，最多偏 maxTurn；第一發前 lock 秒鎖定，之後只朝滑行的前方開槍。
 * VOLLEY 齊射鎮壓：預警時依開火順序逐一亮起連到目標腳下的紅線，light 每條間隔，maxLight 全部亮完最多花多久（人多時縮短間隔），
 *   hold 全亮後多久開火，interval 每發間隔，perTarget 每個目標幾發，end 最後一發到收槍，lock 開火前多久鎖定方向。
 *   minTargets 看得到幾個敵人才用，cooldown 冷卻，opening 開戰後多久才能用第一次，
 *   orders 開火順序的權重：near 由近到遠、clockwise 順時針、counter 逆時針。不吃彈匣，打完一定換彈。
 * SWEEP 斧刃橫掃、HOP_SWEEP 後跳橫掃、CLEAVE 斧刃下劈、COMBO_CLEAVE 接在滑鏟後的下劈（不會卡住）：
 *   ready 蓄力姿勢擺好，hit 命中，active 揮過去的時間，end 整招結束，lock 鎖定方向與判定原點的時間，turn 鎖定前的轉速，
 *   damage、pen 傷害與穿甲，range 加 arc 是扇形、range 加 width 是直線，knock 擊退距離（玩家實際約六成，再依盔甲減少）。
 *   CLEAVE 的 stuck 是命中後斧刃卡住的破綻，step 是前踏距離。HOP_SWEEP 的 jump 是 [起跳, 落地] 時間，dist 後跳距離、height 高度、lean 空中後仰的角度。
 * MELEE：hop 橫掃改用後跳版的機率，cleave 兩種都打得到時選下劈的機率，cleaveCooldown 下劈冷卻，front 下劈要求的正面角度。
 * RUSH 低彈量衝鋒：range 這個距離內有敵人才衝，否則原地換彈；maxTime 最多追多久，slideAt 多近開始滑鏟，
 *   tooClose 比這更近就省略滑鏟，cleave 滑鏟後先接下劈再後跳橫掃的機率（否則直接後跳橫掃）。
 *   滑完時斧刃範圍內沒有敵人就不出斧刃，直接換彈。
 * STEP 墊步、ROLL 翻滾：time 移動時間，dist 距離，end 整個動作結束。
 * DODGE：npc、player 被射擊時墊步閃掉的機率，running 奔跑時的機率（不分對象），cooldown 兩次墊步的間隔，
 *   same 同一個射手這麼短時間內的子彈只判定一次，veer 奔跑時墊步往前偏的角度，roll 翻滾躲近戰的冷卻，
 *   rollAngles 翻滾依序嘗試的方向（相對於攻擊者的反方向）。
 * COUNTER 閃避反擊（被動）：目前目標以外的人打他時，chance 的機率墊步閃掉並朝對方快速補兩槍（不吃彈匣），再接回原本的動作。
 *   cooldown 兩次之間至少隔多久，delay 墊步結束到第一發，interval 兩發的間隔，end 最後一發到收招，lock 第一發前多久鎖定方向，
 *   turn 轉向對方的轉速，resume 接回點射或齊射時，離下一發至少留多久的預警。
 * RELOAD 換彈：time 全長，eject 退掉舊彈匣，grab 左手拿到彈匣，insert 裝進槍身，move 換彈時的走路速度。
 */
export const BARON_PROFILE = {
  hp: 300, speed: 5.6, run: 9.2, view: 45, fov: Math.PI * 0.85, reaction: 0.25, poise: 0.2,
  guard: { ranged: 5, melee: 5, magic: 0.5 }, npcDealt: 2, npcTaken: 0.4,
  armor: [null, null], loot: 'captain',
  attacks: { mercenary: true, merchant: true }, hatedBy: { merchant: true },
};

export const BARON_GUN = { shot: { damage: 20, pen: 3, range: 45 }, mag: 12, low: 4, spread: 0.008 };
export const BARON_AI = { gap: [0.1, 0.25], keep: [7, 18], lost: 1, giveUp: 8, turn: 8, meleeGap: 0.2 };

export const BARON_BURST = { raise: 0.45, pairs: [0.45, 0.92], interval: 0.12, end: 0.2, locks: [0.25, 0.15], turn: 9, move: 4.8 };
export const BARON_QUICK = { shots: [0.28, 0.4], end: 0.2, lock: 0.12, turn: 12, move: 4.8 };
export const BARON_BREAK = { shots: [0.65, 0.77], end: 0.25, lock: 0.15, turn: 9, move: 0 };
export const BARON_SLIDE = {
  enter: 0.12, time: 0.55, dist: 6, fire: [0.35, 0.47], end: 1.07,
  shots: 3, near: 6, far: 14, cooldown: 6, gap: 2, minDist: 1.5, turn: 4, maxTurn: 0.4, lock: 0.15,
};
export const BARON_VOLLEY = {
  light: 0.12, maxLight: 1.5, hold: 0.2, interval: 0.08, perTarget: 2, end: 0.5, lock: 0.1, minTargets: 3, cooldown: 10, opening: 2, move: 3,
  orders: [['near', 50], ['clockwise', 25], ['counter', 25]],
};

const AXE = { pen: 4, turn: 6 };
const SWEEP = { ...AXE, damage: 40, range: 3.2, arc: Math.PI * 0.9, knock: 6 };
const CLEAVE = { ...AXE, chop: true, damage: 55, range: 3.8, width: 1.3, knock: 7 };
export const BARON_SWEEP = { ...SWEEP, ready: 0.19, lock: 0.25, hit: 0.34, active: 0.14, end: 0.83 };
export const BARON_HOP_SWEEP = {
  ...SWEEP, ready: 0.19, lock: 0.25, hit: 0.34, active: 0.14, jump: [0.25, 0.61], dist: 4, height: 0.4, lean: 0.6, end: 0.73,
};
export const BARON_CLEAVE = { ...CLEAVE, ready: 0.26, lock: 0.34, hit: 0.45, active: 0.11, stuck: 0.6, step: 0.9, end: 1.35 };
export const BARON_COMBO_CLEAVE = { ...CLEAVE, ready: 0.19, lock: 0.25, hit: 0.34, active: 0.1, step: 0.9, end: 0.54 };
export const BARON_MELEE = { hop: 0.5, cleave: 0.4, cleaveCooldown: 4, front: 0.6 };
export const BARON_RUSH = { range: 20, maxTime: 4, slideAt: 8, tooClose: 3, cleave: 0.5 };

export const BARON_STEP = { time: 0.25, dist: 2.5, end: 0.38 };
export const BARON_ROLL = { time: 0.45, dist: 4, end: 0.62 };
export const BARON_DODGE = {
  npc: 0.25, player: 0.1, running: 0.5, cooldown: 1, same: 0.3, veer: 0.6,
  roll: 5, rollAngles: [0.9, -0.9, 0, 1.6, -1.6],
};
export const BARON_COUNTER = { chance: 0.75, cooldown: 1.2, delay: 0.1, interval: 0.08, end: 0.16, lock: 0.1, turn: 25, resume: 0.35 };
export const BARON_RELOAD = { time: 1.2, eject: 0.2, grab: 0.42, insert: 0.76, move: 2.7 };
