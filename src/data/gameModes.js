/**
 * 遊戲難度，存在 save.mode：開新存檔時選，之後在藏身處的地圖桌更換。和地圖的敵人強度（difficulty.js）是兩回事。
 * 預設的破碎邊境是一般難度，數值都是 1。
 * 敵人的裝備、彈藥、數量、血量與所有掉落機率不分難度；Boss 只調整傷害，招式的節奏不變。
 *   name 名稱、tag 標籤、text 選單上的說明；locked 還沒做好，選單上看得到但不能選
 *   damage   玩家受到的傷害倍率（含 Boss 與流血等持續傷害）
 *   pace     一般敵人與傭兵的反應、瞄準時間倍率（越大越慢）
 *   error    一般敵人與傭兵的瞄準誤差倍率（越大越不準）
 *   evasion  一般敵人與傭兵閃避機率的倍率
 *   hunted   傭兵會不會主動攻擊玩家，沒填就是會
 */
export const GAME_MODES = [
  { id: 'ballad', name: '吟遊詩篇', tag: '劇情', text: '受到的傷害很低，敵人反應很慢。適合想看故事的人。', damage: 0.4, pace: 1.6, error: 1.6, evasion: 0.5, hunted: false },
  { id: 'ferry', name: '動盪渡口', tag: '簡單', text: '受到的傷害較低，敵人反應較慢。適合第一次玩搜打撤的人。', damage: 0.7, pace: 1.3, error: 1.3, evasion: 0.75 },
  { id: 'frontier', name: '破碎邊境', tag: '一般', text: '遊戲原本的難度，敵人與 Boss 都照這個難度設計。', damage: 1, pace: 1, error: 1, evasion: 1 },
  { id: 'crimson', name: '腥紅之夜', tag: '困難', text: '尚未開放', locked: true },
];
export const DEFAULT_MODE = 'frontier';
/** 沒有這個難度（舊存檔）或還沒開放時用預設 */
export const gameMode = (id) => GAME_MODES.find((m) => m.id === id && !m.locked) ?? GAME_MODES.find((m) => m.id === DEFAULT_MODE);
