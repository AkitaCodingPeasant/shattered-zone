// 物件佔地範圍（道具、箱子）。遊戲與地圖編輯器共用，不依賴 Three.js。
import { isVoidFloor } from './terrain.js';
import { CONTAINERS } from './containers.js';

/**
 * 物件佔地（轉向 0 時，北方在上）。每個字串是一列（由北往南），每個字元一格：
 *   #  實心＋擋視線   o  實心、不擋視線（矮的東西，算掩體）
 *   x  實心、不擋視線、擋子彈（貼著也射不穿）   -  只擋路，看得過也射得過   .  可通行（只是畫在這裡）
 * 物件座標是佔地範圍的左上角；轉向 1、3 時寬高互換。模型畫在範圍中心。
 */
export const FOOTPRINTS = {
  tree: ['x'],
  stall: ['##', '##'],
  wagon: ['##', '##'],
  wreck: ['##', '##'],
  brokencase: ['oo'],
  fire: ['o'],
  fountain: ['--', '--'],
  monument: ['##', '##'],
  stack: ['xx', 'xx'],
  logs: ['oooo', 'oooo'],
  log: ['oooo'],
  stump: ['o'],
  slabs: ['###', '###'],
  slab: ['oo'],
  bunk: ['o', 'o'],
  table: ['ooo'],
  rack: ['oo'],
  shelf: ['##'],
  bell: ['oo'],
  // 柳渡村：水車與貨船畫在水面上，不佔格子；晾布擋視線
  waterwheel: ['....', '....'],
  barge: Array(9).fill('....'),
  vat: ['oo', 'oo'],
  cloth: ['###'],
  smokerack: ['ooo'],
  crane: ['##', '##'],
  // 海崖港城：商船的桅杆（帆收在橫桁上）與岸防大砲（砲口朝南）
  mast: ['x'],
  cannon: ['oo', 'oo', 'oo'],
  pew: ['oooo'],
  altar: ['oooo'],
  notice: ['###'],
  scale: ['oo', 'oo'],
  cage: ['xx', 'xx'],
  barricade: ['ooo'],
  sentry: ['##', '##'],
  barrels: ['oo'],
  stove: ['##', '##'],
  mirror: ['o'],
  weaponwall: ['ooooo', 'ooooo'],
  dollstand: ['o'],
  // 藏身處的倉庫，依等級更換（hideout.js 的 ROOMS）
  oldshelf: ['oo'],
  loosecrates: ['oo', 'oo'],
  storeshelf: ['oo'],
  bracedshelf: ['oo'],
  ironshelf: ['oo'],
  brickpier: ['o'],
  hoist: ['oo', 'oo'],
  oakcabinet: ['oo'],
  strongroom: ['ooo', 'ooo'],
  // 藏身處的工作室
  herbbench: ['ooo'],
  stillbench: ['ooo'],
  herbrack: ['oo'],
  copperstill: ['oo', 'oo'],
  toolbench: ['ooo'],
  toolboard: ['ooo'],
  anvil: ['o'],
  planksheap: ['oo'],
  // 黑礁監獄島：行刑場與腥紅工坊
  stake: ['o'],
  blanks: ['oo'],
  furnace: ['####', '####', '####', '####'],
  mold: ['ooo'],
  engraver: ['oo', 'oo'],
  // 典獄長塔
  pillar: ['##', '##'],
  desk: ['oooo', 'oooo'],
  throne: ['oo', 'oo'],
  carpet: ['....', '....', '....'],
  tent: ['###', '###', '###'],
  banner: ['..', '..'],
  lamp: ['..', '..'],
  // 火把：立式插在地上；壁掛的北邊要是牆。營火只擋路
  torch: ['.'],
  walltorch: ['.'],
  campfire: ['--', '--'],
  bollard: ['..', '..'],
  awning: ['....'],
  lanterns: Array(7).fill('.'),
  // 箱子（containers.js）
  ...Object.fromEntries(Object.entries(CONTAINERS).map(([kind, c]) => [kind, c.foot])),
};

/**
 * 展開佔地範圍：回傳 { cx, cz（範圍中心，格子單位）, cells: [[x, y, 字元]] }。
 * 轉向依 models 的慣例：yaw = turn × 90°，模型的 +z（南）轉到 (sin, cos)。
 */
export function footprintCells(kind, x, y, turn = 0) {
  const rows = FOOTPRINTS[kind] || ['#'];
  const h = rows.length, w = rows[0].length;
  const odd = turn % 2 === 1;
  const W = odd ? h : w, H = odd ? w : h;
  const cx = x + W / 2, cz = y + H / 2;
  const yaw = (turn * Math.PI) / 2, cos = Math.round(Math.cos(yaw)), sin = Math.round(Math.sin(yaw));
  const cells = [];
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const lx = c + 0.5 - w / 2, lz = r + 0.5 - h / 2;
      const wx = lx * cos + lz * sin, wz = lz * cos - lx * sin;
      cells.push([Math.floor(cx + wx), Math.floor(cz + wz), rows[r][c]]);
    }
  }
  return { cx, cz, cells };
}

