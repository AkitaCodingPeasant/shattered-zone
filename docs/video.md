# 宣傳影片工具

用遊戲本身逐格錄影，再照一份專案檔剪成影片。每一格都等遊戲算完才擷取，電腦再慢也是完整 60fps；同一組參數重拍，結果相同。

需要 Node、Python（含 numpy）、FFmpeg、Chrome，壓縮版另外需要 `wkt`。

**工具還沒完成**：錄影、字卡、配樂可以用，剪接的分割畫面有未解決的問題，接手前先看[現況與待辦](#現況與待辦)。

## 流程

1. 用 `sheet` 看鏡頭的縮圖，決定要哪幾秒。
2. 在 `tools/video/projects/` 建專案檔，可以從 `day11.json` 複製。
3. `footage` 把專案用到的鏡頭拍齊。
4. `cut --draft` 看低畫質草稿，約 20 秒完成；滿意後拿掉 `--draft`。

```
node tools/video.mjs sheet fight@bow --sec 4
node tools/video.mjs shoot fight@bow --sec 4 --out bow
node tools/video.mjs footage day11
node tools/video.mjs cut day11 --draft
node tools/video.mjs cut day11 --out D:/影片/新預告.mp4
```

正式剪接會一起輸出 50MB 以下的 `_compressed.mp4`。指定的成品檔名已存在時會停下，不會覆蓋。全部選項見 `node tools/video.mjs help`。

素材與成品放在 Git 忽略的 `.video/`，可用環境變數 `VIDEO_WORK` 換位置。工具自己開伺服器（5199）和無頭靜音的 Chrome（9444 起第一個空的埠），結束時只關自己開的。

## 鏡頭

寫法是 `鏡頭@參數`，參數之間用 `=` 分隔。

| 鏡頭 | 內容 |
|---|---|
| `scene@演出id` | 局內演出，id 見 `src/data/cutscenes.js`。`--set wide=1.15` 拉廣直式畫面，`--set pan=0.2` 轉鏡頭 |
| `air@地點` | 空拍。地點在 `shots.js` 的 `AIR` |
| `fight@招式` | 玩家打一群敵人。武器、裝備、敵人與鏡頭在 `shots.js` 的 `F` |
| `site@boss=第幾個生成點=角度` | 玩家在正式生成點單挑 Boss。玩家裝備與打法在 `ui.js` 的 `VS` |
| `vs@boss=場地`、`duel@boss=場地=小隊類型=人數` | 競技場裡的單挑、小隊打 Boss |
| `play@地圖=最少人數=第幾個候選=武器` | 有完整介面的實機遊玩 |
| `squad@地圖=最少人數=第幾個候選` | 敵人小隊發現、通報、搜索，疊上 AI 狀態 |
| `patrol@第幾個生成點` | 杭特巡路、發現玩家，疊上 AI 狀態 |
| `shop`、`quest`、`stash`、`mods`、`armory`、`craft`、`mirror`、`deploy`、`result` | 介面操作，有自動移動的游標。視窗用 `--w 1400 --h 920 --ui` |
| `loot`、`exit`、`talk`、`range`、`hide@位置` | 搜刮、撤離、對話、訓練場、藏身處 |
| `weapons`、`wall`、`outfits` | 武器快閃、全部武器的展示牆、換裝 |

- 有介面的實機畫面用 `--w 720 --h 1280 --dsf 1.5`，字才夠大；加 `--lift 175` 把底部介面往上移，避開 IG 限動的按鈕。
- `play`、`squad` 會自己找適合的敵人小隊。執行時會印出候選，不滿意就換「第幾個候選」。地圖或敵人配置改過後，同樣參數可能選到別隊，要重新看縮圖。
- `site`、`vs`、`squad` 裡玩家不會受傷，Boss 血量也調高，不能拿來看平衡。
- 新鏡頭加在 `tools/video/browser/`：`setup` 開場，`update` 每格控制玩家輸入，`after` 擺鏡頭，`D.notes.push()` 記下事件時間。

## 專案檔

時間單位都是秒。`clips` 要首尾相接，最後一段在 `duration` 結束。

| 欄位 | 說明 |
|---|---|
| `duration` | 總長 |
| `music` | `file` 是 `tools/video/music/` 的樂譜（`.py`）或任何音檔，另有 `volume`、`from` |
| `clips` | `at`、`end`、`shot` 鏡頭名稱、`from` 從素材的第幾秒開始、`look` 調色、`volume` 遊戲音效音量（0 為靜音）、`flash` 開頭閃白、`fadeOut` 結尾淡出秒數、`clicks` 補上滑鼠聲 |
| `clips[].split` | 分割畫面：`[{ "shot", "from" }, …]`，兩欄排列，單數時最後一格佔滿整列。沒有 `shot` 也沒有 `split` 就是黑畫面 |
| `captions` | `at`、`end`、`type`、`text`、`note`。`still: true` 取消淡入 |
| `shots` | 每個素材的拍攝參數，`footage` 用它補拍 |

`look` 可用 `soft`、`action`、`air`、`dark`、`play`、`ai`、`ui`，也可以直接寫 FFmpeg 濾鏡。介面畫面用 `ui`，會縮進安全區並留出上方橫幅。

字卡 `type`：`subtitle` 對白（`name` 說話的人）、`place` 地點、`name` 人名（`role` 稱號）、`top` 置中標題、`head` 靠左標題、`band` 介面橫幅、`count` 大數字（`count`）、`title` 遊戲標題（斜切錯位滑入）、`line` 小字、`badge` 金底標籤、`invert` 畫面中央反相字、`split` 分割畫面名牌（`cells`）、`html` 自己寫。畫面是 1080×1920，自己寫的重要文字要離上下各 250px。

武器數、裝備數等數字是手寫的，內容更新後要重新確認。

## 配樂

`tools/video/music/synth.py` 是合成樂器，`day11.py` 是樂譜範例。新影片複製一份樂譜，改旋律、段落時間與樂器疊加的順序。

- 整首用一段旋律、一個調，靠樂器疊加推進。每段換曲子或變調，在一分鐘的影片裡聽起來會亂。
- 要有強弱：劇情先衝一波，玩法放鬆，最後的高潮前靜音半秒。
- 轉折對準畫面切換。畫面改了時間，樂譜也要跟著改。

剪接時會把整體響度調到 -14 LUFS，音效響的時候配樂自動小聲一點。

## 現況與待辦

2026-12-30 由拍 Day 11 預告時的一次性腳本整理而成，之後暫停，留給下一位接手。

**確認過的**

- 上表的鏡頭都用 `sheet` 跑過前 1.6～2 秒，沒有錯誤；`shoot` 完整錄過 `air@title`。`footage` 還沒實際跑過。
- `day11.py` 的輸出和 Day 11 成品用的配樂逐位元相同。
- `day11.json` 完整剪過一次，畫面和原成品逐格比對，壓縮版平均 SSIM 0.993。

**待辦**

1. **分割畫面會卡住**（最優先）。`edit.py` 的 `segment()` 處理有 `split` 的片段時，FFmpeg 常常停不下來並吃光記憶體，最後報 `Cannot allocate memory`。單獨重跑 Day 11 的兩段分割畫面，10 次卡住 6 次，單一鏡頭的片段沒有遇到。
   - 把 `tpad=stop=-1` 改成固定格數，沒有解決。
   - 懷疑是濾鏡圖裡的 `color` 底色來源，已改成用第一格 `pad` 出畫布，**這個改法還沒有驗證**，程式註解寫的原因也只是推測。
   - 驗證時要重複跑同一段很多次，並替 FFmpeg 設時間上限。仍會卡住的話，先把分割畫面各自輸出成一支素材，再當成一般鏡頭剪，Day 11 原本就是這樣做的。
2. 正式版曾多出一格的起始時間戳記，逐格比對時會錯開。已在各段加上 `-bf 0` 與固定時間基準，還沒重新剪完整支確認。
3. `edit.py` 的 FFmpeg 呼叫都沒有時間上限，卡住時只能手動結束。
4. `browser/` 的鏡頭由壓縮過的腳本格式化而來，變數名稱很短、註解少，常改的部分可以再整理。

**素材**：Day 11 用到的鏡頭在 `.video/shots/`，約 340MB，不在 Git 裡。`.video/out/` 是測試輸出，可以刪除；交付的影片在使用者的影片資料夾。

**使用者對影片的要求**

- 節奏快、不拖沓。Boss 在正式生成點拍，不用競技場。
- 只有遊戲標題用斜切錯位特效，其他字不用。巴斯蒂安的稱號是「男爵」。
- 每次剪完都附一份 50MB 以下的壓縮版，舊版影片保留、不覆蓋。
