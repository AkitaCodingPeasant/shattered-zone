/** 宣傳影片工具：錄鏡頭、畫字卡、剪接。用法見 docs/video.md 或 node tools/video.mjs help。 */
import { spawnSync } from 'child_process';
import { existsSync, readFileSync } from 'fs';
import { basename, join, resolve } from 'path';
import { parseArgs } from 'util';
import { capture, serve } from './video/capture.mjs';
import { captions } from './video/captions.mjs';
import { ROOT, WORK } from './video/paths.mjs';

const HELP = `node tools/video.mjs <指令> …
  shoot  <鏡頭@參數> …      錄成 .video/shots/<名稱>.mp4＋遊戲音效
  sheet  <鏡頭@參數> …      只出縮圖總覽，用來找時間點與檢查構圖
      --out 名稱（只錄一個時）　--sec 錄到第幾秒　--from 從第幾秒開始存　--lift 介面往上移幾 px
      --w --h --dsf 視窗大小與倍率　--ui 介面畫面（輸出 1080×1600）　--every 縮圖間隔秒數　--cols 每列幾張
      --set 名稱=值 鏡頭自己的選項，可重複　--jobs 同時錄幾個（預設 2，最多 3）　--max 單一鏡頭最久秒數（預設 300）
  footage  <專案> [名稱…]   照專案檔的 shots 補拍缺少的鏡頭；指定名稱時重拍
  captions <專案>           只重畫字卡
  cut      <專案> [--out 成品.mp4] [--draft]
                            畫字卡、剪接、混音，再壓一份 50MB 以下的 _compressed.mp4；--draft 快速預覽
專案是 tools/video/projects/ 裡的名稱，或任一 .json 路徑。鏡頭清單見 docs/video.md。`;

const { values: v, positionals: [cmd, ...args] } = parseArgs({
  allowPositionals: true,
  options: {
    ...Object.fromEntries(['out', 'sec', 'from', 'lift', 'w', 'h', 'dsf', 'every', 'cols', 'jobs', 'max'].map((k) => [k, { type: 'string' }])),
    ui: { type: 'boolean' }, draft: { type: 'boolean' }, set: { type: 'string', multiple: true, default: [] },
  },
});
const num = (x) => (x !== '' && !isNaN(x) ? +x : x);
const loadProject = (p) => {
  const file = existsSync(p) ? resolve(p) : join(ROOT, 'tools/video/projects', p + '.json');
  return { file, id: basename(file, '.json'), data: JSON.parse(readFileSync(file, 'utf8')) };
};

/** 同時錄幾個鏡頭，每個用自己的除錯埠。list：[[鏡頭, 選項]] */
async function run(list) {
  const queue = [...list], jobs = Math.max(1, Math.min(3, +(v.jobs ?? 2)));
  const server = await serve();
  let failed = 0;
  try {
    await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
      for (let job; (job = queue.shift()); ) {
        const t = Date.now();
        try {
          const r = await capture(job[0], job[1]);
          console.log(`完成 ${job[0]} → ${r.file}（${r.sec.toFixed(2)} 秒，花 ${Math.round((Date.now() - t) / 1000)} 秒）`);
          if (r.notes.length) console.log('  ' + r.notes.slice(0, 20).join('｜'));
        } catch (e) { failed++; console.log(`失敗 ${job[0]}：${e.message}`); }
      }
    }));
  } finally { await server.close(); }
  if (failed) process.exitCode = 1;
}

try {
  if (cmd === 'shoot' || cmd === 'sheet') {
    if (!args.length) throw new Error('要指定鏡頭');
    if (v.out && args.length > 1) throw new Error('--out 只能搭配一個鏡頭');
    const { set, draft, jobs, ui, ...rest } = v;
    const opt = { ...Object.fromEntries(Object.entries(rest).map(([k, x]) => [k, num(x)])), ...Object.fromEntries(set.map((s) => { const i = s.indexOf('='); return [s.slice(0, i), num(s.slice(i + 1))]; })), ...(ui ? { ui: 1 } : {}), sheet: cmd === 'sheet' };
    await run(args.map((a) => [a, opt]));
  } else if (cmd === 'footage') {
    const { data } = loadProject(args[0]), names = args.slice(1), all = data.shots ?? {};
    for (const n of names) if (!all[n]) throw new Error(`專案檔的 shots 沒有「${n}」`);
    const need = names.length ? names : Object.keys(all).filter((n) => !existsSync(join(WORK, 'shots', n + '.mp4')));
    if (!need.length) console.log('鏡頭都在，沒有要補拍的');
    else await run(need.map((n) => { const { shot, ...opt } = all[n]; return [shot, { ...opt, out: n }]; }));
  } else if (cmd === 'captions' || cmd === 'cut') {
    const { file, id, data } = loadProject(args[0]);
    const r = await captions(data, id);
    console.log(`字卡 ${r.n} 張 → ${r.dir}`);
    if (cmd === 'cut') {
      const out = resolve(v.out ?? join(WORK, 'out', id + (v.draft ? '_draft' : '') + '.mp4'));
      const p = spawnSync('python', [join(ROOT, 'tools/video/edit.py'), file, out, ...(v.draft ? ['--draft'] : [])], { stdio: 'inherit', env: { ...process.env, PYTHONUTF8: '1', VIDEO_WORK: WORK } });
      if (p.error) throw p.error;
      process.exitCode = p.status;
    }
  } else console.log(HELP);
} catch (e) { console.error(e.message); process.exitCode = 1; }
