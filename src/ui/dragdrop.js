/**
 * 物品格的滑鼠操作（戰局背包與倉庫共用）：
 *   左鍵點擊 → click('primary', src, idx, cell)
 *   右鍵點擊 → click('secondary', src, idx, cell)
 *   左鍵拖曳 → 放到格子上 drop(src, idx, dst, didx)；放到 isOutside(元素) 為真的地方 dropOutside(src, idx)
 * 格子是帶 data-src、data-idx 的 .cell。按鈕（data-act）不會觸發拖曳。
 * 拖曳中能放的格子加 .drop-ok、游標下的格子加 .drop-hover。
 *
 * hooks：{ canDrag(src, idx), canDrop(src, idx, dst, didx), drop, dropOutside, click, isOutside(el) }
 */
const DRAG_DIST = 5; // 滑鼠移動超過這麼多像素才算拖曳

export class DragDrop {
  constructor(root, hooks) {
    this.root = root;
    this.hooks = hooks;
    this.press = null;  // 按下左鍵的格子 { src, idx, x, y, cell }
    this.drag = null;   // 拖曳中 { src, idx, ghost }

    root.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.target.closest('[data-act]')) return;
      const cell = e.target.closest('.cell[data-src]');
      if (!cell) return;
      e.preventDefault(); // 避免選取文字
      this.press = { src: cell.dataset.src, idx: +cell.dataset.idx, x: e.clientX, y: e.clientY, cell };
    });
    root.addEventListener('contextmenu', (e) => {
      const cell = e.target.closest('.cell[data-src]');
      e.preventDefault();
      if (cell && !this.drag) hooks.click('secondary', cell.dataset.src, +cell.dataset.idx, cell);
    });
    addEventListener('mousemove', (e) => this.onMove(e));
    addEventListener('mouseup', (e) => this.onUp(e));
  }

  onMove(e) {
    const p = this.press;
    if (p && !this.drag && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_DIST) {
      if (this.hooks.canDrag(p.src, p.idx)) this.start(p, e);
      else this.press = null;
    }
    if (!this.drag) return;
    this.drag.ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY + 8}px)`;
    const over = this.cellAt(e.clientX, e.clientY);
    if (over !== this.drag.over) {
      this.drag.over?.classList.remove('drop-hover');
      over?.classList.add('drop-hover');
      this.drag.over = over;
    }
  }

  start(p, e) {
    const ghost = p.cell.cloneNode(true);
    ghost.classList.add('drag-ghost');
    ghost.removeAttribute('title');
    ghost.style.width = `${p.cell.offsetWidth}px`;
    document.body.appendChild(ghost);
    this.drag = { src: p.src, idx: p.idx, ghost, over: null };
    document.body.classList.add('dragging-item');
    this.refresh();
    this.onMove(e);
  }

  onUp(e) {
    if (e.button !== 0) return;
    const p = this.press;
    this.press = null;
    const d = this.drag;
    if (!d) {
      // 沒拖動：當成點擊（放開時還在同一格上）
      if (p && p.cell.isConnected && p.cell.contains(e.target)) this.hooks.click('primary', p.src, p.idx, p.cell);
      else if (p) {
        // 按下後介面重畫過：用位置找回同一格
        const cell = this.cellAt(e.clientX, e.clientY);
        if (cell && cell.dataset.src === p.src && +cell.dataset.idx === p.idx) this.hooks.click('primary', p.src, p.idx, cell);
      }
      return;
    }
    this.end();
    const cell = this.cellAt(e.clientX, e.clientY);
    if (cell) {
      const dst = cell.dataset.src, didx = +cell.dataset.idx;
      if (dst !== d.src || didx !== d.idx) this.hooks.drop(d.src, d.idx, dst, didx);
    } else {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (this.hooks.isOutside(el)) this.hooks.dropOutside(d.src, d.idx);
    }
  }

  end() {
    const d = this.drag;
    if (!d) return;
    d.ghost.remove();
    this.drag = null;
    document.body.classList.remove('dragging-item');
    for (const c of this.root.querySelectorAll('.drop-ok, .drop-hover, .dragging')) c.classList.remove('drop-ok', 'drop-hover', 'dragging');
  }

  /** 取消拖曳（介面關閉時） */
  cancel() { this.press = null; this.end(); }

  /** 介面重畫後重新標記能放的格子 */
  refresh() {
    const d = this.drag;
    if (!d) return;
    for (const c of this.root.querySelectorAll('.cell[data-src]')) {
      const src = c.dataset.src, idx = +c.dataset.idx;
      if (src === d.src && idx === d.idx) { c.classList.add('dragging'); continue; }
      c.classList.toggle('drop-ok', this.hooks.canDrop(d.src, d.idx, src, idx));
    }
    d.over = null;
  }

  cellAt(x, y) {
    const el = document.elementFromPoint(x, y);
    const cell = el && el.closest('.cell[data-src]');
    return cell && this.root.contains(cell) && !cell.classList.contains('drag-ghost') ? cell : null;
  }
}
