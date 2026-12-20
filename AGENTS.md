# 專案工作規則

- 每次完成一項改動並驗證後，建立一筆本機 Git 提交，只包含該次改動的相關檔案。提交訊息要說明這次改了什麼。
- 用繁體中文和使用者對話；程式註解、UI 文字、遊戲內名稱也都用繁體中文。
- **新的玩法設計先討論再實作**：新系統、新數值的取捨（例如新武器的缺點、掉落機率）先提案給使用者決定，不要自己定案。已確定的設計照做即可。
- 工作區常有使用者自己還沒提交的改動（例如地圖檔、enemy.js、josh.js）。提交時只 `git add` 自己改的檔案，不要動、不要還原別人的改動；要改的檔案已經有別人的改動時，先問使用者。
- 原創遊戲：可以參考類型與機制，不要複製特定現有遊戲的名稱、角色、美術或關卡。

# 破碎地帶

俯視角搜打撤（extraction shooter），單人 PVE，西方奇幻風格（燧發火器、弓弩、近戰、符文魔法）。Three.js + Vite，純前端，存檔在 localStorage。之後可能換引擎，所以玩法數值盡量放在資料檔，不要散在邏輯裡。

遊戲規則、按鍵、各系統的玩家向說明在 [README.md](README.md)；這份文件講**怎麼改程式**。

### 深入文件

動到這些系統前先讀對應的文件；改了結構就一起更新文件。

| 文件 | 內容 |
|---|---|
| [docs/vision.md](docs/vision.md) | 視線規則（`hasLOS`／`hasSightLOS`）、視野遮罩、角色裁切與描邊、敵人與屍體顯示、探測區與殘影、太陽陰影 |
| [docs/boss-gear.md](docs/boss-gear.md) | Boss 遺物與掉落（件數、保底）、物品與盔甲的特殊欄位、武器內建刻印、遺物外觀、新增遺物清單 |

## 指令與頁面

```bash
npm run dev      # http://localhost:5173（使用者通常已經開著，見「驗證」）
npm run build    # 輸出到 dist/（gitignore）
```

沒有自動測試，也沒有 linter。開發頁面（只在 dev 模式存在）：

| 頁面 | 用途 |
|---|---|
| `/` | 遊戲本體。選單 → 倉庫 → 戰局；選單有「Boss 模擬」 |
| `/characters.html` | 角色預覽：盔甲組合（旁邊一排 Boss 裝備）、陣營、武器、Boss、髮型；可播放各種動作 |
| `/maps.html` | 地圖預覽：全圖、零件展示板、ASCII 片段。`?embed=1` 是遊戲選地圖畫面用的嵌入模式（只有 3D 全圖、不標出生點），所以這頁也會打包進 `dist/` |
| `/editor.html` | 地圖編輯器（存檔走 `tools/mapEditorServer.js` 的 API） |
| `/?test=<地圖>&x=<格>&y=<格>` | 從某格直接進戰局，結束不寫存檔 |

## 架構

資料驅動：**數值在 `src/data/`，行為在 `src/game/`，畫面在 `src/ui/`**。`data/` 只依賴 `data/` 和 `core/`，不 import `game/`。

