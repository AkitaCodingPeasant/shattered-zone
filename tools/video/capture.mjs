/** 逐格錄影：遊戲時間由 browser/vclock.js 控制，畫面再慢也是完整 60fps，同一組參數每次結果相同。 */
import { spawn } from 'child_process';
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createServer } from 'vite';
import { launch } from './chrome.mjs';
import { PORT, ROOT, TEMP, WORK } from './paths.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 自己的開發伺服器：不載入存檔 API，也不自動重新整理 */
export async function serve() {
  const s = await createServer({ root: ROOT, configFile: false, cacheDir: join(TEMP, 'vite'), logLevel: 'error', server: { port: PORT, strictPort: true, hmr: false, watch: null } });
  await s.listen();
  return s;
}

/**
 * 錄一個鏡頭。name 是「鏡頭@參數」，opt 見 video.mjs 的說明。
 * 一般輸出 shots/<out>.mp4＋.f32（遊戲音效）＋.json（鏡頭記下的事件）；sheet 模式只輸出縮圖總覽 .jpg。
 */
export async function capture(name, opt) {
  const o = { w: 1080, h: 1920, dsf: 1, from: 0, ...opt };
  const out = join(WORK, 'shots', o.out ?? name.replace(/[^\w]+/g, '_'));
  const chrome = await launch(o.w, o.h, o.dsf);
  let timer;
  const work = async () => {
    await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: readFileSync(join(import.meta.dirname, 'browser/vclock.js'), 'utf8') });
    await chrome.send('Page.navigate', { url: `http://localhost:${PORT}/` });
    for (let i = 0; !(await chrome.ev('!!window.__vc && !!window.__mods').catch(() => false)); i++) {
      if (i > 200) throw new Error('遊戲沒有載入');
      await sleep(200);
    }
    const info = await chrome.ev(`(async () => { window.__dir = await import('/tools/video/browser/director.js'); return await __dir.load(${JSON.stringify(name)}, ${JSON.stringify(o)}); })()`);
    const every = o.sheet ? Math.max(1, Math.round((o.every ?? 0.5) * 60)) : 1;
    const first = Math.round(o.from * 60), last = Math.round((o.sec ?? info.sec) * 60);
    const cols = o.cols ?? 8, count = Math.ceil((last - first) / every);
    const file = out + (o.sheet ? '_sheet.jpg' : '.mp4');
    const filter = o.sheet
      ? ['-vf', `scale=-2:480,tile=${cols}x${Math.ceil(count / cols)}`, '-frames:v', '1']
      : ['-vf', 'scale=1080:-2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-pix_fmt', 'yuv420p'];
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', '60', '-c:v', 'mjpeg', '-i', '-', ...filter, file], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((ok, no) => { ff.on('error', no); ff.on('close', (c) => (c ? no(new Error('ffmpeg 失敗')) : ok())); });
    done.catch(() => {});
    ff.stdin.on('error', () => {});
    for (let f = 0; f < last; f++) {
      const draw = f >= first && (f - first) % every === 0;
      const clip = await chrome.ev(`__dir.step(${draw})`);
      if (!draw) continue;
      const r = await chrome.send('Page.captureScreenshot', { format: 'jpeg', quality: 96, optimizeForSpeed: true, ...(clip?.width ? { clip } : {}) });
      if (!ff.stdin.write(Buffer.from(r.data, 'base64'))) await Promise.race([new Promise((ok) => ff.stdin.once('drain', ok)), done]);
    }
    ff.stdin.end();
    await done;
    const notes = await chrome.ev('__dir.report()');
    if (!o.sheet) {
      const a = await chrome.ev(`__vc.wav(${last / 60})`);
      if (a) writeFileSync(out + '.f32', Buffer.from(a, 'base64').subarray(first * 800 * 8));
      writeFileSync(out + '.json', JSON.stringify({ from: o.from, notes }));
    }
    return { file, sec: (last - first) / 60, notes };
  };
  try {
    const limit = o.max ?? 300;
    return await Promise.race([work(), new Promise((_, no) => { timer = setTimeout(() => no(new Error(`超過 ${limit} 秒`)), limit * 1000); })]);
  } catch (e) {
    if (chrome.logs.length) e.message += '\n' + [...new Set(chrome.logs)].slice(0, 5).join('\n');
    throw e;
  } finally {
    clearTimeout(timer);
    await chrome.close();
  }
}
