import * as THREE from 'three';
import { CELL } from '../config.js';
import { buildMapArt } from './mapArt.js';
import { freezeMatrices } from './matrices.js';
import { atDeckHeight, buildDeckNav, buildPlatformMeshes, deckContains, deckRayDistance, fitsOnDeck, platformDecks, stepOnDeck } from './platforms.js';
import { passable, surfaceLevel, edgeCrossable, updatePassability, sightSkipTop, LEVEL_H, GAP_LEVELS, isVoidFloor, TERRAIN, WALL_TYPE, WALL_STYLE } from '../data/terrain.js';
import { abyssSurface } from '../data/abyssGeometry.js';
import { mountainSurface, wallBaseHeight, wallBodyHeight, WALL_CAP_HEIGHT, WALL_CAP_OFFSET } from '../data/wallGeometry.js';

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

class MinHeap {
  constructor() { this.idx = []; this.f = []; }
  get size() { return this.idx.length; }
  push(i, f) {
    const a = this.idx, b = this.f;
    a.push(i); b.push(f);
    let n = a.length - 1;
    while (n > 0) {
      const p = (n - 1) >> 1;
      if (b[p] <= b[n]) break;
      const ti = a[p], tf = b[p];
      a[p] = a[n]; b[p] = b[n]; a[n] = ti; b[n] = tf;
      n = p;
    }
  }
  pop() {
    const a = this.idx, b = this.f;
    const top = a[0];
    const li = a.pop(), lf = b.pop();
    if (a.length) {
      a[0] = li; b[0] = lf;
      let n = 0;
      for (;;) {
        const l = 2 * n + 1, r = l + 1;
        let m = n;
        if (l < a.length && b[l] < b[m]) m = l;
        if (r < a.length && b[r] < b[m]) m = r;
        if (m === n) break;
        const ti = a[m], tf = b[m];
        a[m] = a[n]; b[m] = b[n]; a[n] = ti; b[n] = tf;
        n = m;
      }
    }
    return top;
  }
}

const _probe = new THREE.Vector3();
const SURFACE_EPS = 0.006;
const BODY_SIGHT_HEIGHTS = [1, 1.45, 0.45, 1.6];
const MAX_STEP = 0.5; // 單次移動切成小段，避免一幀跨過崖邊
// A* 最多展開幾個節點：超過就走向目前最接近目標的點（追擊、搜索不需要橫跨整張地圖的完整路徑）
export const PATH_NODE_LIMIT = 12000;

/** 格子世界：碰撞、高度、射線、視線、尋路 */
export class World {
  constructor(map) {
    this.map = map;
    this.W = map.W;
    this.H = map.H;
    this.solid = map.solid;
    this.opaque = map.opaque.slice();
    // 視線用：外牆、建築牆、山一律擋（不管站多高）；opaque 則把牆改成依牆頂高度判定，給彈道用
    this.sightOpaque = map.opaque.slice();
    this.decks = platformDecks(map.platforms, map.floorLinks);
    this.deckMeshes = [];
    this.pathRevision = 0;
    const N = this.W * this.H;
    this.wallTop = new Float32Array(N).fill(NaN);
    for (let i = 0; i < N; i++) {
      const type = map.wallType[i], style = map.wallStyle[i];
      if ((type !== WALL_TYPE.outer && type !== WALL_TYPE.building) || style === WALL_STYLE.forest) continue;
      const x = i % this.W, z = (i / this.W) | 0;
      this.wallTop[i] = style === WALL_STYLE.mountain
        ? mountainSurface(map).at(x, z)
        : wallBaseHeight(map, i) + wallBodyHeight(style, x, z) + WALL_CAP_OFFSET + WALL_CAP_HEIGHT / 2;
      this.opaque[i] = 0;
    }
    // 1 = 手伸不過去（牆、窗戶、關著的門）；矮掩體、道具和箱子不算
    this.reachBlock = new Uint8Array(N);
    for (let i = 0; i < N; i++) if (map.wallType[i] && map.wallType[i] !== WALL_TYPE.cover) this.reachBlock[i] = 1;
    for (const door of map.doors ?? []) for (const i of door.cells) this.reachBlock[i] = this.solid[i];
    // 尋路節點：0～N-1 是地面格，之後是橋面格（同一格可以上下各有一層，只在樓板接點相通）
    this.nav = buildDeckNav(this);
    this.navCount = N + this.nav.cells.length;
    // A* 暫存：用版本號標記「這次搜尋寫過的節點」，不必每次清空整張表
    this._g = new Float32Array(this.navCount);
    this._parent = new Int32Array(this.navCount);
    this._seen = new Uint32Array(this.navCount);    // == _gen：本次 g 有效
    this._closed = new Uint32Array(this.navCount);  // == _gen：本次已關閉
    this._gen = 0;
  }

  inBounds(cx, cz) { return cx >= 0 && cz >= 0 && cx < this.W && cz < this.H; }
  isSolid(cx, cz) { return !this.inBounds(cx, cz) || this.solid[cz * this.W + cx] === 1; }
  isOpaque(cx, cz) { return !this.inBounds(cx, cz) || this.sightOpaque[cz * this.W + cx] === 1; }
  toCell(x, z) { return [Math.floor(x / CELL), Math.floor(z / CELL)]; }
  /** 格子中心；y 預設為該格地面高度 */
  cellCenter(cx, cz, y) {
    return new THREE.Vector3((cx + 0.5) * CELL, y ?? this.cellHeight(cx, cz), (cz + 0.5) * CELL);
  }
  cellIndex(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    return this.inBounds(cx, cz) ? cz * this.W + cx : -1;
  }
  /** 從 a 能不能直接走到 b（相鄰或斜角）。高低差一層以內可以直接翻越 */
  pass(a, b) { return a === b || (a >= 0 && b >= 0 && passable(this.map, a, b)); }

