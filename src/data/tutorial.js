/**
 * 新手引導：畫面左側一次顯示一行按鍵提示，做到了就換下一步。只教按鍵，不教路線與打法。
 * 完成條件寫在 game/tutorial.js（用 id 對應），這裡放文字與數值。文字裡 [ ] 內的字畫成按鍵。
 *   steps  照順序的步驟，提早做過的直接跳過，現在做不到的（沒有繃帶、離遺體太遠…）也先略過
 *     text   平常的文字；inv 背包開著、loot 正在搜刮、draw 該拿的武器不在手上時改用的文字（不填 = text）
 *     near   離出生點幾公尺內才顯示
 *     dist   要走或跑幾公尺
 *   tips   遇到情況才出現，各一次；同時成立時排前面的優先，會蓋過步驟
 *     text   文字；melee、stab 拿近戰武器、拿有背刺加成的武器時改用的文字
 *     time   最多顯示幾秒
 *     range  敵人在幾公尺內看得到才算（attack）
 */
export const TUTORIAL = {
  opening: {
    steps: [
      { id: 'move', text: '[W] [A] [S] [D] 移動', dist: 3 },
      { id: 'search', text: '靠近隊友的遺體，按 [E] 搜索', near: 22 },
      { id: 'bandage', text: '從隊友的遺體上找出繃帶', loot: '[右鍵] 點物品，快速拿走。找出繃帶', near: 22 },
      { id: 'gun', text: '從隊友的遺體上拿走步槍', loot: '[右鍵] 點步槍，直接裝到身上', near: 22 },
      { id: 'heal', text: '按 [H] 使用繃帶', inv: '按 [Tab] 關上背包，再按 [H] 使用繃帶' },
      { id: 'ammo', text: '搜索隊長，拿走鉛丸', near: 22 },
      // 只拿了手槍時才會出現：手槍和短刀同一欄，拿走後在背包裡
      { id: 'equip', text: '按 [Tab] 打開背包', inv: '[右鍵] 點手槍，裝到身上', loot: '按 [Tab] 結束搜索' },
      { id: 'switch', text: '按 [1] [2] [3] 切換武器', inv: '按 [Tab] 關上背包，再按 [1] [2] [3] 切換武器' },
      { id: 'reload', text: '按 [R] 裝填', inv: '按 [Tab] 關上背包，再按 [R] 裝填', draw: '按 [1] [2] [3] 換成步槍' },
      { id: 'run', text: '按住 [Shift] 奔跑，會消耗體力', dist: 5 },
    ],
    tips: [
      { id: 'extract', text: '留在圈內，直到撤離完成', time: 5 },
      { id: 'bleed', text: '流血了，按 [H] 用繃帶止血', time: 6 },
      { id: 'dodge', text: '被發現了！按 [Space] 翻滾閃避', time: 7 },
      { id: 'cover', text: '貨堆射不穿，躲在後面裝填', time: 8 },
      { id: 'attack', text: '按住 [右鍵] 瞄準，[左鍵] 射擊', melee: '[左鍵] 攻擊', stab: '[左鍵] 攻擊，從背後下手傷害更高', time: 12, range: 16 },
    ],
  },
};
