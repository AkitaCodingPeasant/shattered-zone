# 破碎地帶 Shattered Zone

**帶著火槍和符文走進邊境，活著把東西帶出來。**

西方奇幻題材的俯視角單人搜打撤遊戲，用 Three.js 製作，在瀏覽器裡就能玩。
*A single-player, top-down fantasy extraction shooter that runs in your browser.*

<p align="center">
  <img src="docs/media/cutscene.gif" width="720" alt="浪人利西昂在古道場以一把刀擋下火槍與弩箭">
</p>

一座邊境城的城牆在一夜之間崩毀，兩國互相指責。當晚護送封箱貨物出城的傭兵隊，只剩你一個人活著。箱子裡裝的是什麼，得由你自己查出來。

## 遊戲特色

<table>
  <tr>
    <td width="50%"><img src="docs/media/gunfight.gif" alt="在港城的城堡中庭用拉栓槍和守將交戰"></td>
    <td width="50%"><img src="docs/media/runes.gif" alt="跳進敵群施放震地擊，再用軍刀追擊"></td>
  </tr>
  <tr>
    <td><b>火藥、弓弩與刀劍</b><br>火槍威力大，但裝填慢，槍聲還會引來敵人；弓弩和近戰適合潛行。武器可以改裝，彈藥有穿甲等級，盔甲也各有擅長擋的攻擊。</td>
    <td><b>符文魔法</b><br>手環上能裝三張符文：跳進敵群震地、瞬移、升起石壁，或看穿牆後的敵人。長劍、大劍與軍刀還能用「刀返」反擊。</td>
  </tr>
  <tr>
    <td><img src="docs/media/boss.gif" alt="在柳渡村的碼頭對上蒼鷺艾德蒙和他的盾兵"></td>
    <td><img src="docs/media/arena.gif" alt="四名 Boss 在競技場混戰"></td>
  </tr>
  <tr>
    <td><b>各有招式的 Boss</b><br>有人帶著盾兵推進，有人逼你離開掩體。打倒他們，可以拿到專屬的武器、盔甲與符文。</td>
    <td><b>Boss 競技場</b><br>讓 Boss、敵人小隊和你自己組隊對戰，最多四隊混戰。也可以只坐在觀眾席看他們打。</td>
  </tr>
</table>

### 三張大地圖

從溪谷裡的柳渡村、海崖港城到斷風山驛，最大的地圖有 700×450 公尺。高低差、掩體和視線都會影響戰鬥，有些門要先找到鑰匙。

<p align="center">
  <img src="docs/media/map.gif" width="640" alt="俯瞰海崖港城的碼頭、市集與城堡">
</p>

### 帶得走的才是你的

每一局都有時間限制。抵達撤離點就能保留所有戰利品；倒下的話，只剩貼身鐵匣裡的東西。回到藏身處後，整理格子倉庫、改裝武器、和商人交易，再準備下一趟。

<p align="center">
  <img src="docs/media/stash.jpg" width="720" alt="格子倉庫與出戰裝備">
</p>

## 開始遊玩

需要 [Node.js](https://nodejs.org/) 20.19 以上（21 除外），或 22.12 以上。

```sh
git clone https://github.com/AkitaCodingPeasant/shattered-zone.git
cd shattered-zone
npm install
npm run dev
```

用瀏覽器開啟 [http://localhost:5173](http://localhost:5173/)。需要鍵盤和滑鼠，介面目前只有繁體中文。存檔放在瀏覽器裡，清除網站資料會一起刪掉。

想直接打 Boss，可以從主選單進入「Boss 戰模擬器」或「Boss 競技場」，不必先開存檔。

| 按鍵 | 動作 |
|---|---|
| WASD／Shift | 移動／奔跑 |
| 滑鼠左鍵／右鍵 | 攻擊／瞄準（部分近戰武器是刀返） |
| Space | 翻滾、衝刺或墊步 |
| Z／X／C | 施放符文 |
| R／H／E | 裝填／治療／互動 |
| Tab | 背包與任務 |

完整按鍵見[遊玩指南](docs/gameplay.md#操作)。

## 開發狀態

遊戲仍在開發中，數值、地圖與劇情都可能改動，舊存檔不保證能繼續使用。倉庫裡標著「Demo」的按鈕可以直接補齊裝備、解鎖內容，方便試玩。

## 文件

| 想找什麼 | 文件 |
|---|---|
| 怎麼操作、撤離、整理物品、買賣和解任務 | [遊玩指南](docs/gameplay.md) |
| 武器、符文、刻印與刀返 | [戰鬥規則](docs/combat.md) |
| 敵人陣營、傭兵小隊與 Boss 模擬 | [敵人與小隊](docs/enemy-ai.md) |
| Boss 遺物、掉落與 Demo 召喚護符 | [Boss 裝備說明](docs/boss-gear.md) |
| 地圖、高低差、掩體與地圖編輯器 | [地圖與編輯工具](docs/maps.md) |
| 世界觀與劇情（有劇透） | [劇情背景](docs/story.md) |
| 建置、驗證與程式架構 | [開發與驗證](docs/development.md) |
| 修改程式、地圖或文件 | [專案工作規則與開發入口](AGENTS.md) |
