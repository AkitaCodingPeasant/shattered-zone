# 視野與顯示系統

給要修改視線規則、視野陰影（遮罩）、敵人和屍體顯示、顯形效果（探知、探測箭、殘影）的人。

系統分成兩半，改的時候兩邊要一致：

- **CPU 判定**（`world.js`、`raid.js`）：看不看得到、打不打得到。決定遊戲邏輯，以及敵人模型要不要顯示。
- **GPU 畫面**（`vision.js`）：視野陰影的形狀，以及敵人模型被陰影裁掉的部分。純畫面效果。

## 視線規則（CPU）

`game/world.js`：

| 函式 | 用途 |
|---|---|
| `hasLOS(ax, az, bx, bz, ha, hb)` | **實際的直線**：彈道、攻擊範圍、近戰。牆、所有地形柱、樓板都擋。 |
| `hasSightLOS(...)` | **看不看得到**：同上，但比觀察者腳下（`ha`）高不到 `SIGHT_LEVELS` 層的地形不擋；牆（外牆、建築牆、山）不管站多高都擋。 |
| `visibleBodyHeight(from, body, scale, sight)` | 身體最先露出的高度。`sight = true` 用視線規則（索敵），`false` 用彈道（瞄準高度）。 |
| `terrainDist(..., skipBelow)` | 兩者共用的底層。柱頂低於 `skipBelow` 的地形視為不存在。 |
| `opaqueDist(..., sight)` | 不透明格。牆在 `world.opaque`（彈道用）裡被清成 0，改由 `wallTop` 當地形柱、依高度判定；`world.sightOpaque`（`sight = true`）保留牆為 1，所以視線一律被牆擋。 |

門檻在 `data/terrain.js`：`SIGHT_LEVELS = 3`，`sightSkipTop(footY)` 回傳「低於這個高度的地形不擋視線」。例：站在 1 層，中間隔 3 層的土坡，看得到後面 2 層的人；子彈仍會打在坡上（同掩體：擋子彈、不擋視線）。

**原則**：「看得到」用 `hasSightLOS`，「打得到」用 `hasLOS`。目前用視線規則的地方：

- 敵人 `canSee`
- 傭兵與拾荒者找屍體（`enemyField.js`）
- 賈許的 `visible`
- 玩家的 `partlySeen`
- 瞄準吸附的陰影檢查（`raid.computeAim`）

新增 AI 感知時沿用這條原則。

## 視野遮罩（GPU，`game/vision.js`）

`Vision.update(origin, dt, sight)` 每幀由 `raid.updateCommon` 呼叫，`render()` 畫畫面。組成如下：

1. **可視多邊形**（牆，`rebuildFan`）：從玩家往牆角（`findCorners`，取自 `sightOpaque`）和均勻方向發射射線（`world.opaqueDist(..., true)`），組成扇形，畫進可視圖 `visRT`。可視圖只涵蓋玩家周圍 `VIS_SPAN` 公尺見方，視窗對齊像素移動（`moveVisWindow`）。玩家移動超過 `FAN_STEP` 就重算（便宜，幾乎每幀）。被看到的牆格整格點亮（`wallQuads`）。
2. **地形仰角表**（高地、懸崖，`rebuildHorizon`）：每個方向（`HORIZON_ANGLES`）、每段距離（`HORIZON_STEPS`）記錄到該距離為止的最大地形仰角。低於 `sightSkipTop` 的柱子不計（和 CPU 規則一致）。比較貴，用 `MASK_STEP`／`MASK_INTERVAL` 限頻。
3. **著色器判定** `blockedByTerrain(point)`：在仰角表的距離與方向上做雙線性內插。如果相鄰四個取樣結果不一致（陰影邊緣），改用 `exactPeak` 沿該點自己的方向逐格走高度圖 `tSurface`。少了這一步，邊緣會隨玩家小幅移動前後抖動。
4. **樓板**（橋、棧橋）：`blockedBySlab` 直接拿眼睛到像素的線段和樓板方塊求交。
5. **合成**（`quadMat`）：用深度還原每個像素的世界座標，查可視圖、地形、樓板，看不到的地方變暗（`DARKNESS`）。

