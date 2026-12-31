// 藏身處（冒險者公會的舊地下室）的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。
// 可以按 E 的地點與假人寫在 src/data/hideout.js，搬動家具時要一起改。
export const DISTRICTS = [
  {"name":"大廳","x":17,"y":20},
  {"name":"訓練場","x":41,"y":19},
  {"name":"軍械廳","x":23,"y":9},
];

export const PLAYER_SPAWNS = [[17,23]];

export const EXTRACTS = [];

// [x, y, 種類, { keys: [鑰匙 id] }?]：第四項是鎖，見 src/data/keys.js
export const CRATES = [];

// [x, y, 'post'|'guard'?]：有填就優先生成；guard 另外帶一名衛兵隊長
export const ENEMY_SPAWNS = [];

// Boss 點：chance 是生成機率（%），同一位 Boss 加總不超過 100；欄位說明見 src/data/bossSites.js
export const BOSS_SPAWNS = [];

// [種類, x, y, 轉向（×90°）]
export const PROPS = [
  ["carpet",15,18,0], ["desk",15,18,0], ["stove",4,20,0],
  ["carpet",7,20,1], ["table",11,20,1], ["table",7,24,0], ["barrels",4,25,0], ["banner",16,13,0],
  ["banner",22,13,0], ["stack",28,13,0], ["barrels",28,25,0], ["shelf",9,5,0], ["shelf",11,5,0], ["shelf",13,5,0],
  ["stack",9,8,0], ["barrels",9,11,0], ["stack",14,8,0], ["bunk",4,29,0], ["bunk",11,29,0],
  ["mirror",10,28,0], ["slab",8,32,0], ["brokencase",4,32,0], ["altar",21,29,0], ["slab",19,32,0], ["brokencase",26,31,0],
  ["weaponwall",17,5,0], ["dollstand",24,6,0], ["dollstand",26,6,0], ["dollstand",28,6,0], ["carpet",18,8,0],
  ["rack",33,12,0], ["rack",36,12,0], ["banner",40,12,0], ["banner",46,12,0],
  ["stack",49,12,0], ["barrels",31,26,0], ["log",38,26,0], ["stack",49,25,0],
  ["barrels",4,15,0],
];

// 上鎖的門與單向門：欄位說明見 src/data/keys.js
export const DOORS = [];

// 直接擺在地上或桌上的物品：欄位說明見 src/data/groundLoot.js
export const ITEM_SPOTS = [];
