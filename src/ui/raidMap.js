import * as THREE from 'three';
import { CELL, TRANSIT_COLOR } from '../config.js';
import { drawMapBase } from './mapDraw.js';

const SHOW_TIME = 5;      // 按一下 M，小地圖顯示幾秒
const DOUBLE_TAP = 0.3;   // 兩次按下相隔幾秒內算連按
const MINI_SCALE = 2;     // 小地圖每格幾像素
const FULL_FIT = [0.94, 0.88]; // 大地圖最多占畫面寬、高的比例（和 style.css 的 #fullmap 一致）

const _white = new THREE.Color(0xffffff);
const $ = (id) => document.getElementById(id);

/** 戰局地圖：按 M 短暫顯示左上角小地圖，連按兩下開全螢幕大地圖（再按 M 或 Esc 關閉） */
export class RaidMap {
  constructor() {
    this.hud = $('hud');
    this.mini = $('minimap');
    this.fullBox = $('fullmap');
    this.fullCanvas = this.fullBox.querySelector('canvas');
  }

  bind(raid) {
    this.raid = raid;
    this.miniT = 0;       // 小地圖還要顯示幾秒
    this.sinceTap = Infinity;
    this.full = false;
    this.refresh();
    this.sync();
  }

  /** 地圖本身變了（例如門打開）：重畫底圖 */
  refresh() {
    this.miniBase = drawMapBase(this.raid.world.map, MINI_SCALE);
    this.fullBase = null; // 打開大地圖時才畫
  }

  /** 關閉大地圖，回傳原本是不是開著 */
  close() {
    const was = this.full;
    this.full = false;
    this.sync();
    return was;
  }

  update(dt) {
    const { raid } = this;
    this.miniT = Math.max(0, this.miniT - dt);
    this.sinceTap += dt;
    if (raid.invOpen || !raid.player.alive) this.full = false;
    // 劇情地圖沒有地圖可看
    else if (raid.input.wasPressed('KeyM') && !raid.mapInfo.story) this.tap();
    this.sync();
    if (this.full) this.draw(this.fullCanvas, this.openBase(), this.fullScale, true);
    else if (this.miniT > 0) this.draw(this.mini, this.miniBase, MINI_SCALE);
  }

  tap() {
    if (this.full) { this.full = false; this.sinceTap = Infinity; return; }
    if (this.sinceTap <= DOUBLE_TAP) {
      this.full = true;
      this.miniT = 0;
      this.sinceTap = Infinity;
      return;
    }
    this.miniT = SHOW_TIME;
    this.sinceTap = 0;
  }

  sync() {
    this.hud.classList.toggle('map-on', this.miniT > 0);
    this.fullBox.classList.toggle('on', this.full);
  }

  /** 大地圖的底圖：依畫面大小決定每格幾像素，字才清楚 */
  openBase() {
    const { map } = this.raid.world;
    const scale = Math.max(MINI_SCALE, Math.ceil(Math.min(innerWidth * FULL_FIT[0] / map.W, innerHeight * FULL_FIT[1] / map.H)));
    if (!this.fullBase || this.fullScale !== scale) {
      this.fullScale = scale;
      this.fullBase = drawMapBase(map, scale, { fontSize: 17 });
    }
    return this.fullBase;
  }

  draw(canvas, base, scale, labels = false) {
    const r = this.raid;
    if (canvas.width !== base.width || canvas.height !== base.height) { canvas.width = base.width; canvas.height = base.height; }
    const c = canvas.getContext('2d');
    const k = scale / CELL;
    const dot = (pos, radius) => { c.beginPath(); c.arc(pos.x * k, pos.z * k, radius, 0, Math.PI * 2); c.fill(); };
    c.drawImage(base, 0, 0);
    c.font = 'bold 16px system-ui, sans-serif';
    c.textAlign = 'center';
    for (const ex of r.extracts) {
      if (ex.closed) continue;
      c.fillStyle = ex.to ? TRANSIT_COLOR : '#5dff8a';
      dot(ex.pos, 8);
      if (!labels) continue;
      // 靠邊的名稱往內移，不超出地圖
      const half = c.measureText(ex.name).width / 2 + 6;
      const x = Math.max(half, Math.min(canvas.width - half, ex.pos.x * k));
      const y = ex.pos.z * k + (ex.pos.z * k > canvas.height - 32 ? -14 : 26);
      c.lineWidth = 4;
      c.strokeStyle = '#20242a';
      c.strokeText(ex.name, x, y);
      c.fillText(ex.name, x, y);
    }
    // 任務地點：金色虛線圈；特殊行動：橘色虛線圈
    c.lineWidth = 2;
    c.setLineDash([5, 4]);
    for (const [color, zones] of [['#ffd27a', r.quests?.zones()], ['#ff8a3c', r.operations?.zones()]]) {
      c.strokeStyle = color;
      for (const z of zones ?? []) {
        c.beginPath(); c.arc(z.pos.x * k, z.pos.z * k, Math.max(10, z.r * k * 2), 0, Math.PI * 2); c.stroke();
      }
    }
    c.setLineDash([]);
    // 敵人用陣營顏色（調亮一點，在暗色地圖上看得清楚）
    for (const e of r.enemies) {
      if (e.dead || !e.mesh.visible) continue;
      c.fillStyle = e.mapColor ??= '#' + new THREE.Color(e.f.color).lerp(_white, 0.35).getHexString();
      dot(e.pos, 4);
    }
    const p = r.player;
    c.fillStyle = c.strokeStyle = '#5fb0ff';
    dot(p.pos, 5);
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(p.pos.x * k, p.pos.z * k);
    c.lineTo((p.pos.x + Math.sin(p.yaw) * 6) * k, (p.pos.z + Math.cos(p.yaw) * 6) * k);
    c.stroke();
  }
}
