/**
 * 室內判定：從牆的配置算出哪些格子在房間裡（目前用來決定槍聲的回音）。
 * 門洞先當成封住，剩下被牆圍起來、面積不大、地面也像室內的區塊就是房間。
 * 地圖沒有記錄屋頂，所以有鋪面的封閉小中庭也會算進去。
 */
import { TERRAIN, WALL_STYLE, WALL_TYPE } from './terrain.js';

const DOOR_WIDTH = 6;   // 門洞最寬幾格
const DOOR_DEPTH = 2;   // 門洞最深幾格；更深的是走道或巷子
const ROOM_CELLS = 1500;// 房間最大面積（格）
const OUTDOOR_FLOOR = new Set([TERRAIN.earth, TERRAIN.garden, TERRAIN.rock, TERRAIN.sand, TERRAIN.water, TERRAIN.abyss]);
const INDOOR_FLOOR = new Set([TERRAIN.timber, TERRAIN.armory]); // 只鋪在屋內的地板，門開得再大也算室內

/** 回傳每格一個位元組的陣列，1 = 室內（牆和窗戶是 0） */
export function indoorCells(map) {
  const { W, H, floor, wallType, wallStyle } = map, N = W * H;
  const wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) wall[i] = wallType[i] && wallType[i] !== WALL_TYPE.cover && wallStyle[i] !== WALL_STYLE.forest ? 1 : 0;

  // 門洞：左右（或上下）被牆夾住，而且沿著通道方向很快就離開牆
  const door = new Uint8Array(N);
  const markDoors = (lines, length, across, along) => {
    const spans = []; // spans[line] = 這一排夾在兩道牆中間的窄縫 [起點, 終點]
    for (let l = 0; l < lines; l++) {
      spans[l] = new Set();
      let last = -1;
      for (let k = 0; k < length; k++) {
        if (!wall[l * along + k * across]) continue;
        if (last >= 0 && k - last > 1 && k - last - 1 <= DOOR_WIDTH) spans[l].add(last * length + k);
        last = k;
      }
    }
    for (let l = 0; l < lines; l++) {
      for (const span of spans[l]) {
        if (spans[l - 1]?.has(span)) continue;
        let depth = 1;
        while (spans[l + depth]?.has(span)) depth++;
        if (depth > DOOR_DEPTH) continue;
        for (let d = 0; d < depth; d++) for (let k = Math.floor(span / length) + 1; k < span % length; k++) door[(l + d) * along + k * across] = 1;
      }
    }
  };
  markDoors(H, W, 1, W);
  markDoors(W, H, W, 1);

  const indoor = new Uint8Array(N), seen = new Uint8Array(N);
  for (let start = 0; start < N; start++) {
    if (seen[start] || wall[start] || door[start]) continue;
    const cells = [start];
    let open = false, outside = 0;
    seen[start] = 1;
    for (let n = 0; n < cells.length; n++) {
      const i = cells[n], x = i % W, y = (i / W) | 0;
      if (OUTDOOR_FLOOR.has(floor[i])) outside++;
      if (x === 0 || y === 0 || x === W - 1 || y === H - 1) { open = true; continue; }
      for (const j of [i - 1, i + 1, i - W, i + W]) {
        if (seen[j] || wall[j] || door[j]) continue;
        seen[j] = 1;
        cells.push(j);
      }
    }
    if (!open && cells.length <= ROOM_CELLS && outside * 2 < cells.length) for (const i of cells) indoor[i] = 1;
  }
  for (let i = 0; i < N; i++) if (!wall[i] && INDOOR_FLOOR.has(floor[i])) indoor[i] = 1;
  // 站在門口也算室內
  for (let i = 0; i < N; i++) if (door[i] && [i - 1, i + 1, i - W, i + W].some((j) => indoor[j] === 1)) indoor[i] = 2;
  for (let i = 0; i < N; i++) if (indoor[i]) indoor[i] = 1;
  return indoor;
}
