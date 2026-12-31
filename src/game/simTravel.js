import { SIM_TRAVEL as T } from '../data/eventSim.js';
import { playWhoosh } from '../core/audio.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const SKY = 1000; // 從這麼高往下找，橋面優先於橋下

/** 特殊事件模擬器的移動工具：大地圖上點一下就順移過去，按 T 到進行中的事件旁邊。只有模擬器的戰局才會建立 */
export class SimTravel {
  constructor(raid) {
    this.raid = raid;
    this.spot = null; // 大地圖上游標指到的落點
    this.last = null; // 上次按 T 去的事件位置
  }

  /** 在玩家更新之前呼叫。大地圖開著時，滑鼠只用來選落點 */
  update(input) {
    const { raid } = this, { map } = raid.ui;
    this.spot = null;
    if (!raid.player.alive || raid.invOpen) return;
    if (map.full) {
      const at = map.pointAt(input.mouse.x, input.mouse.y);
      this.spot = at && this.landing(at.x, at.z);
      const click = input.wasPressed('Mouse0');
      input.mouse.down = input.mouse.aim = false;
      input.pressed.delete('Mouse0');
      input.pressed.delete('Mouse2');
      if (click && this.spot) { this.jump(this.spot); map.close(); }
    } else if (input.wasPressed('KeyT')) this.nextEvent();
  }

  /** 走得通的區域各有幾格，太小的是屋頂、石頭頂端之類的死角 */
  get sizes() {
    if (this._sizes) return this._sizes;
    this._sizes = new Map();
    for (const id of this.raid.world.regions) if (id >= 0) this._sizes.set(id, (this._sizes.get(id) ?? 0) + 1);
    return this._sizes;
  }

  /** (x, z) 公尺最近的可站位置 */
  landing(x, z) {
    const { world, player } = this.raid, [cx, cz] = world.toCell(x, z);
    let best = null, gap = Infinity;
    for (let r = 0; r <= T.reach && r - 1 < gap; r++) {
      for (let oz = -r; oz <= r; oz++) for (let ox = -r; ox <= r; ox += Math.abs(oz) === r ? 1 : 2 * r || 1) {
        const d = Math.hypot(ox, oz);
        if (d >= gap || !world.inBounds(cx + ox, cz + oz)) continue;
        const c = world.cellCenter(cx + ox, cz + oz), node = world.nearestLayer(c.x, c.z, SKY);
        if (node < 0 || world.solid[node] || !(this.sizes.get(world.regions[node]) >= T.room)) continue;
        const pos = world.navPoint(node);
        if (world.standable(pos, player.radius)) { best = pos; gap = d; }
      }
    }
    return best;
  }

  /** 進行中的事件現在在哪裡，靠得很近的只算一個 */
  targets() {
    const { events, operations } = this.raid, out = [];
    const add = (pos) => { if (pos && !out.some((o) => flat(o, pos) < T.apart)) out.push({ x: pos.x, z: pos.z }); };
    const spots = (marks) => {
      const exact = marks.filter((m) => m.type === 'wagon' || m.type === 'troops');
      for (const m of exact.length ? exact : marks) add(m.type === 'band' ? { x: m.x, z: (m.from + m.to) / 2 } : m.pos ?? m.points?.[0]);
      return marks.length > 0;
    };
    const run = events?.run;
    // 封閉的撤離點與渡鴉不標在地圖上，改用撤離點或他們本人的位置
    if (run && !spots(run.kind.marks?.(run.live) ?? [])) {
      add(run.kind.exit?.pos);
      for (const e of events.visitors) if (e.alive) add(e.pos);
    }
    for (const { kind } of events?.local.active ?? []) {
      const lead = kind.squad?.leader;
      if (lead?.alive) add(lead.pos); else if (!spots(kind.marks())) add(kind.site);
    }
    const c = operations?.run?.c;
    if (c) add(c.unit?.alive ? c.unit.pos : c.pos);
    else for (const s of operations?.spots ?? []) if (!s.used) add(s.pos);
    return out;
  }

  /** 到下一個事件的外圍，從比較遠的方向看得到它、旁邊沒有敵人的地方 */
  nextEvent() {
    const { raid } = this, all = this.targets();
    const far = all.filter((o) => flat(o, raid.player.pos) > T.ring[1] + 5);
    if (!far.length) { raid.ui.message(all.length ? '事件就在附近' : '現在沒有進行中的事件', '#ffd27a'); return; }
    // 從上次去的那一個往後輪
    const from = this.last ? all.findIndex((o) => flat(o, this.last) < T.apart) : -1;
    const goal = [...all.slice(from + 1), ...all.slice(0, from + 1)].find((o) => far.includes(o));
    const spot = this.beside(goal);
    if (!spot) { raid.ui.message('事件附近沒有能站的地方', '#ff8a6a'); return; }
    this.last = goal;
    this.jump(spot, goal);
  }

  beside(goal) {
    const { world, enemies } = this.raid, floor = this.landing(goal.x, goal.z);
    if (!floor) return null;
    const foes = enemies.filter((e) => e.alive && !this.follows(e) && flat(e.pos, goal) < T.ring[1] + T.quiet);
    let best = null, top = -Infinity;
    for (const r of T.ring) for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, pos = this.landing(goal.x + Math.sin(a) * r, goal.z + Math.cos(a) * r);
      if (!pos || flat(pos, goal) < T.ring[0] / 2) continue;
      const score = (world.hasSightLOS(pos.x, pos.z, floor.x, floor.z, pos.y, floor.y) ? 4 : 0) + (world.connected(pos, floor) ? 2 : 0)
        + (foes.some((e) => flat(e.pos, pos) < T.quiet) ? 0 : 3) + Math.random();
      if (score > top) { top = score; best = pos; }
    }
    return best;
  }

  /** 跟著玩家走的人：同行的熟人、自己召喚的 */
  follows(e) { return e.alive && (e.summoner === this.raid.player || !!e.squad?.joined); }

  /** 順移到 pos，放下手上的事；look 是到了之後面向哪裡 */
  jump(pos, look = null) {
    const { raid } = this, { player: p, world } = raid;
    if (p.airborne) return; // 跳躍中，落地再說
    raid.interactions.interrupt();
    p.weapon?.cancel();
    p.skill.act = null;
    Object.assign(p, { heal: null, spell: null, parry: null, engravePending: 0, skillBuffer: 0, aimK: 0 });
    for (let i = raid.projectiles.length - 1; i >= 0; i--) {
      const shot = raid.projectiles[i];
      if (flat(shot, p.pos) > T.arrows) continue;
      raid.scene.remove(shot.mesh);
      raid.projectiles.splice(i, 1);
    }
    const crew = raid.enemies.filter((e) => this.follows(e));
    this.place(p, pos);
    if (look) p.yaw = Math.atan2(look.x - pos.x, look.z - pos.z);
    for (const e of crew) {
      this.place(e, world.randomFloorNear(pos, 3) ?? pos);
      e.path = [];
      e.repathT = 0;
    }
    raid.camFocus.copy(p.pos);
    playWhoosh(0.45);
  }

  place(actor, pos) {
    actor.pos.copy(pos);
    actor.drawY = pos.y;
  }
}
