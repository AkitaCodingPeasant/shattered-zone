import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODY_SCALE, HEAD_Y, Y, geo, lathe, mat, part, shell, sphere, torus } from './chibiParts.js';

/**
 * 一般胸甲與頭盔的外觀（Boss 遺物在 bossGear.js、windpassBossModels.js）。
 * 風格跟武器一樣看稀有度：粗製＝補丁與麻繩，制式＝黃銅鉚釘，精工＝深色底配亮銀，名匠＝磨亮的鋼與銀飾。
 *
 * 胸甲格式：build() 回傳網格、glove 手套、waist 腰帶半徑（省略＝不加陣營腰帶）、tabZ 前襬位置。
 * 頭盔格式：(u) => 網格陣列，u.accent 是陣營色。
 * 胸甲的幾何用世界高度，繞 y 軸的角度 0 是正面、正值往 +x；同材質的小零件合成一個幾何，減少繪製次數。
 */
const D = THREE.DoubleSide;
const TAU = Math.PI * 2;

const M = {
  hide: () => mat('aLeather', 0x86593a, { r: 0.88, side: D }),
  hideDark: () => mat('aLeatherDark', 0x5a3a24, { r: 0.88, side: D }),
  patch: () => mat('aLeatherPatch', 0xa67a4e, { r: 0.92, side: D }),
  rope: () => mat('aRope', 0xcdb68a, { r: 0.95 }),
  iron: () => mat('aRawIron', 0x6b6f75, { r: 0.6, m: 0.35, side: D }),
  oak: () => mat('aStudded', 0x654634, { r: 0.8, side: D }),
  oakLight: () => mat('aStuddedEdge', 0x96694a, { r: 0.8, side: D }),
  brass: () => mat('aBrass', 0xd1a64e, { r: 0.35, m: 0.45, side: D }),
  mail: () => mat('aChain', 0x949ca6, { r: 0.55, m: 0.35, side: D }),
  mailMid: () => mat('aChainMid', 0x5b626c, { r: 0.6, m: 0.32, side: D }),
  mailDark: () => mat('aChainDark', 0x5f666f, { r: 0.65, m: 0.3, side: D }),
  steel: () => mat('aPlate', 0xb3bcc8, { r: 0.34, m: 0.4, side: D }),
  steelDark: () => mat('aPlateDark', 0x79838f, { r: 0.42, m: 0.4, side: D }),
  silver: () => mat('aSilver', 0xf0f3f8, { r: 0.28, m: 0.4, side: D }),
  robe: () => mat('aRobe', 0x5b6f9e, { r: 0.92, side: D }),
  robeDark: () => mat('aRobeDark', 0x42547f, { r: 0.92, side: D }),
  gem: () => mat('hGem', 0x6fb0ff, { r: 0.2, m: 0.3, e: 0x2050a0 }),
  black: () => mat('visor', 0x111216, { r: 0.9 }),
};

// ---------- 小工具 ----------
/** 幾個幾何合成一個（結果依 key 快取） */
const merged = (key, make) => geo(`armor:${key}`, () => mergeGeometries(make()));
/** 用胸甲座標（世界高度、未套比例）做好的幾何，貼到身上 */
function worn(g, m) {
  const o = part(g, m, 0, Y(0));
  o.scale.set(...BODY_SCALE);
  return o;
}
/** 繞軀幹的一片：pts 由下往上，中心角 a、寬 w（弧度） */
const sector = (pts, a, w, seg = 6) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, a - w / 2, w);
/** 一圈（或一段）鉚釘：spots = [[角度, 半徑, 高度], ...] */
const rivets = (key, spots, size) => merged(key, () => spots.map(([a, r, y]) =>
  new THREE.SphereGeometry(size, 5, 4).translate(Math.sin(a) * r, y, Math.cos(a) * r)));
const row = (n, from, to) => Array.from({ length: n }, (_, i) => from + (to - from) * (n > 1 ? i / (n - 1) : 0));
/** 沿著輪廓的邊條：pts 同 lathe，角度 a */
const rib = (pts, a, t) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
  pts.map(([r, y]) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r))), 14, t, 5, false);
