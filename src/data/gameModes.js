/**
 * 遊戲難度，存在 save.mode：開新存檔時選，之後在藏身處的地圖桌更換。和地圖的敵人強度（difficulty.js）是兩回事。
 * 預設的破碎邊境是一般難度，數值都是 1。
 * 敵人的裝備、彈藥、數量與所有掉落機率不分難度；Boss 只調整傷害與血量，招式的節奏不變。
 *   name 名稱、tag 內部稱呼（開發與文件溝通用，不顯示給玩家）、pick 選單上的推薦對象、text 選單上的說明；locked 還沒做好，選單上看得到但不能選
 *   damage   玩家受到的傷害倍率（含 Boss 與流血等持續傷害）
 *   pace     一般敵人與傭兵的反應、瞄準時間倍率（越大越慢）
 *   error    一般敵人與傭兵的瞄準誤差倍率（越大越不準）
 *   tempo    一般敵人與傭兵的近戰前搖、攻擊間隔倍率（越大越慢）
 *   hp       所有敵人的血量倍率（含 Boss 與手下；玩家召喚的和奧托的熟人不算）
 *   evasion  一般敵人與傭兵閃避機率的倍率
 *   hunted   傭兵會不會主動攻擊玩家，沒填就是會
 */
export const GAME_MODES = [
  { id: 'ballad', name: '吟遊詩篇', tag: '劇情', pick: '劇情玩家推薦', text: '給想看故事的玩家，敵人不太會為難你。不用急著趕路，慢慢把這趟旅程走完。', damage: 0.25, pace: 2, tempo: 1.4, hp: 0.6, error: 1.6, evasion: 0.5, hunted: false },
  { id: 'ferry', name: '動盪渡口', tag: '簡單', pick: '普通玩家推薦', text: '給第一次玩搜打撤的玩家，挨上幾槍還站得住。但太大意的話，還是會把命留在這裡。', damage: 0.6, pace: 1.3, tempo: 1.2, hp: 1, error: 1.3, evasion: 0.75 },
  { id: 'frontier', name: '破碎邊境', tag: '一般', pick: '硬核玩家推薦', text: '給熟悉搜打撤的玩家，幾槍就能要了你的小命。沒看清楚就衝出去，通常回不來。', damage: 1, pace: 1, tempo: 1, hp: 1, error: 1, evasion: 1 },
  { id: 'crimson', name: '腥紅之夜', tag: '困難', pick: '逃離塔科夫', text: '尚未開放', locked: true },
];
export const DEFAULT_MODE = 'frontier';
/** 沒有這個難度（舊存檔）或還沒開放時用預設 */
export const gameMode = (id) => GAME_MODES.find((m) => m.id === id && !m.locked) ?? GAME_MODES.find((m) => m.id === DEFAULT_MODE);
