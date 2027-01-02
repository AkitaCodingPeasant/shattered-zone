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
 *               { type: 'entrance', boss }                走進 Boss 點的 entrance 範圍，Boss 與手下（members 依序是 m0、m1…）都能入鏡，播完才開打
 *               { type: 'extract', map, exit（名稱）, quest }  撤離倒數結束，播完才結算。quest：正要從這裡完成轉移目標的任務
 *   name      特殊事件模擬器裡顯示的名稱
 *   sim       單獨播放時的安排 { map 不填 = 觸發時機的地圖, player: [x, y] 玩家站的格子, clock 幾點（不填 = 地圖自己的光線）, boss: [x, y] Boss 出現的格子（on 是 boss 時要填） }
 *   once      true = 這個存檔看過一次就不再播
 *   again     另一段演出的 id：那一段看過之後才會播這一段（完整版只播一次，之後改播短版）
 *   solid     true = 牆不會變半透明。鏡頭都在室內拍時用，要自己確認鏡頭沒有進到牆裡
 *   noBodies  true = 先藏起地圖上固定擺放的遺體（scriptedMaps.js），用步驟的 bodies: true 放回來
 *   empty     true = 藏起地圖上原有的敵人，不讓他們入鏡
 *   testOnly  只在開發模式的試玩（/?test=<地圖>）出現
 *   actors    演員 { 代號: { at, face, weapon, armor: [胸甲, 頭盔], lie, …外觀 } }，演完移除
 *               外觀六選一：boss（Boss 代號，另外做一個替身，不需要本人在場）、npc（questNpcs.js 的代號）、faction（陣營 id）、look（makeChibi 的選項）、
 *               trader（商人 id，有自己的模型；gesture 是一開始的手勢，見 traderModels.js 的 STAGE_POSES）
 *               raven: { weapon, spare, hair }（渡鴉；spare 是背上的武器，hair 是第幾種髮型；臉一律藏在兜帽的陰影裡），可加 dim: 全身乘暗幾倍
 *               shade: 顏色，全身塗成同一種深色，只看得出輪廓
 *               lie: 'front' 一開始就用這種姿勢躺著；hide: true 一開始看不到
 *               不必宣告就能用的本人：player 玩家、boss 觸發演出的 Boss、npc 觸發演出的 NPC。演完回到原本的位置與姿勢
 *   props     道具演員 { 代號: { kind, at, face, hide } }：kind 是地圖道具（propArt.js 有貼圖的那些），或演出專用的 'boat' 渡船、'ship' 有篷頂的接應船（act 的 lamp: false 熄燈，篷頂下的人用 ride 站在 1.75 公尺高，才露得出船舷）、'lantern' 提燈、'factory' 一出現就在燃燒的工廠、'citywall' 會炸開的城牆與兩座城樓、'gust' 夾著碎石的塵浪（往 face 吹，at 是被掃過的地方）、
 *               'doorframe' 門框、'door' 門板（原點在鉸鏈）、'daylight' 門外的光、'trunk' 裝備箱、'ledger' 登記簿、'bolt' 弩箭（scale 放大幾倍；鏡頭 0.5 公尺內的東西會被切掉，要拍大特寫就放大它）
 *               'flag' 插在地上的軍旗（faction 填陣營，用 act 的 fall 倒下）、'chip' 平放的符文銀片
 *               寫 weapon 代替 kind 就是被打飛的武器：{ weapon 物品 id, at 插在哪, face 握把歪向哪邊, tilt 歪幾度, hide }
 *   beams     光柱 { 代號: { at, radius, height, color } }，一開始看不到，用步驟的 beam 調亮
 *   steps     依序進行的步驟。同一步的動作同時開始，移動與鏡頭會延續到後面的步驟
 *
 * 位置 at／to：格子 [x, y]、[x, y, 離地公尺]、演員代號 'player'，或相對位置 ['player', dx, dy]（格）
 * 角度一律用度：face 0 = 面向南、90 = 東；鏡頭 yaw 0 = 朝北看（和遊戲一樣）、pitch 是俯角
 *
 * 步驟欄位：
 *   camera    { at, zoom 距離倍率（1 = 遊戲鏡頭 30 公尺，0.1 = 臉部特寫）, yaw, pitch, time 秒（不填 = 直接切過去）, follow: true 跟著 at 的演員走,
 *               lift 看的點離地公尺（不填 = 身體中段）, fov 焦段（42 = 遊戲鏡頭，小 = 望遠、大 = 廣角）, roll 畫面傾斜,
 *               ease 'smooth'｜'linear'｜'in' 越來越快｜'out' 猛衝後停住, sway 手持晃動（1 = 正常） }
 *             寫成陣列 [切到的鏡頭, 接著的運鏡] 就是一個會動的鏡頭。拍某人的正面：yaw 填他的 face
 *             推軌變焦：zoom 變大的同時 fov 變小，人大小不變、背景壓過來
 *   move      { 代號: { to, run, speed 公尺／秒, face 到達後的面向, back: true 倒退走，不轉身 } }；填 null = 停在原地
 *   act       { 代號: { at 直接換位置, face, hide: true／false, weapon, ride: [道具代號, x, y, z 公尺] 搭在道具上（世界方向，x 東、z 南，不隨道具轉）,
 *               fall: { kind 倒下動作（fallMotion.js 的 FALLS）, push 被推往的方向（度，相對面向；180 = 往後，擊飛才有用）, side: 1／-1 倒向哪側,
 *                       delay 幾秒後才倒, laid: true 直接躺好, seed 換一組姿勢 }，倒下後一直躺著,
 *               clip: 播放 Boss 的招式影格（bossModels.js 有列 clips 的 Boss），停在最後一格；null = 回到站姿, aim: true 舉起手上的槍,
 *               rise: true 或秒數：從 fall 的 'front' 爬起來，回到原本站的位置 } }
 *               crouch: true 停下來時單膝蹲著（走動會先站起來）；signal: true 舉起左拳示意停下
 *               swing: { index 連段第幾招, slow 前搖放慢幾倍 } 一般演員揮手上的近戰武器；aim: true 也能讓一般演員舉槍
 *               leap: { height, time } 跳起來；bloody: true／false 浪人刀上的血
 *               浪人的 clip：slash、double、counter、sweep、riposte、thrust（刀招，刀光與聲音自動配上）、parry 彈刀、draw 彈刀並拔槍、volley 三連射、snipe 單發、cleave 近鏡頭用的下劈（刀光很淡，看得清刀刃）、flick 甩血後垂刀。
 *               招式的命中時間見 data/ronin.js（多數是 0.4 秒），位移要另外寫 move
 *               被打飛的武器：fly: { from, to, time, height 弧線高度, spins 轉幾圈 }，落地後插在地上顫動
 *               弩箭：shoot: { from 位置，或拿弩的演員（從弦上射出）, to, time } 直線飛過去；split: true 從中間裂成兩半翻開
 *               gesture: 商人的手勢，null = 恢復平常的待機
 *             citywall 與 gust 另有 blast: true 引爆（每段演出一次）；citywall 可以先用 charge: 秒數，讓石縫慢慢撐開透光（game/wallBlast.js）
 *             factory 用 blast: true 崩塌；它的火光和槍口閃光共用一盞燈，有人要開槍之前先寫 lit: false
 *             wagon 的輪子會自己滾；jolt: { power 力道, hits 撞幾下 } 讓車身跟著箱子裡的敲打聲震動（'knock' 是三下）
 *             其他道具另有 { face, time }：慢慢轉過去（開門）、fall: { tilt 度, sink 公尺, time, delay }：倒塌
 *   bodies    true／false：放回或藏起地圖上固定擺放的遺體
 *   wear      { armor, helm, pack, weapon: true 穿上／false 藏起來 }：玩家身上的裝備逐件出現，只換外觀，演完全部恢復。
 *               播放時給了 live.worn（部位清單），盔甲與背包就只有清單裡的會藏起來（武器一律照寫的）
 *   line      { name, text, time }：字幕；不填 time 就依字數決定停留多久。over: true = 不等它說完就進下一步，台詞跨過後面的鏡頭
 *   ask       true：停下來跳出輸入欄讓玩家寫名字。跳過演出時也會問。台詞裡的 {名字} 會換成回答，結果交給 live.named。
 *               取了現有角色的名字時，奧托會說幾句話再問一次（nameReplies.js）
 *   fade      { to 0～1, color 預設黑, time }
 *   light     { color, power 亮度倍率, time }：把整個場景的光線染色；{ time } 恢復原狀。演完自動恢復
 *   beam      { 代號: { to 不透明度 0～1, time } }
 *   focus     { at 位置或代號，或 gun: 浪人的代號（對準槍口）, blur 模糊程度（畫面高度的比例，0.02 很明顯）, front: true 比焦點近的東西也保持清楚, time 移焦秒數 }：景深，離焦點越遠越模糊。
 *               一直維持到下次改變，null = 關閉。火花、刀光這類發光特效跟著背後的東西一起模糊
 *   eyes      { open 0 閉眼～1 全開, blur 失焦像素, time }：主觀視角的眨眼與模糊
 *   shot      [{ from 開槍的演員, to 位置或演員, deflect: true 被刀彈開, stray 彈開後偏離來向幾度（0 = 原路彈回去打中開槍的人）, barrel 浪人的第幾支槍管, smoke: false 不冒煙, bolt: true 射的是弩箭，沒有槍火 }]。只有畫面，誰倒下另外寫 fall
 *   clash     [位置…] 刀劍相擊的火星與聲音，位置要寫離地高度
 *   blood     { from: 浪人, yaw } 從刀尖往 yaw 甩出血滴
 *   cues      [[秒, 步驟], …] 這一步裡的節拍，照演員的時間走（慢動作時一起變慢），欄位和步驟相同（除了 wait、cues）。全部走完才會換下一步，
 *             最後放一個空的 {} 可以撐住長度。打鬥要讓命中、倒下、震動對在同一瞬間時用
 *   speed     人、道具與煙塵的快慢，0.3 = 慢動作。一直維持到下次改變；運鏡、wait 與字幕不受影響
 *   shake     畫面震動強度（1 = 很強），會自己平息
 *   sound     'blaze' 大火、'rumble' 崩塌低鳴、'crack' 石牆龜裂、'blast' 大爆炸、'debris' 石塊砸落、'gust' 塵浪、'sting' 登場重音、'knock' 敲木箱、'cart' 馬車、'water' 划水、
 *             'clang' 遠處的刀劍聲、'cut' 砍中、'whirl' 武器打轉、'stab' 插進地面、'flick' 甩刀、'xbow' 弩發射、'split' 劈開箭、'march' 重甲腳步、'boots' 一群人跑步、'cock' 眾人扳起擊錘、'bell' 敲鐘、'slam' 重擊、'riser' 漸強、'ring' 耳鳴、'heart' 心跳、
 *             'latch' 門閂、'creak' 開門、'drag' 拖箱子、'cloth' 布料、'buckle' 扣環、'lamp' 點燈、'quill' 寫字、'book' 闔上簿子。可以寫成陣列
 *             走路與跑步的腳步聲會自動配上，不用寫；'march'、'boots' 的那一步改用它們。講話聲也是自動的，嗓音見 data/voices.js
 *   smoke     [位置…] 冒出一陣煙；dust 顏色（不填 = 白煙）
 *   wait      秒數，或 'move' 等所有人走到定位。有 line 時兩者都要滿足
 */