/** 兩點之間的細繩 */
const cord = (a, b, t) => new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...a), new THREE.Vector3(...b)), 1, t, 5, false);
const flatRing = (r, t, y, ts = 24) => new THREE.TorusGeometry(r, t, 6, ts).rotateX(Math.PI / 2).translate(0, y, 0);
/** 鎖環面：把輪廓切成一列列往外翻的細環，odd 選單數或雙數列（兩種深淺交錯才看得出鎖環） */
function mailRows(pts, step, odd, a = Math.PI, w = TAU, seg = 20) {
  const rows = [];
  for (let i = 1; i < pts.length; i++) {
    const [r0, y0] = pts[i - 1], [r1, y1] = pts[i];
    const n = Math.max(1, Math.round((y1 - y0) / step));
    for (let k = 0; k < n; k++) {
      const at = (t) => [r0 + (r1 - r0) * t, y0 + (y1 - y0) * t];
      rows.push([at(k / n), at((k + 1) / n)]);
    }
  }
  return rows.filter((_, i) => i % 2 === (odd ? 1 : 0)).map(([lo, hi]) =>
    sector([[lo[0] - 0.004, lo[1]], [lo[0] + 0.012, lo[1] - 0.004], [hi[0] + 0.001, hi[1] + 0.002]], a, w, seg));
}
/** 鋸齒下襬 */
function dagged(rTop, yTop, rLow, yLow, teeth, depth) {
  const pos = [], uv = [], index = [];
  for (let i = 0; i <= teeth * 2; i++) {
    const a = i / (teeth * 2) * TAU, s = Math.sin(a), c = Math.cos(a);
    pos.push(s * rTop, yTop, c * rTop, s * rLow, yLow - (i % 2 ? depth : 0), c * rLow);
    uv.push(0, 0, 0, 1);
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
/** 肩甲：layers = [{ r, x, y, m, rim }]，由上往下疊，每層是壓扁的半球加邊條 */
function pauldron(s, layers, tilt = 0.4) {
  return layers.map(({ r, x, y, m, rim, rimT = 0.014, long = 1.12 }) => {
    const g = new THREE.Group();
    g.position.set(s * x, Y(y), 0);
    g.rotation.z = -s * tilt;
    const dome = part(sphere(r, 14, 7, 0, TAU, 0, Math.PI / 2), m);
    dome.scale.set(1, 0.85, long);
    g.add(dome);
    if (rim) {
      const edge = part(torus(r, rimT, 6, 22), rim, 0, 0, 0, Math.PI / 2);
      edge.scale.set(1, long, 1);
      g.add(edge);
    }
    return g;
  });
}
const both = (fn) => [-1, 1].flatMap(fn);

// =========================================================
//  胸甲
// =========================================================
const HIDE = [[0.29, 0.34], [0.303, 0.42], [0.307, 0.6], [0.291, 0.76], [0.246, 0.86], [0.18, 0.93]];
const STUDDED = [[0.295, 0.36], [0.308, 0.44], [0.313, 0.6], [0.298, 0.76], [0.252, 0.86], [0.18, 0.93]];
const MAIL = [[0.338, 0.2], [0.325, 0.28], [0.304, 0.4], [0.308, 0.6], [0.293, 0.77], [0.245, 0.87], [0.19, 0.92]];
const MAIL_COLLAR = [[0.325, 0.755], [0.285, 0.83], [0.215, 0.92]];
const CUIRASS = [[0.305, 0.42], [0.318, 0.48], [0.338, 0.62], [0.325, 0.74], [0.275, 0.84], [0.2, 0.91]];
const GOWN = [[0.4, 0.03], [0.38, 0.12], [0.35, 0.3], [0.32, 0.45], [0.305, 0.62], [0.29, 0.78], [0.24, 0.88], [0.17, 0.93]];
const MANTLE = [[0.375, 0.64], [0.36, 0.73], [0.305, 0.84], [0.2, 0.93]];

export const ARMOR_BODY_LOOKS = {
  // 粗製：舊皮拼成的背心，胸口用麻繩綁起來
  leather: {
    glove: 'leather', waist: 0.318, tabZ: 0.285,
    build: () => {
      const lace = 0.3; // 胸口繩孔到中線的角度
      const at = (a, y, r) => [Math.sin(a) * r, y, Math.cos(a) * r];
      return [
        shell('leather', HIDE, M.hide()),
        // 下襬：長短不齊的皮片
        worn(merged('hideFlaps', () => row(9, 0.42, TAU - 0.42).map((a, i) =>
          sector([[0.338, 0.2 + (i % 3) * 0.022], [0.322, 0.32], [0.302, 0.42]], a, 0.56, 3))), M.hideDark()),
        // 胸口開襟的深色襯邊、領口
        worn(merged('hideFront', () => [
          sector([[0.312, 0.47], [0.316, 0.6], [0.302, 0.75], [0.262, 0.855]], 0, 0.42, 4),
          flatRing(0.196, 0.034, 0.91),
        ]), M.hideDark()),
        worn(merged('hideLace', () => [0.52, 0.61, 0.7].flatMap((y) => [
          cord(at(-lace, y, 0.322), at(lace, y + 0.075, 0.318), 0.0095),
          cord(at(lace, y, 0.322), at(-lace, y + 0.075, 0.318), 0.0095),
        ])), M.rope()),
        // 側腹與背後的補丁
        worn(merged('hidePatch', () => [
          sector([[0.312, 0.48], [0.315, 0.62]], 1.05, 0.5, 4),
          sector([[0.313, 0.55], [0.305, 0.72]], Math.PI + 0.4, 0.6, 4),
        ]), M.patch()),
        ...pauldron(-1, [{ r: 0.15, x: 0.3, y: 0.79, m: M.hideDark(), rim: M.rope(), rimT: 0.011 }]),
        ...pauldron(1, [
          { r: 0.13, x: 0.35, y: 0.725, m: M.hideDark() },
          { r: 0.155, x: 0.3, y: 0.79, m: M.patch(), rim: M.rope(), rimT: 0.011 },
        ]),
      ];
    },
  },
  // 制式：深色硬皮、黃銅鉚釘排得整齊，胸前三條扣帶
  studded: {
    glove: 'leather', waist: 0.325, tabZ: 0.3,
    build: () => {
      const spots = [[0.5, 0.316], [0.62, 0.317], [0.74, 0.306]].flatMap(([y, r]) =>
        row(10, 0.5, TAU - 0.5).map((a) => [a, r, y]));
      const skirt = row(8, 0.4, TAU - 0.4);
      return [
        shell('studded', STUDDED, M.oak()),
        worn(merged('studSkirt', () => skirt.map((a) => sector([[0.35, 0.215], [0.336, 0.32], [0.308, 0.43]], a, 0.62, 3))), M.oak()),
        worn(merged('studEdge', () => [
          ...skirt.map((a) => sector([[0.354, 0.205], [0.352, 0.24]], a, 0.62, 3)),
          flatRing(0.2, 0.03, 0.915),
          // 門襟與扣帶
          sector([[0.317, 0.45], [0.321, 0.6], [0.306, 0.75], [0.262, 0.86]], 0, 0.16, 2),
          ...[0.54, 0.65, 0.76].map((y) => sector([[y > 0.7 ? 0.31 : 0.325, y - 0.018], [y > 0.7 ? 0.303 : 0.326, y + 0.018]], 0, 0.72, 5)),
        ]), M.oakLight()),
        worn(rivets('studs', [...spots, ...skirt.map((a) => [a, 0.348, 0.28])], 0.0185), M.brass()),
        worn(merged('studBuckles', () => [[0.54, 0.33], [0.65, 0.33], [0.76, 0.308]].map(([y, r]) =>
          new THREE.BoxGeometry(0.05, 0.05, 0.02).translate(0.03, y, r))), M.brass()),
        ...both((s) => pauldron(s, [
          { r: 0.15, x: 0.365, y: 0.71, m: M.oak(), rim: M.oakLight() },
          { r: 0.172, x: 0.315, y: 0.785, m: M.oak(), rim: M.brass(), rimT: 0.012 },
        ])),
        ...both((s) => [part(sphere(0.032, 8, 6), M.brass(), s * 0.375, Y(0.915), 0)]),
      ];
    },
  },
  // 制式：一圈圈鎖環、鋸齒下襬，肩頭加圓盾片
  chain: {
    glove: 'mail', waist: 0.322, tabZ: 0.33,
    build: () => [
      worn(merged('mail', () => mailRows(MAIL, 0.045, false)), M.mail()),
      worn(merged('mailOdd', () => mailRows(MAIL, 0.045, true)), M.mailMid()),
      worn(geo('armor:mailHem', () => dagged(0.337, 0.21, 0.35, 0.165, 14, 0.05)), M.mailMid()),
      // 披在肩上的鎖子領
      worn(merged('mailCollar', () => mailRows(MAIL_COLLAR, 0.045, false)), M.mailDark()),
      worn(merged('mailCollarOdd', () => mailRows(MAIL_COLLAR, 0.045, true)), M.mailMid()),
      worn(geo('armor:mailCollarHem', () => dagged(0.325, 0.76, 0.34, 0.725, 12, 0.045)), M.mailDark()),
      worn(merged('mailNeck', () => [flatRing(0.212, 0.028, 0.925)]), M.oakLight()),
      ...both((s) => [
        ...pauldron(s, [{ r: 0.145, x: 0.345, y: 0.755, m: M.mail(), rim: M.brass(), rimT: 0.012 }], 0.55),
        part(sphere(0.03, 8, 6), M.brass(), s * 0.415, Y(0.865), 0),
      ]),
    ],
  },
  // 名匠：有中稜的胸甲、三層裙甲與疊片肩甲，邊緣鑲銀
  plate: {
    glove: 'gauntlet', waist: 0.335, tabZ: 0.345,
    build: () => [
      worn(geo('armor:cuirass', () => {
        // 正面往前推出一道中稜
        const g = lathe('cuirassShell', CUIRASS, 32).clone();
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const y = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i));
          const push = Math.max(0, 1 - Math.abs(a) / 0.6) * Math.max(0, 1 - Math.abs(y - 0.62) / 0.3);
          p.setZ(i, p.getZ(i) + push * 0.05);
        }
        g.computeVertexNormals();
        return g;
      }), M.steel()),
      worn(merged('plateFaulds', () => [
        sector([[0.342, 0.345], [0.338, 0.39], [0.318, 0.44]], 0, TAU, 24),
        sector([[0.372, 0.225], [0.364, 0.27], [0.346, 0.32]], 0, TAU, 24),
      ]), M.steel()),
      worn(merged('plateDark', () => [
        sector([[0.358, 0.285], [0.351, 0.33], [0.33, 0.38]], 0, TAU, 24),
        // 大腿前方的兩片腿裙
        ...[-0.62, 0.62].map((a) => sector([[0.39, 0.14], [0.392, 0.2], [0.376, 0.29]], a, 0.62, 5)),
      ]), M.steelDark()),
      worn(merged('plateTrim', () => [
        flatRing(0.373, 0.009, 0.225, 32), flatRing(0.358, 0.007, 0.285, 32), flatRing(0.342, 0.007, 0.345, 32),
        flatRing(0.225, 0.024, 0.905),
        // 胸甲兩側往肩膀的銀飾
        ...[-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(
          [[0.1, 0.355, 0.5], [0.42, 0.352, 0.6], [0.6, 0.343, 0.7], [0.66, 0.3, 0.82]].map(([a, r, y]) =>
            new THREE.Vector3(Math.sin(a * s) * r, y, Math.cos(a) * r))), 14, 0.0095, 5, false)),
      ]), M.silver()),
      // 立領
      worn(geo('armor:gorget', () => sector([[0.235, 0.89], [0.225, 0.95], [0.24, 0.985]], Math.PI, 4.3, 18)), M.steelDark()),
      ...both((s) => pauldron(s, [
        { r: 0.155, x: 0.425, y: 0.665, m: M.steelDark(), rim: M.silver(), rimT: 0.01 },
        { r: 0.18, x: 0.39, y: 0.735, m: M.steel(), rim: M.silver(), rimT: 0.01 },
        { r: 0.205, x: 0.335, y: 0.8, m: M.steel(), rim: M.silver(), rimT: 0.015 },
      ])),
    ],
  },
  // 精工：深藍長袍，銀線繡邊，胸前扣著藍寶石
  robe: {
    glove: 'cloth',
    build: () => {
      const gap = 0.94;
      const seams = [1.15, 1.95, Math.PI, TAU - 1.95, TAU - 1.15];
      return [
        shell('robe', GOWN, M.robe(), gap),
        shell('capelet', MANTLE, M.robeDark(), gap),
        worn(geo('armor:robeCollar', () => sector([[0.225, 0.89], [0.245, 0.95], [0.275, 0.99]], Math.PI, 4.4, 18)), M.robeDark()),
        worn(merged('robeThread', () => {
          const hem = (pts) => sector(pts, Math.PI, TAU - gap, 22);
          return [
            hem([[0.403, 0.033], [0.396, 0.062]]), hem([[0.393, 0.085], [0.391, 0.097]]),
            hem([[0.379, 0.64], [0.376, 0.665]]), hem([[0.372, 0.688], [0.37, 0.698]]),
            ...[-gap / 2, gap / 2].flatMap((a) => [rib(GOWN, a, 0.012), rib(MANTLE, a, 0.012)]),
            // 披肩與裙身的直繡線
            ...seams.map((a) => rib(MANTLE.map(([r, y]) => [r + 0.003, y]), a, 0.006)),
            ...seams.map((a) => rib(GOWN.slice(0, 4).map(([r, y]) => [r + 0.003, y]), a, 0.005)),
          ];
        }), M.silver()),
        // 腰間的布帶
        worn(geo('armor:robeSash', () => sector([[0.34, 0.4], [0.336, 0.44], [0.328, 0.49]], Math.PI, TAU - gap, 22)), M.robeDark()),
        // 領口的鍊扣
        worn(merged('robeClasp', () => [
          new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(-0.115, 0.85, 0.265), new THREE.Vector3(0, 0.77, 0.36), new THREE.Vector3(0.115, 0.85, 0.265)), 12, 0.011, 5, false),
          new THREE.TorusGeometry(0.04, 0.011, 6, 14).translate(0, 0.79, 0.325),
        ]), M.silver()),
        part(geo('robeGem', () => new THREE.OctahedronGeometry(0.036)), M.gem(), 0, Y(0.79), 0.295),
      ];
    },
  },
};

