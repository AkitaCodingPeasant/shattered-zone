import * as THREE from 'three';
import { CELL } from '../config.js';
import { ARENA_CENTER, ARENA_GATES, ARENA_TEAMS } from '../data/arena.js';

// 競技場的觀眾、隊伍旗幟與腳下的隊伍光圈。看台本身是地圖的一部分。
const SHIRTS = [0x8a6a4a, 0x6f7f5a, 0x7a5a6a, 0x5a6a80, 0xa08858, 0x8a4a3a, 0x9a9484, 0x4f5a50];
const SKINS = [0xe8bc94, 0xd6a478, 0xb98058, 0xf0cca8];
const SEAT_CHANCE = 0.42;
const CALM = 0.05, HOP = 0.45; // 平常晃動、歡呼跳起的高度（公尺）

/** 看台上的觀眾，teams 是出場的隊伍：兩組 InstancedMesh（身體、頭），cheer() 時跳起來 */
export class ArenaCrowd {
  constructor(raid, teams) {
    const { W, H, top, floor, wallType } = raid.world.map;
    const spot = raid.world.map.playerSpawns[0];
    const inside = raid.world.cellCenter(Math.floor(spot[0]), Math.floor(spot[1]));
    this.seats = [];
    for (let y = 1; y < H - 1; y++) {
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (wallType[i] || top[i] < 3 || Math.random() > SEAT_CHANCE) continue;
        const at = raid.world.cellCenter(x, y);
        if (raid.world.connected(inside, at)) continue;
        this.seats.push({ x: at.x + (Math.random() - 0.5) * 0.3, y: at.y, z: at.z + (Math.random() - 0.5) * 0.3, phase: Math.random() * Math.PI * 2, eager: 0.4 + Math.random() * 0.6 });
      }
    }
    const n = this.seats.length;
    this.body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.27, 0.42, 3, 8), new THREE.MeshStandardMaterial({ roughness: 0.95 }), n);
    this.head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n);
    const color = new THREE.Color();
    // 觀眾穿著附近那一隊的顏色助陣，其餘穿便服
    this.seats.forEach((s, i) => {
      const near = teams.reduce((a, b) => (gap(s, a) < gap(s, b) ? a : b));
      color.set(gap(s, near) < 13 && Math.random() < 0.6 ? near.color : SHIRTS[Math.floor(Math.random() * SHIRTS.length)]);
      this.body.setColorAt(i, color);
      this.head.setColorAt(i, color.set(SKINS[Math.floor(Math.random() * SKINS.length)]));
    });
    for (const m of [this.body, this.head]) { m.frustumCulled = false; raid.scene.add(m); }
    this.excite = 0;
    this.time = 0;
    this.matrix = new THREE.Matrix4();
    this.update(0);
  }

  cheer(k) { this.excite = Math.min(1, Math.max(this.excite, k)); }

  update(dt) {
    this.time += dt;
    this.excite = Math.max(0, this.excite - dt * 0.45);
    const { matrix, time, excite } = this;
    this.seats.forEach((s, i) => {
      const hop = Math.abs(Math.sin(time * 7 + s.phase)) * HOP * excite * s.eager + Math.sin(time * 1.6 + s.phase) * CALM;
      this.body.setMatrixAt(i, matrix.makeTranslation(s.x, s.y + 0.5 + hop, s.z));
      this.head.setMatrixAt(i, matrix.makeTranslation(s.x, s.y + 1.15 + hop, s.z));
    });
    this.body.instanceMatrix.needsUpdate = this.head.instanceMatrix.needsUpdate = true;
  }
}

const gap = (s, { at }) => Math.hypot(s.x - (at[0] + 0.5) * CELL, s.z - (at[1] + 0.5) * CELL);

/** 入口兩側的隊伍長旗，掛在朝場內的牆面上；沒人用的入口掛灰旗 */
export function hangBanners(raid, teams) {
  const cloth = new THREE.BoxGeometry(1.3, 1.9, 0.06), tail = new THREE.ConeGeometry(0.65, 0.5, 4), rod = new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6).rotateZ(Math.PI / 2);
  const wood = new THREE.MeshStandardMaterial({ color: 0x5a4230, roughness: 0.9 });
  const root = new THREE.Group();
  ARENA_GATES.forEach(({ at, inward: [ix, iz] }, n) => {
    const mat = new THREE.MeshStandardMaterial({ color: teams[n]?.color ?? 0x6a675f, roughness: 0.9 });
    for (const side of [-5.5, -8.5, 5.5, 8.5]) {
      const flag = new THREE.Group();
      const drape = new THREE.Mesh(cloth, mat), tip = new THREE.Mesh(tail, mat), bar = new THREE.Mesh(rod, wood);
      drape.position.y = 1.45;
      tip.position.y = 0.4; tip.rotation.set(Math.PI, 0, 0); tip.scale.z = 0.07;
      bar.position.y = 2.42;
      flag.add(drape, tip, bar);
      flag.position.set((at[0] + 0.5 - ix * 0.42 - iz * side) * CELL, 0, (at[1] + 0.5 - iz * 0.42 + ix * side) * CELL);
      flag.rotation.y = Math.atan2(ix, iz);
      root.add(flag);
    }
  });
  raid.scene.add(root);
}

const ringGeo = new THREE.RingGeometry(0.62, 0.78, 32).rotateX(-Math.PI / 2);
ringGeo.userData.shared = true;

/** 腳下的隊伍光圈 */
export function makeTeamRing(team) {
  const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: ARENA_TEAMS[team].color, transparent: true, opacity: 0.85, depthWrite: false }));
  ring.renderOrder = 2;
  return ring;
}

export const arenaCenter = (y = 0) => new THREE.Vector3((ARENA_CENTER[0] + 0.5) * CELL, y, (ARENA_CENTER[1] + 0.5) * CELL);
