import { MouseDelta } from './mouseDelta.js';
import { UiCursor } from './uiCursor.js';
import { settings } from './settings.js';

// 自動測試用的無頭 Chrome 在 Windows 上鎖定滑鼠時，會把使用者真正的游標一起抓走，所以一律不鎖
const CAN_LOCK = !/HeadlessChrome/.test(navigator.userAgent);

const ESC_HELD = 1500; // 毫秒：按著 Esc 最多等多久再鎖定，免得瀏覽器沒把放開的事件交給網頁
const ESC_ECHO = 300;  // 毫秒：按一次 Esc，網頁可能同時收到按鍵和解除鎖定，這段時間內不同來源的只算一次
const LOCK_GRACE = 400; // 毫秒：剛鎖定就被解除，是上一次按 Esc 的餘波（例如按 Esc 繼續遊戲），不算新的一次

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.wheel = 0; // 這一幀滾輪滾了幾格（往下為正）
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, aim: false }; // aim：右鍵瞄準
    this.canvas = canvas;
    this.aimActive = false;
    this.uiActive = false;  // 戰局中開著背包：保持鎖定，改用自己畫的游標
    this.delta = new MouseDelta(); // 要比 UiCursor 先建立
    this.uiCursor = new UiCursor(this.delta); // 要在下面的監聽之前建立，才能先攔到滑鼠事件
    this.capturing = false; // 戰局載入中：先鎖住游標，進場就能直接操控
    this.locked = false;
    this.lockRetry = 0;
    this.lockedAt = 0;
    this.esc = { at: -Infinity, from: null }; // 上一次 Esc 的時間與來源（'key' 按鍵、'unlock' 解除鎖定）
    let client = null;
    this.lastClient = null; // 系統游標最後的位置

    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.key === 'Alt') e.preventDefault(); // Alt 會跳到瀏覽器選單
      if (e.altKey && !e.ctrlKey && /^(Key|Digit)/.test(e.code)) e.preventDefault(); // 按著 Alt 點物品時走動：Alt＋D 會跳到網址列
      if (!e.repeat) { if (e.code === 'Escape') this.escape('key'); else this.pressed.add(e.code); }
      this.keys.add(e.code);
      if (!e.repeat && e.code !== 'Escape') this.lock();
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (e.key === 'Alt') e.preventDefault();
      if (e.code === 'Escape') this.lock(); // 按著時沒去鎖的，放開後補上
    });
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = this.mouse.aim = false; });
    addEventListener('mousemove', (e) => {
      if (this.locked) {
        const d = this.delta.take(e);
        this.moveAim(d.x * settings.sensitivity, d.y * settings.sensitivity);
        return;
      }
      // 游標尚未鎖定時也以移動量瞄準，保留已經產生的後座偏移。
      if (this.aimActive && client) this.moveAim(e.clientX - client.x, e.clientY - client.y);
      client = this.lastClient = { x: e.clientX, y: e.clientY };
    });
    document.addEventListener('pointerlockchange', () => {
      const next = document.pointerLockElement === canvas;
      if (this.locked && !next && this.aimActive) {
        this.mouse.down = this.mouse.aim = false;
        if (document.hasFocus() && performance.now() - this.lockedAt < LOCK_GRACE) this.lockRetry = setTimeout(() => this.lock(), LOCK_GRACE);
        else this.escape('unlock');
      } else if (this.locked && !next && this.uiActive) {
        // 鎖定時按 Esc，瀏覽器只會解鎖、不把按鍵交給網頁，這裡補上。切走視窗也會解鎖，那時背包維持開著
        setTimeout(() => { if (this.uiActive && document.hasFocus()) this.escape('unlock'); }, 80);
      }
      if (next && !this.locked) this.lockedAt = performance.now();
      this.locked = next;
      client = null;
      this.delta.reset();
      if (next && !this.wantsLock) document.exitPointerLock();
      this.syncCursor(this.lastClient);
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
  /** 收到一次 Esc。同一次按下從兩個來源各來一次時只算第一個，否則會關掉背包又接著暫停 */
  escape(from) {
    const now = performance.now(), { esc } = this;
    if (from !== esc.from && now - esc.at < ESC_ECHO) return;
    this.esc = { at: now, from };
    this.pressed.add('Escape');
  }
  get wantsLock() { return this.aimActive || this.uiActive || this.capturing; }
  /**
   * 接管滑鼠。瀏覽器只在玩家剛按過滑鼠或鍵盤時允許，按 Esc 放開後約一秒內也會拒絕，
   * 所以失敗時稍後再試幾次；再不行，玩家下一次按鍵或點擊時會重試。
   */
  lock(tries = 5) {
    clearTimeout(this.lockRetry);
    if (!CAN_LOCK || this.locked || !this.wantsLock || !this.canvas.requestPointerLock) return;
    // 還按著 Esc 就鎖定，瀏覽器會馬上又解除，變成再暫停一次
    if (this.keys.has('Escape') && performance.now() - this.esc.at < ESC_HELD) { this.lockRetry = setTimeout(() => this.lock(tries), 100); return; }
    const retry = () => { if (tries > 1) this.lockRetry = setTimeout(() => this.lock(tries - 1), 350); };
    try { this.canvas.requestPointerLock()?.catch(retry); } catch { retry(); }
  }
  /** 按下出戰的當下就先鎖住游標（載入完才要求的話，瀏覽器可能已經不允許） */
  setCapturing(on) {
    this.capturing = on;
    if (on) this.lock();
    else if (!this.wantsLock && document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  /** aim：滑鼠用來瞄準；ui：戰局中開著背包。兩種都鎖定滑鼠，互相切換時不解鎖，瀏覽器才不會一直跳提示 */
  setMode(aim, ui = false) {
    if (this.aimActive === aim && this.uiActive === ui) return;
    this.aimActive = aim;
    this.uiActive = ui;
    if (!aim) this.mouse.down = this.mouse.aim = false;
    if (this.wantsLock) this.lock();
    else if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.syncCursor(this.mouse); // 從準心的位置開始
  }
  /** 鎖定中開著背包才顯示自己的游標；沒鎖定成功時用系統游標 */
  syncCursor(from) {
    const { x, y } = from || this.mouse;
    if (this.locked && this.uiActive) this.uiCursor.show(x, y);
    else this.uiCursor.hide();
  }
  moveAim(dx, dy) {
    this.mouse.x = Math.max(0, Math.min(innerWidth, this.mouse.x + dx));
    this.mouse.y = Math.max(0, Math.min(innerHeight, this.mouse.y + dy));
  }
  isDown(code) { return this.keys.has(code); }
  wasPressed(code) { return this.pressed.has(code); }
  endFrame() { this.pressed.clear(); this.wheel = 0; }
}
