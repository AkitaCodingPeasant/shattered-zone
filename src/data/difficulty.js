/**
 * 地圖的敵人強度：maps/index.js 的 difficulty 指到這裡的等級，省略時用 DEFAULT_DIFFICULTY。
 * 強度不改血量與傷害，同一種敵人在每張地圖一樣耐打。
 *   types            一般敵人拿哪一類武器的權重 [[敵人種類 id, 權重]]：bandit 短兵、swordsman 長兵、musketeer 火槍、crossbowman 弓弩（守衛點固定是隊長，不受影響）
 *   maxWeaponRarity  武器最高稀有度（省略＝不限），gear 沒列的陣營用
 *   ap               帶穿甲彈的機率倍率
 *   reaction         反應時間倍率（越大越慢）
 *   gear             各陣營的裝備等級 { 陣營 id: { tiers, captain, weapon, captainWeapon, master } }，沒列的陣營依兵種穿 ENEMY_ARMOR（armor.js）
 *     tiers          盔甲等級的權重 [[等級, 權重]]，0＝沒穿；胸甲與頭盔同級，和兵種無關。陣營沒有那一級時穿最接近的（factionArmor.js）
 *     captain        隊長的盔甲等級
 *     weapon         武器最高稀有度；captainWeapon 是隊長的，省略時相同
 *     master         隊長的胸甲或頭盔換成神工盔甲的機率（armor.js 的 MASTER_ARMOR，掉落時耐久已受損）
 *   packs            敵人背的背包機率表 { 掉落表 id: [[背包 id, 機率]] }，省略時用 items.js 的 ENEMY_PACKS
 *   crateSwap        箱子開出的物品換成別的 { 原物品 id: 換成的 id }，用來避免前期地圖開出太強的裝備
 *   mercenaries      傭兵的裝備權重 { light 輕裝, regular 一般, full 全裝 }；三種都抽得到，只改比例
 */
export const DEFAULT_DIFFICULTY = {
  types: [['bandit', 15], ['swordsman', 25], ['musketeer', 30], ['crossbowman', 30]],
  ap: 1,
  reaction: 1,
  mercenaries: { light: 25, regular: 50, full: 25 },
};

/** 前期（柳渡村、新手關）的背包：最大到 30 格，旅行背包以上不出現 */
const EARLY_PACKS = {
  bandit: [['bag_pouch', 0.15], ['bag_satchel', 0.08], ['bag_vest', 0.08], ['bag_twin', 0.05]],
  merc: [['bag_vest', 0.1], ['bag_twin', 0.1], ['bag_small', 0.08], ['bag_courier', 0.03], ['bag_hunter', 0.03]],
  captain: [['bag_courier', 0.2], ['bag_hunter', 0.2]],
};

/** 前期的箱子不出皮革藥包與軍醫藥箱，中期才出現 */
const EARLY_KITS = { kit_leather: 'kit_fine', kit_chest: 'kit_fine' };

const LEVELS = {
  // 新手圖（柳渡村）：近戰一半、武器普通、反應慢，盔甲 0～3 級
  1: { types: [['bandit', 30], ['swordsman', 20], ['musketeer', 20], ['crossbowman', 30]], maxWeaponRarity: 2, ap: 0, reaction: 1.2,
    gear: {
      wanderer: { tiers: [[0, 60], [1, 30], [2, 10]], captain: 2, weapon: 2 },
      raider: { tiers: [[0, 40], [1, 30], [2, 25], [3, 5]], captain: 3, weapon: 2 },
      witch: { tiers: [[0, 30], [2, 55], [3, 15]], captain: 3, weapon: 2 },
    },
    packs: EARLY_PACKS,
    // 保險箱的名匠盔甲換成精工
    crateSwap: { ...EARLY_KITS, armor_plate: 'armor_vest', armor_cuirass: 'armor_scale', armor_silvermail: 'armor_scale', helm_great: 'helm_visor', helm_silver: 'helm_visor' } },
  // 新手關（城外夜路）：武器同柳渡村，反應和一般地圖一樣快；裝備與站位寫在 scriptedMaps.js
  opening: { types: [['bandit', 30], ['swordsman', 20], ['musketeer', 20], ['crossbowman', 30]], maxWeaponRarity: 2, ap: 0, packs: EARLY_PACKS, crateSwap: EARLY_KITS },
  // 海崖港城：傭兵較常全裝
  2: { mercenaries: { light: 15, regular: 50, full: 35 },
    gear: {
      wanderer: { tiers: [[0, 20], [1, 40], [2, 30], [3, 10]], captain: 3, weapon: 2 },
      raider: { tiers: [[0, 10], [1, 20], [2, 45], [3, 25]], captain: 3, weapon: 3 },
      merchant: { tiers: [[2, 45], [3, 40], [4, 15]], captain: 4, weapon: 3, captainWeapon: 4, master: 0.05 },
      witch: { tiers: [[2, 35], [3, 45], [4, 20]], captain: 4, weapon: 3, captainWeapon: 4, master: 0.05 },
      regular: { tiers: [[3, 65], [4, 35]], captain: 4, weapon: 3, captainWeapon: 4, master: 0.05 },
    } },
  // 斷風山驛：後期，獵巫者、獵團、黑商 3 級與 4 級各半。5 級甲留給 Boss 與少數傭兵，傭兵裝備同港城
  3: { mercenaries: { light: 15, regular: 50, full: 35 }, gear: {
    wanderer: { tiers: [[1, 30], [2, 45], [3, 25]], captain: 3, weapon: 2 },
    raider: { tiers: [[1, 10], [2, 40], [3, 50]], captain: 3, weapon: 3, captainWeapon: 4 },
    merchant: { tiers: [[3, 50], [4, 50]], captain: 4, weapon: 3, captainWeapon: 4, master: 0.05 },
    tribe: { tiers: [[3, 50], [4, 50]], captain: 4, weapon: 3, captainWeapon: 4, master: 0.05 },
    witch: { tiers: [[3, 50], [4, 50]], captain: 4, weapon: 3, captainWeapon: 4, master: 0.05 },
  } },
};

export const difficultyOf = (level) => ({ ...DEFAULT_DIFFICULTY, ...LEVELS[level] });
