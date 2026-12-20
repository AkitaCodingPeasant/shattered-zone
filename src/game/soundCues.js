import * as THREE from 'three';

/**
 * 聽得到的敵人聲音在主角腳邊顯示方向。連續聲音更新同一個聲源的扇形。
 */
const LIFE = 1.1;        // 秒
const RADIUS = [1.5, 1.85];
const ARC = 0.55;        // 扇形角度（弧度）
const MAX_OPACITY = 0.75;
const MIN_OPACITY = 0.2;

const ringGeo = new THREE.RingGeometry(RADIUS[0], RADIUS[1], 10, 1, -Math.PI / 2 - ARC / 2, ARC);
ringGeo.rotateX(-Math.PI / 2); // 平躺在地上，扇形中心朝 +z
ringGeo.userData.shared = true;

export class SoundCues {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
    this.pool = [];
  }

  /** strength 是依實際播放音量換算的 0～1 強度。 */
  add(source, origin, listener, strength) {
    const d = Math.hypot(origin.x - listener.x, origin.z - listener.z);
    if (d < 0.05) return;
    let c = this.list.find((cue) => cue.source === source);
    if (!c) {
      c = this.pool.pop();
      if (!c) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xc4c4c4, transparent: true, depthTest: false, depthWrite: false });
        const mesh = new THREE.Mesh(ringGeo, mat);
        mesh.renderOrder = 9;
        c = { mesh, src: new THREE.Vector3() };
      }
      this.scene.add(c.mesh);
      this.list.push(c);
    }
    c.source = source;
    c.src.copy(origin);
    c.t = LIFE;
    c.peak = MIN_OPACITY + (MAX_OPACITY - MIN_OPACITY) * strength;
  }

  update(dt, listener) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      c.t -= dt;
      if (c.t <= 0) {
        this.scene.remove(c.mesh);
        c.source = null;
        this.pool.push(c);
        this.list.splice(i, 1);
        continue;
      }
      const k = c.t / LIFE;
      c.mesh.position.set(listener.x, listener.y + 0.08, listener.z);
      c.mesh.rotation.y = Math.atan2(c.src.x - listener.x, c.src.z - listener.z);
      // 一開始稍微往外擴，之後淡出
      c.mesh.scale.setScalar(1 + (1 - k) * 0.25);
      c.mesh.material.opacity = c.peak * Math.min(1, k * 1.6);
    }
  }

  dispose() {
    for (const c of [...this.list, ...this.pool]) {
      this.scene.remove(c.mesh);
      c.mesh.material.dispose();
    }
    this.list.length = this.pool.length = 0;
  }
}
