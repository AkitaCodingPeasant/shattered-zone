import { MAX_HEIGHT_LEVEL } from './terrain.js';

export const SURFACE_EDGES = ['north', 'south', 'west', 'east'];
export const PLATFORM_JOIN_LEVELS = 1 / 3;

export function validateSurfaces(data, W, H) {
  if (!Array.isArray(data?.platforms) || !Array.isArray(data?.floorLinks)) throw new Error('樓板資料格式不正確');
  const ids = new Set();
  for (const p of data.platforms) {
    if (!p || typeof p.id !== 'string' || !p.id.trim() || ids.has(p.id)) throw new Error('樓板代號空白或重複');
    ids.add(p.id);
    if (!Number.isInteger(p.level) || p.level < 0 || p.level > MAX_HEIGHT_LEVEL) {
      throw new Error(`「${p.id}」高度需為 0～${MAX_HEIGHT_LEVEL} 層`);
    }
    if (!Number.isFinite(p.thickness) || p.thickness <= 0) throw new Error(`「${p.id}」厚度需大於零`);
    if (!Array.isArray(p.rects) || !p.rects.length) throw new Error(`「${p.id}」沒有矩形`);
    for (const rect of p.rects) {
      if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isInteger)) throw new Error(`「${p.id}」的矩形格式不正確`);
      const [x, z, w, d] = rect;
      if (x < 0 || z < 0 || w < 1 || d < 1 || x + w > W || z + d > H) throw new Error(`「${p.id}」的矩形超出地圖`);
    }
  }
  for (const link of data.floorLinks) {
    if (!link || !ids.has(link.platform) || !SURFACE_EDGES.includes(link.edge)) throw new Error('樓板接點引用不存在的樓板或邊');
  }
}

export function serializeSurfaces({ platforms, floorLinks }) {
  const rows = (a) => a.length ? '\n' + a.map((x) => '  ' + JSON.stringify(x) + ',').join('\n') + '\n' : '';
  return `// 矩形為 [x, z, 寬, 深]，以格為單位。level 是行走面的高度層，thickness 以公尺計。
export const PLATFORMS = [${rows(platforms)}];

export const FLOOR_LINKS = [${rows(floorLinks)}];
`;
}
