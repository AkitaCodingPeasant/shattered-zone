/**
 * 藏身處：玩家平時待的 3D 場景（地圖在 maps/hideout），行為在 game/hideout.js。
 *
 * STATIONS 可以按 E 的地點：
 *   id、name；x, y 位置（格線座標，可以是小數）；reach 多近能按（公尺）
 *   use     按下後做什麼：'stash' 開倉庫、'deploy' 選地圖出發、'craft' 開倉庫的製作分頁（配方在 recipes.js，用同一個 id）、'mirror' 換外觀（appearance.js）、'armory' 開倉庫的軍械廳分頁；沒有 use＝還沒擴建的空位
 *   text    互動文字；note 補充說明
 * DUMMIES 訓練場的假人：
 *   x, y 站的格子；yaw 面向（弧度，-π/2＝朝西）
 * DUMMY_STATS 假人頭上的統計：
 *   reset 多久沒被打就歸零（秒，裝填、上弦時不倒數）；hurt 被打中後搖晃多久（秒）
 * ARMORY 軍械廳的兩個設施（存在 save.armory，由 core/armory.js 處理）：
 *   name；costs 升到 1、2、3 級的價錢，付了立即完成
 *   dolls 更衣廳每升一級多一個假人；rack 武器架的 sizes 是 1、2、3 級的牆面格數 [寬, 高]
 * DOLL_SPOTS 假人站的格子；DOLL_Y 站在底座上的高度（公尺）；DOLL_YAW 轉向（弧度，0＝朝南），側一點才看得到背包
 * RACK_WALL 武器牆：x, y 中心（格線座標）；cell 一格多大（公尺）；tilt 板面和地面的夾角（弧度）；h 板面中心離地高度（公尺）
 */
export const HIDEOUT_MAP = 'hideout';

/** 出口的門，貼著樓梯頂的北牆。frame 是門框中央、hinge 是鉸鏈（格子，和演出的 at 同一種座標） */
export const EXIT_DOOR = { frame: [4.5, 9.52], hinge: [3.74, 9.62] };

export const STATIONS = [
  { id: 'stash', name: '倉庫', x: 12, y: 7.5, reach: 3.6, use: 'stash', text: '打開倉庫', note: '也可以隨時按 Tab' },
  { id: 'map', name: '地圖桌', x: 17, y: 19, reach: 3, use: 'deploy', text: '查看地圖，準備出發' },
  { id: 'stairs', name: '出口', x: 5, y: 12, reach: 2.4, use: 'deploy', text: '出發' },
  { id: 'workbench', name: '工作台', x: 19.5, y: 7.5, reach: 3, use: 'craft', text: '使用工作台' },
  { id: 'herbs', name: '藥草台', x: 26.5, y: 7.5, reach: 3, use: 'craft', text: '使用藥草台' },
  { id: 'mirror', name: '鏡子', x: 10.5, y: 29, reach: 2, use: 'mirror', text: '照鏡子', note: '換髮型與顏色' },
  { id: 'rack', name: '武器架', x: 37.5, y: 7.5, reach: 3, use: 'armory', text: '整理武器架' },
  { id: 'dolls', name: '更衣廳', x: 46.5, y: 7.5, reach: 3.6, use: 'armory', text: '整理假人的裝備' },
  { id: 'rest', name: '休息處', x: 8, y: 30.5, reach: 3 },
  { id: 'runes', name: '符文桌', x: 23, y: 30.5, reach: 3 },
];

export const DUMMIES = [
  { x: 41, y: 15, yaw: -Math.PI / 2 },
  { x: 43, y: 20, yaw: -Math.PI / 2 },
  { x: 44, y: 22, yaw: -Math.PI / 2 },
  { x: 45, y: 20, yaw: -Math.PI / 2 },
];

export const ARMORY = {
  dolls: { name: '更衣廳', costs: [5000, 20000, 60000] },
  rack: { name: '武器架', costs: [8000, 25000, 70000], sizes: [[8, 4], [9, 5], [10, 6]] },
};
export const DOLL_SPOTS = [[43, 6], [46, 6], [49, 6]];
export const DOLL_Y = 0.16;
export const DOLL_YAW = 0.75;
export const RACK_WALL = { x: 37.5, y: 6, cell: 0.45, tilt: 0.86, h: 1.18 };

export const DUMMY_STATS = { reset: 3, hurt: 0.35 };
