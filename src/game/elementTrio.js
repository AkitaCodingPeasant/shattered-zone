import * as THREE from 'three';
import { makeChibi } from './chibi.js';
import { brightSilver, cord, cylinder, darkSilver, dome, fuse, leather, leatherEdge, material, mesh, onBody, plate, sheet, silver, slab, stud, wrap, y } from './bossGear.js';

const gold = material(0xffc54b, 0.35, 0.48);
const paleGold = material(0xffe497, 0.33, 0.36);
const azure = material(0x2369ad, 0.32, 0.38);
const ice = material(0x8ee3ff, 0.22, 0.12);
const frost = material(0xd4f8ff, 0.24, 0.1);
const ruby = material(0xe34b20, 0.32);
const white = material(0xfffaf0, 0.94);
const goldTrim = material(0xf6a91e, 0.46, 0.25);
const flameRed = material(0xb5361f, 0.94);
const storm = material(0x54479a, 0.94);
const frostBlue = material(0x2f6fb4, 0.94);
const emberGlow = material(0xff8a3c, 0.45);
emberGlow.emissive.setHex(0xd24408);
const sparkGlow = material(0xffe36b, 0.4);
sparkGlow.emissive.setHex(0xa87a08);
const frostGlow = material(0xa9ecff, 0.3);
frostGlow.emissive.setHex(0x1f7fa8);
const TAU = Math.PI * 2;
const sides = [-1, 1];
const looks = {
  rain: { hairStyle: 'parted', hair: 3, tint: material(0xffd471, 0.83), eyes: material(0xd51c23, 0.4), gem: ruby, tunic: 0x6b2417, accent: flameRed, glow: emberGlow },
  light: { hairStyle: 'hoodTousled', hair: 2, eyes: material(0xffbd17, 0.4), gem: gold, tunic: 0x352d63, accent: storm, glow: sparkGlow },
  roland: { hairStyle: 'sidePart', hair: 4, tint: material(0xf4faff, 0.84), eyes: material(0x2189da, 0.4), gem: ice, tunic: 0x1e456f, accent: frostBlue, glow: frostGlow },
};

// 把一圈圈截面縫合，讓金邊沿著布料的褶線走。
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

function longRobe() {
  const robe = new THREE.Group();
  const rows = [0, 0.24, 0.52, 0.76, 1];
  const panels = 10;
  const drape = (t, u) => {
    const flare = THREE.MathUtils.smoothstep(t, 0.4, 1);
    const width = 0.329 + 0.089 * flare;
    // 固定兩側前襟的位置，從腰部往下只放寬側面和背面。
    const opening = Math.asin(0.212 / width);
    const a = opening + u * (2 * Math.PI - 2 * opening);
    const tip = 1 - Math.abs((u * panels) % 1 * 2 - 1);
    const fold = 1 + tip * (0.018 + 0.045 * flare);
    const depth = Math.cos(a) > 0 ? 0.247 / Math.cos(opening) : 0.287 + 0.093 * flare;
    return [width * Math.sin(a) * fold,
      y(0.836 - 0.557 * t - 0.119 * tip * THREE.MathUtils.smoothstep(t, 0.76, 1)),
      depth * Math.cos(a) * fold];
  };
  robe.add(fabric(rows, panels * 4, drape, white),
    fabric([0, 1], panels * 4, (t, u) => {
      const [x, h, z] = drape(1, u);
      return [x, h - 0.055 * t, z];
    }, goldTrim));
  for (const s of sides) {
    robe.add(fabric([0, 1], 1, (t, u) => [
      s * (0.212 - 0.048 * u), y(0.836 - 0.612 * t), 0.247 + 0.017 * u,
    ], goldTrim));
  }
  return robe;
}

