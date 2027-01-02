import { LEVEL_H, TERRAIN, WALL_STYLE } from './terrain.js';
import { MOUNTAIN_PAD, smoothNoise } from './wallGeometry.js';

/**
 * 深淵的階梯狀岩壁，純畫面用（規則上深淵格是高度 0 的不可走格，不擋視線與子彈）。
 * 配置圖只要畫 V，崖頂自動取最近的可走地面，高度圖填多少都不影響。
 * FIRST_DROP：崖邊第一階往下幾層　SLOPE：往內每格平均降幾層　TIER_LEVELS：每階幾層
 * MAX_DROP：最深比崖頂低幾層　　　 LOW_RADIUS：找附近最低崖頂的範圍（格），霧從低的那側漫出來
 */
const FIRST_DROP = 7, SLOPE = 3.4, TIER_LEVELS = 3, MAX_DROP = 46, LOW_RADIUS = 14;
/** 貼地薄霧往岸上蔓延幾格 */
export const MIST_REACH = 10;
const surfaces = new WeakMap();

/**
 * 橋：左右或上下至少一頭接到深淵的橋格（= 或 h），底下照樣是深淵，只畫一層橋面。
 */
function bridgeSpans(map) {
  const { W, H, floor, bridge } = map, span = new Uint8Array(W * H);
  const abyss = (x, y) => x >= 0 && y >= 0 && x < W && y < H && floor[y * W + x] === TERRAIN.abyss;
  const isBridge = (x, y) => x >= 0 && y >= 0 && x < W && y < H && bridge[y * W + x] === 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!isBridge(x, y)) continue;
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      let a = 1, b = 1;
      while (isBridge(x - dx * a, y - dy * a)) a++;
      while (isBridge(x + dx * b, y + dy * b)) b++;
      if (abyss(x - dx * a, y - dy * a) || abyss(x + dx * b, y + dy * b)) span[y * W + x] = 1;
    }
  }
  return span;
}

/**
 * 回傳 null（地圖沒有深淵）或下列查詢，座標可超出地圖 MOUNTAIN_PAD 格，高度單位是公尺：
 * at(x, y) 岩面高度，不是深淵則為 NaN　rim(x, y) 崖頂高度，兩岸不同高時在中間漸變
 * bank(x, y) 最近那岸的實際高度　　　　　low(x, y) 附近最低的崖頂
 * shore(x, y) 岸上的格子離深淵幾格　　　edge(x, y) 深淵的格子離岸幾格
 * span(i) 是不是跨在深淵上的橋面
 */
