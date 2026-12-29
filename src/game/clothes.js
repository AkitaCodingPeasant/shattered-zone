import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BODY_SCALE, Y, geo, mat, part } from './chibiParts.js';

/**
 * 沒穿胸甲時的衣服：每個陣營一套，穿上胸甲後整套換掉。
 * 底色是角色的衣服顏色（tunic），腰布是陣營色（accent），俯視時靠肩袖、領口與下襬分辨。
 * 幾何用世界高度、未套 BODY_SCALE 的尺寸，角度 0 是正面、正值往 +x。同材質合成一個幾何並共用。
 */
const D = THREE.DoubleSide, TAU = Math.PI * 2;
const shade = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(k < 0 ? 0x000000 : 0xffffff), Math.abs(k)).getHex();
const cloth = (hex) => mat(`cloth${hex}`, hex, { r: 0.92, side: D });
const LEATHER = 0x6b4329, DARK_LEATHER = 0x44291a, LINEN = 0xe6dcc3, ROPE = 0xc4a878, COAT = 0x2b272c;
const brass = () => mat('clothBrass', 0xd1a64e, { r: 0.38, m: 0.42 });
const silver = () => mat('clothSilver', 0xdfe4ea, { r: 0.32, m: 0.4 });

/** 軀幹膠囊在這個高度的半徑 */
const bodyR = (h) => (h > 0.69 ? Math.sqrt(Math.max(0, 0.27 ** 2 - (h - 0.69) ** 2)) : 0.27);
const turn = (pts, a = 0, w = TAU, seg = 20) => new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg, a - w / 2, w);
/** 貼著軀幹的一片布，off 是離身體多遠 */
const wrap = (a, w, low, high, off, seg = 8) => turn(Array.from({ length: 8 }, (_, i) => {
  const h = low + (high - low) * i / 7;
  return [bodyR(h) + off, h];
}), a, w, seg);
const at = (a, r, h) => [Math.sin(a) * r, h, Math.cos(a) * r];
const ball = (r, [x, h, z], sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 10, 7).scale(sx, sy, sz).translate(x, h, z);
const box = (w, h, d, a, r, y, roll = 0) => new THREE.BoxGeometry(w, h, d).rotateZ(roll).translate(0, y, r).rotateY(a);
const tube = (pts, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), pts.length * 4, r, 5, false);

const SKIRT = [[0.348, 0.2], [0.322, 0.3], [0.292, 0.4], [0.276, 0.5]];
const skirtR = (h) => {
  for (let i = 1; i < SKIRT.length; i++) {
    const [r0, h0] = SKIRT[i - 1], [r1, h1] = SKIRT[i];
    if (h <= h1) return r0 + (r1 - r0) * (h - h0) / (h1 - h0);
  }
  return 0.276;
};
/** 下襬往外張的布片。jag 是破碎的深度，folds 是布褶的起伏 */
function hem(low, off, { a = 0, w = TAU, high = 0.42, jag = 0, folds = 0.012, seg = 36 } = {}) {
  const g = turn(Array.from({ length: 5 }, (_, i) => [1, i / 4]), a, w, seg), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const angle = Math.atan2(pos.getX(i), pos.getZ(i)), k = pos.getY(i);
    const bottom = low + jag * (Math.abs(((angle / TAU * 11) % 1 + 1) % 1 - 0.5) * 2) * (0.6 + 0.4 * Math.sin(angle * 3));
    const h = bottom + (high - bottom) * k, r = skirtR(h) + off + folds * (1 - k) * Math.cos(angle * 9);
    pos.setXYZ(i, Math.sin(angle) * r, h, Math.cos(angle) * r);
  }
  g.computeVertexNormals();
  return g;
}

/** 把同材質的零件合起來：pieces = [[材質, 幾何, …], …] */
function outfit(key, pieces) {
  return pieces().map(([m, ...parts], i) => {
    const o = part(geo(`clothes:${key}:${i}`, () => mergeGeometries(parts.map((make) => {
      const g = make();
      return g.index ? g.toNonIndexed() : g;
    }))), m, 0, Y(0));
    o.scale.set(...BODY_SCALE);
    return o;
  });
}

