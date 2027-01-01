/**
 * 新手引導：角色下方一次顯示一個按鍵提示，做到了就換下一步。只教按鍵，不教路線與打法。
 * 完成條件寫在 game/tutorial.js（用 id 對應），這裡放文字與數值。
 * 文字裡 [ ] 內的字畫成鍵帽，[左鍵] [右鍵] 畫成滑鼠；鍵帽後面只接兩三個字。
 *   steps  照順序的步驟，提早做過的直接跳過，現在做不到的（沒有醫療包、離遺體太遠…）也先略過
 *     text   平常的文字；inv 背包開著、loot 正在搜刮、draw 該拿的武器不在手上時改用的文字（不填 = text）
 *     hot    醫療用品已經放進快捷欄時改用的文字，# 換成那個數字鍵
 *     near   離出生點幾公尺內才顯示
 *     dist   要走或跑幾公尺
 *   tips   遇到情況才出現；同時成立時排前面的優先，會蓋過步驟。做過就不再出現，沒有按鍵可做的（撤離、掩體）顯示一次就好
 *     text   文字；melee、stab 拿近戰武器、拿有背刺加成的武器時改用的文字
 *     time   一次最多顯示幾秒；還沒做過的先收起，下次再遇到同樣情況時重新出現
 *     range  敵人在幾公尺內看得到才算（attack）
 *   calm   教按鍵用：周圍平靜時才出現，做過一次才算學會；沒照做就收起，下一局再教
 * HINTS：每張地圖都有的首次提示，格式同 tips，記在存檔的 save.hints。只在第一次遇到時顯示，情況過去就收起；
 *   不填 time = 沒做過就不算看過，每次遇到都一直顯示，直到做過一次
 */
export const TIP_REST = 12;  // 沒照做而收起的提示，至少隔幾秒才會再出現
export const TIP_NUDGE = 6;  // 每隔幾秒還沒做到，鍵帽跳一下提醒

export const CALM_WAIT = 10; // 平靜多久才教下一個按鍵（calm），也是兩個之間的間隔
export const HINT_SEEN = 2;  // HINTS 顯示滿幾秒才算看過，太快離開的下次再顯示

export const HINTS = [
  { id: 'wheel', text: '[滾輪] 選擇' },
  { id: 'jam', text: '武器太舊會啞火，回倉庫修理', time: 6 },
  { id: 'key_o', text: '[O] 時間與撤離點', time: 9, calm: true },
  { id: 'key_m', text: '[M] 小地圖　[M] [M] 大地圖', time: 9, calm: true },
  { id: 'key_turn', text: '[J] [K] 旋轉鏡頭', time: 9, calm: true },
  { id: 'key_top', text: '[L] 俯視', time: 9, calm: true },
];

export const TUTORIAL = {
  opening: {
    steps: [
      { id: 'move', text: '[W] [A] [S] [D] 移動', dist: 3 },
      { id: 'search', text: '[E] 搜索', near: 22 },
      { id: 'kit', text: '[E] 找布包', loot: '[Shift] [左鍵] 拿走布包', near: 22 },
      { id: 'hotkey', text: '[Tab] 打開背包', inv: '指著布包按 [4]' },
      { id: 'gun', text: '[E] 找步槍', loot: '[右鍵] 裝上步槍', near: 22 },
      { id: 'heal', text: '[H] 包紮', hot: '[#] 包紮', inv: '[Tab] 關上背包' },
      { id: 'ammo', text: '[E] 找長彈', loot: '[Shift] [左鍵] 拿走長彈', near: 22 },
      // 只拿了手槍時才會出現：手槍和手弩同一欄，拿走後在背包裡
      { id: 'equip', text: '[Tab] 打開背包', inv: '[右鍵] 換上手槍', loot: '[Tab] 結束搜索' },
      { id: 'switch', text: '[1] [2] [3] 換武器', inv: '[Tab] 關上背包' },
      { id: 'reload', text: '[R] 裝填', inv: '[Tab] 關上背包', draw: '[1] [2] [3] 換成步槍' },
      { id: 'run', text: '按住 [Shift] 奔跑', inv: '[Tab] 關上背包', dist: 5 },
    ],
    tips: [
      { id: 'extract', text: '留在圈內', time: 5 },
      { id: 'bleed', text: '[H] 止血', hot: '[#] 止血', time: 6 },
      { id: 'dodge', text: '[Space] 翻滾', time: 7 },
      { id: 'cover', text: '貨堆射不穿', time: 6 },
      { id: 'attack', text: '[右鍵] 瞄準　[左鍵] 射擊', melee: '[左鍵] 攻擊', stab: '[左鍵] 攻擊，背後更痛', time: 12, range: 16 },
    ],
  },
};
