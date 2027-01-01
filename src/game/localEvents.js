import { CELL } from '../config.js';
import { LOCAL, LOCAL_EVENTS, LOCAL_MAPS } from '../data/localEvents.js';
import { playTone } from '../core/audio.js';
import { pick, rand, randInt } from '../core/util.js';
import { LOCAL_KINDS } from './localEventKinds.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const TRIES = 300;     // 找地點時最多試幾個格子
const RETRY = 15;      // 找不到地點時隔多久再試（秒）
const QUIET = 28;      // 盡量選這個距離內沒有別人的地方（公尺）
const FLATNESS = 1.2;  // 空地的高低差上限（公尺）
const HINT_COLOR = { danger: '#ff8a6a', chance: '#ffd27a' };

/** 兩聲很輕的提示音 */
function chime() {
  playTone(660, 0.18, 0.05, 'sine');
  setTimeout(() => playTone(880, 0.26, 0.045, 'sine'), 130);
}

/**
 * 區域事件的刷新：地點先待命，玩家走進 LOCAL.wake 公尺，人才在視線外出現並開始計時。
 * 和 RaidEvents 的大小事件分開計時，生人、離場、貨車等零件共用它的（d）。大事件期間與前 LOCAL.hush 秒不開始新的。
 */
export class LocalEvents {
  constructor(d) {
    this.d = d;
    this.raid = d.raid;
    this.map = LOCAL_MAPS[d.raid.mapInfo.id] ?? null;
    this.waiting = [];  // 待命 { id, pos, t }
    this.active = [];   // 進行中 { id, def, kind, t }
    this.nextAt = 0;    // 再過幾秒放下一件
    this.last = null;
    this.placed = false;
    this.tips = [];     // 熟人告訴玩家的地點 { pos, r, tone, icon, label, over() 什麼時候拿掉 }
    this.squads = [];   // 奧托的熟人的小隊，事件結束後還在離場路上
  }

  /** 有事件正在進行，大事件要等它結束 */
  get busy() { return this.active.length > 0; }

  /** 大事件進行中或快到了、正在做特殊行動：待命的先凍結 */
  get frozen() {
    const { clock, map, run } = this.d;
    return !!run?.def.big || !!this.raid.operations?.run || !!(map?.big && clock.bigAt - clock.big < LOCAL.hush);
  }

  update(dt) {
    this.squads = this.squads.filter((s) => { s.update(dt); return s.members.some((m) => m.alive); });
    this.tips = this.tips.filter((tip) => !tip.over());
    this.active = this.active.filter((run) => {
      run.t += dt;
      if (!run.kind.update(dt)) return true;
      run.kind.end?.();
      return false;
    });
    if (!this.map || !this.d.clock || !this.raid.player.alive || this.frozen) return; // 沒有計時＝模擬器，不會自己發生
    if (!this.placed) {
      this.placed = true;
      for (let i = 0; i < LOCAL.first; i++) this.place();
      this.nextAt = rand(...LOCAL.every);
    }
    this.nextAt -= dt;
    this.waiting = this.waiting.filter((w) => (w.t += dt) < LOCAL.wait);
    if (this.nextAt <= 0 && this.waiting.length + this.active.length < LOCAL.max) this.nextAt = this.place() ? rand(...LOCAL.every) : RETRY;
    const near = this.waiting.find((w) => flat(w.pos, this.raid.player.pos) < LOCAL.wake);
    if (!near) return;
    this.waiting = this.waiting.filter((w) => w !== near);
    if (this.d.clear(near.pos, LOCAL.clear)) this.begin(near.id, near.pos);
  }

  // ---------- 放置 ----------
  /** 放一件待命的事件，回傳有沒有找到地點 */
  place() {
    const using = [...this.waiting, ...this.active].map((e) => e.id), kinds = this.map.kinds.filter((id) => id !== 'friends' || !this.d.shunned);
    const free = kinds.filter((id) => !using.includes(id)), fresh = free.filter((id) => id !== this.last);
    const id = pick(fresh.length ? fresh : free.length ? free : kinds), pos = this.findSite();
    if (!pos) return false;
    this.last = id;
    this.waiting.push({ id, pos, t: 0 });
    return true;
  }

