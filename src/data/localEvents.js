import { ITEMS } from './items.js';
import { KEYS } from './keys.js';
import { CARGO } from './raidEvents.js';

/**
 * 區域事件：散在地圖各處、玩家走近才會發生的小事件。行為在 game/localEvents.js（刷新）和 game/localEventKinds.js（每種事件）。
 * 時間單位是秒，距離是公尺。影響全圖、會敲鐘的事件在 raidEvents.js。
 *
 * LOCAL
 *   every      每隔多久放一件 [最短, 最長]；first 開局先放幾件；max 待命加進行中最多幾件
 *   wake       玩家走到這麼近才開始：人這時才出現、開始計時
 *   wait       待命這麼久都沒人靠近就換地方
 *   far        放置時離玩家至少多遠；apart 事件彼此至少隔多遠；exit、boss 離撤離點、Boss 至少多遠
 *   edge       離地圖邊緣至少幾格；open 中心四周幾格內要是平坦的空地
 *   hush       大事件發生前這段時間起不再開始新的
 *   clear      開始時中心要離玩家這麼遠而且看不到，否則取消
 *   sim        模擬器把事件放在離玩家多遠的地方 [最近, 最遠]
 * LOCAL_EVENTS 每種事件：name 名稱、tone 地圖標記顏色（'danger' 紅、'chance' 金）、hint 靠近時的那一行字、note 模擬器的說明
 * LOCAL_MAPS 每張地圖：kinds 會發生哪幾種；foes 狹路相逢的兩方；wagon、courier、bounty 可能是哪些陣營（獵團對玩家中立，不當要犯）；
 *   easy 新手圖：人數減半、戰利品降一級
 */
export const LOCAL = { every: [240, 480], first: 2, max: 3, wake: 150, wait: 600, far: 150, apart: 120, exit: 60, boss: 60, edge: 12, open: 4, hush: 480, clear: 60, sim: [90, 130] };

export const LOCAL_EVENTS = {
  standoff: { name: '狹路相逢', tone: 'danger', hint: '附近有兩隊人馬正在對峙', note: '兩個死敵陣營各六人，對峙兩分鐘後開打。先有人倒下就會提早動手，贏家搜刮完離開。' },
  scavenger: { name: '滿載的拾荒者', tone: 'chance', hint: '附近有個拾荒者背著滿滿一簍東西', note: '他看到你就逃。三分鐘後傭兵會來搶背簍，搶到就往撤離點走。柳渡村沒有傭兵來搶。' },
  stranded: { name: '拋錨的貨車', tone: 'chance', hint: '附近有輛貨車壞在路上', note: '只有少數人留守。四分鐘後車主帶人回來，修三分鐘後把車拉走。' },
  courier: { name: '趕路的信差', tone: 'chance', hint: '附近有信差經過', note: '帶著四名護衛，途中休息兩次。身上必有一把藍色鑰匙，不一定是這張地圖的。' },
  bounty: { name: '懸賞要犯', tone: 'danger', hint: '附近有懸賞要犯紮營', note: '要犯比一般隊長耐打、反應更快，帶著五名手下。身上有賞金袋與一件藍色武器或配件。' },
};

export const LOCAL_MAPS = {
  ferry: { easy: true, kinds: ['scavenger', 'stranded'], wagon: ['witch'] },
  harbor: {
    kinds: ['standoff', 'scavenger', 'stranded', 'courier', 'bounty'],
    foes: [['merchant', 'witch'], ['witch', 'raider'], ['raider', 'regular']],
    wagon: ['merchant', 'witch'], courier: ['merchant', 'witch'], bounty: ['raider', 'merchant', 'witch'],
  },
  windpass: {
    kinds: ['standoff', 'scavenger', 'stranded', 'courier', 'bounty'],
    foes: [['tribe', 'witch'], ['witch', 'raider'], ['tribe', 'regular'], ['merchant', 'witch']],
    wagon: ['witch', 'tribe', 'merchant'], courier: ['merchant', 'witch', 'tribe'], bounty: ['raider', 'merchant', 'witch'],
  },
};

/**
 * STANDOFF 狹路相逢：size 每邊幾人、gap 兩隊相隔多遠、stare 對峙多久、time 整件事多久、limit 開打後最久多久、r 地圖上的圈
 * SCAVENGER 拾荒者：time 沒人來搶時待多久；run 逃跑速度（玩家奔跑 7.6、走路 5）；rob 傭兵幾秒後動身；reach 找多遠內的小隊；
 *   extra 附近沒有小隊時補進幾人（算在地圖的傭兵上限內）；grab 傭兵翻多久拿走背簍；limit 整件事最久多久；linger 背簍掉在地上後再標多久
 * STRANDED 貨車：guards 留守、crew 回來修車的人數（easyGuards、easyCrew 是新手圖）；back 幾秒後回來、fix 修多久、late 出發後這麼久還沒到就不等了、linger 沒人看守後再標多久
 * COURIER 信差：guards 護衛人數、leg 目的地離起點多遠、length 路線最長多長、time 走完全程的時間、stops 途中休息 [次數, 每次多久]、pace 走路速度的範圍
 * BOUNTY 要犯：size 含要犯共幾人、time 待多久、boost 要犯的強化（格式同 raidEvents.js 的 ELITE）
 */
