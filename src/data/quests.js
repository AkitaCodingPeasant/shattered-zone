import { TRUST_REWARD } from './traders.js';
import { gunAmmo } from './ammo.js';

/**
 * 任務（跟商人掛勾）。進度存在 save.quests[id] = { state: 'active' | 'done', prog: [每個目標的進度] }，
 * 沒有紀錄 = 還沒接（前置完成才會出現在商人的任務列表）。
 *
 * 欄位：
 *   trader    委託的商人 id（traders.js）
 *   requires  前置任務 id（完成後才能接；null = 一開始就能接；陣列 = 每一個都要完成）
 *   needsMap  這張地圖開放後才能接（地圖 id，可和 requires 並用；不填 = 不限）
 *   side      true = 支線（不填 = 主線）。只給任務線檢視（/quests.html）分類，不影響遊戲
 *   story     委託頁面的劇情段落。story、accept、complete 可以寫 {名字}、{稱呼}（playerName.js）
 *   accept / complete  接受、交付時商人說的話（兩三句）
 *   give      接受時寄到信箱的物品 [[物品 id, 數量]]。任務物品遺失了可以在委託頁面重寄；一般物品（測試用的武器、彈藥）就是送玩家的，不重寄。通行證（items.js 的 pass）配合 transit 目標
 *   rewards   { money 直接入帳, items 寄到信箱 [[物品 id, 數量]],
 *               trust 委託商人的信任（標準值見 traders.js 的 TRUST_REWARD）, goods 開放的貨 [物品 id]（traders.js 的 QUEST_GOODS，或讓看信任等級的貨提早開放）,
 *               meets 認識的商人 [商人 id], maps 開放的地圖 [地圖 id] }
 *               會開放地圖或商人的任務，目標只能在已經開放的地圖（或同一個任務的 transit 會開放的地圖），也不要求打 Boss
 *   objectives 目標清單，type：
 *     handover  上交物品 { item, count }：交付時從倉庫扣（不看身上、不看倉庫裡背包的內容）。任務道具（items.js 的 quest）放在身上也能交付
 *     pay       付錢 { amount }：交付時從帳上扣
 *     retrieve  帶出道具 { item, map, spots: [[x, y]…], area }：任務進行中、手上還沒有這件道具時，進戰局才隨機出現在
 *                 其中一個候選點（格；可以在桌面上）。交付時從倉庫或身上扣。area 是說明文字裡的大概區域，候選點不會標在地圖上。
 *                 道具要設 noVault（items.js）。陣亡弄丟了，下一局會再出現
 *     talk      和任務 NPC 說話 { map, x, y, face 面向（弧度，0 = 南、π/2 = 東）, npc（questNpcs.js 的代號）, who 說明裡的稱呼（不填 = 名字）,
 *                 label, mark, item 要交給對方的任務物品（不填 = 只說話，說完就消耗掉）, lines: [台詞…] }：靠近按 E 逐句往下，說完才算；走遠或受傷會中斷，要重新說。
 *                 NPC 只有玩家看得到，不會受傷、不擋路也不擋子彈，目標開放時才出現
 *     visit     到達地點 { map, x, y, r 半徑（格）, label, mark }
 *     plant     到地點安裝物品 { map, x, y, r, label, mark, item, time 按住 E 幾秒, verb 動詞（不填 = 安裝） }：安裝後物品消耗掉
 *     transit   從轉移撤離點離開 { map, exit 撤離點名稱, to 目的地地圖, arrival }：達成時永久開放目的地（撤離點見 maps/index.js）。
 *               arrival：抵達時播的演出 id（cutscenes.js，要填 sim），當下就認識 rewards.meets 的商人，播完直接回倉庫，不顯示結算
 *     operation 完成特殊行動 { op 行動 id（operations.js）}：接了任務行動才開放，任務完成後永久開放
 *     kill      擊殺 { count, target, weapon, map, mode }
 *                 target：{ faction 陣營 id（factions.js）} 或 { boss Boss id }；不填 = 任何敵人
 *                 weapon：{ kind 武器種類 gun／bow／xbow／melee } 或 { id 武器 id }；不填 = 任何武器（符文、刻印的魔法傷害不算武器）
 *                 map：只算這張地圖（不填 = 任何地圖）
 *   after     目標序號（從 0 起）：那個目標達成後，這個目標才開放（visit、plant、talk、operation 用）
 *   進度模式 mode（kill 用，預設 normal）：
 *     normal  一般：死了也算
 *     raid    單局並撤離：同一局達成並成功撤離才算，否則下一局從 0 開始
 *     streak  不陣亡連續：跨局累計，沒有撤離就歸 0；達成的那一刻就算完成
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
    rewards: { money: 500, items: [['kit_basic', 2]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_road', trader: 'otto', requires: 'otto_register', title: '送貨的路',
    story: ['公會每十天送一車鹽和藥到柳渡村。這個月的兩車都沒到，車夫是走路回來的。'],
    accept: ['「公會不選邊，但貨要送得到。」', '「劫掠民多半是逃兵，還有田被燒掉的人。我知道他們餓，村裡的人也餓。」'],
    complete: ['「車過去了，沒人攔。」', '「封鎖以前，那條路連小孩都敢走。」'],
    objectives: [{ type: 'kill', count: 5, target: { faction: 'raider' }, map: 'ferry' }],
    rewards: { money: 750, items: [['kit_fine', 1]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_doors', trader: 'otto', requires: 'otto_road', title: '挨家挨戶',
    story: ['車到了，村裡卻沒人敢出來領。奧托把藥分成三包，寫上門牌。'],
    accept: ['「敲門沒人會開，放著就好。」', '「別拿錯，西田那包是給孩子的。」'],
    complete: ['「三戶都收到了。有人在門口留了一籃蛋，算是藥錢。」', '「能走的三個月前就走了。留下來的，不是走不動，就是捨不得那幾畝田。」'],
    give: [['q_medpack', 3]],
    objectives: [
      { type: 'plant', item: 'q_medpack', map: 'ferry', x: 53, y: 171, r: 3, label: '西田農舍門口', mark: 'show', time: 2, verb: '放下' },
      { type: 'plant', item: 'q_medpack', map: 'ferry', x: 168, y: 178, r: 3, label: '連棟民宅門口', mark: 'show', time: 2, verb: '放下' },
      { type: 'plant', item: 'q_medpack', map: 'ferry', x: 199, y: 210, r: 3, label: '水磨坊門口', mark: 'show', time: 2, verb: '放下' },
    ],
    rewards: { money: 1000, items: [['bag_hunter', 1]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_kiln', trader: 'otto', requires: 'otto_doors', title: '炭窯的客人',
    story: ['有人把一封信和一枚銀幣塞進公會門縫，收件地址只寫「北林徑，炭窯」。'],
    accept: ['「收了錢就要送到，信裡寫什麼不關我們的事。」', '「她是獵巫公會的人。別緊張，她只是一個人。」'],
    complete: ['「送到了？好。」', '「公會誰的信都送。哪天只送一邊的，另一邊就會來燒房子。」'],
    objectives: [{
      type: 'talk', npc: 'margot', who: '收信的人', map: 'ferry', x: 353, y: 68, face: 0, label: '北林徑炭窯', mark: 'show',
      lines: [
        '「把手放在我看得到的地方。……冒險者公會的？那可以放下了。」',
        '「我叫瑪戈，獵巫公會的審判官。說是審判官，其實就是到處問話、寫報告。」',
        '「外面那些穿紅衣服的不歸我管。他們要打你，我也攔不住。」',
        '「你送信，不拆信，也不多問。這種人現在很難找。」',
        '「回去跟奧托說信收到了。之後有事，我會直接找你。」',
      ],
    }],
    rewards: { money: 750, trust: TRUST_REWARD.quest, meets: ['margot'] },
  },
  {
    id: 'otto_ship', trader: 'otto', requires: 'otto_kiln', title: '遲到的船',
    story: [
      '公會在海崖港城訂的鹽和藥還沒到。賣家叫博爾明，從島嶼來的商人，連著三封信都沒有回。',
      '陸路封了，海路也封了，只剩一條貨船還有人放行，停在渡口關卡最裡面的碼頭。',
    ],
    accept: ['「裝船通行證。帶在身上，關卡裡的守軍就不會攔你。」', '「你別先動手，他們就不會動手。船到港城，證件就作廢了。」', '「找到博爾明，問他公會的貨什麼時候出。」'],
    complete: ['「鹽到了，藥也到了。村裡這個月過得去。」', '「博爾明話很多，不過帳算得清楚。這種人可以做生意。」'],
    give: [['pass_ship', 1]],
    objectives: [{ type: 'transit', map: 'ferry', exit: '往港城的貨船', to: 'harbor', arrival: 'meet_merrick' }],
    rewards: { money: 1250, trust: TRUST_REWARD.quest, meets: ['merrick'] },
  },
  {
    id: 'otto_planks', trader: 'otto', requires: 'otto_ship', title: '修船的料',
    story: ['載你去港城的那條貨船，回程撞破了船底，一路舀水才開回來。鹽和藥都靠它，奧托要先把它補好。'],
    accept: ['「木板補船底，燈油給夜裡掛的燈。」', '「船夫不收錢。這年頭，錢補不了洞。」'],
    complete: ['「夠了。他說兩天就能補好。」', '「船上有你的位子。不過關卡的人只認證件，下次要自己想辦法過去。」'],
    objectives: [{ type: 'handover', item: 'planks', count: 2 }, { type: 'handover', item: 'lamp_oil', count: 2 }],
    rewards: { money: 750, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_mix', trader: 'merrick', requires: 'otto_ship', title: '配料',
    story: ['博爾明的火藥都是從島上運來的。海路一封，庫存只剩下幾桶，他打算自己配。'],
    accept: ['「硫磺、硝石，再加木炭。就這三樣，我家鄉的小孩都會背！」', '「這裡的人半年前還沒見過火藥呢。現在人人都想要一把槍。」'],
    complete: ['「成色不錯！來，退後兩步。……再退兩步。」', '「沒炸。很好，可以賣了。」'],
    objectives: [{ type: 'handover', item: 'sulfur', count: 3 }, { type: 'handover', item: 'saltpeter', count: 3 }],
    rewards: { money: 1500, items: [['ball', 40]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_satchel', trader: 'margot', requires: 'otto_kiln', title: '被搶的公文袋',
    story: [
      '瑪戈的信差在柳渡村被劫掠民攔下，人逃了，公文袋沒帶走。',
      '她請過附近的獵巫部隊幫忙，三支隊伍都說這不歸他們管。',
    ],
    accept: ['「裡面是三個月份的報告。對他們只能拿來生火，對我不是。」', '「曼斯頓禁止魔術，獵巫公會負責抓人。抓了誰、為什麼抓，總要有人寫下來。」'],
    complete: ['「一張都沒少，只是沾了酒。」', '「城牆倒了以後，每支部隊收到的命令都不一樣。我連蠟燭都得自己買。」'],
    objectives: [{ type: 'retrieve', item: 'q_satchel', map: 'ferry', area: '柳渡下村的酒館、鐵匠鋪或雜貨鋪',
      spots: [[165, 125], [170, 125], [177, 129], [126, 165], [129, 165], [131, 131], [146, 131]] }],
    rewards: { money: 1250, items: [['helm_iron', 1]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_sample', trader: 'merrick', requires: 'merrick_mix', title: '樣品',
    story: ['槍壞了要有人修。博爾明想找柳渡村的老鐵匠合作，先送一小包火藥給他試試。'],
    accept: ['「告訴他，學會修槍，一輩子不愁吃穿！」', '「兩國越緊張，生意越好。難聽，但是實話。你不也是靠這個吃飯嗎？」'],
    complete: ['「退回來了？還附了一張紙條？」', '「『我打了四十年的犁，不打這個。』……唉，老人家。」', '「算了，紙條我留著。字寫得挺好看的。」'],
    give: [['q_powder', 1]],
    objectives: [{ type: 'plant', item: 'q_powder', map: 'ferry', x: 131, y: 138, r: 3, label: '鐵匠鋪門口', mark: 'show', time: 2, verb: '放下' }],
    rewards: { money: 1750, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_guest', trader: 'merrick', requires: 'merrick_sample', title: '不留名的客人',
    story: ['有位客人每個月訂一盒空白銀片，先付錢，從不留名字，也從不進店裡。'],
    accept: ['「放門口，敲兩下，站遠一點。這是客人的規矩。」', '「盒子裡是銀片。空白的，合法！刻了字以後就不關我的事了。」'],
    complete: ['「見到人了？長什麼樣子？……不不不，別告訴我！」', '「帳上我就寫『修網的』。這樣查帳的時候，大家都好睡。」'],
    give: [['q_box', 1]],
    objectives: [
      { type: 'plant', item: 'q_box', map: 'harbor', x: 63, y: 272, r: 2, label: '修網屋北門口', mark: 'show', time: 2, verb: '放下' },
      {
        type: 'talk', npc: 'sai', who: '來拿貨的人', after: 0, map: 'harbor', x: 68, y: 272, face: -Math.PI / 2, label: '修網屋外', mark: 'show',
        lines: [
          '「站在那裡就好。……你不是平常那個人。」',
          '「博爾明換人也不先說一聲。算了，至少你沒有打開盒子。」',
          '「刻了符文的銀片，獵巫者看到就抓。所以我不進店，也不留名字。」',
          '「叫我賽伊。想買符文就來找我，別在街上問。」',
          '「你沒見過我。下次見面，也要當作第一次。」',
        ],
      },
    ],
    rewards: { money: 2000, items: [['rune_echo', 1]], trust: TRUST_REWARD.quest, meets: ['sai'] },
  },

  {
    id: 'otto_minecart', trader: 'otto', requires: 'otto_ship', needsMap: 'harbor', title: '山上的回信',
    story: [
      '公會在斷風山驛有間驛站，山路封了以後，兩個月沒有回信。',
      '港城的車夫說，城外礦場還有礦車進山，運礦石，也順便載人。',
    ],
    accept: ['「出港城往西北走，到礦場的山口。跟車夫報公會的名字，他會載你。」', '「山上比港城難應付。裝備不夠，就先別去。」'],
    complete: ['「路是通的。那信就能照送了。」', '「車夫說，驛站的人上個月還拿兩袋馬鈴薯跟他換煤。還會討價還價，就是沒事。」'],
    objectives: [{ type: 'transit', map: 'harbor', exit: '往山驛的礦車道', to: 'windpass' }],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },

  // ---------- 主線：三條同時進行，各自走完後由「交貨夜」匯合（還沒做，見 docs/story.md）----------
  // 路（奧托）
  {
    id: 'otto_chairs', trader: 'otto', requires: 'otto_planks', title: '空椅子',
    story: ['送藥的車夫又跑了一趟柳渡村，三包藥原封不動帶了回來。', '上次去，還有人在門口留下一籃蛋。'],
    accept: ['「三戶都沒人應門。車夫說，窗子裡的桌椅還擺得好好的。」', '「去看一眼。人要是搬走了，我就把門牌劃掉。」'],
    complete: ['「出得去的人，總會寫信回來。全村的信都是我在收。」', '「一封都沒有。」', '「門牌先不劃。」'],
    objectives: [
      { type: 'visit', map: 'ferry', x: 56, y: 166, r: 4, label: '西田農舍', mark: 'show' },
      { type: 'visit', map: 'ferry', x: 169, y: 172, r: 3, label: '連棟民宅', mark: 'show' },
      { type: 'visit', map: 'ferry', x: 201, y: 204, r: 4, label: '水磨坊', mark: 'show' },
      {
        type: 'talk', npc: 'oldneighbour', map: 'ferry', x: 159, y: 171, face: 0, label: '連棟民宅西側', mark: 'show',
        lines: [
          '「找隔壁的？別敲了。一家人都走了，夜裡走的。」',
          '「他們交了申請，要出去的那種。沒幾天就有人來接，還有馬車坐呢。」',
          '「西田那家也是，磨坊那個也是。運氣真好。」',
          '「磨坊那個走了可惜。大旱那年，溪都見底了，就他家的磨照樣轉。」',
          '「……就是走得急。湯還在桌上，是我幫他們倒掉的。」',
        ],
      },
    ],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_recipient', trader: 'otto', requires: 'otto_chairs', title: '收件人',
    story: ['三戶人離開前，都在公會留了轉信地址。奧托對了一遍，三張寫的是同一個門牌。'],
    accept: ['「在港城，叫貨運代辦。三戶人總不會擠在同一間屋子裡。」', '「這封信隨便寫的，裡面只問一句平安。看誰來收。」'],
    complete: ['「七件。」', '「那三戶，正好七個人。」', '「信先放我這裡。山上我有認識的人，我來問。」'],
    give: [['q_askletter', 1]],
    objectives: [{
      type: 'talk', npc: 'freightclerk', item: 'q_askletter', map: 'harbor', x: 599, y: 211, face: -Math.PI / 2, label: '貨運代辦', mark: 'show',
      lines: [
        '「收信？這裡只收貨。」',
        '「柳渡村來的……有，前幾天到的。七件。」',
        '「沒在港城停，換了馬就往山上去了。」',
        '「我只管件數。單子上沒有別的欄位。」',
      ],
    }],
    rewards: { money: 2000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_mountain', trader: 'otto', requires: ['otto_recipient', 'otto_minecart'], title: '山裡的收件人',
    story: ['驛站回信了。那幾天有蓋著布的馬車經過，沒有停，一路往獵團的地盤去。'],
    accept: ['「驛站的人只看到車過去。再往裡走，就要問獵團了。」', '「信交給守長屋的獵人。我替他寄過幾次東西。」', '「別動手。他們不收帝國人的信，但會收我的。」'],
    complete: ['「所以門會開，只是不為我們開。」', '「有人手上有真的通行證。」', '「哪天你弄到一張，先拿來給我看。」'],
    give: [['q_huntletter', 1]],
    objectives: [{
      type: 'talk', npc: 'lodgehunter', item: 'q_huntletter', map: 'windpass', x: 507, y: 38, face: 0, label: '獵團冬營長屋', mark: 'show',
      lines: [
        '「櫃檯那個老頭的信？……拿來。」',
        '「蓋布的車，看過三次，都往舊關去。」',
        '「舊關封著，連我們都過不去。他們的車一到，門就開了。」',
        '「進去的時候很重，出來的時候很輕。」',
        '「首領不見外人。你回去吧。」',
      ],
    }],
    rewards: { money: 3000, trust: TRUST_REWARD.major },
  },
  // 人（瑪戈）
  {
    id: 'margot_passes', trader: 'margot', requires: 'margot_satchel', title: '假通行證',
    story: ['公文袋找回來以後，瑪戈把三個月的報告重讀了一遍。', '其中兩份各附了一張沒收來的通行證，編號一模一樣。'],
    accept: ['「印是對的，紙也是對的。但同一個編號，不該有兩張。」', '「證件是渡口關卡發的。我去問過，他們說這不歸我管。」', '「每發一張都要留存根。替我拿回來。」'],
    complete: ['「存根上只有一張。另一張是假的，蓋的卻是真的印。」', '「所以做假證的人不在外面，就坐在關卡裡。」', '「想買一張離開的話，先別急。你分不出來，我也分不出來。」'],
    objectives: [{ type: 'retrieve', item: 'q_stubs', map: 'ferry', area: '渡口關卡稅務堡的檔案室', spots: [[372, 140], [369, 140], [374, 136], [381, 137]] }],
    rewards: { money: 2000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_hush', trader: 'margot', requires: 'margot_passes', needsMap: 'harbor', title: '封口費',
    story: ['瑪戈查了關卡書記官的薪水。他一個月領四十，上個月卻買了一匹馬。'],
    accept: ['「錢不是關卡給的。他每個月搭船去一趟港城，到碼頭管理所領。」', '「收錢就要簽收。把付款單拿回來。」'],
    complete: ['「證件的錢，我料到了。最後這筆不是。」', '「河灣，四個人。沒有報告，也沒有人報案。」', '「……你認得這個日期。」', '「我不問。哪天你想說，再來找我。」'],
    objectives: [{ type: 'retrieve', item: 'q_payslip', map: 'harbor', area: '南岸倉庫街的碼頭管理所', spots: [[336, 324], [333, 325], [342, 325], [344, 328]] }],
    rewards: { money: 2000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_collector', trader: 'margot', requires: 'margot_hush', title: '買路錢',
    story: ['收申請的人叫歐德，稅務堡的徵收官。有些名字他會畫上紅圈，親自去接。'],
    accept: [
      '「申請書的最後一欄，你念給我聽。」',
      '「『會施術者優先放行，據實填寫，概不追究。』……公會沒有這種規定。」',
      '「填了『會』的人，名字就會被圈起來。你去圈一個自己的，他就會來。」',
      '「我沒有人手可以派。你可以不去。」',
    ],
    complete: ['「公會抓到魔術師，從來不留活口。這不光彩，但這是規矩。」', '「他們卻要活的。」', '「{名字}。名冊上有你的名字了，我這裡也有。」'],
    objectives: [{ type: 'operation', op: 'ferry_collector' }],
    rewards: { money: 3000, trust: TRUST_REWARD.major },
  },
  // 貨（博爾明、賽伊）
  {
    id: 'merrick_forty', trader: 'merrick', requires: 'merrick_guest', title: '不是我的貨',
    story: ['裝貨區的人來收倉租，一收就是四十箱。', '博爾明說，他這輩子沒租過那麼多。'],
    accept: ['「四十箱！蓋的還是我的印！我有四十箱貨的話，早就賣掉了！」', '「去貨棚撕一張標籤回來。我倒要看看，是誰冒充我！」'],
    complete: ['「假的！船帆畫反了，這船開得出去才有鬼！」', '「底下還貼著一張……圓圈裡一支往下的箭。沒見過這家商號。」', '「倉租我先付了。……別這樣看我，做生意總有這種事。」'],
    objectives: [{ type: 'retrieve', item: 'q_tag', map: 'harbor', area: '裝貨區的三座貨棚', spots: [[581, 285], [586, 288], [585, 314], [578, 315], [583, 334], [587, 336]] }],
    rewards: { money: 2000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_unsigned', trader: 'sai', requires: 'merrick_forty', title: '沒有署名的銀片',
    story: ['博爾明把標籤上的記號描了一份，到處問人。賽伊看了一眼，就把紙燒了。'],
    accept: ['「這個記號，我見過一次。」', '「造船廠的木工房，有人寄賣一枚銀片。一直沒人買，因為沒人看得懂。」', '「拿來給我。路上別給人看。」'],
    complete: ['「刻得太深，銀片承受不住。這只是拿來練習的。」', '「銀很粗，不是港城的。山上的礦才出這種。」', '「這刻工……像我哥哥。他失蹤很久了。」', '「別告訴博爾明。他會拿去當招牌。」'],
    objectives: [{ type: 'retrieve', item: 'q_token', map: 'harbor', area: '倉庫與造船廠的木工房', spots: [[373, 245], [374, 248], [378, 247]] }],
    rewards: { money: 2000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_ore', trader: 'sai', requires: ['sai_unsigned', 'otto_minecart'], title: '礦石的去向',
    story: ['有輛礦車翻在山驛的路邊，車上的粗銀撒了一地，好幾天了，沒有人撿。'],
    accept: ['「沒有人撿，是因為他們知道那是誰的。」', '「車身上有編號，記下來。」', '「再去港城的裝貨區，找同一個編號。」'],
    complete: ['「同一個編號。銀從山上下來，進了貨棚，就沒有再出來。」', '「四十箱，不是要賣的。是在等人來拿。」', '「哪天來拿，我會打聽到。」', '「到時候我也去。」'],
    objectives: [
      { type: 'visit', map: 'windpass', x: 333, y: 353, r: 4, label: '翻覆的礦車', mark: 'show' },
      { type: 'visit', after: 0, map: 'harbor', x: 585, y: 334, r: 3, label: '編號相同的貨箱', mark: 'show' },
    ],
    rewards: { money: 3500, trust: TRUST_REWARD.major },
  },

  // ---------- 支線 ----------
  {
    id: 'otto_rent', trader: 'otto', side: true, requires: 'otto_register', title: '房錢',
    story: ['地下室的房錢、藥錢和燈油，奧托一筆一筆記在帳上。', '他沒有催，只是每次都把帳本攤在你看得到的地方。'],
    accept: ['「不急。但帳不會自己變少。」'],
    complete: ['「清了。這是收據。」', '「欠錢會還的人，在這裡不多。」'],
    objectives: [{ type: 'pay', amount: 5000 }],
    rewards: { trust: TRUST_REWARD.minor },
  },
  {
    id: 'otto_medicine', trader: 'otto', side: true, requires: 'otto_register', title: '常備藥',
    story: ['公會後面有間小房間，專門收容走得回來、卻站不住的人。藥櫃快空了。', '奧托從不提這間房間，只在登記簿最後一頁記著用掉幾卷繃帶。'],
    accept: ['「布包和精製藥包，要沒拆過的。不急，但也別太久。」'],
    complete: ['「夠用一陣子了。」', '「這筆不記在公會帳上。你也別說出去。」'],
    objectives: [{ type: 'handover', item: 'kit_basic', count: 3 }, { type: 'handover', item: 'kit_fine', count: 1 }],
    rewards: { money: 600, trust: TRUST_REWARD.minor },
  },
  {
    id: 'margot_cleanup', trader: 'margot', side: true, requires: 'margot_satchel', title: '清理門戶',
    story: ['下村石橋有一隊獵巫者攔路收錢，但公會沒有這種稅。瑪戈查過編制，沒有一支部隊承認他們。', '她寫了報告，回信要她自己看著辦。'],
    accept: ['「我沒有權力撤他們，也沒有權力抓他們。我只有一點經費。」', '「先說清楚，其他獵巫者看到你動手，不會管你是替誰做的。」'],
    complete: ['「橋上沒人收錢了。報告我照實寫：來歷不明，已排除。」', '「村民以為是公會派人來管的。……就讓他們這樣想吧。」'],
    objectives: [{ type: 'kill', count: 4, target: { faction: 'witch' }, map: 'ferry' }],
    rewards: { money: 1250, items: [['bolt', 40]], trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_demo', trader: 'merrick', side: true, requires: 'otto_ship', title: '現場示範',
    story: ['港城的買家還在觀望，嫌火器又吵又慢，不如一把好弩。', '博爾明說，與其跟他們講道理，不如讓他們親耳聽見。但示範的人要是死了，生意也就跟著死了。'],
    accept: ['「六聲，六個，然後走著離開港城。」', '「一定要走著離開！客人會盯著看。」'],
    complete: ['「你聽見了嗎？今天早上門口排了隊！」', '「鐵芯彈本來不賣外人的。你算自己人。」'],
    objectives: [{ type: 'kill', count: 6, weapon: { kind: 'gun' }, map: 'harbor', mode: 'raid' }],
    rewards: { money: 1750, trust: TRUST_REWARD.quest, goods: gunAmmo('_ap') },
  },
  // ---------- 支線：測試武器（give 的武器做完就送玩家，弄丟不重寄，所以只用委託人信任 1、2 級就有賣的）----------
  {
    id: 'otto_rentgun', trader: 'otto', side: true, requires: 'otto_register', title: '抵房錢的火槍',
    story: ['有個房客付不出房錢，把一把火槍留在櫃檯上就走了。'],
    accept: ['「有人拿這把槍抵房錢。我不知道該怎麼記帳。」', '「你拿去用。會響，就算他付過了。」'],
    complete: ['「會響？那就記一個月。」', '「槍你留著。公會的牆上不掛這種東西。」'],
    give: [['militiagun', 1], ['ball', 40]],
    objectives: [{ type: 'kill', count: 4, weapon: { id: 'militiagun' }, map: 'ferry' }],
    rewards: { money: 500, trust: TRUST_REWARD.minor },
  },
  {
    id: 'otto_pitchfork', trader: 'otto', side: true, requires: 'otto_register', title: '巡守隊的草叉',
    story: ['柳渡村的人受夠了劫掠民，打算自己輪流守夜。'],
    accept: ['「村民想組巡守隊，手邊只有草叉。他們問我夠不夠用。」', '「我不想用猜的。」'],
    complete: ['「夠用，但要靠得很近。……我會叫他們守在門後就好。」', '「草叉上的血擦一下，他們明天還要叉草。」'],
    give: [['pitchfork', 1]],
    objectives: [{ type: 'kill', count: 3, target: { faction: 'raider' }, weapon: { id: 'pitchfork' }, map: 'ferry' }],
    rewards: { money: 500, trust: TRUST_REWARD.minor },
  },
  {
    id: 'merrick_double', trader: 'merrick', side: true, requires: 'otto_ship', title: '雙管的脾氣',
    story: ['博爾明進了一批雙管獵槍。買家都問同一句話：有沒有人用過？'],
    accept: ['「兩根管子，兩次機會！買一把的錢，買兩次後悔的機會！」', '「先幫我試試。客人問起來，我總要說有人用過。」'],
    complete: ['「手還在？兩隻都在？太好了！」', '「我這就去寫牌子：『傭兵親自試用，手腳齊全』。」'],
    give: [['doublebarrel', 1], ['shot', 40]],
    objectives: [{ type: 'kill', count: 6, weapon: { id: 'doublebarrel' }, map: 'harbor' }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_boatgun', trader: 'merrick', side: true, requires: 'merrick_double', title: '甲板上的老傢伙',
    story: ['船用喇叭槍在島上賣了二十年，還沒有人在陸地上買過。'],
    accept: ['「我家鄉的船上都掛一把。海盜一靠過來，砰！甲板就乾淨了。」', '「陸地上好不好用，我也想知道。記得走著回來告訴我！」'],
    complete: ['「陸地上也乾淨！哈！」', '「我第一次出海時，船長就是拿這種槍開飯的。全船沒有人敢遲到。」'],
    give: [['boatgun', 1], ['shot', 40]],
    objectives: [{ type: 'kill', count: 8, weapon: { id: 'boatgun' }, map: 'harbor', mode: 'raid' }],
    rewards: { money: 1250, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_evidence', trader: 'margot', side: true, requires: 'otto_ship', title: '證物櫃裡的弩',
    story: ['瑪戈的證物櫃裡有一把沒收來的雙臂手弩。報告的「危險程度」那一欄，空了一個月。'],
    accept: ['「沒收來的。報告要寫它有多危險，但沒有人肯告訴我。」', '「你用過之後，照實說就好。」'],
    complete: ['「比我想的危險。我會寫進去。」', '「照規定要銷毀。……表格上只問有沒有離開證物櫃，它離開了。」'],
    give: [['twinhandxbow', 1], ['bolt', 40]],
    objectives: [{ type: 'kill', count: 5, target: { faction: 'raider' }, weapon: { id: 'twinhandxbow' }, map: 'harbor' }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest, goods: ['bolt_bodkin'] },
  },
  {
    id: 'sai_quiet', trader: 'sai', side: true, requires: 'merrick_guest', title: '安靜的東西',
    story: ['賽伊把一根細長的鐵錐放在桌上，沒有說價錢。'],
    accept: ['「槍聲會引來人。這個不會。」', '「去找穿紅衣服的。他們的胸甲擋得住刀，擋不住這個。」'],
    complete: ['「三個，沒有人喊出聲。」', '「留著吧。我不收用過的東西。」'],
    give: [['stiletto', 1]],
    objectives: [{ type: 'kill', count: 3, target: { faction: 'witch' }, weapon: { id: 'stiletto' }, map: 'harbor' }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  // ---------- 支線：清剿 ----------
  {
    id: 'otto_empty', trader: 'otto', side: true, requires: 'otto_minecart', title: '空車回程',
    story: ['公會的馬車又開始往山驛跑，但沒有一趟是完整回來的。'],
    accept: ['「馬車上山是滿的，下山是空的。中間那段路，有人替我們卸貨。」', '「他們沒付運費。」'],
    complete: ['「今天的車滿著上去，也滿著下來。」', '「下來的是要搬走的人。山上能住的地方越來越少了。」'],
    objectives: [{ type: 'kill', count: 8, target: { faction: 'raider' }, map: 'windpass' }],
    rewards: { money: 1750, trust: TRUST_REWARD.minor },
  },
  {
    id: 'merrick_queue', trader: 'merrick', side: true, requires: 'otto_ship', title: '排隊的規矩',
    story: ['港城的劫掠民發現，要搶錢，守在火器店門口最快。'],
    accept: ['「客人排隊排到一半，被搶了！錢還沒到我手上，就被搶了！」', '「我不在乎他們搶誰，等我收完錢再搶啊！」'],
    complete: ['「今天隊伍排到街角，一個也沒少！」', '「我本來想賣槍給他們自保。後來想想，那隊伍就不用排了。」'],
    objectives: [{ type: 'kill', count: 8, target: { faction: 'raider' }, map: 'harbor' }],
    rewards: { money: 1250, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_stalls', trader: 'margot', side: true, requires: 'margot_cleanup', title: '沒有執照的攤子',
    story: ['港城的黑商把符文擺在魚攤底下賣，問價的人比買魚的還多。'],
    accept: ['「符文買賣是重罪。買的人只是想治病、想點燈，賣的人很清楚自己在賣什麼。」', '「我只管賣的人。」'],
    complete: ['「攤子收了。過幾天，會在另一條街再擺出來。」', '「你沒有問我為什麼還要抓。謝謝。」'],
    objectives: [{ type: 'kill', count: 6, target: { faction: 'merchant' }, map: 'harbor' }],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_patrol', trader: 'sai', side: true, requires: 'merrick_guest', title: '多出來的巡邏',
    story: ['城堡最近多派了一班獵巫者進城。賽伊的客人都躲回家了。'],
    accept: ['「城堡那邊的巡邏多了一班。客人不敢上門。」', '「不用全部。少一班就好。」'],
    complete: ['「客人回來了。」', '「他們很快會補人。沒關係，我只需要這幾天。」'],
    objectives: [{ type: 'kill', count: 6, target: { faction: 'witch' }, map: 'harbor' }],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },
  // ---------- 支線：跑腿 ----------
  {
    id: 'otto_missing', trader: 'otto', side: true, requires: 'otto_register', title: '沒回來的人',
    story: ['公會的登記牌一人一塊，回來時要掛回牆上。牆上有一個釘子空了十二天。'],
    accept: ['「他去伐木場找活，十二天了。登記牌應該還在他身上。」', '「人不用帶回來。牌子要。」'],
    complete: ['「……是他。」', '「名字我會劃掉。床位空出來了，明天就有人來問。」'],
    objectives: [{ type: 'retrieve', item: 'q_nameplate', map: 'ferry', area: '燒毀伐木場', spots: [[279, 50], [293, 46], [306, 52], [304, 61], [275, 61]] }],
    rewards: { money: 750, trust: TRUST_REWARD.minor },
  },
  {
    id: 'otto_letters', trader: 'otto', side: true, requires: 'otto_minecart', title: '驛站的信',
    story: ['山路不通的兩個月，寄往山驛的信都堆在公會的櫃檯底下。'],
    accept: ['「積了兩個月的信。大半是問人還在不在。」', '「放在驛館就好，他們自己會分。」'],
    complete: ['「收到了？那今晚山上會有很多人睡不著。」', '「也有幾封不會有人領。那些先放著。」'],
    give: [['q_letters', 1]],
    objectives: [{ type: 'plant', item: 'q_letters', map: 'windpass', x: 223, y: 153, r: 3, label: '驛館大廳', mark: 'show', time: 2, verb: '放下' }],
    rewards: { money: 1750, trust: TRUST_REWARD.minor },
  },
  {
    id: 'margot_witness', trader: 'margot', side: true, requires: 'otto_ship', title: '守燈人的證詞',
    story: ['港城的燈塔村送來一份檢舉，說村裡有人半夜使用魔術。'],
    accept: ['「有人檢舉鄰居是魔術師，說他家半夜會發光。」', '「去聽他說。不用替我判斷，記下來就好。」'],
    complete: ['「所以是兩條魚。」', '「我一個月收到四十份檢舉。這份算是寫得誠實的。」'],
    objectives: [{
      type: 'talk', npc: 'lightkeeper', map: 'harbor', x: 645, y: 357, face: 0, label: '燈塔村守燈人家', mark: 'show',
      lines: ['「我親眼看到的！三更半夜，窗戶是亮的！」', '「哪個正常人半夜不睡覺？……我不算，我守燈。」', '「他還欠我兩條魚。這也要寫進去。」'],
    }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_accounts', trader: 'margot', side: true, requires: 'margot_satchel', title: '兩份證詞',
    story: [
      '城牆倒塌的原因，瑪戈問了十一個人，得到十一種說法。',
      '還有兩個人躲在柳渡村養傷，沒有人去問過：一個是城牆上的守軍，一個是格森斯的獵人。',
    ],
    accept: ['「一個住車馬驛，一個躲在北邊的獵人小屋。別讓他們知道對方也在村裡。」', '「照他們說的記，不用幫他們圓。」'],
    complete: ['「兩個人都很肯定，兩個人都沒看見。」', '「我把兩份釘在一起。哪天有人想看，就會一起看到。」'],
    objectives: [
      {
        type: 'talk', npc: 'wallguard', map: 'ferry', x: 300, y: 133, face: -Math.PI / 2, label: '車馬驛的守軍', mark: 'show',
        lines: [
          '「我那晚在城牆上守夜。腳底下震了一下，再醒來，人已經在牆外了。」',
          '「一定是格森斯的人。除了他們，誰會動我們的牆？」',
          '「……你問我有沒有看到？沒有。天那麼黑，誰看得到。」',
        ],
      },
      {
        type: 'talk', npc: 'tribehunter', map: 'ferry', x: 156, y: 37, face: 0, label: '小屋裡的獵人', mark: 'show',
        lines: [
          '「城牆？我們連那道牆有幾扇門都不知道，怎麼弄倒它？」',
          '「是帝國人自己弄的。倒了牆，他們才有理由派兵進來。」',
          '「……我沒看到。但是大家都這麼說。」',
          '「老人唱的歌裡，四百年前兩邊是一起打仗的。現在沒人敢唱第二段。」',
        ],
      },
    ],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_borderletter', trader: 'otto', side: true, requires: 'otto_minecart', title: '隔著邊界的信',
    story: ['南河岸有位母親，女兒嫁給了格森斯的獵人，住在山上的冬營。', '邊界封了以後，她寫了一封信，在公會櫃檯前站了很久才放下。'],
    accept: ['「送到獵團冬營，放在長屋門口。你不動手，他們也不會。」', '「回來以後去南河岸跟她說一聲。她不會問，但她在等。」'],
    complete: ['「她來過櫃檯，把信錢放下就走了。我說不用，她沒理我。」', '「下一封，她說等天暖了再寄。」'],
    give: [['q_borderletter', 1]],
    objectives: [
      { type: 'plant', item: 'q_borderletter', map: 'windpass', x: 504, y: 43, r: 3, label: '獵團冬營的長屋門口', mark: 'show', time: 2, verb: '放下' },
      {
        type: 'talk', npc: 'farmmother', after: 0, map: 'ferry', x: 130, y: 224, face: -Math.PI / 2, label: '南河岸漁屋', mark: 'show',
        lines: [
          '「放到了？……那就好。」',
          '「她嫁過去那年，兩邊的人還一起喝酒。新郎帶來一整頭鹿，村長醉了三天。」',
          '「山上冷不冷？」',
          '「冷啊。那她應該記得穿我織的那件。」',
        ],
      },
    ],
    rewards: { money: 1750, trust: TRUST_REWARD.minor },
  },
  {
    id: 'merrick_debt', trader: 'merrick', side: true, requires: 'merrick_double', title: '賒帳的買家',
    story: ['博爾明把一箱槍機賒給了一位穿著體面的客人。客人留的地址是木料場。'],
    accept: ['「他說先拿貨，月底付錢。現在月底了，他說他是劫掠民！」', '「我哪知道啊！他穿得很體面！」'],
    complete: ['「一個零件都沒少！看來他們不會裝。」', '「下次我會問清楚職業。……算了，問了就沒生意了。」'],
    objectives: [{ type: 'retrieve', item: 'q_gunlocks', map: 'harbor', area: '木料場的鋸木棚或帳房', spots: [[345, 355], [356, 351], [378, 355], [380, 351]] }],
    rewards: { money: 1250, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_blank', trader: 'sai', side: true, requires: 'merrick_guest', title: '空白的銀片',
    story: ['符文要刻在銀片上。空白的銀片合法，只是買太多會有人來問。'],
    accept: ['「刻了字，它是符文。沒刻字，它只是銀。」', '「我買的是銀。你也只賣過銀。記住這句話。」'],
    complete: ['「純度夠。」', '「銀記得住刻上去的東西，鐵不行。所以他們查銀匠，不查鐵匠。」'],
    objectives: [{ type: 'handover', item: 'blank_silver', count: 3 }],
    rewards: { money: 1250, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_pawn', trader: 'sai', side: true, requires: 'merrick_guest', title: '當鋪的櫃子',
    story: ['外港街的當鋪收了一片刻著花紋的銀飾，標價三百，還沒有人問。'],
    accept: ['「有位客人把我的貨拿去抵押。當鋪以為那是首飾。」', '「趁他們還沒問懂的人，拿回來。」'],
    complete: ['「沒有被碰過。很好。」', '「客人那邊不用擔心。他以後買不到東西了，就這樣而已。」'],
    objectives: [{ type: 'retrieve', item: 'q_pawn', map: 'harbor', area: '外港街的當鋪', spots: [[534, 186], [540, 187], [537, 191], [541, 192]] }],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_doctor', trader: 'otto', side: true, requires: 'otto_ship', title: '不收診金的醫生',
    story: ['港城有個船醫，水手沒錢也照看。他的藥櫃已經空了。'],
    accept: ['「診所在船員街附近。」', '「放下就走，別讓他付錢。他會硬塞。」'],
    complete: ['「他還是塞了東西給你？硫磺，他拿來治疥瘡的。收著吧。」', '「他以前替公會的人縫過傷口。沒收錢。」'],
    give: [['q_herbs', 1]],
    objectives: [{ type: 'plant', item: 'q_herbs', map: 'harbor', x: 459, y: 170, r: 3, label: '船醫診所', mark: 'show', time: 2, verb: '放下' }],
    rewards: { money: 1000, items: [['sulfur', 3]], trust: TRUST_REWARD.minor },   // 剛好夠交主線「配料」：硫磺很難湊（一般箱子裡只有彈藥箱會出）
  },
  {
    id: 'merrick_fireworks', trader: 'merrick', side: true, requires: 'merrick_mix', title: '試吃的攤位',
    story: ['市集的人一聽到火藥就關門。博爾明決定先讓他們看看漂亮的那一面。'],
    accept: ['「放在攤子上就好，紙條我寫好了：免費！」', '「拜託，離爐子遠一點！」'],
    complete: ['「昨晚整條河都是亮的！」', '「今天有三個人來問價。其中一個是來罵人的，也算客人！」'],
    give: [['q_fireworks', 1]],
    objectives: [{ type: 'plant', item: 'q_fireworks', map: 'harbor', x: 431, y: 307, r: 3, label: '水上市集', mark: 'show', time: 2, verb: '放下' }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  // 挑戰野外 Boss：台詞只寫擊敗、不寫死亡（docs/story.md「Boss 的劇情寫法」）
  {
    id: 'merrick_heron', trader: 'merrick', side: true, requires: 'otto_ship', title: '碼頭的蒼鷺',
    story: ['通行證只能用一次。沒有它，艾德蒙不讓任何一箱貨上船。'],
    accept: ['「他只認紙，不認人！」', '「長矛衝過來時別站在正前方。我的夥計試過了。」'],
    complete: ['「趁他養傷，我連裝了兩船！」', '「他還會回來站崗的。這種人，躺不住。」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'ferryKnight' }, map: 'ferry' }],
    rewards: { money: 2000, trust: TRUST_REWARD.major },
  },
  {
    id: 'merrick_plate', trader: 'merrick', side: true, requires: 'merrick_double', title: '打不穿的板甲',
    story: ['有客人退貨，說火槍打不穿一個穿板甲的大個子。'],
    accept: ['「不是槍的問題！是距離、角度，還有……好吧，也許是槍的問題。」', '「你去試試，回來告訴我實話！」'],
    complete: ['「倒了？真的倒了？」', '「我要把這句寫在招牌上！」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'ironFist' }, map: 'harbor' }],
    rewards: { money: 3000, trust: TRUST_REWARD.major },
  },
  {
    id: 'sai_colleague', trader: 'sai', side: true, requires: 'merrick_guest', title: '同行',
    story: ['有個賞金獵人在港城四處走動。賽伊的客人因此都不出門了。'],
    accept: ['「他收錢找人，你收錢跑腿。算同行。」', '「請他休息幾天就好。」'],
    complete: ['「街上安靜了。」', '「他沒問是誰請你的？……很專業。」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'josh' }, map: 'harbor' }],
    rewards: { money: 3000, trust: TRUST_REWARD.major },
  },
  {
    id: 'merrick_founder', trader: 'merrick', side: true, requires: 'merrick_plate', title: '老師傅的脾氣',
    story: ['博爾明想跟正規軍的老鑄砲匠談生意。對方用一發砲彈回絕了。'],
    accept: ['「他說，打得贏他的人才有資格談價錢！」', '「我不行。但我有你啊！」'],
    complete: ['「他答應見我了！」', '「然後說我的火藥像麵粉。……這是好的開始！」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'founder' }, map: 'harbor' }],
    rewards: { money: 3000, trust: TRUST_REWARD.major },
  },
  {
    id: 'otto_highslope', trader: 'otto', side: true, requires: 'otto_minecart', title: '高坡上的槍聲',
    story: ['驛站的人不敢走高坡。那裡有個獵人，看見人影就開槍。'],
    accept: ['「聽見槍聲就太遲了。先找掩護。」', '「打不過就回來。房間還在。」'],
    complete: ['「高坡能走了。」', '「……下次出門前，先把那個彈孔補好。」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'hunter' }, map: 'windpass' }],
    rewards: { money: 3500, trust: TRUST_REWARD.major },
  },
  {
    id: 'sai_gate', trader: 'sai', side: true, requires: 'sai_colleague', title: '管門的人',
    story: ['港城城堡的每一道門都歸奧德溫管。賽伊有位客人住在門後，貨送不進去。'],
    accept: ['「他站在中庭，帶著六把火槍。你走進去，他才會出來。」', '「他舉起鎚子的時候，別待在槍口看得見的地方。」'],
    complete: ['「門開了一個下午。夠了。」', '「客人很滿意。他不知道我走的是大門。」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'gatekeeper' }, map: 'harbor' }],
    rewards: { money: 4000, trust: TRUST_REWARD.major },
  },
  {
    id: 'otto_fortress', trader: 'otto', side: true, requires: 'otto_highslope', title: '要塞不借道',
    story: ['山上的要塞住著一支小隊，領頭的叫里昂。驛站派人去談借道，都被趕了回來。'],
    accept: ['「他們六個人。想辦法一次只遇上一個。」', '「有個弩手會繞到你背後。別只看前面。」'],
    complete: ['「今早有車隊從要塞底下過，沒人攔。」', '「他們養好傷就會回來。能走一天是一天。」'],
    objectives: [{ type: 'kill', count: 1, target: { boss: 'leon' }, map: 'windpass' }],
    rewards: { money: 4500, trust: TRUST_REWARD.major },
  },
];
export const QUEST = Object.fromEntries(QUESTS.map((q) => [q.id, q]));

/** 前置任務的 id 清單 */
export const requiresOf = (q) => [q.requires ?? []].flat();

/** 目標需要的數量（地點、道具、對話 = 1） */
export const objNeed = (o) => (o.type === 'pay' ? o.amount : o.type === 'kill' || o.type === 'handover' ? o.count : 1);
/** 交付時要扣物品的目標（從哪裡扣見 game/quests.js 的 handStores） */
export const fromStash = (o) => o.type === 'handover' || o.type === 'retrieve';
/** 目標開放了沒；isDone(序號) 回傳那個目標達成了沒 */
export const objOpen = (o, isDone) => o.after == null || isDone(o.after);
