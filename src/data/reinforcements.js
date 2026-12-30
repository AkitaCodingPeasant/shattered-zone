/**
 * 戰局中的人員進出（行為在 game/reinforcements.js）。時間單位都是秒，距離是公尺。
 *
 * SQUAD_FLOW 傭兵小隊。各隊進度不同步，總人數不超過地圖 mercenaries 的上限
 *   leaving   開局時有多少比例的小隊已經準備撤離
 *   left      其他開局就在場的小隊，再待多久才撤離
 *   stay      中途進場的小隊待多久才撤離
 *   gap       一隊撤離或全滅之後，隔多久有新的一隊進場
 *   distance  進場位置離玩家至少多遠
 * ENEMY_FLOW 一般敵人。一群全滅後才會在原地補回同陣營的一群；Boss、駐地裡的手下、任務與行動的敵人不補
 *   every     每隔多久最多補一群；crowded 是開局人數達到 crowd 的大地圖
 *   rest      全滅後至少隔多久才會補
 *   distance  離玩家至少多遠
 * BODY_LIMIT 場上最多留幾具完整的屍體，超過時把最舊的換成遺物袋（東西都還在，只是模型簡單）。
 *   內建顯示卡上每具屍體每幀約 0.2 毫秒，遺物袋幾乎不花時間
 */
export const SQUAD_FLOW = { leaving: 0.2, left: [60, 1200], stay: [480, 1200], gap: [180, 360], distance: 60 };
export const ENEMY_FLOW = { every: 240, crowded: 150, crowd: 120, rest: 240, distance: 80 };
export const BODY_LIMIT = 40;
