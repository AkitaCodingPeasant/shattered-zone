import * as THREE from 'three';

const ARROW_COLOR = 0xff5a4a;
const ZONE_COLOR = 0xff4a3a;
const ARROW_H = 1.1; // 箭飛行高度（離地公尺）
const within = (z, pos) => (pos.x - z.pos.x) ** 2 + (pos.z - z.pos.z) ** 2 <= z.r * z.r;

/**
 * 探測箭（焚風的弩內建，見 runes.js 的 ENGRAVES.scout）：
 * 射出的箭落地後，在落點產生半徑 radius 的探測區，持續 dur 秒。
 * 探測區作用在區域上：期間走進區內的敵人會顯形，走出去就不顯示（判定見 covers）。
 * 里昂也會射（windpassBosses.js）：他的探測區讓全隊看見區內的人（判定見 exposes），不會幫玩家標記敵人。
 */
export class ScoutField {
  constructor(raid) {
    this.raid = raid;
    this.arrows = [];
    this.zones = [];
    this.arrowGeo = new THREE.BoxGeometry(0.06, 0.06, 0.8);
    this.arrowMat = new THREE.MeshBasicMaterial({ color: ARROW_COLOR });
  }

  /** owner 朝 target 射出會落在哪裡：最遠 def.range，撞牆提早落地。回傳方向與距離 */
  aim(owner, target, def) {
    const from = owner.pos;
    let dx = target.x - from.x, dz = target.z - from.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-3) { dx = Math.sin(owner.yaw); dz = Math.cos(owner.yaw); } else { dx /= len; dz /= len; }
    const want = Math.min(def.range, Math.max(1, len));
    return { dx, dz, dist: Math.max(0.3, this.raid.world.rayDist(from.x, from.z, dx, dz, want, from.y) - 0.2) };
  }

  fire(owner, target, def) {
    const from = owner.pos, { dx, dz, dist } = this.aim(owner, target, def);
    const mesh = new THREE.Mesh(this.arrowGeo, this.arrowMat);
    mesh.position.set(from.x, from.y + ARROW_H, from.z);
    mesh.rotation.y = Math.atan2(dx, dz);
    this.raid.scene.add(mesh);
    this.arrows.push({ owner, def, x: from.x, z: from.z, y: from.y, dx, dz, left: dist, mesh });
  }

  land(a) {
    const world = this.raid.world;
    const pos = new THREE.Vector3(a.x, world.walkHeightAt(a.x, a.z, a.y), a.z);
    const r = a.def.radius;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.3, r, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: ZONE_COLOR, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
    );
    ring.position.set(pos.x, pos.y + 0.05, pos.z);
    this.raid.scene.add(ring);
    this.zones.push({ owner: a.owner, pos, r, t: a.def.dur, dur: a.def.dur, ring });
    this.raid.effects.shockwave(pos, 2);
  }

  update(dt) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      const step = Math.min(a.left, a.def.speed * dt);
      a.x += a.dx * step; a.z += a.dz * step; a.left -= step;
      a.mesh.position.set(a.x, a.y + ARROW_H, a.z);
      if (a.left <= 1e-4) {
        this.raid.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
        this.land(a);
      }
    }
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.t -= dt;
      z.ring.material.opacity = (0.3 + 0.15 * Math.sin((z.dur - z.t) * 6)) * Math.min(1, z.t); // 最後一秒淡出
      if (z.t <= 0) {
        this.raid.scene.remove(z.ring);
        z.ring.geometry.dispose();
        z.ring.material.dispose();
        this.zones.splice(i, 1);
      }
    }
  }

  /** pos 現在在不在玩家（或他召喚的里昂）的探測區裡（只看水平距離） */
  covers(pos) {
    const { player } = this.raid;
    return this.zones.some((z) => (z.owner === player || z.owner.summoner === player) && within(z, pos));
  }
  /** pos 在不在 owner 射出的探測區裡 */
  exposes(owner, pos) { return this.zones.some((z) => z.owner === owner && within(z, pos)); }

  dispose() {
    for (const a of this.arrows) this.raid.scene.remove(a.mesh);
    for (const z of this.zones) { this.raid.scene.remove(z.ring); z.ring.geometry.dispose(); z.ring.material.dispose(); }
    this.arrows = []; this.zones = [];
    this.arrowGeo.dispose();
    this.arrowMat.dispose();
  }
}
