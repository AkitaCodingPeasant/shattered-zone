# 角色模型與動作

## 入口

| 改動 | 位置 |
|---|---|
| 角色的身體與握法 | `src/game/chibi.js` 的 `WEAPON_HOLD` 等，共用尺寸、材質與基本幾何在 `src/game/chibiParts.js` |
| 一般胸甲與頭盔 | `src/game/armorArt.js` 的 `ARMOR_BODY_LOOKS`、`ARMOR_HEAD_LOOKS`。格式、幾何工具與各稀有度的外觀風格寫在同檔開頭。同材質的小零件要合成一個幾何，減少繪製次數 |
| 陣營的帽子、披風等標誌 | `src/game/factionGear.js` 做零件，`src/game/chibi.js` 的 `addGear()` 決定誰戴什麼。標了 `hat()` 的戴頭盔時收起，其餘穿盔甲也留著。新帽子要在 `HAT_FIT` 填蓋住頭髮的高度，帽子底下的頭髮才會壓平、不穿出來 |
| 陣營專屬盔甲 | 外觀在 `src/game/factionArmorArt.js`，各陣營的等級與套組在 `src/data/factionArmor.js`。數值在 `src/data/armor.js`，敵人照這份清單穿 |
| 武器模型 | `src/game/weaponArt.js` 的 `WEAPON_BUILDERS`（一把一組零件）。材質、造型工具、各稀有度的外觀風格與不能改的位置寫在同檔開頭 |
| 配件的外觀 | `src/game/weaponModArt.js`。`LOOKS` 是配件造型，`MOUNTS` 是每把武器的安裝位置；新武器有瞄具、槍口、劍首或弩匣槽時要加一筆，原廠零件用 `weaponArt.js` 的 `stock()` 包起來才會被換掉。角色預覽的武器選單下方可選配件 |
| 合併武器網格與舊版角色模型 | `src/game/models.js` 的 `makeWeaponMesh()` 等模型函式 |
| Boss 模型與專屬裝備外觀 | `src/game/bossModels.js`、`src/game/bossGear.js`、`src/game/windpassBossModels.js`。欄位見 [Boss 裝備說明](boss-gear.md) |
| 物品圖示模型與角色背包 | `src/game/itemModels.js`，醫療、物資、任務物品與配件在 `src/game/miscItemModels.js`。離屏渲染由 `src/ui/itemIcons.js` 處理 |
| 人物姿勢、走路腳步、活動武器零件 | `src/game/chibi.js` 的 `poseChibi()`、`poseChibiFeet()`、`updateChibiProps()` |
| 沒穿胸甲時的衣服、靴子、披風 | `src/game/clothes.js` 的 `CLOTHES`，每個陣營一套，穿上胸甲就換掉。沒指定 `accent` 時袖口用 `TRIM` 的顏色。Boss 建模時傳 `plain: true`，維持素面身體 |
| 走路與跑步動作（依武器） | `src/game/runMotion.js`。`RUN_STYLES` 是各種跑姿，`WALK_STYLES` 是平常走路時武器的變化（維持朝前，隨時能出手），`CALM_STYLES` 是巡邏與演出時的放鬆拿法（扛肩、當手杖、垂在身側）。`BY_HOLD` 依握持方式、`BY_WEAPON` 依武器指定用哪一種，欄位寫在檔案開頭 |
| 扛著、垂下武器與架刀（目前只有傭兵用） | 刀劍與長槍沒有防備時站著、走路都扛在肩上，由 `runMotion.js` 的 `restStyle` 決定。其他在 `src/game/chibi.js` 的 `HOLDS`：`restPose` 是沒有防備時站著垂下的姿勢，`guardPose` 是近戰架在身前的姿勢。套用程度由 `poseChibi()` 的 `rest`、`guard` 決定，敵人用 `restsWeapon`、`guardsBlade`、`raisesWeapon`、`relaxed` 覆寫 |
| 裝填、拉栓、上弦 | `src/game/reloadMotion.js`。`RELOADS`、`CYCLES` 一種方式一個函式，欄位寫在檔案開頭；手上的彈藥是 `HELD`、彈出的空殼是 `SPENT`。武器用哪一種由 `chibi.js` 的 `WEAPON_HOLD` 決定（填 `muzzle` 是前裝槍，其他填 `reload`）。會動的零件（折開的槍管、槍栓、轉輪、弩匣、弩弦、弩矢）在 `weaponArt.js` 用 `joint()` 包起來，合併模型時會各自獨立。遊戲鏡頭從高處往下看，動作要看得到武器離開朝前的位置，只動手看不出來。聲音的內容與時間點在 `src/data/weaponSounds.js`，改動作時間時要一起改 |
| 拉弓、放箭 | `src/game/bowMotion.js`。檔案開頭是拉距 `PULL`、拉滿時的姿勢 `FULL`、放箭後收手的時間；弦長固定，弓臂彎多少由拉距算出來。弓臂（`limb`，每邊兩節）和弓弦（`bowstring`，左右兩段）由 `weaponArt.js` 的 `bow()` 產生，新的弓用同一個函式就會動。進度來自 `poseChibi()` 的 `draw`，沒填 `draw` 時弓會放鬆 |
| 近戰的揮砍與命中聲 | `src/data/meleeSounds.js`。`SWINGS` 是揮砍種類，`STYLES` 指定每把武器用哪種揮砍與命中聲，新武器沒列就當成劍。揮砍聲由 `raid.meleeSwing()` 在出刀前提早播，最響時剛好打中；命中聲在 `raid.meleeStrike()`，分打到肉、打穿盔甲、被盔甲擋下。重擊的下劈與砸落另外播打到地面的 `GROUND`；Boss 打到地面的招式用 `enemyAudio.js` 的 `slam`、`groundHit`、`bladeStuck` |
| 腳步、治療與搜索的聲音 | `src/data/bodySounds.js`。腳步在 `chibi.js` 的 `footfall()` 回報腳落地時播，奔跑時踩在草地或泥土上（`world.softGround()`）沙沙聲較大；搜索聲依容器材質（`MATERIALS`）不同，由 `raid.rummage()` 播，新容器沒列就當成木頭；治療聲跟著使用進度走，時間點在 `HEAL_CUES`，被打斷就不再播 |
| 倒下動作與倒地姿勢 | `src/game/fallMotion.js`。`CLIPS` 是七種動作的影格，`pickFall()` 依受擊方式選動作。戰局由 `src/game/falls.js`（`raid.falls`）播放：避開牆與高低差，播完才重新合併網格。屍體換過裝備後要呼叫 `raid.falls.refresh(mesh)`，姿勢才不會跑掉 |
| 從趴倒爬起來（目前只有演出用） | `src/game/riseMotion.js`，影格格式與播放沿用 `fallMotion.js` |
| 近戰動作的關鍵影格與鐵拳招式 | `src/data/meleeAttacks.js`（傷害與時間在 `meleeStats.js`）、`src/game/meleeMotion.js`、`src/game/ironFistMotion.js` |

