/**
 * 地圖編輯器的格子工具：筆刷形狀、直線、填滿、高度操作（加高、降低、整平、彎曲交界、墊平台），
 * 以及剪貼簿／印章（複製、旋轉、翻轉、貼上）。
 */
import { mapSite } from '../data/bossSites.js';
import { DOOR_SIDES } from '../data/keys.js';
import { S, inb, gridOf, setCell, original, touchObjects, cloneObjs, OBJ, OBJECT_KEYS, footprintSize } from './state.js';
import { WALL_CHARS, FLOOR_CHARS, VOID_CHARS, MAX_HEIGHT_LEVEL, heightLevel, levelCell, readHeightSetting } from '../data/terrain.js';

// ---------- 高度操作筆刷（高度圖調色盤裡 @ 開頭的） ----------
export const HEIGHT_OPS = {
  '@up': '加高一層',
  '@down': '降低一層',
  '@flat': '整平（取下筆那格的高度）',
  '@rough': '彎曲交界（把直線的高低交界扭彎）',
  '@terrace': '墊成平台（高差兩層以上墊成一階一階）',
};

/** 筆刷範圍：以 (x, y) 為中心、邊長 size 的正方形 */
export function brushCells(x, y, size = S.size) {
  const lo = -Math.floor((size - 1) / 2), out = [];
  for (let dy = lo; dy < lo + size; dy++) for (let dx = lo; dx < lo + size; dx++) if (inb(x + dx, y + dy)) out.push([x + dx, y + dy]);
  return out;
}
/** 直線（Bresenham）上的每一格 */
export function lineCells(x0, y0, x1, y1) {
  const out = [];
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return out;
}
/** 直線加上筆刷粗細 */
export function thickLine(x0, y0, x1, y1) {
  const seen = new Set(), out = [];
  for (const [x, y] of lineCells(x0, y0, x1, y1)) for (const [a, b] of brushCells(x, y)) {
    const k = b * S.W + a;
    if (!seen.has(k)) { seen.add(k); out.push([a, b]); }
  }
  return out;
}
export const normRect = ({ x0, y0, x1, y1 }) => ({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) });
/** 矩形的格子；hollow＝只要外框（厚度＝筆刷大小） */
export function rectCells(r, hollow = false) {
  const { x0, y0, x1, y1 } = normRect(r), t = S.size, out = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!inb(x, y)) continue;
    if (hollow && x - x0 >= t && x1 - x >= t && y - y0 >= t && y1 - y >= t) continue;
    out.push([x, y]);
  }
  return out;
}
/** 油漆桶：跟起點同一個字元、上下左右相連的格子（有選取範圍時只在範圍內） */
export function floodCells(x, y, layer) {
  if (!inb(x, y)) return [];
  const grid = gridOf(layer), ch = grid[y][x], W = S.W;
  const sel = S.sel;
  const inside = (a, b) => inb(a, b) && (!sel || (a >= sel.x0 && a <= sel.x1 && b >= sel.y0 && b <= sel.y1));
  if (!inside(x, y)) return [];
  const seen = new Uint8Array(W * S.H), out = [[x, y]];
  seen[y * W + x] = 1;
  for (let k = 0; k < out.length; k++) {
    const [cx, cy] = out[k];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy;
      if (!inside(nx, ny) || seen[ny * W + nx] || grid[ny][nx] !== ch) continue;
      seen[ny * W + nx] = 1;
      out.push([nx, ny]);
    }
  }
  return out;
}

// ---------- 把筆刷套到一批格子上 ----------
/**
 * 用目前的筆刷改這些格子。高度操作每格每筆只套一次（拖曳時不會一直加高）。
 * stroke：這一筆的狀態 { done: Set, flat: 整平高度, seed }
 */
export function applyBrush(cells, stroke) {
  const layer = S.mode, b = S.brush[layer];
  if (layer === 'height' && b.startsWith('@')) return applyHeightOp(b, cells, stroke);
  for (const [x, y] of cells) setCell(x, y, layer, b);
}

