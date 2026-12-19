/**
 * 地圖編輯器的檢查與分析：用遊戲本身的解析器（terrain.js）與物件佔地規則（footprints.js），結果跟遊戲一致。
 *   錯誤：地形錯誤、物件壓到牆、點位在實心格上…
 *   警告：從出生點走不到的撤離點、箱子、敵人點
 *   分區：每格屬於最近的分區中心（跟遊戲決定掩體材質的方式一樣），統計各區的箱子、敵人點
 */
import { parseTerrain, updatePassability } from '../data/terrain.js';
import { placeObjects } from '../data/footprints.js';
import { S, textOf, OBJ, OBJECT_KEYS } from './state.js';

export function analyze() {
  const t = parseTerrain(textOf(S.L), textOf(S.Hm));
  const O = S.O;
  const objErrStart = t.errors.length;
  const placed = placeObjects(t, O.PROPS, O.CRATES);
  updatePassability(t);
  const { W, H } = t;
  const errors = t.errors.map((msg, n) => ({ msg, kind: n < objErrStart ? 'terrain' : 'object', level: 'error' }));
  const solidAt = (x, y) => x < 0 || y < 0 || x >= W || y >= H || t.solid[y * W + x];
  const onSolid = (label, x, y) => { if (solidAt(x, y)) errors.push({ msg: `${label}站在實心格上 (${x}, ${y})`, kind: 'object', level: 'error' }); };
  for (const [x, y] of O.PLAYER_SPAWNS) onSolid('出生點', x, y);
  for (const e of O.EXTRACTS) onSolid(`撤離點「${e.name}」`, e.x, e.y);
  for (const [x, y] of O.ENEMY_SPAWNS) onSolid('敵人點', x, y);

  // 從所有出生點出發走得到的格子（上下左右）
  const reach = new Uint8Array(W * H);
  const queue = [];
  for (const [x, y] of O.PLAYER_SPAWNS) {
    if (solidAt(x, y)) continue;
    const i = y * W + x;
    if (!reach[i]) { reach[i] = 1; queue.push(i); }
  }
  for (let k = 0; k < queue.length; k++) {
    const i = queue[k];
    for (let d = 0; d < 4; d++) {
      if (!t.passOrth[i * 4 + d]) continue;
      const j = d === 0 ? i - W : d === 1 ? i + W : d === 2 ? i - 1 : i + 1;
      if (!reach[j]) { reach[j] = 1; queue.push(j); }
    }
  }
  let open = 0;
  for (let i = 0; i < W * H; i++) if (!t.solid[i]) open++;
  const hasSpawn = queue.length > 0;
  const reached = (x, y) => x >= 0 && y >= 0 && x < W && y < H && reach[y * W + x];
  const nearReached = (cells) => cells.some(([x, y]) => {
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (reached(x + i, y + j)) return true;
    return false;
  });
  if (hasSpawn) {
    const warn = (msg) => errors.push({ msg, kind: 'reach', level: 'warn' });
    for (const e of O.EXTRACTS) if (!solidAt(e.x, e.y) && !reached(e.x, e.y)) warn(`走不到撤離點「${e.name}」 (${e.x}, ${e.y})`);
    for (const [x, y, g] of O.ENEMY_SPAWNS) if (!solidAt(x, y) && !reached(x, y)) warn(`走不到${g ? '衛兵隊長點' : '敵人點'} (${x}, ${y})`);
    for (const c of O.CRATES) {
      const [w, h] = OBJ.CRATES.size(c), cells = [];
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cells.push([c[0] + i, c[1] + j]);
      if (!nearReached(cells)) warn(`拿不到箱子 ${c[2]} (${c[0]}, ${c[1]})`);
    }
  } else {
    errors.push({ msg: '沒有可用的玩家出生點', kind: 'object', level: 'error' });
  }

  // 分區：每格歸給最近的分區中心
  const D = O.DISTRICTS;
  const district = new Int16Array(W * H).fill(-1);
  if (D.length) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let best = -1, bd = Infinity;
      for (let k = 0; k < D.length; k++) { const dd = (D[k].x - x) ** 2 + (D[k].y - y) ** 2; if (dd < bd) { bd = dd; best = k; } }
      district[y * W + x] = best;
    }
  }
  const dOf = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? district[Math.floor(y) * W + Math.floor(x)] : -1);
  const stats = D.map((d) => ({ name: d.name, area: 0, crates: {}, crateN: 0, enemies: 0, guards: 0, props: 0, spawns: 0, extracts: 0 }));
  if (D.length) {
    for (let i = 0; i < W * H; i++) if (!t.solid[i] && district[i] >= 0) stats[district[i]].area++;
    for (const c of O.CRATES) { const s = stats[dOf(c[0], c[1])]; if (s) { s.crates[c[2]] = (s.crates[c[2]] || 0) + 1; s.crateN++; } }
    for (const [x, y, g] of O.ENEMY_SPAWNS) { const s = stats[dOf(x, y)]; if (s) { if (g) s.guards++; else s.enemies++; } }
    for (const p of O.PROPS) { const s = stats[dOf(p[1], p[2])]; if (s) s.props++; }
    for (const [x, y] of O.PLAYER_SPAWNS) { const s = stats[dOf(x, y)]; if (s) s.spawns++; }
    for (const e of O.EXTRACTS) { const s = stats[dOf(e.x, e.y)]; if (s) s.extracts++; }
  }
  const counts = Object.fromEntries(OBJECT_KEYS.map((k) => [k, O[k].length]));
  let reachN = 0;
  for (let i = 0; i < W * H; i++) reachN += reach[i];
  return { t, placed, errors, reach, open, reachN, hasSpawn, district, stats, counts };
}
