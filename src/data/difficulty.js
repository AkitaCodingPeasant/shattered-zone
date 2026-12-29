/**
 * 地圖的敵人強度：maps/index.js 的 difficulty 指到這裡的等級，省略時用 DEFAULT_DIFFICULTY。
 * 強度不改血量與傷害，同一種敵人在每張地圖一樣耐打。
 *   types            一般敵人的兵種權重 [[兵種 id, 權重]]（守衛點固定是隊長，不受影響）
 *   maxWeaponRarity  一般敵人拿的武器最高稀有度（省略＝不限）
 *   ap               帶穿甲彈的機率倍率
 *   reaction         反應時間倍率（越大越慢）
 *   armorTiers       敵人甲級的權重 [[甲級, 權重]]（armor.js 的 ARMOR_TIERS）：和兵種無關，隊長除外；省略時依兵種的 ENEMY_ARMOR
 *   captainArmor     衛兵隊長的盔甲 { body, head }，各是 [[物品 id, 權重]]；省略時用 ENEMY_ARMOR 的 captain（板甲＋巨盔）。
 *                    表裡寫中立裝備，只決定等級，敵人會換成自己陣營的那件（factionArmor.js）
 *   packs            敵人背的背包機率表 { 掉落表 id: [[背包 id, 機率]] }，省略時用 items.js 的 ENEMY_PACKS
 *   crateSwap        箱子開出的物品換成別的 { 原物品 id: 換成的 id }，用來避免前期地圖開出太強的裝備
 *   masterArmor      衛兵隊長的胸甲或頭盔換成神工盔甲的機率（armor.js 的 MASTER_ARMOR，掉落時耐久已受損）
 *   mercenaries      傭兵的裝備權重 { light 輕裝, regular 一般, full 全裝 }；三種都抽得到，只改比例
 */
export const DEFAULT_DIFFICULTY = {
  types: [['bandit', 30], ['swordsman', 25], ['musketeer', 20], ['crossbowman', 25]],
  ap: 1,
  reaction: 1,
  masterArmor: 0,
  mercenaries: { light: 25, regular: 50, full: 25 },
};

/** 前期（柳渡村、新手關）的背包：最大到 20 格，旅行背包以上不出現 */
const EARLY_PACKS = {
  bandit: [['bag_pouch', 0.15], ['bag_satchel', 0.08], ['bag_vest', 0.08], ['bag_twin', 0.05]],
  merc: [['bag_vest', 0.1], ['bag_twin', 0.1], ['bag_small', 0.08], ['bag_courier', 0.03], ['bag_hunter', 0.03]],
  captain: [['bag_courier', 0.2], ['bag_hunter', 0.2]],
};

const LEVELS = {
  // 新手圖（柳渡村）：刺客為主、武器普通、反應慢，甲級 0～3
  1: { types: [['bandit', 50], ['swordsman', 20], ['musketeer', 12], ['crossbowman', 18]], maxWeaponRarity: 2, ap: 0, reaction: 1.2,
    armorTiers: [[0, 50], [1, 20], [2, 20], [3, 10]],
    packs: EARLY_PACKS,
    captainArmor: { body: [['armor_studded', 1]], head: [['helm_iron', 1]] },
    // 保險箱的名匠盔甲換成精工
    crateSwap: { armor_plate: 'armor_vest', armor_cuirass: 'armor_scale', armor_silvermail: 'armor_scale', helm_great: 'helm_visor', helm_silver: 'helm_visor' } },
  // 新手關（城外夜路）：武器同柳渡村，反應和一般地圖一樣快；裝備與站位寫在 scriptedMaps.js
  opening: { types: [['bandit', 50], ['swordsman', 20], ['musketeer', 12], ['crossbowman', 18]], maxWeaponRarity: 2, ap: 0, packs: EARLY_PACKS },
  // 海崖港城：一般敵人照預設，傭兵較常全裝；隊長多半穿精工，整套板甲＋巨盔約 5%
  2: { masterArmor: 0.05, mercenaries: { light: 15, regular: 50, full: 35 },
    captainArmor: {
      body: [['armor_scale', 40], ['armor_vest', 35], ['armor_plate', 25]],
      head: [['helm_iron', 40], ['helm_visor', 40], ['helm_great', 20]],
    } },
  // 斷風山驛：照預設，隊長穿 4～5 級，偶爾穿神工盔甲
  3: { masterArmor: 0.05,
    captainArmor: { body: [['armor_plate', 70], ['armor_cuirass', 30]], head: [['helm_great', 1]] } },
};

export const difficultyOf = (level) => ({ ...DEFAULT_DIFFICULTY, ...LEVELS[level] });
