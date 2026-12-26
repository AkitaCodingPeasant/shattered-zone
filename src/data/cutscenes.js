/**
 * 局內演出：用遊戲裡的場景與模型即時演，演出期間戰局整個暫停。執行在 game/cutscene.js，黑邊、台詞與淡入淡出在 ui/cinema.js。
 * 按住空白鍵跳過。演出只管畫面：會改變戰局的事（例如 Boss 出現）由觸發它的系統負責，跳過也照樣發生。
 *
 * 欄位：
 *   id
 *   on        觸發時機，寫到的欄位全部符合才播；每段演出每局最多一次。不填 = 只由程式呼叫
 *               { type: 'start', map }                    進入戰局
 *               { type: 'area', map, x, y, r（格）}        玩家走到這裡
 *               { type: 'talk', quest, goal（目標序號）}    和任務 NPC 說完話
 *               { type: 'operation', op, at }             特殊行動：at 是 'start'、'success'、'fail' 或開始的階段序號（從 0 起）
 *               { type: 'boss', boss }                    開門或特殊行動叫出 Boss
 *               { type: 'extract', map, exit（名稱）}       撤離倒數結束，播完才結算
 *   once      true = 這個存檔看過一次就不再播
 *   testOnly  只在開發模式的試玩（/?test=<地圖>）出現
 *   actors    演員 { 代號: { at, face, weapon, armor: [胸甲, 頭盔], lie, …外觀 } }，演完移除
 *               外觀三選一：npc（questNpcs.js 的代號）、faction（陣營 id）、look（makeChibi 的選項）
 *               lie: true 一開始就躺著；hide: true 一開始看不到
 *               不必宣告就能用的本人：player 玩家、boss 觸發演出的 Boss、npc 觸發演出的 NPC。演完回到原本的位置與姿勢
 *   steps     依序進行的步驟。同一步的動作同時開始，移動與鏡頭會延續到後面的步驟
 *
 * 位置 at／to：格子 [x, y]、演員代號 'player'，或相對位置 ['player', dx, dy]（格）
 * 角度一律用度：face 0 = 面向南、90 = 東；鏡頭 yaw 0 = 朝北看（和遊戲一樣）、pitch 是俯角
 *
 * 步驟欄位：
 *   camera    { at, zoom 距離倍率（1 = 遊戲鏡頭，越小越近）, yaw, pitch, time 秒（不填 = 直接切過去）, follow: true 跟著 at 的演員走 }
 *   move      { 代號: { to, run, speed 公尺／秒, face 到達後的面向 } }
 *   act       { 代號: { face, lie: true／false（倒下／爬起）, hide: true／false, weapon, time 秒 } }
 *   line      { name, text, time }：台詞；填 time 幾秒後自動往下，不填要按 E 或左鍵
 *   fade      { to 0～1, color 預設黑, time }
 *   shake     畫面震動強度（1 = 很強），會自己平息
 *   sound     'rumble' 崩塌低鳴、'sting' 登場重音、'knock' 敲木箱
 *   smoke     [位置…] 冒出一陣煙
 *   wait      秒數，或 'move' 等所有人走到定位。有 line 時兩者都要滿足
 */
export const CUTSCENES = [
  // ---------- 試玩用（/?test=ferry，或加上 &scene=<id> 進場就播）----------
  {
    // 登場演出：鏡頭拉到 Boss 身上再回來
    id: 'test_boss', testOnly: true, on: { type: 'boss', boss: 'ironFist' },
    steps: [
      { act: { player: { face: 90 } }, camera: { at: 'player', zoom: 0.6, pitch: 45, time: 0.8 }, wait: 1 },
      { camera: { at: 'boss', zoom: 0.5, yaw: -5, pitch: 42, time: 1.3 }, act: { boss: { face: -90 } }, wait: 1.4 },
      { camera: { at: 'boss', zoom: 0.32, yaw: 8, pitch: 34, time: 2.6 }, shake: 0.5, sound: 'sting', line: { name: '鐵拳克西桑特', text: '「你走錯路了。」' } },
    ],
  },
  {
    // 開場手法的樣本：黑畫面旁白、演員跑動、震動閃白、玩家爬起來
    id: 'test_blockade', testOnly: true, on: { type: 'operation', op: 'test_escape', at: 'start' },
    actors: {
      a: { faction: 'raider', at: [35, 97], face: -90, weapon: 'crossbow' },
      b: { faction: 'raider', at: [37, 98], face: -90, weapon: 'longsword' },
    },
    steps: [
      { fade: { to: 1, time: 0.5 }, act: { player: { face: 0 } }, wait: 0.6 },
      { line: { name: '', text: '（遠處傳來腳步聲。）', time: 2.2 }, sound: 'knock' },
      { camera: { at: [33, 98], zoom: 0.55, yaw: -25, pitch: 35 } },
      { fade: { to: 0, time: 0.7 }, camera: { at: [30, 98], zoom: 0.45, yaw: -10, pitch: 30, time: 3 },
        move: { a: { to: [30, 98], run: true, face: 0 }, b: { to: [31.5, 98.5], run: true, face: 0 } }, wait: 'move' },
      { line: { name: '劫掠民', text: '「路都封了，一個也別放過去。」' } },
      { line: { name: '劫掠民', text: '「等一下……那是什麼聲音？」' }, act: { a: { face: 180 } } },
      { shake: 1, sound: 'rumble', wait: 0.9 },
      { fade: { to: 1, color: '#fff', time: 0.25 }, shake: 1, wait: 0.7 },
      { act: { a: { hide: true }, b: { hide: true }, player: { lie: true } }, camera: { at: 'player', zoom: 0.4, yaw: 20, pitch: 40 }, wait: 0.3 },
      { fade: { to: 0, color: '#fff', time: 1.6 }, camera: { at: 'player', zoom: 0.55, yaw: 0, pitch: 50, time: 4 }, smoke: [['player', 1, -1], ['player', -1, 1]], wait: 1.8 },
      { act: { player: { lie: false, time: 1.2 } }, wait: 1.6 },
    ],
  },
];
export const CUTSCENE = Object.fromEntries(CUTSCENES.map((s) => [s.id, s]));