// ---------- 共用的零件 ----------
const trousers = () => turn([[0.02, 0.135], [0.13, 0.15], [0.21, 0.195], [0.262, 0.26], [0.279, 0.36]]);
const sleeves = [-1, 1].map((s) => () => ball(0.112, [s * 0.245, 0.752, 0], 0.95, 0.92, 0.98));
const cuffs = [-1, 1].map((s) => () => new THREE.SphereGeometry(0.119, 14, 2, 0, TAU, 1.95, 0.32).scale(0.95, 0.92, 0.98).rotateZ(s * 0.65).translate(s * 0.245, 0.752, 0));
const belt = (h = 0.43) => () => turn([[0.29, h - 0.034], [0.305, h - 0.03], [0.307, h + 0.026], [0.288, h + 0.032]]);
const buckle = [
  () => box(0.09, 0.075, 0.018, 0, 0.312, 0.43),
];
const buckleHole = () => box(0.05, 0.038, 0.02, 0, 0.314, 0.43);
/** 陣營色腰布：前後各一片，壓在皮帶下 */
const tabard = [() => hem(0.165, 0.014, { w: 0.6, seg: 6, folds: 0.004 }), () => hem(0.19, 0.014, { a: Math.PI, w: 0.75, seg: 6, folds: 0.004 })];
const pouch = (a, h = 0.36) => [() => box(0.1, 0.1, 0.06, a, 0.335, h), () => box(0.106, 0.045, 0.068, a, 0.336, h + 0.034)];
const collar = (low = 0.845, high = 0.925, out = 0.022) => () => turn([[bodyR(low) + 0.008, low], [bodyR(low) + out, low + 0.035], [0.212, high], [0.196, high - 0.004]]);
/** 斜背帶：從右肩到左腰。half 是一半的寬度，up 往上移多少 */
const strap = (half = 0.03, up = 0) => {
  const g = turn([[1, up - half], [1, up + half]], 0, TAU, 40), pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getX(i), pos.getZ(i)), h = 0.635 + 0.215 * Math.sin(a) + pos.getY(i);
    const r = bodyR(h) + 0.016;
    pos.setXYZ(i, Math.sin(a) * r, h, Math.cos(a) * r);
  }
  g.computeVertexNormals();
  return g;
};
const patch = (a, h, roll) => () => box(0.095, 0.085, 0.008, a, h > 0.42 ? bodyR(h) + 0.006 : skirtR(h) + 0.014, h, roll);