## 角色預覽與資源

- 角色預覽的「Boss 合覽」並排顯示賈許、鐵拳、杭特、焚風里昂、浪人利西昂、狂怒費里、男爵巴斯蒂安、徵收官歐德、決鬥者萊卡、藥劑師賀朗特、聽風者索爾坎、鑄砲匠巴爾薩、蒼鷺・艾德蒙、鐵閘・奧德溫、風行者・凱隆、艾爾與鳳凰騎士三人。雙擊角色可拉近檢視。只有帶小隊的 Boss（焚風里昂、蒼鷺・艾德蒙、鐵閘・奧德溫）、渡鴉與白渡鴉、男爵、風行者・凱隆、艾爾和商人有自己的分類，其他 Boss 都在合覽看。
- 「Boss 陣容」選「商人」可看奧托、瑪戈、博爾明、賽伊、奧菲娜和德里克，只有待機、走路、巡邏、跑步，另有「遞出證件」（奧托是委託單、德里克是通行證）。德里克的代號是 `derek`；他的低束髮 `lowTied` 是角色專用，不會出現在玩家的鏡子裡。模型與待機姿勢在 `src/game/traderModels.js`：`LOOKS` 是體型與配色，`GESTURES` 是各自的待機動作。戰局的任務 NPC 外觀在 `src/data/questNpcs.js`：填 `trader` 就用商人模型（目前只有賽伊），其他人仍用 `look`。
- 黑商的陣營標誌是霧灰油布短披、垂在胸前的灰圍巾與腰間點亮的油燈，穿盔甲、戴頭盔都留著；沒戴頭盔時露出頭髮與臉。黑商的頭盔後頸都垂著油布、配琥珀色，劫掠民的頭盔都綁橘頭巾。油布配色 `OILCLOTH` 與油燈 `makeOilLamp()` 在 `src/game/clothes.js`，賽伊共用同一套，但他的油燈是熄的。陣營的衣服色 `color` 與腰帶色 `accent` 在 `src/game/factions.js`。
- 其他陣營的標誌：獵巫者是深紅披風與四芒星銀扣，披風跟著胸甲等級變華麗（`makeWitchCape()`：1 級以下短披風、2 級長披風、3 級銀滾邊與背後橫銀帶、4 級加肩披與背後銀星、5 級更長並加黑寬邊、立領與銀鍊；等級看抗射，隊長至少 3 級），平常不戴帽子，2 級頭盔是紅邊三角帽（瑪戈戴同一款）；劫掠民是整圈毛皮，鐵鏽橘頭巾；拾荒者是背上的鋪蓋捲，破邊草帽；曼斯頓正規軍是暗磚紅與鐵灰雙色的披肩與背後布條，寬帽舌的軍帽。正規軍在海崖港城的指定據點出現；3 級步兵甲是紅鐵雙色棉裙與交叉皮帶，4 級紅纓軍盔的帽舌輪廓和軍帽相同。
- 格森斯獵團（代號 `tribe`）的裝備由奧菲娜販售，在斷風山驛出現。標誌是葉片疊成的綠披肩與領口的白毛（`makeLeafMantle()`），穿盔甲也留著；盔甲 2～5 級，等級越高鹿角越大。
- 「背包」和武器頁一樣依陣營分塊，角色背對鏡頭，清單讀 `src/data/factionPacks.js`。披風較厚的陣營把背包往外掛，距離在 `chibi.js` 的 `PACK_OUT`；拾荒者背大背包時收起鋪蓋捲。
- 「武器」依陣營分塊，兩個陣營並排，可只看一個陣營，或選「不分陣營」讓每把武器只排一次。共用的武器每個陣營都會排，只有該陣營會拿的標金色。清單讀 `src/data/factionWeapons.js`；沒有陣營拿的（Boss、神工與特殊武器）放最後一塊。
- 「盔甲組合」依陣營分塊，每塊只排該陣營自己的胸甲與頭盔，可用「顯示哪些組合」只看一個陣營；「陣營」一列一個陣營、一欄一個等級。兩頁都讀 `src/data/factionArmor.js`，新盔甲加進清單就會出現；不屬於任何陣營的放 `NEUTRAL_ARMOR`，由玩家與傭兵穿。
- 狂怒費里的牛角獨眼重盔、疊片重甲、掙斷的鎖鏈、背部符文匣與架銃姿勢在 `src/game/wardenModel.js`。奔跑由同檔的 `poseWardenRun()` 處理：上身前傾並隨腳步晃動，雙手把符文銃橫抱在胸前。蓄力和開火時，槍管上緣與背部的符文會發光。

