export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.wheel = 0; // 這一幀滾輪滾了幾格（往下為正）
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, aim: false }; // aim：右鍵瞄準
    this.canvas = canvas;
    this.aimActive = false;
    this.capturing = false; // 戰局載入中：先鎖住游標，進場就能直接操控
    this.locked = false;
    this.lockRetry = 0;
    let client = null;

    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
      if (!e.repeat && e.code !== 'Escape') this.lock();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = this.mouse.aim = false; });
    addEventListener('mousemove', (e) => {
      if (this.locked) {
        this.moveAim(e.movementX, e.movementY);
        return;
      }
      // 游標尚未鎖定時也以移動量瞄準，保留已經產生的後座偏移。
      if (this.aimActive && client) this.moveAim(e.clientX - client.x, e.clientY - client.y);
      client = { x: e.clientX, y: e.clientY };
    });
    document.addEventListener('pointerlockchange', () => {
      const next = document.pointerLockElement === canvas;
      if (this.locked && !next && this.aimActive) {
        this.mouse.down = this.mouse.aim = false;
        this.pressed.add('Escape');
      }
      this.locked = next;
      client = null;
      if (next && !this.aimActive && !this.capturing) document.exitPointerLock();
    });
    // 只有點在畫布上才算開火／瞄準，避免點 UI 時誤射
    canvas.addEventListener('mousedown', (e) => {
      this.lock();
      if (e.button === 0) { this.mouse.down = true; this.pressed.add('Mouse0'); }
      if (e.button === 2) { this.mouse.aim = true; this.pressed.add('Mouse2'); }
    });
    let scroll = 0;
    addEventListener('wheel', (e) => {
      if (e.ctrlKey) return;
      // 一般滑鼠一格約 100；觸控板的小位移累積到 40 才算一格
      const dy = e.deltaY * (e.deltaMode === 1 ? 40 : e.deltaMode === 2 ? 400 : 1);
      scroll = Math.sign(dy) === Math.sign(scroll) ? scroll + dy : dy;
      if (Math.abs(scroll) < 40) return;
      this.wheel += Math.sign(scroll);
      scroll = 0;
    }, { passive: true });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
      if (e.button === 2) this.mouse.aim = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('resize', () => this.moveAim(0, 0));
  }
  /**
   * 接管滑鼠。瀏覽器只在玩家剛按過滑鼠或鍵盤時允許，按 Esc 放開後約一秒內也會拒絕，
   * 所以失敗時稍後再試幾次；再不行，玩家下一次按鍵或點擊時會重試。
   */
  lock(tries = 5) {
    clearTimeout(this.lockRetry);
    if (this.locked || !(this.aimActive || this.capturing) || !this.canvas.requestPointerLock) return;
    const retry = () => { if (tries > 1) this.lockRetry = setTimeout(() => this.lock(tries - 1), 350); };
    try { this.canvas.requestPointerLock()?.catch(retry); } catch { retry(); }
  }
  /** 按下出戰的當下就先鎖住游標（載入完才要求的話，瀏覽器可能已經不允許） */
  setCapturing(on) {
    this.capturing = on;
    if (on) this.lock();
    else if (!this.aimActive && document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  setAimActive(active) {
    if (this.aimActive === active) return;
    this.aimActive = active;
    if (active) this.lock();
    else {
      this.mouse.down = this.mouse.aim = false;
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    }
  }
  moveAim(dx, dy) {
    this.mouse.x = Math.max(0, Math.min(innerWidth, this.mouse.x + dx));
    this.mouse.y = Math.max(0, Math.min(innerHeight, this.mouse.y + dy));
  }
  isDown(code) { return this.keys.has(code); }
  wasPressed(code) { return this.pressed.has(code); }
  endFrame() { this.pressed.clear(); this.wheel = 0; }
}
