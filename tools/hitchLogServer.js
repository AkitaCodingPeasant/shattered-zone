/**
 * 卡頓記錄（src/ui/hitchLog.js）的開發伺服器 API：只在 npm run dev 時存在。
 *   POST /__hitch   一筆記錄，加到專案根目錄的 .hitches.jsonl（每行一筆 JSON，不進 Git），只留最近 KEEP 筆
 */
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { devApi } from './devApi.js';

const KEEP = 300;

export function hitchLogServer(root) {
  const file = resolve(root, '.hitches.jsonl');
  return devApi('hitch-log', {
    'POST /__hitch': (entry) => {
      const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean) : [];
      writeFileSync(file, `${[...lines, JSON.stringify(entry)].slice(-KEEP).join('\n')}\n`);
    },
  });
}