`surfaceSightLift`／`raisedSightPoint`：從低處看高台表面時，高差超過三層，可見深度會逐步收窄。CPU（`partlySeen` 的取樣高度）和 GPU 用同一個公式。

調整可視範圍時注意：`VIS_SPAN` 要大於「最遠的瞄準視野 × 2」（目前杭特的獵槍 90m），`HORIZON_MARCH` 要大於最遠視野的格數。

## 擋住玩家的牆、山與密林變半透明（`game/cutaway.js`）

玩家身體被靠鏡頭那一側的牆、崖壁、山或密林擋住時，`Cutaway` 在腳下平面開一個柔邊圓洞，洞裡的部分淡成半透明。這是純畫面效果，CPU 視線、子彈與敵人顯示都不變，所以不會提早看到牆後的敵人。

1. `raid.updateCommon` 每幀呼叫 `cutaway.update()`。`hides()` 從身體幾個點往鏡頭檢查地形、牆與樹冠，任一點被擋就淡入，否則淡出。樹冠會伸出密林格，地形判定查不到，所以另外用 `forest` 網格的位置當橢球檢查（`addCrowns`）。
2. 啟動時，附近的網格換成挖洞材質。`cutOpens` 沿鏡頭方向找表面後方的空間：後面是山體內部或牆腳的部分保留原樣，不會露出空洞。
3. 主場景跳過洞裡的部分，深度會落在後面的地板上，視野陰影因此照地板計算。
4. 被挖掉的部分用 `CUT_LAYER` 另外畫進 `ghostRT`，alpha 記錄挖開的程度（離玩家越遠、後面空間越小就越低）。合成時從實心漸變到 `CUTAWAY.opacity`，形成羽化邊緣，並用同一套規則算陰影。

範圍、濃度與淡入淡出時間在 `config.js` 的 `CUTAWAY`。適用的網格由 `TARGETS` 依名稱列出（`mapArt.js` 設定 `mesh.name`），道具與掩體不包含在內；橋面沿用 `world.updatePlatformCutaway`。

密林整格都擋路，`addForest` 因此讓邊緣（周圍八格有任何一格不是密林）每格必種樹、樹冠較小。樹幹（`forestTrunks`）底部半公尺不會變透明（`cutaway.js` 的 `TRUNK`），樹淡掉時仍看得出哪裡擋路。只有走不到的內部會隨機跳過格子。

## 鏡頭方向（`game/cameraRig.js`）

`raid.view`（`CameraRig`）保存鏡頭的 `yaw`、`pitch`，處理 J／K／L，按鍵時間與轉速在檔案開頭。`raid.updateCamera` 用它擺放鏡頭，旋轉時跟隨偏移一起轉，玩家在畫面上不會晃動。背包打開時不接受旋轉按鍵。

不要假設鏡頭在南側：螢幕方向轉世界方向用 `turnFlat(v, raid.view.yaw)`，要正對鏡頭的平面特效用 `raid.view.face(object)`。視線規則與視野遮罩不受鏡頭方向影響。

## 角色裁切與描邊（`makeVisClip`）

每個敵人有 `e.clip = makeVisClip(mesh, vision)`，把材質換成裁切版本。陰影深度材質也一起換，所以看不到的部分不會投影。

| 方法 | 作用 |
|---|---|
| `set(on)` | 開：只畫可視圖內的部分（依 `setFootHeight` 的腳下高度判定）；關：整隻都畫 |
| `outline(on)` | 加入 `OUTLINE_LAYER`：被物體擋住的部分描紅色輪廓 |
| `hide(on)` | 身體完全不畫，只留描邊。用在「被標記但看不到」的敵人 |
| `mark(on)` | 描邊那一輪不裁切，**整個剪影**都描紅光，不管有沒有被擋住 |
| `seen(on)` | 看得到的敵人（只露出一部分也算）描邊那一輪不裁切，被樹或牆擋住的部分描出完整輪廓。照視野裁切的話，站在視野邊緣的敵人會只剩一小截紅框，甚至沒有 |
| `track`／`untrack` | 換裝時加入或移除網格。角色已合併時，先呼叫 `unmergeChibi()` |
| `cover`／`uncover` | 合併後的骨架網格（`chibiMerge.js`）代替零件來畫。`modelBounds` 仍照原本的零件量範圍，視野判定不受合併影響 |

