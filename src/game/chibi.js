import * as THREE from 'three';
import { makeWeaponMesh, TRIPLE_MUZZLES } from './models.js';
import { weaponLook } from './weaponModArt.js';
import { makeRepeaterLever, REPEATER_LEVER_PIVOT, REPEATER_LEVER_HANDLE } from './weaponArt.js';
import { BOSS_BODY_LOOKS, BOSS_WEAPON_LOOKS, LEON_CRANK_CENTER, LEON_CRANK_RADIUS } from './bossGear.js';
import { WINDPASS_BODY_LOOKS, WINDPASS_HEAD_LOOKS } from './windpassBossModels.js';
import { ARMOR } from '../data/armor.js';
import { BLADE_PARRY } from '../data/bladeParry.js';
import { HAIR_COLORS, HAIR_STYLES, makeChibiHair } from './chibiHair.js';
import { makePackModel } from './itemModels.js';
import { unmergeChibi } from './chibiMerge.js';

/**
 * 大頭玩具兵風角色（玩家與敵人都用這個；舊的 models.js makeCharacter 只留給預覽頁的新舊對照）。
 *
 * 結構（+z 是角色正面）：
 *   root（腳底，位置與朝向）
 *   ├─ inner（腰部高度 CENTER_Y，上半身，翻滾時整個轉）
 *   │   ├─ 身體：膠囊軀幹、大頭（膚色、眼睛、頭髮）、陣營裝飾（帽子、披風）
 *   │   ├─ armorGroup：盔甲外殼、陣營色腰帶與前襬
 *   │   ├─ pivot：武器（原點在主手握把，+z 朝武器前方）
 *   │   └─ 雙手：連指手套，和身體分開；握在武器的握點上，動作時離開握點
 *   └─ feet：兩隻靴子
 *
 * 動作由 poseChibi(char, state) 決定，state 由遊戲狀態換算（見 poseChibi 說明）。
 */

const CENTER_Y = 0.8;               // inner 的高度（與舊角色相同，翻滾繞這裡轉）
const Y = (worldY) => worldY - CENTER_Y; // 世界高度 → inner 座標
const HEAD_R = 0.3;
const HEAD_Y = Y(1.2);
const TORSO_Y = Y(0.55);
const BODY_SCALE = [1.1, 1, 0.88];  // 軀幹與盔甲殼的橫向／前後比例

// ---------- 共用材質、幾何 ----------
const MATS = new Map();
function mat(key, color, o = {}) {
  let m = MATS.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color, roughness: o.r ?? 0.8, metalness: o.m ?? 0, emissive: o.e ?? 0, side: o.side ?? THREE.FrontSide,
    });
    m.userData.shared = true;
    MATS.set(key, m);
  }
  return m;
}
const GEOS = new Map();
function geo(key, make) {
  let g = GEOS.get(key);
  if (!g) { g = make(); g.userData.shared = true; GEOS.set(key, g); }
  return g;
}
function part(g, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.castShadow = true;
  return o;
}
/** 繞 y 軸的旋轉體：pts = [[半徑, 世界高度], ...]（由下往上） */
const lathe = (key, pts, seg = 16, frontGap = 0) => geo(`lathe:${key}`, () =>
  new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg, frontGap / 2, Math.PI * 2 - frontGap));
