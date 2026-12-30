import * as THREE from 'three';

/**
 * 武器模型：+z 為武器朝向，+x 為角色右手邊，原點在握把。
 *
 * 外觀依稀有度分風格，俯視時一眼分得出高低：
 *   粗製 鐵件、麻繩、舊木頭／制式 暖色木頭配黃銅／精工 深色木頭、雕飾、亮鋼／名匠 銀飾／神工 金飾、烤藍、寶石
 *
 * 動作會用到的位置不要改：握把與槍口在 chibi.js 的 WEAPON_HOLD，拉栓把手末端 [0.145, 0.09, 0.12]，
 * 弩弦高度約 0.1，連弩拉桿 REPEATER_LEVER_PIVOT。裝填時會動的零件用 joint() 包起來（動作在 reloadMotion.js）。賈許的連弩的外裝（bossGear.js）疊在連弩上，連弩的弩身與弩匣大小也不要改。
 */
const std = (color, roughness, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
// 戰局裡沒有環境反光，金屬度太高會發黑，所以金屬都壓在 0.45 以下
export const M = {
  // 木頭
  wood: std(0x7a5532, 0.8), darkWood: std(0x4f3522, 0.78), walnut: std(0x8c5633, 0.7), oak: std(0xa87445, 0.75),
  cherry: std(0x74351f, 0.6), oldWood: std(0x8f7a5e, 0.92), blackStock: std(0x232428, 0.75), redwood: std(0x7c2320, 0.55),
  // 金屬
  iron: std(0x4a4e55, 0.5, 0.35), rust: std(0x7d4c32, 0.85, 0.15), gunmetal: std(0x68707c, 0.45, 0.35), blackSteel: std(0x2c3037, 0.5, 0.35),
  steel: std(0xd3d8df, 0.3, 0.4), fuller: std(0x949ba5, 0.4, 0.4), silver: std(0xe6ebf2, 0.28, 0.3),
  brass: std(0xc2983f, 0.4, 0.4), bronze: std(0xa56a3c, 0.45, 0.4), gold: std(0xf0b93e, 0.28, 0.4), blued: std(0x34507f, 0.35, 0.35),
  // 其他
  leather: std(0x4a2e1c, 0.9), tan: std(0xa8794a, 0.9), rope: std(0xc4aa78, 0.95), bone: std(0xe0d4b4, 0.65), horn: std(0x2b211c, 0.4),
  birch: std(0xd9d0bd, 0.8), whiteWood: std(0xfaf7f0, 0.6), birchBark: std(0x3d3833, 0.9), feather: std(0xf1ede2, 0.9, 0, { side: THREE.DoubleSide }),
  redCloth: std(0x9a2f2c, 0.9), greenCloth: std(0x47683f, 0.9), blueCloth: std(0x3a5478, 0.9),
  recess: std(0x17191e, 0.95), sapphire: std(0x2f74ff, 0.15, 0, { emissive: 0x0d2f80 }),
  emerald: std(0x5fd3a2, 0.18, 0, { emissive: 0x0f4a34 }), greenLacquer: std(0x2f6b52, 0.4),
  ember: std(0xff8a3c, 0.5, 0, { emissive: 0xc23c0a }),
  string: new THREE.MeshBasicMaterial({ color: 0xe8e0c8 }),
};
// 共用材質不要在戰局結束時被釋放
for (const m of Object.values(M)) m.userData.shared = true;

// =========================================================
//  造型工具
// =========================================================
export const box = (w, h, d, mat, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
};
/** 沿 z 軸、從 z0 到 z1 的圓管，兩端半徑 r0、r1 */
export const tube = (r0, r1, z0, z1, mat, y = 0, x = 0, sides = 8) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, z1 - z0, sides).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), mat);
  m.position.set(x, y, 0);
  return m;
};
/** 沿 z 軸的圓柱，z 是中心 */
export const rod = (r, len, mat, z, y = 0, x = 0) => tube(r, r, z - len / 2, z + len / 2, mat, y, x);
export const ball = (r, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
  m.position.set(x, y, z);
  return m;
};
const gem = (r, mat, x, y, z) => {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(r, 0), mat);
  m.position.set(x, y, z);
  return m;
};
/** 套在 z 軸上的圓環 */
export const hoop = (r, thick, mat, z, y = 0, x = 0) => {
  const m = new THREE.Mesh(new THREE.TorusGeometry(r, thick, 6, 14), mat);
  m.position.set(x, y, z);
  return m;
};
/** 繞 z 軸旋轉的外形，points 是 [半徑, z] */
export const lathe = (points, mat, y = 0, sides = 12) => {
  const m = new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), sides).rotateX(Math.PI / 2), mat);
  m.position.y = y;
  return m;
};
/** 擺放零件：上面的零件都把方向烘進幾何，所以這裡的旋轉是對武器座標軸 */
const at = (obj, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  obj.position.set(x, y, z);
  obj.rotation.x += rx; obj.rotation.y += ry; obj.rotation.z += rz;
  return obj;
};
export const group = (...parts) => {
  const g = new THREE.Group();
  for (const part of parts.flat(Infinity)) g.add(part);
  return g;
};
/** 原廠零件：裝了同槽位、有造型的配件時會被換掉（見 weaponModArt.js） */
const stock = (slot, ...parts) => {
  const g = group(...parts);
  g.name = `mod:${slot}`;
  return g;
};
/**
 * 裝填時會動的零件（動作在 reloadMotion.js），[x, y, z] 是轉軸位置，零件照樣用武器座標畫。
 * 合併模型時會獨立成一個節點，名稱與 data 放在節點的 userData。
 */
const joint = (name, [x, y, z], parts, { ry = 0, ...data } = {}) => {
  const offset = group(parts), g = group(offset);
  g.name = `joint:${name}`;
  g.userData = { joint: name, ...data };
  g.position.set(x, y, z);
  g.rotation.y = ry;
  offset.rotation.y = -ry;
  offset.position.set(-x, -y, -z).applyAxisAngle(new THREE.Vector3(0, 1, 0), -ry);
  return g;
};
/** 折開式的槍身在 z 切成兩半（輪廓是 [y, z]）：後半是槍托，前半護木跟著槍管轉 */
const splitStock = (points, z, ...rest) => [(p) => p[1] <= z, (p) => p[1] >= z].map((keep) => sideProfile(points.flatMap((p, i) => {
  const next = points[(i + 1) % points.length], out = keep(p) ? [p] : [];
  if (p[1] !== z && next[1] !== z && keep(p) !== keep(next)) out.push([p[0] + (next[0] - p[0]) * (z - p[1]) / (next[1] - p[1]), z]);
  return out;
}), ...rest));
const mirror = (points, side) => points.map(([x, z]) => [x * side, z]);

/** 以俯視輪廓繪製有倒角的薄片，輪廓的第二軸對應 +z。holes 是挖空的輪廓 */
export function flatProfile(points, thickness, bevel, material, holes = []) {
  const shape = new THREE.Shape();
  shape.moveTo(...points[0]);
  for (const [x, z] of points.slice(1)) shape.lineTo(x, z);
  shape.closePath();
  for (const hole of holes) shape.holes.push(new THREE.Path(hole.map(([x, z]) => new THREE.Vector2(x, z))));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1,
  });
  geo.translate(0, 0, -thickness / 2).rotateX(Math.PI / 2);
  return new THREE.Mesh(geo, material);
}

/** 槍托與握柄從側面塑形（輪廓是 [y, z]），俯視仍能看見與金屬部分分離的木質輪廓。 */
export function sideProfile(points, width, bevel, material) {
  const stock = flatProfile(points, width, bevel, material);
  stock.geometry.rotateZ(Math.PI / 2); // x → y、厚度 → x
  return stock;
}

/** 槍管：後段加粗、槍口有箍、看得到槍膛 */
function barrel(r, z0, z1, y, mat, { ring = mat, x = 0, breech = 0.22 } = {}) {
  const zb = z0 + (z1 - z0) * breech;
  return group(
    tube(r * 1.25, r * 1.18, z0, zb, mat, y, x), tube(r * 1.04, r * 0.92, zb, z1 - 0.02, mat, y, x),
    tube(r * 1.32, r * 1.32, zb - 0.012, zb + 0.012, ring, y, x), tube(r * 1.22, r * 1.22, z1 - 0.045, z1, ring, y, x),
    tube(r * 0.66, r * 0.66, z1, z1 + 0.004, M.recess, y, x),
  );
}

/** 燧發機：右側的底板、藥池、夾著燧石的擊錘與火鐮。z 是藥池位置 */
function flintlock(x, y, z, mat, pan = M.brass, s = 1) {
  const g = group(
    box(0.018, 0.062, 0.21, mat, 0, -0.005, -0.03), box(0.03, 0.02, 0.05, pan, 0.012, 0.03, 0.01),
    at(sideProfile([[-0.01, -0.02], [0.05, -0.05], [0.1, -0.038], [0.128, 0], [0.106, 0.014], [0.082, -0.01], [0.045, -0.018], [-0.01, 0.02]],
      0.018, 0.003, mat), 0.014, 0.02, -0.06),
    box(0.024, 0.016, 0.03, M.bone, 0.014, 0.132, -0.045),
    at(sideProfile([[0, 0], [0.085, 0.006], [0.085, 0.024], [0.012, 0.045]], 0.022, 0.003, mat), 0.014, 0.036, 0.03),
  );
  g.scale.setScalar(s);
  g.position.set(x, y, z);
  return g;
}

/** 扳機與護弓，z 是護弓後緣，y 是槍身底面 */
const guard = (y, z, mat, len = 0.14) => group(
  at(sideProfile([[0, 0], [-0.062, 0.022], [-0.062, len - 0.022], [0, len], [0, len - 0.016], [-0.048, len - 0.034], [-0.048, 0.034], [0, 0.016]],
    0.02, 0.003, mat), 0, y, z),
  box(0.012, 0.045, 0.014, M.iron, 0, y - 0.02, z + len * 0.5),
);
/** 托底板 */
const butt = (z, mat, h = 0.2, y = -0.08, w = 0.152) => group(box(w, h, 0.024, mat, 0, y, z), box(w * 0.8, 0.02, 0.07, mat, 0, y + h / 2, z + 0.03));
/** 把槍管和木托箍在一起 */
const band = (z, mat, w = 0.115, h = 0.1, y = 0.035, d = 0.032) => box(w, h, d, mat, 0, y, z);
/** 纏在 z 軸上的繩或皮條 */
export const wrap = (r, z0, z1, mat, n, y = 0) => group(Array.from({ length: n }, (_, i) => rod(r, (z1 - z0) / n * 0.72, mat, z0 + (z1 - z0) * (i + 0.5) / n, y)));
/** 拉栓槍的槍機；把手末端固定在 [0.145, 0.09, 0.12] */
const bolt = (mat, knob, len = 0.24, y = 0.135) => joint('bolt', [0, y, 0], [
  rod(0.023, len, mat, 0.17 + len / 2, y), rod(0.03, 0.05, mat, 0.15, y),
  box(0.12, 0.02, 0.02, mat, 0.08, 0.09, 0.12), ball(0.03, knob, 0.145, 0.09, 0.12),
]);
/** 望遠瞄具 */
const scope = (y, z0, z1, mat, ring) => group(
  rod(0.026, z1 - z0, mat, (z0 + z1) / 2, y), tube(0.026, 0.04, z1 - 0.02, z1 + 0.05, mat, y), rod(0.042, 0.03, ring, z1 + 0.06, y),
  rod(0.036, 0.06, mat, z0, y), rod(0.032, 0.004, M.recess, z1 + 0.076, y),
  box(0.03, 0.06, 0.03, ring, 0, y - 0.045, z0 + (z1 - z0) * 0.28), box(0.03, 0.06, 0.03, ring, 0, y - 0.045, z0 + (z1 - z0) * 0.78),
);

/** 劍身：亮刃包著中央較暗的劍脊。points 是半邊輪廓 [x, z]（由刃根到劍尖） */
function blade(points, z, { edge = M.steel, core = M.fuller, k = 0.48, thick = 0.008, tip = 0.9 } = {}) {
  const outline = (kx, kz) => [...mirror(points, 1).map(([x, y]) => [x * kx, y * kz]), ...mirror(points, -1).map(([x, y]) => [x * kx, y * kz]).reverse()];
  return at(group(flatProfile(outline(1, 1), thick, 0.007, edge), flatProfile(outline(k, tip), thick + 0.012, 0.003, core)), 0, 0, z);
}

function bowstring(x, tipZ, centerZ, y, material = M.string) {
  const segments = new THREE.Group();
  const reach = tipZ - centerZ;
  const length = Math.hypot(x, reach);
  for (const side of [-1, 1]) {
    const segment = box(0.018, 0.018, length, material, x * side / 2, y, (tipZ + centerZ) / 2);
    segment.rotation.y = Math.atan2(x * side, reach);
    // 以弩臂末端為轉軸，z 軸沿著弦指向中央
    segments.add(joint('string', [x * side, y, tipZ], [segment], { ry: Math.atan2(-x * side, -reach), x: x * side, y, tip: tipZ, reach: -reach, length }));
  }
  return segments;
}

