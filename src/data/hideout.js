/**
 * 藏身處：玩家平時待的 3D 場景（地圖在 maps/hideout），行為在 game/hideout.js。
 *
 * 擴建費用一律寫成 { money 錢, items 材料 [[物品 id, 數量]] }，兩種可以只填一種；付款在 core/costs.js，材料從倉庫扣（含容器裡的）。
 *
 * STATIONS 可以按 E 的地點：
 *   id、name；x, y 位置（格線座標，可以是小數）；reach 多近能按（公尺）
 *   use     按下後做什麼：'stash' 開倉庫、'stash-up' 開倉庫並打開擴建面板、'deploy' 選地圖出發、'craft' 開倉庫的製作分頁（id 和 WORKSHOP 相同，還沒擴建時互動文字改成「擴建」）、'mirror' 換外觀（appearance.js）、'armory' 開倉庫的軍械廳分頁、'mode' 換難度（gameModes.js）、'sleep' 選時間睡覺（每個時間各是一項，見 dayCycle.js 的 SLEEP）；沒有 use＝還沒擴建的空位
 *   text    互動文字；note 補充說明
 * DUMMIES 訓練場的假人：
 *   x, y 站的格子；yaw 面向（弧度，-π/2＝朝西）
 * DUMMY_STATS 假人頭上的統計：
 *   reset 多久沒被打就歸零（秒，裝填、上弦時不倒數）；hurt 被打中後搖晃多久（秒）
 * ARMORY 軍械廳的兩個設施（存在 save.armory，由 core/armory.js 處理）：
 *   name；costs 升到 1、2、3 級的費用，付了立即完成
 *   dolls 更衣廳每升一級多一個假人；rack 武器架的 sizes 是 1、2、3 級的牆面格數 [寬, 高]
 * WORKSHOP 工作室的兩組設施，各自從 0 級升到 3 級（存在 save.workshop，由 core/workshop.js 處理）：name；costs 升到 1、2、3 級的費用。每一級開放的配方在 recipes.js
 * STASH_LEVELS 倉庫 1 級起每一級的 { rows 幾列, cost 升到這一級的費用 }，寬度固定是 config.js 的 STASH_W；目前等級存在 save.stashLevel，由 core/stashSize.js 處理
 * ROOMS 外觀跟著等級改變的房間，id 和 core/workshop.js 的 roomLevels() 相同：
 *   from   levels 的第一項是幾級
 *   area   換地板的範圍 [[x, y, 寬, 高]]；door 門口的格子，擴建後玩家站在這裡，任何等級都不能擺東西
 *   levels 每一級的 { floor 地板字元（terrain.js 的 FLOOR_CHARS）, props 家具 [種類, x, y, 轉向] }，格式和地圖的 PROPS 相同，會擋路
 *   倉庫的家具只能擺在四周：中間（x 11～13、y 7～11）要留空，序章的演出會在那裡走動
 * DOLL_SPOTS 假人站的格子；DOLL_Y 站在底座上的高度（公尺）；DOLL_YAW 轉向（弧度，0＝朝南），側一點才看得到背包
 * TROPHY_WALL 戰績牆：x, y 板面中心（格線座標）；h 離地高度；yaw 面向（弧度，0＝朝南，π/2＝朝東）；cols 一排幾塊牌子；step 牌子間距（公尺）
 * RACK_WALL 武器牆：x, y 中心（格線座標）；cell 一格的寬、高（公尺），做成扁的才填得滿木框；tilt 板面和地面的夾角（弧度）；h 板面中心離地高度（公尺）
 */
export const HIDEOUT_MAP = 'hideout';

/** 出口的門，貼著樓梯頂的北牆。frame 是門框中央、hinge 是鉸鏈（格子，和演出的 at 同一種座標） */
export const EXIT_DOOR = { frame: [4.5, 9.52], hinge: [3.74, 9.62] };

