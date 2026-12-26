// 城外夜路（新手小圖）的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。
export const DISTRICTS = [
  {"name":"翻車處","x":21,"y":61,"cover":"wood","parts":[{"name":"路堤","rect":[8,40,30,10]}]},
  {"name":"林間小路","x":50,"y":56,"cover":"wood","parts":[{"name":"南側小徑","rect":[30,68,36,12]}]},
  {"name":"燒毀的農舍","x":78,"y":63,"cover":"farm","parts":[{"name":"農舍","rect":[64,55,17,14]},{"name":"倉房","rect":[86,57,11,8]}]},
  {"name":"崩塌的城牆","x":112,"y":38,"cover":"sandbag","parts":[{"name":"破口","rect":[101,19,23,14]},{"name":"牆內街角","rect":[100,9,25,11]},{"name":"河岸小路","rect":[86,68,34,12]}]},
  {"name":"城外貨場","x":172,"y":48,"cover":"sandbag"},
  {"name":"渡口林道","x":201,"y":59,"cover":"wood"},
  {"name":"河邊渡口","x":201,"y":75,"cover":"wood","parts":[{"name":"渡口小屋","rect":[192,67,9,6]}]},
];

export const PLAYER_SPAWNS = [[21,61]];

export const EXTRACTS = [
  {"name":"河邊渡口","x":204,"y":83},
];

// [x, y, 種類]
export const CRATES = [
  [17,63,"crate"], [78,60,"medical"], [65,66,"crate"], [92,62,"crate"], [53,77,"crate"], [105,13,"weapon"],
  [116,14,"crate"], [125,37,"medical"], [197,71,"crate"], [147,54,"medical"], [191,44,"crate"], [190,57,"medical"],
];

// 敵人與隊友的遺體固定站位，寫在 src/data/scriptedMaps.js
export const ENEMY_SPAWNS = [];

// [種類, x, y, 轉向（×90°）]
export const PROPS = [
  ["tree",72,5,0], ["tree",66,7,0], ["tree",57,15,0], ["tree",53,17,0], ["tree",72,18,0], ["tree",49,19,0],
  ["tree",69,19,0], ["tree",63,20,0], ["tree",8,26,0], ["tree",40,26,0], ["tree",58,27,0], ["tree",13,29,0],
  ["tree",36,29,0], ["tree",19,30,0], ["tree",32,30,0], ["tree",48,30,0], ["tree",45,32,0], ["tree",87,35,0],
  ["tree",90,35,0], ["tree",133,37,0], ["tree",13,38,0], ["tree",38,38,0], ["tree",9,39,0], ["tree",16,40,0],
  ["tree",89,40,0], ["tree",137,41,0], ["tree",135,45,0], ["tree",82,49,0], ["tree",100,51,0], ["tree",126,51,0],
  ["tree",18,52,0], ["tree",112,52,0], ["tree",136,54,0], ["tree",10,57,0], ["tree",33,58,0], ["tree",15,64,0],
  ["tree",60,64,0], ["tree",9,65,0], ["tree",15,68,0], ["tree",21,68,0], ["tree",68,71,0], ["tree",201,73,0],
  ["tree",45,78,0], ["wreck",20,55,0], ["brokencase",24,58,0], ["barrels",14,59,0], ["log",27,55,1], ["stump",57,47,0],
  ["log",53,54,0], ["log",60,71,0], ["stump",37,58,0], ["stove",65,56,0], ["table",68,59,0], ["shelf",70,56,0],
  ["bunk",74,56,0], ["bunk",78,56,0], ["table",67,64,0], ["stack",94,58,0], ["barrels",89,58,0], ["logs",87,62,0],
  ["wagon",83,65,1], ["wagon",118,41,1], ["stack",98,33,0], ["slabs",113,34,0], ["slab",109,37,0], ["tent",128,35,0],
  ["log",96,45,0], ["banner",128,38,0], ["bunk",193,68,0], ["stove",198,68,0], ["table",193,71,0], ["barrels",201,77,0],
  ["bollard",203,88,0], ["lamp",207,76,0], ["stack",208,78,0], ["stack",198,75,0], ["stack",151,43,0], ["stack",153,53,0],
  ["stack",159,50,0], ["stack",160,38,0], ["stack",161,57,0], ["stack",167,43,0], ["stack",168,52,0], ["stack",174,37,0],
  ["stack",175,49,0], ["stack",175,58,0], ["stack",181,43,0], ["stack",182,54,0], ["stack",187,38,0], ["stack",188,50,0],
  ["slabs",164,45,0], ["wagon",178,53,1], ["slabs",170,56,0], ["log",155,47,0], ["fire",157,41,0], ["fire",171,47,0],
  ["fire",166,57,0], ["fire",184,48,0], ["fire",179,39,0], ["fire",199,60,0], ["fire",76,61,0], ["fire",78,66,0],
  ["fire",72,66,0], ["fire",94,63,0], ["fire",83,73,0], ["fire",106,23,0], ["fire",118,25,0], ["fire",110,12,0],
  ["fire",120,16,0], ["fire",115,43,0], ["fire",101,36,0],
];

export const DOORS = [];

// 直接擺在地上或桌上的物品：欄位說明見 src/data/groundLoot.js
export const ITEM_SPOTS = [
  {"x":69,"y":59,"loot":"bandage","chance":100,"qty":2},
];
