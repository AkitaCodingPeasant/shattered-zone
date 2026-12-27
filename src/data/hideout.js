/**
 * 藏身處：玩家平時待的 3D 場景（地圖在 maps/hideout），行為在 game/hideout.js。
 *
 * STATIONS 可以按 E 的地點：
 *   id、name；x, y 位置（格線座標，可以是小數）；reach 多近能按（公尺）
 *   use     按下後做什麼：'stash' 開倉庫、'deploy' 選地圖出發；沒有 use＝還沒擴建的空位
 *   text    互動文字；note 補充說明
 * DUMMIES 訓練場的假人：
 *   x, y 站的格子；yaw 面向（弧度，-π/2＝朝西）
 * DUMMY_STATS 假人頭上的統計：
 *   reset 多久沒被打就歸零（秒，裝填、上弦時不倒數）；hurt 被打中後搖晃多久（秒）
 */
export const HIDEOUT_MAP = 'hideout';

export const STATIONS = [
  { id: 'stash', name: '倉庫', x: 18.5, y: 11.5, reach: 2.6, use: 'stash', text: '打開倉庫', note: '也可以隨時按 Tab' },
  { id: 'map', name: '地圖桌', x: 13, y: 15, reach: 2.8, use: 'deploy', text: '查看地圖，準備出發' },
  { id: 'stairs', name: '出口', x: 15, y: 25.5, reach: 2, use: 'deploy', text: '出發' },
  { id: 'workbench', name: '工作台', x: 6.5, y: 6.5, reach: 2.4 },
  { id: 'herbs', name: '藥草台', x: 12.5, y: 6.5, reach: 2.4 },
  { id: 'runes', name: '符文桌', x: 18.5, y: 6.5, reach: 2.4 },
  { id: 'rest', name: '休息處', x: 7, y: 24, reach: 2.4 },
];

export const DUMMIES = [
  { x: 32, y: 12, yaw: -Math.PI / 2 },
  { x: 34, y: 17, yaw: -Math.PI / 2 },
  { x: 35, y: 19, yaw: -Math.PI / 2 },
  { x: 36, y: 17, yaw: -Math.PI / 2 },
];

export const DUMMY_STATS = { reset: 3, hurt: 0.35 };
