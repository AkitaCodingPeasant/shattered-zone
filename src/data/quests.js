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
 *   rewards   { money 直接入帳, items 寄到信箱 [[物品 id, 數量]] }；之後的額外獎勵（解鎖貨品等）也加在這裡
 *   objectives 目標清單，type：
 *     handover  上交物品 { item, count }：交付時從倉庫扣（不看身上、不看倉庫裡背包的內容）
 *     visit     到達地點 { map, x, y, r 半徑（格）, label, mark }
 *     plant     到地點安裝物品 { map, x, y, r, label, mark, item, time 按住 F 幾秒 }：安裝後物品消耗掉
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

export const QUESTS = [
  // ===================== 雜貨商人・瑪塔嬸 =====================
  {
    id: 'g1', trader: 'grocer', title: '開張', requires: null,
    story: [
      '店裡的蠟燭見底了。以前每天傍晚都有漁夫來買兩根，說是給出海的人留盞燈——現在漁夫少了，可我這裡總得亮著。',
      '城裡那些被翻過的屋子，抽屜裡多半還有沒人要的蠟燭和菸草。劫掠民只搶錢，不識貨。你幫我收一些回來，我算你公道價。',
    ],
    accept: ['「三根蠟燭、兩包菸草，不多吧？」', '「別為了這點東西把命搭上，聽見沒有。」'],
    complete: ['「好、好，夠用一陣子了。」', '「拿去，這是你應得的——繃帶也收著，我知道你用得到。」'],
    objectives: [
      { type: 'handover', item: 'candles', count: 3 },
      { type: 'handover', item: 'tobacco', count: 2 },
    ],
    rewards: { money: 1500, items: [['bandage', 3]] },
  },
  {
    id: 'g2', trader: 'grocer', title: '失蹤的貨車', requires: 'g1',
    story: [
      '我侄子托比每週會從西邊的村子趕車進城，帶麵粉和燈油來。這週他沒來，上週也沒有。',
      '城外田園那條路你走過吧？靠近林道的地方有個岔口，他總在那裡讓馬喝水。我不求你把他帶回來……只要告訴我，那輛車還在不在。',
    ],
    accept: ['「西邊那條路，靠近林子的岔口。」', '「……看到什麼都告訴我，好的壞的都要。」'],
    complete: ['「車還在，人不在……那就是還有希望，對吧。」', '「這個包是托比的，你比他更需要它。」'],
    objectives: [
      { type: 'visit', map: 'harbor', x: 34, y: 152, r: 4, label: '失蹤的貨車（城外田園西邊、往西郊林道的路上）', mark: 'near' },
    ],
    rewards: { money: 2500, items: [['bag_small', 1]] },
  },
  {
    id: 'g3', trader: 'grocer', title: '漁村的燈', requires: 'g2',
    story: [
      '燈塔已經黑了一個月。沒有燈，漁村的船晚上不敢回港，只能在外海漂到天亮——上個月就有一艘撞上了礁石。',
      '這盞燈籠是我丈夫留下的，燒的是鯨油，比城裡的燈亮。把它掛上燈塔頂。路上小心碼頭那群人，他們不喜歡有人點燈。',
    ],
    accept: ['「燈籠我寄過去了，小心別摔破。」', '「掛上去就回來，別在那裡看風景。」'],
    complete: ['「昨晚我在店門口看到了……那道光。」', '「謝謝你。真的。這個背包拿去，以後多幫我帶點貨。」'],
    give: [['beacon', 1]],
    objectives: [
      { type: 'plant', map: 'harbor', x: 345, y: 288, r: 3, label: '燈塔', mark: 'show', item: 'beacon', time: PLANT_TIME },
    ],
    rewards: { money: 4000, items: [['bag_mid', 1]] },
  },

  // ===================== 獵巫公會・審判官赫爾曼 =====================
  {
    id: 'h1', trader: 'guild', title: '清掃街道', requires: null,
    story: [
      '劫掠民占了半個城，搶糧、放火、把屍體吊在路口。他們沒有信仰，也沒有指揮，只是一群餓瘋的狗。',
      '公會不跟狗談判。去清理街道，八個。我不在乎你用什麼方法。',
    ],
    accept: ['「八個。數清楚。」', '「死在外面的話，公會不會替你收屍。」'],
    complete: ['「街上安靜了一點。」', '「拿去。下一件事比較麻煩。」'],
    objectives: [{ type: 'kill', count: 8, target: { faction: 'raider' } }],
    rewards: { money: 2000, items: [['bolt', 40]] },
  },
  {
    id: 'h2', trader: 'guild', title: '火藥的試煉', requires: 'h1',
    story: [
      '狂信派穿著公會的法袍，用的卻是禁咒。符文擋得住刀劍，擋不住鉛彈——這是公會用了五十年學到的事。',
      '我要知道你能不能用火器做事。一次出擊、五個人、活著回來。做不到就別再來找我。',
    ],
    accept: ['「一局之內。中途回來就重算。」', '「火藥要乾，手要穩。」'],
    complete: ['「還算可以。」', '「這根槍管是公會的庫存，別讓它落到狂信派手上。」'],
    objectives: [{ type: 'kill', count: 5, weapon: { kind: 'gun' }, mode: 'raid' }],
    rewards: { money: 3000, items: [['ball_ap', 40], ['mod_longbarrel', 1]] },
  },
  {
    id: 'h3', trader: 'guild', title: '叛離者', requires: 'h2',
    story: [
      '他們曾經是我的部下。我教過他們怎麼分辨女巫和無辜的人——現在他們連這個都忘了。',
      '狂信派的據點在港城。六個人，一次都不能倒下；你倒下一次，他們就會知道有人在獵他們，然後換地方躲。這件事只有一次機會，懂嗎。',
    ],
    accept: ['「別死。你死了，他們就會散開。」', '「……他們穿紅袍。別認錯人。」'],
    complete: ['「……我會在公會的名冊上劃掉他們的名字。」', '「這副甲是我年輕時穿的。現在你比我更需要。」'],
    objectives: [{ type: 'kill', count: 6, target: { faction: 'witch' }, map: 'harbor', mode: 'streak' }],
    rewards: { money: 6000, items: [['armor_chain', 1]] },
  },

  // ===================== 黑市商人・灰鴉 =====================
  {
    id: 'b1', trader: 'black', title: '沉默的貨', requires: null,
    story: [
      '城裡有些信，寫信的人已經死了，收信的人還活著。這種信最值錢。',
      '保險箱、軍官的屍體、上城那些宅子——密函通常藏在那種地方。帶一封給我。不用拆開，我不在乎上面寫什麼。……好吧，我在乎。但你不需要知道。',
    ],
    accept: ['「一封就好。封蠟完整的更好。」', '「別讓公會的人看到你拿著它。」'],
    complete: ['「……有意思。」', '「這是你的。刻印的用法你應該知道。」'],
    objectives: [{ type: 'handover', item: 'letter', count: 1 }],
    rewards: { money: 2500, items: [['eng_wave', 1]] },
  },
  {
    id: 'b2', trader: 'black', title: '刻印試刀', requires: 'b1',
    story: [
      '有個客人想買一批刻印劍，但他不信我的話。他要聽「用過的人」怎麼說。',
      '拿刀去砍五個人。不用挑對象，城裡想殺你的人夠多了。回來告訴我手感——我會原封不動轉述，再多收他一成。',
    ],
    accept: ['「五個。近身的。」', '「刀刃比子彈誠實，你會喜歡的。」'],
    complete: ['「我的客人會很滿意。」', '「這張符文算是……佣金。」'],
    objectives: [{ type: 'kill', count: 5, weapon: { kind: 'melee' } }],
    rewards: { money: 3000, items: [['rune_blink', 1]] },
  },
  {
    id: 'b3', trader: 'black', title: '鐵拳的名單', requires: 'b2',
    story: [
      '克西桑特的名單上有十二個名字。他已經處理掉九個了——三個是我的人。',
      '他穿的那身板甲擋得住大部分東西，但擋不住第十三個名字。我付雙倍。你只要確保他不會再翻開那本名單。',
    ],
    accept: ['「他很少離開他的地盤。」', '「準備好再去。我不想把你的名字也記在帳上。」'],
    complete: ['「……名單呢？燒了？很好。」', '「金條是說好的價錢。我們會再合作的。」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'ironFist' } }],
    rewards: { money: 10000, items: [['gold', 1]] },
  },
];
export const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

/** 目標需要的數量（地點類 = 1） */
export const objNeed = (o) => (o.type === 'kill' || o.type === 'handover' ? o.count : 1);
