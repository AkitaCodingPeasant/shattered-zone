/**
 * 滑鼠鎖定時的移動量，準心與自己畫的游標共用。
 *
 * 鎖定期間真正的游標其實還在動，靠近視窗邊緣時 Chrome 會把它拉回中央。這段拉回的位移
 * 偶爾會混進 movementX／Y，一次就是三成以上的視窗大小，準心會直接飛到角落，所以在這裡濾掉。
 * 真的快速甩動滑鼠時，移動量是連續變大的；拉回則是突然冒出一筆，用這點區分。
 */
const JUMP = 0.25; // 單筆移動超過視窗寬或高的這個比例才可能是拉回（Chrome 在離邊緣 15% 內拉回，至少移動 35%）
const RATIO = 4;   // 而且要比前幾筆中最大的還大這麼多倍
const KEEP = 4;    // 記住前幾筆
const IDLE = 100;  // 毫秒：停這麼久就不再參考之前的移動

export class MouseDelta {
  constructor() {
    this.reset();
    // 一個畫面內的多筆移動會合併成一個事件，要拆開看才分得出哪一筆是拉回。
    // pointermove 緊接在對應的 mousemove 之前送出；要比 UiCursor 先監聽，才不會被攔掉
    addEventListener('pointermove', (e) => { if (e.isTrusted) this.pending = this.filter(e); }, { capture: true });
  }

  reset() {
    this.recent = [];
    this.at = -Infinity;
    this.pending = null;
  }

  /** mousemove 對應的移動量 { x, y }，已去掉拉回中央的位移 */
  take(e) {
    const d = this.pending || this.filter(e);
    this.pending = null;
    return d;
  }

  filter(e) {
    let x = e.movementX, y = e.movementY;
    let parts = e.getCoalescedEvents?.() || [];
    // 拆開後的總和對不上時，整筆一起判斷
    const sum = (key) => parts.reduce((n, p) => n + p[key], 0);
    if (!parts.length || sum('movementX') !== x || sum('movementY') !== y) parts = [e];
    for (const p of parts) {
      if (!this.isJump(p)) continue;
      x -= p.movementX;
      y -= p.movementY;
    }
    return { x, y };
  }

  isJump({ movementX, movementY, timeStamp }) {
    if (timeStamp - this.at > IDLE) this.recent.length = 0;
    this.at = timeStamp;
    const size = Math.hypot(movementX, movementY);
    const far = Math.abs(movementX) > innerWidth * JUMP || Math.abs(movementY) > innerHeight * JUMP;
    if (far && size > Math.max(0, ...this.recent) * RATIO) return true;
    this.recent.push(size);
    if (this.recent.length > KEEP) this.recent.shift();
    return false;
  }
}
