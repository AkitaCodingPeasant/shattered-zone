/**
 * 指令工具的地圖讀寫：把檔案載入編輯器的共用狀態 S，之後直接使用編輯器的格子工具與檢查。
 * 寫回時只改有變動的檔案與欄位，保留原本的換行格式、註解和其他匯出（例如 TEST_SENTRIES）。
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { fileURLToPath } from 'url';
import { resolve } from 'path';
import { S, OBJECT_KEYS, cloneObjs, textOf, serializeObjects } from '../../src/editor/state.js';
import { analyze } from '../../src/editor/analysis.js';
import { serializeSurfaces } from '../../src/data/surfaces.js';
import { heightRows, heightText } from '../../src/data/terrain.js';
import { MAPS } from '../../src/data/maps/index.js';

const ROOT = resolve(fileURLToPath(import.meta.url), '../../../src/data/maps');
const lf = (t) => t.replace(/\r\n/g, '\n');
const importText = (t) => import(`data:text/javascript,${encodeURIComponent(t)}`);
const readObjects = async (text) => {
  const m = await importText(text);
  return Object.fromEntries(OBJECT_KEYS.map((k) => [k, cloneObjs(m[k] || [])]));
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let files = {};   // 檔名 → 載入時的原始文字
let before = null; // 載入時的內容，用來比對差異

/** 目前內容的獨立複本 */
export const snapshot = () => ({
  L: S.L.map((r) => r.slice()), Hm: S.Hm.map((r) => r.slice()), O: cloneObjs(S.O), surfaces: cloneObjs(S.surfaces), analysis: S.analysis,
});
export const original = () => before;
export const mapIds = () => MAPS.map((m) => m.id);

export async function loadMap(id) {
  const info = MAPS.find((m) => m.id === id);
  if (!info) throw new Error(`沒有這張地圖：${id}（可用：${mapIds().join('、')}）`);
  files = {};
  for (const f of ['layout.txt', 'height.txt', 'objects.js', 'surfaces.js']) {
    const p = resolve(ROOT, id, f);
    files[f] = existsSync(p) ? readFileSync(p, 'utf8') : null;
  }
  S.id = id; S.info = info;
  S.L = lf(files['layout.txt']).split('\n').filter(Boolean).map((r) => r.split(''));
  S.H = S.L.length; S.W = S.L[0].length;
  S.Hm = heightRows(files['height.txt'], S.W);
  if (S.Hm.length !== S.H || S.L.some((r, y) => r.length !== S.W || S.Hm[y].length !== S.W)) throw new Error(`${id} 的配置圖與高度圖大小不一致`);
  S.O = await readObjects(files['objects.js'] || '');
  const m = files['surfaces.js'] ? await importText(files['surfaces.js']) : {};
  S.surfaces = cloneObjs({ platforms: m.PLATFORMS || [], floorLinks: m.FLOOR_LINKS || [] });
  S.analysis = analyze();
  before = snapshot();
}

const blockOf = (key) => new RegExp(`export const ${key} = \\[[\\s\\S]*?\\];`);

/** 寫回有變動的檔案，回傳檔名清單 */
export async function saveMap() {
  const out = {};
  if (!same(before.L, S.L)) out['layout.txt'] = textOf(S.L);
  if (!same(before.Hm, S.Hm)) out['height.txt'] = heightText(S.Hm);
  if (!same(before.O, S.O)) {
    let text = lf(files['objects.js'] || '');
    const full = serializeObjects(S.O, '//', S.info.name);
    for (const k of OBJECT_KEYS) {
      if (same(before.O[k], S.O[k])) continue;
      const block = full.match(blockOf(k))[0];
      text = blockOf(k).test(text) ? text.replace(blockOf(k), () => block) : `${text.trimEnd()}\n\n${block}\n`;
    }
    if (!same(await readObjects(text), S.O)) throw new Error('objects.js 轉回文字後內容不符，沒有寫入任何檔案');
    out['objects.js'] = text;
  }
  if (!same(before.surfaces, S.surfaces)) out['surfaces.js'] = serializeSurfaces(S.surfaces);
  for (const f of Object.keys(out)) {
    const p = resolve(ROOT, S.id, f);
    if ((existsSync(p) ? readFileSync(p, 'utf8') : null) !== files[f]) throw new Error(`${f} 在執行期間被其他程式修改，沒有寫入任何檔案`);
  }
  for (const [f, text] of Object.entries(out)) {
    const crlf = (files[f] ?? files['layout.txt']).includes('\r\n');
    writeFileSync(resolve(ROOT, S.id, f), crlf ? text.replace(/\n/g, '\r\n') : text);
  }
  return Object.keys(out);
}

/** 範圍：[x, y, 寬, 深]、'x,y,寬,深'、'x,y'，或地名、細部名稱、'地名/細部'。回傳 [x, y, 寬, 深] */
export function resolveArea(a, pad = 30) {
  if (Array.isArray(a) || /^-?\d+(,-?\d+)+$/.test(a)) {
    const v = (Array.isArray(a) ? a : a.split(',')).map(Number);
    if (v.length === 2) v.push(1, 1);
    const [x, y, w, h] = v;
    if (v.length !== 4 || !v.every(Number.isInteger) || w < 1 || h < 1) throw new Error(`範圍要寫成 x,y,寬,深：${a}`);
    if (x < 0 || y < 0 || x + w > S.W || y + h > S.H) throw new Error(`範圍 ${v} 超出地圖（${S.W}×${S.H}）`);
    return v;
  }
  const parts = S.O.DISTRICTS.flatMap((d) => (d.parts || []).map((p) => ({ key: `${d.name}/${p.name}`, name: p.name, rect: p.rect })));
  const hit = parts.filter((p) => p.key === a || p.name === a);
  if (hit.length > 1) throw new Error(`「${a}」有好幾個：${hit.map((p) => p.key).join('、')}`);
  if (hit.length) return hit[0].rect.slice();
  const d = S.O.DISTRICTS.find((o) => o.name === a);
  if (!d) throw new Error(`找不到地名「${a}」（用 info 查看清單）`);
  if (!pad) throw new Error(`「${a}」只有中心點，沒有範圍；修改時請給座標或細部名稱`);
  const x = Math.max(0, d.x - pad), y = Math.max(0, d.y - pad);
  return [x, y, Math.min(S.W, d.x + pad + 1) - x, Math.min(S.H, d.y + pad + 1) - y];
}
