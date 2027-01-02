import { hideEntries, randInt, pick } from '../core/util.js';

import { RUNES, ENGRAVES, SUMMON_RUNES } from './runes.js';
import { MODS, WEAPON_SLOTS, STAT_KEYS, FLAG_TEXT } from './mods.js';
import { ARMOR } from './armor.js';
import { repair, repairCost, wornValue } from './durability.js';
import { MELEE_ATTACKS, meleeAlt } from './meleeAttacks.js';
import { WEAPON_VARIANTS } from './weaponVariants.js';
import { DEV_KEY_IDS, KEYS } from './keys.js';
import { JUNK } from './junk.js';
import { CONTAINERS } from './containers.js';
import { MEDKITS, kitLeft, wearFoundKit } from './medkits.js';
import { POTIONS } from './potions.js';
import { STAG_TRAIL } from './stagArcher.js';
import { AMMO, CALIBER_IDS, OWN_AMMO, PEN_RARITY } from './ammo.js';

export const CAT_COLOR = { quest: '#e8c470', pack: '#b58a5a', box: '#a08a6a', weapon: '#d9a441', rune: '#b9c6d8', engrave: '#c9a0e8', mod: '#d98a5a', armor: '#8fb0c8', ammo: '#a3a86b', med: '#5fb37a', loot: '#6fa8dc', key: '#c8b070', token: '#b9c6d8' };
export const CAT_NAME = { quest: '任務物品', pack: '背包', box: '容器', weapon: '武器', rune: '符文', engrave: '刻印', mod: '配件', armor: '盔甲', ammo: '彈藥', med: '醫療', loot: '雜物', key: '鑰匙', keyring: '鑰匙串', token: '銀片憑證', doc: '文件' };
export const CAT_ORDER = { box: 0, weapon: 1, armor: 2, pack: 3, rune: 4, engrave: 5, mod: 6, ammo: 7, med: 8, loot: 9, quest: 10, key: 11, token: 12 };
export const KIND_NAME = { gun: '火器', bow: '弓', xbow: '弩', melee: '近戰' };
export const SLOT_NAME = { main: '主武器', side: '短武器' };
/**
 * 稀有度 1～6：所有物品都依這個分級（rarity 欄位），任務物品除外（維持金色）。彈藥只借用顏色表示穿甲（ammo.js 的 PEN_RARITY）。
 * 1～5 越高越強、越貴；6 傳世（紅）代表特殊（Boss 遺物、召喚護符），不表示比 5 強。
 * 武器價值的基準：制式是「好用」（主武器約 2000、短武器約 1000），精工約 2 倍、名匠約 4 倍、神工 10 倍以上。
 * 只有配件的稀有度會影響數值（見 mods.js 的 MOD_GRADES）。
 * 商人賣哪些見 traders.js
 */
export const RARITY = [
  null,
  { name: '粗製', color: '#9a9a9a' },
  { name: '制式', color: '#5fbf6a' },
  { name: '精工', color: '#4f8fe8' },
  { name: '名匠', color: '#a86fe8' },
  { name: '神工', color: '#f59a32' },
  { name: '傳世', color: '#e85a50' },
];
/** 物品定義的稀有度（沒有分級的回傳 null） */
export const rarityOf = (d) => d.rarity ?? (d.ammo ? PEN_RARITY[d.ammo.pen] : null);

/**
 * 武器 weapon 欄位依 kind 不同：
 *  gun（火器，瞬間命中）：damage, pellets, spread, range, mag, rpm, reload, bloom
 *                     填了 speed 就改成會飛行的砲彈，splash 是命中後的爆炸 { radius 半徑, center、edge 中心與邊緣的傷害（武器傷害的倍率）, knock 擊退, stagger 硬直 }，blunt 鈍器
 *  xbow（弩，實體箭矢）：damage, speed, spread, range, mag, rpm, reload, bloom, auto
 *                     burst 每次扣扳機連發幾發、burstGap 連發間隔（rpm 則是每串之間的間隔）
 *  bow（弓，蓄力）：draw 拉滿秒數, dmgMin/dmgMax, speedMin/speedMax, spreadMin/spreadMax, range
 *  melee（近戰）：combo 連段，每段 { damage, range, arc 扇形角度 或 width 直線寬度, pierce, windup 前搖, recover 收招, lunge 突進,
 *            heavy 重擊（擊退／硬直加倍、特效加強）, knock 擊退距離, stagger 硬直秒數（不填用預設） }
 *                 cast 內建刻印（strike）按 Q 施放的招式（單獨一段，見 meleeStats.js）
 *                 backstab 背刺倍率（從背後或對未察覺的敵人出手）、bladeParry 是否能用右鍵刀返
 * 裝填：reload 秒數；reloadEach 為 true 時一次裝一發，reload 是每一發的秒數，裝到一半可以停下來開槍
 * 火器與弩：bloom 射擊擴散，每開一發散佈擴大多少弧度，停火後慢慢收回（回復速度與上限在 combatRules.js）。弩與雙管步槍偏小，連射穩
 * 遠程共通：recoilV 後座力（公尺）：準星往遠離角色的方向移動，偏移由玩家用滑鼠修正
 * 物品：rarity 稀有度 1～6（見 RARITY）
 *   blessing 帶在身上就有的效果（game/sunSword.js）：hp 生命上限、heal 每次回復血量、mana 每次回復魔力、every 回復間隔秒數、move 移速倍率、stamina 奔跑不耗體力、freeSkill 位移技能沒有冷卻
 * alt 副攻擊（Q），是 meleeStats.js 的一段招式。長槍類火器預設是 butt 槍托，配件可以改數值或換成別的；弩是 shove 推擊；近戰依 MELEE_ALT，裝了刻印就沒有
 * 共通：slot（main 主武器 / side 短武器）、ammo（口徑 = 預設彈藥的 id，見 ammo.js）、noise（聲音傳播距離，公尺）
 * 近戰：trail 刀光的顏色（不填是淡藍白色）、pen 穿甲等級（對胸甲的抗近戰）；遠程的穿甲由彈藥決定
 * 瞄準（遠程）：aimView 瞄準時準星方向扇形的視野距離（公尺）、aimPush 瞄準時鏡頭往準星方向推多遠
 *   以下有預設值（WEAPON_DEFAULTS）：aimTime 進入瞄準秒數、aimMove 瞄準時移速倍率、aimCone 瞄準扇形半角（弧度）、
 *   hipSpread 腰射散佈倍率、move 持握時移速倍率、reticle 瞄準時的準心樣式（瞄具決定）
 * 近戰也能瞄準射擊：aimShot（按住右鍵舉起瞄準，左鍵一次一發、不用彈藥）{ damage, pen, range, spread, rpm, recoilV, noise,
 *   color 子彈顏色、smoke 煙塵顏色 }，瞄準視野、秒數等沿用上面的欄位。不能和 bladeParry 並用（都是右鍵）
 *   aimLook 瞄準時鏡頭往準星偏移的比例（不填用 raid.js 的 AIM_LOOK），越大能指得越遠，準星也越靈敏
 * 改裝後才會有：flags 特殊效果（見 mods.js），近戰招式的 bleed（命中造成流血）
 * 遊戲中一律讀 effectiveDef(item)（套用配件後的數值），不要直接讀 ITEMS[id].weapon。
 */