/** 肩甲上的元素飾件：火焰、閃電、冰晶。local +y 朝上 */
function shoulderCrest(id, s, glow) {
  const g = new THREE.Group();
  g.position.set(s * 0.34, y(0.955), -0.01);
  g.rotation.set(0, s * Math.PI / 2, 0);
  if (id === 'rain') {
    for (const [z, k, mat] of [[0, 1, gold], [0.02, 0.62, glow]]) {
      g.add(plate([[-0.12, -0.03], [-0.13, 0.05], [-0.07, 0.03], [-0.055, 0.13], [0, 0.06], [0.03, 0.18], [0.07, 0.05], [0.115, 0.1], [0.12, -0.03]].map(([x, h]) => [x * k, h * k]), 0.014, 0.004, mat, 0, 0, z));
    }
  } else if (id === 'light') {
    for (const [x, tilt, k] of [[-0.075, 0.5, 0.8], [0, 0, 1.15], [0.075, -0.5, 0.8]]) {
      const bolt = plate([[-0.028, -0.03], [0.012, 0.055], [-0.012, 0.06], [0.02, 0.16], [0.03, 0.04], [0.008, 0.036], [0.026, -0.03]].map(([a, h]) => [a * k, h * k]), 0.014, 0.004, x ? gold : glow, x, 0, 0);
      bolt.rotation.z = tilt;
      g.add(bolt);
    }
  } else {
    for (const [x, tilt, len, mat] of [[-0.08, 0.55, 0.085, ice], [-0.03, 0.18, 0.13, frost], [0.035, -0.16, 0.11, glow], [0.085, -0.55, 0.075, ice]]) g.add(crystal(mat, x, 0.035, 0, 0.03, len, tilt));
  }
  return g;
}

/** 背後的鳳凰徽：中央寶石，兩側各三根金羽 */
function backCrest(glow) {
  const g = new THREE.Group();
  g.position.set(0, y(0.775), -0.41);
  g.rotation.set(-0.3, Math.PI, 0, 'YXZ');
  for (const s of sides) {
    [[0.95, 0.15], [0.45, 0.14], [-0.05, 0.11]].forEach(([tilt, len], i) => {
      const feather = plate([[0, -0.014], [len * 0.6, -0.022], [len, 0.012], [len * 0.55, 0.02], [0, 0.012]].map(([x, h]) => [x * s, h]), 0.01, 0.003, i % 2 ? paleGold : gold, s * 0.022, 0.012 - i * 0.02, 0);
      feather.rotation.z = s * tilt;
      g.add(feather);
    });
  }
  g.add(crystal(gold, 0, -0.045, 0, 0.026, 0.085), crystal(glow, 0, 0.01, 0.014, 0.03, 0.042));
  return g;
}

/** 腰後垂下的三片尾羽：元素色布料包金邊 */
function tailFeathers(accent) {
  const g = new THREE.Group();
  const rows = [0, 0.2, 0.4, 0.6, 0.8, 0.92, 1];
  for (const [mid, w, end] of [[-0.52, 0.34, 0.2], [0, 0.42, 0.09], [0.52, 0.34, 0.2]]) {
    for (const [k, out, mat] of [[1, 0, goldTrim], [0.78, 0.007, accent]]) {
      g.add(fabric(rows, 4, (t, u) => {
        const a = Math.PI + mid + (u - 0.5) * w * k * (t < 0.6 ? 0.75 + t * 0.42 : 1 - ((t - 0.6) / 0.4) ** 1.6 * 0.97);
        return [Math.sin(a) * (0.41 + 0.055 * t + out), y(0.66 - (0.66 - end) * t * (k < 1 ? 0.955 : 1)), Math.cos(a) * (0.385 + 0.055 * t + out)];
      }, mat));
    }
  }
  return g;
}

/** 前襟：元素色布料、金邊與一顆寶石 */
function tabard(accent, glow) {
  const g = new THREE.Group();
  const cut = [[0.338, 0.13], [0.322, 0.28], [0.306, 0.42]];
  g.add(wrap(cut, 0, 0.86, accent, 6), wrap([[0.343, 0.122], [0.339, 0.158]], 0, 0.88, goldTrim, 6),
    ...sides.map((s) => cord(cut.map(([r, h]) => onBody(s * 0.43, r + 0.003, h)), 0.0095, goldTrim, 10)),
    wrap([[0.308, 0.385], [0.316, 0.41]], 0, TAU, accent, 24), crystal(gold, 0, y(0.27), 0.316, 0.036, 0.062), crystal(glow, 0, y(0.27), 0.33, 0.022, 0.04));
  return g;
}

