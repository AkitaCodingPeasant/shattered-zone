# 破碎邊境 Shattered Zone

西方奇幻題材的俯視角單人搜打撤遊戲，用 Three.js 製作，在瀏覽器裡就能玩。

一座邊境城的城牆在一夜之間崩毀，兩國互相指責。同一晚，你的傭兵隊燒掉一座工廠，趕到河邊，卻等來接應船的齊射。只有你活了下來。是誰要滅口、那座工廠在做什麼，得由你自己查出來。

<img src="docs/media/cutscene.gif" width="640" alt="浪人利西昂以一把刀擋下火槍與弩箭">

## 火藥、弓弩與刀劍

火槍威力大，但裝填慢，槍聲還會引來敵人；弓弩和近戰適合潛行。武器可以改裝，彈藥有穿甲等級，盔甲也各有擅長擋的攻擊。

<img src="docs/media/gunfight.gif" width="640" alt="在港城的城堡中庭用拉栓槍和守將交戰">

## 符文魔法

手環上能裝三張符文：跳進敵群震地、瞬移、升起石壁，或看穿牆後的敵人。長劍、大劍與軍刀還能用「刀返」反擊。

<img src="docs/media/runes.gif" width="640" alt="施放震地擊，再用軍刀追擊">

## 各有招式的 Boss

有人帶著盾兵推進，有人逼你離開掩體。打倒他們，可以拿到專屬的武器、盔甲與符文。

<img src="docs/media/boss.gif" width="640" alt="在柳渡村的碼頭對上蒼鷺艾德蒙和他的盾兵">

## Boss 競技場

讓 Boss、敵人小隊和你自己組隊對戰，最多四隊混戰。也可以只在一旁觀戰。

<img src="docs/media/arena.gif" width="640" alt="四名 Boss 在競技場混戰">

## 三張大地圖

從溪谷裡的柳渡村、海崖港城到斷風山驛，最大的地圖有 700×450 公尺。高低差、掩體和視線都會影響戰鬥，有些門要先找到鑰匙。

<img src="docs/media/map.gif" width="640" alt="俯瞰海崖港城的碼頭、市集與城堡">

## 帶得走的才是你的

每一局都有時間限制。抵達撤離點就能保留所有戰利品；倒下的話，只剩貼身鐵匣裡的東西。回到藏身處後，整理倉庫、改裝武器、和商人交易，再準備下一趟。

<img src="docs/media/stash.jpg" width="640" alt="格子倉庫與出戰裝備">

## 啟動

```sh
npm install
npm run dev
```

開啟 [本機遊戲](http://localhost:5173/)。執行 `npm run build` 可建置到 `dist/`。

## 文件

- [遊玩指南](docs/gameplay.md)：操作、撤離、整理物品、買賣和任務
- [戰鬥規則](docs/combat.md)：武器、符文、刻印與刀返
- [敵人與小隊](docs/enemy-ai.md)：敵人陣營、傭兵小隊與 Boss 模擬
- [Boss 裝備說明](docs/boss-gear.md)：Boss 遺物、掉落與 Demo 召喚護符
- [地圖與編輯工具](docs/maps.md)：地圖、高低差、掩體與地圖編輯器
- [專案工作規則與開發入口](AGENTS.md)：修改程式、地圖或文件
