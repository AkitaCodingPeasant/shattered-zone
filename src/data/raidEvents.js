import { PLAYER } from '../config.js';
import { gunAmmo } from './ammo.js';
import { FERRY_GUARDS } from './ferryKnight.js';
import { BOSS_NAMES } from './items.js';

/**
 * 戰局隨機事件的數值與地點。行為在 game/raidEvents.js（計時與共用零件）和 game/raidEventKinds.js（每種事件）。
 * 時間單位是秒，距離是公尺；地圖座標是格（1 格＝1 公尺）。
 *
 * TIMING
 *   big、small   大、小事件累積多久發生一次 [最短, 最長]。只算戰局內的時間，跨局累積（存檔的 raidEvents）
 *   quiet        進場多久內不發生大事件
 *   clear        事件的人離玩家至少多遠才能出現，而且要在視線外
 *   simNotice    事件模擬器把預告縮短成幾秒
 * EVENTS 每種事件：
 *   name         名稱；big 是不是大事件；sound 'bell' 鐘聲／'horn' 號角；strokes 敲幾下
 *   notice       提前多久預告；after 預告文字接在名稱後面的「N 分鐘後」由程式產生
 *   slot         同一格的大事件每輪只發生其中一種
 *   weight       權重（大事件省略＝1）；night 夜晚的權重倍率（0 = 夜晚不會），day 白天的權重倍率
 *   sky          正式開始後天空變成哪種光線（data/dayCycle.js 的 LIGHTS）；期間時間停住，結束後天亮
 *   tone         地圖標記的顏色：'danger' 紅、'chance' 金
 * MAP_EVENTS 每張地圖會發生什麼（沒列的地圖沒有事件，也不累積時間）：
 *   big          false＝不累積大事件，也不會發生
 *   small        只從這幾種小事件抽；省略＝全部
 *   routes       車隊路線的兩端 [[x, y], [x, y]]，兩個方向都會走
 *   bypass       車隊不走的範圍 [[x, y, 寬, 深]]，路線兩端不能在裡面
 *   convoy       白天的一般車隊可能是哪些陣營；夜晚固定是黑商
 *   heavy        重兵車隊 [{ faction, boss, guards 護送人數（不含 Boss 自己的手下）, foe 伏擊方, foes 人數, foeBoss, foeBossChance }]
 *   dens         陣營的地盤：伏擊方搶到貨車後拉回這裡
 *   passing      Boss 過境會來哪幾位（平常不在這張地圖的）
 *   spots        臨時撤離點 [{ name, x, y }]
 *   fronts       邊境衝突的戰場 [{ name, sides: [[x, y], [x, y]] }]，兩邊相隔約 40 公尺
 *   keepout      大軍不進去的範圍 [[x, y, 寬, 深]]
 */
export const TIMING = { big: [50 * 60, 70 * 60], small: [8 * 60, 15 * 60], quiet: 180, clear: 80, simNotice: 8 };

export const EVENTS = {
  convoy: { name: '車隊經過', sound: 'bell', strokes: 2, weight: 25, tone: 'chance' },
  exitShut: { name: '撤離點封閉', sound: 'bell', strokes: 1, notice: 60, weight: 20, tone: 'danger' },
  bossPass: { name: 'Boss 過境', sound: 'bell', strokes: 3, weight: 15, tone: 'danger' },
  raven: { name: '渡鴉出沒', sound: 'bell', strokes: 3, weight: 15, day: 0, tone: 'danger' },
  heavyConvoy: { name: '重兵車隊', sound: 'bell', strokes: 4, weight: 10, tone: 'chance' },
  tempExit: { name: '臨時接應', sound: 'bell', strokes: 1, weight: 10, night: 1.6, tone: 'chance' },
  whiteRaven: { name: '白渡鴉將至', sound: 'fading', strokes: 5, notice: 180, weight: 5, day: 0, sky: 'blood', tone: 'danger' },
  lockdown: { name: '全面封鎖', big: true, slot: 'exits', weight: 0.5, sound: 'horn', strokes: 3, notice: 120, tone: 'danger' },
  garrison: { name: '重兵駐守', big: true, slot: 'exits', weight: 0.5, sound: 'horn', strokes: 5, notice: 120, tone: 'danger' },
  army: { name: '大軍壓境', big: true, sound: 'horn', strokes: 4, notice: 120, tone: 'danger' },
  clash: { name: '邊境衝突', big: true, sound: 'horn', strokes: 2, notice: 120, tone: 'danger' },
};
export const BIG_EVENTS = Object.keys(EVENTS).filter((id) => EVENTS[id].big);
export const SMALL_EVENTS = Object.keys(EVENTS).filter((id) => !EVENTS[id].big);

