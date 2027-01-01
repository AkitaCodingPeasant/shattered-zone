import { TRANSIT_COLOR } from '../config.js';
import { TERRAIN } from '../data/map.js';
import { eventMark } from './eventMarks.js';
import { NAME_SIZE } from './mapDraw.js';

/**
 * 戰局地圖上的手繪標記：像用蠟筆在地圖上圈出來的。任務、特殊行動、撤離點、隨機事件、自己與隊友都在這裡畫，底圖在 raidMap.js。
 * 筆跡有顆粒與粗細變化，每次重算太慢，所以每個標記畫好一次就存成圖；同一個標記的筆跡固定，不會抖動。
 *   DRAW_TIME   新標記出現時，幾秒畫完（進戰局就有的直接畫好）
 *   SIZE        full 大地圖、mini 小地圖：pen 筆的粗細、icon 圖示縮放、ring 任務圈的最小半徑、who 自己與隊友的縮放，單位是螢幕像素
 *   WATER       離水幾公尺內的撤離點畫成小船，其餘畫成拱門
 */
const DRAW_TIME = 0.4;
const SIZE = { full: { pen: 4, icon: 1, ring: 25, who: 1 }, mini: { pen: 1.6, icon: 0.42, ring: 7.5, who: 0.6 } };
const WATER = 5;
const INK = '#14110d';
const COLOR = { quest: '#ffd05a', operation: '#ff7a2c', exit: '#6df08f', closed: '#ff4a3a', danger: '#e8604c', chance: '#f0c04e', self: '#5fb0ff' };

// 圖示的筆畫，原點在中心，單位是大地圖上的像素
const BOAT = [[[-13, 4], [13, 4], [8, 11], [-8, 11], [-13, 4]], [[0, 3], [0, -14], [10, 0], [1, 0]]];
const ARCH = [[[-10, 11], [-10, -4], [-6, -11], [0, -13], [6, -11], [10, -4], [10, 11]], [[0, 10], [0, -4]], [[-4, 0], [0, -5], [4, 0]]];
const STRIKE = [[[-17, -14], [17, 13]], [[16, -15], [-16, 14]]];
const CROSS = [[[-20, -18], [20, 19]], [[19, -20], [-19, 18]]];
const ARROW = [[0, -17], [8, 9], [0, 6], [-8, 9], [0, -17]]; // 自己：尖端是面對的方向
const MATE_R = 5.5; // 隊友的圓點
/** 每種事件的圖示：lines 筆畫、rings 小圈 [x, y, 半徑]，color 省略＝依危險或機會 */
const ICONS = {
  cart: { lines: [[[-15, -9], [15, -9], [13, 4], [-13, 4], [-15, -9]], [[15, 1], [23, 4]]], rings: [[-8, 8, 4.5], [8, 8, 4.5]] },
  cartBroken: { lines: [[[-16, -12], [13, -5], [10, 8], [-16, 2], [-16, -12]], [[13, 3], [20, 11]]], rings: [[-9, 8, 4.5], [23, 1, 5]] }, // 車頭垮下來，一個輪子掉在前面
  letter: { lines: [[[-14, -9], [14, -9], [14, 9], [-14, 9], [-14, -9]], [[-14, -9], [0, 2], [14, -9]]] },
  tent: { lines: [[[-2, -15], [15, 11], [-15, 11], [2, -15]], [[-5, 11], [0, -3], [5, 11]]] },
  swords: { lines: [[[-13, -14], [11, 11]], [[13, -14], [-11, 11]], [[4, 11], [11, 4]], [[-4, 11], [-11, 4]]] },
  basket: { lines: [[[-11, -4], [11, -4], [8, 13], [-8, 13], [-11, -4]], [[-8, -4], [-6, -13], [6, -13], [8, -4]], [[-9, 4], [9, 4]]] },
  feather: { lines: [[[-12, 14], [10, -11]], [[-7, 7], [-9, -2], [0, -12], [12, -14], [10, -2], [2, 7], [-7, 7]]], color: '#8fc8ff' },
  helm: { lines: [[[-9, 12], [-9, -2], [-5, -9], [5, -9], [9, -2], [9, 12], [-9, 12]], [[-9, -3], [-16, -7], [-17, -15]], [[9, -3], [16, -7], [17, -15]], [[-5, 2], [5, 2]], [[0, 2], [0, 9]]] },
};
const LABEL = { danger: '#ffb3a4', chance: '#ffe09a' }; // 事件名稱的顏色

