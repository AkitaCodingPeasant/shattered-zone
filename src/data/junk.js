/**
 * 雜物：賣錢、交任務、在藏身處換成別的東西（recipes.js）、擴建設施（hideout.js）、和商人交換（traders.js 的 BARTER）。由 items.js 併進 ITEMS，cat 一律是 'loot'。
 *   name、value 單價、stack 最多疊幾個、rarity 稀有度（只影響顏色）
 *   size   佔幾格 [寬, 高]，沒填 = 1×1。大件總價高，但每格價值通常比小件低；最大 3×2，其他不超過 2×2 或 3×1
 *   holdAs 另外算成哪一種收納類別（密函可以放進檔案夾）
 *   desc   詳情裡的說明
 * 從哪種箱子開出來在 containers.js。每種雜物最多給三種箱子，讓玩家看到箱子就猜得到裡面有什麼。
 */
export const JUNK = {
  // ---------- 五金與木料 ----------
  nails:        { name: '鐵釘', value: 45, stack: 10, rarity: 1 },
  iron_bar:     { name: '鐵錠', value: 260, stack: 1, rarity: 1, size: [2, 1], desc: '打鐵用的鐵料，兩端敲了鑄造場的戳記。' },
  gears:        { name: '齒輪組', value: 340, stack: 2, rarity: 2, desc: '大小不一的黃銅齒輪，用鐵絲串成一串。' },
  planks:       { name: '木板', value: 210, stack: 1, rarity: 1, size: [3, 1], desc: '刨平的松木板，補門板、釘架子都用得上。' },

  hinges:       { name: '鐵鉸鏈', value: 150, stack: 4, rarity: 1, desc: '門板、箱蓋、櫃子都少不了它。' },
  rope:         { name: '麻繩', value: 130, stack: 3, rarity: 1, desc: '一捆浸過焦油的粗麻繩，碼頭上到處用得到。' },
  bricks:       { name: '磚塊', value: 190, stack: 1, rarity: 1, size: [2, 1], desc: '窯裡燒出來的紅磚，砌牆、加固地窖都行。' },
  chain:        { name: '鐵鏈', value: 280, stack: 1, rarity: 1, size: [2, 1], desc: '一環扣一環的粗鐵鏈。拆開來，每一環都能織進鎖子甲。' },
  springs:      { name: '鋼彈簧', value: 320, stack: 2, rarity: 2, desc: '槍機和鎖具用的彈簧，壓得再緊也彈得回來。' },
  lock_core:    { name: '鎖芯', value: 520, stack: 2, rarity: 2, desc: '黃銅鎖芯，齒槽磨得很細，不是普通鎖匠的手藝。' },

  // ---------- 工具 ----------
  tool_file:    { name: '銼刀', value: 90, stack: 1, rarity: 1 },
  tool_chisel:  { name: '鑿子', value: 110, stack: 1, rarity: 1 },
  tool_hammer:  { name: '槌子', value: 160, stack: 1, rarity: 1, size: [1, 2] },
  tool_tongs:   { name: '鐵鉗', value: 180, stack: 1, rarity: 1, size: [1, 2], desc: '長柄的打鐵鉗，夾得住燒紅的鐵。' },
  tool_wrench:  { name: '扳手', value: 220, stack: 1, rarity: 2, size: [1, 2] },
  tool_saw:     { name: '手鋸', value: 240, stack: 1, rarity: 2, size: [2, 1] },
  tool_drill:   { name: '手搖鑽', value: 380, stack: 1, rarity: 2, size: [2, 1] },
  tool_caliper: { name: '黃銅卡尺', value: 650, stack: 1, rarity: 3, desc: '槍匠量槍管用的卡尺，刻度細得要湊近看。' },
  toolkit:      { name: '工具組', value: 1800, stack: 1, rarity: 3, size: [2, 2], desc: '槌子、鉗子、扳手、手鋸，全都收在該在的位置。' },

  // ---------- 布料與日用 ----------
  leather:      { name: '皮革', value: 80, stack: 5, rarity: 1 },
  cloth_bolt:   { name: '布匹', value: 230, stack: 1, rarity: 1, size: [2, 1] },
  tobacco:      { name: '菸草', value: 110, stack: 5, rarity: 1 },
  candles:      { name: '蠟燭', value: 150, stack: 3, rarity: 1 },
  salt:         { name: '鹽', value: 70, stack: 5, rarity: 1, desc: '鹽工村的粗鹽，一小袋就能醃一季的魚。' },
  spirits:      { name: '烈酒', value: 220, stack: 1, rarity: 2, size: [1, 2] },
  copperpot:    { name: '銅鍋', value: 640, stack: 1, rarity: 2, size: [2, 2] },

  // ---------- 藥材與醫療器具 ----------
  herbs:        { name: '乾藥草', value: 70, stack: 5, rarity: 1 },
  suture:       { name: '縫合針線', value: 120, stack: 2, rarity: 1 },
  scalpel:      { name: '手術刀', value: 130, stack: 1, rarity: 1 },
  distiller:    { name: '蒸餾瓶', value: 180, stack: 1, rarity: 2 },
  bonesaw:      { name: '骨鋸', value: 260, stack: 1, rarity: 2, size: [2, 1] },
  doctor_bag:   { name: '醫師提包', value: 1600, stack: 1, rarity: 3, size: [2, 2], desc: '黃銅扣的黑皮提包，每一格都插著擦亮的器具。' },

  // ---------- 火藥與油料 ----------
  sulfur:       { name: '硫磺', value: 120, stack: 5, rarity: 1 },
  saltpeter:    { name: '硝石', value: 140, stack: 5, rarity: 1 },
  lamp_oil:     { name: '燈油', value: 190, stack: 1, rarity: 1, size: [1, 2] },
  powder_keg:   { name: '火藥桶', value: 1100, stack: 1, rarity: 2, size: [2, 2], desc: '封得很緊的小桶，桶身烙著「勿近火」。' },

  // ---------- 符文材料 ----------
  blank_silver: { name: '空白銀片', value: 480, stack: 3, rarity: 2, desc: '還沒刻上符文的銀片，兩面都磨得很平。' },
  rune_ink:     { name: '符文墨', value: 720, stack: 2, rarity: 3, desc: '刻紋時填進溝槽的墨，暗處會微微發亮。' },
  mithril_bar:  { name: '祕銀錠', value: 3600, stack: 1, rarity: 4, size: [2, 1], desc: '比看起來輕得多，符文工匠搶著收。' },

  // ---------- 文書與貴重品 ----------
  old_book:     { name: '舊書', value: 260, stack: 1, rarity: 2, size: [1, 2] },
  letter:       { name: '密函', holdAs: 'doc', value: 1800, stack: 1, rarity: 3 },
  smuggler_coin: { name: '黑市銀幣', value: 600, stack: 20, rarity: 3, desc: '兩面都磨掉了頭像的銀幣。帝國的錢莊不收，黑市的人只認這個。' },
  medal:        { name: '帝國勳章', value: 850, stack: 2, rarity: 3, desc: '背面刻著編號，卻沒有名字。獵巫者願意收回這種東西。' },
  paybag:       { name: '軍餉袋', value: 2400, stack: 1, rarity: 3, size: [1, 2], desc: '封口蓋著火漆的帆布袋，裡面是一整隊士兵的月餉。' },
  bounty_bag:   { name: '賞金袋', value: 2500, stack: 1, rarity: 3, size: [1, 2], desc: '要犯替自己存的買命錢。拿來買他的命，剛好。' },
  amber:        { name: '琥珀', value: 1000, stack: 2, rarity: 3, desc: '蜜色的琥珀，裡面封著一隻小蟲。島上的商人很喜歡。' },
  sea_chart:    { name: '航海圖', value: 1500, stack: 1, rarity: 3, size: [2, 1], desc: '標了暗礁與私人航道的海圖，跑船的人搶著要。' },
  lamp:         { name: '黃銅油燈', value: 420, stack: 2, rarity: 2 },
  pocketwatch:  { name: '懷錶', value: 900, stack: 1, rarity: 3 },
  candlestick:  { name: '銀燭台', value: 1300, stack: 1, rarity: 3, size: [1, 2] },
  ruby:         { name: '紅寶石', value: 3200, stack: 1, rarity: 4 },
  gold:         { name: '金條', value: 5000, stack: 1, rarity: 4 },
  painting:     { name: '油畫', value: 9000, stack: 1, rarity: 4, size: [3, 2], desc: '海崖莊園的舊藏，畫的是還沒崩毀的城牆。' },
};