export const MAP_EVENTS = {
  ferry: {
    big: false, small: ['convoy', 'exitShut', 'tempExit'], convoy: ['witch'],
    routes: [[[215, 272], [458, 88]], [[427, 274], [458, 88]]],
    bypass: [[298, 98, 168, 109]], // 渡口關卡，四周多留 20 公尺；東岸大道只能從關卡裡面到，不當端點
    spots: [{ name: '接應・溪口', x: 149, y: 215 }, { name: '接應・南河岸', x: 300, y: 246 }, { name: '接應・上游水閘', x: 214, y: 44 }, { name: '接應・濕地', x: 69, y: 259 }],
  },
  harbor: {
    big: true, convoy: ['witch'],
    routes: [[[54, 192], [600, 68]], [[660, 398], [54, 192]], [[396, 420], [102, 54]], [[70, 302], [664, 334]]],
    heavy: [
      { faction: 'witch', boss: 'ironFist', guards: 8, foe: 'raider', foes: 10, foeBoss: 'josh', foeBossChance: 0.5 },
      { faction: 'witch', boss: 'leon', guards: 5, foe: 'raider', foes: 13, foeBoss: 'josh', foeBossChance: 0.5 },
      { faction: 'witch', boss: 'ferryKnight', guards: 8, foe: 'raider', foes: 10, foeBoss: 'josh', foeBossChance: 0.5 },
    ],
    dens: { raider: [104, 68] },
    passing: ['hunter', 'warden', 'ronin'],
    spots: [{ name: '接應・港口碼頭', x: 215, y: 285 }, { name: '接應・外港街', x: 500, y: 240 }, { name: '接應・修道院後山', x: 470, y: 70 }, { name: '接應・南岸倉庫街', x: 270, y: 345 }],
    fronts: [{ name: '城外田園', sides: [[60, 176], [88, 204]] }, { name: '鹽沼', sides: [[156, 338], [184, 366]] }],
    keepout: [[297, 20, 108, 121]],
  },
  windpass: {
    big: true, convoy: ['witch', 'tribe'],
    routes: [[[576, 191], [239, 388]], [[582, 58], [57, 49]], [[576, 191], [25, 278]], [[239, 388], [582, 58]]],
    heavy: [
      { faction: 'witch', boss: 'leon', guards: 6, foe: 'tribe', foes: 14 },
      { faction: 'witch', boss: 'gatekeeper', guards: 6, foe: 'tribe', foes: 11 },
      { faction: 'witch', boss: 'ferryKnight', guards: 7, foe: 'tribe', foes: 10 },
      { faction: 'tribe', boss: 'stagArcher', guards: 10, foe: 'witch', foes: 10 },
    ],
    dens: { tribe: [508, 50], witch: [140, 190] },
    passing: ['josh', 'ironFist', 'warden', 'ronin'],
    spots: [{ name: '接應・倒木空地', x: 401, y: 60 }, { name: '接應・南嶺', x: 302, y: 318 }, { name: '接應・界河渡口', x: 445, y: 200 }, { name: '接應・荒廢林屋', x: 110, y: 350 }],
    fronts: [{ name: '邊境舊關前', sides: [[522, 164], [522, 204]] }, { name: '界河旁', sides: [[413, 182], [453, 182]] }],
    keepout: [[112, 90, 58, 80], [466, 142, 50, 62]],
  },
};

/**
 * 事件士兵的加成（乘在 enemy.js 的兵種數值上），裝備不變。elite 是精銳部隊；suppress 是鎮壓部隊（全面封鎖、重兵駐守），再多一層強化。
 *   name     名字前面加的字；badge 辨識用的外觀（troopBadge.js）：'cloth' 左肩的陣營色短披風（對比色寬條紋加徽記）、'plume' 陣營色羽飾
 *   reaction 反應時間、aimTime 瞄準時間、aimErr 準度誤差、windup 近戰前搖、gap 攻擊間隔（都是倍率，越小越強）
 *   dodge    至少有這個機率翻滾閃開玩家的攻擊
 *   hp       生命倍率
 *   quickShot 遠程看到敵人後，第一發幾秒射出，依武器種類分：gun 火槍、xbow 弩、bow 弓（不用反應與瞄準時間；之後的射擊照一般節奏）
 *   melee    拿近戰武器的人：dodge 翻滾機率、run 實際的奔跑速度（公尺／秒，不受盔甲重量影響）
 */