export const ITEMS = {
  // ---------- 主武器：火器 ----------
  musket: {
    name: '燧發長槍', cat: 'weapon', value: 2000, stack: 1, rarity: 2,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 90, pellets: 1, spread: 0.012, range: 48, mag: 1, rpm: 60, reload: 2.13, bloom: 0.081, recoilV: 1.6, noise: 40, aimView: 44, aimPush: 10 },
  },
  rifle: {
    name: '拉栓步槍', cat: 'weapon', value: 4500, stack: 1, rarity: 3,
    // 5 發彈匣；每發之間拉栓 cycle 0.5 秒，打空自動換彈（autoReload）
    weapon: { kind: 'gun', slot: 'main', ammo: 'long', damage: 66, pellets: 1, spread: 0.01, range: 52, mag: 5, rpm: 120, cycle: 0.5, autoReload: true, reload: 3.0, bloom: 0.065, recoilV: 1.3, noise: 40, aimView: 46, aimPush: 10 },
  },
  blunderbuss: {
    name: '喇叭槍', cat: 'weapon', value: 1800, stack: 1, rarity: 1,
    weapon: { kind: 'gun', slot: 'main', ammo: 'shot', damage: 14, pellets: 10, spread: 0.2, range: 14, mag: 1, rpm: 60, reload: 2.0, bloom: 0.081, recoilV: 2, noise: 40, aimView: 32, aimPush: 4 },
  },
  doublebarrel: {
    name: '雙管獵槍', cat: 'weapon', value: 2100, stack: 1, rarity: 2,
    weapon: { kind: 'gun', slot: 'main', ammo: 'shot', damage: 15, pellets: 7, spread: 0.12, range: 18, mag: 2, rpm: 200, reload: 1.73, bloom: 0.065, recoilV: 1.4, noise: 38, aimView: 34, aimPush: 6 },
  },
  // ---------- 主武器：弓弩 ----------
  longbow: {
    name: '長弓', cat: 'weapon', value: 1500, stack: 1, rarity: 2,
    weapon: { kind: 'bow', slot: 'main', ammo: 'arrow', draw: 0.85, dmgMin: 18, dmgMax: 65, speedMin: 26, speedMax: 55, spreadMin: 0.012, spreadMax: 0.09, range: 45, recoilV: 0.3, noise: 8, aimView: 42, aimPush: 9 },
  },
  crossbow: {
    name: '十字弩', cat: 'weapon', value: 2000, stack: 1, rarity: 2,
    // 8 發彈匣、單發；每發之間要上弦 cycle 0.6 秒
    weapon: { kind: 'xbow', slot: 'main', ammo: 'bolt', damage: 45, speed: 90, spread: 0.01, range: 50, mag: 8, rpm: 100, cycle: 0.6, reload: 3.0, bloom: 0.019, recoilV: 0.5, noise: 8, aimView: 42, aimPush: 9 },
  },
  repeater: {
    name: '連弩', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    // 18 發彈匣、一次三連發（發與發間隔 burstGap），每串之間扳拉桿上弦 cycle 0.5 秒
    weapon: { kind: 'xbow', slot: 'main', ammo: 'bolt', damage: 18, speed: 68, spread: 0.04, range: 36, mag: 18, burst: 3, burstGap: 0.09, rpm: 120, cycle: 0.5, reload: 3.4, bloom: 0.01, recoilV: 0.35, noise: 8, aimView: 38, aimPush: 7 },
  },
  // Boss 遺物：賈許的三連發。上弦更快、第三發穿甲 +1；彈匣小、換彈慢，沒有連發機構槽
  josh_repeater: {
    name: '賈許的連弩', cat: 'weapon', value: 13000, stack: 1, rarity: 6, boss: 'josh', presetMods: { sight: 'mod_peepsight' },
    weapon: { kind: 'xbow', slot: 'main', ammo: 'bolt', damage: 22, speed: 68, spread: 0.04, range: 36, mag: 12, burst: 3, burstGap: 0.09, rpm: 120, cycle: 0.35, reload: 4.0, bloom: 0.01, recoilV: 0.35, noise: 8, aimView: 38, aimPush: 7, lastBurstPen: 1 },
  },
  // Boss 遺物：杭特的獵槍。單發長槍，射程與瞄準視野極遠、極準（腰射和瞄準一樣準），準心固定是黃銅望遠瞄具（沒有瞄具槽）
  // 鐵閘・奧德溫的戰鎚：內建破門重砸（Q），把人打退，撞上牆就暈眩（meleeStats.js 的 gate_smash）
  gate_hammer: {
    name: '破門戰鎚', base: 'longsword', cat: 'weapon', value: 13000, stack: 1, rarity: 6, boss: 'gatekeeper', fixedEngrave: 'smash',
    weapon: { kind: 'melee', slot: 'main', noise: 7, backstab: 1.5, pen: 6, move: 0.9, combo: MELEE_ATTACKS.gate_hammer, cast: MELEE_ATTACKS.gate_smash[0] },
  },
  hunter_musket: {
    name: '杭特的獵槍', base: 'musket', cat: 'weapon', value: 14000, stack: 1, rarity: 6, boss: 'hunter',
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 110, pellets: 1, spread: 0.0015, range: 75, mag: 1, rpm: 60, reload: 2.4, bloom: 0.081, recoilV: 1.6, noise: 42, aimView: 90, aimPush: 22, aimTime: 0.6, aimMove: 0.45, hipSpread: 0.34, reticle: 'scope' },
  },
  // Boss 遺物：焚風的弩。重弩數值，內建探測箭（Q，見 runes.js 的 ENGRAVES.scout，拆不下來）
  leon_crossbow: {
    name: '焚風的弩', base: 'crossbow', cat: 'weapon', value: 14000, stack: 1, rarity: 6, boss: 'leon', fixedEngrave: 'scout',
    weapon: { kind: 'xbow', slot: 'main', ammo: 'bolt', damage: 105, speed: 110, spread: 0.005, range: 55, mag: 4, rpm: 100, cycle: 1.2, reload: 3.4, bloom: 0.025, recoilV: 0.7, noise: 9, aimView: 44, aimPush: 10, aimMove: 0.5, move: 0.9, aimTime: 0.5, hipSpread: 5 },
  },
  // Boss 遺物：巴爾薩的手砲。knock、stagger 命中時的擊退（公尺）與硬直（秒），Boss 不受影響；smash 轟穿矮掩體與窗戶
  founder_cannon: {
    name: '巴爾薩的手砲', base: 'musket', cat: 'weapon', value: 14000, stack: 1, rarity: 6, boss: 'founder',
    desc: '砲彈命中就爆炸，波及周圍 2 公尺的敵人。直接打中會擊退約 1.5 公尺並短暫硬直，還能轟穿矮掩體與窗戶。Boss 不會被擊退或硬直。',
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 80, pellets: 1, spread: 0.014, range: 40, mag: 3, rpm: 86, reload: 4.0, bloom: 0.081, recoilV: 2, noise: 44, aimView: 40, aimPush: 8, aimMove: 0.45, move: 0.92, knock: 1.5, stagger: 0.35, smash: true,
      speed: 90, blunt: true, splash: { radius: 2, center: 0.6, edge: 0.3, knock: 0.8, stagger: 0.2 } },
  },
  // Boss 遺物：歐德的弩。放短武器欄的三發弩，短武器裡最強的一級，持續火力仍比不上主武器的弩
  collector_xbow: {
    name: '歐德的弩', base: 'handxbow', cat: 'weapon', value: 12000, stack: 1, rarity: 6, boss: 'collector',
    weapon: { kind: 'xbow', slot: 'side', ammo: 'bolt', damage: 48, speed: 80, spread: 0.018, range: 36, mag: 3, rpm: 170, reload: 2.4, bloom: 0.019, recoilV: 0.45, noise: 7, aimView: 38, aimPush: 6 },
  },
  // Boss 遺物：艾德蒙的長矛。內建突進貫刺（Q，meleeStats.js 的 heron_dash）
  heron_spear: {
    name: '蒼鷺長矛', base: 'spear', cat: 'weapon', value: 13000, stack: 1, rarity: 6, boss: 'ferryKnight', fixedEngrave: 'thrust',
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 4, combo: MELEE_ATTACKS.heron_spear, cast: MELEE_ATTACKS.heron_dash[0] },
  },
  // Boss 遺物：風行者・凱隆的弓。長弓數值，內建扇射（Q，見 runes.js 的 ENGRAVES.fan）。trail：箭後面的魔法軌跡，和凱隆共用
  still_bow: {
    name: '風行長弓', base: 'longbow', cat: 'weapon', value: 13000, stack: 1, rarity: 6, boss: 'stagArcher', fixedEngrave: 'fan',
    weapon: { kind: 'bow', slot: 'main', ammo: 'arrow', draw: 0.85, dmgMin: 18, dmgMax: 65, speedMin: 26, speedMax: 55, spreadMin: 0.012, spreadMax: 0.09, range: 45, recoilV: 0.3, noise: 8, aimView: 42, aimPush: 9, trail: STAG_TRAIL },
  },
  // ---------- 開發者武器 ----------
  // 只能從 Dev 的「補齊軍械庫」，或把名字取成 playerName.js 的 SUN_NAME 拿到（core/devGift.js）
  sun_sword: {
    name: '聖劍．豔陽', base: 'longsword', cat: 'weapon', value: 0, stack: 1, rarity: 6, devOnly: true, noShop: true, noWear: true, fixedEngrave: 'sunfire',
    desc: '白刃鏤空，火在裡面流。',
    blessing: { hp: 500, heal: 5, mana: 5, every: 0.1, move: 2, stamina: true, freeSkill: true },
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 6, trail: 0xff8a2a, combo: MELEE_ATTACKS.sun_sword,
      aimView: 95, aimPush: 78, aimLook: 0.8, aimTime: 0.35, aimMove: 0.5, aimCone: 0.22, reticle: 'scope',
      aimShot: { damage: 100, pen: 6, range: 100, spread: 0.0015, rpm: 240, recoilV: 0, noise: 40, color: 0xff5a1e, smoke: 0xf0642c } },
  },
  // ---------- 主武器：近戰 ----------
  longsword: {
    name: '長劍', cat: 'weapon', value: 1600, stack: 1, rarity: 2,
    weapon: {
      kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 3,
      combo: MELEE_ATTACKS.longsword, bladeParry: true,
    },
  },
  spear: {
    name: '長槍', cat: 'weapon', value: 1400, stack: 1, rarity: 2,
    weapon: {
      kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 4,
      combo: MELEE_ATTACKS.spear,
    },
  },
  // ---------- 短武器 ----------
  flintpistol: {
    name: '燧發手槍', cat: 'weapon', value: 900, stack: 1, rarity: 1,
    weapon: { kind: 'gun', slot: 'side', ammo: 'small', damage: 55, pellets: 1, spread: 0.03, range: 26, mag: 1, rpm: 60, reload: 2.4, bloom: 0.081, recoilV: 1.2, noise: 36, aimView: 34, aimPush: 5 },
  },
  dagger: {
    name: '短刀', cat: 'weapon', value: 500, stack: 1, rarity: 1,
    weapon: {
      kind: 'melee', slot: 'side', noise: 2, backstab: 3, pen: 1, backstabPierce: true,
      combo: MELEE_ATTACKS.dagger,
    },
  },
  handxbow: {
    name: '手弩', cat: 'weapon', value: 800, stack: 1, rarity: 1,
    weapon: { kind: 'xbow', slot: 'side', ammo: 'bolt', damage: 40, speed: 75, spread: 0.02, range: 34, mag: 1, rpm: 60, reload: 1.5, bloom: 0.016, recoilV: 0.4, noise: 6, aimView: 36, aimPush: 6 },
  },

  // ---------- 彈藥 ----------
  // （口徑、穿甲等級與數值在 ammo.js）
  ...AMMO,

  // ---------- 符文銀片（rune 指向 runes.js）----------
  rune_quake:  { name: '震地擊符文', cat: 'rune', value: 1600, stack: 1, rarity: 3, rune: 'quake' },
  rune_echo:   { name: '回聲符文',   cat: 'rune', value: 1000, stack: 1, rarity: 2, rune: 'echo' },
  rune_wall:   { name: '石壁符文',   cat: 'rune', value: 1500, stack: 1, rarity: 3, rune: 'wall' },
  rune_reveal: { name: '探知符文',   cat: 'rune', value: 1400, stack: 1, rarity: 2, rune: 'reveal' },
  rune_brand:  { name: '烙印符文',   cat: 'rune', value: 1700, stack: 1, rarity: 3, rune: 'brand' },
  rune_mend:   { name: '癒合符文',   cat: 'rune', value: 1300, stack: 1, rarity: 2, rune: 'mend' },
  rune_blink:  { name: '閃現符文',   cat: 'rune', value: 1600, stack: 1, rarity: 3, rune: 'blink' },
  rune_charge: { name: '蠻牛衝撞符文', cat: 'rune', value: 5000, stack: 1, rarity: 6, rune: 'charge', boss: 'ironFist' },
  rune_volley: { name: '守將號角', cat: 'rune', value: 6000, stack: 1, rarity: 6, rune: 'volley', boss: 'gatekeeper' },

  // ---------- 刻印銀片（engrave 指向 runes.js 的 ENGRAVES，插在近戰武器的刻印槽）----------
  eng_wave: { name: '劍氣刻印', cat: 'engrave', value: 1500, stack: 1, rarity: 3, engrave: 'wave' },
  eng_flow: { name: '連舞刻印', cat: 'engrave', value: 1400, stack: 1, rarity: 3, engrave: 'flow' },
  eng_breach: { name: '破陣刻印', cat: 'engrave', value: 1600, stack: 1, rarity: 3, engrave: 'breach' },

  // ---------- 醫療 ----------
  // （醫療包的耐久、速度與大小在 medkits.js，藥水在 potions.js）
  ...Object.fromEntries(Object.entries(MEDKITS).map(([id, d]) => [id, { cat: 'med', stack: 1, ...d }])),
  ...Object.fromEntries(Object.entries(POTIONS).map(([id, d]) => [id, { cat: 'med', stack: 1, ...d }])),

  // ---------- 雜物 ----------
  // （雜物的清單、大小與說明在 junk.js）
  ...Object.fromEntries(Object.entries(JUNK).map(([id, d]) => [id, { cat: 'loot', ...d }])),

  // ---------- 任務物品（quest：不能賣給商人、商人不賣；任務委託人寄到信箱，弄丟會補回倉庫）----------
  // noVault：接了任務才會在戰局裡出現、要帶出來的道具，不能放進貼身鐵匣；弄丟了下一局會再出現（見 data/quests.js 的 retrieve）
  q_ledger:  { name: '徵稅名冊', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '柳渡村的戶口與稅額。有些名字旁邊畫了紅圈。' },
  q_waybill: { name: '押運單', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '渡口關卡開出的單子，貨物欄只寫了件數與重量。' },
  q_tag:     { name: '貨箱標籤', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '兩張標籤疊在一起，上面那張蓋著博爾明商會的印。' },
  q_seal:    { name: '稅務所的印', cat: 'quest', quest: true, value: 0, stack: 1, desc: '蓋下去是一個紅圈。印泥還沒乾。' },
  q_token:   { name: '沒有署名的銀片', cat: 'quest', quest: true, value: 0, stack: 1, desc: '符文工匠都會在背面刻上名號，這一片被磨平了。' },

  q_medpack: { name: '藥包', cat: 'quest', quest: true, value: 0, stack: 3, desc: '紙包外面寫著門牌。' },
  q_satchel: { name: '公文袋', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '三個月份的報告，沾了一點酒味。' },
  q_powder:  { name: '火藥樣品', cat: 'quest', quest: true, value: 0, stack: 1, desc: '小紙筒，封口蓋著帆船印。' },
  q_nameplate: { name: '公會登記牌', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '木牌上燒著名字，邊緣燻黑了。' },
  q_letters: { name: '一捆信', cat: 'quest', quest: true, value: 0, stack: 1, desc: '寄往斷風山驛的信，最早的一封是兩個月前。' },
  q_borderletter: { name: '母親的信', cat: 'quest', quest: true, value: 0, stack: 1, desc: '信封摺得很整齊，收件人只寫了一個小名。' },
  q_askletter: { name: '奧托的問候信', cat: 'quest', quest: true, value: 0, stack: 1, desc: '收件人寫了三個名字，地址只有一個。' },
  q_huntletter: { name: '給獵人的信', cat: 'quest', quest: true, value: 0, stack: 1, desc: '信封上畫了一片葉子，沒有寫字。' },
  q_stubs:   { name: '發證存根', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '一疊裁下來的紙邊，每張都有編號，沒有一個重複。' },
  q_payslip: { name: '付款單', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '大多是每月一筆，註明「證件」。最後一筆日期不同，寫著「河灣，四人，結清」。' },
  q_herbs: { name: '一箱藥材', cat: 'quest', quest: true, value: 0, stack: 1, desc: '曬乾的草藥和幾瓶藥水。箱子上沒有寫寄件人。' },
  q_fireworks: { name: '一箱樣品煙火', cat: 'quest', quest: true, value: 0, stack: 1, desc: '貼著紙條：「免費！請離爐子遠一點！」' },
  q_gunlocks: { name: '一箱槍機', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '零件全用油紙包著，沒有人拆過。' },
  q_pawn:    { name: '抵押的銀片', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '背面貼著當鋪的標籤：銀飾，三百。' },
  q_flowers: { name: '一束白花', cat: 'quest', quest: true, value: 0, stack: 1, desc: '用麻繩綁著的野花，還沒有謝。' },
  q_coinbag: { name: '一袋銀幣', cat: 'quest', quest: true, value: 0, stack: 1, desc: '袋口綁得很緊，旁邊掛著一張算過三次的紙條。' },
  q_blastcharge: { name: '開山炸藥', cat: 'quest', quest: true, value: 0, stack: 1, desc: '三支綁在一起，引信剪得有點短。' },
  q_wagonkey: { name: '馬車鑰匙', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '鐵鑰匙，繫著一小段韁繩。' },
  q_bronzewatch: { name: '青銅懷錶', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '青銅錶殼磨得發亮，鏈子一節都沒少。' },
  q_boxlid:  { name: '鐵匣蓋', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '邊緣磨得很平，中間留了一個裝鎖的洞。' },
  q_lockplan: { name: '鎖圖', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '畫滿尺寸的圖紙，角落簽了名字。' },
  q_armypowder: { name: '軍用火藥', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '帆布小包，蓋著正規軍的戳記。' },
  q_painting: { name: '禮拜堂的畫', cat: 'quest', quest: true, noVault: true, value: 0, stack: 1, desc: '畫框背面簽了十幾個名字，筆跡都不一樣。' },
  q_box:     { name: '封好的木盒', cat: 'quest', quest: true, value: 0, stack: 1, desc: '不重，搖起來有金屬聲。' },

  // keepOnDeath：陣亡時回到倉庫，不會遺失
  // pass：通行證 { place 放行的據點名稱（只用在說明，據點在 maps/index.js 的 garrisons 填 pass）, to 抵達這張地圖時收回 }（core/passes.js）
  pass_ship: { name: '裝船通行證', cat: 'quest', quest: true, keepOnDeath: true, pass: { place: '渡口關卡', to: 'harbor' }, value: 0, stack: 1, desc: '渡口關卡的放行文件，船到港城就作廢。' },

  // ---------- 背包（pack：內部格子 [寬, 高]；背包裡只能放空的背包）----------
  // sections：有分隔的背包，每個隔間 [x, y, 寬, 高]。物品要整件放在同一個隔間，沒被隔間蓋到的格子不能用；省略 = 整塊不分隔
  bag_pouch: { name: '拾荒者腰包', cat: 'pack', value: 300, stack: 1, rarity: 1, pack: [4, 3] },
  bag_satchel: { name: '斜背布袋', cat: 'pack', value: 450, stack: 1, rarity: 1, pack: [5, 4], sections: [[0, 0, 5, 2], [0, 2, 5, 2]] },
  bag_vest: { name: '流浪者背心', cat: 'pack', value: 450, stack: 1, rarity: 1, pack: [4, 5], sections: [[0, 0, 1, 3], [1, 0, 1, 3], [2, 0, 1, 3], [3, 0, 1, 3], [0, 3, 4, 2]] },
  bag_twin: { name: '雙袋行囊', cat: 'pack', value: 520, stack: 1, rarity: 1, pack: [6, 4], sections: [[0, 0, 3, 2], [3, 0, 3, 2], [0, 2, 6, 2]] },
  bag_small: { name: '小行囊',   cat: 'pack', value: 600,  stack: 1, rarity: 2, pack: [5, 5] },
  // 柳渡村最強的兩個：完整的 5×5，或右邊直放一把長槍
  bag_courier: { name: '郵差背包', cat: 'pack', value: 1100, stack: 1, rarity: 2, pack: [5, 6], sections: [[0, 0, 5, 1], [0, 1, 5, 5]] },
  bag_hunter: { name: '獵人行囊', cat: 'pack', value: 1200, stack: 1, rarity: 2, pack: [6, 5], sections: [[0, 0, 4, 2], [0, 2, 4, 3], [4, 0, 2, 5]] },
  bag_mid:   { name: '旅行背包', cat: 'pack', value: 1800, stack: 1, rarity: 3, pack: [6, 6] },
  bag_hauler: { name: '獵團馱包', cat: 'pack', value: 2900, stack: 1, rarity: 3, pack: [6, 7], sections: [[0, 0, 6, 2], [0, 2, 6, 5]] },
  bag_large: { name: '遠征背包', cat: 'pack', value: 4200, stack: 1, rarity: 4, pack: [6, 8] },

  // 陣營招牌（誰會背見 factionPacks.js）：由同陣營的商人販售
  bag_basket: { name: '拾荒背簍', cat: 'pack', value: 650, stack: 1, rarity: 1, noShop: true, pack: [4, 6] },
  bag_plunder: { name: '劫掠皮囊', cat: 'pack', value: 1200, stack: 1, rarity: 2, noShop: true, pack: [6, 5], sections: [[0, 0, 6, 3], [0, 3, 3, 2], [3, 3, 3, 2]] },
  bag_smuggler: { name: '走私夾層包', cat: 'pack', value: 1900, stack: 1, rarity: 3, noShop: true, pack: [6, 6], sections: [[0, 0, 6, 4], [1, 4, 1, 2], [2, 4, 2, 2], [4, 4, 1, 2]] },
  bag_case: { name: '審判官公事箱', cat: 'pack', value: 1100, stack: 1, rarity: 2, noShop: true, pack: [6, 5], sections: [[0, 0, 3, 3], [3, 0, 3, 3], [0, 3, 6, 2]] },
  bag_bow: { name: '樺皮弓袋', cat: 'pack', value: 750, stack: 1, rarity: 2, pack: [5, 6], sections: [[0, 0, 3, 5], [3, 0, 2, 6]] },
  bag_march: { name: '行軍背架', cat: 'pack', value: 3000, stack: 1, rarity: 3, noShop: true, pack: [6, 7], sections: [[0, 0, 1, 7], [1, 0, 4, 7], [5, 0, 1, 7]] },

  // ---------- 容器（box：size 內部格子 [寬, 高]、cats 裝得下的物品種類、only1x1 只放 1×1 的、vault 貼身鐵匣）----------
  // count：算件數的容器（行囊箱、帽子架、衣櫃），每件不論大小只佔一個位子，size 是位子的排法；背包要空的才放得進去
  // 只能放在倉庫或貼身鐵匣裡，不能放進口袋、背包；目前只有商人販售，不列入掉落表與軍械庫補齊（鑰匙手提箱、改裝配件箱、彈藥箱、武器箱、行囊箱、銀片包、藥水盒、帽子架、衣櫃例外，補齊的東西裝在裡面）
  box_junk: { name: '雜物箱', cat: 'box', value: 40000, stack: 1, rarity: 2, box: { size: [12, 12], cats: ['loot'] }, desc: '釘了鐵邊的大木箱，專門收納雜物。' },
  // 小容器：放得進貼身鐵匣。cats 比對物品的 cat 或 holdAs（密函是雜物，但也算文件 doc；鑰匙串是容器，也算 keyring；盔甲依部位算 head、body）；key 鑰匙、token 銀片憑證見 keys.js
  box_potion: { name: '藥水盒', cat: 'box', value: 12000, stack: 1, rarity: 2, box: { size: [3, 2], cats: ['med'], only1x1: true }, desc: '襯了絨布的小木盒，藥瓶放在裡面不會碰碎。' },
  box_silver: { name: '銀片包', cat: 'box', value: 30000, stack: 1, rarity: 3, box: { size: [3, 3], cats: ['rune', 'engrave', 'token'] }, desc: '一格一格縫好的皮包，專門收納銀片。' },
  box_folder: { name: '檔案夾', cat: 'box', value: 12000, stack: 1, rarity: 2, box: { size: [3, 3], cats: ['doc'] }, desc: '硬皮封面的文件夾，用皮繩綁緊。' },
  box_keys:   { name: '鑰匙串', cat: 'box', holdAs: 'keyring', value: 15000, stack: 1, rarity: 2, box: { size: [3, 3], cats: ['key'] }, desc: '一只大鐵環，可以掛上許多鑰匙。' },
  box_case:   { name: '手提箱', cat: 'box', value: 80000, stack: 1, rarity: 4, box: { size: [5, 3], cats: ['key', 'doc', 'rune', 'engrave', 'token'] }, desc: '黃銅包角的皮箱，鑰匙、文件和銀片都有專屬的夾層。' },
  box_keycase: { name: '鑰匙手提箱', cat: 'box', value: 60000, stack: 1, rarity: 3, box: { size: [8, 5], cats: ['key', 'token', 'keyring'] }, desc: '內襯縫滿掛環的硬殼箱，一整串鑰匙也能直接掛進去。' },
  box_mods:   { name: '改裝配件箱', cat: 'box', value: 60000, stack: 1, rarity: 3, box: { size: [8, 5], cats: ['mod', 'engrave'] }, desc: '分成許多小格的工具箱，瞄具、槍管和握把各有各的位置。' },
  box_ammo:   { name: '彈藥箱', cat: 'box', value: 40000, stack: 1, rarity: 2, box: { size: [8, 6], cats: ['ammo'] }, desc: '包了鐵條的厚木箱，各種口徑的子彈、箭和弩矢分格放好。' },
  box_weapons: { name: '武器箱', cat: 'box', value: 90000, stack: 1, rarity: 3, box: { size: [10, 8], cats: ['weapon'] }, desc: '加長的鐵角木箱，長槍短劍都能架在襯墊上。' },
  box_packs:  { name: '行囊箱', cat: 'box', value: 30000, stack: 1, rarity: 2, box: { size: [4, 1], cats: ['pack'], count: true }, desc: '寬大的皮面衣箱，不論大小，剛好掛得下四個空背包。' },
  // 開發版限定（devOnly）：只有「補齊軍械庫」會發，拿來裝全部的頭盔與胸甲
  box_hats:     { name: '帽子架', cat: 'box', value: 0, stack: 1, rarity: 2, devOnly: true, noShop: true, noVault: true, box: { size: [5, 4], cats: ['head'], count: true }, desc: '高高的木製立架，一層一層掛滿帽子和頭盔。' },
  box_wardrobe: { name: '衣櫃',   cat: 'box', value: 0, stack: 1, rarity: 2, devOnly: true, noShop: true, noVault: true, box: { size: [5, 4], cats: ['body'], count: true }, desc: '雙門大衣櫃，再厚重的胸甲也掛得進去。' },
  // 貼身鐵匣：裝在身上的鐵匣欄，陣亡時連內容物一起保留。不限 cats，但放不下武器、盔甲、背包和其他鐵匣（見 core/grid.js）
  // 等級順序：錫匣（開局就有）→ 黃銅匣 → 熟鐵匣 → 精鋼匣 → 祕銀匣
  vault_tin:    { name: '錫匣',   cat: 'box', value: 500,   stack: 1, rarity: 1, box: { size: [1, 1], vault: true }, desc: '巴掌大的錫匣，只裝得下一件小東西，死了也帶得回來。' },
  vault_brass:  { name: '黃銅匣', cat: 'box', value: 2000,  stack: 1, rarity: 1, box: { size: [2, 1], vault: true }, desc: '細長的黃銅匣，並排收得下兩件小東西。' },
  vault_iron:   { name: '熟鐵匣', cat: 'box', value: 5000,  stack: 1, rarity: 2, box: { size: [2, 2], vault: true }, desc: '貼身鎖在腰間的小鐵匣，裡面的東西死了也帶得回來。' },
  vault_steel:  { name: '精鋼匣', cat: 'box', value: 10000, stack: 1, rarity: 3, box: { size: [3, 2], vault: true }, desc: '精鋼打造、黃銅包角的貼身鐵匣。' },
  vault_silver: { name: '祕銀匣', cat: 'box', value: 33333, stack: 1, rarity: 4, box: { size: [4, 2], vault: true }, desc: '祕銀匣身鑲金邊，輕得幾乎感覺不到重量。' },
};

