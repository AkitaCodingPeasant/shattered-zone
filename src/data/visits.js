/**
 * 商人登門拜訪藏身處：成功撤離後，下一次進藏身處時播放，看完或跳過就不再來。由 main.js 執行。
 *
 * 欄位：
 *   id      記在 save.visit（等著播的拜訪）
 *   name    特殊事件模擬器清單上的名稱，三段連著播
 *   quest   這個任務的進度到了才會來
 *   goal    目標序號（從 0 起）：那個目標達成就算；不填 = 任務要交付完
 *   unless  已經接過這個任務就不來了（舊存檔早就過了這一段）
 *   scenes  [進門, 回憶畫面, 道別] 三段演出（cutscenes.js）。進門與道別在藏身處播，回憶畫面在它的 sim 指定的地圖播；任何一段跳過，後面全部略過
 *   gift    看完後寄到信箱的東西 { title 信件標題, text 內文, items: [[物品 id, 數量]] }
 */
export const VISITS = [
  { id: 'margot', name: '瑪戈來訪', quest: 'otto_kiln', goal: 0, unless: 'margot_satchel', scenes: ['margot_visit', 'margot_war', 'margot_leave'] },
  { id: 'sai', name: '賽伊來訪', quest: 'merrick_guest', scenes: ['sai_visit', 'sai_night', 'sai_leave'],
    gift: { title: '桌上的銀片', text: '「下次要付錢。」', items: [['rune_reveal', 1]] } },
];
export const VISIT = Object.fromEntries(VISITS.map((v) => [v.id, v]));

/** 現在該來拜訪的商人，沒有就是 undefined。演完以最後一段演出的 id 記在 save.seenScenes */
export const dueVisit = (save) => VISITS.find(({ quest, goal, unless, scenes }) => {
  const r = save.quests?.[quest];
  return !save.seenScenes.includes(scenes.at(-1)) && !save.quests?.[unless] && (r?.state === 'done' || (goal != null && r?.prog[goal] >= 1));
});