- 男爵巴斯蒂安（開發時簡稱典獄長，程式代號 `baron`，`warden` 是狂怒費里）軍禮服、披肩和口枷在 `src/game/baronModel.js`，腥紅斧槍在 `bossGear.js` 的 `baronHalberdGun()`，後梳油頭是 `chibiHair.js` 的 `slickback`。招式的關鍵影格在 `src/game/baronMotion.js`，時間、位移與戰鬥數值在 `src/data/baron.js`，戰鬥行為在 `src/game/baron.js`，身體位移直接取自影格的 `travel`。Boss 陣容選「典獄長・男爵巴斯蒂安」再按「攻擊」，可連播或單選招式，鏡頭會跟著他移動；「裝填」和「翻滾」也有專屬動作。

- 徵收官歐德的外觀與大盾在 `src/game/collectorModel.js`，招式影格在 `collectorMotion.js`，數值在 `src/data/collector.js`，戰鬥行為在 `collector.js`。在 Boss 合覽選「攻擊」或「裝填」可播放。演出借用有專屬姿勢的 Boss 時，會呼叫模型的 `userData.ownPose`。
- 萊卡、賀朗特與索爾坎的外觀在 `src/game/duelistModel.js`、`apothecaryModel.js`、`listenerModel.js`，影格在同名的 `…Motion.js`，數值在 `src/data/` 的同名檔案。賀朗特不在本作當 Boss，模型與動作留給劇情過場。三人共用 `bossClips.js` 的影格格式與擺姿勢函式。在 Boss 合覽選「攻擊」可播放全部或單一招式。
- 艾爾（程式代號 `air`）目前只有模型與動作，還沒有戰鬥行為，不會出現在戰局、Boss 挑戰與競技場。外觀在 `src/game/airModel.js`，`setAirMana()` 控制掌心、劍身與腳下衝擊環的藍光；影格在 `airMotion.js`，凌亂側分是 `chibiHair.js` 的 `sweptMessy`，白髮另外在 `forelock()`，兩邊要用同一條分線；頭頂高度與兩側寬度由 `shapeSwept()` 一起調整。披風、魔力的光與小管藥水由同檔的 `poseAir()` 依動作和時間決定，時間讀 `src/data/air.js`。招式有瞬斬、折光連斬、掌前衝擊、貫穿衝擊、三個方向的踏空閃避、喝藥水與魔力見底。Boss 陣容選「艾爾」可看三個角度，按「攻擊」播放全部或單一招式；預覽裡不會真的位移。
- 鑄砲匠巴爾薩的模型在 `src/game/founderModel.js`，`setFounderProps()` 控制砲管與炸彈的熱度、炸彈在背上或手上、大笑和焦黑的臉。壓制、蓄力、暈眩的姿勢在 `founderMotion.js`，時間讀 `src/data/founder.js`。在 Boss 合覽查看。
- 城堡守將鐵閘・奧德溫（程式代號 `gatekeeper`）的模型在 `src/game/gatekeeperModel.js`，`setGatekeeperRage()` 控制追擊時眼縫的紅光。招式影格在 `gatekeeperMotion.js`，時間讀 `src/data/gatekeeper.js`；`stand` 是只給入場演出用的站姿。火槍手的模型在 `gateGunnerModel.js`，和他共用材質與鐵閘紋章，動作沿用一般小人；半身甲與寬簷盔就是真的盔甲物品（`gate_coat`、`gate_helm`），護腕與護脛用胸甲外觀的 `cuff`、`greave` 掛在手腳上。Boss 陣容選「鐵閘・奧德溫與火槍手」查看外觀。
- 風行者・凱隆（獵團弓手）在 `src/game/stagArcherModel.js`。鹿角從額頭長出，根部位置是 `ANTLER_ROOT`；專屬長髮是 `chibiHair.js` 的 `antlered`，在角根分成內外兩道繞過去，移動鹿角時兩邊要一起改。他的弓是 `weaponArt.js` 的 `still_bow`，和遺物「風行長弓」是同一個模型；短披肩由 `mantle()` 建立，遺物「風行者的披肩」共用。箭後面的綠色軌跡是 `effects.js` 的 `arrowTrail()`。
- 渡鴉（精銳部隊）的模型在 `src/game/ravenModel.js`，由 `bossModels.js` 的 `makeRaven(武器, 背上的武器, 髮型, 是否為白渡鴉)` 組成，外觀和實際穿的盔甲、背包無關。髮型有三種（`RAVEN_HAIR`），從兜帽開口露出，同一隊不重複。`holdRaven()` 依手上的武器顯示背上那把，`poseRavenCape()` 接在 `poseChibi()` 之後讓披風飄動。角色預覽的 Boss 陣容選「渡鴉與白渡鴉」可並排看四種配備與三種髮型；白渡鴉是同一套模型換色（`whiten()`）。
- 渡口騎士蒼鷺・艾德蒙（程式代號 `ferryKnight`）的模型在 `src/game/ferryKnightModel.js`，招式影格在 `ferryKnightMotion.js`，戰鬥行為在 `ferryKnight.js`。手下（盾兵、槍兵、弩兵各兩名）的模型、影格、行為在 `ferryGuardModel.js`、`ferryGuardMotion.js`、`ferryGuard.js`。全部數值在 `src/data/ferryKnight.js`，影格的出手與收招時間也讀這裡。大盾的弧度就是擋得住的角度（`FERRY_SHIELD.arc`，120 度）。弩兵探頭時真的會往旁邊移動位置，影格只擺身體的傾斜，所以預覽裡看不到橫移。全隊共用的情報與近身名額在 `ferryKnight.js` 的 `FerryBand`。他在柳渡村的裝船碼頭出現，遺物長矛與頭盔沿用這份模型（`BOSS_WEAPON_LOOKS.heron_spear`、`FERRY_HEAD_LOOKS`）。Boss 陣容選「蒼鷺・艾德蒙與小隊」查看外觀。