/**
 * 物品佔幾格 [寬, 高]（放在格子裡時；拖曳時按 R 轉 90°，物品上記 r: true）。雜物的大小寫在 junk.js。沒列的看 defaultSize()。
 */
const SIZES = {
  // 長槍械
  musket: [5, 2], militiagun: [5, 2], gate_musket: [5, 2], matchlock: [5, 2], birchgun: [5, 2], silentgun: [5, 2], volleygun: [5, 2], wallgun: [5, 2],
  fowler: [5, 2], rifle: [5, 2], deerrifle: [5, 2], tuberifle: [5, 2], overunder: [5, 2], royalrifle: [5, 2], hunter_musket: [5, 2],
  // 短管的長槍、雙手弩
  carbine: [4, 2], lightrifle: [4, 2], revolverrifle: [4, 2], blunderbuss: [4, 2], boatgun: [4, 2], pipegun: [4, 2], doublebarrel: [4, 2], gildeddouble: [4, 2], founder_cannon: [4, 2],
  crossbow: [4, 2], windlassxbow: [4, 2], heavyxbow: [4, 2], repeater: [4, 2], leon_crossbow: [4, 2], josh_repeater: [4, 2],
  // 長柄、大劍
  spear: [5, 1], boarspear: [5, 1], leafspear: [5, 1], pitchfork: [5, 1], poleaxe: [5, 1], heron_spear: [5, 1], greatsword: [5, 1], rapier: [5, 1],
  // 弓：長弓 5×2、短弓 4×2
  longbow: [5, 2], warbow: [5, 2], antlerbow: [5, 2], hornbow: [5, 2], still_bow: [5, 2], recurve: [4, 2], birchbow: [4, 2],
  sun_sword: [5, 2], // 聖劍劍身寬，比其他大劍多一列
  // 單手劍、戰鎚
  longsword: [4, 1], saber: [4, 1], warhammer: [4, 1], knightsword: [4, 1], gate_hammer: [4, 1],
  // 短武器：手弩 2×2，沒列的 2×1
  handxbow: [2, 2], twinhandxbow: [2, 2], assassinxbow: [2, 2], collector_xbow: [2, 2],
  hunter_coat: [2, 3], // 抗射 3，但是布料
  helm_leather: [2, 1], raider_furcap: [2, 1], merchant_hat: [2, 1], witch_tricorn: [2, 1], tribe_hat: [2, 1], // 帽子一律 2×1，頭盔一律 2×2
  helm_circlet: [2, 1], helm_halfmask: [2, 1], flame_mask: [1, 2], leon_mask: [1, 2],       // 頭環扁平，面具窄長
  bag_pouch: [2, 1], bag_satchel: [2, 2], bag_vest: [2, 2], bag_twin: [2, 2], bag_small: [2, 2],
  bag_courier: [2, 3], bag_hunter: [2, 3], bag_mid: [2, 3], bag_hauler: [3, 3], bag_large: [3, 3],
  bag_basket: [2, 3], bag_plunder: [2, 3], bag_smuggler: [2, 3], bag_case: [2, 3], bag_bow: [2, 2], bag_march: [3, 3],
  box_junk: [4, 4], box_case: [2, 1], box_keycase: [2, 2], box_mods: [3, 2], box_ammo: [2, 2], box_weapons: [6, 3], box_packs: [4, 3], box_hats: [2, 4], box_wardrobe: [2, 4], vault_brass: [2, 1], vault_iron: [2, 2], vault_steel: [2, 2], vault_silver: [2, 2],
};