const TRAINED = { reaction: 0.6, aimTime: 0.75, aimErr: 0.55, windup: 0.85, gap: 0.75, dodge: 0.45 };
export const ELITE = {
  elite: { ...TRAINED, name: '精銳', badge: 'cloth' },
  suppress: { ...TRAINED, name: '鎮壓', badge: 'plume', hp: 1.5, quickShot: { gun: 0.2, xbow: 0.15, bow: 0.15 }, melee: { dodge: 0.7, run: PLAYER.sprint * 1.1 } },
};
/** 地圖強度表（difficulty.js）沒列的陣營在事件裡用的裝備等級，格式同 gear */
export const EVENT_GEAR = {
  regular: { tiers: [[3, 75], [4, 25]], captain: 4, weapon: 3, master: 0 },
  tribe: { tiers: [[2, 30], [3, 50], [4, 20]], captain: 4, weapon: 3, master: 0 },
  merchant: { tiers: [[2, 55], [3, 40], [4, 5]], captain: 4, weapon: 3, master: 0 },
};

/** 隊伍組成（兵種 id，第一個是隊長）；人數比清單多時從第二個開始循環 */
export const SQUADS = {
  witch: ['captain', 'musketeer', 'swordsman', 'crossbowman', 'swordsman', 'musketeer'],
  regular: ['captain', 'musketeer', 'swordsman', 'musketeer', 'swordsman'],
  tribe: ['captain', 'crossbowman', 'swordsman', 'crossbowman', 'musketeer'],
  raider: ['captain', 'musketeer', 'bandit', 'swordsman', 'musketeer', 'crossbowman'],
  merchant: ['captain', 'musketeer', 'swordsman', 'crossbowman'],
};

/**
 * CONVOY 車隊：guards 一般車隊的人數、nightGuards 黑商夜運的人數、ferryGuards 柳渡村的人數；pace 前進速度（公尺／秒）；
 *   limit 最久走多久，haul 貨車被搶走後至少再給多久拉回去；linger 護衛全滅後地圖再標多久；
 *   ambush 遇伏擊的機率、at 伏擊點在路線的幾成、trigger 貨車多近時動手、off 離路多遠；tidy 贏家整理多久再拉車走；
 *   leash 奧德溫、艾德蒙和手下押送時，只理會離車隊這麼近的敵人（玩家不受限）；
 *   relief 打贏的一方叫人補齊倒下的：從離貨車 far 公尺以上的地方跑來（pace），最多等 limit 秒；
 *   claim 護衛在伏擊前就全滅時，伏擊方趕去搶貨車的速度
 * WAGON 貨車：pry 撬開要按住多久；guard 護衛在這個距離內不能撬；noise 撬車的聲音多遠聽得到、every 每隔多久一聲；park 停多久後變成掩體
 */
export const CONVOY = { guards: [6, 8], nightGuards: [4, 5], ferryGuards: [6, 6], pace: 1.3, limit: 1080, haul: 600, linger: 180, ambush: 0.8, at: [0.4, 0.6], trigger: 26, off: [10, 20], tidy: 60, leash: 30, relief: { far: 70, pace: 4, limit: 120 }, claim: 3 };
export const WAGON = { pry: 8, guard: 25, noise: 40, every: 1.6, park: 2.5 };

/** exitShut 暫時封閉多久、永久關閉與另開新點的機率；far 不選離玩家這麼近的；keep 至少留幾處不用鑰匙的 */
export const EXIT_SHUT = { time: [180, 300], forever: 0.5, reopen: 0.5, far: 60, keep: 2 };
export const TEMP_EXIT = { time: 300 };
export const BOSS_PASS = { stay: 600, circle: 45, passers: 90 };
/** 渡鴉：人數、待多久、每一站離多遠 */
export const RAVENS = { count: [1, 3], stay: [300, 600], leg: [50, 140], pace: 4.2 };
/** 白渡鴉：來幾名（各從一個角落）、多久重新找最近的人、走不到的人多久後再試 */
export const WHITE_HUNT = { count: 3, every: 1, skip: 60, pace: 4.6, stall: 20 };

