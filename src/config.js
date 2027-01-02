// 全域常數設定
export const CELL = 1;            // 一格地圖 = 1 公尺
export const WALL_H = 2.4;        // 牆高
export const SIM_TIME = 300;      // Boss 戰模擬的時間上限（秒）
export const EXTRACT_TIME = 5;    // 撤離倒數（秒）
export const EXTRACT_RADIUS = 2.6;
export const TRANSIT_COLOR = '#ff9a3c'; // 轉移撤離點（通往另一張地圖）在戰局、地圖與預覽裡的橘色，一般撤離點是綠色
export const EXTRACT_SHARE = 0.5; // 每局開放地圖上多少比例的撤離點（無條件進位）
export const EXTRACT_MIN_TRAVEL = 120; // 從出生點到候選撤離點的最短直線距離（公尺）
export const BOSS_MIN_SPAWN = 45;   // Boss 地點離玩家出生點至少多遠（公尺），太近的這局不抽
export const POCKETS = 4;         // 口袋：4 個 1×1 的格子
export const STASH_W = 12;        // 倉庫與商人貨架寬（格）；倉庫的高度看等級，見 data/hideout.js 的 STASH_LEVELS
export const SALE_ROWS = 3;        // 商人交易頁的待售區最少幾列
export const TABLE_GRID = { w: 8, minH: 4, spare: 3 }; // 倉庫的暫存：寬、最少幾列、最下面的東西底下固定留幾列空的（列數跟著內容增減，沒有上限）
export const SHIP_GRID = [5, 5];   // 轉移撤離點的託運格（寬、高）
export const START_MONEY = 1500;
export const DEV_TOOLS = !!import.meta.env?.DEV; // 開發工具（倉庫的 Dev 按鈕、主選單的模擬器）：npm run dev 時開啟，打包給玩家的版本自動關閉。用 Node 直接執行的工具沒有 env，也算關閉

export const PLAYER = {
  hp: 100,
  speed: 5,
  sprint: 7.6,
  stamina: { run: 3, rest: 6, restart: 0.25 }, // 體力：全滿能奔跑幾秒、從零回滿要幾秒（沒在奔跑就會回復）、跑到力竭後要回復多少才能再跑
  radius: 0.45,
  aimRecoilMul: 2, // 遠程武器後座力造成的準星位移倍率
};

export const CAMERA = {
  height: 26,
  back: 15,
  fov: 42,
  lookAhead: 0.3,   // 往滑鼠方向偏移比例
  maxLookAhead: 6,
};

/** 擋住玩家的牆、山與密林變半透明（game/cutaway.js） */
export const CUTAWAY = {
  inner: 1.2,     // 玩家周圍多少公尺內最透明
  outer: 5.5,     // 到多少公尺外恢復原樣，中間漸漸變實（羽化）
  opacity: 0.5,   // 最透明處牆與山殘留的不透明度
  openFade: 0.8,  // 牆後空間多高（公尺）才完全挖開，不到的部分漸漸變實
  fadeIn: 0.18,   // 淡出成半透明要幾秒
  fadeOut: 0.35,  // 恢復原樣要幾秒
};
