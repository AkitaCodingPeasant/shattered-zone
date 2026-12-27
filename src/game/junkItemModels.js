import * as THREE from 'three';
import { add, HALF, cyl, ball, ring, rbox, lathe, slab, rope, tilt } from './modelKit.js';

/**
 * 雜物的模型（資料在 data/junk.js），由 miscItemModels.js 併進 BUILDERS。
 * 1×2 的直立、2×1 與 3×1 的橫放，占滿自己的格子；1×1 的長條形東西斜放。
 */
/** 槌子、銼刀一類的木柄 */
const handle = (g, mt, r, h, y) => add(g, lathe([[0, -h / 2], [r, -h / 2], [r * 1.15, -h * 0.2], [r * 0.8, h * 0.2], [r * 0.85, h / 2], [0, h / 2]]), mt, [0, y]);
/** 細頸瓶：瓶身、軟木塞 */
function bottle(g, M, body, r, h) {
  add(g, lathe([[0, 0], [r, 0], [r, h * 0.55], [r * 0.35, h * 0.75], [r * 0.35, h], [0, h]]), body, [0, -h / 2]);
  add(g, cyl(r * 0.33, h * 0.12), M.oak, [0, h * 0.54]);
}
/** 束口小布袋，袋口露出 fill */
function pouch(g, M, cloth, fill) {
  add(g, lathe([[0, -0.42], [0.3, -0.42], [0.42, -0.2], [0.36, 0.12], [0.2, 0.26], [0.32, 0.42]]), cloth);
  add(g, ring(0.21, 0.035), M.red, [0, 0.25], [HALF]);
  add(g, ball(0.27), fill, [0, 0.38]).scale.y = 0.45;
}
/** 一塊金屬錠，長邊沿著 x */
const ingot = (g, mt, pos) => add(g, slab([[-0.2, -0.11], [0.2, -0.11], [0.13, 0.11], [-0.13, 0.11]], 1.2, { bevel: 0.02 }), mt, pos, [0, HALF, 0]);
/** 一堆碎晶塊 */
function lumps(g, mt) {
  for (const [x, y, z, r, a] of [[-0.24, -0.12, 0, 0.25, 0.4], [0.22, -0.14, 0.04, 0.27, 1.3], [0, 0.16, -0.02, 0.26, 2.2], [0.04, -0.2, 0.24, 0.18, 0.9], [0.32, 0.12, 0.05, 0.12, 0.2]]) {
    add(g, new THREE.DodecahedronGeometry(r, 0), mt, [x, y, z], [a, a * 1.7, a * 0.6]);
  }
}
const tinted = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

/** 槌頭在上、柄在下 */
const hammer = (g, M) => {
  handle(g, M.oak, 0.075, 1.25, -0.2);
  add(g, rbox(0.62, 0.26, 0.26, 0.04), M.iron, [0, 0.5]);
  add(g, rbox(0.1, 0.31, 0.31, 0.03), M.steel, [0.31, 0.5]);
};
const tongs = (g, M) => {
  for (const s of [-1, 1]) {
    add(g, rope([[s * 0.2, -0.85, 0], [s * 0.17, -0.3, 0], [0, 0.32, s * 0.04], [-s * 0.17, 0.55, 0], [-s * 0.04, 0.84, 0]], 0.05), M.iron);
    add(g, cyl(0.065, 0.42), M.darkLeather, [s * 0.19, -0.62], [0, 0, s * 0.03]);
  }
  add(g, cyl(0.09, 0.2), M.steel, [0, 0.32], [HALF]);
};
const wrench = (g, M) => {
  add(g, rbox(0.17, 1.15, 0.1, 0.04), M.steel, [0, -0.15]);
  add(g, slab([[-0.14, 0.32], [0.14, 0.32], [0.3, 0.56], [0.27, 0.86], [0.12, 0.86], [0.12, 0.62], [-0.12, 0.62], [-0.12, 0.86], [-0.27, 0.86], [-0.3, 0.56]], 0.12), M.steel);
  add(g, ring(0.13, 0.05), M.steel, [0, -0.78]);
};
/** 鋸子：鋸片往 +x，刃口朝下 */
const saw = (g, M, grip, blade) => {
  const pts = [[-0.45, 0.2], [0.95, 0.08], [0.95, -0.06]];
  for (let x = 0.88; x > -0.42; x -= 0.14) pts.push([x, -0.22 - (0.9 - x) * 0.03], [x - 0.07, -0.13 - (0.9 - x) * 0.03]);
  pts.push([-0.45, -0.2]);
  add(g, slab(pts, 0.03, { bevel: 0.006 }), blade);
  add(g, slab([[-1, 0.24], [-0.4, 0.26], [-0.38, -0.24], [-0.6, -0.3], [-0.95, -0.28]], 0.13, { holes: [[-0.7, -0.01, 0.12]], bevel: 0.03 }), grip);
  for (const y of [0.12, -0.12]) add(g, cyl(0.03, 0.18), M.brass, [-0.44, y], [HALF]);
};