```
main.js            狀態切換（menu／stash／boss-sim／raid／result）與主迴圈 → raid.update(dt, input)
config.js          全域常數（格子大小、玩家速度、口袋與倉庫格數、相機）
core/              input、audio（合成音效）、grid（格子物品欄 Grid、口袋＋背包 Carry）、save（localStorage、舊存檔遷移）、slots（各種物品欄的共用介面：拖放、快速移動）、mail（信箱：寄信、附件格子）、util
data/
  items.js         所有物品：武器數值、彈藥、醫療、物資、符文／刻印銀片、掉落表 LOOT、Boss 遺物 BOSS_DROPS
                   makeItem() 建物品實例、effectiveDef() 算出套上配件後的武器數值（有快取）
  traders.js       商人：三個商人的類別、貨架（依類別自動產生）、買價 BUY_MUL、非自家類別收購折扣 SELL_OFF、店主與寒暄
  quests.js        任務：委託劇情、台詞、目標（上交／到達／安裝／擊殺）、進度模式、報酬（欄位說明在檔頭）
  armor.js         盔甲數值（抗射／抗刃／抗魔、耐久、移速…）、命中計算 armorHit、敵人盔甲機率
  mods.js          武器配件與每把武器的槽位
  runes.js         符文、刻印數值，魔力
  status.js        BUFF／DEBUFF（流血）
  meleeAttacks.js  近戰連段：傷害、範圍、前搖、各關鍵影格姿勢
  terrain.js       地圖字元與高度解析（字元說明在檔頭）
  maps/<id>/       layout.txt、height.txt、objects.js（用編輯器改）；maps/index.js 是地圖清單
  bossSpawns.js    Boss 的出現點與模擬用的出生點
game/
  raid.js          戰局：生成、射擊／箭矢／近戰／範圍傷害判定、擊退、搜刮容器、死亡掉落、撤離、相機
  world.js         格子世界：碰撞、高度、射線、視線、A* 尋路
  player.js        玩家輸入與狀態（武器、技能、符文、治療）
  enemy.js         敵人 AI 狀態機、ENEMY_TYPES 兵種數值
  josh.js / ironFist.js   Boss（繼承 Enemy）；ironFistMotion.js 是鐵拳的動作資料
  weapon.js        武器實例狀態（彈匣、點射、上弦、近戰連段）
  skills.js        位移技能（衝刺、墊步、高速衝刺、翻滾）
  runes.js         符文手環（瞄準、魔力、震地擊跳躍、蠻牛衝撞）；效果本身在 raid.js
  quests.js        任務的存檔操作（接受、交付、重寄任務物品）與戰局中的 QuestTracker（擊殺、地點、按住 F 安裝）
  chibi.js         目前用的大頭角色模型：身體、盔甲外觀 BODY_LOOKS／HEAD_LOOKS、握法、動作姿勢
  models.js        武器模型、舊版角色模型（新舊對照用）
  itemModels.js    物品格圖示用的模型：符文牌、三類彈藥、三種背包（背包也掛在角色背後）
  bossModels.js / bossGear.js   Boss 模型；bossGear.js 是一般小人也能穿戴的 Boss 裝備外觀
  vision.js        視野遮罩、被擋住的敵人描紅框（見 docs/vision.md）
  scout.js         探測箭的箭與探測區（焚風的弩）
  mapArt.js / coverArt.js       地形、牆、掩體的繪製
ui/                HUD（raidUI）、倉庫與結算（screens）、物品格（itemCell）、3D 圖示（itemIcons：離屏渲染、每種物品快取一張）、詳情浮動視窗（floatWin：最多三個、可拖曳）、格子欄位與詳情面板（gridView）、改裝面板、拖曳（dragdrop）、Boss 模擬
preview/           characters.html、maps.html 的程式
editor/            地圖編輯器
tools/             gen-harbor.mjs（產生 harbor 初版地圖，**不要再執行**，會覆蓋編輯過的檔案）、編輯器伺服器
```

### 重要流程

- **傷害**：所有命中最後都進 `raid.applyDamage(t, dmg, attacker, { kind, pen, crit })` → `armorHit()` 依盔甲算傷害、扣耐久。`kind` 是 `ranged`／`melee`／`magic`（符文、刻印算 magic）。
- **擊退**：敵人用 `addKnock(t, …, knock * t.t.poise)` 加 `t.stagger()`；玩家一律走 `raid.knockPlayer()`（會乘上盔甲的 poise）。
- **武器數值**：物品上只存 `{ id, qty, mag, mods, ammo }`，數值永遠用 `effectiveDef(item)`（基礎值＋配件）算；射擊數值再經 `shotDef()` 套上彈藥。
- **死亡掉落**：`raid.onEnemyKilled()`。一般敵人：武器、盔甲必掉，再加上 `LOOT` 表；Boss：`rollBossDrops()`（50% 一件／50% 兩件）加頭盔。敵人背包依 `ENEMY_PACKS`（以掉落表 id 為鍵）骰出，內容物再骰一次同一張表。
- **物品欄**：物品大小在 `items.js` 的 `SIZES`（`itemSize(it)`，`it.r` 表示轉 90°），位置存在物品上（`x`、`y`）。倉庫、口袋、背包內部（`item.contents`）、容器都是 `Grid`；玩家的口袋＋背包包成 `Carry`（`player.bag`，彈藥、醫療的數量與消耗都走它）。拖放與右鍵移動都經過 `slots.js` 的欄位介面（`planMove`），存檔格式：`loadout { weapons, runes, armor, pockets, backpack }`。
- **任務**：進度存在 `save.quests[id] = { state, prog }`。戰局開始時把副本交給 `QuestTracker`（`raid.quests`；Boss 模擬、試玩不追蹤），擊殺從 `onEnemyKilled` 回報（武器取 `applyDamage` 記下的 `t.lastPlayerWeapon`），結束時 `result(outcome)` 依進度模式算好，`main.js` 用 `applyQuestResult()` 寫回。報酬與任務物品用 `core/mail.js` 的 `sendMail()` 寄到 `save.mail`；信箱附件的欄位是 `takeOnly`（`planMove` 不會把東西放進去）。
- **座標**：1 格 = 1 公尺（`CELL`），高度一層 0.75 公尺（`LEVEL_H`）。北 = -z。`yaw = atan2(dx, dz)`。差兩層以上的高低差有特殊規則（`world.bigGap`）。

