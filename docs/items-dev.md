# 物品與存檔開發

玩家操作見 [遊玩指南](gameplay.md)。遺物、內建刻印、Dev 召喚護符與開發者武器見 [Boss 裝備說明](boss-gear.md)。

## 常見改動

| 想改哪裡 | 入口 |
|---|---|
| 物品名稱、類型、格數與掉落 | `src/data/items.js` 的 `ITEMS`、`SIZES`、`LOOT` 和 `BOSS_DROPS`。醫療與任務物品的圖示模型加在 `src/game/miscItemModels.js` 的 `BUILDERS` |
| 雜物 | 名稱、單價、尺寸與描述在 `src/data/junk.js`，描述用幾句話帶出用途，配方、擴建費用或 `BARTER` 改了要一起改；模型在 `src/game/junkItemModels.js`，再到 `containers.js` 填從哪幾種箱子開出來（最多三種，玩家才猜得到去哪裡找）。只從[隨機事件](random-events.md)來的（軍餉袋、賞金袋）寫在 `src/data/raidEvents.js` 的 `CARGO` 與 `src/data/localEvents.js` |
| 箱子的種類、內容、搜索速度與佔地 | `src/data/containers.js`，外觀在 `src/game/containerArt.js`。遊戲、地圖預覽和編輯器都讀這一份。位置在各地圖 `objects.js` 的 `CRATES`。調掉落表時比較各種箱子的平均價值，避免整張地圖的收入跑掉 |
| 耐久、修理、啞火 | 數值與算式在 `src/data/durability.js`，盔甲扣耐久在 `src/data/armor.js` 的 `armorHit()`。`dur`、`maxDur` 存在物品實例上，武器全新時沒有這兩個欄位。不會壞的武器填 `noWear`。玩家的磨損與啞火在 `player.js` 的 `wearWeapon()`、`misfire()`，排除的狀態在 `weapon.js`，動作在 `reloadMotion.js` 的 `cyclePose()` |
| 醫療包 | 耐久、速度、價格、掉落時剩幾成與舊存檔補償在 `src/data/medkits.js`，使用過程在 `src/game/kitUse.js`（玩家與敵人共用），動作與聲音的進度在 `src/data/bodySounds.js` 的 `KIT_POSE`。剩餘耐久存在物品實例的 `left`，全新的沒有這個欄位（箱子用 `rollTable()` 開出全新的，敵人身上的用 `rollWorn()`）；合併（`kitsMerge()`、`mergeKits()`，由 `planMove()` 呼叫）補滿的有，仍算用過。`Grid` 的 `count()`、`consume()` 不算用過的，交付任務只收沒用過的 |
| 藥水 | 價格、喝的秒數與給的狀態在 `src/data/potions.js`，效果、持續時間與顏色在 `src/data/status.js`，喝的過程在 `src/game/potionUse.js`。外觀都是同一種試管，只差顏色（`miscItemModels.js` 的 `potionTube()`，新藥水照樣加一行）。動作在 `chibi.js` 的 `drink`，聲音是 `bodySounds.js` 的 `DRINK_CUES`。只有玩家會喝。新的數值修正要在實際使用處讀取 `status.mul()` |
| 投保 | 保費、寄回局數與信件在 `src/data/insurance.js`，處理在 `src/core/insurance.js`。投保過的物品帶 `ins: true`，等待寄回的在 `save.claims`，由 `main.js` 的 `onRaidEnd()` 推進 |
| 墓碑 | `src/core/grave.js`，存在 `save.grave`，由 `onRaidEnd()` 在陣亡時建立、下一局結束時刪除。戰局中是 `raid.grave`（容器種類 `grave`，用屍體的搜刮介面，敵人不會來搜），由 `raid.js` 的 `placeGrave()` 擺放。從墓碑拿走的投保裝備由 `insurance.js` 的 `settleGrave()` 取消寄回 |
| 奧托的支援 | 條件、次數、內容與信件在 `src/data/aid.js`，處理在 `src/core/aid.js`，由 `main.js` 的 `onRaidEnd()` 在陣亡時呼叫。用過幾次存在 `save.aid`；支援品的實例帶 `aid: true`，不能賣、不能投保、不和一般物品堆疊 |
| 藏身處的製作配方 | `src/data/recipes.js`，`level` 是設施要幾級才開放，升級配件的配方由 `mods.js` 自動產生。設施等級存在 `save.workshop`，由 `src/core/workshop.js` 處理。進度存在 `save.crafts`，由 `src/core/crafting.js` 處理，沒有 `minutes` 的配方立即完成；有的存剩餘秒數，`onRaidEnd()` 用戰局時間 `res.elapsed` 推進；介面是 `screens.js` 的 `craftHTML()` |
| 調整武器數值 | 用[武器調整工具](development.md#武器調整工具)，或直接改 `items.js`、`weaponVariants.js`；近戰招式的數值在 `src/data/meleeStats.js` |
| 彈藥 | `src/data/ammo.js`。火器彈藥的 id 是口徑（`small`、`ball`、`long`、`shot`）加等級字尾，`gunAmmo('_ap')` 列出四種口徑的同一級。圖示在 `itemModels.js` 的 `AMMO_MODELS`：同口徑只換彈頭顏色 |
| 新武器 | `items.js` 加上 `weapon` 定義，變體加在 `weaponVariants.js`，要給敵人拿的加進 `factionWeapons.js`。`ammo` 填口徑。近戰另外在 `meleeStats.js` 加連段數值、在 `meleeAttacks.js` 的 `POSES` 指定姿勢，副攻擊種類填在 `meleeStats.js` 的 `MELEE_ALT`。逐發裝填的槍加 `reloadEach: true`，`reload` 填每一發的秒數。槽位在 `src/data/mods.js` 的 `WEAPON_SLOTS`。模型、握法與配件安裝位置見 [角色模型與動作](animation.md) |
| 新盔甲 | `src/data/armor.js` 設定 `look` 與數值，再接上 `BODY_LOOKS` 或 `HEAD_LOOKS`，以及角色預覽排列。陣營專屬的同時加進 `src/data/factionArmor.js` 的 `FACTION_ARMOR`，那個陣營的敵人就會穿上；不想讓類別商人（瑪戈）也賣的標 `noShop`，就只有同陣營的商人會賣。帽子在 `items.js` 的 `SIZES` 填 2×1，頭盔不用填（預設 2×2） |
| 新配件 | 加在 `src/data/mods.js` 的 `BASE_MODS`，會依 `MOD_GRADES` 展開成綠 `mod_xxx`、藍 `mod_xxx_3`、紫 `mod_xxx_4`；升級也不會變強的填 `only`。新的特殊效果在實際使用處讀取 `def.flags`。圖示模型以 `mod_xxx` 加在 `src/game/miscItemModels.js` |
| 商人的信任門檻、貨品等級、限量、任務開放的貨 | `src/data/traders.js` 的 `TRUST_STEPS`（另外要先開放的地圖在 `TRUST_MAPS`）、`GOODS_LEVEL`、`SHELF_LEVEL`（依商人延後開放）、`stockLimit()`、`QUEST_GOODS`，基本備品是 `GUILD_SUPPLIES` |
| 商人與地圖的解鎖 | 由任務報酬 `rewards` 的 `trust`、`goods`、`meets`、`maps` 給予（欄位見 `src/data/quests.js` 檔頭）。進度存在 `save.progress`，讀寫都經過 `src/core/progress.js` |
| 商人貨架、買價、收購價 | `src/data/traders.js` 的 `homeTrader()`（只決定貨架）、`BUY_MUL`、`SELL`、`SELL_GEAR`、`SELL_BOX`；奧托賣的設施材料是 `MATERIALS`。貨架依物品類型與上架條件產生，再加上商人 `factions` 那些陣營的武器、盔甲與背包（`factionWeapons.js`、`factionArmor.js`、`factionPacks.js`） |
| 黑市 | 貨池、件數、價格倍率與刷新費用在 `src/data/blackMarket.js`，進貨與購買在 `src/core/blackMarket.js`，存在 `save.progress.market`。打完一局由 `onRaidEnd()` 呼叫 `turnMarket()`；介面是 `screens.js` 的 `marketGrid()` |
| 以物易物 | `src/data/traders.js` 的 `BARTER`：商人、商品、信任等級與材料。材料總價要略高於商品價值，不然換來轉賣會賺錢 |
| 倉庫大小、藏身處設施的擴建費用 | `src/data/hideout.js` 的 `STASH_LEVELS`、`ARMORY`、`WORKSHOP`，費用寫成 `{ money, items }`（`ARMORY` 可以加 `stash`，倉庫要先到幾級），付款在 `src/core/costs.js`。倉庫等級存在 `save.stashLevel` |
| 新容器 | `items.js` 加上 `box: { size, cats }`（內部格數、裝得下的 `cat` 或 `holdAs`；`holdAs` 讓雜物另外算成一種收納類別，例如密函是 `doc`；容器也能這樣放進別的容器，鑰匙串是 `keyring`），`count: true` 是算件數的容器（行囊箱、帽子架、衣櫃；後兩個用 `devOnly`、`noShop`、`noVault` 限定開發版，盔甲的 `holdAs` 是部位 `head`、`body`）：每件不論大小只佔一格，`size` 是位子的排法。在 `SIZES` 設定外觀格數，圖示加在 `miscItemModels.js`。要上架就加進 `traders.js` 的 `SHOP_BOXES`（試玩版只有雜物箱、錫匣、黃銅匣）。`vault: true` 是貼身鐵匣，不填 `cats`，禁放的種類在 `grid.js` 的 `VAULT_BANS`；外觀小於鐵匣內部的一般容器可以直接收進鐵匣。內部格子由 `src/core/grid.js` 的 `boxGrid()` 建立 |
| 新鑰匙、銀片憑證 | `src/data/keys.js` 的 `KEYS`，圖示加在 `miscItemModels.js`（`keyShape()` 的握柄外形在 `KEY_BOWS`，每把一種；憑證用 `tokenPlate()`）。`uses` 是可用次數，物品實例的 `uses` 記剩餘次數。鑰匙不上架，取得方式要另外設定：Boss 必掉加在 `items.js` 的 `BOSS_SURE_DROPS`，某個範圍的箱子低機率開出用 `maps/index.js` 的 `crateFinds`，某個兵種額外掉落用 `enemyFinds`（地圖改尺寸或搬動建築時範圍要手動更新）。上鎖的箱子與門放在地圖的 `objects.js`，見 [地圖與編輯工具](maps.md#開發入口) |
| 直接擺在地上或桌上的物品 | 隨機表在 `src/data/groundLoot.js` 的 `GROUND_LOOT`，位置與機率在地圖 `objects.js` 的 `ITEM_SPOTS`，畫面在 `src/game/groundItems.js`。模型和物品格圖示共用 `src/game/itemModel.js`。新模型用了沒出現過的材質組合（雙面、透明、貼圖、平面著色等）時，要在同檔的 `MATERIAL_SAMPLES` 補一件，否則第一次丟到地上會因編譯著色器而卡頓 |
| 新的互動行為 | `src/game/interactions.js` 的 `collect()` 加上一項（欄位見檔頭），按鍵、滾輪選擇、按住進度與提示都由它處理 |
| 開發者物品 | 定義填 `devOnly: true`（召喚護符、聖劍、試驗鑰匙、帽子架與衣櫃）。`ITEMS[id]` 拿得到，但 `Object.keys(ITEMS)` 和所有 `*_IDS` 清單都列不出來，抽裝備、掉落與上架不用自己排除；開發工具要用就指名 `DEV_ITEM_IDS`、`DEV_WEAPON_IDS`、`DEV_SUMMON_IDS`、`DEV_KEY_IDS`。`npm run build` 會先跑 `tools/check-dev-items.mjs`，這些物品寫在名單以外的檔案（掉落表、地圖等）就停止建置，發布也會跟著失敗 |
| 稀有度 | 物品定義的 `rarity`（1～6，任務物品不填；5 神工是最強，6 傳世只代表特殊）。武器價值的基準寫在 `items.js` 的 `RARITY`。配件倍率在 `src/data/mods.js`，敵人配件的機率在 `ENEMY_MOD_GRADES`，掉落表用 `mod:<稀有度>` 抽配件 |
| 新任務 | `src/data/quests.js` 加上委託與報酬。支線填 `side: true`，`give` 給的任務物品弄丟了會自動補回倉庫（`game/quests.js` 的 `returnQuestItems()`），給一般武器則送給玩家、不補，順序與報酬用 `/quests.html` 檢查。前置任務可以填好幾個，要全部完成才開放。改槍委託用 `custom` 目標，條件寫在 `src/data/customOrders.js`，要確定裝得出來、而且原廠武器過不了。先拿再放的任務用 `take` 接 `plant`（`after` 指向 `take`，`item` 相同）。新的目標類型在 `src/game/quests.js` 的 `QuestTracker` 和 `objText()` 處理，戰局任務頁的分類在 `src/ui/raidQuests.js` 的 `TYPES` |
| 特殊行動 | `src/data/operations.js`，見 [特殊行動設計](special-operations.md#開發入口) |
| 任務道具（要帶出來的） | `items.js` 加 `cat: 'quest', quest: true, noVault: true` 的物品與圖示模型，任務目標用 `retrieve`（帶出去，填 `after` 的話前一個目標達成後才出現）或 `take`（拿到後用 `plant` 放到別處）列出候選點。`raid.placeQuestItem()` 開局時擺出來 |
| 任務 NPC | 外觀在 `src/data/questNpcs.js`，位置與台詞在任務的 `talk` 目標，模型在 `src/game/questNpc.js`，對話時左下方的人像在 `src/ui/speaker.js`（戰局裡的角色用話題的 `person` 和他的 `makePortrait()`，見奧托的熟人），嗓音在 `src/data/voices.js`。不放進 `raid.enemies`，所以敵人看不到、子彈也打不到 |
| 舊存檔補發 | `src/core/save.js` 的 `loadSave()`，參考一次性遷移旗標 `gotRunesV2`。Dev 軍械庫的發放清單在 `src/ui/screens.js` |

## 物品、格子與顯示

- `makeItem()` 建立物品實例。武器持久化欄位包括 `id`、`qty`、`mag`、`mods`、`ammo`。戰鬥數值用 `effectiveDef(item)` 合併配件，再用 `shotDef()` 套上彈藥。兩者都有快取。武器的槽位在 `mods.js` 的 `WEAPON_SLOTS`，變體沒列就沿用底版；拿掉槽位時，讀檔會由 `save.js` 的 `returnMods()` 把裝在上面的配件退回倉庫，不必另寫轉換。
- 倉庫、口袋、背包內部與搜刮容器都使用 `src/core/grid.js` 的 `Grid`。物品的 `x`、`y` 記錄格子位置，`r` 記錄轉 90°，大小用 `itemSize(it)` 讀取；要算物品在某個格子裡佔多少，用 `grid.size(it)`（算件數的容器一律 1×1）。改既有物品的尺寸時，舊存檔要重新擺放，參考 `save.js` 的 `refitHelms()` 與旗標 `helmSizeV1`、`helmSizeV2`。口袋與背包由 `Carry` 包起來，`player.bag` 負責彈藥和醫療物品的查找與消耗。
- 有分隔的背包在 `items.js` 填 `sections`（每個隔間 `[x, y, 寬, 高]`，`pack` 是外框），`Grid.fits()` 只讓物品放在單一隔間內，沒蓋到的格子不能用。模型加在 `itemModels.js` 的 `PACK_BUILDERS`，哪些陣營會背填在 `factionPacks.js`，掛在身上的高度在 `chibi.js` 的 `PACK_MOUNT`。敵人背的背包是 `ENEMY_PACKS`，前期地圖用 `difficulty.js` 的 `packs` 另外指定。
- 倉庫、戰局背包與信箱附件共享 `src/core/slots.js` 的欄位介面。拖放與快速移動都沿用 `planMove()` 和 `moveItem()`。信箱附件標為 `takeOnly`，只能領出。拆分堆疊用 `planSplit()`，選數量的視窗是 `src/ui/splitBox.js`。物品的 `lock` 是固定、`safe` 是鎖定；鎖定的檢查在 `planMove()`、`transfer()` 和 `Grid` 的數量與消耗，新增會動到倉庫物品的功能時沿用這些函式就不會漏掉。
- 倉庫的篩選種類在 `src/ui/screens.js` 的 `FILTERS`，比對物品的 `cat` 或 `holdAs`，圖示用 `icon` 指定的物品；新增 `cat` 時要歸進其中一種。篩選後的排法只供顯示（`Grid.compact()`），物品格仍帶真正的欄位與格子序號，收在容器裡的欄位名稱是 `in.stash/…`。玩家動手把東西收進倉庫的新操作要走 `StashScreen.putStash()`，篩選中才擋得住。
- 任務的上交在 `src/game/quests.js`：`giveChoices()` 列出能交的東西與不能交的原因，`giveItems()` 扣除並把已交的數量記在 `prog`。武器與盔甲（`picksGear()`）由玩家在交付格選，自動填入的規則是 `autoGear()`，交付視窗是 `StashScreen.renderGive()`，會交出什麼看 `givePlan()`。
- 商人交易頁的待售區是 `save.sale`（`save.js` 的 `saleGrid()`），只在 `StashScreen.selling` 時有東西：放進去走 `toSale()`，離開交易頁、離開倉庫或讀檔時由 `returnSale()` 放回倉庫。
- 倉庫的暫存欄位是 `save.table`（`save.js` 的 `tableGrid()`），只在倉庫畫面開著時有東西：離開前要通過 `StashScreen.tableEmpty()`，中途關掉遊戲則在讀檔時送回倉庫。快捷欄的數字鍵記在物品上（`it.hot`），規則在 `src/core/hotbar.js`；新的可使用物品要讓 `canHotkey()` 認得，並在 `Player.useHot()` 接上使用動作。
- `src/ui/itemCell.js` 提供物品格與詳情說明。`itemIcons.js` 離屏算出每種物品的 3D 圖示並快取；介面一律用 `iconHTML()`，沒畫過的會排隊、每幀畫一點再補上，不要在介面裡直接呼叫會停住畫面的 `iconURL()`。`floatWin.js` 管理最多三個可拖曳的詳情視窗，內容用 `setContent()` 更新。`itemViewer.js` 是詳情視窗裡可旋轉的 3D 檢視，和圖示共用離屏渲染器。`gridView.js`、`modPanel.js` 與 `dragdrop.js` 管理欄位、改裝和拖放。
- 物品格的藍框與詳情頁的「需要用到」讀 `src/game/needs.js` 的 `neededItems(save)`（任務要交的物品與各設施下一級的材料，以及倉庫裡的數量），畫面把它當 `needs` 傳給 `gridHTML()` 與 `detailHTML()`。戰局用出發時算好的 `raid.needs`。新增會升級的設施時，把它加進 `nextUpgrades()`

- 倉庫的列數固定，滿了就放不下。玩家的操作用 `stash.add()`，整份放不放得下先問 `canAdd()`；非玩家操作送回來的東西用 `save.js` 的 `stashOrMail()`，放不下會寄到信箱。倉庫的 `addGrow()` 會無視等級，只給舊存檔轉換與 Dev 按鈕用。
- 改了物品、背包、容器或武器架的尺寸，要把 `save.js` 的 `SIZE_VERSION` 加 1，舊存檔才會重排（`refitAll()`）。背包格數改變時，`factionPacks.js` 的 `STEPS` 與 `mercenaryTempers.js` 的 `cells` 也要一起看。背包最寬 6 格，介面的欄寬照這個留。

## 存檔、死亡掉落與任務

- 通行證一類的道具在 `items.js` 填 `keepOnDeath`（陣亡時回倉庫）與 `pass`（放行的據點名稱、到哪張地圖時收回），存檔處理在 `src/core/passes.js`。要認這張證件的據點在 `maps/index.js` 的 `garrisons` 填 `pass`，放行判斷在 `src/game/truce.js`。由任務的 `give` 寄出，抵達前弄丟會自動補回倉庫。
- 三個存檔各自獨立，讀寫都在 `src/core/save.js`：`openSlot()` 切換，`loadSave()`、`writeSave()` 只動目前的存檔，`slotInfo()` 給選存檔畫面（`src/ui/saveSlots.js`）。存檔 1 沿用舊的 key。讀取或轉換舊存檔出錯時，`loadSave()` 與 `openSlot()` 回傳 `null`，並擋住 `writeSave()`，原本的內容不會被新存檔蓋掉；`openSlot()` 每次成功打開會先把原文留成備份，`restoreSlot()` 只給讀不出來的存檔用。匯出是 `exportSlot()`；匯入先用 `readSaveFile()` 檢查，再用 `importSlot()` 寫入。檔案可能是別人給的，所以會拿掉文字裡的 HTML 符號，並擋下這個版本不認得的物品與地圖；存檔新增放物品的欄位時，要加進 `readSaveFile()` 的檢查。換存檔時 `StashScreen.reset()` 清掉畫面狀態。
- 成就存在 `save.achievements`（`counts` 累積數字、`levels` 已達成的等級，只升不降），清單與門檻在 `src/data/achievements.js`，計算在 `src/core/achievements.js`。`writeSave()` 每次都會檢查有沒有新達成的，有就跳無聲的通知。戰局中的判定在 `src/game/achievements.js`，只有正式戰局才有 `raid.achievements`；要記新的數字就呼叫 `raid.achievements?.add(項目)`，直接看存檔就能判斷的（地圖、任務）加在 `core/achievements.js` 的 `FROM_SAVE`。主選單的總成就另外存在瀏覽器的 `grayzone_achievements`，刪除存檔不會清掉。清單介面是 `src/ui/achievements.js`，戰績牆是 `src/game/trophyWall.js`，位置在 `data/hideout.js` 的 `TROPHY_WALL`。
- 難度存在 `save.mode`，數值在 `src/data/gameModes.js`，選擇畫面是 `src/ui/modePicker.js`。戰局中讀 `raid.mode`：玩家受傷在 `Player.damage()`，反應、瞄準、誤差與近戰節奏由 `Enemy` 的 `mode`、`reaction`、`aimDuration`、`windupMul` 套用；`mode` 預設是一般難度，只有 `Grunt` 與傭兵改讀 `raid.mode`，所以 Boss 不受影響。血量例外，`Enemy.hpMul` 直接讀 `raid.mode`，Boss 也算；換難度或敵我改變時用 `fitHp()` 重算。
- 新存檔帶 `opening: true`，`main.js` 看到它就進新手關，不開倉庫；撤離或跳過時 `finishOpening()` 刪掉它、給起始物資，並留下 `save.intro`（還沒播的序章：`arrival` → `departure`，播完刪掉）。舊存檔沒有這個欄位。新手引導學過的步驟記在 `save.tips`，同時刪掉；步驟文字在 `src/data/tutorial.js`，完成條件在 `src/game/tutorial.js`（學會 Shift＋左鍵搜刮記成 `grab`），畫面在 `src/ui/hintBar.js`。每張地圖都有的首次提示（`HINTS`）記在 `save.hints`，一直保留。「走過一次可以跳過」記在 `localStorage` 的 `grayzone_opening_done`，不屬於任何存檔。
- 玩家的名字是 `save.name`，序章登記後才有，舊存檔補預設名。字數、預設名與商人的稱呼在 `src/data/playerName.js`，不能取的角色名字在 `src/data/nameReplies.js`；商人的台詞要顯示 `{名字}`、`{稱呼}` 時，先經過 `core/progress.js` 的 `speech()`。
- 存檔的出戰裝備格式為 `loadout { weapons, runes, armor, pockets, backpack, vault }`。`vault` 是裝備中的貼身鐵匣，陣亡時由 `main.js` 的 `onRaidEnd()` 保留。戰局中它不算在 `player.bag` 裡，所以彈藥與醫療用品不會從鐵匣消耗。新增物品欄位時要考慮舊存檔與既有 Dev 補發。
- 死亡掉落由 `raid.onEnemyKilled()` 建立。一般敵人掉身上的武器與盔甲，物資依 `LOOT` 與 `ENEMY_PACKS` 配置。Boss 遺物件數由 `rollBossDrops()` 決定，細節見 [Boss 裝備說明](boss-gear.md)。
- 任務進度存在 `save.quests[id] = { state, prog }`。正常入場時把副本交給 `QuestTracker`，Boss 模擬與試玩不追蹤。推進時用 `ui.notice()` 顯示在角色下方的提示欄；目標全部達成、或向商人交付完成時，用 `src/ui/questToast.js` 在右下角跳出通知並播任務完成的短配樂（撤離配樂播放中會排隊等它播完）。`onEnemyKilled()` 回報擊殺，指定武器取 `applyDamage()` 記下的 `lastPlayerWeapon`。
- 託運（轉移撤離點直接前往下一張地圖）沿用倉庫畫面：`StashScreen.openShipping()` 把 `ctx().stash` 換成 `src/core/shipment.js` 的託運格，內容暫存在 `save.shipment`，由 `deliverShipment()` 送進倉庫。格數是 `config.js` 的 `SHIP_GRID`。
- 結束時 `QuestTracker.result(outcome)` 依進度模式算結果，`main.js` 用 `applyQuestResult()` 寫回。報酬與任務物品透過 `core/mail.js` 的 `sendMail()` 寄到 `save.mail`。
