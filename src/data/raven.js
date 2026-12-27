/**
 * 渡鴉：獵巫者的祕密精銳。速度和玩家相同，血量略高，沒有特殊能力，靠走位、換武器與閃避取勝（行為在 game/raven.js）。
 *
 * RAVEN 沿用 enemy.js 的 ENEMY_TYPES 欄位，另外：
 *  guns、blades   武器池 [[武器 id, 權重]]，每人各抽一把
 *
 * RAVEN_ARMS：每把武器的傷害倍率 dmgMul，弩另有瞄準時間 aimTime（秒，不超過 enemy.js 的 AIM_LINE_LEAD，紅線就全程顯示）與彈藥 ammo（省略＝預設彈藥）
 *
 * RAVEN_SWAP（切換武器，距離公尺、時間秒）：
 *  draw           對手進到這個距離內就拔劍；drawEmpty 是弩沒箭時的距離
 *  sheath         拿劍時對手離這麼遠就換回弩
 *  time           換武器花多久，這段時間不能攻擊；lock 兩次切換至少隔多久
 *  fleeSpeed      對手以多快的速度（公尺／秒）遠離算逃跑；fleeTime 持續多久就換回弩；fleeMin 這個距離內不換
 *  unseen         拿劍時看不到對手多久換回弩
 *  mateGap        一次只有最近的一人拿劍，其他人要被貼到這個距離內才拔劍
 *
 * RAVEN_CHARGE（對手躲到掩體或牆後就拔劍衝鋒）：
 *  range          多遠內會衝；hug 掩體離對手多近才算他躲在後面；reaction 躲進去多久後反應；time 最多衝多久
 *  track          看不到他之後，多久內還知道他往哪裡躲
 *  open、giveUp   看到對手待在空地這麼久、又還離這麼遠，就放棄衝鋒
 *  roll、rollChance  追擊時前滾拉近的距離範圍，與每秒機率
 *
 * RAVEN_EVADE（閃避）：
 *  reaction       看到箭後多久才能反應
 *  margin         離彈道多遠才算安全（加在命中半徑外）
 *  rollEta        箭多久內會到、又跑不掉時才翻滾
 *  rollCd         翻滾冷卻（白渡鴉用墊步，不看這個）
 *  gunStep        用墊步閃火槍時，在子彈判定前先移動多久（秒）
 *  arc            來彈方向在正面多大角度內才看得到（弧度，左右合計）
 *  gunChance      火槍是瞬間命中、不可能用跑的閃過，只能翻滾：成功機率；gunWatch 至少要盯著對手多久；gunMin 這個距離內閃不掉
 *  meleeReaction、meleeChance  看到近戰起手後的反應時間，與後滾閃開的機率
 *  disengage      自己一套砍完後，後滾拉開的機率
 *
 * RAVEN_FLANK（拿弩包抄）：
 *  distances      射擊位置離對手多遠；turns 每次繞多大角度，依序嘗試（弧度）
 *  avoid          路線離對手至少多遠
 *  replan         一條路線最多跑多久；moved 對手移動多遠就重新規劃；look 到位後看不到人多久換下一處
 *  lead           預判移動的比例（1 = 完全跟上等速移動）；leadChance 單發的弩每一箭預判的機率，其餘射對手現在的位置（連弩固定第一箭射現在的位置、後面預判）；
 *                 lock 預判的箭在開火前多久鎖定落點；turn 瞄準時的轉向速度；aimWalk 瞄準時的移動速度倍率
 *  gap            兩次射擊之間的間隔
 *  cover          換彈時在多遠內找掩體；coverRetry 多久重找一次
 *
 * RAVEN_LEASH：離開開戰位置多遠後不再追（公尺）
 */
import { PLAYER } from '../config.js';

export const RAVEN = {
  name: '渡鴉', hp: 120, speed: PLAYER.speed, run: PLAYER.sprint,
  guns: [['crossbow', 1], ['repeater', 1]], blades: [['longsword', 1], ['greatsword', 1]],
  armor: ['armor_cuirass', 'helm_halfmask'], skill: 'roll', mods: null, crit: 0, ap: 0,
  view: 38, fov: Math.PI * 0.8, reaction: 0.35, perceiveInterval: 0.08, aimErr: 0.008,
  windupMul: 1.3, attackGap: [0.25, 0.6], poise: 0.7, loot: 'captain',
};