// ---------- 變體武器（見 weaponVariants.js；base = 底版，配件槽與相容配件沿用底版）----------
Object.assign(ITEMS, WEAPON_VARIANTS);
/** 武器的底版 id（不是變體就是自己） */
export const weaponBase = (id) => ITEMS[id]?.base ?? id;

// ---------- 武器數值預設值 ----------
export const BASE_VIEW = 32; // 基礎視野（所有方向，公尺）
export const WEAPON_DEFAULTS = { move: 1, aimTime: 0.18, aimMove: 0.6, aimCone: 0.35, hipSpread: 1, reticle: 'lines' };
for (const d of Object.values(ITEMS)) {
  if (!d.weapon) continue;
  for (const [k, v] of Object.entries(WEAPON_DEFAULTS)) d.weapon[k] ??= v;
  d.weapon.aimView ??= BASE_VIEW;
  d.weapon.aimPush ??= 6;
  if (d.weapon.kind === 'gun' && d.weapon.slot === 'main') d.weapon.alt ??= MELEE_ATTACKS.butt[0];
  if (d.weapon.kind === 'xbow' && d.weapon.slot === 'main' && !d.fixedEngrave) d.weapon.alt ??= MELEE_ATTACKS.shove[0];
}
for (const [id, d] of Object.entries(ITEMS)) if (d.weapon?.kind === 'melee') d.weapon.alt = meleeAlt(id, d.weapon);

