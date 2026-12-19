/**
 * 地圖清單。每張地圖一個資料夾 src/data/maps/<id>/：
 *   layout.txt  配置圖（字元說明在 terrain.js 檔頭）
 *   height.txt  高度圖
 *   objects.js  地區名稱、出生點、撤離點、箱子、敵人點位、道具
 * outside：地圖長方形外面畫什麼（'none' 什麼都不畫、'sea' 一整片海）
 */
export const MAPS = [
  { id: 'oldtown', name: '灰區舊城', desc: '四面圍牆的舊城區：市集、城堡山丘、採石場、河岸貨場', raidTime: 900, enemyCount: 45, outside: 'none' },
  { id: 'harbor', name: '海崖港城', desc: '北靠高山、東南臨海的大城：港口、商業街、住宅區、城堡、礦場與田園', raidTime: 1500, enemyCount: 100, outside: 'sea' },
];
export const DEFAULT_MAP = 'oldtown';
export const mapInfo = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