/** 弩臂：金屬臂、末端弦扣、中央綁繩 */
function crossbowLimbs(span, centerZ, sweep, draw, material, { cap = M.brass, lash = M.rope, inlay = null } = {}) {
  const limbs = new THREE.Group();
  const tipZ = centerZ - sweep * 0.65;
  const outline = [
    [0, 0.045], [0.18, 0.045], [0.42, -0.25], [0.72, -0.94], [0.85, -0.97],
    [1, -0.65], [0.96, -0.53], [0.82, -0.73], [0.70, -0.61], [0.41, 0.026],
    [0.19, 0.30], [0, 0.30],
  ];
  const strip = [[0.2, 0.12], [0.41, -0.14], [0.7, -0.8], [0.72, -0.72], [0.42, -0.05], [0.2, 0.21]];
  for (const side of [-1, 1]) {
    const shape = (pts) => pts.map(([x, z]) => [x * span * side, centerZ + z * sweep]);
    limbs.add(at(flatProfile(shape(outline), 0.042, 0.009, material), 0, 0.077), box(0.063, 0.054, 0.061, cap, span * 0.97 * side, 0.078, tipZ));
    if (inlay) limbs.add(at(flatProfile(shape(strip), 0.062, 0.003, inlay), 0, 0.077));
    if (lash) limbs.add(box(0.03, 0.075, 0.11, lash, side * 0.105, 0.077, centerZ + sweep * 0.17), box(0.022, 0.07, 0.1, lash, side * 0.14, 0.077, centerZ + sweep * 0.15));
  }
  limbs.add(bowstring(span * 0.97, tipZ, centerZ - draw, 0.104));
  return limbs;
}
/** 搭在弩上的矢：木桿、鋼矢頭、尾羽 */
const boltOn = (z0, z1, y, fletch = M.redCloth) => joint('quarrel', [0, y, z0], [
  rod(0.011, z1 - z0, M.oak, (z0 + z1) / 2, y),
  at(flatProfile([[-0.034, z1 - 0.02], [0, z1 + 0.075], [0.034, z1 - 0.02]], 0.014, 0.005, M.steel), 0, y),
  box(0.052, 0.008, 0.085, fletch, 0, y + 0.004, z0 + 0.05),
]);

/** 弓身斜拿的角度與偏到左手的距離；弓的零件都畫在沒斜之前的平面上，動作在 bowMotion.js */
export const BOW_TILT = 0.28, BOW_X = -0.1;
const GRIP_X = 0.1; // 握把半寬，這裡面不會彎

/** 取輪廓 [x, z] 在 x0～x1 之間的部分 */
function sliceX(points, x0, x1) {
  const cut = (list, inside, x) => list.flatMap((p, i) => {
    const next = list[(i + 1) % list.length], out = inside(p[0]) ? [p] : [];
    if (inside(p[0]) !== inside(next[0])) out.push([x, p[1] + (next[1] - p[1]) * (x - p[0]) / (next[0] - p[0])]);
    return out;
  });
  return cut(cut(points, (x) => x >= x0, x0), (x) => x <= x1, x1);
}
/** 輪廓在 x 這個位置的中心 z */
const middleZ = (points, x) => {
  const zs = sliceX(points, x - 0.001, x + 0.001).map((p) => p[1]);
  return (Math.min(...zs) + Math.max(...zs)) / 2;
};

/**
 * 弓：limb 是右半邊的弓臂輪廓 [x, z]，strips 是貼在弓臂上的薄片 [輪廓, 厚度, 倒角, 材質]，extra 是握把與箍（依位置跟著各節弓臂動）。
 * 弓臂每邊切成兩節，弓弦分左右兩段，拉弓時才彎得起來。
 */
function bow(limb, thick, mat, stringX, stringZ, extra = [], strips = []) {
  const midX = GRIP_X + (stringX - GRIP_X) * 0.45, over = 0.012; // 兩節重疊一點，彎的時候不露縫
  const root = [GRIP_X, middleZ(limb, GRIP_X)], mid = [midX, middleZ(limb, midX)], tip = [stringX, stringZ];
  const pieces = group(extra).children.flatMap((o) => (o.isMesh ? [o] : [...o.children]));
  const center = (o) => { o.updateMatrix(); return new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position).getCenter(new THREE.Vector3()).applyMatrix4(o.matrix).x; };
  const placed = pieces.map((o) => ({ o, x: center(o) }));
  const slice = (x0, x1, side) => [[limb, thick, 0.008, mat], ...strips]
    .map(([points, ...look]) => [sliceX(points, x0, x1), ...look]).filter(([points]) => points.length > 2)
    .map(([points, ...look]) => flatProfile(mirror(points, side), ...look));
  const part = group(
    [-1, 1].map((side) => slice(0, GRIP_X + over, side)), placed.filter(({ x }) => Math.abs(x) <= GRIP_X + 0.06).map(({ o }) => o),
    [-1, 1].map((side) => {
      const on = (from, to) => placed.filter(({ x }) => Math.abs(x) > GRIP_X + 0.06 && x * side > from && x * side <= to).map(({ o }) => o);
      const data = { side, root, mid, tip };
      return [
        joint('limb', [root[0] * side, 0, root[1]], [slice(GRIP_X, midX + over, side), on(0, midX)], { ...data, part: 0 }),
        joint('limb', [mid[0] * side, 0, mid[1]], [slice(midX, 9, side), on(midX, 9)], { ...data, part: 1 }),
        // 弦的 z 軸由弓梢指向中央
        joint('bowstring', [stringX * side, 0.01, stringZ], [box(stringX, 0.018, 0.018, M.string, stringX / 2 * side, 0.01, stringZ),
          box(0.06, 0.024, 0.024, M.redCloth, 0.03 * side, 0.01, stringZ)], { ry: -Math.PI / 2 * side, side, y: 0.01, length: stringX }),
      ];
    }),
  );
  part.rotation.z = BOW_TILT;
  part.position.x = BOW_X;
  return part;
}
const both = (make) => [-1, 1].map(make);
/** 垂在武器旁的白羽毛 */
const plume = (len, w = 0.05) => flatProfile([[0, 0], [w * 0.5, len * 0.3], [w * 0.42, len * 0.75], [0, len], [-w * 0.42, len * 0.75], [-w * 0.5, len * 0.3]], 0.004, 0.002, M.feather);

/** 連弩的上弦拉桿：原點在轉軸 REPEATER_LEVER_PIVOT，繞 x 轉；把手在 REPEATER_LEVER_HANDLE */
export const REPEATER_LEVER_PIVOT = [0, 0.12, 0.6];
export const REPEATER_LEVER_HANDLE = [0, 0.2, -0.18];
export function makeRepeaterLever() {
  const g = new THREE.Group();
  g.position.set(...REPEATER_LEVER_PIVOT);
  const [, hy, hz] = REPEATER_LEVER_HANDLE;
  const len = Math.hypot(hy, hz);
  for (const side of [-1, 1]) {
    const arm = box(0.018, 0.018, len, M.steel, side * 0.065, hy / 2, hz / 2);
    arm.rotation.x = Math.atan2(hy, -hz);
    g.add(arm, box(0.024, 0.045, 0.045, M.brass, side * 0.065, 0, 0));
  }
  g.add(box(0.15, 0.03, 0.03, M.cherry, 0, hy, hz));
  return g;
}

// =========================================================
//  常用的槍托外形（[y, z]）
// =========================================================
/** 長槍托：butt 托底 z、fore 前護木前端 z */
const longStockShape = (back, fore) => [
  [0.014, back], [0.046, back + 0.08], [0.036, -0.08], [0.062, 0.12], [0.034, 0.36], [0.01, fore - 0.03],
  [-0.036, fore], [-0.058, 0.38], [-0.08, 0.12], [-0.066, -0.02], [-0.118, -0.15], [-0.176, back],
];
const longStock = (back, fore, mat, width = 0.112) => sideProfile(longStockShape(back, fore), width, 0.014, mat);
/** 折開式：shape 是整支槍身的輪廓，barrels 連同前護木繞 pivot 往下折 */
const breakAction = (pivot, shape, width, mat, barrels) => {
  const [rear, fore] = splitStock(shape, 0.22, width, 0.014, mat);
  return [rear, joint('barrel', pivot, [fore, ...barrels])];
};
const PISTOL = [
  [-0.218, -0.23], [-0.136, -0.20], [-0.07, -0.13], [0.046, 0.015], [0.06, 0.25],
  [0.005, 0.29], [-0.057, 0.25], [-0.067, 0.08], [-0.122, 0.018], [-0.204, -0.105], [-0.238, -0.18],
];
const HAND_XBOW = [
  [-0.172, -0.13], [-0.113, -0.117], [0.047, 0.013], [0.082, 0.21], [0.057, 0.403],
  [-0.031, 0.438], [-0.058, 0.245], [-0.07, 0.094], [-0.173, -0.055],
];
/** 手槍握把底部的帽 */
const pistolCap = (mat) => at(box(0.138, 0.05, 0.1, mat), 0, -0.225, -0.2, 0.45);