export const STATIONS = [
  { id: 'stash', name: '倉庫', x: 12, y: 7.5, reach: 3.6, use: 'stash', text: '打開倉庫', note: '也可以隨時按 Tab' },
  { id: 'stashup', name: '擴建倉庫', x: 12, y: 7.5, reach: 3.6, use: 'stash-up', text: '擴建倉庫' },
  { id: 'map', name: '地圖桌', x: 17, y: 19, reach: 3, use: 'deploy', text: '查看地圖，準備出發' },
  { id: 'mode', name: '難度', x: 17, y: 19, reach: 3, use: 'mode', text: '更換難度' },
  { id: 'stairs', name: '出口', x: 5, y: 12, reach: 2.4, use: 'deploy', text: '出發' },
  { id: 'trophies', name: '戰績牆', x: 5, y: 19, reach: 2.4, use: 'trophies', text: '查看戰績牆' },
  { id: 'mirror', name: '鏡子', x: 10.5, y: 29, reach: 2, use: 'mirror', text: '照鏡子', note: '換髮型與顏色' },
  { id: 'rack', name: '武器架', x: 19.5, y: 7.5, reach: 3, use: 'armory', text: '整理武器架' },
  { id: 'dolls', name: '更衣廳', x: 26.5, y: 7.5, reach: 3.6, use: 'armory', text: '整理假人的裝備' },
  { id: 'rest', name: '休息處', x: 8, y: 30.5, reach: 3, use: 'sleep' },
  { id: 'herbs', name: '藥草台', x: 28.5, y: 30.5, reach: 2.8, use: 'craft', text: '使用藥草台' },
  { id: 'workbench', name: '工作台', x: 18, y: 29.5, reach: 3.4, use: 'craft', text: '使用工作台' },
];

export const DUMMIES = [
  { x: 41, y: 15, yaw: -Math.PI / 2 },
  { x: 43, y: 20, yaw: -Math.PI / 2 },
  { x: 44, y: 22, yaw: -Math.PI / 2 },
  { x: 45, y: 20, yaw: -Math.PI / 2 },
];

