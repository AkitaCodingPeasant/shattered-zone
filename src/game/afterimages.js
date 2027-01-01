import * as THREE from 'three';

/** 高速移動留下的半透明殘影。沿用模型的幾何，每道殘影只有一個材質。只影響畫面。 */
export class Afterimages {
  /** count 同時最多幾道，life 每道幾秒，opacity 一開始的濃度 */
  constructor(scene, model, { color, count = 3, life = 0.24, opacity = 0.42, skip = null }) {
    Object.assign(this, { model, life, opacity, sources: [] });
    model.traverse((o) => { if (o.isMesh && !skip?.(o)) this.sources.push(o); });
    this.ghosts = Array.from({ length: count }, () => {
      const group = new THREE.Group();
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending });
      for (const source of this.sources) {
        const mesh = new THREE.Mesh(source.geometry, material);
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
      }
      group.visible = false;
      scene.add(group);
      return { group, material, t: 0 };
    });
  }

  /** 直接放在場景上的物件，角色離場時要一起移除 */
  get roots() { return this.ghosts.map(({ group }) => group); }

  /** 把現在的姿勢留在原地 */
  leave() {
    if (!this.model.visible) return;
    const ghost = this.ghosts.reduce((a, b) => (b.t < a.t ? b : a));
    this.model.updateWorldMatrix(true, true);
    this.sources.forEach((source, i) => {
      const mesh = ghost.group.children[i];
      let visible = true;
      for (let o = source; o && o !== this.model; o = o.parent) visible &&= o.visible;
      mesh.visible = visible;
      mesh.matrix.copy(source.matrixWorld);
    });
    ghost.t = this.life;
  }

  update(dt) {
    for (const ghost of this.ghosts) {
      ghost.t = Math.max(0, ghost.t - dt);
      ghost.group.visible = ghost.t > 0;
      ghost.material.opacity = this.opacity * ghost.t / this.life;
    }
  }
}
