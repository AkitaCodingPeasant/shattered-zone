import * as THREE from 'three';

const LIFE = 0.9;       // 數字停留幾秒
const RISE = 46;        // 往上飄多少像素
const HEAD = 1.7;       // 數字出現的高度（公尺）
const LABEL = 2.25;     // 統計的高度（公尺）
const _v = new THREE.Vector3();

/** 傷害顯示到小數一位，整數不補零 */
const text = (n) => String(Math.round(n * 10) / 10);

/** 訓練場的傷害數字與假人頭上的統計（累計、每秒傷害），畫在 HUD 上 */
export class DamageNumbers {
  constructor() {
    this.root = document.createElement('div');
    this.root.id = 'damage-numbers';
    document.getElementById('hud').prepend(this.root);
    this.list = [];
    this.labels = new Map();
    this.side = 1;
  }

  /** hit：{ amount, crit 爆擊, armored 被盔甲擋下, dot 持續傷害 } */
  pop(target, hit) {
    const el = document.createElement('b');
    el.className = hit.dot ? 'dot' : hit.armored ? 'armored' : hit.crit ? 'crit' : '';
    el.textContent = text(hit.amount);
    this.root.append(el);
    this.side = -this.side; // 左右輪流，連射時不會疊在一起
    this.list.push({ el, pos: target.pos.clone().setY(target.pos.y + HEAD), x: this.side * (10 + Math.random() * 22), t: 0 });
  }

  place(el, pos, camera, dx, dy) {
    _v.copy(pos).project(camera);
    el.style.transform = `translate(${((_v.x + 1) / 2) * innerWidth + dx}px, ${((1 - _v.y) / 2) * innerHeight + dy}px) translate(-50%, -100%)`;
  }

  update(dt, camera, dummies) {
    this.list = this.list.filter((n) => {
      n.t += dt;
      if (n.t >= LIFE) { n.el.remove(); return false; }
      const k = n.t / LIFE;
      this.place(n.el, n.pos, camera, n.x, -RISE * (1 - (1 - k) ** 2));
      n.el.style.opacity = Math.min(1, (1 - k) * 2.5);
      return true;
    });
    for (const dummy of dummies) {
      let el = this.labels.get(dummy);
      if (!el) {
        el = document.createElement('span');
        this.root.append(el);
        this.labels.set(dummy, el);
      }
      const { stats, dps } = dummy;
      el.hidden = !stats || !dummy.mesh.visible;
      if (el.hidden) continue;
      const line = `累計 ${text(stats.total)}${dps == null ? '' : `｜每秒 ${text(dps)}`}`;
      if (el.textContent !== line) el.textContent = line;
      this.place(el, _v.copy(dummy.pos).setY(dummy.pos.y + LABEL).clone(), camera, 0, -RISE);
    }
  }

  dispose() { this.root.remove(); }
}
