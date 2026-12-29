import * as THREE from 'three';
import { HEAD_Y, Y, geo, lathe, mat, part, shell } from './chibiParts.js';
import { AVENTAIL, CAVALRY, CUIRASS, GREAT, M, STUDDED, block, both, flatRing, mailRows, merged, onHead, pauldron, rib, ridgedChest, rivets, row, sector, worn } from './armorArt.js';
import { WITCH, fourStar, makeTricorn } from './factionGear.js';

/**
 * 陣營專屬盔甲的外觀，格式同 armorArt.js。清單與等級在 data/factionArmor.js。
 * 同一陣營共用一組材質，等級越高金屬越多。陣營標誌（披風、帽子）在 factionGear.js，疊在盔甲外面。
 */
const D = THREE.DoubleSide, TAU = Math.PI * 2;

// ---------- 獵巫者：黑皮、黑鋼、深紅滾邊、銀飾 ----------
const W = {
  leather: () => mat('wLeather', 0x322c30, { r: 0.72, side: D }),
  leatherDark: () => mat('wLeatherDark', 0x1f1c20, { r: 0.8, side: D }),
  steel: () => mat('wSteel', 0x4a4e59, { r: 0.4, m: 0.4, side: D }),
  steelDark: () => mat('wSteelDark', 0x30333c, { r: 0.45, m: 0.4, side: D }),
  red: () => mat('wRed', WITCH.trim, { r: 0.85, side: D }),
};
const LONG_SKIRT = [[0.385, 0.13], [0.365, 0.24], [0.33, 0.38], [0.305, 0.47]];

