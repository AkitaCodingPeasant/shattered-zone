/** 啟動無頭、靜音、獨立設定的 Chrome，用遠端除錯協定操作。只關閉自己啟動的那一個。 */
import { spawn } from 'child_process';
import { existsSync } from 'fs';
import { createServer } from 'net';
import { join } from 'path';
import { TEMP } from './paths.mjs';

const CHROME = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 從 9444 起找一個沒人用的埠：其他工作階段可能也開著測試瀏覽器 */
const taken = new Set();
const free = (port) => new Promise((ok) => { const s = createServer().once('error', () => ok(false)).listen(port, '127.0.0.1', () => s.close(() => ok(true))); });
async function pickPort() {
  for (let p = 9444; p < 9464; p++) {
    if (taken.has(p)) continue;
    taken.add(p);
    if (await free(p)) return p;
    taken.delete(p);
  }
  throw new Error('9444～9463 都被占用');
}

export async function launch(w, h, dsf = 1) {
  if (!CHROME) throw new Error('找不到 Chrome，請用環境變數 CHROME 指定執行檔');
  const port = await pickPort();
  const args = ['--headless=new', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${join(TEMP, 'chrome' + port)}`, '--no-first-run', '--ignore-gpu-blocklist', '--hide-scrollbars', '--force-device-scale-factor=1', `--window-size=${w},${h}`];
  if (process.platform === 'win32') args.push('--use-angle=d3d11');
  const proc = spawn(CHROME, [...args, 'about:blank'], { stdio: 'ignore' });
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(250);
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null);
  }
  if (!page) { proc.kill(); throw new Error('Chrome 沒有啟動'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  const wait = new Map(), logs = [];
  let n = 0;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const [ok, no] = wait.get(m.id);
      wait.delete(m.id);
      m.error ? no(new Error(m.error.message)) : ok(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      logs.push('例外 ' + (d.exception?.description ?? d.text));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      logs.push('error ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
    }
  };
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++n, [ok, no]); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dsf, mobile: false });
  const close = async () => {
    const gone = new Promise((r) => proc.once('exit', r));
    send('Browser.close').catch(() => {});
    await Promise.race([gone, sleep(3000).then(() => proc.kill())]);
    taken.delete(port);
  };
  return { send, ev, logs, close };
}