/**
 * 把道具與箱子的佔地寫進地形的實心／遮擋格，並檢查擺放位置（錯誤寫進 t.errors）。
 * 之後要呼叫 updatePassability(t)。
 */
export function placeObjects(t, PROPS, CRATES) {
  const { W, H, solid, opaque } = t;
  const taken = new Uint8Array(W * H); // 已被物件佔用的實心格
  const place = (label, kind, x, y, turn = 0) => {
    const fp = footprintCells(kind, x, y, turn);
    let base = null;
    for (const [cx, cy, ch] of fp.cells) {
      if (cx < 0 || cy < 0 || cx >= W || cy >= H) { t.errors.push(`${label} 超出地圖 (${x}, ${y})`); continue; }
      if (ch === '.') continue;
      const i = cy * W + cx;
      if (t.wallType[i] || isVoidFloor(t.floor[i])) t.errors.push(`${label} 壓到牆、水或深淵 (${cx}, ${cy})`);
      else if (t.ramp[i]) t.errors.push(`${label} 壓到階梯 (${cx}, ${cy})`);
      else if (t.slope && t.slope[i]) t.errors.push(`${label} 壓到斜坡 (${cx}, ${cy})`);
      else if (taken[i]) t.errors.push(`${label} 和其他物件重疊 (${cx}, ${cy})`);
      if (base == null) base = t.level[i];
      else if (t.level[i] !== base) t.errors.push(`${label} 底下高度不一致 (${cx}, ${cy})`);
      taken[i] = 1;
      solid[i] = 1;
      if (ch === '#') opaque[i] = 1;
      else if (ch === 'x') { if (t.shotBlock) t.shotBlock[i] = 1; }
      else if (ch !== '-' && t.cover) t.cover[i] = 1; // 矮的東西也是掩體
    }
    return fp;
  };
  const props = PROPS.map(([kind, x, y, turn = 0]) => {
    const { cx, cz } = place(`道具 ${kind}`, kind, x, y, turn);
    return { kind, x, y, turn, cx, cz };
  });
  const crates = CRATES.map(([x, y, kind, lock]) => {
    const { cx, cz } = place(`箱子 ${kind}`, kind, x, y);
    return { x, y, kind, cx, cz, lock };
  });
  return { props, crates };
}

/**
 * 上鎖的門（格式見 keys.js）：檢查擺放位置，close 時把佔的格子設成實心、擋視線與子彈。
 * 要在 placeObjects() 之後、updatePassability(t) 之前呼叫。地圖編輯器用 close = false，當成有鑰匙來檢查走不走得到；
 * 單向門照樣關著，裡面必須有別的路進得去。
 */
export function placeDoors(t, DOORS, close = true) {
  const { W, H } = t;
  return DOORS.map((door) => {
    const { name, x, y, w, h } = door, cells = [];
    const bad = (msg, cx = x, cy = y) => t.errors.push(`門「${name}」${msg} (${cx}, ${cy})`);
    for (let cy = y; cy < y + h; cy++) for (let cx = x; cx < x + w; cx++) {
      if (cx < 0 || cy < 0 || cx >= W || cy >= H) { bad('超出地圖', cx, cy); continue; }
      const i = cy * W + cx;
      if (t.solid[i] || isVoidFloor(t.floor[i])) bad('壓到牆、物件、水或深淵', cx, cy);
      else if (t.ramp[i] || t.slope?.[i]) bad('壓到階梯或斜坡', cx, cy);
      else if (t.level[i] !== t.level[y * W + x]) bad('底下高度不一致', cx, cy);
      cells.push(i);
    }
    if (close || door.inside) for (const i of cells) t.solid[i] = t.opaque[i] = 1;
    return { ...door, cx: x + w / 2, cz: y + h / 2, cells };
  });
}

/** 可以擺東西的家具：桌面離地高度（公尺） */
const TABLE_TOP = { table: 0.81 };
/**
 * 物品擺放點（格式見 groundLoot.js）：檢查位置，算出離地高度 lift（桌上的擺在桌面）。
 * props 是 placeObjects() 的結果；要在它之後呼叫。
 */
export function placeSpots(t, SPOTS, props) {
  const tops = new Map();
  for (const p of props) if (TABLE_TOP[p.kind]) for (const [x, y] of footprintCells(p.kind, p.x, p.y, p.turn).cells) tops.set(`${x},${y}`, TABLE_TOP[p.kind]);
  return SPOTS.map((spot) => {
    const { x, y } = spot, lift = tops.get(`${x},${y}`) ?? 0, i = y * t.W + x;
    if (x < 0 || y < 0 || x >= t.W || y >= t.H) t.errors.push(`物品擺放點 超出地圖 (${x}, ${y})`);
    else if ((t.solid[i] && !lift) || isVoidFloor(t.floor[i])) t.errors.push(`物品擺放點 壓到牆、物件、水或深淵 (${x}, ${y})`);
    return { ...spot, lift };
  });
}

/** 門搬到 (x, y)，Boss 出現的位置一起平移 */
export function moveDoor(door, x, y) {
  if (door.boss) door.boss.cell = [door.boss.cell[0] + x - door.x, door.boss.cell[1] + y - door.y];
  door.x = x; door.y = y;
}
