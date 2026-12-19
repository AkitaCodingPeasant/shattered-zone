/**
 * 地形：把 ASCII 配置圖＋高度圖解析成格子資料，並提供高度與通行判定。
 * 不依賴 Three.js，遊戲與地圖產生腳本共用。
 *
 * 配置圖（layout）字元
 *   地面：.  泥土   :  街道   ;  廣場   ,  草地   _  木地板   a  軍械庫地板
 *         d  碼頭   b  磚地   r  廢墟   %  岩地   s  沙灘   ~  河水／海（不可走）
 *         =  石橋（街道）   h  木棧橋（碼頭）
 *   牆：  #  地圖外牆   W  城牆   B  石造建築   T  木造建築   A  軍械庫   R  廢墟牆
 *   邊界：M  高山（翻不過去，越往裡面越高）   *  密林
 *   掩體：c  矮掩體   w  窗戶（建築牆上的窗台，外觀跟著相鄰的牆）
 *         掩體擋路、不擋視線，子彈從上面飛過；在掩體後的人只有爆擊打得痛（見 World.coverBetween）
 * 高度圖（height）字元
 *   0～9  高度層（每層 LEVEL_H 公尺）
 *   ^ v < >  直梯，箭頭＝往上的方向（^ 往北上、v 往南上、< 往西上、> 往東上）。
 *         梯底接箭頭反方向那格地面、梯頂接箭頭方向那格地面，高度自動取自這兩格；兩側封住不能走。
 *         同方向的階梯排成一直線＝一段較長的樓梯（平均分攤高度）；並排＝較寬的樓梯。
 *         每格最多升 MAX_RISE 層。L 型樓梯：第一段直梯 → 一格轉角平台（一般高度數字）→ 轉 90° 的第二段直梯。
 *   /     平滑斜坡：高度由周圍的平地自動內插（畫成坡面，不是台階；兩側不封）。
 *         把兩個高度之間的交界刷成一條 2～4 格寬的 / 就會變成順順的坡。階梯不能接在斜坡上。
 * 移動：高低差一層以內可以直接翻越（上下都行），兩層以上要走階梯或斜坡。
 */
import { CELL } from '../config.js';

export const LEVEL_H = 0.75;
/** 高低差達到這麼多層，就只有爆擊能造成傷害 */
export const GAP_LEVELS = 2;
/** 地形比腳下高這麼多層以上才會擋住視線與子彈（低處往高處看） */
export const SIGHT_LEVELS = 3;

export const TERRAIN = Object.freeze({
  earth: 0, street: 1, plaza: 2, garden: 3, timber: 4, armory: 5, dock: 6, water: 7, brick: 8, ruin: 9, rock: 10, sand: 11,
});

export const FLOOR_CHARS = {
  '.': 'earth', ':': 'street', ';': 'plaza', ',': 'garden', _: 'timber', a: 'armory',
  d: 'dock', '~': 'water', b: 'brick', r: 'ruin', '%': 'rock', '=': 'street', h: 'dock', s: 'sand',
};
// type：1 外牆／城牆、2 建築、3 矮掩體、4 窗戶（3、4 是掩體）
export const WALL_TYPE = { outer: 1, building: 2, cover: 3, window: 4 };
export const WALL_CHARS = {
  '#': { type: 1, style: 0 }, W: { type: 1, style: 1 },
  B: { type: 2, style: 2 }, T: { type: 2, style: 3 }, A: { type: 2, style: 4 }, R: { type: 2, style: 5 },
  c: { type: 3, style: 6 }, w: { type: 4, style: 2 },
  M: { type: 1, style: 7 }, '*': { type: 1, style: 8 },
};
export const WALL_STYLE = { outer: 0, fort: 1, stone: 2, timber: 3, armory: 4, ruin: 5, cover: 6, mountain: 7, forest: 8 };

