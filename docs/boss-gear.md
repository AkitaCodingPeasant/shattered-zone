# Boss 遺物、專屬掉落與裝備特殊效果

這份文件涵蓋 Boss 遺物、掉落、召喚以及特殊裝備的開發入口。精確數值以資料檔為準。敵人行為與 Boss 模擬見 [敵人與小隊](enemy-ai.md)，操作與魔力系統見 [戰鬥規則](combat.md)。

## 資料在哪裡

| 內容 | 位置 |
|---|---|
| Boss 名稱、遺物清單、掉幾件 | `data/items.js`：`BOSS_NAMES`、`BOSS_DROPS`、`BOSS_DROP_COUNTS`、`rollBossDrops()` |
| 小兵專屬掉落（含保底） | `data/items.js`：`SQUAD_DROPS` |
| 遺物武器 | `data/items.js` 的 `ITEMS`（例：`josh_repeater`、`hunter_musket`、`leon_crossbow`） |
| 遺物盔甲、面具 | `data/armor.js` 的 `ARMOR`（`items.js` 會自動產生對應物品） |
| 武器內建刻印 | `data/runes.js` 的 `ENGRAVES`（`fixed: true`），武器上用 `fixedEngrave` 指過去 |
| 武器外觀 | `game/bossGear.js` 的 `BOSS_WEAPON_LOOKS`（以**物品 id** 為鍵） |
| 胸甲外觀 | `bossGear.js` 的 `BOSS_BODY_LOOKS`、`windpassBossModels.js` 的 `WINDPASS_BODY_LOOKS`，都併進 `chibi.js` 的 `BODY_LOOKS` |
| 頭部外觀 | `windpassBossModels.js` 的 `WINDPASS_HEAD_LOOKS`，併進 `chibi.js` 的 `HEAD_LOOKS`；遮臉的列在 `chibi.js` 的 `FACE_COVER` |
| 預覽 | `preview/characters.js` 的 `BOSS_GEAR_SETS` |

## 物品欄位

武器（`ITEMS[id]`）：

- `boss: '<bossId>'`：Boss 遺物。商人不賣，詳情顯示「Boss 遺物：…」。
- `rarity`：1～6，遺物一律 6（商人也不賣 6 級）。
- `base: '<底版武器 id>'`：沿用底版的配件槽（`weaponSlots`）、相容配件（`modFits`）、刻印相容性。`WEAPON_IDS` 會把它排在底版後面。底版要是**根武器**（`WEAPON_SLOTS` 有列的 id），例如焚風的弩的 `base` 是 `crossbow`，不是變體 `heavyxbow`。
- 配件槽和底版不同時，在 `data/mods.js` 的 `WEAPON_SLOTS` 另列（例：`hunter_musket` 拿掉瞄具槽）。
- `weapon.reticle`：直接指定準心（`dot`、`ring`、`scope`），不靠瞄具。
- `presetMods: { 槽: 配件 id }`：出廠就裝好的配件（`makeItem` 會裝上）。
- `fixedEngrave: '<ENGRAVES id>'`：內建、拆不下來、拿不到的刻印。用 `fixedEngraveOf(weaponId)` 讀，`Player.engrave` 會優先回傳它，所以遠程武器也能按 Q。

盔甲（`ARMOR[id]`，欄位說明在 `armor.js` 檔頭）：

- `boss`、`rarity`：同上。`noShop: true` 表示不依類別上架，不在陣營裝備表裡的就只能撿到（例：焚風小隊面具）。
- `look`：外觀鍵，胸甲查 `BODY_LOOKS`，頭部查 `HEAD_LOOKS`。
- 特殊效果，整套盔甲用 `armor.js` 的彙總函式讀：

| 欄位 | 彙總 | 誰在用 |
|---|---|---|
| `move`、`view` | `armorMove`、`armorView` | 玩家、敵人 |
| `skillCd` | `armorSkillCd` | `player.js` 位移技能 |
| `poise` | `armorPoise` | `raid.knockPlayer` |
| `reloadGuard` | `armorReloadGuard`（相乘） | `player.js` 的 `damageTaken`，`raid.applyDamage` 在盔甲計算後乘上 |
| `stamina` | `armorStamina`（相乘） | `player.js` 的 `runTime`（奔跑體力上限） |
| `bloom` | `armorBloom`（相乘） | `player.js` 開火時傳給 `Weapon.fire()`（每發增加的射擊擴散） |
| `reload` | `armorReload`（相乘） | `player.js` 的 `startReload(armorReload(armor))` |
| `afterimage` | `armorAfterimage`（相加） | `raid.updateVisibility`，見 [vision.md](vision.md) |

