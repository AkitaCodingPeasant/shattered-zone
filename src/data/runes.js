/**
 * 符文：刻在符文銀片上，插進符文手環（每個角色都有，3 格，Z／X／C 施放）。
 * 銀片是背包物品（items.js 裡 rune 欄位指向這裡的 id）；施放消耗魔力，沒有冷卻（cd 預設 0）。
 *
 * type：施放方式
 *   leap   跳躍落點（震地擊）：按鍵瞄準、左鍵確認，揮砍／翻滾中確認會等動作結束才起跳
 *   blink  瞬移落點（閃現）：同上
 *   point  地面落點（回聲、石壁）：按鍵瞄準、左鍵確認，立即生效
 *   target 鎖定敵人（烙印）：按鍵瞄準，滑鼠移到看得到的敵人上，左鍵確認
 *   self   自身（探知、癒合、召喚護符）：按下直接施放
 *   volley 齊射（守將號角）：按鍵瞄準、左鍵確認，吹號後身後的幻影槍手朝施放時的準星位置開火
 *   charge 直線衝撞（蠻牛衝撞）：按鍵瞄準方向、左鍵確認，蓄力後衝出，途中朝滑鼠微調方向
 *
 * quake 震地擊：往滑鼠方向起跳，在 range 內落在滑鼠位置，超過就落在 range 處。
 *   可越過矮掩體、可上下跨越高度層；牆與窗戶擋得住（只能落在前面）。
 *   落地對 radius 內、同一高度（差不到兩層）的目標造成傷害（中心 dmgCenter → 邊緣 dmgEdge）與擊退、硬直。
 *   掩體不擋震波、沒有爆擊。滯空時近戰打不到，子彈、箭仍打得到。
 */
import { hideEntries } from '../core/util.js';

const SUMMON_MANA = 50;
const SUMMON_DURATION = 30;
export const SUMMON_RUNES = Object.fromEntries(Object.entries({
  josh: '賈許', ironFist: '鐵拳', hunter: '杭特', leon: '焚風小隊', ronin: '浪人',
}).map(([bossSummon, name]) => [`summon_${bossSummon}`, {
  name: `召喚${name}`, type: 'self', bossSummon, mana: SUMMON_MANA, dur: SUMMON_DURATION,
  desc: `召喚${bossSummon === 'leon' ? '里昂與五名焚風隊員' : name}加入玩家隊伍 ${SUMMON_DURATION} 秒。召喚盟友會主動攻擊敵人。`,
}]));

