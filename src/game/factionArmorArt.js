import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HEAD_Y, Y, geo, lathe, mat, part, shell } from './chibiParts.js';
import { AVENTAIL, CAVALRY, CUIRASS, GREAT, M, STUDDED, block, both, flatRing, mailRows, merged, onHead, pauldron, rib, ridgedChest, rivets, row, scaleRow, sector, worn } from './armorArt.js';
import { OILCLOTH } from './clothes.js';
import { REGULAR, TRIBE, WITCH, fourStar, furMat, furTuft, leafAt, makeHeadband, makeTricorn, makeWitchHat, raiderRag, sheet, whiteFurRing } from './factionGear.js';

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

// ---------- 黑商：霧灰油布、暗鋼、琥珀色 ----------
const K = {
  oil: () => mat('merchOil', OILCLOTH.cape, { r: 0.6, side: D }),
  wet: () => mat('merchWet', OILCLOTH.wet, { r: 0.5, side: D }),
  amber: () => mat('mAmber', 0xb87a2c, { r: 0.45, m: 0.3, side: D }),
  lens: () => mat('mLens', 0xffb648, { r: 0.2, e: 0x8a4a0c }),
  steel: () => mat('mSteel', 0x8d979b, { r: 0.42, m: 0.38, side: D }),
  steelDark: () => mat('mSteelDark', 0x454d50, { r: 0.48, m: 0.36, side: D }),
};

// ---------- 拾荒者：苔綠舊布、各色補丁、麻繩、撿來的生鏽鐵片 ----------
const S = {
  moss: () => mat('sMoss', 0x66704a, { r: 0.95, side: D }),
  mossDark: () => mat('sMossDark', 0x474e35, { r: 0.95, side: D }),
  tan: () => mat('sTan', 0xa58d61, { r: 0.95, side: D }),
  faded: () => mat('sFaded', 0x6d7f86, { r: 0.95, side: D }),
  brick: () => mat('sBrick', 0x8d5a44, { r: 0.95, side: D }),
  rope: () => mat('sRope', 0xc7ad78, { r: 0.95 }),
  rust: () => mat('sRust', 0x8a5638, { r: 0.8, m: 0.15, side: D }),
  tin: () => mat('sTin', 0x8b908d, { r: 0.6, m: 0.3, side: D }),
  iron: () => mat('sIron', 0x565b5c, { r: 0.65, m: 0.3, side: D }),
};
/** 身體在高度 y 的半徑，補丁與鐵片貼著它排 */
const bodyR = (y) => (y < 0.6 ? 0.306 + (y - 0.42) * 0.04 : 0.313 - Math.max(0, y - 0.6) ** 1.5 * 0.55);
const skirtR = (y) => 0.372 - (y - 0.17) * 0.24;
/** 繞著身體的麻繩，sag 是正面下垂多少 */
const ropeRing = (r, y, t = 0.014, sag = 0) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(18, 0, TAU * 17 / 18).map((a) =>
  new THREE.Vector3(Math.sin(a) * r, y - sag * Math.max(0, Math.cos(a)), Math.cos(a) * r)), true), 44, t, 5, true);
/** 掛在身上的鐵片：寬 w、高 h，貼在角度 a、高度 y，歪 rot */
const scrap = (a, y, w, h, rot, r) => new THREE.BoxGeometry(w, h, 0.018).rotateZ(rot).rotateX(y > 0.68 ? -0.3 : y < 0.42 ? -0.22 : 0).translate(0, y, r).rotateY(a);

// ---------- 格森斯獵團：咖啡皮革、深綠布、墨綠鋼、白骨與白鹿皮 ----------
const T = {
  hide: () => mat('tHide', 0x7a5334, { r: 0.85, side: D }),
  dark: () => mat('tHideDark', 0x49301f, { r: 0.88, side: D }),
  tan: () => mat('tTan', 0xa9845a, { r: 0.95, side: D }),
  green: () => mat('tGreen', 0x4a7449, { r: 0.92, side: D }),
  steel: () => mat('tSteel', 0x7c9f80, { r: 0.4, m: 0.36, side: D }),
  steelDark: () => mat('tSteelDark', 0x4f7259, { r: 0.45, m: 0.36, side: D }),
  bone: () => mat('tBone', 0xf0dfb6, { r: 0.7, side: D }),
  white: () => mat('tWhite', TRIBE.white, { r: 0.92, side: D }),
};
/** 沿著點彎曲、越來越細的圓條；taper 是末端細掉的比例（0 不變細） */
function spike(points, r, seg = 10, taper = 0.85) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), { normals, binormals } = curve.computeFrenetFrames(seg);
  return sheet(seg, 7, (i, j) => {
    const t = i / seg, b = j / 7 * TAU, k = i === seg && taper ? 0 : r * (1 - taper * t ** 1.3), p = curve.getPoint(t);
    return p.addScaledVector(normals[i], Math.cos(b) * k).addScaledVector(binormals[i], Math.sin(b) * k).toArray();
  });
}
/** 一支鹿角：主幹與分叉，s 是左右 */
const antler = (s, r, beam, tines) => [[beam, r], ...tines.map((t) => [t, r * 0.68])].map(([pts, k]) => spike(pts.map(([x, y, z]) => [s * x, y, z]), k, 12, 0.8));
/** 橫放的骨管，貼在角度 a、高度 y */
const pipe = (a, y, r, w) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([-0.5, 0, 0.5].map((u) => new THREE.Vector3(Math.sin(a + u * w) * r, y, Math.cos(a + u * w) * r))), 6, 0.0215, 6, false);
const tribeSkirt = (low) => [sector([[0.378, low], [0.346, 0.3], [0.31, 0.45]], 0, TAU, 28)];
/** 葉形肩甲：一層層往外垂的鋼葉，layers 由下往上 [x, 高度, 長度, 材質]，骨白葉脈 */
const leafPauldron = (s, layers) => layers.flatMap(([x, y, len, m], k) => {
  const g = new THREE.Group();
  g.position.set(s * x, Y(y), 0);
  g.add(part(geo(`armor:tribeLeafPlate${len}`, () => mergeGeometries([-0.62, 0.62, 0].map((a, i) => leafAt(a, 0.02 + (i === 2 ? 0.012 : 0), i === 2 ? 0.008 : 0, len, 0.25, 0.95)))), m),
    part(geo(`armor:tribeLeafVein${len}`, () => mergeGeometries([-0.62, 0.62, 0].map((a, i) => {
      const at = (t) => { const lean = 0.95 * (1 - 0.35 * t), up = 0.016 * Math.sin(Math.PI * t) + 0.003; return [0, (i === 2 ? 0.008 : 0) - len * t * Math.cos(lean) + up * Math.sin(lean), 0.02 + (i === 2 ? 0.012 : 0) + len * t * Math.sin(lean) + up * Math.cos(lean)]; };
      return spike([0.04, 0.35, 0.7, 1].map(at), 0.009, 8, 0.5).rotateY(a);
    }))), T.white()));
  g.rotation.y = s * Math.PI / 2;
  return [g];
});
/** 頭盔後頸的白毛 */
const tribeNeck = () => whiteFurRing('neck', [[0.325, -0.12, 0.2, 0.3], [0.33, -0.04, 0.19, 0.3], [0.305, 0.02, 0.16, 0.35]], 12, Math.PI - 1.2, Math.PI + 1.2).map((o) => { o.position.y = HEAD_Y; return o; });