新增效果時，照這個模式在 `armor.js` 加一個彙總函式，並在 `ui/itemCell.js` 的 `describeItem` 補說明文字。

## 掉落流程（`raid.onEnemyKilled`）

1. 一般敵人：武器、盔甲照身上的掉，再加上 `LOOT` 表。
2. `e.isBoss && BOSS_DROPS[e.typeId]`：
   - `rollBossDrops(id)` 先依 `BOSS_DROP_COUNTS[id]`（`[[件數, 機率], …]`，一次骰定，不是每件獨立）決定件數，再從清單隨機挑。沒列的 Boss：50% 一件、50% 全部。
   - 武器放進手上的武器欄；胸甲放胸甲欄（原本的胸甲不掉）。
   - 頭部遺物放頭盔欄，原本的頭盔收進口袋；其他物品（例：符文）放口袋。
   - 拆掉 `mesh.userData.bossArmorParts`（Boss 模型原本的外觀），再用 `refreshBodyArmor` 換成實際掉落的外觀。新 Boss 的模型要設定 `bossArmorParts`（參考 `outfitWindpassBoss`），否則屍體會同時有兩套外觀。
   - 沒掉胸甲時，`mesh.userData.stuckArmor` 列出的零件會留在屍體上，當作打爛了脫不下來，玩家拿不到。目前是費里的重甲（一直留著），以及這次沒掉才留著的克西桑特的板甲、賈許的披風、焚風的披風、杭特的大衣。新 Boss 的胸甲外觀也要列進去。
3. `SQUAD_DROPS[e.typeId]`：`{ id, chance, pity }`。每場戰局用 `raid.squadDropMisses[typeId]` 計數，連續 `pity - 1` 隻沒掉，下一隻必掉，掉了就歸零。物品放進屍體口袋；一般敵人的口袋只收 1×1，放不下的（面具是 1×2）由 `addContainer()` 放到屍體的「散落物品」。

## 武器內建刻印（以探測箭為例）

- 數值：`runes.js` 的 `ENGRAVES.scout`（`fixed: true`、`mana`、`radius`、`dur`、`range`、`speed`）。因為沒有 `eng_*` 銀片物品，所以拿不到、也拆不下來。
- 施放：`player.updateEngrave` 檢查魔力等條件，然後 `castEngrave` 依 def 分派。探測箭呼叫 `raid.scout.fire(owner, raid.aimPoint, def)`。
- 效果：`game/scout.js` 的 `ScoutField` 管理飛行中的箭和探測區，`covers(pos)` 只看水平距離。顯示規則見 [vision.md](vision.md)。
- 武器自己的招式：刻印填 `strike: true`，武器的 `cast` 欄位放一段近戰招式，不用另寫施放程式（例：`thrust`、`smash`）。同時在 `data/mods.js` 的 `WEAPON_SLOTS` 列出沒有 `engrave` 的配件槽。
- 說明文字：`describeItem`（物品格詳情）、`modPanel.js`（改裝面板）會自動讀 `fixedEngraveOf` 顯示。改裝面板把它畫成一格固定的刻印欄，不能拆換或拖曳，點擊就列出效果與數值。

## 開發者武器：聖劍．豔陽

只能從倉庫的「Dev：補齊軍械庫」拿到，或在登記名字、鏡子改名時輸入「埃喀齊塔」，由信箱寄來。已經有一把就不會重複給，弄丟後可以重新輸入名字再領。商人不收也不賣，不在任何掉落表裡，敵人不會拿。

- 帶在身上（武器欄、口袋、背包、貼身鐵匣）就生效：生命上限 500 並立刻補滿，每 0.1 秒回復 5 HP 與 5 魔力，移動速度 +100%，奔跑不耗體力，位移技能（翻滾、衝刺、墊步）沒有冷卻。帶兩把不疊加，離身後恢復原樣。
- 每段攻擊傷害 100、穿甲 6，沒有配件槽。背刺照其他劍的 1.5 倍。
- 內建刻印「聖陽閃焰」（Q，魔力 100，不可拆）：施放當下看得到的所有人（包含 Boss 與中立的人，自己人除外），由近到遠每隔 0.12 秒從天空降下一道火柱，一擊斃命，無視盔甲、掩體與高低差。只有被標記紅光、實際看不到的不算；右鍵瞄準時視野變遠，打得到的範圍也跟著變遠。目標正在無敵閃避時，火柱等閃避結束才生效。視野內沒有人就不施放、不耗魔力。數值在 `runes.js` 的 `ENGRAVES.sunfire`，行為在 `game/sunfire.js`，火柱在 `effects.js` 的 `firePillar()`。
- 按住右鍵舉劍瞄準（望遠準心，視野 95 公尺），舉穩後按左鍵射出一發橘紅色子彈：傷害 100、穿甲 6、射程 100 公尺，不用彈藥與換彈，沒有後座力，每次都要重新點擊。命中準星下的敵人照火器算爆擊 1.25 倍。右鍵用來瞄準，所以不能刀返。數值在 `items.js` 的 `aimShot`。
- 數值在 `items.js` 的 `sun_sword`（效果是 `blessing` 欄位）與 `meleeStats.js`，效果與火光在 `game/sunSword.js`，模型與火焰在 `game/sunSwordArt.js`，名字在 `playerName.js` 的 `SUN_NAME`，寄送在 `core/devGift.js`。