  /** (x, z) 在高度 y 踩著的尋路節點：橋面上是橋面節點，否則是地面格；出界回傳 -1 */
  navNode(x, z, y) {
    const cell = this.cellIndex(x, z);
    if (cell < 0 || !this.decks.length) return cell;
    const deck = this.deckAt(x, z, y);
    return deck ? this.nav.nodes.get(deck).get(cell) : cell;
  }
  /** 節點所在的地圖格 */
  navCell(node) { return node < this.solid.length ? node : this.nav.cells[node - this.solid.length]; }
  /** 節點中心，y 是那一層行走面的高度 */
  navPoint(node) {
    const cell = this.navCell(node);
    return this.cellCenter(cell % this.W, (cell / this.W) | 0, node === cell ? undefined : this.nav.decks[node - this.solid.length].height);
  }
  /** 從節點往 d（0 北、1 南、2 西、3 東）走一格到哪個節點，走不過去回傳 -1 */
  navStep(node, d) {
    const N = this.solid.length;
    if (node >= N) {
      const next = this.nav.next[(node - N) * 4 + d];
      return next >= 0 && next < N && this.solid[next] ? -1 : next;
    }
    if (this.nav.linked[node]) {
      const link = this.nav.links.get(node * 4 + d);
      if (link !== undefined) return link;
    }
    if (!this.map.passOrth[node * 4 + d]) return -1;
    return node + (d === 0 ? -this.W : d === 1 ? this.W : d === 2 ? -1 : 1);
  }
  /** 往八方向走一格；斜走時兩個轉角都要能通行（不切角） */
  navNeighbor(node, dx, dz) {
    const h = dx < 0 ? 2 : 3, v = dz < 0 ? 0 : 1;
    if (!dx || !dz) return this.navStep(node, dx ? h : v);
    const across = this.navStep(node, h), along = this.navStep(node, v);
    if (across < 0 || along < 0) return -1;
    const next = this.navStep(across, v);
    return next >= 0 && next === this.navStep(along, h) ? next : -1;
  }
  /** 半徑 r 的角色站在 pos（依 pos.y 分辨橋面或地面）會不會碰到牆、崖邊或欄杆 */
  standable(pos, r) {
    const deck = this.deckAt(pos.x, pos.z, pos.y);
    if (deck) return fitsOnDeck(this, deck, pos.x, pos.z, r);
    return !this.isSolid(...this.toCell(pos.x, pos.z)) && !this.collide(pos.clone(), r);
  }

