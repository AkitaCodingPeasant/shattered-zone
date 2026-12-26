/**
 * 武器調整工具（/weapons.html）的開發伺服器 API：只在 npm run dev 時存在。
 *   POST /__weapons/save     { changes: [{ id, path, from, to }] } 把數值寫回資料檔
 *        path：'value'、'rarity'、'w.<欄位>'（weapon 欄位）、'c.<第幾段>.<欄位>'（近戰招式，meleeStats.js）
 *        from 是頁面載入時的數值，和檔案不符（別人改過）就整批拒絕
 *   GET  /__weapons/drafts、POST /__weapons/drafts   草稿武器（src/preview/weaponDrafts.json）
 * 只替換數字，註解與排版不動。
 */
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { resolve } from 'path';
import { devApi } from './devApi.js';

const NAME_RE = /^\w+$/;

/** 在 text 的 [start, end) 裡把 key 的數字從 from 換成 to；沒有這個欄位（用預設值）就插在 anchor 比對到的文字後面 */
function setNumber(text, start, end, key, from, to, anchor, label) {
  const part = text.slice(start, end);
  const m = new RegExp(`\\b${key}: (-?[\\d.]+)`).exec(part);
  if (m) {
    if (Number(m[1]) !== from) throw new Error(`${label} 的 ${key} 在檔案裡是 ${m[1]}，頁面上是 ${from}。請重新整理頁面再改`);
    const at = start + m.index + key.length + 2;
    return text.slice(0, at) + to + text.slice(at + m[1].length);
  }
  const a = anchor.exec(part);
  if (!a) throw new Error(`${label} 找不到 ${key} 的位置`);
  const at = start + a.index + a[0].length;
  return `${text.slice(0, at)} ${key}: ${to},${text.slice(at)}`;
}

/** 檔案裡「  id: 開頭 … 結尾」的範圍；沒有回傳 null */
function blockOf(text, id, open, close) {
  const m = new RegExp(`^  ${id}: \\${open}\\r?$`, 'm').exec(text);
  if (!m) return null;
  const end = new RegExp(`^  \\${close},`, 'm').exec(text.slice(m.index));
  return end && [m.index, m.index + end.index];
}

/** 套用一筆修改，texts 是 { items, variants, melee } 的檔案內容 */
export function applyChange(texts, { id, path, from, to }) {
  const [group, a, b] = path.split('.');
  const key = b ?? a ?? group;
  if (!NAME_RE.test(id) || !NAME_RE.test(key)) throw new Error('欄位名稱不對');
  if (!Number.isFinite(to)) throw new Error(`${id} 的 ${path} 不是數字`);
  if (group === 'c') {
    const r = blockOf(texts.melee, id, '[', ']');
    if (!r) throw new Error(`meleeStats.js 裡找不到 ${id}`);
    const lines = [...texts.melee.slice(...r).matchAll(/^    \{.*\},/gm)];
    const line = lines[+a];
    if (!line) throw new Error(`${id} 沒有第 ${+a + 1} 段`);
    const start = r[0] + line.index;
    texts.melee = setNumber(texts.melee, start, start + line[0].length, key, from, to, /name: '[^']*',/, id);
    return;
  }
  const file = ['items', 'variants'].find((f) => blockOf(texts[f], id, '{', '}'));
  if (!file) throw new Error(`資料檔裡找不到武器 ${id}`);
  let [start, end] = blockOf(texts[file], id, '{', '}');
  const weapon = start + texts[file].slice(start, end).indexOf('weapon: {');
  if (weapon < start) throw new Error(`${id} 不是武器`);
  if (group === 'w') start = weapon; else end = weapon;
  texts[file] = setNumber(texts[file], start, end, key, from, to, group === 'w' ? /kind: '\w+',/ : /cat: 'weapon',/, id);
}

export function weaponTunerServer(projectRoot) {
  const files = {
    items: resolve(projectRoot, 'src/data/items.js'),
    variants: resolve(projectRoot, 'src/data/weaponVariants.js'),
    melee: resolve(projectRoot, 'src/data/meleeStats.js'),
  };
  const draftsFile = resolve(projectRoot, 'src/preview/weaponDrafts.json');

  return devApi('weapon-tuner-server', {
    'POST /__weapons/save': async ({ changes }) => {
      if (!Array.isArray(changes) || !changes.length) throw new Error('沒有要存的修改');
      const old = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, readFileSync(f, 'utf8')]));
      const texts = { ...old };
      for (const c of changes) applyChange(texts, c);
      for (const k of Object.keys(files)) if (texts[k] !== old[k]) writeFileSync(files[k], texts[k]);
      return { count: changes.length };
    },
    'GET /__weapons/drafts': async () => ({ drafts: existsSync(draftsFile) ? JSON.parse(readFileSync(draftsFile, 'utf8')) : [] }),
    'POST /__weapons/drafts': async ({ drafts }) => {
      if (!Array.isArray(drafts)) throw new Error('草稿資料格式不對');
      // 一把一行，好比對差異
      writeFileSync(draftsFile, `[\n${drafts.map((d) => `  ${JSON.stringify(d)}`).join(',\n')}\n]\n`);
      return {};
    },
  });
}
