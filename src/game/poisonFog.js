import * as THREE from 'three';
import { APOTHECARY_FOG } from '../data/apothecary.js';

/** 毒霧：貼地的半透明圓面標出範圍，上面飄著幾團霧。站在任何一團裡，每隔 tick 秒疊一層中毒。 */
const COLOR = 0x9ccf45, PUFFS = 13;
const share = (o) => { o.userData.shared = true; return o; };
const disc = share(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2)), rim = share(new THREE.RingGeometry(0.95, 1, 48).rotateX(-Math.PI / 2));
const puffGeo = share(new THREE.IcosahedronGeometry(1, 1));

export class PoisonFog {
  constructor(raid, owner) {
    this.raid = raid;
    this.owner = owner;
    this.list = [];
    this.tickT = 0;
  }

  add(pos, { radius, time }) {
    const mats = [[COLOR, 0.2], [0xc6ea70, 0.6], [0x86a84a, 0.2]].map(([color, base]) => Object.assign(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), { userData: { base } }));
    const group = new THREE.Group(), flat = [new THREE.Mesh(disc, mats[0]), new THREE.Mesh(rim, mats[1])];
    const puffs = Array.from({ length: PUFFS }, (_, i) => {
      const a = i * 2.4, r = Math.sqrt((i + 0.5) / PUFFS) * 0.82, puff = new THREE.Mesh(puffGeo, mats[2]);
      puff.userData = { a, r, h: 0.35 + (i * 0.37 % 1) * 0.6, size: 0.24 + (i * 0.61 % 1) * 0.14, speed: i % 2 ? 0.22 : -0.16 };
      return puff;
    });
    for (const o of [...flat, ...puffs]) o.renderOrder = 6;
    group.add(...flat, ...puffs);
    group.position.set(pos.x, pos.y + 0.06, pos.z);
    this.raid.scene.add(group);
    this.list.push({ group, mats, puffs, pos: pos.clone(), radius, left: time, t: 0 });
    // 太多團時，最舊的提早散掉
    const active = this.list.filter((f) => f.left > APOTHECARY_FOG.fade);
    for (const f of active.slice(0, Math.max(0, active.length - APOTHECARY_FOG.max))) f.left = APOTHECARY_FOG.fade;
  }

  /** 全部開始消散（賀朗特倒下）。 */
  scatter() { for (const f of this.list) f.left = Math.min(f.left, APOTHECARY_FOG.fade); }

  inside(f, t) {
    const { world } = this.raid;
    return f.t >= APOTHECARY_FOG.grow && f.left > APOTHECARY_FOG.fade * 0.5 && Math.hypot(t.pos.x - f.pos.x, t.pos.z - f.pos.z) <= f.radius &&
      !world.bigGap(f.pos.y, t.pos.y) && world.hasLOS(f.pos.x, f.pos.z, t.pos.x, t.pos.z, f.pos.y);
  }

  update(dt) {
    if (!this.list.length) return;
    this.tickT += dt;
    if (this.tickT >= APOTHECARY_FOG.tick) {
      this.tickT %= APOTHECARY_FOG.tick;
      for (const t of this.raid.targetsFor(this.owner, null)) if (!t.airborne && this.list.some((f) => this.inside(f, t))) t.status?.add('poison', this.owner);
    }
    this.list = this.list.filter((f) => {
      f.t += dt;
      f.left -= dt;
      if (f.left <= 0) {
        f.group.removeFromParent();
        for (const m of f.mats) m.dispose();
        return false;
      }
      const grow = Math.min(1, f.t / APOTHECARY_FOG.grow), k = grow * Math.min(1, f.left / APOTHECARY_FOG.fade);
      f.group.scale.setScalar(f.radius * (0.3 + 0.7 * grow * (2 - grow)));
      for (const m of f.mats) m.opacity = m.userData.base * k;
      for (const puff of f.puffs) {
        const u = puff.userData, a = u.a + f.t * u.speed;
        puff.position.set(Math.sin(a) * u.r, (u.h + 0.12 * Math.sin(f.t * 1.3 + u.a)) / f.radius, Math.cos(a) * u.r);
        puff.scale.set(u.size, u.size * 0.62, u.size);
      }
      return true;
    });
  }
}
