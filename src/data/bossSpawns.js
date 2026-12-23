// simulationOnly 只在模擬生成，appearanceOnly 只展示模型。patrol 是杭特循環巡路的射位，members 是必定出戰的小隊成員。
// garrison 是 Boss 駐地 { faction, area: [x, y, 寬, 深] }，範圍內的一般敵人都屬於這個陣營。同一位 Boss 有多個正式地點時，每局隨機選一個。
const FORT_GARRISON = { faction: 'witch', area: [112, 90, 58, 116] };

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

const JOSH_SPAWNS = [
  {
    id: 'west-green', name: '西區住宅東南綠地', map: 'harbor', boss: [176, 173], player: [176, 185],
    enemies: [
      { faction: 'raider', type: 'musketeer', cell: [166, 165] },
      { faction: 'raider', type: 'swordsman', cell: [190, 172] },
      { faction: 'witch', type: 'crossbowman', cell: [166, 177] },
      { faction: 'merchant', type: 'swordsman', cell: [187, 182] },
    ],
  },
  {
    id: 'church', name: '教堂內部', map: 'harbor', boss: [170, 80], player: [169, 94],
    enemies: [
      { faction: 'raider', type: 'crossbowman', cell: [161, 78] },
      { faction: 'raider', type: 'swordsman', cell: [172, 84] },
      { faction: 'witch', type: 'musketeer', cell: [165, 90] },
      { faction: 'merchant', type: 'crossbowman', cell: [175, 88] },
    ],
  },
];

const HUNTER_SPAWNS = [{
  id: 'high-slope', name: '高坡獵場', map: 'windpass', boss: [327, 144], player: [284, 142], enemies: [],
  patrol: [[327, 144], [306, 152], [291, 134], [318, 127], [330, 110], [363, 134], [357, 150]],
  garrison: { faction: 'witch', area: [285, 100, 90, 90] },
}, {
  id: 'west-fields', name: '城外田園', map: 'harbor', simulationOnly: true,
  boss: [92, 112], player: [24, 159], enemies: [],
  patrol: [[92, 112], [91, 117], [86, 112], [86, 104], [89, 100], [92, 104]],
  mercenaries: [[24, 162], [26, 163], [27, 164], [24, 165]],
}];

const LEON_SPAWNS = [{
  id: 'fort-hall', name: '焚風要塞・集結大廳', map: 'windpass', boss: [137, 150], player: [137, 142], enemies: [],
  members: [
    { role: 'blade', cell: [134, 151] }, { role: 'blade', cell: [140, 151] },
    { role: 'axe', cell: [134, 153] }, { role: 'axe', cell: [140, 153] },
  ],
  garrison: FORT_GARRISON,
}, {
  id: 'fort-command', name: '焚風要塞・里昂指揮室', map: 'windpass', boss: [163, 162], player: [152, 154], enemies: [],
  members: [
    { role: 'blade', cell: [161, 163] }, { role: 'blade', cell: [164, 165] },
    { role: 'axe', cell: [163, 164] }, { role: 'axe', cell: [165, 161] },
  ],
  garrison: FORT_GARRISON,
}, {
  id: 'shipyard', name: '倉庫與造船廠', map: 'harbor', simulationOnly: true,
  boss: [329, 211], player: [329, 196], enemies: [],
  members: [
    { role: 'blade', cell: [325, 206] }, { role: 'blade', cell: [334, 206] },
    { role: 'axe', cell: [328, 208] }, { role: 'axe', cell: [332, 208] },
  ],
}];

const RONIN_SPAWNS = [{
  id: 'west-green', name: '西區住宅東南綠地', map: 'harbor', simulationOnly: true,
  boss: [176, 173], player: [176, 185], enemies: [],
}];

// displayMembers 列出同場展示的角色，cell 是各自的展示格座標。
export const ELEMENT_TRIO = {
  rain: { name: '焰舞 雷恩', color: '#ffad80', cell: [174, 182] },
  light: { name: '天雷 萊特', color: '#ffe593', cell: [176, 182] },
  roland: { name: '冰霜 羅蘭', color: '#93deff', cell: [178, 182] },
};

const DISPLAY_SPAWNS = [{
  id: 'west-green', name: '西區住宅東南綠地', map: 'harbor', simulationOnly: true, appearanceOnly: true,
  boss: [176, 182], player: [176, 186], enemies: [],
}];

export const BOSS_SPAWNS = {
  ironFist: IRON_FIST_SPAWNS, josh: JOSH_SPAWNS, hunter: HUNTER_SPAWNS, leon: LEON_SPAWNS,
  ronin: RONIN_SPAWNS, warden: DISPLAY_SPAWNS,
  elementTrio: [{
    ...DISPLAY_SPAWNS[0],
    displayName: Object.values(ELEMENT_TRIO).map(({ name }) => name).join('、'),
    displayMembers: ELEMENT_TRIO,
  }],
};
