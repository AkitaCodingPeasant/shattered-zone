import * as THREE from 'three';
import { brass, cord, cylinder, dome, fabric, fuse, material, mesh, onBody, plate, silver, slab, stud, wrap, y } from './bossGear.js';
import { lock, shapeSwept } from './chibiHair.js';

/**
 * 艾爾：藥水商人、奧薩托流亡後代。依設定集的形象圖：染黑的亂髮留著一綹白髮、藍眼、
 * 破爛的灰黑披風（兜帽堆在頸後）、棕色雙層背心、白襯衫與領巾，腰帶上插著三管藥水，
 * 拿一把刻著藍色符文的大劍。形象圖是 AI 生成的，髮型、武器與藥水依作者的更正。
 * 魔力的光用藍白色，紅光只屬於腥紅符文。
 */
const TAU = Math.PI * 2;
const cloak = material(0x5a514e, 0.98);
const cloakDark = material(0x423a39, 0.98);
const fray = material(0x8a6645, 0.98);
const coat = material(0x3f3430, 0.95);
const vest = material(0x6a503a, 0.94);
const lapel = material(0x97724a, 0.9);
const linen = material(0xe4dac6, 0.96);
const linenShade = material(0xc9bda6, 0.96);
const trousers = material(0x29262a, 0.96);
const leather = material(0x4a3024, 0.88);
const blade = material(0xdfe6ec, 0.24, 0.22);
const glass = material(0xb8c8cc, 0.2, 0.1);
const potion = material(0x3d8fb8, 0.3);
const bladeEdge = material(0xffffff, 0.14, 0.18);
const fuller = material(0xa9b5c2, 0.36, 0.28);
const guardSteel = material(0x56616f, 0.38, 0.4);
const gripWrap = material(0x232a3a, 0.85);
const runeGlow = material(0x0f6fe8, 0.3);
runeGlow.emissive.setHex(0x0a5cff);
runeGlow.emissiveIntensity = 0.9;
const cork = material(0xb08a5a, 0.95);
const hairBlack = material(0x242026, 0.84);
const hairWhite = material(0xf0eee8, 0.84);
const eyeBlue = material(0x2f86d6, 0.35);
const MANA = 0x3fa9ff;

/**
 * 劍身的截面，由護手到劍尖 [z, 半寬, 半厚, 血槽深度 0～1]。
 * 近護手處收窄，接著往兩側張開成倒鉤，中段微寬，最後收成長尖。
 */
const BLADE = [[0.13, 0.05, 0.026, 0], [0.27, 0.046, 0.026, 0], [0.3, 0.05, 0.027, 1], [0.335, 0.1, 0.028, 1], [0.43, 0.078, 0.027, 1], [0.8, 0.083, 0.025, 1], [1.14, 0.092, 0.023, 1], [1.24, 0.08, 0.021, 0], [1.52, 0, 0, 0]];
const GROOVE = 0.4;  // 血槽底的半寬占劍身半寬的比例
const FLOOR = 0.35;  // 血槽底的厚度占劍身厚度的比例
/** 稜角分明的劍身：刃口 → 斜刃 → 稜線 → 血槽，兩面對稱 */
function bladeBody() {
  // 半邊截面的點 [橫向比例, 厚度]，由刃口到中線
  const half = ([, w, t, deep]) => [[w, 0], [w * 0.68, t], [w * 0.5, t], [w * GROOVE, t * (1 - (1 - FLOOR) * deep)], [0, t * (1 - (1 - FLOOR) * deep)]];
  const strips = [[], [], [], []];
  for (let n = 1; n < BLADE.length; n++) {
    const a = half(BLADE[n - 1]), b = half(BLADE[n]), za = BLADE[n - 1][0], zb = BLADE[n][0];
    for (let k = 0; k < 4; k++) for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const at = ([x, h], z) => [x * sx, h * sy, z], quad = [at(a[k], za), at(a[k + 1], za), at(b[k + 1], zb), at(b[k], zb)];
      for (const t of sx * sy > 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]) strips[k].push(...quad[t]);
    }
  }
  return strips.map((pos, k) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return mesh(g, [bladeEdge, blade, fuller, fuller][k], 0, 0, 0);
  });
}

/**
 * 新月形的金屬件，躺在劍面上：center 圓心的 z、radius 中線半徑、thick 中央半寬、rise 稜線高、
 * reach 兩角各繞多遠（弧度）、dir 1 是兩角朝劍尖。外側亮、內側暗，中間一道稜線。
 */