/** 階梯字元 → 往上的方向（0 北、1 南、2 西、3 東） */
export const STAIR_DIRS = { '^': 0, v: 1, '<': 2, '>': 3 };
export const MAX_RISE = CELL;     // 一格階梯最多升幾層（每公尺一層）
export const STEP_LEVELS = 0.3;   // 跨格時不算翻越、直接走上去的高度差（層）
export const CLIMB_LEVELS = 1;    // 能直接翻越的高度差（層），上下都可以
/** 從高度 from 跨到 to（層）走不走得過去：平著走、小台階，或翻越一層 */
export const canCross = (from, to) => Math.abs(to - from) <= CLIMB_LEVELS + STEP_LEVELS;
// 邊的方向：0 北、1 南、2 西、3 東（d ^ 1 為對邊）
export const EDGE_VEC = [[0, -1], [0, 1], [-1, 0], [1, 0]];

function rows(text) {
  return text.replace(/\r/g, '').split('\n').filter((line) => line.length > 0);
}

export function parseTerrain(layoutText, heightText) {
  const L = rows(layoutText), Hm = rows(heightText);
  const H = L.length, W = L[0].length;
  if (Hm.length !== H) throw new Error(`高度圖列數 ${Hm.length} ≠ 配置圖 ${H}`);
  const N = W * H;
  const floor = new Uint8Array(N);
  const wallType = new Uint8Array(N);
  const wallStyle = new Uint8Array(N);
  const solid = new Uint8Array(N);
  const opaque = new Uint8Array(N);
  const cover = new Uint8Array(N);     // 1 = 掩體（矮掩體、窗戶）：擋路、不擋視線
  const bridge = new Uint8Array(N);
  const ramp = new Uint8Array(N);      // 1 = 階梯
  const rampDir = new Uint8Array(N);   // 階梯往上的方向（0～3）
  const level = new Float32Array(N);   // 平地＝高度層；階梯＝底部高度層
  const top = new Float32Array(N);     // 平地＝高度層；階梯＝頂部高度層
  const slope = new Uint8Array(N);     // 1 = 平滑斜坡
  const corner = new Float32Array(N * 4); // 斜坡四個角的高度（西北、東北、西南、東南）
  const errors = [];

  for (let y = 0; y < H; y++) {
    if (L[y].length !== W) errors.push(`配置圖第 ${y} 列長度 ${L[y].length}`);
    if (Hm[y].length !== W) errors.push(`高度圖第 ${y} 列長度 ${Hm[y].length}`);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const ch = L[y][x] ?? '#';
      const wall = WALL_CHARS[ch];
      if (wall) {
        wallType[i] = wall.type;
        wallStyle[i] = wall.style;
        solid[i] = 1;
        if (wall.type >= WALL_TYPE.cover) cover[i] = 1;
        else opaque[i] = 1;
        floor[i] = wall.style === WALL_STYLE.armory ? TERRAIN.armory : wall.style === WALL_STYLE.mountain ? TERRAIN.rock
          : wall.style === WALL_STYLE.forest ? TERRAIN.garden : TERRAIN.street;
      } else {
        const f = FLOOR_CHARS[ch];
        if (!f) errors.push(`未知的配置字元 '${ch}' (${x}, ${y})`);
        floor[i] = TERRAIN[f ?? 'earth'];
        if (floor[i] === TERRAIN.water) solid[i] = 1;
        if (ch === '=' || ch === 'h') bridge[i] = 1;
      }
      const hc = Hm[y][x] ?? '0';
      if (hc in STAIR_DIRS) { ramp[i] = 1; rampDir[i] = STAIR_DIRS[hc]; }
      else if (hc === '/') slope[i] = 1;
      else if (hc >= '0' && hc <= '9') level[i] = hc.charCodeAt(0) - 48;
      else errors.push(`未知的高度字元 '${hc}' (${x}, ${y})`);
    }
  }

  // 矮掩體底下的地面跟著旁邊的地面（不要露出一圈街道）
  for (let i = 0; i < N; i++) {
    if (wallType[i] !== WALL_TYPE.cover) continue;
    for (const [dx, dy] of EDGE_VEC) {
      const j = i + dy * W + dx;
      if (j >= 0 && j < N && !wallType[j] && floor[j] !== TERRAIN.water) { floor[i] = floor[j]; break; }
    }
  }
  // 窗戶：外觀跟著相鄰的建築牆
  for (let i = 0; i < N; i++) {
    if (wallType[i] !== WALL_TYPE.window) continue;
    for (const [dx, dy] of EDGE_VEC) {
      const j = i + dy * W + dx;
      if (j >= 0 && j < N && wallType[j] === WALL_TYPE.building) { wallStyle[i] = wallStyle[j]; floor[i] = floor[j]; break; }
    }
  }

  // 階梯：同方向排成一直線的算同一段，高度從梯底外那格平均升到梯頂外那格
  const inb = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  const ground = (x, y) => inb(x, y) && !solid[y * W + x] && !ramp[y * W + x] && !slope[y * W + x];
  for (let i = 0; i < N; i++) {
    if (!ramp[i]) { top[i] = level[i]; continue; }
    const x = i % W, y = (i / W) | 0, d = rampDir[i];
    const [dx, dy] = EDGE_VEC[d];
    const same = (k) => inb(x + dx * k, y + dy * k) && ramp[(y + dy * k) * W + x + dx * k] && rampDir[(y + dy * k) * W + x + dx * k] === d;
    let back = 0, fwd = 0;
    while (same(-(back + 1))) back++;
    while (same(fwd + 1)) fwd++;
    const n = back + fwd + 1;
    const lx = x - dx * (back + 1), ly = y - dy * (back + 1);
    const hx = x + dx * (fwd + 1), hy = y + dy * (fwd + 1);
    if (!ground(lx, ly) || !ground(hx, hy)) { errors.push(`階梯兩端要接地面 (${x}, ${y})`); continue; }
    const lo = level[ly * W + lx], hi = level[hy * W + hx];
    if (!(hi > lo) || hi - lo > MAX_RISE * n) errors.push(`階梯高度不對：梯底 ${lo}、梯頂 ${hi}、長 ${n} 格 (${x}, ${y})`);
    top[i] = lo + ((hi - lo) * (back + 1)) / n;
    level[i] = lo + ((hi - lo) * back) / n;
  }
  solveSlopes({ W, H, solid, ramp, rampDir, level, top, slope, corner, errors });
  let maxLevel = 0;
  for (let i = 0; i < N; i++) maxLevel = Math.max(maxLevel, top[i]);

  const t = { W, H, floor, wallType, wallStyle, solid, opaque, cover, bridge, ramp, rampDir, slope, corner, level, top, maxLevel, errors };
  t.passOrth = new Uint8Array(N * 4);
  updatePassability(t);
  t.gates = findDoors(t, L);
  return t;
}

