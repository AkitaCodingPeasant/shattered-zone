import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Boss 專屬裝備的外觀（Boss 模型與一般小人共用）。
 * 座標是小人 inner 的座標（CENTER_Y 與 chibi.js 相同），Boss 模型整體放大時跟著縮放。
 */
const CENTER_Y = 0.8;
export const y = (height) => height - CENTER_Y;
export const material = (color, roughness, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
export const leather = material(0x462b22, 0.93);
export const leatherEdge = material(0x815539, 0.84);
export const brass = material(0xcb9b52, 0.46, 0.48);
export const bluedSteel = material(0x496674, 0.57, 0.48);
export const cloth = new THREE.MeshStandardMaterial({ color: 0xb96a47, roughness: 0.98, side: THREE.DoubleSide });
export const binding = new THREE.MeshStandardMaterial({ color: 0xc38a59, roughness: 0.92, side: THREE.DoubleSide });
export const silver = material(0xc2cdd6, 0.36, 0.58);
export const brightSilver = material(0xe9f0f4, 0.28, 0.48);
export const darkSilver = material(0x78899b, 0.52, 0.51);
export const navySteel = material(0x3d4f6b, 0.55, 0.32);
export const runeBlue = material(0x61baff, 0.34);
runeBlue.emissive.setHex(0x228aff);
runeBlue.emissiveIntensity = 0.7;

export function mesh(geometry, mat, x, height, z) {
  geometry.userData.shared = true;
  mat.userData.shared = true;
  const part = new THREE.Mesh(geometry, mat);
  part.position.set(x, height, z);
  part.castShadow = true;
  return part;
}

export function plate(points, depth, bevel, mat, x, height, z) {
  const shape = new THREE.Shape(points.map(([px, py]) => new THREE.Vector2(px, py)));
  return mesh(new THREE.ExtrudeGeometry(shape, {
    depth, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, steps: 1,
  }), mat, x, height, z - depth / 2);
}

export function slab(w, h, d, bevel, mat, x, height, z) {
  return plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]],
    d, bevel, mat, x, height, z);
}

export function stud(r, mat, x, height, z) {
  return mesh(new THREE.SphereGeometry(r, 8, 5), mat, x, height, z);
}