// ---------- 曼斯頓正規軍：紅鐵雙色棉布、灰鋼、鞣皮帶 ----------
const A = {
  red: () => mat('regularRed', REGULAR.red, { r: 0.9, side: D }),
  redDark: () => mat('armyRedDark', 0x6b322a, { r: 0.92, side: D }),
  iron: () => mat('armyIronCloth', 0x67676a, { r: 0.9, side: D }),
  ironDark: () => mat('armyIronClothDark', 0x4d4e52, { r: 0.92, side: D }),
  steel: () => mat('armySteel', 0x9ba3ac, { r: 0.42, m: 0.38, side: D }),
  steelDark: () => mat('armySteelDark', 0x666e78, { r: 0.46, m: 0.38, side: D }),
  belt: () => mat('armyBelt', 0xc9ae7c, { r: 0.9, side: D }),
};
const ARMY_SKIRT = [[0.374, 0.135], [0.358, 0.25], [0.33, 0.38], [0.308, 0.47]];
/** 貼著中稜胸甲（CUIRASS）的斜皮帶：從 [角度, 高度] 到 [角度, 高度]，寬 w */
const chestBelt = ([a0, y0], [a1, y1], w) => sheet(18, 2, (i, j) => {
  const t = i / 18, a = a0 + (a1 - a0) * t, y = y0 + (y1 - y0) * t + (j / 2 - 0.5) * w;
  const k = Math.min(CUIRASS.length - 1, Math.max(1, CUIRASS.findIndex(([, h]) => h >= y))), [[r0, h0], [r1, h1]] = [CUIRASS[k - 1], CUIRASS[k]];
  const r = r0 + (r1 - r0) * (y - h0) / (h1 - h0) + 0.012, front = Math.atan2(Math.sin(a), Math.cos(a));
  return [Math.sin(a) * r, y, Math.cos(a) * r + 0.05 * Math.max(0, 1 - Math.abs(front) / 0.6) * Math.max(0, 1 - Math.abs(y - 0.62) / 0.3)];
});