const SMALL_FLAG = 19; // 插在圖示旁邊的旗子多大

/** 固定的亂數：同一個 seed 每次都一樣 */
function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const seedOf = (text) => { let h = 7; for (const ch of text) h = Math.imul(h, 31) + ch.codePointAt(0) | 0; return h; };

/** 折線沿路加點，每一點稍微偏一些 */
function rough(points, seed, shake, step) {
  const R = rng(seed), out = [];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1], [bx, by] = points[i], n = Math.max(3, Math.round(Math.hypot(bx - ax, by - ay) / step));
    for (let k = i > 1 ? 1 : 0; k <= n; k++) out.push([ax + (bx - ax) * k / n + (R() - 0.5) * shake, ay + (by - ay) * k / n + (R() - 0.5) * shake]);
  }
  return out;
}

/** 隨手畫的圈：turns 繞幾圈，首尾不相接 */
function loop(r, seed, turns) {
  const R = rng(seed), from = R() * 6, flat = 0.06 + R() * 0.07, n = Math.round(Math.max(40, Math.min(160, r)) * turns), out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, a = from + t * turns * Math.PI * 2, q = r * (1 + 0.05 * Math.sin(a * 2 + from) + (t - 0.5) * 0.2);
    out.push([Math.cos(a) * q * (1 + flat), Math.sin(a) * q * (1 - flat)]);
  }
  return out;
}

/** 一筆蠟筆：深色墊底、粗細變化、表面掉粉的顆粒 */
function crayon(c, points, color, pen, seed) {
  if (points.length < 2) return;
  const R = rng(seed), phase = R() * 6;
  c.lineCap = c.lineJoin = 'round';
  for (const [tone, width, alpha] of [[INK, pen * 1.7, 0.55], [color, pen, 1]]) {
    c.strokeStyle = tone;
    c.globalAlpha = alpha;
    // 墊底是半透明的，整筆一次畫完才不會在接點疊深
    if (tone === INK) { c.lineWidth = width; c.beginPath(); points.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.stroke(); continue; }
    for (let i = 1; i < points.length; i++) {
      const t = i / points.length;
      c.lineWidth = width * (0.7 + 0.4 * Math.sin(t * 5 + phase) ** 2) * (t > 0.9 ? 1 - (t - 0.9) * 5 : 1);
      c.beginPath(); c.moveTo(...points[i - 1]); c.lineTo(...points[i]); c.stroke();
    }
  }
  c.globalAlpha = 0.4;
  c.fillStyle = INK;
  const grain = pen * 0.3;
  for (const [x, y] of points) if (R() < 0.35) c.fillRect(x + (R() - 0.5) * pen, y + (R() - 0.5) * pen, grain, grain);
  c.globalAlpha = 1;
}

/** 塗滿的形狀：一筆輪廓，裡面塗實，留幾道沒塗滿的筆痕 */
function filled(c, points, color, pen, seed) {
  crayon(c, points, color, pen, seed);
  c.save();
  c.fillStyle = color;
  c.beginPath(); points.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...p)); c.fill();
  c.clip();
  c.globalAlpha = 0.28;
  c.strokeStyle = INK;
  c.lineWidth = pen * 0.35;
  const R = rng(seed + 1), size = Math.max(...points.map((p) => Math.hypot(...p)));
  for (let d = -size; d < size; d += pen * 1.5) { const q = d + (R() - 0.5) * pen; c.beginPath(); c.moveTo(q - size * 0.6, size); c.lineTo(q + size * 0.6, -size); c.stroke(); }
  c.restore();
}

const flags = new Map();
/** 陣營旗的圖，還沒載入好回傳 null */
function flagImage(faction) {
  let img = flags.get(faction);
  if (!img) {
    flags.set(faction, img = new Image());
    img.src = `data:image/svg+xml,${encodeURIComponent(eventMark('', [faction]).svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"'))}`;
  }
  return img.complete && img.naturalWidth ? img : null;
}

const hits = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

export class MapInk {
  constructor() {
    this.sprites = new Map();  // 畫好的標記
    this.born = new Map();     // 標記 → 第一次畫出來的時間
    this.time = 0;
    this.first = true;         // 這一局還沒畫過：當下已有的標記不播動畫
  }