export const JUNK_BUILDERS = {
  // ---------- 五金與木料 ----------
  iron_bar: (g, M) => { ingot(g, M.iron, [0, -0.1, 0.14]); ingot(g, M.dark, [0.05, 0.13, -0.08]); return tilt(g, 0, 0.25, -0.2); },
  gears: (g, M) => {
    const gear = (r, n, mt, pos) => {
      const pts = [];
      for (let i = 0; i < n; i++) for (const [da, k] of [[0, 0.78], [0.14, 1], [0.36, 1], [0.5, 0.78]]) {
        const a = ((i + da) / n) * Math.PI * 2;
        pts.push([Math.cos(a) * r * k, Math.sin(a) * r * k]);
      }
      add(g, slab(pts, 0.09, { holes: [[0, 0, r * 0.25]] }), mt, pos);
    };
    gear(0.36, 12, M.brass, [-0.12, 0.08, 0]);
    gear(0.24, 9, M.iron, [0.3, -0.2, 0.12]);
    gear(0.17, 8, M.brass, [-0.24, -0.36, 0.14]);
  },
  planks: (g, M) => {
    for (const [y, x, mt] of [[-0.3, 0.05, M.oak], [0, -0.06, M.pale], [0.3, 0.02, M.oak]]) add(g, rbox(2.9, 0.26, 0.1, 0.015), mt, [x, y]);
    for (const x of [-0.95, 0.95]) add(g, rope([[x, -0.47, 0], [x, 0, 0.1], [x, 0.47, 0], [x, 0, -0.1]], 0.03, true), M.twine);
  },

  // ---------- 工具 ----------
  tool_file: (g, M) => {
    handle(g, M.oak, 0.09, 0.42, -0.46);
    add(g, cyl(0.075, 0.06), M.brass, [0, -0.23]);
    add(g, slab([[-0.09, -0.2], [0.09, -0.2], [0.075, 0.55], [0, 0.68], [-0.075, 0.55]], 0.05), M.iron);
    for (let i = 0; i < 7; i++) add(g, rbox(0.13, 0.014, 0.01, 0.003), M.edge, [0, -0.1 + i * 0.09, 0.038], [0, 0, 0.5]);
    return tilt(g);
  },
  tool_chisel: (g, M) => {
    handle(g, M.walnut, 0.1, 0.46, -0.42);
    add(g, cyl(0.105, 0.05), M.brass, [0, -0.66]);
    add(g, slab([[-0.045, -0.2], [0.045, -0.2], [0.05, 0.15], [0.13, 0.3], [0.13, 0.62], [-0.13, 0.62], [-0.13, 0.3], [-0.05, 0.15]], 0.05), M.steel);
    add(g, rbox(0.26, 0.05, 0.05, 0.01), M.edge, [0, 0.62, 0.01]);
    return tilt(g);
  },
  tool_hammer: hammer,
  tool_tongs: tongs,
  tool_wrench: wrench,
  tool_saw: (g, M) => saw(g, M, M.oak, M.steel),
  tool_drill: (g, M) => {
    add(g, cyl(0.045, 0.62, 0.012, 8), M.steel, [0.72, 0], [0, 0, -HALF]);
    add(g, cyl(0.11, 0.2, 0.07), M.brass, [0.36, 0], [0, 0, -HALF]);
    add(g, rope([[0.28, 0, 0], [0.12, 0, 0], [0.06, 0.34, 0], [-0.4, 0.34, 0], [-0.46, 0, 0], [-0.62, 0, 0]], 0.045), M.iron);
    add(g, cyl(0.09, 0.34), M.oak, [-0.17, 0.34], [0, 0, HALF]);
    add(g, lathe([[0, 0], [0.19, 0], [0.22, 0.07], [0.12, 0.18], [0, 0.18]]), M.oak, [-0.62, 0], [0, 0, HALF]);
  },
  tool_caliper: (g, M) => {
    add(g, rbox(0.13, 1.2, 0.05, 0.01), M.brass);
    add(g, slab([[-0.06, 0.6], [0.44, 0.6], [0.4, 0.5], [0.2, 0.4], [-0.06, 0.4]], 0.05), M.brass);
    add(g, slab([[-0.1, 0.22], [0.44, 0.02], [0.4, 0.1], [0.1, 0.02], [0.1, -0.12], [-0.1, -0.12]], 0.08), M.gold);
    for (let i = 0; i < 6; i++) add(g, rbox(i % 2 ? 0.05 : 0.09, 0.014, 0.01, 0.003), M.hole, [0, -0.2 - i * 0.065, 0.03]);
    return tilt(g, -0.6);
  },
  // 工具組：打開的木箱，槌子、扳手、鉗子插在裡面
  toolkit: (g, M) => {
    add(g, rbox(1.5, 0.62, 0.62, 0.04), M.walnut, [0, -0.42]);
    for (const x of [-0.6, 0.6]) add(g, rbox(0.12, 0.66, 0.66, 0.02), M.brass, [x, -0.42]);
    add(g, rbox(1.3, 0.04, 0.5, 0.01), M.hole, [0, -0.1]);
    add(g, rbox(0.3, 0.2, 0.05, 0.02), M.brass, [0, -0.3, 0.32]);
    for (const [make, x, a, s] of [[hammer, -0.44, 0.16, 0.72], [wrench, 0, -0.04, 0.68], [tongs, 0.44, -0.16, 0.7]]) {
      const t = new THREE.Group();
      make(t, M);
      t.scale.setScalar(s);
      t.position.set(x, 0.3, 0);
      t.rotation.z = a;
      g.add(t);
    }
  },

  // ---------- 布料與日用 ----------
  cloth_bolt: (g, M) => {
    add(g, cyl(0.34, 1.5, 0.34, 32), M.blue, [], [0, 0, HALF]);
    for (const x of [-0.755, 0.755]) for (const r of [0.28, 0.2, 0.12]) add(g, ring(r, 0.018), M.linen, [x, 0], [0, HALF]);
    add(g, rbox(1.5, 0.05, 0.5, 0.02), M.blue, [0, -0.33, 0.22]);
    for (const x of [-0.4, 0.4]) add(g, ring(0.345, 0.025), M.twine, [x, 0], [0, HALF]);
    return tilt(g, 0, 0.15, -0.3);
  },
  salt: (g, M) => pouch(g, M, M.linen, M.edge),
  spirits: (g, M) => {
    bottle(g, M, tinted(0x4f6b35, { roughness: 0.2, metalness: 0.1 }), 0.33, 1.6);
    add(g, cyl(0.338, 0.42, 0.338, 32), M.paper, [0, -0.38]);
    add(g, slab([[-0.12, 0], [0, 0.14], [0.12, 0], [0, -0.14]], 0.01, { bevel: 0.004 }), M.red, [0, -0.38, 0.345]);
  },
  copperpot: (g, M) => {
    const copper = tinted(0xc0703c, { roughness: 0.32, metalness: 0.7 });
    add(g, lathe([[0, -0.4], [0.5, -0.4], [0.62, -0.25], [0.6, 0.22], [0.66, 0.28], [0.6, 0.3], [0.54, 0.22], [0.54, -0.2]], 36), copper);
    add(g, lathe([[0.62, 0.28], [0.4, 0.42], [0.08, 0.48], [0, 0.48]], 36), copper);
    add(g, ball(0.08), M.brass, [0, 0.54]);
    for (const s of [-1, 1]) add(g, new THREE.TorusGeometry(0.15, 0.035, 8, 20, Math.PI), M.brass, [s * 0.62, 0.05, 0], [0, 0, -s * HALF]);
  },

  // ---------- 藥材與醫療器具 ----------
  herbs: (g, M) => {
    const green = tinted(0x7c8f4c, { side: THREE.DoubleSide }), dry = tinted(0x9c9350, { side: THREE.DoubleSide });
    const leaf = [[0, 0], [0.09, 0.14], [0, 0.34], [-0.09, 0.14]];
    [-0.5, -0.25, 0, 0.25, 0.5].forEach((a, i) => {
      const s = new THREE.Group();
      add(s, cyl(0.018, 1.1), M.twine);
      for (let k = 0; k < 4; k++) add(s, slab(leaf, 0.012, { bevel: 0.006 }), (i + k) % 2 ? green : dry, [0, 0.02 + k * 0.13, 0.02], [0, 0, k % 2 ? 0.8 : -0.8]);
      s.position.set(a * 0.5, 0.05, i * 0.03);
      s.rotation.z = -a;
      g.add(s);
    });
    add(g, cyl(0.12, 0.12), M.red, [0, -0.2, 0.06]);
  },
  suture: (g, M) => {
    add(g, cyl(0.26, 0.5), M.linen, [-0.12, 0]);
    for (const y of [-0.28, 0.28]) add(g, cyl(0.33, 0.07), M.oak, [-0.12, y]);
    for (let i = 0; i < 5; i++) add(g, ring(0.262, 0.012), M.linenShade, [-0.12, -0.18 + i * 0.09], [HALF]);
    add(g, rope([[0.12, 0.1, 0.12], [0.3, -0.12, 0.2], [0.42, 0.12, 0.1], [0.4, 0.42, 0.05]], 0.014), M.linen);
    add(g, new THREE.TorusGeometry(0.24, 0.022, 8, 24, Math.PI * 0.9), M.steel, [0.24, 0.32, 0.2], [0, 0, -0.6]);
  },
  scalpel: (g, M) => {
    add(g, rbox(0.1, 0.8, 0.06, 0.02), M.steel, [0, -0.25]);
    for (let i = 0; i < 5; i++) add(g, rbox(0.11, 0.02, 0.07, 0.005), M.dark, [0, -0.1 - i * 0.06]);
    add(g, slab([[-0.05, 0.12], [0.05, 0.12], [0.11, 0.3], [0.08, 0.5], [-0.05, 0.68]], 0.02, { bevel: 0.01 }), M.edge);
    return tilt(g);
  },
  distiller: (g, M) => {
    add(g, ball(0.34), M.glass, [-0.1, -0.16]);
    add(g, ball(0.29), M.potion, [-0.1, -0.2]).scale.y = 0.7;
    add(g, lathe([[0.12, 0.1], [0.09, 0.42], [0.12, 0.46]]), M.glass, [-0.1, 0]);
    add(g, rope([[-0.1, 0.44, 0], [0.12, 0.58, 0], [0.38, 0.3, 0], [0.5, -0.06, 0]], 0.045), M.brass);
    add(g, ring(0.2, 0.03), M.brass, [-0.1, -0.48], [HALF]);
  },
  bonesaw: (g, M) => {
    add(g, rope([[-0.35, 0, 0], [-0.3, 0.32, 0], [0.8, 0.32, 0], [0.86, -0.08, 0]], 0.04), M.steel);
    const pts = [[-0.36, 0.02], [0.86, 0.02]];
    for (let i = 0; i < 14; i++) pts.push([0.86 - i * 0.087, -0.1], [0.82 - i * 0.087, -0.05]);
    add(g, slab(pts, 0.025, { bevel: 0.005 }), M.edge);
    const h = new THREE.Group();
    handle(h, M.hole, 0.1, 0.55, 0);
    h.rotation.z = HALF;
    h.position.set(-0.62, 0.02, 0);
    g.add(h);
  },
  // 醫師提包：開口框、提把、正面紅十字
  doctor_bag: (g, M) => {
    add(g, slab([[-0.75, -0.55], [0.75, -0.55], [0.66, 0.22], [0.5, 0.36], [-0.5, 0.36], [-0.66, 0.22]], 0.6, { bevel: 0.06 }), tinted(0x2c2420, { roughness: 0.55 }));
    add(g, rbox(1.1, 0.09, 0.2, 0.02), M.brass, [0, 0.42]);
    add(g, new THREE.TorusGeometry(0.28, 0.05, 10, 28, Math.PI), M.leather, [0, 0.44]);
    add(g, cyl(0.24, 0.03, 0.24, 32), M.linen, [0, -0.12, 0.37], [HALF]);
    for (const [w, h] of [[0.3, 0.1], [0.1, 0.3]]) add(g, rbox(w, h, 0.03, 0.01), M.red, [0, -0.12, 0.4]);
    for (const x of [-0.42, 0.42]) add(g, rbox(0.1, 0.2, 0.08, 0.02), M.brass, [x, 0.3, 0.32]);
  },

  // ---------- 火藥與油料 ----------
  sulfur: (g) => lumps(g, tinted(0xd8c23c, { flatShading: true })),
  saltpeter: (g, M) => {
    pouch(g, M, M.leather, M.linen);
    for (const [x, y, z] of [[-0.42, -0.4, 0.2], [0.42, -0.38, 0.22], [0.2, -0.42, 0.4]]) add(g, new THREE.DodecahedronGeometry(0.1, 0), M.linen, [x, y, z]);
  },
  lamp_oil: (g, M) => {
    add(g, cyl(0.42, 1.05, 0.42, 32), M.brass, [0, -0.2]);
    for (const y of [-0.7, 0.3]) add(g, ring(0.42, 0.03), M.iron, [0, y], [HALF]);
    add(g, cyl(0.42, 0.28, 0.12, 32), M.brass, [0, 0.46]);
    add(g, cyl(0.1, 0.2), M.iron, [0, 0.68]);
    add(g, rope([[-0.4, 0.34, 0], [-0.3, 0.86, 0], [0.3, 0.86, 0], [0.4, 0.34, 0]], 0.035), M.iron);
    add(g, ball(0.13), M.flame, [0, -0.24, 0.41]).scale.set(0.8, 1.4, 0.3);
  },
  powder_keg: (g, M) => {
    add(g, lathe([[0, -0.62], [0.46, -0.62], [0.58, -0.2], [0.58, 0.2], [0.46, 0.62], [0, 0.62]], 28), M.oak);
    for (const [y, r] of [[-0.5, 0.505], [-0.22, 0.585], [0.22, 0.585], [0.5, 0.505]]) add(g, ring(r, 0.035), M.iron, [0, y], [HALF]);
    add(g, cyl(0.1, 0.1), M.brass, [0, 0.66]);
    add(g, slab([[-0.18, -0.16], [0.18, -0.16], [0, 0.17]], 0.02), M.red, [0, 0, 0.59]);
  },

  // ---------- 符文材料 ----------
  blank_silver: (g, M) => {
    const card = [[-0.26, -0.4], [0.26, -0.4], [0.3, -0.34], [0.3, 0.34], [0.26, 0.4], [-0.26, 0.4], [-0.3, 0.34], [-0.3, -0.34]];
    add(g, slab(card, 0.045), M.iron, [0.13, -0.05, -0.08], [0, 0, -0.25]);
    add(g, slab(card, 0.045), M.steel);
    add(g, rbox(0.42, 0.62, 0.01, 0.004), M.edge, [0, 0, 0.035]);
    return tilt(g, 0.12);
  },
  rune_ink: (g, M) => {
    add(g, lathe([[0, -0.42], [0.38, -0.42], [0.42, -0.3], [0.34, 0.06], [0.15, 0.14], [0.15, 0.26], [0.2, 0.3], [0, 0.3]], 6), tinted(0x26335e, { roughness: 0.25, flatShading: true }));
    add(g, cyl(0.13, 0.16), M.oak, [0, 0.37]);
    add(g, slab([[-0.13, 0], [0, 0.19], [0.13, 0], [0, -0.19]], 0.02), M.lens, [0, -0.17, 0.35], [-0.15]);
    add(g, ring(0.16, 0.02), M.steel, [0, 0.17], [HALF]);
  },
  mithril_bar: (g, M) => { ingot(g, M.mithril, [0, 0, 0]); add(g, ball(0.06), M.lens, [0, 0.12, 0.02]); return tilt(g, 0, 0.45, -0.25); },

  // ---------- 文書與貴重品 ----------
  old_book: (g, M) => {
    const cover = tinted(0x6d2f2c);
    for (const z of [-0.14, 0.14]) add(g, rbox(0.86, 1.6, 0.06, 0.02), cover, [0, 0, z]);
    add(g, rbox(0.78, 1.5, 0.24, 0.01), M.linen, [0.03, 0, 0]);
    add(g, cyl(0.17, 1.6), cover, [-0.42, 0, 0]);
    for (const y of [-0.55, 0.55]) add(g, ring(0.175, 0.02), M.brass, [-0.42, y, 0], [HALF]);
    add(g, slab([[-0.2, 0], [0, 0.32], [0.2, 0], [0, -0.32]], 0.02), M.brass, [0.04, 0.1, 0.18]);
    return tilt(g, 0, 0.05, 0.25);
  },
  candlestick: (g, M) => {
    add(g, lathe([[0, -0.85], [0.4, -0.85], [0.4, -0.78], [0.14, -0.68], [0.08, -0.5], [0.14, -0.35], [0.07, -0.2], [0.07, 0.1], [0.13, 0.2], [0.26, 0.28], [0.26, 0.33], [0, 0.33]], 32), M.steel);
    add(g, cyl(0.1, 0.5), M.wax, [0, 0.56]);
    add(g, ball(0.06), M.flame, [0, 0.92]).scale.y = 1.8;
  },
  // 油畫：金框裡是夕陽下的海崖與城牆
  painting: (g, M) => {
    add(g, rbox(2.7, 1.7, 0.06, 0.02), tinted(0x7fa0b0));
    add(g, rbox(2.6, 0.6, 0.02, 0.005), tinted(0xe0a65c), [0, 0.02, 0.035]);
    add(g, rbox(2.6, 0.7, 0.02, 0.005), tinted(0x3a6573), [0, -0.46, 0.04]);
    add(g, slab([[-1.3, -0.8], [0.1, -0.8], [-0.15, -0.3], [-0.5, -0.05], [-1.3, 0.05]], 0.02, { bevel: 0.004 }), tinted(0x55603f), [0, 0, 0.055]);
    for (const [x, w, h] of [[-1.05, 0.34, 0.6], [-0.72, 0.4, 0.38], [-0.42, 0.24, 0.5]]) add(g, rbox(w, h, 0.02, 0.005), M.stone, [x, -0.02 + h / 2, 0.06]);
    add(g, cyl(0.16, 0.015, 0.16, 28), M.flameCore, [0.72, 0.1, 0.05], [HALF]);
    for (const s of [-1, 1]) {
      add(g, rbox(2.95, 0.2, 0.18, 0.05), M.gold, [0, s * 0.85, 0.03]);
      add(g, rbox(0.2, 1.9, 0.18, 0.05), M.gold, [s * 1.38, 0, 0.03]);
      for (const t of [-1, 1]) add(g, ball(0.16), M.brass, [s * 1.38, t * 0.85, 0.08]).scale.z = 0.6;
    }
  },
};