function crescent(center, radius, thick, rise, reach, dir = 1, seg = 22) {
  const outer = [], inner = [];
  const at = (i, k) => { // k：1 外緣、0 稜線、-1 內緣
    const u = (i / seg) * 2 - 1, a = u * reach, left = 1 - Math.abs(u) ** 1.8, r = radius + k * thick * left;
    return [Math.sin(a) * r, k ? 0 : rise * (0.25 + 0.75 * left) * (left > 0 ? 1 : 0), center - dir * Math.cos(a) * r];
  };
  for (let i = 0; i < seg; i++) for (const k of [1, -1]) for (const sy of [-1, 1]) {
    const flip = ([x, h, z]) => [x, h * sy, z], quad = [at(i, 0), at(i, k), at(i + 1, k), at(i + 1, 0)].map(flip);
    for (const t of k * sy * dir > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) (k > 0 ? outer : inner).push(...quad[t]);
  }
  return [[outer, bladeEdge], [inner, guardSteel]].map(([pos, mat]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return mesh(g, mat, 0, 0, 0);
  });
}

/** 大劍：主手握點在原點，+z 是劍尖。新月護手抱住劍根，藍色符文嵌在兩面的血槽裡 */
function sword() {
  const g = new THREE.Group(), z = (part) => { part.rotation.x = Math.PI / 2; return part; };
  g.add(...bladeBody(), ...crescent(0.272, 0.172, 0.04, 0.042, 2.2), ...crescent(-0.335, 0.045, 0.02, 0.024, 2.3, -1),
    z(cylinder(0.022, 0.38, gripWrap, 0, 0, -0.08)), z(cylinder(0.034, 0.05, guardSteel, 0, 0, 0.085, 6)), z(cylinder(0.029, 0.03, guardSteel, 0, 0, -0.272, 6)));
  // 握柄的銀線
  for (const at of [-0.235, -0.18, -0.125, -0.07, 0.05]) g.add(z(cylinder(0.0245, 0.007, silver, 0, 0, at)));
  // 符文：每個字由幾筆直線組成 [x1, z1, x2, z2]
  const glyphs = [
    [[0, -1, 0, 1], [0, 0.2, 1, 1], [0, -0.3, -1, 0.5]], [[-1, -0.6, 0, 1], [0, 1, 1, -0.6], [-0.6, 0, 0.6, 0]], [[-0.7, -1, -0.7, 1], [-0.7, 1, 0.8, 0], [0.8, 0, -0.7, -0.5]],
    [[0, 1, 1, 0], [1, 0, 0, -1], [0, -1, -1, 0], [-1, 0, 0, 1]], [[0, -1, 0, 1], [-1, 0.9, 0, 0.1], [1, 0.9, 0, 0.1]], [[-0.8, 1, 0.8, 0.3], [0.8, 0.3, -0.8, -0.3], [-0.8, -0.3, 0.8, -1]],
  ];
  for (const side of [-1, 1]) glyphs.forEach((strokes, i) => {
    for (const [x1, z1, x2, z2] of strokes) {
      const dx = (x2 - x1) * 0.024, dz = (z2 - z1) * 0.045;
      const line = mesh(new THREE.BoxGeometry(0.0095, 0.005, Math.hypot(dx, dz) + 0.006), runeGlow, side * (x1 + x2) * 0.012, side * 0.0105, 0.44 + i * 0.128 + (z1 + z2) * 0.0225);
      line.rotation.y = Math.atan2(side * dx, dz);
      g.add(line);
    }
  });
  return fuse(g);
}

/** 小管藥水：管底在下，木塞朝 +y */
function vial() {
  const g = new THREE.Group();
  g.add(cylinder(0.02, 0.085, potion, 0, -0.02, 0, 10), mesh(new THREE.SphereGeometry(0.02, 10, 6), potion, 0, -0.0625, 0), cylinder(0.0205, 0.04, glass, 0, 0.042, 0, 10),
    mesh(new THREE.TorusGeometry(0.0215, 0.005, 5, 12).rotateX(Math.PI / 2), brass, 0, 0.06, 0), cylinder(0.016, 0.03, cork, 0, 0.076, 0, 8));
  return fuse(g);
}