export const FACTION_BODY_LOOKS = {
  // 2 級：雙排銀扣的黑皮長甲，下襬滾紅邊
  witchCoat: {
    glove: 'black', waist: 0.325, tabZ: 0.33,
    build: () => [
      shell('witchCoat', STUDDED, W.leather()),
      shell('witchCoatSkirt', LONG_SKIRT, W.leather(), 0.5),
      worn(merged('witchCoatDark', () => [
        sector([[0.319, 0.45], [0.323, 0.6], [0.308, 0.75], [0.264, 0.86]], 0, 0.86, 8), flatRing(0.204, 0.034, 0.915),
        // 縫線分出的甲片
        ...[1.0, 1.65, 2.35, Math.PI, TAU - 2.35, TAU - 1.65, TAU - 1.0].map((a) => rib(STUDDED.map(([r, y]) => [r + 0.003, y]), a, 0.009)),
      ]), W.leatherDark()),
      worn(merged('witchCoatRed', () => [
        ...[-0.43, 0.43].map((a) => rib([[0.322, 0.45], [0.326, 0.6], [0.311, 0.75], [0.267, 0.86]], a, 0.009)),
        sector([[0.389, 0.125], [0.382, 0.17]], Math.PI, TAU - 0.5, 28),
        ...[-0.25, 0.25].map((a) => rib(LONG_SKIRT.map(([r, y]) => [r + 0.003, y]), a, 0.011)),
      ]), W.red()),
      worn(rivets('witchCoatButtons', [[0.52, 0.329], [0.61, 0.33], [0.7, 0.318], [0.785, 0.3]].flatMap(([y, r]) => [-0.27, 0.27].map((a) => [a, r, y])), 0.019), M.silver()),
    ],
  },
  // 3 級：黑鋼胸甲套在皮長甲外，銀邊
  witchCuirass: {
    glove: 'black', waist: 0.335, tabZ: 0.345,
    build: () => [
      shell('witchCoatSkirt', LONG_SKIRT, W.leather(), 0.5),
      worn(geo('armor:cuirass', () => ridgedChest(CUIRASS, 0.62, 0.05)), W.steel()),
      worn(merged('witchCuirassRed', () => [
        sector([[0.389, 0.125], [0.382, 0.17]], Math.PI, TAU - 0.5, 28),
        ...[-0.25, 0.25].map((a) => rib(LONG_SKIRT.map(([r, y]) => [r + 0.003, y]), a, 0.011)),
      ]), W.red()),
      worn(merged('witchCuirassTrim', () => [flatRing(0.312, 0.014, 0.43, 28), flatRing(0.222, 0.024, 0.905)]), M.silver()),
      worn(merged('witchCuirassStraps', () => [-0.95, 0.95].map((a) => sector([[0.346, 0.6], [0.334, 0.74], [0.284, 0.845]], a, 0.2, 3))), W.leatherDark()),
    ],
  },
  // 4 級：黑鋼胸甲加裙甲、護喉與露在披風外的肩甲，中央一道深紅前襟
  witchJudge: {
    glove: 'blackSteel', waist: 0.345, tabZ: 0.36,
    build: () => [
      worn(geo('armor:cuirass', () => ridgedChest(CUIRASS, 0.62, 0.05)), W.steel()),
      worn(merged('witchFaulds', () => [
        sector([[0.342, 0.345], [0.338, 0.39], [0.318, 0.44]], 0, TAU, 24), sector([[0.378, 0.2], [0.366, 0.265], [0.346, 0.32]], 0, TAU, 24),
      ]), W.steel()),
      worn(merged('witchFauldsDark', () => [
        sector([[0.359, 0.28], [0.352, 0.33], [0.33, 0.38]], 0, TAU, 24), sector([[0.24, 0.885], [0.228, 0.95], [0.245, 0.985]], Math.PI, 4.3, 18),
      ]), W.steelDark()),
      worn(merged('witchJudgeRed', () => [sector([[0.4, 0.13], [0.385, 0.25], [0.362, 0.36], [0.335, 0.46]], 0, 0.62, 6)]), W.red()),
      // 前襟順著胸甲中稜，另外推出
      worn(geo('armor:witchJudgeTabard', () => {
        const g = sector([[0.325, 0.46], [0.348, 0.62], [0.335, 0.74], [0.285, 0.84]], 0, 0.6, 12), p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 0.05 * Math.max(0, 1 - Math.abs(Math.atan2(p.getX(i), p.getZ(i))) / 0.6) * Math.max(0, 1 - Math.abs(p.getY(i) - 0.62) / 0.3));
        g.computeVertexNormals();
        return g;
      }), W.red()),
      worn(merged('witchJudgeTrim', () => [
        flatRing(0.379, 0.01, 0.2, 32), flatRing(0.36, 0.007, 0.28, 32), flatRing(0.343, 0.007, 0.345, 32), flatRing(0.225, 0.024, 0.905),
      ]), M.silver()),
      ...both((s) => pauldron(s, [
        { r: 0.15, x: 0.45, y: 0.7, m: W.steelDark(), rim: M.silver(), rimT: 0.01 },
        { r: 0.185, x: 0.4, y: 0.785, m: W.steel(), rim: M.silver(), rimT: 0.012 },
      ], 0.42)),
    ],
  },
  // 5 級：全身黑鋼甲片、高護喉、三層帶脊的大肩甲，深紅滾邊
  witchHeavy: {
    glove: 'blackSteel', waist: 0.37, tabZ: 0.4,
    build: () => {
      const lames = [[0.408, 0.13, 0.366, 0.25], [0.39, 0.225, 0.346, 0.34], [0.37, 0.315, 0.325, 0.43]];
      const lame = ([r0, y0, r1, y1]) => sector([[r0 - 0.028, y0 + 0.004], [r0, y0], [r0 - 0.004, y0 + 0.018], [r1, y1]], 0, TAU, 28);
      return [
        worn(geo('armor:cavalryChest', () => ridgedChest(CAVALRY, 0.58, 0.085)), W.steelDark()),
        // 疊在胸甲上的護胸板與背板
        worn(merged('witchHeavyPlates', () => [
          lame(lames[0]), lame(lames[2]), sector([[0.366, 0.66], [0.352, 0.76], [0.3, 0.86]], Math.PI, 2.6, 16),
          ...[-0.62, 0.62].map((a) => sector([[0.384, 0.6], [0.372, 0.68], [0.352, 0.76], [0.3, 0.85]], a, 0.72, 8)),
        ]), W.steel()),
        worn(merged('witchHeavyDark', () => [lame(lames[1]), sector([[0.262, 0.875], [0.25, 0.95], [0.275, 1.01]], Math.PI, 4.6, 20)]), W.steelDark()),
        worn(merged('witchHeavyRed', () => [
          ...lames.map(([r, y]) => flatRing(r, 0.0105, y + 0.002, 32)), flatRing(0.235, 0.024, 0.9),
        ]), W.red()),
        worn(rivets('witchHeavyRivets', [
          ...[-1, 1].flatMap((s) => [[0.36, 0.382, 0.63], [0.88, 0.382, 0.63], [0.36, 0.358, 0.76], [0.88, 0.358, 0.76]].map(([a, r, y]) => [s * a, r, y])),
          ...row(12, TAU / 24, TAU * 23 / 24).map((a) => [a, 0.398, 0.18]),
        ], 0.016), M.silver()),
        ...both((s) => [
          ...pauldron(s, [
            { r: 0.16, x: 0.475, y: 0.655, m: W.steelDark(), rim: W.red(), rimT: 0.011 },
            { r: 0.195, x: 0.445, y: 0.74, m: W.steel(), rim: W.red(), rimT: 0.011 },
            { r: 0.225, x: 0.385, y: 0.82, m: W.steelDark(), rim: M.silver(), rimT: 0.015 },
          ], 0.4),
          // 肩甲頂上的脊
          part(geo('armor:witchShoulderKeel', () => new THREE.TorusGeometry(0.215, 0.02, 6, 16, Math.PI * 0.8).rotateZ(Math.PI * 0.1).rotateY(Math.PI / 2).scale(1, 0.86, 1.1)), M.silver(), s * 0.385, Y(0.82), 0, 0, 0, -s * 0.4),
        ]),
      ];
    },
  },
};