export const CUTSCENES = [
  // ---------- 新手關（data/maps/opening）----------
  {
    // 工廠燒毀崩塌，小隊撤往河邊 → 交替掩護前進 → 接應船靠岸、滅燈、齊射 → 「不在名單上」→ 在隊友的遺體旁醒來。陣亡重來不再播
    id: 'opening', name: '新手關開場・河灣滅口', once: true, noBodies: true, on: { type: 'start', map: 'opening' },
    props: {
      plant: { kind: 'factory', at: [47, 22] }, gust: { kind: 'gust', at: [48, 39], face: 14 },
      boat: { kind: 'ship', at: [32, 82.2, -0.35], face: 90, hide: true }, lamp: { kind: 'lantern', at: [57, 73, 0.62], hide: true },
    },
    actors: {
      lead: { look: { tunic: 0x3f5a6b, accent: 0x8a6a3a, skin: 1, hairStyle: 'tied', hair: 1 }, at: [47, 36], face: 24, weapon: 'flintpistol' },
      mate: { look: { tunic: 0x5a6b3f, accent: 0x6b4a2f, skin: 0, hairStyle: 'shoulder', hair: 2 }, armor: ['armor_leather', null], at: [44.2, 35.7], face: 24, weapon: 'rifle' },
      rear: { look: { tunic: 0x6b4a3f, accent: 0x3f5a6b, skin: 2, hairStyle: 'tousled', hair: 3 }, armor: [null, 'helm_leather'], at: [48.6, 33.8], face: 24, weapon: 'hatchet' },
      scout: { look: { tunic: 0x4a4a5e, accent: 0x7a5a3a, skin: 0, hairStyle: 'tousled', hair: 1 }, armor: ['armor_leather', 'helm_leather'], at: [43.3, 33.9], face: 24, weapon: 'musket' },
      // 船上的三名渡鴉調暗；上岸查看的 r0、r1 是同一批人，用原本的亮度
      ...Object.fromEntries(['repeater', 'crossbow', 'repeater'].map((weapon, k) => [`g${k}`, { raven: { weapon, hair: k }, dim: 0.6, at: [32, 82], face: 180, hide: true }])),
      r0: { raven: { weapon: 'crossbow', hair: 1 }, at: [54.6, 76], face: 180, hide: true }, r1: { raven: { weapon: 'repeater', hair: 0 }, at: [50.75, 76.8], face: 180, hide: true },
    },
    steps: [
      // 黑畫面先聽到火聲與隊長的話。奔跑時每個人至少隔 2 公尺，長槍才不會插到旁邊的人
      { fade: { to: 1 }, act: { player: { at: [45.6, 32.9], face: 24 } }, sound: ['blaze', 'rumble'], light: { color: 0xffb27a, power: 1.05 }, line: { name: '隊長', text: '「燒乾淨了。走！」', time: 1.7, over: true }, wait: 0.9 },
      // 貼地迎面：五個人從火光裡衝出來，身後是整面燃燒的廠房與大圓窗
      { fade: { to: 0, time: 0.25 }, sound: ['blaze', 'boots'],
        move: { lead: { to: [50.5, 44], run: true }, mate: { to: [47.7, 43.7], run: true }, rear: { to: [52.1, 41.8], run: true }, scout: { to: [46.8, 41.9], run: true }, player: { to: [49.1, 40.9], run: true } },
        camera: [{ at: 'lead', follow: true, zoom: 0.23, yaw: 6, pitch: -5, lift: 1.9, fov: 62, roll: -4, sway: 1.4 }, { at: 'lead', follow: true, zoom: 0.27, yaw: 0, pitch: -6, lift: 2.3, fov: 62, roll: 0, time: 1.7, ease: 'linear', sway: 1.4 }], wait: 1.6 },
      // 全景：大廳先陷落，圓窗砸下來，兩翼與煙囪接連倒塌
      { act: { plant: { blast: true }, lead: { at: [48.6, 38.6] }, mate: { at: [45.8, 38.3] }, rear: { at: [50.2, 36.4] }, scout: { at: [44.9, 36.5] }, player: { at: [47.2, 35.5] } },
        // 終點放得很遠：鏡頭往後拉時人還在跑，不會看到他們停在畫面下緣
        move: { lead: { to: [53.4, 62.6], run: true }, mate: { to: [50.6, 62.3], run: true }, rear: { to: [55, 60.4], run: true }, scout: { to: [49.7, 60.5], run: true }, player: { to: [52, 59.5], run: true } },
        speed: 0.6, sound: ['blast', 'crack'], shake: 0.9, light: { color: 0xffa060, power: 1.35, time: 0.2 },
        camera: [{ at: [47.5, 28], zoom: 0.98, yaw: 12, pitch: 7, lift: 6.6, fov: 54, roll: 3 }, { at: [47.5, 28], zoom: 1.08, yaw: 8, pitch: 7, lift: 6.6, fov: 54, roll: 0, time: 4, ease: 'linear' }], wait: 1.7 },
      { sound: ['debris', 'rumble'], shake: 0.7, light: { color: 0xffb27a, power: 1.05, time: 1.2 }, wait: 1.9 },
      // 熱浪夾著碎石從背後掃過，沒有人回頭
      { speed: 0.7, act: { gust: { blast: true }, lead: { at: [48.6, 40] }, mate: { at: [45.8, 39.7] }, rear: { at: [50.2, 37.8] }, scout: { at: [44.9, 37.9] }, player: { at: [47.2, 36.9] } }, sound: ['gust', 'debris'], shake: 0.7,
        move: { lead: { to: [51.8, 47], run: true }, mate: { to: [49, 46.7], run: true }, rear: { to: [53.4, 44.8], run: true }, scout: { to: [48.1, 44.9], run: true }, player: { to: [50.4, 43.9], run: true } },
        camera: [{ at: 'player', follow: true, zoom: 0.34, yaw: 20, pitch: 4, lift: 1.4, fov: 34, roll: 5, sway: 1.4 }, { at: 'player', follow: true, zoom: 0.29, yaw: 12, pitch: 4, lift: 1.3, fov: 34, roll: -2, time: 1.7, ease: 'linear', sway: 1.4 }], wait: 1.6 },
      // 斜上方，同一個機位拍完：隊長和隊友先從畫面外跑到兩側，蹲下舉槍把風。站位在 (56, 57) 那棵樹的南邊，才不會被擋住
      { speed: 1, light: { color: 0xe6cfd0, power: 1.35 }, act: { plant: { lit: false }, gust: { hide: true }, lead: { at: [50.6, 50.2], face: 0 }, mate: { at: [52.8, 49.8], face: 0 }, scout: { hide: true }, rear: { hide: true }, player: { hide: true } },
        move: { lead: { to: [48.6, 59.8], speed: 5.6, run: true, face: -30 }, mate: { to: [54.9, 60], speed: 5.6, run: true, face: 30 }, scout: null, rear: null, player: null },
        camera: [{ at: [51.8, 58.6], zoom: 0.36, yaw: 0, pitch: 50, lift: 0, fov: 42, roll: 3 }, { at: [51.8, 59], zoom: 0.33, yaw: 0, pitch: 47, lift: 0, fov: 42, roll: 0, time: 5.2, ease: 'linear' }], wait: 1.9 },
      { act: { lead: { crouch: true, aim: true }, mate: { crouch: true, aim: true } }, sound: 'cock', wait: 0.9 },
      // 兩人就位後，後面三人才進畫面，從他們中間穿過去、跑出畫面下緣
      { act: { scout: { hide: false, at: [53.2, 49.8], face: 0 }, rear: { hide: false, at: [50.2, 50.4], face: 0 }, player: { hide: false, at: [51.7, 48.4], face: 0 } },
        move: { scout: { to: [53.2, 69], speed: 5.6, run: true }, rear: { to: [50.2, 69.6], speed: 5.6, run: true }, player: { to: [51.7, 67.6], speed: 5.6, run: true } }, wait: 2.45 },
      // 貼地側面：後組蹲著，前組從兩側的空隙跑過
      { act: { lead: { at: [50.2, 57], face: 0, aim: false }, mate: { at: [53.8, 57.4], face: 0, aim: false }, scout: { at: [55.8, 62.4], face: 40, crouch: true, aim: true }, rear: { at: [48.4, 60.8], face: -30, crouch: true }, player: { at: [52, 59.8], face: 0, crouch: true, aim: true } },
        move: { lead: { to: [50.2, 67], speed: 4.6, run: true }, mate: { to: [53.8, 67.6], speed: 4.6, run: true } },
        camera: [{ at: [51.4, 61.4], zoom: 0.3, yaw: 66, pitch: 3, lift: 0.7, fov: 36, roll: -3, sway: 1 }, { at: [51.4, 63], zoom: 0.28, yaw: 80, pitch: 3, lift: 0.7, fov: 36, roll: 0, time: 1.9, ease: 'linear', sway: 1 }], wait: 0.75 },
      { line: { name: '隊友', text: '「新來的，跟緊。」', time: 1.4, over: true }, act: { scout: { aim: false, crouch: false, face: 230 } }, wait: 0.5 },
      { move: { player: { to: [52, 65.2], speed: 4.6, run: true }, scout: { to: [55.8, 66.2], speed: 4.6, run: true } }, camera: [{ at: 'player', follow: true, zoom: 0.12, yaw: 20, pitch: 4, lift: 0.95, fov: 38, sway: 1.4 }, { at: 'player', follow: true, zoom: 0.1, yaw: 12, pitch: 4, lift: 1, fov: 38, time: 1, ease: 'linear', sway: 1.4 }], wait: 0.95 },
      // 隊長舉拳，全隊停住
      { act: { lead: { at: [51.4, 67], face: 0, signal: true, crouch: true }, mate: { at: [54, 65.8], face: 30, crouch: true, aim: true }, rear: { at: [48.9, 65.2], face: -30, crouch: true }, scout: { at: [54.4, 63.2], face: 60, crouch: true, aim: true }, player: { at: [51.7, 63.8], face: 0, crouch: true, aim: true } }, move: { lead: null, mate: null, rear: null, scout: null, player: null }, sound: 'cloth',
        camera: [{ at: 'lead', zoom: 0.1, yaw: 22, pitch: -2, lift: 1, fov: 36, roll: -4, sway: 0.7 }, { at: 'lead', zoom: 0.088, yaw: 16, pitch: -2, lift: 1, fov: 36, roll: -2, time: 1.4, ease: 'linear', sway: 0.7 }], wait: 1.35 },
      // 越過隊長的肩膀：一艘大船亮著燈，沿河駛來
      { act: { boat: { hide: false, at: [34, 82.2, 0] }, lead: { signal: false }, ...Object.fromEntries([0, 1, 2].map((k) => [`g${k}`, { hide: false, face: 180, ride: ['boat', -3.2 + k * 2.3, 1.75, k % 2 ? -0.8 : -0.2] }])) }, move: { boat: { to: [41.5, 82.2], speed: 2.6 } }, sound: 'water', light: { color: 0xc8c4dc, power: 0.95, time: 0.8 },
        camera: [{ at: ['lead', -0.9, 0.6], zoom: 0.14, yaw: 146, pitch: 2, lift: 1.5, fov: 50, sway: 0.7 }, { at: ['lead', -1.2, 1.4], zoom: 0.14, yaw: 150, pitch: 1, lift: 1.7, fov: 46, time: 2.4, sway: 0.7 }], wait: 2.2 },
      // 船靠岸，全隊第一次站直走出林子
      { act: { lead: { at: [51.6, 70.4], face: 0, crouch: false }, mate: { at: [48.4, 69.4], face: 0, crouch: false, aim: false }, rear: { at: [55, 69], face: 0, crouch: false }, scout: { at: [45.8, 67.8], face: 0, crouch: false, aim: false }, player: { at: [53, 67], face: 0, crouch: false, aim: false }, boat: { at: [42, 82.2, 0] } },
        move: { lead: { to: [52, 75], speed: 1.7 }, mate: { to: [48.4, 73.6], speed: 1.6 }, rear: { to: [56, 73.6], speed: 1.6 }, scout: { to: [45.6, 71.8], speed: 1.5 }, player: { to: [53, 71.6], speed: 1.6 }, boat: { to: [50.4, 82.2], speed: 2.8 } }, sound: 'water',
        line: { name: '隊友', text: '「還真的準時。」', time: 1.7, over: true },
        camera: [{ at: [50, 77], zoom: 0.41, yaw: 78, pitch: 10, lift: 2, fov: 62, sway: 0.5 }, { at: [50, 77.6], zoom: 0.38, yaw: 74, pitch: 9, lift: 2, fov: 62, time: 3, ease: 'linear', sway: 0.5 }], wait: 2.6 },
      { camera: [{ at: 'lead', follow: true, zoom: 0.13, yaw: -12, pitch: 3, lift: 1.05, fov: 34, sway: 0.7 }, { at: 'lead', follow: true, zoom: 0.115, yaw: -6, pitch: 3, lift: 1.05, fov: 34, time: 1.3, ease: 'linear', sway: 0.7 }], wait: 1.25 },
      // 隊長眼前的船：甲板上沒有人招呼，篷頂底下一片黑，隱約有東西在動。燈滅
      { move: { boat: null }, act: { boat: { at: [50.4, 82.2, 0] } }, camera: [{ at: [51.6, 79], zoom: 0.36, yaw: 176, pitch: -4, lift: 2.9, fov: 58 }, { at: [51, 79], zoom: 0.28, yaw: 180, pitch: -3, lift: 2.7, fov: 58, time: 2.4, ease: 'linear' }], wait: 0.9 },
      { act: { boat: { lamp: false } }, sound: 'latch', light: { color: 0x9aa4d0, power: 0.85, time: 0.12 }, wait: 0.95 },
      { sound: 'buckle', act: { g0: { aim: true }, g1: { aim: true }, g2: { aim: true } }, wait: 0.55 },
      { line: { name: '隊長', text: '「等等，是自己——」', time: 1, over: true }, act: { lead: { signal: true } }, camera: [{ at: 'lead', zoom: 0.1, yaw: -8, pitch: 2, lift: 1.1, fov: 44 }, { at: 'lead', zoom: 0.17, yaw: -8, pitch: 2, lift: 1.1, fov: 24, time: 0.9, ease: 'in' }], wait: 0.85 },
      // 齊射：沒有槍火，弩箭直接從黑暗的篷頂底下飛出來。兩把連弩各放倒兩個人
      { speed: 0.45, act: { lead: { signal: false, fall: { kind: 'back', seed: 41 } } }, shake: 0.5, sound: 'slam',
        camera: [{ at: [51, 77], zoom: 0.37, yaw: 84, pitch: 8, lift: 1.6, fov: 48, roll: -3 }, { at: [51, 76.4], zoom: 0.35, yaw: 92, pitch: 8, lift: 1.4, fov: 48, roll: 2, time: 1.8, ease: 'out' }],
        cues: [
          [0, { shot: [{ from: 'g0', to: 'lead', bolt: true }] }], [0.05, { shot: [{ from: 'g2', to: 'rear', bolt: true }], act: { rear: { fall: { kind: 'tumble', seed: 5 } } } }],
          [0.3, { shot: [{ from: 'g0', to: 'mate', bolt: true }], shake: 0.3, act: { mate: { fall: { kind: 'back', seed: 23 } } } }], [0.42, { shot: [{ from: 'g2', to: 'scout', bolt: true }], shake: 0.3, act: { scout: { fall: { kind: 'side', side: -1, seed: 9 } } } }], [0.75, {}],
        ] },
      // 主角轉身就跑，跑出兩步才中彈
      { speed: 0.8, act: { player: { face: 180 } }, move: { player: { to: [53, 69.2], run: true, speed: 3.4 } },
        camera: [{ at: 'player', follow: true, zoom: 0.13, yaw: 172, pitch: 3, lift: 1, fov: 44, roll: 4, sway: 2 }, { at: 'player', follow: true, zoom: 0.115, yaw: 178, pitch: 3, lift: 1, fov: 44, roll: -3, time: 0.8, ease: 'linear', sway: 2 }], wait: 0.55 },
      { speed: 0.35, shot: [{ from: 'g1', to: 'player', bolt: true }], sound: 'ring', shake: 0.7, move: { player: null }, act: { player: { fall: { kind: 'front', side: -1, seed: 3 } } }, wait: 1.3 },
      { fade: { to: 1, time: 0.12 }, sound: 'slam', wait: 0.7 },
      // 主觀視角：側躺在地上，只看得到靴子與晃動的提燈
      { speed: 1, act: { player: { hide: true, at: [53, 69] }, g0: { hide: true }, g1: { hide: true }, g2: { hide: true }, r0: { hide: false }, r1: { hide: false }, lamp: { hide: false, at: [55, 75.8, 0.62] } },
        move: { r0: { to: [53.5, 71.7], speed: 1.3 }, lamp: { to: [53.95, 71.5], speed: 1.3 }, r1: { to: [50.9, 72], speed: 1.1 } },
        light: { color: 0xc8b8c4, power: 1.15 }, eyes: { open: 0, blur: 12 }, fade: { to: 0 }, camera: { at: [52.8, 72], zoom: 0.12, yaw: 180, pitch: 4, lift: 0.15, fov: 52, roll: 58, sway: 1.4 }, wait: 0.4 },
      { eyes: { open: 0.65, blur: 3.5, time: 0.6 }, sound: 'heart', wait: 1.5 },
      { line: { name: '提燈的人', text: '「名單上四個，都在這了。」', time: 2 }, wait: 2 },
      { eyes: { open: 0, time: 0.14 }, wait: 0.25 },
      { eyes: { open: 0.75, blur: 1.8, time: 0.4 }, act: { r1: { face: 170 } }, line: { name: '另一個人', text: '「那這個呢？」', time: 1.3 }, wait: 1.4 },
      { sound: 'heart', line: { name: '提燈的人', text: '「不在名單上。不用記。」', time: 2 }, wait: 2 },
      { move: { r0: { to: [54.4, 77], speed: 1.4 }, lamp: { to: [54.85, 76.8], speed: 1.4 }, r1: { to: [50.75, 77], speed: 1.4 } }, wait: 0.9 },
      { eyes: { open: 0, blur: 12, time: 0.9 }, wait: 1.1 },
      { fade: { to: 1 }, act: { boat: { hide: true }, lamp: { hide: true }, r0: { hide: true }, r1: { hide: true }, lead: { hide: true }, mate: { hide: true }, rear: { hide: true }, scout: { hide: true }, player: { hide: false, face: 180, fall: { kind: 'front', laid: true, side: -1, seed: 3 } } }, bodies: true, sound: 'blaze', wait: 1.1 },
      // 天亮前：正上方旋轉升起，河灣裡只剩他和四具遺體
      { eyes: { open: 1, blur: 0 }, fade: { to: 0, time: 1 }, light: { color: 0xc4c2e0, power: 0.85 }, sound: 'water',
        camera: [{ at: 'player', zoom: 0.12, yaw: 20, pitch: 88, lift: 0.4, fov: 42, roll: 40 }, { at: [51.6, 72], zoom: 0.62, yaw: 0, pitch: 84, lift: 0, fov: 42, roll: 0, time: 2.8 }], wait: 2.7 },
      // 貼地特寫：睜眼，雙手撐地
      { act: { player: { rise: 3.1 } }, camera: [{ at: 'player', zoom: 0.1, yaw: 130, pitch: 6, lift: 0.3, fov: 40, roll: 8 }, { at: 'player', zoom: 0.11, yaw: 142, pitch: 5, lift: 0.5, fov: 40, roll: 0, time: 1.5 }], sound: 'heart', wait: 1.45 },
      { light: { time: 2 }, camera: [{ at: 'player', zoom: 0.17, yaw: 200, pitch: 6, lift: 0.55, fov: 40 }, { at: 'player', zoom: 0.15, yaw: 192, pitch: 5, lift: 1, fov: 40, time: 1.6 }], wait: 1.65 },
      // 回頭看隊友，河面上已經沒有船
      { act: { player: { face: 0 } }, sound: 'water', camera: [{ at: 'player', zoom: 0.15, yaw: 168, pitch: 10, lift: 1.1, fov: 44 }, { at: ['player', -0.6, 2], zoom: 0.2, yaw: 176, pitch: 13, lift: 0.9, fov: 44, time: 1.8 }], wait: 1.9 },
    ],
  },
  {
    // 渡船離岸，回望燒紅的城
    id: 'opening_end', name: '新手關結尾・渡船離岸', on: { type: 'extract', map: 'opening', exit: '河邊渡口' },
    props: { boat: { kind: 'boat', at: [230, 88, -0.35], face: -100 }, city: { kind: 'factory', at: [249, 46, -4], hide: true } }, // city：林子後面的火光，只看得到竄過樹頂的火與煙
    actors: { ferryman: { look: { faction: 'wanderer', tunic: 0x4c4a40, accent: 0x7a6648, skin: 1, hairStyle: 'hoodTousled', hair: 4 }, at: [230, 88], face: -100 } },
    steps: [
      { fade: { to: 1, time: 0.35 }, wait: 0.4 },
      // 貼著水面，船從鏡頭前划過
      { act: { ferryman: { ride: ['boat', 1.2, 0.1, 0.2], face: -100 }, player: { ride: ['boat', -0.7, 0.1, -0.1], face: -100 } }, move: { boat: { to: [204, 92], speed: 1.6 } }, sound: 'water',
        fade: { to: 0, time: 0.7 }, camera: [{ at: [227, 88.6, 0.9], zoom: 0.24, yaw: -52, pitch: 4, lift: 0, fov: 38 }, { at: [224.5, 89, 0.9], zoom: 0.2, yaw: -30, pitch: 5, lift: 0, fov: 38, time: 2.4, ease: 'linear' }], wait: 1.1 },
      { line: { name: '船夫', text: '「整條河都看得到那場火。」', time: 1.8, over: true }, wait: 1 },
      { camera: { at: 'ferryman', follow: true, zoom: 0.11, yaw: -70, pitch: 6, lift: 1.1, fov: 30, sway: 0.8 }, wait: 1 },
      // 船夫看他，玩家不說話
      { line: { name: '船夫', text: '「……就你一個？」', time: 1.4, over: true }, camera: [{ at: 'player', follow: true, zoom: 0.085, yaw: -75, pitch: 4, lift: 1.1, fov: 34, sway: 0.8 }, { at: 'player', follow: true, zoom: 0.065, yaw: -80, pitch: 4, lift: 1.1, fov: 34, time: 2, ease: 'linear', sway: 0.8 }], wait: 1.7 },
      { act: { player: { face: 148 } }, light: { color: 0xffa878, power: 0.9, time: 0.5 }, sound: 'rumble', wait: 0.6 },
      // 越過肩膀望向燒紅的城，再切到正上方，小船漂在映著火光的河上
      { act: { city: { hide: false, lit: false } }, camera: [{ at: 'player', follow: true, zoom: 0.13, yaw: -30, pitch: -2, lift: 1.9, fov: 50 }, { at: 'player', follow: true, zoom: 0.15, yaw: -36, pitch: -6, lift: 2.4, fov: 54, time: 2, ease: 'linear' }],
        line: { name: '船夫', text: '「冒險者公會的燈還亮著。肯幹活的人，他們都收。」', time: 4, over: true }, wait: 2.2 },
      { camera: [{ at: 'boat', follow: true, zoom: 0.4, yaw: 20, pitch: 86, lift: 0, fov: 42, roll: 14 }, { at: 'boat', follow: true, zoom: 0.85, yaw: 20, pitch: 86, lift: 0, fov: 42, roll: 0, time: 3.4, ease: 'linear' }], sound: 'water', wait: 2.1 },
      { fade: { to: 1, time: 0.9 }, wait: 1.1 },
    ],
  },
  // ---------- 任務「遲到的船」：搭上貨船 → 在港城認識博爾明，播完直接回倉庫 ----------
  {
    id: 'ship_depart', name: '遲到的船・貨船離岸', on: { type: 'extract', map: 'ferry', exit: '往港城的貨船', quest: 'otto_ship' }, sim: { player: [452, 168] }, empty: true,
    props: { ship: { kind: 'ship', at: [460, 170, -0.35], face: 180 } },
    actors: { sailor: { look: { faction: 'wanderer', tunic: 0x46525a, accent: 0x8a7448, skin: 2, hairStyle: 'tousled', hair: 1 }, at: [460, 170], face: -90 } },
    steps: [
      { fade: { to: 1, time: 0.3 }, wait: 0.35 },
      // 貼著棧橋跟在腳後
      { wear: { weapon: false }, act: { player: { at: [446.5, 168], face: 90 }, sailor: { ride: ['ship', -0.2, 1.75, -7] } }, move: { player: { to: [454, 168] } }, fade: { to: 0, time: 0.5 }, sound: 'water',
        camera: [{ at: 'player', follow: true, zoom: 0.16, yaw: -112, pitch: 3, lift: 0.7, fov: 44 }, { at: 'player', follow: true, zoom: 0.13, yaw: -76, pitch: 3, lift: 1, fov: 44, time: 2.6, ease: 'linear' }], wait: 1.5 },
      { line: { name: '船夫', text: '「有證件的？上來吧，正要開船。」', time: 2.2, over: true }, camera: [{ at: 'sailor', zoom: 0.14, yaw: -62, pitch: 15, lift: 0.9, fov: 34, sway: 0.8 }, { at: 'sailor', zoom: 0.12, yaw: -72, pitch: 13, lift: 1, fov: 34, time: 1.8, ease: 'linear', sway: 0.8 }], wait: 1.6 },
      // 離岸：船從水面上的鏡頭前滑過，再拉到正上方
      { act: { player: { ride: ['ship', 0.4, 1.75, -6.6], face: 180 }, sailor: { ride: ['ship', -0.9, 1.75, -5], face: 180 } }, move: { ship: { to: [460, 140], speed: 3 } }, sound: 'water',
        camera: [{ at: [460.5, 162, 2.2], zoom: 0.42, yaw: 150, pitch: 11, lift: 0, fov: 40 }, { at: [460.5, 156, 2.6], zoom: 0.3, yaw: 118, pitch: 14, lift: 0, fov: 40, time: 2.2, ease: 'linear' }], wait: 2.1 },
      { camera: [{ at: 'player', follow: true, zoom: 0.4, yaw: 16, pitch: 84, lift: 0, fov: 42, roll: 10 }, { at: 'player', follow: true, zoom: 1, yaw: 16, pitch: 84, lift: 0, fov: 42, roll: 0, time: 2.6, ease: 'linear' }], wait: 1.3 },
      { fade: { to: 1, time: 0.8 }, wait: 0.9 },
    ],
  },
  {
    // 由 main.js 在結算後載入港城播放（quests.js 的 arrival）
    id: 'meet_merrick', name: '遲到的船・認識博爾明', sim: { map: 'harbor', player: [372, 247] },
    props: { ship: { kind: 'ship', at: [152, 287, -0.35], face: 90 }, kegs: { kind: 'barrels', at: [373.1, 248.9], face: 0 } },
    actors: {
      sailor: { look: { faction: 'wanderer', tunic: 0x46525a, accent: 0x8a7448, skin: 2, hairStyle: 'tousled', hair: 1 }, at: [152, 287], face: 90 },
      merrick: { trader: 'merrick', at: [375.4, 246.2], face: -70 },
    },
    steps: [
      { fade: { to: 1 }, wear: { weapon: false }, act: { player: { ride: ['ship', 6.4, 1.75, 0.5], face: 60 }, sailor: { ride: ['ship', 4.9, 1.75, -0.6] } }, move: { ship: { to: [168, 287], speed: 2.6 } }, wait: 0.2 },
      // 越過船頭看見港城
      { fade: { to: 0, time: 0.8 }, sound: 'water',
        camera: [{ at: 'player', follow: true, zoom: 0.17, yaw: -28, pitch: 5, lift: 1.7, fov: 52 }, { at: 'player', follow: true, zoom: 0.24, yaw: -12, pitch: 8, lift: 2.4, fov: 52, time: 2.6, ease: 'linear' }], wait: 1 },
      { line: { name: '船夫', text: '「海崖港城。證件給我，它只能用一次。」', time: 2.6, over: true }, wait: 1.5 },
      // 靠岸：貼著碼頭地面，跳下船
      { act: { ship: { at: [168, 287] }, player: { at: [174.4, 283.2], face: 180, leap: { height: 0.7, time: 0.4 } } }, move: { player: { to: [172.6, 279.6], speed: 3.2 } },
        camera: [{ at: [174.2, 282], zoom: 0.15, yaw: 160, pitch: 2, lift: 0.7, fov: 50, roll: 4 }, { at: [173.6, 281.4], zoom: 0.14, yaw: 150, pitch: 3, lift: 0.9, fov: 50, roll: 0, time: 1.4, ease: 'out' }], wait: 1.3 },
      // 走進木工房：沿著門外的平台，從門洞中間穿過去
      { act: { player: { at: [367.2, 246.3], face: 90 } }, move: { player: { to: [372.2, 246.3], face: 90 } }, sound: 'creak',
        camera: [{ at: 'player', follow: true, zoom: 0.17, yaw: -62, pitch: 6, lift: 0.9, fov: 40, sway: 1 }, { at: 'player', follow: true, zoom: 0.12, yaw: -84, pitch: 5, lift: 1.1, fov: 40, time: 2.2, ease: 'linear', sway: 1 }], wait: 1.5 },
      // 桶子大特寫，玩家的腳停在旁邊
      { act: { player: { at: [372, 246.4] } }, move: { player: { to: [372.4, 247.1], speed: 1.4, face: 90 } }, camera: [{ at: [372.9, 248.3], zoom: 0.09, yaw: 88, pitch: 5, lift: 0.5, fov: 40, roll: -5 }, { at: [372.9, 248.3], zoom: 0.075, yaw: 92, pitch: 5, lift: 0.55, fov: 40, roll: -9, time: 0.8, ease: 'in' }], wait: 0.75 },
      { line: { name: '拄手杖的人', text: '「別靠那個桶子！」', time: 1.3, over: true }, act: { player: { at: [372.4, 247.1], face: 90 }, merrick: { gesture: 'halt' } }, move: { player: null }, shake: 0.35,
        camera: [{ at: 'merrick', zoom: 0.14, yaw: -72, pitch: 1, lift: 1.1, fov: 40 }, { at: 'merrick', zoom: 0.075, yaw: -72, pitch: 1, lift: 1.25, fov: 40, time: 0.22, ease: 'out', sway: 0.6 }], wait: 1.2 },
      // 玩家退開一步
      { move: { player: { to: [372.2, 246.2], speed: 1.8, back: true, face: 100 } }, camera: [{ at: 'player', zoom: 0.11, yaw: 74, pitch: 4, lift: 0.9, fov: 38, sway: 0.6 }, { at: 'player', zoom: 0.1, yaw: 82, pitch: 4, lift: 1, fov: 38, time: 1, sway: 0.6 }], wait: 0.9 },
      { act: { merrick: { gesture: null, face: -90 } }, line: { name: '拄手杖的人', text: '「……好，現在可以說話了。」', time: 1.8 },
        camera: [{ at: 'merrick', zoom: 0.1, yaw: -112, pitch: 2, lift: 1.1, fov: 34, sway: 0.5 }, { at: 'merrick', zoom: 0.09, yaw: -106, pitch: 2, lift: 1.15, fov: 34, time: 1.8, ease: 'linear', sway: 0.5 }] },
      // 越過玩家肩膀
      { act: { merrick: { gesture: 'welcome' } }, line: { name: '拄手杖的人', text: '「奧托的人？唉呀，他的信我都有看！只是關卡不放，我回信也寄不出去。」', time: 4, over: true }, wait: 2.2,
        camera: [{ at: [373.6, 246.3], zoom: 0.09, yaw: -58, pitch: 7, lift: 1, fov: 52 }, { at: [373.8, 246.3], zoom: 0.08, yaw: -50, pitch: 6, lift: 1.05, fov: 52, time: 2.2, ease: 'linear' }] },
      { camera: [{ at: 'merrick', zoom: 0.07, yaw: -78, pitch: -1, lift: 1.25, fov: 34, sway: 0.5 }, { at: 'merrick', zoom: 0.065, yaw: -84, pitch: -1, lift: 1.25, fov: 34, time: 1.8, ease: 'linear', sway: 0.5 }], wait: 1.8 },
      // 舉起手杖指向倉庫
      { act: { merrick: { gesture: 'point', face: 38 } }, line: { name: '拄手杖的人', text: '「鹽和藥都在倉庫，今天就能裝船。你看，有人來不就什麼都解決了！」', time: 3.8, over: true }, wait: 1.9,
        camera: [{ at: ['merrick', 0.4, 0], zoom: 0.1, yaw: -32, pitch: 2, lift: 1, fov: 46, roll: 4 }, { at: ['merrick', 0.4, 0], zoom: 0.09, yaw: -20, pitch: 2, lift: 1.05, fov: 46, roll: 0, time: 1.9, ease: 'linear' }] },
      { act: { merrick: { gesture: null, face: -90 } }, camera: [{ at: [373.7, 246.6], zoom: 0.24, yaw: 14, pitch: 58, lift: 0, fov: 40 }, { at: [373.7, 246.6], zoom: 0.21, yaw: 2, pitch: 52, lift: 0, fov: 40, time: 1.9, ease: 'linear' }], wait: 1.9 },
      // 走近自我介紹
      { act: { merrick: { gesture: null } }, move: { merrick: { to: [373.9, 246.2], speed: 1.3, face: -90 } }, line: { name: '博爾明', text: '「我叫博爾明，賣火器的。敢從柳渡村搭船過來的人，我喜歡。」', time: 3.6, over: true }, wait: 1.7,
        camera: [{ at: 'merrick', follow: true, zoom: 0.1, yaw: -60, pitch: 2, lift: 0.9, fov: 36, sway: 0.7 }, { at: 'merrick', follow: true, zoom: 0.085, yaw: -70, pitch: 1, lift: 1.1, fov: 36, time: 1.7, ease: 'linear', sway: 0.7 }] },
      { act: { merrick: { gesture: 'proud' } }, camera: [{ at: [372.9, 246.2], zoom: 0.13, yaw: 2, pitch: 3, lift: 0.95, fov: 36 }, { at: [372.9, 246.2], zoom: 0.115, yaw: -4, pitch: 3, lift: 0.95, fov: 36, time: 1.9, ease: 'linear' }], wait: 1.9 },
      // 壓低聲音，提醒別惹黑商
      { act: { merrick: { gesture: 'halt', face: -84 } }, line: { name: '博爾明', text: '「在港城做生意，記住一件事：別跟黑商作對！」', time: 3.4, over: true }, sound: 'cloth', wait: 3.2,
        camera: [{ at: 'merrick', zoom: 0.1, yaw: -44, pitch: 1, lift: 1.1, fov: 34, sway: 0.5 }, { at: 'merrick', zoom: 0.078, yaw: -54, pitch: 1, lift: 1.2, fov: 34, time: 3, ease: 'linear', sway: 0.5 }] },
      { act: { merrick: { gesture: null, face: -76 } }, line: { name: '博爾明', text: '「得罪軍隊，塞點錢就好。黑商可不收道歉。」', time: 3.4, over: true }, wait: 3.2,
        camera: [{ at: [373.2, 246.2], zoom: 0.12, yaw: 30, pitch: 4, lift: 1, fov: 42 }, { at: [373.2, 246.2], zoom: 0.105, yaw: 18, pitch: 4, lift: 1, fov: 42, time: 3.2, ease: 'linear' }] },
      { act: { merrick: { gesture: 'proud' } }, line: { name: '博爾明', text: '「我？我跟他們處得很好。我從來不問他們買去做什麼！」', time: 3.8, over: true }, wait: 3.5,
        camera: [{ at: 'merrick', zoom: 0.09, yaw: -66, pitch: 0, lift: 1.15, fov: 34, sway: 0.5 }, { at: 'merrick', zoom: 0.078, yaw: -74, pitch: 0, lift: 1.2, fov: 34, time: 3.4, ease: 'linear', sway: 0.5 }] },
      { act: { merrick: { gesture: 'welcome', face: -64 } }, line: { name: '博爾明', text: '「想賺錢就來找我。我這裡缺腿，不缺錢！」', time: 3, over: true }, wait: 2.3,
        camera: [{ at: 'merrick', zoom: 0.095, yaw: -42, pitch: 0, lift: 1.1, fov: 32, sway: 0.5 }, { at: 'merrick', zoom: 0.07, yaw: -50, pitch: 0, lift: 1.25, fov: 32, time: 2.3, ease: 'linear', sway: 0.5 }] },
      { fade: { to: 1, time: 0.7 }, wait: 0.8 },
    ],
  },
  // ---------- 藏身處：序章（由 main.js 播放，看過或跳過後記在 save.intro）----------
  {
    // 奧托帶玩家進公會地下室，把前房客的裝備給他，在登記簿寫下名字。演完玩家站在出生點
    id: 'hideout_arrival', name: '序章・公會的地下室', sim: { map: 'hideout', player: [17, 23] },
    props: { trunk: { kind: 'trunk', at: [13, 9.4], face: -90 }, ledger: { kind: 'ledger', at: [16.5, 18.6, 0.9], hide: true } },
    actors: { otto: { trader: 'otto', at: [6.4, 13.4], face: 90, gesture: 'lantern' } },
    steps: [
      { fade: { to: 1 }, wear: { armor: false, helm: false, pack: false, weapon: false }, light: { color: 0xffc890, power: 0.34 }, act: { player: { at: [4.6, 12.2], face: 0 } }, sound: 'knock', wait: 0.9 },
      { sound: ['latch', 'creak'], line: { name: '奧托', text: '「打烊了。……你在流血。進來吧。」', time: 2.7, over: true }, wait: 2.3 },
      // 貼地跟拍：提燈走下階梯
      { fade: { to: 0, time: 0.5 }, move: { otto: { to: [12.6, 14.2], speed: 1.9 }, player: { to: [4.6, 13.5], speed: 1.9 } }, wait: 0.75,
        camera: [{ at: 'otto', follow: true, zoom: 0.15, yaw: 62, pitch: 3, lift: 0.75, fov: 44, sway: 0.8 }, { at: 'otto', follow: true, zoom: 0.13, yaw: 78, pitch: 4, lift: 0.85, fov: 44, time: 2.6, ease: 'linear', sway: 0.8 }] },
      { move: { player: { to: [11, 13.9], speed: 1.9 } }, wait: 1.5 },
      // 越過玩家的肩膀：燈一盞一盞亮起
      { act: { player: { at: [11.4, 14.3], face: 85 }, otto: { at: [14.6, 14.2], face: 90 } }, move: { otto: { to: [18.4, 14.6], speed: 1.7 }, player: { to: [13, 14.6], speed: 1.1 } }, line: { name: '奧托', text: '「這間原本租給一個冒險者。」', time: 2.2, over: true },
        sound: 'lamp', light: { color: 0xffc890, power: 0.55, time: 0.25 }, camera: [{ at: 'player', follow: true, zoom: 0.16, yaw: -112, pitch: 9, lift: 1.25, fov: 52, sway: 0.7 }, { at: 'player', follow: true, zoom: 0.2, yaw: -100, pitch: 11, lift: 1.3, fov: 52, time: 2.4, ease: 'linear', sway: 0.7 }], wait: 0.7 },
      { sound: 'lamp', light: { color: 0xffd8a8, power: 0.78, time: 0.25 }, wait: 0.7 },
      { sound: 'lamp', light: { time: 0.35 }, wait: 0.8 },
      // 玩家抬頭看，奧托回頭
      { act: { player: { face: 60 } }, camera: [{ at: 'player', zoom: 0.075, yaw: 42, pitch: 2, lift: 1.1, fov: 36, sway: 0.8 }, { at: 'player', zoom: 0.066, yaw: 54, pitch: 2, lift: 1.12, fov: 36, time: 1.1, ease: 'linear', sway: 0.8 }], wait: 1 },
      { move: { otto: null }, act: { otto: { face: -80 } }, line: { name: '奧托', text: '「前幾天打起來，他沒躲過。」', time: 2.1, over: true }, camera: [{ at: 'otto', zoom: 0.1, yaw: -70, pitch: 2, lift: 1.05, fov: 34, sway: 0.6 }, { at: 'otto', zoom: 0.085, yaw: -62, pitch: 2, lift: 1.05, fov: 34, time: 2.2, ease: 'linear', sway: 0.6 }], wait: 2.1 },
      // 倉庫：裝備箱被推過來
      { act: { otto: { at: [14.1, 9.4], face: -90, gesture: 'push' }, player: { at: [10.2, 9.6], face: 90 } }, move: { trunk: { to: [11.5, 9.4], speed: 1.1 }, otto: { to: [12.6, 9.4], speed: 1.1 } }, sound: 'drag',
        camera: [{ at: 'trunk', follow: true, zoom: 0.13, yaw: -14, pitch: 5, lift: 0.45, fov: 46, roll: -3 }, { at: 'trunk', follow: true, zoom: 0.115, yaw: -4, pitch: 6, lift: 0.55, fov: 46, roll: 0, time: 1.5, ease: 'linear' }], wait: 1.35 },
      { act: { otto: { gesture: 'rest' } }, sound: 'book', shake: 0.08, line: { name: '奧托', text: '「他沒有家人來領，你拿去用吧。」', time: 2.1, over: true },
        camera: [{ at: 'trunk', zoom: 0.075, yaw: -90, pitch: 52, lift: 0.45, fov: 40 }, { at: 'trunk', zoom: 0.062, yaw: -90, pitch: 46, lift: 0.45, fov: 40, time: 1.4 }], wait: 1.3 },
      { camera: [{ at: 'player', zoom: 0.08, yaw: 34, pitch: 0, lift: 1.05, fov: 34, sway: 0.7 }, { at: 'player', zoom: 0.068, yaw: 40, pitch: 0, lift: 1.08, fov: 34, time: 1.2, ease: 'linear', sway: 0.7 }], wait: 1.1 },
      // 穿裝備：一下一剪。箱蓋會擋住鏡頭，先藏起來
      { wear: { armor: true, helm: true }, act: { trunk: { hide: true } }, sound: ['cloth', 'buckle'], shake: 0.08, camera: [{ at: 'player', zoom: 0.08, yaw: 100, pitch: 2, lift: 1, fov: 38, roll: 7 }, { at: 'player', zoom: 0.066, yaw: 94, pitch: 2, lift: 1, fov: 38, roll: 3, time: 0.7, ease: 'out' }], wait: 0.7 },
      { wear: { pack: true, weapon: true }, sound: ['cock', 'buckle'], shake: 0.1, camera: [{ at: 'player', zoom: 0.09, yaw: 128, pitch: 5, lift: 0.75, fov: 36, roll: -6 }, { at: 'player', zoom: 0.074, yaw: 122, pitch: 5, lift: 0.75, fov: 36, roll: -2, time: 0.7, ease: 'out' }], wait: 0.7 },
      // 全身：由下往上
      { act: { player: { face: 30 }, otto: { hide: true }, trunk: { hide: false } }, sound: 'slam', camera: [{ at: 'player', zoom: 0.115, yaw: 28, pitch: 1, lift: 0.5, fov: 40, roll: 0 }, { at: 'player', zoom: 0.13, yaw: 20, pitch: 3, lift: 0.9, fov: 40, time: 1.3 }], wait: 1.2 },
      // 地圖桌：登記簿。問完名字才繼續
      { wear: { weapon: false }, act: { trunk: { hide: true }, otto: { hide: false, at: [18.2, 16.6], face: -90, gesture: 'pause' }, player: { at: [15.4, 16.7], face: 90 } }, line: { name: '奧托', text: '「住下來就要登記。名字？」', time: 2.4, over: true },
        camera: [{ at: 'otto', zoom: 0.09, yaw: -56, pitch: 7, lift: 0.95, fov: 36, sway: 0.5 }, { at: 'otto', zoom: 0.08, yaw: -46, pitch: 9, lift: 0.95, fov: 36, time: 1.6, ease: 'linear', sway: 0.5 }], wait: 1.7 },
      { ask: true, wait: 0.15 },
      // 簿子特寫：整頁劃掉的名字，最後一行是玩家
      { act: { ledger: { hide: false }, otto: { gesture: 'write' } }, sound: 'quill', camera: [{ at: [16.7, 18.5, 0.9], zoom: 0.03, yaw: 0, pitch: 80, lift: 0, fov: 34 }, { at: [16.76, 18.78, 0.9], zoom: 0.026, yaw: 0, pitch: 76, lift: 0, fov: 34, time: 1.4 }], wait: 1.9 },
      { act: { ledger: { hide: true }, otto: { gesture: 'pause' } }, line: { name: '奧托', text: '「……{名字}。好，記下了。」', time: 2, over: true }, camera: [{ at: 'otto', zoom: 0.075, yaw: -78, pitch: 4, lift: 1.05, fov: 30, sway: 0.5 }, { at: 'otto', zoom: 0.066, yaw: -78, pitch: 4, lift: 1.05, fov: 30, time: 1.8, ease: 'linear', sway: 0.5 }], wait: 1.7 },
      { act: { otto: { gesture: 'shut' } }, sound: 'book', shake: 0.1, line: { name: '奧托', text: '「房錢先欠著，要走之前還清。」', time: 2.6, over: true }, wait: 1 },
      // 奧托上樓，地下室只剩一個人
      { wear: { weapon: true }, act: { otto: { at: [11.6, 14], gesture: 'lantern' }, player: { at: [17, 23], face: -50 } }, move: { otto: { to: [4.6, 13.5], speed: 1.8 } },
        camera: [{ at: [15.4, 21.6], zoom: 0.24, yaw: 34, pitch: 32, lift: 1, fov: 50 }, { at: [16.4, 22.2], zoom: 0.42, yaw: 24, pitch: 38, lift: 0.8, fov: 46, time: 2.6 }], wait: 2.4 },
      { act: { otto: { hide: true } }, sound: ['creak', 'latch'], camera: { zoom: 0.8, yaw: 0, pitch: 46, time: 1.5 }, wait: 1.5 },
    ],
  },
  {
    // 第一次出發：奧托在門邊遞委託單。結束時是一片白，接著載入戰局
    id: 'hideout_departure', name: '序章・第一次出門', solid: true, sim: { map: 'hideout', player: [9, 14] },
    props: { frame: { kind: 'doorframe', at: [4.5, 9.52] }, door: { kind: 'door', at: [3.74, 9.62] }, day: { kind: 'daylight', at: [4.5, 9.52], hide: true } },
    actors: { otto: { trader: 'otto', at: [5, 11.3], face: -30, gesture: 'read' } },
    steps: [
      // 走上階梯
      { wear: { weapon: false }, act: { player: { at: [9.4, 13.6], face: -90 } }, move: { player: { to: [4.6, 13.5], speed: 2 } },
        camera: [{ at: 'player', follow: true, zoom: 0.15, yaw: 34, pitch: 3, lift: 0.7, fov: 46, sway: 0.8 }, { at: 'player', follow: true, zoom: 0.14, yaw: 14, pitch: 2, lift: 1, fov: 46, time: 2.2, ease: 'linear', sway: 0.8 }], wait: 1.7 },
      // 奧托沒有抬頭
      { act: { player: { hide: true } }, line: { name: '奧托', text: '「要出門，新來的？順路幫我帶點東西。」', time: 2.2, over: true }, camera: [{ at: 'otto', zoom: 0.1, yaw: -14, pitch: 4, lift: 1, fov: 36, sway: 0.6 }, { at: 'otto', zoom: 0.082, yaw: -20, pitch: 4, lift: 1.02, fov: 36, time: 2, ease: 'linear', sway: 0.6 }], wait: 1.9 },
      // 遞出委託單
      { act: { player: { hide: false, at: [3.98, 11.5], face: 82 }, otto: { at: [5.02, 11.5], face: -84, gesture: 'give' } }, move: { player: null }, sound: 'cloth',
        camera: [{ at: [4.55, 11.5], zoom: 0.082, yaw: 6, pitch: 12, lift: 0.85, fov: 40, roll: 4 }, { at: [4.55, 11.5], zoom: 0.07, yaw: 2, pitch: 14, lift: 0.85, fov: 40, roll: 0, time: 0.9, ease: 'out' }], line: { name: '奧托', text: '「鐵釘和皮革，補門板用的。柳渡村撿得到。」', time: 2.6, over: true }, wait: 1.1 },
      { camera: [{ at: 'player', zoom: 0.08, yaw: 26, pitch: 2, lift: 1.08, fov: 34, sway: 0.7 }, { at: 'player', zoom: 0.07, yaw: 32, pitch: 2, lift: 1.08, fov: 34, time: 1.5, ease: 'linear', sway: 0.7 }], wait: 0.9 },
      { act: { otto: { gesture: 'rest' } }, sound: 'cloth', wait: 0.6 },
      // 收好委託單，奧托才交代路上的人
      { act: { player: { at: [3.9, 11.9], face: 74 }, otto: { at: [5.1, 11.6], face: -76 } }, line: { name: '奧托', text: '「路上會搶人的是劫掠民。他們不會先跟你講話。」', time: 3.4, over: true },
        camera: [{ at: 'otto', zoom: 0.095, yaw: -44, pitch: 3, lift: 1.05, fov: 34, sway: 0.5 }, { at: 'otto', zoom: 0.082, yaw: -52, pitch: 3, lift: 1.05, fov: 34, time: 3.2, ease: 'linear', sway: 0.5 }], wait: 3.2 },
      { line: { name: '奧托', text: '「翻垃圾的是拾荒者，膽子小，別把他們逼急了。」', time: 3.4, over: true },
        camera: [{ at: 'player', zoom: 0.085, yaw: 44, pitch: 2, lift: 1.08, fov: 34, sway: 0.7 }, { at: 'player', zoom: 0.075, yaw: 50, pitch: 2, lift: 1.08, fov: 34, time: 3, ease: 'linear', sway: 0.7 }], wait: 3.2 },
      { line: { name: '奧托', text: '「傭兵和你一樣，收錢辦事。別以為同行就會放過你。」', time: 3.6, over: true },
        camera: [{ at: [4.5, 11.75], zoom: 0.125, yaw: -4, pitch: 9, lift: 0.95, fov: 40 }, { at: [4.5, 11.75], zoom: 0.11, yaw: 4, pitch: 8, lift: 0.95, fov: 40, time: 3.4, ease: 'linear' }], wait: 3.3 },
      // 推開門，光照進來
      { act: { player: { at: [4.35, 11.2], face: 180 }, otto: { at: [5.05, 12.4], face: -150 }, day: { hide: false }, door: { face: -91, time: 1.3 } }, sound: ['latch', 'creak'], light: { color: 0xffe9c0, power: 1.55, time: 1.3 }, line: { name: '奧托', text: '「封了三個月，昨晚連城牆都倒了。現在有錢也出不去。」', time: 3.8, over: true },
        camera: [{ at: [4.5, 10.8], zoom: 0.17, yaw: -9, pitch: 7, lift: 1, fov: 48 }, { at: [4.5, 10.8], zoom: 0.145, yaw: -7, pitch: 5, lift: 1.05, fov: 48, time: 3.6, ease: 'linear' }], wait: 2.2 },
      { move: { player: { to: [4.5, 9.9], speed: 0.9 } }, wait: 1.5 },
      // 奧托看著他的背影
      { act: { player: { hide: true }, otto: { face: -165 } }, line: { name: '奧托', text: '「你還欠我房錢，別死在外面。」', time: 2.4, over: true }, camera: [{ at: 'otto', zoom: 0.085, yaw: -150, pitch: 3, lift: 1.05, fov: 32, sway: 0.5 }, { at: 'otto', zoom: 0.075, yaw: -156, pitch: 3, lift: 1.05, fov: 32, time: 2, ease: 'linear', sway: 0.5 }], wait: 1.8 },
      { fade: { to: 1, color: '#fff6e0', time: 0.8 }, wait: 1 },
    ],
  },
  // ---------- 商人登門拜訪（data/visits.js）：進門 → 回憶畫面 → 道別，由 main.js 接續播放 ----------
  {
    // 撤離回來，瑪戈已經在地下室等著
    id: 'margot_visit', name: '瑪戈來訪（一）・地下室', sim: { map: 'hideout', player: [17, 23] },
    actors: { margot: { trader: 'margot', at: [17.2, 16.7], face: 0 } },
    steps: [
      { fade: { to: 1 }, wear: { weapon: false }, light: { color: 0xffc890, power: 0.5 }, act: { player: { at: [4.6, 12.4], face: 0 } }, sound: ['latch', 'creak'], wait: 0.9 },
      // 貼地跟拍走下階梯
      { fade: { to: 0, time: 0.5 }, act: { player: { at: [5.6, 13.6], face: 90 } }, move: { player: { to: [13.2, 14.6], speed: 2.2 } },
        camera: [{ at: 'player', follow: true, zoom: 0.14, yaw: 60, pitch: 3, lift: 0.7, fov: 46, sway: 0.8 }, { at: 'player', follow: true, zoom: 0.13, yaw: 84, pitch: 4, lift: 0.95, fov: 46, time: 2.6, ease: 'linear', sway: 0.8 }], wait: 2.2 },
      // 越過玩家的肩膀：桌後站著一個人
      { move: { player: null }, act: { player: { at: [13.2, 15], face: 70 } }, shake: 0.12, sound: 'lamp', light: { color: 0xffd8a8, power: 0.85, time: 0.3 },
        camera: [{ at: [14.6, 16.3], zoom: 0.18, yaw: -96, pitch: 7, lift: 1.1, fov: 44 }, { at: [15.2, 16.3], zoom: 0.155, yaw: -92, pitch: 6, lift: 1.1, fov: 42, time: 1.6, ease: 'linear' }], wait: 1.3 },
      { act: { margot: { face: -50 } }, line: { name: '瑪戈', text: '「奧托讓我下來的。你的門鎖該換了。」', time: 3, over: true },
        camera: [{ at: 'margot', zoom: 0.1, yaw: -38, pitch: 2, lift: 1.1, fov: 34, sway: 0.5 }, { at: 'margot', zoom: 0.085, yaw: -46, pitch: 2, lift: 1.15, fov: 34, time: 2.8, ease: 'linear', sway: 0.5 }], wait: 2.5 },
      { camera: [{ at: 'player', zoom: 0.08, yaw: 60, pitch: 1, lift: 1.08, fov: 34, sway: 0.7 }, { at: 'player', zoom: 0.07, yaw: 68, pitch: 1, lift: 1.08, fov: 34, time: 1.2, ease: 'linear', sway: 0.7 }], wait: 1 },
      // 她低頭看桌上的地圖
      { act: { margot: { face: 0 }, player: { hide: true } }, line: { name: '瑪戈', text: '「替人跑腿，總該知道自己夾在誰中間。」', time: 3.2, over: true },
        camera: [{ at: 'margot', zoom: 0.15, yaw: 14, pitch: 14, lift: 0.95, fov: 42 }, { at: 'margot', zoom: 0.105, yaw: 4, pitch: 9, lift: 1.1, fov: 38, time: 3, ease: 'linear' }], wait: 2.6 },
      { fade: { to: 1, time: 0.6 }, wait: 0.7 },
    ],
  },
  {
    // 帝國的槍列 → 格森斯的弓手 → 荒地上的衝突 → 兩面旗倒在一起 → 獵巫者押人走過街上
    id: 'margot_war', name: '瑪戈來訪（二）・兩國', empty: true, noBodies: true, sim: { map: 'siege', player: [180, 57], clock: 10 },
    props: { flagE: { kind: 'flag', faction: 'regular', at: [190.6, 54.2], face: -90 }, flagT: { kind: 'flag', faction: 'tribe', at: [51, 33], face: -90 } },
    actors: {
      e0: { faction: 'regular', armor: ['army_infantry', 'helm_iron'], weapon: 'musket', at: [188.8, 55.00], face: -90 },
      e1: { faction: 'regular', armor: ['army_infantry', 'helm_iron'], weapon: 'musket', at: [189.5, 56.12], face: -90 },
      e2: { faction: 'regular', armor: ['army_infantry', 'helm_iron'], weapon: 'musket', at: [188.8, 57.24], face: -90 },
      e3: { faction: 'regular', armor: ['army_infantry', 'army_helm'], weapon: 'musket', at: [189.5, 58.36], face: -90 },
      e4: { faction: 'regular', armor: ['army_infantry', 'helm_iron'], weapon: 'musket', at: [188.8, 59.48], face: -90 },
      e5: { faction: 'regular', armor: ['army_infantry', 'helm_iron'], weapon: 'musket', at: [189.5, 60.60], face: -90 },
      t0: { faction: 'tribe', armor: ['tribe_hide', 'tribe_hat'], weapon: 'birchbow', at: [50, 34.5], face: -90 },
      t1: { faction: 'tribe', armor: ['tribe_bone', 'tribe_horn'], weapon: 'longbow', at: [49.3, 36], face: -90 },
      t2: { faction: 'tribe', armor: ['tribe_hide', 'tribe_hat'], weapon: 'longbow', at: [50.2, 37.6], face: -90 },
      t3: { faction: 'tribe', armor: ['tribe_warden', 'tribe_antler'], weapon: 'longbow', at: [49, 39.2], face: -90 },
      t4: { faction: 'tribe', armor: ['tribe_bone', 'tribe_horn'], weapon: 'birchbow', at: [50.3, 40.8], face: -90 },
      t5: { faction: 'tribe', armor: ['tribe_hide', 'tribe_hat'], weapon: 'birchbow', at: [49.5, 42.4], face: -90 },
      // 街上：兩名獵巫者、被帶走的人、路邊的住戶
      w0: { faction: 'witch', armor: ['witch_cuirass', 'witch_tricorn'], weapon: 'musket', at: [247.2, 82], face: 180, hide: true },
      w1: { faction: 'witch', armor: ['witch_coat', 'witch_tricorn'], weapon: 'longsword', at: [249.2, 82.6], face: 180, hide: true },
      taken: { look: { faction: 'wanderer', tunic: 0x8b8171, accent: 0x5d5548, skin: 0, hairStyle: 'tousled', hair: 1 }, at: [248.2, 80.4], face: 180, hide: true },
      local: { look: { faction: 'wanderer', tunic: 0x5f6f62, accent: 0x8a6a3a, skin: 1, hairStyle: 'shoulder', hair: 2 }, at: [244.6, 73], face: 70, hide: true },
    },
    steps: [
      { fade: { to: 1 }, act: { player: { hide: true } }, wait: 0.2 },
      // 沿著槍列滑過去
      { fade: { to: 0, time: 0.6 }, sound: 'march', line: { name: '瑪戈', text: '「西邊是曼斯頓帝國。帝王要土地，貴族要錢，士兵只想回家。」', time: 5.6, over: true },
        camera: [{ at: [188.6, 55.8], zoom: 0.13, yaw: -62, pitch: 3, lift: 1.05, fov: 40 }, { at: [188.6, 59.6], zoom: 0.13, yaw: -72, pitch: 3, lift: 1.05, fov: 40, time: 3, ease: 'linear' }], wait: 2.8 },
      { act: { e0: { aim: true }, e1: { aim: true }, e2: { aim: true }, e3: { aim: true }, e4: { aim: true }, e5: { aim: true } }, sound: 'cock',
        camera: [{ at: [188.8, 58], zoom: 0.24, yaw: -124, pitch: 5, lift: 1.3, fov: 46, roll: 3 }, { at: [188.8, 58], zoom: 0.21, yaw: -112, pitch: 4, lift: 1.3, fov: 46, roll: 0, time: 2.8, ease: 'linear' }], wait: 2.9 },
      // 林邊的弓手
      { line: { name: '瑪戈', text: '「東邊是格森斯。十幾個部落，誰也不服誰，只有對付帝國時站在一起。」', time: 6, over: true },
        camera: [{ at: [49.4, 42], zoom: 0.14, yaw: -52, pitch: 4, lift: 1, fov: 42 }, { at: [49.4, 37.4], zoom: 0.13, yaw: -66, pitch: 3, lift: 1.05, fov: 42, time: 3.2, ease: 'linear' }], wait: 3.1 },
      { act: { t0: { aim: true }, t1: { aim: true }, t2: { aim: true }, t3: { aim: true }, t4: { aim: true }, t5: { aim: true } },
        camera: [{ at: 't3', zoom: 0.1, yaw: -36, pitch: 0, lift: 1.15, fov: 36, roll: -4 }, { at: 't3', zoom: 0.085, yaw: -44, pitch: 0, lift: 1.15, fov: 36, roll: 0, time: 2.8, ease: 'linear' }], wait: 2.9 },
      // 荒地：槍聲先響，箭再落下來
      { act: {
          e0: { at: [97, 53.6], face: 90, aim: true }, e1: { at: [96.2, 54.9], face: 90, aim: true }, e2: { at: [97, 56.2], face: 90, aim: true }, e3: { at: [96.4, 57.5], face: 90, aim: true }, e4: { at: [99, 55.4], face: 90, weapon: 'greatsword', aim: false }, e5: { at: [99, 57.2], face: 90, weapon: 'spear', aim: false },
          t0: { at: [114, 53.4], face: -90, aim: true }, t1: { at: [114.8, 54.8], face: -90, aim: true }, t2: { at: [114, 56.3], face: -90, aim: true }, t3: { at: [114.6, 57.7], face: -90, aim: true }, t4: { at: [112, 55.2], face: -90, weapon: 'leafspear', aim: false }, t5: { at: [112, 57], face: -90, weapon: 'hatchet', aim: false },
          flagE: { at: [95, 55.6], face: 90 }, flagT: { at: [116.4, 55.6], face: -90 } },
        line: { name: '瑪戈', text: '「沒有人宣戰。他們管這叫『邊境衝突』，死的人不用算進帳裡。」', time: 5.8, over: true },
        camera: [{ at: [105.5, 55.6], zoom: 0.62, yaw: 0, pitch: 11, lift: 1, fov: 46 }, { at: [105.5, 55.6], zoom: 0.54, yaw: 0, pitch: 9, lift: 1, fov: 46, time: 2.6, ease: 'linear' }],
        cues: [
          [0.7, { shot: [{ from: 'e0', to: [113, 54, 1] }, { from: 'e2', to: [113, 56, 1] }] }], [0.85, { shot: [{ from: 'e1', to: [116, 55, 1.4] }] }], [1, { shot: [{ from: 'e3', to: [114.6, 57.7, 1] }], act: { t3: { fall: { kind: 'back', seed: 11 } } }, shake: 0.2 }],
          [1.25, { sound: 'xbow', shot: [{ from: 't0', to: [97, 53.6, 1], bolt: true }, { from: 't2', to: [96, 57, 1], bolt: true }], act: { e0: { fall: { kind: 'back', seed: 5 } } } }],
          [1.5, { sound: 'xbow', shot: [{ from: 't1', to: [95, 55, 1], bolt: true }] }], [2.3, {}],
        ] },
      // 衝上去，在中間撞在一起
      { move: { e4: { to: [104.8, 55.4], run: true }, e5: { to: [104.9, 57.2], run: true }, t4: { to: [106.2, 55.4], run: true }, t5: { to: [106.2, 57.2], run: true } }, sound: 'boots',
        camera: [{ at: 'e4', follow: true, zoom: 0.16, yaw: 20, pitch: 3, lift: 0.9, fov: 46, roll: -4, sway: 2 }, { at: 'e4', follow: true, zoom: 0.15, yaw: -8, pitch: 3, lift: 0.9, fov: 46, roll: 0, time: 1.1, ease: 'linear', sway: 2 }], wait: 1 },
      { act: { e4: { swing: { index: 0 } }, t5: { swing: { index: 0 } } }, camera: [{ at: [105.5, 56.2], zoom: 0.2, yaw: 24, pitch: 5, lift: 0.9, fov: 42, roll: 4, sway: 1.6 }, { at: [105.5, 56.2], zoom: 0.17, yaw: 10, pitch: 5, lift: 0.9, fov: 42, roll: 0, time: 2.2, ease: 'linear', sway: 1.6 }],
        cues: [[0.35, { clash: [[105.5, 55.4, 1.1]], shake: 0.3 }], [0.5, { clash: [[105.6, 57.2, 0.9]], act: { t4: { swing: { index: 0 } } } }], [0.95, { sound: 'cut', act: { e4: { fall: { kind: 'back', seed: 21 } } } }], [1.15, { sound: 'cut', act: { t5: { fall: { kind: 'front', seed: 9 } } } }], [1.9, {}]] },
      // 煙散去：兩面旗倒在一起
      { fade: { to: 1, time: 0.25 }, wait: 0.3 },
      { act: {
          flagE: { at: [104, 58.6], face: 84 }, flagT: { at: [107, 58], face: -96 },
          e0: { hide: true }, e1: { hide: true }, e2: { hide: true }, e3: { hide: true }, e5: { hide: true }, t0: { hide: true }, t1: { hide: true }, t2: { hide: true }, t3: { hide: true }, t4: { hide: true } },
        fade: { to: 0, time: 0.5 }, light: { color: 0xffc9a0, power: 0.8 }, smoke: [[102.6, 55.4], [108.4, 55.8]],
        camera: [{ at: [105.5, 57.6], zoom: 0.26, yaw: 14, pitch: 16, lift: 1.2, fov: 42 }, { at: [105.5, 58], zoom: 0.18, yaw: 4, pitch: 46, lift: 0.3, fov: 42, time: 4.4 }], wait: 0.9 },
      { act: { flagE: { fall: { tilt: 86, time: 1.1 } }, flagT: { fall: { tilt: 84, time: 1.2, delay: 0.5 } } }, line: { name: '瑪戈', text: '「四百年前，這兩邊還是盟友。」', time: 3.2, over: true },
        cues: [[1.1, { sound: ['cloth', 'book'] }], [1.7, { sound: ['cloth', 'book'] }], [3.1, {}]] },
      { fade: { to: 1, time: 0.3 }, wait: 0.4 },
      // 街上：獵巫者帶走一個人，路邊的住戶把臉轉開
      { act: { e4: { hide: true }, t5: { hide: true }, flagE: { hide: true }, flagT: { hide: true }, w0: { hide: false }, w1: { hide: false }, taken: { hide: false }, local: { hide: false } }, light: { time: 0 },
        move: { taken: { to: [248.2, 66], speed: 1.35 }, w0: { to: [247.2, 67.6], speed: 1.35 }, w1: { to: [249.2, 68.2], speed: 1.35 } }, fade: { to: 0, time: 0.4 },
        line: { name: '瑪戈', text: '「至於我們獵巫公會，只管抓魔術師。在帝國，會魔術就是死罪。」', time: 6, over: true },
        camera: [{ at: 'taken', follow: true, zoom: 0.15, yaw: 160, pitch: 4, lift: 1, fov: 38, sway: 0.6 }, { at: 'taken', follow: true, zoom: 0.125, yaw: 170, pitch: 3, lift: 1.05, fov: 38, time: 3, ease: 'linear', sway: 0.6 }], wait: 3 },
      { camera: [{ at: 'local', zoom: 0.11, yaw: 42, pitch: 2, lift: 1.05, fov: 36 }, { at: 'local', zoom: 0.1, yaw: 36, pitch: 2, lift: 1.05, fov: 36, time: 2.8, ease: 'linear' }], cues: [[1, { act: { local: { face: -60 } } }], [1.5, {}]] },
      { camera: [{ at: [248.2, 72], zoom: 0.42, yaw: 0, pitch: 16, lift: 0.8, fov: 42 }, { at: [248.2, 70], zoom: 0.5, yaw: 0, pitch: 20, lift: 0.8, fov: 42, time: 2.2, ease: 'linear' }], wait: 1.5 },
      { fade: { to: 1, time: 0.6 }, wait: 0.7 },
    ],
  },
  {
    id: 'margot_leave', name: '瑪戈來訪（三）・委託', sim: { map: 'hideout', player: [17, 23] },
    actors: { margot: { trader: 'margot', at: [17.2, 16.7], face: 0 } },
    steps: [
      { fade: { to: 1 }, wear: { weapon: false }, act: { player: { at: [13.2, 15], face: 70 }, margot: { face: -50 } }, wait: 0.2 },
      { fade: { to: 0, time: 0.5 }, line: { name: '瑪戈', text: '「我要找回一樣東西。你不多問，所以我來找你。」', time: 4, over: true },
        camera: [{ at: 'margot', zoom: 0.095, yaw: -64, pitch: 2, lift: 1.12, fov: 34, sway: 0.5 }, { at: 'margot', zoom: 0.08, yaw: -54, pitch: 2, lift: 1.15, fov: 34, time: 2.4, ease: 'linear', sway: 0.5 }], wait: 2.3 },
      { camera: [{ at: 'player', zoom: 0.08, yaw: 56, pitch: 1, lift: 1.08, fov: 34, sway: 0.7 }, { at: 'player', zoom: 0.07, yaw: 62, pitch: 1, lift: 1.08, fov: 34, time: 1.7, ease: 'linear', sway: 0.7 }], wait: 1.6 },
      // 走過玩家身邊，往階梯去
      { act: { margot: { at: [15.6, 14.4] } }, move: { margot: { to: [6, 13.6], speed: 1.9 } }, line: { name: '瑪戈', text: '「信的事先跟奧托說一聲，再上來找我。」', time: 3.2, over: true },
        camera: [{ at: [12.8, 14.9], zoom: 0.195, yaw: 115, pitch: 5, lift: 1, fov: 46 }, { at: [12.2, 14.8], zoom: 0.19, yaw: 112, pitch: 6, lift: 1, fov: 46, time: 3, ease: 'linear' }],
        cues: [[1.1, { act: { player: { face: -70 } } }], [3.2, {}]] },
      { act: { margot: { hide: true }, player: { at: [17, 23], face: -50 } }, sound: ['creak', 'latch'], camera: [{ at: [15.4, 21.6], zoom: 0.42, yaw: 20, pitch: 38, lift: 0.8, fov: 46 }, { zoom: 0.8, yaw: 0, pitch: 46, time: 1.5 }], wait: 1.5 },
    ],
  },
  {
    // 燈自己滅了，再亮起來時角落站著一個人
    id: 'sai_visit', name: '賽伊來訪（一）・熄燈', sim: { map: 'hideout', player: [17, 23] },
    actors: { sai: { trader: 'sai', at: [21.6, 20.4], face: -76, hide: true } },
    steps: [
      { fade: { to: 1 }, wear: { weapon: false }, act: { player: { at: [13.4, 21.6], face: 30 } }, wait: 0.3 },
      { fade: { to: 0, time: 0.6 }, move: { player: { to: [16.4, 21.4], speed: 1.5, face: 180 } },
        camera: [{ at: 'player', follow: true, zoom: 0.2, yaw: 18, pitch: 9, lift: 0.9, fov: 42 }, { at: 'player', follow: true, zoom: 0.17, yaw: 30, pitch: 7, lift: 0.95, fov: 42, time: 2.4, ease: 'linear' }], wait: 2.2 },
      { sound: 'flick', light: { color: 0x6a86c8, power: 0.1, time: 0.12 }, wait: 1.1 },
      { sound: 'cloth', act: { player: { face: 84 } }, wait: 0.5 },
      { act: { sai: { hide: false } }, sound: 'lamp', shake: 0.15, light: { time: 0.18 },
        camera: [{ at: 'player', zoom: 0.16, yaw: -104, pitch: 7, lift: 1.15, fov: 48 }, { at: ['player', 1.5, 0], zoom: 0.14, yaw: -100, pitch: 6, lift: 1.15, fov: 44, time: 1.2, ease: 'out' }], wait: 1 },
      { line: { name: '賽伊', text: '「別喊。你見過我，只是說好當作沒見過。」', time: 3.6, over: true },
        camera: [{ at: 'sai', zoom: 0.1, yaw: -58, pitch: 1, lift: 1, fov: 34, sway: 0.5 }, { at: 'sai', zoom: 0.082, yaw: -66, pitch: 1, lift: 1.03, fov: 34, time: 3.4, ease: 'linear', sway: 0.5 }], wait: 3.2 },
      { line: { name: '賽伊', text: '「你替我們送過東西。有些事，先知道比較好。」', time: 3.4, over: true },
        camera: [{ at: 'player', zoom: 0.085, yaw: 62, pitch: 1, lift: 1.08, fov: 34, sway: 0.7 }, { at: 'player', zoom: 0.075, yaw: 68, pitch: 1, lift: 1.08, fov: 34, time: 1.5, ease: 'linear', sway: 0.7 }], wait: 1.4 },
      { move: { sai: { to: [19.8, 20.8], speed: 1.1, face: -80 } }, camera: [{ at: 'sai', follow: true, zoom: 0.14, yaw: -40, pitch: 3, lift: 0.9, fov: 38 }, { at: 'sai', follow: true, zoom: 0.11, yaw: -52, pitch: 3, lift: 1, fov: 38, time: 2, ease: 'linear' }], wait: 1.8 },
      { fade: { to: 1, time: 0.6 }, wait: 0.7 },
    ],
  },
  {
    // 夜裡的碼頭交貨 → 屋裡有人用魔術點燈 → 獵巫者破門 → 巷子裡的符文銀片
    id: 'sai_night', name: '賽伊來訪（二）・黑商與魔術師', empty: true, noBodies: true, sim: { map: 'harbor', player: [168, 274], clock: 23 },
    props: {
      ship: { kind: 'ship', at: [166, 287, -0.35], face: 90 }, dock: { kind: 'lantern', at: [167.1, 279.6, 0.16] }, goods: { kind: 'loosecrates', at: [169.4, 280.6], face: 20 },
      lamp: { kind: 'lantern', at: [480.2, 168.4, 1.02], hide: true },
    },
    actors: {
      m0: { faction: 'merchant', armor: ['armor_scale', 'merchant_hat'], at: [168.6, 279.2], face: 90 }, m1: { faction: 'merchant', armor: ['merchant_padded', 'merchant_scale'], at: [171, 279.2], face: -90 },
      m2: { faction: 'merchant', armor: ['merchant_padded', 'merchant_hat'], at: [163, 279.8], face: 90 }, m3: { faction: 'merchant', armor: ['armor_vest', 'merchant_visor'], weapon: 'repeater', at: [165.6, 277.6], face: 200 },
      mage: { look: { faction: 'wanderer', tunic: 0x6b5f7a, accent: 0xa08a5a, skin: 1, hairStyle: 'shoulder', hair: 2 }, at: [480.2, 170.2], face: 180 },
      w0: { faction: 'witch', armor: ['witch_cuirass', 'witch_tricorn'], weapon: 'musket', at: [480.4, 181.4], face: 180 }, w1: { faction: 'witch', armor: ['witch_coat', 'witch_helm'], weapon: 'longsword', at: [481.6, 182.4], face: 180 },
      sai: { trader: 'sai', at: [472.4, 178.6], face: 20 },
    },
    steps: [
      { fade: { to: 1 }, act: { player: { hide: true }, lamp: { lamp: false } }, wait: 0.2 },
      { fade: { to: 0, time: 0.7 }, sound: 'water', move: { m2: { to: [167.2, 278.4], speed: 1.3, face: 60 } }, line: { name: '賽伊', text: '「黑商不是幫派。只是一群不問來源的人，剛好都記得誰欠錢。」', time: 6, over: true },
        camera: [{ at: [169.4, 279.4], zoom: 0.32, yaw: 160, pitch: 9, lift: 1, fov: 44 }, { at: [169.4, 279.4], zoom: 0.25, yaw: 172, pitch: 6, lift: 1, fov: 44, time: 3.2, ease: 'linear' }], wait: 3 },
      // 點頭成交，沒有人說話
      { move: { m0: { to: [169.3, 279.2], speed: 1, face: 90 }, m1: { to: [170.4, 279.2], speed: 1, face: -90 } }, sound: 'cloth',
        camera: [{ at: [169.9, 279.2], zoom: 0.1, yaw: 150, pitch: 3, lift: 0.95, fov: 38 }, { at: [169.9, 279.2], zoom: 0.09, yaw: 158, pitch: 3, lift: 0.98, fov: 38, time: 2.8, ease: 'linear' }], wait: 2.9 },
      { fade: { to: 1, time: 0.3 }, wait: 0.35 },
      // 屋裡：伸手，燈自己亮起來
      { act: { lamp: { hide: false } }, fade: { to: 0, time: 0.5 }, line: { name: '賽伊', text: '「有些人天生會魔術。大多數只拿來點燈、取水。」', time: 4.8, over: true },
        camera: [{ at: [480.2, 169.2], zoom: 0.15, yaw: 128, pitch: 8, lift: 1, fov: 40 }, { at: [480.2, 169.2], zoom: 0.12, yaw: 140, pitch: 6, lift: 1, fov: 40, time: 4.4, ease: 'linear' }],
        cues: [[1, { act: { mage: { signal: true } } }], [1.7, { act: { lamp: { lamp: true } }, sound: 'lamp', light: { color: 0xffd6a0, power: 1.35, time: 0.4 } }], [2.6, { act: { mage: { signal: false } } }], [4, {}]] },
      // 街上的人看見窗裡的光
      { act: { mage: { face: 0 } }, move: { w0: { to: [480.4, 176], speed: 2.6 }, w1: { to: [481.5, 176.8], speed: 2.6 } }, sound: 'march', light: { time: 0 }, line: { name: '賽伊', text: '「被看見一次，就沒有下一次。」', time: 3.6, over: true },
        camera: [{ at: [480.8, 177.4], zoom: 0.26, yaw: 14, pitch: 7, lift: 1, fov: 44 }, { at: [480.8, 176], zoom: 0.21, yaw: 4, pitch: 5, lift: 1, fov: 44, time: 2, ease: 'linear' }], wait: 1.9 },
      // 破門，他往後退，被桌子擋住
      { act: { w0: { at: [480.5, 174.8], face: 180 }, w1: { at: [481.3, 175.8], face: 180 }, mage: { at: [480, 171.2], face: 8 } }, move: { w0: { to: [480.5, 173.2], run: true }, w1: { to: [481.5, 173.6], run: true }, mage: { to: [479.9, 169.25], speed: 2.4, face: 8, back: true } }, sound: ['slam', 'creak'], shake: 0.5, light: { color: 0xffd6a0, power: 1.2 },
        camera: [{ at: 'mage', follow: true, zoom: 0.11, yaw: 20, pitch: 2, lift: 1, fov: 42, roll: 4, sway: 1.6 }, { at: 'mage', follow: true, zoom: 0.095, yaw: 14, pitch: 2, lift: 1.02, fov: 42, roll: 0, time: 0.9, ease: 'out', sway: 1.6 }], wait: 0.9 },
      { act: { w0: { aim: true } }, camera: [{ at: 'w0', zoom: 0.1, yaw: 166, pitch: -2, lift: 1.05, fov: 40, roll: -4 }, { at: 'w0', zoom: 0.09, yaw: 172, pitch: -2, lift: 1.08, fov: 40, roll: 0, time: 0.7, ease: 'out' }], wait: 0.55 },
      { act: { lamp: { lamp: false } }, sound: 'flick', light: { color: 0x6a86c8, power: 0.05, time: 0.08 }, wait: 0.5 },
      { fade: { to: 1, time: 0.2 }, sound: 'heart', wait: 1.2 },
      // 巷子裡：賽伊掌上的銀片發著光
      { light: { time: 0 }, fade: { to: 0, time: 0.6 }, line: { name: '賽伊', text: '「符文不挑人，誰都能用。所以有人怕，也有人買。」', time: 5, over: true },
        camera: [{ at: ['sai', 0.25, 0.3], zoom: 0.05, yaw: 24, pitch: 8, lift: 0.82, fov: 32 }, { at: 'sai', zoom: 0.1, yaw: 30, pitch: 3, lift: 1, fov: 34, time: 4.6 }], wait: 4.6 },
      { fade: { to: 1, time: 0.6 }, wait: 0.7 },
    ],
  },
  {
    // 放下一枚銀片，燈一暗人就不見了
    id: 'sai_leave', name: '賽伊來訪（三）・見面禮', sim: { map: 'hideout', player: [17, 23] },
    props: { chip: { kind: 'chip', at: [16.5, 18.6, 0.9], face: 20, hide: true } },
    actors: { sai: { trader: 'sai', at: [16.9, 16.7], face: 0 } },
    steps: [
      { fade: { to: 1 }, wear: { weapon: false }, act: { player: { at: [16.4, 21.4], face: 180 } }, wait: 0.2 },
      { act: { chip: { hide: false } }, sound: 'latch', fade: { to: 0, time: 0.5 }, line: { name: '賽伊', text: '「這個算見面禮。下次要付錢。」', time: 3.2, over: true },
        camera: [{ at: 'sai', zoom: 0.11, yaw: 12, pitch: 8, lift: 1, fov: 36, sway: 0.5 }, { at: 'sai', zoom: 0.095, yaw: 4, pitch: 6, lift: 1, fov: 36, time: 3, ease: 'linear', sway: 0.5 }], wait: 2.8 },
      { sound: 'flick', light: { color: 0x6a86c8, power: 0.1, time: 0.12 }, wait: 0.9 },
      { act: { sai: { hide: true } }, sound: 'lamp', light: { time: 0.2 },
        camera: [{ at: 'player', zoom: 0.17, yaw: -12, pitch: 14, lift: 1.1, fov: 46 }, { at: 'player', zoom: 0.16, yaw: -6, pitch: 12, lift: 1.1, fov: 46, time: 1.5, ease: 'linear' }], wait: 1.4 },
      { camera: [{ at: [16.5, 18.6, 0.9], zoom: 0.045, yaw: 10, pitch: 48, lift: 0, fov: 34 }, { at: [16.5, 18.6, 0.9], zoom: 0.032, yaw: 2, pitch: 56, lift: 0, fov: 34, time: 2 }], wait: 2 },
      { act: { player: { at: [17, 23], face: -50 } }, camera: [{ at: [15.4, 21.6], zoom: 0.42, yaw: 20, pitch: 38, lift: 0.8, fov: 46 }, { zoom: 0.8, yaw: 0, pitch: 46, time: 1.5 }], wait: 1.5 },
    ],
  },
  // ---------- 柳渡村：特殊行動「紅圈裡的名字」----------
  {
    id: 'collector_sign', name: '紅圈裡的名字・寫進名冊', on: { type: 'operation', op: 'ferry_collector', at: 'start' }, sim: { player: [263, 164] },
    steps: [
      { act: { player: { at: [263, 164], face: 180 } }, camera: [{ at: 'player', zoom: 0.095, yaw: 135, pitch: 34, lift: 1, fov: 46 }, { at: 'player', zoom: 0.085, yaw: 160, pitch: 26, lift: 1.05, fov: 42, time: 2.4 }],
        line: { name: '', text: '（名冊最後一行，寫下自己的名字。）', time: 2 } },
      { sound: 'slam', shake: 0.15, camera: { at: 'player', zoom: 0.07, yaw: 178, pitch: 12, lift: 1.1, fov: 40 }, line: { name: '', text: '（蓋上一個紅圈。）', time: 1.6 } },
    ],
  },
  {
    // 鐘聲傳到關卡，歐德帶手下走出來
    id: 'collector_arrive', name: '徵收官歐德登場', on: { type: 'boss', boss: 'collector' }, sim: { map: 'ferry', player: [268, 122], boss: [312, 150] },
    steps: [
      { sound: 'bell', shake: 0.1, camera: [{ at: [268.5, 121], zoom: 0.13, yaw: -42, pitch: 4, lift: 1.4, fov: 38 }, { at: [268.5, 121], zoom: 0.17, yaw: -34, pitch: 8, lift: 1.35, fov: 38, time: 2 }], wait: 1.9 },
      { act: { boss: { at: [318, 150], face: -90 } }, move: { boss: { to: [312, 150], speed: 1.9 } },
        camera: [{ at: 'boss', follow: true, zoom: 0.24, yaw: -62, pitch: 6, lift: 1, fov: 34, sway: 0.6 }, { at: 'boss', follow: true, zoom: 0.19, yaw: -80, pitch: 7, lift: 1.1, fov: 34, time: 3, sway: 0.6 }],
        line: { name: '徵收官歐德', text: '「名冊多了一行。……還是自己寫的。」', time: 2.8 } },
      { move: { boss: null }, sound: 'sting', shake: 0.3, camera: [{ at: 'boss', zoom: 0.16, yaw: -98, pitch: 3, lift: 1.15, fov: 34 }, { at: 'boss', zoom: 0.13, yaw: -96, pitch: 3, lift: 1.25, fov: 32, time: 1.8 }],
        line: { name: '徵收官歐德', text: '「那就照規矩，去收。」', time: 1.9 } },
    ],
  },
  // ---------- 試玩用（/?test=ferry，或加上 &scene=<id> 進場就播）----------
  {
    // 登場演出：鏡頭拉到 Boss 身上再回來
    id: 'test_boss', name: 'Boss 登場', testOnly: true, on: { type: 'boss', boss: 'ironFist' }, sim: { map: 'ferry', player: [56, 109], boss: [70, 109] },
    steps: [
      { act: { player: { face: 90 } }, camera: { at: 'player', zoom: 0.6, pitch: 45, time: 0.8 }, wait: 1 },
      { camera: { at: 'boss', zoom: 0.5, yaw: -5, pitch: 42, time: 1.3 }, act: { boss: { face: -90 } }, wait: 1.4 },
      { camera: { at: 'boss', zoom: 0.32, yaw: 8, pitch: 34, time: 2.6 }, shake: 0.5, sound: 'sting', line: { name: '鐵拳克西桑特', text: '「你走錯路了。」' } },
    ],
  },
  // ---------- 海崖港城：城堡中庭 ----------
  {
    // 奧德溫從北樓梯走下來，六名火槍手登上西、東、北三面迴廊包圍玩家。第一次進中庭才播，之後改播短版
    id: 'gatekeeper_entrance', name: '城堡中庭・鐵閘奧德溫入場', once: true, on: { type: 'entrance', boss: 'gatekeeper' }, sim: { map: 'harbor', player: [351, 92] },
    steps: [
      // 從背後拉高：空蕩蕩的中庭
      { act: { player: { face: 180 }, boss: { at: [351, 70], face: 0 }, m0: { at: [334, 77], face: 0 }, m1: { at: [334, 102], face: 180 }, m2: { at: [370, 77], face: 0 }, m3: { at: [370, 102], face: 180 }, m4: { at: [340, 71], face: 90 }, m5: { at: [364, 71], face: -90 } },
        camera: [{ at: 'player', zoom: 0.24, yaw: 0, pitch: 12, lift: 1.3, fov: 46 }, { at: ['player', 0, -5], zoom: 0.62, yaw: 0, pitch: 24, time: 2.2, sway: 0.6 }], sound: 'bell', wait: 1.9 },
      // 低角度正面：重甲踏下樓梯
      { move: { boss: { to: [351, 79], speed: 1.9, face: 0 } }, sound: 'march', wait: 2.7,
        camera: [{ at: 'boss', follow: true, zoom: 0.2, yaw: 12, pitch: -4, lift: 1.1, fov: 44, sway: 1 }, { at: 'boss', follow: true, zoom: 0.145, yaw: 4, pitch: 0, lift: 1.4, fov: 44, time: 2.7, ease: 'linear', sway: 1 }] },
      // 西側迴廊：兩名火槍手跑到胸牆邊
      { move: { m0: { to: [336, 84], run: true, face: 90 }, m1: { to: [336, 94], run: true, face: 90 } }, sound: 'boots', wait: 1.4,
        camera: [{ at: [337, 96], zoom: 0.3, yaw: 48, pitch: 9, lift: 3.2, fov: 46 }, { at: [337, 88], zoom: 0.3, yaw: 62, pitch: 9, lift: 3.2, fov: 46, time: 1.7, ease: 'linear', sway: 0.6 }] },
      // 東側迴廊
      { act: { m0: { aim: true }, m1: { aim: true } }, move: { m2: { to: [368, 84], run: true, face: -90 }, m3: { to: [368, 94], run: true, face: -90 } }, sound: 'boots', wait: 1.4,
        camera: [{ at: [367, 84], zoom: 0.3, yaw: -48, pitch: 9, lift: 3.2, fov: 46 }, { at: [367, 91], zoom: 0.3, yaw: -62, pitch: 9, lift: 3.2, fov: 46, time: 1.7, ease: 'linear', sway: 0.6 }] },
      // 北側迴廊：最後兩名從左右跑到樓梯頂，守在奧德溫身後
      { act: { m2: { aim: true }, m3: { aim: true } }, move: { m4: { to: [347, 72], run: true, face: 0 }, m5: { to: [357, 72], run: true, face: 0 } }, sound: 'boots', wait: 1.4,
        camera: [{ at: [352, 75], zoom: 0.5, yaw: -8, pitch: 6, lift: 2.2, fov: 46 }, { at: [352, 75], zoom: 0.42, yaw: 0, pitch: 6, lift: 2.2, fov: 46, time: 1.6, ease: 'linear', sway: 0.6 }] },
      // 俯瞰：玩家被圍在中間
      { act: { m4: { aim: true }, m5: { aim: true } }, sound: 'cock', wait: 1.3,
        camera: [{ at: [352, 84], zoom: 1.25, yaw: 0, pitch: 58 }, { at: [352, 84], zoom: 1.15, yaw: 0, pitch: 54, time: 1.6, ease: 'linear' }] },
      // 報上名號，舉鎚
      { act: { boss: { clip: 'stand' } }, line: { name: '鐵閘・奧德溫', text: '「這道閘門，只進不出。」', time: 2.1 }, camera: [{ at: 'boss', zoom: 0.13, yaw: -14, pitch: 0, lift: 1.5, fov: 36 }, { at: 'boss', zoom: 0.115, yaw: -8, pitch: 0, lift: 1.5, fov: 36, time: 2.1, ease: 'linear', sway: 0.6 }] },
      { act: { boss: { clip: 'command' } }, sound: ['sting', 'slam'], shake: 0.4, wait: 0.75, camera: { at: 'boss', zoom: 0.18, yaw: 8, pitch: -2, lift: 1.8, fov: 52, time: 0.5, ease: 'out' } },
    ],
  },
  {
    id: 'gatekeeper_again', name: '城堡中庭・奧德溫入場（短版）', again: 'gatekeeper_entrance', on: { type: 'entrance', boss: 'gatekeeper' }, sim: { map: 'harbor', player: [351, 92] },
    steps: [
      { act: { player: { face: 180 }, boss: { at: [351, 75], face: 0 }, m0: { aim: true }, m1: { aim: true }, m2: { aim: true }, m3: { aim: true }, m4: { aim: true }, m5: { aim: true } }, move: { boss: { to: [351, 79], speed: 2.4, face: 0 } }, sound: ['march', 'cock'], wait: 1.6,
        camera: [{ at: [352, 84], zoom: 1.2, yaw: 0, pitch: 54 }, { at: [352, 83], zoom: 0.75, yaw: 0, pitch: 36, time: 1.6, ease: 'linear' }] },
      { act: { boss: { clip: 'command' } }, line: { name: '鐵閘・奧德溫', text: '「又一個。」', time: 1.2 }, sound: ['sting', 'slam'], shake: 0.4, camera: [{ at: 'boss', zoom: 0.19, yaw: 10, pitch: 0, lift: 1.7, fov: 48 }, { at: 'boss', zoom: 0.17, yaw: 6, pitch: 0, lift: 1.7, fov: 48, time: 1.2, ease: 'out' }], wait: 1.2 },
    ],
  },
  // ---------- 斷風山驛：瀑布古道場 ----------
  {
    // 浪人利西昂登場：打飛的劍插在玩家面前，遠處他一個人對付九名黑商。只有動畫，沒有觸發時機，也不接戰鬥
    id: 'ronin_intro', name: '瀑布古道場・浪人登場', empty: true, sim: { map: 'windpass', player: [494, 341] },
    props: { sword: { weapon: 'longsword', at: [503.8, 341.2], face: 60, hide: true }, bolt: { kind: 'bolt', at: [509.2, 342, 1.1], hide: true, scale: 2.3 } },
    actors: {
      ronin: { boss: 'ronin', at: [517, 341], face: -90 },
      a: { faction: 'merchant', at: [515.2, 341.3], face: 90 },
      b: { faction: 'merchant', at: [512.6, 336.4], face: 135, weapon: 'longsword' },
      c: { faction: 'merchant', at: [506.6, 340.4], face: 90, weapon: 'musket' },
      d: { faction: 'merchant', at: [506.9, 343], face: 80, weapon: 'musket' },
      e: { faction: 'merchant', at: [508.6, 345.2], face: 70, weapon: 'musket' },
      x: { faction: 'merchant', at: [507.2, 344.2], face: 140, weapon: 'crossbow', hide: true },
      g: { faction: 'merchant', at: [521.4, 337.4], face: -60, weapon: 'spear' },
      h: { faction: 'merchant', at: [520.6, 345.6], face: -140, weapon: 'hatchet' },
      boss: { faction: 'merchant', armor: ['merchant_padded', null], at: [524.6, 341.4], face: -90, weapon: 'greatsword' },
    },
    steps: [
      // 玩家走上石坪，前面傳來刀劍聲
      { fade: { to: 1 }, act: { player: { at: [494.6, 341.5], face: 90 }, a: { hide: true }, b: { hide: true }, c: { hide: true }, d: { hide: true }, e: { hide: true }, g: { hide: true }, h: { hide: true }, boss: { hide: true }, ronin: { hide: true } }, sound: 'clang', wait: 0.7 },
      { fade: { to: 0, time: 0.7 }, move: { player: { to: [501.4, 341.5], speed: 2.3, face: 90 } }, wait: 1.9,
        cues: [[0.5, { sound: 'clang' }], [1.1, { sound: 'clang' }], [1.35, { sound: 'clang' }]],
        camera: [{ at: 'player', follow: true, zoom: 0.15, yaw: 140, pitch: 12, lift: 0.8, fov: 40, sway: 1 }, { at: 'player', follow: true, zoom: 0.13, yaw: 112, pitch: 8, lift: 1, fov: 40, time: 2.2, ease: 'linear', sway: 1 }] },
      // 劍從鏡頭後面飛進來，插在腳前
      { speed: 0.6, sound: 'whirl', act: { sword: { fly: { from: [515, 341.3, 1.4], to: [503.8, 341.2], time: 1.1, height: 1.7, spins: 4 } } }, wait: 0,
        camera: [{ at: 'sword', follow: true, zoom: 0.095, yaw: 24, pitch: 2, lift: 1.25, fov: 48, roll: 8 }, { at: 'sword', follow: true, zoom: 0.09, yaw: 50, pitch: 4, lift: 2.4, fov: 48, roll: 0, time: 1, ease: 'linear' }], cues: [[0.62, {}]] },
      { speed: 0.8, sound: 'whirl', wait: 0, camera: [{ at: [503, 341.4], zoom: 0.14, yaw: 80, pitch: 7, lift: 1, fov: 46, roll: -4 }, { at: [503, 341.4], zoom: 0.125, yaw: 76, pitch: 5, lift: 0.8, fov: 46, roll: -1, time: 0.6, ease: 'out' }],
        cues: [[0.48, { sound: ['clang', 'stab', 'slam'], shake: 0.5, move: { player: { to: [501.1, 341.5], face: 90, speed: 2 } } }], [0.7, {}]] },
      // 顫動的劍身，玩家在後面抬頭
      { speed: 0.5, wait: 1.1, camera: [{ at: [503.8, 341.2], zoom: 0.085, yaw: 62, pitch: 5, lift: 0.55, fov: 36, roll: 3 }, { at: [503.4, 341.2], zoom: 0.095, yaw: 68, pitch: 4, lift: 0.75, fov: 36, roll: 0, time: 1.2, ease: 'linear' }] },
      // 越過玩家的肩膀：遠處一個人被團團圍住
      { speed: 1, act: { ronin: { clip: 'slash', hide: false }, a: { hide: false }, b: { hide: false }, g: { hide: false }, h: { hide: false }, boss: { hide: false }, player: { face: 90 } }, wait: 2.6,
        camera: [{ at: [504.5, 341.6], zoom: 0.24, yaw: -96, pitch: 7, lift: 1.3, fov: 34, sway: 0.6 }, { at: [510, 341.4], zoom: 0.3, yaw: -91, pitch: 6, lift: 1.2, fov: 24, time: 2.4, sway: 0.6 }],
        line: { name: '黑商頭目', text: '「圍住他！他只有一把刀！」', time: 2.2, over: true },
        cues: [[0.4, { sound: 'cut', act: { a: { fall: { kind: 'back', seed: 5 } } } }]] },
      // 浪人的正面
      { act: { ronin: { clip: null, face: -40 }, c: { hide: false }, d: { hide: false }, e: { hide: false } }, sound: 'sting', wait: 1,
        camera: [{ at: 'ronin', zoom: 0.1, yaw: -62, pitch: -3, lift: 1.25, fov: 34, roll: -5 }, { at: 'ronin', zoom: 0.08, yaw: -54, pitch: -3, lift: 1.35, fov: 34, roll: -2, time: 1.1, ease: 'linear' }] },
      // 第一人：架住下劈，火星定格，下一瞬已經穿到背後
      { move: { b: { to: [516, 339.9], run: true, face: 45 } }, wait: 0,
        camera: [{ at: [516.2, 340], zoom: 0.17, yaw: 122, pitch: 5, lift: 1.1, fov: 44, roll: 5 }, { at: [516.5, 340.5], zoom: 0.115, yaw: 134, pitch: 3, lift: 1.2, fov: 44, roll: -3, time: 1.1 }],
        cues: [[0.45, { act: { b: { swing: { index: 2, slow: 1.4 } }, ronin: { face: -140 } } }], [0.88, { act: { ronin: { clip: 'parry' } } }], [0.95, { clash: [[516.6, 340.4, 1.05]], shake: 0.5, speed: 0.12 }], [1.03, { speed: 1 }], [1.12, {}]] },
      { act: { ronin: { clip: 'thrust', leap: { height: 0.35, time: 0.2 } } }, move: { ronin: { to: [517.7, 341.8], speed: 7, face: -140 } }, light: { color: 0x9fb2e0, power: 0.45, time: 0.15 },
        camera: [{ at: [515.3, 339.6], zoom: 0.23, yaw: 86, pitch: 3, lift: 1, fov: 42, roll: 0 }, { at: [514.8, 338.9], zoom: 0.19, yaw: 78, pitch: 3, lift: 1, fov: 40, time: 1.2 }],
        cues: [[0.35, { move: { ronin: { to: [513.2, 337.2], speed: 42, face: -140 } }, sound: 'cut' }], [0.5, { speed: 0.35 }], [0.9, { speed: 1, light: { time: 0.2 }, act: { b: { fall: { kind: 'kneel', seed: 9 } } } }], [1.5, {}]] },
      // 三把火槍舉起來
      { act: { c: { face: 70, aim: true }, d: { face: 55, aim: true }, e: { face: 35, aim: true }, ronin: { clip: null, face: -49 } }, sound: 'cock', wait: 1,
        camera: [{ at: [508, 341.8], zoom: 0.22, yaw: -34, pitch: 6, lift: 1.2, fov: 46, roll: 4 }, { at: [508.6, 341.2], zoom: 0.2, yaw: -40, pitch: 6, lift: 1.25, fov: 40, roll: 0, time: 1, ease: 'linear' }],
        line: { name: '黑商頭目', text: '「開槍！」', time: 0.9, over: true } },
      // 正面慢動作：連續彈開兩發
      { speed: 0.6, wait: 0, camera: [{ at: 'ronin', zoom: 0.15, yaw: -18, pitch: 1, lift: 1.15, fov: 42, roll: -5 }, { at: 'ronin', zoom: 0.115, yaw: -30, pitch: -1, lift: 1.2, fov: 42, roll: 3, time: 1.2, ease: 'linear' }],
        cues: [[0.12, { act: { ronin: { clip: 'parry', face: -64 } }, shot: [{ from: 'c', to: 'ronin', deflect: true, smoke: false, stray: 85 }], shake: 0.25 }],
          [0.4, { act: { ronin: { clip: 'parry', face: -47 } }, shot: [{ from: 'd', to: 'ronin', deflect: true, smoke: false, stray: -80 }], shake: 0.25 }], [0.64, {}]] },
      // 第三發原路彈回去，打倒開槍的人
      { speed: 0.6, wait: 0, camera: [{ at: [509.2, 343], zoom: 0.17, yaw: -30, pitch: 6, lift: 1.05, fov: 44, roll: -3 }, { at: [509, 343.4], zoom: 0.15, yaw: -34, pitch: 6, lift: 0.95, fov: 44, roll: 1, time: 1.2, ease: 'out' }],
        cues: [[0.12, { act: { ronin: { clip: 'parry', face: -30 } }, shot: [{ from: 'e', to: 'ronin', deflect: true, smoke: false, stray: 0 }], shake: 0.3 }],
          [0.17, { sound: 'cut', act: { e: { fall: { kind: 'blown', seed: 14 } } } }], [0.7, {}]] },
      // 弩兵衝上前，抬弩瞄準
      { speed: 1, act: { x: { hide: false }, ronin: { clip: null, face: -40 } }, move: { x: { to: [509.2, 342], run: true, face: 140 } }, wait: 0,
        camera: [{ at: [509.2, 342], zoom: 0.13, yaw: 172, pitch: 3, lift: 1.05, fov: 40, roll: -4 }, { at: [509.4, 341.7], zoom: 0.075, yaw: 164, pitch: 1, lift: 1.1, fov: 44, roll: -10, time: 1.15 }],
        cues: [[0.5, { act: { x: { aim: true } }, sound: 'latch' }], [1.15, { sound: 'xbow' }], [1.16, {}]] },
      // 不切鏡：從弩兵正面甩到箭的側後方，跟著箭飛。箭是清楚的，前面的浪人一片模糊，刀落下來正好劈開
      { speed: 0.26, sound: 'riser', act: { bolt: { shoot: { from: 'x', to: [512.25, 338.35, 1.1], time: 0.5 } } }, focus: { at: ['bolt', 0.1, -0.12], blur: 0.028, front: true, time: 0.5 }, wait: 0,
        camera: { at: 'bolt', follow: true, zoom: 0.043, yaw: -71, pitch: -4, lift: 0.08, fov: 46, roll: 8, time: 1.75, ease: 'out' },
        cues: [[0.13, { act: { ronin: { clip: 'cleave' } } }], [0.485, { speed: 0.05 }], [0.499, { sound: 'split', act: { bolt: { split: true } }, shake: 0.1 }], [0.52, { speed: 0.2 }], [0.61, {}]] },
      // 焦點從裂開的箭移到抬起的槍管
      { speed: 0.28, act: { ronin: { clip: 'snipe' } }, sound: 'cock', focus: { gun: 'ronin', blur: 0.02, time: 0.7 }, wait: 0,
        camera: { at: [512.43, 337.94, 1.12], zoom: 0.047, yaw: -44, pitch: 1, lift: 0, fov: 40, roll: 0, time: 1.3 }, cues: [[0.42, {}]] },
      // 槍口正對鏡頭開火
      { speed: 0.5, act: { ronin: { clip: 'volley', face: -40 } }, focus: { gun: 'ronin', blur: 0.012 }, wait: 0, fade: { to: 0.75, color: '#fff3d8', time: 0.1 },
        cues: [[0.01, { shot: [{ from: 'ronin', to: 'x', barrel: 0, smoke: false }], shake: 0.3, act: { x: { fall: { kind: 'blown', seed: 21 } } } }], [0.05, {}]] },
      // 左手連射，一槍一個：第二槍從他背後看，第三槍從倒下的人背後看
      { fade: { to: 0, color: '#fff3d8', time: 0.15 }, focus: null, act: { ronin: { face: -47 } }, wait: 0,
        camera: [{ at: [512, 338.4], zoom: 0.14, yaw: 104, pitch: 6, lift: 1.15, fov: 46, roll: 3 }, { at: [511.8, 338.6], zoom: 0.13, yaw: 100, pitch: 6, lift: 1.1, fov: 46, roll: 1, time: 0.5, ease: 'out' }],
        cues: [[0.1, { shot: [{ from: 'ronin', to: 'd', barrel: 1, smoke: false }], shake: 0.4, act: { d: { fall: { kind: 'back', seed: 4 } }, ronin: { face: -64 } } }], [0.2, {}]] },
      { wait: 0,
        camera: [{ at: [507.8, 341.6], zoom: 0.18, yaw: -40, pitch: 5, lift: 1, fov: 46, roll: -4 }, { at: [507.8, 341.6], zoom: 0.2, yaw: -46, pitch: 5, lift: 0.8, fov: 46, roll: 2, time: 1.4, ease: 'out' }],
        cues: [[0.03, { shot: [{ from: 'ronin', to: 'c', barrel: 2 }], shake: 0.4, act: { c: { fall: { kind: 'blown', seed: 14 } } } }], [0.6, {}]] },
      // 正上方：前後夾擊，一圈掃開
      { speed: 1, act: { ronin: { clip: null, face: 45 }, g: { at: [518.4, 336.8], face: -90 }, h: { at: [514.2, 342.6], face: 180 } }, wait: 0,
        move: { g: { to: [515.8, 337.1], run: true, face: -90 }, h: { to: [513.5, 339.3], run: true, face: 180 } },
        camera: [{ at: [513.8, 337.8], zoom: 0.42, yaw: 0, pitch: 84, fov: 38, roll: 0 }, { at: [513.8, 337.8], zoom: 0.3, yaw: 40, pitch: 78, fov: 38, roll: 0, time: 1.5, ease: 'linear' }],
        cues: [[0.3, { act: { g: { swing: { index: 0, slow: 2 } }, h: { swing: { index: 1, slow: 2 } }, ronin: { clip: 'sweep' } } }],
          [0.7, { sound: 'cut', shake: 0.6, speed: 0.25, act: { g: { fall: { kind: 'blown', seed: 31 } }, h: { fall: { kind: 'blown', seed: 8 } } } }], [0.9, { speed: 1 }], [1.4, {}]] },
      // 剩下頭目一個人
      { act: { ronin: { clip: null, face: 65 } }, move: { boss: { to: [525.6, 341.4], speed: 1.2, back: true, face: -90 } }, line: { name: '黑商頭目', text: '「別、別過來——！」', time: 1.5, over: true }, wait: 1,
        camera: [{ at: 'boss', zoom: 0.11, yaw: -80, pitch: 2, lift: 1.2, fov: 34, sway: 1.6 }, { at: 'boss', zoom: 0.1, yaw: -76, pitch: 2, lift: 1.2, fov: 34, time: 1, sway: 1.6 }] },
      // 貼地側跟：反手提刀衝過去
      { act: { boss: { at: [525, 341.4], face: -90 } }, move: { ronin: { to: [521.4, 340.8], run: true, speed: 9.5, face: 90 } }, wait: 0.85,
        camera: [{ at: 'ronin', follow: true, zoom: 0.16, yaw: 10, pitch: 2, lift: 0.8, fov: 52, roll: -6 }, { at: 'ronin', follow: true, zoom: 0.14, yaw: 40, pitch: 2, lift: 0.9, fov: 52, roll: -2, time: 0.85, ease: 'linear' }] },
      // 逆光跳斬
      { speed: 0.4, light: { color: 0x9fb2e0, power: 0.4, time: 0.1 }, act: { ronin: { clip: 'slash', leap: { height: 1.7, time: 0.44 } }, boss: { swing: { index: 2, slow: 1.6 } } }, move: { ronin: { to: [523.4, 341.2], speed: 5.2, face: 90 } }, wait: 0,
        camera: [{ at: [523.2, 341.2], zoom: 0.2, yaw: 8, pitch: -4, lift: 1.7, fov: 48, roll: 5 }, { at: [523.6, 341.2], zoom: 0.17, yaw: 2, pitch: -2, lift: 1.3, fov: 48, roll: 0, time: 1.1 }],
        cues: [[0.4, { sound: ['cut', 'slam'], shake: 0.9, speed: 0.1, fade: { to: 0.7, color: '#eef3ff' } }], [0.41, { fade: { to: 0, color: '#eef3ff', time: 0.25 } }], [0.45, { speed: 0.5, act: { boss: { fall: { kind: 'back', seed: 17 } } } }], [0.75, { speed: 1, light: { time: 0.6 } }], [1.3, {}]] },
      // 安靜下來：滿地的人，只剩他站著
      { act: { ronin: { clip: null, face: 90, bloody: true } }, wait: 1.7,
        camera: [{ at: [513.5, 341.5], zoom: 0.8, yaw: -52, pitch: 34, fov: 38, roll: 0 }, { at: [517.5, 341.2], zoom: 0.52, yaw: -42, pitch: 24, fov: 34, time: 2, ease: 'linear' }] },
      // 甩掉刀上的血
      { act: { ronin: { clip: 'flick', at: [523.4, 341.2], face: 190 } }, wait: 1.5,
        camera: [{ at: 'ronin', zoom: 0.1, yaw: 186, pitch: 3, lift: 1.15, fov: 40, roll: 0 }, { at: ['ronin', -0.6, -0.3], zoom: 0.115, yaw: 178, pitch: 9, lift: 0.7, fov: 40, time: 0.8 }],
        cues: [[0.6, { sound: 'flick', speed: 0.45 }], [0.69, { act: { ronin: { bloody: false } }, blood: { from: 'ronin', yaw: 250 } }], [0.95, { speed: 1 }], [1.4, {}]] },
      // 發現玩家，轉過頭來
      { act: { ronin: { face: -90 }, player: { at: [501.4, 341.5], face: 90 } }, wait: 0.9,
        camera: [{ at: 'ronin', zoom: 0.1, yaw: -70, pitch: 1, lift: 1.3, fov: 30, sway: 0.6 }, { at: 'ronin', zoom: 0.075, yaw: -82, pitch: 0, lift: 1.4, fov: 30, time: 2.4, sway: 0.6 }] },
      { line: { name: '浪人利西昂', text: '「……你跟他們是一夥的？」', time: 2.4 } },
      // 玩家隔著那把劍
      { camera: [{ at: [502.4, 341.4], zoom: 0.13, yaw: 74, pitch: 3, lift: 1, fov: 34, sway: 0.6 }, { at: [502, 341.4], zoom: 0.115, yaw: 78, pitch: 3, lift: 1.05, fov: 34, time: 1.3, sway: 0.6 }], wait: 1.3 },
      // 望遠正面：跨過滿地的人走過來
      { act: { ronin: { clip: null } }, move: { ronin: { to: [505, 341.4], speed: 2 } }, line: { name: '浪人利西昂', text: '「不說話，我就當你是了。」', time: 2.4, over: true }, wait: 3,
        camera: [{ at: 'ronin', follow: true, zoom: 0.3, yaw: -90, pitch: 3, lift: 1.1, fov: 17, sway: 1 }, { at: 'ronin', follow: true, zoom: 0.24, yaw: -88, pitch: 3, lift: 1.2, fov: 17, time: 3, ease: 'linear', sway: 1 }] },
      // 從玩家身後看他一步步逼近
      { sound: 'heart', act: { ronin: { at: [511.5, 341.4], face: -90 } }, move: { ronin: { to: [505.2, 341.4], speed: 2 } }, wait: 2.4,
        camera: [{ at: [504, 341.4], zoom: 0.2, yaw: -104, pitch: 4, lift: 1, fov: 40 }, { at: [504.4, 341.4], zoom: 0.17, yaw: -100, pitch: 3, lift: 1, fov: 40, time: 2.4, ease: 'linear' }] },
      { sound: 'sting', fade: { to: 1, time: 0.12 }, wait: 0.9 },
    ],
  },
  {
    // 開場手法的樣本：黑畫面旁白、演員跑動、震動閃白、玩家爬起來
    id: 'test_blockade', name: '封鎖・震倒後爬起來', testOnly: true, on: { type: 'operation', op: 'test_escape', at: 'start' }, sim: { player: [25, 111] },
    actors: {
      a: { faction: 'raider', at: [31, 103], face: -90, weapon: 'crossbow' },
      b: { faction: 'raider', at: [33, 104], face: -90, weapon: 'longsword' },
    },
    steps: [
      { fade: { to: 1, time: 0.5 }, act: { player: { face: 0 } }, wait: 0.6 },
      { line: { name: '', text: '（遠處傳來腳步聲。）', time: 2.2 }, sound: 'knock' },
      { camera: { at: [29, 104], zoom: 0.55, yaw: -25, pitch: 35 } },
      { fade: { to: 0, time: 0.7 }, camera: { at: [26, 104], zoom: 0.45, yaw: -10, pitch: 30, time: 3 },
        move: { a: { to: [26, 104], run: true, face: 0 }, b: { to: [27.5, 104.5], run: true, face: 0 } }, wait: 'move' },
      { line: { name: '劫掠民', text: '「路都封了，一個也別放過去。」' } },
      { line: { name: '劫掠民', text: '「等一下……那是什麼聲音？」' }, act: { a: { face: 180 } } },
      { shake: 1, sound: 'rumble', wait: 0.9 },
      { fade: { to: 1, color: '#fff', time: 0.25 }, shake: 1, wait: 0.7 },
      { act: { a: { hide: true }, b: { hide: true }, player: { fall: { kind: 'front', laid: true } } }, camera: { at: 'player', zoom: 0.4, yaw: 20, pitch: 40 }, wait: 0.3 },
      { fade: { to: 0, color: '#fff', time: 1.6 }, camera: { at: 'player', zoom: 0.55, yaw: 0, pitch: 50, time: 4 }, smoke: [['player', 1, -1], ['player', -1, 1]], wait: 1.8 },
      { act: { player: { rise: 2.4 } }, wait: 2.5 },
    ],
  },
];
export const CUTSCENE = Object.fromEntries(CUTSCENES.map((s) => [s.id, s]));