export const STANDOFF = { size: 6, gap: 26, stare: 120, time: 480, limit: 240, r: 40 };
export const SCAVENGER = { time: 480, run: 6.2, rob: 180, reach: 200, extra: 2, grab: 4, limit: 600, linger: 120, r: 30 };
export const STRANDED = { guards: 2, crew: 5, easyGuards: 1, easyCrew: 3, back: 240, fix: 180, late: 240, linger: 120, r: 25 };
export const COURIER = { guards: 4, leg: [180, 320], length: 480, time: [390, 450], stops: [2, 45], pace: [0.9, 2] };
export const BOUNTY = { size: 6, time: 480, r: 30, boost: { reaction: 0.6, aimTime: 0.75, aimErr: 0.55, windup: 0.85, gap: 0.75, dodge: 0.45, hp: 1.6, name: '' } };
export const BOUNTY_NAMES = {
  raider: ['斷鼻・哈肯', '紅牙・莫丘', '燒屋人・羅加'],
  merchant: ['假秤・費農', '笑面・杜蘭', '夜船・柯薩'],
  witch: ['逃兵審判官・瓦里克', '鐵口・埃德加', '灰手・藍貝特'],
};

/** 信差可能帶的鑰匙：普通（藍色、不限次數）的那幾把，不限當前地圖 */
export const COURIER_KEYS = Object.keys(KEYS).filter((id) => !KEYS[id].devOnly && KEYS[id].rarity === 3);

// ---------- 戰利品（格式同 containers.js 的 rolls、loot）。除了拾荒者小機率的高價小物，都不出紫色 ----------
const BLUE_WEAPONS = ['rifle', 'repeater', 'greatsword', 'poleaxe', 'officerpistol', 'warbow', 'birchgun', 'leafspear', 'volleygun', 'revolverrifle', 'tuberifle', 'overunder', 'rapier', 'warhammer', 'pepperbox', 'assassinxbow'];
const GREEN_WEAPONS = ['musket', 'longbow', 'crossbow', 'longsword', 'spear', 'saber', 'stiletto', 'carbine', 'recurve', 'hatchet'];
/** 一件武器或配件，各半 */
const weaponOrMod = (weapons, grade) => ({ rolls: [1, 1], entries: [...weapons.map((id) => [id, 1, 1, 1]), [`mod:${grade}`, weapons.length, 1, 1]] });
const plain = (table, rolls) => ({ rolls, entries: table.entries.filter(([id]) => (id.startsWith('mod:') ? Number(id.slice(4)) : ITEMS[id].rarity) <= 3) });

export const PRIZE = weaponOrMod(BLUE_WEAPONS, 3);
/** 拾荒者的背簍：pack 背包、tables 每張表都抽、gem 出高價小物的機率 */
export const HAUL = {
  pack: 'bag_basket',
  gem: 0.15, gems: ['ruby', 'gold', 'mithril_bar'],
  tables: [
    { rolls: [6, 8], entries: [
      ['gears', 5, 1, 2], ['springs', 5, 1, 2], ['lock_core', 5, 1, 2], ['tool_wrench', 3, 1, 1], ['tool_drill', 3, 1, 1], ['blank_silver', 5, 1, 2], ['lamp', 4, 1, 1], ['distiller', 3, 1, 1], ['old_book', 3, 1, 1],
      ['tool_caliper', 3, 1, 1], ['rune_ink', 3, 1, 1], ['smuggler_coin', 4, 1, 2], ['medal', 3, 1, 1], ['amber', 3, 1, 1], ['pocketwatch', 3, 1, 1], ['candlestick', 2, 1, 1],
    ] },
    PRIZE,
  ],
};
export const EASY_HAUL = {
  pack: 'bag_basket',
  tables: [
    { rolls: [6, 8], entries: [
      ['nails', 4, 3, 6], ['hinges', 4, 1, 3], ['rope', 4, 1, 2], ['tool_hammer', 3, 1, 1], ['candles', 3, 1, 2], ['tobacco', 3, 2, 4], ['suture', 3, 1, 2],
      ['gears', 4, 1, 1], ['springs', 4, 1, 1], ['lamp', 3, 1, 1], ['tool_wrench', 3, 1, 1], ['distiller', 3, 1, 1], ['old_book', 2, 1, 1],
    ] },
    weaponOrMod(GREEN_WEAPONS, 2),
  ],
};
/** 拋錨的貨車：和車隊同一批貨，件數約一半、沒有紫色 */
export const strandedCargo = (faction, easy) => plain(CARGO[faction], easy ? [4, 6] : [6, 8]);
/** 信差的背包除了鑰匙以外的東西 */
export const COURIER_BAG = { pack: 'bag_courier', table: { rolls: [2, 3], entries: [['tobacco', 3, 1, 3], ['candles', 3, 1, 2], ['old_book', 3, 1, 1], ['bandage', 3, 1, 2], ['smuggler_coin', 2, 1, 1]] } };

/** 特殊事件模擬器的清單，格式見 eventSim.js */
export const localSimList = () => Object.entries(LOCAL_MAPS).flatMap(([map, { kinds }]) => kinds.map((id) => ({
  kind: 'random', id, map, name: LOCAL_EVENTS[id].name, note: `${LOCAL_EVENTS[id].note}（正式戰局要走近才會發生）`,
  starts: [{ name: '開始', setup: { spawn: null, variant: {}, clock: 12 } }],
})));