  /** c 畫布、k 每公尺幾像素、u 螢幕一像素等於畫布幾像素、raid 戰局、full 是不是大地圖 */
  draw(c, k, u, raid, full) {
    const size = full ? SIZE.full : SIZE.mini;
    Object.assign(this, { c, k, u, full, pen: size.pen * u, icon: size.icon * u, ring: size.ring * u });
    this.seen = new Set();
    this.blocks = [];  // 文字要避開的範圍 [左, 上, 右, 下]
    this.notes = [];   // 最後才寫的字
    this.ringed = null; // 最近畫的圈 { at, ring }，讓同一個位置的圖示知道自己在圈裡
    if (full) this.avoidDistricts(raid.world.map);
    this.places = [...this.blocks]; // 地名的範圍
    for (const m of raid.events?.marks() ?? []) this.event(m);
    for (const ex of raid.extracts) this.exit(ex, raid.world.map);
    for (const z of raid.quests?.zones() ?? []) this.zone(z, z.q.title, 'quest');
    for (const z of raid.operations?.zones() ?? []) this.zone(z, z.name, 'operation');
    for (const n of this.notes) this.write(n);
    for (const key of this.born.keys()) if (!this.seen.has(key)) this.born.delete(key);
    this.first = false;
  }

  /** 這個標記畫到幾成（0～1） */
  progress(key) {
    this.seen.add(key);
    if (!this.born.has(key)) this.born.set(key, this.first ? -Infinity : this.time);
    return Math.min(1, (this.time - this.born.get(key)) / DRAW_TIME);
  }