export const FACTION_BODY_LOOKS = {
  // ---------- 曼斯頓正規軍（4、5 級是板甲與胸甲騎兵甲） ----------
  // 3 級：紅鐵雙色的絎縫棉甲外罩灰鋼胸甲，胸前交叉的鞣皮帶與方扣，單層肩甲
  armyInfantry: {
    glove: 'leather', waist: 0.335, tabZ: 0.31,
    build: () => [
      ...[1, -1].flatMap((s) => [
        worn(merged(`armySkirt${s}`, () => [sector(ARMY_SKIRT, s * Math.PI / 2, Math.PI, 14)]), s > 0 ? A.red() : A.iron()),
        // 絎縫線與下襬包邊
        worn(merged(`armyQuilt${s}`, () => [
          ...row(6, 0.36, 2.8).map((a) => rib(ARMY_SKIRT.map(([r, y]) => [r + 0.002, y]), a * s, 0.009)),
          sector([[0.379, 0.128], [0.375, 0.165]], s * Math.PI / 2, Math.PI, 14),
        ]), s > 0 ? A.redDark() : A.ironDark()),
      ]),
      worn(geo('armor:cuirass', () => ridgedChest(CUIRASS, 0.62, 0.05)), A.steel()),
      worn(merged('armyDark', () => [
        sector([[0.352, 0.375], [0.342, 0.41], [0.32, 0.45]], 0, TAU, 24), flatRing(0.223, 0.024, 0.905),
      ]), A.steelDark()),
      worn(merged('armyRivets', () => row(12, TAU / 24, TAU * 23 / 24).map((a) => new THREE.SphereGeometry(0.013, 5, 4).translate(Math.sin(a) * 0.35, 0.392, Math.cos(a) * 0.35))), A.steel()),
      worn(merged('armyBelts', () => [-1, 1].flatMap((s) => [chestBelt([s * 0.72, 0.8], [-s * 0.8, 0.47], 0.056), chestBelt([Math.PI + s * 0.72, 0.8], [Math.PI - s * 0.8, 0.47], 0.056)])), A.belt()),
      worn(merged('armyBuckle', () => [new THREE.BoxGeometry(0.082, 0.082, 0.02).rotateZ(Math.PI / 4).translate(0, 0.642, 0.405)]), M.silver()),
      ...both((s) => pauldron(s, [{ r: 0.17, x: 0.4, y: 0.74, m: A.steel(), rim: A.steelDark(), rimT: 0.014 }], 0.5)),
    ],
  },
  // ---------- 格森斯獵團 ----------
  // 2 級：咖啡皮甲，胸前白皮繩交叉，綠布下襬
  tribeHide: {
    glove: 'leather', waist: 0.325, tabZ: 0.325,
    build: () => [
      shell('tribeHide', STUDDED, T.hide()),
      worn(merged('tribeHideSkirt', () => tribeSkirt(0.17)), T.green()),
      worn(merged('tribeHideFlaps', () => row(6, 0.75, TAU - 0.75).map((a) => leafAt(a, 0.318, 0.45, 0.2, 0.3, 0.16))), T.hide()),
      worn(merged('tribeHideDark', () => [
        sector([[0.319, 0.46], [0.323, 0.6], [0.308, 0.75], [0.264, 0.86]], 0, 0.5, 6),
        ...[1.05, Math.PI, TAU - 1.05].map((a) => rib(STUDDED.map(([r, y]) => [r + 0.003, y]), a, 0.01)),
      ]), T.dark()),
      worn(merged('tribeHideLace', () => [0.5, 0.585, 0.67, 0.755].flatMap((y) => [-1, 1].map((s) => {
        const r = y > 0.7 ? 0.312 : 0.332, r1 = y > 0.6 ? 0.304 : 0.332;
        return spike([[-s * 0.1, y, r - 0.01], [0, y + 0.035, r + 0.004], [s * 0.1, y + 0.07, r1]], 0.0095, 6, 0);
      }))), T.white()),
    ],
  },
  // 3 級：皮甲外掛滿橫排的白骨管，皮肩甲滾骨邊
  tribeBone: {
    glove: 'leather', waist: 0.34, tabZ: 0.345,
    build: () => [
      shell('tribeHide', STUDDED, T.hide()),
      worn(merged('tribeBoneSkirt', () => tribeSkirt(0.17)), T.green()),
      worn(merged('tribeBonePipes', () => [0.49, 0.545, 0.6, 0.655, 0.71, 0.765].flatMap((y) => {
        const r = bodyR(y) + 0.024;
        return [...[-0.27, 0.27, -0.82, 0.82].map((a) => pipe(a, y, r, 0.47)), ...[Math.PI - 0.62, Math.PI, Math.PI + 0.62].map((a) => pipe(a, y, r, 0.55))];
      })), T.bone()),
      worn(merged('tribeBoneStraps', () => [0, -0.55, 0.55, -1.1, 1.1, Math.PI - 0.31, Math.PI + 0.31, Math.PI - 0.93, Math.PI + 0.93].map((a) =>
        sector([[0.342, 0.465], [0.346, 0.6], [0.336, 0.7], [0.318, 0.79]], a, 0.085, 2))), T.dark()),
      worn(merged('tribeBoneFlaps', () => row(8, 0.5, TAU - 0.5).map((a) => leafAt(a, 0.32, 0.45, 0.2, 0.25, 0.16))), T.hide()),
      worn(merged('tribeBoneTips', () => row(8, 0.5, TAU - 0.5).map((a) => new THREE.SphereGeometry(0.02, 7, 5).translate(Math.sin(a) * 0.352, 0.255, Math.cos(a) * 0.352))), T.bone()),
      ...both((s) => pauldron(s, [{ r: 0.17, x: 0.42, y: 0.715, m: T.hide(), rim: T.bone(), rimT: 0.013 }], 0.42)),
    ],
  },
  // 4 級：墨綠鋼胸甲，裙甲與肩甲都打成葉片，骨白滾邊
  tribeWarden: {
    glove: 'leather', waist: 0.345, tabZ: 0.38,
    build: () => [
      worn(geo('armor:cuirass', () => ridgedChest(CUIRASS, 0.62, 0.05)), T.steel()),
      worn(merged('tribeWardenSkirt', () => tribeSkirt(0.15)), T.hide()),
      worn(merged('tribeWardenLeaves', () => row(9, 0.42, TAU - 0.42).map((a) => leafAt(a, 0.335, 0.45, 0.25, 0.25, 0.2))), T.steel()),
      worn(merged('tribeWardenLeavesDark', () => row(8, 0.72, TAU - 0.72).map((a) => leafAt(a, 0.342, 0.375, 0.21, 0.22, 0.2))), T.steelDark()),
      worn(merged('tribeWardenTrim', () => [flatRing(0.312, 0.014, 0.43, 28), flatRing(0.222, 0.024, 0.905),
        // 胸口的葉脈：中稜往兩側分枝
        spike([[0, 0.47, 0.375], [0, 0.62, 0.392], [0, 0.78, 0.335]], 0.012, 8, 0.3),
        ...both((s) => [[0.52, 0.09], [0.6, 0.12], [0.68, 0.11]].map(([y, w]) => spike([[0, y, 0.386 - Math.abs(y - 0.6) * 0.12], [s * w * 0.6, y + 0.05, 0.362], [s * w * 1.25, y + 0.085, 0.318 - Math.max(0, y - 0.6) * 0.25]], 0.009, 6, 0.4))),
      ]), T.white()),
      ...both((s) => leafPauldron(s, [[0.42, 0.79, 0.27, T.steelDark()], [0.36, 0.865, 0.27, T.steel()]])),
    ],
  },
  // 5 級：厚重的墨綠鋼甲，背後披整張白鹿皮，胸口鑲鹿角
  tribeStag: {
    glove: 'blackSteel', waist: 0.365, tabZ: 0.4,
    build: () => [
      worn(geo('armor:cavalryChest', () => ridgedChest(CAVALRY, 0.58, 0.085)), T.steelDark()),
      worn(merged('tribeStagSkirt', () => tribeSkirt(0.14)), T.hide()),
      worn(merged('tribeStagPlates', () => [
        ...row(9, 0.42, TAU - 0.42).map((a) => leafAt(a, 0.35, 0.46, 0.29, 0.27, 0.22)),
        ...[-0.62, 0.62].map((a) => sector([[0.384, 0.58], [0.372, 0.68], [0.352, 0.76], [0.3, 0.85]], a, 0.72, 8)),
      ]), T.steel()),
      worn(merged('tribeStagTrim', () => [flatRing(0.33, 0.016, 0.44, 30), flatRing(0.232, 0.026, 0.9),
        ...both((s) => [
          spike([[s * 0.012, 0.53, 0.425], [s * 0.075, 0.6, 0.41], [s * 0.125, 0.69, 0.372], [s * 0.1, 0.79, 0.325]], 0.017, 10, 0.75),
          spike([[s * 0.07, 0.595, 0.412], [s * 0.05, 0.66, 0.415], [s * 0.045, 0.71, 0.39]], 0.012, 6, 0.8),
          spike([[s * 0.118, 0.675, 0.38], [s * 0.17, 0.7, 0.345], [s * 0.2, 0.75, 0.3]], 0.012, 6, 0.8),
        ]).flat(),
      ]), T.bone()),
      // 白鹿皮：從兩肩垂到小腿，下緣收成兩條腿與短尾
      worn(geo('armor:tribePelt', () => sheet(10, 26, (i, j) => {
        const t = i / 10, u = j / 13 - 1, half = 1.75 - 0.55 * t, a = Math.PI + u * half;
        const legs = 0.17 * Math.exp(-(((Math.abs(u) - 0.72) / 0.2) ** 2)) + 0.1 * Math.exp(-((u / 0.13) ** 2));
        const y = 0.93 - (0.56 + legs) * t, r = 0.255 + 0.205 * Math.min(1, t * 1.8) + 0.03 * t + 0.014 * t * Math.cos(u * 14);
        return [Math.sin(a) * r, y, Math.cos(a) * r];
      })), T.white()),
      worn(merged('tribePeltSpine', () => [spike([[0, 0.9, -0.31], [0, 0.72, -0.462], [0, 0.45, -0.487], [0, 0.3, -0.5]], 0.034, 12, 0.7).scale(1, 1, 1),
        ...both((s) => [[0.7, 0.13], [0.56, 0.2], [0.44, 0.13]].map(([y, x]) => new THREE.SphereGeometry(0.026, 8, 5).translate(s * x, y, -Math.sqrt(0.482 ** 2 - x * x) - 0.004)))]), T.tan()),
      ...both((s) => leafPauldron(s, [[0.47, 0.745, 0.27, T.steelDark()], [0.42, 0.82, 0.28, T.steel()], [0.35, 0.89, 0.25, T.steelDark()]])),
    ],
  },
  // 拾荒者 2 級：各色舊布拼成的鋪棉外衣，每塊大小不一，縫線外露，腰間綁麻繩
  scavQuilt: {
    glove: 'leather', waist: 0.33, tabZ: 0.325,
    build: () => {
      const COLORS = ['moss', 'tan', 'moss', 'faded', 'moss', 'brick', 'tan'];
      const pads = [], stitches = [];
      [[0.45, 0.575, 7], [0.58, 0.72, 6], [0.725, 0.845, 6], [0.18, 0.3, 8], [0.305, 0.415, 7]].forEach(([y0, y1, n], k) => {
        const r = k < 3 ? bodyR : skirtR;
        for (let i = 0; i < n; i++) {
          const a0 = (i + (i % 2) * 0.22 + k * 0.37) * TAU / n, a1 = (i + 1 + ((i + 1) % n % 2) * 0.22 + k * 0.37) * TAU / n, w = a1 - a0 - 0.04;
          pads.push([COLORS[(i * 3 + k * 2) % 7], sheet(4, 6, (p, q) => {
            const t = p / 4, u = q / 6, y = y0 + (y1 - y0) * t, b = a0 + 0.02 + u * w;
            const q1 = r(y) + 0.003 + 0.022 * (Math.sin(t * Math.PI) * Math.sin(u * Math.PI)) ** 0.5;
            return [Math.sin(b) * q1, y, Math.cos(b) * q1];
          })]);
          // 跨過接縫的粗針腳
          for (const t of [0.25, 0.5, 0.75]) { const y = y0 + (y1 - y0) * t; stitches.push(block(0.045, 0.011, 0.012, a0, r(y) + 0.014, y)); }
        }
      });
      return [
        shell('scavQuiltBase', STUDDED, S.mossDark()),
        shell('scavQuiltSkirt', [[0.372, 0.17], [0.34, 0.3], [0.308, 0.44]], S.mossDark()),
        ...['moss', 'tan', 'faded', 'brick'].map((c) => worn(merged(`scavQuilt_${c}`, () => pads.filter((p) => p[0] === c).map((p) => p[1])), S[c]())),
        worn(merged('scavQuiltRope', () => [...stitches, ropeRing(0.332, 0.445, 0.016), ropeRing(0.336, 0.47, 0.014),
          ...[-0.05, 0.06].map((x) => new THREE.CylinderGeometry(0.012, 0.016, 0.15, 6).rotateZ(x * 3).translate(x, 0.375, 0.372))]), S.rope()),
        worn(merged('scavQuiltCollar', () => [flatRing(0.205, 0.038, 0.915)]), S.tan()),
      ];
    },
  },
  // 拾荒者 3 級：棉衣外用麻繩掛滿撿來的鐵片，胸口是一片鍋蓋，左右肩甲不成對
  scavScrap: {
    glove: 'leather', waist: 0.345, tabZ: 0.37,
    build: () => [
      shell('scavScrapBase', STUDDED, S.moss()),
      shell('scavScrapSkirt', [[0.372, 0.17], [0.34, 0.3], [0.308, 0.44]], S.mossDark()),
      worn(merged('scavScrapRust', () => [
        ...[[0.62, 0.53, 0.16, 0.14, 0.12], [1.75, 0.65, 0.17, 0.2, -0.08], [2.75, 0.5, 0.18, 0.15, 0.1], [3.7, 0.7, 0.17, 0.17, -0.12], [5.0, 0.54, 0.16, 0.18, 0.09], [5.72, 0.75, 0.13, 0.13, -0.15]]
          .map(([a, y, w, h, z]) => scrap(a, y, w, h, z, bodyR(y) + 0.02)),
        ...[0.55, 2.1, 3.4, 4.75, 5.95].map((a, i) => scrap(a, 0.285, 0.15, 0.17, (i % 2 ? 1 : -1) * 0.09, 0.365)),
      ]), S.rust()),
      worn(merged('scavScrapTin', () => [
        ...[[0.68, 0.74, 0.14, 0.15, -0.1], [1.2, 0.52, 0.15, 0.17, -0.1], [2.3, 0.72, 0.17, 0.16, 0.1], [3.25, 0.52, 0.17, 0.18, -0.06], [4.35, 0.65, 0.18, 0.2, 0.08], [5.62, 0.55, 0.14, 0.15, 0.14]]
          .map(([a, y, w, h, z]) => scrap(a, y, w, h, z, bodyR(y) + 0.026)),
        ...[0, 1.3, 2.75, 4.05, 5.4].map((a, i) => scrap(a, 0.275, 0.14, 0.18, (i % 2 ? -1 : 1) * 0.08, 0.372)),
      ]), S.tin()),
      // 胸口的鍋蓋：圓盤、邊框與提鈕
      worn(merged('scavScrapLid', () => [
        new THREE.CylinderGeometry(0.095, 0.135, 0.03, 22).rotateX(Math.PI / 2).translate(0, 0.645, 0.348),
        new THREE.TorusGeometry(0.135, 0.013, 6, 24).translate(0, 0.645, 0.342),
        new THREE.CylinderGeometry(0.03, 0.02, 0.035, 10).rotateX(Math.PI / 2).translate(0, 0.645, 0.378),
      ]), S.iron()),
      worn(merged('scavScrapRope', () => [ropeRing(0.35, 0.435, 0.016), ropeRing(0.386, 0.37, 0.011, 0.012),
        // 斜過胸口、吊著鍋蓋的繩子
        ...[-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.1, 0.735, 0.35], [0.165, 0.81, 0.3], [0.21, 0.88, 0.17]].map(([x, y, z]) => new THREE.Vector3(s * x, y, z))), 10, 0.014, 5, false))]), S.rope()),
      worn(merged('scavScrapCollar', () => [flatRing(0.205, 0.038, 0.915)]), S.brick()),
      ...pauldron(1, [{ r: 0.165, x: 0.44, y: 0.7, m: S.rust(), rim: S.iron(), rimT: 0.011 }, { r: 0.19, x: 0.39, y: 0.785, m: S.tin(), rim: S.iron(), rimT: 0.012 }], 0.42),
      ...pauldron(-1, [{ r: 0.175, x: 0.41, y: 0.76, m: S.rust(), rim: S.rope(), rimT: 0.013 }], 0.42),
    ],
  },
  // 劫掠民 1 級：翻毛皮背心，前襟與下襬露出毛，胸前兩條皮帶扣著鐵環
  raiderFurVest: {
    glove: 'leather', waist: 0.322, tabZ: 0.3,
    build: () => {
      const spots = [
        // 前襟兩側、下襬一圈、胸下一圈
        ...[-1, 1].flatMap((s) => row(6, 0.47, 0.82).map((y) => [s * 0.3, y > 0.75 ? 0.29 : 0.315, y, 0.11])),
        ...row(24, 0.32, TAU - 0.32).map((a) => [a, 0.318, 0.36, 0.15]), ...row(20, 0.42, TAU - 0.42).map((a) => [a, 0.325, 0.27, 0.13]),
      ];
      return [
        shell('leather', [[0.29, 0.34], [0.303, 0.42], [0.307, 0.6], [0.291, 0.76], [0.246, 0.86], [0.18, 0.93]], M.hide()),
        worn(merged('furVestInner', () => [
          sector([[0.31, 0.42], [0.313, 0.6], [0.298, 0.76], [0.255, 0.86]], 0, 0.5, 5),
          ...[1.0, Math.PI, TAU - 1.0].map((a) => rib([[0.306, 0.42], [0.31, 0.6], [0.294, 0.76], [0.249, 0.86]], a, 0.011)),
        ]), M.hideDark()),
        ...[0, 1].map((odd) => worn(merged(`furVest${odd}`, () => spots.filter((_, i) => i % 2 === odd)
          .map(([a, r, y, len], i) => furTuft(i * 2 + odd, a, r, y, len, 0.22, 0.062))), furMat(odd))),
        worn(merged('furVestStraps', () => [0.53, 0.66].map((y) => sector([[0.334, y - 0.024], [0.334, y + 0.024]], 0, 1.5, 12))), M.oak()),
        worn(merged('furVestRings', () => [0.53, 0.66].flatMap((y) => [new THREE.TorusGeometry(0.036, 0.011, 6, 14).translate(0, y, 0.342),
          ...[-0.5, 0.5].map((a) => new THREE.SphereGeometry(0.018, 7, 5).translate(Math.sin(a) * 0.337, y, Math.cos(a) * 0.337))])), M.iron()),
      ];
    },
  },
  // 黑商 2 級：絎縫的油布夾甲，一格格鼓起的襯墊，右襟一排琥珀扣
  merchantPadded: {
    glove: 'leather', waist: 0.33, tabZ: 0.325,
    build: () => {
      // 一塊襯墊：四邊收進底布，中間鼓起
      const pad = (a, y0, y1, r, w) => sheet(4, 4, (i, j) => {
        const t = i / 4, u = j / 4, bulge = 0.03 * Math.sin(t * Math.PI) ** 0.6 * Math.sin(u * Math.PI) ** 0.6, b = a + (u - 0.5) * w, k = r(y0 + (y1 - y0) * t) + bulge;
        return [Math.sin(b) * k, y0 + (y1 - y0) * t, Math.cos(b) * k];
      });
      const body = (y) => (y < 0.6 ? 0.306 + (y - 0.42) * 0.04 : 0.313 - Math.max(0, y - 0.6) ** 1.5 * 0.55), skirt = (y) => 0.372 - (y - 0.17) * 0.24;
      return [
        shell('merchPadBase', STUDDED, K.wet()),
        shell('merchPadSkirt', [[0.372, 0.17], [0.34, 0.3], [0.308, 0.44]], K.wet()),
        worn(merged('merchPads', () => [[0.45, 0.545], [0.55, 0.645], [0.65, 0.745], [0.75, 0.84]].flatMap(([y0, y1], n) =>
          row(12, 0, TAU * 11 / 12).map((a) => pad(a + (n % 2) * TAU / 24, y0, y1, body, TAU / 12 * 0.95)))
          .concat(row(12, 0, TAU * 11 / 12).flatMap((a) => [pad(a, 0.19, 0.3, skirt, TAU / 12 * 0.93), pad(a + TAU / 24, 0.305, 0.41, skirt, TAU / 12 * 0.93)]))), K.oil()),
        worn(merged('merchPadTrim', () => [flatRing(0.205, 0.034, 0.915), sector([[0.342, 0.45], [0.346, 0.6], [0.33, 0.75], [0.285, 0.855]], 0.2, 0.2, 3)]), M.hideDark()),
        worn(rivets('merchPadButtons', [[0.5, 0.355], [0.59, 0.357], [0.68, 0.35], [0.77, 0.332]].map(([y, r]) => [0.2, r, y]), 0.022), K.amber()),
      ];
    },
  },
  // 黑商 5 級：油布大衣底下藏著整副暗鋼甲，銅邊、疊片肩甲，胸口一盞琥珀燈扣
  merchantKing: {
    glove: 'blackSteel', waist: 0.35, tabZ: 0.385,
    build: () => {
      const lames = [[0.392, 0.17, 0.352, 0.28], [0.374, 0.255, 0.336, 0.36], [0.356, 0.335, 0.32, 0.44]];
      return [
        worn(geo('armor:cuirass', () => ridgedChest(CUIRASS, 0.62, 0.05)), K.steelDark()),
        worn(merged('kingLames', () => lames.map(([r0, y0, r1, y1]) => sector([[r0 - 0.026, y0 + 0.004], [r0, y0], [r1, y1]], 0, TAU, 28))), K.steel()),
        // 從兩側與背後垂到小腿的油布大衣
        worn(merged('kingCoat', () => [sector([[0.435, 0.12], [0.412, 0.24], [0.375, 0.38], [0.35, 0.47]], Math.PI, TAU - 1.7, 26)]), K.oil()),
        worn(merged('kingCoatHem', () => [sector([[0.441, 0.105], [0.43, 0.165]], Math.PI, TAU - 1.7, 26), sector([[0.27, 0.87], [0.262, 0.94], [0.285, 0.985]], Math.PI, 4.4, 20)]), K.wet()),
        worn(merged('kingTrim', () => [
          ...lames.map(([r, y]) => flatRing(r, 0.009, y + 0.002, 32)), flatRing(0.225, 0.024, 0.905),
          ...[-0.85, 0.85].map((a) => rib([[0.44, 0.12], [0.417, 0.24], [0.38, 0.38], [0.355, 0.47]], a, 0.012)),
          // 胸甲兩側往領口收的銅飾
          ...[-1, 1].map((s) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.55, 0.345, 0.46], [0.5, 0.36, 0.6], [0.36, 0.36, 0.72], [0.3, 0.31, 0.83]].map(([a, r, y]) =>
            new THREE.Vector3(Math.sin(a * s) * r, y, Math.cos(a) * r + 0.012))), 14, 0.011, 5, false)),
          new THREE.TorusGeometry(0.062, 0.015, 7, 20).translate(0, 0.66, 0.392),
        ]), K.amber()),
        worn(merged('kingLamp', () => [new THREE.SphereGeometry(0.052, 14, 8).scale(1, 1, 0.45).translate(0, 0.66, 0.392)]), K.lens()),
        ...both((s) => pauldron(s, [
          { r: 0.155, x: 0.47, y: 0.675, m: K.steelDark(), rim: K.amber(), rimT: 0.01 },
          { r: 0.185, x: 0.435, y: 0.75, m: K.steel(), rim: K.amber(), rimT: 0.01 },
          { r: 0.21, x: 0.385, y: 0.82, m: K.steelDark(), rim: K.amber(), rimT: 0.014 },
        ], 0.4)),
      ];
    },
  },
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

