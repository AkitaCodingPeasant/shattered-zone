// 藏身處（冒險者公會的舊地下室）的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。
// 可以按 E 的地點與假人寫在 src/data/hideout.js，搬動家具時要一起改。
export const DISTRICTS = [
  {"name":"大廳","x":17,"y":20},
  {"name":"訓練場","x":41,"y":19},
  {"name":"軍械廳","x":40,"y":8},
];

export const PLAYER_SPAWNS = [[17,23]];

export const EXTRACTS = [];

// [x, y, 種類]
export const CRATES = [];

export const ENEMY_SPAWNS = [];

// [種類, x, y, 轉向（×90°）]
export const PROPS = [
  // 大廳：中央地圖桌、西南角爐火與長椅
  ["carpet",15,18,0], ["desk",15,18,0], ["lamp",12,17,0], ["lamp",20,17,0], ["lamp",20,24,0],
  ["stove",4,20,0], ["carpet",7,20,1], ["table",11,20,1], ["table",7,24,0], ["barrels",4,25,0], ["lamp",11,24,0],
  ["banner",16,13,0], ["banner",22,13,0], ["stack",28,13,0], ["barrels",28,25,0], ["barrels",10,13,0],
  // 倉庫
  ["shelf",9,5,0], ["shelf",11,5,0], ["shelf",13,5,0], ["stack",9,8,0], ["barrels",9,11,0], ["stack",14,8,0], ["lamp",11,7,0],
  // 還沒擴建：工作台、藥草台
  ["table",17,5,0], ["brokencase",21,5,0], ["slab",17,10,0], ["log",18,8,0],
  ["vat",24,5,0], ["slab",28,6,0], ["brokencase",28,10,0], ["barrels",24,10,0],
  // 還沒擴建：休息處、符文桌
  ["bunk",4,29,0], ["bunk",11,29,0], ["mirror",10,28,0], ["slab",8,32,0], ["brokencase",4,32,0],
  ["altar",21,29,0], ["slab",19,32,0], ["brokencase",26,31,0],
  // 軍械廳：武器架、三個假人的底座（掛上去的東西由 game/armoryView.js 擺）
  ["weaponwall",35,5,0], ["dollstand",43,6,0], ["dollstand",46,6,0], ["dollstand",49,6,0],
  ["carpet",37,8,1], ["lamp",32,6,0], ["lamp",40,5,0], ["lamp",47,8,0], ["barrels",49,10,0],
  // 訓練場
  ["rack",33,12,0], ["rack",36,12,0], ["banner",40,12,0], ["banner",46,12,0], ["stack",49,12,0], ["barrels",31,26,0],
  ["log",38,26,0], ["stack",49,25,0], ["lamp",34,14,0], ["lamp",34,24,0], ["lamp",47,14,0], ["lamp",47,23,0],
];

export const DOORS = [];
