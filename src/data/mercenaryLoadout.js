import { GATE_GUNNER } from './gatekeeper.js';
import { AMMO_GROUPS, ARMOR_IDS, ITEMS, WEAPON_IDS, makeItem, rarityOf } from './items.js';
import { MASTER_ARMOR, armorIndex } from './armor.js';
import { wearFoundKit } from './medkits.js';
import { pick } from '../core/util.js';

// 傭兵出戰裝備。輕裝、一般、全裝的比例依地圖強度（difficulty.js 的 mercenaries）。
export const MERCENARY_REACTION = 0.6;
/**
 * 戒備與反應時間（秒）。非戒備時遇敵要先花 wake 進入戒備，再花反應時間瞄準；戒備中只要反應時間。
 *   wake     進入戒備要多久
 *   calm     這麼久沒有接觸就解除戒備。看到敵人、被打、子彈從旁邊飛過都算接觸，全隊共用；遠處的槍聲不算
 *   gun、bolt 反應時間 [最快, 最慢]：火槍、弩。只管每次重新看到敵人的第一發，之後照一般的瞄準時間
 *   bow      弓的瞄準時間，每一發、每個分級都一樣。戒備中隨時拉著弓，還沒拉滿就等拉滿才放
 *   peek     主動走過去搜索時看到敵人，再快這麼多
 *   resight  看丟超過這麼久才算重新看到
 *   stagger  隊友看到同一個敵人時，每人比前一人晚多久舉槍，避免整隊同時開火
 *   spread   搶快的第一發多加的散佈（弧度）
 */
export const MERCENARY_GUARD = {
  wake: [0.3, 0.5], calm: 20, gun: [0.35, 0.5], bolt: [0.25, 0.4], bow: 0.25, peek: 0.05, resight: 0.5, stagger: [0.25, 0.45], spread: 0.055,
};
/**
 * 依裝備分級的強度，帶的東西越好越難打：
 *   react 反應時間落在 MERCENARY_GUARD 範圍的哪一段（0 最快、1 最慢）
 *   aimTime 後續射擊的瞄準時間、aimErr 準度誤差、windup 近戰前搖、gap 近戰攻擊間隔（都是倍率，越小越強）；生命不分級
 *   evasion 察覺攻擊時閃避的機率（翻滾再乘 MERCENARY_ROLL_ODDS）、cooldown 閃避的冷卻（玩家同一招的幾倍）
 */
export const MERCENARY_TIERS = {
  light: { react: [0.65, 1], aimTime: 1, aimErr: 1, windup: 1, gap: 1, evasion: 0.7, cooldown: 2 },
  regular: { react: [0.25, 0.75], aimTime: 0.85, aimErr: 0.8, windup: 0.92, gap: 0.85, evasion: 0.75, cooldown: 1.7 },
  full: { react: [0, 0.45], aimTime: 0.7, aimErr: 0.6, windup: 0.85, gap: 0.7, evasion: 0.85, cooldown: 1.4 },
};
/** 傭兵的生命：依權重抽一種體格 [生命, 權重, 拿近戰武器時沿用的敵人種類]，和一般敵人的武器比例無關 */
export const MERCENARY_BUILDS = [[60, 30, 'bandit'], [110, 25, 'swordsman'], [70, 45, 'bandit']];
// 抽中閃避後，理想起手時間額外延遲 0～0.3 秒。
export const MERCENARY_EVASION_REACTION_WINDOW = 0.3;
// 翻滾起手就無敵，比衝刺、墊步容易躲過，機率乘這個倍率
export const MERCENARY_ROLL_ODDS = 0.55;
// 武器依稀有度加權抽：4 級約 5%，沒列的（神工）不會拿
const RARITY_WEIGHT = { 1: 5, 2: 4, 3: 3, 4: 1.5 };
function pickWeapon(ids) {
  let r = Math.random() * ids.reduce((s, id) => s + RARITY_WEIGHT[rarityOf(ITEMS[id])], 0);
  for (const id of ids) { r -= RARITY_WEIGHT[rarityOf(ITEMS[id])]; if (r <= 0) return id; }
  return ids[ids.length - 1];
}

