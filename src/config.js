// 全域常數設定
export const CELL = 1;            // 一格地圖 = 1 公尺
export const WALL_H = 2.4;        // 牆高
export const RAID_TIME = 900;     // 戰局時間（秒）
export const EXTRACT_TIME = 5;    // 撤離倒數（秒）
export const EXTRACT_RADIUS = 2.6;
export const BAG_SLOTS = 16;
export const STASH_SLOTS = 120;
export const START_MONEY = 1500;

export const PLAYER = {
  hp: 100,
  speed: 5,
  sprint: 7.6,
  radius: 0.45,
};

export const CAMERA = {
  height: 26,
  back: 15,
  fov: 42,
  lookAhead: 0.3,   // 往滑鼠方向偏移比例
  maxLookAhead: 6,
};