## 常見改動去哪裡

| 想做的事 | 改哪裡 |
|---|---|
| 新武器 | `items.js` 加物品（含 `weapon` 數值）→ `mods.js` 的 `WEAPON_SLOTS` 和配件清單 → `models.js` 的 `buildWeaponMesh` 模型 → `chibi.js` 的 `WEAPON_HOLD` 握法 |
| 新盔甲 | `armor.js` 加一筆（`look` 指向外觀）→ `chibi.js` 的 `BODY_LOOKS`／`HEAD_LOOKS` 做外觀 → `preview/characters.js` 的排列清單 |
| 新配件 | 只改 `mods.js`（物品 `mod_xxx` 會自動產生）；新的特殊效果要在使用它的地方讀 `def.flags` |
| 新符文 | `runes.js` 數值＋`items.js` 銀片物品 → `game/runes.js` 的瞄準與施放（依 `type`）→ 效果寫在 `raid.js` |
| 新兵種 | `enemy.js` 的 `ENEMY_TYPES`、`armor.js` 的 `ENEMY_ARMOR` |
| 新 Boss | 繼承 `Enemy` 的類別（參考 `josh.js`）→ `raid.js` 的 `BOSS_TYPES` → `bossSpawns.js` → `bossModels.js` 模型 → `items.js` 的 `BOSS_NAMES`／`BOSS_DROPS` 與遺物 → `bossGear.js` 遺物外觀 → 預覽的 `BOSS_GEAR_SETS`（遺物細節見 [docs/boss-gear.md](docs/boss-gear.md)） |
| 掉落 | `items.js` 的 `LOOT` |
| 任務 | `data/quests.js` 加一筆（目標類型與欄位見檔頭）；新的目標類型要在 `game/quests.js` 的 `QuestTracker` 和 `objText()` 處理 |
| 商人（貨架、買賣價格） | `traders.js`：物品依類別自動歸到 `homeTrader()` 的商人，新物品不用另外上架 |
| 地圖 | 用 `/editor.html`；地圖清單在 `data/maps/index.js` |

`M` 高山主要用於地圖外緣作為邊界。地圖內的山區用岩地等地面搭配高度圖塑造起伏、岩階和斷崖；需要通行的地方留路、斜坡或階梯。地圖邊緣的高山底座依相鄰地勢抬升。

舊存檔要拿到新物品時，在 `core/save.js` 的 `loadSave()` 加一次性的遷移旗標（參考 `gotRunesV2`）。倉庫的「補齊軍械庫」會自動補上所有武器、符文、配件、盔甲（Demo 用）。

## 慣例

- 檔案用 UTF-8、LF（git `core.autocrlf=true`，提交時轉換）。`data/map.js`、`game/mapArt.js` 有 BOM，保留原樣。
- 共用的幾何與材質要設 `userData.shared = true`，戰局結束釋放資源時才不會被 dispose；角色受擊發光時會自動複製成自己的材質。
- 數值欄位的意義寫在資料檔開頭的註解，新增欄位時一起更新註解。
- 新功能沿用既有系統（例如符文共用 `RuneBracelet`、狀態效果共用 `StatusEffects`），不要為單一功能另開平行機制。
- README 的玩家向說明有變動時一起更新。

## 驗證

1. `npx vite build --outDir <暫存資料夾> --emptyOutDir`：抓語法與 import 錯誤（不要覆蓋 `dist/`）。
2. 在瀏覽器裡實際跑。dev 模式的除錯介面：
   - `window.__game.raid`、`__game.save`、`__game.state`：可以直接讀寫戰局（玩家 `raid.player`、Boss `raid.boss`、敵人 `raid.enemies`）
   - `window.__freeze = true` 凍結遊戲（截圖用）
   - `await import('/src/data/items.js')` 可以在主控台直接呼叫資料模組
   - Boss 戰：選單 →「Boss 模擬」，可選裝備組合或「目前出戰裝備」
3. 自動化測試瀏覽器的規則：
   - **一定要靜音**（Chrome 加 `--mute-audio`）。
   - 用獨立的 `--user-data-dir`，不要動到使用者的存檔。
   - 遠端除錯用 **port 9444**（9333 是這台機器上別的程式在用），只關自己開的 Chrome。
   - 使用者的 dev server 通常已經開在 5173，Vite 不允許同專案再開第二個，直接用 5173 即可。
   - Vite 的檔案監看偶爾會漏掉剛改的檔案（瀏覽器拿到舊版、出現「找不到剛加的變數」），對該檔案 `touch` 一下就會重新載入。
   - 無頭 Chrome 用軟體繪圖，遊戲時間跑得比現實慢很多。等待要看 `raid.elapsed`，不要只看真實秒數；進戰局要輪詢等到 `__game.raid` 出現。