// =========================================================
//  各武器（id → 零件陣列）
// =========================================================
export const WEAPON_BUILDERS = {
  // ---------- 火器 ----------
  // 燧發長槍：核桃木全長槍托、三道黃銅箍
  musket: () => [
    longStock(-0.34, 0.92, M.walnut), barrel(0.032, 0.08, 1.254, 0.058, M.gunmetal, { ring: M.brass }),
    flintlock(0.07, 0.035, 0.16, M.steel), box(0.012, 0.05, 0.16, M.brass, -0.074, 0.02, 0.14),
    band(0.47, M.brass), band(0.7, M.brass), band(0.905, M.brass, 0.11, 0.095, 0.02, 0.05),
    rod(0.01, 0.42, M.oak, 1.03, -0.005), butt(-0.345, M.brass), guard(-0.075, 0.0, M.brass),
    box(0.014, 0.024, 0.024, M.brass, 0, 0.105, 1.2),
  ],
  // 騎兵短銃：短槍管、側邊掛環、紅色纏布
  carbine: () => [
    longStock(-0.3, 0.54, M.oak, 0.11), barrel(0.033, 0.08, 0.864, 0.058, M.gunmetal, { ring: M.brass }),
    flintlock(0.07, 0.035, 0.15, M.steel), band(0.33, M.brass), band(0.52, M.brass, 0.112, 0.1, 0.024, 0.045),
    box(0.012, 0.018, 0.24, M.brass, -0.08, 0.015, 0.15), at(hoop(0.036, 0.008, M.steel, 0), -0.09, -0.02, 0.17, 0, Math.PI / 2),
    box(0.146, 0.16, 0.03, M.redCloth, 0, -0.03, -0.1), box(0.146, 0.18, 0.03, M.redCloth, 0, -0.04, -0.145),
    butt(-0.305, M.brass, 0.19), guard(-0.075, -0.01, M.brass, 0.13), box(0.014, 0.022, 0.022, M.brass, 0, 0.105, 0.81),
  ],
  // 白樺獵槍：白樺木槍托留著黑樹皮紋，細長槍管，綠纏布、骨托底、槍口下垂白羽毛
  birchgun: () => [
    longStock(-0.35, 0.94, M.birch, 0.106), barrel(0.029, 0.08, 1.36, 0.058, M.gunmetal, { ring: M.steel }),
    flintlock(0.068, 0.035, 0.16, M.steel, M.iron), ...[[-0.27, 0.014], [-0.22, 0.026], [0.36, 0.012], [0.63, 0.024], [0.69, 0.012]].map(([z, d]) => box(0.137, z < 0 ? 0.16 : 0.09, d, M.birchBark, 0, z < 0 ? -0.055 : -0.012, z)),
    wrap(0.066, 0.43, 0.57, M.greenCloth, 4, 0.025), band(0.8, M.steel, 0.11, 0.098, 0.026), band(0.925, M.steel, 0.106, 0.092, 0.022, 0.04),
    rod(0.01, 0.4, M.oak, 1.08, -0.005), butt(-0.355, M.bone, 0.2, -0.082, 0.144), guard(-0.075, 0.0, M.steel), box(0.014, 0.024, 0.024, M.bone, 0, 0.102, 1.3),
    ...[0, 1].map((i) => at(plume(0.2 - i * 0.04), -0.065, 0.03 - i * 0.02, 0.6 + i * 0.03, 0.12, -2.75 - i * 0.35, 0)),
  ],
  // 民兵火槍：舊木頭、麻繩綁槍管、鐵皮補丁
  militiagun: () => [
    longStock(-0.32, 0.82, M.oldWood, 0.108), barrel(0.031, 0.08, 1.146, 0.056, M.iron),
    flintlock(0.068, 0.035, 0.15, M.iron, M.iron), wrap(0.066, 0.36, 0.48, M.rope, 4, 0.03), wrap(0.058, 0.69, 0.78, M.rope, 3, 0.03),
    box(0.142, 0.07, 0.075, M.iron, 0, -0.035, -0.22), guard(-0.072, 0.0, M.iron, 0.13), box(0.012, 0.02, 0.02, M.iron, 0, 0.1, 1.09),
  ],
  // 鏽火繩槍：裂開的舊木托、生鏽槍管、夾著火繩的蛇形桿，火繩垂在旁邊
  matchlock: () => [
    longStock(-0.3, 0.74, M.oldWood, 0.112), barrel(0.034, 0.08, 1.08, 0.056, M.rust, { ring: M.rust }),
    box(0.02, 0.06, 0.2, M.rust, 0.066, 0.03, 0.12), box(0.034, 0.02, 0.06, M.iron, 0.078, 0.066, 0.2),
    at(sideProfile([[0, -0.02], [0.07, -0.075], [0.125, -0.05], [0.14, 0.02], [0.118, 0.03], [0.1, -0.03], [0.065, -0.045], [0, 0.02]], 0.02, 0.003, M.rust), 0.084, 0.04, 0.1),
    ball(0.02, M.ember, 0.084, 0.165, 0.13), rod(0.012, 0.14, M.rope, 0.04, 0.17, 0.084), at(rod(0.012, 0.2, M.rope, 0), 0.1, 0.09, -0.07, -1.0),
    wrap(0.068, 0.3, 0.38, M.rope, 3, 0.028), wrap(0.064, 0.62, 0.7, M.rope, 3, 0.028), box(0.146, 0.06, 0.11, M.tan, 0, -0.045, -0.14),
    guard(-0.074, 0.0, M.rust, 0.12),
  ],
  // 鐵管槍：木板托、整根水管、接頭與鐵絲，尾端用彈簧撞針敲
  pipegun: () => [
    sideProfile([[0.0, -0.27], [0.03, -0.26], [0.03, 0.46], [-0.06, 0.46], [-0.07, 0.04], [-0.16, -0.12], [-0.17, -0.27]], 0.12, 0.008, M.oldWood),
    rod(0.052, 0.78, M.iron, 0.47, 0.066), rod(0.07, 0.1, M.rust, 0.16, 0.066), rod(0.066, 0.05, M.rust, 0.58, 0.066), rod(0.062, 0.04, M.rust, 0.84, 0.066),
    rod(0.04, 0.006, M.recess, 0.862, 0.066), rod(0.026, 0.12, M.steel, 0.06, 0.066), rod(0.045, 0.025, M.rust, -0.005, 0.066),
    wrap(0.085, 0.24, 0.32, M.rope, 4, 0.03), wrap(0.078, 0.4, 0.45, M.gunmetal, 3, 0.03), box(0.124, 0.05, 0.08, M.tan, 0, -0.02, -0.18),
    box(0.012, 0.06, 0.014, M.iron, 0, -0.08, 0.05), at(box(0.03, 0.012, 0.09, M.iron), 0, -0.095, 0.09, 0.5),
  ],
  // 刺客長銃：黑木托、包皮的粗消音管、黑鋼望遠瞄具，只有一點琥珀銅色
  silentgun: () => [
    longStock(-0.36, 0.78, M.blackStock, 0.1), barrel(0.027, 0.08, 1.02, 0.058, M.blackSteel),
    rod(0.056, 0.5, M.leather, 1.23, 0.058), rod(0.062, 0.03, M.bronze, 0.985, 0.058), rod(0.062, 0.03, M.bronze, 1.475, 0.058), rod(0.024, 0.006, M.recess, 1.492, 0.058),
    ...[1.1, 1.23, 1.36].map((z) => rod(0.059, 0.016, M.blackSteel, z, 0.058)),
    flintlock(0.064, 0.035, 0.15, M.blackSteel, M.bronze, 0.9), stock('sight', scope(0.175, 0.06, 0.46, M.blackSteel, M.bronze)),
    band(0.5, M.blackSteel, 0.106), band(0.75, M.bronze, 0.104, 0.092, 0.024, 0.03), ...[-0.06, -0.1, -0.14].map((z) => box(0.13, 0.15, 0.026, M.leather, 0, -0.03, z)),
    butt(-0.365, M.blackSteel, 0.2, -0.082, 0.134), guard(-0.075, 0.0, M.blackSteel),
  ],
  // 守軍火槍：深色木托、黑鐵件、深紅纏布，和城堡火槍手的制服一套
  gate_musket: () => [
    longStock(-0.34, 0.9, M.darkWood, 0.108), barrel(0.032, 0.08, 1.23, 0.058, M.blackSteel),
    flintlock(0.07, 0.035, 0.16, M.iron), band(0.52, M.iron), band(0.88, M.iron, 0.11, 0.095, 0.02, 0.05),
    box(0.146, 0.16, 0.03, M.redCloth, 0, -0.03, -0.1), box(0.146, 0.18, 0.03, M.redCloth, 0, -0.04, -0.145),
    rod(0.01, 0.42, M.oak, 1.0, -0.005), butt(-0.345, M.iron), guard(-0.075, 0.0, M.iron), box(0.014, 0.024, 0.024, M.brass, 0, 0.105, 1.18),
  ],
  // 拉栓步槍：櫻桃木托、黑鋼機匣、皮托墊、護圈準星
  rifle: () => [
    longStock(-0.33, 0.68, M.cherry, 0.104), barrel(0.028, 0.28, 1.176, 0.062, M.gunmetal, { ring: M.steel }),
    box(0.1, 0.09, 0.27, M.blackSteel, 0, 0.066, 0.17), box(0.106, 0.03, 0.2, M.steel, 0, 0.06, 0.17), bolt(M.steel, M.steel),
    box(0.06, 0.07, 0.13, M.blackSteel, 0, -0.085, 0.19), band(0.44, M.steel, 0.112), band(0.66, M.steel, 0.108, 0.095, 0.025, 0.04),
    box(0.135, 0.2, 0.05, M.leather, 0, -0.08, -0.35), guard(-0.075, -0.03, M.blackSteel, 0.12),
    hoop(0.02, 0.006, M.blackSteel, 1.12, 0.112), box(0.008, 0.03, 0.012, M.brass, 0, 0.105, 1.12), box(0.05, 0.03, 0.03, M.blackSteel, 0, 0.115, 0.42),
  ],
  // 獵鹿步槍：淺色木托鑲骨、銀槍管、黃銅望遠瞄具
  deerrifle: () => [
    longStock(-0.36, 0.98, M.oak, 0.104), barrel(0.029, 0.28, 1.3, 0.062, M.silver, { ring: M.silver }),
    box(0.1, 0.09, 0.27, M.blackSteel, 0, 0.066, 0.17), box(0.106, 0.034, 0.16, M.silver, 0, 0.06, 0.18), bolt(M.silver, M.bone),
    stock('sight', scope(0.2, 0.06, 0.48, M.blackSteel, M.brass)), ...[0.78, 0.83, 0.88].map((z) => box(0.138, 0.1, 0.03, M.leather, 0, 0.0, z)),
    band(0.97, M.silver, 0.106, 0.09, 0.025, 0.035), box(0.138, 0.06, 0.09, M.bone, 0, -0.06, -0.25), butt(-0.365, M.silver, 0.21, -0.085, 0.14),
    guard(-0.075, -0.03, M.silver, 0.12),
  ],
  // 輕型拉栓槍：短槍管、銀機匣、彎彈匣、綠色纏布握把
  lightrifle: () => [
    longStock(-0.3, 0.53, M.darkWood, 0.1), barrel(0.026, 0.26, 0.926, 0.062, M.gunmetal, { ring: M.silver }),
    box(0.1, 0.09, 0.25, M.silver, 0, 0.066, 0.16), box(0.106, 0.026, 0.18, M.blackSteel, 0, 0.062, 0.16), bolt(M.steel, M.silver, 0.2, 0.13),
    at(sideProfile([[0, -0.05], [-0.09, -0.035], [-0.16, 0.0], [-0.145, 0.075], [-0.08, 0.05], [0, 0.05]], 0.05, 0.006, M.blackSteel), 0, -0.04, 0.2),
    ...[0.36, 0.4, 0.44].map((z) => box(0.136, 0.13, 0.028, M.greenCloth, 0, -0.008, z)), band(0.52, M.silver, 0.104, 0.09, 0.025, 0.03),
    butt(-0.305, M.silver, 0.18, -0.08, 0.13), guard(-0.072, -0.05, M.silver, 0.12), box(0.012, 0.03, 0.02, M.silver, 0, 0.1, 0.88),
  ],
  // 王室拉栓槍：黑檀木托鑲金、金機匣、烤藍長槍管、藍寶石
  royalrifle: () => [
    longStock(-0.36, 0.78, M.blackStock, 0.106), barrel(0.03, 0.28, 1.28, 0.062, M.blued, { ring: M.gold }),
    box(0.112, 0.095, 0.28, M.gold, 0, 0.066, 0.18), box(0.118, 0.03, 0.2, M.blued, 0, 0.062, 0.18), bolt(M.steel, M.gold),
    gem(0.03, M.sapphire, -0.062, 0.062, 0.18), butt(-0.365, M.gold, 0.21, -0.085, 0.142),
    band(0.5, M.gold), band(0.75, M.gold, 0.112, 0.1, 0.025, 0.04), box(0.136, 0.014, 0.2, M.gold, 0, -0.03, -0.2),
    box(0.06, 0.07, 0.12, M.gold, 0, -0.085, 0.2), guard(-0.075, -0.04, M.gold, 0.12), box(0.016, 0.045, 0.03, M.gold, 0, 0.115, 1.22),
  ],
  // 城防重銃：鐵箍粗槍管、槍下掛牆鉤、銀飾厚木托
  wallgun: () => [
    sideProfile([
      [0.03, -0.42], [0.066, -0.3], [0.05, -0.06], [0.08, 0.14], [0.05, 0.6], [0.02, 1.02],
      [-0.05, 1.06], [-0.085, 0.5], [-0.11, 0.14], [-0.085, -0.02], [-0.15, -0.18], [-0.21, -0.42],
    ], 0.15, 0.018, M.darkWood),
    barrel(0.05, 0.08, 1.7, 0.08, M.iron, { ring: M.silver, breech: 0.3 }),
    ...[0.72, 0.98, 1.24, 1.48].map((z) => rod(0.06, 0.035, M.blackSteel, z, 0.08)),
    lathe([[0.05, 1.6], [0.078, 1.655], [0.078, 1.7], [0.036, 1.7]], M.blackSteel, 0.08),
    flintlock(0.1, 0.05, 0.18, M.silver, M.silver, 1.35), box(0.014, 0.07, 0.2, M.silver, -0.096, 0.02, 0.16),
    sideProfile([[-0.02, 1.0], [-0.21, 1.02], [-0.25, 0.96], [-0.22, 0.92], [-0.18, 0.97], [-0.02, 0.93]], 0.05, 0.008, M.iron),
    band(0.44, M.silver, 0.17, 0.14, 0.02, 0.05), band(1.02, M.blackSteel, 0.16, 0.14, 0.02, 0.06),
    box(0.18, 0.24, 0.06, M.leather, 0, -0.09, -0.44), guard(-0.1, -0.02, M.silver, 0.17),
  ],
  // 轉輪步槍：槍機中間外露的六孔大轉輪、上方橫樑、短前護木
  revolverrifle: () => [
    sideProfile([
      [0.014, -0.31], [0.046, -0.23], [0.036, -0.08], [0.07, 0.04], [0.07, 0.13],
      [-0.08, 0.13], [-0.075, 0.0], [-0.12, -0.13], [-0.176, -0.31],
    ], 0.104, 0.014, M.cherry),
    box(0.09, 0.2, 0.05, M.steel, 0, 0.045, 0.15), box(0.05, 0.026, 0.32, M.steel, 0, 0.162, 0.29), box(0.09, 0.2, 0.05, M.steel, 0, 0.045, 0.43),
    box(0.05, 0.026, 0.32, M.steel, 0, -0.072, 0.29),
    // 轉輪：六個彈巢圍著中軸
    joint('cylinder', [0, 0.045, 0.29], [rod(0.07, 0.2, M.blackSteel, 0.29, 0.045), rod(0.098, 0.025, M.brass, 0.195, 0.045),
    ...Array.from({ length: 6 }, (_, i) => {
      const a = i * Math.PI / 3, x = Math.cos(a) * 0.066, y = 0.045 + Math.sin(a) * 0.066;
      return group(rod(0.034, 0.2, M.gunmetal, 0.295, y, x), rod(0.02, 0.006, M.recess, 0.397, y, x));
    })]),
    barrel(0.03, 0.44, 1.06, 0.1, M.gunmetal, { ring: M.steel }),
    sideProfile([[0.066, 0.46], [0.066, 0.74], [0.02, 0.78], [-0.05, 0.72], [-0.06, 0.46]], 0.075, 0.012, M.cherry), band(0.72, M.brass, 0.106, 0.11, 0.04),
    at(sideProfile([[0, 0], [0.08, -0.045], [0.105, -0.015], [0.055, 0.004], [0, 0.03]], 0.028, 0.004, M.steel), 0, 0.12, 0.1),
    box(0.108, 0.05, 0.03, M.brass, 0, 0.045, 0.1), box(0.012, 0.03, 0.022, M.brass, 0, 0.145, 1.02), butt(-0.315, M.brass, 0.19, -0.08, 0.14), guard(-0.08, 0.0, M.steel, 0.13),
  ],
  // 管匣步槍：槍管下方一根長彈管、黃銅裝彈口、拉栓
  tuberifle: () => [
    longStock(-0.33, 0.56, M.darkWood, 0.106), barrel(0.028, 0.28, 1.17, 0.068, M.gunmetal, { ring: M.steel }),
    rod(0.025, 0.62, M.brass, 0.82, 0.004), rod(0.031, 0.04, M.steel, 1.12, 0.004),
    band(0.54, M.steel, 0.116, 0.12, 0.02, 0.04), band(0.84, M.steel, 0.075, 0.125, 0.036, 0.03), band(1.06, M.steel, 0.075, 0.125, 0.036, 0.03),
    box(0.104, 0.1, 0.28, M.steel, 0, 0.064, 0.18), box(0.11, 0.03, 0.2, M.blackSteel, 0, 0.064, 0.18), bolt(M.steel, M.brass),
    box(0.146, 0.055, 0.13, M.brass, 0, -0.025, 0.22), box(0.08, 0.02, 0.13, M.brass, 0, -0.088, 0.22), box(0.05, 0.024, 0.09, M.recess, 0, -0.092, 0.22),
    ...[0.4, 0.44, 0.48].map((z) => box(0.14, 0.09, 0.016, M.leather, 0, -0.01, z)),
    butt(-0.335, M.brass, 0.2, -0.08, 0.142), guard(-0.075, -0.05, M.steel, 0.12), box(0.012, 0.03, 0.02, M.brass, 0, 0.112, 1.13),
  ],
  // 雙管步槍：上下兩根長槍管、鋼機匣鑲銅、兩支外露擊錘
  overunder: () => [
    ...breakAction([0, -0.02, 0.3], longStockShape(-0.34, 0.66), 0.11, M.cherry, [
      ...[0.045, 0.125].map((y) => barrel(0.034, 0.3, 1.16, y, M.gunmetal, { ring: M.steel, breech: 0.16 })),
      ...[0.62, 0.92].map((z) => box(0.088, 0.17, 0.03, M.brass, 0, 0.085, z)), box(0.016, 0.02, 0.74, M.steel, 0, 0.166, 0.72), ball(0.014, M.brass, 0, 0.184, 1.12),
    ]), box(0.134, 0.17, 0.22, M.steel, 0, 0.055, 0.2), box(0.142, 0.06, 0.12, M.brass, 0, 0.045, 0.2),
    ...both((s) => at(sideProfile([[0, 0], [0.075, -0.045], [0.1, -0.012], [0.05, 0.004], [0, 0.03]], 0.024, 0.004, M.gunmetal), s * 0.045, 0.12, 0.1)),
    butt(-0.345, M.brass, 0.2, -0.08, 0.146), guard(-0.08, -0.02, M.steel, 0.16),
  ],
  // 四管排槍：四根槍管扇形排開，共用一塊鐵機座
  volleygun: () => [
    longStock(-0.33, 0.5, M.cherry, 0.13), box(0.27, 0.1, 0.2, M.blackSteel, 0, 0.055, 0.24), box(0.2, 0.112, 0.05, M.brass, 0, 0.055, 0.2),
    ...[-1.5, -0.5, 0.5, 1.5].map((i) => at(barrel(0.03, 0, 0.74, 0, M.gunmetal, { ring: M.brass, breech: 0.15 }), i * 0.062, 0.06, 0.28, 0, i * 0.075)),
    box(0.33, 0.035, 0.03, M.brass, 0, 0.02, 0.62), flintlock(0.13, 0.045, 0.2, M.steel), butt(-0.335, M.brass, 0.2, -0.08, 0.165),
    guard(-0.075, -0.01, M.brass, 0.14), box(0.14, 0.06, 0.09, M.leather, 0, -0.02, 0.4),
  ],
  // 喇叭槍：鐵槍管配銅喇叭口、麻繩握把
  blunderbuss: () => [
    sideProfile([
      [0.035, -0.27], [0.065, -0.20], [0.049, 0.01], [0.074, 0.18], [0.042, 0.55],
      [-0.058, 0.56], [-0.103, 0.23], [-0.071, 0.03], [-0.107, -0.11], [-0.18, -0.24],
    ], 0.143, 0.016, M.oldWood),
    tube(0.072, 0.06, 0.12, 0.5, M.iron), tube(0.06, 0.058, 0.46, 0.52, M.iron), stock('muzzle', lathe([[0.058, 0.46], [0.064, 0.6], [0.1, 0.76], [0.165, 0.85]], M.iron),
    lathe([[0.158, 0.835], [0.178, 0.85], [0.178, 0.885], [0.13, 0.885], [0.096, 0.8], [0.067, 0.7]], M.bronze), rod(0.068, 0.018, M.recess, 0.7)),
    rod(0.078, 0.03, M.bronze, 0.59), flintlock(0.088, 0.02, 0.2, M.iron, M.iron), ...[0.33, 0.37, 0.41].map((z) => box(0.186, 0.18, 0.026, M.rope, 0, -0.012, z)),
    guard(-0.09, 0.02, M.iron, 0.13), box(0.16, 0.19, 0.03, M.iron, 0, -0.07, -0.265),
  ],
  // 船用喇叭槍：整根黃銅槍管與特大喇叭口、繩環、藍布
  boatgun: () => [
    sideProfile([
      [0.035, -0.29], [0.068, -0.21], [0.05, 0.01], [0.078, 0.2], [0.045, 0.6],
      [-0.062, 0.61], [-0.11, 0.25], [-0.075, 0.03], [-0.112, -0.12], [-0.19, -0.26],
    ], 0.15, 0.016, M.cherry),
    tube(0.084, 0.068, 0.12, 0.7, M.brass), stock('muzzle', lathe([[0.067, 0.66], [0.078, 0.8], [0.13, 0.95], [0.225, 1.035]], M.brass),
    lathe([[0.215, 1.02], [0.238, 1.04], [0.238, 1.08], [0.17, 1.08], [0.12, 0.98], [0.075, 0.88]], M.steel), rod(0.075, 0.018, M.recess, 0.86), rod(0.088, 0.03, M.steel, 0.77)),
    rod(0.088, 0.03, M.steel, 0.65), flintlock(0.096, 0.025, 0.2, M.steel, M.brass, 1.1),
    box(0.19, 0.18, 0.03, M.blueCloth, 0, -0.03, -0.09), box(0.19, 0.2, 0.03, M.blueCloth, 0, -0.035, -0.135),
    butt(-0.29, M.brass, 0.2, -0.07, 0.185), guard(-0.095, 0.02, M.brass, 0.14), at(hoop(0.05, 0.012, M.rope, 0), 0, -0.13, 0.46, 0, Math.PI / 2),
  ],
  // 長管鳥槍：細長槍管、小喇叭口、綠纏布握把
  fowler: () => [
    longStock(-0.35, 0.8, M.walnut, 0.1), barrel(0.03, 0.08, 1.4, 0.058, M.gunmetal, { ring: M.brass, breech: 0.16 }),
    stock('muzzle', lathe([[0.031, 1.32], [0.036, 1.4], [0.056, 1.455], [0.04, 1.455], [0.026, 1.4]], M.brass, 0.058), rod(0.028, 0.01, M.recess, 1.4, 0.058)),
    flintlock(0.066, 0.035, 0.15, M.steel), band(0.44, M.brass, 0.106), band(0.78, M.brass, 0.104, 0.092, 0.024, 0.04),
    rod(0.009, 0.45, M.oak, 0.98, 0.006), butt(-0.355, M.brass, 0.2, -0.082, 0.138), guard(-0.075, 0.0, M.brass),
    ...[0.0, -0.045].map((z) => box(0.136, 0.15, 0.03, M.greenCloth, 0, -0.02, z - 0.1)),
  ],
  // 雙管獵槍：橡木托、並排雙管配肋條、兩支外露擊錘
  doublebarrel: () => [
    ...breakAction([0, -0.02, 0.29], [
      [0.026, -0.31], [0.055, -0.23], [0.049, -0.07], [0.078, 0.13], [0.045, 0.59],
      [-0.025, 0.63], [-0.105, 0.23], [-0.078, -0.025], [-0.139, -0.12], [-0.154, -0.31],
    ], 0.16, M.walnut, [
      both((s) => barrel(0.048, 0.26, 0.958, 0.056, M.gunmetal, { x: s * 0.066, ring: M.gunmetal, breech: 0.12 })),
      box(0.018, 0.022, 0.66, M.steel, 0, 0.1, 0.62), ball(0.012, M.brass, 0, 0.118, 0.93), box(0.18, 0.09, 0.03, M.brass, 0, 0.0, 0.6),
    ]), box(0.226, 0.105, 0.2, M.steel, 0, 0.015, 0.21), box(0.232, 0.05, 0.11, M.brass, 0, 0.005, 0.21),
    ...both((s) => group(at(sideProfile([[0, 0], [0.07, -0.04], [0.095, -0.012], [0.05, 0.004], [0, 0.03]], 0.024, 0.004, M.iron), s * 0.062, 0.06, 0.14))),
    butt(-0.315, M.brass, 0.19, -0.065, 0.195), guard(-0.09, -0.01, M.steel, 0.16),
  ],
  // 鎏金雙管：深紅木托、整塊金機匣、烤藍雙管
  gildeddouble: () => [
    ...breakAction([0, -0.02, 0.29], [
      [0.026, -0.33], [0.058, -0.24], [0.049, -0.07], [0.078, 0.13], [0.045, 0.62],
      [-0.025, 0.66], [-0.105, 0.23], [-0.078, -0.025], [-0.142, -0.13], [-0.16, -0.33],
    ], 0.163, M.redwood, [
      both((s) => barrel(0.049, 0.26, 1.036, 0.056, M.blued, { x: s * 0.068, ring: M.gold, breech: 0.2 })),
      box(0.022, 0.03, 0.62, M.gold, 0, 0.108, 0.68), box(0.19, 0.07, 0.05, M.gold, 0, 0, 0.64),
    ]), box(0.24, 0.115, 0.24, M.gold, 0, 0.018, 0.22),
    ...both((s) => group(at(sideProfile([[0, 0], [0.07, -0.04], [0.1, -0.012], [0.05, 0.004], [0, 0.03]], 0.026, 0.004, M.steel), s * 0.064, 0.07, 0.14),
      gem(0.026, M.sapphire, s * 0.12, 0.018, 0.22))),
    butt(-0.345, M.gold, 0.2, -0.066, 0.195), guard(-0.095, -0.01, M.gold, 0.16),
  ],
  // 短管雙管槍：鋸短的雙管、纏皮握把
  sawnoff: () => [
    sideProfile([
      [-0.2, -0.2], [-0.12, -0.18], [-0.06, -0.1], [0.05, 0.02], [0.075, 0.18],
      [-0.03, 0.2], [-0.09, 0.09], [-0.13, 0.0], [-0.21, -0.09], [-0.24, -0.16],
    ], 0.145, 0.016, M.walnut), box(0.2, 0.1, 0.16, M.steel, 0, 0.02, 0.17), box(0.206, 0.045, 0.09, M.brass, 0, 0.01, 0.17),
    ...both((s) => group(at(sideProfile([[0, 0], [0.065, -0.036], [0.088, -0.01], [0.046, 0.004], [0, 0.028]], 0.022, 0.004, M.iron), s * 0.056, 0.058, 0.11))),
    joint('barrel', [0, -0.02, 0.25], [both((s) => barrel(0.046, 0.23, 0.598, 0.056, M.gunmetal, { x: s * 0.062, ring: M.gunmetal, breech: 0.18 })), box(0.016, 0.02, 0.32, M.steel, 0, 0.098, 0.42)]),
    at(box(0.186, 0.17, 0.05, M.leather), 0, -0.11, -0.085, 0.5), at(box(0.186, 0.16, 0.05, M.leather), 0, -0.155, -0.125, 0.5),
    guard(-0.085, 0.0, M.steel, 0.12),
  ],
  // 燧發手槍：舊木握把、鐵槍管、麻繩箍
  flintpistol: () => [
    sideProfile(PISTOL, 0.096, 0.017, M.oldWood), barrel(0.042, 0.075, 0.428, 0.055, M.iron, { ring: M.bronze }),
    flintlock(0.066, 0.03, 0.12, M.iron, M.iron, 0.8), wrap(0.066, 0.2, 0.26, M.rope, 2, 0.02), pistolCap(M.bronze), guard(-0.058, 0.02, M.iron, 0.11),
  ],
  // 雙管手槍：上下兩根槍管、黃銅機匣、兩支擊錘
  twinpistol: () => [
    sideProfile(PISTOL, 0.096, 0.017, M.walnut), box(0.12, 0.115, 0.12, M.brass, 0, 0.066, 0.12),
    ...[0.045, 0.125].map((y) => barrel(0.036, 0.14, 0.428, y, M.gunmetal, { ring: M.steel })), box(0.09, 0.15, 0.022, M.brass, 0, 0.085, 0.31),
    ...both((s) => flintlock(s * 0.066, 0.045, 0.12, M.steel, M.steel, 0.72)), pistolCap(M.brass), guard(-0.058, 0.02, M.brass, 0.11),
  ],
  // 決鬥手槍：修長的八角槍管、銀飾、深色握把刻格紋
  duelpistol: () => [
    sideProfile([
      [-0.22, -0.24], [-0.14, -0.21], [-0.07, -0.13], [0.04, 0.01], [0.05, 0.3],
      [0.005, 0.34], [-0.05, 0.3], [-0.06, 0.08], [-0.12, 0.015], [-0.2, -0.11], [-0.24, -0.19],
    ], 0.088, 0.016, M.darkWood), barrel(0.032, 0.075, 0.588, 0.055, M.gunmetal, { ring: M.silver, breech: 0.3 }),
    flintlock(0.062, 0.03, 0.12, M.silver, M.silver, 0.8), box(0.012, 0.05, 0.17, M.silver, -0.06, 0.02, 0.13), box(0.1, 0.075, 0.024, M.silver, 0, 0.022, 0.3),
    ...[0, 1, 2].map((i) => at(box(0.126, 0.012, 0.075, M.silver), 0, -0.09 - i * 0.038, -0.075 - i * 0.034, 0.5)),
    box(0.128, 0.05, 0.085, M.silver, 0, -0.225, -0.21), guard(-0.055, 0.02, M.silver, 0.12), box(0.01, 0.022, 0.022, M.silver, 0, 0.1, 0.55),
    rod(0.008, 0.2, M.oak, 0.42, 0.0),
  ],
  // 軍官手槍：胡桃木握把、亮鋼槍管與槍機、黃銅帽、紅色纏布與掛環
  officerpistol: () => [
    sideProfile(PISTOL, 0.094, 0.017, M.walnut), barrel(0.038, 0.075, 0.51, 0.055, M.steel, { ring: M.brass }),
    flintlock(0.064, 0.03, 0.12, M.steel, M.brass, 0.8), box(0.012, 0.045, 0.15, M.brass, -0.062, 0.02, 0.12), box(0.104, 0.08, 0.026, M.brass, 0, 0.022, 0.25),
    ...[0, 1].map((i) => at(box(0.13, 0.03, 0.1, M.redCloth), 0, -0.1 - i * 0.04, -0.09 - i * 0.034, 0.5)), rod(0.008, 0.16, M.steel, 0.37, 0.0),
    pistolCap(M.brass), at(hoop(0.026, 0.007, M.steel, 0), 0, -0.262, -0.215, 0, Math.PI / 2), guard(-0.058, 0.02, M.brass, 0.11), box(0.01, 0.022, 0.02, M.brass, 0, 0.108, 0.48),
  ],
  // 王室決鬥槍：白骨握把、上下兩根烤藍長槍管、金槍機
  royalpistol: () => [
    sideProfile([
      [-0.22, -0.24], [-0.14, -0.21], [-0.07, -0.13], [0.04, 0.01], [0.05, 0.3],
      [0.005, 0.34], [-0.05, 0.3], [-0.06, 0.08], [-0.12, 0.015], [-0.2, -0.11], [-0.24, -0.19],
    ], 0.095, 0.016, M.bone), box(0.13, 0.12, 0.15, M.gold, 0, 0.065, 0.12),
    ...[0.045, 0.12].map((y) => barrel(0.034, 0.16, 0.566, y, M.blued, { ring: M.gold, breech: 0.18 })), box(0.09, 0.15, 0.025, M.gold, 0, 0.075, 0.36),
    ...both((s) => flintlock(s * 0.07, 0.05, 0.12, M.steel, M.gold, 0.72)), box(0.134, 0.05, 0.085, M.gold, 0, -0.225, -0.21),
    gem(0.03, M.sapphire, 0, -0.262, -0.225), guard(-0.055, 0.02, M.gold, 0.12),
  ],
  // 轉管手槍：一束五根短槍管繞著轉軸、黃銅轉筒
  pepperbox: () => [
    sideProfile(PISTOL.map(([y, z]) => [y, Math.min(z, 0.14)]), 0.096, 0.016, M.cherry), rod(0.088, 0.07, M.brass, 0.155, 0.055), rod(0.07, 0.05, M.steel, 0.1, 0.055),
    ...Array.from({ length: 5 }, (_, i) => {
      const a = Math.PI / 2 + i * Math.PI * 2 / 5;
      return group(rod(0.029, 0.25, M.gunmetal, 0.31, 0.055 + Math.sin(a) * 0.052, Math.cos(a) * 0.052), rod(0.018, 0.006, M.recess, 0.435, 0.055 + Math.sin(a) * 0.052, Math.cos(a) * 0.052));
    }),
    rod(0.02, 0.29, M.steel, 0.31, 0.055), hoop(0.082, 0.009, M.brass, 0.385, 0.055),
    at(sideProfile([[0, 0], [0.08, -0.045], [0.105, -0.015], [0.055, 0.004], [0, 0.03]], 0.026, 0.004, M.steel), 0, 0.09, 0.06),
    pistolCap(M.brass), guard(-0.058, 0.01, M.brass, 0.11),
  ],

  // ---------- 弓 ----------
  // 長弓：紫杉木、角質弓梢、皮握把
  longbow: () => [bow([
    [0, 0.46], [0.17, 0.45], [0.35, 0.38], [0.51, 0.25], [0.65, 0.07], [0.72, -0.015],
    [0.67, 0.12], [0.545, 0.29], [0.39, 0.43], [0.18, 0.52], [0, 0.54],
  ], 0.043, M.walnut, 0.71, -0.003, [
    box(0.2, 0.064, 0.107, M.leather, 0, 0, 0.5), ...both((s) => group(box(0.024, 0.07, 0.115, M.brass, s * 0.112, 0, 0.497),
      at(box(0.03, 0.06, 0.1, M.rope), s * 0.4, 0, 0.385, 0, s * 0.62), box(0.05, 0.056, 0.055, M.bone, s * 0.705, 0, 0.018))),
  ])],
  // 反曲獵弓：弓梢往前反彎、綠纏布、羽飾
  recurve: () => [bow([
    [0, 0.45], [0.15, 0.43], [0.3, 0.33], [0.41, 0.16], [0.45, 0.05], [0.5, 0.05], [0.55, 0.13],
    [0.53, 0.155], [0.49, 0.1], [0.47, 0.1], [0.44, 0.2], [0.33, 0.39], [0.16, 0.5], [0, 0.52],
  ], 0.04, M.oak, 0.46, 0.045, [
    box(0.17, 0.06, 0.1, M.leather, 0, 0, 0.47), ...both((s) => group(box(0.03, 0.066, 0.108, M.greenCloth, s * 0.1, 0, 0.468),
      at(box(0.03, 0.056, 0.1, M.greenCloth), s * 0.335, 0, 0.31, 0, s * 0.95), at(box(0.045, 0.056, 0.05, M.bone), s * 0.535, 0, 0.135, 0, s * 0.6))),
    at(flatProfile([[0, 0], [0.028, 0.05], [0.02, 0.15], [0, 0.18], [-0.02, 0.15], [-0.028, 0.05]], 0.004, 0.002, M.redCloth), 0.15, 0.03, 0.4, 0, 0, -2.6),
  ])],
  // 戰弓：又長又粗、深色木、鋼箍、骨弓梢、紅握把
  warbow: () => [bow([
    [0, 0.45], [0.195, 0.44], [0.4, 0.37], [0.587, 0.24], [0.747, 0.06], [0.828, -0.015],
    [0.775, 0.13], [0.627, 0.305], [0.448, 0.445], [0.207, 0.54], [0, 0.56],
  ], 0.055, M.cherry, 0.82, -0.003, [
    box(0.22, 0.078, 0.128, M.redCloth, 0, 0, 0.5), ...both((s) => group(box(0.03, 0.086, 0.136, M.steel, s * 0.125, 0, 0.498),
      at(box(0.032, 0.08, 0.12, M.steel), s * 0.37, 0, 0.432, 0, s * 0.4), at(box(0.032, 0.08, 0.115, M.steel), s * 0.585, 0, 0.285, 0, s * 0.75),
      box(0.065, 0.068, 0.07, M.bone, s * 0.8, 0, 0.022))),
  ])],
  // 角木長弓：黑角弓身、內側貼白骨、弓梢大幅反翹並套金
  hornbow: () => [bow([
    [0, 0.44], [0.18, 0.45], [0.36, 0.36], [0.5, 0.19], [0.6, 0.04], [0.68, 0.03], [0.79, 0.19],
    [0.755, 0.215], [0.67, 0.115], [0.63, 0.12], [0.555, 0.26], [0.4, 0.45], [0.19, 0.54], [0, 0.52],
  ], 0.046, M.horn, 0.65, 0.022, [
    box(0.2, 0.07, 0.112, M.redwood, 0, 0, 0.485), ...both((s) => group(
      box(0.07, 0.066, 0.05, M.gold, 0.755 * s, 0, 0.18), box(0.035, 0.075, 0.115, M.gold, 0.13 * s, 0, 0.495),
      at(box(0.03, 0.07, 0.11, M.gold), s * 0.465, 0, 0.3, 0, s * 0.9))),
  ], [[[[0.1, 0.452], [0.19, 0.446], [0.36, 0.356], [0.5, 0.186], [0.585, 0.055], [0.6, 0.085], [0.515, 0.222], [0.37, 0.395], [0.19, 0.485], [0.1, 0.485]], 0.06, 0.006, M.bone]])],

  // 白樺短弓：短而寬的白樺木弓身，黑色樹皮紋、綠布握把
  birchbow: () => [bow([
    [0, 0.44], [0.16, 0.42], [0.32, 0.32], [0.45, 0.16], [0.53, 0.03],
    [0.565, 0.045], [0.5, 0.2], [0.36, 0.38], [0.18, 0.49], [0, 0.51],
  ], 0.044, M.birch, 0.535, 0.045, [
    box(0.17, 0.062, 0.1, M.greenCloth, 0, 0, 0.462), ...both((s) => group(box(0.026, 0.068, 0.108, M.leather, s * 0.1, 0, 0.462),
      ...[[0.2, 0.43, 0.32, 0.014], [0.27, 0.392, 0.5, 0.022], [0.4, 0.27, 0.85, 0.014], [0.45, 0.205, 0.95, 0.02]].map(([x, z, ry, d]) => at(box(d, 0.064, 0.1, M.birchBark), s * x, 0, z, 0, s * ry)),
      box(0.05, 0.056, 0.05, M.leather, s * 0.54, 0, 0.05))),
    at(plume(0.17), 0.13, 0.03, 0.44, 0, 0.3, 0),
  ])],
  // 鹿角戰弓：深色木弓身，整支弓臂是分叉的鹿角，銀箍綠握把
  antlerbow: () => [bow([
    [0, 0.45], [0.19, 0.445], [0.39, 0.375], [0.57, 0.235], [0.72, 0.05], [0.8, -0.005],
    [0.755, 0.13], [0.61, 0.31], [0.43, 0.45], [0.2, 0.54], [0, 0.56],
  ], 0.052, M.bone, 0.79, 0.008, [
    box(0.21, 0.076, 0.122, M.greenCloth, 0, 0, 0.503), ...both((s) => group(box(0.034, 0.086, 0.134, M.silver, s * 0.125, 0, 0.5),
      // 往前伸的角叉
      ...[[[0.27, 0.46], [0.33, 0.45], [0.375, 0.56], [0.36, 0.65]], [[0.47, 0.37], [0.53, 0.33], [0.6, 0.44], [0.6, 0.54]], [[0.65, 0.2], [0.69, 0.15], [0.765, 0.23], [0.79, 0.31]]]
        .map((pts) => flatProfile(mirror(pts, s), 0.036, 0.01, M.bone)),
      at(box(0.03, 0.08, 0.115, M.silver), s * 0.415, 0, 0.405, 0, s * 0.55), box(0.06, 0.066, 0.06, M.silver, s * 0.785, 0, 0.02))),
    at(plume(0.2, 0.055), -0.14, 0.04, 0.46, 0, -0.3, 0),
  ], [[[[0.1, 0.45], [0.19, 0.447], [0.39, 0.377], [0.56, 0.245], [0.575, 0.262], [0.405, 0.405], [0.195, 0.485], [0.1, 0.49]], 0.064, 0.005, M.darkWood]])],

  // 靜林長弓（艾利昂）：白色弓身嵌深綠漆面與銀線，銀葉沿弓身攀附，弓梢像鹿角一樣分叉並包銀
  still_bow: () => [bow([
    [0, 0.468], [0.18, 0.458], [0.37, 0.388], [0.55, 0.25], [0.7, 0.066], [0.79, -0.03],
    [0.742, 0.08], [0.58, 0.281], [0.394, 0.426], [0.188, 0.505], [0, 0.522],
  ], 0.038, M.whiteWood, 0.78, -0.012, [
    box(0.17, 0.06, 0.088, M.greenCloth, 0, 0, 0.495), gem(0.024, M.emerald, 0, -0.012, 0.562),
    ...both((s) => {
      const flat = (pts, thick, bevel, mat) => flatProfile(mirror(pts, s), thick, bevel, mat);
      // 銀葉：薄片貼在弓身上下兩面，從一點沿 [dx, dz] 方向長出
      const leaf = (x, z, dx, dz, len = 0.12) => {
        const l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, w = len * 0.19;
        const pts = [[0, 0], [0.2, 0.75], [0.42, 1], [0.68, 0.72], [1, 0], [0.68, -0.72], [0.42, -1], [0.2, -0.75]].map(([k, n]) => [x + ux * len * k - uz * w * n, z + uz * len * k + ux * w * n]);
        return [-0.032, 0.032].map((y) => at(flat(pts, 0.006, 0.003, M.silver), 0, y, 0));
      };
      return group(
        // 握把兩端的雙層銀箍，與前方一對小銀鹿角（中間留給箭通過）
        box(0.018, 0.072, 0.1, M.silver, s * 0.094, 0, 0.494), box(0.01, 0.066, 0.092, M.silver, s * 0.122, 0, 0.491),
        flat([[0, 0.53], [0.03, 0.526], [0.062, 0.56], [0.082, 0.61], [0.078, 0.672], [0.062, 0.618], [0.034, 0.578], [0, 0.562]], 0.022, 0.004, M.silver),
        flat([[0.056, 0.566], [0.074, 0.572], [0.108, 0.588], [0.128, 0.63], [0.1, 0.608], [0.07, 0.6]], 0.02, 0.003, M.silver),
        // 弓梢往外延伸的主叉、往前岔開的短叉，叉尖包銀
        flat([[0.7, 0.048], [0.785, -0.036], [0.862, -0.026], [0.925, 0.034], [0.965, 0.13], [0.975, 0.26], [0.938, 0.145], [0.9, 0.064], [0.85, 0.018], [0.792, 0.018], [0.735, 0.08]], 0.032, 0.007, M.whiteWood),
        flat([[0.7, 0.09], [0.74, 0.052], [0.788, 0.112], [0.82, 0.2], [0.826, 0.34], [0.792, 0.212], [0.758, 0.146]], 0.03, 0.006, M.whiteWood),
        flat([[0.924, 0.108], [0.952, 0.092], [0.967, 0.13], [0.978, 0.285], [0.937, 0.146]], 0.036, 0.009, M.silver),
        flat([[0.781, 0.186], [0.81, 0.17], [0.822, 0.2], [0.829, 0.365], [0.791, 0.213]], 0.034, 0.008, M.silver),
        // 弓身中段往前長出的小銀枝
        flat([[0.4, 0.404], [0.432, 0.382], [0.478, 0.43], [0.494, 0.505], [0.462, 0.45], [0.43, 0.42]], 0.026, 0.004, M.silver),
        flat([[0.452, 0.424], [0.47, 0.408], [0.522, 0.424], [0.548, 0.468], [0.508, 0.446]], 0.024, 0.003, M.silver),
        // 沿弓身兩側交錯的銀葉
        leaf(0.15, 0.49, 1, 0.12), leaf(0.215, 0.476, 0.85, -0.65, 0.1), leaf(0.262, 0.462, 1, -0.02),
        leaf(0.415, 0.386, 0.6, -0.85, 0.1), leaf(0.44, 0.366, 1, -0.22), leaf(0.51, 0.31, 0.3, -0.95, 0.1),
        leaf(0.615, 0.204, 0.92, -0.35, 0.11), leaf(0.635, 0.178, 0.25, -0.97, 0.09),
        // 銀箍各嵌一顆綠寶石，上下兩面都看得到
        at(box(0.026, 0.054, 0.082, M.silver), s * 0.348, 0, 0.424, 0, s * 0.5), gem(0.046, M.emerald, s * 0.348, 0, 0.424),
        at(box(0.022, 0.054, 0.076, M.silver), s * 0.585, 0, 0.243, 0, s * 0.85), gem(0.044, M.emerald, s * 0.585, 0, 0.243),
        at(box(0.04, 0.05, 0.05, M.silver), s * 0.742, 0, 0.038, 0, s * 0.85), gem(0.04, M.emerald, s * 0.742, 0, 0.038));
    }),
  ], [
    [[[0.1, 0.477], [0.183, 0.469], [0.378, 0.399], [0.558, 0.262], [0.7, 0.085], [0.712, 0.095], [0.574, 0.274], [0.388, 0.416], [0.187, 0.494], [0.1, 0.505]], 0.052, 0.003, M.greenLacquer],
    [[[0.1, 0.488], [0.185, 0.479], [0.382, 0.405], [0.564, 0.266], [0.704, 0.089], [0.708, 0.092], [0.569, 0.27], [0.385, 0.41], [0.186, 0.484], [0.1, 0.494]], 0.057, 0.002, M.silver],
  ])],

  // ---------- 弩 ----------
  // 絞盤獵弩：白樺弩身、寬大的角木弩臂，後方一對手搖絞盤
  windlassxbow: () => [
    sideProfile([
      [0.024, -0.3], [0.08, -0.2], [0.06, -0.02], [0.112, 0.17], [0.095, 0.48],
      [0.09, 0.8], [-0.018, 0.85], [-0.072, 0.74], [-0.106, 0.42], [-0.06, 0.09], [-0.138, -0.24],
    ], 0.13, 0.018, M.birch),
    at(flatProfile([[-0.036, 0.18], [-0.036, 0.76], [-0.022, 0.81], [0.022, 0.81], [0.036, 0.76], [0.036, 0.18]], 0.02, 0.006, M.darkWood), 0, 0.113),
    crossbowLimbs(0.78, 0.73, 0.3, 0.4, M.horn, { cap: M.bone, lash: M.greenCloth, inlay: M.bone }),
    box(0.19, 0.1, 0.09, M.steel, 0, 0.077, 0.73), box(0.09, 0.052, 0.07, M.steel, 0, 0.127, 0.31), boltOn(0.35, 0.84, 0.146, M.feather),
    ...[0.44, 0.52, 0.6].map((z, i) => box(0.137, 0.09, i === 1 ? 0.024 : 0.012, M.birchBark, 0, 0.0, z)),
    // 絞盤：橫軸、纏繩、兩側的大轉輪與把手
    at(rod(0.022, 0.4, M.iron, 0), 0, 0.075, -0.24, 0, Math.PI / 2), at(rod(0.04, 0.13, M.rope, 0), 0, 0.075, -0.24, 0, Math.PI / 2),
    ...both((s) => group(at(hoop(0.082, 0.013, M.steel, 0), s * 0.19, 0.075, -0.24, 0, Math.PI / 2), box(0.016, 0.16, 0.018, M.steel, s * 0.19, 0.075, -0.24), box(0.016, 0.018, 0.16, M.steel, s * 0.19, 0.075, -0.24),
      at(rod(0.016, 0.07, M.darkWood, 0), s * 0.23, 0.15, -0.24, 0, Math.PI / 2), box(0.011, 0.011, 0.5, M.rope, s * 0.04, 0.142, 0.02))),
    hoop(0.066, 0.012, M.iron, 0.92, 0.03), box(0.145, 0.17, 0.05, M.leather, 0, -0.05, -0.12), guard(-0.085, 0.05, M.iron, 0.16),
  ],
  // 十字弩：核桃木弩身、鋼弩臂、麻繩綁臂、腳鐙
  crossbow: () => [
    sideProfile([
      [0.024, -0.28], [0.072, -0.19], [0.054, -0.022], [0.105, 0.16], [0.088, 0.45],
      [0.083, 0.76], [-0.016, 0.805], [-0.069, 0.70], [-0.10, 0.39], [-0.057, 0.08], [-0.132, -0.22],
    ], 0.12, 0.017, M.walnut),
    at(flatProfile([[-0.036, 0.16], [-0.036, 0.72], [-0.02, 0.77], [0.02, 0.77], [0.036, 0.72], [0.036, 0.16]], 0.019, 0.006, M.bone), 0, 0.105),
    crossbowLimbs(0.67, 0.694, 0.265, 0.37, M.gunmetal), box(0.17, 0.09, 0.08, M.brass, 0, 0.072, 0.69), box(0.085, 0.05, 0.07, M.brass, 0, 0.118, 0.3),
    boltOn(0.34, 0.79, 0.137), hoop(0.062, 0.011, M.iron, 0.86, 0.03), box(0.14, 0.17, 0.026, M.brass, 0, -0.045, -0.29), guard(-0.08, 0.04, M.iron, 0.15),
  ],
  // 重弩：粗壯弩身、銀面鋼弩臂、踏環、尾端絞盤
  heavyxbow: () => [
    sideProfile([
      [0.024, -0.3], [0.08, -0.2], [0.06, -0.02], [0.115, 0.17], [0.098, 0.48],
      [0.093, 0.82], [-0.018, 0.87], [-0.075, 0.75], [-0.11, 0.42], [-0.062, 0.09], [-0.14, -0.24],
    ], 0.14, 0.018, M.darkWood),
    at(flatProfile([[-0.04, 0.18], [-0.04, 0.78], [-0.024, 0.83], [0.024, 0.83], [0.04, 0.78], [0.04, 0.18]], 0.02, 0.006, M.silver), 0, 0.116),
    crossbowLimbs(0.8, 0.75, 0.3, 0.4, M.blackSteel, { cap: M.silver, lash: M.leather, inlay: M.silver }),
    box(0.21, 0.105, 0.1, M.silver, 0, 0.078, 0.75), box(0.1, 0.055, 0.08, M.silver, 0, 0.13, 0.32), boltOn(0.36, 0.86, 0.15, M.blueCloth),
    ...both((s) => group(box(0.02, 0.022, 0.16, M.iron, s * 0.08, 0.02, 0.93), box(0.02, 0.02, 0.13, M.iron, s * 0.15, 0.06, -0.31),
      ball(0.022, M.cherry, s * 0.165, 0.06, -0.375), box(0.012, 0.012, 0.44, M.rope, s * 0.035, 0.145, -0.02))),
    box(0.18, 0.022, 0.022, M.iron, 0, 0.02, 1.01), box(0.3, 0.05, 0.05, M.iron, 0, 0.06, -0.26), at(rod(0.036, 0.12, M.rope, 0), 0, 0.06, -0.26, 0, Math.PI / 2),
    guard(-0.085, 0.05, M.silver, 0.17),
  ],
  // 連弩：深色弩身、木弩匣配銅箍、鋼拉桿（賈許的外裝疊在上面，大小不能改）
  'repeater:body': () => [
    sideProfile([
      [0.024, -0.26], [0.072, -0.18], [0.054, -0.02], [0.1, 0.15], [0.085, 0.42],
      [0.08, 0.68], [-0.016, 0.72], [-0.066, 0.64], [-0.096, 0.37], [-0.057, 0.08], [-0.128, -0.2],
    ], 0.13, 0.017, M.darkWood),
    at(flatProfile([[-0.04, 0.17], [-0.043, 0.6], [-0.024, 0.69], [0.024, 0.69], [0.043, 0.6], [0.04, 0.17]], 0.019, 0.008, M.steel), 0, 0.105),
    crossbowLimbs(0.52, 0.62, 0.21, 0.24, M.gunmetal), box(0.16, 0.08, 0.1, M.brass, 0, 0.075, 0.61),
    joint('magazine', [0, 0.19, 0.4], [stock('magazine', box(0.1, 0.13, 0.34, M.cherry, 0, 0.19, 0.4), box(0.112, 0.142, 0.03, M.brass, 0, 0.19, 0.28), box(0.112, 0.142, 0.03, M.brass, 0, 0.19, 0.52),
      box(0.06, 0.016, 0.16, M.brass, 0, 0.258, 0.4))]), ...[0.15, 0.19, 0.23].map((y) => box(0.022, 0.022, 0.05, M.steel, 0, y, 0.585)),
    box(0.14, 0.15, 0.024, M.brass, 0, -0.045, -0.265), guard(-0.075, 0.03, M.iron, 0.14),
  ],
  // 手弩：舊木握把、鐵弩臂、麻繩
  handxbow: () => [
    sideProfile(HAND_XBOW, 0.1, 0.016, M.oldWood), crossbowLimbs(0.322, 0.365, 0.112, 0.19, M.iron, { cap: M.iron }),
    box(0.11, 0.03, 0.12, M.iron, 0, 0.076, 0.15), boltOn(0.17, 0.41, 0.108, M.oldWood), at(box(0.142, 0.05, 0.15, M.rope), 0, -0.09, -0.045, 0.75),
    guard(-0.06, 0.03, M.iron, 0.11),
  ],
  // 雙臂手弩：上下兩組弩臂、黃銅機匣
  twinhandxbow: () => [
    sideProfile(HAND_XBOW, 0.1, 0.016, M.walnut), crossbowLimbs(0.322, 0.365, 0.112, 0.19, M.gunmetal, { lash: null }),
    at(crossbowLimbs(0.322, 0.365, 0.112, 0.19, M.gunmetal, { lash: null }), 0, 0.078), box(0.125, 0.125, 0.15, M.brass, 0, 0.09, 0.15),
    ...both((s) => box(0.018, 0.14, 0.05, M.brass, s * 0.06, 0.11, 0.37)), boltOn(0.2, 0.41, 0.108), boltOn(0.2, 0.41, 0.186),
    at(box(0.142, 0.04, 0.15, M.brass), 0, -0.135, -0.095, 0.6), guard(-0.06, 0.03, M.brass, 0.11),
  ],
  // 暗殺手弩：黑色弩身、往後收的細鋼弩臂、暗紅纏布
  assassinxbow: () => [
    sideProfile(HAND_XBOW, 0.088, 0.014, M.blackStock), crossbowLimbs(0.29, 0.39, 0.2, 0.2, M.blackSteel, { cap: M.steel, lash: null, inlay: M.steel }),
    box(0.1, 0.06, 0.07, M.steel, 0, 0.077, 0.4), box(0.09, 0.034, 0.12, M.blackSteel, 0, 0.08, 0.15), boltOn(0.17, 0.44, 0.112, M.redCloth),
    ...[0, 1, 2].map((i) => at(box(0.124, 0.026, 0.145, M.redCloth), 0, -0.05 - i * 0.04, -0.008 - i * 0.034, 0.7)), rod(0.016, 0.12, M.steel, 0.44, -0.012),
    guard(-0.06, 0.03, M.steel, 0.11),
  ],

  // ---------- 長柄 ----------
  // 長槍：葉形矛頭、藍色纏布、鐵鐏
  // 葉刃長矛：最長的矛，大片葉形矛刃，刃下一圈白毛與綠布條
  leafspear: () => [
    rod(0.029, 2.36, M.darkWood, 0.68), wrap(0.036, -0.12, 0.14, M.leather, 5), wrap(0.036, 0.54, 0.72, M.leather, 4), tube(0.05, 0.034, 1.7, 1.84, M.steel),
    tube(0.066, 0.036, 1.5, 1.68, M.feather, 0, 0, 7), tube(0.056, 0.034, 1.42, 1.56, M.feather, 0, 0, 6),
    rod(0.043, 0.035, M.greenCloth, 1.69), at(box(0.045, 0.01, 0.24, M.greenCloth), 0.05, 0, 1.58, 0, -0.3), at(box(0.045, 0.01, 0.2, M.greenCloth), -0.045, 0, 1.6, 0, 0.3),
    tube(0.012, 0.038, -0.6, -0.5, M.bone), blade([[0.026, 0], [0.075, 0.08], [0.122, 0.19], [0.12, 0.29], [0.07, 0.44], [0, 0.58]], 1.8, { thick: 0.012, k: 0.22, core: M.gunmetal }),
  ],
  spear: () => [
    rod(0.029, 2.2, M.oak, 0.62), wrap(0.036, -0.12, 0.14, M.leather, 5), wrap(0.036, 0.54, 0.72, M.leather, 4), tube(0.05, 0.036, 1.56, 1.74, M.brass),
    rod(0.04, 0.03, M.blueCloth, 1.54), at(box(0.05, 0.012, 0.17, M.blueCloth), 0.05, 0, 1.47, 0, -0.35), at(box(0.05, 0.012, 0.15, M.blueCloth), -0.045, 0, 1.48, 0, 0.35),
    tube(0.012, 0.038, -0.56, -0.46, M.iron), blade([[0.028, 0], [0.066, 0.075], [0.097, 0.15], [0.067, 0.25], [0, 0.41]], 1.69, { thick: 0.012, k: 0.3 }),
  ],
  // 獵豬矛：短柄、寬葉矛頭、橫檔、皮條交叉
  boarspear: () => [
    rod(0.03, 1.85, M.walnut, 0.45), wrap(0.037, -0.12, 0.14, M.tan, 5), wrap(0.037, 0.46, 0.66, M.tan, 4), rod(0.046, 0.16, M.gunmetal, 1.43),
    box(0.34, 0.032, 0.036, M.steel, 0, 0, 1.5), ...both((s) => ball(0.026, M.brass, s * 0.175, 0, 1.5)), rod(0.04, 0.06, M.brass, -0.47),
    blade([[0.03, 0], [0.09, 0.1], [0.108, 0.2], [0.06, 0.32], [0, 0.44]], 1.52, { thick: 0.013, k: 0.35 }),
  ],
  // 長柄斧：大斧刃配亮刃口、背後尖鉤、頂端矛尖
  poleaxe: () => [
    rod(0.03, 2.2, M.darkWood, 0.6), wrap(0.038, -0.12, 0.14, M.leather, 5), wrap(0.038, 0.52, 0.72, M.leather, 4), rod(0.042, 0.4, M.gunmetal, 1.6),
    ...[1.42, 1.6, 1.78].map((z) => rod(0.049, 0.03, M.brass, z)), tube(0.014, 0.042, -0.6, -0.47, M.steel),
    flatProfile([[0.02, 1.53], [0.12, 1.52], [0.24, 1.43], [0.32, 1.41], [0.355, 1.58], [0.32, 1.75], [0.24, 1.73], [0.12, 1.65], [0.02, 1.64]], 0.024, 0.008, M.gunmetal),
    flatProfile([[0.3, 1.39], [0.355, 1.37], [0.405, 1.58], [0.355, 1.79], [0.3, 1.77], [0.33, 1.58]], 0.012, 0.009, M.steel),
    flatProfile([[-0.02, 1.54], [-0.12, 1.56], [-0.23, 1.5], [-0.14, 1.62], [-0.02, 1.64]], 0.026, 0.008, M.steel),
    blade([[0.028, 0], [0.05, 0.09], [0, 0.29]], 1.79, { thick: 0.013, k: 0.35 }),
  ],
  // 草叉：歪木柄、麻繩、三根鐵齒
  pitchfork: () => [
    tube(0.032, 0.027, -0.45, 0.6, M.oldWood), at(tube(0.027, 0.03, 0, 0.98, M.oldWood), 0.012, 0, 0.58, 0, -0.012), wrap(0.037, 1.36, 1.5, M.rope, 4),
    box(0.3, 0.034, 0.04, M.iron, 0, 0, 1.57), ...both((s) => at(tube(0.018, 0.017, 0, 0.09, M.iron), s * 0.15, 0, 1.6, 0, s * 0.35)),
    ...[-1, 0, 1].map((i) => tube(0.018, 0.005, 1.62, 2.02 + (i ? 0 : 0.03), M.iron, 0, i * 0.158)),
  ],

  // ---------- 劍、鎚、斧 ----------
  // 長劍：圓頭配重、纏皮握柄、彎角黃銅護手
  longsword: () => [
    stock('pommel', ball(0.038, M.brass, 0, 0, -0.13)), rod(0.021, 0.2, M.leather, -0.01), wrap(0.026, -0.09, 0.07, M.tan, 5), rod(0.028, 0.022, M.brass, -0.1), rod(0.028, 0.022, M.brass, 0.08),
    flatProfile([
      [-0.215, 0.182], [-0.18, 0.092], [-0.10, 0.073], [-0.048, 0.09], [0.048, 0.09], [0.10, 0.073], [0.18, 0.092], [0.215, 0.182],
      [0.152, 0.146], [0.075, 0.138], [0, 0.176], [-0.075, 0.138], [-0.152, 0.146],
    ], 0.036, 0.009, M.brass),
    blade([[0.051, 0], [0.069, 0.1], [0.049, 0.76], [0, 1]], 0.145, { k: 0.34, tip: 0.78 }), box(0.066, 0.04, 0.06, M.steel, 0, 0, 0.16),
  ],
  // 騎士長劍：藍寶石配重、展翼形金護手、寬劍身配金色血槽
  knightsword: () => [
    stock('pommel', gem(0.042, M.sapphire, 0, 0, -0.145)), rod(0.036, 0.028, M.gold, -0.108), rod(0.023, 0.18, M.blued, -0.005), ...[-0.06, -0.01, 0.04].map((z) => rod(0.026, 0.012, M.gold, z)),
    // 護手：兩側各三根往劍尖張開的羽毛
    ...both((s) => group([[0.27, 0.27, 0], [0.225, 0.19, -0.028], [0.17, 0.12, -0.052]].map(([x, z, w]) => flatProfile(mirror(
      [[0, 0.085 + w * 0.3], [x * 0.55, 0.075 + w * 0.3], [x, z], [x * 0.6, 0.125 + w * 0.3], [0, 0.135]], s), 0.034 + w * 0.2, 0.007, M.gold)))),
    blade([[0.06, 0], [0.082, 0.12], [0.066, 0.78], [0, 1.06]], 0.13, { k: 0.45 }), box(0.02, 0.034, 0.56, M.gold, 0, 0, 0.47), gem(0.032, M.sapphire, 0, 0.02, 0.112),
  ],
  // 大劍：雙手長握柄、平直寬護手、刃根凸耳、寬劍身
  greatsword: () => [
    stock('pommel', ball(0.048, M.steel, 0, 0, -0.31)), rod(0.024, 0.36, M.leather, -0.1), wrap(0.03, -0.24, 0.05, M.redCloth, 7), rod(0.032, 0.03, M.steel, -0.27), rod(0.032, 0.03, M.steel, 0.07),
    flatProfile([[-0.30, 0.085], [-0.34, 0.165], [-0.26, 0.138], [0.26, 0.138], [0.34, 0.165], [0.30, 0.085]], 0.04, 0.01, M.gunmetal),
    ...both((s) => ball(0.03, M.brass, s * 0.33, 0, 0.125)), box(0.09, 0.024, 0.13, M.cherry, 0, 0, 0.2),
    flatProfile([[-0.13, 0.3], [-0.06, 0.26], [0.06, 0.26], [0.13, 0.3], [0.05, 0.3], [-0.05, 0.3]], 0.02, 0.006, M.gunmetal),
    blade([[0.06, 0], [0.074, 0.1], [0.06, 1.02], [0, 1.28]], 0.26, { thick: 0.011, k: 0.36, tip: 0.8 }),
  ],
  // 軍刀：刀刃朝 -x、刀尖往後彎、護手弓、藍穗
  saber: () => {
    const edge = [], spine = [], core = [], coreBack = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, z = 0.09 + 0.84 * t, c = -0.11 * t * t, w = 0.036 * (1 - 0.35 * t);
      edge.push([c + w, z]);
      spine.unshift([c - w * 0.8, z]);
      if (i < 8) { core.push([c + w * 0.15, z]); coreBack.unshift([c - w * 0.8, z]); }
    }
    edge.push([-0.13, 0.97]);
    return [at(group(
      stock('pommel', ball(0.03, M.brass, 0, 0, -0.115)), rod(0.022, 0.18, M.leather, -0.02), wrap(0.025, -0.09, 0.06, M.blueCloth, 5),
      flatProfile([[-0.06, 0.07], [0.085, 0.07], [0.098, 0.04], [0.09, -0.06], [0.045, -0.125], [0, -0.13], [0.004, -0.11], [0.036, -0.105], [0.072, -0.05], [0.078, 0.03], [0.07, 0.05], [-0.06, 0.098]], 0.02, 0.005, M.brass),
      flatProfile([...edge, ...spine], 0.008, 0.007, M.steel), flatProfile([...core, ...coreBack], 0.018, 0.003, M.fuller),
      box(0.02, 0.012, 0.1, M.blueCloth, -0.02, 0, -0.18),
    ), 0, 0, 0, 0, 0, Math.PI)];
  },
  // 刺劍：細長劍身、籠形護手
  rapier: () => {
    const cage = [0.35, -0.35, 1.35, -1.35].map((a) => at(new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.007, 6, 12, Math.PI), M.silver), 0, 0, 0.02, 0, Math.PI / 2, a));
    return [
      stock('pommel', ball(0.032, M.silver, 0, 0, -0.135)), rod(0.019, 0.2, M.cherry, -0.02), wrap(0.022, -0.1, 0.06, M.brass, 7), ...cage,
      lathe([[0.02, 0.125], [0.07, 0.115], [0.1, 0.085], [0.108, 0.07], [0.094, 0.075], [0.06, 0.1]], M.silver), box(0.36, 0.02, 0.02, M.brass, 0, 0, 0.115),
      ...both((s) => ball(0.02, M.brass, s * 0.18, 0, 0.115)), blade([[0.026, 0], [0.024, 0.8], [0, 1.16]], 0.13, { k: 0.35, thick: 0.012, tip: 0.85 }),
    ];
  },
  // 戰鎚：方鎚頭朝 -x（橫揮由右往左，打擊面要在前）、背面尖喙、頂端短刺
  warhammer: () => [at(group(
    rod(0.026, 0.98, M.cherry, 0.33), wrap(0.033, -0.13, 0.12, M.leather, 5), stock('pommel', rod(0.04, 0.035, M.brass, -0.165)), rod(0.034, 0.03, M.brass, 0.5),
    ...both((s) => box(0.014, 0.02, 0.32, M.steel, s * 0.03, 0, 0.62)), box(0.12, 0.1, 0.12, M.gunmetal, 0, 0, 0.82),
    at(tube(0.05, 0.058, 0, 0.1, M.gunmetal, 0, 0, 6), 0.055, 0, 0.82, 0, Math.PI / 2), box(0.045, 0.14, 0.14, M.steel, 0.18, 0, 0.82),
    flatProfile([[-0.05, 0.775], [-0.15, 0.785], [-0.27, 0.745], [-0.16, 0.845], [-0.05, 0.865]], 0.05, 0.01, M.steel), box(0.05, 0.112, 0.05, M.brass, 0, 0, 0.82),
    tube(0.032, 0.004, 0.88, 1.03, M.steel, 0, 0, 4)
  ), 0, 0, 0, 0, 0, Math.PI)],
  // 短刀：葉形刀身、彎護手
  dagger: () => [
    rod(0.03, 0.14, M.oldWood, 0), wrap(0.036, -0.05, 0.05, M.rope, 4), rod(0.042, 0.04, M.iron, -0.075),
    flatProfile([[-0.097, 0.122], [-0.105, 0.069], [-0.051, 0.053], [0.07, 0.066], [0.16, 0.125], [0.103, 0.137], [0.035, 0.104], [-0.046, 0.099]], 0.033, 0.008, M.bronze),
    flatProfile([[-0.035, 0.09], [-0.076, 0.17], [-0.08, 0.271], [-0.055, 0.371], [0.021, 0.505], [0.055, 0.348], [0.06, 0.22], [0.04, 0.09]], 0.012, 0.01, M.steel),
    flatProfile([[-0.012, 0.1], [-0.03, 0.2], [-0.024, 0.32], [0.016, 0.43], [0.022, 0.3], [0.02, 0.1]], 0.026, 0.003, M.fuller),
  ],
  // 破甲錐：三稜長錐、黃銅十字護手
  stiletto: () => [
    ball(0.034, M.brass, 0, 0, -0.085), rod(0.026, 0.13, M.cherry, 0), wrap(0.03, -0.05, 0.05, M.brass, 4), box(0.17, 0.028, 0.028, M.brass, 0, 0, 0.075),
    ...both((s) => ball(0.02, M.brass, s * 0.085, 0, 0.075)), rod(0.03, 0.05, M.gunmetal, 0.11), tube(0.027, 0.002, 0.13, 0.55, M.steel, 0, 0, 3),
  ],
  // 剝皮刀：骨柄、寬而上翹的刀腹、亮刃口
  // 骨柄獵刀：鹿角刀柄、寬大的上翹獵刃，柄尾綠繩
  hornknife: () => [
    tube(0.04, 0.031, -0.085, 0.07, M.bone), ...[-0.05, -0.02, 0.03].map((z, i) => rod(0.041 - i * 0.002, 0.008, M.tan, z)), rod(0.045, 0.028, M.silver, 0.078), at(rod(0.03, 0.05, M.bone, -0.1), 0.012, 0, 0, 0, -0.2),
    at(box(0.02, 0.012, 0.13, M.greenCloth), 0.05, 0, -0.14, 0, -0.5), at(box(0.02, 0.012, 0.1, M.greenCloth), 0.02, 0, -0.15, 0, 0.15),
    flatProfile([[-0.035, 0.09], [-0.066, 0.17], [-0.09, 0.28], [-0.08, 0.39], [-0.03, 0.48], [0.055, 0.55], [0.045, 0.45], [0.034, 0.4], [0.05, 0.36], [0.046, 0.2], [0.035, 0.09]], 0.011, 0.009, M.steel),
    flatProfile([[-0.01, 0.1], [-0.022, 0.2], [-0.025, 0.32], [0.002, 0.4], [0.025, 0.34], [0.03, 0.2], [0.025, 0.1]], 0.024, 0.003, M.gunmetal),
  ],
  skinner: () => [
    rod(0.034, 0.15, M.bone, 0), ...[-0.04, 0.02].map((z) => rod(0.038, 0.018, M.leather, z)), rod(0.04, 0.03, M.iron, -0.08), box(0.09, 0.045, 0.03, M.iron, 0, 0, 0.085),
    flatProfile([[-0.035, 0.09], [-0.08, 0.15], [-0.1, 0.25], [-0.09, 0.34], [-0.045, 0.41], [0.03, 0.44], [0.045, 0.37], [0.04, 0.2], [0.035, 0.09]], 0.01, 0.009, M.steel),
    flatProfile([[-0.02, 0.1], [-0.04, 0.17], [-0.05, 0.26], [-0.035, 0.34], [0.03, 0.4], [0.04, 0.3], [0.035, 0.1]], 0.022, 0.003, M.gunmetal),
    ...[0.2, 0.26, 0.32].map((z) => box(0.022, 0.036, 0.02, M.recess, 0.05, 0, z)),
  ],
  // 短柄斧：鬍鬚形斧刃朝 -x、纏皮木柄
  hatchet: () => [at(group(
    tube(0.03, 0.025, -0.13, 0.46, M.walnut), wrap(0.034, -0.09, 0.09, M.leather, 5), rod(0.036, 0.03, M.brass, -0.135), box(0.075, 0.062, 0.1, M.gunmetal, 0, 0, 0.38),
    flatProfile([[0.02, 0.34], [0.09, 0.33], [0.13, 0.24], [0.185, 0.22], [0.2, 0.34], [0.19, 0.45], [0.09, 0.425], [0.02, 0.42]], 0.026, 0.008, M.gunmetal),
    flatProfile([[0.165, 0.2], [0.21, 0.19], [0.238, 0.34], [0.212, 0.475], [0.17, 0.455], [0.19, 0.34]], 0.01, 0.009, M.steel), box(0.05, 0.05, 0.07, M.steel, -0.05, 0, 0.38)
  ), 0, 0, 0, 0, 0, Math.PI)],
};
WEAPON_BUILDERS.repeater = () => [...WEAPON_BUILDERS['repeater:body'](), makeRepeaterLever()]; // 角色手上的連弩另外掛可以動的拉桿