/**
 * 斜坡的高度：每個格點（格子的角）的高度。旁邊有一般地面的格點固定成那塊地面的高度（不同高度就取平均），
 * 只被斜坡圍住的格點取四周格點的平均（反覆迭代＝平滑內插）。斜坡格子內用四個角做雙線性內插。
 */
function solveSlopes(t) {
  const { W, H, solid, ramp, level, slope, corner, errors } = t;
  const VW = W + 1;
  const val = new Float32Array(VW * (H + 1));
  const state = new Uint8Array(VW * (H + 1)); // 0 無關、1 固定、2 待解
  const free = [];
  const cellAt = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? y * W + x : -1);
  for (let vy = 0; vy <= H; vy++) {
    for (let vx = 0; vx <= W; vx++) {
      const cells = [[vx - 1, vy - 1, 1, 1], [vx, vy - 1, 0, 1], [vx - 1, vy, 1, 0], [vx, vy, 0, 0]];
      let touch = false, sum = 0, n = 0;
      for (const [x, y, u, v] of cells) {
        const i = cellAt(x, y);
        if (i < 0) continue;
        if (slope[i]) { touch = true; continue; }
        if (solid[i]) continue;
        sum += ramp[i] ? surfaceLevel(t, i, u, v) : level[i];
        n++;
      }
      if (!touch) continue;
      const k = vy * VW + vx;
      if (n) { state[k] = 1; val[k] = sum / n; } else { state[k] = 2; free.push(k); }
    }
  }
  if (!free.length && !state.some((s) => s === 1)) return;
  // 先從固定的格點往外一圈一圈給初始值，再反覆取平均
  const queue = [];
  for (let k = 0; k < state.length; k++) if (state[k] === 1) queue.push(k);
  const seen = new Uint8Array(state.length);
  for (const k of queue) seen[k] = 1;
  const NB = [1, -1, VW, -VW];
  for (let q = 0; q < queue.length; q++) {
    const k = queue[q];
    for (const d of NB) {
      const j = k + d;
      if (j < 0 || j >= state.length || seen[j] || state[j] !== 2) continue;
      seen[j] = 1; val[j] = val[k]; queue.push(j);
    }
  }
  for (let it = 0; it < 300; it++) {
    for (const k of free) {
      let s = 0, n = 0;
      for (const d of NB) { const j = k + d; if (j >= 0 && j < state.length && state[j]) { s += val[j]; n++; } }
      if (n) val[k] = s / n;
    }
  }
  for (let i = 0; i < W * H; i++) {
    if (!slope[i]) continue;
    const x = i % W, y = (i / W) | 0, k = y * VW + x;
    const c = [val[k], val[k + 1], val[k + VW], val[k + VW + 1]];
    if (c.every((_, m) => !seen[[k, k + 1, k + VW, k + VW + 1][m]])) errors.push(`斜坡沒有接到任何平地 (${x}, ${y})`);
    corner.set(c, i * 4);
    level[i] = Math.min(...c);
    t.top[i] = Math.max(...c);
  }
}

