import * as THREE from 'three';
import { mats, add, HALF, cyl, ball, ring, rbox, lathe, slab, rope, tilt } from './modelKit.js';
import { STATUS } from '../data/status.js';
import { JUNK_BUILDERS } from './junkItemModels.js';

/**
 * 物品格圖示與地上物品用的模型：醫療、雜物、任務物品、武器配件。
 * BUILDERS 的 key 是物品 id（配件是 mod_xxx）。模型面向 +z，大小隨意，圖示會依外框自動縮放。
 * 除了容器都是 1×1 的格子，所以長條形的東西斜放（tilt），成對的配件靠輪廓和顏色區分。
 * 材質共用、不釋放；幾何每次新建，由 itemModel.js 的 dispose() 釋放。
 */

/** 貼身鐵匣：匣身、圓拱蓋、包帶（straps 的 x 位置）、包角、鎖和背帶環。w 匣身寬 */
function vaultBox(g, M, { body, trim, lock, w = 1.1, straps = [-0.36, 0.36] }) {
  add(g, rbox(w, 0.56, 0.7, 0.05), body, [0, -0.2, 0]);
  add(g, rbox(w - 0.04, 0.03, 0.66, 0.01), M.hole, [0, 0.09, 0]);
  add(g, rbox(w + 0.02, 0.3, 0.72, 0.12), body, [0, 0.24, 0]);
  for (const x of straps) {
    add(g, rbox(0.12, 0.6, 0.75, 0.02), trim, [x, -0.2, 0]);
    add(g, rbox(0.12, 0.32, 0.77, 0.12), trim, [x, 0.25, 0]);
    for (const y of [-0.4, -0.02, 0.22]) add(g, ball(0.028), M.edge, [x, y, 0.385]);
  }
  for (const x of [0.03 - w / 2, w / 2 - 0.03]) for (const z of [-0.32, 0.32]) add(g, rbox(0.12, 0.12, 0.12, 0.02), trim, [x, -0.44, z]);
  add(g, rbox(0.24, 0.3, 0.07, 0.03), lock, [0, 0.02, 0.38]);
  add(g, cyl(0.035, 0.02), M.hole, [0, 0.04, 0.42], [HALF]);
  add(g, rbox(0.025, 0.09, 0.02, 0.005), M.hole, [0, -0.02, 0.42]);
  for (const x of [-w / 2 - 0.05, w / 2 + 0.05]) add(g, ring(0.1, 0.022), trim, [x, 0.05, 0], [0, HALF]);
}

/** 鑰匙握柄：每把鑰匙一種外形，中心在 (0, 0.46) */
const KEY_BOWS = {
  // 試驗用：圓環加十字
  plain: (g, M, mt) => {
    add(g, ring(0.24, 0.065), mt, [0, 0.46, 0]);
    for (const a of [0, HALF]) add(g, cyl(0.035, 0.44), mt, [0, 0.46, 0], [0, 0, a + Math.PI / 4]);
  },
  // 鎮民：三個圓環的三葉形
  trefoil: (g, M, mt) => { for (const [x, y] of [[-0.19, 0.4], [0.19, 0.4], [0, 0.68]]) add(g, ring(0.15, 0.055), mt, [x, y, 0]); },
  // 石匠：石塊方框，夾著一根鑿子
  block: (g, M, mt) => {
    for (const s of [-1, 1]) {
      add(g, rbox(0.12, 0.62, 0.15, 0.02), mt, [s * 0.26, 0.5, 0]);
      add(g, rbox(0.64, 0.12, 0.15, 0.02), mt, [0, 0.5 + s * 0.26, 0]);
    }
    add(g, rbox(0.08, 0.44, 0.08, 0.02), M.iron, [0, 0.5, 0]);
  },
  // 巡山人：木雕松樹
  pine: (g, M, mt) => {
    for (const [y, r, h] of [[0.26, 0.36, 0.32], [0.47, 0.28, 0.3], [0.68, 0.2, 0.3]]) add(g, slab([[-r, y - h / 2], [r, y - h / 2], [0, y + h / 2]], 0.12), mt);
  },
  // 驛站：馬蹄鐵
  horseshoe: (g, M, mt) => {
    add(g, new THREE.TorusGeometry(0.27, 0.075, 10, 32, Math.PI * 1.35), mt, [0, 0.52, 0], [0, 0, -Math.PI * 0.175 + Math.PI]);
    for (let i = 0; i < 5; i++) { const a = Math.PI * (0.98 + i * 0.26); add(g, ball(0.03), M.hole, [Math.cos(a) * 0.27, 0.52 + Math.sin(a) * 0.27, 0.065]); }
  },
  // 走私者：彎月
  moon: (g, M, mt) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, 0.34, -0.25, Math.PI * 1.25, true);
    s.absarc(0.1, 0.12, 0.25, Math.PI * 1.2, -0.45, false);
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2, curveSegments: 28 });
    add(g, geo, mt, [0, 0.5, -0.05]);
    add(g, ball(0.085), M.edge, [0.04, 0.42, 0.06]);
  },
  // 漁人：直立的魚，頭朝上
  fish: (g, M, mt) => {
    add(g, slab([[0, 0.92], [0.2, 0.68], [0.2, 0.48], [0.06, 0.3], [0.22, 0.1], [-0.22, 0.1], [-0.06, 0.3], [-0.2, 0.48], [-0.2, 0.68]], 0.12), mt);
    add(g, ball(0.045), M.hole, [0.07, 0.7, 0.06]);
    for (const y of [0.42, 0.52]) add(g, rbox(0.26, 0.025, 0.14, 0.008), M.edge, [0, y, 0]);
  },
  // 杭特：瞄準鏡準心
  scope: (g, M, mt) => {
    add(g, ring(0.25, 0.05), mt, [0, 0.52, 0]);
    for (const [x, y, r] of [[0, 0.24, 0], [0, -0.24, 0], [0.24, 0, HALF], [-0.24, 0, HALF]]) add(g, rbox(0.06, 0.26, 0.07, 0.02), mt, [x, 0.52 + y, 0], [0, 0, r]);
    add(g, ball(0.06), M.ruby, [0, 0.52, 0]);
  },
  // 城堡：帶垛口的塔樓
  tower: (g, M, mt) => {
    add(g, rbox(0.46, 0.5, 0.14, 0.02), mt, [0, 0.42, 0]);
    for (const x of [-0.2, 0, 0.2]) add(g, rbox(0.12, 0.18, 0.16, 0.015), mt, [x, 0.75, 0]);
    add(g, rbox(0.6, 0.08, 0.17, 0.02), mt, [0, 0.64, 0]);
    add(g, rbox(0.14, 0.26, 0.18, 0.02), M.ruby, [0, 0.38, 0]);
  },
  // 聖器室：圓環裡的十字
  cross: (g, M, mt) => {
    add(g, ring(0.32, 0.045), mt, [0, 0.52, 0]);
    add(g, rbox(0.1, 0.8, 0.11, 0.02), mt, [0, 0.52, 0]);
    add(g, rbox(0.6, 0.1, 0.11, 0.02), mt, [0, 0.6, 0]);
    add(g, ball(0.07), M.edge, [0, 0.6, 0.06]);
  },
  // 商會：天平
  scales: (g, M, mt) => {
    add(g, rbox(0.08, 0.66, 0.1, 0.02), mt, [0, 0.5, 0]);
    add(g, rbox(0.84, 0.07, 0.09, 0.02), mt, [0, 0.76, 0]);
    add(g, ball(0.075), M.edge, [0, 0.86, 0]);
    for (const s of [-1, 1]) {
      add(g, slab([[-0.17, 0], [0.17, 0], [0, 0.32]], 0.04), M.hole, [s * 0.36, 0.42, 0]);
      add(g, slab([[-0.2, 0.06], [-0.12, -0.08], [0.12, -0.08], [0.2, 0.06]], 0.14), mt, [s * 0.36, 0.38, 0]);
    }
  },
  // 礦工：十字鎬
  pick: (g, M, mt) => {
    add(g, rbox(0.1, 0.72, 0.11, 0.02), mt, [0, 0.48, 0]);
    add(g, slab([[-0.48, 0.52], [-0.2, 0.72], [0.2, 0.72], [0.48, 0.52], [0.22, 0.86], [-0.22, 0.86]], 0.13), M.steel);
  },
  // 鄉民：麥穗
  wheat: (g, M, mt) => {
    add(g, cyl(0.045, 0.7), mt, [0, 0.46, 0]);
    for (const y of [0.34, 0.52, 0.7]) for (const s of [-1, 1]) add(g, slab([[0, -0.03], [s * 0.2, 0.1], [s * 0.2, 0.22], [0, 0.12]], 0.1), mt, [0, y - 0.06, 0]);
    add(g, slab([[-0.08, 0.8], [0.08, 0.8], [0, 1]], 0.1), mt);
  },
  // 住民：小屋
  house: (g, M, mt) => {
    add(g, rbox(0.5, 0.4, 0.13, 0.02), mt, [0, 0.4, 0]);
    add(g, slab([[-0.38, 0.58], [0.38, 0.58], [0, 0.92]], 0.17), mt);
    add(g, rbox(0.15, 0.25, 0.16, 0.02), M.hole, [0, 0.34, 0]);
  },
  // 里昂：火焰，中間鑲紅寶石
  flame: (g, M, mt) => {
    add(g, slab([[0, 0.16], [0.28, 0.28], [0.33, 0.52], [0.2, 0.72], [0.2, 0.55], [0.06, 0.95], [-0.1, 0.68], [-0.22, 0.8], [-0.33, 0.5], [-0.26, 0.28]], 0.12), mt);
    add(g, ball(0.11), M.ruby, [0, 0.42, 0.06]);
  },
};
/** 鑰匙：握柄（KEY_BOWS）、鑰匙桿、teeth 是每一齒的長度 */
function keyShape(g, M, mt, teeth, bow = 'plain') {
  KEY_BOWS[bow](g, M, mt);
  add(g, cyl(0.06, 0.95), mt, [0, -0.24, 0]);
  add(g, ring(0.075, 0.03), mt, [0, 0.16, 0], [HALF]);
  teeth.forEach((w, i) => add(g, rbox(w, 0.09, 0.08, 0.015), mt, [w / 2, -0.66 + i * 0.13, 0]));
  return tilt(g);
}
/** 銀片憑證：圓角銀片，中間是通行紋路與寶石；sword＝改刻獵巫者的長劍與圓環 */
function tokenPlate(g, M, gem, sword = false) {
  add(g, rbox(0.72, 1.05, 0.08, 0.08), M.steel);
  add(g, rbox(0.6, 0.93, 0.1, 0.06), M.mithril);
  add(g, ring(0.2, 0.022), M.edge, [0, 0.06, 0.06]);
  if (sword) {
    add(g, rbox(0.09, 0.6, 0.05, 0.015), M.dark, [0, -0.08, 0.07]);
    add(g, rbox(0.34, 0.07, 0.06, 0.015), M.dark, [0, 0.2, 0.07]);
    add(g, ball(0.06), gem, [0, 0.31, 0.07]);
  } else {
    for (const a of [0, 1, 2, 3]) add(g, rbox(0.025, 0.62, 0.02, 0.005), M.edge, [0, 0.06, 0.055], [0, 0, a * Math.PI / 4]);
    add(g, ball(0.085), gem, [0, 0.06, 0.07]);
  }
  add(g, cyl(0.06, 0.14), M.hole, [0, 0.42, 0], [HALF]);
  g.rotation.z = -0.15;
}

