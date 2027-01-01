import { TERRAIN } from '../data/map.js';
import { isVoidFloor } from '../data/terrain.js';

export const NAME_SIZE = 17; // 戰局大地圖的地名字級

/** 地面顏色（依 floor 種類） */
export const MAP_COLORS = ['#252826', '#4e4d4b', '#4b4439', '#343f32', '#594638', '#495a68', '#685240', '#2f5465', '#4c4846', '#424538', '#4a453f', '#6e6350', '#0b0e13'];

/**
 * 畫整張地圖的俯視圖（小地圖底圖、出發前的地圖預覽共用）：地形、牆、高度明暗、崖邊、地區名稱。
 * map：buildMap() 的結果；s：每格幾像素（整數，格子之間才不會有接縫）；names：要不要寫地區名稱。回傳 canvas。
 */
export function drawMapBase(map, s = 2, { names = true } = {}) {
  const W = map.W, H = map.H;
  const base = document.createElement('canvas');
  base.width = W * s; base.height = H * s;
  const c = base.getContext('2d');
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const i = z * W + x;
    const floor = map.floor[i];
    const wall = map.wallType[i];
    c.fillStyle = MAP_COLORS[floor];
    if (wall === 3) c.fillStyle = '#7c7c70';
    if (wall === 4) c.fillStyle = '#c9b48a'; // 窗戶
    if (wall === 1 || wall === 2) c.fillStyle = floor === TERRAIN.armory ? '#9baab6' : '#a5a09a';
    if (wall === 1 && map.wallStyle[i] === 7) c.fillStyle = '#3a3631'; // 高山
    if (wall === 1 && map.wallStyle[i] === 8) c.fillStyle = '#26331f'; // 密林
    c.fillRect(x * s, z * s, s, s);
    // 高度：越高越亮；斜坡畫成淺色，崖邊畫深色線
    if (!wall && !isVoidFloor(floor)) {
      c.fillStyle = `rgba(255,236,200,${Math.min(0.28, map.top[i] * 0.07)})`;
      c.fillRect(x * s, z * s, s, s);
      if (map.ramp[i] || map.slope[i]) { c.fillStyle = 'rgba(255,240,200,0.45)'; c.fillRect(x * s, z * s, s, s); }
    }
    c.fillStyle = 'rgba(10,10,10,0.75)';
    const flat = (j) => !map.ramp[j] && !map.slope[j];
    if (x + 1 < W && Math.abs(map.top[i] - map.top[i + 1]) >= 0.99 && flat(i) && flat(i + 1)) c.fillRect((x + 1) * s - 1, z * s, 1, s);
    if (z + 1 < H && Math.abs(map.top[i] - map.top[i + W]) >= 0.99 && flat(i) && flat(i + W)) c.fillRect(x * s, (z + 1) * s - 1, s, 1);
  }
  // 還鎖著的門
  c.fillStyle = '#d6ab4e';
  for (const d of map.doors || []) if (!d.open) c.fillRect(d.x * s, d.y * s, d.w * s, d.h * s);
  c.setLineDash([2 * s, s]);
  c.strokeStyle = '#d8b381';
  for (const platform of map.platforms || []) {
    for (const [x, z, w, d] of platform.rects) c.strokeRect(x * s, z * s, w * s, d * s);
  }
  c.setLineDash([]);
  if (names) drawDistricts(c, map, s);
  return base;
}

/** 寫地區名稱。戰局地圖在標記畫完後才寫，路線才不會壓到字 */
export function drawDistricts(c, map, s, fontSize = 12) {
  c.textAlign = 'center';
  c.font = `bold ${fontSize}px system-ui, sans-serif`;
  c.textBaseline = 'alphabetic';
  c.lineJoin = 'miter';
  c.lineWidth = Math.max(3, fontSize / 4);
  c.strokeStyle = '#20242a';
  c.fillStyle = '#ebdfca';
  for (const { name, x, y } of map.districts) {
    c.strokeText(name, (x + 0.5) * s, (y + 0.5) * s);
    c.fillText(name, (x + 0.5) * s, (y + 0.5) * s);
  }
}