const GARRISON = [GATE_GUNNER.weapon, ...GATE_GUNNER.armor]; // 城堡守軍的制式裝備，傭兵不穿
const ordinary = (id) => !ITEMS[id].boss && !GARRISON.includes(id);
const weapons = WEAPON_IDS.filter((id) => ordinary(id) && RARITY_WEIGHT[rarityOf(ITEMS[id])]);
const sidearms = weapons.filter((id) => ITEMS[id].weapon.slot === 'side');
const isBlade = (id) => ITEMS[id].weapon.kind === 'melee';
// 全裝傭兵有機會把其中一件換成神工盔甲
const MASTER_ARMOR_CHANCE = 0.1;
// 全裝傭兵的彈藥隨機抽一種，穿甲 6 的權重較低
const BREACH_WEIGHT = 0.25;
function pickAmmo(group) {
  const w = (id) => (ITEMS[id].ammo.pen >= 6 ? BREACH_WEIGHT : 1);
  let r = Math.random() * group.reduce((s, id) => s + w(id), 0);
  return group.find((id) => (r -= w(id)) <= 0) ?? group[0];
}
// 身上帶的備彈總價上限：貴的彈藥帶得少（鉛丸約 36 發穿甲 5、13 發穿甲 6），另外最多一疊
const AMMO_WORTH = 2400;
// 每名傭兵至少帶一個精製藥包；再多帶一個的機率，抽中就再抽一次，最多 MAX_KITS 個
const EXTRA_KIT = { light: 0.1, regular: 0.3, full: 0.5 };
const MAX_KITS = 3;
const MERC_KIT = 'kit_fine';
const mercKit = () => wearFoundKit(makeItem(MERC_KIT));
function rollKits(tier) {
  const kits = [mercKit()];
  while (kits.length < MAX_KITS && Math.random() < EXTRA_KIT[tier]) kits.push(mercKit());
  return kits;
}
/** 傭兵陣亡時補掉的精製藥包：生前用光了才有，carried 是身上剩的所有物品。沒有就是空陣列 */
export const mercKitDrop = (carried) => (carried.some((it) => it.id === MERC_KIT) ? [] : [mercKit()]);
const armor = [0, 1].map((i) => ARMOR_IDS.filter((id) => ordinary(id) && !MASTER_ARMOR.includes(id) && armorIndex(id) === i));
// 胸甲、頭盔隨機一種，抗射 5 級的權重較低：少數傭兵才穿
const HEAVY_WEIGHT = 0.25;
function pickArmor(ids) {
  const w = (id) => (id && ITEMS[id].armor.ranged >= 5 ? HEAVY_WEIGHT : 1);
  let r = Math.random() * ids.reduce((s, id) => s + w(id), 0);
  return ids.find((id) => (r -= w(id)) <= 0) ?? ids[0];
}
const packs = Object.keys(ITEMS).filter((id) => ITEMS[id].pack && ordinary(id));
const runes = Object.keys(ITEMS).filter((id) => ITEMS[id].rune && ordinary(id));

// 全身 5 級甲：抗射剛好 5 級、紫色以下的胸甲與頭盔
const heavyArmor = armor.map((ids) => ids.filter((id) => ITEMS[id].armor.ranged === 5 && rarityOf(ITEMS[id]) <= 4));

/**
 * weights：{ light, regular, full } 的權重。heavy：全裝，而且穿一整套 5 級甲（奧托的熟人）。evasions：閃避手段從這裡抽
 * arms：'ranged' 一定拿遠程武器；'both' 再多帶一把近戰武器（回傳的 blade）；不填就隨機一把
 */
export function rollMercenaryLoadout(weights, { heavy = false, evasions = ['roll'], arms = null } = {}) {
  const { light: lightW, regular, full: fullW } = heavy ? { light: 0, regular: 0, full: 1 } : weights;
  const roll = Math.random() * (lightW + regular + fullW);
  const tier = roll < lightW ? 'light' : roll < lightW + regular ? 'regular' : 'full';
  const light = tier === 'light';
  const full = tier === 'full';
  const pool = light ? sidearms : weapons;
  const weapon = pickWeapon(arms ? pool.filter((id) => !isBlade(id)) : pool);
  // 兩把不能都是副武器，屍體上只有一格放得下
  const blade = arms === 'both' ? pickWeapon(weapons.filter((id) => isBlade(id) && !(sidearms.includes(id) && sidearms.includes(weapon)))) : null;
  const spare = full && !blade ? pickWeapon(sidearms.filter((id) => id !== weapon)) : null;
  const packId = pick(light ? [null, 'bag_pouch'] : packs);
  const ammoGroup = ITEMS[weapon].weapon.ammo;
  const ammo = ammoGroup && (full ? pickAmmo(AMMO_GROUPS[ammoGroup]) : ammoGroup);
  const supplies = ammo ? [makeItem(ammo, Math.min(ITEMS[ammo].stack, Math.round(AMMO_WORTH / ITEMS[ammo].value)))] : [];
  supplies.push(...rollKits(tier));
  if (full) supplies.push(...(spare ? [makeItem(spare)] : []), makeItem(pick(runes)));
  const worn = light ? [null, null] : [pickArmor(armor[0]), pickArmor(full ? armor[1] : [null, ...armor[1]])];
  if (heavy) heavyArmor.forEach((ids, i) => { worn[i] = pick(ids); });
  else if (full && Math.random() < MASTER_ARMOR_CHANCE) {
    const id = pick(MASTER_ARMOR);
    worn[armorIndex(id)] = id;
  }
  return {
    tier, weapon, blade, ammo, supplies, evasion: pick(evasions),
    armor: worn,
    mods: light ? null : full ? 'all' : [0, 1], modGrades: 'elite',
    pack: packId ? makeItem(packId) : null,
  };
}