// ---------- 成對配件共用的底座 ----------
/** 燧發槍機：側板、擊錘（夾燧石）、火鐮 */
function lockBase(g, M, plate, hammer) {
  add(g, slab([[-0.5, -0.12], [-0.42, -0.2], [0.3, -0.2], [0.5, -0.08], [0.5, 0.06], [-0.32, 0.06], [-0.5, 0]], 0.08), plate);
  add(g, slab([[-0.2, -0.1], [-0.02, -0.1], [0, 0.12], [-0.1, 0.26], [0.02, 0.34], [0.02, 0.44], [-0.16, 0.46], [-0.26, 0.32], [-0.24, 0.12]], 0.07), hammer, [0, 0, 0.09]);
  add(g, cyl(0.06, 0.05), M.brass, [-0.11, -0.03, 0.16], [HALF]);
  add(g, rbox(0.12, 0.06, 0.09, 0.01), M.stone, [0.07, 0.39, 0.09]);
  add(g, slab([[0.2, 0.06], [0.34, 0.06], [0.34, 0.16], [0.28, 0.42], [0.2, 0.4], [0.24, 0.18]], 0.12), M.steel, [0, 0, 0.05]);
}
/** 弩匣：木盒＋鐵箍，上緣露出弩矢 */
function magazine(g, M, w, h, wood, bolts) {
  add(g, rbox(w, h, 0.3, 0.025), wood);
  for (let i = 0; i < bolts; i++) {
    const x = (i - (bolts - 1) / 2) * (w / bolts) * 0.9;
    add(g, cyl(0.032, 0.14), M.oak, [x, h / 2 + 0.05, 0.02]);
    add(g, cyl(0.055, 0.14, 0, 4), M.steel, [x, h / 2 + 0.18, 0.02]);
  }
}
/** 連發機構：鐵匣、前面的棘輪，上緣 n 支待發弩矢 */
function burstBox(g, M, n, gear) {
  add(g, rbox(0.8, 0.52, 0.24, 0.03), M.dark, [0, -0.12]);
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.2;
    add(g, cyl(0.045, 0.24), M.oak, [x, 0.24, 0]);
    add(g, cyl(0.075, 0.2, 0, 4), M.steel, [x, 0.45, 0]);
  }
  const teeth = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    for (const [da, r] of [[0, 0.17], [0.12, 0.24], [0.36, 0.24], [0.48, 0.17]]) teeth.push([Math.cos(a + da) * r, Math.sin(a + da) * r]);
  }
  add(g, slab(teeth, 0.06, { holes: [[0, 0, 0.06]] }), gear, [0, -0.12, 0.18]);
  for (const x of [-0.33, 0.33]) for (const y of [-0.3, 0.06]) add(g, ball(0.035), M.steel, [x, y, 0.12]);
}
/** 槍頭套筒（往下接槍桿） */
function socket(g, M) {
  add(g, cyl(0.075, 0.3, 0.05), M.iron, [0, -0.15]);
  add(g, ring(0.075, 0.018), M.brass, [0, -0.28], [HALF]);
  add(g, cyl(0.055, 0.16), M.oak, [0, -0.36]);
}
/** 箭台底座：固定在弓身上的側板 */
function restPlate(g, M, mt) {
  add(g, rbox(0.2, 0.8, 0.08, 0.03), mt, [0, 0, -0.12]);
  for (const y of [-0.3, 0.3]) add(g, cyl(0.045, 0.04), M.brass, [0, y, -0.07], [HALF]);
}
/** 躺在箭台上的一段箭桿 */
function arrowPiece(g, M, y, z) {
  add(g, cyl(0.03, 0.8), M.pale, [0, y, z], [0, 0, -HALF]);
  add(g, cyl(0.065, 0.16, 0, 4), M.steel, [0.48, y, z], [0, 0, -HALF]);
}

/** 醫療用品的紅十字，s 是邊長 */
function redCross(g, M, s, at) {
  for (const [w, h] of [[s, s / 3], [s / 3, s]]) add(g, rbox(w, h, 0.03, 0.01), M.red, at);
}

const liquids = {};
/** 藥水的顏色：和喝下去的狀態同色相，壓深一點，隔著玻璃才看得清楚 */
function liquid(status) {
  if (!liquids[status]) {
    const color = new THREE.Color(STATUS[status].color);
    color.lerp(color.clone().multiply(color), 0.9);
    liquids[status] = new THREE.MeshStandardMaterial({ color, roughness: 0.3, emissive: color, emissiveIntensity: 0.15 });
    liquids[status].userData.shared = true;
  }
  return liquids[status];
}
/** 試管：細長的圓底玻璃管，裝著藥水、塞著軟木塞。直立，中心在管身中間；r 管身半徑、h 管身長 */
function testTube(g, M, fill, r = 0.125, h = 1.2) {
  const round = (w, top) => { // 圓底直筒的輪廓
    const pts = [];
    for (let i = 0; i <= 8; i++) { const a = HALF * i / 8; pts.push([w * Math.sin(a), r - h / 2 - w * Math.cos(a)]); }
    return [...pts, [w, top]];
  };
  const level = h * 0.28;
  add(g, lathe([...round(r * 0.84, level), [0, level]]), fill);
  add(g, lathe(round(r, h / 2)), M.glass);
  add(g, ring(r, r * 0.2), M.edge, [0, h / 2, 0], [HALF]);
  add(g, cyl(r * 0.8, r * 1.5, r), M.oak, [0, h / 2 + r * 0.55, 0]);
}
/** 藥水圖示：斜放的試管，每種只差顏色 */
const potionTube = (status) => (g, M) => {
  const t = new THREE.Group();
  testTube(t, M, liquid(status));
  t.rotation.z = -0.6;
  g.add(t);
};