## Dev 召喚護符

倉庫的「Dev：補齊軍械庫」會發放賈許、鐵拳、杭特、焚風小隊和浪人的召喚護符，五款都是稀有度 6（傳世）。把護符裝進符文手環後，按對應的 Z／X／C 施放，消耗 50 魔力。焚風護符會召出里昂、兩名刀手、兩名斧手和一名弩手。

召喚盟友會主動攻擊敵人，最多在場 30 秒，遭擊殺會消失且沒有掉落。不同款的召喚可以並存，同款召喚仍在場時無法再次施放。護符能重複使用，商人和掉落表都不提供。

召喚 Boss 在沒有敵人可攻擊時會跟隨玩家，開始追趕的距離比追上後停下的距離多 2 公尺。跟隨里昂的刀手和弩手超過 7 公尺才歸隊，在 5 公尺內停下；斧手超過 12 公尺才歸隊，在 10 公尺內停下。焚風小隊的距離以可走路線計算。

召喚護符的數值在 `data/runes.js` 的 `SUMMON_RUNES`，發放清單由 `data/items.js` 的 `DEV_SUMMON_IDS` 提供。`game/bossSummons.js` 沿用各 Boss 的戰鬥行為，管理召喚位置、隊伍與在場時間。Boss 若把預警、瞄準線或特效直接放進場景，要掛在 `warnings`、`aimLine` 或 `fx.roots`，召喚結束時才會一起清掉。

## 各 Boss 與手下的掉落

- **狙擊手杭特**：杭特的獵槍、杭特的大衣，50% 掉一件、50% 兩件都掉。另外必掉一把杭特的鑰匙，不佔遺物件數。
  - 杭特的獵槍：單發，傷害 110、射程 75m、裝填 2.4 秒，瞄準視野 90m，極準，腰射和瞄準一樣準（移動中仍會變散）。準心固定是黃銅望遠瞄具（沒有瞄具槽）。
  - 杭特的大衣：抗射 3、抗近戰 1、抗魔 10%，換彈時間 ×0.75。
- **焚風里昂**：焚風的弩、焚風的披風、焚風的面具，一次決定掉幾件：50% 一件、25% 兩件、25% 三件全掉。掉了面具時屍體戴面具，原本的鐵盔收進口袋。另外必掉一把里昂的鑰匙，不佔遺物件數。
  - 焚風的披風（抗射 2、抗近戰 2、抗魔 20%）、焚風的面具（頭盔欄，抗射 2、抗魔 50%）都有**殘影 0.5 秒**：敵人離開你的視線後，紅色輪廓繼續顯示 0.5 秒，兩件一起穿是 1 秒。
- **徵收官歐德**：歐德的弩，必掉。三發弩匣的短武器，單發 48 傷害，在短武器裡偏強，火力不如主武器。
- **狂怒費里**：獨眼重盔，必掉，他的砲和重甲拿不到。抗射 5、耐久 90、移速 ×0.95、視野 -12m；每發增加的射擊擴散 ×0.7，所有遠程武器都有效，和配件相乘。
- **鐵閘・奧德溫**：破門戰鎚、守將號角，50% 掉一件、50% 兩件都掉。
  - 破門戰鎚：橫鎚 58、砸落 90，穿甲 6，距離 2.3m，拿著移速 ×0.9，沒有配件槽。內建刻印**破門重砸**（Q，30 魔力）：傷害 90，把敵人打退約 3m，撞上牆、柱子或掩體就暈眩 1.2 秒；強韌的敵人退得較近、暈得較短，Boss 的擊退和一般戰鎚相同，也不會撞暈。普通砸落的擊退和一般戰鎚相同，不會撞暈。重砸的數值在 `meleeStats.js` 的 `gate_smash`。
  - 守將號角（符文，40 魔力）：四名半透明的幻影火槍手在身後列隊浮現，站位和瞄準的位置在施放時固定，齊射後消散，數值在 `runes.js` 的 `volley`，人影在 `game/phantoms.js`。
