/**
 * 局內演出：用遊戲裡的場景與模型即時演，演出期間戰局整個暫停。執行在 game/cutscene.js，黑邊、台詞與淡入淡出在 ui/cinema.js。
 * 演出是影片：台詞時間到自動換下一句，不等玩家按鍵。要按 E 往下看的對話只有和商人互動時才有（game/dialogue.js）。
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
 *   props     道具演員 { 代號: { kind, at, face, hide } }：kind 是地圖道具（propArt.js 有貼圖的那些），或演出專用的 'boat' 渡船、'citywall' 一段城牆
 *   beams     光柱 { 代號: { at, radius, height, color } }，一開始看不到，用步驟的 beam 調亮
 *   steps     依序進行的步驟。同一步的動作同時開始，移動與鏡頭會延續到後面的步驟
 *
 * 位置 at／to：格子 [x, y]、[x, y, 離地公尺]、演員代號 'player'，或相對位置 ['player', dx, dy]（格）
 * 角度一律用度：face 0 = 面向南、90 = 東；鏡頭 yaw 0 = 朝北看（和遊戲一樣）、pitch 是俯角
 *
 * 步驟欄位：
 *   camera    { at, zoom 距離倍率（1 = 遊戲鏡頭，越小越近）, yaw, pitch, time 秒（不填 = 直接切過去）, follow: true 跟著 at 的演員走 }
 *   move      { 代號: { to, run, speed 公尺／秒, face 到達後的面向 } }
 *   act       { 代號: { at 直接換位置, face, lie: true／false（倒下／爬起）, hide: true／false, weapon, time 秒, ride: [道具代號, x, y, z 公尺] 搭在道具上 } }
 *             道具另有 fall: { tilt 度, sink 公尺, time, delay }：倒塌
 *   line      { name, text, time }：字幕；不填 time 就依字數決定停留多久
 *   fade      { to 0～1, color 預設黑, time }
 *   light     { color, power 亮度倍率, time }：把整個場景的光線染色；{ time } 恢復原狀。演完自動恢復
 *   beam      { 代號: { to 不透明度 0～1, time } }
 *   shake     畫面震動強度（1 = 很強），會自己平息
 *   sound     'rumble' 崩塌低鳴、'sting' 登場重音、'knock' 敲木箱、'cart' 馬車、'water' 划水
 *   smoke     [位置…] 冒出一陣煙
 *   wait      秒數，或 'move' 等所有人走到定位。有 line 時兩者都要滿足
 */