/** 破布邊：深淺不一的尖角，u 是橫向位置 */
const tatter = (u, n, depth) => {
  const i = Math.floor(u * n), k = u * n - i, rnd = (j) => { const s = Math.sin((j + 1) * 78.233) * 43758.5453; return s - Math.floor(s); };
  return depth * THREE.MathUtils.lerp(rnd(i), rnd(i + 1), k);
};
/** 三管藥水在腰帶上的方位 */
const VIAL_AT = [0.82, 1.06, 1.3];
const ROWS = Array.from({ length: 11 }, (_, i) => i / 10);
/** 布片加上磨損的棕色邊 */
function rag(point, seg, mat, hem = 0.07) {
  return [fabric(ROWS, seg, (t, u) => point(t, u, 0), mat), fabric([1 - hem, 1], seg, (t, u) => point(t, u, 0.005), fray)];
}

/** 披肩：繞身一圈，前面短、露出背心，副手側長 */
function mantle() {
  const g = new THREE.Group();
  const layer = (top, len, r0, r1, n, wide, mat) => rag((t, u, out) => {
    const a = Math.PI + (u - 0.5) * wide, front = (1 + Math.cos(a)) / 2, side = Math.max(0, -Math.sin(a));
    const drop = len * (1 - 0.52 * front + 0.22 * side) - tatter(u, n, 0.1);
    const fold = 0.014 * t * Math.cos(u * TAU * 11);
    return onBody(a, r0 + (r1 - r0) * Math.sin(t * Math.PI / 2) + fold + out, top - drop * t).toArray();
  }, 132, mat);
  g.add(...layer(0.95, 0.43, 0.235, 0.435, 38, TAU - 0.9, cloak), ...layer(0.965, 0.25, 0.225, 0.405, 29, TAU - 0.7, cloakDark));
  // 兜帽堆在頸後：三道鬆垮的布褶，前低後高
  for (const [r, h, thick, tilt, mat] of [[0.265, 0.9, 0.055, 0.2, cloak], [0.25, 0.955, 0.052, 0.26, cloakDark], [0.235, 1.0, 0.045, 0.32, cloak]]) {
    const roll = mesh(new THREE.TorusGeometry(r, thick, 8, 30).rotateX(Math.PI / 2).rotateX(tilt), mat, 0, y(h), -0.045);
    roll.scale.set(1.04, 0.9, 1);
    g.add(roll);
  }
  // 斜過胸前的布，用皮帶和金屬環扣住
  const at = (a, r, h) => onBody(a, r, h);
  g.add(cord([at(-0.85, 0.34, 0.85), at(-0.35, 0.335, 0.765), at(0.12, 0.335, 0.74), at(0.42, 0.34, 0.765)], 0.036, cloak, 20),
    cord([at(0.42, 0.34, 0.77), at(0.62, 0.35, 0.83), at(0.85, 0.34, 0.9)], 0.026, leather, 12));
  const ring = mesh(new THREE.TorusGeometry(0.047, 0.01, 7, 20), brass, ...at(0.42, 0.378, 0.765).toArray());
  ring.rotation.y = 0.42;
  g.add(ring);
  return fuse(g);
}

const CAPE_AT = new THREE.Vector3(0, y(0.9), -0.16); // 長披風的轉軸
function longCape() {
  const g = new THREE.Group();
  const point = (inset) => (t, u, out) => {
    const a = Math.PI + (u - 0.5) * 3.1, drop = 0.76 - 0.1 * Math.abs(u - 0.5) * 2 - tatter(u, 23, 0.15);
    const r = 0.27 + 0.2 * Math.sin(t * Math.PI / 2) + 0.022 * t * Math.cos(u * TAU * 6) + out - inset;
    return onBody(a, r, 0.9 - drop * t).toArray();
  };
  g.add(...rag(point(0), 96, cloak, 0.05), fabric(ROWS, 96, (t, u) => point(0.008)(t, u, 0), cloakDark));
  g.position.copy(CAPE_AT).negate();
  return fuse(new THREE.Group().add(g));
}

