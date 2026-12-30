import { CELL } from '../config.js';
import { AMBIENCE as A } from '../data/ambience.js';
import { isDay } from '../data/dayCycle.js';
import { TERRAIN, LEVEL_H } from '../data/terrain.js';
import { setAmbience } from '../core/audio.js';

const BODY = 1.6; // 火源的半徑（公尺），含對角
const SOFT = new Set([TERRAIN.earth, TERRAIN.garden]);

/** 依玩家周圍的地形、火堆與時刻，決定每種環境音多大聲（data/ambience.js） */
export class Ambience {
  constructor(raid) {
    this.raid = raid;
    this.wait = 0;
    this.fires = raid.world.map.props.filter((p) => A.fire.kinds.includes(p.kind));
  }

  update(dt) {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = A.every;
    const { raid } = this, { world, mapInfo, view } = raid, { map } = world, { pos } = raid.player;
    const inside = raid.indoorCells[world.cellIndex(pos.x, pos.z)] === 1, open = inside ? A.indoor : 1;
    const cx = pos.x / CELL, cz = pos.z / CELL, right = [Math.cos(view.yaw), -Math.sin(view.yaw)];
    const side = (dx, dz) => A.pan * Math.max(-1, Math.min(1, (dx * right[0] + dz * right[1]) / (Math.hypot(dx, dz) + 3)));

    // 水：越近越大聲，偏向水多的那一側
    const reach = Math.ceil(A.water.range / CELL);
    let near = Infinity, water = 0, cells = 0, wx = 0, wz = 0, soft = 0, ground = 0;
    for (let z = Math.floor(cz) - reach; z <= cz + reach; z++) {
      for (let x = Math.floor(cx) - reach; x <= cx + reach; x++) {
        if (x < 0 || z < 0 || x >= map.W || z >= map.H) continue;
        const dx = (x + 0.5 - cx) * CELL, dz = (z + 0.5 - cz) * CELL, d = Math.hypot(dx, dz), floor = map.floor[z * map.W + x];
        if (d > A.water.range) continue;
        cells++;
        if (d < A.crickets.range) { ground++; if (SOFT.has(floor)) soft++; }
        if (floor !== TERRAIN.water) continue;
        water++;
        wx += dx; wz += dz;
        near = Math.min(near, d);
      }
    }
    const wet = near < Infinity ? (1 - near / A.water.range) ** 1.5 * Math.min(1, 0.35 + water / cells * 4) * open : 0;
    const sea = water / Math.max(1, cells) > A.water.wide, wetPan = side(wx, wz);

    let fire = 0, firePan = 0;
    for (const p of this.fires) {
      const dx = (p.cx - cx) * CELL, dz = (p.cz - cz) * CELL, d = Math.hypot(dx, dz), v = Math.max(0, 1 - d / A.fire.range) ** 1.4;
      const k = Math.max(0, 1 - BODY / Math.max(d, BODY)); // 爐灶自己就擋視線，只查到它的外緣
      if (v > fire && world.hasLOS(pos.x, pos.z, pos.x + dx * k, pos.z + dz * k, pos.y)) { fire = v; firePan = side(dx, dz); }
    }
    const night = raid.clock != null ? !isDay(raid.clock) : !!mapInfo.night;
    const under = !!mapInfo.indoor; // 整張地圖都在地底（藏身處）：聽不到外面
    setAmbience({
      wind: [under ? 0 : Math.min(A.wind.max, A.wind.base + A.wind.perLevel * Math.max(0, pos.y / LEVEL_H)) * open, 0],
      stream: [sea ? 0 : wet, wetPan],
      waves: [sea ? wet : 0, wetPan],
      fire: [fire, firePan],
      crickets: [night && !under ? soft / Math.max(1, ground) * open : 0, 0],
    });
  }

  dispose() { setAmbience(null); }
}