function armor(id) {
  const { gem, accent, glow } = looks[id];
  const g = new THREE.Group();
  g.add(longRobe(), tabard(accent, glow), tailFeathers(accent), backCrest(glow));
  const belt = mesh(new THREE.CylinderGeometry(0.304, 0.299, 0.091, 24), leather, 0, y(0.435), 0);
  belt.scale.z = 0.83;
  g.add(belt, slab(0.105, 0.067, 0.025, 0.006, gold, 0, y(0.435), 0.252),
    slab(0.063, 0.032, 0.012, 0.003, leatherEdge, 0, y(0.435), 0.271));
  const breast = [[-0.207, 0.1], [-0.174, -0.043], [0, -0.135], [0.174, -0.043], [0.207, 0.1]];
  g.add(plate(breast, 0.073, 0.014, darkSilver, 0, y(0.652), 0.17),
    plate(breast, 0.065, 0.012, silver, 0, y(0.68), 0.2),
    plate(breast.map(([x, h]) => [x * 0.72, h * 0.72]), 0.03, 0.006, gold, 0, y(0.68), 0.228), plate(breast.map(([x, h]) => [x * 0.6, h * 0.6]), 0.03, 0.006, brightSilver, 0, y(0.68), 0.236));
  for (const s of sides) {
    const strap = slab(0.06, 0.31, 0.055, 0.007, leatherEdge, s * 0.202, y(0.623), 0.175);
    strap.rotation.z = -s * 0.23;
    const shoulder = stud(0.15, silver, 0.29 * s, y(0.746), 0);
    shoulder.scale.set(0.83, 0.66, 1.09);
    g.add(dome(0.142, silver, s * 0.33, 0.845, -0.005, 0.36, gold), shoulderCrest(id, s, glow));
    g.add(strap, shoulder, stud(0.017, gold, s * 0.192, y(0.583), 0.209));
  }
  const fold = (t, u) => {
    const a = u * Math.PI * 2, back = (1 - Math.cos(a)) / 2;
    const flare = Math.sin(t * Math.PI / 2);
    // 白布和金邊共用十二個倒三角，尖端略向外翻。
    const tip = Math.abs((u * 12) % 1 - 0.5) * 2;
    const hem = THREE.MathUtils.smoothstep(t, 0.5, 0.9);
    const r = 1 + 0.035 * Math.cos(a * 12) * t + 0.045 * tip * hem;
    return [(0.22 + 0.211 * flare) * Math.sin(a) * r,
      y(0.968 - 0.045 * Math.cos(a) - Math.min(t, 0.9) * (0.128 + 0.207 * back)
        - (tip - 0.5) * 0.096 * hem - Math.max(0, t - 0.9) * 0.48),
      (0.196 + flare * (0.088 + 0.103 * back)) * Math.cos(a) * r];
  };
  g.add(fabric([0, 0.28, 0.58, 0.9], 48, fold, white), fabric([0.9, 1], 48, fold, goldTrim),
    stud(0.055, gold, 0, y(0.809), 0.277), stud(0.035, gem, 0, y(0.809), 0.306));
  return fuse(g);
}

function laurel() {
  const g = new THREE.Group();
  const band = mesh(new THREE.TorusGeometry(0.32, 0.013, 6, 40), gold, 0, 0, 0);
  band.rotation.x = Math.PI / 2;
  g.add(band);
  for (const s of sides) {
    for (let i = 0; i < 11; i++) {
      const a = s * (0.22 + i * 0.273);
      const sprig = new THREE.Group();
      sprig.position.set(0.325 * Math.sin(a), 0, 0.325 * Math.cos(a));
      sprig.rotation.y = a;
      for (const d of sides) {
        const leaf = stud(0.066, d > 0 ? paleGold : gold, 0, d * 0.026, 0);
        leaf.scale.set(1, 0.41, 0.23);
        leaf.rotation.z = -s * d * 0.54;
        sprig.add(leaf);
      }
      g.add(sprig);
    }
  }
  const wreath = fuse(g);
  wreath.position.y = 0.102;
  wreath.rotation.x = -0.158;
  return wreath;
}

