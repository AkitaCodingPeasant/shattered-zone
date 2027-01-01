import * as THREE from 'three';
import { AIR_MOTES } from '../data/air.js';
import { moteTexture } from './effects.js';

const _v = new THREE.Vector3();
const jitter = (r) => (Math.random() * 2 - 1) * r;

/** 艾爾身上飄散的魔力光點。全部共用一個 Points，只畫一次，滿了就從最舊的開始重用。只影響畫面。 */
export class AirMotes {
  constructor(scene, model) {
    const n = AIR_MOTES.max, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).fill(0), 4));
    const mat = new THREE.PointsMaterial({ map: moteTexture(), size: AIR_MOTES.size, transparent: true, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false; // 光點一直在動，不重算包圍球
    this.tints = AIR_MOTES.colors.map((c) => new THREE.Color(c));
    Object.assign(this, { model, next: 0, owed: 0, vel: new Float32Array(n * 3), ages: new Float32Array(n), lives: new Float32Array(n) });
    scene.add(this.points);
  }

  /** 直接放在場景上的物件，角色離場時要一起移除 */
  get roots() { return [this.points]; }

  /** 一顆光點，push 是額外的初速。看不到艾爾時不產生，才不會洩漏位置 */
  emit(x, y, z, push = null) {
    if (!this.model.visible) return;
    const i = this.next++ % AIR_MOTES.max, { position, color } = this.points.geometry.attributes, { drift, rise, life } = AIR_MOTES;
    const tint = this.tints[Math.floor(Math.random() * this.tints.length)];
    position.setXYZ(i, x, y, z);
    color.setXYZW(i, tint.r, tint.g, tint.b, 1);
    this.vel.set([jitter(drift) + (push?.x ?? 0), rise * (0.3 + Math.random()) + (push?.y ?? 0), jitter(drift) + (push?.z ?? 0)], i * 3);
    this.ages[i] = this.lives[i] = life[0] + Math.random() * (life[1] - life[0]);
  }

  /** 腳下往四周散開 */
  burst(pos, count = AIR_MOTES.burst) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, out = AIR_MOTES.speed * (0.4 + Math.random() * 0.6);
      this.emit(pos.x + Math.sin(a) * 0.25, pos.y + 0.1 + Math.random() * 0.3, pos.z + Math.cos(a) * 0.25, _v.set(Math.sin(a) * out, 0.3, Math.cos(a) * out));
    }
  }

  /** 從 from 到 to 沿路撒在身體的高度，每公尺 perMeter 顆 */
  trail(from, to, perMeter = AIR_MOTES.perMeter) {
    this.owed += from.distanceTo(to) * perMeter;
    for (; this.owed >= 1; this.owed--) {
      _v.lerpVectors(from, to, Math.random());
      this.emit(_v.x + jitter(0.25), _v.y + 0.15 + Math.random() * 1.3, _v.z + jitter(0.25));
    }
  }

  /** 從劍身飄出。rate 是每秒幾顆 */
  blade(rate, dt) {
    if (Math.random() >= rate * dt) return;
    this.model.userData.blade.localToWorld(_v.set(jitter(0.05), 0, 0.35 + Math.random() * 1.1));
    this.emit(_v.x, _v.y, _v.z);
  }

  update(dt) {
    const { position, color } = this.points.geometry.attributes, slow = Math.exp(-2.5 * dt);
    let alive = false;
    for (let i = 0; i < AIR_MOTES.max; i++) {
      if (this.ages[i] <= 0) continue;
      alive = true;
      this.ages[i] -= dt;
      position.setXYZ(i, position.getX(i) + this.vel[i * 3] * dt, position.getY(i) + this.vel[i * 3 + 1] * dt, position.getZ(i) + this.vel[i * 3 + 2] * dt);
      this.vel[i * 3] *= slow;
      this.vel[i * 3 + 2] *= slow;
      color.setW(i, Math.max(0, this.ages[i] / this.lives[i]));
    }
    this.points.visible = alive;
    position.needsUpdate = color.needsUpdate = true;
  }
}
