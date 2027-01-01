import { ITEMS, itemSize } from '../data/items.js';
import { closeSplit, openSplit, splitOpen } from './splitBox.js';

/**
 * 物品格的滑鼠操作（戰局背包與倉庫共用）：
 *   左鍵點擊 → click('primary', src, idx, cell)    （只有詳情視窗裡選槽、選配件用得到，一般物品沒有作用）
 *   右鍵點擊 → click('secondary', src, idx, cell)  （使用或換上，不搬移）
 *   Shift＋左鍵 → click('move', src, idx, cell)     （只搬移，不裝備）
 *   Alt＋左鍵   → click('equip', src, idx, cell)    （只裝備），按下就算，不用等放開
 *   中鍵點擊、左鍵雙擊 → click('middle', src, idx, cell)（查看詳情）
 *   左鍵拖曳 → 放到格子上 drop(src, idx, dst, didx, opts)；放到 isOutside(元素) 為真的地方 dropOutside(src, idx)
 *   Shift＋左鍵拖曳一疊物品 → 拆分：放開後選數量（splitBox.js），再呼叫 drop（opts.split = 數量）或 dropOutside(src, idx, 數量)
 *   拖曳中按 R 旋轉物品
 *   其他按鍵   → key(code, src, idx)：滑鼠指著物品時按下（快捷欄 4～9、倉庫的 P 和 L）
 *   Delete     → discard(src, idx, 拆分的數量)：滑鼠指著或拖曳中的物品（沒給 discard 就沒有作用）
 * 格子是帶 data-src、data-idx 的 .cell。按鈕（data-act）不會觸發拖曳。
 * 帶 data-drop-zone 的元素整塊都是放置目標（dst = 它的值、didx = 0），能放時整塊標 .drop-ok，裡面的物品不個別標。
 * 格子欄位（.igrid，見 gridView.js）：didx = 物品左上角要放的格子（依抓住的位置換算），
 *   opts = { r 放下時的方向, over 滑鼠指著的格子 }；放得下的範圍標 .drop-fit，放不下標 .drop-bad，
 *   要堆疊、放進背包、和大小相同的物品交換位置時，改標指著的那件物品。
 * 槽位（武器欄、盔甲…）與格子裡能互動的物品（堆疊、放進背包、裝上配件）：拖曳一開始就加 .drop-ok，
 *   游標下的格子加 .drop-hover。
 *
 * hooks：{ canDrag(src, idx), item(src, idx), canDrop(src, idx, dst, didx, opts) → 種類或 false,
 *          canSplit(src, idx) 能不能拆分, key,
 *          dropNote(src, idx, dst, 數量) 放到放置區之前，標在拖曳物品上方的字（例如賣價），拆分時也寫在選數量的視窗；沒有就回傳空字串,
 *          autoGrid(src) 是不是自動整理、不能自己排位置的格子, drop, dropOutside, discard, click, isOutside(el) }
 */
const DRAG_DIST = 5; // 滑鼠移動超過這麼多像素才算拖曳
const DOUBLE_MS = 500; // 雙擊的兩下最多隔多久
const NOTE_ROOM = 34; // 拖曳的物品離畫面頂端不到這麼多像素，標示改放下方
const GAP = 2;       // .igrid 的格子間距（與 style.css 一致）
const MARKS = ['drop-ok', 'drop-hover', 'drop-fit', 'drop-bad'];
// 拖到格子裡的物品上會「互動」的種類（堆疊、放進背包、配件裝上武器），拖曳一開始就標出來
const INTERACT = new Set(['merge', 'into', 'slot', 'swap']);

