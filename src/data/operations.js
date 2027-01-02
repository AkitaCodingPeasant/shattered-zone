import { QUEST, objOpen } from './quests.js';

/**
 * 特殊行動：在戰局裡做特別的動作才觸發，暫時改變這一局的玩法。規則見 docs/special-operations.md，執行在 game/operations.js。
 * 同時只能進行一個，每個行動每局一次。進度不存檔；開放與否由 quest 的任務狀態決定。
 *
 * 欄位：
 *   id, name, map（地圖 id）
 *   quest     開放這個行動的任務 id：任務進行中（含 operation 目標，且目標已開放）或完成後開放。不填 = 隱藏行動，每局都能觸發
 *   testOnly  只在開發模式的試玩（/?test=<地圖>）出現
 *   items     行動開放、玩家手上沒有時，隨機擺在其中一個候選點的道具 [{ item, spots: [[x, y]…], area 任務目標上寫的大概位置（不填 = 不寫） }]
 *   needs     前置條件，全部符合才能觸發：
 *               { item, count = 1, use }  身上有這件道具；use: true 觸發時用掉
 *               { door }                  這局已經打開這個名稱的門
 *   trigger   觸發點 { x, y, label, mark, … }：
 *               npc（questNpcs.js 的代號）, face 面向, lines 台詞；不填 npc 就是地上的金色圈，text 是互動清單的文字
 *               mark：show 開放後就標在小地圖上；near 走到 QUEST_NEAR 內才標；不填 = 不標
 *   brief     開始前顯示的說明；fail 失敗條件（陣亡、提早撤離是共通的，不必寫）
 *   stages    依序進行的階段。共用欄位：text 目標文字（不填會自動產生）、say 階段開始的訊息、limit 幾秒內沒完成就失敗
 *               reach     走到 { x, y, r（格）, label }
 *               interact  按住 E { x, y, r（格）, label, verb 動作文字, time 秒 }
 *               kill      玩家擊殺 { count, target（格式同任務的 kill 目標）}；剩下的敵人不夠時立刻失敗
 *               boss      讓 Boss 出現並擊敗 { boss Boss id, cell: [x, y], escort 手下 [{ type 兵種, cell, difficulty 強度等級 }] }；不管被誰打倒都算。
 *                         填了 { x, y, r（格）, label } 就在小地圖標出戰場，他和手下追丟人後也回到這裡
 *               survive   撐過 { time 秒 }
 *               extract   從指定撤離點離開，只能放最後 { exit }：{ name, x, y } 開一個特殊撤離點，或 { name } 指定地圖上原有的
 *             有 extract 的行動，進行中會關閉其他撤離點
 */
export const CONFIRM_TIME = 1; // 看完說明後，按住 E 幾秒才開始

export const OPERATIONS = [
  // ---------- 柳渡村：把自己寫進名冊，引徵收官歐德來收人 ----------
  {
    id: 'ferry_collector', name: '紅圈裡的名字', map: 'ferry', quest: 'margot_collector',
    items: [{ item: 'q_seal', area: '酒館、雜貨鋪或禮拜堂', spots: [[165, 125], [170, 125], [177, 129], [126, 165], [129, 165], [236, 96], [236, 99]] }],
    needs: [{ item: 'q_seal', use: true }],
    trigger: { x: 263, y: 164, label: '村長家的徵稅名冊', text: '翻開徵稅名冊', mark: 'show' },
    brief: '在名冊寫下自己的名字，蓋上紅圈，再到禮拜堂敲鐘。徵收官歐德會帶兩名手下從渡口關卡過來收人，擊敗他。<br>敲鐘前還有時間準備。',
    stages: [
      { type: 'interact', x: 268, y: 122, r: 2, label: '禮拜堂的鐘', verb: '敲響', time: 1.5 },
      {
        type: 'boss', boss: 'collector', cell: [312, 150], x: 256, y: 131, r: 14, label: '鐘坡廣場',
        escort: [{ type: 'swordsman', cell: [314, 148], difficulty: 1 }, { type: 'crossbowman', cell: [314, 152], difficulty: 1 }],
      },
    ],
  },
  // ---------- 試玩用：檢查觸發、階段與結局（/?test=ferry）----------
  {
    id: 'test_messenger', name: '測試・信使', map: 'ferry', testOnly: true,
    items: [{ item: 'q_token', spots: [[30, 107], [38, 109], [44, 109]] }],
    needs: [{ item: 'q_token', use: true }],
    trigger: { npc: 'sai', x: 34, y: 106, face: 0, label: '路旁的信使', mark: 'show', lines: ['「銀片帶來了？那就照說好的做。」', '「跟著標記走。最後會有人來找你。」'] },
    brief: '依序走到路口、檢查路標，最後擊敗現身的鐵拳克西桑特。',
    fail: '檢查路標超過 60 秒',
    stages: [
      { type: 'reach', x: 48, y: 109, r: 3, label: '路口' },
      { type: 'interact', x: 56, y: 109, r: 2, label: '路標', verb: '檢查', time: 2, limit: 60 },
      { type: 'boss', boss: 'ironFist', cell: [70, 109], say: '有人從東邊過來了！' },
    ],
  },
  {
    id: 'test_escape', name: '測試・封鎖', map: 'ferry', testOnly: true,
    trigger: { x: 25, y: 110, label: '封鎖告示', text: '查看封鎖告示', mark: 'show' },
    brief: '撐過 20 秒，再從南邊的臨時撤離點離開。',
    stages: [
      { type: 'survive', time: 20 },
      { type: 'extract', exit: { name: '臨時撤離點', x: 30, y: 128 }, limit: 120 },
    ],
  },
];
export const OPERATION = Object.fromEntries(OPERATIONS.map((op) => [op.id, op]));

/** 這個行動會不會關閉其他撤離點 */
export const closesExtracts = (op) => op.stages.some((s) => s.type === 'extract');

/** 任務狀態是否開放這個行動；state 是 'active'／'done'，isDone(序號) 回傳任務的那個目標達成了沒 */
export function operationOpen(op, state, isDone) {
  if (!op.quest) return true;
  if (!QUEST[op.quest]) return false; // 任務暫時拿掉了
  if (state !== 'active') return state === 'done';
  const o = QUEST[op.quest].objectives.find((x) => x.type === 'operation' && x.op === op.id);
  return !o || objOpen(o, isDone);
}
