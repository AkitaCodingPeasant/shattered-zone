# 開發與驗證

專案工作規則與按主題查找的入口在 [AGENTS.md](../AGENTS.md)。遊戲是純前端，存檔使用 `localStorage`。

## 專案分工

| 位置 | 職責 |
|---|---|
| `src/main.js` | 選單、藏身處、倉庫、Boss 與特殊事件模擬、Boss 競技場、戰局、暫停與結算的切換。主迴圈呼叫 `raid.update(dt)` |
| `src/config.js` | 共用常數，包括格子大小、玩家速度、口袋、倉庫與相機 |
| `src/core/` | 輸入、戰局中自己畫的游標、合成音效、格子物品欄、存檔與遷移、欄位操作、信箱 |
| `src/data/` | 玩法數值、物品、裝備、符文、任務、商人、地形與地圖資料 |
| `src/game/` | 戰局、角色與敵人行為、命中判定、3D 模型、特效與視野 |
| `src/ui/` | HUD、背包、倉庫、商人、信箱、Boss 與特殊事件模擬、Boss 競技場、結算介面 |
| `src/preview/`、`src/editor/` | 開發用角色預覽、地圖預覽、武器調整工具、任務線檢視與地圖編輯器。存檔 API 位於 `tools/mapEditorServer.js` 與 `tools/weaponTunerServer.js` |

槍聲在 `src/core/audio.js` 的 `playShot()`，音量與回音的倍率集中在檔案開頭。室內範圍由 `src/data/rooms.js` 在載入地圖時從牆和地板推算，地圖不必另外標記；木地板與軍械庫地板一律算室內。

## Dev 工具（與試玩版不同）