/** 兜帽：以頭心為原點，商人賽伊也使用 */
export function hood(cloth = white, rimMat = gold) {
  const g = new THREE.Group();
  const ring = ([w, h, z], u) => {
    const a = u * Math.PI * 2, top = Math.cos(a);
    return [w * Math.sin(a) * (1 - 0.11 * top), h * top + 0.047 * Math.max(top, 0) ** 12,
      z + 0.054 * top];
  };
  const rim = [0.273, 0.272, 0.259];
  g.add(fabric([[0, 0, -0.397], [0.22, 0.206, -0.328], [0.35, 0.344, -0.16],
    [0.385, 0.375, 0.04], [0.347, 0.343, 0.174], rim], 36, ring, cloth),
  fabric([rim, [0.25, 0.246, 0.272]], 36, ring, rimMat));
  return g;
}

function rod(radius, start, end, mat) {
  return mesh(new THREE.CylinderGeometry(radius, radius, end - start, 10), mat, 0, (start + end) / 2, 0);
}

function crystal(mat, x, h, z, width, length, angle = 0) {
  const part = mesh(new THREE.OctahedronGeometry(1), mat, x, h, z);
  part.scale.set(width, length, width * 0.65);
  part.rotation.z = angle;
  return part;
}

function flameSword() {
  const g = new THREE.Group();
  g.add(rod(0.025, -0.151, 0.162, leather), crystal(gold, 0, -0.153, 0, 0.041, 0.064),
    plate([[-0.034, 0.16], [-0.023, 1.035], [0, 1.186], [0.023, 1.035], [0.034, 0.16]],
      0.019, 0.004, brightSilver, 0, 0, 0));
  for (const s of sides) {
    const wing = plate([[0, -0.025], [0.081, -0.012], [0.158, 0.058], [0.097, 0.033],
      [0.103, 0.067], [0.051, 0.025], [0, 0.032]], 0.035, 0.005, gold, 0, 0.156, 0);
    wing.scale.x = s;
    g.add(wing, crystal(emberGlow, 0, 0.626, s * 0.013, 0.014, 0.422),
      plate([[0.03, 0.2], [0.062, 0.3], [0.036, 0.36], [0.058, 0.47], [0.03, 0.52]].map(([x, h]) => [x * s, h]), 0.01, 0.003, gold, 0, 0, 0),
      crystal(ruby, 0, 0.166, s * 0.034, 0.025, 0.047));
  }
  g.add(crystal(paleGold, 0, 0.179, 0, 0.063, 0.118));
  return fuse(g);
}

function thunderSpear() {
  const g = new THREE.Group();
  g.add(rod(0.025, -0.65, 1.02, gold), rod(0.029, -0.218, 0.225, leather),
    crystal(gold, 0, -0.655, 0, 0.044, 0.098), crystal(gold, 0, 1.216, 0, 0.095, 0.342));
  for (const h of [-0.58, -0.221, 0.224, 0.879, 0.94]) g.add(rod(0.037, h, h + 0.038, paleGold));
  // 槍桿纏著一圈圈電紋，尾端接紫色飄帶
  g.add(cord(Array.from({ length: 41 }, (_, i) => [Math.cos(i * 0.63) * 0.032, 0.26 + i * 0.0148, Math.sin(i * 0.63) * 0.032]), 0.0065, sparkGlow, 80),
    slab(0.045, 0.2, 0.006, 0.002, storm, 0.045, 0.79, 0), slab(0.04, 0.15, 0.006, 0.002, storm, -0.04, 0.81, 0));
  for (const s of sides) {
    const bolt = plate([[0, 0], [0.116, 0.125], [0.081, 0.125], [0.121, 0.239],
      [0.036, 0.098], [0.067, 0.098]], 0.021, 0.003, gold, 0, 0.95, 0);
    bolt.scale.x = s;
    g.add(bolt, crystal(sparkGlow, 0, 1.176, s * 0.043, 0.028, 0.175));
  }
  return fuse(g);
}

