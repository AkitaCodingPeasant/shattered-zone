import * as THREE from 'three';
import { WAGON } from '../data/raidEvents.js';
import { angleDiff } from '../core/util.js';
import { playNoise } from '../core/audio.js';
import { buildCargoWagon } from './propArt.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const SCALE = 1.25;
const RADIUS = 1.35;   // 走路時會被推開的範圍（公尺）
const TURN = 1.4;      // 轉向速度（弧度／秒）
const REACH = 3.2;     // 多近可以撬

/** 把 pos 周圍 cells 個方向的格子變成矮掩體，回傳拿掉的函式；有人站著或不能放的格子跳過 */
export function solidify(raid, pos, offsets) {
  const { world } = raid, cells = new Set();
  for (const [dx, dz] of offsets) {
    const x = pos.x + dx, z = pos.z + dz, [cx, cz] = world.toCell(x, z);
    if (world.canRaiseCover(cx, cz)) cells.add(world.cellIndex(x, z));
  }
  if (!cells.size) return () => {};
  const saved = world.addTempCover([...cells]);
  return () => world.removeTempCover(saved);
}

/**
 * 事件的貨車：跟著押送的隊伍（owner，MarchGroup）的集合點走。打不壞；停下來一陣子後變成掩體。
 * 護衛都不在附近時，玩家可以按住 E 撬開，裡面的東西變成一般容器。
 */
export class CargoWagon {
  /** faction 押運的陣營，決定車上的布與旗；items() 撬開時產生貨物；label 名稱；onPry 開始撬時呼叫 */
  constructor(raid, pos, { faction, items, label = '貨車', onPry = null }) {
    this.raid = raid;
    this.pos = pos.clone();
    this.items = items;
    this.label = label;
    this.onPry = onPry;
    this.owner = null;
    this.opened = false;
    this.still = 0;
    this.noiseT = 0;
    this.unblock = null;
    this.seenPos = null; // 玩家最後看到它在哪裡
    this.mesh = buildCargoWagon(faction);
    this.mesh.scale.setScalar(SCALE);
    this.yaw = 0;
    this.mesh.visible = false;
    raid.scene.add(this.mesh);
    this.place();
  }

  /** 交給 group 押送，從貨車現在的位置出發 */
  giveTo(group) {
    this.owner = group;
    group.rally.copy(this.pos);
    group.wagon = this;
  }

  place() { this.mesh.position.copy(this.pos); this.mesh.rotation.y = this.yaw; }

  update(dt) {
    const { raid, owner } = this, moving = !this.opened && owner && flat(owner.rally, this.pos) > 1e-4;
    if (moving) {
      const d = flat(owner.rally, this.pos);
      this.release();
      this.pos.copy(owner.rally);
      const turn = angleDiff(this.yaw, owner.heading);
      this.yaw += Math.sign(turn) * Math.min(Math.abs(turn), TURN * dt);
      const { body, wheels, radius } = this.mesh.userData;
      for (const w of wheels) w.rotation.x += d / (radius * SCALE);
      body.position.y = Math.abs(Math.sin(raid.elapsed * 7)) * 0.015;
      this.place();
      this.still = 0;
    } else this.still += dt;
    const near = raid.actors.filter((a) => a.alive && flat(a.pos, this.pos) < RADIUS + a.radius && Math.abs(a.pos.y - this.pos.y) < 1.5);
    if (!this.unblock) {
      for (const a of near) {
        const dx = a.pos.x - this.pos.x, dz = a.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, push = Math.min(3 * dt, RADIUS + a.radius - d);
        raid.world.move(a.pos, (dx / d) * push, (dz / d) * push, a.radius);
      }
      if (this.still > WAGON.park && !near.length) this.unblock = solidify(raid, this.pos, [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]);
    }
    this.pryNoise(dt);
    this.updateVisibility();
  }

  release() { this.unblock?.(); this.unblock = null; }

  /** 撬車時的聲響會引來附近的敵人 */
  pryNoise(dt) {
    const { raid } = this;
    if (raid.interactions.holding?.ref !== this) { this.noiseT = 0; return; }
    if (this.noiseT <= 0) {
      this.noiseT = WAGON.every;
      playNoise({ vol: 0.4, from: 900, to: 220, dur: 0.16, q: 2 });
      playNoise({ vol: 0.25, from: 320, to: 120, dur: 0.28, q: 3 });
      raid.makeNoise(this.pos, WAGON.noise);
      this.onPry?.();
    }
    this.noiseT -= dt;
  }

  /** 在陰影裡移動的貨車看不到；看過之後沒動過就留在原地 */
  updateVisibility() {
    const { raid } = this, p = raid.player;
    const seen = !p.alive || this.inSight();
    if (seen) this.seenPos = this.pos.clone();
    this.mesh.visible = seen || !!(this.seenPos && flat(this.seenPos, this.pos) < 0.2);
  }

  /** 看得到車身中心或前後左右任何一邊。只看中心的話，車頭已經露出牆角了整台車還是不見 */
  inSight() {
    const { raid, pos } = this, seen = raid.groundSight(pos.y, raid.player.sight), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    return [[0, 0], [0.8, 0], [-0.8, 0], [0, 1.2], [0, -1.2]].some(([side, along]) => seen(pos.x + cos * side + sin * along, pos.z - sin * side + cos * along));
  }

  /** 附近還有沒有押車的人 */
  get guarded() { return !!this.owner?.units.some((e) => flat(e.pos, this.pos) < WAGON.guard); }

  /** 互動項目（格式見 interactions.js） */
  action() {
    if (this.opened) return null;
    const p = this.raid.player.pos, d = flat(p, this.pos);
    if (d > REACH || Math.abs(p.y - this.pos.y) > 1.2) return null;
    const { guarded } = this;
    return { ref: this, text: `撬開${this.label}`, note: guarded ? '護衛還在附近' : '', d, ok: !guarded, hold: WAGON.pry, fragile: true, run: () => this.open() };
  }

  open() {
    const { raid } = this;
    this.opened = true;
    this.owner = null;
    this.mesh.visible = true;
    const c = raid.addContainer('cargo', this.pos, this.items(), this.label, this.mesh);
    raid.openLoot(c);
  }

  /** 離場 */
  remove() {
    this.release();
    this.raid.scene.remove(this.mesh);
    this.mesh.traverse((o) => o.geometry?.dispose()); // 材質是全部道具共用的
    this.gone = true;
  }
}
