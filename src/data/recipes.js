/**
 * 藏身處工作室的製作。每個設施一次做一樣，打完幾局後完成（不論有沒有活著回來），再到倉庫的「製作」分頁領取。
 * CRAFT_STATIONS 設施 id（和 hideout.js 的 WORKSHOP 相同）→ 名稱
 * RECIPES：
 *   id、station 在哪個設施做；level 設施要幾級才開放；out 成品 [物品 id, 數量]；needs 材料 [[物品 id, 數量]]，開始時從倉庫扣（含容器裡的）；raids 要打完幾局
 *   up 升級配件：吃掉低一級的同款配件，由 MODS 自動產生，介面只列出倉庫裡有的配件
 *   新配方的材料總價抓成品的七到九成，不要讓玩家做來轉賣
 * 進行中的製作存在 save.crafts，由 core/crafting.js 處理。
 */
import { MODS } from './mods.js';

export const CRAFT_STATIONS = { herbs: '藥草台', workbench: '工作台' };

/** 配件升到這個稀有度的條件與材料（另外吃掉一個低一級的同款） */
const MOD_UPGRADES = {
  3: { level: 2, raids: 1, needs: [['springs', 1], ['gears', 1]] },
  4: { level: 3, raids: 2, needs: [['tool_caliper', 1], ['lock_core', 1]] },
};
const modUpgrades = Object.entries(MODS).flatMap(([key, { base, rarity }]) => {
  const up = MOD_UPGRADES[rarity], from = rarity === 3 ? base : `${base}_${rarity - 1}`;
  if (!up || key === base || !MODS[from]) return []; // 只出單一稀有度的配件不能升級
  return [{ id: `up_${key}`, station: 'workbench', level: up.level, up: true, out: [`mod_${key}`, 1], needs: [[`mod_${from}`, 1], ...up.needs], raids: up.raids }];
});
const rune = (id) => ({ id, station: 'workbench', level: 2, out: [id, 1], needs: [['blank_silver', 1], ['rune_ink', 1]], raids: 2 });
const masterMod = (key) => ({ id: `mod_${key}`, station: 'workbench', level: 3, out: [`mod_${key}`, 1], needs: [['tool_caliper', 2], ['springs', 3], ['gears', 3]], raids: 3 });

export const RECIPES = [
  { id: 'kit_basic', station: 'herbs', level: 1, out: ['kit_basic', 2], needs: [['herbs', 3], ['suture', 1]], raids: 1 },
  { id: 'kit_leather', station: 'herbs', level: 1, out: ['kit_leather', 1], needs: [['herbs', 5], ['suture', 2], ['leather', 3]], raids: 1 },
  { id: 'doctor_bag', station: 'herbs', level: 1, out: ['doctor_bag', 1], needs: [['scalpel', 1], ['bonesaw', 1], ['suture', 1], ['distiller', 1]], raids: 2 },
  { id: 'kit_fine', station: 'herbs', level: 2, out: ['kit_fine', 1], needs: [['herbs', 5], ['suture', 2], ['leather', 1]], raids: 1 },
  { id: 'potion_haste', station: 'herbs', level: 2, out: ['potion_haste', 1], needs: [['herbs', 5], ['salt', 4], ['tobacco', 3], ['spirits', 1], ['distiller', 1]], raids: 2 },
  { id: 'potion_regen', station: 'herbs', level: 2, out: ['potion_regen', 1], needs: [['herbs', 8], ['distiller', 2], ['spirits', 2], ['copperpot', 1]], raids: 2 },
  { id: 'potion_focus', station: 'herbs', level: 3, out: ['potion_focus', 1], needs: [['herbs', 6], ['distiller', 2], ['candles', 3], ['rune_ink', 1]], raids: 2 },
  { id: 'potion_iron', station: 'herbs', level: 3, out: ['potion_iron', 1], needs: [['herbs', 6], ['distiller', 2], ['iron_bar', 2], ['amber', 1]], raids: 2 },
  { id: 'kit_chest', station: 'herbs', level: 3, out: ['kit_chest', 1], needs: [['doctor_bag', 1], ['herbs', 5], ['suture', 2], ['cloth_bolt', 1]], raids: 2 },
  { id: 'potion_revive', station: 'herbs', level: 3, out: ['potion_revive', 1], needs: [['herbs', 10], ['distiller', 2], ['amber', 2], ['ruby', 1]], raids: 3 },
  { id: 'toolkit', station: 'workbench', level: 1, out: ['toolkit', 1], needs: [['tool_hammer', 1], ['tool_tongs', 1], ['tool_wrench', 1], ['tool_saw', 1]], raids: 1 },
  ...['rune_quake', 'rune_wall', 'rune_brand', 'rune_blink'].map(rune),
  ...['quickload', 'holdrest', 'serrated'].map(masterMod),
  ...modUpgrades,
];
export const RECIPE = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/** 用得到這樣物品的配方 */
export const recipesUsing = (id) => RECIPES.filter((r) => r.needs.some(([need]) => need === id));