const sphere = (r, ws = 14, hs = 10, ...rest) => geo(`sph:${r},${ws},${hs},${rest}`, () => new THREE.SphereGeometry(r, ws, hs, ...rest));
const torus = (r, t, rs = 8, ts = 20) => geo(`tor:${r},${t}`, () => new THREE.TorusGeometry(r, t, rs, ts));
const boxG = (w, h, d) => geo(`box:${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cyl = (rt, rb, h, s = 12, open = false, ts = 0, tl = Math.PI * 2) => geo(`cyl:${rt},${rb},${h},${s},${open},${ts},${tl}`, () => new THREE.CylinderGeometry(rt, rb, h, s, 1, open, ts, tl));

/** 盔甲殼：旋轉體貼著軀幹（套上 BODY_SCALE），座標用世界高度 */
function shell(key, pts, m, frontGap = 0) {
  const o = part(lathe(key, pts, 16, frontGap), m, 0, Y(0));
  o.scale.set(...BODY_SCALE);
  return o;
}
/** 圍著軀幹的環（腰帶、斜背帶） */
function ring(r, t, m, worldY, tiltZ = 0) {
  const o = part(torus(r, t), m, 0, Y(worldY), 0, Math.PI / 2, 0, 0);
  o.rotation.set(Math.PI / 2, tiltZ, 0);
  o.scale.set(BODY_SCALE[0], BODY_SCALE[2], 1);
  return o;
}

const C = {
  skin: [0xf1c9a5, 0xe3b088, 0xc68a5b, 0x9a6440],
  boot: 0x3a2618,
};
const lighten = (hex, k) => new THREE.Color(hex).lerp(new THREE.Color(0xffffff), k).getHex();
const darken = (hex, k) => new THREE.Color(hex).multiplyScalar(1 - k).getHex();

// =========================================================
//  角色本體
// =========================================================
/**
 * opts：tunic 衣服顏色、accent 陣營色（腰帶、前襬、羽飾）、faction（'player' 或陣營 id，決定帽子披風）、
 *       skin / hair 顏色序號（不填隨機）、hairStyle 髮型
 */
export function makeChibi(opts = {}) {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  inner.position.y = CENTER_Y;
  const feet = new THREE.Group();
  feet.position.y = CENTER_Y;
  root.add(inner, feet);

  const skinHex = C.skin[opts.skin ?? Math.floor(Math.random() * C.skin.length)];
  const skin = mat(`skin${skinHex}`, skinHex, { r: 0.75 });
  const tunicHex = opts.tunic ?? 0x4f91ad;
  const tunic = mat(`tunic${tunicHex}`, tunicHex, { r: 0.85 });
  const accent = opts.accent ?? lighten(tunicHex, 0.2);

  // 軀幹（膠囊）
  const torso = part(geo('torso', () => new THREE.CapsuleGeometry(0.27, 0.28, 6, 14)), tunic, 0, TORSO_Y);
  torso.scale.set(...BODY_SCALE);
  // 大頭、眼睛、頭髮
  const head = new THREE.Group();
  head.position.y = HEAD_Y;
  const face = part(sphere(HEAD_R, 20, 14), skin);
  const eyeM = mat('eye', 0x1a1412, { r: 0.4 });
  const eyes = [-1, 1].map((s) => {
    const e = part(sphere(0.034, 8, 6), eyeM, s * 0.1, 0.01, 0.278);
    e.scale.set(1, 1.35, 0.55);
    return e;
  });
  const faceParts = [face, ...eyes];
  head.add(...faceParts);
  inner.add(torso, head);

  // 靴子
  const bootM = mat('boot', C.boot, { r: 0.85 });
  const boots = [-1, 1].map((s) => {
    const b = part(sphere(0.1, 12, 8), bootM, s * FOOT_X, FOOT_Y, FOOT_Z);
    b.scale.set(0.95, 0.72, 1.4);
    return b;
  });
  feet.add(...boots);

  // 武器握把
  const pivot = new THREE.Group();
  pivot.rotation.order = 'YXZ';
  inner.add(pivot);
  // 雙手
  const hands = { r: makeHand(1, skin), l: makeHand(-1, skin) };
  inner.add(hands.r, hands.l);
  // 施放符文時左手的光
  const glow = new THREE.Mesh(sphere(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.85 }));
  glow.position.set(0, 0.02, 0.1);
  glow.visible = false;
  hands.l.add(glow);
  // 填裝通條（裝填時拿在左手）
  const ramrod = part(cyl(0.012, 0.012, 0.55, 6), mat('ramrod', 0x6b4a2b), 0, 0, -0.2, Math.PI / 2);
  ramrod.visible = false;
  hands.l.add(ramrod);

  root.userData = {
    chibi: true, inner, head, faceParts, feet, boots, gait: { phase: 0, x: 0, z: 0 }, pivot, hands, glow, ramrod,
    bodyMat: tunic, skin, accent, faction: opts.faction ?? 'player',
    weaponId: null, weaponKey: null, weaponMesh: null, hold: HOLDS.none, arrow: null, armorGroup: null, gear: [],
  };
  addGear(root, opts.faction ?? 'player');
  if (opts.faction === 'mercenary') addMercenaryHeadwear(root);
  // 隊長：背後多一件陣營色披風
  if (opts.captain) {
    const c = cape(mat(`capeCaptain${tunicHex}`, darken(tunicHex, 0.2), { r: 0.85, side: THREE.DoubleSide }), 0.72);
    inner.add(c);
    root.userData.gear.push(c);
  }
  setChibiHair(root, opts.hairStyle, opts.hair ?? Math.floor(Math.random() * HAIR_COLORS.length));
  setChibiArmor(root, []);
  return root;
}

export function setChibiHair(char, style = 'cropped', color = 0) {
  const u = char.userData;
  if (!Object.hasOwn(HAIR_STYLES, style)) style = 'cropped';
  if (!Number.isInteger(color) || !HAIR_COLORS[color]) color = 0;
  if (u.hairStyle === style && u.hairColor === color) return;
  unmergeChibi(char);
  const hair = makeChibiHair(style, color);
  if (u.hairMesh) {
    hair.visible = u.hairMesh.visible;
    u.hairMesh.removeFromParent();
  }
  u.head.add(hair);
  u.hairMesh = hair;
  u.hairStyle = style;
  u.hairColor = color;
  u.matsDirty = true;
}

// ---------- 整隻角色上色（受傷閃紅、預警白光、死亡變暗） ----------
/**
 * 角色自己的材質清單（只算 inner 與 feet 底下，頭上的提示圖示不算）。
 * 共用材質會先換成這隻角色自己的複製品，避免染到別人；換盔甲／武器後重新整理。
 */
function ownMats(char) {
  const u = char.userData;
  if (u.mats && !u.matsDirty) return u.mats;
  u.ownMap ??= new Map();
  const set = new Set();
  const visit = (o) => {
    if (!o.isMesh || !o.material || !o.material.emissive) return;
    let m = o.material;
    if (m.userData.shared) {
      let c = u.ownMap.get(m);
      if (!c) {
        c = m.clone();
        delete c.userData.shared; // 角色自己的，戰局結束會釋放
        u.ownMap.set(m, c);
      }
      o.material = m = c;
    }
    if (!m.userData.baseEm) m.userData.baseEm = m.emissive.clone();
    set.add(m);
  };
  u.inner.traverse(visit);
  u.feet.traverse(visit);
  u.mats = [...set];
  u.matsDirty = false;
  u.tint = null;
  return u.mats;
}

/** 整隻角色發光（r,g,b 0～1；全 0 = 恢復原本的自發光） */
export function tintChibi(char, r = 0, g = 0, b = 0) {
  const u = char.userData;
  const mats = ownMats(char);
  const key = `${r.toFixed(3)},${g.toFixed(3)},${b.toFixed(3)}`;
  if (u.tint === key) return;
  u.tint = key;
  const off = !r && !g && !b;
  for (const m of mats) {
    if (off) m.emissive.copy(m.userData.baseEm);
    else m.emissive.setRGB(r, g, b);
  }
}
export function tintChibiHex(char, hex) {
  const c = new THREE.Color(hex);
  tintChibi(char, c.r, c.g, c.b);
}

/** 死亡：整隻變暗 */
export function darkenChibi(char, k = 0.45) {
  tintChibi(char);
  for (const m of ownMats(char)) {
    if (m.userData.darkened) continue;
    m.color.multiplyScalar(k);
    m.userData.darkened = k; // 記下倍率，合併網格時要還原原本的顏色
  }
}

// ---------- 手 ----------
/**
 * 手：單一顆球（握把從球中間穿過）。手套只換材質與大小。
 * side：1 右手、-1 左手
 */
function makeHand(side, skin) {
  const g = new THREE.Group();
  const fist = part(sphere(0.09, 14, 10), skin);
  g.add(fist);
  g.userData = { fist, side };
  return g;
}

const GLOVES = {
  bare: null,
  leather: { m: () => mat('gloveLeather', 0xc09060, { r: 0.8 }), s: 1.0 },
  mail: { m: () => mat('gloveMail', 0x868c94, { r: 0.65, m: 0.3 }), s: 1.04 },
  gauntlet: { m: () => mat('gauntlet', 0xd6dae0, { r: 0.35, m: 0.4 }), s: 1.12 },
  cloth: { m: () => mat('gloveCloth', 0xdfe3ee, { r: 0.8 }), s: 1.0 },
};
function setGloves(char, type) {
  const u = char.userData;
  const gl = GLOVES[type];
  for (const h of [u.hands.r, u.hands.l]) {
    h.userData.fist.material = gl ? gl.m() : u.skin;
    h.scale.setScalar(gl ? gl.s : 1);
  }
}

// ---------- 陣營裝飾（帽子類標記 hat，戴頭盔時藏起來） ----------
const hat = (o) => { o.userData.hat = true; return o; };
const FEATHER_MOUNT = {
  cap: [0.18, 0.25, -0.12],
  iron: [0.20, 0.25, -0.10],
  great: [0.22, 0.28, -0.10],
  circlet: [0.28, 0.11, -0.10],
};

/** 傭兵的黑羽毛跟著佩戴的頭飾調整位置。 */
function addMercenaryHeadwear(char) {
  const u = char.userData;
  const cloth = mat('mercenaryCap', 0x29292c);
  const band = mat('mercenaryCapBand', 0x1b1b1d);
  u.inner.add(
    hat(part(sphere(0.324, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), cloth, 0, HEAD_Y + 0.02)),
    hat(part(torus(0.318, 0.025, 8, 24), band, 0, HEAD_Y + 0.02, 0, Math.PI / 2)),
  );
  const vane = geo('mercenaryFeatherVane', () => {
    const outline = new THREE.Shape();
    outline.moveTo(0, 0.06);
    outline.quadraticCurveTo(-0.08, 0.12, -0.044, 0.24);
    outline.lineTo(-0.024, 0.22);
    outline.quadraticCurveTo(-0.052, 0.32, 0.046, 0.39);
    outline.quadraticCurveTo(0.105, 0.30, 0.063, 0.21);
    outline.lineTo(0.047, 0.225);
    outline.quadraticCurveTo(0.063, 0.14, 0, 0.06);
    return new THREE.ShapeGeometry(outline, 10);
  });
  const quill = geo('mercenaryFeatherQuill', () => new THREE.TubeGeometry(
    new THREE.QuadraticBezierCurve3(new THREE.Vector3(), new THREE.Vector3(0.008, 0.17, 0), new THREE.Vector3(0.044, 0.37, 0)),
    12, 0.008, 5, false,
  ));
  const feather = new THREE.Group();
  feather.add(part(vane, mat('mercenaryFeather', 0x141417, { r: 0.82, side: THREE.DoubleSide })),
    part(quill, mat('mercenaryFeatherQuill', 0x353539), 0, 0, 0.003));
  feather.rotation.set(-0.62, 0.18, -0.38);
  u.inner.add(feather);
  u.mercenaryFeather = feather;
}

/** 背後的披風：半圈開口圓柱，下襬張開 */
function cape(m, h = 0.68) {
  const o = part(cyl(0.35, 0.43, h, 14, true, Math.PI - 1.05, 2.1), m, 0, Y(0.92 - h / 2), -0.02);
  o.scale.set(1.05, 1, 0.95);
  return o;
}
function addGear(char, faction) {
  const u = char.userData;
  const add = (...o) => { u.inner.add(...o); u.gear.push(...o); };
  const D = THREE.DoubleSide;
  switch (faction) {
    case 'player': break; // 玩家背後的背包依實際背的背包顯示（setChibiPack）
    case 'witch': {
      const black = mat('witchBlack', 0x1c1a1e, { r: 0.85 });
      add(hat(part(cyl(0.5, 0.5, 0.035, 20), black, 0, HEAD_Y + 0.2, 0)),
        hat(part(cyl(0.05, 0.22, 0.42, 14), black, 0, HEAD_Y + 0.42, -0.03, -0.18)),
        hat(part(torus(0.215, 0.025), mat('witchBand', 0xa3202c), 0, HEAD_Y + 0.25, -0.005, Math.PI / 2)),
        cape(mat('witchCape', 0xa3202c, { r: 0.85, side: D })));
      break;
    }
    case 'merchant': {
      const purple = mat('merchPurple', 0x4a2a68, { r: 0.85, side: D });
      add(hat(part(sphere(0.34, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), purple, 0, HEAD_Y + 0.01, -0.05, -0.85)),
        part(lathe('shawl', [[0.38, 0.62], [0.36, 0.72], [0.3, 0.84], [0.2, 0.92]]), purple, 0, Y(0)),
        part(sphere(0.085, 10, 8), mat('gold', 0xc9a227, { r: 0.4, m: 0.6 }), -0.33, Y(0.42), 0.08));
      break;
    }
    case 'raider': {
      const rag = mat('rag', 0x9e2c1e, { r: 0.9, side: D });
      add(hat(part(cyl(0.316, 0.316, 0.1, 18, true), rag, 0, HEAD_Y + 0.11, 0)),
        hat(part(sphere(0.05, 8, 6), rag, 0, HEAD_Y + 0.1, -0.32)),
        hat(part(boxG(0.06, 0.16, 0.03), rag, 0.04, HEAD_Y + 0.0, -0.34, 0.2, 0, 0.3)),
        part(sphere(0.31, 16, 8, Math.PI / 2 - 1.1, 2.2, Math.PI * 0.56, Math.PI * 0.2), rag, 0, HEAD_Y, 0),
        part(torus(0.25, 0.07), mat('fur', 0x5a4330, { r: 1 }), 0, Y(0.9), 0, Math.PI / 2));
      break;
    }
    case 'wanderer': {
      const moss = mat('moss', 0x4e5f3f, { r: 0.9, side: D });
      add(hat(part(sphere(0.34, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.6), moss, 0, HEAD_Y + 0.01, -0.05, -0.85)),
        cape(moss, 0.62),
        part(cyl(0.1, 0.1, 0.56, 10), mat('roll', 0xb39b6e, { r: 0.9 }), 0, Y(0.62), -0.4, 0, 0, Math.PI / 2));
      break;
    }
    case 'mercenary': {
      const black = mat('mercenaryBlack', 0x222225, { r: 0.9, side: D });
      add(cape(black, 0.52),
        part(lathe('mercenaryCollar', [[0.35, 0.74], [0.26, 0.88], [0.24, 0.94]]), black, 0, Y(0)));
      break;
    }
  }
}

// =========================================================
//  盔甲
// =========================================================
// 每種外觀：build(accent) 回傳網格、glove 手套、waist 腰帶半徑、tabZ 前襬位置
const BODY_LOOKS = {
  none: { glove: 'bare', waist: 0.29, tabZ: 0.245, build: () => [] },
  leather: {
    glove: 'leather', waist: 0.315, tabZ: 0.265,
    build: () => {
      const m = mat('aLeather', 0x7a5232, { r: 0.85, side: THREE.DoubleSide });
      const strap = mat('aStrap', 0x3e2a18, { r: 0.8 });
      return [
        shell('leather', [[0.285, 0.34], [0.3, 0.42], [0.305, 0.6], [0.29, 0.76], [0.245, 0.86], [0.17, 0.93]], m),
        ring(0.3, 0.026, strap, 0.62, 0.75),
        part(boxG(0.07, 0.07, 0.03), mat('buckle', 0xc9a24a, { r: 0.35, m: 0.6 }), 0.1, Y(0.66), 0.27),
        ...[-1, 1].map((s) => part(sphere(0.12, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m, s * 0.31, Y(0.8), 0, 0, 0, -s * 0.35)),
      ];
    },
  },
  studded: {
    glove: 'leather', waist: 0.32, tabZ: 0.27,
    build: () => {
      const m = mat('aStudded', 0x4b3322, { r: 0.8, side: THREE.DoubleSide });
      const stud = mat('stud', 0xd1aa52, { r: 0.3, m: 0.7 });
      const out = [shell('studded', [[0.29, 0.34], [0.305, 0.42], [0.31, 0.6], [0.295, 0.76], [0.25, 0.86], [0.17, 0.93]], m)];
      for (const s of [-1, 1]) {
        out.push(part(sphere(0.15, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), m, s * 0.32, Y(0.79), 0, 0, 0, -s * 0.4));
        for (const z of [-0.07, 0.07]) out.push(part(sphere(0.03, 6, 5), stud, s * 0.38, Y(0.9), z));
      }
      // 胸前兩排鉚釘
      for (const y of [0.5, 0.64, 0.78]) {
        for (const a of [-0.55, -0.18, 0.18, 0.55]) {
          const r = y > 0.7 ? 0.29 : 0.31;
          out.push(part(sphere(0.026, 6, 5), stud, Math.sin(a) * r * BODY_SCALE[0], Y(y), Math.cos(a) * r * BODY_SCALE[2] + 0.008));
        }
      }
      return out;
    },
  },
  chain: {
    glove: 'mail', waist: 0.315, tabZ: 0.3,
    build: () => {
      const m = mat('aChain', 0x7c838b, { r: 0.7, m: 0.3, side: THREE.DoubleSide });
      return [
        shell('chain', [[0.335, 0.17], [0.325, 0.26], [0.3, 0.4], [0.305, 0.6], [0.29, 0.78], [0.24, 0.88], [0.17, 0.93]], m),
        part(torus(0.2, 0.075, 8, 18), m, 0, Y(0.91), 0, Math.PI / 2),  // 鎖子頭巾的領口
        ...[-1, 1].map((s) => part(sphere(0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), m, s * 0.32, Y(0.78), 0, 0, 0, -s * 0.4)),
      ];
    },
  },
  plate: {
    glove: 'gauntlet', waist: 0.335, tabZ: 0.325,
    build: () => {
      const m = mat('aPlate', 0xd6dae0, { r: 0.35, m: 0.4, side: THREE.DoubleSide });
      const dark = mat('aPlateDark', 0xa9aeb6, { r: 0.4, m: 0.4, side: THREE.DoubleSide });
      const trim = mat('aPlateTrim', 0xb9935a, { r: 0.4, m: 0.5 });
      const out = [
        shell('plate', [[0.31, 0.42], [0.325, 0.5], [0.338, 0.62], [0.322, 0.74], [0.27, 0.84], [0.19, 0.92]], m),
        shell('fauld1', [[0.36, 0.25], [0.345, 0.31], [0.33, 0.37]], dark),
        shell('fauld2', [[0.34, 0.34], [0.33, 0.39], [0.315, 0.44]], m),
        part(torus(0.2, 0.025), trim, 0, Y(0.92), 0, Math.PI / 2),
        part(boxG(0.03, 0.34, 0.03), trim, 0, Y(0.64), 0.3, -0.12),     // 胸前稜線
      ];
      for (const s of [-1, 1]) {
        out.push(part(sphere(0.2, 14, 9, 0, Math.PI * 2, 0, Math.PI / 2), m, s * 0.35, Y(0.79), 0, 0, 0, -s * 0.38));
        out.push(part(sphere(0.165, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark, s * 0.4, Y(0.69), 0, 0, 0, -s * 0.6));
        const rim = part(torus(0.2, 0.018), trim, s * 0.35, Y(0.79), 0, Math.PI / 2, 0, 0);
        rim.rotation.set(Math.PI / 2, -s * 0.38, 0);
        out.push(rim);
      }
      return out;
    },
  },
  robe: {
    glove: 'cloth',
    build: () => {
      const m = mat('aRobe', 0xb08a48, { r: 0.92, side: THREE.DoubleSide });
      const trim = mat('aRobeTrim', 0xd9cdb1, { r: 0.65, m: 0.2, side: THREE.DoubleSide });
      const gap = 0.94;
      const gown = [[0.4, 0.03], [0.38, 0.12], [0.35, 0.3], [0.32, 0.45], [0.305, 0.62], [0.29, 0.78], [0.24, 0.88], [0.17, 0.93]];
      const mantle = [[0.37, 0.66], [0.355, 0.74], [0.3, 0.84], [0.2, 0.93]];
      const edge = (name, profile, side) => part(geo(`${name}Edge${side}`, () => {
        const a = side * gap / 2;
        const points = profile.map(([r, h]) => new THREE.Vector3(
          Math.sin(a) * r * BODY_SCALE[0], Y(h), Math.cos(a) * r * BODY_SCALE[2]));
        return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 16, 0.012, 5, false);
      }), trim);
      return [
        shell('robe', gown, m, gap),
        shell('capelet', mantle, m, gap),
        shell('robeHem', [[0.403, 0.033], [0.397, 0.059]], trim, gap),
        shell('capeletHem', [[0.374, 0.66], [0.369, 0.685]], trim, gap),
        ...[-1, 1].flatMap((side) => [edge('robe', gown, side), edge('capelet', mantle, side)]),
      ];
    },
  },
  ...BOSS_BODY_LOOKS, // Boss 遺物：賈許的披風、克西桑特的板甲
  ...WINDPASS_BODY_LOOKS, // 杭特的大衣、焚風的披風
};
// 頭盔：座標相對頭的中心
const HEAD_LOOKS = {
  cap: (u) => {
    const m = mat('hCap', 0x7a5232, { r: 0.85 });
    return [
      part(sphere(0.322, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), m, 0, HEAD_Y + 0.01, 0),
      part(torus(0.318, 0.03, 8, 24), mat('hCapBand', 0x4e341f, { r: 0.85 }), 0, HEAD_Y + 0.02, 0, Math.PI / 2),
      part(sphere(0.045, 8, 6), mat('hCapBand', 0x4e341f), 0, HEAD_Y + 0.33, 0),
      // 頂上十字縫線（俯視看得出是皮帽）
      ...[0, Math.PI / 2].map((ry) => part(torus(0.321, 0.011, 4, 28), mat('hCapBand', 0x4e341f), 0, HEAD_Y + 0.01, 0, 0, ry, 0)),
    ];
  },
  iron: (u) => {
    const m = mat('hIron', 0x9aa0a8, { r: 0.45, m: 0.4, side: THREE.DoubleSide });
    return [
      part(lathe('ironHelm', [[0.33, -0.03], [0.33, 0.04], [0.305, 0.14], [0.245, 0.24], [0.14, 0.33], [0.05, 0.38], [0, 0.395]]), m, 0, HEAD_Y),
      part(torus(0.33, 0.028, 8, 24), m, 0, HEAD_Y - 0.02, 0, Math.PI / 2),
      part(boxG(0.05, 0.2, 0.035), m, 0, HEAD_Y - 0.08, 0.315),
      ...[-1, 1].map((s) => part(boxG(0.03, 0.3, 0.03), mat('hIronBand', 0x6f757d, { r: 0.5, m: 0.4 }), s * 0.2, HEAD_Y + 0.17, 0.2, 0.55, 0, s * 0.55)),
    ];
  },
  great: (u) => {
    const m = mat('hGreat', 0xd6dae0, { r: 0.35, m: 0.4, side: THREE.DoubleSide });
    const trim = mat('aPlateTrim', 0xb9935a, { r: 0.4, m: 0.5 });
    return [
      part(lathe('greatHelm', [[0.335, -0.28], [0.34, -0.1], [0.34, 0.1], [0.325, 0.2], [0.255, 0.28], [0.12, 0.315], [0, 0.32]]), m, 0, HEAD_Y),
      part(boxG(0.44, 0.04, 0.06), mat('visor', 0x111216, { r: 0.9 }), 0, HEAD_Y + 0.05, 0.31),
      part(boxG(0.045, 0.34, 0.03), trim, 0, HEAD_Y - 0.08, 0.34),
      part(torus(0.343, 0.018, 8, 24), trim, 0, HEAD_Y + 0.13, 0, Math.PI / 2),
      // 陣營色羽飾
      ...(!u.mercenaryFeather ? [part(boxG(0.07, 0.13, 0.42), mat(`plume${u.accent}`, u.accent, { r: 0.9 }), 0, HEAD_Y + 0.37, -0.03)] : []),
    ];
  },
  circlet: (u) => [
    part(torus(0.306, 0.024, 8, 26), mat('hSilver', 0xe2e6ee, { r: 0.25, m: 0.8 }), 0, HEAD_Y + 0.09, 0, Math.PI / 2),
    part(geo('gem', () => new THREE.OctahedronGeometry(0.055)), mat('hGem', 0x6fb0ff, { r: 0.2, m: 0.3, e: 0x2050a0 }), 0, HEAD_Y + 0.1, 0.305),
  ],
  // 焚風的面具、焚風小隊面具
  ...Object.fromEntries(Object.entries(WINDPASS_HEAD_LOOKS).map(([k, build]) => [k, () => build(HEAD_Y)])),
};
/** 遮住整張臉的頭部外觀（戴上時藏起眼睛） */
const FACE_COVER = new Set(['leonMask', 'flameMask']);

/** 背上背包（id = 背包物品 id，null = 不背）：掛在軀幹背後，在盔甲外面 */
/** 背包掛在身上的位置 [世界高度, 往後的 z]：腰包掛在後腰 */
const PACK_MOUNT = { default: [0.66, -0.27], bag_pouch: [0.42, -0.25] };
export function setChibiPack(char, id) {
  const u = char.userData;
  if ((u.packId ?? null) === (id ?? null)) return;
  unmergeChibi(char);
  if (u.packMesh) u.inner.remove(u.packMesh);
  u.packMesh = null;
  if (id) {
    const m = makePackModel(id);
    m.rotation.y = Math.PI;
    const [y, z] = PACK_MOUNT[id] || PACK_MOUNT.default;
    m.position.set(0, Y(y), z);
    u.inner.add(m);
    u.packMesh = m;
  }
  u.packId = id ?? null;
  u.matsDirty = true;
}

/** 單獨一件盔甲的模型（物品格圖示用）：只有盔甲本身，沒有身體；頭盔的羽飾用中性的紅色 */
export function makeArmorModel(id) {
  const def = ARMOR[id];
  const g = new THREE.Group();
  const parts = def.slot === 'body' ? (BODY_LOOKS[def.look] || BODY_LOOKS.none).build() : (HEAD_LOOKS[def.look]?.({ accent: 0x9e3a30 }) || []);
  if (parts.length) g.add(...parts);
  return g;
}

/** 依盔甲 [胸甲, 頭盔] 換外觀；戴頭盔時藏起帽子（頭環以外也藏頭髮），手套跟著胸甲換 */
export function setChibiArmor(char, armor) {
  unmergeChibi(char);
  const u = char.userData;
  if (u.armorGroup) u.inner.remove(u.armorGroup);
  const g = new THREE.Group();
  const bodyDef = armor[0] && ARMOR[armor[0].id];
  const headDef = armor[1] && ARMOR[armor[1].id];
  const body = BODY_LOOKS[bodyDef ? bodyDef.look : 'none'] || BODY_LOOKS.none;
  const parts = body.build();
  if (headDef && HEAD_LOOKS[headDef.look]) parts.push(...HEAD_LOOKS[headDef.look](u));
  if (parts.length) g.add(...parts); // three.js 的 add() 沒有參數會報錯
  // 陣營色腰帶＋前襬，開襟法袍則露出內衣。
  if (body.waist) {
    const accent = mat(`accent${u.accent}`, u.accent, { r: 0.85 });
    g.add(ring(body.waist, 0.034, accent, 0.43),
      part(boxG(0.16, 0.22, 0.025), accent, 0, Y(0.3), body.tabZ, -0.12));
  }
  u.inner.add(g);
  u.armorGroup = g;
  u.matsDirty = true;
  setGloves(char, body.glove);
  const helmet = !!headDef;
  u.inner.traverse((o) => {
    if (o.userData.hat) o.visible = !helmet;
  });
  u.hairMesh.visible = !helmet || headDef.look === 'circlet';
  for (const f of u.faceParts) f.visible = !FACE_COVER.has(headDef?.look);
  if (u.mercenaryFeather) {
    const [x, y, z] = FEATHER_MOUNT[headDef?.look] ?? FEATHER_MOUNT.cap;
    u.mercenaryFeather.position.set(x, HEAD_Y + y, z);
  }
}

// =========================================================
//  武器與握持
// =========================================================
/**
 * 握持方式。ready / aim：[x, y, z, 俯仰 rx]（pivot 在 inner 座標的位置）；
 * grip：武器座標的握點（r 主手、l 副手，null = 單手）；muzzle：槍口（裝填用）
 */
const HOLDS = {
  none: { ready: [0.22, Y(0.7), 0.1, 0], aim: [0.22, Y(0.7), 0.1, 0], grip: {} },
  long: { ready: [0.22, Y(0.78), 0.12, 0], aim: [0.21, Y(0.95), 0.02, 0], twoHand: true },
  pistol: { ready: [0.27, Y(0.74), 0.24, 0.15], aim: [0.12, Y(0.92), 0.45, 0] },
  bow: { ready: [0.2, Y(0.82), 0.12, 0], aim: [0.17, Y(0.95), 0.16, 0], bow: true },
  sword: { ready: [0.24, Y(0.72), 0.16, -0.45], aim: [0.24, Y(0.72), 0.16, -0.45], melee: true },
  spear: { ready: [0.22, Y(0.72), -0.05, -0.1], aim: [0.22, Y(0.72), -0.05, -0.1], melee: true },
  dagger: { ready: [0.27, Y(0.7), 0.22, -0.25], aim: [0.27, Y(0.7), 0.22, -0.25], melee: true, guard: true },
};
const MUSKET_HOLD = { hold: 'long', grip: { r: [0, -0.02, -0.02], l: [0, -0.02, 0.42] }, muzzle: [0, 0.055, 1.25] };
const WEAPON_HOLD = {
  musket: MUSKET_HOLD,
  rune_gun: { ...MUSKET_HOLD, muzzle: [0, 0.143, 1.265] },
  rifle: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.4] }, reload: 'clip', cycle: 'bolt' },
  blunderbuss: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.3] }, muzzle: [0, 0, 0.88] },
  doublebarrel: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.38] }, muzzle: [0, 0.056, 0.96] },
  crossbow: { hold: 'long', grip: { r: [0, -0.03, -0.06], l: [0, -0.03, 0.36] }, reload: 'crank', cycle: 'string' },
  repeater: { hold: 'long', grip: { r: [0, -0.03, -0.06], l: [0, -0.02, 0.3] }, reload: 'lever', cycle: 'lever' },
  flintpistol: { hold: 'pistol', grip: { r: [0, -0.04, -0.07] }, muzzle: [0, 0.055, 0.43] },
  triple_gun: { ...MUSKET_HOLD, muzzle: TRIPLE_MUZZLES[0] },
  handxbow: { hold: 'pistol', grip: { r: [0, -0.04, -0.06] }, reload: 'pull' },
  longbow: { hold: 'bow', grip: { l: [-0.1, 0, 0.5], r: [-0.1, 0.012, 0] } },
  longsword: { hold: 'sword', grip: { r: [0, 0, 0.035], l: [0, 0, -0.075] } },
  spear: { hold: 'spear', grip: { r: [0, 0, 0], l: [0, 0, 0.62] } },
  dagger: { hold: 'dagger', grip: { r: [0, 0, 0] } },
  // 變體武器（見 data/weaponVariants.js）
  greatsword: { hold: 'sword', grip: { r: [0, 0, 0.02], l: [0, 0, -0.17] } },
  saber: { hold: 'sword', grip: { r: [0, 0, 0] } },
  poleaxe: { hold: 'spear', grip: { r: [0, 0, 0], l: [0, 0, 0.62] } },
  boarspear: { hold: 'spear', grip: { r: [0, 0, 0], l: [0, 0, 0.55] } },
  stiletto: { hold: 'dagger', grip: { r: [0, 0, 0] } },
  skinner: { hold: 'dagger', grip: { r: [0, 0, 0] } },
  carbine: { hold: 'long', grip: { r: [0, -0.02, -0.02], l: [0, -0.02, 0.34] }, muzzle: [0, 0.055, 0.87] },
  deerrifle: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.45] }, reload: 'clip', cycle: 'bolt' },
  lightrifle: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.36] }, reload: 'clip', cycle: 'bolt' },
  boatgun: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.36] }, muzzle: [0, 0, 1.08] },
  sawnoff: { hold: 'pistol', grip: { r: [0, -0.04, -0.07] }, muzzle: [0, 0.056, 0.6] },
  twinpistol: { hold: 'pistol', grip: { r: [0, -0.04, -0.07] }, muzzle: [0, 0.085, 0.43] },
  duelpistol: { hold: 'pistol', grip: { r: [0, -0.04, -0.07] }, muzzle: [0, 0.055, 0.59] },
  recurve: { hold: 'bow', grip: { l: [-0.1, 0, 0.47], r: [-0.1, 0.012, 0.045] } },
  warbow: { hold: 'bow', grip: { l: [-0.1, 0, 0.5], r: [-0.1, 0.012, 0] } },
  heavyxbow: { hold: 'long', grip: { r: [0, -0.03, -0.06], l: [0, -0.03, 0.4] }, reload: 'crank', cycle: 'string' },
  twinhandxbow: { hold: 'pistol', grip: { r: [0, -0.04, -0.06] }, reload: 'pull' },
  militiagun: { hold: 'long', grip: { r: [0, -0.02, -0.02], l: [0, -0.02, 0.42] }, muzzle: [0, 0.056, 1.15] },
  fowler: { hold: 'long', grip: { r: [0, -0.02, -0.02], l: [0, -0.02, 0.44] }, muzzle: [0, 0.058, 1.455] },
  volleygun: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.4] }, muzzle: [0, 0.06, 1.02] },
  wallgun: { hold: 'long', grip: { r: [0, -0.03, -0.04], l: [0, -0.03, 0.52] }, muzzle: [0, 0.08, 1.7] },
  pepperbox: { hold: 'pistol', grip: { r: [0, -0.04, -0.07] }, muzzle: [0, 0.055, 0.44] },
  assassinxbow: { hold: 'pistol', grip: { r: [0, -0.04, -0.06] }, reload: 'pull' },
  warhammer: { hold: 'sword', grip: { r: [0, 0, 0.05], l: [0, 0, -0.08] } },
  rapier: { hold: 'sword', grip: { r: [0, 0, 0] } },
  hatchet: { hold: 'dagger', grip: { r: [0, 0, 0] } },
  pitchfork: { hold: 'spear', grip: { r: [0, 0, 0], l: [0, 0, 0.62] } },
  revolverrifle: { hold: 'long', grip: { r: [0, -0.04, -0.04], l: [0, -0.02, 0.52] }, reload: 'cylinder' },
  tuberifle: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.42] }, reload: 'feed', cycle: 'bolt' },
  overunder: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.42] }, muzzle: [0, 0.085, 1.16] },
  knightsword: { hold: 'sword', grip: { r: [0, 0, 0.035], l: [0, 0, -0.075] } },
  gildeddouble: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.38] }, muzzle: [0, 0.056, 1.04] },
  hornbow: { hold: 'bow', grip: { l: [-0.1, 0, 0.48], r: [-0.1, 0.012, 0.02] } },
  royalrifle: { hold: 'long', grip: { r: [0, -0.02, -0.04], l: [0, -0.02, 0.42] }, reload: 'clip', cycle: 'bolt' },
  royalpistol: { hold: 'pistol', grip: { r: [0, -0.04, -0.07] }, muzzle: [0, 0.08, 0.57] },
};

/** 換手上的武器。ref 是武器物品（配件會改外觀）、武器 id，或 null（空手） */
export function setChibiWeapon(char, ref) {
  const u = char.userData;
  const id = typeof ref === 'string' ? ref : ref?.id ?? null;
  const key = ref ? weaponLook(ref).key : null;
  if (u.weaponKey === key) return;
  unmergeChibi(char);
  if (u.weaponMesh) u.pivot.remove(u.weaponMesh);
  if (u.arrow) { u.pivot.remove(u.arrow); u.arrow = null; }
  // Boss 武器：沿用原型武器的模型與握法，再加上專屬外裝
  const look = id && BOSS_WEAPON_LOOKS[id];
  const base = look ? look.base : id;
  // 連弩：拉桿另外掛上去，動作時會轉
  u.weaponMesh = base ? (base === 'repeater' ? makeWeaponMesh(look ? base : ref, ':body') : makeWeaponMesh(ref)) : null;
  u.lever = null;
  if (base === 'repeater') { u.lever = makeRepeaterLever(); u.weaponMesh.add(u.lever); }
  if (base === 'repeater' && look?.deco) u.weaponMesh.add(look.deco());
  if (u.weaponMesh) u.pivot.add(u.weaponMesh);
  u.weaponMechanism = look?.mechanism ? u.weaponMesh.getObjectByName('武器活動零件') : null;
  u.weaponId = id;
  u.weaponKey = key;
  u.matsDirty = true;
  const wh = base && WEAPON_HOLD[base];
  u.hold = wh ? { ...HOLDS[wh.hold], ...wh, ...look?.hold } : HOLDS.none;
  // 弓：搭在弦上的箭（拉弓時顯示）
  if (wh && wh.hold === 'bow') {
    u.arrow = new THREE.Group();
    u.arrow.add(part(boxG(0.025, 0.025, 0.8), mat('arrowShaft', 0xd8b878), 0, 0, 0.4),
      part(geo('arrowTip', () => new THREE.ConeGeometry(0.03, 0.09, 6).rotateX(Math.PI / 2)), mat('arrowTip', 0x9aa0a8, { r: 0.4, m: 0.5 }), 0, 0, 0.84));
    u.arrow.position.set(-0.1, 0.03, 0);
    u.arrow.visible = false;
    u.pivot.add(u.arrow);
  }
}

// =========================================================
//  動作
// =========================================================
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (k, a, b) => clamp01((k - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
const easeOut = (x) => 1 - (1 - x) ** 3;
const SWEEP_TIME = 0.07;
const BOW_DRAW = 0.42; // 拉滿時右手往後拉多遠（到臉頰旁）

const _v = new THREE.Vector3();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qId = new THREE.Quaternion();

/** 刀返起手後經過的時間。contact 是彈開飛行物的時刻，以起手為零點。 */
export function bladeParryPose(time, contact = null) {
  const { duration, window } = BLADE_PARRY;
  if (time >= duration) return null;
  if (contact != null && time >= contact) return { sweep: (time - contact) / (duration - contact) };
  return { guard: Math.min(time / (window / 4), 1, (duration - time) / (duration - window)) };
}

/**
 * 擺姿勢。state：
 *  time 秒（呼吸、走路擺手用）、moving 0～1、running 跑步姿勢、aimK 瞄準程度、recoil 0～1 開火後座
 *  bodyRecoil 身體後座強度（1 = 燧發長槍開火瞬間）、kickback 水平後座距離
 *  attackMotion 每個部位相對於待機姿勢的局部位移與轉角
 *  reload 換彈進度 0～1（null = 沒在換）、draw 拉弓 0～1
 *  cycle 拉栓／上弦進度 0～1（null = 沒在做）
 *  melee Weapon.meleePose() 的結果、heal 治療進度 0～1、cast 施放 0～1
 *  parry 刀返的架刀程度 guard 或甩刀進度 sweep（0～1）
 */
export function poseChibi(char, st = {}) {
  const u = char.userData;
  const H = u.hold;
  const t = st.time ?? 0;
  const mv = st.moving ?? 0;
  const aimK = st.aimK ?? 0;
  const bodyRecoil = st.bodyRecoil ?? 0;
  const attack = st.attackMotion;
  const run = st.running ? mv : 0;
  const stride = u.gait.phase;
  const bounce = Math.abs(Math.sin(stride));
  const sway = Math.sin(stride);
  // ---- 武器 pivot ----
  const pos = _a.set(...H.ready).lerp(_b.set(...H.aim), aimK);
  let rx = H.ready[3] + (H.aim[3] - H.ready[3]) * aimK, ry = 0, rz = 0;
  let twist = 0;
  if (st.recoil) { pos.z -= 0.1 * st.recoil; rx -= 0.3 * st.recoil; }
  pos.z -= st.kickback ?? 0;
  // 跑步時把武器抬近胸前，隨腳步晃動。
  pos.y += Math.sin(t * 9) * 0.012 * (mv - run) + (0.16 + 0.035 * bounce) * run;
  pos.z -= 0.06 * run;
  rx -= (0.42 + 0.06 * Math.cos(stride * 2)) * run;
  rz += 0.08 * sway * run;
  const hands = { r: null, l: null }; // 覆寫：{ p: inner 座標, w 權重, onWeapon 轉向跟武器 }
  let lateHands = null;               // 需要 pivot 擺好之後才算得出來的手

  if (st.parry) {
    const { guard, sweep } = st.parry;
    const out = sweep == null ? 0 : easeOut(seg(sweep, 0, 0.55));
    const weight = guard == null ? 1 - smooth(seg(sweep, 0.55, 1)) : smooth(guard);
    // 刀刃橫在胸前，彈開飛行物時向外甩刀，雙手隨各自的握點移動。
    pos.lerp(_v.set(0.23 + 0.1 * out, Y(0.96) - 0.12 * out, 0.43 + 0.13 * out), weight);
    rx += (-0.38 + 0.68 * out - rx) * weight;
    ry += (-1.22 + 2.48 * out) * weight;
    rz += (0.08 - 0.32 * out) * weight;
    twist = 0.26 * out * weight;
  } else if (attack) {
    pos.add(_v.fromArray(attack.grip));
    const [pitch, yaw, roll] = attack.blade;
    rx += pitch;
    ry += yaw;
    rz += roll;
  } else if (st.melee) {
    const m = meleePivot(st.melee);
    pos.z += m.dz; ry += m.ry; rz += m.rz; twist = m.twist;
  } else if (st.reload != null && st.reload < 1) {
    const r = reloadPose(H, st.reload, st.feed);
    if (r) {
      pos.lerp(_v.set(...r.pos), r.w);
      rx += r.rx * r.w;
      lateHands = r.hands;
    }
  } else if (st.cycle != null && st.cycle < 1) {
    const c = cyclePose(H, st.cycle);
    if (c) {
      pos.lerp(_v.set(...c.pos), c.w);
      rx += c.rx * c.w;
      lateHands = c.hands;
    }
  }
  // 治療：右手把武器往上抬（槍口朝上），左手在身體前面繞圈
  let healW = 0;
  if (st.heal != null) {
    healW = smooth(seg(st.heal, 0, 0.15)) * (1 - smooth(seg(st.heal, 0.88, 1)));
    pos.lerp(_v.set(0.3, Y(0.98), 0.12), healW);
    rx += (-1.25 - rx) * healW;
    ry += (0 - ry) * healW;
    rz += (-0.15 - rz) * healW;
  }
  if (st.search) {
    pos.set(0.32, Y(0.65), 0.08);
    rx = -1.15;
    ry = 0;
    rz = -0.22;
  }
  u.pivot.position.copy(pos);
  u.pivot.rotation.set(rx, ry, rz);
  u.pivot.updateMatrix();
  u.inner.rotation.x = -0.26 * bodyRecoil;
  u.inner.rotation.y = twist;
  u.inner.rotation.z = 0.11 * sway * run;
  u.inner.position.x = 0.045 * sway * run;
  u.inner.position.z = -0.09 * bodyRecoil;
  u.inner.position.y = CENTER_Y + (mv
    ? Math.abs(Math.sin(t * 9)) * 0.03 * (mv - run) + bounce * 0.085 * run
    : Math.sin(t * 2.2) * 0.006);
  if (attack) {
    u.inner.position.add(_v.fromArray(attack.body));
    u.inner.rotation.set(...attack.torso);
  }
  if (st.search) {
    const body = st.search === 'body';
    u.inner.rotation.x = body ? 0.66 : 0.36;
    u.inner.position.y -= body ? 0.23 : 0.07;
  }

  // 武器座標 → inner 座標
  const W = (p, out = new THREE.Vector3()) => out.set(...p).applyMatrix4(u.pivot.matrix);
  if (lateHands) lateHands(W, hands);
  if (u.lever) u.lever.rotation.x = hands.lever || 0;
  if (H.bow && !st.melee) {
    // 弓：右手拉弦到臉旁，箭跟著
    const d = clamp01(st.draw ?? 0);
    hands.r = { p: W([-0.1, 0.03, -BOW_DRAW * d]), w: 1, onWeapon: true };
    if (u.arrow) { u.arrow.visible = d > 0.02; u.arrow.position.z = -BOW_DRAW * d; }
  }
  if (healW > 0) {
    const a = st.heal * Math.PI * 6;
    hands.l = { p: new THREE.Vector3(-0.02 + Math.cos(a) * 0.1, Y(0.68) + Math.sin(a) * 0.08, 0.34), w: healW };
  }
  if (st.search) {
    // 左手翻找，右手把武器收在身側。屍體較低，伸手動作更貼近地面。
    const body = st.search === 'body';
    const sweep = t * (body ? 7 : 9);
    hands.l = {
      p: new THREE.Vector3(-0.16 + Math.sin(sweep) * 0.13, Y(body ? 0.34 : 0.58) + Math.cos(sweep) * 0.045, 0.48),
      w: 1,
    };
  }
  // 施放符文：左手往前伸，掌心發光
  const castW = st.cast != null ? smooth(seg(st.cast, 0, 0.25)) * (1 - smooth(seg(st.cast, 0.8, 1))) : 0;
  if (castW > 0) hands.l = { p: new THREE.Vector3(-0.08, Y(0.98), 0.5), w: castW };
  u.glow.visible = castW > 0.3;
  if (u.glow.visible) u.glow.scale.setScalar(0.7 + 0.3 * Math.sin(t * 20) + castW * 0.3);

  // ---- 雙手 ----
  for (const side of ['r', 'l']) {
    const hand = u.hands[side];
    const grip = H.grip && H.grip[side];
    const s = side === 'r' ? 1 : -1;
    let base, baseQ;
    if (grip) {
      base = W(grip, _v);
      baseQ = u.pivot.quaternion;
    } else if (side === 'l' && H.guard) {
      base = _v.set(-0.2, Y(0.82), 0.3); // 短刀：左手護在胸前
      baseQ = _qId;
    } else {
      // 空著的手：垂在身側，走路時前後擺
      base = _v.set(s * 0.33, Y(0.6), 0.05 + Math.sin(t * 9) * 0.1 * mv * s);
      baseQ = _qId;
    }
    const o = hands[side];
    if (o && o.w > 0) {
      hand.position.lerpVectors(base, o.p, o.w);
      _q.copy(baseQ).slerp(o.onWeapon ? u.pivot.quaternion : _qId, o.w);
      hand.quaternion.copy(_q);
    } else {
      hand.position.copy(base);
      hand.quaternion.copy(baseQ);
    }
  }
}

/** 近戰揮砍（與舊版 poseWeapon 相同的節奏）：回傳 pivot 的增量 */
function meleePivot(pose) {
  const out = { dz: 0, ry: 0, rz: 0, twist: 0 };
  const side = pose.step % 2 === 0 ? 1 : -1;
  if (pose.s.width) {
    if (pose.phase === 'windup') {
      out.dz = -0.4 * easeOut(pose.k);
      out.twist = 0.25 * pose.k;
    } else {
      const tt = pose.k * pose.s.recover;
      const q = Math.min(1, tt / SWEEP_TIME);
      out.dz = q < 1 ? -0.4 + 1.0 * easeOut(q) : 0.6 - 0.6 * ((tt - SWEEP_TIME) / Math.max(0.01, pose.s.recover - SWEEP_TIME));
      out.twist = 0.25 * (1 - easeOut(q));
    }
    return out;
  }
  const A = (pose.s.arc || 1.5) / 2 + 0.35;
  const twist = pose.s.heavy ? 0.45 : 0.3;
  if (pose.phase === 'windup') {
    const e = easeOut(pose.k);
    out.ry = side * A * e; out.rz = side * 0.35 * e; out.twist = side * twist * e;
  } else {
    const tt = pose.k * pose.s.recover;
    if (tt < SWEEP_TIME) {
      const e = easeOut(tt / SWEEP_TIME);
      out.ry = side * A * (1 - 2 * e); out.rz = side * 0.35 * (1 - 2 * e); out.twist = side * twist * (1 - 2 * e);
    } else {
      const r = 1 - easeOut((tt - SWEEP_TIME) / Math.max(0.01, pose.s.recover - SWEEP_TIME));
      out.ry = -side * A * r; out.rz = -side * 0.35 * r; out.twist = -side * twist * r;
    }
  }
  return out;
}

/**
 * 換彈動作，k = 進度 0～1。回傳 { pos 武器移到哪, rx 俯仰, w 權重, hands(W, out) 擺手 }
 *  前裝槍：槍口朝上 → 左手到腰包拿彈藥 → 回到槍口用通條推兩下 → 回正
 *  弩（搖柄）：弩頭朝下 → 左手拉弦到扳機 → 放上弩矢
 *  連弩（拉桿）：左手來回拉桿三次
 *  手弩：左手拉弦、放上弩矢
 *  轉輪：左手把轉輪推出 → 到腰包拿六發 → 一次裝進去 → 推回
 *  管匣（逐發，feed 見 Weapon）：左手在腰包和裝彈口之間來回，一趟一發
 */
function reloadPose(H, k, feed) {
  // 逐發裝填的中間幾發不把槍放回去
  const w = (feed && !feed.first ? 1 : smooth(seg(k, 0, 0.12))) * (feed && !feed.last ? 1 : 1 - smooth(seg(k, 0.88, 1)));
  const hand = (fn) => (W, out) => { out.l = fn(W); };
  const pouch = new THREE.Vector3(-0.16, Y(0.46), 0.24);
  const lerpV = (a, b, x) => a.clone().lerp(b, smooth(clamp01(x)));
  if (H.muzzle) {
    const two = H.twoHand;
    return {
      pos: two ? [0.16, Y(0.62), 0.24] : [0.2, Y(0.66), 0.3], rx: -1.05, w,
      hands: (W, out) => {
        const muzzle = W(H.muzzle);
        const above = W([H.muzzle[0], H.muzzle[1], H.muzzle[2] + 0.2]);
        const rest = H.grip.l ? W(H.grip.l) : new THREE.Vector3(-0.33, Y(0.6), 0.05);
        let p, onWeapon = false;
        if (k < 0.12) p = rest;
        else if (k < 0.26) p = lerpV(rest, pouch, seg(k, 0.12, 0.26));
        else if (k < 0.4) p = lerpV(pouch, above, seg(k, 0.26, 0.4));
        else if (k < 0.8) {
          const ph = seg(k, 0.4, 0.8) * 2; // 兩下
          p = above.clone().lerp(muzzle, Math.sin((ph % 1) * Math.PI));
          onWeapon = true;
        } else p = lerpV(above, rest, seg(k, 0.8, 0.92));
        out.l = { p, w: k > 0.95 ? 0 : 1, onWeapon, ramrod: k > 0.3 && k < 0.85 };
      },
    };
  }
  if (H.reload === 'crank') {
    return {
      pos: [0.18, Y(0.68), 0.22], rx: 0.45, w,
      hands: (W, out) => {
        const rest = W(H.grip.l);
        const string = W([0, 0.12, 0.66]), latch = W([0, 0.12, 0.2]), rail = W([0, 0.15, 0.5]);
        let p;
        if (k < 0.15) p = lerpV(rest, string, seg(k, 0.05, 0.15));
        else if (k < 0.45) p = lerpV(string, latch, seg(k, 0.15, 0.45));
        else if (k < 0.6) p = lerpV(latch, pouch, seg(k, 0.45, 0.6));
        else if (k < 0.75) p = lerpV(pouch, rail, seg(k, 0.6, 0.75));
        else p = lerpV(rail, rest, seg(k, 0.75, 0.9));
        out.l = { p, w: 1, onWeapon: true };
      },
    };
  }
  if (H.reload === 'lever') {
    // 連弩換彈：左手握拉桿，來回扳三下
    return {
      pos: [0.2, Y(0.74), 0.16], rx: 0.15, w,
      hands: (W, out) => {
        const rest = W(H.grip.l);
        const a = k > 0.15 && k < 0.8 ? LEVER_PUSH * Math.sin(seg(k, 0.15, 0.8) * 3 * Math.PI) ** 2 : 0;
        const handle = W(leverHandle(0)), p0 = W(leverHandle(a));
        let p;
        if (k < 0.15) p = lerpV(rest, handle, seg(k, 0.05, 0.15));
        else if (k < 0.8) p = p0;
        else p = lerpV(handle, rest, seg(k, 0.8, 0.92));
        out.l = { p, w: 1, onWeapon: true };
        out.lever = a;
      },
    };
  }
  if (H.reload === 'pull') {
    return {
      pos: [0.14, Y(0.7), 0.32], rx: 0.3, w,
      hands: (W, out) => {
        const rest = new THREE.Vector3(-0.33, Y(0.6), 0.05);
        const string = W([0, 0.07, 0.34]), latch = W([0, 0.07, 0.06]), rail = W([0, 0.08, 0.22]);
        let p;
        if (k < 0.15) p = lerpV(rest, string, seg(k, 0, 0.15));
        else if (k < 0.4) p = lerpV(string, latch, seg(k, 0.15, 0.4));
        else if (k < 0.55) p = lerpV(latch, pouch, seg(k, 0.4, 0.55));
        else if (k < 0.72) p = lerpV(pouch, rail, seg(k, 0.55, 0.72));
        else p = lerpV(rail, rest, seg(k, 0.72, 0.9));
        out.l = { p, w: 1 };
      },
    };
  }
  if (H.reload === 'cylinder') {
    return {
      pos: [0.17, Y(0.72), 0.2], rx: -0.3, w,
      hands: (W, out) => {
        const rest = W(H.grip.l), cyl = W([-0.1, 0.04, 0.27]), side = W([-0.2, 0.02, 0.22]);
        let p;
        if (k < 0.12) p = lerpV(rest, cyl, seg(k, 0.02, 0.12));
        else if (k < 0.22) p = lerpV(cyl, side, seg(k, 0.12, 0.22));
        else if (k < 0.4) p = lerpV(side, pouch, seg(k, 0.22, 0.4));
        else if (k < 0.55) p = lerpV(pouch, side, seg(k, 0.4, 0.55));
        else if (k < 0.7) p = side;
        else if (k < 0.8) p = lerpV(side, cyl, seg(k, 0.7, 0.8));
        else p = lerpV(cyl, rest, seg(k, 0.8, 0.94));
        out.l = { p, w: 1, onWeapon: true };
      },
    };
  }
  if (H.reload === 'feed') {
    return {
      pos: [0.17, Y(0.76), 0.18], rx: -0.25, w,
      hands: (W, out) => {
        const rest = W(H.grip.l), gate = W([-0.03, -0.11, 0.22]);
        let p;
        if (k < 0.4) p = lerpV(!feed || feed.first ? rest : gate, pouch, seg(k, 0.02, 0.4));
        else if (k < 0.75) p = lerpV(pouch, gate, seg(k, 0.4, 0.75));
        else p = !feed || feed.last ? lerpV(gate, rest, seg(k, 0.8, 0.98)) : gate;
        out.l = { p, w: 1, onWeapon: true };
      },
    };
  }
  if (H.reload === 'clip') {
    // 拉栓步槍：拉開槍栓 → 左手從腰包拿彈夾 → 壓進機匣 → 推回槍栓
    return {
      pos: [0.17, Y(0.7), 0.2], rx: 0.35, w,
      hands: (W, out) => {
        const restL = W(H.grip.l), restR = W(H.grip.r);
        const knob = W(BOLT_KNOB), knobBack = W([BOLT_KNOB[0], BOLT_KNOB[1], BOLT_KNOB[2] - 0.13]);
        const top = W([0, 0.2, 0.17]), well = W([0, 0.11, 0.17]);
        // 右手：開栓、最後關栓
        let r;
        if (k < 0.12) r = lerpV(restR, knob, seg(k, 0.02, 0.12));
        else if (k < 0.2) r = lerpV(knob, knobBack, seg(k, 0.12, 0.2));
        else if (k < 0.78) r = knobBack;
        else if (k < 0.86) r = lerpV(knobBack, knob, seg(k, 0.78, 0.86));
        else r = lerpV(knob, restR, seg(k, 0.86, 0.95));
        out.r = { p: r, w: 1, onWeapon: true };
        let l;
        if (k < 0.2) l = restL;
        else if (k < 0.34) l = lerpV(restL, pouch, seg(k, 0.2, 0.34));
        else if (k < 0.48) l = lerpV(pouch, top, seg(k, 0.34, 0.48));
        else if (k < 0.66) l = lerpV(top, well, seg(k, 0.48, 0.66));
        else l = lerpV(well, restL, seg(k, 0.66, 0.85));
        out.l = { p: l, w: 1, onWeapon: true };
      },
    };
  }
  return null;
}

const LEVER_PUSH = 0.75; // 連弩拉桿往前推的角度
/** 拉桿轉 a 弧度時把手的位置（武器座標） */
function leverHandle(a) {
  const [px, py, pz] = REPEATER_LEVER_PIVOT, [, hy, hz] = REPEATER_LEVER_HANDLE;
  const c = Math.cos(a), sn = Math.sin(a);
  return [px, py + hy * c - hz * sn, pz + hy * sn + hz * c];
}

const BOLT_KNOB = [0.145, 0.09, 0.12]; // 拉栓把手末端（武器座標，見 weaponArt.js 的 bolt()）

/** 每發之間的動作：拉栓（右手開栓再推回）、上弦（左手把弦拉回扣上） */
const winchAngle = (k) => Math.PI * 2 * smooth(seg(k, 0.2, 0.78));

function cyclePose(H, k) {
  const w = smooth(seg(k, 0, 0.15)) * (1 - smooth(seg(k, 0.85, 1)));
  const lerpV = (a, b, x) => a.clone().lerp(b, smooth(clamp01(x)));
  if (H.cycle === 'bolt') {
    return {
      pos: [0.2, Y(0.92), 0.04], rx: 0.04, w,
      hands: (W, out) => {
        const rest = W(H.grip.r), knob = W(BOLT_KNOB);
        const up = W([BOLT_KNOB[0], BOLT_KNOB[1] + 0.06, BOLT_KNOB[2]]);
        const back = W([BOLT_KNOB[0], BOLT_KNOB[1] + 0.06, BOLT_KNOB[2] - 0.16]);
        let p;
        if (k < 0.18) p = lerpV(rest, knob, seg(k, 0, 0.18));
        else if (k < 0.3) p = lerpV(knob, up, seg(k, 0.18, 0.3));
        else if (k < 0.48) p = lerpV(up, back, seg(k, 0.3, 0.48));
        else if (k < 0.66) p = lerpV(back, up, seg(k, 0.48, 0.66));
        else if (k < 0.76) p = lerpV(up, knob, seg(k, 0.66, 0.76));
        else p = lerpV(knob, rest, seg(k, 0.76, 0.95));
        out.r = { p, w: 1, onWeapon: true };
      },
    };
  }
  if (H.cycle === 'lever') {
    // 連弩：左手把拉桿往前推到底再扳回來（上弦＋下一支矢落進弩槽）
    return {
      pos: [0.2, Y(0.84), 0.1], rx: 0.1, w,
      hands: (W, out) => {
        const rest = W(H.grip.l);
        let a = 0, p;
        if (k < 0.18) p = lerpV(rest, W(leverHandle(0)), seg(k, 0, 0.18));
        else if (k < 0.78) {
          a = LEVER_PUSH * Math.sin(seg(k, 0.18, 0.78) * Math.PI);
          p = W(leverHandle(a));
        } else p = lerpV(W(leverHandle(0)), rest, seg(k, 0.78, 0.95));
        out.l = { p, w: 1, onWeapon: true };
        out.lever = a;
      },
    };
  }
  if (H.cycle === 'winch') {
    return {
      pos: [0.19, Y(0.72), 0.27], rx: 0.36, w,
      hands: (W, out) => {
        const [, y, z] = LEON_CRANK_CENTER;
        const handle = (a) => W([-0.173, y + LEON_CRANK_RADIUS * Math.cos(a), z + LEON_CRANK_RADIUS * Math.sin(a)]);
        const rest = W(H.grip.l);
        const p = k < 0.2 ? lerpV(rest, handle(0), seg(k, 0.02, 0.2))
          : k < 0.78 ? handle(winchAngle(k)) : lerpV(handle(0), rest, seg(k, 0.78, 0.96));
        out.l = { p, w: 1, onWeapon: true };
      },
    };
  }
  if (H.cycle === 'string') {
    return {
      pos: [0.18, Y(0.72), 0.2], rx: 0.4, w,
      hands: (W, out) => {
        const rest = W(H.grip.l);
        const string = W([0, 0.12, 0.66]), latch = W([0, 0.12, 0.2]);
        let p;
        if (k < 0.22) p = lerpV(rest, string, seg(k, 0.02, 0.22));
        else if (k < 0.62) p = lerpV(string, latch, seg(k, 0.22, 0.62));
        else p = lerpV(latch, rest, seg(k, 0.66, 0.92));
        out.l = { p, w: 1, onWeapon: true };
      },
    };
  }
  return null;
}

/** 更新通條與武器活動零件（poseChibi 之後呼叫）。 */
export function updateChibiProps(char, st) {
  const u = char.userData;
  const H = u.hold;
  const k = st.reload;
  u.ramrod.visible = !!H.muzzle && k != null && k > 0.3 && k < 0.85;
  if (u.weaponMechanism) BOSS_WEAPON_LOOKS[u.weaponId].pose(u.weaponMechanism, st, winchAngle(st.cycle ?? 0));
}

// ---------- 腳步 ----------
const FOOT_X = 0.13;
const FOOT_Y = Y(0.075);
const FOOT_Z = 0.03;
/** 與 models.js 的 poseFeet 相同：依這一幀的位移擺腳 */
export function poseChibiFeet(char, dt = 0, dx = 0, dz = 0, roll = 0, fixedTime = null, attack = null) {
  const { feet, boots, gait } = char.userData;
  const distance = Math.hypot(dx, dz);
  const speed = dt > 0 ? distance / dt : 0;
  let targetX = 0, targetZ = 0;
  if (speed > 0.08) {
    const c = Math.cos(char.rotation.y), s = Math.sin(char.rotation.y);
    const stride = Math.min(1.15, speed / 4) / distance;
    targetX = (c * dx - s * dz) * stride;
    targetZ = (s * dx + c * dz) * stride;
    const cycle = 1.5 + 0.14 * speed;
    const phase = fixedTime == null ? gait.phase + distance / cycle * Math.PI * 2 : fixedTime * speed / cycle * Math.PI * 2;
    gait.phase = phase % (Math.PI * 2);
  }
  const blend = dt > 0 && fixedTime == null ? 1 - Math.exp(-22 * dt) : 1;
  gait.x += (targetX - gait.x) * blend;
  gait.z += (targetZ - gait.z) * blend;
  feet.rotation.x = roll;
  const swing = Math.cos(gait.phase);
  const lift = -Math.sin(gait.phase) * Math.hypot(gait.x, gait.z) * 0.14;
  for (let i = 0; i < boots.length; i++) {
    const side = i === 0 ? -1 : 1;
    if (attack) {
      const [x, y, z] = i === attack.front ? attack.frontFoot : attack.backFoot;
      boots[i].position.set(side * FOOT_X + x, FOOT_Y + y, FOOT_Z + z);
      continue;
    }
    boots[i].position.set(side * (FOOT_X + 0.03 * Math.abs(gait.x)) + 0.1 * swing * gait.x * side,
      FOOT_Y + Math.max(0, side * lift), FOOT_Z + side * 0.24 * swing * gait.z);
  }
}

export const CHIBI_CENTER_Y = CENTER_Y;