// ---------- 各陣營 ----------
const CLOTHES = {
  // 冒險者（玩家、村民）：束腰短衣、亞麻領口與交叉綁繩、皮帶小包
  player: ({ tunic, accent }) => [
    [cloth(tunic), () => hem(0.2, 0), ...sleeves],
    [cloth(shade(tunic, -0.32)), () => wrap(0, TAU, 0.735, 0.83, 0.007, 24), ...cuffs],
    [cloth(accent), ...tabard],
    [cloth(LINEN), collar(), () => wrap(0, 0.42, 0.6, 0.86, 0.009)],
    [cloth(0x4b4138), trousers],
    [cloth(LEATHER), belt(), ...pouch(1.15), ...[0.65, 0.71, 0.77].flatMap((h) => [-1, 1].map((s) => () => {
      const r = bodyR(h) + 0.016, r1 = bodyR(h + 0.05) + 0.016;
      return tube([at(-s * 0.17, r, h), at(0, (r + r1) / 2 + 0.004, h + 0.025), at(s * 0.17, r1, h + 0.05)], 0.008);
    }))],
    [brass(), ...buckle, () => ball(0.014, at(1.15, 0.375, 0.375))],
    [cloth(DARK_LEATHER), buckleHole],
  ],
  // 獵巫者：黑色雙排銀扣制服、深紅滾邊（三角帽與長披風在 factionGear.js）
  witch: ({ accent }) => [
    [cloth(COAT), () => wrap(0, TAU, 0.42, 0.86, 0.014, 28), () => hem(0.19, 0.006, { folds: 0.014 }), ...sleeves],
    [cloth(0x1c1a1e), () => wrap(0, 0.95, 0.44, 0.86, 0.022, 8), collar(0.85, 0.94, 0.03)],
    [cloth(accent), ...cuffs, tabard[0], () => hem(0.185, 0.012, { high: 0.225, folds: 0.014 }), ...[-1, 1].map((s) => () => wrap(s * 0.5, 0.07, 0.44, 0.86, 0.026, 2))],
    [cloth(0x35302f), trousers],
    [cloth(LEATHER), belt()],
    [silver(), ...buckle, ...[0.52, 0.6, 0.68, 0.76].flatMap((h) => [-1, 1].map((s) => () => ball(0.018, at(s * 0.3, bodyR(h) + 0.027, h))))],
    [cloth(DARK_LEATHER), buckleHole],
  ],
  // 黑商：及膝油布短衣、斜背的繩索與攀岩鐵鉤（短披與油燈在 chibi.js 的 addGear，穿盔甲也留著）
  merchant: ({ tunic, accent }) => [
    [cloth(shade(tunic, -0.22)), () => hem(0.2, 0.004, { folds: 0.014 }), ...sleeves],
    [cloth(shade(tunic, -0.55)), () => hem(0.196, 0.008, { high: 0.245, folds: 0.014 }), () => wrap(0, 0.16, 0.44, 0.86, 0.008, 3), ...cuffs],
    [cloth(accent), () => hem(0.24, 0.02, { w: 0.42, seg: 5, folds: 0.004 })],
    [cloth(0x3b3631), trousers],
    [cloth(DARK_LEATHER), belt(), ...pouch(-1.15), ...pouch(0.75, 0.35)],
    [cloth(ROPE), ...[0, 0.036, 0.072].map((up) => () => strap(0.013, up))],
    [mat('clothIron', 0x8b9097, { r: 0.5, m: 0.35 }), ...buckle,
      () => tube([at(-0.42, 0.335, 0.43), at(-0.42, 0.352, 0.33), at(-0.34, 0.368, 0.27), at(-0.2, 0.368, 0.285), at(-0.17, 0.362, 0.33)], 0.014)],
  ],
  // 劫掠民：破爛短衣、縫補布塊、麻繩腰帶、斜背彈帶
  raider: ({ tunic, accent }) => [
    [cloth(tunic), () => hem(0.17, 0, { jag: 0.1 }), ...sleeves],
    [cloth(shade(tunic, -0.45)), trousers, patch(-0.55, 0.56, 0.2), patch(2.7, 0.62, -0.15)],
    [cloth(shade(tunic, 0.3)), patch(0.75, 0.31, 0.25), patch(-2.6, 0.5, 0.1)],
    [cloth(accent), () => hem(0.15, 0.014, { a: 0.12, w: 0.55, jag: 0.06, seg: 8 }), ...cuffs],
    [cloth(DARK_LEATHER), () => strap(), ...pouch(-1.2)],
    [cloth(ROPE), ...[0.415, 0.442].map((h) => () => new THREE.TorusGeometry(0.297, 0.0165, 6, 24).rotateX(Math.PI / 2).translate(0, h, 0)),
      () => ball(0.034, [0.09, 0.43, 0.3]), () => tube([[0.09, 0.42, 0.315], [0.1, 0.35, 0.335], [0.09, 0.27, 0.35]], 0.012), () => tube([[0.1, 0.42, 0.315], [0.135, 0.36, 0.33], [0.14, 0.31, 0.335]], 0.012)],
    [mat('clothIron', 0x8b9097, { r: 0.5, m: 0.35 }), ...[-0.45, -0.15, 0.15, 0.45].map((a) => () => {
      const h = 0.635 + 0.215 * Math.sin(a);
      return ball(0.02, at(a, bodyR(h) + 0.022, h));
    })],
  ],
  // 拾荒者：補丁罩衫、鬆垮圍巾、繩帶和身上掛滿的小包
  wanderer: ({ tunic, accent }) => [
    [cloth(tunic), () => hem(0.18, 0, { jag: 0.035, folds: 0.016 }), ...sleeves],
    [cloth(ROPE), collar(0.83, 0.935, 0.05), () => box(0.075, 0.17, 0.02, 0.45, 0.285, 0.755, -0.15), patch(0.95, 0.56, 0.2), patch(-0.8, 0.31, -0.2)],
    [cloth(shade(tunic, -0.4)), patch(-0.45, 0.6, -0.12), patch(0.5, 0.3, 0.15), patch(2.8, 0.58, 0.1), ...cuffs],
    [cloth(accent), ...tabard],
    [cloth(0x5b4a37), trousers],
    [cloth(LEATHER), belt(), ...pouch(1.1), ...pouch(-1.1), ...pouch(-1.65, 0.355)],
    [brass(), ...buckle],
    [cloth(DARK_LEATHER), buckleHole],
  ],
  // 正規軍：左右紅鐵雙色的罩袍，白鋼扣皮帶（軍帽、披肩與布條在 factionGear.js）
  regular: ({ tunic, accent }) => [
    [cloth(accent), () => wrap(Math.PI / 2, Math.PI, 0.42, 0.86, 0.012, 16), () => hem(0.18, 0.005, { a: Math.PI / 2, w: Math.PI, folds: 0.01, seg: 18 }), sleeves[1], cuffs[0]],
    [cloth(tunic), () => wrap(-Math.PI / 2, Math.PI, 0.42, 0.86, 0.012, 16), () => hem(0.18, 0.005, { a: -Math.PI / 2, w: Math.PI, folds: 0.01, seg: 18 }), sleeves[0], cuffs[1]],
    [cloth(0x3c4046), trousers, collar(0.85, 0.935, 0.03)],
    [cloth(DARK_LEATHER), belt(), ...pouch(1.15), ...pouch(-1.15)],
    [silver(), ...buckle],
    [cloth(LEATHER), buckleHole],
  ],
  // 獵團：深綠獵裝、咖啡皮褲與護腕、白色腰布，胸前交叉皮繩（葉片披肩與白毛領在 factionGear.js）
  tribe: ({ tunic, accent }) => [
    [cloth(tunic), () => hem(0.17, 0, { jag: 0.05, folds: 0.014 }), ...sleeves],
    [cloth(shade(tunic, -0.4)), () => hem(0.166, 0.006, { high: 0.215, jag: 0.05, folds: 0.014 }), () => wrap(0, 0.5, 0.46, 0.86, 0.008)],
    [cloth(accent), ...tabard, ...[0.52, 0.6, 0.68].flatMap((h) => [-1, 1].map((s) => () => {
      const r = bodyR(h) + 0.016, r1 = bodyR(h + 0.06) + 0.016;
      return tube([at(-s * 0.2, r, h), at(0, (r + r1) / 2 + 0.004, h + 0.03), at(s * 0.2, r1, h + 0.06)], 0.009);
    }))],
    [cloth(0x5c412b), trousers, ...cuffs],
    [cloth(LEATHER), belt(), ...pouch(1.15), ...pouch(-1.2)],
    [cloth(0xe0d4b4), ...buckle, () => ball(0.016, at(1.15, 0.375, 0.375)), () => ball(0.016, at(-1.2, 0.375, 0.375))],
    [cloth(DARK_LEATHER), buckleHole],
  ],
  // 傭兵：直縫的厚棉甲衣，胸前兩條扣帶
  mercenary: ({ tunic, accent }) => [
    [cloth(shade(tunic, 0.045)), () => wrap(0, TAU, 0.42, 0.85, 0.012, 30), () => hem(0.2, 0.004, { folds: 0.008 }), ...sleeves],
    [cloth(shade(tunic, -0.5)), trousers, ...Array.from({ length: 14 }, (_, i) => () => {
      const a = (i + 0.5) / 14 * TAU;
      return tube([0.24, 0.32, 0.42, 0.55, 0.69, 0.79, 0.84].map((h) => at(a, h > 0.42 ? bodyR(h) + 0.012 : skirtR(h) + 0.01, h)), 0.0065);
    })],
    [cloth(accent), ...tabard, ...cuffs],
    [cloth(LEATHER), belt(), ...[0.55, 0.65].map((h) => () => wrap(0, TAU, h - 0.018, h + 0.018, 0.021, 24)), ...pouch(1.15)],
    [silver(), ...buckle, ...[0.55, 0.65].map((h) => () => box(0.05, 0.05, 0.014, 0, 0.294, h))],
    [cloth(DARK_LEATHER), buckleHole],
  ],
};