// ---------- 黑商頭盔：後頸一律垂著霧灰油布，配琥珀色 ----------
/** 後頸的油布垂簾，top 是上緣高度 */
const neckCloth = (top = 0.08) => [
  onHead(merged(`merchNeck${top}`, () => [sector([[0.4, -0.27], [0.372, -0.16], [0.345, -0.04], [0.336, top]], Math.PI, 3.5, 22)]), K.oil()),
  onHead(merged('merchNeckHem', () => [sector([[0.407, -0.295], [0.394, -0.235]], Math.PI, 3.52, 22)]), K.wet()),
];
/** 兩片圓形琥珀鏡片與鏡框，蓋住眼睛 */
const goggles = (z) => [
  onHead(merged(`merchLens${z}`, () => [-1, 1].map((s) => new THREE.CylinderGeometry(0.062, 0.062, 0.03, 16).rotateX(Math.PI / 2).rotateY(s * 0.3).translate(s * 0.108, 0.01, z))), K.lens()),
  onHead(merged(`merchLensRim${z}`, () => [-1, 1].map((s) => new THREE.TorusGeometry(0.067, 0.017, 7, 20).rotateY(s * 0.3).translate(s * 0.109, 0.01, z + 0.012))), K.amber()),
];

// ---------- 劫掠民頭盔：都綁著鐵鏽橘頭巾 ----------
const R = {
  bone: () => mat('rBone', 0xddd0b0, { r: 0.8, side: D }),
};
/** 綁在頭盔外的頭巾，k 是放大倍率 */
function helmetRag(k) {
  const o = new THREE.Group();
  for (const p of makeHeadband(raiderRag())) { p.position.y -= HEAD_Y; o.add(p); }
  o.position.y = HEAD_Y;
  o.scale.set(k, 1, k);
  return o;
}
/** 沿帽緣一圈的毛：spots = [[角度, 高度, 長度], ...]，深淺兩色各一個網格 */
const furRow = (key, r, spots, out) => [0, 1].map((odd) => onHead(merged(`${key}${odd}`, () =>
  spots.filter((_, i) => i % 2 === odd).map(([a, y, len], i) => furTuft(i * 2 + odd, a, r, y, len, out))), furMat(odd)));
