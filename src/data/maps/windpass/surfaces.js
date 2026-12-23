// 矩形為 [x, z, 寬, 深]，以格為單位。level 是行走面的高度層，thickness 以公尺計。
export const PLATFORMS = [
  {"id":"wind-bridge","rects":[[174,152,30,5]],"level":8,"thickness":0.35,"material":"timber","style":"suspension"},
  {"id":"north-bridge","rects":[[180,119,20,5]],"level":8,"thickness":0.35,"material":"timber","style":"suspension"},
  {"id":"bridge-1","rects":[[70,165,18,5]],"level":8,"thickness":0.35,"style":"suspension","material":"timber"},
  {"id":"bridge-2","rects":[[98,176,14,5]],"level":8,"thickness":0.35,"style":"suspension","material":"timber"},
  {"id":"platform-1","rects":[[88,170,10,6]],"level":11,"thickness":0.35,"style":"roof"},
  {"id":"platform-2","rects":[[28,91,4,3]],"level":8,"thickness":0.35,"material":"timber"},
  {"id":"fort-bridge","rects":[[226,100,5,13]],"level":8,"thickness":0.35,"material":"timber","style":"suspension"},
  {"id":"hall-bridge","rects":[[128,154,18,3]],"level":8,"thickness":0.35,"material":"timber","style":"suspension"},
];

export const FLOOR_LINKS = [
  {"platform":"wind-bridge","edge":"west"},
  {"platform":"wind-bridge","edge":"east"},
  {"platform":"north-bridge","edge":"west"},
  {"platform":"north-bridge","edge":"east"},
  {"platform":"bridge-1","edge":"west"},
  {"platform":"bridge-1","edge":"east"},
  {"platform":"bridge-2","edge":"west"},
  {"platform":"bridge-2","edge":"east"},
  {"platform":"platform-1","edge":"north"},
  {"platform":"platform-1","edge":"south"},
  {"platform":"platform-1","edge":"west"},
  {"platform":"platform-1","edge":"east"},
  {"platform":"platform-2","edge":"north"},
  {"platform":"platform-2","edge":"west"},
  {"platform":"platform-2","edge":"east"},
  {"platform":"fort-bridge","edge":"north"},
  {"platform":"fort-bridge","edge":"south"},
  {"platform":"hall-bridge","edge":"west"},
  {"platform":"hall-bridge","edge":"east"},
];
