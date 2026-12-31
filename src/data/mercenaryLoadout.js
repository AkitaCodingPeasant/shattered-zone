import { GATE_GUNNER } from './gatekeeper.js';
import { AMMO_GROUPS, ARMOR_IDS, ITEMS, WEAPON_IDS, makeItem, rarityOf } from './items.js';
import { MASTER_ARMOR, armorIndex } from './armor.js';
import { pick } from '../core/util.js';

// 傭兵出戰裝備。輕裝、一般、全裝的比例依地圖強度（difficulty.js 的 mercenaries）。
export const MERCENARY_REACTION = 0.6;
export const MERCENARY_FIRST_AIM = 0.5;
export const MERCENARY_EVASION_CHANCE = 0.7;
// 抽中閃避後，理想起手時間額外延遲 0～0.3 秒。
export const MERCENARY_EVASION_REACTION_WINDOW = 0.3;
const EVASION_SKILLS = ['roll', 'dash', 'step'];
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
// 全裝傭兵有機會把其中一件換成神工盔甲
const MASTER_ARMOR_CHANCE = 0.1;
// 全裝傭兵的彈藥隨機抽一種，穿甲 6 的權重較低
const BREACH_WEIGHT = 0.25;
function pickAmmo(group) {
  const w = (id) => (ITEMS[id].ammo.pen >= 6 ? BREACH_WEIGHT : 1);
  let r = Math.random() * group.reduce((s, id) => s + w(id), 0);
  return group.find((id) => (r -= w(id)) <= 0) ?? group[0];
}
// 身上帶的備彈總價上限：貴的彈藥帶得少
const AMMO_WORTH = 640;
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

/** weights：{ light, regular, full } 的權重 */
export function rollMercenaryLoadout({ light: lightW, regular, full: fullW }) {
  const roll = Math.random() * (lightW + regular + fullW);
  const tier = roll < lightW ? 'light' : roll < lightW + regular ? 'regular' : 'full';
  const light = tier === 'light';
  const full = tier === 'full';
  const weapon = pickWeapon(light ? sidearms : weapons);
  const spare = full ? pickWeapon(sidearms.filter((id) => id !== weapon)) : null;
  const packId = pick(light ? [null, 'bag_pouch'] : packs);
  const ammoGroup = ITEMS[weapon].weapon.ammo;
  const ammo = ammoGroup && (full ? pickAmmo(AMMO_GROUPS[ammoGroup]) : ammoGroup);
  const supplies = ammo ? [makeItem(ammo, Math.min(ITEMS[ammo].stack, Math.round(AMMO_WORTH / ITEMS[ammo].value)))] : [];
  if (!light) supplies.push(makeItem(full ? 'medkit' : 'bandage'));
  if (full) supplies.push(makeItem(spare), makeItem(pick(runes)));
  const worn = light ? [null, null] : [pickArmor(armor[0]), pickArmor(full ? armor[1] : [null, ...armor[1]])];
  if (full && Math.random() < MASTER_ARMOR_CHANCE) {
    const id = pick(MASTER_ARMOR);
    worn[armorIndex(id)] = id;
  }
  return {
    tier, weapon, ammo, supplies, evasion: pick(EVASION_SKILLS),
    armor: worn,
    mods: light ? null : full ? 'all' : [0, 1], modGrades: 'elite',
    pack: packId ? makeItem(packId) : null,
  };
}
