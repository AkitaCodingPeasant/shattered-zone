import { TRUST_REWARD } from './traders.js';
import { gunAmmo } from './ammo.js';

/**
 * 任務（跟商人掛勾）。進度存在 save.quests[id] = { state: 'active' | 'done', prog: [每個目標的進度] }，
 * 沒有紀錄 = 還沒接（前置完成才會出現在商人的任務列表）。
 *
 * 欄位：
 *   trader    委託的商人 id（traders.js）
 *   requires  前置任務 id（完成後才能接；null = 一開始就能接）
 *   needsMap  這張地圖開放後才能接（地圖 id，可和 requires 並用；不填 = 不限）
 *   side      true = 支線（不填 = 主線）。只給任務線檢視（/quests.html）分類，不影響遊戲
 *   story     委託頁面的劇情段落。story、accept、complete 可以寫 {名字}、{稱呼}（playerName.js）
 *   accept / complete  接受、交付時商人說的話（兩三句）
 *   give      接受時寄到信箱的任務物品 [[物品 id, 數量]]（遺失了可以在委託頁面重寄）。通行證（items.js 的 pass）配合 transit 目標
 *   rewards   { money 直接入帳, items 寄到信箱 [[物品 id, 數量]],
 *               trust 委託商人的信任（標準值見 traders.js 的 TRUST_REWARD）, goods 開放的貨 [物品 id]（traders.js 的 QUEST_GOODS）,
 *               meets 認識的商人 [商人 id], maps 開放的地圖 [地圖 id] }
 *               會開放地圖或商人的任務，目標只能在已經開放的地圖（或同一個任務的 transit 會開放的地圖），也不要求打 Boss
 *   objectives 目標清單，type：
 *     handover  上交物品 { item, count }：交付時從倉庫扣（不看身上、不看倉庫裡背包的內容）
 *     pay       付錢 { amount }：交付時從帳上扣
 *     retrieve  帶出道具 { item, map, spots: [[x, y]…], area }：任務進行中、手上還沒有這件道具時，進戰局才隨機出現在
 *                 其中一個候選點（格；可以在桌面上）。交付時和上交物品一樣從倉庫扣。area 是說明文字裡的大概區域，候選點不會標在地圖上。
 *                 道具要設 noVault（items.js）。陣亡弄丟了，下一局會再出現
 *     talk      和任務 NPC 說話 { map, x, y, face 面向（弧度，0 = 南、π/2 = 東）, npc（questNpcs.js 的代號）, who 說明裡的稱呼（不填 = 名字）,
 *                 label, mark, lines: [台詞…] }：靠近按 E 逐句往下，說完才算；走遠或受傷會中斷，要重新說。
 *                 NPC 只有玩家看得到，不會受傷、不擋路也不擋子彈，目標開放時才出現
 *     visit     到達地點 { map, x, y, r 半徑（格）, label, mark }
 *     plant     到地點安裝物品 { map, x, y, r, label, mark, item, time 按住 E 幾秒, verb 動詞（不填 = 安裝） }：安裝後物品消耗掉
 *     transit   從轉移撤離點離開 { map, exit 撤離點名稱, to 目的地地圖 }：達成時永久開放目的地（撤離點見 maps/index.js）
 *     operation 完成特殊行動 { op 行動 id（operations.js）}：接了任務行動才開放，任務完成後永久開放
 *     kill      擊殺 { count, target, weapon, map, mode }
 *                 target：{ faction 陣營 id（factions.js）} 或 { boss Boss id }；不填 = 任何敵人
 *                 weapon：{ kind 武器種類 gun／bow／xbow／melee } 或 { id 武器 id }；不填 = 任何武器（符文、刻印的魔法傷害不算武器）
 *                 map：只算這張地圖（不填 = 任何地圖）
 *   after     目標序號（從 0 起）：那個目標達成後，這個目標才開放（visit、plant、talk、operation 用）
 *   進度模式 mode（kill 用，預設 normal）：
 *     normal  一般：死了也算
 *     raid    單局並撤離：同一局達成並成功撤離才算，否則下一局從 0 開始
 *     streak  不陣亡連續：跨局累計，沒有撤離（陣亡、時間耗盡）就歸 0；達成的那一刻就算完成
 *   地點標示 mark：show 一開始就畫在小地圖上；near 走到 QUEST_NEAR 公尺內才提示並標出
 */