export function abyssSurface(map) {
  const key = map.shape ?? map; // 同一張地圖每場共用（map.js 的 terrainOf）
  if (surfaces.has(key)) return surfaces.get(key);
  if (!map.floor.includes(TERRAIN.abyss)) { surfaces.set(key, null); return null; }
  const P = MOUNTAIN_PAD, { W, H, floor, wallType, wallStyle } = map, GW = W + P * 2, GH = H + P * 2, N = GW * GH;
  const spans = bridgeSpans(map), cell = new Int32Array(N);
  const inside = new Uint8Array(N), banks = [], holes = [];
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
    const mx = Math.min(W - 1, Math.max(0, x - P)), my = Math.min(H - 1, Math.max(0, y - P)), k = y * GW + x, i = my * W + mx;
    cell[k] = i;
    if (floor[i] === TERRAIN.abyss || spans[i]) { inside[k] = 1; holes.push(k); }
    // 高山的底座反過來取自崖頂，不能當岸
    else if (!(wallType[i] && wallStyle[i] === WALL_STYLE.mountain)) banks.push(k);
  }
  const dist = (a, b) => Math.hypot(a % GW - b % GW, ((a / GW) | 0) - ((b / GW) | 0));
  // 從 sources 往外找每格最近的來源（帶著來源擴散，距離用直線算，輪廓才會圓）
  const nearest = (sources, limit = Infinity) => {
    const from = new Int32Array(N).fill(-1), queue = [...sources];
    for (const k of sources) from[k] = k;
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q], x = k % GW, y = (k / GW) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * GW + nx;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        const d = dist(j, from[k]);
        if (d > limit || (from[j] >= 0 && dist(j, from[j]) <= d)) continue;
        from[j] = from[k];
        queue.push(j);
      }
    }
    return from;
  };
  const bank = nearest(banks), hole = nearest(holes, MIST_REACH + 2);
  const bankLevel = (k) => (bank[k] < 0 ? 0 : map.level[cell[bank[k]]]);
  // 只在深淵格內取平均或最小值，兩個方向各做一次
  const filter = (source, R, pick) => {
    let out = source;
    for (const step of [1, GW]) {
      const next = new Float32Array(N);
      for (const k of holes) {
        const along = step === 1 ? k % GW : (k / GW) | 0, last = step === 1 ? GW - 1 : GH - 1, near = [];
        for (let o = -Math.min(R, along); o <= Math.min(R, last - along); o++) if (inside[k + o * step]) near.push(out[k + o * step]);
        next[k] = pick(near);
      }
      out = next;
    }
    return out;
  };
  const raw = new Float32Array(N);
  for (const k of holes) raw[k] = bankLevel(k);
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const rim = filter(filter(raw, 5, mean), 5, mean), low = filter(raw, LOW_RADIUS, (a) => Math.min(...a));
  const ceiling = (k) => {
    let level = Infinity;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = k % GW + dx, y = ((k / GW) | 0) + dy, j = y * GW + x;
      if (x >= 0 && y >= 0 && x < GW && y < GH && !inside[j]) level = Math.min(level, bankLevel(j));
    }
    return level - TIER_LEVELS;
  };
  const steps = new Float32Array(N).fill(NaN);
  for (const k of holes) {
    const x = k % GW, y = (k / GW) | 0, d = bank[k] < 0 ? 40 : dist(k, bank[k]);
    const wave = (smoothNoise(x, y, 11) - 0.5) * 12 * Math.min(1, d / 5) + (smoothNoise(x + 70, y, 4) - 0.5) * 6 * Math.min(1, d / 2);
    const drop = Math.max(TIER_LEVELS, Math.min(MAX_DROP + wave, FIRST_DROP + (d - 1) * SLOPE + wave));
    steps[k] = Math.min(ceiling(k), Math.round((rim[k] - drop) / TIER_LEVELS) * TIER_LEVELS);
  }
  // 取周圍的中位數，去掉單格的凸起和坑洞
  const tops = steps.slice();
  for (const k of holes) {
    const x = k % GW, y = (k / GW) | 0, near = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (x + dx < 0 || y + dy < 0 || x + dx >= GW || y + dy >= GH) continue;
      const v = steps[k + dy * GW + dx];
      if (!Number.isNaN(v)) near.push(v);
    }
    tops[k] = Math.min(ceiling(k), near.sort((p, q) => p - q)[near.length >> 1]);
  }
  const get = (fn) => (x, y) => (x < -P || y < -P || x >= W + P || y >= H + P ? NaN : fn((y + P) * GW + x + P));
  const surface = {
    at: get((k) => tops[k] * LEVEL_H),
    rim: get((k) => (inside[k] ? rim[k] * LEVEL_H : NaN)),
    bank: get((k) => bankLevel(k) * LEVEL_H),
    low: get((k) => (hole[k] < 0 ? NaN : low[hole[k]] * LEVEL_H)),
    shore: get((k) => (hole[k] < 0 ? Infinity : dist(k, hole[k]))),
    edge: get((k) => (inside[k] && bank[k] >= 0 ? dist(k, bank[k]) : 0)),
    span: (i) => spans[i] === 1,
  };
  surfaces.set(key, surface);
  return surface;
}