描邊在 `Vision.render(scene, camera, outline)`：只畫 `OUTLINE_LAYER` 到 `outlineRT`（期間 `clipUniforms.outlinePass = 1`），顏色的紅色通道記錄是不是被標記。合成時，被標記的像素一律算進輪廓，其他像素比較敵人深度，以及場景和半透明那層（`ghostRT`）中較近的深度。只比場景深度的話，透視範圍裡的敵人會失去紅光。輪廓畫在半透明的牆之後。

## 效能上要維持的規則

- **戰鬥中才出現的畫面要先畫過**：第一次畫到的著色器或網頁特效會卡住 60～120 毫秒。3D 特效加進 `Effects.prewarm()` 或 `raid.prewarm()`；HUD 上平常隱藏的漸層與模糊陰影加進 `style.css` 的 `#hud.warm`；沒有固定元素可以先畫的（冷卻的圓角裁切等）用 `index.html` 的 `#hud-warm` 代替。地圖上大量複製的道具和單獨擺出來的同款道具用的是不同著色器，事件中途才出現的單件道具（貨車）也要加。預先編譯之後不能再 `dispose()` 共用的材質，也不能改 `shadowMap.type`，否則編好的全部作廢。
- **每一輪繪製的光源要相同**：`raid.prewarm()` 讓所有燈加入 `OUTLINE_LAYER` 與 `CUT_LAYER`。新增圖層或繪製輪次時，燈也要加入，否則 Three.js 每幀都會重新檢查敵人材質。燈要在 `raid.prewarm()` 編譯之前就放進場景，平常把亮度設 0：戰局中途增減燈會讓所有著色器重編，走到新地點、第一次攻擊都會卡頓（聖劍．豔陽的火光見 `sunSword.js` 的 `prewarm()`）。
- **重新挑戰 Boss 沿用上一場的東西**：地圖模型（`raid.releaseMap()`）、著色器、地形解析結果（`data/map.js` 的 `terrainOf()`）與小地圖底圖。上一場要等新的一場 `prewarm()` 全部畫完才能 `dispose()`：陰影、遮罩、透視的著色器到實際畫的時候才會接手，只等編譯完就放掉會全部重編，卡住 3～5 秒。
- **緩衝區不要照整張地圖的格數開**：港城有 31 萬格，點亮牆格用的 `wallQuads` 曾因此每場多上傳 20 MB。現在的上限是 `MAX_LIT_WALLS`，實測最多用到約 3,000 格。
- **`game/matrices.js`**：地圖、樓板與箱子建好後用 `freezeMatrices()` 凍結，之後若要移動裡面的零件，得再呼叫一次。敵人隱藏時由 `skipHiddenMatrices()` 略過，這段期間要讀 `matrixWorld` 必須先呼叫 `updateWorldMatrix()`。
- **`visible` 一定要是布林值**：Three.js 只略過 `visible === false`，`undefined` 會當成看得見。角色的 `mesh.visible` 若變成 `undefined`，全圖看不見的敵人每一輪繪製都會被逐個零件檢查，港城的幀數會少一半。
- 合成著色器對已在陰影裡的像素提早返回，地形與樓板的檢查只留給可視圖內的像素。

## 敵人與屍體顯示（`raid.updateVisibility`，每幀）

活著的敵人：

```
seen   = partlySeen(e)       // 視線規則＋視野距離／瞄準扇形
marked = 探知符文範圍內 或 探測區覆蓋（scout.covers）或 奧托的熟人看著（events.local.shows）或 殘影時間內（看不到之後 elapsed - e.seenAt <= armorAfterimage）
shared = Boss 模擬的隊友（raid.simulationAllies）正看著這名 Boss
clip.set(!shared)；clip.hide(!seen && !shared)；clip.mark(marked)
mesh.visible = seen || marked || shared
indicator    = shared || (seen && bodySeen(e))   // 頭上的 ! / ?
```