/**
 * LOCKDOWN 全面封鎖：time 關多久、squads 幾隊、size 每隊幾人、hear 聽到玩家開槍會來查看的距離、leg 每隊換地點的距離
 * SIGHTING 搜索隊在地圖上的大概位置：every 幾秒更新一次、off 最多偏差多遠、r 圓圈半徑
 * GARRISON 重兵駐守：time 多久、size 每處幾人（另外再加一名盾兵）、crate 軍需箱離撤離點多遠 [最近, 最遠]（撤離圈半徑 2.6，要留到站在箱子旁也不會撤離）
 * ARMY 大軍壓境：lanes 幾隊、size 每隊幾人、gap 隊距、step 每次往前推多遠、pace 速度、limit 最久多久、
 *   wait 落後太久就不等了、aid 旁邊的隊伍來支援多久、hear 多遠的聲音才會理會、detour 路太繞就放棄這一段
 * CLASH 邊境衝突：size 每邊幾人、more 人數先掉到 half 以下的一方增援幾人、stare 對峙多久、gather 最久等多久集合、clean 贏家留多久、
 *   limit 開打後最久多久
 */
export const SIGHTING = { every: 8, off: 8, r: 18 };
export const LOCKDOWN = { time: 300, squads: 4, size: 5, hear: 150, leg: [40, 170] };
export const GARRISON = { time: 600, size: 4, crate: [5, 9] };
/**
 * GARRISON_POST 守軍的守點範圍（公尺，從撤離點量）：range 對手沒動手時，走進這麼近才上前，自己離開這麼遠就退回；slack 對手要再退出多遠才停止追；
 *   back 退到這麼近才算歸位；cover 被看不到的人打時，找掩體的範圍；wait 看不到人多久後回崗位（秒）
 */
export const GARRISON_POST = { range: 12, slack: 2, back: 6, cover: 10, wait: 10 };
/** 駐守的盾兵：和渡口盾兵同一套打法（data/ferryKnight.js），生命等再乘 ELITE.suppress。keep 走到離對手多近才停：會一路貼上去用盾推人 */
export const GARRISON_SHIELD = { ...FERRY_GUARDS.shield, name: '盾兵', keep: 1.3 };
/**
 * 近戰兵躲在盾兵背後推進：behind 離盾兵背後多遠、side 兩人以上時左右錯開多少、
 *   out 盾兵離對手這麼近就衝出去、self 對手離自己這麼近也直接打、near、wait 盾兵在這個距離內幾秒還追不上（對手邊退邊打、或走不到）也衝出去、back 對手拉開到離盾兵這麼遠就躲回去、far 離盾兵太遠就不躲了
 */
export const SHELTER = { behind: 1.5, side: 0.7, out: 7, self: 4, near: 12, wait: 3, back: 16, far: 25 };
export const ARMY = { lanes: 10, size: 5, gap: 40, step: 40, pace: 3.2, limit: 720, wait: 30, aid: 25, hear: 40, detour: 170 };
export const CLASH = { size: 15, more: 5, half: 7, stare: 30, gather: 100, clean: 180, limit: 600 };

