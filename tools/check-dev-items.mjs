/**
 * 建置前檢查：開發者物品（devOnly）不會流進正式遊戲。npm run build 會先執行，沒通過就停止建置。
 *   1. 物品總表、清單與掉落表列不出開發者物品
 *   2. 只有 ALLOWED 的檔案可以直接寫出它們的 id 或 DEV_ 開頭的清單
 * 新功能真的要用時才把檔案加進 ALLOWED，並確認玩家碰不到。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as items from '../src/data/items.js';
import { KEYS } from '../src/data/keys.js';
import { RUNES } from '../src/data/runes.js';

const ALLOWED = [
  // 定義與數值
  'data/items.js', 'data/keys.js', 'data/runes.js', 'data/mods.js', 'data/meleeAttacks.js', 'data/meleeStats.js', 'data/meleeSounds.js',
  // 模型、握法與預先編譯
  'game/chibi.js', 'game/itemModel.js', 'game/miscItemModels.js', 'game/runMotion.js', 'game/sunSwordArt.js',
  'game/achievements.js',       // 帶著聖劍不算成就
  'core/devGift.js',            // 取特定名字送聖劍
  'main.js', 'ui/screens.js',   // 開發模式的試玩與「補齊軍械庫」
  'data/maps/lock-test/objects.js', 'editor/objectsEdit.js', 'preview/characters.js', 'preview/weapons.js',
];

/** 這些檔案只能用到列出的那幾個 */
const LIMITED = { 'game/raid.js': ['DEV_WEAPON_IDS'] }; // 預先編譯武器模型

const { ITEMS, DEV_ITEM_IDS } = items;
const errors = [];
if (!DEV_ITEM_IDS.length) errors.push('DEV_ITEM_IDS 是空的，檢查不到東西');

for (const [name, table] of Object.entries({ ITEMS, KEYS, RUNES })) {
  for (const [id, d] of Object.entries(table)) if (d.devOnly || d.bossSummon) errors.push(`${name} 列得出 ${id}`);
}
/** value 裡有沒有寫到開發者物品（鍵或字串） */
const mentions = (value) => {
  const text = JSON.stringify(value) ?? '';
  return DEV_ITEM_IDS.filter((id) => text.includes(`"${id}"`));
};
for (const [name, value] of Object.entries(items)) {
  if (name === 'ITEMS' || name.startsWith('DEV_')) continue;
  for (const id of mentions(value)) errors.push(`items.js 的 ${name} 有 ${id}`);
}

const src = fileURLToPath(new URL('../src/', import.meta.url));
const pattern = new RegExp(`\\b(?:${DEV_ITEM_IDS.join('|')}|DEV_[A-Z]+_IDS)\\b`, 'g');
for (const path of readdirSync(src, { recursive: true })) {
  const file = path.replaceAll('\\', '/');
  if (!file.endsWith('.js') || ALLOWED.includes(file)) continue;
  for (const id of new Set(readFileSync(src + file, 'utf8').match(pattern))) if (!LIMITED[file]?.includes(id)) errors.push(`src/${file} 寫到 ${id}`);
}

if (errors.length) {
  console.error(`開發者物品可能流進正式遊戲：\n${[...new Set(errors)].map((e) => `  - ${e}`).join('\n')}\n說明見 tools/check-dev-items.mjs`);
  process.exit(1);
}
console.log(`開發者物品檢查通過（${DEV_ITEM_IDS.length} 件）`);
