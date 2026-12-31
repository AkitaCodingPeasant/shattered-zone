// 擺放物品試驗場的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。
export const DISTRICTS = [
  {"name":"桌上的鑰匙","x":9,"y":10},
  {"name":"寶物房","x":23,"y":10},
  {"name":"牆角","x":36,"y":9},
  {"name":"各類物品","x":22,"y":25},
];

export const PLAYER_SPAWNS = [[22,29]];

export const EXTRACTS = [
  {"x":41,"y":31,"name":"出口"},
];

export const CRATES = [];

export const ENEMY_SPAWNS = [];

export const BOSS_SPAWNS = [];

export const PROPS = [
  ["table",8,8,0],
];

export const DOORS = [];

// 直接擺在地上或桌上的物品：欄位說明見 src/data/groundLoot.js
export const ITEM_SPOTS = [
  {"x":9,"y":8,"loot":"key_hunter","chance":100},
  {"x":20,"y":8,"loot":"treasure","chance":100},
  {"x":23,"y":8,"loot":"relic","chance":100},
  {"x":26,"y":8,"loot":"arms","chance":100},
  {"x":25,"y":12,"loot":"contraband","chance":100},
  {"x":38,"y":11,"loot":"poleaxe","chance":100},
  {"x":5,"y":22,"loot":"greatsword","chance":100},
  {"x":8,"y":22,"loot":"duelpistol","chance":100},
  {"x":11,"y":22,"loot":"armor_plate","chance":100},
  {"x":14,"y":22,"loot":"helm_great","chance":100},
  {"x":17,"y":22,"loot":"bag_large","chance":100},
  {"x":20,"y":22,"loot":"rune_quake","chance":100},
  {"x":23,"y":22,"loot":"mod_brassscope_4","chance":100},
  {"x":26,"y":22,"loot":"ball_ap","chance":100,"qty":16},
  {"x":29,"y":22,"loot":"kit_fine","chance":100},
  {"x":32,"y":22,"loot":"gold","chance":100},
  {"x":35,"y":22,"loot":"key_castle","chance":100},
  {"x":38,"y":22,"loot":"token_witch","chance":100},
];