// ---------- 貼著身體的造型工具（高度都是世界高度，角度 0 是正面、正值往 +x） ----------
const TAU = Math.PI * 2;
const BODY_X = 1.06, BODY_Z = 0.95; // 軀幹的左右、前後比例
const sheets = new Map();
/** 布片、薄甲用的雙面材質 */
export function sheet(mat) {
  if (mat.side === THREE.DoubleSide) return mat;
  if (!sheets.has(mat)) { const m = mat.clone(); m.side = THREE.DoubleSide; sheets.set(mat, m); }
  return sheets.get(mat);
}
/** 把一圈圈截面縫合成布料，邊線可以沿著同一組點走。point(列, 0～1) 回傳座標 */
export function fabric(rows, segments, point, mat) {
  const positions = [], faces = [];
  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col <= segments; col++) {
      positions.push(...point(rows[row], col / segments));
      if (!row || !col) continue;
      const i = row * (segments + 1) + col, prev = i - segments - 1;
      faces.push(prev - 1, prev, i, prev - 1, i, i - 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return mesh(geo, sheet(mat), 0, 0, 0);
}
/** 繞著軀幹的一片：pts = [[半徑, 高度], …] 由下往上，中心角 a、寬 w（弧度） */
export function wrap(pts, a, w, mat, seg = Math.max(4, Math.ceil(w * 4))) {
  return mesh(new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, y(h))), seg, a - w / 2, w).scale(BODY_X, 1, BODY_Z),
    sheet(mat), 0, 0, 0);
}
/** 軀幹表面上的一點 */
export const onBody = (a, r, h) => new THREE.Vector3(Math.sin(a) * r * BODY_X, y(h), Math.cos(a) * r * BODY_Z);
/** 斜背帶：繞一整圈，在 +x 側最低（sway 為負則相反）；越往肩膀越貼近脖子 */
const strapAt = (r, mid, sway, a) => { const h = mid - sway * Math.sin(a); return [r - Math.max(0, h - 0.7) * 0.42, h]; };
export function ribbon(r, mid, sway, half, mat) {
  const pos = [], index = [], n = 48;
  for (let i = 0; i <= n; i++) {
    const a = i / n * TAU, [rr, h] = strapAt(r, mid, sway, a);
    for (const d of [-half, half]) pos.push(...onBody(a, rr - (d > 0 ? 0.006 : 0), h + d).toArray());
    if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return mesh(g, sheet(mat), 0, 0, 0);
}
/** 斜背帶上的一排彈藥：angles 是位置，make() 回傳直立的幾何 */
export const onRibbon = (r, mid, sway, angles, make, mat) => angles.map((a) => {
  const [rr, h] = strapAt(r, mid, sway, a), at = onBody(a, rr + 0.016, h);
  const part = mesh(make(), mat, at.x, at.y, at.z);
  part.rotation.set(0, a, -0.35);
  return part;
});
/** 半球肩甲：往外傾 tilt，rim 是邊條材質 */
export function dome(r, mat, x, h, z, tilt, rim, long = 1.15) {
  const g = new THREE.Group();
  g.position.set(x, y(h), z);
  g.rotation.z = -Math.sign(x) * tilt;
  const cap = mesh(new THREE.SphereGeometry(r, 14, 7, 0, TAU, 0, Math.PI / 2), sheet(mat), 0, 0, 0);
  cap.scale.set(1, 0.85, long);
  g.add(cap);
  if (rim) {
    const edge = mesh(new THREE.TorusGeometry(r, 0.012, 6, 22).rotateX(Math.PI / 2), rim, 0, 0, 0);
    edge.scale.set(1, 1, long);
    g.add(edge);
  }
  return g;
}
/** 沿著幾個點的圓條 */
export const cord = (points, r, mat, seg = 16) => mesh(new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3(points.map((p) => (p.isVector3 ? p : new THREE.Vector3(...p)))), seg, r, 6, false), mat, 0, 0, 0);
/** 越來越細的彎條（角、爪） */
export function tapered(points, r, mat, seg = 14, sides = 7) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const g = new THREE.TubeGeometry(curve, seg, r, sides, false), pos = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.floor(i / (sides + 1)) / seg;
    curve.getPointAt(t, c);
    v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(1 - 0.94 * t).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return mesh(g, mat, 0, 0, 0);
}
/** 飄帶：沿著幾個點的布條，寬度由 w0 到 w1（沿左右方向攤開） */
export function streamer(points, w0, w1, mat, seg = 14) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), pos = [], index = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPoint(t), w = (w0 + (w1 - w0) * t) / 2;
    pos.push(c.x - w, c.y, c.z, c.x + w, c.y - 0.01 * Math.sin(t * 9), c.z + 0.012 * Math.sin(t * 7));
    if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return mesh(g, sheet(mat), 0, 0, 0);
}
/** 一段鎖鏈：每一環輪流轉 90 度 */
export function chain(points, links, mat, r = 0.021) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return Array.from({ length: links }, (_, i) => {
    const t = i / (links - 1), c = curve.getPointAt(t);
    const link = mesh(new THREE.TorusGeometry(r, r * 0.32, 5, 10).scale(1, 1.35, 1), mat, c.x, c.y, c.z);
    link.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), curve.getTangentAt(t));
    link.rotateY(i % 2 ? Math.PI / 2 : 0);
    return link;
  });
}
export const cylinder = (r, len, mat, x, height, z, sides = 10) => mesh(new THREE.CylinderGeometry(r, r, len, sides), mat, x, height, z);

/** 同材質的零件合成一個網格，減少繪製次數（零件本身不能再單獨活動） */
export function fuse(source) {
  source.updateMatrixWorld(true);
  const byMat = new Map();
  source.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    g.applyMatrix4(o.matrixWorld);
    // 鏡射的零件要把三角形翻回來，不然正面會被剔除
    if (o.matrixWorld.determinant() < 0) {
      for (const { array } of Object.values(g.attributes)) {
        for (let i = 0; i < array.length; i += 9) for (let k = 0; k < 3; k++) [array[i + 3 + k], array[i + 6 + k]] = [array[i + 6 + k], array[i + 3 + k]];
      }
    }
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
  });
  const out = new THREE.Group();
  for (const [mat, list] of byMat) out.add(mesh(mergeGeometries(list), mat, 0, 0, 0));
  return out;
}