// ---------- 配件（依 mods.js 自動產生 mod_xxx）----------
for (const [k, m] of Object.entries(MODS)) ITEMS[`mod_${k}`] = { name: m.name, cat: 'mod', value: m.value, stack: 1, rarity: m.rarity, mod: k };
// ---------- 盔甲（依 armor.js）----------
for (const [id, a] of Object.entries(ARMOR)) ITEMS[id] = { name: a.name, cat: 'armor', holdAs: a.slot, value: a.value, stack: 1, armor: a, boss: a.boss, rarity: a.rarity, noShop: a.noShop };

// ---------- 鑰匙與銀片憑證（依 keys.js）----------
for (const id of [...Object.keys(KEYS), ...DEV_KEY_IDS]) {
  const k = KEYS[id];
  ITEMS[id] = { name: k.name, cat: k.token ? 'token' : 'key', value: k.value, stack: 1, rarity: k.rarity, key: { uses: k.uses }, desc: k.desc, devOnly: k.devOnly, noShop: true };
}

// ---------- Dev 召喚護符 ----------
export const DEV_SUMMON_IDS = Object.keys(SUMMON_RUNES);
for (const id of DEV_SUMMON_IDS) {
  ITEMS[id] = { name: `${SUMMON_RUNES[id].name}護符`, cat: 'rune', value: 0, stack: 1, rarity: 6, rune: id, devOnly: true, noShop: true };
}