export const CUTSCENES = [
  // ---------- 新手關（data/maps/opening）----------
  {
    // 護送箱子出城 → 箱子裡有聲音 → 紅光與城牆崩塌 → 在翻倒的馬車旁醒來。陣亡重來不再播
    id: 'opening', once: true, on: { type: 'start', map: 'opening' },
    props: {
      cart: { kind: 'wagon', at: [71, 11.6], face: -62 },
      w1: { kind: 'citywall', at: [106, 21] }, w2: { kind: 'citywall', at: [112, 21] }, w3: { kind: 'citywall', at: [118, 21] },
    },
    beams: { red: { at: [112, 11], radius: 5, height: 45, color: 0xff2838 } },
    actors: {
      lead: { look: { tunic: 0x3f5a6b, accent: 0x8a6a3a, skin: 1, hairStyle: 'tousled', hair: 1 }, at: [68, 13.2], face: -62, weapon: 'flintpistol' },
      mate: { look: { tunic: 0x5a6b3f, accent: 0x6b4a2f, skin: 0, hairStyle: 'shoulder', hair: 2 }, armor: ['armor_leather', null], at: [72.6, 13.4], face: -62 },
      rear: { look: { tunic: 0x6b4a3f, accent: 0x3f5a6b, skin: 2, hairStyle: 'tousled', hair: 3 }, armor: [null, 'helm_leather'], at: [73.4, 9.4], face: -62, weapon: 'hatchet' },
    },
    steps: [
      { fade: { to: 1 }, act: { player: { at: [76, 11], face: -70 } }, sound: 'cart', wait: 1.2 },
      { line: { name: '隊長', text: '「送到城外就結束了。別問箱子裡是什麼。」', time: 3.2 }, sound: 'cart' },
      // 車隊出城門
      { camera: { at: [70, 13], zoom: 0.62, yaw: -40, pitch: 48 }, sound: 'cart',
        move: { cart: { to: [58, 18.6], speed: 1.5 }, lead: { to: [55, 20.2], speed: 1.5 }, mate: { to: [59.6, 20.4], speed: 1.5 }, rear: { to: [60.4, 16.4], speed: 1.5 }, player: { to: [63, 17], speed: 1.5 } } },
      { fade: { to: 0, time: 1.6 }, camera: { at: [60, 18], zoom: 0.55, yaw: -58, pitch: 44, time: 8 }, wait: 1.8 },
      { line: { name: '隊友', text: '「半夜出城，連守衛都沒問一句。」', time: 2.8 }, sound: 'cart' },
      { line: { name: '隊長', text: '「少說話，看路。」', time: 2 }, sound: 'cart', wait: 'move' },
      // 箱子裡有聲音
      { sound: 'knock', camera: { at: 'cart', zoom: 0.4, yaw: -28, pitch: 30, time: 1.4 }, act: { mate: { face: -30 }, rear: { face: 215 }, lead: { face: 118 }, player: { face: -65 } }, wait: 1.5 },
      { sound: 'knock', line: { name: '隊友', text: '「……箱子裡有聲音。」', time: 2.2 } },
      { line: { name: '隊長', text: '「別碰它。」', time: 1.6 } },
      // 城裡的紅光
      { sound: 'sting', light: { color: 0xff9a8c, power: 0.95, time: 0.7 }, act: { lead: { face: 80 }, mate: { face: 80 }, rear: { face: 80 }, player: { face: 80 } }, shake: 0.35, wait: 0.9 },
      { camera: { at: [112, 23], zoom: 0.95, yaw: -18, pitch: 24 }, light: { color: 0xff9080, power: 0.85 }, beam: { red: { to: 0.16, time: 0.8 } }, wait: 0.5 },
      { line: { name: '隊友', text: '「那是……什麼光？」', time: 2 }, camera: { at: [112, 22], zoom: 0.8, yaw: -10, pitch: 24, time: 3.5 }, shake: 0.3 },
      { sound: 'rumble', shake: 1, beam: { red: { to: 0.4, time: 0.6 } },
        act: { w2: { fall: { tilt: 74, sink: 2.4, time: 1.1 } }, w1: { fall: { tilt: 66, sink: 2.6, time: 1.2, delay: 0.25 } }, w3: { fall: { tilt: 70, sink: 2.6, time: 1.2, delay: 0.4 } } },
        smoke: [[108, 23], [112, 24], [116, 23]], wait: 0.7 },
      { shake: 1, sound: 'rumble', smoke: [[105, 24], [110, 26], [114, 25], [119, 24]], wait: 0.5 },
      { fade: { to: 1, color: '#fff', time: 0.35 }, shake: 1, wait: 1.2 },
      // 翻倒的馬車旁
      { act: { cart: { hide: true }, w1: { hide: true }, w2: { hide: true }, w3: { hide: true }, lead: { hide: true }, mate: { hide: true }, rear: { hide: true }, player: { at: [21, 61], face: 20, lie: true } },
        beam: { red: { to: 0 } }, light: { color: 0xe0b4c0, power: 0.85 }, camera: { at: [21, 57], zoom: 0.62, yaw: -22, pitch: 36 }, wait: 0.6 },
      { fade: { to: 0, color: '#fff', time: 2.4 }, camera: { at: [24, 58.5], zoom: 0.36, yaw: 6, pitch: 36, time: 6 }, smoke: [[19, 54], [22, 55]], wait: 5.4 },
      { camera: { at: 'player', zoom: 0.4, yaw: 24, pitch: 40, time: 2.2 }, light: { time: 4 }, wait: 2.2 },
      { act: { player: { lie: false, time: 1.6 } }, wait: 2 },
      { act: { player: { face: 120 } }, wait: 0.9 },
      { act: { player: { face: 0 } }, wait: 0.7 },
    ],
  },
  {
    // 渡船離岸，回望燒紅的城
    id: 'opening_end', on: { type: 'extract', map: 'opening', exit: '河邊渡口' },
    props: { boat: { kind: 'boat', at: [130, 88, -0.35], face: -100 } },
    beams: { red: { at: [112, 11], radius: 4, height: 45, color: 0xff2838 } },
    actors: { ferryman: { look: { faction: 'wanderer', tunic: 0x4c4a40, accent: 0x7a6648, skin: 1, hairStyle: 'hoodTousled', hair: 4 }, at: [130, 88], face: -100 } },
    steps: [
      { fade: { to: 1, time: 0.5 }, wait: 0.6 },
      { act: { ferryman: { ride: ['boat', 1.2, 0.1, 0.2], face: -100 }, player: { ride: ['boat', -0.7, 0.1, -0.1], face: 10 } },
        camera: { at: [128, 88], zoom: 0.5, yaw: -58, pitch: 24 }, move: { boat: { to: [104, 92], speed: 1.3 } }, sound: 'water', wait: 0.2 },
      { fade: { to: 0, time: 1.4 }, camera: { at: [120, 89.5], zoom: 0.42, yaw: -72, pitch: 30, time: 9 }, wait: 2.6 },
      { line: { name: '船夫', text: '「整條河都看得到那道紅光。……就你一個？」' }, sound: 'water' },
      { line: { name: '', text: '（你沒有回答。）', time: 2 } },
      { camera: { at: [112, 24], zoom: 1.05, yaw: -8, pitch: 26 }, light: { color: 0xffa08c, power: 0.75 }, beam: { red: { to: 0.09 } }, smoke: [[108, 24], [114, 22], [118, 25]], wait: 0.1 },
      { camera: { at: [112, 26], zoom: 1.3, yaw: 4, pitch: 28, time: 6 }, line: { name: '船夫', text: '「冒險者公會的燈還亮著。去那裡吧，他們會記得你的名字。」' }, sound: 'rumble' },
      { fade: { to: 1, time: 1.8 }, wait: 2 },
    ],
  },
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
