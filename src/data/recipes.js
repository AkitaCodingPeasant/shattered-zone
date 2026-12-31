/**
 * 藏身處的製作：雜物換雜物。每個設施一次做一樣，打完幾局後完成（不論有沒有活著回來），再到倉庫的「製作」分頁領取。
 * CRAFT_STATIONS 設施 id（和 hideout.js 的 STATIONS 相同）→ 名稱
 * RECIPES：
 *   id、station 在哪個設施做；out 成品 [物品 id, 數量]；needs 材料 [[物品 id, 數量]]，開始時從倉庫扣（含容器裡的）；raids 要打完幾局
 * 進行中的製作存在 save.crafts，由 core/crafting.js 處理。
 */
export const CRAFT_STATIONS = { workbench: '工作台', herbs: '藥草台' };

export const RECIPES = [
  { id: 'toolkit', station: 'workbench', out: ['toolkit', 1], needs: [['tool_hammer', 1], ['tool_tongs', 1], ['tool_wrench', 1], ['tool_saw', 1]], raids: 1 },
  { id: 'doctor_bag', station: 'herbs', out: ['doctor_bag', 1], needs: [['scalpel', 1], ['bonesaw', 1], ['suture', 1], ['distiller', 1]], raids: 2 },
  { id: 'kit_chest', station: 'herbs', out: ['kit_chest', 1], needs: [['doctor_bag', 1], ['herbs', 5], ['suture', 2], ['cloth_bolt', 1]], raids: 2 },
  { id: 'potion_revive', station: 'herbs', out: ['potion_revive', 1], needs: [['herbs', 10], ['distiller', 2], ['amber', 2], ['ruby', 1]], raids: 3 },
];
export const RECIPE = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/** 用得到這樣物品的配方 */
export const recipesUsing = (id) => RECIPES.filter((r) => r.needs.some(([need]) => need === id));
