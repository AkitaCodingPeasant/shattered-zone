import { defineConfig } from 'vite';
import { writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';

/**
 * 地圖編輯器（/editor.html）存檔用：只在 npm run dev 時存在，
 * 收到 POST /__map/save 就把配置圖、高度圖寫回 src/data/maps/<map>/。
 */
function mapEditorSave() {
  const root = resolve(__dirname, 'src/data/maps');
  return {
    name: 'map-editor-save',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__map/save', (req, res) => {
        if (req.method !== 'POST') { res.statusCode = 405; res.end(); return; }
        let body = '';
        req.on('data', (chunk) => { body += chunk; });
        req.on('end', () => {
          try {
            const { map, layout, height } = JSON.parse(body);
            if (!/^[a-z0-9_-]+$/.test(map || '') || !existsSync(resolve(root, map))) throw new Error(`沒有這張地圖：${map}`);
            const dir = resolve(root, map);
            const rows = (t) => t.split('\n').filter(Boolean);
            const L = rows(layout), H = rows(height);
            // 基本檢查：兩張圖同樣大小、每列等長，避免寫壞檔案
            if (!L.length || L.length !== H.length || L.some((r, i) => r.length !== L[0].length || H[i].length !== r.length)) {
              throw new Error('配置圖與高度圖大小不一致');
            }
            writeFileSync(resolve(dir, 'layout.txt'), L.join('\n') + '\n');
            writeFileSync(resolve(dir, 'height.txt'), H.join('\n') + '\n');
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (e) {
            res.statusCode = 400;
            res.end(JSON.stringify({ ok: false, error: e.message }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [mapEditorSave()],
});
