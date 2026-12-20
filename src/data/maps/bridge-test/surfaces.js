// rects 為 [x, z, 寬, 深]，單位是格。level 是樓板頂面的高度層，thickness 單位為公尺。
export const PLATFORMS = [
  { id: 'bridge', rects: [[17, 17, 17, 5]], level: 4, thickness: 0.35, material: 'timber' },
];

// 每筆接點將樓板的一側連到同高度的地形；其餘邊緣設有欄杆。
export const FLOOR_LINKS = [
  { platform: 'bridge', edge: 'west' },
  { platform: 'bridge', edge: 'east' },
];
