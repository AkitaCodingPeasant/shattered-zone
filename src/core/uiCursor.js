/**
 * 遊戲自己畫的游標：滑鼠鎖定時操作背包、藏身處的倉庫用。
 *
 * 每次解除、重新鎖定滑鼠，瀏覽器都會跳「按 Esc 顯示游標」的提示，所以戰局中打開背包時不解鎖，
 * 改由這裡攔下真正的滑鼠事件，依移動量移動自己的游標，再對游標下的元素送出同樣的事件。
 * 介面程式照常監聽 pointer／mouse／click／dblclick／contextmenu 即可，不必分辨有沒有鎖定。
 *
 * 瀏覽器只對真正的游標做的事由這裡補上：
 *   滑過的樣式 → 按鈕與物品格加 .vhover（CSS 寫 :is(:hover, .vhover)）
 *   title 說明、滾輪捲動、拖曳垂直捲軸
 *   浮在最上層、要自己處理滾輪的視窗，聽 uiwheel（事件的 detail 是垂直捲動量），preventDefault() 就不再捲動底下
 * 不支援：下拉選單、文字輸入框、水平捲軸拖曳。戰局中的介面不要用。
 */
import { settings } from './settings.js';

const SWALLOW = ['pointermove', 'pointerdown', 'pointerup', 'click', 'auxclick', 'dblclick', 'contextmenu'];
const DBL_MS = 500, DBL_DIST = 5; // 連點兩下的時間與距離上限
const TIP_MS = 500;               // 停多久顯示 title 說明
const HOVERABLE = 'button, .cell, .skill-card, .q-row, .m-row';

export class UiCursor {
  constructor(delta) {
    this.delta = delta; // MouseDelta：濾過的移動量
    this.active = false;
    this.x = this.y = 0;
    this.target = null;    // 游標下的元素
    this.hot = null;       // 加了 .vhover 的元素
    this.downOn = null;    // 按下左鍵時的元素
    this.lastClick = null; // { t, x, y }
    this.scroll = null;    // 拖曳中的捲軸 { el, y, top }
    this.tipFor = null;
    this.tipAt = 0;

    this.el = document.createElement('div');
    this.el.id = 'ui-cursor';
    this.el.className = 'hidden';
    this.el.innerHTML = `
      <svg class="arrow" width="22" height="26" viewBox="0 0 22 26"><path d="M1.5 1.5V20l4.8-4.3 3.3 7.6 3.7-1.6-3.3-7.4h6.6z"/></svg>
      <svg class="move" width="26" height="26" viewBox="0 0 26 26"><path d="M13 1l4 5h-2.5v5.5H20V9l5 4-5 4v-2.5h-5.5V20H17l-4 5-4-5h2.5v-5.5H6V17l-5-4 5-4v2.5h5.5V6H9z"/></svg>`;
    this.tip = document.createElement('div');
    this.tip.id = 'ui-tip';
    this.tip.className = 'hidden';
    document.body.append(this.el, this.tip);

    // 攔在最前面；自己送出的事件 isTrusted 是 false，不會被攔
    const grab = (type, fn) => addEventListener(type, (e) => {
      if (!this.active || !e.isTrusted) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      fn?.(e);
    }, { capture: true, passive: false });
    for (const type of SWALLOW) grab(type);
    grab('mousemove', (e) => this.onMove(e));
    grab('mousedown', (e) => this.onDown(e));
    grab('mouseup', (e) => this.onUp(e));
    grab('wheel', (e) => this.onWheel(e));
  }

  show(x, y) {
    if (this.active) return;
    this.active = true;
    this.el.classList.remove('hidden');
    this.moveTo(x, y);
    this.update();
  }

  hide() {
    if (!this.active) return;
    this.active = false;
    this.hot?.classList.remove('vhover');
    this.target = this.hot = this.downOn = this.lastClick = this.scroll = this.tipFor = null;
    this.el.classList.add('hidden');
    this.tip.classList.add('hidden');
  }

  moveTo(x, y) {
    this.x = Math.max(0, Math.min(innerWidth - 1, x));
    this.y = Math.max(0, Math.min(innerHeight - 1, y));
    this.el.style.transform = `translate(${this.x}px, ${this.y}px)`;
  }

  /** 每幀呼叫：游標沒動但介面重畫、捲動時，也要更新滑過的元素 */
  update() {
    if (!this.active) return;
    const el = document.elementFromPoint(this.x, this.y) || document.documentElement;
    if (el !== this.target) {
      const old = this.target;
      this.target = el;
      if (old?.isConnected) this.send(old, 'mouseout', { relatedTarget: el });
      this.send(el, 'mouseover', { relatedTarget: old });
    }
    const hot = el.closest(HOVERABLE);
    if (hot !== this.hot) this.hot?.classList.remove('vhover');
    this.hot = hot;
    if (hot && !hot.classList.contains('vhover')) hot.classList.add('vhover');
    const cursor = getComputedStyle(el).cursor;
    this.el.dataset.kind = /^(grab|grabbing|move)$/.test(cursor) ? 'move' : cursor === 'pointer' ? 'pointer' : 'default';
    this.updateTip(el);
  }