/**
 * 格內某點的地面高度（層）。u、v 為格內 0～1 的位置（v 往南）。階梯沿往上的方向線性升高，斜坡用四個角內插。
 */
export function surfaceLevel(t, i, u, v) {
  if (t.slope && t.slope[i]) {
    const c = t.corner, k = i * 4;
    return (c[k] * (1 - u) + c[k + 1] * u) * (1 - v) + (c[k + 2] * (1 - u) + c[k + 3] * u) * v;
  }
  if (!t.ramp[i]) return t.level[i];
  const d = t.rampDir[i];
  const p = d === 0 ? 1 - v : d === 1 ? v : d === 2 ? 1 - u : u;
  return t.level[i] + (t.top[i] - t.level[i]) * p;
}

/** 階梯 i 往方向 d 的邊是不是封住的側面（並排、同一段的寬樓梯之間例外） */
function sideClosed(t, i, d, j) {
  if (!t.ramp[i] || t.rampDir[i] >> 1 === d >> 1) return false;
  return !(t.ramp[j] && t.rampDir[j] === t.rampDir[i] && t.level[j] === t.level[i] && t.top[j] === t.top[i]);
}

/** 共用邊上位置 s（0～1）在兩側格子各自的格內座標 */
function edgePoint(d, s, mine) {
  // mine：本格這一側；否則為鄰格（在對邊）
  if (d === 0) return mine ? [s, 0] : [s, 1];
  if (d === 1) return mine ? [s, 1] : [s, 0];
  if (d === 2) return mine ? [0, s] : [1, s];
  return mine ? [1, s] : [0, s];
}

/** 從格 a 往方向 d 跨過共用邊上的位置 s（0～1），走不走得過去 */
export function edgeCrossable(t, a, d, s) {
  const [dx, dy] = EDGE_VEC[d];
  const b = a + dy * t.W + dx;
  if (sideClosed(t, a, d, b) || sideClosed(t, b, d ^ 1, a)) return false;
  const [ua, va] = edgePoint(d, s, true), [ub, vb] = edgePoint(d, s, false);
  return canCross(surfaceLevel(t, a, ua, va), surfaceLevel(t, b, ub, vb));
}

