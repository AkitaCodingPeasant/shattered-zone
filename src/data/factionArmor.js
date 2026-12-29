/**
 * 各陣營專屬的整套盔甲。等級照胸甲（頭盔）的抗射。
 * 目前只給角色預覽使用：敵人的穿戴、掉落與商店還是看 armor.js 和 difficulty.js。
 *
 * DRAFT_ARMOR：只有外觀、數值還沒定的盔甲，不是物品，戰局裡拿不到。數值定案後搬進 armor.js 的 ARMOR。
 *   name 名稱；slot 部位（body／head）；tier 等級；look 外觀（game/factionArmorArt.js）
 * FACTION_ARMOR：陣營 → 等級 → [胸甲 id, 頭盔 id]，null 是還沒做的件
 * NEUTRAL_ARMOR：不屬於任何陣營的組合，玩家與傭兵在預覽裡穿這些
 */
export const DRAFT_ARMOR = {
  raider_furvest: { name: '毛皮背心',   slot: 'body', tier: 1, look: 'raiderFurVest' },
  raider_furcap:  { name: '毛皮帽',     slot: 'head', tier: 1, look: 'raiderFurCap' },
  raider_studcap: { name: '鉚釘皮盔',   slot: 'head', tier: 2, look: 'raiderStudCap' },
  raider_skull:   { name: '獸骨鐵盔',   slot: 'head', tier: 3, look: 'raiderSkull' },
  merchant_padded: { name: '油布夾甲',  slot: 'body', tier: 2, look: 'merchantPadded' },
  merchant_king:  { name: '走私王夾甲', slot: 'body', tier: 5, look: 'merchantKing' },
  merchant_hat:   { name: '油布硬帽',   slot: 'head', tier: 2, look: 'merchantHat' },
  merchant_scale: { name: '鱗片盔',     slot: 'head', tier: 3, look: 'merchantScale' },
  merchant_visor: { name: '護目鋼盔',   slot: 'head', tier: 4, look: 'merchantGoggles' },
  merchant_mask:  { name: '走私王面甲', slot: 'head', tier: 5, look: 'merchantMask' },
  witch_coat:    { name: '執法皮甲',   slot: 'body', tier: 2, look: 'witchCoat' },
  witch_cuirass: { name: '黑鋼胸甲',   slot: 'body', tier: 3, look: 'witchCuirass' },
  witch_judge:   { name: '審判官甲',   slot: 'body', tier: 4, look: 'witchJudge' },
  witch_heavy:   { name: '處刑者重甲', slot: 'body', tier: 5, look: 'witchHeavy' },
  witch_tricorn: { name: '硬皮三角帽', slot: 'head', tier: 2, look: 'witchTricorn' },
  witch_helm:    { name: '鋼簷三角盔', slot: 'head', tier: 3, look: 'witchHelm' },
  witch_mask:    { name: '處刑者面甲', slot: 'head', tier: 5, look: 'witchMask' },
};

export const FACTION_ARMOR = {
  wanderer: { 1: ['armor_leather', 'helm_leather'] },
  raider: { 1: ['raider_furvest', 'raider_furcap'], 2: ['armor_chain', 'raider_studcap'], 3: ['armor_studded', 'raider_skull'] },
  merchant: { 2: ['merchant_padded', 'merchant_hat'], 3: ['armor_scale', 'merchant_scale'], 4: ['armor_vest', 'merchant_visor'], 5: ['merchant_king', 'merchant_mask'] },
  witch: { 2: ['witch_coat', 'witch_tricorn'], 3: ['witch_cuirass', 'witch_helm'], 4: ['witch_judge', 'helm_visor'], 5: ['witch_heavy', 'witch_mask'] },
  regular: { 3: [null, 'helm_iron'], 4: ['armor_plate', null], 5: ['armor_cuirass', 'helm_great'] },
};

export const NEUTRAL_ARMOR = [
  ['armor_robe', 'helm_circlet'], ['armor_silvermail', 'helm_silver'], ['armor_rampart', 'helm_rampart'], ['armor_bladebreak', null],
];