const solidFloor = (x, y) => !!WALL_CHARS[S.L[y][x]] || VOID_CHARS.includes(S.L[y][x]);
function applyHeightOp(op, cells, stroke) {
  const fresh = [];
  for (const [x, y] of cells) {
    const k = y * S.W + x;
    if (stroke.done.has(k)) continue;
    stroke.done.add(k);
    fresh.push([x, y]);
  }
  if (op === '@up' || op === '@down') {
    raiseCells(fresh, op === '@up' ? 1 : -1);
  } else if (op === '@flat') {
    for (const [x, y] of fresh) if (heightLevel(S.Hm[y][x]) >= 0) setCell(x, y, 'height', stroke.flat);
  } else if (op === '@rough') {
    // 跟產生器一樣：兩層雜訊，大的彎曲（±4 格）加小的鋸齒（±1.5 格），從這一筆開始前的高度取樣
    const s = stroke.seed;
    for (const [x, y] of fresh) {
      if (heightLevel(S.Hm[y][x]) < 0 || solidFloor(x, y)) continue;
      const dx = (vnoise(x + 900 + s, y, 11) - 0.5) * 8 + (vnoise(x + 300 + s, y, 4) - 0.5) * 3;
      const dy = (vnoise(x, y + 700 + s, 11) - 0.5) * 8 + (vnoise(x, y + 500 + s, 4) - 0.5) * 3;
      const sx = Math.round(x + dx), sy = Math.round(y + dy);
      if (!inb(sx, sy) || solidFloor(sx, sy)) continue;
      const src = original(sx, sy, 'height');
      if (heightLevel(src) >= 0) setCell(x, y, 'height', src);
    }
  } else if (op === '@terrace') {
    terrace(cells);
  }
}
/** 範圍內的平地加高或降低 d 層（階梯、斜坡不變）。要在 beginEdit() 之後 */
export function raiseCells(cells, d) {
  for (const [x, y] of cells) {
    const level = heightLevel(S.Hm[y][x]);
    if (level >= 0) setCell(x, y, 'height', levelCell(level + d));
  }
}
/** 墊平台：範圍內每格至少要是「附近（半徑 2）最高的格子 − 1」，反覆做到不再變。只改範圍內的格子 */
export function terrace(cells, r = 2) {
  const area = cells.filter(([x, y]) => heightLevel(S.Hm[y][x]) >= 0 && !solidFloor(x, y));
  let again = true, guard = 0;
  while (again && guard++ <= MAX_HEIGHT_LEVEL) {
    again = false;
    for (const [x, y] of area) {
      const level = heightLevel(S.Hm[y][x]);
      let need = level;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (i * i + j * j > r * r + 1 || !inb(x + i, y + j)) continue;
        const neighbor = heightLevel(S.Hm[y + j][x + i]);
        if (neighbor >= 0 && !solidFloor(x + i, y + j)) need = Math.max(need, neighbor - 1);
      }
      if (need > level) { setCell(x, y, 'height', levelCell(need)); again = true; }
    }
  }
}

