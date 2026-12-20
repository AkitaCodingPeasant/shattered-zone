/**
 * 地圖清單。每張地圖一個資料夾 src/data/maps/<id>/：
 *   layout.txt  配置圖（字元說明在 terrain.js 檔頭）
 *   height.txt  高度圖
 *   objects.js  地區名稱、出生點、撤離點、箱子、敵人點位、道具
 * outside：地圖長方形外面畫什麼（'none' 什麼都不畫、'sea' 一整片海）
 * mercenaries：一般敵人之外額外加入的傭兵人數範圍
 * testOnly：僅供開發模式試玩，從正式出戰清單隱藏
 */
export const MAPS = [
  { id: 'oldtown', name: '灰區舊城', desc: '四面圍牆的舊城區：市集、城堡山丘、採石場、河岸貨場', raidTime: 900, enemyCount: 45, mercenaries: [5, 5], outside: 'none' },
  { id: 'harbor', name: '海崖港城', desc: '北靠高山、東南臨海的大城：港口、商業街、住宅區、城堡、礦場與田園', raidTime: 1500, enemyCount: 100, mercenaries: [10, 15], outside: 'sea' },
  { id: 'windpass', name: '斷風山驛', desc: '穿過山中哨站上西脊，從南北兩座吊橋或風切谷底通過山口', raidTime: 900, enemyCount: 24, outside: 'none' },
  { id: 'bridge-test', name: '斷風山驛・雙層棧橋試驗場', desc: '沿東西樓梯上橋，沿南北通道從橋下穿過', raidTime: 600, enemyCount: 0, testOnly: true },
];
export const DEFAULT_MAP = 'oldtown';
export const mapInfo = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