// ---------- 尺寸 ----------
const HEAVY_CLASS = 3; // 抗射或抗近戰到這一級的胸甲佔 3×3，其他胸甲與衣服 2×3
/** 沒列在 SIZES、也沒自己寫 size 的 */
function defaultSize(d) {
  if (d.weapon) return [2, 1];
  if (!d.armor) return [1, 1];
  if (d.armor.slot === 'head') return [2, 2];
  return Math.max(d.armor.ranged, d.armor.melee) >= HEAVY_CLASS ? [3, 3] : [2, 3];
}
for (const [id, d] of Object.entries(ITEMS)) d.size = SIZES[id] || d.size || defaultSize(d);

// ---------- 開發者物品 ----------
/**
 * devOnly 的物品從這裡起列舉不到：ITEMS[id] 照常能用，但 Object.keys(ITEMS) 與下面所有清單都沒有它們，
 * 抽裝備、掉落、上架都不用自己排除。要用的開發工具必須指名 DEV_ITEM_IDS、DEV_WEAPON_IDS 或 DEV_SUMMON_IDS。
 * 手寫進掉落表或地圖的由 tools/check-dev-items.mjs 在建置前擋下。
 */
export const DEV_ITEM_IDS = hideEntries(ITEMS, (d) => d.devOnly);
export const DEV_WEAPON_IDS = DEV_ITEM_IDS.filter((id) => ITEMS[id].weapon);
/** 物品實例目前佔的格數 [寬, 高]（r = 轉 90°） */
export const itemSize = (it, r = it.r) => {
  const [w, h] = ITEMS[it.id].size;
  return r ? [h, w] : [w, h];
};
/** 背包的內部格子 [寬, 高]（不是背包回傳 null） */
export const packOf = (it) => (it && ITEMS[it.id].pack) || null;

/** 背包的隔間 [[x, y, 寬, 高]]（沒分隔的回傳 null） */
export const packSections = (it) => (it && ITEMS[it.id].sections) || null;
/** 背包能用的格數 */
export const packCells = (it) => (packSections(it) ?? [[0, 0, ...packOf(it)]]).reduce((s, [, , w, h]) => s + w * h, 0);

/** 容器的定義 { size, cats, vault }（不是容器回傳 null） */
export const boxOf = (it) => (it && ITEMS[it.id].box) || null;
/** 是不是貼身鐵匣 */
export const isVault = (it) => !!boxOf(it)?.vault;

/** 所有武器（變體、有底版的 Boss 武器排在各自的底版後面） */
export const WEAPON_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].weapon && !ITEMS[id].base)
  .flatMap((id) => [id, ...Object.keys(ITEMS).filter((v) => ITEMS[v].weapon && ITEMS[v].base === id)]);
export const MOD_ITEM_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].mod);
/** 稀有度 → 這一級的所有配件 id */
export const MODS_BY_RARITY = {};
for (const id of MOD_ITEM_IDS) (MODS_BY_RARITY[ITEMS[id].rarity] ||= []).push(id);
export const AMMO_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].ammo);
export const ARMOR_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].armor);
/** 口徑 → 這一種的所有彈藥 id，火器依穿甲由低到高（預設彈藥的 id 就是口徑名稱） */
export const AMMO_GROUPS = {};
for (const id of AMMO_IDS) (AMMO_GROUPS[ITEMS[id].ammo.group] ||= []).push(id);
/** 彈藥數值（不是彈藥回傳 null） */
export const ammoOf = (id) => (ITEMS[id] && ITEMS[id].ammo) || null;

const SHOT_CACHE = new Map();
/**
 * 武器數值 def 裝上彈藥 ammoId 後的射擊數值（傷害、彈丸數、散佈、穿甲 pen）。快取。
 * 密集霰彈：彈丸變多、每顆傷害變小，總傷害不變。
 * blast：沒算彈藥的整發傷害（所有彈丸加總），決定槍聲的回音，換彈藥不會改變。
 */
export function shotDef(def, ammoId) {
  const a = ammoOf(ammoId) || ammoOf(def.ammo);
  if (!a) return def;
  let byDef = SHOT_CACHE.get(def);
  if (!byDef) SHOT_CACHE.set(def, (byDef = new Map()));
  let d = byDef.get(ammoId);
  if (d) return d;
  d = { ...def, pen: a.pen, ammoId };
  const dmg = a.dmg ?? 1;
  if (d.damage != null) d.blast = d.damage * (d.pellets || 1);
  if (d.damage != null) d.damage *= dmg;
  if (d.dmgMin != null) { d.dmgMin *= dmg; d.dmgMax *= dmg; }
  if (a.pellets && d.pellets) {
    const n = Math.max(1, Math.round(d.pellets * a.pellets));
    d.damage *= d.pellets / n;
    d.pellets = n;
  }
  if (a.spread) {
    for (const k of ['spread', 'spreadMin', 'spreadMax']) if (d[k] != null) d[k] = d[k] * a.spread + (a.spreadAdd || 0);
  }
  byDef.set(ammoId, d);
  return d;
}

export const RUNE_ITEM_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].rune);
export const ENGRAVE_ITEM_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].engrave);
/** 物品對應的符文定義（不是符文銀片回傳 null） */
export const runeOf = (id) => (ITEMS[id] && ITEMS[id].rune ? RUNES[ITEMS[id].rune] : null);
/** 物品對應的刻印定義（不是刻印銀片回傳 null） */
export const engraveOf = (id) => (ITEMS[id] && ITEMS[id].engrave ? ENGRAVES[ITEMS[id].engrave] : null);
/** 武器內建、拆不下來的刻印（例：焚風的弩的探測箭）；沒有回傳 null */
export const fixedEngraveOf = (weaponId) => (ITEMS[weaponId]?.fixedEngrave ? ENGRAVES[ITEMS[weaponId].fixedEngrave] : null);
/** 刻印 engId 能不能刻在武器 weaponId 上 */
export const engraveFits = (engId, weaponId) => {
  const e = engraveOf(engId);
  return !!e && !!weaponId && (e.weapons.includes(weaponId) || e.weapons.includes(weaponBase(weaponId)));
};

/** 掉落表：[物品 id, 權重, 最小數量, 最大數量]；id 寫 'mod:<稀有度>' 是隨機一個該稀有度的配件，OWN_AMMO 是敵人自己武器的彈藥（ownAmmo）。箱子的在 containers.js，這裡是敵人身上的 */
export const LOOT = {
  ...Object.fromEntries(Object.entries(CONTAINERS).map(([kind, c]) => [kind, { rolls: c.rolls, entries: c.loot }])),
  bandit: { rolls: [1, 3], entries: [['tobacco', 20, 1, 2], ['nails', 18, 1, 3], ['kit_basic', 4, 1, 1], ['kit_fine', 2, 1, 1], ['candles', 10, 1, 1], [OWN_AMMO, 12, 4, 10], ['pocketwatch', 3, 1, 1]] },
  merc: { rolls: [2, 3], entries: [[OWN_AMMO, 40, 6, 14], ['kit_basic', 5, 1, 1], ['kit_fine', 5, 1, 1], ['leather', 15, 1, 2], ['pocketwatch', 5, 1, 1]] },
  captain: { rolls: [2, 4], entries: [['kit_fine', 14, 1, 1], ['letter', 12, 1, 1], ['ruby', 6, 1, 1], ['pocketwatch', 14, 1, 1], ['lamp', 10, 1, 1], ['smuggler_coin', 12, 1, 3], [OWN_AMMO, 15, 10, 20],
    ['potion_regen', 0.4, 1, 1], ['potion_iron', 0.4, 1, 1], ['potion_haste', 0.4, 1, 1], ['potion_focus', 0.4, 1, 1], ['potion_revive', 0.15, 1, 1]] },
};