// 數值雜訊（跟 tools/gen-harbor.mjs 同一種）
const hashN = (x, y) => { const h = Math.imul(x * 374761393 + y * 668265263, 1274126177); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
function vnoise(x, y, s) {
  const fx = x / s, fy = y / s, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
  const u = tx * tx * (3 - 2 * tx), v = ty * ty * (3 - 2 * ty);
  const a = hashN(ix, iy), b = hashN(ix + 1, iy), c = hashN(ix, iy + 1), d = hashN(ix + 1, iy + 1);
  return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
}

// ---------- 剪貼簿 ----------
/** 剪貼簿／印章會帶的物件（出生點、撤離點、Boss 點、分區名稱是整張地圖層級的，不跟著複製） */
export const CLIP_KEYS = ['PROPS', 'CRATES', 'ENEMY_SPAWNS'];
/** 範圍裡的物件（道具與箱子看佔地中心，其他看座標） */
export function objectsIn(r, keys = OBJECT_KEYS) {
  const out = [];
  for (const k of keys) for (const o of S.O[k]) {
    const [x, y] = OBJ[k].get(o), [w, h] = OBJ[k].size(o);
    const cx = Math.floor(x + w / 2 - (w > 1 ? 0.5 : 0)), cy = Math.floor(y + h / 2 - (h > 1 ? 0.5 : 0));
    if (cx >= r.x0 && cx <= r.x1 && cy >= r.y0 && cy <= r.y1) out.push({ k, o });
  }
  return out;
}
/** 把選取範圍做成剪貼簿：{ w, h, L（字串陣列）, Hm（二維高度格）, objs（座標相對左上角） } */
export function copyRegion(r) {
  const { x0, y0, x1, y1 } = r, w = x1 - x0 + 1, h = y1 - y0 + 1;
  const L = [], Hm = [];
  for (let y = y0; y <= y1; y++) { L.push(S.L[y].slice(x0, x1 + 1).join('')); Hm.push(S.Hm[y].slice(x0, x1 + 1)); }
  const objs = Object.fromEntries(OBJECT_KEYS.map((k) => [k, []]));
  for (const { k, o } of objectsIn(r, CLIP_KEYS)) {
    const c = cloneObjs(o), [x, y] = OBJ[k].get(c);
    OBJ[k].set(c, x - x0, y - y0);
    objs[k].push(c);
  }
  return { w, h, L, Hm, objs };
}

const ROT_STAIR = { '^': '>', '>': 'v', v: '<', '<': '^' };
const FLIPH_STAIR = { '<': '>', '>': '<' };
const FLIPV_STAIR = { '^': 'v', v: '^' };
/**
 * 變換剪貼簿：rot＝順時針轉 90°、fh＝左右翻、fv＝上下翻。
 * 格子、階梯方向、物件位置與轉向一起變。
 */
export function transformClip(clip, kind) {
  const { w, h } = clip;
  const nw = kind === 'rot' ? h : w, nh = kind === 'rot' ? w : h;
  // 新格子 (x, y) 來自舊格子哪裡
  const from = kind === 'rot' ? (x, y) => [y, h - 1 - x] : kind === 'fh' ? (x, y) => [w - 1 - x, y] : (x, y) => [x, h - 1 - y];
  const stairMap = kind === 'rot' ? ROT_STAIR : kind === 'fh' ? FLIPH_STAIR : FLIPV_STAIR;
  const L = [], Hm = [];
  for (let y = 0; y < nh; y++) {
    let l = '';
    const hm = [];
    for (let x = 0; x < nw; x++) {
      const [sx, sy] = from(x, y);
      l += clip.L[sy][sx];
      const c = clip.Hm[sy][sx];
      hm.push(stairMap[c] || c);
    }
    L.push(l); Hm.push(hm);
  }
  // 舊的範圍 [x, x+fw)×[y, y+fh) 變換後的左上角
  const moveRect = (x, y, fw, fh) => (kind === 'rot' ? [h - (y + fh), x] : kind === 'fh' ? [w - (x + fw), y] : [x, h - (y + fh)]);
  const objs = cloneObjs(clip.objs);
  for (const k of OBJECT_KEYS) for (const o of objs[k] || []) {
    const [x, y] = OBJ[k].get(o), [fw, fh] = OBJ[k].size(o);
    if (k === 'PROPS') {
      const t = o[3] || 0;
      const [nx, ny] = moveRect(x, y, fw, fh);
      o[3] = kind === 'rot' ? (t + 3) % 4 : kind === 'fh' ? (t % 2 ? (t + 2) % 4 : t) : (t % 2 ? t : (t + 2) % 4);
      OBJ[k].set(o, nx, ny);
    } else if (k === 'CRATES') {
      // 箱子沒有轉向：保持原本的佔地大小，中心跟著走
      const [nx, ny] = moveRect(x, y, fw, fh);
      const [rw, rh] = kind === 'rot' ? [fh, fw] : [fw, fh];
      OBJ[k].set(o, Math.round(nx + rw / 2 - fw / 2), Math.round(ny + rh / 2 - fh / 2));
    } else if (k === 'DOORS') {
      if (o.boss) o.boss.cell = moveRect(...o.boss.cell, 1, 1);
      [o.x, o.y] = moveRect(x, y, fw, fh);
      if (kind === 'rot') [o.w, o.h] = [fh, fw];
      if (o.inside) o.inside = turnSide(o.inside, kind);
    } else if (k === 'BOSS_SPAWNS') {
      mapSite(o, ([a, b]) => moveRect(a, b, 1, 1), ([a, b, rw, rh]) => [...moveRect(a, b, rw, rh), ...(kind === 'rot' ? [rh, rw] : [rw, rh])]);
    } else {
      OBJ[k].set(o, ...moveRect(x, y, 1, 1));
    }
  }
  return { w: nw, h: nh, L, Hm, objs, name: clip.name };
}

/** 單向門的裡面在旋轉或翻轉後朝哪一側 */
function turnSide(side, kind) {
  const [dx, dy] = DOOR_SIDES[side], to = kind === 'rot' ? [-dy, dx] : kind === 'fh' ? [-dx, dy] : [dx, -dy];
  return Object.keys(DOOR_SIDES).find((s) => DOOR_SIDES[s][0] === to[0] && DOOR_SIDES[s][1] === to[1]);
}

/** 浮動剪貼簿的左上角（滑鼠在中間） */
export function floatOrigin(fl, hx, hy) {
  return [hx - Math.floor(fl.w / 2), hy - Math.floor(fl.h / 2)];
}
const mostCommonLevel = (cells) => {
  const n = new Array(MAX_HEIGHT_LEVEL + 1).fill(0);
  for (const c of cells) {
    const level = heightLevel(c);
    if (level >= 0) n[level]++;
  }
  let best = -1, bi = 0;
  for (let i = 0; i < n.length; i++) if (n[i] > best) { best = n[i]; bi = i; }
  return best > 0 ? bi : null;
};
/** 貼上的高度要加多少：剪貼簿最常見的高度 → 目標位置最常見的高度 */
export function pasteHeightOffset(fl, ox, oy) {
  const src = mostCommonLevel(fl.Hm.flat());
  const dst = [];
  for (let y = 0; y < fl.h; y++) for (let x = 0; x < fl.w; x++) if (inb(ox + x, oy + y)) dst.push(S.Hm[oy + y][ox + x]);
  const d = mostCommonLevel(dst);
  return src == null || d == null ? 0 : d - src;
}
/**
 * 貼上。opt：{ layout, height, objects, relative（高度跟著目標地面）, wallsOnly（只貼牆與掩體）}
 * 要在 beginEdit() 之後呼叫。
 */
export function pasteClip(fl, ox, oy, opt) {
  const off = opt.height && opt.relative ? pasteHeightOffset(fl, ox, oy) : 0;
  for (let y = 0; y < fl.h; y++) for (let x = 0; x < fl.w; x++) {
    const tx = ox + x, ty = oy + y;
    if (!inb(tx, ty)) continue;
    const l = fl.L[y][x];
    if (l === ' ') continue; // 印章的空白＝透明
    const isWall = !!WALL_CHARS[l];
    if (opt.layout && (!opt.wallsOnly || isWall)) setCell(tx, ty, 'layout', l);
    if (opt.height && !opt.wallsOnly) {
      const c = fl.Hm[y][x];
      const level = heightLevel(c);
      setCell(tx, ty, 'height', level >= 0 ? levelCell(level + off) : c);
    }
  }
  if (opt.objects) {
    touchObjects();
    for (const k of CLIP_KEYS) for (const o of fl.objs[k] || []) {
      const c = cloneObjs(o), [x, y] = OBJ[k].get(c);
      if (!inb(ox + x, oy + y)) continue;
      OBJ[k].set(c, ox + x, oy + y);
      S.O[k].push(c);
    }
  }
}

/** 地圖整張擴大或裁切：上下左右各加幾格（負數＝裁掉），新的格子填 fill／level，物件跟著移動 */
export function resizeMap(top, bottom, left, right, fill, level) {
  const W = S.W + left + right, H = S.H + top + bottom;
  if (W < 8 || H < 8 || W > 1000 || H > 1000) throw new Error('改完的大小要在 8～1000 格之間');
  if (!FLOOR_CHARS[fill] && !WALL_CHARS[fill]) throw new Error(`不認得的配置字元 '${fill}'`);
  const fillHeight = levelCell(readHeightSetting(level));
  const L = [], Hm = [];
  for (let y = 0; y < H; y++) {
    const sy = y - top, lr = [], hr = [];
    for (let x = 0; x < W; x++) {
      const sx = x - left, ok = sy >= 0 && sy < S.H && sx >= 0 && sx < S.W;
      lr.push(ok ? S.L[sy][sx] : fill);
      hr.push(ok ? S.Hm[sy][sx] : fillHeight);
    }
    L.push(lr); Hm.push(hr);
  }
  S.L = L; S.Hm = Hm; S.W = W; S.H = H;
  for (const k of OBJECT_KEYS) {
    S.O[k] = S.O[k].filter((o) => {
      const [x, y] = OBJ[k].get(o);
      OBJ[k].set(o, x + left, y + top);
      return x + left >= 0 && y + top >= 0 && x + left < W && y + top < H;
    });
  }
  // 矩形平移後裁在新地圖內，完全在外面的拿掉
  const shiftRect = ([x, y, w, h]) => {
    const x0 = Math.max(0, x + left), y0 = Math.max(0, y + top);
    const x1 = Math.min(W, x + left + w), y1 = Math.min(H, y + top + h);
    return x1 > x0 && y1 > y0 ? [[x0, y0, x1 - x0, y1 - y0]] : [];
  };
  for (const d of S.O.DISTRICTS) {
    if (!d.parts) continue;
    d.parts = d.parts.flatMap((p) => shiftRect(p.rect).map((rect) => ({ ...p, rect })));
    if (!d.parts.length) delete d.parts;
  }
  S.surfaces.platforms = S.surfaces.platforms.flatMap((p) => {
    const rects = p.rects.flatMap(shiftRect);
    return rects.length ? [{ ...p, rects }] : [];
  });
  const ids = new Set(S.surfaces.platforms.map((p) => p.id));
  S.surfaces.floorLinks = S.surfaces.floorLinks.filter((link) => ids.has(link.platform));
  S.surfaceSel = null;
  S.objSel = [];
}

export { footprintSize };
