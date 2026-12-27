// 藏身處（冒險者公會的舊地下室）的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。
// 可以按 E 的地點與假人寫在 src/data/hideout.js，搬動家具時要一起改。
export const DISTRICTS = [
  {"name":"大廳","x":12,"y":15},
  {"name":"訓練場","x":30,"y":15},
];

export const PLAYER_SPAWNS = [[14,18]];

export const EXTRACTS = [];

// [x, y, 種類]
export const CRATES = [];

export const ENEMY_SPAWNS = [];

// [種類, x, y, 轉向（×90°）]
export const PROPS = [
  ["stove",4,10,0], ["desk",11,14,0], ["stack",17,10,0], ["shelf",19,10,0], ["shelf",15,10,0], ["barrels",4,19,0],
  ["table",4,4,0], ["slab",7,7,0], ["brokencase",7,4,0],
  ["vat",10,4,0], ["slab",13,5,0], ["brokencase",10,8,0],
  ["altar",16,4,0], ["slab",19,7,0], ["brokencase",16,8,0],
  ["bunk",4,23,0], ["bunk",9,22,0], ["slab",7,26,0],
  ["stack",23,10,0], ["barrels",23,20,0], ["rack",27,10,0], ["log",30,20,0],
];

export const DOORS = [];