export const RUNES = {
  ...SUMMON_RUNES,
  quake: {
    name: '震地擊', type: 'leap',
    desc: '往滑鼠方向躍起砸地，落點周圍的敵人受到傷害並被震退。可越過矮掩體、跳上跳下高低差，牆與窗戶擋得住。',
    mana: 35, cd: 0,
    range: 8, radius: 2.5,
    dmgCenter: 45, dmgEdge: 25,
    knock: 1.6, stagger: 0.6,
    air: 0.45,     // 滯空秒數（固定，跳得遠就飛得快）
    arc: 1.6,      // 拋物線最高點（公尺，畫面用）
    noise: 25,
  },
  echo: {
    name: '回聲', type: 'point',
    desc: '在落點製造一聲巨響（不受牆阻擋），範圍內的敵人會過去查看。用來引開守衛或把敵人引進埋伏。',
    mana: 20, cd: 0,
    range: 22,     // 最遠施放距離
    radius: 14,    // 聽到聲音的範圍（圈內的敵人會過去查看）
  },
  wall: {
    name: '石壁', type: 'point',
    desc: '在落點升起一段 3 公尺長的矮石牆，維持 12 秒。規則和矮掩體一樣：擋路、擋子彈、不擋視線，貼著才射得穿。',
    mana: 40, cd: 0,
    range: 10,
    length: 3,     // 格數（垂直於施放方向）
    dur: 12,
  },
  reveal: {
    name: '探知', type: 'self',
    desc: '4 秒內周圍 30 公尺的敵人都描上紅色輪廓，隔著牆也看得到。',
    mana: 30, cd: 0,
    radius: 30, dur: 4,
  },
  brand: {
    name: '烙印', type: 'target',
    desc: '標記一名看得到的敵人 10 秒：你的遠程攻擊打中他一律算爆擊，可以射穿掩體、無視高低差。',
    mana: 25, cd: 0,
    range: 32, dur: 10,
    pick: 1.6,     // 滑鼠離敵人多近算選中（公尺）
  },
  mend: {
    name: '癒合', type: 'self',
    desc: '6 秒內慢慢回復 35 HP，受到傷害就中斷。',
    mana: 50, cd: 0,
    heal: 35, dur: 6,
  },
  // Boss 遺物（鐵拳克西桑特）：他的直線衝撞
  charge: {
    name: '蠻牛衝撞', type: 'charge',
    desc: '蓄力 0.25 秒後朝滑鼠方向衝出 10 公尺，途中可以微調方向。撞到敵人造成 40 傷害並大幅震退；撞到牆會讓自己暈眩 1.2 秒。',
    mana: 35, cd: 0,
    range: 10,
    windup: 0.25,  // 蓄力秒數（站著不動）
    speed: 14,     // 衝刺速度（公尺／秒）
    turnRate: 1.2, // 往滑鼠方向修正的速度（弧度／秒）
    damage: 40, knock: 2.6, stagger: 0.8,
    stun: 1.2,     // 撞牆暈眩秒數
    noise: 18,
  },
  // Boss 遺物（鐵閘・奧德溫）：他的下令齊射。gap 幻影左右間隔，back 站在身後多遠，ripple 每發晚多久
  volley: {
    name: '守將號角', type: 'volley',
    desc: '吹號 0.6 秒，四名幻影火槍手在你身後現身，朝施放時的準星位置齊射，每發 35 傷害、穿甲 3。會被盔甲和掩體擋下，號角聲會驚動 40 公尺內的敵人。',
    mana: 40, cd: 0,
    range: 40,
    windup: 0.6, shots: 4, ripple: 0.05,
    damage: 35, pen: 3,
    gap: 1.1, back: 1.2,
    noise: 40,
  },
  blink: {
    name: '閃現', type: 'blink',
    desc: '瞬間移動到滑鼠方向最遠 6 公尺處。穿不過牆、窗戶與掩體，也過不了兩層以上的高低差（一層可以）。',
    mana: 30, cd: 0,
    range: 6,
    noise: 6,
  },
};
hideEntries(RUNES, (r) => r.bossSummon); // 召喚是開發者用的：RUNES[id] 拿得到，但列舉不到（見 items.js 的 DEV_ITEM_IDS）

/**
 * 刻印：近戰武器專用的符文（刻印銀片，可拆裝），每把近戰武器一格，拿著那把武器按 Q 施放，消耗魔力。
 * weapons：可以刻在哪些武器上
 *
 * wave 劍氣：前搖後朝滑鼠方向揮出一道貫穿的斬波。牆擋得住、掩體擋不住，只打同一高度（差不到兩層）。
 * flow 連舞：dur 秒內，每次揮砍打出後隔 delay 秒，自動再補一道相同的藍色斬擊，傷害是原本的 echo 倍，沒有擊退和硬直。
 * breach 破陣：前搖後沿鎖定的方向在 rush 秒內衝 range 公尺，路上的人往前撞退 shove 公尺、硬直 shoveStagger 秒，沒有傷害；
 *   停下時旋斬一圈（radius 半徑，damage、knock、stagger 是旋斬的），spin 是轉一圈的秒數，包含在 recover 收招裡。
 * fixed：武器內建（物品的 fixedEngrave），沒有對應的銀片，拆不下來也拿不到。
 */
