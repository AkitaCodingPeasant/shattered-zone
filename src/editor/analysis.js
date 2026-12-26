/**
 * 地圖編輯器的檢查與分析：用遊戲本身的解析器（terrain.js）與物件佔地規則（footprints.js），結果跟遊戲一致。
 *   錯誤：地形錯誤、物件壓到牆、點位在實心格上…
 *   鎖：上鎖的箱子或門沒有設定鑰匙、鑰匙不存在。走不走得到以門開著計算
 *   Boss：同一位 Boss 的生成機率加總超過 100%、站位或巡路點在實心格上、駐地超出地圖…
 *   警告：從出生點走不到的撤離點、箱子、敵人點、Boss 點
 *   分區：每格屬於最近的分區中心（跟遊戲決定掩體材質的方式一樣），統計各區的箱子、敵人點
 */
import { parseTerrain, heightText, surfaceLevel, updatePassability } from '../data/terrain.js';
import { placeObjects, placeDoors, placeSpots } from '../data/footprints.js';
import { lockError } from '../data/keys.js';
import { spotError, spotName } from '../data/groundLoot.js';
import { PLATFORM_JOIN_LEVELS, validateSurfaces } from '../data/surfaces.js';
import { PLACEABLE_BOSSES, chanceTotal, siteCells } from '../data/bossSites.js';
import { BOSS_NAMES } from '../data/items.js';
import { S, textOf, OBJ, OBJECT_KEYS } from './state.js';

const EDGE_NAME = { north: '北', south: '南', west: '西', east: '東' };

/** 樓板上連成一片的矩形共用接地點，谷底的格子仍照原本的地形走法。 */
function surfaceConnections(terrain, surfaces, errors) {
  const { W, H } = terrain, connections = new Map();
  try {
    validateSurfaces(surfaces, W, H);
  } catch (e) {
    errors.push({ msg: e.message, kind: 'surface', level: 'error' });
    return connections;
  }
  const touching = ([ax, az, aw, ad], [bx, bz, bw, bd]) => {
    const dx = Math.min(ax + aw, bx + bw) - Math.max(ax, bx);
    const dz = Math.min(az + ad, bz + bd) - Math.max(az, bz);
    return dx >= 0 && dz >= 0 && (dx > 0 || dz > 0);
  };
  for (const p of surfaces.platforms) {
    const edges = surfaces.floorLinks.filter((link) => link.platform === p.id).map((link) => link.edge);
    const matched = new Set();
    const remaining = new Set(p.rects);
    while (remaining.size) {
      const first = remaining.values().next().value;
      remaining.delete(first);
      const group = [first], entry = new Set();
      for (const r of group) {
        for (const candidate of remaining) {
          if (touching(r, candidate)) { group.push(candidate); remaining.delete(candidate); }
        }
        const [x, z, w, d] = r;
        for (const edge of edges) {
          const across = edge === 'north' || edge === 'south';
          const count = across ? w : d;
          for (let k = 0; k < count; k++) {
            const tx = across ? x + k : edge === 'west' ? x - 1 : x + w;
            const tz = across ? edge === 'north' ? z - 1 : z + d : z + k;
            const i = tz * W + tx;
            const u = across ? 0.5 : edge === 'west' ? 1 : 0;
            const v = across ? edge === 'north' ? 1 : 0 : 0.5;
            if (tx < 0 || tx >= W || tz < 0 || tz >= H || terrain.solid[i] ||
                Math.abs(surfaceLevel(terrain, i, u, v) - p.level) > PLATFORM_JOIN_LEVELS) continue;
            if (p.rects.some(([a, b, rw, rd]) => tx >= a && tx < a + rw && tz >= b && tz < b + rd)) continue;
            entry.add(i);
            matched.add(edge);
          }
        }
      }
      for (const i of entry) {
        if (!connections.has(i)) connections.set(i, []);
        connections.get(i).push(entry);
      }
    }
    for (const edge of edges) {
      if (!matched.has(edge)) {
        errors.push({ msg: `樓板「${p.id}」${EDGE_NAME[edge]}側接不到同高度的地形 (${p.rects[0][0]}, ${p.rects[0][1]})`, kind: 'surface', level: 'warn' });
      }
    }
  }
  return connections;
}

