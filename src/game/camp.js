import * as THREE from 'three';
import { shuffle } from '../core/util.js';
import { buildProp } from './propArt.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const TENTS = 2;
const TENT_AT = [4.3, 5.2, 6]; // 帳篷離營火多遠，依序試（公尺）
const TENT_GAP = 3.8;          // 兩頂帳篷至少隔多遠
const SEAT_AT = [2.4, 3.1];    // 人圍著營火站的距離
const LEVEL = 0.05;            // 同一頂帳篷底下的高低差上限
const AWAY = 45;               // 人走了之後，玩家離多遠又看不到時才收掉

/**
 * 事件的營地：中間一堆營火，旁邊兩頂帳篷，門朝著火。附近太窄就少放幾頂。
 * 營火只擋路；帳篷是掩體。要在人進場前建好，seats 是圍著火的站位 [{ pos, look }]。
 */
export class Camp {
  constructor(raid, site) {
    this.raid = raid;
    this.meshes = [];
    this.saved = [];
    this.over = false; // 人走了，可以收掉
    const { world } = raid;
    this.pos = this.ground(site);
    this.put('campfire', this.pos, 0, [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]], false);
    const tents = [];
    const from = Math.random() * Math.PI * 2, turns = shuffle(Array.from({ length: 16 }, (_, i) => from + i * Math.PI / 8));
    for (const r of TENT_AT) for (const a of turns) {
      if (tents.length >= TENTS) break;
      const [x, z] = world.toCell(this.pos.x + Math.sin(a) * r, this.pos.z + Math.cos(a) * r), pos = world.cellCenter(x, z);
      if (!this.roomy(x, z) || tents.some((t) => flat(t, pos) < TENT_GAP)) continue;
      tents.push(pos);
      this.put('tent', pos, Math.atan2(this.pos.x - pos.x, this.pos.z - pos.z), [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => [i, j])), true);
    }
    this.seats = this.findSeats();
  }

  /** site 附近一塊 3×3 的平地，沒有就用 site */
  ground(site) {
    const { world } = this.raid, [sx, sz] = world.toCell(site.x, site.z);
    for (let r = 0; r <= 3; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) === r && this.level(sx + i, sz + j)) return world.cellCenter(sx + i, sz + j);
    }
    return site.clone();
  }

  /** 以 (x, z) 為中心的 3×3 格一樣高，而且都能放東西 */
  level(x, z) {
    const { world } = this.raid, h = world.cellHeight(x, z);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (!world.canRaiseCover(x + i, z + j) || Math.abs(world.cellHeight(x + i, z + j) - h) > LEVEL) return false;
    return true;
  }

  /** 放得下帳篷：地面平，四周留一圈可以走，也沒有壓到人 */
  roomy(x, z) {
    const { world, actors } = this.raid;
    if (!this.level(x, z) || Math.abs(world.cellHeight(x, z) - this.pos.y) > 1.1) return false;
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (world.isSolid(x + i, z + j)) return false;
    const pos = world.cellCenter(x, z);
    return !actors.some((a) => a.alive && flat(a.pos, pos) < 3);
  }

  put(kind, pos, yaw, cells, cover) {
    const { world, scene } = this.raid, [x, z] = world.toCell(pos.x, pos.z), mesh = buildProp(kind);
    mesh.position.copy(pos);
    mesh.rotation.y = yaw;
    scene.add(mesh);
    this.meshes.push(mesh);
    this.saved.push(world.addTempCover(cells.filter(([i, j]) => world.canRaiseCover(x + i, z + j)).map(([i, j]) => (z + j) * world.W + x + i), cover));
  }

  /** 圍著營火平均分開的六個位置 */
  findSeats() {
    const { world } = this.raid, seats = [];
    for (const r of SEAT_AT) for (let k = 0; k < 6; k++) {
      const a = (k + (r === SEAT_AT[0] ? 0 : 0.5)) * Math.PI / 3, pos = new THREE.Vector3(this.pos.x + Math.sin(a) * r, 0, this.pos.z + Math.cos(a) * r);
      pos.y = world.heightAt(pos.x, pos.z);
      if (Math.abs(pos.y - this.pos.y) < 0.6 && world.standable(pos, 0.45) && world.connected(this.raid.spawnPos, pos)) seats.push({ pos, look: a + Math.PI });
    }
    return seats;
  }

  /** 每人站一個位置，面向營火；位置不夠的人照一般隊形 */
  settle(group) { group.members.forEach((e, i) => { const seat = this.seats[i]; if (seat) e.slotAt = { ...seat, group, until: Infinity }; }); }

  /** 拔營：人離開，帳篷等玩家看不到再收 */
  strike(group) {
    for (const e of group?.members ?? []) e.slotAt = null;
    this.over = true;
  }

  /** 收掉了回傳 true */
  update(clear) {
    if (!this.over || !clear(this.pos, AWAY)) return false;
    const { world, scene } = this.raid;
    for (const saved of this.saved) world.removeTempCover(saved);
    for (const mesh of this.meshes) {
      scene.remove(mesh);
      mesh.traverse((o) => o.geometry?.dispose()); // 材質是共用的
    }
    return true;
  }
}