  /** 地面高度（公尺） */
  heightAt(x, z) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    if (!this.inBounds(cx, cz)) return 0;
    return surfaceLevel(this.map, cz * this.W + cx, x / CELL - cx, z / CELL - cz) * LEVEL_H;
  }
  deckAt(x, z, y) {
    return this.decks.find((d) => atDeckHeight(d, y) && deckContains(d, x, z));
  }

  isUnderDeck(pos, deck, margin = 0) {
    return pos.y + 1 < deck.height - deck.thickness && deckContains(deck, pos.x, pos.z, margin);
  }

  walkHeightAt(x, z, y) {
    return this.deckAt(x, z, y)?.height ?? this.heightAt(x, z);
  }
  /** 腳下是不是草地或泥土（奔跑的沙沙聲較大）；站在橋面、樓板上不算 */
  softGround({ x, y, z }) {
    const [cx, cz] = this.toCell(x, z);
    if (!this.inBounds(cx, cz) || this.deckAt(x, z, y)) return false;
    const floor = this.map.floor[cz * this.W + cx];
    return floor === TERRAIN.garden || floor === TERRAIN.earth;
  }

  deckShotDist(x, y, z, dx, dy, dz, limit) {
    return deckRayDistance(this.decks, x, y, z, dx, dy, dz, limit);
  }

  /** 以兩端胸口之間的線段檢查實心樓板。 */
  floorBlocks(from, to) {
    return this.decks.length > 0 && this.deckShotDist(
      from.x, from.y + 1, from.z, to.x - from.x, to.y - from.y, to.z - from.z, 1,
    ) < 1 - 1e-6;
  }

  updatePlatformCutaway(pos) {
    for (const mesh of this.deckMeshes) {
      this.fadeDeck(mesh, this.isUnderDeck(pos, mesh.deck, 1.5));
    }
  }

  fadeDeck(mesh, faded) {
    if (mesh.faded === faded) return;
    mesh.faded = faded;
    for (const material of mesh.materials) {
      material.transparent = faded;
      material.opacity = faded ? 0.2 : 1;
      material.depthWrite = !faded;
      material.needsUpdate = true;
    }
  }

  /** 開場預編譯：fn 執行期間所有高台都是半透明，第一次走到下方才不會卡頓 */
  prewarmDecks(fn) {
    for (const mesh of this.deckMeshes) this.fadeDeck(mesh, true);
    try { fn(); } finally {
      for (const mesh of this.deckMeshes) this.fadeDeck(mesh, false);
    }
  }

  isDeckFaded(deck) {
    return this.deckMeshes.some((mesh) => mesh.deck === deck && mesh.faded);
  }

  cellHeight(cx, cz) {
    if (!this.inBounds(cx, cz)) return 0;
    const i = cz * this.W + cx;
    return ((this.map.level[i] + this.map.top[i]) / 2) * LEVEL_H;
  }
  /** 高低差是否大到只有爆擊有效（兩個高度皆為公尺） */
  bigGap(ha, hb) { return Math.abs(ha - hb) >= (GAP_LEVELS - 0.25) * LEVEL_H; }

  /** 移動並與實心格、崖邊做圓形碰撞；y 會貼齊地面 */
  move(pos, dx, dz, r, stopOnBlock = false) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / MAX_STEP));
    const sx = dx / n, sz = dz / n;
    let blocked = false;
    for (let k = 0; k < n; k++) {
      const deck = this.decks.find((d) => atDeckHeight(d, pos.y) && (
        deckContains(d, pos.x, pos.z) || deckContains(d, pos.x + sx, pos.z + sz, r + 0.005)
      ));
      if (deck) {
        const x = pos.x, z = pos.z;
        const stepBlocked = stepOnDeck(this, deck, pos, sx, sz, r);
        blocked ||= stepBlocked;
        // 斜著走向橋頭、被橋柱卡住時，沿橋頭往橋面中間滑，不會停在原地
        if (stepBlocked && pos.x === x && pos.z === z && !deckContains(deck, x, z)) this.slideToDeck(deck, pos, sx, sz, r);
      } else {
        const ref = this.cellIndex(pos.x, pos.z);
        pos.x += sx;
        pos.z += sz;
        const first = this.collide(pos, r, ref);
        const second = this.collide(pos, r, ref);
        blocked ||= first || second;
        if (this.decks.length) pos.y = this.heightAt(pos.x, pos.z);
      }
      if (stopOnBlock && blocked) break;
    }
    if (!this.decks.length) pos.y = this.heightAt(pos.x, pos.z);
    return blocked;
  }

  /** 在橋外被橋頭擋住：沿其中一軸走，只在不會碰到橋面時才走 */
  slideToDeck(deck, pos, dx, dz, r) {
    const step = Math.hypot(dx, dz), margin = r + 0.005;
    for (const [mx, mz] of [[0, Math.sign(dz) * step], [Math.sign(dx) * step, 0]]) {
      if ((!mx && !mz) || deckContains(deck, pos.x + mx, pos.z + mz, margin)) continue;
      const ref = this.cellIndex(pos.x, pos.z);
      pos.x += mx;
      pos.z += mz;
      this.collide(pos, r, ref);
      this.collide(pos, r, ref);
      pos.y = this.heightAt(pos.x, pos.z);
      return;
    }
  }

  /**
   * 從 base 跨進相鄰格 c 會不會被擋：整格走不過去，或牽涉階梯時、在實際跨過的位置高度接不上
   */
  _blocked(base, c, pos) {
    if (c === base) return false;
    if (!this.pass(base, c)) return true;
    const m = this.map;
    if (!m.ramp[base] && !m.ramp[c] && !m.slope[base] && !m.slope[c]) return false;
    const W = this.W;
    const dx = (c % W) - (base % W), dz = ((c / W) | 0) - ((base / W) | 0);
    if (dx && dz) return false;
    const d = dz < 0 ? 0 : dz > 0 ? 1 : dx < 0 ? 2 : 3;
    const s = d < 2 ? pos.x / CELL - (base % W) : pos.z / CELL - ((base / W) | 0);
    return !edgeCrossable(m, base, d, Math.max(0.02, Math.min(0.98, s)));
  }

  /** ref：移動前所在的格子。走不過去的格子（兩層以上的崖邊、階梯側面）跟牆一樣擋住 */
  collide(pos, r, ref = this.cellIndex(pos.x, pos.z)) {
    let blocked = false;
    const [cx, cz] = this.toCell(pos.x, pos.z);
    const cur = this.inBounds(cx, cz) ? cz * this.W + cx : -1;
    const base = cur >= 0 && !this._blocked(ref, cur, pos) ? cur : ref;
    for (let oz = -1; oz <= 1; oz++) {
      for (let ox = -1; ox <= 1; ox++) {
        const x = cx + ox, z = cz + oz;
        const i = z * this.W + x;
        if (this.inBounds(x, z) && !this._blocked(base, i, pos)) continue;
        const minX = x * CELL, maxX = minX + CELL, minZ = z * CELL, maxZ = minZ + CELL;
        const px = Math.max(minX, Math.min(pos.x, maxX));
        const pz = Math.max(minZ, Math.min(pos.z, maxZ));
        const ddx = pos.x - px, ddz = pos.z - pz;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 >= r * r) continue;
        blocked = true;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          const push = (r - d) / d;
          pos.x += ddx * push;
          pos.z += ddz * push;
        } else {
          // 圓心已在格子內：沿最短軸推出
          const pushes = [[minX - r - pos.x, 0], [maxX + r - pos.x, 0], [0, minZ - r - pos.z], [0, maxZ + r - pos.z]];
          pushes.sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
          pos.x += pushes[0][0];
          pos.z += pushes[0][1];
        }
      }
    }
    return blocked;
  }

  /** DDA 格子射線：回傳碰到第一個被阻擋格子的距離（dx,dz 需正規化） */
  _dda(grid, ox, oz, dx, dz, maxDist) {
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
    this.hitCell = -1; // 射線停下的格子索引（-1 = 沒打到或出界）
    if (!this.inBounds(cx, cz)) return 0;
    let cell = cz * this.W + cx;
    if (grid[cell] === 1) { this.hitCell = cell; return 0; }
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDX = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
    const tDZ = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
    let tMX = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : Infinity;
    let tMZ = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : Infinity;
    for (;;) {
      let t;
      if (tMX < tMZ) { t = tMX; tMX += tDX; cx += stepX; }
      else { t = tMZ; tMZ += tDZ; cz += stepZ; }
      if (t > maxDist) return maxDist;
      if (!this.inBounds(cx, cz)) return t;
      cell = cz * this.W + cx;
      if (grid[cell] === 1) { this.hitCell = cell; return t; }
    }
  }

  /** 依序走過射線穿越的地形格，保留進出距離，供視野與彈道共用。 */
  traceTerrain(x, z, dx, dz, limit, visit) {
    let cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    const sx = dx < 0 ? -1 : 1, sz = dz < 0 ? -1 : 1;
    const tx = dx ? CELL / Math.abs(dx) : Infinity, tz = dz ? CELL / Math.abs(dz) : Infinity;
    let nx = dx ? ((cx + (sx > 0 ? 1 : 0)) * CELL - x) / dx : Infinity;
    let nz = dz ? ((cz + (sz > 0 ? 1 : 0)) * CELL - z) / dz : Infinity;
    let start = 0;
    while (this.inBounds(cx, cz) && start < limit) {
      const end = Math.min(nx, nz, limit);
      if (end > start && visit(cz * this.W + cx, cx, cz, start, end)) return;
      start = end;
      if (nx <= start) { cx += sx; nx += tx; }
      if (nz <= start) { cz += sz; nz += tz; }
    }
  }

  /** 到第一格不透明格的距離；sight：用視線規則（牆不論高度都擋），否則牆依牆頂高度交給 terrainDist */
  opaqueDist(x, z, dx, dz, limit, sight = false) {
    return this._dda(sight ? this.sightOpaque : this.opaque, x, z, dx, dz, limit);
  }

  /** 格子中的實心柱從地形底部延伸到地面、牆頂或山頂。 */
  columnHeight(i, u, v) {
    return Number.isNaN(this.wallTop[i]) ? surfaceLevel(this.map, i, u, v) * LEVEL_H : this.wallTop[i];
  }

  /** skipBelow：柱頂低於這個高度的地形不算遮擋（視線用，見 sightSkipTop） */
  terrainDist(x, y, z, dx, dy, dz, limit, skipBelow = -Infinity) {
    const m = this.map;
    let hit = limit;
    this.traceTerrain(x, z, dx, dz, limit, (i, cx, cz, start, end) => {
      const curved = Number.isNaN(this.wallTop[i]) && (m.ramp[i] || m.slope[i]);
      const flat = curved ? 0 : this.columnHeight(i, 0, 0);
      if (!curved && flat < skipBelow) return false;
      const ground = (d) => {
        const h = curved ? this.columnHeight(i, (x + dx * d) / CELL - cx, (z + dz * d) / CELL - cz) : flat;
        return h < skipBelow ? -1e6 : h; // 不用 -Infinity：下面內插會變成 NaN
      };
      let a = start, above = y + dy * a - ground(a) + SURFACE_EPS;
      if (above <= 0) { hit = a; return true; }
      const segments = m.slope[i] ? 2 : 1;
      for (let k = 1; k <= segments; k++) {
        const b = start + (end - start) * k / segments;
        const next = y + dy * b - ground(b) + SURFACE_EPS;
        if (next <= 0) { hit = a + (b - a) * above / (above - next); return true; }
        a = b;
        above = next;
      }
      return false;
    });
    return hit;
  }

  rayDist(x, z, dx, dz, limit, h = 0) {
    return this.solidDist(x, h + 1, z, dx, 0, dz, limit);
  }

  /** 柱狀地形與懸空樓板共用射線，低掩體及專擋彈的物件各自保留規則。 */
  solidDist(x, y, z, dx, dy, dz, limit, skipBelow, sight = false) {
    const opaque = this.opaqueDist(x, z, dx, dz, limit, sight);
    const columns = this.terrainDist(x, y, z, dx, dy, dz, opaque, skipBelow);
    return this.deckShotDist(x, y, z, dx, dy, dz, columns);
  }

  shotDist(x, y, z, dx, dy, dz, limit) {
    const obstacle = this._dda(this.map.shotBlock, x, z, dx, dz, limit);
    return this.solidDist(x, y, z, dx, dy, dz, obstacle);
  }

  /**
   * 從 (ox, oz) 往 (dx, dz)（需正規化）射出，碰到第一格「擋得住這位射手」的掩體（矮掩體、窗戶）的距離；沒有則 Infinity。
   * 射手站在 (sx, sz)：離射手所在格一格內（含斜角）的掩體擋不住他，貼著掩體可以射穿。
   */
  coverDist(ox, oz, dx, dz, maxDist, sx = ox, sz = oz) {
    const cover = this.map.cover;
    const hx = Math.floor(sx / CELL), hz = Math.floor(sz / CELL);
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
    const blocks = (x, z) => cover[z * this.W + x] && Math.max(Math.abs(x - hx), Math.abs(z - hz)) > 1;
    if (!this.inBounds(cx, cz)) return Infinity;
    if (blocks(cx, cz)) return 0;
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDX = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
    const tDZ = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
    let tMX = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : Infinity;
    let tMZ = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : Infinity;
    for (;;) {
      let t;
      if (tMX < tMZ) { t = tMX; tMX += tDX; cx += stepX; }
      else { t = tMZ; tMZ += tDZ; cz += stepZ; }
      if (t > maxDist || !this.inBounds(cx, cz)) return Infinity;
      if (blocks(cx, cz)) return t;
    }
  }

  /**
   * 跳躍（震地擊）的落點：從 (ox, oz) 往 (tx, tz) 最多跳 maxDist。
   * 矮掩體、矮的物件可以越過；牆、窗戶、高的物件擋住（只能落在前面）；高低差不擋。
   * 落點要站得住（不是實心格、不是水），站不住就沿跳躍線往回找。回傳 { x, z }
   */
  leapTarget(ox, oz, tx, tz, maxDist, r) {
    let dx = tx - ox, dz = tz - oz;
    const d0 = Math.hypot(dx, dz);
    if (d0 < 1e-3) return { x: ox, z: oz };
    dx /= d0; dz /= d0;
    const d = Math.min(d0, maxDist);
    const STEP = 0.1;
    let reach = 0;
    for (let s = STEP; s <= d + 1e-6; s += STEP) {
      if (this._circleHits(ox + dx * s, oz + dz * s, r, (i) => this._leapBlocks(i))) break;
      reach = s;
    }
    if (reach < d && reach + STEP > d) reach = d;
    for (let s = reach; s > 0; s -= STEP) {
      const x = ox + dx * s, z = oz + dz * s;
      const c = this.cellIndex(x, z);
      if (c >= 0 && !isVoidFloor(this.map.floor[c])
        && !this._circleHits(x, z, r, (i) => this.solid[i] === 1)) return { x, z };
    }
    return { x: ox, z: oz };
  }
  /**
   * 閃現的落點：從 (ox, oz) 往 (tx, tz) 最多 maxDist，沿直線走得過去的最遠處。
   * 牆、窗戶、掩體、水都擋；高度照走路規則（一層以內可以上下，兩層以上不行）。回傳 { x, z }
   */
  blinkTarget(ox, oz, tx, tz, maxDist, r) {
    let dx = tx - ox, dz = tz - oz;
    const d0 = Math.hypot(dx, dz);
    if (d0 < 1e-3) return { x: ox, z: oz };
    dx /= d0; dz /= d0;
    const d = Math.min(d0, maxDist);
    const STEP = 0.1;
    let cell = this.cellIndex(ox, oz), reach = 0;
    for (let s = STEP; s <= d + 1e-6; s += STEP) {
      const x = ox + dx * s, z = oz + dz * s;
      const c = this.cellIndex(x, z);
      if (c < 0 || this._blocked(cell, c, { x, z })) break;
      if (this._circleHits(x, z, r, (i) => this.solid[i] === 1 || !this._reachable(cell, i))) break;
      cell = c;
      reach = s;
    }
    return { x: ox + dx * reach, z: oz + dz * reach };
  }
  /** 從格 a 能不能走進鄰近的格 b（同一格或可通行） */
  _reachable(a, b) { return a === b || Math.abs((a % this.W) - (b % this.W)) > 1 || Math.abs(((a / this.W) | 0) - ((b / this.W) | 0)) > 1 || this.pass(a, b); }

  /**
   * 臨時掩體（石壁）：把 cells 設成矮掩體，回傳還原用的資料。
   * 掩體擋路、擋子彈、不擋視線，跟地圖上的矮掩體同一套規則。
   */
  /** cover = false：只擋路，看得過也射得過（營火） */
  addTempCover(cells, cover = true) {
    const m = this.map;
    const saved = cells.map((i) => [i, m.solid[i], m.cover[i], m.wallType[i]]);
    for (const i of cells) { m.solid[i] = 1; if (cover) { m.cover[i] = 1; m.wallType[i] = WALL_TYPE.cover; } }
    updatePassability(m);
    this.pathRevision++;
    return saved;
  }
  removeTempCover(saved) {
    const m = this.map;
    for (const [i, solid, cover, type] of saved) { m.solid[i] = solid; m.cover[i] = cover; m.wallType[i] = type; }
    updatePassability(m);
    this.pathRevision++;
  }
  /** 打開上鎖的門：佔的格子變回一般地面 */
  openDoor(cells) {
    for (const i of cells) this.solid[i] = this.opaque[i] = this.sightOpaque[i] = this.reachBlock[i] = 0;
    updatePassability(this.map);
    this._regions = null;
    this.pathRevision++;
  }
  /** 可以升起臨時掩體的格子：一般地面（不是牆、水、階梯） */
  canRaiseCover(cx, cz) {
    if (!this.inBounds(cx, cz)) return false;
    const i = cz * this.W + cx, m = this.map;
    return !m.solid[i] && !m.ramp[i] && !m.slope[i] && !isVoidFloor(m.floor[i]);
  }

  /** 跳躍途中擋得住的格子：實心而且不是矮的（矮掩體、矮物件可以越過；窗戶不行） */
  _leapBlocks(i) {
    const m = this.map;
    return this.solid[i] === 1 && (!m.cover[i] || m.wallType[i] === WALL_TYPE.window);
  }
  /** 半徑 r 的圓碰不碰得到符合 test 的格子（出界算碰到） */
  _circleHits(x, z, r, test) {
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let cz = z0; cz <= z1; cz++) {
      for (let cx = x0; cx <= x1; cx++) {
        if (!this.inBounds(cx, cz)) return true;
        const i = cz * this.W + cx;
        if (!test(i)) continue;
        const px = Math.max(cx * CELL, Math.min(x, (cx + 1) * CELL));
        const pz = Math.max(cz * CELL, Math.min(z, (cz + 1) * CELL));
        if ((x - px) ** 2 + (z - pz) ** 2 < r * r) return true;
      }
    }
    return false;
  }

  /** 從 a 打 b 時，中間有沒有擋得住攻擊者的掩體（含只擋子彈的樹） */
  coverBetween(ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return false;
    if (this._dda(this.map.shotBlock, ax, az, dx / d, dz / d, d) < d) return true;
    return this.coverDist(ax, az, dx / d, dz / d, d) < d;
  }

  /** 從 a 打 b 時，擋住的只有子彈有機會穿過的矮掩體或窗戶（沒有樹） */
  lowCoverBetween(a, b) {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
    if (d < 1e-4 || this._dda(this.map.shotBlock, a.x, a.z, dx / d, dz / d, d) < d) return false;
    return this.coverDist(a.x, a.z, dx / d, dz / d, d) < d;
  }

  shelteredFrom(threat, pos) {
    return !this.hasLOS(threat.x, threat.z, pos.x, pos.z, threat.y, pos.y) ||
      this.coverBetween(threat.x, threat.z, pos.x, pos.z);
  }

  /**
   * 找能躲開來彈方向的可走路徑。空陣列表示目前已在掩體後。
   * options 除了 findPath 的選項，還有 center（在這附近找，預設是自己）與 taken(point)（已被占用的位置）。
   */
  findCoverPath(from, threat, radius, range = 5, { center = from, taken = null, ...options } = {}) {
    if (this.shelteredFrom(threat, from) && (center === from || from.distanceTo(center) <= range)) return [];
    const points = [];
    for (let reach = 1.25; reach <= range; reach *= 2) {
      for (let i = 0; i < 12; i++) {
        const a = i * Math.PI / 6;
        const [x, z] = this.toCell(center.x + Math.sin(a) * reach, center.z + Math.cos(a) * reach);
        if (this.isSolid(x, z)) continue;
        const point = this.cellCenter(x, z);
        if (taken?.(point) || !this.shelteredFrom(threat, point)) continue;
        if (this.clearPath(from, point, radius)) return [point];
        points.push(point);
      }
    }
    for (const point of points.slice(0, 6)) {
      const path = this.findPath(from, point, radius, options);
      const end = path?.at(-1);
      if (end && end.distanceTo(point) < CELL * 0.35 && this.shelteredFrom(threat, end)) return path;
    }
    return null;
  }

  /** 實際的直線（彈道、攻擊範圍）有沒有被擋住 */
  hasLOS(ax, az, bx, bz, ha = 0, hb = ha) {
    return this._clearLine(ax, az, bx, bz, ha, hb);
  }

  /**
   * 看不看得到：同 hasLOS，但比觀察者腳下（ha）高不到 SIGHT_LEVELS 層的地形不擋視線，
   * 牆（外牆、建築牆、山）則不管站多高都擋
   */
  hasSightLOS(ax, az, bx, bz, ha = 0, hb = ha) {
    return this._clearLine(ax, az, bx, bz, ha, hb, sightSkipTop(ha), true);
  }

  _clearLine(ax, az, bx, bz, ha, hb, skipBelow, sight = false) {
    const dx = bx - ax, dz = bz - az, d = Math.hypot(dx, dz);
    if (d < 1e-4) {
      return !this.floorBlocks({ x: ax, y: ha, z: az }, { x: bx, y: hb, z: bz });
    }
    return this.solidDist(ax, ha + 1, az, dx / d, (hb - ha) / d, dz / d, d, skipBelow, sight) >= d - 1e-3;
  }

  /** 站在 from 伸手碰得到 to 嗎：中間不能隔著牆、窗戶或關著的門。橋面底下的牆不算 */
  canReach(from, to) {
    const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz);
    if (d < 1e-4) return true;
    let clear = true;
    this.traceTerrain(from.x, from.z, dx / d, dz / d, d, (i, cx, cz) => {
      if (!this.reachBlock[i] || this.deckAt((cx + 0.5) * CELL, (cz + 0.5) * CELL, from.y)) return false;
      clear = false;
      return true;
    });
    return clear;
  }

  hasTerrainLOS(ax, az, bx, bz, ha, hb = ha) {
    const dx = bx - ax, dz = bz - az;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return true;
    const wall = this.opaqueDist(ax, az, dx / d, dz / d, d, true);
    if (wall < d - 1e-3) return false;
    return this.terrainDist(ax, ha + 1, az, dx / d, (hb - ha) / d, dz / d, d) >= d - 1e-3;
  }

  /** 身體最先看得到的高度；sight：用視線規則（低地形不擋），否則用彈道直線 */
  visibleBodyHeight(from, body, scale = 1, sight = false) {
    const los = sight ? this.hasSightLOS : this.hasLOS;
    for (const height of BODY_SIGHT_HEIGHTS) {
      const lift = height * scale;
      if (los.call(this, from.x, from.z, body.x, body.z, from.y, body.y + lift - 1)) return lift;
    }
    return null;
  }

  /** 從高度 y 沿直線走過去，每一步跨格都要能通行。回傳走到的節點，走不過去是 -1；經過橋面時 _onDeck 設為 true */
  _walkTo(ox, y, oz, dx, dz, maxDist) {
    let cx = Math.floor(ox / CELL), cz = Math.floor(oz / CELL);
    let node = this.navNode(ox, oz, y);
    const N = this.solid.length;
    if (node < 0 || (node < N && this.solid[node])) return -1;
    if (node >= N) this._onDeck = true;
    const stepX = dx > 0 ? 1 : -1, stepZ = dz > 0 ? 1 : -1;
    const tDX = dx !== 0 ? Math.abs(CELL / dx) : Infinity;
    const tDZ = dz !== 0 ? Math.abs(CELL / dz) : Infinity;
    let tMX = dx !== 0 ? (dx > 0 ? (cx + 1) * CELL - ox : ox - cx * CELL) / Math.abs(dx) : Infinity;
    let tMZ = dz !== 0 ? (dz > 0 ? (cz + 1) * CELL - oz : oz - cz * CELL) / Math.abs(dz) : Infinity;
    for (;;) {
      let t, d;
      if (tMX < tMZ) { t = tMX; tMX += tDX; cx += stepX; d = dx > 0 ? 3 : 2; }
      else { t = tMZ; tMZ += tDZ; cz += stepZ; d = dz > 0 ? 1 : 0; }
      if (t > maxDist) return node;
      node = this.navStep(node, d);
      if (node < 0) return -1;
      if (node >= N) this._onDeck = true;
    }
  }

  /** 線段（含半徑）是否可走。a.y、b.y 分辨橋面與橋下，兩端不在同一層相通的路上就不算 */
  clearPath(a, b, r) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    if (d < 1e-4) return this.navNode(a.x, a.z, a.y) === this.navNode(b.x, b.z, b.y);
    const ux = dx / d, uz = dz / d;
    const nx = -uz * r, nz = ux * r;
    this._onDeck = false;
    for (const s of [0, 1, -1]) {
      const end = this._walkTo(a.x + nx * s, a.y, a.z + nz * s, ux, uz, d);
      if (end < 0 || (s === 0 && this.decks.length && end !== this.navNode(b.x, b.z, b.y))) return false;
    }
    // 橋頭和欄杆的碰撞比格子細：經過橋面的線直接用實際移動走一次
    if (!this._onDeck) return true;
    const probe = _probe.copy(a);
    return !this.move(probe, dx, dz, r, true);
  }

  nearestFree(cx, cz) {
    for (let r = 1; r < Math.ceil(6 / CELL); r++)
      for (let oz = -r; oz <= r; oz++)
        for (let ox = -r; ox <= r; ox++)
          if (!this.isSolid(cx + ox, cz + oz)) return [cx + ox, cz + oz];
    return null;
  }

  /**
   * 每個尋路節點（地面格與橋面格）屬於哪一塊走得通的區域（-1 = 實心格）。
   * 開場算一次，之後的石壁等暫時障礙不影響。
   */
  get regions() {
    if (this._regions) return this._regions;
    const region = (this._regions = new Int32Array(this.navCount).fill(-1));
    const queue = [];
    for (let s = 0, id = 0; s < this.navCount; s++) {
      if (region[s] >= 0 || this.solid[s]) continue;
      region[s] = id;
      queue.length = 0;
      queue.push(s);
      for (let k = 0; k < queue.length; k++) {
        for (let d = 0; d < 4; d++) {
          const j = this.navStep(queue[k], d);
          if (j >= 0 && region[j] < 0) { region[j] = id; queue.push(j); }
        }
      }
      id++;
    }
    return region;
  }

  /** 兩個位置走不走得通（上鎖的門關著時算不通） */
  connected(a, b) {
    const i = this.navNode(a.x, a.z, a.y), j = this.navNode(b.x, b.z, b.y);
    return i >= 0 && j >= 0 && this.regions[i] === this.regions[j];
  }

  /** pos 附近隨機一格可站的位置，只挑從 pos 走得到的，不會落到隔壁爬不下來的石壁上。同一格有橋面和橋下時選離 pos.y 近的那層 */
  randomFloorNear(pos, radius) {
    const from = this.navNode(pos.x, pos.z, pos.y);
    const region = from < 0 ? -1 : this.regions[from];
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * radius;
      const node = this.nearestLayer(pos.x + Math.sin(a) * r, pos.z + Math.cos(a) * r, pos.y);
      if (node >= 0 && !this.solid[node] && (region < 0 || this.regions[node] === region)) return this.navPoint(node);
    }
    return null;
  }

  /** (x, z) 這一格裡高度最接近 y 的節點，不要求 y 剛好在行走面上；出界回傳 -1 */
  nearestLayer(x, z, y) {
    const cell = this.cellIndex(x, z);
    if (cell < 0) return -1;
    let best = cell, gap = this.solid[cell] ? Infinity : Math.abs(this.heightAt(x, z) - y);
    for (const deck of this.decks) {
      const off = Math.abs(deck.height - y);
      if (off <= gap && deckContains(deck, x, z)) { gap = off; best = this.nav.nodes.get(deck).get(cell); }
    }
    return best;
  }

  /** 離 pos 最近、從 from 走得到的位置；pos 本身走得到就是原地 */
  reachableNear(from, pos) {
    const at = pos.clone(), layer = this.nearestLayer(pos.x, pos.z, pos.y);
    if (layer >= 0) at.y = layer < this.solid.length ? this.heightAt(pos.x, pos.z) : this.navPoint(layer).y;
    if (this.connected(from, at)) return at;
    const { regions } = this, region = regions[this.navNode(from.x, from.z, from.y)];
    let best = -1, gap = Infinity;
    for (let n = 0; n < regions.length; n++) {
      if (regions[n] !== region) continue;
      const cell = this.navCell(n), dx = (cell % this.W + 0.5) * CELL - pos.x, dz = (((cell / this.W) | 0) + 0.5) * CELL - pos.z;
      const d = dx * dx + dz * dz;
      if (d < gap) { gap = d; best = n; }
    }
    return best < 0 ? from.clone() : this.navPoint(best);
  }

  /**
   * 滑鼠射線打在地形上的點：地面往上 lift 公尺的高度面（角色胸口），找第一個交點。
   * 找不到時退回 fallbackY 的水平面。
   */
  aimRay(ray, out, lift = 1, fallbackY = 1) {
    const o = ray.origin, d = ray.direction;
    const feet = fallbackY - lift, abyss = abyssSurface(this.map);
    // 游標指著深淵時落在崖頂的高度（不超過腳下），不會沿視線一路落到深處而偏掉
    const floorAt = (x, z) => {
      const c = abyss ? this.cellIndex(x, z) : -1;
      if (c >= 0 && this.map.floor[c] === TERRAIN.abyss && !this.deckAt(x, z, feet)) return Math.min(feet, abyss.bank(c % this.W, (c / this.W) | 0));
      return this.walkHeightAt(x, z, feet);
    };
    const below = (t) => o.y + d.y * t - (floorAt(o.x + d.x * t, o.z + d.z * t) + lift);
    const STEP = 0.4;
    let prev = 0;
    for (let t = STEP; t < 120; t += STEP) {
      if (below(t) <= 0) {
        let lo = prev, hi = t;
        for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (below(m) <= 0) hi = m; else lo = m; }
        return out.copy(o).addScaledVector(d, hi);
      }
      prev = t;
    }
    const t = d.y < -1e-4 ? (fallbackY - o.y) / d.y : 0;
    return out.copy(o).addScaledVector(d, t);
  }

  /** 填入起點節點到各節點中心的可走距離，只搜尋指定上限以內。distances 長度是 navCount。 */
  fillPathDistances(start, limit, distances) {
    distances.fill(Infinity);
    if (start < 0 || this.solid[start]) return;
    const open = new MinHeap();
    const settled = new Uint8Array(distances.length);
    distances[start] = 0;
    open.push(start, 0);
    while (open.size) {
      const cell = open.pop();
      if (settled[cell]) continue;
      settled[cell] = 1;
      for (const [dx, dz, cost] of DIRS) {
        const next = this.navNeighbor(cell, dx, dz);
        if (next < 0 || settled[next]) continue;
        const distance = distances[cell] + cost * CELL;
        if (distance > limit || distance >= distances[next]) continue;
        distances[next] = distance;
        open.push(next, distance);
      }
    }
  }

  /** 能直接走過去就回傳只有終點的路線，不行是 null。很快，不用排隊 */
  straightPath(from, to, r = 0.45) {
    const free = (node) => node >= 0 && !this.solid[node];
    if (!free(this.navNode(from.x, from.z, from.y)) || !free(this.navNode(to.x, to.z, to.y))) return null;
    const end = new THREE.Vector3(to.x, this.walkHeightAt(to.x, to.z, to.y), to.z);
    return this.clearPath(from, end, r) ? [end] : null;
  }

  /**
   * A*（8 方向、不切角）+ 路徑平滑，回傳世界座標點陣列（不含起點）。
   * from.y、to.y 分辨橋面與橋下，路線只在樓板接點上下橋。
   * limit：最多展開幾格。weights：Map<節點, 成本倍率 ≥ 1>，走進這些節點比較貴。
   * result：傳入物件時寫回 reached（能不能走到目標；目標在牆裡時，走到旁邊的空格也算）
   * 與 limited（因為搜尋上限而沒找完，不代表走不到）。
   */
  findPath(from, to, r = 0.45, { limit = PATH_NODE_LIMIT, weights = null, result = null } = {}) {
    if (result) result.reached = result.limited = false;
    const W = this.W;
    let start = this.navNode(from.x, from.z, from.y);
    let goal = this.navNode(to.x, to.z, to.y);
    const free = (node) => node >= 0 && !this.solid[node]; // 橋面節點不在 solid 裡，一律可站
    const goalPt = new THREE.Vector3(to.x, this.walkHeightAt(to.x, to.z, to.y), to.z);
    const straight = weights?.size ? null : this.straightPath(from, goalPt, r);
    if (straight) {
      if (result) result.reached = true;
      return straight;
    }
    let exactGoal = true;
    if (!free(goal)) {
      const n = this.nearestFree(...this.toCell(to.x, to.z));
      if (!n) return null;
      goal = n[1] * W + n[0];
      exactGoal = false;
    }
    if (!free(start)) {
      const n = this.nearestFree(...this.toCell(from.x, from.z));
      if (!n) return null;
      start = n[1] * W + n[0];
    }
    const goalCell = this.navCell(goal), gx = goalCell % W, gz = (goalCell / W) | 0;
    const g = this._g, parent = this._parent, seen = this._seen, closed = this._closed;
    const gen = ++this._gen;
    if (gen === 0xffffffff) { seen.fill(0); closed.fill(0); this._gen = 1; }
    const G = this._gen;
    seen[start] = G; g[start] = 0; parent[start] = -1;
    const h = (node) => { const i = this.navCell(node), x = i % W, z = (i / W) | 0; const ax = Math.abs(x - gx), az = Math.abs(z - gz); return Math.max(ax, az) + 0.414 * Math.min(ax, az); };
    const open = new MinHeap();
    open.push(start, h(start));
    let found = false, expanded = 0, best = start, bestH = h(start);
    while (open.size) {
      const cur = open.pop();
      if (closed[cur] === G) continue;
      if (cur === goal) { found = true; break; }
      closed[cur] = G;
      const hc = h(cur);
      if (hc < bestH) { bestH = hc; best = cur; }
      if (++expanded > limit) { if (result) result.limited = true; break; }
      for (const [ox, oz, cost] of DIRS) {
        const ni = this.navNeighbor(cur, ox, oz);
        if (ni < 0 || closed[ni] === G) continue;
        const ng = g[cur] + (weights ? cost * (weights.get(ni) ?? 1) : cost);
        if (seen[ni] !== G || ng < g[ni]) { seen[ni] = G; g[ni] = ng; parent[ni] = cur; open.push(ni, ng + h(ni)); }
      }
    }
    if (result) result.reached = found;
    if (!found) {
      // 走不到（或搜尋太大）：先走到目前最接近目標的地方
      if (best === start) return null;
      goal = best;
      exactGoal = false;
    }
    const cells = [];
    for (let i = goal; i !== -1 && i !== start; i = parent[i]) cells.push(i);
    cells.reverse();
    const pts = [from.clone()];
    for (const i of cells) pts.push(this.navPoint(i));
    if (exactGoal && pts.length > 1) pts[pts.length - 1] = goalPt;
    else if (exactGoal) pts.push(goalPt);

    // 拉直：能直接走到就跳過中間點
    const out = [];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !(this.clearPath(pts[i], pts[j], r) &&
        (!weights || this._lineCost(pts[i], pts[j], weights) <= g[cells[j - 1]] - (i ? g[cells[i - 1]] : 0) + 0.5))) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  }

  /** 直線走過去的加權成本（格）；拉直路線時用，避免抄近路穿過昂貴的格子 */
  _lineCost(a, b, weights) {
    const dx = b.x - a.x, dz = b.z - a.z;
    const length = Math.hypot(dx, dz) / CELL;
    const n = Math.max(1, Math.ceil(length * 2));
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n;
      sum += weights.get(this.navNode(a.x + dx * t, a.z + dz * t, a.y + (b.y - a.y) * t)) ?? 1;
    }
    return sum * length / n;
  }

  /** 把路線兩側 radius 公尺內、同一層的節點標成 cost 倍，給 findPath 的 weights 用；可傳入既有的 Map 疊加 */
  pathWeights(from, path, radius, cost, weights = new Map()) {
    const reach = Math.ceil(radius / CELL);
    let a = from;
    for (const b of path) {
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / CELL));
      for (let k = 0; k <= n; k++) {
        const x = a.x + (b.x - a.x) * k / n, z = a.z + (b.z - a.z) * k / n;
        const [cx, cz] = this.toCell(x, z);
        for (let oz = -reach; oz <= reach; oz++) {
          for (let ox = -reach; ox <= reach; ox++) {
            if (Math.hypot(ox, oz) * CELL > radius || !this.inBounds(cx + ox, cz + oz)) continue;
            const cell = this.nearestLayer((cx + ox + 0.5) * CELL, (cz + oz + 0.5) * CELL, a.y + (b.y - a.y) * k / n);
            weights.set(cell, Math.max(cost, weights.get(cell) ?? 1));
          }
        }
      }
      a = b;
    }
    return weights;
  }

  /** 建立地圖的模型，回傳河水的時間。ready：同一張地圖上一場留下的（takeMeshes），直接沿用 */
  buildMeshes(scene, ready = null) {
    if (ready) for (const mesh of ready.meshes) scene.add(mesh);
    else {
      const before = scene.children.length;
      const riverTime = buildMapArt(scene, this.map);
      const deckMeshes = buildPlatformMeshes(scene, this.decks, this.map);
      ready = { riverTime, deckMeshes, meshes: scene.children.slice(before) };
      for (const mesh of ready.meshes) freezeMatrices(mesh);
    }
    this.built = ready;
    this.deckMeshes = ready.deckMeshes;
    return ready.riverTime;
  }

  /** 把地圖的模型從場景拿出來，恢復成剛建好的樣子，給下一場的 buildMeshes 用 */
  takeMeshes(scene) {
    for (const mesh of this.deckMeshes) this.fadeDeck(mesh, false);
    for (const mesh of this.built.meshes) scene.remove(mesh);
    return this.built;
  }
}