頭上的 `!`／`?` 不受 `clip` 裁切，所以另外判斷：身體中心或左右兩側露出來才顯示（`raid.bodySeen`）。只露出武器，或只靠標記看到紅光時不顯示。

標記只影響紅色輪廓，隔著牆和樓板都看得到。除了隊友共享的 Boss，身體一律依視野規則顯示全部、一部分或不顯示。玩家死亡後不裁切也不標記，樓板擋住的除外都整隻顯示。

- **殘影**：`e.seenAt` 記錄最後一次看到的時間，秒數是玩家整套盔甲 `afterimage` 的總和。
- **隊友視野**：`shared` 時 Boss 整隻顯示、不裁切，視野陰影照常畫，所以他在陰影裡會偏暗。隊友由 Boss 點的 `allyFaction` 決定。
- **探測區**：`game/scout.js` 的 `ScoutField`（`raid.scout`）。作用在區域上，所以走進來就顯示、走出去就不顯示。
- 新增顯形效果時：在 `marked` 加條件，不要另開顯示路徑。
- 每幀的 CPU 可見度檢查、相機與 `Vision.update()` 共用一份玩家視野資料。同一輪中，角色輪廓取樣與樓板遮擋都需要包圍盒時，只量一次。下一輪會依最新模型姿勢重新量測。

屍體（`e.dead`）：玩家沒看過（`e.corpseFound`）之前不顯示。看過一次（`partlySeen`，或玩家已死亡）之後，就關掉裁切與 `clip.hide`、一直完整顯示。

## 地上的物品（`game/groundItems.js`）

玩家丟下的東西和地圖擺放點（`raid.containers` 裡 `kind: 'pile'`）用同一套 `makeVisClip` 與 `partlySeen`，但沒有描邊、標記或殘影，離開視野就不顯示。模型依格子內容自動重做；擺在桌上的仍以桌腳地面高度判斷視野。擺放點的光暈也在裁切範圍內，不會隔牆透光。

## 太陽陰影

`raid.updateCamera` 讓太陽跟著玩家移動，但目標點對齊陰影貼圖的像素（`SUN_AXIS_X`／`SUN_AXIS_Y`、`SHADOW_TEXEL`），所以走路時影子邊緣不會閃。改陰影範圍（`SHADOW_HALF`）或解析度（`SHADOW_RES`）時，這個對齊會自動跟著。

更新次數與開關由畫質決定（`src/core/quality.js` 的 `shadows`），在 `raid.render()` 套用。關掉時把 `shadow.intensity` 設 0 並停止更新，不要改 `castShadow`：那會讓所有著色器重編，戰局中切換會卡頓。

## 驗證方式

- 自動化瀏覽器的規則見 AGENTS.md。
- 抖動：固定鏡頭（覆寫 `raid.updateCamera`，保留太陽那段）、一小步一小步移動玩家並截圖，統計來回翻轉的像素。平順移動時，每個像素最多只會翻一次。
- 能見度：直接呼叫 `raid.partlySeen(e, y)`、`world.hasSightLOS(...)`，並讀 `e.mesh.visible`。

## 日夜與路燈

- 光線的顏色、時刻表與發光道具的範圍在 `src/data/dayCycle.js`，`Raid.updateDaylight()` 依 `raid.clock` 漸變。
- 隨機事件可以蓋過當時的光線：`EVENTS` 的 `sky` 填 `LIGHTS` 的代號（白渡鴉是 `blood`），`Raid.shiftSky()` 負責漸變，期間時間停住，結束後跳到 `DAWN`。
- 路燈不用 Three.js 的光源。`src/game/lampLight.js` 在開局把所有燈的光算成一張俯視貼圖（被牆擋住、記錄燈的高度），`vision.js` 合成畫面時每個像素查一次，把顏色乘亮。花費和燈的數量無關，內建顯示卡每幀約 0.5 毫秒，白天不查。
- 新增會發光的地圖道具：在 `LAMPS` 加上種類、半徑與亮度。道具要畫在佔地正中央，光才對得上；路燈在牆邊、崖邊、水邊會往站得住的格子靠，模型與光共用 `lampLight.js` 的 `lampSpot()`。演出移動的道具不在貼圖裡，不會照亮周圍。