// 披風由左肩扣到背後，寬度與褶線往下散開。
function capeSurface(start, end, mat) {
  const positions = [], faces = [];
  const across = 18, down = 14;
  for (let row = 0; row <= down; row++) {
    const v = start + (end - start) * row / down;
    for (let col = 0; col <= across; col++) {
      const u = col / across;
      const x = -0.25 + u * 0.36 + v * (-0.31 + u * 0.48);
      const length = 0.77 - 0.20 * u + 0.025 * Math.cos(u * Math.PI * 3);
      const height = y(0.99 - u * 0.09 - v * length);
      const z = -0.09 - 0.35 * Math.sin(v * Math.PI / 2) - 0.14 * Math.sin(u * Math.PI)
        + Math.cos(u * Math.PI * 7) * (0.016 + 0.038 * v);
      positions.push(x, height, z);
      if (row && col) {
        const i = row * (across + 1) + col, prev = i - across - 1;
        faces.push(prev - 1, prev, i, prev - 1, i, i - 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(faces);
  geo.computeVertexNormals();
  return mesh(geo, mat, 0, 0, 0);
}

/** 賈許：皮外套、左肩雙層藍鋼肩甲、斜背弩矢帶與箭袋，橘色披風 */
export function joshArmor() {
  const group = new THREE.Group();
  const base = wrap([[0.29, 0.3], [0.3, 0.42], [0.303, 0.6], [0.29, 0.76], [0.235, 0.88], [0.19, 0.93]], 0, TAU, leather);
  // 披風：下襬上方多一道滾邊
  group.add(base, capeSurface(0, 0.8, cloth), capeSurface(0.8, 0.84, binding), capeSurface(0.84, 0.944, cloth), capeSurface(0.944, 1, binding));
  // 外套下襬，前面開衩
  group.add(wrap([[0.385, 0.15], [0.35, 0.29], [0.306, 0.44]], Math.PI, TAU - 0.95, leather),
    wrap([[0.389, 0.143], [0.379, 0.186]], Math.PI, TAU - 0.95, leatherEdge),
    wrap([[0.306, 0.395], [0.316, 0.43], [0.308, 0.468]], 0, TAU, leatherEdge),
    slab(0.082, 0.07, 0.02, 0.008, brass, 0, y(0.432), 0.308), slab(0.042, 0.032, 0.022, 0.003, leather, 0, y(0.432), 0.32));
  // 三層藍鋼胸片，黃銅包邊
  for (const [h, r, w] of [[0.6, 0.3, 1.9], [0.685, 0.302, 2.2], [0.77, 0.288, 2.3]]) {
    group.add(wrap([[r + 0.012, h - 0.05], [r + 0.022, h - 0.034], [r + 0.002, h + 0.045]], 0, w, bluedSteel),
      wrap([[r + 0.017, h - 0.054], [r + 0.026, h - 0.044], [r + 0.024, h - 0.032]], 0, w, brass));
    for (const s of [-1, 1]) { const at = onBody(s * (w / 2 - 0.12), r + 0.022, h); group.add(stud(0.015, brass, at.x, at.y, at.z)); }
  }
  // 斜背帶與弩矢
  const strap = [0.338, 0.625, 0.17], spots = [-0.5, -0.22, 0.06, 0.34, 0.62];
  group.add(ribbon(...strap, 0.032, leatherEdge),
    ...onRibbon(...strap, spots, () => new THREE.CylinderGeometry(0.0115, 0.0115, 0.12, 8), leather),
    ...onRibbon(...strap, spots, () => new THREE.ConeGeometry(0.019, 0.05, 6).translate(0, 0.08, 0), brass));
  // 圍巾與披風扣
  const scarf = mesh(new THREE.TorusGeometry(0.205, 0.058, 8, 20).rotateX(Math.PI / 2), cloth, 0, y(0.9), 0.005);
  scarf.scale.set(1.08, 0.85, 1);
  const fold = plate([[-0.105, 0.085], [-0.03, 0.1], [0.065, -0.045], [0.045, -0.098], [-0.08, -0.041]],
    0.027, 0.01, cloth, -0.205, y(0.83), 0.245);
  group.add(scarf, fold, stud(0.044, brass, -0.165, y(0.838), 0.285), stud(0.022, bluedSteel, -0.165, y(0.838), 0.321));
  // 肩：左邊雙層鋼甲，右邊皮墊
  group.add(dome(0.142, bluedSteel, -0.385, 0.735, 0, 0.55, brass), dome(0.168, bluedSteel, -0.325, 0.82, 0, 0.42, brass),
    stud(0.026, brass, -0.372, y(0.955), 0), dome(0.142, leather, 0.31, 0.8, 0, 0.42, leatherEdge));
  // 右腰箭袋、左腰小包
  const quiver = new THREE.Group();
  quiver.position.set(0.335, y(0.4), -0.07);
  quiver.rotation.set(0.35, 0, -0.22);
  quiver.add(cylinder(0.062, 0.25, leather, 0, 0, 0), cylinder(0.068, 0.028, leatherEdge, 0, 0.115, 0), cylinder(0.068, 0.028, brass, 0, -0.115, 0));
  for (const [x, z] of [[0, 0], [0.032, 0.012], [-0.03, 0.016], [0.004, -0.034], [0.01, 0.036]]) {
    quiver.add(cylinder(0.008, 0.12, leatherEdge, x, 0.17, z, 6), slab(0.032, 0.05, 0.004, 0.001, cloth, x, 0.21, z));
  }
  group.add(quiver, slab(0.096, 0.12, 0.06, 0.014, leatherEdge, -0.235, y(0.4), 0.205), slab(0.1, 0.045, 0.064, 0.012, leather, -0.235, y(0.445), 0.207));
  return fuse(group);
}

/** 賈許的連弩外裝：弩匣與弩臂沿用既有握點與拉桿的活動空間 */
export function joshRepeater() {
  const group = new THREE.Group();
  group.add(slab(0.115, 0.124, 0.188, 0.012, brass, 0, 0.185, 0.402),
    slab(0.088, 0.02, 0.15, 0.008, bluedSteel, 0, 0.262, 0.402), // 弩匣蓋
    slab(0.03, 0.02, 0.09, 0.006, brass, 0, 0.28, 0.402));
  for (const side of [-1, 1]) {
    group.add(slab(0.012, 0.064, 0.154, 0.006, bluedSteel, side * 0.071, 0.185, 0.405),
      plate([[0, 0.022], [0.016, 0], [0, -0.022], [-0.016, 0]], 0.004, 0.002, brass, 0, 0, 0).translateX(0));
    const badge = group.children.at(-1);
    badge.rotation.y = side * Math.PI / 2;
    badge.position.set(side * 0.084, 0.185, 0.405);
    const limb = slab(0.188, 0.031, 0.067, 0.012, bluedSteel, side * 0.142, 0.115, 0.567);
    limb.rotation.y = side * 0.26;
    const edge = slab(0.17, 0.012, 0.02, 0.004, brass, side * 0.147, 0.136, 0.594);
    edge.rotation.y = side * 0.26;
    group.add(limb, edge, stud(0.025, brass, side * 0.212, 0.122, 0.562),
      slab(0.008, 0.045, 0.17, 0.004, brass, side * 0.06, -0.012, -0.12)); // 托身嵌片
  }
  group.add(slab(0.117, 0.102, 0.049, 0.01, bluedSteel, 0, -0.024, -0.234), slab(0.124, 0.03, 0.055, 0.008, brass, 0, 0.03, -0.234));
  // 弩身前段綁著披風同色的布條
  for (const z of [0.2, 0.232, 0.264]) group.add(slab(0.104, 0.012, 0.022, 0.005, cloth, 0, -0.062, z));
  return fuse(group);
}

export function rune(size, x, height, z) {
  const sign = new THREE.Group();
  const diamond = [[0, size], [-size * 0.61, 0], [0, -size], [size * 0.61, 0]];
  for (let i = 0; i < diamond.length; i++) {
    const [ax, ay] = diamond[i], [bx, by] = diamond[(i + 1) % diamond.length];
    const stroke = mesh(new THREE.BoxGeometry(Math.hypot(bx - ax, by - ay), size * 0.15, 0.007),
      runeBlue, (ax + bx) / 2, (ay + by) / 2, 0);
    stroke.rotation.z = Math.atan2(by - ay, bx - ax);
    sign.add(stroke);
  }
  sign.add(stud(size * 0.19, runeBlue, 0, 0, 0.003));
  sign.position.set(x, height, z);
  return sign;
}

/** 鐵拳：亮銀厚甲疊在深藍內甲上，胸口、肩頭與背後有發光符文 */
export function ironArmor() {
  const group = new THREE.Group();
  const chest = [[-0.21, 0.19], [0.21, 0.19], [0.26, 0.09], [0.22, -0.11], [0.12, -0.19],
    [-0.12, -0.19], [-0.22, -0.11], [-0.26, 0.09]];
  const shell = mesh(new THREE.CapsuleGeometry(0.28, 0.29, 5, 12), navySteel, 0, y(0.56), 0);
  shell.scale.set(1.1, 1, 0.94);
  const scaled = (k, kh) => chest.map(([x, h]) => [x * k, h * kh]);
  group.add(shell, plate(chest, 0.11, 0.035, silver, 0, y(0.67), 0.21),
    plate(scaled(0.8, 0.78), 0.02, 0.012, navySteel, 0, y(0.68), 0.29),
    plate(scaled(0.6, 0.56), 0.028, 0.015, brightSilver, 0, y(0.68), 0.31),
    rune(0.069, 0, y(0.68), 0.343));
  for (const s of [-1, 1]) {
    for (const [x, h] of [[0.205, 0.8], [0.225, 0.62]]) group.add(stud(0.018, brightSilver, s * x, y(h), 0.3));
  }
  // 護頸
  group.add(wrap([[0.235, 0.86], [0.262, 0.92], [0.29, 0.955]], 0, TAU, darkSilver), wrap([[0.29, 0.945], [0.302, 0.955], [0.292, 0.968]], 0, TAU, brightSilver));
  // 腰腹與裙甲：亮暗相間的環片
  [[0.468, 0.318, darkSilver], [0.41, 0.33, silver], [0.345, 0.35, darkSilver], [0.28, 0.37, silver]].forEach(([h, r, mat]) => {
    group.add(wrap([[r + 0.004, h - 0.05], [r + 0.014, h - 0.036], [r - 0.012, h + 0.035]], 0, TAU, mat));
  });
  group.add(slab(0.2, 0.085, 0.07, 0.02, silver, 0, y(0.44), 0.305), rune(0.032, 0, y(0.44), 0.36));
  // 腿前方的方形護片
  for (const s of [-1, 1]) {
    const tasset = slab(0.15, 0.16, 0.03, 0.018, silver, s * 0.165, y(0.235), 0.335);
    tasset.rotation.set(-0.16, s * 0.42, 0);
    const inset = slab(0.09, 0.1, 0.02, 0.008, navySteel, s * 0.174, y(0.238), 0.356);
    inset.rotation.copy(tasset.rotation);
    group.add(tasset, inset);
  }
  // 背甲：中央脊柱與符文
  group.add(wrap([[0.325, 0.49], [0.35, 0.56], [0.352, 0.7], [0.315, 0.82]], Math.PI, 2.5, silver));
  for (const [h, z] of [[0.55, 0.352], [0.655, 0.36], [0.76, 0.34]]) group.add(slab(0.17, 0.07, 0.04, 0.016, h === 0.655 ? brightSilver : darkSilver, 0, y(h), -z));
  const backRune = rune(0.052, 0, y(0.655), -0.404);
  backRune.rotation.y = Math.PI;
  group.add(backRune);
  for (const side of [-1, 1]) {
    // 肩甲：厚板、上層護脊、往下疊兩層
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.33, y(0.815), -0.014);
    shoulder.rotation.z = side * -0.28;
    const mark = rune(0.05, side * 0.012, 0.142, 0);
    mark.rotation.x = -Math.PI / 2;
    shoulder.add(slab(0.23, 0.095, 0.33, 0.044, silver, 0, 0, 0), slab(0.17, 0.05, 0.25, 0.022, navySteel, side * 0.01, 0.082, 0),
      slab(0.115, 0.03, 0.16, 0.012, brightSilver, side * 0.012, 0.118, 0), mark,
      slab(0.185, 0.05, 0.3, 0.026, darkSilver, side * 0.05, -0.085, 0), slab(0.155, 0.045, 0.265, 0.024, silver, side * 0.07, -0.15, 0));
    for (const z of [-0.13, 0.13]) shoulder.add(stud(0.018, brightSilver, side * 0.1, 0.075, z));
    group.add(shoulder);
  }
  return fuse(group);
}

// ---------- 給一般小人穿戴（Boss 遺物） ----------
let gear;
const gearParts = () => (gear ??= { joshCloak: joshArmor(), ironPlate: ironArmor(), joshRepeater: joshRepeater() });

/**
 * Boss 胸甲外觀：look → { glove 手套、build }。
 */
export const BOSS_BODY_LOOKS = {
  joshCloak: { glove: 'leather', build: () => [gearParts().joshCloak.clone()] },
  ironPlate: { glove: 'gauntlet', build: () => [gearParts().ironPlate.clone()] },
};

function hunterSight() {
  const sight = new THREE.Group();
  sight.add(slab(0.05, 0.02, 0.05, 0.004, darkSilver, 0, 0.004, 0));
  const aperture = mesh(new THREE.TorusGeometry(0.035, 0.009, 6, 16), brightSilver, 0, 0.084, 0);
  sight.add(slab(0.029, 0.066, 0.02, 0.004, silver, 0, 0.033, 0), aperture);
  sight.position.set(0, 0.093, 0.32);
  sight.rotation.x = Math.PI / 2;
  return sight;
}

export const LEON_CRANK_CENTER = [0, 0.061, -0.111];
export const LEON_CRANK_RADIUS = 0.088;

function leonCrank() {
  const crank = new THREE.Group();
  crank.position.set(...LEON_CRANK_CENTER);
  for (const side of [-1, 1]) {
    const gear = new THREE.Group();
    const hub = mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.036, 16), darkSilver, 0, 0, 0);
    hub.rotation.z = Math.PI / 2;
    gear.position.x = side * 0.101;
    gear.add(hub);
    for (let i = 0; i < 10; i++) {
      const tooth = slab(0.032, 0.026, 0.024, 0.003, silver, 0, 0.059, 0);
      const a = i * Math.PI / 5;
      tooth.position.set(0, 0.059 * Math.cos(a), 0.059 * Math.sin(a));
      tooth.rotation.x = a;
      gear.add(tooth);
    }
    gear.add(slab(0.035, LEON_CRANK_RADIUS, 0.026, 0.005, silver, side * 0.024, LEON_CRANK_RADIUS / 2, 0),
      slab(0.073, 0.03, 0.03, 0.005, darkSilver, side * 0.066, LEON_CRANK_RADIUS, 0));
    crank.add(gear);
  }
  return crank;
}

function roninBladeSurfaces(steel, silverEdge) {
  const sections = [
    // 刀尖方向、刀背、刃面交界、刃口、半厚度。
    [0.203, -0.059, 0.016, 0.048, 0.016],
    [0.428, -0.064, 0.005, 0.037, 0.016],
    [0.706, -0.083, -0.017, 0.015, 0.015],
    [0.99, -0.12, -0.056, -0.024, 0.013],
    [1.255, -0.168, -0.102, -0.069, 0.01],
  ].map(([z, spine, bevel, edge, thickness]) => [
    [spine, -thickness, z], [bevel, -thickness * 0.38, z], [edge, 0, z],
    [bevel, thickness * 0.38, z], [spine, thickness, z],
  ]);
  const blackFaces = [], silverFaces = [];
  const tip = [-0.151, 0, 1.405];
  const base = sections[0];

  // 銀刃、刀身與刀背共用截面邊界，各面只畫一次。
  for (let side = 0; side < base.length; side++) {
    const next = (side + 1) % base.length;
    const faces = side === 1 || side === 2 ? silverFaces : blackFaces;
    for (let row = 1; row < sections.length; row++) {
      const [prev, curr] = [sections[row - 1], sections[row]];
      faces.push(prev[side], prev[next], curr[side], prev[next], curr[next], curr[side]);
    }
    const last = sections.at(-1);
    faces.push(last[side], last[next], tip);
  }
  blackFaces.push(base[0], base[3], base[1], base[0], base[4], base[3]);
  silverFaces.push(base[1], base[3], base[2]);

  return [[blackFaces, steel], [silverFaces, silverEdge]].map(([faces, mat]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(faces.flat(), 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(faces.flatMap(([x, , z]) => [x, z]), 2));
    geometry.computeVertexNormals();
    return mesh(geometry, mat, 0, 0, 0);
  });
}

export const KATANA_YAW = 0.43;

function roninKatana() {
  const blade = material(0x1c2027, 0.44, 0.43);
  const wrap = material(0x171719, 0.96);
  const raySkin = material(0x595956, 0.91);
  const edge = new THREE.MeshStandardMaterial({
    color: 0xf6f9ff, roughness: 0.29, metalness: 0.24, emissive: 0x747d8c, emissiveIntensity: 0.25,
  });
  const sword = new THREE.Group();
  const guard = mesh(new THREE.CylinderGeometry(0.097, 0.094, 0.035, 12).rotateX(Math.PI / 2), blade, 0, 0, 0.131);
  guard.scale.y = 0.78;
  sword.add(...roninBladeSurfaces(blade, edge), guard, slab(0.119, 0.047, 0.065, 0.005, darkSilver, -0.0055, 0, 0.175),
    slab(0.075, 0.067, 0.34, 0.009, wrap, 0, 0, -0.054),
    slab(0.079, 0.072, 0.038, 0.008, blade, 0, 0, -0.224));
  for (const z of [-0.185, -0.128, -0.071, -0.014, 0.043, 0.1]) {
    for (const side of [-1, 1]) {
      const diamond = slab(0.023, 0.023, 0.005, 0.001, raySkin, 0, side * 0.035, z);
      diamond.rotation.set(Math.PI / 2, Math.PI / 4, 0);
      sword.add(diamond);
    }
  }
  // 柄尾的繩結與垂穗
  const tie = material(0x6f93ab, 0.95);
  sword.add(slab(0.03, 0.082, 0.02, 0.004, tie, 0, 0, -0.205), slab(0.02, 0.012, 0.13, 0.004, tie, 0.028, -0.02, -0.29), slab(0.02, 0.012, 0.1, 0.004, tie, -0.02, -0.024, -0.275));
  sword.rotation.y = KATANA_YAW;
  return sword;
}

/** 男爵的腥紅斧槍：黑鐵長管火槍，槍管下裝細長斧刃，刃尖伸過槍口。+z 為槍口，斧刃朝 -y。 */
function baronHalberdGun() {
  const black = material(0x2b2a2e, 0.8);
  const iron = material(0x555a65, 0.48, 0.4);
  const gold = material(0xc79b4c, 0.45, 0.38);
  const blade = material(0x6a717d, 0.42, 0.38);
  const edge = material(0xe2e6ec, 0.28, 0.45);
  const crimson = material(0xff5a50, 0.4);
  crimson.emissive.setHex(0xe01822);
  crimson.emissiveIntensity = 0.9;
  const g = new THREE.Group();
  // 側面輪廓，點為 [前後, 高低]
  const side = (points, width, bevel, mat, x = 0) => {
    const part = plate(points, width, bevel, mat, 0, 0, 0);
    part.geometry.translate(0, 0, -width / 2);
    part.position.set(x, 0, 0);
    part.rotation.y = -Math.PI / 2;
    return part;
  };
  const tube = (r, from, to, mat, h = 0.062, segments = 8) => mesh(
    new THREE.CylinderGeometry(r, r, to - from, segments).rotateX(Math.PI / 2), mat, 0, h, (from + to) / 2);
  g.add(
    side([[-0.4, 0.02], [-0.28, 0.048], [-0.08, 0.036], [0.1, 0.07], [0.62, 0.03], [0.66, -0.035],
      [0.2, -0.066], [0, -0.066], [-0.16, -0.1], [-0.4, -0.165]], 0.1, 0.014, black),
    slab(0.13, 0.215, 0.032, 0.006, gold, 0, -0.073, -0.408),
    slab(0.128, 0.128, 0.27, 0.01, iron, 0, 0.056, 0.14),
    slab(0.07, 0.13, 0.115, 0.008, iron, 0, -0.105, 0.17), // 彈匣座
    tube(0.044, 0.2, 1.42, iron), tube(0.053, 1.38, 1.46, gold), tube(0.03, 1.458, 1.466, black),
  );
  for (const z of [0.36, 0.64, 0.86, 1.2]) g.add(tube(0.054, z - 0.02, z + 0.02, gold));
  // 斧刃：細長不對稱，後端收成短鉤，前端沿著槍管伸過槍口成尖
  g.add(
    side([[0.8, 0.05], [0.93, 0.05], [0.97, -0.055], [1.2, -0.055], [1.23, 0.05], [1.33, 0.05], [1.4, -0.045], [1.6, -0.062],
      [1.76, -0.1], [1.6, -0.165], [1.4, -0.215], [1.16, -0.238], [0.94, -0.222], [0.74, -0.165], [0.7, -0.125], [0.79, -0.095]], 0.026, 0.008, blade),
    side([[1.86, -0.095], [1.66, -0.19], [1.42, -0.256], [1.16, -0.284], [0.91, -0.268], [0.69, -0.205], [0.63, -0.115],
      [0.74, -0.158], [0.94, -0.212], [1.16, -0.228], [1.4, -0.205], [1.6, -0.155]], 0.011, 0.006, edge),
  );
  for (const s of [-1, 1]) {
    g.add(slab(0.012, 0.075, 0.17, 0.004, gold, s * 0.074, 0.058, 0.14));
    // 斧面的腥紅符文：菱形後方拖一道短紋，前方兩道刻線順著刃尖收窄
    g.add(side([[1.02, -0.14], [1.09, -0.095], [1.16, -0.14], [1.09, -0.188]], 0.004, 0.002, crimson, s * 0.024),
      side([[0.86, -0.137], [0.985, -0.152], [0.985, -0.13]], 0.004, 0.002, crimson, s * 0.024),
      side([[1.195, -0.152], [1.195, -0.128], [1.42, -0.125], [1.42, -0.14]], 0.004, 0.002, crimson, s * 0.024),
      side([[1.455, -0.138], [1.455, -0.122], [1.62, -0.113]], 0.004, 0.002, crimson, s * 0.024));
    for (const z of [0.45, 0.54, 0.73]) g.add(slab(0.008, 0.02, 0.055, 0.002, crimson, s * 0.043, 0.062, z));
  }
  g.add(slab(0.014, 0.008, 0.98, 0.002, crimson, 0, 0.107, 0.86));
  return g;
}

let sight, crank;
/**
 * Boss 武器外觀：base 提供握法與基本動作。build 自製整把模型，deco 疊加外裝，mechanism 是活動零件。
 */
export const BOSS_WEAPON_LOOKS = {
  josh_repeater: { base: 'repeater', hold: { reload: 'topLoad' }, deco: () => gearParts().joshRepeater.clone() },
  hunter_musket: {
    base: 'musket', mechanism: () => (sight ??= hunterSight()).clone(),
    hold: { muzzle: [0, 0.055, 1.653] },
    pose: (part, st) => { part.rotation.x = (1 - (st.aimK ?? 0)) * Math.PI / 2; },
  },
  leon_crossbow: {
    base: 'heavyxbow', mechanism: () => (crank ??= leonCrank()).clone(),
    hold: { cycle: 'winch', nose: 1.4, crank: { center: LEON_CRANK_CENTER, radius: LEON_CRANK_RADIUS } },
    pose: (part, st, angle) => { part.rotation.x = angle; },
  },
  collector_xbow: { base: 'handxbow' },
  baron_halberd: {
    base: 'musket', build: baronHalberdGun,
    hold: { muzzle: [0, 0.062, 1.47] },
  },
  ronin_katana: {
    base: 'saber', build: roninKatana,
    hold: { ready: [0.31, y(0.686), 0.24, -0.62], aim: [0.31, y(0.686), 0.24, -0.62] },
  },
};