// 沒指定陣營色時的腰布與袖口顏色
const TRIM = {
  player: (tunic) => shade(tunic, -0.5), witch: (tunic) => tunic, merchant: (tunic) => shade(tunic, -0.6),
  raider: () => 0xb65a24, wanderer: () => 0x9a7b3f, mercenary: (tunic) => shade(tunic, 0.16),
  regular: () => 0x8a4238, tribe: () => 0xf3e8cd,
};
/** 這個角色沒穿胸甲時的衣服。trim 是指定的陣營色 */
export function makeClothes({ faction, tunicHex: tunic, trim }) {
  const id = CLOTHES[faction] ? faction : 'player';
  const accent = trim ?? TRIM[id](tunic);
  return outfit(id, () => CLOTHES[id]({ tunic, accent }));
}

/** 靴筒、反摺靴口與鞋底，掛在靴子（壓扁的球）底下，座標先除以靴子的比例 */
export function makeBootParts([sx, sy, sz]) {
  const fit = (g) => g.scale(1 / sx, 1 / sy, 1 / sz);
  return [
    part(geo('bootTop', () => fit(new THREE.CylinderGeometry(0.073, 0.07, 0.1, 12).translate(0, 0.07, -0.025))), mat('boot', 0x3a2618, { r: 0.85 })),
    part(geo('bootCuff', () => fit(new THREE.CylinderGeometry(0.081, 0.077, 0.035, 12).translate(0, 0.108, -0.025))), mat('bootCuff', 0x7a5232, { r: 0.88 })),
    part(geo('bootSole', () => fit(new THREE.CylinderGeometry(0.094, 0.09, 0.022, 14).scale(1, 1, 1.42).translate(0, -0.06, 0))), mat('bootSole', 0x1f1610, { r: 0.95 })),
  ];
}

