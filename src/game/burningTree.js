import * as THREE from 'three';
import { CELL } from '../config.js';
import { playNoise, playTone } from '../core/audio.js';
import { buildBurningTree } from './propArt.js';

const FALL = 1.1;    // 燒垮要幾秒
const CLEAR = 0.45;  // 燒到幾成就能走過去
const ASH = 0.14;    // 燒完剩下的高度（倍率）
const SPARK_GAP = 2; // 燒垮時每隔幾公尺噴一處火星
const _p = new THREE.Vector3();

/** 橫在路上燒著的倒木：擋路、不擋視線，burn() 之後燒垮讓開。area：[x, y, 寬, 深]（格） */
export class BurningTree {
  constructor(raid, area) {
    const [x, y, w, h] = area, { world } = raid, cells = [];
    this.raid = raid;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (world.canRaiseCover(i, j)) cells.push(j * world.W + i);
    this.saved = world.addTempCover(cells);
    this.upright = h > w;
    this.length = Math.max(w, h) * CELL;
    this.mesh = buildBurningTree(this.length);
    this.mesh.position.set((x + w / 2) * CELL, world.cellHeight(x + (w >> 1), y + (h >> 1)), (y + h / 2) * CELL);
    this.mesh.rotation.y = this.upright ? Math.PI / 2 : 0;
    raid.scene.add(this.mesh);
    this.t = -1; // 燒垮了幾秒，-1 = 還擋著
    this.clock = 0;
  }

  burn() {
    if (this.t >= 0) return;
    this.t = 0;
    playNoise({ vol: 0.3, from: 900, to: 110, dur: 0.9, type: 'lowpass' });
    playTone(70, 0.4, 0.22, 'sine');
    const { mesh, raid } = this;
    for (let d = -this.length / 2 + 0.5; d < this.length / 2; d += SPARK_GAP) {
      _p.copy(mesh.position).add({ x: this.upright ? 0 : d, y: 0.5, z: this.upright ? d : 0 });
      raid.effects.spray(_p, { count: 7, color: 0xff8a2a, speed: 4, width: 0.07, life: 0.6 });
      raid.effects.dust(_p);
    }
  }

  update(dt) {
    const { flames, glow } = this.mesh.userData;
    if (this.t >= FALL) return;
    this.clock += dt;
    const flicker = 1 + Math.sin(this.clock * 9) * 0.07 + Math.sin(this.clock * 23) * 0.05;
    if (this.t < 0) { flames.scale.y = flicker; return; }
    this.t += dt;
    const k = Math.min(1, this.t / FALL);
    this.mesh.scale.y = 1 + (ASH - 1) * k * k;
    flames.scale.y = flicker * (1 - k);
    glow.scale.setScalar(1 - k * 0.5);
    if (k >= 1) flames.visible = glow.visible = false;
    if (k >= CLEAR && this.saved) {
      this.raid.world.removeTempCover(this.saved);
      this.saved = null;
    }
  }
}
