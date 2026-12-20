// 斷風吊橋接舊山驛，北脊吊橋接北風哨堡外側岔道。兩橋下方都是風切谷底。
export const PLATFORMS = [
  { id: 'wind-bridge', rects: [[174, 152, 30, 5]], level: 8, thickness: 0.35, material: 'timber', style: 'suspension' },
  { id: 'north-bridge', rects: [[180, 119, 20, 5]], level: 8, thickness: 0.35, material: 'timber', style: 'suspension' },
  { id: 'outpost-roof', rects: [[135, 140, 14, 24]], level: 4, thickness: 0.3, style: 'roof' },
];

export const FLOOR_LINKS = [
  { platform: 'wind-bridge', edge: 'west' },
  { platform: 'wind-bridge', edge: 'east' },
  { platform: 'north-bridge', edge: 'west' },
  { platform: 'north-bridge', edge: 'east' },
];