const guns = (suffix, w, min, max) => gunAmmo(suffix).map((id) => [id, w, min, max]);
const GEMS = [['ruby', 3, 1, 1], ['mithril_bar', 3, 1, 1], ['gold', 3, 1, 1]]; // 高價小物
/** 後續獎勵的掉落表（格式同 containers.js 的 rolls、loot）。貨車的貨一個人搬不完 */
export const CARGO = {
  // 獵巫者：武器、盔甲、符文
  witch: { rolls: [13, 17], entries: [
    ['longsword', 5, 1, 1], ['rapier', 4, 1, 1], ['warhammer', 4, 1, 1], ['greatsword', 3, 1, 1], ['musket', 5, 1, 1], ['carbine', 5, 1, 1], ['rifle', 4, 1, 1], ['crossbow', 5, 1, 1],
    ['duelpistol', 1.2, 1, 1], ['lightrifle', 1.2, 1, 1], ['heavyxbow', 1.2, 1, 1],
    ['witch_coat', 5, 1, 1], ['witch_cuirass', 5, 1, 1], ['witch_helm', 5, 1, 1], ['witch_judge', 2, 1, 1], ['helm_visor', 2.5, 1, 1],
    ['blank_silver', 10, 1, 3], ['rune_ink', 7, 1, 2], ['rune_echo', 1.2, 1, 1], ['rune_wall', 1.2, 1, 1], ['rune_reveal', 1.2, 1, 1], ['rune_brand', 1.2, 1, 1], ['rune_mend', 1.2, 1, 1], ['rune_blink', 1.2, 1, 1],
    ['medal', 6, 1, 2], ['letter', 4, 1, 1], ['mod:3', 4, 1, 1], ['kit_fine', 4, 1, 1],
    ['nails', 4, 3, 6], ['candles', 4, 1, 3], ['rope', 3, 1, 2], ['hinges', 3, 1, 3], ['chain', 3, 1, 1], ['iron_bar', 3, 1, 1], ['lamp_oil', 3, 1, 1], ['old_book', 3, 1, 1], ['scalpel', 2, 1, 1], ['sulfur', 2, 1, 3],
  ] },
  // 獵團：弓、皮甲、稀有雜物
  tribe: { rolls: [13, 17], entries: [
    ['birchbow', 6, 1, 1], ['longbow', 5, 1, 1], ['recurve', 5, 1, 1], ['warbow', 4, 1, 1], ['windlassxbow', 4, 1, 1], ['antlerbow', 1.5, 1, 1], ['leafspear', 4, 1, 1], ['birchgun', 4, 1, 1],
    ['tribe_hide', 5, 1, 1], ['tribe_bone', 5, 1, 1], ['tribe_horn', 5, 1, 1], ['tribe_warden', 2, 1, 1], ['tribe_antler', 2, 1, 1],
    ['arrow_bodkin', 6, 10, 20], ['arrow_steel', 2, 8, 14], ['amber', 9, 1, 2], ['leather', 8, 3, 5], ['herbs', 6, 3, 5], ['candlestick', 4, 1, 1], ['ruby', 2, 1, 1], ['mithril_bar', 1.5, 1, 1], ['kit_fine', 4, 1, 1],
    ['salt', 5, 2, 4], ['rope', 5, 1, 2], ['candles', 4, 1, 3], ['cloth_bolt', 4, 1, 1], ['planks', 3, 1, 1], ['tool_file', 3, 1, 1],
  ] },
  // 黑商夜運：走私品
  merchant: { rolls: [10, 14], entries: [
    ['smuggler_coin', 14, 2, 5], ['spirits', 8, 1, 1], ['tobacco', 8, 3, 5], ['sea_chart', 5, 1, 1], ['letter', 5, 1, 1], ['pocketwatch', 6, 1, 1], ['candlestick', 5, 1, 1], ['ruby', 2.5, 1, 1], ['gold', 1.5, 1, 1],
    ['tuberifle', 4, 1, 1], ['revolverrifle', 4, 1, 1], ['pepperbox', 4, 1, 1], ['assassinxbow', 4, 1, 1], ['silentgun', 2, 1, 1], ['repeater', 4, 1, 1],
    ['merchant_padded', 4, 1, 1], ['armor_vest', 2, 1, 1], ['merchant_visor', 2, 1, 1], ['mod:3', 7, 1, 1], ['mod:4', 1, 1, 1],
    ['salt', 5, 2, 4], ['cloth_bolt', 4, 1, 1], ['lamp_oil', 4, 1, 1], ['distiller', 3, 1, 1], ['lamp', 3, 1, 1],
  ] },
  // 大軍的輜重車：彈藥、藥品、軍用裝備
  army: { rolls: [16, 20], entries: [
    ...guns('_ap', 4, 12, 24), ...guns('_steel', 1, 8, 16), ...guns('_breach', 0.4, 5, 10), ['bolt_bodkin', 5, 10, 18], ['bolt_ap', 1.5, 8, 14], ['bolt_breach', 1, 5, 10],
    ['kit_basic', 8, 1, 1], ['kit_fine', 6, 1, 1], ['kit_leather', 2, 1, 1], ['kit_roll', 0.6, 1, 1], ['kit_chest', 0.4, 1, 1], ['suture', 4, 1, 2], ['powder_keg', 4, 1, 1],
    ['potion_regen', 0.5, 1, 1], ['potion_iron', 0.5, 1, 1], ['potion_haste', 0.5, 1, 1], ['potion_focus', 0.5, 1, 1], ['potion_revive', 0.25, 1, 1],
    ['rifle', 5, 1, 1], ['musket', 5, 1, 1], ['officerpistol', 4, 1, 1], ['greatsword', 4, 1, 1], ['heavyxbow', 1.5, 1, 1], ['wallgun', 1, 1, 1],
    ['army_infantry', 6, 1, 1], ['helm_iron', 6, 1, 1], ['armor_plate', 2, 1, 1], ['army_helm', 2.5, 1, 1], ['bag_march', 3, 1, 1], ['paybag', 5, 1, 1],
  ] },
  // 駐守與邊境衝突的軍需箱
  supply: { rolls: [5, 7], entries: [
    ...guns('_ap', 3.3, 10, 20), ...guns('_steel', 0.75, 6, 12), ['bolt_bodkin', 4, 8, 16], ['bolt_ap', 1.5, 6, 12], ['arrow_bodkin', 2, 6, 12], ['arrow_steel', 2, 6, 12],
    ['kit_fine', 7, 1, 1], ['kit_leather', 2, 1, 1], ['kit_roll', 0.6, 1, 1], ['kit_chest', 0.4, 1, 1], ['kit_basic', 8, 1, 1], ['rifle', 3, 1, 1], ['officerpistol', 3, 1, 1], ['army_infantry', 4, 1, 1], ['helm_iron', 4, 1, 1], ['army_helm', 1.5, 1, 1], ['armor_plate', 1, 1, 1],
    ['paybag', 5, 1, 1], ['medal', 5, 1, 2], ['mod:3', 4, 1, 1],
  ] },
};
/** 重兵車隊在 CARGO 之外多給的：紫色配件一個、高價小物一個，再從紫色武器、紫色盔甲、高價小物抽一件（三類機率相同，權重各合計 9） */
const heavyCargo = (gear) => [{ rolls: [1, 1], entries: [['mod:4', 1, 1, 1]] }, { rolls: [1, 1], entries: GEMS }, { rolls: [1, 1], entries: [...gear, ...GEMS] }];
export const HEAVY_CARGO = {
  witch: heavyCargo([['heavyxbow', 3, 1, 1], ['lightrifle', 3, 1, 1], ['duelpistol', 3, 1, 1], ['witch_heavy', 4.5, 1, 1], ['witch_mask', 4.5, 1, 1]]),
  tribe: heavyCargo([['antlerbow', 9, 1, 1], ['tribe_stag', 4.5, 1, 1], ['tribe_crown', 4.5, 1, 1]]),
};