export const ENGRAVES = {
  wave: {
    name: '劍氣', weapons: ['longsword'],
    desc: '揮出一道向前飛行 12 公尺、寬 2.2 公尺的斬波，貫穿路徑上所有敵人（傷害 40、擊退）。牆擋得住，掩體擋不住。',
    mana: 30,
    damage: 40, range: 12, speed: 24, width: 2.2,
    knock: 0.7, stagger: 0.35,
    windup: 0.14, recover: 0.3,
    noise: 8,
  },
  flow: {
    name: '連舞', weapons: ['longsword'],
    desc: '6 秒內，每次揮砍後 0.15 秒會再補上一道相同的藍色斬擊，傷害為原本的 35%，沒有擊退和硬直。',
    mana: 40,
    dur: 6, delay: 0.15, echo: 0.35,
  },
  breach: {
    name: '破陣', weapons: ['longsword'],
    desc: '往前衝刺 6 公尺，把路上的敵人往前撞退約 3.5 公尺，再於停下的位置揮劍旋斬一圈，半徑 3.2 公尺（傷害 55、擊退）。撞到牆或掩體會提早旋斬，旋斬牆擋得住，掩體擋不住。',
    mana: 45,
    range: 6, rush: 0.35,
    shove: 3.5, shoveStagger: 0.6,
    radius: 3.2, damage: 55, knock: 1, stagger: 0.4,
    windup: 0.15, spin: 0.2, recover: 0.45,
    noise: 8,
  },
  // 焚風的弩內建（fixed：沒有對應的銀片，拆不下來也拿不到）
  scout: {
    name: '探測箭', weapons: ['leon_crossbow'], fixed: true,
    desc: '朝準星射出一支探測箭，落點周圍 20 公尺成為探測區 5 秒：隔著牆也看得到區內敵人的紅色輪廓，走出區域就消失。',
    mana: 75,
    radius: 20, dur: 5,
    range: 40,     // 箭最遠飛多遠（公尺），落在準星處、撞牆提早落地
    speed: 45,     // 公尺／秒
  },
  // 風行長弓內建（game/fanShot.js）：凱隆的幻影站在施放的位置，windup 秒後出手。count 支箭在 sweep 秒內順時針依序射出，鋪滿 arc（弧度），只耗 arrows 支；maxHits 同一個人最多中幾支
  fan: {
    name: '扇射', weapons: ['still_bow'], fixed: true,
    desc: '召喚凱隆的幻影在你的位置現身，0.5 秒後朝施放時的準星方向順時針連射 9 支箭，張開約 90 度，每支傷害 28，只耗 1 支箭。同一個敵人最多中 2 支。',
    mana: 35,
    arrows: 1, count: 9, arc: Math.PI / 2, windup: 0.5, sweep: 0.2, maxHits: 2,
    damage: 28, speed: 45, range: 30,
  },
  // 聖劍．豔陽內建（game/sunfire.js）。gap 每道火柱間隔、fall 從天而降的秒數、damage 無視盔甲，大到任何人都一擊斃命
  sunfire: {
    name: '聖陽閃焰', weapons: ['sun_sword'], fixed: true,
    desc: '從天空降下火柱，由近到遠逐一轟擊視野內的所有敵人，一擊斃命，無視盔甲、掩體與高低差。視野內沒有敵人時不會施放。',
    mana: 100,
    gap: 0.12, fall: 0.14, damage: 99999, noise: 40,
  },
  // 以下兩個是武器自己的招式（strike：施放武器 cast 欄位那一段，傷害等數值在 meleeStats.js）
  thrust: {
    name: '突進貫刺', weapons: ['heron_spear'], fixed: true, strike: true,
    desc: '往前突進約 4.5 公尺，貫穿路上所有敵人並擊退。出手後不能轉向，刺空的收招很長。',
    mana: 30,
  },
  smash: {
    name: '破門重砸', weapons: ['gate_hammer'], fixed: true, strike: true,
    desc: '重砸把敵人打退約 3 公尺，撞上牆、柱子或掩體就暈眩 1.2 秒。Boss 不會被打退那麼遠，也不會撞暈。',
    mana: 30,
  },
};

export const MANA = { max: 100, regen: 4 }; // 魔力上限、每秒自然回復
export const RUNE_SLOTS = 3;
export const RUNE_KEYS = ['KeyZ', 'KeyX', 'KeyC'];
export const RUNE_KEY_NAMES = ['Z', 'X', 'C'];
export const ENGRAVE_KEY = 'KeyQ';
