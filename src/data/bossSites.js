/**
 * Boss 點的資料格式與規則。各地圖的 Boss 點放在 maps/<id>/objects.js 的 BOSS_SPAWNS，用地圖編輯器的物件模式放置：
 *   { boss, name, x, y, chance }
 *   boss            Boss 代號（PLACEABLE_BOSSES）
 *   chance          這一點的生成機率（%）。同一張地圖上，同一位 Boss 各點加總不超過 100，剩下的是這局不出現
 *   simulationOnly  true＝只在 Boss 模擬出現，不進正式戰局，也不計機率
 * 選填，移動 Boss 點時會一起平移：
 *   player          Boss 模擬時玩家的起點 [x, y]，省略時自動找附近走得到的位置
 *   enemies         Boss 模擬的陪練敵人 [{ faction, type, cell, difficulty }]，difficulty 是強度等級（difficulty.js），省略時用預設強度
 *   escort          true＝同陣營的陪練敵人是他的手下，會跟著他走，模擬器預設勾選
 *   allyFaction     陪練敵人裡這個陣營和玩家同隊：互相打不到，看得到 Boss 時也會替玩家顯示 Boss
 *   mercenaries     Boss 模擬的敵對傭兵 [[x, y], …]
 *   members         小隊成員站位 [{ role, cell }]，省略時站在 Boss 附近（role 與隊伍組成見 windpassBosses.js 的 BOSS_SQUADS）
 *   pickCount       true＝模擬器可以選人數，1 名到 members 全到齊（目前只有渡鴉）
 *   patrol          杭特的巡路點 [[x, y], …]
 *   entrance        入場範圍 [[x, y, 寬, 深], …]：玩家走進去才帶著手下出現，並播放演出（cutscenes.js 的 'entrance'）。Boss 模擬照常直接出現
 *   arena           主場範圍 [x, y, 寬, 深]：對手離開後的反應由各 Boss 決定（目前只有奧德溫會追擊）
 *   garrison        Boss 駐地 { faction, area: [x, y, 寬, 深] }，範圍內的一般敵人都屬於這個陣營
 */

/** 可以放在地圖上的 Boss */
export const PLACEABLE_BOSSES = ['ironFist', 'josh', 'hunter', 'leon', 'ronin', 'warden', 'baron', 'collector', 'duelist', 'listener', 'founder', 'ferryKnight', 'gatekeeper', 'stagArcher', 'raven', 'whiteRaven', 'air'];

/** 開放給玩家的 Boss：Boss 挑戰與競技場的名單，也是 Boss 挑戰的排列順序。新 Boss 做完才加進來，其他的只在開發版選得到 */
export const CHALLENGE_BOSSES = ['ferryKnight', 'collector', 'josh', 'ironFist', 'founder', 'gatekeeper', 'hunter', 'leon', 'stagArcher', 'warden', 'ronin', 'baron'];

const SIMULATION_DISTANCE = 13; // 自動決定的模擬起點離 Boss 幾格

/** 同一位 Boss 在這張地圖的機率加總（%） */
export const chanceTotal = (sites, boss) => sites.reduce((sum, s) => sum + (s.boss === boss && !s.simulationOnly ? s.chance : 0), 0);

/**
 * 依機率抽出同一位 Boss 這局的出現點，沒抽中回傳 undefined。
 * allowed(site) 排除這局不能用的地點，它的機率依比例分給其他地點，出現的總機率不變；全部被排除時這局不出現。
 */
export function rollBossSite(sites, allowed = () => true) {
  const formal = sites.filter((s) => !s.simulationOnly);
  const open = formal.filter(allowed);
  const sum = (list) => list.reduce((total, s) => total + s.chance, 0);
  let roll = Math.random() * 100 * sum(open) / (sum(formal) || 1);
  return open.find((s) => (roll -= s.chance) < 0);
}

/** 對 Boss 點的所有座標套用 cell([x, y])，駐地範圍套用 rect([x, y, 寬, 深]) */
export function mapSite(site, cell, rect) {
  [site.x, site.y] = cell([site.x, site.y]);
  if (site.player) site.player = cell(site.player);
  for (const key of ['patrol', 'mercenaries']) if (site[key]) site[key] = site[key].map(cell);
  for (const key of ['members', 'enemies']) for (const unit of site[key] ?? []) unit.cell = cell(unit.cell);
  if (site.garrison) site.garrison.area = rect(site.garrison.area);
  if (site.entrance) site.entrance = site.entrance.map(rect);
  if (site.arena) site.arena = rect(site.arena);
}

/** 整個 Boss 點搬到 (x, y)，附屬座標一起平移 */
export function moveSite(site, x, y) {
  const dx = x - site.x, dy = y - site.y;
  mapSite(site, ([a, b]) => [a + dx, b + dy], ([a, b, w, h]) => [a + dx, b + dy, w, h]);
}

/** 附屬座標清單 [{ label, x, y }]，給檢查與繪圖用 */
export function siteCells(site) {
  const list = (label, cells) => (cells ?? []).map(([x, y]) => ({ label, x, y }));
  return [
    ...list('模擬起點', site.player && [site.player]), ...list('小隊站位', site.members?.map((m) => m.cell)),
    ...list('巡路點', site.patrol), ...list('陪練敵人', site.enemies?.map((e) => e.cell)), ...list('模擬傭兵', site.mercenaries),
  ];
}

/** 從 Boss 往外走，找第一個距離夠遠的格子當模擬起點；空間不夠就用走得到的最後一格 */
export function simulationStart({ W, passOrth }, [x, y]) {
  const queue = [y * W + x], seen = new Set(queue), step = [-W, W, -1, 1];
  for (const i of queue) {
    if (Math.hypot(i % W - x, Math.floor(i / W) - y) >= SIMULATION_DISTANCE) return [i % W, Math.floor(i / W)];
    for (let d = 0; d < 4; d++) {
      const j = i + step[d];
      if (passOrth[i * 4 + d] && !seen.has(j)) { seen.add(j); queue.push(j); }
    }
  }
  const last = queue.at(-1);
  return [last % W, Math.floor(last / W)];
}
