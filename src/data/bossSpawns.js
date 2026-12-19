// 海崖港城格子座標。測試出生點和雜兵配置與正式戰局的 Boss 錨點共用。
export const IRON_FIST_SPAWNS = [
  {
    id: 'east-homes', name: '東區住宅', map: 'harbor', boss: [326, 165], player: [315, 166],
    enemies: [
      { faction: 'witch', type: 'musketeer', cell: [340, 166] },
      { faction: 'witch', type: 'swordsman', cell: [334, 174] },
      { faction: 'merchant', type: 'crossbowman', cell: [316, 164] },
      { faction: 'raider', type: 'swordsman', cell: [327, 170] },
    ],
  },
  {
    id: 'upper-city', name: '上城', map: 'harbor', boss: [256, 79], player: [244, 79],
    enemies: [
      { faction: 'witch', type: 'musketeer', cell: [270, 78] },
      { faction: 'witch', type: 'swordsman', cell: [262, 73] },
      { faction: 'merchant', type: 'crossbowman', cell: [246, 77] },
      { faction: 'raider', type: 'swordsman', cell: [254, 84] },
    ],
  },
];
