/**
 * 任務（跟商人掛勾）。進度存在 save.quests[id] = { state: 'active' | 'done', prog: [每個目標的進度] }，
 * 沒有紀錄 = 還沒接（前置完成才會出現在商人的任務列表）。
 *
 * 欄位：
 *   trader    委託的商人 id（traders.js）
 *   requires  前置任務 id（完成後才能接；null = 一開始就能接）
 *   story     委託頁面的劇情段落
 *   accept / complete  接受、交付時商人說的話（兩三句）
 *   give      接受時寄到信箱的任務物品 [[物品 id, 數量]]（遺失了可以在委託頁面重寄）
 *   rewards   { money 直接入帳, items 寄到信箱 [[物品 id, 數量]],
 *               trust 委託商人的信任（標準值見 traders.js 的 TRUST_REWARD）, goods 開放的貨 [物品 id]（traders.js 的 QUEST_GOODS）,
 *               meets 認識的商人 [商人 id], maps 開放的地圖 [地圖 id] }
 *               會開放地圖或商人的任務，目標只能在已經開放的地圖，也不要求打 Boss
 *   objectives 目標清單，type：
 *     handover  上交物品 { item, count }：交付時從倉庫扣（不看身上、不看倉庫裡背包的內容）
 *     visit     到達地點 { map, x, y, r 半徑（格）, label, mark }
 *     plant     到地點安裝物品 { map, x, y, r, label, mark, item, time 按住 E 幾秒 }：安裝後物品消耗掉
 *     kill      擊殺 { count, target, weapon, map, mode }
 *                 target：{ faction 陣營 id（factions.js）} 或 { boss Boss id }；不填 = 任何敵人
 *                 weapon：{ kind 武器種類 gun／bow／xbow／melee } 或 { id 武器 id }；不填 = 任何武器（符文、刻印的魔法傷害不算武器）
 *                 map：只算這張地圖（不填 = 任何地圖）
 *   進度模式 mode（kill 用，預設 normal）：
 *     normal  一般：死了也算
 *     raid    單局並撤離：同一局達成並成功撤離才算，否則下一局從 0 開始
 *     streak  不陣亡連續：跨局累計，沒有撤離（陣亡、時間耗盡）就歸 0；達成的那一刻就算完成
 *   地點標示 mark：show 一開始就畫在小地圖上；near 走到 QUEST_NEAR 公尺內才提示並標出
 */
export const QUEST_NEAR = 25;          // 接近提示的距離（公尺）
export const PLANT_TIME = 3;           // 安裝物品預設要按住幾秒
export const MODE_NAME = { normal: '', raid: '單局並撤離', streak: '不陣亡連續' };

// 目前沒有任務：舊商人的任務已移除，新商人的任務另外提案
export const QUESTS = [];
export const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

/** 目標需要的數量（地點類 = 1） */
export const objNeed = (o) => (o.type === 'kill' || o.type === 'handover' ? o.count : 1);
