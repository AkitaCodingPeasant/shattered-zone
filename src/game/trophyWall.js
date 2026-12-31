import * as THREE from 'three';
import { ACHIEVEMENTS } from '../data/achievements.js';
import { TROPHY_WALL } from '../data/hideout.js';

const SIZE = 0.17;  // 牌子的半徑（公尺）
const THICK = 0.05;
const MARGIN = 0.3; // 板面邊緣留多寬
const COLORS = [0x3a3632, 0xb06a38, 0xc9d2d8, 0xf0b93c].map((c) => new THREE.Color(c)); // 未達成、銅、銀、金

/** 每一類的牌子形狀，和清單的標記相同（style.css 的 .ach） */
const SHAPES = {
  boss: [[0, 1], [1, 0], [0, -1], [-1, 0]],
  career: Array.from({ length: 20 }, (_, i) => [Math.sin(i * Math.PI / 10) * 0.95, Math.cos(i * Math.PI / 10) * 0.95]),
  journey: [[-0.85, 0.95], [0.85, 0.95], [0.85, -0.25], [0, -1], [-0.85, -0.25]],
  challenge: Array.from({ length: 6 }, (_, i) => [Math.cos(i * Math.PI / 3), Math.sin(i * Math.PI / 3)]),
  secret: [[0, 1], [0.95, -0.8], [-0.95, -0.8]],
};

/** 藏身處的戰績牆：一個成就一塊牌子，顏色是等級 */
export class TrophyWall {
  constructor(scene, heightAt) {
    const { x, y, h, tilt, cols, step } = TROPHY_WALL;
    const rows = Math.ceil(ACHIEVEMENTS.length / cols);
    const W = (cols - 1) * step + SIZE * 2 + MARGIN, H = (rows - 1) * step + SIZE * 2 + MARGIN;
    this.root = new THREE.Group();
    this.root.position.set(x, heightAt(x, y) + h, y);
    this.root.rotation.x = -tilt;
    scene.add(this.root);
    this.owned = []; // 要釋放的幾何與材質
    const own = (o) => { this.owned.push(o); return o; };
    const add = (w, hh, d, color, px, py, pz) => {
      const mesh = new THREE.Mesh(own(new THREE.BoxGeometry(w, hh, d)), own(new THREE.MeshStandardMaterial({ color, roughness: 0.9 })));
      mesh.position.set(px, py, pz);
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
    };
    add(W, H, 0.06, 0x8a6f4e, 0, 0, 0);
    for (const s of [-1, 1]) {
      add(W + 0.16, 0.08, 0.12, 0x4a3524, 0, s * (H / 2 + 0.04), 0.01);
      add(0.08, H, 0.12, 0x4a3524, s * (W / 2 + 0.04), 0, 0.01);
    }
    const at = new THREE.Matrix4();
    this.plaqueMat = own(new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.15 }));
    this.sets = Object.entries(SHAPES).map(([group, points]) => {
      const list = ACHIEVEMENTS.filter((a) => a.group === group);
      const shape = new THREE.Shape(points.map(([px, py]) => new THREE.Vector2(px * SIZE, py * SIZE)));
      const geo = own(new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1 }));
      const mesh = new THREE.InstancedMesh(geo, this.plaqueMat, list.length);
      list.forEach((a, i) => {
        const n = ACHIEVEMENTS.indexOf(a), row = Math.floor(n / cols);
        const inRow = Math.min(cols, ACHIEVEMENTS.length - row * cols);
        mesh.setMatrixAt(i, at.makeTranslation((n % cols - (inRow - 1) / 2) * step, ((rows - 1) / 2 - row) * step, 0.04));
        mesh.setColorAt(i, COLORS[0]);
      });
      mesh.castShadow = true;
      this.root.add(mesh);
      return { list, mesh };
    });
    this.done = 0;
  }

  /** levels：save.achievements.levels。單次成就達成就是金色 */
  set(levels) {
    this.done = ACHIEVEMENTS.filter((a) => levels[a.id]).length;
    for (const { list, mesh } of this.sets) {
      list.forEach((a, i) => { const n = levels[a.id] ?? 0; mesh.setColorAt(i, COLORS[n && !a.tiers ? 3 : n]); });
      mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh } of this.sets) mesh.dispose();
    for (const o of this.owned) o.dispose();
    this.root.removeFromParent();
  }
}