export const RAVEN_ARMS = {
  crossbow: { dmgMul: 1, aimTime: 0.25, ammo: 'bolt_ap' },
  repeater: { dmgMul: 0.9, aimTime: 0.25, ammo: 'bolt_ap' },
  longsword: { dmgMul: 0.9 },
  greatsword: { dmgMul: 0.8 },
};

export const RAVEN_SWAP = { draw: 5, drawEmpty: 9, sheath: 11, time: 0.35, lock: 0.8, fleeSpeed: 3, fleeTime: 0.35, fleeMin: 4, unseen: 1.2, mateGap: 2 };

export const RAVEN_CHARGE = { range: 20, hug: 2.5, reaction: [0.15, 0.3], time: 5, track: 0.5, open: 0.6, giveUp: 6, roll: [5, 9], rollChance: 0.9 };

export const RAVEN_EVADE = {
  reaction: [0.07, 0.13], margin: 0.15, rollEta: 0.2, rollCd: 2.5, arc: Math.PI * 1.2,
  gunChance: 0.6, gunWatch: 0.35, gunMin: 4, gunStep: 0.04,
  meleeReaction: 0.13, meleeChance: 0.6, disengage: 0.35,
};

export const RAVEN_FLANK = {
  distances: [13, 9, 17], turns: [50, 80, 115, 25].map((deg) => deg * Math.PI / 180),
  avoid: 6, replan: 2.5, moved: 5, look: 1,
  lead: 1, leadChance: 0.5, lock: 0.12, turn: 9, aimWalk: 0.6, gap: [0.35, 0.8],
  cover: 10, coverRetry: 1.5,
};

export const RAVEN_LEASH = 90;

/**
 * 白渡鴉：更特殊的渡鴉，欄位同 RAVEN，另外：
 *  instant     弩和玩家一樣扣扳機就射，不用瞄準時間，也沒有紅線；拉栓與裝填照舊
 *  windupMul   1＝近戰前搖和玩家拿同一把武器時相同，收刀也照武器原本的時間
 *  turn        瞄準時的轉向速度（省略＝RAVEN_FLANK.turn）
 *  evade       閃避數值，蓋過 RAVEN_EVADE：設計目標是反應完美的玩家，看得到的攻擊都會閃，只受墊步次數與視角限制
 *    meleeGap、dashGap  近戰要離刀尖、離突進路線多遠才算安全；一步到不了就連墊兩步
 *    nearTime  弩箭飛這麼多秒內就到的距離來不及看，改和閃火槍一樣在放箭當下墊步
 *    lineLead  被紅線瞄準時，在開火前「側移離開彈道所需時間」的幾倍開始跑；大於 1 才有餘裕斜著往前
 *    stepLead  出刀前多留多少秒開始墊步
 *    hug       往前閃避時離對手至少多遠
 *    redGap、redRun  離紅色範圍多遠才算安全；跑這麼多秒內出得去就用跑的，否則墊步
 *  swap        換武器數值，蓋過 RAVEN_SWAP：看得到對手時一路拿弩，砍得到的瞬間才拔劍；看不到時拔劍用跑的
 *    draw、drawEmpty  看得到的對手在這個距離內就拿著弩直接逼近（drawEmpty 是弩沒箭時）
 *    time 0  和玩家一樣，換武器不花時間（拉栓中換走再換回來，剩下的拉栓時間還在）；strikeGap 揮砍距離外再加多少也算砍得到；hold 拿劍時對手離開揮砍距離多遠就換回弩
 *  skill: step 用墊步閃避，每次用掉一次，次數與冷卻照玩家的墊步（game/skills.js）；沒有無敵時間，靠真的移開
 */
export const WHITE_RAVEN = {
  ...RAVEN, name: '白渡鴉', armor: ['white_feather', 'helm_great'], skill: 'step', instant: true, windupMul: 1, turn: 18, perceiveInterval: 0,
  evade: { ...RAVEN_EVADE, reaction: [0, 0], gunChance: 1, gunWatch: 0, gunMin: 0, nearTime: 0.06, lineLead: 1.4, meleeGap: 0.6, dashGap: 0.65, stepLead: 0.03, hug: 1.2, redGap: 0.5, redRun: 0.12 },
  swap: { ...RAVEN_SWAP, time: 0, lock: 0, unseen: 0.15, strikeGap: 0.3, hold: 0.6 },
};