/**
 * 特殊事件模擬器的清單：每張地圖的每種事件，variants 是可選的形式（交給事件的 variant），clock 是開始的時刻，spawn 玩家起點
 */
const SIM_VARIANTS = {
  army: [['曼斯頓正規軍', { faction: 'regular' }], ['格森斯獵團', { faction: 'tribe' }]],
  exitShut: [['暫時封閉', { mode: 'temp' }], ['永久換點', { mode: 'move' }]],
  raven: [['一名', { count: 1 }], ['三名', { count: 3 }]],
};
const SIM_NOTE = {
  convoy: '貨車走固定路線，護衛不會主動找你。', heavyConvoy: '中段會遇到伏擊，兩邊打完後贏家把貨車拉走。', whiteRaven: '三名各從一個角落進場，走向最近的人，不會離開。他們還在時是血色長夜。',
  lockdown: '撤離點全部關閉，四隊士兵到處搜索，槍聲會引他們過來。', garrison: '撤離點照常開放，但每處都有精銳守著一箱軍需品。', army: '十隊人從地圖一側平行推進到另一側。', clash: '兩軍對峙後開打，不靠近就不會被當成目標。',
};
const variantsOf = (id, map) => {
  if (id === 'convoy') return [...map.convoy.map((f) => [{ witch: '獵巫者', tribe: '格森斯獵團' }[f], { faction: f }, 12]), ['黑商夜運', { faction: 'merchant' }, 23]];
  if (id === 'heavyConvoy') return map.heavy.map((h, i) => [`${{ witch: '獵巫者押送', tribe: '獵團押送' }[h.faction]}${h.boss ? `・${BOSS_NAMES[h.boss]}` : ''}`, { heavy: i }]);
  if (id === 'bossPass') return map.passing.map((boss) => [{ hunter: '杭特', josh: '賈許', ironFist: '鐵拳', warden: '費里', ronin: '利西昂' }[boss], { boss }]);
  if (id === 'clash') return map.fronts.map((f, i) => [f.name, { front: i }]);
  return SIM_VARIANTS[id] ?? [['開始', {}]];
};
export function eventSimList() {
  return Object.entries(MAP_EVENTS).flatMap(([map, def]) => [...def.small ?? SMALL_EVENTS, ...def.big ? BIG_EVENTS : []].map((id) => ({
    kind: 'random', id, map, name: EVENTS[id].name, note: SIM_NOTE[id] ?? '',
    starts: variantsOf(id, def).map(([name, variant, clock]) => ({ name, setup: { spawn: null, variant, clock: clock ?? (EVENTS[id].day === 0 ? 23 : 12) } })),
  })));
}
