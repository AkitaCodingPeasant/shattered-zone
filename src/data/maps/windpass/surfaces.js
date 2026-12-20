// 吊橋從西崖哨站的橋頭接到舊山驛，風切谷底從本層下方通過。
export const PLATFORMS = [
  { id: 'wind-bridge', rects: [[174, 152, 30, 5]], level: 8, thickness: 0.35, material: 'timber', style: 'suspension' },
  { id: 'outpost-roof', rects: [[135, 140, 14, 24]], level: 4, thickness: 0.3, style: 'roof' },
];

export const FLOOR_LINKS = [
  { platform: 'wind-bridge', edge: 'west' },
  { platform: 'wind-bridge', edge: 'east' },
];
