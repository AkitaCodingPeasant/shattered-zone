import { defineConfig } from 'vite';
import { hitchLogServer } from './tools/hitchLogServer.js';
import { mapEditorServer } from './tools/mapEditorServer.js';
import { weaponTunerServer } from './tools/weaponTunerServer.js';

export default defineConfig({
  base: './', // 相對路徑：GitHub Pages 的網址在 /shattered-zone/ 底下，不能從網域根目錄找檔案
  // 地圖編輯器（/editor.html）與武器調整工具（/weapons.html）讀寫資料檔、卡頓記錄寫檔用的開發伺服器 API，只在 npm run dev 時存在
  plugins: [mapEditorServer(import.meta.dirname), weaponTunerServer(import.meta.dirname), hitchLogServer(import.meta.dirname)],
  // 地圖預覽（maps.html）也打包：遊戲出發前的選地圖畫面用 iframe 嵌入（?embed=1）
  build: {
    rollupOptions: {
      input: { main: 'index.html', maps: 'maps.html' },
    },
  },
});