export class DragDrop {
  constructor(root, hooks) {
    this.root = root;
    this.hooks = hooks;
    this.press = null;  // 按下左鍵的格子 { src, idx, x, y, cell, grab }
    this.tapped = null; // 上一次點的格子 { src, idx, x, y, t }，用來判斷雙擊
    this.drag = null;   // 拖曳中 { src, idx, ghost, rot 方向, w, h 目前的格數, ox, oy 抓住的位置 }
    this.marked = [];   // 目前加了標記的元素
    this.at = null;     // 滑鼠在 root 裡最後的位置 [x, y]
    this.shiftOnItem = false; // 指著物品時按下的 Shift 還沒放開：拿來搬東西，不觸發奔跑（player.js）

    root.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('[data-act]')) return;
      const cell = e.target.closest('.cell[data-src]');
      if (!cell) return;
      e.preventDefault(); // 避免選取文字
      if (e.altKey) { hooks.click('equip', cell.dataset.src, +cell.dataset.idx, cell); return; }
      const grid = cell.closest('.igrid');
      let grab = null; // 抓住的位置（佔物品寬、高的比例；格子大小可能和拖曳中的影子不同）
      if (grid && cell.classList.contains('gi')) {
        const r = cell.getBoundingClientRect();
        grab = [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
      }
      this.press = { src: cell.dataset.src, idx: +cell.dataset.idx, x: e.clientX, y: e.clientY, cell, grab, shift: e.shiftKey, t: performance.now() };
    });
    root.addEventListener('mousedown', (e) => {
      const cell = e.button === 1 && e.target.closest('.cell[data-src]');
      if (!cell) return;
      e.preventDefault(); // 不要變成瀏覽器的自動捲動
      if (!this.drag) hooks.click('middle', cell.dataset.src, +cell.dataset.idx, cell);
    });
    root.addEventListener('contextmenu', (e) => {
      const cell = e.target.closest('.cell[data-src]');
      e.preventDefault();
      if (cell && !this.drag) hooks.click('secondary', cell.dataset.src, +cell.dataset.idx, cell);
    });
    addEventListener('mousemove', (e) => this.onMove(e));
    addEventListener('mouseup', (e) => this.onUp(e));
    for (const type of ['mouseover', 'mousemove']) root.addEventListener(type, (e) => { this.at = [e.clientX, e.clientY]; });
    root.addEventListener('mouseleave', () => { this.at = null; });
    addEventListener('keydown', (e) => { if (e.code === 'Delete' && !e.repeat && !e.target.closest?.('input, textarea')) this.discard(); });
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || this.drag || splitOpen() || e.target.closest?.('input, textarea')) return;
      const cell = this.pointed();
      if (e.code === 'ShiftLeft') this.shiftOnItem = !!cell && !cell.classList.contains('empty');
      else if (cell) hooks.key?.(e.code, cell.dataset.src, +cell.dataset.idx);
    });
    addEventListener('keyup', (e) => { if (e.code === 'ShiftLeft') this.shiftOnItem = false; });
    addEventListener('blur', () => { this.shiftOnItem = false; });
    // 拖曳中按 R 旋轉：攔在最前面，不讓遊戲收到（R 是裝填）
    addEventListener('keydown', (e) => {
      if (!this.drag || e.code !== 'KeyR') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!e.repeat) this.rotate();
    }, true);
  }

  /** 滑鼠指著的格子，沒有就是 null */
  pointed() {
    const cell = this.at && document.elementFromPoint(...this.at)?.closest('.cell[data-src]');
    return cell && this.root.contains(cell) ? cell : null;
  }

  /** 丟掉拖曳中的物品；沒在拖曳就丟滑鼠指著的 */
  discard() {
    if (!this.hooks.discard) return;
    const { drag } = this;
    if (drag?.split) { this.cancel(); this.askSplit(drag, (n) => this.hooks.discard(drag.src, drag.idx, n)); return; }
    if (drag) { this.cancel(); this.hooks.discard(drag.src, drag.idx); return; }
    const cell = this.pointed();
    if (cell) this.hooks.discard(cell.dataset.src, +cell.dataset.idx);
  }

  /** 格子欄位一格的間距（像素） */
  pitch(grid) {
    if (grid) return (grid.getBoundingClientRect().width + GAP) / +grid.dataset.w;
    return (parseFloat(getComputedStyle(this.root).getPropertyValue('--cs')) || 54) + GAP;
  }

  onMove(e) {
    const p = this.press;
    if (p && !this.drag && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_DIST) {
      if (this.hooks.canDrag(p.src, p.idx)) this.start(p, e);
      else {
        this.press = null;
        // 拖不動的物品晃一下；按著 Shift 手滑了一點的還是當成搬移
        if (this.hooks.item(p.src, p.idx)) {
          if (p.shift) this.hooks.click('move', p.src, p.idx, p.cell);
          else p.cell.animate([{ translate: '0' }, { translate: '6px' }, { translate: '-5px' }, { translate: '3px' }, { translate: '0' }], { duration: 260 });
        }
      }
    }
    if (!this.drag) return;
    this.mx = e.clientX;
    this.my = e.clientY;
    this.placeGhost();
    this.hover();
  }

  start(p, e) {
    const it = this.hooks.item(p.src, p.idx);
    if (!it) { this.press = null; return; }
    const [w, h] = itemSize(it);
    const split = !!p.shift && ITEMS[it.id].stack > 1 && it.qty > 1 && !!this.hooks.canSplit?.(p.src, p.idx);
    const ghost = p.cell.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.classList.toggle('split', split);
    ghost.classList.remove('active', 'revealed', 's1', 'vhover');
    ghost.removeAttribute('title');
    ghost.style.gridColumn = ghost.style.gridRow = '';
    document.body.appendChild(ghost);
    const pp = this.pitch(null);
    const [gx, gy] = p.grab || [0.5, 0.5];
    const ox = gx * (w * pp - GAP), oy = gy * (h * pp - GAP);
    this.drag = { src: p.src, idx: p.idx, ghost, rot: !!it.r, w, h, ox, oy, key: null, split };
    document.body.classList.add('dragging-item');
    this.sizeGhost();
    this.refresh();
    this.onMove(e);
  }

  sizeGhost() {
    const d = this.drag, p = this.pitch(null);
    d.ghost.style.width = `${d.w * p - GAP}px`;
    d.ghost.style.height = `${d.h * p - GAP}px`;
    // 圖示跟著方向轉（圖片照不轉時的大小畫，轉 90° 放進去）
    const img = d.ghost.querySelector('img.ic');
    if (img) {
      img.classList.toggle('rot', d.rot);
      img.style.width = d.rot ? `${d.h * p - GAP}px` : '';
      img.style.height = d.rot ? `${d.w * p - GAP}px` : '';
    }
  }

  placeGhost() {
    const d = this.drag;
    d.ghost.style.transform = `translate(${this.mx - d.ox}px, ${this.my - d.oy}px)`;
    d.ghost.classList.toggle('note-low', this.my - d.oy < NOTE_ROOM);
  }

  /** 標在拖曳物品上方的字，空字串就拿掉 */
  note(text) {
    const { ghost } = this.drag;
    let el = ghost.querySelector('.drag-note');
    if (!text) { el?.remove(); return; }
    if (!el) { el = document.createElement('span'); el.className = 'drag-note'; ghost.appendChild(el); }
    el.textContent = text;
  }

  rotate() {
    const d = this.drag;
    d.rot = !d.rot;
    [d.w, d.h, d.ox, d.oy] = [d.h, d.w, d.oy, d.ox];
    this.sizeGhost();
    this.placeGhost();
    d.key = null;
    this.hover();
  }

  /** 拖曳中的物品能不能放到那裡；拆分中先用一個試 */
  canDrop(dst, didx, opts) {
    const d = this.drag;
    return this.hooks.canDrop(d.src, d.idx, dst, didx, d.split ? { ...opts, split: 1 } : opts);
  }

  /** 拆分：選好數量後呼叫 go(n)。只有兩個就不用選；選的時候那一疊不見了就算了。dst：要放去的放置區 */
  askSplit(d, go, dst = null) {
    const it = this.hooks.item(d.src, d.idx);
    if (!it || it.qty < 2) return;
    const done = (n) => { if (this.hooks.item(d.src, d.idx) === it && it.qty > 1) go(Math.min(n, it.qty - 1)); };
    if (it.qty === 2) { done(1); return; }
    openSplit({ x: this.mx, y: this.my, name: ITEMS[it.id].name, max: it.qty - 1, start: it.qty >> 1, onOk: done, note: dst && this.hooks.dropNote && ((n) => this.hooks.dropNote(d.src, d.idx, dst, n)) });
  }

  /** 游標下的放置目標：{ dst, didx, opts, grid?, cell?, x, y } */
  targetAt(x, y) {
    const el = document.elementFromPoint(x, y);
    if (!el || !this.root.contains(el)) return null;
    const d = this.drag;
    // 整塊放置區（例如商人貨架）：裡面的格子、物品、空白都算同一個目標
    const zone = el.closest('[data-drop-zone]');
    if (zone) return { dst: zone.dataset.dropZone, didx: 0, opts: {}, cell: zone, zone: true };
    const grid = el.closest('.igrid');
    if (grid) {
      const W = +grid.dataset.w, H = +grid.dataset.h;
      const r = grid.getBoundingClientRect(), p = this.pitch(grid);
      const col = Math.max(0, Math.min(W - 1, Math.floor((x - r.left) / p)));
      const row = Math.max(0, Math.min(H - 1, Math.floor((y - r.top) / p)));
      if (grid.classList.contains('count')) return { dst: grid.dataset.src, didx: row * W + col, opts: { r: false, over: row * W + col }, grid, ax: col, ay: row, W, H, w: 1, h: 1, cell: el.closest('.cell.gi') }; // 算件數：指著哪個位子就放哪個
      // 物品放在影子（拖曳中的物品）最接近的格子上
      const ax = Math.max(0, Math.min(W - d.w, Math.round((x - d.ox - r.left) / p)));
      const ay = Math.max(0, Math.min(H - d.h, Math.round((y - d.oy - r.top) / p)));
      return { dst: grid.dataset.src, didx: ay * W + ax, opts: { r: d.rot, over: row * W + col }, grid, ax, ay, W, H, w: d.w, h: d.h, cell: el.closest('.cell.gi') };
    }
    const cell = el.closest('.cell[data-src]');
    if (!cell) return null;
    if (cell.dataset.install != null || cell.classList.contains('drag-ghost')) return null;
    return { dst: cell.dataset.src, didx: +cell.dataset.idx, opts: {}, cell };
  }

  hover() {
    const d = this.drag;
    const t = this.targetAt(this.mx, this.my);
    const key = t ? `${t.dst}|${t.didx}|${t.opts.over}|${d.rot}` : '';
    if (key === d.key) return;
    d.key = key;
    this.unmark('drop-hover', 'drop-fit', 'drop-bad');
    this.note('');
    if (!t) return;
    if (!t.grid) {
      if (t.dst === d.src && (t.zone || t.didx === d.idx)) return;
      if (t.zone && !this.canDrop(t.dst, t.didx, t.opts)) return;
      this.mark(t.cell, 'drop-hover');
      // 拆分的數量放開後才選，到時寫在視窗裡；只有兩個時不用選，直接標一個的
      if (t.zone && (!d.split || this.hooks.item(d.src, d.idx)?.qty === 2)) this.note(this.hooks.dropNote?.(d.src, d.idx, t.dst, d.split ? 1 : 0));
      return;
    }
    const kind = this.canDrop(t.dst, t.didx, t.opts);
    if (INTERACT.has(kind) && t.cell) { this.mark(t.cell, 'drop-hover'); return; }
    if (kind === 'swapPos' && t.cell) { this.mark(t.cell, 'drop-hover', 'drop-fit'); return; }
    if (kind === 'auto') { this.mark(t.grid, 'drop-fit'); return; } // 位置由系統排：整塊標
    if (t.dst === d.src && this.hooks.autoGrid?.(t.dst)) return; // 不能自己排位置的格子：在裡面拖沒有作用
    for (let y = t.ay; y < Math.min(t.H, t.ay + t.h); y++) {
      for (let x = t.ax; x < Math.min(t.W, t.ax + t.w); x++) this.mark(t.grid.children[y * t.W + x], kind ? 'drop-fit' : 'drop-bad'); // 前 W×H 個子元素是空格
    }
  }

  mark(el, ...cls) {
    if (!el) return;
    el.classList.add(...cls);
    this.marked.push(el);
  }

  unmark(...cls) {
    for (const el of this.marked) el.classList.remove(...cls);
    this.marked = this.marked.filter((el) => MARKS.some((c) => el.classList.contains(c)));
  }

  /**
   * 點了一格：連點兩下是看詳情。不用瀏覽器的 dblclick：搜索中每搜出一件就重畫，格子換成新的元素，dblclick 就不會觸發。
   * 可選的配件點一下就裝上了，按著 Shift 連點是在搬東西，都不算雙擊。
   */
  tap(p, cell) {
    const last = this.tapped, { src, idx, x, y, t } = p;
    this.tapped = null;
    if (!p.shift && cell.dataset.install == null && !splitOpen()) {
      if (last && last.src === src && last.idx === idx && t - last.t < DOUBLE_MS && Math.hypot(x - last.x, y - last.y) <= DRAG_DIST) {
        this.hooks.click('middle', src, idx, cell);
        return;
      }
      this.tapped = { src, idx, x, y, t };
    }
    this.hooks.click(p.shift ? 'move' : 'primary', src, idx, cell);
  }

  onUp(e) {
    if (e.button !== 0) return;
    const p = this.press;
    this.press = null;
    const d = this.drag;
    if (!d) {
      // 沒拖動：當成點擊（放開時還在同一格上）
      if (p && p.cell.isConnected && p.cell.contains(e.target)) this.tap(p, p.cell);
      else if (p) {
        // 按下後介面重畫過：用位置找回同一格
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const cell = el && el.closest('.cell[data-src]');
        if (cell && this.root.contains(cell) && cell.dataset.src === p.src && +cell.dataset.idx === p.idx) this.tap(p, cell);
      }
      return;
    }
    const t = this.targetAt(e.clientX, e.clientY);
    const rot = d.rot;
    this.end();
    if (t) {
      if (t.grid || (t.dst !== d.src) || (!t.zone && t.didx !== d.idx)) {
        const opts = { ...t.opts, r: t.grid ? t.opts.r && rot : undefined };
        const drop = (split) => this.hooks.drop(d.src, d.idx, t.dst, t.didx, split ? { ...opts, split } : opts);
        if (!d.split) drop();
        else if (this.hooks.canDrop(d.src, d.idx, t.dst, t.didx, { ...opts, split: 1 })) this.askSplit(d, drop, t.zone ? t.dst : null);
        else if (!t.grid || this.hooks.item(t.dst, t.opts.over) !== this.hooks.item(d.src, d.idx)) drop(1); // 放不進去：由 drop 說明原因
      }
    } else {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (this.hooks.isOutside(el)) {
        if (d.split) this.askSplit(d, (n) => this.hooks.dropOutside(d.src, d.idx, n));
        else this.hooks.dropOutside(d.src, d.idx);
      }
    }
  }

  end() {
    const d = this.drag;
    if (!d) return;
    d.ghost.remove();
    this.drag = null;
    document.body.classList.remove('dragging-item');
    this.unmark(...MARKS);
    this.marked = [];
    for (const c of this.root.querySelectorAll('.dragging')) c.classList.remove('dragging');
  }

  /** 取消拖曳（介面關閉時） */
  cancel() { this.press = null; closeSplit(); this.end(); }

  /** 介面重畫後重新標記：槽位標出能放的格子，格子欄位重算游標下的範圍 */
  refresh() {
    const d = this.drag;
    if (!d) return;
    this.marked = [];
    for (const c of this.root.querySelectorAll('.cell[data-src]')) {
      const src = c.dataset.src, idx = +c.dataset.idx;
      if (src === d.src && idx === d.idx && !c.classList.contains('gbg')) { c.classList.add('dragging'); continue; }
      if (c.dataset.install != null || c.closest('[data-drop-zone]')) continue; // 放置區整塊標，裡面的物品不標
      if (c.closest('.igrid')) {
        // 格子裡的物品：能堆疊、能放進去、能裝上的才標（空格與單純換位置不標）
        if (!c.classList.contains('gi') || c.classList.contains('unknown') || c.classList.contains('searching')) continue;
        if (INTERACT.has(this.canDrop(src, idx, { over: idx }))) this.mark(c, 'drop-ok');
        continue;
      }
      if (this.canDrop(src, idx, {})) this.mark(c, 'drop-ok');
    }
    for (const z of this.root.querySelectorAll('[data-drop-zone]')) {
      const dst = z.dataset.dropZone;
      if (dst !== d.src && this.canDrop(dst, 0, {})) this.mark(z, 'drop-ok');
    }
    d.key = null;
    if (this.mx != null) this.hover();
  }
}