- **鑄砲匠巴爾薩**：巴爾薩的手砲、巴爾薩的圍裙，50% 掉一件、50% 兩件都掉。
  - 巴爾薩的手砲：傷害 80、三發、裝填 4 秒、射程 40m，用鉛彈，瞄準時走得慢。砲彈每秒飛 90 公尺，打中人、撞牆或飛到盡頭就爆炸，算鈍器傷害。直接打中擊退約 1.5m、硬直 0.35 秒；爆炸波及周圍 2m，中心 48、邊緣 24 傷害，擊退約 0.8m、硬直 0.2 秒，牆擋得住，不會傷到自己和同伴。擊退與硬直對強韌的敵人較輕，Boss 不受影響。轟穿矮掩體與窗戶。欄位是武器的 `speed`、`splash`、`blunt`、`knock`、`stagger`、`smash`，只支援火器，發射在 `raid.fireShell()`、爆炸在 `raid.explodeShell()`。只有槍機與槍托槽。
  - 巴爾薩的圍裙：抗射 3、抗近戰 2、抗魔 20%，裝填時受到的傷害 ×0.7，流血不算，裝填完成或中斷就失效。
- **蒼鷺・艾德蒙**：蒼鷺長矛、蒼鷺盔，50% 掉一件、50% 兩件都掉。
  - 蒼鷺長矛：貫刺 56，距離 3.6m，穿甲 4，只有矛頭槽。內建刻印**突進貫刺**（Q，30 魔力）：往前衝約 4.5m、貫穿路上所有敵人，傷害 85，擊退約 1.5m（Boss 較短）。出手後方向鎖定、沒有無敵，打中收招 0.5 秒，刺空 0.9 秒。數值在 `meleeStats.js` 的 `heron_dash`，武器用 `cast` 欄位指過去。
  - 蒼鷺盔：抗射 3、抗魔 10%，不影響移速，奔跑體力 ×1.33（3 秒變 4 秒），回滿的時間不變。
- **風行者・凱隆**：風行長弓、風行者的披肩，50% 掉一件、50% 兩件都掉，另外照常掉身上的長弓與獵手皮甲。
  - 風行長弓：數值和長弓相同，配件槽也相同。射出的箭拖著和凱隆一樣的綠色軌跡（武器的 `trail` 欄位，數值是 `stagArcher.js` 的 `STAG_TRAIL`）。內建刻印**扇射**（Q，35 魔力），見[戰鬥規則](combat.md)，數值在 `runes.js` 的 `fan`，行為在 `game/fanShot.js`，召喚出來的凱隆人影在 `game/phantoms.js`。
  - 風行者的披肩：抗射 2、抗近戰 2、抗魔 20%，移速 ×1.03，瞄準、拉弓時不減速，所有遠程武器都有效。
  - 本體在 `src/game/stagArcher.js`，數值與欄位說明在 `src/data/stagArcher.js`。附近有敵人就先拉滿弓，看到人 0.1 秒後放箭；射擊時一直在移動，有人朝他開火時有機會往旁邊滑開，沒有無敵時間。
  - 會在斷風山驛押送獵團的重兵車隊（見[隨機事件](random-events.md)），也在 Boss 模擬與競技場出現。平時對玩家中立，Boss 模擬會直接開打。要讓他護送東西時，把 `ward` 設成有 `pos` 的對象，離太遠就放棄追擊。
- **城堡火槍手**（奧德溫的手下）：守軍火槍、守軍半身甲、守軍寬簷盔，每名都整套掉落。都是稀有度 1、便宜、`noShop`，數值和皮甲、皮帽、民兵火槍差不多，只有外觀特別。
- **焚風小隊面具**（稀有度 3，商人不賣）：焚風小隊的隊員死亡時 25% 掉落；同一場戰局前三名都沒掉，第四名必掉。頭盔欄，抗射 2、抗魔 50%。

## 衣甲造型工具

`src/game/bossGear.js` 提供貼著身體的造型函式，Boss 本體與玩家穿上遺物時共用同一組模型：`wrap()` 繞軀幹的一片、`ribbon()` 斜背帶、`onRibbon()` 背帶上的彈藥、`dome()` 肩甲、`cord()` 圓條、`tapered()` 尖角、`streamer()` 飄帶、`chain()` 鎖鏈。做完用 `fuse()` 把同材質的零件合成一個網格，會活動的零件（瞄具、絞盤）不要合進去。玩家的藍色內衣比 Boss 顯眼，胸甲要有蓋滿軀幹與領口的內襯。

