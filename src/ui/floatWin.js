import { ItemViewer } from './itemViewer.js';
import { modelOf } from '../game/itemModel.js';
import { FIXED_ENGRAVE } from './modPanel.js';

/**
 * 浮動視窗（物品詳情）：最多同時開 max 個，可以拖標題列移動，最後互動的在最上層；
 * 開到上限再開新的，會關掉最久沒互動的那個。
 *
 * 視窗內容由呼叫端產生 HTML，用 setContent() 放進去；這裡只管開關、位置、前後順序。
 * 標題列是內容裡的 .mp-head：拖曳移動，右鍵或連點兩下關閉。
 * win：{ id, item, el, t 最後互動時間, ...呼叫端自己的欄位 }
 */
let seq = 0;

export class FloatWins {
  /**
   * layer：放視窗的容器（全螢幕、本身不吃滑鼠）
   * onChange：玩家從標題列關掉視窗、點內建刻印後呼叫，讓呼叫端重畫
   */
  constructor(layer, { max = 3, onChange = null } = {}) {
    this.layer = layer;
    this.max = max;
    this.onChange = onChange;
    this.wins = [];
    this.clock = 0;
    this.lastPointer = null; // 最後一次按下滑鼠的位置：新視窗開在這附近
    document.addEventListener('pointerdown', (e) => { this.lastPointer = { x: e.clientX, y: e.clientY }; }, true);
    // 按到視窗任何地方都算互動：拉到最上層
    layer.addEventListener('pointerdown', (e) => {
      const win = this.winOf(e.target);
      if (!win) return;
      this.focus(win);
      const head = e.target.closest('.mp-head');
      if (head && e.button === 0 && !e.target.closest('button')) this.startMove(win, e);
    });
    const closeFromHead = (e) => {
      const win = this.winOf(e.target);
      if (!win || !e.target.closest('.mp-head') || (e.type === 'dblclick' && e.target.closest('button'))) return;
      e.preventDefault();
      this.close(win);
      this.onChange?.(win);
    };
    // 武器內建刻印的格子（modPanel.js）：不能拆換，點了只看效果
    layer.addEventListener('click', (e) => {
      const win = this.winOf(e.target);
      if (!win || !e.target.closest('[data-fixed-engrave]')) return;
      win.modSel = FIXED_ENGRAVE;
      this.onChange?.(win);
    });
    layer.addEventListener('dblclick', closeFromHead);
    layer.addEventListener('contextmenu', closeFromHead);
  }

  get(id) { return this.wins.find((w) => w.id === id) || null; }
  find(item) { return this.wins.find((w) => w.item === item) || null; }
  winOf(el) {
    const w = el && el.closest && el.closest('.fwin');
    return w ? this.get(w.dataset.win) : null;
  }
  has(item) { return !!this.find(item); }

  /** 切換這件物品的視窗；extra 是呼叫端的欄位 */
  toggle(item, extra = {}) {
    const had = this.find(item);
    if (had) { this.close(had); return; }
    if (this.wins.length >= this.max) this.close(this.wins.reduce((a, b) => (a.t < b.t ? a : b)));
    const el = document.createElement('div');
    const win = { id: `w${++seq}`, item, el, t: 0, ...extra };
    el.className = 'fwin mod-panel boxed';
    el.dataset.win = win.id;
    this.layer.appendChild(el);
    this.wins.push(win);
    // 開在游標右邊一點；疊在其他視窗上時往右下錯開
    const p = this.lastPointer || { x: innerWidth / 2, y: 120 };
    win.x = p.x + 24;
    win.y = p.y - 40;
    if (win.x + 450 > innerWidth) win.x = p.x - 450 - 24;
    while (this.wins.some((w) => w !== win && Math.abs(w.x - win.x) < 12 && Math.abs(w.y - win.y) < 12)) { win.x += 28; win.y += 28; }
    this.place(win);
    this.focus(win);
    return win;
  }

  /** 更新視窗內容；物品圖（.dt-icon）換成可以旋轉的 3D 檢視，重畫時沿用同一個 */
  setContent(win, html) {
    win.el.innerHTML = html;
    this.placeViewer(win);
    // 選了另一個槽位：下面多出候選物品，整個視窗移回畫面內
    if (win.modSel === win.shownSel) return;
    win.shownSel = win.modSel;
    this.fit(win);
  }

  placeViewer(win) {
    const img = win.el.querySelector('img.dt-icon');
    if (!img) return;
    if (!win.viewer || win.viewer.key !== modelOf(win.item)?.key) {
      const old = win.viewer;
      win.viewer = new ItemViewer(win.item);
      if (old?.root && win.viewer.root) win.viewer.root.quaternion.copy(old.root.quaternion); // 換配件時保持目前的角度
      old?.dispose();
    }
    if (!win.viewer.el) return;
    img.replaceWith(win.viewer.el);
    win.viewer.refresh();
  }

  close(win) {
    if (!win) return;
    win.viewer?.dispose();
    win.el.remove();
    this.wins = this.wins.filter((w) => w !== win);
  }

  closeAll() { for (const w of [...this.wins]) this.close(w); }

  focus(win) {
    win.t = ++this.clock;
    [...this.wins].sort((a, b) => a.t - b.t).forEach((w, i) => { w.el.style.zIndex = String(10 + i); });
  }

  /** 把視窗放在 win.x、win.y（保證標題列留在畫面內） */
  place(win) {
    const w = win.el.offsetWidth || 440;
    win.x = Math.max(4 - w + 80, Math.min(innerWidth - 80, win.x));
    win.y = Math.max(4, Math.min(innerHeight - 40, win.y));
    win.el.style.left = `${Math.round(win.x)}px`;
    win.el.style.top = `${Math.round(win.y)}px`;
  }

  /** 靠到最後點擊位置的對側，不擋住剛才點的那一欄（容器：要從旁邊拖東西進來） */
  moveAside(win) {
    win.x = (this.lastPointer?.x ?? 0) < innerWidth / 2 ? innerWidth : 0;
    this.fit(win);
  }

  /** 內容大小改變後，盡量讓整個視窗留在畫面內 */
  fit(win) {
    win.x = Math.max(4, Math.min(innerWidth - win.el.offsetWidth - 8, win.x));
    win.y = Math.max(4, Math.min(innerHeight - win.el.offsetHeight - 8, win.y));
    this.place(win);
  }

  startMove(win, e) {
    e.preventDefault();
    const ox = e.clientX - win.x, oy = e.clientY - win.y;
    win.el.classList.add('moving');
    const move = (ev) => { win.x = ev.clientX - ox; win.y = ev.clientY - oy; this.place(win); };
    const up = () => {
      win.el.classList.remove('moving');
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  }
}
