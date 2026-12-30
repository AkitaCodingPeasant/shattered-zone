import { mkdirSync } from 'fs';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

export const ROOT = resolve(import.meta.dirname, '../..');
/** 素材與成品：shots/ 鏡頭、captions/<專案>/ 字卡、music/ 配樂、out/ 成品。Git 忽略。 */
export const WORK = resolve(process.env.VIDEO_WORK ?? join(ROOT, '.video'));
/** 瀏覽器設定與 Vite 快取，隨時可刪 */
export const TEMP = join(tmpdir(), 'frontier-video');
export const PORT = 5199;
for (const d of ['shots', 'captions', 'music', 'out']) mkdirSync(join(WORK, d), { recursive: true });
mkdirSync(TEMP, { recursive: true });
