import { playFanfare } from '../core/audio.js';

const SHOW = 5200;  // 停留幾毫秒（含滑入滑出，和 style.css 的 quest-toast 一致）
const GAP = 250;    // 兩則之間隔幾毫秒

const queue = [];
let el = null, busy = false;

/** 任務完成的通知：從右下角滑入並吹號角，一次一則。演出播放中先排著，等播完再出現 */
export function questToast({ head, title, sub = '' }) {
  queue.push({ head, title, sub });
  if (!busy) next();
}

function next() {
  busy = queue.length > 0;
  if (!busy) return;
  if (document.body.classList.contains('cinema')) { setTimeout(next, 300); return; }
  const { head, title, sub } = queue.shift();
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
  playFanfare();
  setTimeout(() => { el.classList.remove('show'); setTimeout(next, GAP); }, SHOW);
}