  /** 在 (x, y) 畫幾筆 [{ points, color, pen }]，座標相對於 (x, y)。id 決定筆跡，look 是會改變外觀的條件 */
  strokes(id, x, y, look, make) {
    const { c } = this, done = this.progress(id), key = `${id}|${look}|${this.full}|${this.u.toFixed(2)}`;
    let s = this.sprites.get(key);
    if (!s) {
      const list = make(seedOf(id));
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const { points, pen } of list) for (const [px, py] of points) {
        x0 = Math.min(x0, px - pen * 2); y0 = Math.min(y0, py - pen * 2); x1 = Math.max(x1, px + pen * 2); y1 = Math.max(y1, py + pen * 2);
      }
      this.sprites.set(key, s = { list, x0: Math.floor(x0), y0: Math.floor(y0), x1: Math.ceil(x1), y1: Math.ceil(y1), img: null });
    }
    if (done < 1) { // 正在畫：一筆接一筆
      const total = s.list.reduce((n, l) => n + l.points.length, 0);
      let left = Math.ceil(total * done);
      c.save();
      c.translate(x, y);
      s.list.forEach(({ points, color, pen }, i) => { if (left > 1) crayon(c, points.slice(0, left), color, pen, seedOf(id) + i); left -= points.length; });
      c.restore();
    } else {
      if (!s.img) {
        s.img = document.createElement('canvas');
        s.img.width = s.x1 - s.x0; s.img.height = s.y1 - s.y0;
        const g = s.img.getContext('2d');
        g.translate(-s.x0, -s.y0);
        s.list.forEach(({ points, color, pen }, i) => crayon(g, points, color, pen, seedOf(id) + i));
      }
      c.drawImage(s.img, Math.round(x) + s.x0, Math.round(y) + s.y0);
    }
    return [x + s.x0, y + s.y0, x + s.x1, y + s.y1];
  }

  /** 自己：塗滿的箭頭，yaw 是面對的方向 */
  self(x, y, yaw) {
    this.stamp('self', x, y, Math.PI - yaw, (g, s, pen) => filled(g, rough(ARROW.map(([px, py]) => [px * s, py * s]), 3, pen * 0.3, pen * 1.5), COLOR.self, pen * 0.7, 3));
  }

  /** 隊友：塗滿的圓點，color 是陣營顏色 */
  mate(x, y, color) {
    this.stamp(`mate ${color}`, x, y, 0, (g, s, pen) => filled(g, loop(MATE_R * s, 8, 1.1), color, pen * 0.7, 8));
  }

  /** 人的記號：會一直移動、轉向，畫好一次存成圖再轉。看到、看不到時直接出現或消失，不播動畫。要在 draw() 之後呼叫 */
  stamp(id, x, y, turn, make) {
    const { c, u, full } = this, { who, pen } = full ? SIZE.full : SIZE.mini, s = who * u, key = `${id}|${full}|${u.toFixed(2)}`;
    let img = this.sprites.get(key);
    if (!img) {
      const half = Math.ceil(24 * s);
      this.sprites.set(key, img = document.createElement('canvas'));
      img.width = img.height = half * 2;
      const g = img.getContext('2d');
      g.translate(half, half);
      make(g, s, pen * 0.8 * u);
    }
    c.save();
    c.translate(x, y);
    c.rotate(turn);
    c.drawImage(img, -img.width / 2, -img.height / 2);
    c.restore();
  }

  /** 圖示的幾筆 */
  lines(shape, color, pen, seed) {
    return shape.map((points, i) => ({ points: rough(points.map(([x, y]) => [x * this.icon, y * this.icon]), seed + i, this.pen * 0.3, this.pen * 1.5), color, pen }));
  }

  exit(ex, map) {
    const { k, u, pen, icon } = this, x = ex.pos.x * k, y = ex.pos.z * k, color = ex.to ? TRANSIT_COLOR : COLOR.exit;
    ex.byWater ??= nearWater(map, ex.pos);
    this.blocks.push(this.strokes(`exit ${ex.name}`, x, y, '', (seed) => this.lines(ex.byWater ? BOAT : ARCH, color, pen * 0.72, seed)));
    if (ex.closed) this.strokes(`closed ${ex.name}`, x, y, '', (seed) => this.lines(STRIKE, COLOR.closed, pen, seed));
    else if (this.full) this.notes.unshift({ text: ex.name, x, y, color, spots: [[0, 23 * icon], [0, -23 * icon], [18 * icon, 0, 1], [-18 * icon, 0, -1]], size: 16 * u });
  }

  /** 任務地點畫圈，特殊行動打叉 */
  zone(z, name, kind) {
    const { k, pen } = this, x = z.pos.x * k, y = z.pos.z * k, r = Math.max(this.ring, (z.r || 0) * k * 2), cross = kind === 'operation';
    const id = `${kind} ${name ?? ''} ${Math.round(z.pos.x)},${Math.round(z.pos.z)}`;
    const box = this.strokes(id, x, y, Math.round(r), (seed) => [
      // 行動有指定範圍時，叉的外面再圈出範圍
      ...(cross && z.r ? [{ points: loop(r, seed, 1.15), color: COLOR.operation, pen: pen * 0.8 }] : []),
      ...(cross ? this.lines(CROSS, COLOR.operation, pen * 1.2, seed + 9) : [{ points: loop(r, seed, 1.85), color: COLOR.quest, pen }]),
    ]);
    this.blocks.push(box);
    this.name(name, x, y, box, cross ? '#ffb07a' : '#ffe09a');
  }

  /** 在標記的範圍 box 旁邊寫名稱，只有大地圖會寫 */
  name(text, x, y, box, color) {
    if (!this.full || !text) return;
    const { u, icon } = this, up = y - box[1] + 10 * icon, down = box[3] - y + 10 * icon, left = x - box[0] + 8 * icon, right = box[2] - x + 8 * icon;
    this.notes.push({ text, x, y, color, spots: [[0, -up], [0, down], [right, 0, 1], [-left, 0, -1], [0, -up - 20 * icon], [0, down + 20 * icon]], size: 16 * u, tilt: -0.05 });
  }

  /** 隨機事件：紅色＝危險，金色＝機會。格式見 raidEvents.js 的 marks() */
  event(m) {
    const { c, k, pen, icon } = this, color = COLOR[m.tone], at = m.pos && [m.pos.x * k, m.pos.z * k];
    if (m.type === 'circle' || m.type === 'troops') {
      const troops = m.type === 'troops', r = Math.max(9 * icon, m.r * k);
      // 會移動的目標，筆跡不跟著位置變
      const id = troops ? `troops ${this.count('troops')}` : `circle ${m.tone} ${this.count('circle')}`;
      const ring = this.strokes(id, ...at, `${m.tone} ${Math.round(r)}`, (seed) => [...(troops ? this.hatch(r, seed) : []), { points: loop(r, seed, 1.2), color, pen: pen * 0.8 }]);
      if (troops) this.flag(m.who, at[0], at[1] + 12 * icon);
      if (m.flagged) this.flag(m.who, at[0], ring[1] + 4 * icon, SMALL_FLAG);
      this.ringed = { at, ring };
      this.name(m.label, ...at, ring, LABEL[m.tone]);
    }
    if (m.type === 'route') {
      const pts = m.points.map((p) => [p.x * k, p.z * k]), [ax, ay] = pts.at(-2), [bx, by] = pts.at(-1), a = Math.atan2(by - ay, bx - ax), s = 13 * icon;
      const tip = [0.6, -0.6].map((d) => [bx - Math.cos(a + d) * s, by - Math.sin(a + d) * s]);
      const key = `route ${pts.map((p) => p.map(Math.round)).join(' ')}`;
      this.strokes(key, 0, 0, '', (seed) => [
        { points: rough(pts, seed, pen * 0.3, pen * 2), color, pen: pen * 0.8 },
        { points: rough([tip[0], [bx, by], tip[1]], seed + 1, pen * 0.3, pen), color, pen: pen * 0.8 },
      ]);
      for (let i = 1; i < pts.length; i++) { // 文字避開路線
        const [p, q] = [pts[i - 1], pts[i]], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / (10 * icon));
        for (let j = 0; j <= n; j++) { const x = p[0] + (q[0] - p[0]) * j / n, y = p[1] + (q[1] - p[1]) * j / n; this.blocks.push([x - 5 * icon, y - 5 * icon, x + 5 * icon, y + 5 * icon]); }
      }
    }
    if (m.type === 'spot') this.spot(m, at, color);
    if (m.type === 'band') this.band(m, color);
    c.globalAlpha = 1;
  }

  /** 事件的圖示，右邊插小旗，旁邊寫名稱 */
  spot(m, [x0, y0], color) {
    const { pen, icon, ringed } = this, { lines, rings = [], color: own = color } = ICONS[m.icon];
    // 圖示在圈裡時位置只是大概，被地名蓋住就上下挪一點，仍在圈內；名稱寫在圈外，不橫跨線
    const inside = !!ringed && Math.hypot(ringed.at[0] - x0, ringed.at[1] - y0) < 5 * icon, room = inside ? (ringed.ring[3] - ringed.ring[1]) / 2 - 18 * icon : 0;
    const covered = (dy) => this.places.reduce((n, b) => n + hits([x0 - 17 * icon, y0 + dy - 15 * icon, x0 + (20 + 2 * SMALL_FLAG) * icon, y0 + dy + 14 * icon], b), 0);
    const at = [x0, y0 + [0, -28, 28, -44, 44].map((d) => d * icon).filter((d) => !d || Math.abs(d) < room).reduce((a, b) => (covered(b) < covered(a) ? b : a))];
    const box = this.strokes(`${m.icon} ${this.count(m.icon)}`, ...at, m.tone, (seed) => [...this.lines(lines, own, pen * 0.75, seed),
      ...rings.map(([x, y, r], i) => ({ points: loop(r * icon, seed + 9 + i, 1.1).map(([px, py]) => [px + x * icon, py + y * icon]), color: own, pen: pen * 0.65 }))]);
    this.blocks.push(box);
    const all = [...box];
    for (const who of [m.who ?? []].flat()) {
      if (!this.flag(who, all[2] + SMALL_FLAG / 2 * icon, at[1] + 10 * icon, SMALL_FLAG)) continue;
      all[2] += SMALL_FLAG * icon;
      all[1] = Math.min(all[1], at[1] + (10 - SMALL_FLAG * 1.3) * icon);
    }
    this.name(m.label, x0, y0, inside ? ringed.ring : all, LABEL[m.tone]);
  }

  /** 大軍：還沒掃過的範圍上一層淡色，前線畫一條線與推進的箭頭 */
  band(m, color) {
    const { c, k, pen, icon } = this, x = m.x * k, from = Math.max(0, m.from * k), to = Math.min(c.canvas.height, m.to * k), end = m.end * k, tall = to - from;
    c.globalAlpha = 0.16;
    c.fillStyle = color;
    c.fillRect(Math.min(x, end), from, Math.abs(end - x), tall);
    c.globalAlpha = 1;
    const front = Math.max(pen, Math.min(c.canvas.width - pen, x)), s = 15 * icon;
    this.strokes('band', front, from, `${m.dir} ${Math.round(tall)}`, (seed) => [
      { points: rough([[0, 0], [0, tall]], seed, pen * 0.8, pen * 2), color, pen },
      ...[1, 2, 4, 5].flatMap((i) => {
        const y = tall * i / 6, tip = m.dir * s * 2.2;
        return [[[m.dir * s * 0.4, y], [tip, y]], [[tip - m.dir * s * 0.8, y - s * 0.7], [tip, y], [tip - m.dir * s * 0.8, y + s * 0.7]]]
          .map((points, j) => ({ points: rough(points, seed + i * 10 + j, pen * 0.3, pen * 1.5), color, pen }));
      }),
    ]);
    const fx = front + m.dir * s * 1.2, fy = from + tall / 2 + 15 * icon;
    this.flag(m.who, fx, fy);
    this.name(m.label, fx, fy, [fx - 15 * icon, fy - 39 * icon, fx + 15 * icon, fy], LABEL[m.tone]);
  }

  /** 圈裡的斜線 */
  hatch(r, seed) {
    const out = [], gap = Math.max(this.pen * 2.2, r / 5);
    for (let d = -r + gap / 2; d < r; d += gap) {
      const h = Math.sqrt(r * r - d * d) * 0.85, q = Math.SQRT1_2;
      out.push({ points: rough([[(d - h) * q, (d + h) * q], [(d + h) * q, (d - h) * q]], seed + out.length, this.pen * 0.3, this.pen * 2), color: '#c04a3a', pen: this.pen * 0.4 });
    }
    return out;
  }

  /** 插一面陣營旗，旗桿底在 (x, y)。沒有陣營或圖還沒好回傳 false */
  flag(faction, x, y, size = 30) {
    const img = faction && flagImage(faction);
    if (!img) return false;
    const { c } = this, s = size * this.icon;
    c.strokeStyle = INK;
    c.lineWidth = s / 10;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - s * 1.25); c.stroke();
    c.drawImage(img, x - s / 2, y - s * 1.3, s, s);
    this.blocks.push([x - s / 2, y - s * 1.3, x + s / 2, y]);
    return true;
  }

  /** 同一種標記的第幾個 */
  count(type) {
    let n = 0;
    while (this.seen.has(`#${type} ${n}`)) n++;
    this.seen.add(`#${type} ${n}`);
    return n;
  }

  avoidDistricts(map) {
    const { c, k } = this;
    c.font = `bold ${NAME_SIZE}px system-ui, sans-serif`;
    for (const { name, x, y } of map.districts) {
      const w = c.measureText(name).width / 2;
      this.blocks.push([(x + 0.5) * k - w, (y + 0.5) * k - 16, (x + 0.5) * k + w, (y + 0.5) * k + 5]);
    }
  }

  /** 寫字：從 spots [偏移 x, 偏移 y, 靠哪一邊] 挑最不會壓到別的東西的位置，超出地圖就往內移 */
  write({ text, x, y, color, spots, size, tilt = 0 }) {
    const { c } = this, { width, height } = c.canvas;
    c.font = `bold ${size}px system-ui, sans-serif`;
    const half = c.measureText(text).width / 2 + size / 4;
    let best = null;
    spots.forEach(([dx, dy, side = 0], i) => {
      const cx = Math.max(half, Math.min(width - half, x + dx + side * half)), cy = y + dy, h = size * 0.65;
      const box = [cx - half, cy - h, cx + half, cy + h], out = Math.max(0, h - cy) + Math.max(0, cy + h - height);
      const cost = this.blocks.reduce((n, b) => n + hits(box, b), 0) + out * 1e4 + i;
      if (!best || cost < best.cost) best = { cost, cx, cy, box };
    });
    this.blocks.push(best.box);
    c.save();
    c.translate(best.cx, best.cy);
    c.rotate(tilt);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = size / 4;
    c.strokeStyle = '#20242a';
    c.strokeText(text, 0, 0);
    c.fillStyle = color;
    c.fillText(text, 0, 0);
    c.restore();
  }
}

function nearWater(map, pos) {
  const x = Math.floor(pos.x), y = Math.floor(pos.z);
  for (let j = -WATER; j <= WATER; j++) for (let i = -WATER; i <= WATER; i++) {
    const cx = x + i, cy = y + j;
    if (i * i + j * j <= WATER * WATER + 1 && cx >= 0 && cy >= 0 && cx < map.W && cy < map.H && map.floor[cy * map.W + cx] === TERRAIN.water && !map.wallType[cy * map.W + cx]) return true;
  }
  return false;
}