- 鳳凰騎士三人（雷恩、萊特、羅蘭）在 `src/game/elementTrio.js`，白袍、桂冠與背後的鳳凰徽共用，元素色（`looks` 的 `accent`、`glow`）決定尾羽與寶石，肩上的火焰、閃電、冰晶在 `shoulderCrest()`。
- 符文銃的模型在 `src/game/models.js` 的 `makeRuneGun()`。在角色預覽選「單一角色」和「符文銃」可查看槍身與握法。「攻擊」會播放快速連射，槍身水平後退再回位，雙手跟隨握點移動。

- 走路與跑步的前傾、踏步和腳尖方向跟著移動方向（`gait.x`、`gait.z`），不是面向：玩家永遠面向滑鼠，會側著跑或倒著跑。裝填、治療與攻擊會蓋過跑步的拿法。費里、男爵、利西昂、克西桑特與鳳凰騎士設了 `userData.ownRun`，使用自己的跑姿。
- 頭盔（`headGear`）、帽子與面罩掛在 `head` 底下，會跟著頭轉。造型函式仍用 `inner` 座標。
- 戰局中的 `Player` 和 `Enemy` 將遊戲狀態轉成姿勢，角色預覽的 `src/preview/characters.js` 也呼叫同一套姿勢函式。刀返的預覽與戰局共用 `bladeParryPose()`。
- 到 `/characters.html` 檢查武器握法、盔甲、陣營、Boss、髮型和姿勢。可用慢速播放、定格或「新舊對照」。新增盔甲外觀時同步檢查預覽排列，新 Boss 遺物組合使用 `BOSS_GEAR_SETS`。
- 「倒下動作」排列一欄一種動作，每 4 秒重播並換一次姿勢。其他排列也能按「倒下」，用「倒下方式」選單指定動作或受擊情況。倒下的風格是玩具兵失去平衡：不流血、不抽搐，落地只輕彈一下。無甲或輕甲（`isLightArmor()`）被遠程武器擊倒時，大多會沿彈道方向擊飛 1.3～1.8 公尺。
- 「髮型比較」把 `chibiHair.js` 的每種髮型排成一欄，由後往前是正面、側面、背面、俯視，可用「髮色」換色，玩家目前的髮型標成黃字。其他排列的「髮型」預設是「隨機」，只影響一般角色，Boss 與商人維持自己的髮型。戰局裡的一般敵人與傭兵也從同一份 `HAIR_STYLES` 隨機抽髮型。玩家預設的外觀是 `src/data/appearance.js` 的 `DEFAULT_LOOK`，在藏身處的鏡子可以換，由 `chibi.js` 的 `setChibiLook()` 套用。`HAIR_STYLES` 的每種髮型都會出現在鏡子裡。新增或修改髮型時，也要看戴兜帽、帽子的陣營與 Boss 有沒有穿模。
- 「合併樣本」上下比對同一個角色：上排是目前的多零件模型，下排由 `src/game/chibiMerge.js` 合成骨架網格，用來減少繪製次數。髮型與髮色選單對下排無效。
- 戰局的一般敵人與傭兵（`mergesModel` 為 `true`）看得到時會合併，由 `raid.mergeVisible()` 一幀處理一個。玩家與 Boss 維持零件。`setChibiArmor()`、`setChibiWeapon()`、`setChibiPack()`、`setChibiHair()` 會先呼叫 `unmergeChibi()` 拆回零件，之後再重新合併。直接增減或隱藏身上零件的新程式，也要先呼叫它。新增會動的零件時，加進 `mergeChibi()` 的 `bones`；會單獨出現的加進 `separate`。
- 浪人利西昂的灰色大衣、交領短衣、淡藍圍巾、左肩漆甲與背掛刀鞘在 `src/game/roninModel.js`。大衣的輪廓共用 `seams`，滾邊與補片都從它計算，武士刀在 `bossGear.js`，露額的後梳馬尾與三道髮流在 `chibiHair.js`。
- 浪人的反握跑姿與四段連擊在 `src/game/roninMotion.js`。在「Boss 合覽」選「攻擊」可連續播放直劈、突刺、橫砍與副手三管連射，也可單選招式。三管火槍在 `src/game/models.js` 的 `makeTripleGun()`，槍管與火光共用 `TRIPLE_MUZZLES`。
- 選「刀返」時，浪人甩刀後會把刀移向身側，副手抬起長槍型三管火槍連射三發。這段與攻擊連段共用架槍、連射及收槍動作。
- 浪人出刀途中用左手槍管撥開子彈的動作是 `roninMotion.js` 的 `poseRoninGuard()`，疊在刀招姿勢上，只動左手與頭，依來彈方向分前、左、右、後四種架勢。突刺的刀橫在胸前，所以槍管壓低。
- 戰局中的刀招由 `roninStrikeAt()` 依 `src/data/ronin.js` 的時間重排，從待機起手並在蓄力時停住。換動作時用 `blendRoninPose()` 銜接。星芒、裂痕、前衝殘影與刀光的點綴（`flourish()`）在 `src/game/roninEffects.js`，只影響畫面；刀光和其他人共用 `src/game/meleeTrails.js`，戰鬥與演出都由 `cut()`、`blade()` 出手。
- 共用幾何、材質與貼圖標記 `userData.shared = true`，戰局結束時才會略過這些資源。角色受擊發光時會複製材質給該角色使用。涉及視野裁切的模型變更另見 [視野與顯示系統](vision.md)。
