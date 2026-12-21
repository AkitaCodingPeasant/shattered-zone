export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, aim: false }; // aim：右鍵瞄準
    this.canvas = canvas;
    this.aimActive = false;
    let client = null;
    let locked = false;

    addEventListener('keydown', (e) => {
      if (e.code === 'Tab') e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = this.mouse.aim = false; });
    addEventListener('mousemove', (e) => {
      if (locked) {
        this.moveAim(e.movementX, e.movementY);
        return;
      }
      // 游標尚未鎖定時也以移動量瞄準，保留已經產生的後座偏移。
      if (this.aimActive && client) this.moveAim(e.clientX - client.x, e.clientY - client.y);
      client = { x: e.clientX, y: e.clientY };
    });
    document.addEventListener('pointerlockchange', () => {
      const next = document.pointerLockElement === canvas;
      if (locked && !next && this.aimActive) {
        this.mouse.down = this.mouse.aim = false;
        this.pressed.add('Escape');
      }
      locked = next;
      client = null;
      if (locked && !this.aimActive) document.exitPointerLock();
    });
    // 只有點在畫布上才算開火／瞄準，避免點 UI 時誤射
    canvas.addEventListener('mousedown', (e) => {
      if (this.aimActive && !locked && (e.button === 0 || e.button === 2)) {
        canvas.requestPointerLock?.()?.catch(() => {});
      }
      if (e.button === 0) { this.mouse.down = true; this.pressed.add('Mouse0'); }
      if (e.button === 2) { this.mouse.aim = true; this.pressed.add('Mouse2'); }
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.down = false;
      if (e.button === 2) this.mouse.aim = false;
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('resize', () => this.moveAim(0, 0));
  }
  setAimActive(active) {
    if (this.aimActive === active) return;
    this.aimActive = active;
    if (!active) {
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
  endFrame() { this.pressed.clear(); }
}
