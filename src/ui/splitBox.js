/**
 * 拆分堆疊時選數量的小視窗，開在滑鼠旁邊，戰局背包與倉庫共用。
 * 拖曳橫條、滾輪或 −／＋ 調整，Enter 或「拆分」確定，Esc、右鍵或點外面取消。
 * 戰局中用的是遊戲自己畫的游標，不支援輸入框（core/uiCursor.js），所以橫條自己畫。
 */
let box = null; // 開著的視窗 { el, close }

export const splitOpen = () => !!box;
export function closeSplit() { box?.close(); }

/** max：最多拆幾個；onOk(n) 確定時呼叫；note(n)：數量下面的一行字（例如賣價），可不給 */
export function openSplit({ x, y, name, max, start, onOk, note }) {
  closeSplit();
  let n = start, sliding = false;
  const el = document.createElement('div');
  el.id = 'split-box';
  el.innerHTML = `<div class="sp-name"></div>
    <div class="sp-row"><button data-step="-1" aria-label="少一個">−</button><b></b><button data-step="1" aria-label="多一個">＋</button></div>
    <div class="sp-bar"><i></i></div>${note ? '<div class="sp-note"></div>' : ''}
    <div class="sp-row"><button data-cancel="1">取消</button><button data-ok="1" class="primary">拆分</button></div>`;
  el.querySelector('.sp-name').textContent = name;
  document.body.appendChild(el);
  el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, x - el.offsetWidth / 2))}px`;
  el.style.top = `${Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, y + 14))}px`;
  const bar = el.querySelector('.sp-bar');

  const set = (v) => {
    n = Math.max(1, Math.min(max, Math.round(v)));
    el.querySelector('b').textContent = `${n} / ${max + 1}`;
    if (note) el.querySelector('.sp-note').textContent = note(n);
    bar.firstChild.style.width = `${max > 1 ? (n - 1) / (max - 1) * 100 : 100}%`;
  };
  const slide = (e) => {
    const r = bar.getBoundingClientRect();
    set(1 + (e.clientX - r.left) / r.width * (max - 1));
  };
  const ok = () => { close(); onOk(n); };
  const swallow = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  // 攔在最前面：Enter、Esc 不讓遊戲與倉庫收到
  const onKey = (e) => {
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { swallow(e); ok(); }
    else if (e.code === 'Escape') { swallow(e); close(); }
  };
  const onDown = (e) => {
    if (e.button === 2) { swallow(e); return; } // 等 contextmenu 再關，免得那一下被當成右鍵點物品
    if (!el.contains(e.target)) { swallow(e); close(); return; }
    e.preventDefault();
    if (bar.contains(e.target)) { sliding = true; slide(e); }
  };
  const onMove = (e) => { if (sliding) slide(e); };
  const onUp = () => { sliding = false; };
  const onMenu = (e) => { swallow(e); close(); };
  const onWheel = (e) => { swallow(e); set(n - Math.sign(e.deltaY ?? e.detail)); };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b?.dataset.step) set(n + +b.dataset.step);
    else if (b?.dataset.ok) ok();
    else if (b?.dataset.cancel) close();
  });
  const on = [['keydown', onKey], ['mousedown', onDown], ['mousemove', onMove], ['mouseup', onUp], ['contextmenu', onMenu], ['uiwheel', onWheel]];
  for (const [type, fn] of on) addEventListener(type, fn, true);
  addEventListener('wheel', onWheel, { capture: true, passive: false });
  function close() {
    for (const [type, fn] of on) removeEventListener(type, fn, true);
    removeEventListener('wheel', onWheel, { capture: true });
    el.remove();
    box = null;
  }
  box = { el, close };
  set(start);
}