/** 往外往上彎的獸角，根部在 (x, y) */
const horn = (s) => sheet(9, 9, (i, j) => {
  const t = i / 9, b = j / 9 * TAU, r = 0.058 * (1 - t) ** 0.8;
  const x = 0.31 + 0.19 * Math.sin(t * 1.5), y = 0.13 + 0.05 * t + 0.21 * t * t, slope = Math.atan2(0.05 + 0.42 * t, 0.285 * Math.cos(t * 1.5));
  return [s * (x - Math.sin(slope) * Math.cos(b) * r), y + Math.cos(slope) * Math.cos(b) * r, Math.sin(b) * r + 0.03 + 0.06 * t];
});

/** 拾荒者頭盔底下包的舊布：額前一圈，後頸垂下 */
const scavCloth = () => [onHead(merged('scavCloth', () => [
  sector([[0.322, 0.055], [0.341, 0.085], [0.336, 0.14]], 0, TAU, 28), sector([[0.385, -0.24], [0.36, -0.13], [0.338, 0.02], [0.336, 0.12]], Math.PI, 2.7, 18),
]), S.moss())];
/** 整頂往上抬，露出眼睛 */
const lift = (d, parts) => { for (const p of parts) p.position.y += d; return parts; };

export const FACTION_HEAD_LOOKS = {
  // ---------- 曼斯頓正規軍 ----------
  // 4 級：前伸的鋼帽舌（輪廓同軍帽）、三道護面柱、層疊護頸，頂上往後垂的紅鐵雙色盔纓
  armyHelm: (u) => {
    const dome = [[0.338, -0.02], [0.342, 0.06], [0.318, 0.17], [0.245, 0.27], [0.125, 0.335], [0.001, 0.352]];
    const peak = (i, j) => {
      const a = (j / 18 - 0.5) * 2.3, r = 0.335 + 0.185 * (i / 4) * Math.max(0, Math.cos(a * 0.72)) ** 0.7;
      return [Math.sin(a) * r, 0.085 - 0.05 * (i / 4), Math.cos(a) * r];
    };
    return [
      onHead(lathe('armyHelmDome', dome, 28), A.steel()),
      onHead(merged('armyHelmPeak', () => [sheet(4, 18, peak), ...[-1.25, 1.25].map((a) => sector([[0.29, -0.23], [0.325, -0.14], [0.342, 0.0]], a, 0.72, 6))]), A.steelDark()),
      // 護頸：三片往外張的鋼板
      onHead(merged('armyHelmTail', () => [[0.352, 0.37, -0.06], [0.366, 0.39, -0.145], [0.382, 0.412, -0.23]].map(([r0, r1, y]) =>
        sector([[r1, y - 0.075], [(r0 + r1) / 2, y - 0.02], [r0 - 0.012, y + 0.035]], Math.PI, 2.7, 16))), A.steel()),
      onHead(merged('armyHelmTrim', () => [
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(19, 0, 18).map((j) => new THREE.Vector3(...peak(4, j)))), 30, 0.013, 5, false),
        sector([[0.346, 0.035], [0.349, 0.06], [0.344, 0.085]], 0, TAU, 28),
        ...[0, TAU / 6, TAU / 3, Math.PI, TAU * 2 / 3, TAU * 5 / 6].map((a) => rib(dome.slice(1).map(([r, y]) => [r + 0.003, y + 0.002]), a, 0.011)),
        ...[-0.42, 0, 0.42].map((a) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.455, 0.036], [0.45, -0.06], [0.405, -0.19]].map(([r, y]) =>
          new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r))), 10, 0.0125, 6, false)),
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(9, -1.25, 1.25).map((a) => { const r = 0.27 + 0.135 * Math.cos(a); return new THREE.Vector3(Math.sin(a) * r, -0.19, Math.cos(a) * r); })), 16, 0.0125, 6, false),
        new THREE.CylinderGeometry(0.03, 0.045, 0.06, 10).translate(0, 0.37, -0.02),
      ]), M.silver()),
      ...(u.mercenaryFeather ? [] : [1, -1].map((s) => onHead(merged(`armyPlume${s}`, () => row(5, 0, 4).map((k) => spike([
        [s * 0.012, 0.385, -0.02], [s * (0.03 + k * 0.012), 0.47 - k * 0.018, -0.13], [s * (0.045 + k * 0.022), 0.4 - k * 0.03, -0.32], [s * (0.04 + k * 0.024), 0.2 - k * 0.02, -0.45 + k * 0.01]],
      0.043, 12, 0.7))), s > 0 ? A.red() : A.iron()))),
    ];
  },
  // ---------- 格森斯獵團：等級越高鹿角越大 ----------
  // 2 級：綠呢獵帽，前尖後翹，帽側插兩根白羽毛
  tribeHat: () => {
    const brim = (a, t) => { const f = Math.max(0, Math.cos(a)) ** 1.6; return [Math.sin(a) * (0.3 + 0.085 * t), 0.1 + (0.15 * (1 - f) - 0.02 * f) * t ** 1.2, Math.cos(a) * (0.3 + (0.075 + 0.15 * f) * t)]; };
    return [
      onHead(geo('armor:tribeHatFelt', () => mergeGeometries([sheet(4, 44, (i, j) => brim(j / 44 * TAU, i / 4)),
        new THREE.LatheGeometry([[0.303, 0.09], [0.297, 0.18], [0.25, 0.285], [0.15, 0.345], [0, 0.36]].map(([r, y]) => new THREE.Vector2(r, y)), 24)])), T.green()),
      onHead(merged('tribeHatEdge', () => [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(40, 0, TAU * 39 / 40).map((a) => new THREE.Vector3(...brim(a, 1))), true), 80, 0.013, 5, true),
        sector([[0.311, 0.115], [0.306, 0.185]], 0, TAU, 26)]), T.hide()),
      onHead(merged('tribeHatFeathers', () => [[0.46, 0.13, 0], [0.36, 0.11, 0.35]].map(([len, w, turn]) =>
        leafAt(0, 0, 0, len, w, 0).rotateX(2.25).rotateY(0.15 - turn).translate(0.3, 0.17, 0.05))), T.white()),
      onHead(merged('tribeHatPin', () => [new THREE.SphereGeometry(0.034, 9, 7).translate(0.31, 0.165, 0.06)]), T.bone()),
    ];
  },
  // 3 級：皮盔加綠布圈，一對還沒分岔的短鹿角，後頸白毛
  tribeHorn: () => {
    const dome = [[0.334, 0.0], [0.336, 0.09], [0.305, 0.2], [0.225, 0.295], [0.11, 0.342], [0, 0.35]];
    return lift(0.05, [
      onHead(lathe('tribeHornDome', dome, 24), T.hide()),
      onHead(merged('tribeHornDark', () => [
        ...[0, 1, 2, 3].map((k) => rib(dome.map(([r, y]) => [r + 0.003, y]), k * Math.PI / 2, 0.018)),
        ...[-1.45, 1.45].map((a) => sector([[0.29, -0.2], [0.322, -0.09], [0.336, 0.03]], a, 0.72, 6)),
        ...both((s) => [new THREE.TorusGeometry(0.052, 0.018, 6, 14).rotateX(Math.PI / 2).rotateZ(-s * 0.75).translate(s * 0.235, 0.265, 0.04)]),
      ]), T.dark()),
      onHead(merged('tribeHornBand', () => [sector([[0.343, 0.04], [0.352, 0.075], [0.343, 0.115]], 0, TAU, 28)]), T.green()),
      onHead(merged('tribeHorns', () => both((s) => [spike([[0.21, 0.24, 0.04], [0.285, 0.34, 0.03], [0.32, 0.45, 0.02]].map(([x, y, z]) => [s * x, y, z]), 0.042, 10, 0.7),
        spike([[0.27, 0.315, 0.03], [0.3, 0.35, 0.09], [0.305, 0.41, 0.13]].map(([x, y, z]) => [s * x, y, z]), 0.028, 8, 0.8)])), T.bone()),
      ...tribeNeck(),
    ]);
  },
  // 4 級：墨綠鋼盔、骨白中稜與護鼻，一對兩叉鹿角
  tribeAntler: () => {
    const dome = [[0.342, -0.02], [0.345, 0.08], [0.314, 0.2], [0.235, 0.298], [0.12, 0.352], [0, 0.362]];
    return lift(0.05, [
      onHead(lathe('tribeAntlerDome', dome, 26), T.steel()),
      onHead(merged('tribeAntlerGuards', () => [
        ...[-1.3, 1.3].map((a) => leafAt(a, 0.337, 0.06, 0.31, 0.27, -0.12)), sector([[0.352, 0.02], [0.356, 0.05], [0.35, 0.09]], 0, TAU, 28),
      ]), T.steelDark()),
      onHead(merged('tribeAntlerTrim', () => [
        ...[0, Math.PI].map((a) => rib(dome.map(([r, y]) => [r + 0.004, y + 0.002]), a, 0.02)),
        new THREE.BoxGeometry(0.046, 0.15, 0.026).translate(0, -0.03, 0.354),
        ...both((s) => [new THREE.TorusGeometry(0.056, 0.016, 6, 14).rotateX(Math.PI / 2).rotateZ(-s * 0.75).translate(s * 0.24, 0.27, 0)]),
      ]), T.white()),
      onHead(merged('tribeAntlers', () => both((s) => antler(s, 0.046, [[0.215, 0.24, 0], [0.33, 0.35, -0.05], [0.42, 0.49, -0.07], [0.42, 0.65, -0.02]], [
        [[0.32, 0.335, -0.045], [0.37, 0.37, 0.06], [0.39, 0.46, 0.14]], [[0.415, 0.48, -0.07], [0.5, 0.52, -0.03], [0.545, 0.61, 0.01]],
      ]))), T.bone()),
      ...tribeNeck(),
    ]);
  },
  // 5 級：半面鋼盔，額前一圈鋼葉冠，頭頂蓋白鹿皮，四叉大鹿角
  tribeCrown: () => {
    const dome = [[0.345, -0.05], [0.35, 0.08], [0.32, 0.205], [0.24, 0.305], [0.12, 0.36], [0, 0.37]];
    return lift(0.04, [
      onHead(lathe('tribeCrownDome', dome, 26), T.steelDark()),
      onHead(merged('tribeCrownGuards', () => [
        ...both((s) => [sector([[0.3, -0.27], [0.338, -0.17], [0.352, -0.05], [0.35, 0.06]], s * 1.13, 1.2, 10)]),
        new THREE.BoxGeometry(0.056, 0.2, 0.03).translate(0, -0.03, 0.362),
      ]), T.steel()),
      // 葉冠：一圈朝上的鋼葉，正中最高
      onHead(merged('tribeCrownLeaves', () => row(9, -1.6, 1.6).map((a, i) => leafAt(0, 0, 0, 0.2 - Math.abs(i - 4) * 0.014, 0.14, 0).rotateZ(Math.PI).rotateX(0.06).translate(0, 0.05, 0.38).rotateY(a))), T.steel()),
      onHead(merged('tribeCrownTrim', () => [
        sector([[0.358, 0.03], [0.366, 0.055], [0.358, 0.085]], 0, TAU, 28),
        ...both((s) => [rib([[0.304, -0.27], [0.342, -0.17], [0.356, -0.05], [0.354, 0.05]], s * 0.53, 0.012)]),
      ]), T.bone()),
      // 白鹿皮：從葉冠後面蓋過頭頂垂到肩上，邊緣一圈長毛
      onHead(merged('tribeCrownPelt', () => [
        sector([[0.374, 0.09], [0.342, 0.215], [0.26, 0.32], [0.135, 0.378], [0, 0.388]], 0, TAU, 30),
        sector([[0.43, -0.3], [0.396, -0.16], [0.378, -0.02], [0.374, 0.1]], Math.PI, 2.7, 20),
      ]), T.white()),
      ...whiteFurRing('crown', [[0.362, -0.03, 0.24, 0.3], [0.385, -0.13, 0.24, 0.25]], 14, Math.PI - 1.35, Math.PI + 1.35).map((o) => { o.position.y = HEAD_Y; return o; }),
      onHead(merged('tribeCrownAntlers', () => both((s) => antler(s, 0.056, [[0.215, 0.255, 0], [0.36, 0.38, -0.07], [0.52, 0.53, -0.1], [0.57, 0.72, -0.05], [0.5, 0.88, 0.03]], [
        [[0.3, 0.325, -0.03], [0.34, 0.37, 0.12], [0.33, 0.47, 0.22]], [[0.43, 0.44, -0.09], [0.47, 0.5, 0.05], [0.46, 0.61, 0.13]],
        [[0.535, 0.57, -0.095], [0.65, 0.61, -0.09], [0.72, 0.71, -0.06]], [[0.57, 0.71, -0.055], [0.65, 0.79, -0.05], [0.67, 0.89, -0.02]],
      ]))), T.bone()),
    ]);
  },
  // 拾荒者 2 級：倒扣的鐵鍋，兩側還留著提耳，底下墊著舊布
  scavPot: () => [...lift(0.075, [
    onHead(lathe('scavPot', [[0.352, 0.03], [0.345, 0.12], [0.33, 0.235], [0.3, 0.285], [0.24, 0.305], [0, 0.312]], 26), S.iron()),
    onHead(merged('scavPotTin', () => [flatRing(0.355, 0.019, 0.035, 30),
      // 提耳與鉚釘
      ...[-1, 1].flatMap((s) => [new THREE.TorusGeometry(0.062, 0.016, 6, 14, Math.PI).rotateZ(-Math.PI / 2).scale(s, 1, 1).translate(s * 0.345, 0.15, 0),
        ...[0.088, 0.212].map((y) => new THREE.SphereGeometry(0.024, 7, 5).translate(s * 0.345, y, 0))])]), S.tin()),
    // 補過的破洞與鍋底的圈紋
    onHead(merged('scavPotPatch', () => [sector([[0.352, 0.1], [0.346, 0.16], [0.338, 0.215]], 0.55, 0.42, 5)]), S.rust()),
    onHead(rivets('scavPotRivets', [[0.4, 0.356, 0.115], [0.7, 0.356, 0.115], [0.4, 0.346, 0.2], [0.7, 0.346, 0.2]], 0.014), S.tin()),
    onHead(merged('scavPotSoot', () => [flatRing(0.215, 0.011, 0.312, 26), flatRing(0.12, 0.009, 0.315, 20)]), S.tin()),
  ]), ...scavCloth()],
  // 拾荒者 3 級：兩頂破頭盔各鋸一半鉚在一起，一邊生鏽一邊白鐵，頰板也不成對
  scavPatch: () => {
    const dome = [[0.342, 0.0], [0.343, 0.09], [0.312, 0.2], [0.235, 0.295], [0.12, 0.345], [0, 0.355]];
    const seam = dome.map(([r, y]) => [r + 0.004, y + 0.002]);
    return [...lift(0.06, [
      onHead(merged('scavPatchRust', () => [sector(dome, Math.PI / 2, Math.PI, 14), sector([[0.3, -0.2], [0.332, -0.09], [0.343, 0.03]], 1.35, 0.72, 6)]), S.rust()),
      onHead(merged('scavPatchTin', () => [sector(dome, -Math.PI / 2, Math.PI, 14), sector([[0.32, -0.13], [0.336, -0.06], [0.343, 0.03]], -1.4, 0.95, 7),
        sector([[0.35, 0.1], [0.32, 0.2], [0.285, 0.25]], 1.75, 0.6, 5)]), S.tin()),
      onHead(merged('scavPatchIron', () => [
        ...[0, Math.PI].map((a) => rib(seam, a, 0.026)), flatRing(0.344, 0.019, 0.02, 30),
        new THREE.BoxGeometry(0.052, 0.17, 0.026).translate(0, -0.035, 0.352),
      ]), S.iron()),
      onHead(rivets('scavPatchRivets', [[0.353, 0.09], [0.322, 0.2], [0.245, 0.295]].flatMap(([r, y]) => [0, Math.PI].flatMap((a) => [-1, 1].map((s) => [a + s * 0.028 / r * 1.9, r, y])))
        .concat([[1.55, 0.35, 0.12], [1.95, 0.35, 0.12]]), 0.016), S.rope()),
    ]), ...scavCloth()];
  },
  // 劫掠民 1 級：皮帽身、帽緣一圈毛，護耳與後頸也垂著毛
  raiderFurCap: () => [
    onHead(lathe('furCapDome', [[0.325, 0.03], [0.326, 0.12], [0.288, 0.22], [0.19, 0.305], [0.09, 0.335], [0, 0.34]], 20), M.hide()),
    onHead(merged('furCapSeams', () => [0, 1, 2, 3].map((k) => rib([[0.328, 0.12], [0.29, 0.222], [0.192, 0.307], [0.002, 0.343]], k * Math.PI / 2 + Math.PI / 4, 0.01))), M.hideDark()),
    helmetRag(1.04),
    ...furRow('furCapRim', 0.335, row(26, 0, TAU * 25 / 26).map((a) => [a, Math.cos(a) > 0.55 ? 0.055 : 0.02, Math.cos(a) > 0.55 ? 0.07 : 0.14]), 0.35),
    ...furRow('furCapEars', 0.325, [-1, 1].flatMap((s) => row(4, 1.2, 1.95).map((a) => [a * s, -0.09, 0.17])).concat(row(8, Math.PI - 1.05, Math.PI + 1.05).map((a) => [a, -0.08, 0.16])), 0.22),
  ],
  // 劫掠民 2 級：硬皮盔身加十字鐵箍，頰板釘滿鉚釘
  raiderStudCap: () => {
    const dome = [[0.33, 0.02], [0.332, 0.1], [0.3, 0.21], [0.215, 0.3], [0.1, 0.345], [0, 0.352]];
    return [
      onHead(lathe('studCapDome', dome, 22), M.oak()),
      onHead(merged('studCapFlaps', () => [...[-1.45, 1.45].map((a) => sector([[0.29, -0.2], [0.322, -0.09], [0.334, 0.04]], a, 0.72, 6)),
        sector([[0.335, -0.18], [0.332, -0.06], [0.333, 0.04]], Math.PI, 1.9, 12)]), M.oak()),
      onHead(merged('studCapIron', () => [
        ...[0, 1, 2, 3].map((k) => rib(dome.map(([r, y]) => [r + 0.003, y]), k * Math.PI / 2, 0.022)), new THREE.SphereGeometry(0.045, 8, 6).translate(0, 0.35, 0),
      ]), M.iron()),
      onHead(rivets('studCapRivets', [
        ...[0, 1, 2, 3].flatMap((k) => [[0.312, 0.215], [0.232, 0.302]].map(([r, y]) => [k * Math.PI / 2 + Math.PI / 4, r, y])),
        ...[-1, 1].flatMap((s) => [[1.25, 0.336, -0.03], [1.65, 0.336, -0.03], [1.3, 0.318, -0.12], [1.6, 0.318, -0.12]].map(([a, r, y]) => [a * s, r, y])),
      ], 0.02), M.mail()),
      helmetRag(1.055),
    ];
  },
  // 劫掠民 3 級：鐵盔套上野獸的上顎骨與雙角，後頸圍毛皮
  raiderSkull: () => [
    onHead(lathe('skullDome', [[0.335, -0.02], [0.337, 0.08], [0.31, 0.19], [0.235, 0.29], [0.12, 0.345], [0, 0.355]], 22), M.iron()),
    onHead(merged('skullGuards', () => [-1.4, 1.4].map((a) => sector([[0.3, -0.21], [0.33, -0.1], [0.338, 0.02]], a, 0.6, 5))), M.iron()),
    helmetRag(1.07),
    onHead(merged('skullBone', () => [
      // 額前的獸顱：中間最高，下緣一排牙
      sheet(10, 12, (i, j) => {
        const t = i / 10, u = j / 6 - 1, half = 0.13 + 0.05 * Math.sin(t * 5), x = u * half * Math.sqrt(Math.max(0, 1 - t ** 4));
        const r = 0.385 * Math.cos(t * 1.1) + 0.012 * (1 - u * u);
        return [x, 0.09 + 0.3 * Math.sin(t * 1.1) / Math.sin(1.1), Math.sqrt(Math.max(0, r * r - x * x))];
      }),
      sector([[0.366, 0.075], [0.374, 0.11], [0.362, 0.155]], 0, 1.9, 18),
      ...row(9, -0.88, 0.88).map((a, i) => new THREE.ConeGeometry(0.021, i === 2 || i === 6 ? 0.12 : 0.065, 6).rotateX(Math.PI).translate(0, i === 2 || i === 6 ? 0.03 : 0.052, 0.368).rotateY(a)),
      horn(-1), horn(1),
    ]), R.bone()),
    onHead(merged('skullSockets', () => [-0.3, 0.3].map((a) => new THREE.SphereGeometry(0.036, 8, 6).scale(1.2, 0.8, 0.5).translate(0, 0.16, 0.38).rotateY(a))), M.black()),
    ...furRow('skullFur', 0.325, row(12, Math.PI - 1.25, Math.PI + 1.25).map((a) => [a, -0.07, 0.2]), 0.3),
  ],
  // 黑商 2 級：縫了襯墊的油布硬帽，帽簷前短後長，雨水往背後流
  merchantHat: () => {
    const dome = [[0.315, 0.09], [0.312, 0.17], [0.275, 0.26], [0.19, 0.325], [0.09, 0.352], [0, 0.356]];
    const brim = (a, t) => { const back = (1 - Math.cos(a)) / 2, r = 0.3 + (0.115 + 0.13 * back) * t; return [Math.sin(a) * r, 0.115 - (0.05 + 0.13 * back) * t ** 1.2, Math.cos(a) * r]; };
    return [
      onHead(lathe('oilHatDome', dome, 24), K.oil()),
      onHead(geo('armor:oilHatBrim', () => sheet(4, 44, (i, j) => brim(j / 44 * TAU, i / 4))), K.oil()),
      onHead(merged('oilHatWet', () => [
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(row(40, 0, TAU * 39 / 40).map((a) => new THREE.Vector3(...brim(a, 1))), true), 80, 0.015, 5, true),
        ...row(6, 0, TAU * 5 / 6).map((a) => rib(dome.map(([r, y]) => [r + 0.002, y]), a, 0.009)),
      ]), K.wet()),
      onHead(merged('oilHatBand', () => [sector([[0.32, 0.12], [0.318, 0.165]], 0, TAU, 26), block(0.07, 0.06, 0.02, 0.9, 0.322, 0.143)]), K.amber()),
    ];
  },
  // 黑商 3 級：和鱗甲同款的鋼鱗盔
  merchantScale: () => {
    const rows = [[0.01, 0.385, 0.165, 0.335], [0.13, 0.352, 0.255, 0.262], [0.225, 0.288, 0.318, 0.175], [0.298, 0.205, 0.346, 0.08]];
    return [
      onHead(lathe('scaleHelmBase', [[0.33, 0.02], [0.33, 0.09], [0.295, 0.2], [0.21, 0.29], [0.1, 0.34], [0, 0.35]], 20), M.oak()),
      onHead(merged('scaleHelm', () => [scaleRow(rows[0], 8, 0, 0.8), scaleRow(rows[2], 14, 0, 0.5)]), K.steel()),
      onHead(merged('scaleHelmOdd', () => [scaleRow(rows[1], 11, TAU / 22, 0.7), scaleRow(rows[3], 15, TAU / 30, 0.3)]), K.steelDark()),
      onHead(merged('scaleHelmTrim', () => [sector([[0.343, 0.01], [0.35, 0.04], [0.343, 0.075]], 0, TAU, 26), new THREE.SphereGeometry(0.036, 8, 6).translate(0, 0.385, 0)]), K.amber()),
      ...neckCloth(0.03),
    ];
  },
  // 黑商 4 級：鋼片拼成的盔，加琥珀色護目鏡
  merchantGoggles: () => [
    onHead(lathe('goggleBase', [[0.328, 0.05], [0.326, 0.12], [0.29, 0.22], [0.2, 0.305], [0.1, 0.34], [0, 0.345]], 22), M.oak()),
    onHead(merged('gogglePlates', () => row(8, TAU / 16, TAU * 15 / 16).map((a) => sector([[0.336, 0.095], [0.336, 0.13], [0.3, 0.226], [0.212, 0.31], [0.105, 0.349]], a, TAU / 8 * 0.86, 3))
      .concat([sector([[0.11, 0.35], [0.06, 0.366], [0, 0.37]], 0, TAU, 12)])), K.steel()),
    onHead(rivets('goggleRivets', row(8, TAU / 16, TAU * 15 / 16).map((a) => [a, 0.333, 0.14]), 0.015), K.amber()),
    onHead(merged('goggleStrap', () => [sector([[0.322, -0.03], [0.336, 0.005], [0.334, 0.09]], 0, TAU, 28)]), K.steelDark()),
    ...goggles(0.325), ...neckCloth(0.0),
  ],
  // 黑商 5 級：整張臉的暗鋼面甲，兩片發亮的琥珀鏡片與銅邊
  merchantMask: () => [
    onHead(lathe('smugglerDome', [[0.335, -0.2], [0.348, -0.05], [0.345, 0.1], [0.312, 0.21], [0.23, 0.3], [0.11, 0.35], [0, 0.36]], 26), K.steelDark()),
    onHead(geo('armor:smugglerFace', () => {
      const g = sector([[0.285, -0.31], [0.347, -0.21], [0.36, -0.1], [0.361, 0.03], [0.355, 0.13]], 0, 2.1, 20), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) + 0.05 * Math.max(0, 1 - Math.abs(Math.atan2(p.getX(i), p.getZ(i))) / 0.55) * Math.max(0, Math.min(1, (0.02 - p.getY(i)) / 0.12)));
      g.computeVertexNormals();
      return g;
    }), K.steel()),
    onHead(merged('smugglerVents', () => [-1, 1].flatMap((s) => [-0.13, -0.175, -0.22].map((y, i) => block(0.075 - i * 0.012, 0.016, 0.03, s * 0.3, 0.372 - i * 0.008, y)))), M.black()),
    onHead(merged('smugglerTrim', () => [
      sector([[0.361, 0.12], [0.355, 0.15]], 0, 2.14, 20), ...[-1.05, 1.05].map((a) => rib([[0.288, -0.31], [0.35, -0.21], [0.363, -0.1], [0.364, 0.03], [0.358, 0.13]], a, 0.013)),
      ...[-0.5, 0.5, Math.PI].map((a) => rib([[0.354, 0.13], [0.316, 0.212], [0.234, 0.302], [0.002, 0.364]], a, 0.012)),
      new THREE.SphereGeometry(0.04, 8, 6).translate(0, 0.365, 0),
    ]), K.amber()),
    ...goggles(0.36), ...neckCloth(0.1),
  ],
  // 2 級：黑色三角帽，紅滾邊、銀星，露出頭髮
  witchTricorn: () => [makeWitchHat()],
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