function outfit() {
  const g = new THREE.Group();
  g.add(wrap([[0.03, 0.12], [0.13, 0.14], [0.215, 0.195], [0.27, 0.27], [0.288, 0.42]], 0, TAU, trousers, 24),
    // 內層背心，下緣兩個尖角
    wrap([[0.29, 0.42], [0.293, 0.55], [0.298, 0.7], [0.27, 0.82], [0.215, 0.91]], 0, 1.7, vest, 16),
    // 外層背心：前面敞開，翻出棕色前襟
    wrap([[0.305, 0.39], [0.302, 0.5], [0.304, 0.66], [0.29, 0.79], [0.225, 0.92]], Math.PI, TAU - 1.0, coat, 30),
    // 腰帶下的長下襬，前面分開
    wrap([[0.375, 0.17], [0.345, 0.28], [0.302, 0.43]], Math.PI, TAU - 1.5, coat, 26), wrap([[0.381, 0.163], [0.374, 0.19]], Math.PI, TAU - 1.5, lapel, 26),
    // 腰帶
    wrap([[0.309, 0.405], [0.319, 0.42], [0.319, 0.465], [0.309, 0.48]], 0, TAU, leather, 28),
    // 襯衫立領與領巾
    wrap([[0.2, 0.86], [0.225, 0.93], [0.237, 0.985]], Math.PI, 5, linen, 18),
    // 領巾：繞頸一圈的布褶、中間一個扁結
    wrap([[0.262, 0.845], [0.283, 0.87], [0.272, 0.9], [0.24, 0.93]], 0, 1.5, linen, 14),
    mesh(new THREE.SphereGeometry(0.05, 12, 8).scale(1.2, 0.72, 0.7), linenShade, 0, y(0.862), 0.285));
  for (const s of [-1, 1]) {
    // 背心尖角與前襟
    const tip = plate([[-0.06, 0.05], [0.055, 0.05], [0.045, -0.01], [0, -0.075]], 0.012, 0.004, vest, s * 0.062, y(0.4), 0.318);
    tip.rotation.set(-0.12, s * 0.2, 0);
    g.add(tip, wrap([[0.312, 0.475], [0.311, 0.6], [0.315, 0.7], [0.296, 0.8]], s * 0.56, 0.17, lapel, 4));
    // 領巾垂下的兩片
    const tail = plate([[-0.03, 0.07], [0.03, 0.07], [0.058, -0.06], [0.0, -0.1], [-0.045, -0.055]], 0.014, 0.005, s > 0 ? linen : linenShade, s * 0.034, y(0.785), s > 0 ? 0.306 : 0.298);
    tail.rotation.set(-0.12, s * 0.12, s * 0.24);
    // 襯衫翻領的尖角，壓在披風外面
    const point = plate([[-0.05, 0.045], [0.05, 0.045], [0.02, -0.065]], 0.012, 0.004, linen, s * 0.115, y(0.93), 0.268);
    point.rotation.set(-0.35, s * 0.42, s * 0.3);
    g.add(point);
    g.add(tail, dome(0.112, linen, s * 0.285, 0.75, 0, 0.5));
  }
  for (const h of [0.5, 0.55, 0.6, 0.65, 0.7]) { const at = onBody(0, 0.302, h); g.add(stud(0.0135, brass, at.x, at.y, at.z)); }
  // 方形帶扣
  const f = 0.314;
  for (const [w, h, x, d] of [[0.1, 0.014, 0, 0.036], [0.1, 0.014, 0, -0.036], [0.014, 0.086, 0.045, 0], [0.014, 0.086, -0.045, 0]]) g.add(slab(w, h, 0.014, 0.004, silver, x, y(0.442) + d, f));
  // 主手側腰帶上的藥水皮套，三格；最前面那管可以拿下來，由 outfitAir() 放
  for (const a of VIAL_AT) {
    const at = onBody(a, 0.345, 0.415), loop = slab(0.062, 0.05, 0.05, 0.01, leather, at.x, at.y, at.z);
    loop.rotation.y = a;
    g.add(loop);
    if (a === VIAL_AT[0]) continue;
    const tube = vial();
    tube.position.copy(onBody(a, 0.35, 0.425));
    g.add(tube);
  }
  // 副手側的腰包
  const at = onBody(-1.0, 0.35, 0.4), bag = slab(0.13, 0.11, 0.07, 0.016, leather, at.x, at.y, at.z), flap = slab(0.136, 0.05, 0.08, 0.012, lapel, at.x, at.y + 0.036, at.z);
  bag.rotation.y = flap.rotation.y = -1.0;
  g.add(bag, flap);
  return fuse(g);
}

/** 分線旁的白髮：夾在側分短側的黑髮之間，和 chibiHair.js 的 sweptMessy 同一條分線 */
const forelock = () => fuse(new THREE.Group().add(mesh(shapeSwept(lock([[0.42, 0.42, 0.335], [0.56, 0.7, 0.376], [0.74, 1.0, 0.382], [0.8, 1.26, 0.37], [0.66, 1.5, 0.352]], 0.05, 0.03)), hairWhite, 0, 0, 0)));
function brows() {
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const brow = slab(0.088, 0.019, 0.016, 0.005, hairBlack, s * 0.1, 0.083, 0.291);
    brow.rotation.set(-0.28, s * 0.35, s * 0.2);
    g.add(brow);
  }
  return fuse(g);
}