「Dev」指開發測試用的功能；「試玩版（demo）」指之後給玩家的版本，範圍見 [劇情背景](story.md#試玩版)。`src/config.js` 的 `DEV_TOOLS` 是總開關。`npm run dev` 時開啟，打包時自動關閉，不必手動改。開啟時倉庫顯示補齊軍械庫、商人信任全滿、全部解鎖三個按鈕（按過補齊軍械庫後，進行中的任務會多出「強制交付」，不看目標直接完成），主選單也會顯示特殊事件模擬器，Boss 挑戰與競技場會多出還沒開放的 Boss。新存檔的起始裝備、信任與解鎖規則兩邊相同：`src/core/save.js` 的 `defaultSave()` 只有手弩與 10 支弩矢（`openingLoadout()`），離開新手關時由 `finishOpening()` 把 `START_GEAR` 穿上或放進倉庫；測試需要全套裝備時按「補齊軍械庫」。

## 分支與發布

- `dev`：平常開發的分支，改動都提交到這裡。
- `main`：給玩家的穩定版本。推送後 `.github/workflows/deploy.yml` 會自動建置並發布到 [GitHub Pages](https://akitacodingpeasant.github.io/shattered-zone/)，也可在 GitHub 的 Actions 頁面手動執行。
- 發布新版本：`dev` 驗證過後合併進 `main` 再推送。合併與推送 `main` 等於更新玩家的遊戲，要使用者同意才做。
- 兩個分支的程式碼相同，Dev 工具由建置方式決定，不要在 `main` 另外刪除，以免之後合併衝突。
- 程式裡的網址不要以 `/` 開頭寫死，遊戲在 `/shattered-zone/` 底下；連到打包頁面用 `import.meta.env.BASE_URL`。
- 玩家的存檔在瀏覽器裡，跟著網域走。存檔格式變更要能讀舊存檔，更換網域會讓玩家看不到原本的進度。

## 主選單

選單項目在 `src/ui/titleMenu.js`，背景由 `src/game/menuScene.js` 用自己的渲染器畫，進戰局或藏身處時釋放，角色穿目前存檔的外觀與裝備。每一種背景寫在 `src/game/menuStages.js`：`factory` 燃燒的工廠（通過新手關以前）、`ferry` 柳渡村溪口的黃昏（通過新手關後）；`harbor` 港城夜晚、`windpass` 山驛吊橋、`hideout` 藏身處夜裡是候選，還沒決定何時出現。`DEV_TOOLS` 開著時網址加 `?menu=代號` 可以直接看。鏡頭與角色位置用地圖座標寫死，改到那一帶的地形後要回來看構圖。特殊事件模擬器跟著 `DEV_TOOLS` 顯示；Boss 挑戰與競技場在過完新手關後開放，判斷在 `titleMenu.js` 的 `bossOpen()`。

## 藏身處

藏身處是一場特別的戰局：`main.js` 的 `goHideout()` 用 `Raid` 載入 `src/data/maps/hideout`，並帶入 `hideout` 選項。

- 互動地點與假人位置在 `src/data/hideout.js`，搬動地圖上的家具時要一起改。`use` 沒填的地點是還沒擴建的空位。製作配方見 [物品與存檔開發](items-dev.md#常見改動)。
- 和戰局不同的行為在 `src/game/hideout.js`，假人在 `src/game/trainingDummy.js`，傷害數字在 `src/ui/damageNumbers.js`。
- 開倉庫時藏身處留著、暫停更新，回來時由 `Hideout.equip()` 換上裝備。身上的東西是存檔的複製品，不寫回存檔。
- 倉庫的擴建見 [物品與存檔開發](items-dev.md#常見改動)。倉庫與工作室的地板、家具依等級更換，寫在 `src/data/hideout.js` 的 `ROOMS`（地圖編輯器看不到），由 `buildMap()` 換上。等級變了，`goHideout()` 會重新載入藏身處，並把玩家放到那間的門口 `door`。靠南牆的一排會被牆擋住，不要放主要家具。軍械廳的升級費用、格數與擺放位置在 `src/data/hideout.js` 的 `ARMORY`，存檔規則在 `src/core/armory.js`（`save.armory`），3D 展示在 `src/game/armoryView.js`，介面是 `screens.js` 的 `armoryHTML()`。要算玩家擁有的全部物品時，記得加上 `armoryItems(save)`。
- 鏡子的畫面在 `src/ui/mirror.js`，可選的顏色在 `src/data/appearance.js`，選好的存在 `save.look`。改名用 `src/ui/nameDialog.js`，存在 `save.name`。
- 序章兩段演出 `hideout_arrival`、`hideout_departure` 由 `main.js` 的 `playArrival()`、`departHideout()` 播放，進度在 `save.intro`。倉庫的「重置」會重播，方便試玩。搬動倉庫、地圖桌或樓梯時要重看這兩段。
- 開新存檔選難度時，`preloadOpening()` 已在背景建好並編譯開場，按「開始」就直接播。選難度的畫面是素面底，主選單的背景會先關掉，因為兩邊共用材質。返回時由 `dropPreload()` 放掉；`deploy()` 會等它結束，渲染器與 HUD 同時只能給一場戰局用。
- 進入戰局前要先釋放藏身處，因為 HUD 同時只能接一場戰局（見 `deploy()`）。

## 戰局中的介面與滑鼠

戰局中開背包、藏身處開倉庫時滑鼠保持鎖定（選地圖畫面除外，3D 預覽要用真正的滑鼠），由 `src/core/uiCursor.js` 畫游標並送出對應的滑鼠事件，切換由 `main.js` 的 `syncInputMode()` 決定。新增戰局內介面時：

- 照常監聽 pointer、mouse、click、dblclick、contextmenu；不要檢查 `isTrusted`。
- 滑過的樣式寫 `:is(:hover, .vhover)`。目前只有 `button`、`.cell`、`.skill-card`、`.q-row`、`.m-row` 會加 `.vhover`，其他元素要加進 `HOVERABLE`。
- 不要用下拉選單、輸入框，這些需要真正的游標。

頁面的操作說明放在右上角的 i 按鈕（`src/ui/helpPanel.js`），不要寫在畫面上。各頁內容在檔案開頭的 `PAGES`，只寫操作和看不出來的規則；換頁時呼叫 `setPage(代號)`，處理 Esc 的地方先呼叫 `close()`，關掉了就不再關頁面。會讓玩家吃虧的規則與會變動的狀態仍然直接顯示。

戰鬥畫面的技能圖示在 `src/ui/skillGlyphs.js`，用位移技能、符文、刻印的 id 對應。新增這三類時要補一張，沒補會顯示菱形。

## 指令與開發頁面

| 指令或頁面 | 用途 |
|---|---|
| `npm run dev` | 啟動開發伺服器，預設用 `http://localhost:5173` |
| `npm run build` | 建置到 Git 忽略的 `dist/` |
| `/` | 遊戲本體，可從選單進入 [Boss 挑戰](gameplay.md#boss-挑戰)與[特殊事件模擬器](special-operations.md#特殊事件模擬器)，以及 [Boss 競技場](gameplay.md#boss-競技場娛樂模式) |
| `/characters.html` | 開發模式的角色預覽，可檢查武器、盔甲、陣營、Boss、髮型和動作 |
| `/maps.html` | 全圖、零件和 ASCII 片段。`?embed=1` 是選地圖畫面的嵌入模式，只有 3D 全圖並隱藏出生點，遠看標出的地區是 `src/data/maps/index.js` 的 `landmarks`；加 `&locked=1` 是未開放地圖的霧中樣子。此頁也會打包進正式建置 |
| `/editor.html` | 開發模式的地圖編輯器 |
| `/weapons.html` | 開發模式的武器調整工具，見[武器調整工具](#武器調整工具) |
| `/quests.html` | 開發模式的任務線檢視（唯讀）：任務順序、目標、報酬與累計，可依地點篩選，並列出還沒接上任務的商人、地圖與貨品 |
| `/traders.html` | 開發模式的商人商品表（唯讀）：每位商人依信任等級與任務解鎖分組，列出價格、每局限量與交換材料 |
| `/?test=<地圖>&x=<格>&y=<格>` | 開發模式指定出生格直接進戰局，加 `&clock=<0～24>` 指定幾點（預設 8 點）、`&mode=<ballad、ferry、frontier>` 指定難度（預設一般難度），包含試玩用的[特殊行動](special-operations.md#開發入口)與[演出](cutscenes.md#試玩)。結束時不寫存檔 |

## 武器調整工具

`npm run dev` 後開 `/weapons.html`。左邊是所有武器的排名表，右邊調整選取的武器，改了立刻重算。

- **情境**：目標（兵種血量與最常見的盔甲）、距離、彈藥、瞄準、移動與爆擊，會影響命中率、距離 DPS 與擊殺時間。
- **存回資料檔**：只替換 `items.js`、`weaponVariants.js`、`meleeStats.js` 裡的數字，不自動提交 Git。存檔前修改只留在瀏覽器。檔案的數值和頁面載入時不同就拒絕存檔。開著的遊戲分頁會因為檔案變動重新整理。
- **草稿**：「複製成草稿」用來試新武器，存在 `src/preview/weaponDrafts.json`，不會進遊戲。實裝照[物品與存檔開發](items-dev.md#常見改動)的「新武器」。
- **全面壓制**：同欄位、同為遠程或近戰的武器，價值不更高而且各項都不輸時，詳情會提醒。
- 計算在 `src/preview/weaponMetrics.js`，假設操作完美，不含配件、後座力與背刺。改了 `game/weapon.js` 的出手時序或 `raid.js` 的命中算法時要一起改。共用的倍率放在 `src/data/combatRules.js`。

## 聲音與滑鼠設定

音量與滑鼠靈敏度存在 `src/core/settings.js`，三個存檔共用。

滑鼠鎖定時，Chrome 會把靠近視窗邊緣的真實游標拉回中央，這段位移偶爾會混進 `movementX`／`movementY`，讓準心飛到角落。`src/core/mouseDelta.js` 負責濾掉，準心與自己畫的游標都用它的 `take(e)` 取移動量，不要直接讀 `movementX`。

## 陣亡鏡頭

`src/game/killCam.js`：停在自己身上、平移到擊殺者、跟拍，時間都在檔案開頭。平移到一半時 `player.pos` 會換成擊殺者的位置，視野與聲音才會跟過去。武器名稱由 `armsName()` 決定；新 Boss 的武器做在模型裡、又沒有對應遺物時，加進同檔的 `BUILT_IN` 或 `BOSS_ARMS`。

## 卡頓記錄

開發模式在戰局中遇到超過 100 毫秒的一幀（或超過 25 毫秒且是平常 2.5 倍，每秒最多一筆），會把前後的操作、各段花的時間寫進專案根目錄的 `.hitches.jsonl`（每行一筆，只留最近 300 筆，不進 Git）。開過火的每 10 秒另外記一筆 `fight`：整體與開火當下的幀時間，用來看沒有單一停頓、但持續變慢的情況。欄位說明在 `src/ui/hitchLog.js` 開頭，寫檔在 `tools/hitchLogServer.js`。`spent` 加起來遠小於 `ms` 時，時間花在等顯示卡或瀏覽器，不是遊戲的計算。剛進戰局的前幾秒常有和操作無關的停頓，判斷時先看 `elapsed`。

## 短配樂

撤離成功、任務完成與藏身處設施升級的配樂是音檔 `src/assets/music/extract.mp3`、`quest.mp3`、`upgrade.mp3`，由 `python tools/music/stingers.py [extract|quest|upgrade]` 合成（樂器沿用 `tools/video/music/synth.py`；撤離配樂結尾的上膛聲由 `tools/music/gun.mjs` 從遊戲音效輸出），用 `src/core/audio.js` 的 `playMusic()` 播放，音量在同檔的 `MUSIC`。其他音效都在瀏覽器裡即時合成。

## 驗證

專案目前沒有自動測試或 linter。

1. 程式變更用 `npx vite build --outDir <暫存資料夾> --emptyOutDir` 檢查語法與匯入。暫存輸出請避開 `dist/`。
2. 在瀏覽器執行受影響的操作。可透過開發模式的 `window.__game.raid`、`__game.save`、`__game.state` 檢查狀態，或用 `window.__freeze = true` 暫停遊戲來檢視畫面。也可在主控台執行 `await import('/src/data/items.js')` 讀取資料。測試 Boss 戰時，可以從主選單進 Boss 模擬並使用預設套裝或目前出戰裝備。
3. 文件變更檢查相對連結與章節錨點，並確認搬移內容能從 README 或工作入口找到。

自動化瀏覽器使用以下設定。

- Chrome 加 `--mute-audio`。用獨立的 `--user-data-dir` 保護使用者存檔。
- 一律用 `--headless=new`。遊戲會鎖定滑鼠，連測試瀏覽器也會抓走使用者真正的游標；`src/core/input.js` 看到無頭 Chrome 就不鎖。有視窗的測試瀏覽器擋不到，要先把 `Element.prototype.requestPointerLock` 換成空函式再載入頁面。
- 遠端除錯用 9444，9333 已有其他程式使用。只關閉自己啟動的 Chrome。
- 若 5173 已有此專案的 Vite，直接共用。若瀏覽器仍取得舊版檔案，更新該檔的修改時間觸發監看。
- 無頭 Chrome 的軟體繪圖可能跑得較慢。進戰局時輪詢 `__game.raid`，等待遊戲內事件時看 `raid.elapsed`。
