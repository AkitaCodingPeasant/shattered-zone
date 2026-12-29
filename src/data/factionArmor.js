/**
 * 各陣營專屬的整套盔甲。數值在 armor.js，等級就是抗射。每個陣營只穿自己的裝備，玩家才能從裝備認出對方。
 *
 * 特色：
 *   拾荒者 1～3                   輕、便宜、不耐用
 *   劫掠民 1～3                   抗刃偏高
 *   黑商 2～5                     移動懲罰最小
 *   獵巫者 2～5                   耐久偏高、抗刃偏低，專門擋槍
 *   曼斯頓正規軍 3～5             最耐用、最重（還沒進戰局）
 *   格森斯獵團 2～5               頭盔不擋視野（低階的還會加視野）、耐久偏低（裝備能買到，人還沒進戰局）
 *
 * FACTION_ARMOR：陣營 → 等級 → [胸甲 id, 頭盔 id]，null 是還沒做的件
 * NEUTRAL_ARMOR：不屬於任何陣營的組合，玩家與傭兵在預覽裡穿這些
 */
import { ARMOR, ARMOR_SLOTS } from './armor.js';

export const FACTION_ARMOR = {
  wanderer: { 1: ['armor_leather', 'helm_leather'], 2: ['scav_quilt', 'scav_pot'], 3: ['scav_scrap', 'scav_patch'] },
  raider: { 1: ['raider_furvest', 'raider_furcap'], 2: ['armor_chain', 'raider_studcap'], 3: ['armor_studded', 'raider_skull'] },
  merchant: { 2: ['merchant_padded', 'merchant_hat'], 3: ['armor_scale', 'merchant_scale'], 4: ['armor_vest', 'merchant_visor'], 5: ['merchant_king', 'merchant_mask'] },
  witch: { 2: ['witch_coat', 'witch_tricorn'], 3: ['witch_cuirass', 'witch_helm'], 4: ['witch_judge', 'helm_visor'], 5: ['witch_heavy', 'witch_mask'] },
  regular: { 3: [null, 'helm_iron'], 4: ['armor_plate', null], 5: ['armor_cuirass', 'helm_great'] },
  tribe: { 2: ['tribe_hide', 'tribe_hat'], 3: ['tribe_bone', 'tribe_horn'], 4: ['tribe_warden', 'tribe_antler'], 5: ['tribe_stag', 'tribe_crown'] },
};

export const NEUTRAL_ARMOR = [
  ['armor_robe', 'helm_circlet'], ['armor_silvermail', 'helm_silver'], ['armor_rampart', 'helm_rampart'], ['armor_bladebreak', null],
];

/** 陣營自己最接近 tier 級的裝備 id（part：0 胸甲、1 頭盔）。沒有專屬裝備的陣營（傭兵）回傳 null */
export function factionPiece(faction, part, tier) {
  let best = null, gap = Infinity;
  for (const [level, set] of Object.entries(FACTION_ARMOR[faction] ?? {})) {
    const d = Math.abs(level - tier);
    if (set[part] && d < gap) { best = set[part]; gap = d; }
  }
  return best;
}

/** 把中立裝備 id 換成陣營自己同等級的那件；null（沒穿）與沒有專屬裝備的陣營維持原樣 */
export const factionWear = (faction, id) => id && (factionPiece(faction, ARMOR_SLOTS.indexOf(ARMOR[id].slot), ARMOR[id].ranged) ?? id);