/** 能不能直接使用（醫療包、藥水） */
export const canUse = (id) => !!(ITEMS[id]?.kit || ITEMS[id]?.potion);

export function makeItem(id, qty = 1) {
  const d = ITEMS[id];
  const it = { id, qty };
  if (d.weapon && d.weapon.mag) it.mag = d.weapon.mag;
  if (d.armor) it.dur = d.armor.dur;
  if (d.pack || d.box) it.contents = [];
  if (d.key?.uses) it.uses = d.key.uses;
  // 出廠就裝好的配件（賈許的連弩的窺孔瞄具）
  if (d.presetMods) it.mods = Object.fromEntries(Object.entries(d.presetMods).map(([slot, id]) => [slot, makeItem(id)]));
  return it;
}

/**
 * Boss 遺物：每個 Boss 的專屬裝備。
 * 掉幾件由 BOSS_DROP_COUNTS 一次骰定（[件數, 機率]，不是每件獨立），再從清單隨機挑那麼多件。
 * 沒列的 Boss：50% 一件、50% 全部（兩件）。
 */
export const BOSS_NAMES = {
  warden: '狂怒費里', baron: '男爵巴斯蒂安', collector: '徵收官歐德',
  duelist: '決鬥者萊卡', apothecary: '藥劑師賀朗特', listener: '聽風者索爾坎', founder: '鑄砲匠巴爾薩',
  ferryKnight: '蒼鷺・艾德蒙', gatekeeper: '鐵閘・奧德溫',
  stagArcher: '風行者・凱隆',
  air: '艾爾',
  whiteRaven: '白渡鴉',
  raven: '渡鴉', // 精銳部隊，不是 Boss，只借用模擬器與出現點
  josh: '賞金獵人賈許', ironFist: '鐵拳克西桑特', hunter: '狙擊手杭特', leon: '焚風里昂', ronin: '浪人利西昂',
};
export const BOSS_DROPS = {
  josh: ['josh_repeater', 'josh_cloak'],
  ironFist: ['ironfist_plate', 'rune_charge'],
  hunter: ['hunter_musket', 'hunter_coat'],
  leon: ['leon_crossbow', 'leon_cloak', 'leon_mask'],
  gatekeeper: ['gate_hammer', 'rune_volley'],
  founder: ['founder_cannon', 'founder_apron'],
  ferryKnight: ['heron_spear', 'heron_helm'],
  stagArcher: ['still_bow', 'stag_mantle'],
  collector: ['collector_xbow'], // 只有一件，必掉
  warden: ['warden_helm'], // 只有一件，必掉；砲和重甲拿不到
};
export const BOSS_DROP_COUNTS = {
  leon: [[1, 0.5], [2, 0.25], [3, 0.25]],
};
/** 不佔遺物件數、每次必掉的東西 */
export const BOSS_SURE_DROPS = { hunter: ['key_hunter'], leon: ['key_leon'] };
export function rollBossDrops(bossId) {
  const ids = BOSS_DROPS[bossId];
  if (!ids) return [];
  const counts = BOSS_DROP_COUNTS[bossId] ?? [[1, 0.5], [ids.length, 0.5]];
  let r = Math.random(), n = counts[counts.length - 1][0];
  for (const [k, p] of counts) { if ((r -= p) < 0) { n = k; break; } }
  const pool = [...ids];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return [...(BOSS_SURE_DROPS[bossId] ?? []), ...pool.slice(0, n)].map((id) => makeItem(id));
}

/**
 * 小兵的專屬掉落（依敵人 typeId）：chance 機率掉一件 id；每場戰局連續 pity - 1 隻沒掉，下一隻必掉。
 */
export const SQUAD_DROPS = {
  flameteam: { id: 'flame_mask', chance: 0.25, pity: 4 },
};

/**
 * 敵人背的背包（依掉落表 LOOT 的 id）：[背包, 機率]，只背一個，剩下的機率是沒背。
 * 背包裡再多骰一次同一張掉落表，死亡時連同內容物一起掉落。
 */
export const ENEMY_PACKS = {
  bandit: [['bag_small', 0.15], ['bag_pouch', 0.25]],
  merc: [['bag_mid', 0.1], ['bag_courier', 0.1], ['bag_small', 0.15], ['bag_pouch', 0.1]],
  captain: [['bag_large', 0.1], ['bag_hauler', 0.1], ['bag_mid', 0.15]],
};

/** Boss 不背背包，但口袋比較大：死亡時掉落表骰幾次 */
export const BOSS_LOOT_ROLLS = 2;

/** 敵人的掉落表要換掉的 id：自己武器用的彈藥，給 rollLoot 的 swap 用。weaponId 沒有或是近戰就隨機一種口徑 */
export const ownAmmo = (weaponId) => ({ [OWN_AMMO]: ITEMS[weaponId]?.weapon?.ammo ?? pick(CALIBER_IDS) });

/** 骰敵人的背包（沒背回傳 null）。swap 同 rollLoot；packs：地圖自己的機率表（difficulty.js 的 packs）；own：把抽到的背包 id 換成陣營自己的（factionPacks.js） */
export function rollEnemyPack(tableId, packs = ENEMY_PACKS, swap = {}, own = (id) => id) {
  let r = Math.random();
  for (const [id, p] of packs[tableId] || []) {
    if ((r -= p) < 0) {
      const it = makeItem(own(id));
      it.contents = rollWorn(LOOT[tableId], swap);
      return it;
    }
  }
  return null;
}

/** 有使用次數的鑰匙、醫療包剩下幾成（其他物品是 1） */
export const usesLeft = (it) => (ITEMS[it.id].kit ? kitLeft(it) / ITEMS[it.id].kit.dur : ITEMS[it.id].key?.uses ? (it.uses ?? ITEMS[it.id].key.uses) / ITEMS[it.id].key.uses : 1);

/** 正式的鑰匙與銀片憑證（不含試驗用的） */
export const KEY_ITEM_IDS = Object.keys(KEYS);
/** 鑰匙的次數、醫療包的耐久「剩餘 / 最高」，例如 10 / 10；不限次數的回傳空字串 */
export const usesText = (it) => {
  const { kit } = ITEMS[it.id];
  if (kit) return `${Math.ceil(kitLeft(it))}/${kit.dur}`;
  const max = ITEMS[it.id].key?.uses;
  return max ? `${it.uses ?? max} / ${max}` : '';
};

/** 有耐久度的物品：武器（noWear 除外）與盔甲，規則見 durability.js */
export const hasDur = (it) => { const d = ITEMS[it.id]; return !!d.armor || (!!d.weapon && !d.noWear); };
/** 修滿要付的錢；不需要修、不能修、沒有耐久的是 0 */
export const repairPrice = (it) => (hasDur(it) ? repairCost(it, ITEMS[it.id].value) : 0);
/** 修理：補滿耐久、扣最大耐久，不收錢 */
export const repairItem = (it) => repair(it, !!ITEMS[it.id].boss);
/** 物品本身的價值：依耐久、鑰匙次數與醫療包剩餘耐久折價，不含配件與裡面的東西 */
export const ownValue = (it) => Math.round(ITEMS[it.id].value * it.qty * usesLeft(it) * (hasDur(it) ? wornValue(it) : 1));

/** 物品價值；武器含裝在上面的配件與刻印 */
export const itemValue = (it) => {
  if (!it) return 0;
  let v = ownValue(it);
  if (it.mods) for (const m of Object.values(it.mods)) if (m) v += ITEMS[m.id].value;
  // 背包、容器：連裡面的東西一起算，還沒搜到的不算（否則看價值就知道裡面有好東西）
  if (it.contents) for (const c of it.contents) if (!c.hidden) v += itemValue(c);
  return v;
};

// =========================================================
//  改裝
// =========================================================
/** 武器的槽位清單 */
export const weaponSlots = (id) => WEAPON_SLOTS[id] || WEAPON_SLOTS[weaponBase(id)] || [];
/** 物品是配件（含刻印）的話回傳它的槽位，否則 null */
export function modSlotOf(id) {
  const d = ITEMS[id];
  if (!d) return null;
  if (d.mod) return MODS[d.mod].slot;
  if (d.engrave) return 'engrave';
  return null;
}
/** 配件 id 能不能裝在武器 weaponId 的 slot 槽 */
export function modFits(id, weaponId, slot = modSlotOf(id)) {
  if (!weaponId || !slot || modSlotOf(id) !== slot || !weaponSlots(weaponId).includes(slot)) return false;
  const d = ITEMS[id];
  if (!d.mod) return engraveFits(id, weaponId);
  const fits = MODS[d.mod].weapons;
  return fits.includes(weaponId) || fits.includes(weaponBase(weaponId));
}
/** 武器上裝了幾個配件 */
export const modCount = (it) => (it && it.mods ? Object.values(it.mods).filter(Boolean).length : 0);

