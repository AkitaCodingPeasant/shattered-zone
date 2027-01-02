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
 *   give      接受時寄到信箱的物品 [[物品 id, 數量]]。任務物品弄丟了，戰局結束時自動補回倉庫；一般物品（測試用的武器、彈藥）就是送玩家的，不補。通行證（items.js 的 pass）配合 transit 目標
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
 *     custom    上交自己改好的武器 { weapon, parts, kind, slot, stats, mods, ban }，條件的寫法見 customOrders.js。只看倉庫（含容器），連同配件交出去
 *     take      在戰局裡拿到道具 { item, map, spots, area }：擺法和 retrieve 相同，拿到就算。後面接 plant（填 after 與同一個 item）放到別的地方，
 *                 可以分兩局、跨地圖；還沒放好就弄丟，道具會回到原本的地方。道具要設 noVault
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
 *                 bare：true = 進場時不能帶武器、盔甲、背包、符文與刻印（口袋和貼身鐵匣裡也不行），進場後撿到的可以用
 *   after     目標序號（從 0 起）：那個目標達成後，這個目標才開放（visit、plant、talk、operation、retrieve 用；retrieve 的道具到那時才出現）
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
    objectives: [{ type: 'handover', item: 'sulfur', count: 2 }, { type: 'handover', item: 'saltpeter', count: 3 }],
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
      type: 'talk', npc: 'freightclerk', item: 'q_askletter', map: 'harbor', x: 600, y: 210, face: -Math.PI / 2, label: '貨運代辦', mark: 'show',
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
  // ---------- 支線：測試武器（give 的武器做完就送玩家，弄丟不補，所以只用委託人信任 1、2 級就有賣的）----------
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
    rewards: { money: 1000, items: [['sulfur', 3]], trust: TRUST_REWARD.minor },   // 夠交主線「配料」，避免卡關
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
  // ---------- 支線：改槍（條件見 customOrders.js；配件大多是賽伊賣的，所以認識他之後才開放）----------
  {
    id: 'merrick_modlong', trader: 'merrick', side: true, requires: 'merrick_guest', title: '打得準一點',
    story: ['有位客人退了三把槍，每一把都說是槍歪了。博爾明想送他一把怎麼看都不歪的。'],
    accept: ['「長槍管、照門，都裝上去！這樣他再打不中，就只剩一個理由了！」', '「槍我出，配件你找賽伊買。他看到我就漲價。」'],
    complete: ['「直的！你看，多直！」', '「客人試了一發，說是靶子歪了。這次我不退錢。」'],
    give: [['musket', 1]],
    objectives: [{ type: 'custom', weapon: 'musket', parts: ['longbarrel', 'peepsight'] }],
    rewards: { money: 3000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_moddeck', trader: 'merrick', side: true, requires: 'merrick_modlong', title: '船艙裡轉不過身',
    story: ['一位船長想在船艙裡放一把雙管獵槍，但艙門太窄，槍管一轉就卡住。'],
    accept: ['「槍管鋸短，火藥加重！聽起來很危險，對吧？客人就是這麼要求的！」', '「我的夥計不敢動手。他還想留著十根手指。」'],
    complete: ['「短短的，真可愛！……別對著我。」', '「船長說，現在全船的人開會都很準時。」'],
    objectives: [{ type: 'custom', weapon: 'doublebarrel', parts: ['shortbarrel', 'heavycharge'] }],
    rewards: { money: 4000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_modxbow', trader: 'margot', side: true, requires: ['margot_satchel', 'merrick_guest'], title: '巡夜的弩',
    story: ['港城的夜班只有兩個人，用的弩是十年前配發的。上一次遇襲，他們只來得及射完一匣。'],
    accept: ['「裝填要快，晚上也要看得清楚。弩匣和準星都要換。」', '「我申請過，回覆是明年再議。所以這把不走公帳。」'],
    complete: ['「今晚就會送到他們手上。」', '「他們會問是誰改的。我會說是庫房找到的。」'],
    objectives: [{ type: 'custom', weapon: 'crossbow', parts: ['quickmag', 'ringsight'] }],
    rewards: { money: 3500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_modquiet', trader: 'sai', side: true, requires: 'merrick_guest', title: '不想吵醒鄰居',
    story: ['賽伊的一位客人住在很安靜的街上，左邊是獵巫者的宿舍，右邊也是。'],
    accept: ['「騎兵短銃。槍口要包起來，槍托要輕，他的手臂受過傷。」', '「別問他要打什麼。他也沒有告訴我。」'],
    complete: ['「聲音剛好。」', '「鄰居睡得很熟。客人說，他終於也睡得著了。」'],
    objectives: [{ type: 'custom', weapon: 'carbine', parts: ['silencer', 'lightstock'] }],
    rewards: { money: 3500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_hardxbow', trader: 'margot', side: true, requires: 'margot_modxbow', title: '要穿得過門板',
    story: ['夜班追人追到一扇門前，弩矢全釘在門板上，門後的人從窗戶走了。瑪戈把那塊門板帶了回來。'],
    accept: ['「我要一把傷害夠高的弩，但不能射一發就得停下來上弦。」', '「用什麼弩、怎麼改，由你決定。數字我寫在紙上了。」'],
    complete: ['「穿過去了。門板背面的洞比正面的大。」', '「我會叫他們先敲門。敲了不開，再用這個。」'],
    objectives: [{ type: 'custom', kind: 'xbow', stats: [['damage', 'min', 54], ['mag', 'min', 6], ['reload', 'max', 2.8]] }],
    rewards: { money: 4500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_fast', trader: 'merrick', side: true, requires: 'merrick_moddeck', title: '又快又穩',
    story: ['港城的火槍手打賭，誰能在一口氣的時間裡打中同一塊木牌三次。賭注越疊越高，還沒有人贏過。'],
    accept: ['「我也下注了！我賭有人做得到！所以，呃，你要幫我做到！」', '「開火要快，槍要穩，還要打得準。只要做得到，哪一把都行！」'],
    complete: ['「三發！同一個洞！有人說只中了一發，我叫他自己去把彈頭挖出來數！」', '「贏的錢分你一份。剩下的……我又押下一場了。」'],
    objectives: [{ type: 'custom', kind: 'gun', stats: [['rpm', 'min', 120], ['recoil', 'max', 1.1], ['spread', 'max', 0.5]] }],
    rewards: { money: 6000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_pocket', trader: 'merrick', side: true, requires: 'merrick_modlong', title: '口袋裡的雷聲',
    story: ['有位女士想買一把放得進手提包的槍。店裡的夥計拿了最小的給她，她看了一眼，說這是裝飾品。'],
    accept: ['「要能放進手提包，又不能是裝飾品！她把這兩句話說了三遍！」', '「火藥可以加，但手腕要撐得住。她下午還要彈琴。」'],
    complete: ['「她當場試了一發，把我的招牌打下來了！」', '「我問她滿不滿意，她說招牌太舊了，早該換。」'],
    objectives: [{ type: 'custom', kind: 'gun', slot: 'side', stats: [['damage', 'min', 60], ['recoil', 'max', 1.4], ['spread', 'max', 1.4]], mods: 2 }],
    rewards: { money: 3400, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_lightblade', trader: 'margot', side: true, requires: 'margot_modxbow', title: '快一步',
    story: ['公會考核新人用的是木劍，真正出任務時才發現，鐵的重多了。這個月有兩個新人出劍太慢，進了醫務室。'],
    accept: ['「我要一把出手快的劍，給新人用。但也不能輕到砍不動人。」', '「考官說新人應該多練。我說他們沒有那麼多時間。」'],
    complete: ['「拿到的人揮了兩下，就不肯還了。」', '「考官也想要一把。我請他多練。」'],
    objectives: [{ type: 'custom', kind: 'melee', stats: [['windup', 'max', 0.12], ['combo', 'min', 90], ['reach', 'min', 2.2]], mods: 1 }],
    rewards: { money: 2800, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_farquiet', trader: 'sai', side: true, requires: 'sai_modquiet', title: '聽不見的距離',
    story: ['那位住在安靜街上的客人搬家了。新家在山坡上，視野很好，鄰居在對面的山坡。'],
    accept: ['「這次要打得遠，聲音一樣要小。兩件事通常不會在同一把槍上。」', '「他不在乎是哪一把，只在乎對面會不會轉頭。」'],
    complete: ['「對面沒有人轉頭。」', '「他說，山上的晚上比城裡安靜。我想他會住一陣子。」'],
    objectives: [{ type: 'custom', kind: 'gun', stats: [['noise', 'max', 25], ['range', 'min', 50], ['reload', 'max', 3]] }],
    rewards: { money: 4500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_noglint', trader: 'sai', side: true, requires: 'sai_modquiet', title: '不能反光',
    story: ['賽伊的一位客人躲在屋頂上守了一整夜，天一亮，瞄具的銅框反光，整條街都看見他了。'],
    accept: ['「要打得遠、打得準，但上面不能有瞄具。一片銅都不要。」', '「他說用眼睛瞄就夠了。他的眼睛很好，只是運氣不好。」'],
    complete: ['「很乾淨，沒有會發亮的東西。」', '「客人連鈕扣都拆了。我勸他，鈕扣可以留著。」'],
    objectives: [{ type: 'custom', kind: 'gun', stats: [['range', 'min', 60], ['spread', 'max', 0.6], ['recoil', 'max', 1.6]], ban: ['sight'], mods: 2 }],
    rewards: { money: 4500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_gatespear', trader: 'otto', side: true, requires: ['otto_pitchfork', 'merrick_guest'], title: '守門的長柄',
    story: ['柳渡村的巡守隊學會了守在門後，也發現草叉從門縫伸出去，只搆得到對方的帽子。'],
    accept: ['「要夠長，出手不能太慢。矛或長柄斧都可以。」', '「他們湊了錢，不夠的我補。這件事不用告訴他們。」'],
    complete: ['「門縫伸得出去，外面的人伸不進來。」', '「昨晚有人來敲門，看見這個就走了。一滴血都沒流。」'],
    objectives: [{ type: 'custom', kind: 'melee', stats: [['reach', 'min', 4], ['windup', 'max', 0.3]], mods: 2 }],
    rewards: { money: 4000, trust: TRUST_REWARD.minor },
  },
  // ---------- 彩蛋：致敬《逃離塔科夫》的青銅懷錶（宿舍找鑰匙 → 開車門 → 帶出懷錶）----------
  {
    id: 'merrick_watch', trader: 'merrick', side: true, requires: 'merrick_mix', title: '青銅懷錶',
    story: [
      '替博爾明運火藥的車夫，在渡口關卡被扣了車。他把祖父留下的青銅懷錶忘在車上，人是逃出來了，車鑰匙還在外套口袋裡。',
      '外套掛在兵舍。守軍嫌它暖和，一直沒有丟。',
    ],
    accept: ['「馬車不要了，火藥也不要了！他只要那只錶。」', '「別笑！為了一只懷錶回不來的人，比你想的還多！」'],
    complete: ['「就是這只！鏈子也在！他剛才抱著我哭了。」', '「他說要再跑一趟把馬車也牽回來。……我把他的鞋子藏起來了。」'],
    objectives: [
      { type: 'take', item: 'q_wagonkey', map: 'ferry', area: '渡口關卡的兵舍', spots: [[337, 166], [345, 166], [349, 168], [340, 168]] },
      { type: 'plant', after: 0, item: 'q_wagonkey', map: 'ferry', x: 386, y: 174, r: 3, label: '稅務堡南邊的馬車', mark: 'near', time: 3, verb: '插入' },
      { type: 'retrieve', after: 1, item: 'q_bronzewatch', map: 'ferry', area: '稅務堡南邊的馬車旁', spots: [[386, 176], [384, 176], [388, 176]] },
    ],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },
  // ---------- 支線：清剿（第二批）----------
  {
    id: 'otto_smoke', trader: 'otto', side: true, requires: 'otto_road', title: '濕地的煙',
    story: ['燻魚場好幾天沒有人上工，煙卻照樣冒。漁夫說，是拾荒者住進去了，拿他們的魚當柴燒。'],
    accept: ['「他們不只拿魚，連船板都拆了。漁夫不敢回去。」', '「拾荒者到處都有。讓他們知道柳渡村不好待就行。」'],
    complete: ['「今天的煙是燻魚的味道。」', '「漁夫送了兩條過來。一條是你的，廚房吊著。」'],
    objectives: [{ type: 'kill', count: 6, target: { faction: 'wanderer' }, map: 'ferry' }],
    rewards: { money: 750, trust: TRUST_REWARD.minor },
  },
  {
    id: 'otto_barehands', trader: 'otto', side: true, requires: 'otto_smoke', title: '兩手空空',
    story: ['公會派帶刀的人走過柳渡村三趟，一個攔路的都沒遇到。隔天賣蛋的老人提著空籃子經過，連鞋子都被搶走了。'],
    accept: ['「他們躲著帶武器的人，專挑兩手空空的。所以這一趟，你的東西都留在家裡。」', '「我知道這不像話。覺得不對就回來，路又不會跑。」'],
    complete: ['「老人今天又去賣蛋了，鞋子是新的。」', '「現在他們看到空手的人，也會先想一想。」'],
    objectives: [{ type: 'kill', count: 10, map: 'ferry', mode: 'raid', bare: true }],
    rewards: { money: 2000, trust: TRUST_REWARD.minor },
  },
  {
    id: 'margot_outskirts', trader: 'margot', side: true, requires: 'margot_satchel', needsMap: 'harbor', title: '城外的規矩',
    story: ['港城的巡邏只到城門口。門外的劫掠民很清楚這件事，就在看得見城門的地方收過路費。'],
    accept: ['「城門外不歸我們管，公文上是這麼寫的。你不是公會的人，不必看公文。」', '「一趟做完，走著回來。要讓他們覺得隨時會有人再去。」'],
    complete: ['「早上進城的菜車多了六輛。」', '「有人問是不是巡邏改了範圍。我說沒有。」'],
    objectives: [{ type: 'kill', count: 8, target: { faction: 'raider' }, map: 'harbor', mode: 'raid' }],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_mountain', trader: 'margot', side: true, requires: 'margot_stalls', needsMap: 'windpass', title: '山上沒有公會',
    story: ['港城的攤子收掉之後，賣符文的黑商往山上搬。山驛沒有獵巫公會的分部，只有一間空著的辦公室。'],
    accept: ['「他們以為過了河就沒人管。地圖上確實是這樣畫的。」', '「我不能派人上山。你剛好要去。」'],
    complete: ['「驛站的人說，這幾天買不到符文了。有人鬆一口氣，也有人在哭。」', '「買符文的人，不一定是壞人。這句話我只在這裡說。」'],
    objectives: [{ type: 'kill', count: 8, target: { faction: 'merchant' }, map: 'windpass' }],
    rewards: { money: 1750, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_melee', trader: 'sai', side: true, requires: 'sai_quiet', title: '不出聲的生意',
    story: ['港城這幾天槍聲太多，客人一聽見就往回走。賽伊有五筆帳要收，不想再多出五聲槍響。'],
    accept: ['「用刀、用劍，用什麼都好，不要用會響的。」', '「一個晚上辦完，然後離開。拖到第二天，就會有人開始打聽。」'],
    complete: ['「街上沒有人談這件事。」', '「沒有人談，就是做得很好。」'],
    objectives: [{ type: 'kill', count: 5, weapon: { kind: 'melee' }, map: 'harbor', mode: 'raid' }],
    rewards: { money: 1500, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_barracks', trader: 'sai', side: true, requires: 'sai_patrol', title: '軍營欠的帳',
    story: ['港城的正規軍也跟黑市買東西，只是從來不付尾款。他們說，這叫徵用。'],
    accept: ['「東城和南邊的營區，都是他們的人。他們說帳要跟帝國收。」', '「帝國太遠了。我跟近的收。」'],
    complete: ['「尾款今天早上送來了，還多付了一筆。」', '「多的那筆是請我們別再來。我收下了，沒有答應。」'],
    objectives: [{ type: 'kill', count: 6, target: { faction: 'regular' }, map: 'harbor' }],
    rewards: { money: 1750, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_mountain', trader: 'merrick', side: true, requires: 'merrick_demo', needsMap: 'windpass', title: '山上也聽得見',
    story: ['山上的人說，火槍在冷天會啞火，還是弓可靠。博爾明聽了，一個晚上沒睡好。'],
    accept: ['「山裡有回音，一聲抵三聲！沒有比這更好的廣告了！」', '「但你不能死在上面。死了，他們就會說弓可靠！」'],
    complete: ['「驛站來信了！他們問有沒有雪天用的火藥！」', '「我說有。……我現在得去發明一個。」'],
    objectives: [{ type: 'kill', count: 10, weapon: { kind: 'gun' }, map: 'windpass', mode: 'streak' }],
    rewards: { money: 2000, trust: TRUST_REWARD.quest },
  },
  // ---------- 支線：上交裝備 ----------
  {
    id: 'otto_outfit', trader: 'otto', side: true, requires: 'otto_pitchfork', title: '巡守隊的行頭',
    story: ['巡守隊的人半夜站在河邊，穿的是下田的衣服。已經有兩個人凍病了。'],
    accept: ['「劫掠民身上那種毛皮背心和毛皮帽，舊的也行。」', '「洗過再穿就好。他們不介意，冷的人不會介意。」'],
    complete: ['「尺寸不合的，他們自己會改。」', '「有個孩子問，穿了這個會不會變成壞人。他爸說，會變暖。」'],
    objectives: [{ type: 'handover', item: 'raider_furvest', count: 3 }, { type: 'handover', item: 'raider_furcap', count: 3 }],
    rewards: { money: 1800, trust: TRUST_REWARD.minor },
  },
  {
    id: 'margot_guns', trader: 'margot', side: true, requires: 'margot_satchel', title: '沒有登記的火槍',
    story: ['柳渡村的拾荒者手上有一批鏽火繩槍。槍身上的編號屬於三十年前就解散的部隊。'],
    accept: ['「我要編號，所以要整把帶回來。三把就夠我查了。」', '「別試射。有一把已經炸過，用的人少了兩根手指。」'],
    complete: ['「編號連著。是同一箱。」', '「庫房的紀錄寫著：已銷毀。看來有人三十年前就在說謊了。」'],
    objectives: [{ type: 'handover', item: 'matchlock', count: 3 }],
    rewards: { money: 800, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_uniforms', trader: 'margot', side: true, requires: 'margot_cleanup', title: '穿錯衣服的人',
    story: ['攔路收錢的那隊獵巫者，身上的盔甲是真的。公會的庫房卻說，一件也沒有少。'],
    accept: ['「把他們穿的帶回來。胸甲裡面有庫房的戳記，我要看是哪一間。」', '「帽子也要。帽子沒有戳記，只是我不想看到別人戴。」'],
    complete: ['「戳記被磨掉了。磨得很仔細，不是外行人做的。」', '「庫房說一件也沒少。我現在知道該去查哪一間了。」'],
    objectives: [{ type: 'handover', item: 'witch_cuirass', count: 2 }, { type: 'handover', item: 'witch_tricorn', count: 3 }],
    rewards: { money: 5000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_coats', trader: 'sai', side: true, requires: 'merrick_guest', title: '客人的外套',
    story: ['賽伊有兩位客人要搬到別的城，路上得穿得像做生意的人。'],
    accept: ['「油布夾甲兩件，鱗片盔一頂。黑商都這樣穿，路上沒有人會多看一眼。」', '「有點舊比較好。太新的，像是剛買來假扮的。」'],
    complete: ['「合身。」', '「他們今天早上出城了。守衛還跟他們殺了價。」'],
    objectives: [{ type: 'handover', item: 'merchant_padded', count: 2 }, { type: 'handover', item: 'merchant_scale', count: 1 }],
    rewards: { money: 2800, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_rivals', trader: 'merrick', side: true, requires: 'merrick_sample', needsMap: 'harbor', title: '別人家的手藝',
    story: ['港城來了另一家槍匠，價錢比博爾明低兩成。他想知道對方省了哪裡。'],
    accept: ['「獵巫者和軍隊用的都是他家的貨！幫我弄幾把來，我要拆開看！」', '「齒輪也要。拆得開，不代表裝得回去。」'],
    complete: ['「看到沒有？這裡少一顆螺絲！這裡也是！」', '「……等等，少了螺絲，它還是會響。我是不是一直多裝了一顆？」'],
    objectives: [{ type: 'handover', item: 'musket', count: 2 }, { type: 'handover', item: 'carbine', count: 1 }, { type: 'handover', item: 'gears', count: 2 }],
    rewards: { money: 5000, trust: TRUST_REWARD.quest },
  },
  // ---------- 支線：打到一半的匣子（熟鐵匣）----------
  {
    id: 'otto_boxlid', trader: 'otto', side: true, requires: 'otto_ship', needsMap: 'harbor', title: '打到一半的匣子',
    story: ['公會有個老會員，在港城的礦場訂了一口鐵匣。錢付清了，人卻沒有再來拿。', '打匣子的鐵匠後來也走了。劫掠民占了礦場，匣子只剩一片蓋子。'],
    accept: ['「匣身還在我這裡，缺一片蓋子。應該還留在碎石加工棚。」', '「礦場現在是劫掠民的。路上不會太平。」'],
    complete: ['「蓋得上。做工很好，可惜只做了一半。」', '「鐵匠搬去山上了，在鋸木廠接過活。鎖怎麼做，只有他知道。」'],
    objectives: [
      { type: 'kill', count: 8, target: { faction: 'raider' }, map: 'harbor' },
      { type: 'retrieve', item: 'q_boxlid', map: 'harbor', area: '礦場的碎石加工棚', spots: [[116, 77], [119, 77], [114, 78], [118, 80]] },
    ],
    rewards: { money: 1250, trust: TRUST_REWARD.minor },
  },
  {
    id: 'otto_boxplan', trader: 'otto', side: true, requires: 'otto_boxlid', needsMap: 'windpass', title: '鐵匠的鎖圖',
    story: ['鐵匠在松坡鋸木廠待了一個冬天，替人修鋸子。劫掠民來了以後，他連工具都沒帶就走了。'],
    accept: ['「他畫圖，不靠記性。鎖圖應該還在鋸木廠。」', '「遇到劫掠民就別客氣。他們對鐵匠也沒客氣。」'],
    complete: ['「就是這張。角落有他的名字。」', '「他寫著：給替自己留後路的人。……訂匣子的人，以前也這麼說。」'],
    objectives: [
      { type: 'kill', count: 6, target: { faction: 'raider' }, map: 'windpass' },
      { type: 'retrieve', item: 'q_lockplan', map: 'windpass', area: '松坡鋸木廠', spots: [[311, 70], [319, 66], [327, 75], [312, 76]] },
    ],
    rewards: { money: 1750, trust: TRUST_REWARD.minor },
  },
  {
    id: 'otto_boxforge', trader: 'otto', side: true, requires: 'otto_boxplan', title: '最後一爐火',
    story: ['匣身、蓋子、鎖圖都齊了，只差材料。奧托在鎮上找到一個還肯開爐的鐵匠。'],
    accept: ['「鐵錠、鎖芯、鉸鏈，照圖上寫的數量。」', '「訂的人不會來拿了。打好以後，它該歸走得回來的人。」'],
    complete: ['「打好了，鎖也試過了。」', '「收在身上，別放在櫃子裡。上一個主人就是放在櫃子裡。」'],
    objectives: [{ type: 'handover', item: 'iron_bar', count: 4 }, { type: 'handover', item: 'lock_core', count: 2 }, { type: 'handover', item: 'hinges', count: 3 }],
    rewards: { items: [['vault_iron', 1]], trust: TRUST_REWARD.minor },
  },
  // ---------- 支線：問話與送東西（第二批）----------
  {
    id: 'margot_withdraw', trader: 'margot', side: true, requires: 'margot_witness', title: '撤回的檢舉',
    story: ['漁村有人檢舉自己的小舅子會魔術，三天後又寫信來，說想撤回。公會的表格裡，沒有「撤回」這一欄。'],
    accept: ['「去問他為什麼撤回。如果是被人威脅，我要知道。」', '「如果只是後悔，也要告訴我。」'],
    complete: ['「表格上沒有這一欄，所以我在旁邊畫了一格。」', '「以前也有人後悔過。那時候沒有人幫他畫。」'],
    objectives: [{
      type: 'talk', npc: 'fishhusband', map: 'harbor', x: 109, y: 280, face: 0, label: '漁村的醃魚房', mark: 'show',
      lines: [
        '「……那封信是我寫的。我們喝酒，吵了起來，他把我的酒杯打翻了。」',
        '「他不會魔術！他連網子都補不好！我只是想讓他被罵一頓。」',
        '「後來隔壁的人說，被檢舉的人不會回來。我三天沒睡了。」',
        '「拜託你，跟他們說我寫錯了。叫我賠錢也行。」',
      ],
    }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_fieldlight', trader: 'margot', side: true, requires: 'margot_withdraw', title: '田裡的光',
    story: ['城外田園的井早就乾了，有一塊田卻一直是綠的。巡邏的人說，那裡晚上會發光。'],
    accept: ['「去看看是什麼在發光，再回來告訴我。只告訴我。」'],
    complete: ['「嗯。我寫好了：月光照在水面上，反光。」', '「那塊田養活九個人。報告沒有問，我就沒有寫。」'],
    objectives: [{
      type: 'talk', npc: 'fieldhand', map: 'harbor', x: 114, y: 170, face: 0, label: '城外田園的牧場工寮', mark: 'show',
      lines: [
        '「你是公會派來的？……你都看到了，對吧。」',
        '「一片引水的符文，我用兩頭羊換的。井乾了，不這樣，麥子活不過夏天。」',
        '「帝王說這是罪。可是帝王沒有來挑過水。」',
        '「要抓就抓我。等收成完再抓，行不行？」',
      ],
    }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'margot_chapel', trader: 'margot', side: true, requires: 'margot_withdraw', title: '修道院的白花',
    story: ['港城的修道院燒掉以前，收留過一些被檢舉的人。公會的紀錄只寫了人數，沒有寫名字。'],
    accept: ['「把這束花放在禮拜堂裡。不用唸什麼，放下就好。」', '「有人問起，就說是撿到的。」'],
    complete: ['「……謝謝。」', '「我進公會的第一年，抄過那份紀錄。我那時候覺得，數字寫對就好了。」'],
    give: [['q_flowers', 1]],
    objectives: [{ type: 'plant', item: 'q_flowers', map: 'harbor', x: 452, y: 82, r: 3, label: '修道院廢墟的禮拜堂', mark: 'show', time: 2, verb: '放下' }],
    rewards: { money: 1000, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_oldcustomer', trader: 'sai', side: true, requires: 'sai_blank', needsMap: 'windpass', title: '山上的老客人',
    story: ['走私者營地有位老客人，三年前借了賽伊一筆路費，沒有寫借據。賽伊現在要還。'],
    accept: ['「放在營地中間。他們的守衛會以為你是來搶的，別解釋，放下就走。」', '「裡面多放了一成。他沒有提過利息，所以我要提。」'],
    complete: ['「他收到了。」', '「他託人帶話，說我算錯了，多給了。我說沒有算錯。」'],
    give: [['q_coinbag', 1]],
    objectives: [{ type: 'plant', item: 'q_coinbag', map: 'windpass', x: 66, y: 258, r: 3, label: '走私者營地', mark: 'show', time: 2, verb: '放下' }],
    rewards: { money: 1750, trust: TRUST_REWARD.quest },
  },
  {
    id: 'merrick_quarry', trader: 'merrick', side: true, requires: 'merrick_fireworks', needsMap: 'windpass', title: '石頭不肯讓路',
    story: ['山驛的石匠挖到一塊大石頭，鑿了一個月，只鑿出一個坐的地方。'],
    accept: ['「一個月！我只要三秒鐘！」', '「放在礦坑裡，按緊，然後跑。引信是我剪的，所以……跑快一點！」'],
    complete: ['「石頭沒了！石匠的午餐也沒了，他把籃子放在上面！」', '「我賠了他一頓。他現在每個月跟我訂十包！」'],
    give: [['q_blastcharge', 1]],
    objectives: [{ type: 'plant', item: 'q_blastcharge', map: 'windpass', x: 54, y: 115, r: 3, label: '階梯採石場的礦坑', mark: 'show', time: 4 }],
    rewards: { money: 1750, trust: TRUST_REWARD.quest },
  },
  {
    id: 'otto_dojo', trader: 'otto', side: true, requires: 'otto_minecart', title: '沒人掃的道場',
    story: ['瀑布邊有座古道場，每年冬天都會寄一封信到公會，說一切平安。今年沒有寄來。'],
    accept: ['「去看看守道場的人還在不在。」', '「他話不多。你也不用多說，問他缺什麼就好。」'],
    complete: ['「所以只是沒有墨了。」', '「下一班車會帶一瓶上去。……還有一雙新鞋。他不會開口要的。」'],
    objectives: [{
      type: 'talk', npc: 'dojokeeper', map: 'windpass', x: 536, y: 351, face: 0, label: '瀑布古道場的師範室', mark: 'show',
      lines: [
        '「公會的人？……小聲一點。本堂住進了帶刀的人，我就搬到這間來了。」',
        '「最後一個弟子下山那年，我還會把刀架排整齊。現在只掃我站的地方。」',
        '「信？沒有墨了。我想，不寫，你們大概就會來。」',
        '「回去告訴奧托，瀑布還在，我也還在。」',
      ],
    }],
    rewards: { money: 1750, trust: TRUST_REWARD.minor },
  },
  // ---------- 支線：搬運（take 拿到手，再用 plant 放到別的地方）----------
  {
    id: 'merrick_powder', trader: 'merrick', side: true, requires: 'merrick_rivals', title: '正規軍的配方',
    story: ['正規軍的火藥點起來沒有白煙，博爾明配了兩年都配不出來。有艘島上的船停在鹽沼外，船上有人驗得出裡面加了什麼。'],
    accept: ['「從火藥庫拿一包出來，放到鹽沼的看閘小屋，船上的人晚上會去拿！」', '「一路上別靠近火！別靠近蠟燭！也別靠近抽菸的人！」'],
    complete: ['「驗出來了！祕密是……他們的硝石洗過三次！」', '「三次！我兩年的時間，就差在沒有洗乾淨！」'],
    objectives: [
      { type: 'take', item: 'q_armypowder', map: 'harbor', area: '火藥庫的裝填工坊或守庫人小屋', spots: [[563, 391], [564, 389], [556, 393], [565, 395], [559, 406]] },
      { type: 'plant', after: 0, item: 'q_armypowder', map: 'harbor', x: 168, y: 371, r: 3, label: '鹽沼的看閘小屋', mark: 'show', time: 2, verb: '放下' },
    ],
    rewards: { money: 2250, trust: TRUST_REWARD.quest },
  },
  {
    id: 'sai_painting', trader: 'sai', side: true, requires: 'sai_pawn', needsMap: 'windpass', title: '掛錯的畫',
    story: ['海崖莊園的書房有一幅小畫，畫的是山上的禮拜堂。莊園的主人買下它，只是因為顏色和窗簾很配。', '它本來掛在斷風山驛，是鎮上的人一起畫的。'],
    accept: ['「從書房拿走，掛回山驛的禮拜堂。」', '「不用藏。那裡的人看到，會知道是什麼意思。」'],
    complete: ['「鎮上的人把禮拜堂掃乾淨了。」', '「沒有人付錢給我。這一件不是生意。」'],
    objectives: [
      { type: 'take', item: 'q_painting', map: 'harbor', area: '海崖莊園的書房', spots: [[537, 105], [535, 108], [541, 104], [536, 103]] },
      { type: 'plant', after: 0, item: 'q_painting', map: 'windpass', x: 238, y: 120, r: 3, label: '山口驛鎮的禮拜堂', mark: 'show', time: 3, verb: '掛上' },
    ],
    rewards: { money: 2500, trust: TRUST_REWARD.quest },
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