export const QUEST_NEAR = 25;          // 接近提示的距離（公尺）
export const PLANT_TIME = 3;           // 安裝物品預設要按住幾秒
export const MODE_NAME = { normal: '', raid: '單局並撤離', streak: '不陣亡連續' };

export const TALK_RANGE = 2.6;         // 離任務 NPC 多近才能說話（公尺）

export const QUESTS = [
  // ---------- 主線：柳渡村 → 海崖港城 ----------
  {
    id: 'otto_register', trader: 'otto', requires: null, title: '順路的東西',
    story: [
      '第一次出門，奧托在門邊塞給你一張委託單：修門板的鐵釘，補皮甲的皮革。都是柳渡村隨處撿得到的東西。',
      '地下室的房錢記在帳上。跑腿，是還錢最快的辦法。',
    ],
    accept: ['「順路就好，不急。」', '「鐵釘和皮革，放進倉庫再跟我說。」'],
    complete: ['「數量對。門板今天就能修好。」', '「還走得回來，看來那間房沒租錯人。」'],
    objectives: [{ type: 'handover', item: 'nails', count: 3 }, { type: 'handover', item: 'leather', count: 2 }],
    rewards: { money: 1000, items: [['bandage', 3]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_road', trader: 'otto', requires: 'otto_register', title: '送貨的路',
    story: [
      '柳渡村一直靠公會送藥和鹽。最近兩趟車都沒到，車夫走回來說，路上全是劫掠民。',
      '村裡的人不接公會的信，也不出門。奧托要先把路清出來。',
    ],
    accept: ['「公會不選邊，但公會要收得到貨。」', '「五個就夠他們換條路走了。」'],
    complete: ['「車昨天過去了，沒人攔。」', '「車夫說村裡安靜得很。……太安靜了。」'],
    objectives: [{ type: 'kill', count: 5, target: { faction: 'raider' }, map: 'ferry' }],
    rewards: { money: 1500, items: [['medkit', 2]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_chairs', trader: 'otto', requires: 'otto_road', title: '空椅子',
    story: [
      '車夫把藥送到柳渡村，有三戶沒人應門。農舍、民宅、水磨坊，桌上的碗還擺著，人不見了。',
      '鄰居只肯說「稅務所來查過稅」。查稅會留下名冊，村裡應該還有一份抄本。',
    ],
    accept: ['「我只是要確認收貨人還在不在。」', '「三間屋子都看一眼。名冊找到就帶出來，別留在那裡。」'],
    complete: ['「……稅額都繳清了。這些畫紅圈的，一戶也沒欠。」', '「這種事，不該是我這張櫃檯管的。」'],
    objectives: [
      { type: 'visit', map: 'ferry', x: 54, y: 164, r: 6, label: '西田農舍', mark: 'show' },
      { type: 'visit', map: 'ferry', x: 169, y: 173, r: 6, label: '連棟民宅', mark: 'show' },
      { type: 'visit', map: 'ferry', x: 190, y: 202, r: 6, label: '水磨坊', mark: 'show' },
      { type: 'retrieve', item: 'q_ledger', map: 'ferry', area: '酒館、村長家、雜貨鋪或禮拜堂', spots: [
        [165, 125], [170, 125], [177, 129], [254, 161], [241, 165], [126, 165], [129, 165], [236, 96], [236, 99],
      ] },
    ],
    rewards: { money: 2000, items: [['bag_hunter', 1]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_circle', trader: 'otto', requires: 'otto_chairs', title: '名冊上的紅圈',
    story: [
      '名冊上的紅圈，奧托看了很久，最後把它推回來給你。',
      '他說有個人看得懂這種記號，但那人不進公會的門，也不肯留名字，只說會在北林徑的炭窯等。那一帶有人盤據，過去的時候小心。',
    ],
    accept: ['「我不知道那是什麼意思。你也別說是我叫你去的。」',
      '「你問當初那只箱子？公會只管簽收，不管裡面裝什麼。……去炭窯吧。」'],
    complete: ['「見到了？那就好。」', '「她跟你說什麼，不用告訴我。」'],
    objectives: [{
      type: 'talk', npc: 'margot', map: 'ferry', x: 353, y: 68, face: 0, label: '北林徑炭窯', mark: 'show',
      lines: [
        '「站在那裡就好。名冊拿出來，我看紅圈。」',
        '「……果然。畫圈的不是欠稅的人，是有魔術天賦的人。」',
        '「我是獵巫公會的審判官，瑪戈。先別急著拔刀，這件事不是公會下的命令。」',
        '「抓人要有罪狀，要有審判。這份名冊兩樣都沒有。有人穿著我們的衣服，做我們不知道的事。」',
        '「奧托那裡我會再派人去。要替我做事，就到我那裡談。」',
      ],
    }],
    rewards: { money: 1500, trust: TRUST_REWARD.quest, meets: ['margot'] },
  },
  {
    id: 'margot_ledger', trader: 'margot', requires: 'otto_circle', title: '不在編制內',
    story: [
      '渡口關卡的守軍領公會的餉，瑪戈的編制表上卻沒有這支隊伍。',
      '人從柳渡村帶走，一定會經過關卡，過關就要開押運單。瑪戈要那張單子。怎麼進去她不管，不必和他們的隊長硬拚。',
    ],
    accept: ['「我不能自己去。我一出現，單子就燒掉了。」', '「兵舍、稅務堡、囚牢，都找一遍。」'],
    complete: ['「貨物一欄寫的是件數。他們把人寫成件數。」', '「目的地是海崖港城。收件人……這個名字我聽過。」'],
    objectives: [{ type: 'retrieve', item: 'q_waybill', map: 'ferry', area: '渡口關卡的兵舍、稅務堡或囚牢',
      spots: [[337, 167], [349, 168], [369, 140], [391, 141], [396, 124], [410, 123]] }],
    rewards: { money: 3000, items: [['helm_iron', 1]], trust: TRUST_REWARD.major },
  },
  {
    id: 'margot_consignee', trader: 'margot', requires: 'margot_ledger', title: '收件人',
    story: [
      '押運單的收件人是「博爾明商會」，一個從島嶼來的火藥商，在海崖港城賣火器。',
      '瑪戈認為他有嫌疑，但審判官一走進港城，所有人都會閉嘴。你只是個來買鉛丸的傭兵，合適得多。',
      '往港城的陸路被公會封了。那些箱子怎麼去，你就怎麼去：渡口關卡最裡面的裝船碼頭，每天都有貨船開往港城。',
    ],
    accept: ['「裝船通行證，花錢買來的。帶在身上，碼頭那位騎士就不會攔你。船到港城就作廢。」', '「他在碼頭東邊的木工房訂貨箱。去問他，箱子是裝什麼用的。」', '「聽他說，記下來。別替他下結論，也別替我下。」'],
    complete: ['「你覺得他沒說謊。」', '「我也這麼覺得。這反而更麻煩。」'],
    give: [['pass_ship', 1]],
    objectives: [{ type: 'transit', map: 'ferry', exit: '往港城的貨船', to: 'harbor' }, {
      type: 'talk', npc: 'merrick', after: 0, map: 'harbor', x: 379, y: 247, face: -Math.PI / 2, label: '木工房', mark: 'show',
      lines: [
        '「買火器？訂貨箱？都不是？……別摸那個桶子，拜託。」',
        '「押運單？我看看。博爾明商會，沒錯，是我。可是柳渡村？我在那裡連一顆鉛丸都沒賣過。」',
        '「這個印不對。我的印，船帆是朝左的。」',
        '「有人拿我的名字收貨，收的還是……你說裡面是什麼？」',
        '「不行，這不行。我賣的是讓人不必怕魔術師的東西，不是這個。你來我店裡，我付錢，你幫我查。」',
      ],
    }],
    rewards: { money: 2500, trust: TRUST_REWARD.quest, meets: ['merrick'] },
  },
  {
    id: 'merrick_tag', trader: 'merrick', requires: 'margot_consignee', title: '不是我的貨',
    story: [
      '博爾明翻遍了自己的帳，找到六筆他沒收過的貨。箱子掛著他的商會標籤進港，過了一夜就不見了。',
      '港裡換標籤的人手腳很快，但總會掉一兩張。找到一張，就知道箱子原本要去哪裡。',
    ],
    accept: ['「碼頭那一排，還有那間大倉庫。貨箱都從那裡過。」', '「找到了別撕開，我要看是誰的手藝。」'],
    complete: ['「兩張疊在一起！上面是我的假印，下面這張……沒有字，只畫了一座島。」',
      '「夾層裡還掉出一片銀片。這可不是我這一行的東西。」'],
    objectives: [{ type: 'retrieve', item: 'q_tag', map: 'harbor', area: '港口碼頭或西側的大倉庫',
      spots: [[217, 269], [230, 273], [242, 271], [318, 254], [316, 247], [320, 243]] }],
    rewards: { money: 4000, items: [['ball', 40]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_token', trader: 'merrick', requires: 'merrick_tag', title: '沒有署名的銀片',
    story: [
      '符文工匠會在銀片背面刻上名號，這一片卻被人磨平了。博爾明問了一圈，隔天門縫裡多了一張紙條。',
      '紙條上寫：把東西放在漁村修網屋的北門口，一個人來。',
    ],
    accept: ['「紙條沒署名，銀片也沒署名。這些人是不是都不會寫字？」', '「銀片寄給你了。放下就好，別追上去。火種收好，那邊全是乾漁網。」'],
    complete: ['「符文商？他一直在數箱子？」', '「十七箱……我的帳上只有六筆。剩下的，用的是誰的名字？」'],
    give: [['q_token', 1]],
    objectives: [
      { type: 'plant', item: 'q_token', map: 'harbor', x: 63, y: 272, r: 2, label: '修網屋北門口', mark: 'show', time: 2, verb: '放下' },
      {
        type: 'talk', npc: 'sai', who: '來拿銀片的人', after: 0, map: 'harbor', x: 68, y: 272, face: -Math.PI / 2, label: '修網屋外', mark: 'show',
        lines: [
          '「別轉身太快。……好，是你一個人。」',
          '「銀片是我塞進標籤裡的。我想知道，會來找的是哪一種人。」',
          '「十七箱。我從入冬數到現在。白天進港，半夜上船，沒有一箱回來過。」',
          '「有一次我靠得夠近，聽見裡面有人在敲木板。」',
          '「你的臉色我看得懂。你也送過這種箱子，對吧。」',
          '「我叫賽伊，賣符文的。要買東西就來，要問事情，先讓我看看你值不值得信。」',
        ],
      },
    ],
    rewards: { money: 4000, items: [['rune_echo', 1]], trust: TRUST_REWARD.major, meets: ['sai'] },
  },

  // ---------- 支線 ----------
  {
    id: 'otto_rent', trader: 'otto', side: true, requires: 'otto_register', title: '房錢',
    story: ['地下室的房錢、藥錢和燈油，奧托一筆一筆記在帳上。', '他沒有催，只是每次都把帳本攤在你看得到的地方。'],
    accept: ['「不急。但帳不會自己變少。」'],
    complete: ['「清了。這是收據。」', '「欠錢會還的人，在這裡不多。」'],
    objectives: [{ type: 'pay', amount: 5000 }],
    rewards: { trust: TRUST_REWARD.major },
  },
  {
    id: 'otto_medicine', trader: 'otto', side: true, requires: 'otto_register', title: '常備藥',
    story: ['公會後面有間小房間，專門收容走得回來、卻站不住的人。藥櫃快空了。', '奧托從不提這間房間，只在登記簿最後一頁記著用掉幾卷繃帶。'],
    accept: ['「繃帶和治療藥劑。不急，但也別太久。」'],
    complete: ['「夠用一陣子了。」', '「這筆不記在公會帳上。你也別說出去。」'],
    objectives: [{ type: 'handover', item: 'bandage', count: 5 }, { type: 'handover', item: 'medkit', count: 2 }],
    rewards: { money: 1200, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_cleanup', trader: 'margot', side: true, requires: 'otto_circle', title: '清理門戶',
    story: ['柳渡村裡穿著獵巫者衣服的人，瑪戈一個也叫不出名字。', '她不能公開承認公會管不住自己人，所以這份委託沒有寫在紙上。'],
    accept: ['「穿這身衣服，就要守這身衣服的規矩。他們沒有。」', '「四個。不必留話。」'],
    complete: ['「我會在編制表上寫：無此人。」', '「弩矢你留著。之後還用得到。」'],
    objectives: [{ type: 'kill', count: 4, target: { faction: 'witch' }, map: 'ferry' }],
    rewards: { money: 2500, items: [['bolt', 40]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_collector', trader: 'margot', side: true, requires: 'otto_circle', title: '紅圈裡的名字',
    story: [
      '名冊上每個紅圈都有人來收。收人的叫歐德，自稱徵收官，瑪戈查遍公會名錄，沒有這個人。',
      '他只在名冊添了新名字、禮拜堂敲過鐘之後才離開關卡。村裡某處還留著一枚稅印，瑪戈要你用自己的名字把他引出來。',
    ],
    accept: ['「印在酒館、雜貨鋪或禮拜堂。名冊在村長家。寫你自己的名字，不要寫別人的。」',
      '「他的盾釘滿了稅單，正面打不穿。讓他先出手，再繞過去。」'],
    complete: ['「歐德。至少這個名字是真的。」', '「你的名字我從名冊上撕掉了。其他人的，我一個一個查。」'],
    objectives: [{ type: 'operation', op: 'ferry_collector' }],
    rewards: { money: 4000, items: [['medkit', 2]], trust: TRUST_REWARD.major },
  },
  {
    id: 'otto_minecart', trader: 'otto', side: true, requires: 'margot_ledger', needsMap: 'harbor', title: '礦車從哪裡來',
    story: [
      '海崖港城的碼頭堆著礦石，公會的帳上卻沒有一車是從陸路進城的。跑港城的車夫說，城外礦場有條礦車道一直通進山裡，另一頭是斷風山驛。',
      '山驛的公會驛站很久沒有回信了。奧托想知道那條路還通不通，也想知道是誰在用。',
    ],
    accept: ['「礦車道在港城西北邊，礦場的山口。車夫會在那裡等，你上車就好。」', '「山驛不比港城。裝備不夠，就先別去。」'],
    complete: ['「路是通的。……那就是有人一直在用，只是沒告訴公會。」', '「車夫說他還願意跑。以後你要進山，去那裡找他。」'],
    objectives: [{ type: 'transit', map: 'harbor', exit: '往山驛的礦車道', to: 'windpass' }],
    rewards: { money: 3000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_demo', trader: 'merrick', side: true, requires: 'margot_consignee', title: '現場示範',
    story: ['港城的買家還在觀望，嫌火器又吵又慢，不如一把好弩。', '博爾明說，與其跟他們講道理，不如讓他們親耳聽見。但示範的人要是死了，生意也就跟著死了。'],
    accept: ['「六聲，六個，然後走著離開港城。」', '「一定要走著離開！客人會盯著看。」'],
    complete: ['「你聽見了嗎？今天早上門口排了隊！」', '「鐵芯彈本來不賣外人的。你算自己人。」'],
    objectives: [{ type: 'kill', count: 6, weapon: { kind: 'gun' }, map: 'harbor', mode: 'raid' }],
    rewards: { money: 3500, trust: TRUST_REWARD.quest, goods: gunAmmo('_ap') },
  },
];
export const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

/** 目標需要的數量（地點、道具、對話 = 1） */
export const objNeed = (o) => (o.type === 'pay' ? o.amount : o.type === 'kill' || o.type === 'handover' ? o.count : 1);
/** 交付時從倉庫扣物品的目標 */
export const fromStash = (o) => o.type === 'handover' || o.type === 'retrieve';
/** 目標開放了沒；isDone(序號) 回傳那個目標達成了沒 */
export const objOpen = (o, isDone) => o.after == null || isDone(o.after);