  updateTip(el) {
    const owner = el.closest('[title]');
    if (owner !== this.tipFor) {
      this.tipFor = owner;
      this.tipAt = performance.now() + TIP_MS;
      this.tip.classList.add('hidden');
    }
    if (!owner?.title || performance.now() < this.tipAt || !this.tip.classList.contains('hidden')) return;
    this.tip.textContent = owner.title;
    this.tip.classList.remove('hidden');
    const w = this.tip.offsetWidth, h = this.tip.offsetHeight;
    this.tip.style.left = `${Math.max(4, Math.min(innerWidth - w - 4, this.x + 14))}px`;
    this.tip.style.top = `${this.y + 28 + h > innerHeight ? this.y - h - 8 : this.y + 28}px`;
  }

  send(el, type, init = {}) {
    const e = this.source;
    const Event = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    return el.dispatchEvent(new Event(type, {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: this.x, clientY: this.y, buttons: e?.buttons ?? 0,
      ctrlKey: !!e?.ctrlKey, shiftKey: !!e?.shiftKey, altKey: !!e?.altKey,
      ...(Event === PointerEvent && { pointerId: 1, pointerType: 'mouse', isPrimary: true }),
      ...init,
    }));
  }

  onMove(e) {
    this.source = e;
    const d = this.delta.take(e);
    this.moveTo(this.x + d.x * settings.sensitivity, this.y + d.y * settings.sensitivity);
    const s = this.scroll;
    if (s) { s.el.scrollTop = s.top + (this.y - s.y) * s.el.scrollHeight / s.el.clientHeight; return; }
    this.update();
    this.send(this.target, 'pointermove');
    this.send(this.target, 'mousemove');
  }

  onDown(e) {
    this.source = e;
    this.update();
    this.tip.classList.add('hidden');
    this.tipAt = Infinity; // 按過就不再顯示，移到別的東西上才重算
    if (e.button === 0 && this.grabScrollbar(this.target)) return;
    const el = this.target;
    if (e.button === 0) this.downOn = el;
    this.send(el, 'pointerdown', { button: e.button });
    this.send(el, 'mousedown', { button: e.button, detail: 1 });
  }

  onUp(e) {
    this.source = e;
    if (e.button === 0 && this.scroll) { this.scroll = null; return; }
    this.update();
    const el = this.target, button = e.button;
    this.send(el, 'pointerup', { button });
    this.send(el, 'mouseup', { button, detail: 1 });
    if (button === 2 && this.active) this.send(el, 'contextmenu', { button });
    if (button !== 0) return;
    // 點擊送給按下與放開時共同的上層元素（和瀏覽器一樣）
    let on = this.downOn;
    this.downOn = null;
    while (on && !on.contains(el)) on = on.parentElement;
    if (!on?.isConnected || !this.active) return;
    const last = this.lastClick, now = performance.now();
    const dbl = !!last && now - last.t < DBL_MS && Math.hypot(this.x - last.x, this.y - last.y) < DBL_DIST;
    this.lastClick = dbl ? null : { t: now, x: this.x, y: this.y };
    this.send(on, 'click', { detail: dbl ? 2 : 1 });
    if (dbl && on.isConnected && this.active) this.send(on, 'dblclick', { detail: 2 });
  }

  onWheel(e) {
    if (e.ctrlKey) return;
    const unit = e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? innerHeight : 1;
    let dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (!this.target?.dispatchEvent(new CustomEvent('uiwheel', { bubbles: true, cancelable: true, detail: dy }))) return;
    if (e.shiftKey && !dx) [dx, dy] = [dy, 0];
    // 從游標下往外找第一個還能往這個方向捲的容器
    for (let el = this.target; el && el !== document.body; el = el.parentElement) {
      const style = getComputedStyle(el);
      const { scrollTop, scrollLeft } = el;
      if (dy && /auto|scroll/.test(style.overflowY)) el.scrollTop += dy;
      if (dx && /auto|scroll/.test(style.overflowX)) el.scrollLeft += dx;
      if (el.scrollTop !== scrollTop || el.scrollLeft !== scrollLeft) break;
    }
    this.update();
  }

  /** 按在垂直捲軸上：按滑塊就開始拖，按軌道先跳到那裡 */
  grabScrollbar(el) {
    if (el.scrollHeight <= el.clientHeight || !/auto|scroll/.test(getComputedStyle(el).overflowY)) return false;
    const r = el.getBoundingClientRect();
    const left = r.left + el.clientLeft + el.clientWidth, y = this.y - r.top - el.clientTop;
    if (this.x < left || this.x >= r.right || y < 0 || y > el.clientHeight) return false;
    const k = el.clientHeight / el.scrollHeight;
    if (y < el.scrollTop * k || y > (el.scrollTop + el.clientHeight) * k) el.scrollTop = y / k - el.clientHeight / 2;
    this.scroll = { el, y: this.y, top: el.scrollTop };
    return true;
  }
}