function frostSword() {
  const g = new THREE.Group();
  g.add(rod(0.034, -0.308, 0.18, leather), crystal(azure, 0, -0.313, 0, 0.06, 0.076),
    plate([[-0.119, 0.16], [-0.119, 1.133], [0, 1.354], [0.119, 1.133], [0.119, 0.16]],
      0.032, 0.008, brightSilver, 0, 0, 0),
    plate([[-0.249, 0.265], [-0.188, 0.139], [0, 0.103], [0.188, 0.139], [0.249, 0.265],
      [0.151, 0.211], [0, 0.236], [-0.151, 0.211]], 0.069, 0.009, azure, 0, 0, 0));
  for (const s of sides) {
    g.add(crystal(frostGlow, 0, 0.77, s * 0.024, 0.04, 0.47),
      crystal(ice, 0, 0.271, s * 0.05, 0.06, 0.172),
      crystal(frost, -0.068, 0.295, s * 0.041, 0.032, 0.096, 0.43),
      crystal(ice, 0.077, 0.254, s * 0.045, 0.041, 0.102, -0.68),
      crystal(ice, -0.041, 0.47, s * 0.026, 0.019, 0.049, -0.22),
      crystal(frost, 0.032, 0.566, s * 0.034, 0.022, 0.071, 0.32));
  }
  return fuse(g);
}

// 武器以握把為原點，局部 +Y 指向尖端，握點跟著武器一起旋轉。
function equipment(id) {
  const body = armor(id), head = new THREE.Group(), weapon = new THREE.Group();
  const crown = laurel();
  head.add(crown);
  if (id === 'rain') {
    const sword = flameSword();
    for (const s of sides) {
      const blade = sword.clone();
      blade.name = s > 0 ? 'r' : 'l';
      blade.rotation.set(0.92, 0, -s * 0.39);
      weapon.add(blade);
    }
    return { body, head, weapon, ready: [0, y(0.64), 0.308, 0], grip: { r: [0.343, 0, 0], l: [-0.343, 0, 0] } };
  }
  const spear = id === 'light';
  if (spear) {
    head.add(hood());
    // 沿兜帽外緣放寬桂冠，後側包住帽背。
    crown.scale.set(1.14, 1, 1.16);
    crown.position.set(0, 0.14, -0.033);
  }
  const arm = spear ? thunderSpear() : frostSword();
  arm.rotation.set(spear ? 0.34 : 0.93, 0, spear ? 0.45 : -0.56);
  weapon.add(arm);
  const at = (h) => new THREE.Vector3(0, h, 0).applyQuaternion(arm.quaternion).toArray();
  return { body, head, weapon, ready: [spear ? -0.118 : 0.153, y(0.69), 0.421, 0],
    grip: spear ? { r: at(-0.152), l: at(0.158) } : { r: at(0.026), l: at(-0.169) } };
}

/** 護腕與脛甲：銀底金邊，正面一顆元素寶石 */
function limbs({ glow }) {
  const bracer = new THREE.Group(), greave = new THREE.Group();
  bracer.add(mesh(new THREE.CylinderGeometry(0.078, 0.098, 0.12, 12).rotateX(Math.PI / 2), silver, 0, 0, -0.105),
    mesh(new THREE.TorusGeometry(0.099, 0.011, 6, 16), gold, 0, 0, -0.163), mesh(new THREE.SphereGeometry(0.094, 12, 6).scale(1, 1, 0.3), leather, 0, 0, -0.16), mesh(new THREE.TorusGeometry(0.08, 0.009, 6, 16), gold, 0, 0, -0.05), crystal(glow, 0, 0.09, -0.105, 0.02, 0.026));
  greave.add(cylinder(0.082, 0.13, silver, 0, 0.12, -0.02, 12), cylinder(0.09, 0.022, gold, 0, 0.18, -0.02, 12), slab(0.05, 0.1, 0.02, 0.008, gold, 0, 0.12, 0.062), crystal(glow, 0, 0.13, 0.082, 0.016, 0.026));
  return { bracer: fuse(bracer), greave: fuse(greave) };
}

