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
 * LOCAL_EVENTS 每種事件：name 名稱、icon 地圖圖示（ui/mapInk.js 的 ICONS）、tone 地圖標記顏色（'danger' 紅、'chance' 金）、hint 靠近時的那一行字、note 模擬器的說明
 * LOCAL_MAPS 每張地圖：kinds 會發生哪幾種；foes 狹路相逢的兩方；wagon、courier、bounty 可能是哪些陣營（獵團對玩家中立，不當要犯）；
 *   easy 新手圖：人數減半、戰利品降一級、熟人不邀請打 Boss
 */
export const LOCAL = { every: [240, 480], first: 2, max: 3, wake: 150, wait: 600, far: 150, apart: 120, exit: 60, boss: 60, edge: 12, open: 4, hush: 480, clear: 60, sim: [90, 130] };

export const LOCAL_EVENTS = {
  standoff: { name: '狹路相逢', icon: 'swords', tone: 'danger', hint: '附近有兩隊人馬正在對峙', note: '兩個死敵陣營各六人，對峙兩分鐘後開打。先有人倒下就會提早動手，贏家搜刮完離開。' },
  scavenger: { name: '滿載的拾荒者', icon: 'basket', tone: 'chance', hint: '附近有個拾荒者背著滿滿一簍東西', note: '他看到你就逃。三分鐘後傭兵會來搶背簍，搶到就往撤離點走。柳渡村沒有傭兵來搶。' },
  stranded: { name: '拋錨的貨車', icon: 'cartBroken', tone: 'chance', hint: '附近有輛貨車壞在路上', note: '只有少數人留守。四分鐘後車主帶人回來，修三分鐘後把車拉走。' },
  courier: { name: '趕路的信差', icon: 'letter', tone: 'chance', hint: '附近有信差經過', note: '帶著四名護衛，途中休息兩次。身上必有一把藍色鑰匙，不一定是這張地圖的。' },
  bounty: { name: '懸賞要犯', icon: 'tent', tone: 'danger', hint: '附近有懸賞要犯紮營', note: '要犯比一般隊長耐打、反應更快，帶著五名手下。身上有賞金袋與一件藍色武器或配件。' },
  friends: { name: '奧托的熟人', icon: 'feather', tone: 'chance', hint: '附近有奧托的熟人，帽子上插著藍羽毛', note: '一到三人。要物資、打聽消息、同行（單人才有）、一起打 Boss（有時才有），只能選一項。' },
};

