import * as THREE from 'three';
import { CELL } from '../config.js';
import { drawDistricts, drawMapBase, NAME_SIZE } from './mapDraw.js';
import { MapInk } from './mapInk.js';

const SHOW_TIME = 5;      // 按一下 M，小地圖顯示幾秒
const DOUBLE_TAP = 0.3;   // 兩次按下相隔幾秒內算連按
const MINI_SCALE = 2;     // 小地圖每格幾像素
const MINI_WIDTH = 280;   // 小地圖在畫面上的寬（和 style.css 的 #minimap 一致）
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
    this.ink = new MapInk(); // 手繪的標記
    this.fullBox.querySelector('p').textContent = raid.travel ? '左鍵點地圖順移 · M 關閉地圖' : 'M 關閉地圖';
    $('sim-hint').classList.toggle('hidden', !raid.travel);
    if (raid.travel) $('sim-hint').textContent = `連按 M 點地圖順移${raid.event.kind === 'level' ? '' : '　T 到事件旁'}${raid.event.fastRun ? '　Shift 快速奔跑' : ''}`;
    this.refresh();
    this.sync();
  }

  /** 地圖本身變了（例如門打開）：重畫底圖 */
  refresh() {
    this.miniBase = drawMapBase(this.raid.world.map, MINI_SCALE, { names: false });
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
    this.ink.time += dt;
    if (raid.invOpen || !raid.player.alive) this.full = false;
    // 劇情地圖沒有地圖可看，模擬器除外（要用來順移）
    else if (raid.input.wasPressed('KeyM') && (!raid.mapInfo.story || raid.travel)) this.tap();
    this.sync();
    if (this.full) this.draw(this.fullCanvas, this.openBase(), this.fullScale, true);
    else if (this.miniT > 0) this.draw(this.mini, this.miniBase, MINI_SCALE);
  }

  /** 大地圖上畫面座標 (px, py) 對應的地圖位置（公尺），在地圖外回傳 null */
  pointAt(px, py) {
    const box = this.fullCanvas.getBoundingClientRect(), { map } = this.raid.world;
    const x = (px - box.left) / box.width, z = (py - box.top) / box.height;
    return x >= 0 && x < 1 && z >= 0 && z < 1 ? { x: x * map.W * CELL, z: z * map.H * CELL } : null;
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
      this.fullBase = drawMapBase(map, scale, { names: false });
    }
    return this.fullBase;
  }

  /** 玩家的墓碑：圓頂的石碑 */
  tombstone(c, x, y) {
    c.fillStyle = '#e8e6dc';
    c.strokeStyle = '#20242a';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(x - 6, y + 8);
    c.lineTo(x - 6, y - 2);
    c.arc(x, y - 2, 6, Math.PI, 0);
    c.lineTo(x + 6, y + 8);
    c.closePath();
    c.fill();
    c.stroke();
  }

  draw(canvas, base, scale, labels = false) {
    const r = this.raid;
    if (canvas.width !== base.width || canvas.height !== base.height) { canvas.width = base.width; canvas.height = base.height; }
    const c = canvas.getContext('2d');
    const k = scale / CELL;
    const dot = (pos, radius) => { c.beginPath(); c.arc(pos.x * k, pos.z * k, radius, 0, Math.PI * 2); c.fill(); };
    c.drawImage(base, 0, 0);
    // 標記的大小照畫面上看到的算，不受地圖大小影響
    const shown = labels ? Math.min(innerWidth * FULL_FIT[0], innerHeight * FULL_FIT[1] * canvas.width / canvas.height, canvas.width) : MINI_WIDTH;
    this.ink.draw(c, k, canvas.width / shown, r, labels);
    drawDistricts(c, r.world.map, scale, labels ? NAME_SIZE : undefined);
    if (r.grave) this.tombstone(c, r.grave.pos.x * k, r.grave.pos.z * k);
    // 不畫敵人，只畫看得到的隊友，用陣營顏色（調亮一點，在暗色地圖上看得清楚）
    for (const e of r.enemies) {
      if (e.dead || !e.mesh.visible || !r.isMate(e)) continue;
      c.fillStyle = e.mapColor ??= '#' + new THREE.Color(e.f.color).lerp(_white, 0.35).getHexString();
      dot(e.pos, 4);
    }
    // 模擬器：游標指到的順移落點
    const spot = labels && r.travel?.spot;
    if (spot) {
      c.fillStyle = 'rgba(95,176,255,.35)';
      c.strokeStyle = '#ffffff';
      c.lineWidth = 3;
      c.beginPath(); c.arc(spot.x * k, spot.z * k, 12, 0, Math.PI * 2); c.fill(); c.stroke();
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
