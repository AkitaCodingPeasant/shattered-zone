/**
 * 新手引導：角色下方一次顯示一個按鍵提示，做到了就換下一步。只教按鍵，不教路線與打法。
 * 必學的步驟沒做完，燒倒的樹會擋住路（gates）。
 * 完成條件寫在 game/tutorial.js（用 id 對應），這裡放文字與數值。
 * 文字裡 [ ] 內的字畫成鍵帽，[左鍵] [右鍵] 畫成滑鼠；鍵帽後面只接兩三個字。
 *   steps  照順序的步驟，提早做過的直接跳過，現在做不到的（沒有醫療包、離遺體太遠…）也先略過
 *     text   平常的文字；inv 背包開著、loot 正在搜刮、draw 該拿的武器不在手上時改用的文字（不填 = text）
 *     hot    醫療用品已經放進快捷欄時改用的文字，# 換成那個數字鍵
 *     small  撿的是手槍、要找小鉛丸時改用的文字 [平常, 正在搜刮]
 *     time   最多顯示幾秒，沒照做就不再教；不填 = 一直顯示到做到。必學的步驟不要填
 *     dist   要走或跑幾公尺
 *   tips   遇到情況才出現；同時成立時排前面的優先，會蓋過步驟。做過就不再出現，沒有按鍵可做的（撤離、掩體）顯示一次就好
 *     text   文字；melee、stab 拿近戰武器、拿有背刺加成的武器時改用的文字
 *     time   一次最多顯示幾秒；還沒做過的先收起，下次再遇到同樣情況時重新出現
 *     range  敵人在幾公尺內看得到才算（attack）
 *   gates  擋路的樹 [{ area: [x, y, 寬, 深]（格）, needs: [步驟 id] }]，needs 都學過才燒垮讓開；陣亡重來時已經學過的不再擋。
 *     要填滿整個路口，搬動地形時一起檢查
 *   grab   第一次搜刮只能用 [Shift] [左鍵] 拿，想拖曳時改顯示這段文字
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
    gates: [
      { area: [73, 54, 1, 9], needs: ['move', 'search', 'kit', 'heal', 'gun', 'ammo', 'reload'] }, // 河灣往林間小路
      { area: [83, 47, 1, 9], needs: ['run', 'dodge'] },           // 第一名刺客前
      { area: [73, 73, 1, 6], needs: ['reload', 'run', 'dodge'] }, // 南側小徑
    ],
    grab: '[Shift] [左鍵] 拿走',
    steps: [
      { id: 'move', text: '[W] [A] [S] [D] 移動', dist: 3 },
      { id: 'search', text: '[E] 搜索' },
      { id: 'kit', text: '[E] 找布包', loot: '[Shift] [左鍵] 拿走布包' },
      { id: 'hotkey', text: '[Tab] 打開背包', inv: '指著布包按 [4]', time: 10 },
      { id: 'gun', text: '[E] 找步槍', loot: '[右鍵] 裝上步槍' },
      { id: 'heal', text: '[H] 包紮', hot: '[#] 包紮', inv: '[Tab] 關上背包' },
      { id: 'ammo', text: '[E] 找長彈', loot: '[Shift] [左鍵] 拿走長彈', small: ['[E] 找小鉛丸', '[Shift] [左鍵] 拿走小鉛丸'] },
      // 槍拿到了但還在背包裡時才會出現（手槍和手弩同一欄）
      { id: 'equip', text: '[Tab] 打開背包', inv: '[右鍵] 換上槍', loot: '[Tab] 結束搜索' },
      { id: 'switch', text: '[1] [2] [3] 換武器', inv: '[Tab] 關上背包', time: 10 },
      { id: 'reload', text: '[R] 裝填', inv: '[Tab] 關上背包', draw: '[1] [2] [3] 拿出槍' },
      { id: 'run', text: '按住 [Shift] 奔跑', inv: '[Tab] 關上背包', dist: 5 },
      { id: 'dodge', text: '[Space] 翻滾', inv: '[Tab] 關上背包' },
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
