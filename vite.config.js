import { defineConfig } from 'vite';
import { mapEditorServer } from './tools/mapEditorServer.js';

export default defineConfig({
  // 地圖編輯器（/editor.html）讀寫地圖用的開發伺服器 API，只在 npm run dev 時存在
  plugins: [mapEditorServer(import.meta.dirname)],
  // 地圖預覽（maps.html）也打包：遊戲出發前的選地圖畫面用 iframe 嵌入（?embed=1）
  build: {
    rollupOptions: {
      input: { main: 'index.html', maps: 'maps.html' },
    },
  },
});