export const LOCAL_MAPS = {
  ferry: { easy: true, kinds: ['scavenger', 'stranded', 'friends'], wagon: ['witch'] },
  harbor: {
    kinds: ['standoff', 'scavenger', 'stranded', 'courier', 'bounty', 'friends'],
    foes: [['merchant', 'witch'], ['witch', 'raider'], ['raider', 'regular']],
    wagon: ['merchant', 'witch'], courier: ['merchant', 'witch'], bounty: ['raider', 'merchant', 'witch'],
  },
  windpass: {
    kinds: ['standoff', 'scavenger', 'stranded', 'courier', 'bounty', 'friends'],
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
export const COURIER_KEYS = Object.keys(KEYS).filter((id) => KEYS[id].rarity === 3);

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
export const COURIER_BAG = { pack: 'bag_courier', table: { rolls: [2, 3], entries: [['tobacco', 3, 1, 3], ['candles', 3, 1, 2], ['old_book', 3, 1, 1], ['kit_basic', 3, 1, 1], ['smuggler_coin', 2, 1, 1]] } };

// ---------- 奧托的熟人 ----------
/**
 * hp 每個熟人的生命（一般傭兵是抽體格）；feather 帽子上羽毛的顏色（和玩家的藍衣相近）；sizes 人數的權重 { 人數: 權重 }；moving 一開始就在趕路的機率
 * arms 每個人帶什麼武器 { 人數: [第一人, 第二人, …] }：both 一把遠程加一把近戰、ranged 一定是遠程、null 隨機
 * swap 帶兩把的人何時換手（公尺）：draw 對手靠這麼近就拔近戰武器、empty 沒子彈時放寬到這麼近、sheath 離這麼遠換回遠程；unseen 看不到對手幾秒就換回遠程、time 換好到能出手、lock 換過之後多久才能再換（秒）
 * heavy 其中一人穿 5 級甲的機率 [單人, 兩人以上]；time 沒有同行時待多久 [最短, 最長]
 * notice、forget 玩家走進這麼近他們會停下來、離開這麼遠才繼續做自己的事
 * patience 平時 [幾下]、交戰中 [幾下] 誤傷就翻臉，forgive 這麼久沒再打到就不計較；打死人一定翻臉
 * shun 打死過熟人之後，幾局不再遇到；share 共享視野的距離（中間不能隔牆）
 * hunt 一起打 Boss：chance 邀請的機率、range 只挑多遠內的 Boss、limit 最多多久、wait 玩家離這麼遠就停下來等、patience 等多久、lost 超過這麼遠也算跟丟、
 *   engage 離 Boss 多近算開打、share 玩家要造成多少比例的傷害才算一起打贏、loot 搜 Boss 要多久、lootLimit 最久占著屍體多久
 * evade 閃避（翻臉前才有，翻臉後同一般傭兵）：察覺到的攻擊一定閃，而且打斷手上的事，次數與冷卻同玩家。early 沒有無敵的閃避多提前多久（秒）、margin 近戰多退多遠（公尺，對手會往前踏），
 *   skills 每人從這幾種位移抽一種、redGap 離地上的紅色範圍多遠才算安全、redRun 跑這麼多秒內出得去就用跑的，否則用閃避
 * escort 同行：time 多久後告別、beside 玩家走動時他走在旁邊的位置 [往前, 往側]、lost 玩家離這麼遠、patience 這麼久就離去、loot 玩家離他多近他才去搜、claim 沒在打架時，他打倒的屍體最多幫他留多久、
 *   regroup 玩家避戰走遠時，他放下對手繞路去找玩家：calm 玩家多久沒攻擊算避戰、far 離多遠開始、near 走到多近算會合、repath 多久重新找路、retry 找不到路時多久後再試（秒），
 *     danger 繞開看過的敵人 [[多近（公尺）, 路線成本倍率], …]
 *   stroll 玩家停下時在周圍閒晃：near 離玩家多遠 [近, 遠]、pause 走到之後停多久 [最短, 最長]、pace 走路速度的倍率；still 玩家停下多久才開始晃
 */
export const FRIENDS = {
  hp: 110, feather: 0x3f93c4, sizes: { 1: 40, 2: 30, 3: 30 }, moving: 0.5, heavy: [0.1, 0.25],
  arms: { 1: ['both'], 2: ['both', 'ranged'], 3: ['ranged', 'ranged', null] },
  swap: { draw: 4.5, empty: 8, sheath: 10, unseen: 1.2, time: 0.35, lock: 0.8 },
  time: [360, 480], notice: 10, forget: 14,
  patience: [2, 4], forgive: 20, shun: 5, share: 16,
  hunt: { chance: 0.5, range: 300, limit: 900, wait: 25, patience: 20, lost: 60, engage: 40, share: 0.1, loot: 6, lootLimit: 60 },
  evade: { skills: ['roll', 'dash', 'step'], early: 0.05, margin: 0.6, redGap: 0.4, redRun: 0.3 },
  escort: { time: [300, 480], beside: [3, 2.5], lost: 60, patience: 20, loot: 30, claim: 20,
    regroup: { calm: 4, far: 22, near: 8, repath: 0.8, retry: 5, danger: [[18, 3], [10, 10]] },
    stroll: { near: [3, 7], pause: [1.5, 4], pace: 0.5, still: 0.8 } },
};
/**
 * 邀你打 Boss 的那幾隊的身手，裝備與生命不變：
 *   react 反應與進入戒備的時間、aim 瞄準時間（倍率）
 *   strafe 瞄準、等上膛時橫移的速度（走路的幾倍）、turn 多久換一次方向 [最短, 最長]；cover 裝填或治療時找多近的掩體躲（公尺）
 *   heal 生命剩幾成以下就躲起來用藥、rest 一次最多躲幾秒；stand 從離 Boss 多遠、看得到他的地方開打 [最近, 最遠]
 */
export const HUNT_DRILL = { react: 0.5, aim: 0.6, strafe: 0.8, turn: [0.4, 0.9], cover: 12, heal: 0.6, rest: 7, stand: [14, 22] };
/** 不邀你打的 Boss：杭特從 100 公尺外狙擊，他們走不到面前 */
export const HUNT_SKIP = ['hunter'];
export const FRIEND_NAMES = ['柯林', '多恩', '布蕾妲', '赫夫', '伊芙', '馬提亞', '奈爾', '蘿莎', '尤根', '提爾達'];
/** 向他們要物資時送的，另外加一份玩家手上武器的彈藥 ammo 發 */
export const FRIEND_GIFT = { ammo: 12, table: { rolls: [2, 3], entries: [['kit_basic', 5, 1, 1], ['kit_fine', 1, 1, 1], ['suture', 3, 1, 1], ['tobacco', 2, 1, 2]] } };

/** 台詞。{boss}、{news} 會換成名稱與方位；每組隨機挑一句（邀請是逐頁） */
export const FRIEND_LINES = {
  gift: ['奧托常提起你。這點東西拿去用，別跟我們客氣。', '藍衣服的，你就是奧托說的那個人吧？多帶個藥包，總會用到。', '自己人。東西不多，拿著，路上小心。'],
  news: ['我們剛從那邊過來。{news}，我替你標在地圖上了。', '有件事你或許用得上：{news}。地圖拿來，我標給你看。'],
  hunt: ['我們正要去收拾{boss}。多一個人多一分把握，要不要一起來？', '規矩先說好：誰砍下最後一刀，東西就歸誰。是我們的，就讓我們先挑，剩下的給你。', '跟緊一點。等太久，我們就自己上了。'],
  huntAlone: ['我正要去收拾{boss}。多一個人多一分把握，要不要一起來？', '規矩先說好：誰砍下最後一刀，東西就歸誰。是我的，就讓我先挑，剩下的給你。', '跟緊一點。等太久，我就自己上了。'],
  escort: ['反正順路，陪你走一段吧。奧托的朋友就是我的朋友。', '只有一件事：我打倒的，讓我先搜。'],
};

/** 特殊事件模擬器的清單，格式見 eventSim.js */
const start = (name, variant = {}) => ({ name, setup: { spawn: null, variant, clock: 12 } });
const FRIEND_STARTS = [start('單人'), start('單人，穿 5 級甲', { heavy: true }), start('兩人', { size: 2, invite: false }), start('三人，正在趕路', { size: 3, moving: true, invite: false })];
const FRIEND_HUNTS = [start('單人，邀你打 Boss', { size: 1, invite: true }), start('三人，邀你打 Boss', { size: 3, invite: true })];
FRIEND_STARTS.slice(0, 2).forEach((s) => Object.assign(s.setup.variant, { size: 1, invite: false }));
export const localSimList = () => Object.entries(LOCAL_MAPS).flatMap(([map, { kinds, easy }]) => kinds.map((id) => ({
  kind: 'random', id, map, name: LOCAL_EVENTS[id].name, note: `${LOCAL_EVENTS[id].note}（正式戰局要走近才會發生）`,
  starts: id === 'friends' ? [...FRIEND_STARTS, ...(easy ? [] : FRIEND_HUNTS)] : [start('開始')],
})));