// ---------- Boss 武器 ----------
WEAPON_BUILDERS.hunter_musket = () => {
  const g = new THREE.Group();
  const cock = box(0.035, 0.118, 0.034, M.blackSteel, 0.084, 0.092, 0.105);
  cock.rotation.x = -0.35;
  g.add(sideProfile([
    [0.019, -0.365], [0.044, -0.22], [0.038, -0.04], [0.063, 0.15], [0.026, 0.72],
    [-0.023, 0.84], [-0.065, 0.42], [-0.078, 0.06], [-0.093, -0.13], [-0.16, -0.35],
  ], 0.111, 0.012, M.blackStock),
  rod(0.035, 1.58, M.blackSteel, 0.86, 0.055), rod(0.043, 0.084, M.steel, 1.608, 0.055),
  rod(0.022, 0.006, M.recess, 1.651, 0.055), box(0.103, 0.078, 0.04, M.steel, 0, 0.012, 0.78),
  box(0.034, 0.057, 0.042, M.steel, 0, 0.095, 1.515),
  box(0.038, 0.092, 0.235, M.steel, 0.065, 0.012, 0.134), cock,
  box(0.108, 0.152, 0.024, M.steel, 0, -0.065, -0.355),
  box(0.078, 0.018, 0.25, M.blackSteel, 0, -0.118, 0.02),
  box(0.026, 0.06, 0.018, M.steel, 0, -0.088, 0.032));
  for (const side of [-1, 1]) {
    g.add(box(0.018, 0.024, 0.363, M.steel, side * 0.052, -0.041, 0.965),
      box(0.03, 0.041, 0.035, M.blackSteel, side * 0.052, -0.041, 1.145),
      // 槍托兩側的銀片與骨飾、護木上的三道銀箍
      at(sideProfile([[0.0, -0.3], [0.015, -0.2], [-0.02, -0.12], [-0.07, -0.18], [-0.1, -0.3]], 0.004, 0.003, M.steel), side * 0.069, 0, 0),
      gem(0.026, M.bone, side * 0.074, -0.045, -0.22), box(0.006, 0.014, 0.3, M.steel, side * 0.068, -0.015, 0.42));
  }
  // 握把與槍管的纏布、槍管銀箍、垂在槍身下的骨飾、貼腮墊
  for (const z of [0.3, 0.52, 0.66]) g.add(hoop(0.04, 0.009, M.steel, z, 0.055));
  for (let i = 0; i < 6; i++) g.add(at(hoop(0.041, 0.012, i % 2 ? M.tan : M.leather, 0, 0, 0), 0, 0.055, 1.24 + i * 0.026, 0.16));
  g.add(box(0.07, 0.03, 0.2, M.leather, 0, 0.042, -0.27), box(0.008, 0.07, 0.008, M.tan, 0.03, -0.1, 0.74),
    tube(0.012, 0.002, 0, 0.07, M.bone, 0, 0, 6).rotateX(Math.PI / 2).translateZ(0));
  const charm = g.children.at(-1);
  charm.position.set(0.03, -0.13, 0.74);
  for (const z of [1.575, 1.61]) g.add(box(0.1, 0.012, 0.014, M.recess, 0, 0.055, z));
  return [g];
};
WEAPON_BUILDERS.leon_crossbow = () => {
  const g = new THREE.Group();
  const arm = [
    [0, 1.045], [0.15, 1.086], [0.32, 1.014], [0.47, 0.864], [0.643, 0.804], [0.603, 0.733],
    [0.467, 0.77], [0.276, 0.908], [0.133, 0.982], [0, 0.973],
  ];
  for (const side of [-1, 1]) {
    const upper = flatProfile(arm.map(([x, z]) => [x * side, z]), 0.069, 0.012, M.steel);
    const lower = flatProfile(arm.map(([x, z]) => [x * side * 0.87, z - 0.083]), 0.042, 0.009, M.blackSteel);
    upper.position.y = 0.102;
    lower.position.y = -0.029;
    g.add(upper, lower, box(0.061, 0.173, 0.096, M.blackSteel, side * 0.483, 0.044, 0.795),
      box(0.074, 0.151, 0.155, M.blackSteel, side * 0.105, 0.045, 0.995));
    // 弩臂上的餘燼紋、末端翼尖、弩身兩側的銀片
    const vein = flatProfile([[0.16, 1.05], [0.32, 0.982], [0.46, 0.838], [0.45, 0.822], [0.31, 0.957], [0.155, 1.032]].map(([x, z]) => [x * side, z]), 0.004, 0.002, M.ember);
    vein.position.y = 0.152;
    const wing = flatProfile([[0.59, 0.79], [0.72, 0.86], [0.655, 0.775], [0.6, 0.735]].map(([x, z]) => [x * side, z]), 0.03, 0.006, M.steel);
    wing.position.y = 0.102;
    g.add(vein, wing, at(sideProfile([[0.05, 0.28], [0.075, 0.62], [0.03, 0.88], [0.0, 0.62], [-0.03, 0.34]], 0.004, 0.003, M.steel), side * 0.08, 0.012, 0),
      gem(0.022, M.ember, side * 0.088, 0.04, 0.62));
  }
  g.add(sideProfile([
    [0.041, -0.47], [0.11, -0.284], [0.08, -0.017], [0.13, 0.23], [0.107, 0.69],
    [0.105, 1.31], [-0.008, 1.4], [-0.064, 1.31], [-0.079, 0.77], [-0.107, 0.37],
    [-0.064, 0.019], [-0.135, -0.25], [-0.136, -0.47],
  ], 0.126, 0.016, M.blackStock), bowstring(0.607, 0.791, 0.66, 0.151, M.steel),
  box(0.041, 0.026, 1.108, M.steel, 0, 0.124, 0.758),
  box(0.133, 0.169, 0.045, M.steel, 0, -0.046, -0.456),
  box(0.093, 0.119, 0.088, M.blackSteel, 0, 0.048, 1.3),
  box(0.02, 0.025, 0.724, M.blackSteel, 0, 0.157, 0.945));
  const tip = flatProfile([[-0.039, 1.285], [0, 1.416], [0.039, 1.285]], 0.021, 0.004, M.steel);
  tip.position.y = 0.168;
  g.add(tip);
  // 握把纏紅布
  for (const z of [-0.06, -0.025, 0.01, 0.045]) g.add(box(0.166, 0.128, 0.02, M.redCloth, 0, 0.0, z));
  return [g];
};

