/**
 * 藏身處：玩家平時待的 3D 場景（地圖在 maps/hideout），行為在 game/hideout.js。
 *
 * STATIONS 可以按 E 的地點：
 *   id、name；x, y 位置（格線座標，可以是小數）；reach 多近能按（公尺）
 *   use     按下後做什麼：'stash' 開倉庫、'deploy' 選地圖出發、'craft' 開倉庫的製作分頁（配方在 recipes.js，用同一個 id）、'mirror' 換外觀（appearance.js）；沒有 use＝還沒擴建的空位
 *   text    互動文字；note 補充說明
 * DUMMIES 訓練場的假人：
 *   x, y 站的格子；yaw 面向（弧度，-π/2＝朝西）
 * DUMMY_STATS 假人頭上的統計：
 *   reset 多久沒被打就歸零（秒，裝填、上弦時不倒數）；hurt 被打中後搖晃多久（秒）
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
  { id: 'rest', name: '休息處', x: 8, y: 30.5, reach: 3 },
  { id: 'runes', name: '符文桌', x: 23, y: 30.5, reach: 3 },
];

export const DUMMIES = [
  { x: 41, y: 15, yaw: -Math.PI / 2 },
  { x: 43, y: 20, yaw: -Math.PI / 2 },
  { x: 44, y: 22, yaw: -Math.PI / 2 },
  { x: 45, y: 20, yaw: -Math.PI / 2 },
];

export const DUMMY_STATS = { reset: 3, hurt: 0.35 };