// 修正 key → 武器欄位（一個 key 可能同時改多個欄位，例如傷害也改弓的最小／最大傷害）
const FIELDS = {
  damage: ['damage', 'dmgMin', 'dmgMax'], dmgMax: ['dmgMax'], spread: ['spread', 'spreadMin', 'spreadMax'],
  range: ['range'], reload: ['reload'], rpm: ['rpm'], recoil: ['recoilV'], recoilV: ['recoilV'],
  bloom: ['bloom'], noise: ['noise'], draw: ['draw'], speed: ['speed', 'speedMin', 'speedMax'],
  pellets: ['pellets'], cycle: ['cycle'], burst: ['burst'], backstab: ['backstab'], move: ['move'], mag: ['mag'],
  aimView: ['aimView'], aimPush: ['aimPush'], aimTime: ['aimTime'], aimMove: ['aimMove'], aimCone: ['aimCone'], hipSpread: ['hipSpread'],
};
// 修正 key → 近戰招式欄位
const COMBO = { damage: 'damage', windup: 'windup', recover: 'recover', knock: 'knock', width: 'width', reach: 'range' };
// 修正 key → 副攻擊欄位；butt 開頭的只對槍托有效，sweep 開頭的只對橫掃有效
const ALT = { altKnock: 'knock', altStagger: 'stagger', altWindup: 'windup', altCool: 'cooldown', buttDamage: 'damage', buttPen: 'pen', sweepDamage: 'damage', sweepPen: 'pen' };
const INT_FIELDS = { mag: 1, pellets: 1, burst: 1 }; // 整數，最少 1

/** 近戰武器的所有招式：連段、內建刻印的招式、受配件影響的副攻擊 */
const stepsOf = (d) => [...d.combo, d.cast, d.alt?.fixed ? null : d.alt].filter(Boolean);

/** 套用一批配件：先乘完再加，結果才和安裝順序無關 */
function applyMods(d, mods) {
  const step = (k, fn) => {
    if (!d.combo || !COMBO[k]) return;
    const f = COMBO[k];
    for (const s of stepsOf(d)) {
      if (f === 'knock') s.knock = s.knock ?? (s.heavy ? 1.0 : 0.5); // 沒填的用預設值再修正
      if (s[f] != null) s[f] = fn(s[f]);
      if (f === 'recover' && s.missRecover) s.missRecover = fn(s.missRecover);
    }
  };
  const field = (k, fn) => {
    for (const f of FIELDS[k] || []) {
      if (d[f] == null) continue;
      d[f] = fn(d[f]);
      if (INT_FIELDS[f]) d[f] = Math.max(1, Math.round(d[f]));
    }
  };
  const alt = (k, fn) => {
    if (!d.alt || !ALT[k] || ['butt', 'sweep'].some((g) => k.startsWith(g) && d.alt.glyph !== g)) return;
    d.alt[ALT[k]] = fn(d.alt[ALT[k]]);
  };
  for (const m of mods) for (const [k, v] of Object.entries(m.mul || {})) for (const on of [field, step, alt]) on(k, (x) => x * v);
  for (const m of mods) for (const [k, v] of Object.entries(m.add || {})) for (const on of [field, step, alt]) on(k, (x) => x + v);
  for (const m of mods) {
    Object.assign(d.flags, m.flags);
    if (m.reticle) d.reticle = m.reticle;
  }
}

const DEF_CACHE = new Map();
/**
 * 套用配件後的武器數值（快取，同樣的組合回傳同一個物件）。
 * preview = { slot, id }：假設 slot 槽換成 id（id 為 null 表示拆掉），改裝面板預覽用。
 */
export function effectiveDef(item, preview = null) {
  const base = ITEMS[item.id].weapon;
  const ids = {};
  if (item.mods) for (const [k, m] of Object.entries(item.mods)) if (m) ids[k] = m.id;
  if (preview) { if (preview.id) ids[preview.slot] = preview.id; else delete ids[preview.slot]; }
  const mods = Object.values(ids).map((id) => ITEMS[id].mod).filter(Boolean).map((k) => MODS[k]);
  const engraved = !!ids.engrave && base.kind === 'melee' && !!base.alt; // 刻印取代副攻擊
  if (!mods.length && !engraved) return base;
  const key = `${item.id}|${Object.keys(ids).sort().map((k) => ids[k]).join(',')}`;
  let d = DEF_CACHE.get(key);
  if (d) return d;
  d = { ...base, flags: {}, combo: base.combo && base.combo.map((s) => ({ ...s })) };
  if (base.cast) d.cast = { ...base.cast };
  if (engraved) d.alt = undefined;
  else if (base.alt) {
    const swap = mods.find((m) => m.alt); // 先換招式，其他配件再改它的數值
    d.alt = swap ? { ...MELEE_ATTACKS[swap.alt][0], damage: swap.altDamage } : { ...base.alt };
  }
  applyMods(d, mods);
  if (d.flags.bleed && d.combo) for (const s of stepsOf(d)) if (s !== d.alt || s.heavy) s.bleed = true; // 踢擊、桿身橫掃不會割傷
  DEF_CACHE.set(key, d);
  return d;
}

/** 配件效果的文字清單：[{ text, sign }]，sign 1 好、-1 壞、0 中性 */
export function modEffects(id) {
  const d = ITEMS[id];
  if (d && d.engrave) { const e = engraveOf(id); return [{ text: `Q 施放${e.name}（魔力 ${e.mana}）：${e.desc}`, sign: 1, flag: true }]; }
  if (!d || !d.mod) return [];
  const m = MODS[d.mod];
  const out = [];
  for (const [k, v] of Object.entries(m.mul || {})) {
    const s = STAT_KEYS[k];
    out.push({ text: `${s.name} ×${+v.toFixed(3)}`, sign: Math.sign(v - 1) * s.good });
  }
  for (const [k, v] of Object.entries(m.add || {})) {
    const s = STAT_KEYS[k];
    out.push({ text: `${s.name} ${v > 0 ? '+' : ''}${v}${s.unit || ''}`, sign: Math.sign(v) * s.good });
  }
  if (m.alt) {
    const s = MELEE_ATTACKS[m.alt][0];
    out.push({ text: `Q 改為${s.name}：傷害 ${m.altDamage}、穿甲 ${s.pen}`, sign: 1 });
  }
  for (const f of Object.keys(m.flags || {})) out.push({ text: FLAG_TEXT[f], sign: 1, flag: true });
  // 好的排前面
  return out.sort((a, b) => b.sign - a.sign);
}

/** 武器能不能放進第 slot 格（0、1 = 主武器，2 = 短武器） */
export function fitsSlot(id, slot) {
  const w = ITEMS[id] && ITEMS[id].weapon;
  if (!w) return false;
  return slot === 2 ? w.slot === 'side' : w.slot === 'main';
}
export const slotsFor = (id) => (ITEMS[id].weapon.slot === 'side' ? [2] : [0, 1]);

/** 依掉落表骰物品。swap：{ 物品 id: 換成的 id }（difficulty.js 的 crateSwap） */
export const rollLoot = (tableId, swap) => rollTable(LOOT[tableId], swap);
/** 同 rollTable，但醫療包是用過的：敵人身上帶的用這個 */
export const rollWorn = (t, swap) => rollTable(t, swap).map(wearFoundKit);
/** 骰一張掉落表 { rolls, entries }（格式同 LOOT） */
export function rollTable(t, swap = {}) {
  const total = t.entries.reduce((s, e) => s + e[1], 0);
  const n = randInt(t.rolls[0], t.rolls[1]);
  const out = [];
  for (let i = 0; i < n; i++) {
    let r = Math.random() * total;
    for (const [id, w, min, max] of t.entries) {
      r -= w;
      if (r <= 0) { out.push(makeItem(id.startsWith('mod:') ? pick(MODS_BY_RARITY[id.slice(4)]) : swap[id] ?? id, randInt(min, max))); break; }
    }
  }
  return out;
}
