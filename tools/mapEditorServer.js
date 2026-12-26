/**
 * 地圖編輯器（/editor.html）的開發伺服器 API：只在 npm run dev 時存在。
 *   GET  /__map/list                 地圖清單（src/data/maps/index.js 的 MAPS）
 *   GET  /__map/load?map=<id>        配置、高度、物件和樓板檔的文字
 *   POST /__map/save                 { map, layout?, height?, objects?, surfaces? } 寫回修改的資料
 *   POST /__map/create               { id, name, desc, W, H, fill, level, copyFrom? } 新增地圖（或複製現有地圖）
 *   POST /__map/settings             { id, name, desc, raidTime, enemyCount, outside } 改地圖設定
 *   GET  /__map/stamps、POST /__map/stamps   建築印章（src/editor/stamps.json）
 * 編輯器用 fetch 讀這些資料（不 import），存檔後編輯器頁面不會被熱更新重新整理。
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync } from 'fs';
import { resolve } from 'path';
import { pathToFileURL } from 'url';
import { levelCell, readHeightSetting, heightRows, heightText } from '../src/data/terrain.js';
import { serializeSurfaces, validateSurfaces } from '../src/data/surfaces.js';

const ID_RE = /^[a-z0-9_-]+$/;

export function mapEditorServer(projectRoot) {
  const root = resolve(projectRoot, 'src/data/maps');
  const indexFile = resolve(root, 'index.js');
  const stampsFile = resolve(projectRoot, 'src/editor/stamps.json');

  const readMaps = async () => (await import(`${pathToFileURL(indexFile).href}?t=${Date.now()}`)).MAPS;
  const writeMaps = (maps) => {
    const text = readFileSync(indexFile, 'utf8');
    // 寫成跟手寫一樣的格式：{ id: 'oldtown', name: '…', raidTime: 900 }
    const lit = (v) => (typeof v === 'string' ? `'${v.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'` : JSON.stringify(v));
    const block = `export const MAPS = [\n${maps.map((m) => `  { ${Object.entries(m).map(([k, v]) => `${k}: ${lit(v)}`).join(', ')} },`).join('\n')}\n];`;
    const next = text.replace(/export const MAPS = \[[\s\S]*?\n\];/, block);
    if (next === text && !text.includes(block)) throw new Error('index.js 裡找不到 MAPS 清單');
    writeFileSync(indexFile, next);
  };
  const mapDir = (id) => {
    if (!ID_RE.test(id || '') || !existsSync(resolve(root, id))) throw new Error(`沒有這張地圖：${id}`);
    return resolve(root, id);
  };
  const rows = (t) => t.replace(/\r/g, '').split('\n').filter(Boolean);
  const checkGrids = (layout, height) => {
    const L = rows(layout), H = heightRows(height, L[0]?.length);
    // 兩張圖同樣大小、每列等長，避免寫壞檔案
    if (!L.length || L.length !== H.length || L.some((r, i) => r.length !== L[0].length || H[i].length !== r.length)) {
      throw new Error('配置圖與高度圖大小不一致');
    }
    return [L.join('\n') + '\n', heightText(H)];
  };

  const routes = {
    'GET /__map/list': async () => ({ maps: await readMaps() }),
    'GET /__map/load': async (_, q) => {
      const dir = mapDir(q.get('map'));
      const read = (f) => (existsSync(resolve(dir, f)) ? readFileSync(resolve(dir, f), 'utf8') : '');
      return { layout: read('layout.txt'), height: read('height.txt'), objects: read('objects.js'), surfaces: read('surfaces.js') };
    },
    'POST /__map/save': async ({ map, layout, height, objects, surfaces, surfaceBase }) => {
      const dir = mapDir(map);
      const files = [];
      let surfacesText;
      if (layout != null || height != null) {
        if (typeof layout !== 'string' || typeof height !== 'string') throw new Error('配置圖與高度圖需一起存檔');
        const [L, H] = checkGrids(layout, height);
        files.push(['layout.txt', L], ['height.txt', H]);
      }
      if (objects != null) {
        if (!/export const PROPS/.test(objects)) throw new Error('物件檔內容不完整');
        // 舊版編輯器分頁不認得 Boss 點、門或擺放點，直接存檔會整批清掉
        const file = resolve(dir, 'objects.js');
        const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
        for (const [key, label] of [['BOSS_SPAWNS', 'Boss 點'], ['DOORS', '門'], ['ITEM_SPOTS', '物品擺放點']]) {
          const has = new RegExp(`export const ${key}\\b`);
          if (!has.test(objects) && has.test(current)) throw new Error(`編輯器版本太舊，存檔會清掉${label}。請先按「下載」備份，再重新整理頁面`);
        }
        files.push(['objects.js', objects]);
      }
      if (surfaces != null) {
        const file = resolve(dir, 'surfaces.js');
        const current = existsSync(file) ? readFileSync(file, 'utf8') : '';
        if (surfaceBase != null && surfaceBase !== current) throw new Error('樓板檔已在其他地方修改，請比對後再存檔');
        const currentLayout = rows(layout ?? readFileSync(resolve(dir, 'layout.txt'), 'utf8'));
        validateSurfaces(surfaces, currentLayout[0].length, currentLayout.length);
        surfacesText = serializeSurfaces(surfaces);
        files.push(['surfaces.js', surfacesText]);
      }
      for (const [file, contents] of files) writeFileSync(resolve(dir, file), contents);
      return { surfacesText };
    },
    'POST /__map/create': async ({ id, name, desc = '', W, H, fill = '.', level = '0', copyFrom, raidTime = 900, enemyCount = 45, outside = 'none' }) => {
      if (!ID_RE.test(id || '')) throw new Error('地圖代號只能用小寫英文、數字、- 和 _');
      const maps = await readMaps();
      if (maps.some((m) => m.id === id) || existsSync(resolve(root, id))) throw new Error(`已經有地圖 ${id}`);
      const dir = resolve(root, id);
      let info = { id, name: name || id, desc, raidTime: +raidTime, enemyCount: +enemyCount, outside };
      if (copyFrom) {
        const src = mapDir(copyFrom);
        mkdirSync(dir);
        for (const f of ['layout.txt', 'height.txt', 'objects.js']) copyFileSync(resolve(src, f), resolve(dir, f));
        if (existsSync(resolve(src, 'surfaces.js'))) copyFileSync(resolve(src, 'surfaces.js'), resolve(dir, 'surfaces.js'));
        const base = maps.find((m) => m.id === copyFrom) || {};
        info = { ...base, id, name: name || `${base.name}（複製）` };
      } else {
        W = Math.round(+W); H = Math.round(+H);
        if (!(W >= 8 && W <= 1000 && H >= 8 && H <= 1000)) throw new Error('大小要在 8～1000 格之間');
        if (fill.length !== 1) throw new Error('地面填滿字元要一個字');
        const fillHeight = levelCell(readHeightSetting(level));
        mkdirSync(dir);
        writeFileSync(resolve(dir, 'layout.txt'), `${fill.repeat(W)}\n`.repeat(H));
        writeFileSync(resolve(dir, 'height.txt'), `${fillHeight.repeat(W)}\n`.repeat(H));
        const c = (v) => JSON.stringify(v);
        writeFileSync(resolve(dir, 'objects.js'), [
          `// ${info.name}的物件（座標為格子 x, y；每格 1 公尺，y 往南增加）。可用地圖編輯器（/editor.html）編輯。`,
          `export const DISTRICTS = [];`, '',
          `export const PLAYER_SPAWNS = ${c([[W >> 1, H >> 1]])};`, '',
          `export const EXTRACTS = [];`, '',
          `// [x, y, 種類]`, `export const CRATES = [];`, '',
          `// [x, y, 'guard'?]：guard 一定會生成衛兵隊長`, `export const ENEMY_SPAWNS = [];`, '',
          `export const BOSS_SPAWNS = [];`, '',
          `// [種類, x, y, 轉向（×90°）]`, `export const PROPS = [];`, '',
        ].join('\n'));
      }
      writeMaps([...maps, info]);
      return { id };
    },
    'POST /__map/settings': async ({ id, name, desc, raidTime, enemyCount, outside }) => {
      const maps = await readMaps();
      const m = maps.find((x) => x.id === id);
      if (!m) throw new Error(`沒有這張地圖：${id}`);
      Object.assign(m, { name: String(name || m.name), desc: String(desc ?? m.desc), raidTime: Math.max(60, Math.round(+raidTime) || m.raidTime), enemyCount: Math.max(0, Math.round(+enemyCount) || 0), outside: outside === 'sea' ? 'sea' : 'none' });
      writeMaps(maps);
      return { maps };
    },
    'GET /__map/stamps': async () => ({ stamps: existsSync(stampsFile) ? JSON.parse(readFileSync(stampsFile, 'utf8')) : [] }),
    'POST /__map/stamps': async ({ stamps }) => {
      if (!Array.isArray(stamps)) throw new Error('印章資料格式不對');
      // 一個印章一行，檔案比較好讀、好比對差異
      writeFileSync(stampsFile, `[\n${stamps.map((s) => `  ${JSON.stringify(s)}`).join(',\n')}\n]\n`);
      return {};
    },
  };

  return {
    name: 'map-editor-server',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://x');
        const route = routes[`${req.method} ${url.pathname}`];
        if (!route) return next();
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const body = Buffer.concat(chunks).toString('utf8'); // 整包合併後再解碼，中文字才不會被切壞
        res.setHeader('Content-Type', 'application/json');
        try {
          const out = await route(body ? JSON.parse(body) : {}, url.searchParams);
          res.end(JSON.stringify({ ok: true, ...out }));
        } catch (e) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: e.message }));
        }
      });
    },
  };
}