const templates = new Map();
const originalHair = new WeakMap();

export function styleTrioHair(model, id, defaultColor) {
  const hair = model.userData.hairMesh;
  if (id === 'light' && model.userData.hairStyle !== 'hoodTousled') hair.scale.set(0.87, 0.8, 1);
  const tint = looks[id].tint;
  if (!tint) return;
  tint.userData.shared = true;
  if (!originalHair.has(hair)) originalHair.set(hair, hair.material);
  hair.material = defaultColor ? tint : originalHair.get(hair);
}

export function makeTrioModel(id) {
  const { hair, hairStyle, eyes, tunic } = looks[id];
  const model = makeChibi({ plain: true, tunic, skin: 1, hair, hairStyle });
  const u = model.userData;
  u.ownRun = true;
  if (!templates.has(id)) templates.set(id, { ...equipment(id), ...limbs(looks[id]) });
  const { body, head, weapon, ready, grip, bracer, greave } = templates.get(id);
  u.armorGroup.visible = false;
  u.inner.add(body.clone());
  u.head.add(head.clone());
  for (const hand of Object.values(u.hands)) hand.add(bracer.clone());
  for (const boot of u.boots) boot.add(greave.clone());
  styleTrioHair(model, id, true);
  if (eyes) {
    eyes.userData.shared = true;
    for (const eye of u.faceParts.slice(1)) eye.material = eyes;
  }
  if (id === 'rain') {
    // 雙劍各自以拳心為握點，讓兩手能獨立擺動。
    for (const blade of weapon.children) u.hands[blade.name].add(blade.clone());
  } else {
    u.weaponMesh = weapon.clone();
    u.pivot.add(u.weaponMesh);
  }
  u.hold = { ready, aim: ready, grip };
  return model;
}

const dragRotation = new THREE.Euler(0, 0, 0, 'YXZ');
const inverseBlade = new THREE.Quaternion();
const gripPosition = new THREE.Vector3();

// 接在共用姿勢後，手臂與同側靴子反向擺動。
export function poseTrioRun(model, id) {
  const { inner, hands, gait, pivot, weaponMesh, hold } = model.userData;
  const swing = Math.cos(gait.phase);
  if (id === 'rain') {
    inner.rotation.x = 0.14;
    for (const s of sides) {
      const hand = s > 0 ? hands.r : hands.l;
      const reach = -s * swing;
      hand.position.set(s * 0.46, y(0.565 + 0.068 * reach ** 2), 0.055 + 0.238 * reach);
      hand.rotation.set(0.51 - 0.25 * reach + 0.055 * s * Math.sin(gait.phase), 0, s * 0.095);
    }
  } else if (id === 'roland') {
    inner.rotation.x = 0.22;
    hands.l.position.set(-0.446, y(0.64 + 0.076 * swing), 0.103 + 0.224 * swing);
    hands.l.rotation.set(-0.38 * swing, 0, 0.16);
    // 依握點離地高度修正俯角，抵消跑步起伏和身體傾斜。
    const grip = hold.grip.r;
    hands.r.position.set(0.457, y(0.556), -0.192 - 0.046 * swing);
    const height = gripPosition.copy(hands.r.position).applyQuaternion(inner.quaternion).y + inner.position.y;
    const drop = Math.asin((height - 0.036) / (1.354 - 0.026));
    dragRotation.set(-Math.PI / 2 - drop, -0.145 + 0.035 * swing, 0);
    pivot.quaternion.copy(inner.quaternion).invert()
      .multiply(inverseBlade.setFromEuler(dragRotation))
      .multiply(inverseBlade.copy(weaponMesh.children[0].quaternion).invert());
    pivot.position.copy(hands.r.position).sub(gripPosition.fromArray(grip).applyQuaternion(pivot.quaternion));
    hands.r.quaternion.copy(pivot.quaternion);
  }
}