/** 披風：肩上收攏、往下張開的布褶。h 是長度（從肩膀往下） */
export function makeCape(m, h = 0.68) {
  const o = part(geo(`clothCape:${h}`, () => {
    const cols = 28, rows = 8, pos = [], index = [];
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j <= cols; j++) {
        // 第一列貼在頸後，第二列搭過肩膀，之後垂直往下
        const k = Math.max(0, (i - 1) / (rows - 1)), a = Math.PI + (j / cols - 0.5) * (i ? 2.1 + 0.25 * k : 1.7);
        const r = i ? 0.352 + 0.085 * k + 0.02 * k * Math.cos(j / cols * TAU * 4.5) : 0.24;
        const y = i ? 0.9 - (h - 0.02) * k + 0.018 * k * Math.cos(j / cols * TAU * 4.5) : 0.94;
        pos.push(Math.sin(a) * r * 1.05, y, Math.cos(a) * r * 0.95);
        if (i && j) {
          const p = i * (cols + 1) + j;
          index.push(p - cols - 2, p - 1, p - cols - 1, p - cols - 1, p - 1, p);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }), m, 0, Y(0), -0.02);
  return o;
}

// ---------- 黑商的油布與油燈（陣營裝飾與賽伊共用） ----------
export const OILCLOTH = { cape: 0x828c89, wet: 0x4a5354 };
/** 腰間的小油燈，原點在提把頂端。只是發亮，不會照亮周圍；lit = false 是熄掉的 */
export function makeOilLamp(lit = true) {
  const iron = mat('lampIron', 0x2f2d2c, { r: 0.55, m: 0.4 });
  const glass = lit ? mat('lampLit', 0xffc65c, { r: 0.4, e: 0xe07a12 }) : mat('lampOut', 0x4b514f, { r: 0.35 });
  const lamp = new THREE.Group();
  lamp.add(
    part(geo('lampFrame', () => mergeGeometries([
      new THREE.TorusGeometry(0.034, 0.007, 5, 12).translate(0, -0.03, 0),
      new THREE.CylinderGeometry(0.03, 0.066, 0.036, 8).translate(0, -0.078, 0),
      new THREE.CylinderGeometry(0.064, 0.064, 0.03, 8).translate(0, -0.212, 0),
      ...[0, 1, 2, 3].map((i) => new THREE.CylinderGeometry(0.006, 0.006, 0.11, 4).translate(Math.sin(i * TAU / 4) * 0.058, -0.146, Math.cos(i * TAU / 4) * 0.058)),
    ].map((g) => g.toNonIndexed()))), iron),
    part(geo('lampGlass', () => new THREE.CylinderGeometry(0.044, 0.053, 0.108, 10)), glass, 0, -0.146, 0));
  return lamp;
}
