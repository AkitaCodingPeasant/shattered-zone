/**
 * 地圖清單。每張地圖一個資料夾 src/data/maps/<id>/：
 *   layout.txt  配置圖（字元說明在 terrain.js 檔頭）
 *   height.txt  高度圖
 *   objects.js  地區名稱、出生點、撤離點、箱子、敵人點位、Boss 點、道具
 * desc：選地圖畫面左下角的一句介紹；landmarks：那個畫面遠看時標出的主要地區（要和 objects.js 的 DISTRICTS 同名），其餘拉近才出現，省略時全部標出
 * outside：地圖長方形外面畫什麼（'none' 什麼都不畫、'sea' 一整片海）
 * mercenaries：一般敵人之外額外加入的傭兵人數範圍，上限也是中途補人的上限（data/reinforcements.js）
 * difficulty：敵人強度等級（data/difficulty.js），省略時用預設強度
 * factions：這張地圖的敵人陣營比例 { 陣營 id: 權重 }，省略時用 game/factions.js 的共用比例
 *   沒列的陣營不會在野外出現，只會出現在指定它的據點
 * garrisons：據點 [{ name, faction, area: [x, y, 寬, 深], groups: [最少, 最多] }]（分配方式見 game/spawnPlan.js）
 *   faction 必定是這個陣營；改填 factions（格式同上一項）就每局從中抽一個，整個據點都是它
 *   groups 這個據點每局有幾群人（每群 2～4 人），範圍內不再放別的敵人。所有據點加起來大約佔七成人數，其餘在據點以外遊蕩
 *   不寫 groups 就只限定範圍內的陣營，有沒有人看運氣，factions 也改成每群各抽一次。範圍重疊時用排在前面的
 *   pass 通行證的物品 id：玩家帶在身上時，這個據點的守軍不攻擊玩家（game/truce.js）
 * crateFinds：範圍內的箱子額外開出的東西 [{ id, chance, areas: [[x, y, 寬, 深], …] }]，chance 是所有範圍每局合計的機率，
 *   中了就放進其中一個箱子（上鎖的、鎖在門後的箱子不算）
 * enemyFinds：這張地圖的敵人額外掉落 [{ type: 兵種 id, id, chance }]，每名敵人各自計算
 * objects.js 的 EXTRACTS 可填 to: 地圖 id，成為「轉移撤離點」：每局固定開放，不佔抽選名額、傭兵不走。
 *   再填 quest: 任務 id，就要接了那個任務才出現，之後永久開放。
 *   從這裡撤離會永久開放目的地地圖，結算時可以先託運一部分東西回倉庫（core/shipment.js），再帶著其他的直接前往
 * testOnly：僅供開發模式試玩，從正式出戰清單隱藏
 * story：劇情地圖，由流程直接進入，不列入出戰清單；不顯示小地圖與撤離點方向。敵人與屍體寫在 data/scriptedMaps.js
 * arena：Boss 競技場的場地（data/arena.js），desc 是場地選單的說明
 * night：固定是夜晚；indoor：室內的燈火光線。這兩種不跟著日夜變化（data/dayCycle.js）
 */
