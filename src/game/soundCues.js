import * as THREE from 'three';

/**
 * 聲音方向提示：看不到的地方有人開火或近戰揮砍時，主角腳邊出現一小段灰色扇形指向聲源。
 * 每次開火一個，越近越明顯。扇形跟著主角移動，方向每幀重新對準聲源。
 */
const HEAR_MUL = 2.5;    // 聽得到的距離 = 武器噪音半徑 × 這個倍率（火槍 40 → 100 公尺）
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

  /** 在 origin 開火、噪音半徑 noise；聽者在 listener */
  add(origin, noise, listener) {
    const range = noise * HEAR_MUL;
    const d = Math.hypot(origin.x - listener.x, origin.z - listener.z);
    if (d > range || d < 1) return;
    let c = this.pool.pop();
    if (!c) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xc4c4c4, transparent: true, depthTest: false, depthWrite: false });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.renderOrder = 9;
      c = { mesh, src: new THREE.Vector3() };
    }
    c.src.copy(origin);
    c.t = LIFE;
    // 越近越不透明
    c.peak = MIN_OPACITY + (MAX_OPACITY - MIN_OPACITY) * (1 - d / range);
    this.scene.add(c.mesh);
    this.list.push(c);
  }

  update(dt, listener) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      c.t -= dt;
      if (c.t <= 0) {
        this.scene.remove(c.mesh);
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
