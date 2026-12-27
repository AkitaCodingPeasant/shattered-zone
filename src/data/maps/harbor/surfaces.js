// 矩形為 [x, z, 寬, 深]，以格為單位。level 是行走面的高度層，thickness 以公尺計。
export const PLATFORMS = [
  {"id":"castle-south","rects":[[348,137,8,3]],"level":10,"thickness":0.35,"material":"timber"},
  {"id":"castle-west","rects":[[321,117,3,3]],"level":10,"thickness":0.35,"material":"timber"},
  {"id":"castle-east","rects":[[401,117,3,3]],"level":10,"thickness":0.35,"material":"timber"},
  {"id":"castle-court","rects":[[348,102,8,3]],"level":10,"thickness":0.35,"material":"timber"},
  {"id":"dock-bridge","rects":[[459,252,18,3]],"level":4,"thickness":0.35,"material":"timber"},
  {"id":"yard-gantry","rects":[[549,292,4,20]],"level":4,"thickness":0.35,"material":"timber"},
];

export const FLOOR_LINKS = [
  {"platform":"castle-south","edge":"west"},
  {"platform":"castle-south","edge":"east"},
  {"platform":"castle-west","edge":"north"},
  {"platform":"castle-west","edge":"south"},
  {"platform":"castle-east","edge":"north"},
  {"platform":"castle-east","edge":"south"},
  {"platform":"castle-court","edge":"west"},
  {"platform":"castle-court","edge":"east"},
  {"platform":"dock-bridge","edge":"west"},
  {"platform":"dock-bridge","edge":"east"},
  {"platform":"yard-gantry","edge":"north"},
  {"platform":"yard-gantry","edge":"south"},
];