// 正式地圖照開放順序排（開放條件由任務的 rewards.maps 決定，見 core/progress.js）
export const MAPS = [
  { id: 'ferry', name: '柳渡村', desc: '溪谷兩岸的寧靜村落，過了溪就是獵巫者把守的渡口。', landmarks: ['燒毀伐木場', '西田', '柳渡下村', '柳渡上村', '濕地燻魚場', '南河岸', '渡口關卡・稅務堡', '渡口關卡・裝船碼頭'], enemyCount: 80, difficulty: 1, outside: 'none', factions: { raider: 60, wanderer: 40 },
    garrisons: [
      { name: '渡口關卡', faction: 'witch', area: [318, 118, 128, 69], groups: [5, 6], pass: 'pass_ship' },
      { name: '下村石橋的收稅隊', faction: 'witch', area: [176, 144, 20, 18], groups: [1, 1] }, // 會和劫掠民打起來
      // 四個角落各一隊獵巫者
      { name: '西北林地', faction: 'witch', area: [118, 40, 24, 20], groups: [1, 1] },
      { name: '東北林地', faction: 'witch', area: [408, 34, 26, 26], groups: [1, 1] },
      { name: '西南溪岸', faction: 'witch', area: [112, 236, 34, 18], groups: [1, 1] },
      { name: '東南河岸', faction: 'witch', area: [424, 208, 18, 40], groups: [1, 1] },
      { name: '燒毀伐木場', factions: { raider: 80, wanderer: 20 }, area: [262, 40, 100, 45], groups: [2, 3] },
      { name: '西田', factions: { raider: 75, wanderer: 25 }, area: [40, 90, 65, 95], groups: [2, 3] },
      { name: '柳渡下村', factions: { raider: 75, wanderer: 25 }, area: [120, 110, 66, 80], groups: [2, 3] },
      { name: '濕地燻魚場', factions: { wanderer: 80, raider: 20 }, area: [28, 224, 80, 45], groups: [1, 2] },
      { name: '南河岸', factions: { wanderer: 80, raider: 20 }, area: [225, 195, 110, 55], groups: [1, 2] },
    ],
    crateFinds: [{ id: 'key_fisher', chance: 0.03, areas: [[28, 224, 54, 40], [112, 218, 24, 14], [120, 110, 66, 70]] }] }, // 濕地、漁屋、柳渡下村
  { id: 'ferry-old', name: '柳渡村（舊版）', desc: '改成溪谷村以前的柳渡村，保留供參考；任務與特殊行動不在這張圖', enemyCount: 20, difficulty: 1, outside: 'none', factions: { raider: 60, wanderer: 40 }, garrisons: [{ faction: 'witch', area: [214, 72, 56, 56] }], testOnly: true },
  { id: 'oldtown', name: '灰區舊城', desc: '四面圍牆的舊城區：市集、城堡山丘、採石場、河岸貨場', enemyCount: 45, mercenaries: [5, 5], outside: 'none', testOnly: true },
  { id: 'harbor', name: '海崖港城', desc: '背山面海的大城，城堡俯瞰著擠滿商船的港灣。', landmarks: ['城堡', '港口碼頭', '市集廣場', '礦場', '漁村', '鑄砲廠', '火藥庫', '海崖莊園'], enemyCount: 150, difficulty: 2, mercenaries: [12, 18], outside: 'sea',
    factions: { raider: 35, merchant: 25, wanderer: 25, witch: 15 },
    garrisons: [
      { name: '城堡', faction: 'witch', area: [320, 20, 85, 121], groups: [5, 6] },
      { name: '地牢', faction: 'witch', area: [297, 34, 23, 46], groups: [1, 1] },
      { name: '待運囚營', faction: 'regular', area: [604, 306, 42, 38], groups: [2, 3] },
      { name: '火藥庫', faction: 'regular', area: [532, 358, 58, 62], groups: [2, 3] },
      { name: '鑄砲廠', faction: 'raider', area: [606, 194, 78, 58], groups: [2, 3] }, // 巴爾薩在這裡時改由正規軍駐守（他的 garrison）
      { name: '港口碼頭', factions: { merchant: 75, raider: 15, wanderer: 10 }, area: [160, 246, 113, 67], groups: [3, 4] },
      { name: '倉庫與造船廠', factions: { merchant: 75, raider: 15, wanderer: 10 }, area: [284, 240, 108, 71], groups: [2, 4] },
      { name: '裝貨區', factions: { merchant: 75, raider: 15, wanderer: 10 }, area: [504, 266, 100, 74], groups: [2, 3] },
      { name: '礦場', factions: { raider: 80, wanderer: 20 }, area: [64, 48, 93, 76], groups: [2, 3] },
      { name: '修道院廢墟', factions: { raider: 80, wanderer: 20 }, area: [440, 80, 36, 56], groups: [1, 2] },
      { name: '木料場', factions: { raider: 80, wanderer: 20 }, area: [338, 336, 54, 50], groups: [1, 2] },
      { name: '漁村', factions: { wanderer: 80, raider: 20 }, area: [38, 235, 116, 77], groups: [2, 3] },
      { name: '鹽沼', factions: { wanderer: 80, raider: 20 }, area: [124, 336, 72, 74], groups: [1, 2] },
      { name: '城外田園', factions: { wanderer: 75, raider: 25 }, area: [38, 126, 92, 109], groups: [2, 4] },
    ],
    crateFinds: [
      { id: 'key_castle', chance: 0.02, areas: [[256, 86, 64, 56], [297, 20, 108, 121]] },                         // 上城、城堡
      { id: 'key_smuggler', chance: 0.02, areas: [[164, 259, 70, 8], [284, 240, 108, 50]] },                     // 碼頭沿岸、倉庫與造船廠
      { id: 'key_vestry', chance: 0.02, areas: [[143, 86, 92, 172]] },                                           // 西區住宅與教堂周圍
      { id: 'key_merchant', chance: 0.02, areas: [[244, 158, 72, 78], [256, 240, 29, 26]] },                     // 市集廣場、商業街
      { id: 'key_miner', chance: 0.03, areas: [[76, 48, 54, 38]] },                                               // 礦場
      { id: 'key_villager', chance: 0.03, areas: [[50, 100, 80, 188]] },                                          // 城外田園、漁村
      { id: 'key_resident', chance: 0.03, areas: [[143, 140, 80, 118], [318, 172, 80, 66]] },                    // 西區、東區住宅
    ],
    enemyFinds: [{ type: 'captain', id: 'token_witch', chance: 0.01 }] },
  { id: 'windpass', name: '斷風山驛', desc: '山風不止的邊境要道，要塞與驛鎮隔著界河對望。', landmarks: ['焚風要塞', '山口驛鎮', '走私者營地', '高坡獵場', '獵團冬營', '邊境舊關', '礦石轉運場', '瀑布古道場'], enemyCount: 80, difficulty: 3, mercenaries: [10, 14], outside: 'none',
    factions: { raider: 35, merchant: 20, wanderer: 20, tribe: 15, witch: 10 },
    garrisons: [
      { name: '焚風要塞', faction: 'witch', area: [112, 90, 58, 80], groups: [3, 4] },
      { name: '高坡獵場', faction: 'witch', area: [285, 100, 90, 90], groups: [1, 2] },
      { name: '獵團冬營', faction: 'tribe', area: [474, 26, 66, 46], groups: [3, 4] },
      { name: '走私者營地', faction: 'merchant', area: [48, 215, 70, 62], groups: [2, 2] },
      { name: '邊境舊關', faction: 'raider', area: [466, 142, 104, 62], groups: [2, 3] },
      { name: '北境林口', factions: { tribe: 80, raider: 20 }, area: [545, 20, 45, 50], groups: [1, 1] },
      { name: '燒炭人小屋', factions: { tribe: 80, wanderer: 20 }, area: [452, 98, 62, 26], groups: [1, 1] },
      { name: '獵人陷阱', factions: { tribe: 80, wanderer: 20 }, area: [392, 195, 30, 65], groups: [1, 1] },
      { name: '階梯採石場', factions: { raider: 80, wanderer: 20 }, area: [42, 95, 58, 40], groups: [1, 2] },
      { name: '松坡鋸木廠', factions: { raider: 80, wanderer: 20 }, area: [276, 56, 58, 30], groups: [1, 1] },
      { name: '礦石轉運場', factions: { raider: 75, merchant: 15, wanderer: 10 }, area: [182, 328, 102, 52], groups: [2, 3] },
    ],
    crateFinds: [
      { id: 'key_town', chance: 0.03, areas: [[204, 117, 40, 58]] },                           // 山口驛鎮
      { id: 'key_station', chance: 0.02, areas: [[204, 117, 40, 58], [189, 199, 52, 40]] },    // 驛鎮、南坡貨站
      { id: 'key_mason', chance: 0.03, areas: [[38, 12, 134, 60]] },                           // 西脊石料場
      { id: 'key_ranger', chance: 0.03, areas: [[205, 8, 62, 32], [270, 225, 100, 60]] },      // 烽火山、南側林地
      { id: 'key_smuggler', chance: 0.02, areas: [[50, 240, 70, 30]] },                        // 走私者營地、林中藏貨點
    ],
    enemyFinds: [{ type: 'captain', id: 'token_witch', chance: 0.01 }] },
  { id: 'siege', name: '裂牆戰場', desc: '攻城戰留下的荒地，壕溝盡頭是破開的城牆。', enemyCount: 38, mercenaries: [4, 6], outside: 'none', factions: { raider: 35, witch: 25, wanderer: 25, merchant: 15 }, garrisons: [{ faction: 'raider', area: [18, 40, 68, 120] }, { faction: 'witch', area: [200, 30, 84, 140] }] },
  { id: 'elosas', name: '埃落撒斯上層', desc: '魔力災害撕開的巨大裂谷，人們仍在崖壁上討生活。', landmarks: ['獵巫者前哨', '封鎖關卡', '魔力礦石場', '谷中商店街', '渡淵大吊橋', '黑市棚街', '流民營地'], enemyCount: 60, mercenaries: [5, 8], outside: 'none', factions: { raider: 40, merchant: 35, wanderer: 25 }, garrisons: [{ faction: 'witch', area: [0, 0, 400, 84] }, { faction: 'witch', area: [134, 84, 144, 26] }, { faction: 'merchant', area: [212, 186, 86, 34] }] },
  { id: 'prison', name: '黑礁監獄島', desc: '孤懸海上的監獄島，典獄長的高塔俯視著每間牢房。', landmarks: ['重刑犯區', '鎮壓大道', '典獄長塔', '監獄門樓', '水牢', '燈塔岬', '南碼頭'], enemyCount: 34, mercenaries: [3, 5], outside: 'sea', factions: { raider: 35, witch: 35, merchant: 15, wanderer: 15 }, garrisons: [{ faction: 'witch', area: [121, 25, 116, 49] }, { faction: 'witch', area: [169, 96, 27, 46] }, { faction: 'raider', area: [61, 28, 60, 100] }] },
  { id: 'opening', name: '城外夜路', desc: '新手小圖：城牆崩毀當晚，從遭到滅口的河灣一路走到河邊渡口', enemyCount: 0, difficulty: 'opening', outside: 'none', story: true, night: true },
  { id: 'hideout', name: '藏身處', desc: '冒險者公會的舊地下室', enemyCount: 0, outside: 'none', story: true, indoor: true },
  { id: 'arena-flat', name: '決鬥沙場', desc: '一片空曠的沙地，沒有任何遮蔽', enemyCount: 0, outside: 'none', story: true, arena: true },
  { id: 'arena-cover', name: '亂石陣', desc: '平地上散布矮牆、石柱與木桶，適合對射與繞柱', enemyCount: 0, outside: 'none', story: true, arena: true },
  { id: 'arena-town', name: '巷戰街區', desc: '十二棟有門窗的房屋、窄巷與中央噴水池廣場', enemyCount: 0, outside: 'none', story: true, arena: true },
  { id: 'arena-terrace', name: '王座高台', desc: '中央高台四面斜坡，四角各有小平台', enemyCount: 0, outside: 'none', story: true, arena: true },
  { id: 'bridge-test', name: '斷風山驛・雙層棧橋試驗場', desc: '沿東西樓梯上橋，沿南北通道從橋下穿過', enemyCount: 0, testOnly: true },
  { id: 'abyss-test', name: '深淵地形樣本', desc: '兩岸高地夾著深淵，用來檢查岩壁、霧氣與橋', enemyCount: 3, outside: 'none', testOnly: true },
  { id: 'lock-test', name: '鑰匙與門試驗場', desc: '北側有寶庫和鬥場大門，東側木門是通往撤離點的捷徑，門後有哨兵', enemyCount: 0, outside: 'none', testOnly: true },
  { id: 'ground-test', name: '擺放物品試驗場', desc: '小屋桌上有鑰匙，寶物房每次隨機四件，牆角露出半把長柄斧，南邊一排是各類物品', enemyCount: 0, outside: 'none', testOnly: true },
];
/** 可以從出戰畫面選的地圖 */
export const DEPLOY_MAPS = MAPS.filter((m) => !m.testOnly && !m.story);
export const DEFAULT_MAP = 'ferry';
export const mapInfo = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