const EDGE_SAMPLES = 9, EDGE_RUN = 4; // 邊上至少連續這麼多個取樣點高度接得上，才算走得過去
/** 預先算好每格往四個方向能不能走（有方向性：能往下跳一層，不能往上）。地圖格子有變（例如道具占格）後要重算 */
export function updatePassability(t) {
  const { W, H, solid, ramp, level } = t;
  const slope = t.slope || new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const x = i % W, y = (i / W) | 0;
    for (let d = 0; d < 4; d++) {
      const [dx, dy] = EDGE_VEC[d];
      const nx = x + dx, ny = y + dy;
      let ok = 0;
      if (nx >= 0 && ny >= 0 && nx < W && ny < H) {
        const j = ny * W + nx;
        if (!solid[i] && !solid[j]) {
          if (!ramp[i] && !ramp[j] && !slope[i] && !slope[j]) ok = canCross(level[i], level[j]) ? 1 : 0;
          else {
            let run = 0;
            for (let k = 0; k < EDGE_SAMPLES && run < EDGE_RUN; k++) {
              run = edgeCrossable(t, i, d, (k + 0.5) / EDGE_SAMPLES) ? run + 1 : 0;
            }
            ok = run >= EDGE_RUN ? 1 : 0;
          }
        }
      }
      t.passOrth[i * 4 + d] = ok;
    }
  }
}

/** 從 a 能不能直接走到相鄰（含斜角）的 b。有方向性：a→b 可以不代表 b→a 可以 */
export function passable(t, a, b) {
  const { W } = t;
  if (a === b) return !t.solid[a];
  const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0;
  const dx = bx - ax, dy = by - ay;
  if (dx && dy) {
    const p = ay * W + bx, q = by * W + ax; // 兩個轉角格
    return (passable(t, a, p) && passable(t, p, b)) || (passable(t, a, q) && passable(t, q, b));
  }
  const d = dy < 0 ? 0 : dy > 0 ? 1 : dx < 0 ? 2 : 3;
  return t.passOrth[a * 4 + d] === 1;
}

const MAX_DOOR = Math.round(6 / CELL); // 門洞最長幾格（6 公尺）
/**
 * 找門洞：兩端都是建築牆、長度不超過 6 公尺的地面段，兩側是通道。
 * 回傳 { x, y, side, width, armory }，side 為 'n'（橫向門）或 'w'（直向門）。
 */
function findDoors(t, L) {
  const { W, H } = t;
  const isBuild = (x, y) => x >= 0 && y >= 0 && x < W && y < H && t.wallType[y * W + x] === WALL_TYPE.building;
  const isOpen = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !t.solid[y * W + x];
  const out = [];
  for (const horizontal of [true, false]) {
    const [A, B] = horizontal ? [H, W] : [W, H];
    for (let a = 0; a < A; a++) {
      let b = 0;
      while (b < B) {
        const at = (k) => (horizontal ? [k, a] : [a, k]);
        if (!isOpen(...at(b)) || !isBuild(...at(b - 1))) { b++; continue; }
        let e = b;
        while (e < B && isOpen(...at(e))) e++;
        const len = e - b;
        if (len <= MAX_DOOR && isBuild(...at(e))) {
          let through = true;
          for (let k = b; k < e; k++) {
            const [x, y] = at(k);
            const n = horizontal ? [[x, y - 1], [x, y + 1]] : [[x - 1, y], [x + 1, y]];
            if (!n.every(([nx, ny]) => isOpen(nx, ny))) through = false;
          }
          if (through) {
            const [x, y] = at(b);
            const [ex, ey] = at(b - 1);
            out.push({ x, y, side: horizontal ? 'n' : 'w', width: len, armory: L[ey][ex] === 'A' });
          }
        }
        b = e;
      }
    }
  }
  return out;
}
