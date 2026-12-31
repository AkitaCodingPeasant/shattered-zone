import { playMusic, musicLeft } from '../core/audio.js';

const SHOW = 5200;  // 停留幾毫秒（含滑入滑出，和 style.css 的 quest-toast 一致）
const GAP = 250;    // 兩則之間隔幾毫秒

const queue = [];
let el = null, busy = false;

/** 任務完成的通知：從右下角滑入並播短配樂，一次一則；silent 不放配樂（成就）。演出或撤離的配樂播放中先排著，等播完再出現 */
export function questToast({ head, title, sub = '', silent = false }) {
  queue.push({ head, title, sub, silent });
  if (!busy) next();
}

function next() {
  busy = queue.length > 0;
  if (!busy) return;
  if (document.body.classList.contains('cinema') || musicLeft() > 0) { setTimeout(next, 300); return; }
  const { head, title, sub, silent } = queue.shift();
  if (!el) {
    el = document.createElement('div');
    el.id = 'quest-toast';
    el.append(...['small', 'b', 'span'].map((tag) => document.createElement(tag)));
    document.body.append(el);
  }
  [head, title, sub].forEach((text, i) => { el.children[i].textContent = text; });
  el.classList.remove('show');
  void el.offsetWidth; // 重新播放動畫
  el.classList.add('show');
  if (!silent) playMusic('quest');
  setTimeout(() => { el.classList.remove('show'); setTimeout(next, GAP); }, SHOW);
}
