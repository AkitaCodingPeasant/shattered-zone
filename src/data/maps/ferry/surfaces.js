// 矩形為 [x, z, 寬, 深]，以格為單位。level 是行走面的高度層，thickness 以公尺計。
export const PLATFORMS = [
  {"id":"gorge-bridge","rects":[[151,44,16,4]],"level":8,"thickness":0.35,"material":"timber","style":"suspension"},
];

export const FLOOR_LINKS = [
  {"platform":"gorge-bridge","edge":"west"},
  {"platform":"gorge-bridge","edge":"east"},
];