## 新增一件 Boss 遺物的清單

1. 數值：武器加在 `items.js`（`boss`、`rarity: 5`，必要時加 `base`），盔甲加在 `armor.js`（`boss`、`rarity`、`look`）。
2. 尺寸：武器在 `items.js` 的 `SIZES` 補上（長槍械與長弓 5×2、雙手弩與短弓 4×2、長柄 5×1…），沒列的武器是 2×1。頭部預設 2×2；胸甲由 `defaultSize()` 依抗性決定，3 級以上 3×3、其他 2×3。帽子與頭環 2×1、面具 1×2 也列在 `SIZES`。
3. 掉落：加進 `BOSS_DROPS[bossId]`，件數規則不同就加 `BOSS_DROP_COUNTS`。
4. 外觀：武器在 `BOSS_WEAPON_LOOKS` 用物品 id 當鍵（`base` 決定模型與握法，`deco` 加外裝，`mechanism`／`pose` 加活動零件）。盔甲在 `*_BODY_LOOKS`／`*_HEAD_LOOKS` 加外觀，遮臉的頭部外觀加進 `FACE_COVER`。
5. 特殊效果：照上面「盔甲」的方式加欄位與彙總函式，並在使用的地方讀取。
6. 預覽：`BOSS_GEAR_SETS` 加一組。
7. 舊存檔要拿到：`core/save.js` 的 `loadSave()` 加遷移旗標。「補齊軍械庫」會自動補上武器與盔甲。
8. 更新這份文件的對應段落，並在有變更時更新 [戰鬥規則](combat.md)。

## 新增 Boss 的入口

做完、可以給玩家打的 Boss，要加進 `src/data/bossSites.js` 的 `CHALLENGE_BOSSES`，才會出現在正式版的 Boss 挑戰與競技場。用自己的骨架擺姿勢的 Boss，也要在 `src/game/bossStage.js` 的 `STANCES` 補上待機姿勢。

僅展示外觀時，可參考 `bossSpawns.js` 的 `elementTrio`。模型在 `bossModels.js`，展示位置在 `bossSpawns.js`，同時標記 `simulationOnly` 與 `appearanceOnly`，由模擬器載入。

焰舞 雷恩、天雷 萊特、冰霜 羅蘭在 Boss 模擬器中共用一個「查看外觀」選項，也會一起出現在角色預覽的 Boss 合覽。`bossSpawns.js` 的 `elementTrio` 以 `displayMembers` 指定三人的名稱與站位，`game/elementTrio.js` 負責造型、專屬武器和握姿。三人只供展示，不參與正式對局。

在角色預覽的 Boss 合覽選擇「奔跑」時，`poseTrioRun()` 讓雷恩雙手持劍在身側交替擺動，羅蘭則單手向後拖劍，劍尖沿地面移動。

要等玩家走近才帶著手下入場的 Boss，在 Boss 點填 `entrance`（範圍），由 `raid.enterBoss()` 生成、播放演出，再呼叫 Boss 的 `begin(player)` 開打。`arena` 是主場範圍，離開後的反應寫在 Boss 自己的程式裡（例：`gatekeeper.js` 的 `GateWatch`）。

在 `src/game/` 新增繼承 `Enemy` 的類別，參考 `josh.js`。沒有一般武器、全靠專屬招式的單人 Boss 可以改繼承 `clipBoss.js` 的 `ClipBoss`，它已處理動作切換、近戰判定、紅線與死後清理（例：`duelist.js`），並在 `bossModels.js` 的 `CLIP_BOSSES` 登記模型與站姿。要彈開、擋下（回傳 `'block'`，例：`collector.js` 的大盾）或閃過遠程攻擊時，實作 `interceptRanged(shooter, from)`，`raid.js` 會在火器與箭矢命中前詢問（例：`ronin.js`，數值在 `src/data/ronin.js`）。不靠盔甲物品的減傷用 `guard`，發射特殊飛行物用 `fireProjectile()` 的 `kind`、`fizzle`、`smash`（轟穿矮掩體與窗戶）等選項（例：`warden.js`、`founder.js`，數值在 `src/data/` 的同名檔案）。在 `raid.js` 的 `BOSS_TYPES` 註冊類別，把代號加進 `src/data/bossSites.js` 的 `PLACEABLE_BOSSES`，再用地圖編輯器放 Boss 點（至少一個，可設為只在模擬出現），並更新 `bossModels.js` 的模型、`items.js` 的 `BOSS_NAMES` 與 `BOSS_DROPS`，以及角色預覽的遺物組合。模型外觀可從 [角色模型與動作](animation.md) 查起。