const light = (opacity = 0) => new THREE.MeshBasicMaterial({ color: MANA, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
const shared = (geo) => { geo.userData.shared = true; return geo; };
let parts;
export function outfitAir(char) {
  parts ??= {
    outfit: outfit(), mantle: mantle(), cape: longCape(), sword: sword(), vial: vial(), lock: forelock(), brows: brows(),
    // 捲到手腕上方的袖子
    cuff: fuse(new THREE.Group().add(mesh(new THREE.CylinderGeometry(0.082, 0.102, 0.085, 14).rotateX(Math.PI / 2), linen, 0, 0, -0.1), mesh(new THREE.TorusGeometry(0.087, 0.019, 7, 18), linen, 0, 0, -0.062))),
    boot: fuse(new THREE.Group().add(cylinder(0.088, 0.17, leather, 0, 0.115, -0.02, 12), cylinder(0.097, 0.034, fray, 0, 0.195, -0.02, 12))),
    orb: shared(new THREE.SphereGeometry(0.1, 14, 10)), halo: shared(new THREE.SphereGeometry(0.19, 14, 10)),
    edge: shared(new THREE.ShapeGeometry(new THREE.Shape([[-0.065, 0.16], [0.065, 0.16], [0.118, 0.335], [0.098, 0.43], [0.11, 1.15], [0, 1.6], [-0.11, 1.15], [-0.098, 0.43], [-0.118, 0.335]].map((p) => new THREE.Vector2(...p)))).rotateX(Math.PI / 2)),
    ring: shared(new THREE.RingGeometry(0.84, 1, 48).rotateX(-Math.PI / 2)),
  };
  const u = char.userData;
  // 高瘦，頭維持原本的比例
  char.scale.set(0.99, 1.15, 0.99);
  u.head.scale.set(1 / 0.99, 1 / 1.15, 1 / 0.99);
  u.armorGroup.visible = false;
  eyeBlue.userData.shared = true;
  for (const eye of u.eyes) eye.material = eyeBlue;
  u.head.add(parts.lock.clone(), parts.brows.clone());
  u.inner.add(parts.outfit.clone(), parts.mantle.clone());
  u.cape = new THREE.Group().add(parts.cape.clone());
  u.cape.position.copy(CAPE_AT);
  u.inner.add(u.cape);
  u.blade = parts.sword.clone();
  u.pivot.add(u.blade);
  u.leftGrip = [0, 0, -0.17];
  for (const hand of Object.values(u.hands)) hand.add(parts.cuff.clone());
  for (const boot of u.boots) boot.add(parts.boot.clone());
  // 腰間的藥水，喝的時候換到副手上
  u.vial = parts.vial.clone();
  u.vial.position.copy(onBody(VIAL_AT[0], 0.35, 0.425));
  u.inner.add(u.vial);
  u.flask = parts.vial.clone();
  u.flask.position.set(0, 0.1, 0.03);
  u.flask.visible = false;
  u.hands.l.add(u.flask);
  // 魔力的光：掌心、劍身、腳下的衝擊環
  const orb = new THREE.Mesh(parts.orb, light()), halo = new THREE.Mesh(parts.halo, light()), edge = new THREE.Mesh(parts.edge, light()), edge2 = new THREE.Mesh(parts.edge, edge.material), ring = new THREE.Mesh(parts.ring, light());
  orb.position.z = halo.position.z = 0.16;
  edge2.rotation.z = Math.PI / 2;
  ring.position.y = 0.05;
  u.hands.l.add(orb, halo);
  u.blade.add(edge, edge2);
  char.add(ring);
  u.mana = { orb, halo, edge, edge2, ring };
  setAirMana(char);
}

/** hand 掌心、blade 劍身的亮度 0～1；burst 腳下衝擊環的進度 0～1，null 是沒有 */
export function setAirMana(char, { hand = 0, blade: sharp = 0, burst = null } = {}) {
  const { orb, halo, edge, edge2, ring } = char.userData.mana;
  orb.visible = halo.visible = hand > 0.01;
  orb.scale.setScalar(0.4 + 0.6 * hand);
  halo.scale.setScalar(0.3 + 0.9 * hand);
  orb.material.opacity = 0.9 * Math.min(1, hand * 2);
  halo.material.opacity = 0.35 * hand;
  edge.visible = edge2.visible = sharp > 0.01;
  edge.material.opacity = 0.6 * sharp;
  ring.visible = burst != null;
  if (burst == null) return;
  ring.scale.setScalar(0.25 + 1.15 * (1 - (1 - burst) ** 2));
  ring.material.opacity = 0.85 * (1 - burst);
}