// 歐德的弩：黑鐵弩身、三發的上方弩匣、暗紅封蠟
WEAPON_BUILDERS.collector_xbow = () => [
  sideProfile(HAND_XBOW, 0.112, 0.016, M.blackStock), crossbowLimbs(0.37, 0.38, 0.15, 0.2, M.blackSteel, { cap: M.brass, lash: M.leather, inlay: M.steel }),
  box(0.125, 0.045, 0.2, M.blackSteel, 0, 0.082, 0.17), box(0.088, 0.13, 0.17, M.darkWood, 0, 0.165, 0.18),
  box(0.1, 0.026, 0.182, M.brass, 0, 0.115, 0.18), box(0.1, 0.026, 0.182, M.brass, 0, 0.226, 0.18), boltOn(0.26, 0.43, 0.108),
  ...both((s) => ball(0.026, M.redCloth, s * 0.05, 0.17, 0.18)), ...[0, 1, 2].map((i) => at(box(0.136, 0.026, 0.148, M.leather), 0, -0.05 - i * 0.04, -0.008 - i * 0.034, 0.7)),
  guard(-0.06, 0.03, M.brass, 0.11),
];

/** 一把武器的模型（沒有合併）；沒有這把就是空的 */
export const buildWeapon = (id) => group(WEAPON_BUILDERS[id]?.() ?? []);