export const ARMORY = {
  dolls: { name: '更衣廳', costs: [
    { money: 2000, items: [['cloth_bolt', 2], ['planks', 1]] },
    { money: 12000, items: [['cloth_bolt', 4], ['rope', 4], ['lamp', 2]] },
    { money: 60000 },
  ] },
  rack: { name: '武器架', sizes: [[10, 8], [10, 10], [10, 12]], costs: [
    { money: 4000, items: [['planks', 2], ['nails', 8]] },
    { money: 18000, items: [['iron_bar', 3], ['hinges', 4], ['tool_drill', 1]] },
    { money: 50000, items: [['chain', 4], ['gears', 2], ['toolkit', 1]] },
  ] },
};
export const WORKSHOP = {
  herbs: { name: '藥草台', costs: [
    { money: 3000, items: [['planks', 2], ['cloth_bolt', 1]] },
    { money: 12000, items: [['distiller', 3], ['copperpot', 1], ['lamp', 2]] },
    { money: 45000, items: [['doctor_bag', 1], ['distiller', 4], ['amber', 2]] },
  ] },
  workbench: { name: '工作台', costs: [
    { money: 4000, items: [['planks', 2], ['nails', 10]] },
    { money: 18000, items: [['iron_bar', 3], ['hinges', 4], ['tool_drill', 1]] },
    { money: 55000, items: [['toolkit', 2], ['gears', 3], ['tool_caliper', 2]] },
  ] },
};
export const STASH_LEVELS = [
  { rows: 16 },
  { rows: 22, cost: { items: [['planks', 2], ['nails', 10]] } },
  { rows: 30, cost: { money: 8000, items: [['planks', 4], ['iron_bar', 3], ['hinges', 4]] } },
  { rows: 42, cost: { money: 25000, items: [['bricks', 6], ['iron_bar', 4], ['gears', 2], ['toolkit', 1]] } },
  { rows: 60, cost: { money: 80000, items: [['bricks', 10], ['lock_core', 4], ['toolkit', 2], ['mithril_bar', 1]] } },
];
const STASH_ROOMS = [
  { floor: 'r', props: [
    ['oldshelf', 11, 5, 0], ['loosecrates', 9, 7, 0], ['brokencase', 15, 6, 3],
  ] },
  { floor: 'r', props: [
    ['storeshelf', 9, 5, 0], ['storeshelf', 11, 5, 0], ['storeshelf', 13, 5, 0], ['stack', 14, 8, 0], ['barrels', 9, 9, 1],
  ] },
  { floor: '_', props: [
    ['bracedshelf', 9, 5, 0], ['bracedshelf', 11, 5, 0], ['bracedshelf', 13, 5, 0],
    ['bracedshelf', 9, 7, 1], ['bracedshelf', 9, 9, 1], ['bracedshelf', 15, 7, 3], ['bracedshelf', 15, 9, 3],
  ] },
  { floor: '_', props: [
    ['ironshelf', 9, 5, 0], ['brickpier', 11, 5, 0], ['ironshelf', 12, 5, 0], ['brickpier', 14, 5, 0],
    ['brickpier', 9, 6, 0], ['ironshelf', 9, 7, 1], ['brickpier', 9, 9, 0], ['ironshelf', 9, 10, 1],
    ['ironshelf', 15, 5, 3], ['brickpier', 15, 7, 0], ['hoist', 14, 9, 0],
  ] },
  { floor: '_', props: [
    ['oakcabinet', 9, 5, 0], ['strongroom', 11, 5, 0], ['oakcabinet', 14, 5, 0],
    ['brickpier', 9, 6, 0], ['oakcabinet', 9, 7, 1], ['brickpier', 9, 9, 0], ['oakcabinet', 9, 10, 1],
    ['oakcabinet', 15, 6, 3], ['brickpier', 15, 8, 0], ['hoist', 14, 9, 0], ['carpet', 11, 8, 1],
  ] },
];
const HERB_ROOMS = [
  { floor: 'r', props: [['loosecrates', 28, 28, 0], ['brokencase', 28, 31, 0]] },
  { floor: 'r', props: [['oldshelf', 28, 28, 0], ['herbbench', 27, 30, 0], ['barrels', 28, 32, 0]] },
  { floor: '_', props: [['storeshelf', 25, 28, 0], ['brickpier', 27, 28, 0], ['herbrack', 28, 28, 0], ['stillbench', 27, 30, 0], ['barrels', 28, 32, 0]] },
  { floor: '_', props: [
    ['brickpier', 21, 28, 0], ['herbrack', 25, 28, 0], ['brickpier', 27, 28, 0], ['copperstill', 28, 28, 0], ['stillbench', 27, 31, 0], ['carpet', 22, 29, 3],
  ] },
];
const BENCH_ROOMS = [
  { floor: 'r', props: [['loosecrates', 14, 28, 0], ['brokencase', 17, 29, 0], ['planksheap', 14, 31, 0]] },
  { floor: 'r', props: [['toolbench', 17, 29, 0], ['oldshelf', 14, 28, 0], ['planksheap', 14, 31, 0]] },
  { floor: '_', props: [['toolboard', 17, 28, 0], ['brickpier', 16, 28, 0], ['storeshelf', 14, 28, 0], ['anvil', 16, 31, 0], ['planksheap', 13, 31, 0]] },
  { floor: '_', props: [
    ['toolboard', 18, 28, 0], ['brickpier', 17, 28, 0], ['oakcabinet', 15, 28, 0], ['stove', 13, 28, 0],
    ['anvil', 15, 31, 0], ['ironshelf', 13, 31, 1], ['toolbench', 17, 31, 0],
  ] },
];
export const ROOMS = {
  stash: { from: 1, area: [[9, 5, 7, 7], [10, 12, 5, 1]], door: [12, 12], levels: STASH_ROOMS },
  herbs: { from: 0, area: [[21, 28, 9, 6], [22, 27, 3, 1]], door: [23, 27], levels: HERB_ROOMS },
  workbench: { from: 0, area: [[13, 28, 8, 6]], door: [23, 27], levels: BENCH_ROOMS },
};
/** 哪些設施的擴建用得到這樣物品（名稱） */
export const upgradesUsing = (id) => [['倉庫', STASH_LEVELS.map((l) => l.cost)], ...[...Object.values(ARMORY), ...Object.values(WORKSHOP)].map((a) => [a.name, a.costs])]
  .filter(([, costs]) => costs.some((c) => c?.items?.some(([need]) => need === id))).map(([name]) => name);
export const DOLL_SPOTS = [[24, 6], [26, 6], [28, 6]];
export const DOLL_Y = 0.16;
export const DOLL_YAW = 0.75;
export const TROPHY_WALL = { x: 4.05, y: 19, h: 1.25, yaw: Math.PI / 2, cols: 9, step: 0.39 };
export const RACK_WALL = { x: 19.5, y: 6, cell: [0.45, 0.225], tilt: 0.86, h: 1.18 };

export const DUMMY_STATS = { reset: 3, hurt: 0.35 };
