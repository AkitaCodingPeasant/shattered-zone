export const PLAYER_SPAWNS = [[26, 27]];
export const EXTRACTS = [{ x: 26, y: 5, name: '北側山徑' }];

// 固定站位，用來測試同一格的上下樓層。yaw 是面向，level 是腳下的高度層。
export const TEST_SENTRIES = [
  { name: '橋面哨兵', cell: [26, 19], level: 4, yaw: -Math.PI / 2 },
  { name: '橋下哨兵', cell: [26, 19], level: 0, yaw: 0 },
];