  /** 全地圖隨機找一塊空地；附近沒有別人的優先 */
  findSite() {
    const { player } = this.raid, taken = [...this.waiting.map((w) => w.pos), ...this.active.map((a) => a.kind.site)];
    return this.search((pos) => flat(pos, player.pos) >= LOCAL.far && taken.every((p) => flat(p, pos) >= LOCAL.apart));
  }

  search(fits) {
    const { world } = this.raid, { edge } = LOCAL;
    let spare = null;
    for (let i = 0; i < TRIES; i++) {
      const pos = this.openGround(randInt(edge, world.W - edge - 1), randInt(edge, world.H - edge - 1));
      if (!pos || !fits(pos) || !this.allowed(pos)) continue;
      if (this.d.quiet(pos)) return pos;
      spare ??= pos;
    }
    return spare;
  }

  /** 不靠近撤離點、Boss 與他們的駐地 */
  allowed(pos) {
    const { raid } = this, { x, z } = pos;
    return raid.world.map.extracts.every((e) => Math.hypot((e.x + 0.5) * CELL - x, (e.y + 0.5) * CELL - z) >= LOCAL.exit)
      && raid.bosses.every((b) => !b.alive || flat(b.pos, pos) >= LOCAL.boss)
      && raid.bossSites.every(([, s]) => Math.hypot(s.boss[0] * CELL - x, s.boss[1] * CELL - z) >= LOCAL.boss)
      && !(this.d.map?.keepout ?? []).some(([kx, ky, w, h]) => x >= kx * CELL && x < (kx + w) * CELL && z >= ky * CELL && z < (ky + h) * CELL);
  }

  /** 這一格四周是平坦的空地，而且從出生點走得到，才回傳位置 */
  openGround(cx, cy) {
    const { world, spawnPos } = this.raid, r = LOCAL.open;
    if (world.isSolid(cx, cy)) return null;
    const pos = world.cellCenter(cx, cy);
    if (!world.connected(spawnPos, pos)) return null;
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (world.isSolid(x, y) || Math.abs(world.cellHeight(x, y) - pos.y) > FLATNESS) return null;
    return pos;
  }

  // ---------- 開始 ----------
  begin(id, site, variant) {
    const def = LOCAL_EVENTS[id], kind = new LOCAL_KINDS[id](this, site, variant);
    this.active.push({ id, def, kind, t: 0 });
    kind.start();
    chime();
    this.raid.ui.message(def.hint, HINT_COLOR[def.tone]);
  }

  /** 特殊事件模擬器：放在玩家附近，馬上開始 */
  simulate(id, variant) {
    const { player } = this.raid, [min, max] = LOCAL.sim, d = (pos) => flat(pos, player.pos);
    const site = this.search((pos) => d(pos) >= min && d(pos) <= max && this.d.clear(pos, LOCAL.clear))
      ?? this.search((pos) => this.d.clear(pos, LOCAL.clear) && d(pos) < max * 2) ?? this.search((pos) => this.d.clear(pos, LOCAL.clear));
    if (site) this.begin(id, site, variant);
  }

  // ---------- 奧托的熟人用的掛鉤 ----------
  actions() { return this.active.flatMap(({ kind }) => kind.actions?.() ?? []); }
  shows(e) { return this.active.some(({ kind }) => kind.shows?.(e)); }
  credits(e, killer) { return this.active.some(({ kind }) => kind.credits?.(e, killer)); }
  onKill(e, killer) { for (const { kind } of this.active) kind.onKill?.(e, killer); }

  // ---------- 給畫面用 ----------
  marks() { return [...this.active.flatMap(({ def, kind }) => kind.marks().map((m) => ({ tone: def.tone, ...(m.type === 'spot' && { icon: def.icon, label: def.name }), ...m }))), ...this.tips.flatMap(({ pos, r, tone, icon, label }) => [{ type: 'circle', pos, r, tone }, { type: 'spot', pos, tone, icon, label }])]; }
  hud() {
    return this.active.map(({ def, kind }) => {
      const left = kind.left?.();
      return { name: kind.title ?? def.name, text: kind.text(), left: left == null ? null : Math.max(0, Math.ceil(left)), tone: def.tone };
    });
  }
}