export const FACTION_HEAD_LOOKS = {
  // 2 級：硬皮三角帽，兩側與後頸有護皮
  witchTricorn: () => [
    makeTricorn(W.leather(), M.silver(), M.silver()),
    onHead(merged('witchLeatherGuards', () => [
      ...[-1.5, 1.5].map((a) => sector([[0.29, -0.18], [0.32, -0.08], [0.322, 0.12]], a, 0.74, 6)),
      sector([[0.325, -0.19], [0.324, -0.06], [0.318, 0.12]], Math.PI, 1.9, 12),
    ]), W.leatherDark()),
    onHead(rivets('witchLeatherRivets', [-1, 1].flatMap((s) => [[1.25, 0.322, -0.04], [1.75, 0.322, -0.04], [1.5, 0.304, -0.13]].map(([a, r, y]) => [s * a, r, y])), 0.015), M.silver()),
  ],
  // 3 級：帽簷與帽身都是黑鋼，護鼻、頰板與後頸鎖環
  witchHelm: () => [
    makeTricorn(W.steel(), M.silver(), M.silver()),
    onHead(merged('witchHelmPlates', () => [
      new THREE.BoxGeometry(0.05, 0.2, 0.028).translate(0, -0.02, 0.33),
      ...[-1.3, 1.3].map((a) => sector([[0.3, -0.21], [0.33, -0.1], [0.33, 0.12]], a, 0.7, 6)),
      sector([[0.318, 0.06], [0.322, 0.13]], 0, TAU, 26),
    ]), W.steelDark()),
    onHead(merged('ironAventail', () => mailRows(AVENTAIL, 0.045, false, Math.PI, 2.3, 10)), M.mailDark()),
    onHead(merged('ironAventailOdd', () => mailRows(AVENTAIL, 0.045, true, Math.PI, 2.3, 10)), W.steelDark()),
  ],
  // 5 級：整頂覆面的黑鋼面甲，細長眼縫、額前銀色四芒星，深紅盔纓
  witchMask: (u) => [
    onHead(lathe('greatHelm', GREAT, 26), W.steelDark()),
    // 前臉的稜板
    onHead(geo('armor:witchFacePlate', () => {
      const g = sector([[0.325, -0.32], [0.35, -0.18], [0.356, -0.02], [0.355, 0.12], [0.335, 0.21]], 0, 2.2, 22), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 0.075 * Math.max(0, 1 - Math.abs(Math.atan2(p.getX(i), p.getZ(i))) / 0.8));
      g.computeVertexNormals();
      return g;
    }), W.steel()),
    onHead(merged('witchMaskHoles', () => {
      const out = (a) => 0.075 * Math.max(0, 1 - Math.abs(a) / 0.8);
      return [
        ...[-1, 1].flatMap((s) => row(5, 0.14, 0.6).map((a) => block(0.05, 0.034, 0.02, a * s, 0.354, 0.045 + a * 0.05).translate(0, 0, out(a)))),
        ...[-1, 1].flatMap((s) => [0.22, 0.36, 0.5].map((a) => block(0.016, 0.13, 0.02, a * s, 0.35, -0.13).translate(0, 0, out(a)))),
      ];
    }), M.black()),
    onHead(merged('witchMaskTrim', () => [
      flatRing(0.333, 0.02, -0.285, 28), sector([[0.352, 0.185], [0.34, 0.215]], Math.PI, TAU - 2.2, 20),
      ...[-1.1, 1.1].map((a) => rib([[0.333, -0.29], [0.358, -0.1], [0.36, 0.1], [0.342, 0.2]], a, 0.013)),
    ]), M.silver()),
    part(fourStar(0.082), M.silver(), 0, HEAD_Y + 0.155, 0.41, -0.16),
    ...(u.mercenaryFeather ? [] : [part(geo('armor:witchCrest', () => {
      const s = new THREE.Shape();
      s.moveTo(0.16, 0.29); s.quadraticCurveTo(0.12, 0.47, -0.08, 0.45);
      for (const [x, y] of [[-0.2, 0.44], [-0.21, 0.38], [-0.33, 0.34], [-0.31, 0.27], [-0.43, 0.17], [-0.39, 0.1], [-0.45, -0.04], [-0.37, 0.0]]) s.lineTo(x, y);
      s.quadraticCurveTo(-0.3, 0.27, 0.0, 0.32); s.lineTo(0.16, 0.29);
      return new THREE.ExtrudeGeometry(s, { depth: 0.055, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.014, bevelSegments: 1, curveSegments: 6 })
        .translate(0, 0, -0.027).rotateY(-Math.PI / 2);
    }), mat(`plume${u.accent}`, u.accent, { r: 0.9 }), 0, HEAD_Y)]),
  ],
};