const BUILDERS = {
  ...JUNK_BUILDERS,
  // ---------- 醫療 ----------
  // 簡易布包：打結的亞麻小包，露出一捲繃帶
  kit_basic: (g, M) => {
    add(g, cyl(0.17, 0.62, 0.17, 28), M.linenShade, [0, 0.3, -0.05], [0, 0, HALF]);
    add(g, rbox(0.9, 0.66, 0.42, 0.16), M.linen, [0, -0.06, 0]);
    add(g, rbox(0.94, 0.07, 0.46, 0.03), M.twine, [0, 0.12, 0]);
    add(g, rbox(0.07, 0.7, 0.46, 0.03), M.twine, [-0.3, -0.06, 0]);
    add(g, ball(0.06), M.twine, [-0.3, 0.12, 0.24]);
    redCross(g, M, 0.3, [0.12, -0.16, 0.22]);
  },
  // 精製藥包：酒紅色翻蓋小皮包，黃銅滾邊與圓扣，側邊露出繃帶捲和剪刀
  kit_fine: (g, M) => {
    add(g, rbox(1.08, 0.76, 0.42, 0.17), M.leather, [0, -0.12, 0]);
    // 翻蓋：上緣藏在包頂裡，下緣是圓弧；後面大一圈的黃銅片就是滾邊
    const flap = (w, top, side, dip) => {
      const pts = [[-w, top]];
      for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; pts.push([-w * Math.cos(a), side - dip * Math.sin(a)]); }
      return [...pts, [w, top]];
    };
    add(g, rbox(1.18, 0.3, 0.64, 0.14), M.wineLeather, [0, 0.21, 0]);
    add(g, slab(flap(0.55, 0.2, 0.03, 0.31), 0.04), M.brass, [0, 0, 0.235]);
    add(g, slab(flap(0.505, 0.2, 0.045, 0.275), 0.06), M.wineLeather, [0, 0, 0.255]);
    add(g, cyl(0.225, 0.06, 0.225, 32), M.brass, [0, -0.06, 0.3], [HALF]);
    add(g, cyl(0.18, 0.04, 0.18, 32), M.linen, [0, -0.06, 0.33], [HALF]);
    redCross(g, M, 0.25, [0, -0.06, 0.355]);
    // 從包口露出來的東西
    add(g, cyl(0.13, 0.34, 0.13, 28), M.linen, [-0.27, 0.42, -0.04], [0, 0, HALF]);
    add(g, cyl(0.05, 0.36, 0.05, 20), M.linenShade, [-0.27, 0.42, -0.04], [0, 0, HALF]);
    for (const x of [0.17, 0.37]) add(g, ring(0.085, 0.028), M.steel, [x, 0.52, -0.02]);
    for (const s of [-1, 1]) add(g, rbox(0.045, 0.2, 0.04, 0.01), M.steel, [0.27 + s * 0.05, 0.38, -0.02], [0, 0, s * 0.35]);
  },
  // 皮革藥包：橫長的翻蓋皮包，兩條扣帶
  kit_leather: (g, M) => {
    add(g, rbox(1.8, 0.78, 0.46, 0.12), M.leather, [0, -0.05, 0]);
    add(g, rbox(1.84, 0.44, 0.52, 0.1), M.darkLeather, [0, 0.17, 0]);
    for (const x of [-0.6, 0.6]) {
      add(g, rbox(0.14, 0.62, 0.05, 0.02), M.leather, [x, 0.04, 0.27]);
      add(g, rbox(0.2, 0.16, 0.05, 0.02), M.brass, [x, -0.1, 0.3]);
    }
    add(g, cyl(0.24, 0.04, 0.24, 32), M.linen, [0, 0.06, 0.27], [HALF]);
    redCross(g, M, 0.3, [0, 0.06, 0.295]);
  },
  // 戰地捲包：捲起來的長布包，三條皮帶，兩端露出一圈圈布
  kit_roll: (g, M) => {
    add(g, cyl(0.36, 2.7, 0.36, 36), M.linen, [], [0, 0, HALF]);
    for (const s of [-1, 1]) {
      add(g, cyl(0.3, 0.06, 0.3, 32), M.linenShade, [s * 1.36, 0, 0], [0, 0, HALF]);
      for (const r of [0.1, 0.2]) add(g, ring(r, 0.02), M.twine, [s * 1.4, 0, 0], [0, HALF]);
    }
    for (const x of [-0.95, 0.95]) {
      add(g, cyl(0.385, 0.18, 0.385, 36), M.leather, [x, 0, 0], [0, 0, HALF]);
      add(g, rbox(0.24, 0.2, 0.05, 0.02), M.brass, [x, 0, 0.39]);
    }
    add(g, rbox(0.62, 0.5, 0.06, 0.05), M.leather, [0, 0, 0.35]);
    redCross(g, M, 0.34, [0, 0, 0.39]);
  },
  // 軍醫藥箱：鐵角木箱，提把與鎖扣
  kit_chest: (g, M) => {
    add(g, rbox(1.4, 0.8, 0.7, 0.04), M.oak, [0, -0.2, 0]);
    add(g, rbox(1.44, 0.34, 0.74, 0.06), M.walnut, [0, 0.38, 0]);
    add(g, rbox(1.42, 0.05, 0.72, 0.01), M.hole, [0, 0.2, 0]);
    for (const x of [-0.65, 0.65]) for (const y of [-0.54, 0.48]) add(g, rbox(0.2, 0.2, 0.78, 0.03), M.iron, [x, y, 0]);
    for (const x of [-0.42, 0.42]) add(g, rbox(0.12, 0.26, 0.05, 0.02), M.brass, [x, 0.2, 0.37]);
    add(g, new THREE.TorusGeometry(0.24, 0.045, 10, 28, Math.PI), M.leather, [0, 0.54, 0]);
    add(g, rbox(0.54, 0.54, 0.03, 0.02), M.linen, [0, -0.2, 0.355]);
    redCross(g, M, 0.4, [0, -0.2, 0.375]);
  },

  // ---------- 藥水（同一種試管，只有顏色不同） ----------
  potion_revive: potionTube('revive'),
  potion_regen: potionTube('regen'),
  potion_iron: potionTube('ironskin'),
  potion_haste: potionTube('haste'),
  potion_focus: potionTube('focus'),

  // ---------- 容器 ----------
  // 雜物箱：釘鐵邊的敞口木箱，裡面露出布捲、油燈和木料
  box_junk: (g, M) => {
    for (const z of [-0.42, 0.42]) for (let i = 0; i < 3; i++) add(g, rbox(1.3, 0.26, 0.07, 0.015), i % 2 ? M.walnut : M.oak, [0, -0.3 + i * 0.275, z]);
    for (const x of [-0.62, 0.62]) for (let i = 0; i < 3; i++) add(g, rbox(0.07, 0.26, 0.8, 0.015), i % 2 ? M.walnut : M.oak, [x, -0.3 + i * 0.275, 0]);
    add(g, rbox(1.2, 0.08, 0.8, 0.01), M.walnut, [0, -0.4, 0]);
    add(g, rbox(1.16, 0.05, 0.76, 0.01), M.hole, [0, 0.12, 0]);
    for (const x of [-0.62, 0.62]) for (const z of [-0.42, 0.42]) add(g, rbox(0.15, 0.88, 0.13, 0.02), M.iron, [x, -0.02, z]);
    for (const x of [-0.62, 0.62]) for (const y of [-0.3, 0, 0.26]) add(g, ball(0.028), M.steel, [x, y, 0.49]);
    add(g, rbox(0.34, 0.16, 0.03, 0.01), M.paper, [0, -0.02, 0.465]);
    add(g, cyl(0.15, 0.5), M.linen, [-0.3, 0.3, -0.05], [0, 0.3, HALF]);
    add(g, cyl(0.12, 0.3, 0.09), M.brass, [0.16, 0.34, 0.05]);
    add(g, ring(0.09, 0.018), M.brass, [0.16, 0.56, 0.05]);
    add(g, rbox(0.1, 0.7, 0.1, 0.01), M.pale, [0.42, 0.34, -0.15], [0.2, 0, -0.35]);
  },

  // 藥水盒：掀蓋小木盒，露出三管藥水
  box_potion: (g, M) => {
    add(g, rbox(1, 0.42, 0.6, 0.04), M.walnut, [0, -0.25, 0]);
    add(g, rbox(0.9, 0.03, 0.5, 0.01), M.linen, [0, -0.03, 0]);
    add(g, rbox(1, 0.56, 0.1, 0.04), M.walnut, [0, 0.22, -0.32], [-0.2]);
    add(g, rbox(0.86, 0.42, 0.03, 0.01), M.linen, [0, 0.22, -0.26], [-0.2]);
    [-0.28, 0, 0.28].forEach((x, i) => {
      const t = new THREE.Group();
      testTube(t, M, liquid(['revive', 'focus', 'regen'][i]), 0.075, 0.5);
      t.position.set(x, 0.14, 0.02);
      g.add(t);
    });
    for (const x of [-0.45, 0.45]) add(g, rbox(0.12, 0.12, 0.64, 0.02), M.brass, [x, -0.42, 0]);
    add(g, rbox(0.16, 0.16, 0.04, 0.02), M.brass, [0, -0.16, 0.31]);
  },
  // 銀片包：攤開的皮包，插著三片銀片
  box_silver: (g, M) => {
    add(g, rbox(1, 0.9, 0.08, 0.05), M.darkLeather, [0, 0, -0.05]);
    [-0.29, 0, 0.29].forEach((x, i) => {
      add(g, rbox(0.23, 0.42, 0.04, 0.03), M.steel, [x, 0.12, 0.03]);
      add(g, ring(0.055, 0.014), i === 1 ? M.lens : M.mithril, [x, 0.2, 0.055]);
    });
    add(g, rbox(0.96, 0.42, 0.09, 0.04), M.leather, [0, -0.21, 0.05]);
    for (const x of [-0.145, 0.145]) add(g, rbox(0.014, 0.36, 0.01, 0.004), M.twine, [x, -0.21, 0.1]);
    add(g, rbox(0.98, 0.035, 0.1, 0.01), M.twine, [0, 0, 0.05]);
    add(g, ball(0.045), M.brass, [0, -0.32, 0.1]);
  },
  // 檔案夾：皮面文件夾，露出紙頁，皮繩綁緊
  box_folder: (g, M) => {
    const b = new THREE.Group();
    add(b, rbox(0.8, 1, 0.05, 0.03), M.darkLeather, [0, 0, -0.08]);
    add(b, rbox(0.74, 0.94, 0.05, 0.01), M.paper, [0.05, 0.05, -0.03], [0, 0, -0.05]);
    add(b, rbox(0.74, 0.94, 0.04, 0.01), M.linen, [0.03, 0.01, 0.01]);
    add(b, rbox(0.8, 0.94, 0.05, 0.03), M.leather, [-0.02, -0.04, 0.06]);
    add(b, rbox(0.05, 0.96, 0.21, 0.01), M.twine, [0.2, -0.03, 0]);
    add(b, rbox(0.4, 0.2, 0.02, 0.01), M.paper, [-0.14, 0.18, 0.09]);
    add(b, cyl(0.08, 0.04, 0.07), M.red, [0.2, -0.08, 0.12], [HALF]);
    b.rotation.z = -0.12;
    g.add(b);
  },
  // 鑰匙串：大鐵環掛三把鑰匙
  box_keys: (g, M) => {
    add(g, ring(0.3, 0.035), M.iron, [0, 0.24, 0]);
    [[-0.5, M.brass, 0.95], [0, M.steel, 1.05], [0.5, M.dark, 0.9]].forEach(([a, mt, s], i) => {
      const k = new THREE.Group();
      add(k, ring(0.1, 0.03), mt, [0, -0.08, 0]);
      add(k, cyl(0.032, 0.46), mt, [0, -0.4, 0]);
      add(k, rbox(0.14, 0.05, 0.05, 0.01), mt, [0.08, -0.58, 0]);
      add(k, rbox(0.1, 0.05, 0.05, 0.01), mt, [0.07, -0.47, 0]);
      k.position.set(Math.sin(a) * 0.28, 0.24 - Math.cos(a) * 0.28 + 0.08, (i - 1) * 0.06);
      k.rotation.z = a * 0.8;
      k.scale.setScalar(s);
      g.add(k);
    });
  },
  key_hunter: (g, M) => keyShape(g, M, M.steel, [0.32, 0.14, 0.24], 'scope'),
  key_leon: (g, M) => keyShape(g, M, M.gold, [0.32, 0.22, 0.32], 'flame'),
  token_witch: (g, M) => tokenPlate(g, M, M.ruby, true),
  key_smuggler: (g, M) => keyShape(g, M, M.leaf, [0.2, 0.34, 0.12], 'moon'),
  key_castle: (g, M) => keyShape(g, M, M.steel, [0.22, 0.38, 0.22], 'tower'),
  key_fisher: (g, M) => keyShape(g, M, M.brass, [0.24, 0.24, 0.36], 'fish'),
  key_vestry: (g, M) => keyShape(g, M, M.brass, [0.36, 0.16, 0.26], 'cross'),
  key_merchant: (g, M) => keyShape(g, M, M.brass, [0.26, 0.12, 0.34], 'scales'),
  key_miner: (g, M) => keyShape(g, M, M.iron, [0.34, 0.24], 'pick'),
  key_villager: (g, M) => keyShape(g, M, M.brass, [0.2, 0.3], 'wheat'),
  key_resident: (g, M) => keyShape(g, M, M.steel, [0.3, 0.14], 'house'),
  key_station: (g, M) => keyShape(g, M, M.brass, [0.32, 0.32], 'horseshoe'),
  key_town: (g, M) => keyShape(g, M, M.iron, [0.28, 0.16], 'trefoil'),
  key_mason: (g, M) => keyShape(g, M, M.stone, [0.3], 'block'),
  key_ranger: (g, M) => keyShape(g, M, M.oak, [0.16, 0.28], 'pine'),
  key_test_copper: (g, M) => keyShape(g, M, M.brass, [0.3, 0.2, 0.3]),
  key_test_iron: (g, M) => keyShape(g, M, M.iron, [0.26, 0.3]),
  key_test_rusty: (g, M) => keyShape(g, M, M.leaf, [0.18]),
  token_test: (g, M) => tokenPlate(g, M, M.ruby),
  // 手提箱：橫長皮箱、黃銅包角、提把
  box_case: (g, M) => {
    add(g, rbox(1.7, 0.76, 0.4, 0.06), M.leather, [0, -0.08, 0]);
    add(g, rbox(1.72, 0.03, 0.42, 0.01), M.darkLeather, [0, 0.08, 0]);
    for (const x of [-0.5, 0.5]) {
      add(g, rbox(0.12, 0.78, 0.43, 0.02), M.darkLeather, [x, -0.08, 0]);
      add(g, rbox(0.15, 0.17, 0.05, 0.02), M.brass, [x, 0.06, 0.22]);
      add(g, cyl(0.035, 0.12), M.brass, [Math.sign(x) * 0.22, 0.34, 0]);
    }
    for (const x of [-0.8, 0.8]) for (const y of [-0.41, 0.25]) add(g, rbox(0.16, 0.16, 0.44, 0.03), M.brass, [x, y, 0]);
    add(g, rbox(0.54, 0.08, 0.11, 0.04), M.darkLeather, [0, 0.42, 0]);
  },
  // 鑰匙手提箱：方正的硬殼箱，鐵框包邊，正面一塊鑰匙形的黃銅牌
  box_keycase: (g, M) => {
    add(g, rbox(1.36, 1.02, 0.42, 0.07), M.darkLeather, [0, -0.08, 0]);
    add(g, rbox(1.38, 0.035, 0.44, 0.01), M.hole, [0, 0.2, 0]);
    for (const x of [-0.6, 0.6]) for (const y of [-0.52, 0.36]) add(g, rbox(0.2, 0.2, 0.46, 0.04), M.steel, [x, y, 0]);
    for (const x of [-0.4, 0.4]) {
      add(g, rbox(0.16, 0.2, 0.05, 0.02), M.brass, [x, 0.2, 0.22]);
      add(g, cyl(0.035, 0.12), M.steel, [x * 0.6, 0.46, 0]);
    }
    add(g, rbox(0.58, 0.09, 0.13, 0.04), M.leather, [0, 0.54, 0]);
    add(g, ring(0.12, 0.04), M.brass, [-0.2, -0.18, 0.23]);
    add(g, rbox(0.42, 0.065, 0.05, 0.015), M.brass, [0.12, -0.18, 0.23]);
    for (const [x, h] of [[0.2, 0.15], [0.3, 0.19]]) add(g, rbox(0.055, h, 0.05, 0.01), M.brass, [x, -0.18 - h / 2, 0.23]);
  },
  // 改裝配件箱：掀蓋的橫長工具箱，絨布襯裡嵌著瞄具、槍管和準星環
  box_mods: (g, M) => {
    add(g, rbox(1.7, 0.4, 0.9, 0.05), M.walnut, [0, -0.36, 0]);
    add(g, rbox(1.56, 0.04, 0.76, 0.01), M.darkLeather, [0, -0.15, 0]);
    add(g, rbox(1.7, 0.86, 0.12, 0.05), M.walnut, [0, 0.26, -0.5], [-0.16]);
    add(g, rbox(1.54, 0.7, 0.04, 0.01), M.darkLeather, [0, 0.27, -0.43], [-0.16]);
    for (const x of [-0.79, 0.79]) for (const z of [-0.39, 0.39]) add(g, rbox(0.18, 0.44, 0.18, 0.03), M.iron, [x, -0.36, z]);
    add(g, cyl(0.1, 0.78), M.brass, [-0.3, 0.42, -0.36], [0, 0, HALF]);
    for (const x of [-0.7, 0.1]) add(g, cyl(0.14, 0.12), M.brass, [x, 0.42, -0.36], [0, 0, HALF]);
    add(g, ring(0.15, 0.035), M.steel, [0.5, 0.34, -0.36]);
    add(g, ball(0.035), M.ruby, [0.5, 0.34, -0.36]);
    add(g, cyl(0.07, 1), M.steel, [-0.1, 0.1, -0.36], [0, 0, HALF]);
    add(g, rbox(0.5, 0.16, 0.2, 0.05), M.oak, [-0.42, -0.06, 0.08]);
    add(g, cyl(0.13, 0.4), M.iron, [0.35, -0.04, 0.08], [0, 0, HALF]);
    for (const x of [-0.45, 0.45]) add(g, rbox(0.16, 0.18, 0.05, 0.02), M.brass, [x, -0.24, 0.46]);
  },
  // 彈藥箱：包鐵條的敞口木箱，一邊堆鉛丸、一邊插弩矢
  box_ammo: (g, M) => {
    add(g, rbox(1.2, 0.72, 0.84, 0.04), M.oak, [0, -0.2, 0]);
    add(g, rbox(1.06, 0.03, 0.7, 0.01), M.hole, [0, 0.165, 0]);
    for (const x of [-0.42, 0.42]) add(g, rbox(0.14, 0.76, 0.88, 0.02), M.iron, [x, -0.2, 0]);
    for (const z of [-0.4, 0.4]) add(g, rbox(1.24, 0.09, 0.08, 0.02), M.iron, [0, 0.16, z]);
    for (const x of [-0.42, -0.21, 0]) for (const z of [-0.2, 0, 0.2]) add(g, ball(0.115), M.steel, [x, 0.2, z]);
    for (const x of [-0.31, -0.1]) for (const z of [-0.1, 0.1]) add(g, ball(0.115), M.steel, [x, 0.35, z]);
    for (const x of [0.2, 0.33, 0.46]) for (const z of [-0.18, 0.12]) {
      add(g, cyl(0.03, 0.5), M.pale, [x, 0.36, z]);
      add(g, cyl(0.001, 0.2, 0.07), M.dark, [x, 0.7, z]);
    }
    add(g, rbox(0.36, 0.26, 0.03, 0.02), M.brass, [0, -0.22, 0.43]);
    for (const x of [-0.09, 0, 0.09]) add(g, ball(0.035), M.hole, [x, -0.22, 0.45]);
  },
  // 武器箱：灰黑漆、掀蓋的加長木箱，蓋子裡架著長槍和長劍
  box_weapons: (g, M) => {
    add(g, rbox(3.6, 0.44, 0.8, 0.05), M.blackWood, [0, -0.35, 0]);
    add(g, rbox(3.46, 0.04, 0.66, 0.01), M.blackLining, [0, -0.12, 0]);
    add(g, rbox(3.6, 0.74, 0.12, 0.05), M.blackWood, [0, 0.24, -0.45], [-0.16]);
    add(g, rbox(3.44, 0.6, 0.04, 0.01), M.blackLining, [0, 0.25, -0.38], [-0.16]);
    for (const x of [-1.72, 1.72]) {
      for (const z of [-0.34, 0.34]) add(g, rbox(0.2, 0.48, 0.18, 0.03), M.dark, [x, -0.35, z]);
      add(g, rbox(0.2, 0.78, 0.16, 0.03), M.dark, [x, 0.24, -0.45], [-0.16]);
    }
    // 長槍：槍托、槍身、槍管、槍機
    add(g, rbox(0.6, 0.18, 0.1, 0.05), M.walnut, [-1.2, 0.38, -0.33], [0, 0, 0.1]);
    add(g, rbox(1.5, 0.1, 0.1, 0.03), M.walnut, [-0.2, 0.42, -0.33]);
    add(g, cyl(0.04, 2.3), M.steel, [0.25, 0.5, -0.34], [0, 0, HALF]);
    add(g, rbox(0.18, 0.12, 0.13, 0.02), M.brass, [-0.75, 0.48, -0.31]);
    // 長劍：握把、護手、劍身
    add(g, cyl(0.045, 0.4), M.leather, [-1.2, 0.14, -0.3], [0, 0, HALF]);
    add(g, ball(0.075), M.brass, [-1.42, 0.14, -0.3]);
    add(g, rbox(0.08, 0.28, 0.1, 0.02), M.brass, [-0.97, 0.14, -0.3]);
    add(g, rbox(2.1, 0.11, 0.05, 0.02), M.steel, [0.1, 0.14, -0.3]);
    for (const x of [-1, 1]) add(g, rbox(0.2, 0.18, 0.05, 0.02), M.steel, [x, -0.22, 0.41]);
    add(g, rbox(0.6, 0.07, 0.08, 0.03), M.iron, [0, -0.34, 0.43]);
  },
  // 行囊箱：深褐皮面的掀蓋衣箱，兩條皮帶扣環，蓋子裡掛著一個小行囊
  box_packs: (g, M) => {
    add(g, rbox(1.8, 0.62, 1, 0.07), M.darkLeather, [0, -0.36, 0]);
    add(g, rbox(1.64, 0.03, 0.84, 0.01), M.hole, [0, -0.045, 0]);
    add(g, rbox(1.8, 1.08, 0.14, 0.07), M.darkLeather, [0, 0.42, -0.56], [-0.14]);
    add(g, rbox(1.62, 0.9, 0.04, 0.02), M.linenShade, [0, 0.43, -0.48], [-0.14]);
    for (const x of [-0.84, 0.84]) for (const z of [-0.44, 0.44]) add(g, rbox(0.17, 0.17, 0.17, 0.04), M.brass, [x, -0.6, z]);
    for (const x of [-0.5, 0.5]) {
      add(g, rbox(0.15, 0.66, 1.04, 0.03), M.leather, [x, -0.36, 0]);
      add(g, rbox(0.23, 0.18, 0.05, 0.02), M.brass, [x, -0.24, 0.53]);
      add(g, rbox(0.11, 0.08, 0.06, 0.01), M.darkLeather, [x, -0.24, 0.54]);
    }
    add(g, rbox(0.42, 0.08, 0.1, 0.03), M.leather, [0, -0.34, 0.54]);
    // 掛著的行囊：袋身、翻蓋、扣帶、提環、側袋
    add(g, ring(0.12, 0.03), M.leather, [0, 0.82, -0.42]);
    add(g, rbox(0.72, 0.66, 0.3, 0.12), M.oak, [0, 0.42, -0.28]);
    add(g, rbox(0.76, 0.34, 0.33, 0.1), M.leather, [0, 0.62, -0.27]);
    for (const x of [-0.19, 0.19]) {
      add(g, rbox(0.07, 0.42, 0.03, 0.01), M.darkLeather, [x, 0.46, -0.09]);
      add(g, rbox(0.12, 0.09, 0.03, 0.01), M.brass, [x, 0.36, -0.07]);
    }
    // 箱裡露出的捲毯
    for (const [x, m] of [[-0.42, M.red], [0.42, M.linen]]) add(g, cyl(0.15, 0.6), m, [x, 0.02, 0.12], [0, 0, HALF]);
  },
  // 帽子架：十字腳的木立柱，三層橫桿各掛一頂，頂端再戴一頂三角帽
  box_hats: (g, M) => {
    for (const a of [0, HALF]) add(g, rbox(1.3, 0.12, 0.16, 0.04), M.walnut, [0, -1.72, 0], [0, a + Math.PI / 4]);
    add(g, cyl(0.17, 0.16, 0.1), M.walnut, [0, -1.6, 0]);
    add(g, cyl(0.075, 3.2), M.oak, [0, -0.1, 0]);
    for (const y of [-0.62, 0.22, 1.02]) {
      add(g, cyl(0.045, 1.24), M.oak, [0, y, 0.06], [0, 0, HALF]);
      add(g, ball(0.11), M.brass, [0, y, 0.06]);
      for (const x of [-0.62, 0.62]) add(g, ball(0.07), M.brass, [x, y, 0.06]);
    }
    // 帽身是半球，brim 帽簷半徑（0 = 沒有）
    const hat = (x, y, mt, band, brim) => {
      add(g, lathe([[0.31, 0], [0.31, 0.12], [0.26, 0.28], [0.14, 0.38], [0, 0.4]]), mt, [x, y, 0.14]);
      add(g, cyl(0.325, 0.08), band, [x, y + 0.05, 0.14]);
      if (brim) add(g, cyl(brim, 0.045, brim), mt, [x, y, 0.14]);
    };
    hat(-0.45, 0.98, M.darkLeather, M.brass, 0.46);
    hat(0.45, 0.98, M.steel, M.dark, 0);
    hat(-0.45, 0.18, M.iron, M.brass, 0.4);
    hat(0.45, 0.18, M.leather, M.linen, 0);
    hat(-0.45, -0.66, M.linenShade, M.red, 0.44);
    hat(0.45, -0.66, M.brass, M.dark, 0);
    // 頂端的三角帽
    add(g, lathe([[0.3, 0], [0.28, 0.2], [0.18, 0.32], [0, 0.35]]), M.blackWood, [0, 1.56, 0.04]);
    add(g, slab([[-0.62, 0.2], [0, -0.1], [0.62, 0.2], [0.34, 0.16], [0, 0.1], [-0.34, 0.16]], 0.5), M.blackWood, [0, 1.52, -0.12]);
    add(g, slab([[-0.62, 0.25], [0, -0.03], [0.62, 0.25], [0.62, 0.18], [0, -0.11], [-0.62, 0.18]], 0.06), M.red, [0, 1.52, 0.4]);
  },
  // 衣櫃：高大的胡桃木雙門櫃，門往兩側打開，橫桿上掛著皮甲、紅外套與鋼甲
  box_wardrobe: (g, M) => {
    add(g, rbox(1.5, 3.3, 0.1, 0.03), M.walnut, [0, 0, -0.42]);
    for (const x of [-0.73, 0.73]) add(g, rbox(0.12, 3.3, 0.9, 0.03), M.walnut, [x, 0, 0]);
    add(g, rbox(1.36, 3.1, 0.03, 0.01), M.hole, [0, 0, -0.35]);
    for (const y of [-1.12, -1.6, 1.58]) add(g, rbox(1.5, 0.12, 0.9, 0.03), M.walnut, [0, y, 0]);
    add(g, rbox(1.74, 0.16, 1.02, 0.05), M.oak, [0, 1.72, 0]);
    add(g, slab([[-0.62, 0], [0.62, 0], [0.4, 0.14], [0, 0.26], [-0.4, 0.14]], 0.12), M.oak, [0, 1.8, 0.36]);
    add(g, ball(0.08), M.brass, [0, 1.92, 0.5]);
    for (const x of [-0.66, 0.66]) for (const z of [-0.34, 0.34]) add(g, rbox(0.2, 0.2, 0.2, 0.05), M.oak, [x, -1.76, z]);
    // 底層抽屜
    add(g, rbox(1.3, 0.34, 0.08, 0.03), M.oak, [0, -1.36, 0.42]);
    for (const x of [-0.35, 0.35]) add(g, ball(0.055), M.brass, [x, -1.36, 0.49]);
    // 打開的門
    for (const s of [-1, 1]) {
      add(g, rbox(0.62, 2.6, 0.08, 0.03), M.walnut, [s * 0.98, 0.23, 0.66], [0, -s * 1.02]);
      add(g, rbox(0.4, 2.2, 0.1, 0.03), M.oak, [s * 0.98, 0.23, 0.66], [0, -s * 1.02]);
    }
    // 橫桿與掛著的衣服
    add(g, cyl(0.035, 1.36), M.brass, [0, 1.3, 0.05], [0, 0, HALF]);
    const coat = (x, mt, trim, low) => {
      add(g, ring(0.07, 0.016), M.steel, [x, 1.3, 0.05], [0, HALF]);
      add(g, slab([[-0.09, 1.16], [0.09, 1.16], [0.22, 1.02], [0.2, 0.3], [0.23, low], [-0.23, low], [-0.2, 0.3], [-0.22, 1.02]], 0.3, { bevel: 0.03 }), mt, [x, 0, -0.05]);
      add(g, rbox(0.42, 0.09, 0.34, 0.02), trim, [x, 0.34, 0.1]);
      add(g, rbox(0.035, 1.02 - low, 0.03, 0.01), trim, [x, 0.56 + low / 2, 0.29]);
    };
    coat(-0.44, M.leather, M.brass, -0.4);
    coat(0, M.red, M.edge, -0.8);
    coat(0.44, M.steel, M.dark, -0.25);
  },
  // 貼身鐵匣：同一個匣型，材質依等級不同；錫匣較窄、沒有包帶，黃銅匣較長
  vault_tin: (g, M) => vaultBox(g, M, { body: M.tin, trim: M.dark, lock: M.iron, w: 0.8, straps: [] }),
  vault_brass: (g, M) => vaultBox(g, M, { body: M.brass, trim: M.darkLeather, lock: M.dark, w: 1.7, straps: [-0.55, 0.55] }),
  vault_iron: (g, M) => vaultBox(g, M, { body: M.iron, trim: M.dark, lock: M.brass }),
  vault_steel: (g, M) => vaultBox(g, M, { body: M.steel, trim: M.brass, lock: M.dark }),
  vault_silver: (g, M) => {
    vaultBox(g, M, { body: M.mithril, trim: M.gold, lock: M.gold });
    add(g, ball(0.06), M.lens, [0, 0.3, 0.38]);
  },

  // ---------- 雜物（其他的在 junkItemModels.js）----------
  nails: (g, M) => {
    for (const [x, y, z, a, s] of [[-0.12, 0, 0, 0.55, 1], [0.12, 0.02, 0.1, -0.5, 1], [0, -0.04, 0.2, 0.05, 0.9]]) {
      const n = new THREE.Group();
      add(n, cyl(0.032, 0.6, 0.04, 8), M.iron);
      add(n, cyl(0.032, 0.16, 0, 8), M.iron, [0, -0.38], [Math.PI]);
      add(n, cyl(0.1, 0.05, 0.085, 8), M.steel, [0, 0.32]);
      n.position.set(x, y, z);
      n.rotation.z = a;
      n.scale.setScalar(s);
      g.add(n);
    }
  },
  // 皮革：攤開的整張獸皮
  leather: (g, M) => {
    const half = [[0, 0.46], [0.12, 0.4], [0.2, 0.3], [0.42, 0.42], [0.47, 0.3], [0.3, 0.12], [0.27, -0.08], [0.33, -0.22], [0.48, -0.36], [0.4, -0.46], [0.18, -0.34], [0.05, -0.38]];
    const pts = [...half, [0, -0.5], ...half.slice(1).reverse().map(([x, y]) => [-x, y])];
    add(g, slab(pts, 0.03, { smooth: true }), M.leather);
    add(g, rbox(0.025, 0.62, 0.02, 0.008), M.darkLeather, [0, -0.02, 0.03]);
  },
  // 菸草：一把乾菸葉，葉柄用麻繩綁起
  tobacco: (g, M) => {
    const leaf = [[0, -0.3], [0.05, -0.16], [0.15, 0.05], [0.14, 0.26], [0, 0.5], [-0.14, 0.26], [-0.15, 0.05], [-0.05, -0.16]];
    [[-0.75, 0], [0.75, 0.02], [-0.38, 0.05], [0.38, 0.07], [0, 0.1]].forEach(([a, z], i) => {
      const l = new THREE.Group();
      add(l, slab(leaf, 0.015, { bevel: 0.008, smooth: true }), i % 2 ? M.leafDark : M.leaf, [0, 0.3]);
      add(l, cyl(0.012, 0.66, 0.006, 6), M.twine, [0, 0.34, 0.02]);
      l.position.set(0, -0.3, z);
      l.rotation.z = a;
      g.add(l);
    });
    add(g, cyl(0.07, 0.3, 0.09), M.leafDark, [0, -0.38, 0.06]);
    for (const y of [-0.3, -0.34, -0.38]) add(g, ring(0.09, 0.022), M.twine, [0, y, 0.06], [HALF]);
  },
  candles: (g, M) => {
    for (const [x, z, h] of [[-0.21, 0, 0.62], [0.21, 0, 0.5], [0, 0.14, 0.8]]) {
      add(g, cyl(0.105, h), M.wax, [x, h / 2 - 0.4, z]);
      add(g, ball(0.03), M.wax, [x + 0.08, h - 0.47, z + 0.08]).scale.y = 2.4;
      add(g, cyl(0.013, 0.1, 0.013, 6), M.hole, [x, h - 0.36, z]);
    }
    add(g, rope([[-0.33, -0.15, 0], [-0.2, -0.15, 0.13], [0, -0.16, 0.26], [0.2, -0.15, 0.13], [0.33, -0.15, 0], [0, -0.15, -0.12]], 0.022, true), M.red);
  },
  // 黃銅油燈：矮胖油壺、玻璃燈罩、側邊提把
  lamp: (g, M) => {
    add(g, lathe([[0, -0.48], [0.27, -0.48], [0.27, -0.43], [0.12, -0.38], [0.12, -0.33], [0.28, -0.24], [0.28, -0.12], [0.14, -0.03], [0.14, 0.03], [0, 0.03]]), M.brass);
    add(g, ball(0.075), M.flame, [0, 0.14]).scale.y = 1.7;
    add(g, ball(0.035), M.flameCore, [0, 0.12, 0.06]).scale.y = 1.6;
    add(g, lathe([[0.12, 0.02], [0.19, 0.14], [0.17, 0.27], [0.1, 0.4], [0.1, 0.52]]), M.glass);
    add(g, ring(0.1, 0.014), M.brass, [0, 0.52], [HALF]);
    add(g, ring(0.12, 0.026), M.brass, [0.35, -0.18]);
  },
  pocketwatch: (g, M) => {
    add(g, cyl(0.36, 0.1, 0.36, 40), M.gold, [], [HALF]);
    add(g, ring(0.34, 0.04), M.gold, [0, 0, 0.05]);
    add(g, new THREE.CircleGeometry(0.31, 40), M.dial, [0, 0, 0.065]);
    add(g, cyl(0.045, 0.1), M.gold, [0, 0.42]);
    add(g, ring(0.085, 0.022), M.gold, [0, 0.53]);
    for (let i = 0; i < 6; i++) add(g, ring(0.045, 0.014), M.brass, [0.11 + i * 0.066, 0.56 - i * i * 0.012, 0], [0, i % 2 ? 1.1 : 0.2, -0.3]);
  },
  // 密函：羊皮紙信封＋紅色封蠟
  letter: (g, M) => {
    add(g, rbox(0.95, 0.64, 0.04, 0.015), M.paper);
    add(g, slab([[-0.46, 0.3], [0, -0.05], [0.46, 0.3]], 0.012, { bevel: 0.006 }), M.paper, [0, 0, 0.032]);
    for (const s of [-1, 1]) {
      add(g, cyl(0.009, 0.58), M.paperEdge, [s * 0.23, 0.125, 0.045], [0, 0, s * -0.92]);
      add(g, cyl(0.006, 0.52), M.paperEdge, [s * 0.25, -0.17, 0.024], [0, 0, s * 0.95]);
    }
    add(g, cyl(0.13, 0.04, 0.115, 14), M.red, [0, -0.04, 0.06], [HALF]);
    add(g, ring(0.07, 0.014), M.red, [0, -0.04, 0.085]);
    return tilt(g, 0.12);
  },
  // 紅寶石：八角切面，桌面朝向鏡頭
  ruby: (g, M) => {
    add(g, cyl(0.42, 0.18, 0.26, 8), M.ruby, [0, 0.09]);
    add(g, cyl(0.02, 0.42, 0.42, 8), M.ruby, [0, -0.21]);
    // 切面的稜線：桌面、腰圍各一圈，中間以斜線相連
    const at = (r, y, i) => new THREE.Vector3(Math.sin(i * Math.PI / 4) * r, y, Math.cos(i * Math.PI / 4) * r);
    for (let i = 0; i < 8; i++) {
      for (const [a, b] of [[at(0.26, 0.18, i), at(0.26, 0.18, i + 1)], [at(0.42, 0, i), at(0.42, 0, i + 1)], [at(0.26, 0.18, i), at(0.42, 0, i)], [at(0.42, 0, i), at(0.02, -0.42, i)]]) {
        add(g, new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.006, 5), M.rubyEdge);
      }
    }
    return tilt(g, -0.12, 0.45);
  },
  gold: (g, M) => {
    const bar = slab([[-0.24, -0.13], [0.24, -0.13], [0.16, 0.13], [-0.16, 0.13]], 0.86, { bevel: 0.02 });
    add(g, bar, M.gold);
    add(g, rbox(0.17, 0.02, 0.44, 0.008), M.brass, [0, 0.152, 0]);
    g.rotation.y = 0.95;
    const out = new THREE.Group();
    out.rotation.x = 0.25;
    out.add(g);
    return out;
  },

  // ---------- 任務物品 ----------
  // 徵稅名冊：厚皮面帳本，黃銅包角，封面烙一個紅圈
  q_ledger: (g, M) => {
    add(g, rbox(0.72, 0.94, 0.05, 0.02), M.darkLeather, [0, 0, 0.1]);
    add(g, rbox(0.72, 0.94, 0.05, 0.02), M.darkLeather, [0, 0, -0.1]);
    add(g, rbox(0.66, 0.88, 0.16, 0.01), M.linen, [0.02, 0, 0]);
    add(g, cyl(0.12, 0.94), M.darkLeather, [-0.35, 0, 0]);
    for (const y of [-0.41, 0.41]) add(g, rbox(0.13, 0.13, 0.07, 0.01), M.brass, [0.31, y, 0.1]);
    add(g, ring(0.17, 0.022), M.red, [0.04, 0.05, 0.13]);
    return tilt(g, 0.14, 0.3);
  },
  // 押運單：一張長單據，上頭幾行字，右下角一枚紅印
  q_waybill: (g, M) => {
    add(g, rbox(0.68, 0.96, 0.025, 0.01), M.paperEdge, [0.05, -0.03, -0.03], [0, 0, -0.07]);
    add(g, rbox(0.68, 0.96, 0.025, 0.01), M.paper);
    add(g, rbox(0.44, 0.05, 0.012, 0.004), M.dark, [0, 0.36, 0.015]);
    for (let i = 0; i < 5; i++) add(g, rbox(i % 2 ? 0.4 : 0.52, 0.022, 0.01, 0.004), M.paperEdge, [i % 2 ? -0.06 : 0, 0.22 - i * 0.11, 0.015]);
    add(g, cyl(0.1, 0.035, 0.09, 14), M.red, [0.17, -0.34, 0.025], [HALF]);
    return tilt(g, 0.1);
  },
  // 貨箱標籤：兩張疊在一起的厚紙牌，穿著麻繩
  q_tag: (g, M) => {
    const card = [[-0.27, -0.42], [0.27, -0.42], [0.27, 0.25], [0.13, 0.42], [-0.13, 0.42], [-0.27, 0.25]];
    add(g, slab(card, 0.03, { holes: [[0, 0.29, 0.05]] }), M.linenShade, [0.08, -0.03, -0.05], [0, 0, -0.24]);
    add(g, slab(card, 0.03, { holes: [[0, 0.29, 0.05]] }), M.paper);
    add(g, ring(0.065, 0.018), M.brass, [0, 0.29, 0.02]);
    add(g, ring(0.13, 0.016), M.twine, [0, 0.42, 0], [0, 0.9]);
    add(g, rbox(0.34, 0.2, 0.012, 0.004), M.blue, [0, -0.02, 0.025]);
    add(g, rbox(0.36, 0.024, 0.012, 0.004), M.dark, [0, -0.24, 0.025]);
    return tilt(g, 0.3);
  },
  // 藥包：紙包十字綁繩，貼一張門牌
  q_medpack: (g, M) => {
    add(g, rbox(0.72, 0.56, 0.3, 0.06), M.linen);
    add(g, rbox(0.06, 0.58, 0.32, 0.02), M.twine, [-0.12, 0, 0]);
    add(g, rbox(0.74, 0.06, 0.32, 0.02), M.twine, [0, 0.08, 0]);
    add(g, rbox(0.26, 0.18, 0.02, 0.005), M.paper, [0.18, -0.13, 0.155]);
    add(g, rbox(0.16, 0.025, 0.01, 0.004), M.dark, [0.18, -0.13, 0.17]);
    return tilt(g, 0.15, 0.35);
  },
  // 公文袋：深色皮袋，翻蓋上一枚黃銅釦，露出一角紙
  q_satchel: (g, M) => {
    add(g, rbox(0.7, 0.62, 0.05, 0.01), M.paper, [0.05, 0.14, -0.03], [0, 0, -0.06]);
    add(g, rbox(0.88, 0.66, 0.16, 0.04), M.leather, [0, -0.06, 0]);
    add(g, rbox(0.9, 0.34, 0.05, 0.03), M.darkLeather, [0, 0.11, 0.09]);
    add(g, rbox(0.14, 0.14, 0.05, 0.02), M.brass, [0, -0.04, 0.12]);
    add(g, ring(0.3, 0.025), M.darkLeather, [0, 0.27, -0.04]);
    return tilt(g, 0.1, 0.3);
  },
  // 火藥樣品：小紙筒，兩頭紮起來，中間一圈藍色封條
  q_powder: (g, M) => {
    add(g, cyl(0.2, 0.62), M.paper);
    for (const y of [-0.34, 0.34]) add(g, cyl(0.12, 0.08), M.paperEdge, [0, y]);
    for (const y of [-0.3, 0.3]) add(g, cyl(0.205, 0.04), M.twine, [0, y]);
    add(g, cyl(0.207, 0.16), M.blue);
    add(g, cyl(0.07, 0.03), M.red, [0, 0, 0.21], [HALF]);
    return tilt(g, -0.5, 0.2);
  },
  // 封好的木盒：扁木盒，綁繩，封蠟
  q_box: (g, M) => {
    add(g, rbox(0.86, 0.34, 0.56, 0.02), M.wood, [0, -0.05, 0]);
    add(g, rbox(0.9, 0.08, 0.6, 0.02), M.wood, [0, 0.16, 0]);
    add(g, rbox(0.06, 0.46, 0.63, 0.01), M.twine, [0, 0, 0]);
    add(g, cyl(0.09, 0.03), M.red, [0, 0.235, 0.05]);
    return tilt(g, 0.1, 0.5);
  },
  // 公會登記牌：掛繩的木牌，刻著兩行字，下緣燒黑
  q_nameplate: (g, M) => {
    add(g, slab([[-0.3, -0.42], [0.3, -0.42], [0.3, 0.28], [0.16, 0.42], [-0.16, 0.42], [-0.3, 0.28]], 0.09), M.wood);
    add(g, rbox(0.56, 0.16, 0.1, 0.02), M.dark, [0, -0.34, 0]);
    for (const [y, w] of [[0.08, 0.4], [-0.08, 0.3]]) add(g, rbox(w, 0.05, 0.02, 0.005), M.dark, [0, y, 0.05]);
    add(g, ring(0.13, 0.022), M.twine, [0, 0.46, 0]);
    return tilt(g, 0.16, 0.3);
  },
  // 一捆信：幾封疊在一起，用麻繩十字紮起來
  q_letters: (g, M) => {
    for (const [i, r] of [0.06, -0.05, 0.03, -0.02].entries()) add(g, rbox(0.92 - i * 0.03, 0.6, 0.07, 0.01), i % 2 ? M.paperEdge : M.paper, [0, 0, -0.12 + i * 0.08], [0, 0, r]);
    add(g, rbox(0.05, 0.64, 0.36, 0.01), M.twine, [0.06, 0, 0]);
    add(g, rbox(0.96, 0.05, 0.36, 0.01), M.twine, [0, 0.04, 0]);
    add(g, cyl(0.08, 0.03), M.red, [-0.24, -0.14, 0.16], [Math.PI / 2, 0, 0]);
    return tilt(g, 0.2, 0.4);
  },
  // 母親的信：單獨一封，綁著麻繩，紅色封蠟
  q_borderletter: (g, M) => {
    add(g, rbox(0.94, 0.62, 0.05, 0.01), M.paper);
    for (const s of [-1, 1]) add(g, rbox(0.54, 0.02, 0.01, 0.003), M.paperEdge, [s * 0.23, 0.14, 0.028], [0, 0, s * 0.62]);
    add(g, rbox(0.045, 0.66, 0.08, 0.01), M.twine, [0.27, 0, 0]);
    add(g, cyl(0.085, 0.03), M.red, [0, -0.02, 0.035], [Math.PI / 2, 0, 0]);
    return tilt(g, 0.2, 0.4);
  },
  // 奧托的問候信：信封，綠色封蠟壓著公會的章
  q_askletter: (g, M) => {
    add(g, rbox(0.94, 0.62, 0.05, 0.01), M.paper);
    for (const s of [-1, 1]) add(g, rbox(0.54, 0.02, 0.01, 0.003), M.paperEdge, [s * 0.23, 0.14, 0.028], [0, 0, s * 0.62]);
    add(g, cyl(0.1, 0.03), M.blue, [0, -0.02, 0.035], [HALF]);
    return tilt(g, 0.2, 0.4);
  },
  // 給獵人的信：麻布色的信封，用麻繩綁著
  q_huntletter: (g, M) => {
    add(g, rbox(0.9, 0.6, 0.06, 0.01), M.linen);
    add(g, rbox(0.045, 0.64, 0.09, 0.01), M.twine, [-0.2, 0, 0]);
    add(g, rbox(0.94, 0.045, 0.09, 0.01), M.twine, [0, 0.06, 0]);
    add(g, slab([[0, -0.15], [0.09, 0], [0, 0.17], [-0.09, 0]], 0.02), M.dark, [0.18, -0.1, 0.04], [0, 0, -0.5]);
    return tilt(g, 0.2, 0.4);
  },
  // 發證存根：一疊窄紙條，左邊用夾板釘住
  q_stubs: (g, M) => {
    for (const [i, r] of [0.05, -0.04, 0.03, -0.02, 0].entries()) add(g, rbox(0.86, 0.34, 0.03, 0.005), i % 2 ? M.paperEdge : M.paper, [0.04, 0, -0.1 + i * 0.05], [0, 0, r]);
    add(g, rbox(0.12, 0.42, 0.34, 0.02), M.wood, [-0.4, 0, 0]);
    add(g, rbox(0.34, 0.03, 0.01, 0.003), M.dark, [0.08, 0.06, 0.118]);
    add(g, cyl(0.07, 0.02), M.red, [0.34, -0.04, 0.118], [HALF]);
    return tilt(g, 0.25, 0.3);
  },
  // 付款單：一張對折過的單據，一行一行的數字，最後一行畫了線
  q_payslip: (g, M) => {
    add(g, rbox(0.66, 0.9, 0.025, 0.01), M.paper);
    add(g, rbox(0.66, 0.012, 0.012, 0.003), M.paperEdge, [0, 0.06, 0.014]);
    for (let i = 0; i < 5; i++) {
      add(g, rbox(0.28, 0.024, 0.01, 0.004), M.dark, [-0.13, 0.33 - i * 0.12, 0.015]);
      add(g, rbox(0.1, 0.024, 0.01, 0.004), M.dark, [0.2, 0.33 - i * 0.12, 0.015]);
    }
    add(g, rbox(0.46, 0.03, 0.01, 0.004), M.red, [0, -0.32, 0.015]);
    return tilt(g, 0.1, 0.25);
  },
  // 一箱槍機：敞開的小木箱，油紙裡露出幾支槍機
  q_gunlocks: (g, M) => {
    add(g, rbox(0.96, 0.08, 0.62, 0.02), M.wood, [0, -0.2, 0]);
    for (const z of [-0.29, 0.29]) add(g, rbox(0.96, 0.36, 0.05, 0.01), M.wood, [0, -0.04, z]);
    for (const x of [-0.46, 0.46]) add(g, rbox(0.05, 0.36, 0.62, 0.01), M.wood, [x, -0.04, 0]);
    add(g, rbox(0.84, 0.2, 0.5, 0.03), M.paperEdge, [0, -0.04, 0]);
    for (const x of [-0.26, 0, 0.26]) { add(g, rbox(0.12, 0.1, 0.4, 0.02), M.steel, [x, 0.1, 0]); add(g, cyl(0.045, 0.2), M.iron, [x, 0.2, 0.08], [0.5, 0, 0]); }
    return tilt(g, 0.45, 0.5);
  },
  // 一箱藥材：敞開的小木箱，塞著一束束草藥和一瓶藥水
  q_herbs: (g, M) => {
    add(g, rbox(0.96, 0.08, 0.62, 0.02), M.wood, [0, -0.24, 0]);
    for (const z of [-0.29, 0.29]) add(g, rbox(0.96, 0.4, 0.05, 0.01), M.wood, [0, -0.06, z]);
    for (const x of [-0.46, 0.46]) add(g, rbox(0.05, 0.4, 0.62, 0.01), M.wood, [x, -0.06, 0]);
    add(g, rbox(0.84, 0.2, 0.5, 0.03), M.linen, [0, -0.06, 0]);
    for (const [x, r] of [[-0.3, 0.14], [-0.06, -0.08]]) {
      add(g, cyl(0.1, 0.34), M.leafDark, [x, 0.18, 0], [0, 0, r]);
      add(g, cyl(0.13, 0.12), M.leaf, [x - r * 0.18, 0.34, 0], [0, 0, r]);
      add(g, cyl(0.107, 0.05), M.twine, [x, 0.17, 0], [0, 0, r]);
    }
    add(g, cyl(0.1, 0.26), M.potion, [0.26, 0.16, 0]);
    add(g, cyl(0.045, 0.12), M.twine, [0.26, 0.34, 0]);
    return tilt(g, 0.35, 0.45);
  },
  // 一箱樣品煙火：敞開的小木箱，立著三支彩色紙筒，箱子前面貼著紙條
  q_fireworks: (g, M) => {
    add(g, rbox(0.96, 0.08, 0.62, 0.02), M.wood, [0, -0.28, 0]);
    for (const z of [-0.29, 0.29]) add(g, rbox(0.96, 0.4, 0.05, 0.01), M.wood, [0, -0.1, z]);
    for (const x of [-0.46, 0.46]) add(g, rbox(0.05, 0.4, 0.62, 0.01), M.wood, [x, -0.1, 0]);
    for (const [x, h, m] of [[-0.27, 0.6, M.red], [0, 0.72, M.blue], [0.27, 0.56, M.red]]) {
      add(g, cyl(0.11, h), m, [x, h / 2 - 0.24, 0]);
      add(g, cyl(0.114, 0.07), M.gold, [x, h - 0.32, 0]);
      add(g, cyl(0.02, 0.14), M.twine, [x, h - 0.18, 0]);
    }
    add(g, rbox(0.4, 0.22, 0.02, 0.005), M.paper, [0.1, -0.1, 0.32], [0, 0, 0.06]);
    for (const y of [-0.06, -0.13]) add(g, rbox(0.26, 0.025, 0.01, 0.004), M.dark, [0.1, y, 0.333], [0, 0, 0.06]);
    return tilt(g, 0.25, 0.4);
  },
  // 抵押的銀片：刻著花紋的銀片，用麻線綁著當鋪標籤
  q_pawn: (g, M) => {
    add(g, slab([[-0.26, -0.4], [0.26, -0.4], [0.32, -0.32], [0.32, 0.32], [0.26, 0.4], [-0.26, 0.4], [-0.32, 0.32], [-0.32, -0.32]], 0.07), M.steel);
    add(g, ring(0.15, 0.02), M.iron, [0, 0.06, 0.045]);
    add(g, rbox(0.03, 0.5, 0.02, 0.005), M.iron, [0, 0, 0.045]);
    add(g, rbox(0.34, 0.24, 0.02, 0.01), M.paper, [0.3, -0.36, 0.08], [0, 0, -0.35]);
    add(g, rbox(0.02, 0.3, 0.02, 0.005), M.twine, [0.22, -0.18, 0.07], [0, 0, 0.4]);
    return tilt(g, 0.18, 0.25);
  },
  // 一束白花：幾枝野花用麻繩綁在一起
  q_flowers: (g, M) => {
    for (const [x, h, r] of [[-0.16, 0.2, 0.3], [0, 0.34, 0], [0.16, 0.22, -0.3], [-0.07, 0.06, 0.14], [0.09, 0.08, -0.16]]) {
      add(g, cyl(0.022, 0.62), M.leafDark, [x * 0.7, h - 0.34, 0], [0, 0, r * 0.7]);
      for (let i = 0; i < 5; i++) { const a = i * Math.PI * 0.4; add(g, rbox(0.1, 0.1, 0.04, 0.02), M.paper, [x * 1.4 + Math.cos(a) * 0.085, h + Math.sin(a) * 0.085, 0.05], [0, 0, a]); }
      add(g, cyl(0.045, 0.05), M.gold, [x * 1.4, h, 0.07], [HALF]);
    }
    add(g, cyl(0.11, 0.1), M.twine, [0, -0.3, 0]);
    return tilt(g, 0.1, 0.25);
  },
  // 一袋銀幣：束口的布袋，旁邊散著兩枚銀幣，掛一張紙條
  q_coinbag: (g, M) => {
    add(g, rbox(0.66, 0.52, 0.46, 0.18), M.linen, [0, -0.12, 0]);
    add(g, cyl(0.12, 0.14), M.twine, [0, 0.18, 0]);
    add(g, cyl(0.22, 0.14, 0.1), M.linenShade, [0, 0.3, 0]);
    add(g, rbox(0.22, 0.26, 0.02, 0.005), M.paper, [0.24, 0, 0.25], [0, 0, -0.2]);
    for (const [x, z] of [[-0.38, 0.2], [-0.24, 0.34]]) add(g, cyl(0.11, 0.035), M.steel, [x, -0.36, z]);
    return tilt(g, 0.35, 0.3);
  },
  // 開山炸藥：三支紅色紙筒綁在一起，一條短引信
  q_blastcharge: (g, M) => {
    for (const [x, z] of [[-0.15, 0], [0.15, 0], [0, 0.22]]) {
      add(g, cyl(0.14, 0.72), M.red, [x, -0.06, z]);
      add(g, cyl(0.1, 0.05), M.paperEdge, [x, 0.32, z]);
    }
    for (const y of [-0.26, 0.14]) add(g, rbox(0.62, 0.06, 0.5, 0.14), M.twine, [0, y, 0.08]);
    add(g, cyl(0.025, 0.24), M.dark, [0, 0.44, 0.2], [0, 0, 0.3]);
    return tilt(g, 0.25, 0.35);
  },
  // 鐵匣蓋：方形鐵板，四角鉚釘，中間一個鎖孔
  q_wagonkey: (g, M) => {
    add(g, rbox(0.14, 0.4, 0.05, 0.02), M.leather, [0.2, 0.3, -0.06], [0, 0, 0.5]);
    return keyShape(g, M, M.iron, [0.3, 0.18, 0.3], 'horseshoe');
  },
  // 青銅懷錶：比一般懷錶厚，錶圈一圈刻度，短針長針，長鏈子垂到下面
  q_bronzewatch: (g, M) => {
    add(g, cyl(0.37, 0.14, 0.37, 40), M.bronze, [], [HALF]);
    add(g, ring(0.34, 0.05), M.bronze, [0, 0, 0.07]);
    add(g, new THREE.CircleGeometry(0.3, 40), M.paper, [0, 0, 0.085]);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6;
      add(g, rbox(0.018, i % 3 ? 0.04 : 0.08, 0.01, 0.003), M.dark, [Math.sin(a) * 0.24, Math.cos(a) * 0.24, 0.092], [0, 0, -a]);
    }
    add(g, rbox(0.03, 0.15, 0.01, 0.003), M.dark, [0.055, 0.04, 0.1], [0, 0, -0.95]);
    add(g, rbox(0.02, 0.21, 0.01, 0.003), M.dark, [-0.05, 0.085, 0.104], [0, 0, 0.5]);
    add(g, cyl(0.05, 0.12), M.bronze, [0, 0.44]);
    add(g, ring(0.09, 0.024), M.bronze, [0, 0.56]);
    for (let i = 0; i < 11; i++) add(g, ring(0.048, 0.015), M.bronze, [0.12 + Math.sin(i * 0.3) * 0.42, 0.58 - i * 0.1, 0], [0, i % 2 ? 1.1 : 0.2, -0.3 - i * 0.12]);
  },
  q_boxlid: (g, M) => {
    add(g, slab([[-0.44, -0.34], [0.44, -0.34], [0.44, 0.34], [-0.44, 0.34]], 0.09, { holes: [[0, -0.06, 0.09]] }), M.iron);
    for (const y of [-0.3, 0.3]) add(g, rbox(0.9, 0.07, 0.12, 0.01), M.steel, [0, y, 0]);
    for (const x of [-0.37, 0.37]) for (const y of [-0.3, 0.3]) add(g, cyl(0.04, 0.16), M.brass, [x, y, 0], [HALF]);
    return tilt(g, 0.2, 0.35);
  },
  // 鎖圖：攤開的圖紙，畫著鎖孔與尺寸線
  q_lockplan: (g, M) => {
    add(g, rbox(0.94, 0.7, 0.025, 0.01), M.paper);
    for (const x of [-0.47, 0.47]) add(g, cyl(0.045, 0.72), M.paperEdge, [x, 0, 0.02]);
    add(g, ring(0.15, 0.014), M.blue, [-0.12, 0.06, 0.02]);
    add(g, rbox(0.05, 0.18, 0.012, 0.004), M.blue, [-0.12, -0.03, 0.02]);
    for (const [x, y, w] of [[0.24, 0.2, 0.26], [0.24, 0.1, 0.18], [0.24, 0, 0.24], [-0.12, -0.24, 0.42]]) add(g, rbox(w, 0.02, 0.012, 0.003), M.dark, [x, y, 0.02]);
    return tilt(g, 0.15, 0.3);
  },
  // 軍用火藥：帆布方包，綁帶上一枚紅色戳記
  q_armypowder: (g, M) => {
    add(g, rbox(0.68, 0.62, 0.34, 0.07), M.linenShade);
    add(g, rbox(0.7, 0.18, 0.37, 0.04), M.leather, [0, 0.2, 0]);
    for (const x of [-0.2, 0.2]) add(g, rbox(0.07, 0.64, 0.38, 0.02), M.darkLeather, [x, 0, 0]);
    add(g, cyl(0.1, 0.02), M.red, [0, -0.1, 0.175], [HALF]);
    return tilt(g, 0.15, 0.4);
  },
  // 禮拜堂的畫：木框小畫，綠色山坡上一間白色尖頂小屋
  q_painting: (g, M) => {
    add(g, rbox(0.84, 0.66, 0.04, 0.01), M.blue);
    add(g, rbox(0.84, 0.24, 0.02, 0.005), M.leaf, [0, -0.2, 0.025]);
    add(g, rbox(0.22, 0.22, 0.02, 0.004), M.paper, [0.04, -0.06, 0.04]);
    add(g, slab([[-0.15, 0], [0.15, 0], [0, 0.18]], 0.02), M.red, [0.04, 0.05, 0.04]);
    for (const y of [-0.35, 0.35]) add(g, rbox(0.98, 0.08, 0.1, 0.02), M.wood, [0, y, 0.01]);
    for (const x of [-0.45, 0.45]) add(g, rbox(0.08, 0.76, 0.1, 0.02), M.wood, [x, 0, 0.01]);
    return tilt(g, 0.08, 0.3);
  },
  // 裝船通行證：對折的硬紙，藍色緞帶橫過正面，中間壓一枚封蠟
  pass_ship: (g, M) => {
    add(g, rbox(0.62, 0.86, 0.03, 0.01), M.paperEdge, [0.04, -0.03, -0.04], [0, 0, -0.05]);
    add(g, rbox(0.62, 0.86, 0.03, 0.01), M.paper);
    add(g, rbox(0.4, 0.05, 0.012, 0.004), M.dark, [0, 0.31, 0.018]);
    for (let i = 0; i < 2; i++) add(g, rbox(0.46, 0.022, 0.01, 0.004), M.paperEdge, [0, 0.2 - i * 0.08, 0.018]);
    add(g, rbox(0.64, 0.13, 0.02, 0.005), M.blue, [0, -0.13, 0.02]);
    add(g, cyl(0.13, 0.05, 0.12, 14), M.red, [0, -0.13, 0.045], [HALF]);
    return tilt(g, 0.12);
  },
  // 稅務所的印：木柄銅座，印面一個紅圈
  q_seal: (g, M) => {
    add(g, cyl(0.09, 0.42, 0.13), M.wood, [0, 0.2, 0]);
    add(g, cyl(0.15, 0.08), M.wood, [0, 0.44, 0]);
    add(g, cyl(0.24, 0.14), M.brass, [0, -0.06, 0]);
    add(g, cyl(0.21, 0.04), M.red, [0, -0.15, 0]);
    return tilt(g, 0.35, 0.3);
  },
  // 沒有署名的銀片：打磨過的銀牌，中間一道刮痕
  q_token: (g, M) => {
    add(g, slab([[-0.26, -0.4], [0.26, -0.4], [0.32, -0.32], [0.32, 0.32], [0.26, 0.4], [-0.26, 0.4], [-0.32, 0.32], [-0.32, -0.32]], 0.07), M.steel);
    add(g, rbox(0.46, 0.62, 0.02, 0.01), M.edge, [0, 0, 0.045]);
    for (const [y, r] of [[0.08, 0.5], [0, 0.42], [-0.09, 0.55]]) add(g, rbox(0.36, 0.016, 0.01, 0.003), M.iron, [0, y, 0.058], [0, 0, r]);
    return tilt(g, 0.18, 0.25);
  },

  // ---------- 配件：火器 ----------
  mod_longbarrel: (g, M) => {
    add(g, cyl(0.075, 1.5, 0.055), M.iron);
    add(g, cyl(0.036, 0.02), M.hole, [0, 0.755]);
    for (const y of [-0.62, -0.1, 0.42]) add(g, cyl(0.09, 0.07), M.brass, [0, y]);
    add(g, rbox(0.025, 0.07, 0.06), M.brass, [0, 0.66, 0.07]);
    return tilt(g, -Math.PI / 4, 0.2);
  },
  // 截短槍管：粗短、斷口是新鋸開的亮面
  mod_shortbarrel: (g, M) => {
    add(g, cyl(0.17, 0.66, 0.155), M.iron);
    add(g, cyl(0.155, 0.03), M.edge, [0, 0.34]);
    add(g, cyl(0.09, 0.02), M.hole, [0, 0.352]);
    add(g, cyl(0.195, 0.12), M.brass, [0, -0.27]);
    return tilt(g, -Math.PI / 4, 0.6);
  },
  // 快裝機構：黃銅側板＋撥桿拉環
  mod_quickload: (g, M) => {
    lockBase(g, M, M.brass, M.steel);
    add(g, cyl(0.03, 0.26), M.steel, [0.26, -0.24, 0.08], [0, 0, 0.5]);
    add(g, ring(0.09, 0.028), M.steel, [0.36, -0.42, 0.08]);
  },
  // 重裝藥機構：黑鐵厚側板＋下方一管紅封條的加量火藥
  mod_heavycharge: (g, M) => {
    lockBase(g, M, M.dark, M.iron);
    add(g, cyl(0.13, 0.72), M.paper, [0, -0.33, 0.1], [0, 0, HALF]);
    for (const x of [-0.24, 0.24]) add(g, cyl(0.138, 0.09), M.red, [x, -0.33, 0.1], [0, 0, HALF]);
  },
  // 加重槍托：深色胡桃木、整片鐵托底與配重塊
  mod_heavystock: (g, M) => {
    add(g, slab([[-0.5, -0.4], [-0.5, 0.1], [-0.05, 0.12], [0.1, 0.05], [0.22, 0.12], [0.5, 0.14], [0.5, -0.06], [0.26, -0.08], [0.08, -0.2], [-0.02, -0.18], [-0.1, -0.14]], 0.18, { bevel: 0.03 }), M.walnut);
    add(g, rbox(0.1, 0.56, 0.27, 0.02), M.iron, [-0.55, -0.15]);
    add(g, cyl(0.1, 0.06), M.iron, [-0.28, -0.08, 0.12], [HALF]);
    add(g, ball(0.035), M.brass, [-0.28, -0.08, 0.15]);
    add(g, rbox(0.08, 0.27, 0.26, 0.02), M.iron, [0.47, 0.04]);
    return tilt(g, 0.35);
  },
  // 輕木槍托：淺色木料、中間挖空
  mod_lightstock: (g, M) => {
    add(g, slab([[-0.5, -0.36], [-0.5, 0.08], [-0.05, 0.1], [0.1, 0.04], [0.22, 0.1], [0.5, 0.12], [0.5, 0], [0.26, -0.03], [0.08, -0.17], [-0.02, -0.15], [-0.1, -0.12]], 0.1, { bevel: 0.02, holes: [[-0.37, -0.1, 0.095], [-0.17, -0.01, 0.06]] }), M.pale);
    add(g, rbox(0.035, 0.44, 0.15, 0.01), M.leather, [-0.53, -0.14]);
    return tilt(g, 0.35);
  },
  // 鐵托底：厚鐵托底板，兩顆銅釘固定在一截短木托上
  mod_ironbutt: (g, M) => {
    add(g, slab([[-0.2, -0.3], [-0.2, 0.3], [0.5, 0.14], [0.5, -0.1]], 0.2, { bevel: 0.03 }), M.walnut);
    add(g, rbox(0.2, 0.78, 0.34, 0.04), M.iron, [-0.3, 0]);
    add(g, rbox(0.12, 0.2, 0.36, 0.03), M.dark, [-0.38, 0.3]);
    add(g, rbox(0.12, 0.2, 0.36, 0.03), M.dark, [-0.38, -0.3]);
    for (const y of [-0.13, 0.13]) add(g, ball(0.04), M.brass, [-0.08, y, 0.12]);
    return tilt(g, 0.35);
  },
  // 刺刀：三角長刃、彎頸與套在槍口上的鐵筒
  mod_bayonet: (g, M) => {
    add(g, slab([[-0.2, -0.065], [-0.2, 0.065], [0.42, 0.045], [0.62, 0], [0.42, -0.045]], 0.05, { bevel: 0.018 }), M.steel);
    add(g, rbox(0.1, 0.22, 0.09, 0.02), M.iron, [-0.22, 0.07]);
    add(g, cyl(0.1, 0.36), M.iron, [-0.4, 0.2], [0, 0, HALF]);
    add(g, cyl(0.075, 0.37), M.hole, [-0.4, 0.2], [0, 0, HALF]);
    for (const x of [-0.56, -0.25]) add(g, cyl(0.115, 0.05), M.brass, [x, 0.2], [0, 0, HALF]);
    return tilt(g, 0.6);
  },
  // 悶音筒：包皮粗鋼筒，黃銅端箍，前端一個小孔
  mod_silencer: (g, M) => {
    add(g, cyl(0.2, 1.05), M.leather);
    for (const y of [-0.25, 0, 0.25]) add(g, cyl(0.212, 0.045), M.iron, [0, y]);
    for (const y of [-0.52, 0.52]) add(g, cyl(0.225, 0.1), M.brass, [0, y]);
    add(g, cyl(0.1, 0.02), M.hole, [0, 0.575]);
    return tilt(g, -0.7, 0.35);
  },
  // 防滑握把：彎握柄，整段纏粗繩，底下鐵柄帽
  mod_firmgrip: (g, M) => {
    add(g, slab([[-0.24, 0.42], [0.2, 0.42], [0.16, 0.12], [0.3, -0.4], [-0.08, -0.46], [-0.18, 0.02]], 0.22, { bevel: 0.05 }), M.walnut);
    for (let i = 0; i < 6; i++) add(g, rbox(0.42, 0.06, 0.36, 0.02), M.twine, [0.01 + Math.max(0, i - 2) * 0.03, 0.2 - i * 0.1], [0, 0, -0.16]);
    add(g, rbox(0.46, 0.12, 0.36, 0.04), M.iron, [0.11, -0.46], [0, 0, -0.16]);
    add(g, rbox(0.5, 0.1, 0.34, 0.03), M.iron, [-0.02, 0.44]);
    return g;
  },
  // 輕巧握把：細瘦的淺色握柄，中間鏤空，黃銅包邊
  mod_quickgrip: (g, M) => {
    add(g, slab([[-0.18, 0.42], [-0.03, 0.42], [-0.02, 0.02], [0.1, -0.44], [-0.05, -0.47], [-0.16, 0]], 0.16, { bevel: 0.03 }), M.linen);
    add(g, slab([[0.1, 0.42], [0.22, 0.42], [0.18, 0.1], [0.3, -0.38], [0.17, -0.42], [0.06, 0.06]], 0.16, { bevel: 0.03 }), M.linen);
    add(g, rbox(0.46, 0.09, 0.26, 0.03), M.brass, [0.02, 0.44]);
    add(g, rbox(0.42, 0.09, 0.26, 0.03), M.brass, [0.12, -0.44], [0, 0, 0.1]);
    return g;
  },
  // 鐵鐏：套在槍桿尾端的尖鐵腳，露出一截木桿
  mod_ferrule: (g, M) => {
    add(g, cyl(0.085, 0.6), M.walnut, [0, 0.52]);
    add(g, cyl(0.13, 0.42, 0.11), M.iron, [0, 0.1]);
    for (const y of [-0.1, 0.3]) add(g, cyl(0.155, 0.07), M.brass, [0, y]);
    add(g, cyl(0.13, 0.5, 0.02, 8), M.steel, [0, -0.38], [Math.PI]);
    return tilt(g);
  },
  mod_flaremuzzle: (g, M) => {
    add(g, lathe([[0.13, -0.45], [0.13, -0.1], [0.17, 0.08], [0.29, 0.24], [0.46, 0.33], [0.46, 0.37], [0.4, 0.36], [0.24, 0.24], [0.1, 0.05]], 32), M.brass);
    add(g, cyl(0.1, 0.02), M.hole, [0, 0.06]);
    add(g, cyl(0.16, 0.1), M.iron, [0, -0.4]);
    return tilt(g, -0.65, 0.75);
  },
  mod_chokemuzzle: (g, M) => {
    add(g, lathe([[0.27, -0.45], [0.27, -0.12], [0.24, 0.04], [0.15, 0.2], [0.13, 0.42], [0.085, 0.42], [0.085, 0.3]], 32), M.iron);
    add(g, cyl(0.086, 0.02), M.hole, [0, 0.39]);
    for (const y of [-0.38, -0.16]) add(g, cyl(0.29, 0.07), M.brass, [0, y]);
    return tilt(g, -0.65, 0.65);
  },

  // ---------- 配件：弓 ----------
  // 硬弦：深色粗弦緊緊盤成圈，銅扣束住
  mod_hardstring: (g, M) => {
    for (let i = 0; i < 4; i++) add(g, ring(0.26 + i * 0.052, 0.027), i % 2 ? M.darkLeather : M.dark, [0, 0, (i % 2) * 0.03]);
    for (const a of [0.8, 0.8 + Math.PI]) add(g, rbox(0.3, 0.11, 0.14), M.brass, [Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0.01], [0, 0, a]);
  },
  // 軟弦：淺色細弦繞成 8 字，中間用藍線綁起
  mod_softstring: (g, M) => {
    for (let k = 0; k < 4; k++) {
      const s = 1 - k * 0.14, pts = [];
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        pts.push([Math.sin(a) * 0.5 * s, Math.sin(a * 2) * 0.25 * s, Math.cos(a) * 0.05 + k * 0.012]);
      }
      add(g, rope(pts, 0.019, true), k % 2 ? M.twine : M.linen);
    }
    add(g, cyl(0.075, 0.12), M.blue, [0, 0, 0.03]);
    return tilt(g, 0.6);
  },
  // 穩定箭台：U 形叉架托住箭桿
  mod_steadyrest: (g, M) => {
    restPlate(g, M, M.walnut);
    add(g, rbox(0.1, 0.1, 0.24), M.iron, [0, -0.12, 0.02]);
    add(g, new THREE.TorusGeometry(0.17, 0.045, 10, 24, Math.PI), M.steel, [0, 0.06, 0.14], [0, 0.5, Math.PI]);
    for (const s of [-1, 1]) add(g, cyl(0.045, 0.16), M.leather, [s * 0.15, 0.13, 0.14 - s * 0.08]);
    arrowPiece(g, M, -0.03, 0.17);
  },
  // 扣弦箭台：扣環鎖住箭桿，上方有黃銅扳扣
  mod_holdrest: (g, M) => {
    restPlate(g, M, M.dark);
    add(g, ring(0.15, 0.045), M.steel, [0, 0, 0.12], [0, 0.6, 0]);
    arrowPiece(g, M, 0, 0.12);
    add(g, slab([[-0.05, 0.12], [0.06, 0.12], [0.1, 0.3], [0.3, 0.42], [0.26, 0.5], [0, 0.4]], 0.07), M.brass, [0, 0, 0.14]);
    add(g, ball(0.055), M.red, [0.29, 0.46, 0.14]);
  },

  // ---------- 配件：弩 ----------
  mod_steellimb: (g, M) => {
    add(g, slab([[-0.62, -0.24], [-0.36, 0.04], [0, 0.16], [0.36, 0.04], [0.62, -0.24], [0.56, -0.3], [0.32, -0.12], [0, -0.05], [-0.32, -0.12], [-0.56, -0.3]], 0.1, { smooth: true }), M.steel);
    add(g, rbox(0.2, 0.3, 0.2), M.dark, [0, 0.05]);
    for (const y of [-0.03, 0.13]) add(g, ball(0.035), M.brass, [0, y, 0.1]);
    for (const s of [-1, 1]) add(g, cyl(0.055, 0.16), M.brass, [s * 0.58, -0.27, 0], [HALF]);
    add(g, cyl(0.013, 1.16), M.linen, [0, -0.28], [0, 0, HALF]);
    return tilt(g, -0.5);
  },
  // 輕弩臂：細長的木弩臂，末端反曲、纏皮
  mod_lightlimb: (g, M) => {
    const line = [[-0.64, -0.1, 0], [-0.54, -0.2, 0], [-0.3, 0.0, 0], [0, 0.1, 0], [0.3, 0.0, 0], [0.54, -0.2, 0], [0.64, -0.1, 0]];
    add(g, rope(line, 0.042), M.pale);
    add(g, cyl(0.062, 0.2), M.leather, [0, 0.1], [0, 0, HALF]);
    for (const s of [-1, 1]) add(g, cyl(0.054, 0.09), M.blue, [s * 0.3, 0, 0], [0, 0, s * 0.95]);
    add(g, cyl(0.011, 1.12), M.linen, [0, -0.2], [0, 0, HALF]);
    return tilt(g, -0.5);
  },
  // 擴充弩匣：高大的胡桃木匣、兩道鐵箍
  mod_bigmag: (g, M) => {
    magazine(g, M, 0.52, 0.82, M.walnut, 4);
    for (const y of [-0.3, 0.02, 0.32]) add(g, rbox(0.56, 0.08, 0.34, 0.01), M.iron, [0, y]);
  },
  // 快拆弩匣：短匣、黃銅卡榫與皮拉帶
  mod_quickmag: (g, M) => {
    magazine(g, M, 0.5, 0.42, M.pale, 3);
    add(g, rbox(0.54, 0.07, 0.34, 0.01), M.brass, [0, 0.15]);
    add(g, rbox(0.1, 0.2, 0.05), M.brass, [0.12, 0.02, 0.17]);
    add(g, ring(0.13, 0.035), M.leather, [0, -0.3]);
  },
  mod_quadburst: (g, M) => burstBox(g, M, 4, M.brass),
  mod_twinburst: (g, M) => burstBox(g, M, 2, M.steel),

  // ---------- 配件：瞄具 ----------
  // 照門：直立鐵片，中央一個小孔
  mod_peepsight: (g, M) => {
    add(g, rbox(0.62, 0.12, 0.34, 0.02), M.dark, [0, -0.4]);
    add(g, slab([[-0.2, -0.36], [0.2, -0.36], [0.2, -0.16], [0.3, 0], [0.3, 0.24], [0.17, 0.4], [-0.17, 0.4], [-0.3, 0.24], [-0.3, 0], [-0.2, -0.16]], 0.08, { holes: [[0, 0.12, 0.1]] }), M.iron);
    add(g, ring(0.12, 0.024), M.brass, [0, 0.12, 0.06]);
    for (const x of [-0.24, 0.24]) add(g, ball(0.04), M.brass, [x, -0.34, 0.12]);
  },
  // 準星環：細圓環＋中央黃銅準珠
  mod_ringsight: (g, M) => {
    add(g, rbox(0.46, 0.1, 0.28, 0.02), M.dark, [0, -0.48]);
    add(g, cyl(0.045, 0.2), M.iron, [0, -0.36]);
    add(g, ring(0.35, 0.036), M.steel, [0, 0.1]);
    add(g, cyl(0.014, 0.35), M.steel, [0, -0.08]);
    for (const s of [-1, 1]) add(g, cyl(0.014, 0.16), M.steel, [s * 0.26, 0.1], [0, 0, HALF]);
    add(g, ball(0.06), M.brass, [0, 0.1]);
  },
  mod_brassscope: (g, M) => {
    add(g, cyl(0.12, 0.8), M.brass);
    add(g, cyl(0.12, 0.14, 0.18), M.brass, [0, 0.44]);
    add(g, cyl(0.18, 0.14), M.brass, [0, 0.57]);
    add(g, cyl(0.15, 0.02), M.lens, [0, 0.645]);
    add(g, ring(0.165, 0.022), M.brass, [0, 0.64], [HALF]);
    add(g, cyl(0.15, 0.18), M.darkLeather, [0, -0.44]);
    for (const y of [-0.2, 0.2]) {
      add(g, cyl(0.14, 0.07), M.dark, [0, y]);
      add(g, rbox(0.1, 0.07, 0.1, 0.01), M.dark, [0.16, y]);
    }
    add(g, rbox(0.06, 0.62, 0.14, 0.01), M.dark, [0.23, 0]);
    return tilt(g, -Math.PI / 4, 0.45);
  },

  // ---------- 配件：近戰 ----------
  // 重劍首：大顆鐵配重球、銅箍
  mod_heavypommel: (g, M) => {
    add(g, ball(0.34), M.iron, [0, -0.14]);
    add(g, ring(0.335, 0.035), M.brass, [0, -0.14], [HALF]);
    add(g, cyl(0.1, 0.08), M.brass, [0, -0.48]);
    add(g, cyl(0.15, 0.12, 0.11), M.brass, [0, 0.23]);
    add(g, cyl(0.085, 0.3), M.darkLeather, [0, 0.42]);
    return tilt(g, -0.5);
  },
  // 輕柄：細長纏皮握柄、小劍首
  mod_lightgrip: (g, M) => {
    add(g, lathe([[0, -0.4], [0.065, -0.4], [0.09, -0.1], [0.075, 0.2], [0.06, 0.4], [0, 0.4]]), M.leather);
    for (let i = 0; i < 7; i++) add(g, ring(0.083, 0.014), M.twine, [0, -0.32 + i * 0.1], [HALF + 0.3]);
    add(g, ball(0.09), M.steel, [0, -0.47]);
    add(g, cyl(0.1, 0.05), M.steel, [0, 0.42]);
    add(g, rbox(0.06, 0.16, 0.03, 0.01), M.iron, [0, 0.52]);
    return tilt(g);
  },
  // 磨刀石：粗細兩層的長石條，一端包皮當握把，石面有磨過的刀痕
  mod_honed: (g, M) => {
    add(g, rbox(0.36, 1.1, 0.12, 0.03), M.stone, [0, 0, 0.06]);
    add(g, rbox(0.36, 1.1, 0.1, 0.03), M.dark, [0, 0, -0.05]);
    add(g, rbox(0.41, 0.4, 0.28, 0.04), M.leather, [0, -0.38, 0]);
    for (const y of [-0.26, -0.48]) add(g, rbox(0.43, 0.045, 0.3, 0.015), M.twine, [0, y, 0]);
    for (const [y, w] of [[0.02, 0.2], [0.18, 0.26], [0.34, 0.18]]) add(g, rbox(w, 0.02, 0.01, 0.004), M.edge, [0, y, 0.121], [0, 0, 0.5]);
    return tilt(g, -Math.PI / 4, -0.25, -0.35);
  },
  // 鋸齒刃：一側是大鋸齒
  mod_serrated: (g, M) => {
    const pts = [[-0.13, -0.55], [0.08, -0.55]];
    for (let i = 0; i < 6; i++) pts.push([0.2, -0.46 + i * 0.14], [0.08, -0.41 + i * 0.14]);
    pts.push([-0.13, 0.66]);
    add(g, slab(pts, 0.035), M.steel);
    add(g, rbox(0.045, 0.8, 0.07, 0.01), M.dark, [-0.06, -0.08]);
    add(g, rbox(0.3, 0.09, 0.09, 0.02), M.red, [-0.02, -0.58]);
    return tilt(g);
  },
  mod_broadhead: (g, M) => {
    add(g, slab([[-0.05, -0.04], [-0.17, 0.04], [-0.25, 0.18], [-0.23, 0.36], [-0.13, 0.62], [0, 0.88], [0.13, 0.62], [0.23, 0.36], [0.25, 0.18], [0.17, 0.04], [0.05, -0.04]], 0.03, { bevel: 0.02 }), M.steel);
    add(g, cyl(0.045, 0.66, 0.008, 8), M.iron, [0, 0.3, 0.02]);
    socket(g, M);
    return tilt(g);
  },
  mod_needlehead: (g, M) => {
    add(g, cyl(0.075, 0.95, 0, 4), M.steel, [0, 0.45]);
    add(g, cyl(0.1, 0.06), M.brass, [0, -0.01]);
    socket(g, M);
    return tilt(g);
  },
};

export const hasMiscModel = (id) => Object.hasOwn(BUILDERS, id);

/** 醫療、雜物、任務物品、配件的圖示模型 */
export function makeMiscModel(id) {
  const g = new THREE.Group();
  return BUILDERS[id](g, mats()) || g;
}