// =========================================================
//  頭盔（座標相對頭的中心）
// =========================================================
const IRON = [[0.332, -0.02], [0.332, 0.05], [0.31, 0.15], [0.25, 0.25], [0.14, 0.34], [0.04, 0.385], [0, 0.39]];
const AVENTAIL = [[0.335, -0.24], [0.33, -0.1], [0.328, 0]];
const GREAT = [[0.33, -0.29], [0.343, -0.1], [0.345, 0.1], [0.328, 0.2], [0.255, 0.285], [0.12, 0.325], [0, 0.33]];
const onHead = (g, m) => part(g, m, 0, HEAD_Y);

export const ARMOR_HEAD_LOOKS = {
  // 粗製：六片皮縫成的帽子，兩側護耳用麻繩縫邊
  cap: () => {
    const dome = [[0.324, 0], [0.31, 0.1], [0.268, 0.19], [0.19, 0.27], [0.09, 0.315], [0, 0.325]];
    const ear = [[0.29, -0.17], [0.318, -0.08], [0.328, 0.02]];
    return [
      onHead(lathe('capDome', dome, 18), M.hide()),
      onHead(merged('capFlaps', () => [
        ...[-1.5, 1.5].map((a) => sector(ear, a, 0.72, 5)),
        sector([[0.3, -0.13], [0.322, -0.05], [0.328, 0.02]], Math.PI, 1.5, 9),
        flatRing(0.322, 0.03, 0.015),
      ]), M.hideDark()),
      onHead(merged('capPatch', () => [sector([[0.3275, 0.045], [0.314, 0.11], [0.274, 0.19]], 0.55, 0.62, 5)]), M.patch()),
      onHead(merged('capThread', () => [
        ...row(6, 0, TAU * 5 / 6).map((a) => rib(dome.map(([r, y]) => [r + 0.002, y + 0.002]), a, 0.0085)),
        ...[-1.5, 1.5].map((a) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(7, a - 0.36, a + 0.36).map((b) =>
          new THREE.Vector3(Math.sin(b) * 0.292, -0.17, Math.cos(b) * 0.292))), 10, 0.0085, 5, false)),
      ]), M.rope()),
      part(sphere(0.036, 8, 6), M.hideDark(), 0, HEAD_Y + 0.33, 0),
    ];
  },
  // 制式：四片鐵拼成的尖盔，黃銅箍條，護鼻與後頸的鎖環
  iron: () => [
    onHead(lathe('ironHelm', IRON, 20), M.mail()),
    onHead(merged('ironBands', () => [
      sector([[0.342, -0.03], [0.346, 0.01], [0.34, 0.055]], 0, TAU, 24),
      ...[0, 1, 2, 3].map((k) => rib(IRON.map(([r, y]) => [r + 0.003, y]), k * Math.PI / 2, 0.021)),
      new THREE.SphereGeometry(0.036, 8, 6).translate(0, 0.395, 0),
    ]), M.brass()),
    onHead(rivets('ironRivets', row(12, TAU / 24, TAU * 23 / 24).map((a) => [a, 0.345, 0.012]), 0.014), M.mailDark()),
    onHead(merged('ironNasal', () => [
      new THREE.BoxGeometry(0.052, 0.2, 0.03).translate(0, -0.1, 0.335),
      ...[-1.45, 1.45].map((a) => sector([[0.315, -0.2], [0.332, -0.1], [0.336, 0]], a, 0.5, 4)),
    ]), M.mail()),
    onHead(merged('ironAventail', () => mailRows(AVENTAIL, 0.045, false, Math.PI, 2.3, 10)), M.mailDark()),
    onHead(merged('ironAventailOdd', () => mailRows(AVENTAIL, 0.045, true, Math.PI, 2.3, 10)), M.mailMid()),
  ],
  // 名匠：整頂覆面的巨盔，銀色十字與透氣孔，陣營色鬃毛
  great: (u) => [
    onHead(lathe('greatHelm', GREAT, 26), M.steel()),
    onHead(merged('greatSlit', () => [
      ...[-0.36, 0.36].map((a) => sector([[0.35, 0.025], [0.351, 0.07]], a, 0.52, 5)),
      // 下半臉的透氣孔
      ...[-1, 1].flatMap((s) => [0.24, 0.37, 0.5].flatMap((a) => [-0.1, -0.17].map((y) =>
        new THREE.SphereGeometry(0.0135, 6, 5).translate(Math.sin(a * s) * 0.343, y, Math.cos(a) * 0.343)))),
    ]), M.black()),
    onHead(merged('greatTrim', () => [
      rib([[0.336, -0.28], [0.35, -0.1], [0.353, 0.1], [0.335, 0.2]], 0, 0.019),
      sector([[0.355, 0.085], [0.356, 0.118]], 0, 2.1, 14),
      flatRing(0.332, 0.02, -0.285, 28), flatRing(0.334, 0.012, 0.19, 28),
      ...[-1, 1].map((s) => new THREE.SphereGeometry(0.034, 8, 6).translate(s * 0.345, 0.1, 0)),
    ]), M.silver()),
    onHead(geo('armor:greatNeck', () => sector([[0.365, -0.33], [0.338, -0.25]], Math.PI, 3.4, 16)), M.steelDark()),
    // 傭兵另有黑羽毛，不加鬃毛
    ...(!u.mercenaryFeather ? [
      part(geo('armor:greatCrest', () => {
        const s = new THREE.Shape();
        s.moveTo(0.2, 0.25);
        s.quadraticCurveTo(0.2, 0.46, -0.02, 0.47);
        s.quadraticCurveTo(-0.3, 0.46, -0.41, 0.12);
        s.quadraticCurveTo(-0.42, 0.02, -0.38, -0.04);
        s.quadraticCurveTo(-0.33, 0.12, -0.29, 0.2);
        s.quadraticCurveTo(-0.1, 0.33, 0.2, 0.25);
        return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.014, bevelSegments: 1, curveSegments: 8 })
          .translate(0, 0, -0.025).rotateY(-Math.PI / 2);
      }), mat(`plume${u.accent}`, u.accent, { r: 0.9 }), 0, HEAD_Y),
      onHead(merged('greatCrestBase', () => [rib([[0.255, 0.28], [0.12, 0.328], [0.001, 0.334]], 0, 0.026),
        rib([[0.255, 0.28], [0.12, 0.328], [0.001, 0.334]], Math.PI, 0.026)]), M.silver()),
    ] : []),
  ],
  // 精工：額前翹起的銀冠，正面一顆符文寶石，兩側各一顆小的
  circlet: () => {
    const wave = (a) => 0.09 + 0.085 * Math.max(0, 1 - Math.abs(a) / 0.6) ** 1.5; // 正面往上翹
    const line = (off, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(41, -Math.PI, Math.PI - TAU / 41).map((a) =>
      new THREE.Vector3(Math.sin(a) * r, off(a), Math.cos(a) * r)), true), 64, 0.0145, 6, true);
    const gem = geo('gem', () => new THREE.OctahedronGeometry(0.055));
    const small = geo('gemSmall', () => new THREE.OctahedronGeometry(0.03));
    return [
      onHead(merged('circletBand', () => [
        line(wave, 0.312), line(() => 0.068, 0.315),
        ...[-0.85, -0.42, 0.42, 0.85].map((a) => new THREE.SphereGeometry(0.021, 8, 6).translate(Math.sin(a) * 0.317, 0.08, Math.cos(a) * 0.317)),
        new THREE.TorusGeometry(0.058, 0.012, 6, 16).translate(0, 0.112, 0.318),
      ]), mat('hSilver', 0xe2e6ee, { r: 0.25, m: 0.45 })),
      part(gem, M.gem(), 0, HEAD_Y + 0.112, 0.318),
      ...both((s) => [part(small, M.gem(), s * 0.2, HEAD_Y + 0.085, 0.262)]),
    ];
  },
};
