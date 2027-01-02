import { gunAmmo } from './ammo.js';

/** 四種口徑同一級的火器彈藥，每種口徑的權重都是 w */
const guns = (suffix, w, min, max) => gunAmmo(suffix).map((id) => [id, w, min, max]);

/**
 * 戰局裡可以搜的箱子。遊戲、地圖預覽與編輯器共用，外觀在 game/containerArt.js。
 *   label   名稱；short 編輯器分區統計用的一個字
 *   reveal  每搜出一件要幾秒：翻麻袋很快，開保險箱最慢
 *   grid    容器格子的寬、高（放不下時往下長）
 *   size    外形的寬、高、深（公尺），大鎖掛在正面
 *   foot    佔地（字元見 footprints.js）
 *   furniture 靠牆的家具：擺正，背對牆
 *   rolls   開出幾件 [最少, 最多]；loot 掉落表 [物品 id, 權重, 最小數量, 最大數量]，id 寫 'mod:<稀有度>' 是隨機一個該級配件
 * 地圖上的位置與種類在 maps/<id>/objects.js 的 CRATES。
 */
export const CONTAINERS = {
  crate: { label: '木箱', short: '木', reveal: 0.6, grid: [5, 4], size: [1.5, 0.9, 1.1], foot: ['xx'], rolls: [2, 4], loot: [
    ['nails', 20, 1, 4], ['leather', 10, 1, 3], ['iron_bar', 8, 1, 1], ['planks', 7, 1, 1], ['cloth_bolt', 6, 1, 1],
    ['hinges', 5, 1, 2], ['rope', 6, 1, 2], ['bricks', 7, 1, 1], ['chain', 3, 1, 1],
    ['tool_file', 4, 1, 1], ['tool_chisel', 4, 1, 1], ['tool_hammer', 4, 1, 1], ['tool_tongs', 3, 1, 1], ['tool_saw', 3, 1, 1],
    ...guns('', 1.8, 6, 14), ['arrow', 7, 8, 20], ['bolt', 7, 6, 14], ['kit_basic', 4, 1, 1], ['kit_fine', 2, 1, 1],
    ...guns('_soft', 0.6, 6, 12), ...guns('_heavy', 0.6, 6, 12), ['arrow_broad', 3, 6, 14], ['bolt_broad', 2, 6, 12],
    ['lamp', 4, 1, 1], ['helm_leather', 2, 1, 1], ['armor_leather', 1.5, 1, 1], ['bag_pouch', 2, 1, 1],
  ] },
  barrel: { label: '木桶', short: '桶', reveal: 0.4, grid: [4, 4], size: [1.7, 1.0, 0.85], foot: ['xx'], rolls: [2, 4], loot: [
    ['salt', 24, 1, 4], ['rope', 10, 1, 2], ['chain', 5, 1, 1], ['spirits', 20, 1, 1], ['lamp_oil', 18, 1, 1], ['nails', 10, 2, 5], ['saltpeter', 6, 1, 2], ['sulfur', 3, 1, 1], ['powder_keg', 2, 1, 1], ['kit_basic', 2, 1, 1], ['kit_fine', 1, 1, 1],
  ] },
  sack: { label: '麻布袋堆', short: '袋', reveal: 0.4, grid: [4, 4], size: [1.6, 0.75, 0.9], foot: ['xx'], rolls: [2, 4], loot: [
    ['herbs', 24, 1, 4], ['tobacco', 22, 1, 3], ['salt', 16, 1, 3], ['leather', 12, 1, 3], ['cloth_bolt', 8, 1, 1], ['arrow', 6, 6, 14], ['kit_basic', 2.5, 1, 1], ['kit_fine', 1.5, 1, 1], ['bag_pouch', 2.5, 1, 1],
  ] },
  cupboard: { label: '櫥櫃', short: '櫥', reveal: 0.5, grid: [5, 3], size: [1.7, 1.3, 0.65], foot: ['xx'], furniture: true, rolls: [2, 4], loot: [
    ['candles', 20, 1, 2], ['spirits', 14, 1, 1], ['salt', 14, 1, 3], ['tobacco', 14, 1, 2], ['herbs', 10, 1, 3], ['copperpot', 4, 1, 1],
    ['lamp', 4, 1, 1], ['kit_basic', 4, 1, 1], ['kit_fine', 3, 1, 1], ['candlestick', 1, 1, 1], ['amber', 1, 1, 1],
  ] },
  wardrobe: { label: '衣櫃', short: '衣', reveal: 0.5, grid: [5, 4], size: [1.7, 1.45, 0.75], foot: ['xx'], furniture: true, rolls: [1, 3], loot: [
    ['cloth_bolt', 24, 1, 1], ['leather', 26, 1, 3], ['candles', 10, 1, 1], ['helm_leather', 7, 1, 1], ['armor_leather', 5, 1, 1], ['bag_pouch', 7, 1, 1],
    ['bag_small', 2, 1, 1], ['armor_studded', 1, 1, 1], ['pocketwatch', 3, 1, 1], ['medal', 2, 1, 1], ['painting', 0.15, 1, 1],
  ] },
  bureau: { label: '書桌', short: '桌', reveal: 0.7, grid: [5, 3], size: [1.7, 0.95, 0.8], foot: ['xx'], furniture: true, rolls: [1, 3], loot: [
    ['candles', 24, 1, 2], ['tobacco', 18, 1, 2], ['old_book', 26, 1, 1], ['tool_caliper', 4, 1, 1], ['rune_ink', 2, 1, 1], ['pocketwatch', 2, 1, 1], ['letter', 2, 1, 1],
    ['medal', 2, 1, 1], ['sea_chart', 1.5, 1, 1], ['smuggler_coin', 2, 1, 2],
  ] },
  toolbox: { label: '工具箱', short: '工', reveal: 0.6, grid: [5, 4], size: [1.5, 0.7, 0.8], foot: ['xx'], rolls: [2, 4], loot: [
    ['nails', 18, 2, 6], ['iron_bar', 8, 1, 1], ['gears', 9, 1, 1], ['planks', 5, 1, 1], ['hinges', 10, 1, 2], ['chain', 6, 1, 1], ['springs', 6, 1, 1], ['lock_core', 3, 1, 1],
    ['tool_file', 11, 1, 1], ['tool_chisel', 11, 1, 1], ['tool_hammer', 9, 1, 1], ['tool_tongs', 9, 1, 1], ['tool_wrench', 9, 1, 1], ['tool_saw', 7, 1, 1],
    ['tool_drill', 4, 1, 1], ['tool_caliper', 2, 1, 1], ['toolkit', 1.2, 1, 1],
  ] },
  medical: { label: '醫療箱', short: '醫', reveal: 0.5, grid: [4, 3], size: [0.95, 0.7, 0.8], foot: ['x'], rolls: [2, 3], loot: [
    ['kit_basic', 22, 1, 1], ['kit_fine', 18, 1, 1], ['kit_leather', 3, 1, 1], ['kit_roll', 0.3, 1, 1], ['kit_chest', 0.6, 1, 1],
    ['potion_regen', 0.15, 1, 1], ['potion_iron', 0.15, 1, 1], ['potion_haste', 0.15, 1, 1], ['potion_focus', 0.15, 1, 1], ['potion_revive', 0.03, 1, 1], ['herbs', 12, 1, 3], ['suture', 9, 1, 1], ['scalpel', 7, 1, 1], ['distiller', 6, 1, 1], ['bonesaw', 4, 1, 1], ['doctor_bag', 0.8, 1, 1],
  ] },
  ammo: { label: '彈藥箱', short: '彈', reveal: 0.6, grid: [5, 3], size: [1.5, 0.6, 0.75], foot: ['xx'], rolls: [2, 4], loot: [
    ...guns('', 4.5, 10, 24), ...guns('_soft', 1.2, 8, 16), ...guns('_heavy', 1.5, 8, 16), ...guns('_hard', 1.3, 8, 16),
    ['arrow', 14, 15, 30], ['bolt', 14, 10, 24], ['arrow_broad', 6, 8, 16], ['bolt_broad', 6, 8, 16],
    ...guns('_ap', 2.4, 6, 14), ...guns('_steel', 0.5, 4, 10), ...guns('_breach', 0.2, 3, 6),
    ['arrow_bodkin', 7, 8, 16], ['bolt_bodkin', 7, 6, 14], ['bolt_ap', 2, 4, 10], ['arrow_steel', 2, 4, 10], ['bolt_breach', 0.7, 3, 6],
    ['sulfur', 12, 1, 3], ['saltpeter', 12, 1, 3], ['powder_keg', 5, 1, 1], ['springs', 5, 1, 1],
  ] },
  weapon: { label: '武器箱', short: '武', reveal: 0.8, grid: [6, 4], size: [1.7, 0.6, 0.8], foot: ['xx'], rolls: [1, 3], loot: [
    ...guns('', 2.2, 10, 24), ['arrow', 7, 15, 30], ['bolt', 7, 10, 24],
    ...guns('_ap', 1.2, 6, 14), ['arrow_bodkin', 3, 8, 16], ['bolt_bodkin', 3, 6, 14],
    ['armor_leather', 4, 1, 1], ['armor_studded', 2, 1, 1], ['armor_chain', 2, 1, 1], ['helm_leather', 4, 1, 1], ['helm_iron', 2, 1, 1],
    ['armor_vest', 1, 1, 1], ['armor_scale', 1, 1, 1], ['helm_visor', 1, 1, 1],
    ['musket', 4, 1, 1], ['rifle', 3, 1, 1], ['blunderbuss', 5, 1, 1], ['doublebarrel', 4, 1, 1], ['longbow', 6, 1, 1],
    ['crossbow', 5, 1, 1], ['repeater', 4, 1, 1], ['longsword', 6, 1, 1], ['spear', 6, 1, 1],
    ['flintpistol', 7, 1, 1], ['dagger', 8, 1, 1], ['handxbow', 7, 1, 1],
    // 變體武器：權重依稀有度（1 級 6、2 級 4、3 級 3、4 級 1）
    ['skinner', 6, 1, 1], ['saber', 4, 1, 1], ['boarspear', 4, 1, 1], ['stiletto', 4, 1, 1], ['carbine', 4, 1, 1],
    ['sawnoff', 4, 1, 1], ['twinpistol', 4, 1, 1], ['recurve', 4, 1, 1], ['twinhandxbow', 4, 1, 1],
    ['greatsword', 3, 1, 1], ['poleaxe', 3, 1, 1], ['boatgun', 3, 1, 1], ['warbow', 3, 1, 1],
    ['militiagun', 6, 1, 1], ['pitchfork', 6, 1, 1], ['fowler', 4, 1, 1], ['hatchet', 4, 1, 1],
    ['revolverrifle', 3, 1, 1], ['tuberifle', 3, 1, 1], ['overunder', 3, 1, 1],
    ['matchlock', 3, 1, 1], ['pipegun', 3, 1, 1], ['officerpistol', 3, 1, 1], ['silentgun', 2, 1, 1],
    ['hornknife', 4, 1, 1], ['birchbow', 4, 1, 1], ['leafspear', 3, 1, 1], ['windlassxbow', 3, 1, 1], ['birchgun', 3, 1, 1], ['antlerbow', 1, 1, 1],
    ['volleygun', 3, 1, 1], ['rapier', 3, 1, 1], ['warhammer', 3, 1, 1], ['pepperbox', 3, 1, 1], ['assassinxbow', 3, 1, 1], ['wallgun', 1, 1, 1],
    ['deerrifle', 1, 1, 1], ['lightrifle', 1, 1, 1], ['duelpistol', 1, 1, 1], ['heavyxbow', 1, 1, 1],
    ['eng_wave', 2, 1, 1], ['eng_flow', 2, 1, 1], ['eng_breach', 2, 1, 1],
    ['mod:2', 10, 1, 1], ['mod:3', 4, 1, 1], ['springs', 6, 1, 2], ['smuggler_coin', 8, 1, 3],
  ] },
  runebox: { label: '符文匣', short: '符', reveal: 1.0, grid: [3, 3], size: [0.85, 0.75, 0.7], foot: ['x'], rolls: [1, 2], loot: [
    ['blank_silver', 48, 1, 2], ['rune_ink', 30, 1, 1], ['mithril_bar', 3, 1, 1], ['amber', 6, 1, 1],
    ['rune_echo', 1, 1, 1], ['rune_wall', 1, 1, 1], ['rune_reveal', 1, 1, 1], ['rune_brand', 1, 1, 1], ['rune_mend', 1, 1, 1], ['rune_blink', 1, 1, 1],
  ] },
  safe: { label: '保險箱', short: '保', reveal: 1.4, grid: [4, 4], size: [1.0, 1.2, 0.95], foot: ['x'], rolls: [1, 3], loot: [
    ['pocketwatch', 22, 1, 1], ['letter', 18, 1, 1], ['lamp', 14, 1, 2], ['smuggler_coin', 18, 1, 4], ['medal', 10, 1, 1], ['sea_chart', 7, 1, 1], ['amber', 6, 1, 1], ['lock_core', 5, 1, 1], ['candlestick', 9, 1, 1], ['ruby', 9, 1, 1], ['gold', 5, 1, 1], ['mithril_bar', 1.5, 1, 1],
    ['armor_robe', 2, 1, 1], ['helm_circlet', 2, 1, 1], ['armor_plate', 1, 1, 1], ['helm_great', 1, 1, 1],
    ['armor_cuirass', 1, 1, 1], ['armor_silvermail', 1, 1, 1], ['helm_silver', 1, 1, 1],
    ['rune_echo', 3, 1, 1], ['rune_wall', 2, 1, 1], ['rune_reveal', 2, 1, 1], ['rune_brand', 2, 1, 1], ['rune_mend', 2, 1, 1], ['rune_blink', 2, 1, 1],
    ['mod:4', 1, 1, 1],
    ['potion_regen', 0.6, 1, 1], ['potion_iron', 0.6, 1, 1], ['potion_haste', 0.6, 1, 1], ['potion_focus', 0.6, 1, 1], ['potion_revive', 0.5, 1, 1],
  ] },
};

const SOURCES_SHOWN = 3;
const weightOf = (c) => c.loot.reduce((s, e) => s + e[1], 0);
/** 物品最常從哪幾種箱子開出來（名稱，常見的在前） */
export const sourcesOf = (id) => Object.values(CONTAINERS)
  .map((c) => [c.label, (c.loot.find((e) => e[0] === id)?.[1] ?? 0) / weightOf(c) * (c.rolls[0] + c.rolls[1])])
  .filter(([, p]) => p > 0).sort((a, b) => b[1] - a[1]).slice(0, SOURCES_SHOWN).map(([label]) => label);
