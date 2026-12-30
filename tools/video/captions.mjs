/** 字卡：把專案檔的 captions 畫成 1080×1920 透明 PNG。重要文字都在上下 250px 以外（IG 限動介面會蓋住）。 */
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { launch } from './chrome.mjs';
import { WORK } from './paths.mjs';

const SANS = "font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;";
const abs = (style, html = '') => `<div style="position:absolute;${style}">${html}</div>`;
const div = (style, html) => `<div style="${style}">${html}</div>`;
const shadeTop = (h = 560) => abs(`left:0;right:0;top:0;height:${h}px;background:linear-gradient(rgba(0,0,0,.7),transparent)`);
const shadeBottom = abs('left:0;right:0;bottom:0;height:820px;background:linear-gradient(transparent,rgba(0,0,0,.72))');
const GOLD = '#e8c470', RED = '#ff6a55';

/** 標題的上下兩半：沿斜線切開並錯開，不完全合攏；edit.py 讓兩半從左右滑入 */
const half = (c, part) => {
  const mid = c.y ?? 762, L = mid + 25.5, R = mid - 40.5;
  const cut = part ? `-200px ${L + 12}px,1280px ${R - 12}px,1280px 2100px,-200px 2100px` : `-200px -100px,1280px -100px,1280px ${R - 12}px,-200px ${L + 12}px`;
  const text = abs(`top:${mid - 120}px;left:0;width:1080px;height:260px;line-height:260px;text-align:center;font-size:${c.size ?? 201}px;font-weight:900;letter-spacing:12px;text-indent:12px;white-space:nowrap;text-shadow:0 3px 9px rgba(0,0,0,.6)`, c.text);
  return abs(`inset:0;transform:translate(${part ? -7 : 7}px,${part ? 2.2 : -2.2}px)`, abs(`inset:0;clip-path:polygon(${cut})`, text));
};
/** 分割畫面的名牌：cells 為 [稱號, 名字]，版面與 edit.py 的 cells() 相同 */
const split = ({ cells }) => {
  const n = cells.length, rows = Math.ceil(n / 2);
  const line = '#c79a4a';
  let h = '';
  for (let r = 1; r < rows; r++) h += abs(`left:0;width:1080px;top:${(1920 / rows) * r - 2}px;height:4px;background:${line}`);
  const full = Math.floor(n / 2) * (1920 / rows);
  if (full) h += abs(`left:538px;width:4px;top:0;height:${full}px;background:${line}`);
  cells.forEach(([role, name], i) => {
    const r = i >> 1, wide = n % 2 === 1 && i === n - 1, x = (i % 2) * 540, H = 1920 / rows, w = wide ? 1080 : 540;
    const top = r === rows - 1 && rows > 1; // 最下排的名牌放上緣，避開底部介面
    h += abs(`left:${x}px;width:${w}px;top:${top ? r * H + 2 : (r + 1) * H - 260}px;height:258px;background:linear-gradient(${top ? 'rgba(0,0,0,.8),transparent' : 'transparent,rgba(0,0,0,.8)'})`);
    h += abs(`left:${x + 30}px;top:${top ? r * H + 25 : (r + 1) * H - 175}px`, div(`font-size:${wide ? 38 : 30}px;font-weight:700;color:${RED};letter-spacing:3px`, role) + div(`font-size:${wide ? 96 : 68}px;font-weight:900;letter-spacing:2px;line-height:1.2`, name));
  });
  return h;
};
const TYPES = {
  /** 對白：name 說話的人 */
  subtitle: (c) => shadeBottom + abs('bottom:300px;width:100%;text-align:center', div(`font-size:34px;color:${GOLD};font-weight:700;letter-spacing:4px;margin-bottom:10px`, c.name ?? '') + div('font-size:58px;font-weight:700', c.text)),
  /** 地點 */
  place: (c) => shadeBottom + abs('left:72px;bottom:330px', div('font-size:128px;font-weight:900;letter-spacing:6px', c.text) + div('font-size:40px;font-weight:600;color:#d8cfb8;margin-top:8px;letter-spacing:2px', c.note ?? '')),
  /** 人名：role 稱號 */
  name: (c) => shadeBottom + abs('left:72px;bottom:330px', div(`font-size:46px;font-weight:700;color:${RED};letter-spacing:6px`, c.role ?? '') + div('font-size:132px;font-weight:900;letter-spacing:6px', c.text)),
  /** 上方置中標題 */
  top: (c) => shadeTop() + abs('top:265px;width:100%;text-align:center', div('font-size:76px;font-weight:900;letter-spacing:4px', c.text) + div(`font-size:42px;font-weight:600;color:${GOLD};margin-top:12px;letter-spacing:4px`, c.note ?? '')),
  /** 上方靠左標題，配實機畫面 */
  head: (c) => shadeTop() + abs('top:265px;left:64px', div('font-size:78px;font-weight:900;letter-spacing:2px', c.text) + div(`${SANS}font-size:40px;font-weight:700;margin-top:10px`, c.note ?? '')),
  /** 不透明橫幅，配 look 為 ui 的介面畫面 */
  band: (c) => abs('left:0;right:0;top:0;height:450px;background:linear-gradient(#17130c,#0b0d0b);border-bottom:3px solid #8a6d35;box-sizing:border-box') + abs('top:262px;left:64px;right:64px', div('font-size:84px;font-weight:900;letter-spacing:4px;line-height:1.15', c.text) + div(`font-size:42px;font-weight:600;color:${GOLD};letter-spacing:2px;margin-top:8px`, c.note ?? '')),
  /** 大數字：count＋單位 text */
  count: (c) => shadeTop(640) + abs('top:262px;width:100%;text-align:center', `<span style="font-size:190px;font-weight:900;color:#ffce5c;line-height:200px;vertical-align:middle">${c.count}</span><span style="font-size:84px;font-weight:900;margin-left:22px;vertical-align:middle">${c.text}</span>` + div('font-size:42px;font-weight:700;letter-spacing:3px;margin-top:4px', c.note ?? '')),
  /** 遊戲標題（斜切錯位），兩張 */
  title: (c) => [abs('inset:0;background:radial-gradient(ellipse at 50% 42%,rgba(0,0,0,.5),rgba(0,0,0,.18) 70%)'), half(c, 0), half(c, 1)],
  /** 一行小字；badge 為金底標籤 */
  line: (c) => abs(`${SANS}top:${c.y ?? 930}px;width:100%;text-align:center;font-size:${c.size ?? 54}px;font-weight:700;letter-spacing:6px`, c.text),
  badge: (c) => abs(`top:${c.y ?? 1060}px;width:100%;text-align:center`, `<span style="${SANS}display:inline-block;padding:14px 44px 18px;background:${GOLD};color:#17130c;font-size:60px;font-weight:900;letter-spacing:6px;text-shadow:none;box-shadow:0 6px 30px rgba(0,0,0,.6)">${c.text}</span>`),
  /** 畫面正中央，文字的位置把底下畫面反相 */
  invert: (c) => abs('inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-shadow:none;color:#fff;font-weight:900;white-space:nowrap', div('font-size:156px;line-height:200px;letter-spacing:8px;text-indent:8px', c.text) + div('font-size:290px;line-height:330px', c.note ?? '')),
  split,
  /** 自己寫 HTML */
  html: (c) => c.html,
};
export const captionTypes = Object.keys(TYPES);

export async function captions(project, id) {
  const dir = join(WORK, 'captions', id);
  mkdirSync(dir, { recursive: true });
  const chrome = await launch(1080, 1920);
  try {
    await chrome.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
    let n = 0;
    for (const [i, c] of (project.captions ?? []).entries()) {
      if (!TYPES[c.type]) throw new Error(`第 ${i + 1} 張字卡的 type「${c.type}」不存在，可用：${captionTypes.join('、')}`);
      for (const [k, html] of [TYPES[c.type](c)].flat().entries()) {
        const page = `<style>*{margin:0}body{width:1080px;height:1920px;position:relative;overflow:hidden;color:#f5ecd6;font-family:'Noto Serif TC','Noto Serif HK',serif;text-shadow:0 4px 22px rgba(0,0,0,.95),0 0 5px rgba(0,0,0,.85)}</style><body>${html}</body>`;
        await chrome.ev(`document.documentElement.innerHTML = ${JSON.stringify(page)}; document.fonts.ready.then(() => 1)`);
        const r = await chrome.send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(dir, `${i}_${k}.png`), Buffer.from(r.data, 'base64'));
        n++;
      }
    }
    return { dir, n };
  } finally {
    await chrome.close();
  }
}
