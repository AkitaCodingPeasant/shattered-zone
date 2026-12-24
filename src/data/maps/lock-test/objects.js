// 鑰匙與門試驗場的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。
export const DISTRICTS = [
  {"name":"寶庫","x":9,"y":9},
  {"name":"鬥場","x":28,"y":9},
  {"name":"上鎖的箱子","x":9,"y":27},
  {"name":"捷徑","x":39,"y":33},
];

export const PLAYER_SPAWNS = [[18,30]];

export const EXTRACTS = [
  {"x":41,"y":35,"name":"東側出口"},
];

// [x, y, 種類, { keys: [鑰匙 id] }?]：第四項是鎖，見 src/data/keys.js
export const CRATES = [
  [6,6,"weapon"], [10,6,"safe"], [12,10,"safe"], [6,10,"medical"],
  [7,24,"weapon",{"keys":["key_test_iron"]}], [10,24,"crate"], [7,28,"safe",{"keys":["key_test_iron"]}], [11,31,"safe",{"keys":["key_test_rusty"]}],
];

// [x, y, 'guard'?]：guard 一定會生成衛兵隊長
export const ENEMY_SPAWNS = [];

// Boss 點：chance 是生成機率（%），同一位 Boss 加總不超過 100；欄位說明見 src/data/bossSites.js
export const BOSS_SPAWNS = [];

// [種類, x, y, 轉向（×90°）]
export const PROPS = [];

// 上鎖的門：欄位說明見 src/data/keys.js
export const DOORS = [
  {"name":"寶庫鐵門","keys":["key_test_copper"],"x":9,"y":14,"w":2,"h":1,"style":"vault"},
  {"name":"捷徑木門","keys":["key_test_copper"],"x":32,"y":26,"w":1,"h":2,"style":"wood"},
  {"name":"鬥場大門","keys":["token_test"],"x":28,"y":15,"w":2,"h":1,"style":"gate","boss":{"id":"ironFist","cell":[28,6]}},
];

// 固定站位的哨兵：在捷徑門後，用來確認關著的門擋視線和子彈，以及搜索屍體
export const TEST_SENTRIES = [
  { name: '門後哨兵', cell: [41, 26], level: 0, yaw: -Math.PI / 2 },
];