export function analyze() {
  const t = parseTerrain(textOf(S.L), heightText(S.Hm));
  const O = S.O;
  const objErrStart = t.errors.length;
  const placed = placeObjects(t, O.PROPS, O.CRATES);
  // 門當成開著，走不走得到以「有鑰匙」來看
  const doors = placeDoors(t, O.DOORS, false);
  placeSpots(t, O.ITEM_SPOTS, placed.props);
  updatePassability(t);
  const { W, H } = t;
  const errors = t.errors.map((msg, n) => ({ msg, kind: n < objErrStart ? 'terrain' : 'object', level: 'error' }));
  const connections = surfaceConnections(t, S.surfaces, errors);
  const solidAt = (x, y) => x < 0 || y < 0 || x >= W || y >= H || t.solid[y * W + x];
  const onSolid = (label, x, y) => { if (solidAt(x, y)) errors.push({ msg: `${label}站在實心格上 (${x}, ${y})`, kind: 'object', level: 'error' }); };
  for (const [x, y] of O.PLAYER_SPAWNS) onSolid('出生點', x, y);
  for (const e of O.EXTRACTS) onSolid(`撤離點「${e.name}」`, e.x, e.y);
  for (const [x, y] of O.ENEMY_SPAWNS) onSolid('敵人點', x, y);
  const lockProblem = (label, lock, x, y) => {
    const msg = lockError(lock);
    if (msg) errors.push({ msg: `${label}${msg} (${x}, ${y})`, kind: 'object', level: 'error' });
  };
  for (const c of O.CRATES) if (c[3]) lockProblem(`上鎖的箱子 ${c[2]} `, c[3], c[0], c[1]);
  for (const e of O.EXTRACTS) if (e.keys) lockProblem(`撤離點「${e.name}」`, e, e.x, e.y);
  for (const d of doors) {
    lockProblem(`門「${d.name}」`, d, d.x, d.y);
    if (!d.boss) continue;
    if (!BOSS_NAMES[d.boss.id]) errors.push({ msg: `門「${d.name}」沒有這位 Boss：${d.boss.id}`, kind: 'object', level: 'error' });
    onSolid(`門「${d.name}」的 Boss `, ...d.boss.cell);
  }
  for (const s of O.ITEM_SPOTS) {
    const msg = spotError(s);
    if (msg) errors.push({ msg: `物品擺放點「${spotName(s)}」${msg} (${s.x}, ${s.y})`, kind: 'object', level: 'error' });
  }
  const siteName = (s) => `Boss 點「${s.boss ? `${BOSS_NAMES[s.boss] ?? s.boss}・` : ''}${s.name}」`;
  const siteError = (s, msg, level = 'error') => errors.push({ msg: `${siteName(s)}${msg} (${s.x}, ${s.y})`, kind: 'object', level });
  for (const s of O.BOSS_SPAWNS) {
    onSolid(siteName(s), s.x, s.y);
    for (const { label, x, y } of siteCells(s)) onSolid(`${siteName(s)}的${label}`, x, y);
    if (!s.boss) siteError(s, '還沒選擇是哪位 Boss，不會出現');
    else if (!PLACEABLE_BOSSES.includes(s.boss)) siteError(s, '的 Boss 代號不正確');
    if (s.boss && !s.simulationOnly) {
      if (!(s.chance >= 0 && s.chance <= 100)) siteError(s, '的生成機率要在 0～100% 之間');
      else if (!s.chance) siteError(s, '的生成機率是 0%，不會出現', 'warn');
    }
    const [x, y, w, h] = s.garrison?.area ?? [0, 0, 1, 1];
    if (x < 0 || y < 0 || x + w > W || y + h > H) siteError(s, '的駐地範圍超出地圖');
  }
  for (const boss of new Set(O.BOSS_SPAWNS.map((s) => s.boss))) {
    const total = chanceTotal(O.BOSS_SPAWNS, boss);
    if (total > 100) siteError(O.BOSS_SPAWNS.find((s) => s.boss === boss && !s.simulationOnly), `：這位 Boss 的生成機率加總 ${total}%，超過 100%`);
  }

  for (const d of O.DISTRICTS) for (const p of d.parts || []) {
    const [x, y, w, h] = p.rect || [];
    if (!(x >= 0 && y >= 0 && w >= 1 && h >= 1 && x + w <= W && y + h <= H)) errors.push({ msg: `細部「${d.name}/${p.name}」的範圍不正確或超出地圖 (${d.x}, ${d.y})`, kind: 'object', level: 'error' });
  }

  // 從所有出生點出發走得到的格子（上下左右）
  const reach = new Uint8Array(W * H);
  const queue = [];
  const usedPlatforms = new Set();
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
    for (const entry of connections.get(i) || []) {
      if (usedPlatforms.has(entry)) continue;
      usedPlatforms.add(entry);
      for (const j of entry) {
        if (!reach[j]) { reach[j] = 1; queue.push(j); }
      }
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
    for (const s of O.BOSS_SPAWNS) {
      if (solidAt(s.x, s.y)) continue;
      if (!reached(s.x, s.y)) warn(`走不到${siteName(s)} (${s.x}, ${s.y})`);
    }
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
    for (const [x, y, g] of O.ENEMY_SPAWNS) { const s = stats[dOf(x, y)]; if (s) { if (g === 'guard') s.guards++; else s.enemies++; } }
    for (const p of O.PROPS) { const s = stats[dOf(p[1], p[2])]; if (s) s.props++; }
    for (const [x, y] of O.PLAYER_SPAWNS) { const s = stats[dOf(x, y)]; if (s) s.spawns++; }
    for (const e of O.EXTRACTS) { const s = stats[dOf(e.x, e.y)]; if (s) s.extracts++; }
  }
  const counts = Object.fromEntries(OBJECT_KEYS.map((k) => [k, O[k].length]));
  let reachN = 0;
  for (let i = 0; i < W * H; i++) reachN += reach[i];
  return { t, placed, errors, reach, open, reachN, hasSpawn, district, stats, counts };
}
