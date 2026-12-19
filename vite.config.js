import { defineConfig } from 'vite';
import { mapEditorServer } from './tools/mapEditorServer.js';

export default defineConfig({
  // 地圖編輯器（/editor.html）讀寫地圖用的開發伺服器 API，只在 npm run dev 時存在
  plugins: [mapEditorServer(import.meta.dirname)],
});
