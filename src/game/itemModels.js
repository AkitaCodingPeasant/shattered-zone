import * as THREE from 'three';
import { fourStar } from './factionGear.js';
import { CALIBER_IDS, GUN_GRADES } from '../data/ammo.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * 物品格圖示用的模型（戰局裡不會出現）：符文／刻印銀片、三大類彈藥。
 * 醫療、物資、任務物品、配件在 miscItemModels.js。
 * 模型面向 +z（鏡頭從前方看），大小隨意，圖示會依外框自動縮放。
 */

// ---------- 符文牌：長方形鐵片、四角 45° 切角，正面是發光的符文 ----------
/** 發光顏色：符文淺藍、召喚護符桃紅、武器刻印深藍 */
export const PLATE_GLOW = { rune: '#5fc8ff', summon: '#ff2f8e', engrave: '#1f45ff' };
const PLATE_W = 0.5, PLATE_H = 0.7, PLATE_CUT = 0.09, PLATE_T = 0.045;

function plateShape(w, h, c) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + c, -h / 2);
  s.lineTo(w / 2 - c, -h / 2);
  s.lineTo(w / 2, -h / 2 + c);
  s.lineTo(w / 2, h / 2 - c);
  s.lineTo(w / 2 - c, h / 2);
  s.lineTo(-w / 2 + c, h / 2);
  s.lineTo(-w / 2, h / 2 - c);
  s.lineTo(-w / 2, -h / 2 + c);
  s.closePath();
  return s;
}

/** 以字串為種子的亂數（同一張符文每次畫出一樣的圖樣） */
export function seeded(str) {
  let h = 2166136261;
  for (const ch of str) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

/** 符文圖樣（透明底、發光線條） */
function runeTexture(id, color) {
  const W = 256, H = Math.round(W * PLATE_H / PLATE_W);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  const rnd = seeded(id);
  const s = W / PLATE_W; // 每單位幾像素
  const stroke = (width, blur) => {
    g.lineWidth = width;
    g.shadowBlur = blur;
    g.shadowColor = color;
    g.strokeStyle = color;
    g.lineCap = g.lineJoin = 'round';
  };
  // 內框（沿著切角的形狀往內縮）
  const inset = 0.045, c = PLATE_CUT * 0.75;
  const w = PLATE_W / 2 - inset, h = PLATE_H / 2 - inset;
  const pts = [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]];
  const px = ([x, y]) => [W / 2 + x * s, H / 2 - y * s];
  stroke(3, 6);
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(...px(p)) : g.moveTo(...px(p))));
  g.closePath();
  g.stroke();
  // 中央的圓與符文筆畫
  const R = 0.15 * s;
  stroke(4, 10);
  g.beginPath();
  g.arc(W / 2, H / 2, R, 0, Math.PI * 2);
  g.stroke();
  const nodes = Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    return [W / 2 + Math.cos(a) * R, H / 2 + Math.sin(a) * R];
  });
  nodes.push([W / 2, H / 2]);
  stroke(6, 14);
  for (let k = 0; k < 3; k++) {
    g.beginPath();
    let p = nodes[Math.floor(rnd() * nodes.length)];
    g.moveTo(...p);
    for (let n = 0; n < 2 + Math.floor(rnd() * 2); n++) {
      p = nodes[Math.floor(rnd() * nodes.length)];
      g.lineTo(...p);
    }
    g.stroke();
  }
  // 上下各一個小記號
  stroke(4, 8);
  for (const dir of [-1, 1]) {
    const y = H / 2 + dir * 0.24 * s;
    const k = rnd();
    g.beginPath();
    if (k < 0.33) { g.moveTo(W / 2 - 14, y); g.lineTo(W / 2 + 14, y); }
    else if (k < 0.66) { g.moveTo(W / 2 - 12, y - dir * 8); g.lineTo(W / 2, y + dir * 8); g.lineTo(W / 2 + 12, y - dir * 8); }
    else g.arc(W / 2, y, 7, 0, Math.PI * 2);
    g.stroke();
  }
  // 疊一次，讓中心更亮
  g.globalCompositeOperation = 'lighter';
  g.drawImage(cv, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 符文牌（符文、刻印銀片共用同一種材質，圖樣依 id 不同）；glow 是發光顏色 */
export function makeRunePlate(id, glow = PLATE_GLOW.rune) {
  // 深色的光用疊加會被灰鐵片洗白：召喚護符、刻印改用一般混色，鐵片也暗一點
  const vivid = glow !== PLATE_GLOW.rune;
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.ExtrudeGeometry(plateShape(PLATE_W, PLATE_H, PLATE_CUT), { depth: PLATE_T, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 1 }),
    new THREE.MeshStandardMaterial({ color: vivid ? 0x34383f : 0x5d636b, metalness: 0.75, roughness: 0.45 }),
  );
  body.position.z = -PLATE_T / 2;
  const glyph = new THREE.Mesh(
    new THREE.PlaneGeometry(PLATE_W, PLATE_H),
    new THREE.MeshBasicMaterial({ map: runeTexture(id, glow), transparent: true, blending: vivid ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false }),
  );
  glyph.position.z = PLATE_T / 2 + 0.01;
  g.add(body, glyph);
  g.rotation.set(-0.12, 0.18, 0);
  return g;
}

// ---------- 彈藥：每一類一個造型（火器四種口徑、箭矢、弩矢），同類的彈藥只換彈頭與羽毛 ----------
const std = (color, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });

function diagonal(g) {
  g.rotation.z = -Math.PI / 4;
  const out = new THREE.Group();
  out.add(g);
  return out;
}

/** 箭或弩矢：沿 +y，頭在上 */
function shaftModel({ len, r, head, headLen, headR, headSegs, broad = false, collar = null, vanes, vaneLen, vaneW, wood, feather }) {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), std(wood, 0.8));
  g.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(headR, headLen, headSegs), std(head, 0.35, 0.8));
  tip.position.y = len / 2 + headLen / 2;
  if (broad) tip.scale.z = 0.3; // 寬刃：壓扁的箭頭
  if (collar) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.9, r * 1.9, 0.05, 10), std(collar, 0.35, 0.5));
    band.position.y = len / 2 - 0.03;
    g.add(band);
  }
  g.add(tip);
  const fm = new THREE.MeshStandardMaterial({ color: feather, roughness: 0.9, side: THREE.DoubleSide });
  for (let i = 0; i < vanes; i++) {
    const v = new THREE.Mesh(new THREE.PlaneGeometry(vaneW, vaneLen), fm);
    const a = (i / vanes) * Math.PI * 2 + Math.PI / 6;
    v.position.set(Math.cos(a) * vaneW / 2, -len / 2 + vaneLen / 2 + 0.03, Math.sin(a) * vaneW / 2);
    v.rotation.y = -a;
    g.add(v);
  }
  const nock = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.3, r * 1.3, 0.03, 8), std(0x2b2018));
  nock.position.y = -len / 2;
  g.add(nock);
  return g;
}

const LEAD = 0x868c96;
const bulletMetal = (color) => std(color, 0.35, 0.4);
const fix = (g, geo, mat, y, x = 0, z = 0) => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  g.add(m);
};
/** 同一種子彈並排幾顆：spots 是每顆的 [x, y]，build 畫一顆（沿 +y，彈頭在上） */
function cartridges(spots, build) {
  const g = new THREE.Group();
  for (const [x, y] of spots) {
    const one = new THREE.Group();
    build(one);
    one.position.set(x, y, 0);
    g.add(one);
  }
  g.rotation.set(0.35, 0, -0.4);
  const out = new THREE.Group();
  out.add(g);
  return out;
}

const AMMO_MODELS = {
  // 四種口徑各有自己的外形與彈殼材質，同口徑只換彈頭的金屬色
  small: ({ metal = LEAD }) => cartridges([[-0.13, -0.04], [0.13, 0.04]], (g) => { // 藍紙包的短胖子彈
    fix(g, new THREE.CylinderGeometry(0.115, 0.115, 0.22, 16), std(0x3f6ea8, 0.9), -0.1);
    fix(g, new THREE.CylinderGeometry(0.122, 0.122, 0.035, 16), std(0xd8d2c4, 0.9), -0.01);
    fix(g, new THREE.SphereGeometry(0.105, 18, 12), bulletMetal(metal), 0.04);
  }),
  ball: ({ metal = LEAD }) => cartridges([[0, 0]], (g) => { // 米色紙包、尾端紮起，頂著一顆大鉛丸
    const paper = std(0xe2cfa2, 0.95);
    fix(g, new THREE.CylinderGeometry(0.15, 0.15, 0.36, 18), paper, -0.06);
    fix(g, new THREE.ConeGeometry(0.15, 0.16, 18).rotateX(Math.PI), paper, -0.31);
    fix(g, new THREE.TorusGeometry(0.152, 0.016, 6, 20).rotateX(Math.PI / 2), std(0x7a4f2c), 0.09);
    fix(g, new THREE.SphereGeometry(0.17, 20, 14), bulletMetal(metal), 0.2);
  }),
  long: ({ metal = LEAD }) => cartridges([[-0.1, -0.03], [0.1, 0.03]], (g) => { // 細長的黃銅彈殼、尖彈頭
    const brass = std(0xd9a23a, 0.35, 0.55);
    fix(g, new THREE.CylinderGeometry(0.095, 0.095, 0.035, 16), brass, -0.36);
    fix(g, new THREE.CylinderGeometry(0.07, 0.083, 0.44, 16), brass, -0.12);
    fix(g, new THREE.CylinderGeometry(0.056, 0.06, 0.12, 16), bulletMetal(metal), 0.15);
    fix(g, new THREE.ConeGeometry(0.056, 0.2, 16), bulletMetal(metal), 0.31);
  }),
  shot: ({ metal = LEAD }) => cartridges([[0, 0]], (g) => { // 粗紅紙殼、銅底，開口露出小彈丸
    fix(g, new THREE.CylinderGeometry(0.2, 0.2, 0.15, 20), std(0xd9a23a, 0.35, 0.55), -0.25);
    fix(g, new THREE.CylinderGeometry(0.185, 0.185, 0.36, 20), std(0xb8322a, 0.75), 0.0);
    for (let i = 0; i < 7; i++) {
      const a = i * Math.PI / 3, r = i < 6 ? 0.112 : 0;
      fix(g, new THREE.SphereGeometry(0.062, 12, 8), bulletMetal(metal), 0.19, Math.cos(a) * r, Math.sin(a) * r);
    }
  }),
  arrow: (look) => diagonal(shaftModel({ len: 1.1, r: 0.016, head: 0xa0a6ad, headLen: 0.12, headR: 0.04, headSegs: 4, vanes: 3, vaneLen: 0.2, vaneW: 0.06, wood: 0xa57a4a, feather: 0xd8d2c4, ...look })),
  bolt: (look) => diagonal(shaftModel({ len: 0.62, r: 0.026, head: 0x8c9299, headLen: 0.12, headR: 0.05, headSegs: 4, vanes: 2, vaneLen: 0.16, vaneW: 0.07, wood: 0x6f4d2e, feather: 0x5e4a34, ...look })),
};

/** 火器彈頭的金屬色，依穿甲 0～6：軟鉛偏白、重鉛偏黑、鐵芯深灰、鋼芯亮銀、破甲金色 */
const GUN_METAL = [0xc4c8ce, 0x5f646c, LEAD, 0xa89a84, 0x3c4149, 0xf2f6fb, 0xe6b550];
/** 箭與弩矢的差異，沒列的用該類的基本造型。羽毛的顏色跟著穿甲：1 灰、4 紫、5 紅、6 橘 */
const AMMO_LOOKS = {
  ...Object.fromEntries(CALIBER_IDS.flatMap((c) => GUN_GRADES.map(({ suffix }, pen) => [c + suffix, { metal: GUN_METAL[pen] }]))),
  arrow_broad: { headR: 0.1, headLen: 0.2, broad: true, feather: 0x9a9ea5 },
  arrow_bodkin: { headR: 0.032, headLen: 0.24, head: 0x6e757f, feather: 0x8a72b8 },
  arrow_steel: { headR: 0.036, headLen: 0.28, head: 0xe6ecf4, collar: 0x8b95a3, feather: 0x9c3a30 },
  bolt_bodkin: { headR: 0.036, headLen: 0.22, head: 0x6e757f, feather: 0x8a72b8 },
  bolt_ap: { headR: 0.042, headLen: 0.24, head: 0xc3cad4, feather: 0x9c3a30 },
  bolt_broad: { headR: 0.11, headLen: 0.18, broad: true, feather: 0x9a9ea5 },
  bolt_breach: { headR: 0.055, headLen: 0.26, head: 0x3a3f48, collar: 0xe6b550, feather: 0xc98236 },
};

export function makeAmmoModel(id, group) {
  return (AMMO_MODELS[group] || AMMO_MODELS.ball)(AMMO_LOOKS[id] ?? {});
}

// ---------- 背包：小行囊（皮革）、旅行背包（帆布＋皮蓋）、遠征背包（木框大背包＋鋪蓋捲） ----------
// 原點是背包貼著背的那一面的中心（角色胸口高度），外側朝 +z；角色背上時轉 180° 掛在背後。
// 同一種背包的幾何與材質共用（userData.shared），每次回傳複製品。

/** 程序產生的材質貼圖：帆布（經緯線）、皮革（斑駁） */
export function fabricTexture(kind) {
  const N = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d');
  const rnd = seeded(kind);
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, N, N);
  if (kind === 'canvas') {
    for (let i = 0; i < N; i += 2) {
      g.fillStyle = `rgba(0,0,0,${0.06 + rnd() * 0.08})`;
      g.fillRect(i, 0, 1, N);
      g.fillStyle = `rgba(0,0,0,${0.05 + rnd() * 0.07})`;
      g.fillRect(0, i, N, 1);
    }
  } else {
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.04 + rnd() * 0.07})`;
      g.beginPath();
      g.arc(rnd() * N, rnd() * N, 2 + rnd() * 7, 0, Math.PI * 2);
      g.fill();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(kind === 'canvas' ? 3 : 1.5, kind === 'canvas' ? 3 : 1.5);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let PACK_MATS = null;
function packMats() {
  if (PACK_MATS) return PACK_MATS;
  const canvasTex = fabricTexture('canvas'), leatherTex = fabricTexture('leather');
  const m = (color, map, roughness = 0.85, metalness = 0) => {
    const mt = new THREE.MeshStandardMaterial({ color, map, roughness, metalness });
    mt.userData.shared = true;
    return mt;
  };
  PACK_MATS = {
    leather: m(0x7a4f2c, leatherTex, 0.75),
    darkLeather: m(0x4a2f1b, leatherTex, 0.8),
    canvas: m(0x9c9270, canvasTex, 0.95),
    olive: m(0x6b6a48, canvasTex, 0.95),
    wool: m(0x8c3b2e, canvasTex, 0.95),
    wood: m(0x6e4a2a, leatherTex, 0.8),
    brass: m(0xc9a24a, null, 0.35, 0.8),
    tin: m(0xa9adb3, null, 0.35, 0.8),
    // 陣營招牌背包
    wicker: m(0xb08a52, leatherTex, 0.9), wickerDark: m(0x7d5c33, leatherTex, 0.9), rope: m(0xb9a274, canvasTex, 0.95),
    hide: m(0x8a6540, leatherTex, 0.95), fur: m(0x5f4429, canvasTex, 1), rust: m(0xb65a24, canvasTex, 0.95), bone: m(0xe2d6b8, null, 0.7),
    oilcloth: m(0x828c89, canvasTex, 0.55), oilDark: m(0x4a5354, canvasTex, 0.5), amber: m(0xe09a34, null, 0.3, 0.2),
    black: m(0x2b282e, leatherTex, 0.6), crimson: m(0x8c1c24, canvasTex, 0.85), silver: m(0xdfe4ea, null, 0.32, 0.4),
    birch: m(0xeae2cf, canvasTex, 0.9), bark: m(0x4a4038, null, 0.95), green: m(0x4f8450, canvasTex, 0.95), whiteFur: m(0xfaf0d8, canvasTex, 1),
    drab: m(0x7f7d7a, canvasTex, 0.9), brick: m(0x8a4238, canvasTex, 0.95), steel: m(0x8d9298, null, 0.4, 0.7),
  };
  return PACK_MATS;
}

const box = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, r);
function put(g, geo, mt, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  geo.userData.shared = true;
  const o = new THREE.Mesh(geo, mt);
  o.position.set(x, y, z);
  o.rotation.set(rx, ry, rz);
  o.castShadow = true;
  g.add(o);
  return o;
}
/** 一條直的皮帶加銅扣，貼在 z 面上 */
function strap(g, M, x, y, len, z) {
  put(g, new THREE.BoxGeometry(0.035, len, 0.012), M.darkLeather, x, y, z);
  put(g, new THREE.BoxGeometry(0.05, 0.04, 0.016), M.brass, x, y - len * 0.2, z + 0.006);
}

const PACK_BUILDERS = {
  // 拾荒者腰包：掛在後腰的扁皮包，翻蓋＋銅扣，兩側腰帶往前繞
  bag_pouch: (g, M) => {
    const d = 0.1;
    put(g, box(0.3, 0.17, d, 0.04), M.leather, 0, 0, d / 2);
    put(g, box(0.31, 0.09, 0.03, 0.015), M.darkLeather, 0, 0.045, d + 0.008, -0.1);
    put(g, new THREE.BoxGeometry(0.05, 0.04, 0.016), M.brass, 0, 0.01, d + 0.024);
    put(g, box(0.07, 0.11, 0.06, 0.02), M.canvas, 0.19, -0.01, 0.04); // 側邊小袋
    for (const s of [-1, 1]) put(g, new THREE.BoxGeometry(0.012, 0.04, 0.22), M.darkLeather, s * 0.15, 0.0, -0.1);
  },
  // 小行囊：圓潤的皮革小包，上蓋＋一條扣帶
  bag_small: (g, M) => {
    const d = 0.13;
    put(g, box(0.3, 0.27, d, 0.05), M.leather, 0, 0.02, d / 2);
    put(g, box(0.31, 0.15, 0.03, 0.02), M.darkLeather, 0, 0.09, d + 0.008, -0.08);
    strap(g, M, 0, 0.0, 0.2, d + 0.025);
    // 肩帶（越過肩膀往前）
    for (const s of [-1, 1]) put(g, new THREE.BoxGeometry(0.04, 0.012, 0.22), M.darkLeather, s * 0.1, 0.17, -0.06);
  },
  // 斜背布袋：軟布袋配大翻蓋，一條寬背帶斜過整個背
  bag_satchel: (g, M) => {
    const d = 0.12;
    put(g, box(0.36, 0.26, d, 0.05), M.canvas, 0, -0.03, d / 2);
    put(g, box(0.37, 0.15, 0.03, 0.02), M.olive, 0, 0.04, d + 0.006, -0.08);
    put(g, new THREE.BoxGeometry(0.05, 0.05, 0.016), M.brass, 0, -0.03, d + 0.024);
    put(g, new THREE.BoxGeometry(0.05, 0.5, 0.012), M.darkLeather, 0.02, 0.17, 0.012, 0, 0, -0.62);
    put(g, box(0.09, 0.08, 0.02, 0.01), M.leather, -0.1, -0.1, d + 0.004); // 補丁
  },
  // 流浪者背心：貼身皮背板，四個並排的直袋，下面一個方袋
  bag_vest: (g, M) => {
    put(g, box(0.4, 0.42, 0.04, 0.02), M.darkLeather, 0, 0, 0.02);
    for (let i = 0; i < 4; i++) {
      const x = -0.144 + i * 0.096, m = i % 2 ? M.canvas : M.leather;
      put(g, box(0.085, 0.18, 0.08, 0.025), m, x, 0.08, 0.075);
      put(g, box(0.09, 0.06, 0.03, 0.012), M.darkLeather, x, 0.155, 0.11, -0.1);
      put(g, new THREE.BoxGeometry(0.02, 0.025, 0.014), M.brass, x, 0.125, 0.124);
    }
    put(g, box(0.22, 0.17, 0.1, 0.035), M.olive, 0, -0.125, 0.085);
    put(g, box(0.23, 0.07, 0.03, 0.015), M.leather, 0, -0.065, 0.135, -0.1);
    for (const s of [-1, 1]) {
      put(g, new THREE.BoxGeometry(0.06, 0.014, 0.22), M.darkLeather, s * 0.13, 0.215, -0.07);
      put(g, new THREE.BoxGeometry(0.014, 0.05, 0.22), M.darkLeather, s * 0.2, -0.12, -0.08);
    }
  },
  // 雙袋行囊：上面左右兩個皮袋，下面一個帆布大袋，用舊皮帶綁在一起
  bag_twin: (g, M) => {
    const d = 0.13;
    put(g, box(0.36, 0.17, d, 0.05), M.canvas, 0, -0.1, d / 2);
    for (const s of [-1, 1]) {
      put(g, box(0.17, 0.17, d, 0.045), s < 0 ? M.leather : M.olive, s * 0.093, 0.085, d / 2);
      put(g, box(0.17, 0.07, 0.03, 0.015), M.darkLeather, s * 0.093, 0.135, d + 0.006, -0.1);
      strap(g, M, s * 0.093, -0.08, 0.16, d + 0.008);
      put(g, new THREE.BoxGeometry(0.04, 0.012, 0.22), M.darkLeather, s * 0.1, 0.17, -0.06);
    }
  },
  // 郵差背包：方正的硬皮包身，頂上另外一個扁長的信件匣，兩條長扣帶
  bag_courier: (g, M) => {
    const d = 0.17;
    put(g, box(0.38, 0.34, d, 0.03), M.leather, 0, -0.04, d / 2);
    put(g, box(0.39, 0.16, 0.035, 0.02), M.darkLeather, 0, 0.055, d + 0.008, -0.08);
    put(g, box(0.4, 0.1, d - 0.02, 0.03), M.canvas, 0, 0.19, d / 2);
    put(g, new THREE.BoxGeometry(0.1, 0.07, 0.014), M.brass, 0, 0.04, d + 0.032, -0.08);
    for (const s of [-1, 1]) {
      strap(g, M, s * 0.13, 0.03, 0.34, d + 0.03);
      put(g, new THREE.BoxGeometry(0.045, 0.012, 0.24), M.darkLeather, s * 0.12, 0.22, -0.07);
    }
  },
  // 獵人行囊：上下兩個包，右側一根高出頭的皮槍套，掛一小捲毛氈
  bag_hunter: (g, M) => {
    const d = 0.16;
    put(g, box(0.3, 0.16, d - 0.02, 0.04), M.olive, -0.05, 0.14, d / 2);
    put(g, box(0.31, 0.07, 0.03, 0.015), M.darkLeather, -0.05, 0.19, d - 0.01, -0.1);
    put(g, box(0.31, 0.26, d, 0.05), M.canvas, -0.05, -0.08, d / 2);
    strap(g, M, -0.05, -0.06, 0.24, d + 0.008);
    put(g, new THREE.CylinderGeometry(0.052, 0.042, 0.62, 12), M.leather, 0.17, 0.04, 0.085);
    for (const y of [0.33, 0.06, -0.22]) put(g, new THREE.CylinderGeometry(0.058, 0.058, 0.028, 12), M.darkLeather, 0.17, y, 0.085);
    put(g, new THREE.CylinderGeometry(0.05, 0.05, 0.3, 12), M.wool, -0.05, -0.24, 0.09, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) put(g, new THREE.BoxGeometry(0.045, 0.012, 0.24), M.darkLeather, s * 0.12, 0.23, -0.07);
  },
  // 獵團馱包：上下兩層的大皮包，側面綁毛氈捲與木架，頂蓋鑲毛皮
  bag_hauler: (g, M) => {
    const d = 0.21;
    put(g, box(0.44, 0.36, d, 0.05), M.leather, 0, -0.08, d / 2 + 0.01);
    put(g, box(0.42, 0.2, d - 0.03, 0.05), M.olive, 0, 0.21, d / 2);
    put(g, box(0.44, 0.08, d, 0.035), M.wool, 0, 0.32, d / 2);
    for (const s of [-1, 1]) {
      put(g, new THREE.CylinderGeometry(0.017, 0.017, 0.74, 8), M.wood, s * 0.235, 0.04, 0.03);
      put(g, new THREE.CylinderGeometry(0.05, 0.05, 0.3, 12), M.canvas, s * 0.26, -0.08, 0.12);
      strap(g, M, s * 0.12, 0.02, 0.44, d + 0.018);
      put(g, new THREE.BoxGeometry(0.05, 0.012, 0.26), M.darkLeather, s * 0.13, 0.3, -0.06);
    }
  },
  // 旅行背包：帆布包身、皮革上蓋、兩條扣帶、前面一個小口袋
  bag_mid: (g, M) => {
    const d = 0.18;
    put(g, box(0.4, 0.46, d, 0.05), M.canvas, 0, 0.02, d / 2);
    put(g, box(0.41, 0.17, 0.05, 0.03), M.leather, 0, 0.19, d + 0.012, -0.12);
    put(g, box(0.24, 0.15, 0.07, 0.03), M.canvas, 0, -0.1, d + 0.03);
    for (const s of [-1, 1]) strap(g, M, s * 0.11, 0.06, 0.3, d + 0.03);
    for (const s of [-1, 1]) put(g, new THREE.BoxGeometry(0.045, 0.012, 0.24), M.darkLeather, s * 0.12, 0.25, -0.07);
  },
  // 遠征背包：大帆布包＋木框（突出上下）、頂上綁鋪蓋捲、側袋、掛一個錫杯
  bag_large: (g, M) => {
    const d = 0.24;
    put(g, box(0.46, 0.58, d, 0.05), M.olive, 0, 0.05, d / 2 + 0.02);
    put(g, box(0.47, 0.18, 0.05, 0.03), M.leather, 0, 0.27, d + 0.035, -0.12);
    for (const s of [-1, 1]) {
      put(g, new THREE.CylinderGeometry(0.018, 0.018, 0.86, 8), M.wood, s * 0.25, 0.05, 0.03);
      put(g, box(0.09, 0.22, 0.12, 0.03), M.canvas, s * 0.29, -0.08, 0.14);
      strap(g, M, s * 0.13, 0.08, 0.36, d + 0.045);
      put(g, new THREE.BoxGeometry(0.05, 0.012, 0.26), M.darkLeather, s * 0.13, 0.32, -0.06);
    }
    put(g, new THREE.CylinderGeometry(0.016, 0.016, 0.54, 8), M.wood, 0, 0.46, 0.03, 0, 0, Math.PI / 2);
    put(g, new THREE.CylinderGeometry(0.016, 0.016, 0.54, 8), M.wood, 0, -0.36, 0.03, 0, 0, Math.PI / 2);
    // 鋪蓋捲＋兩條綁帶
    put(g, new THREE.CylinderGeometry(0.085, 0.085, 0.56, 14), M.wool, 0, 0.42, 0.14, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) put(g, new THREE.TorusGeometry(0.088, 0.012, 6, 14), M.darkLeather, s * 0.16, 0.42, 0.14, 0, Math.PI / 2, 0);
    // 錫杯
    put(g, new THREE.CylinderGeometry(0.045, 0.04, 0.08, 12), M.tin, 0.3, 0.12, 0.2);
  },

  // ---------- 陣營招牌 ----------
  // 拾荒背簍：上寬下窄的破竹簍，麻繩背帶，口上露出撿來的木板、布捲和錫壺
  bag_basket: (g, M) => {
    const H = 0.5, y0 = -0.26, R = (k) => 0.155 + 0.06 * k, D = 0.75, Z = 0.15;
    const wall = put(g, new THREE.CylinderGeometry(R(1), R(0), H, 20, 1), M.wickerDark, 0, y0 + H / 2, Z);
    wall.scale.z = D;
    for (let i = 0; i <= 8; i++) {
      const k = i / 8, rim = i === 8;
      put(g, new THREE.TorusGeometry(R(k) + 0.004, rim ? 0.024 : 0.02, 6, 24), i % 2 ? M.rope : M.wicker, 0, y0 + H * k, Z, Math.PI / 2).scale.set(1, D, 1);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, r = R(0.5) + 0.02;
      put(g, new THREE.BoxGeometry(0.018, H, 0.012), M.wicker, Math.sin(a) * r, y0 + H / 2, Z + Math.cos(a) * r * D, Math.cos(a) * 0.11, 0, -Math.sin(a) * 0.11);
    }
    put(g, new THREE.BoxGeometry(0.075, 0.36, 0.022), M.wood, -0.09, 0.3, 0.12, 0.05, 0.2, 0.2);
    put(g, new THREE.BoxGeometry(0.06, 0.3, 0.02), M.wicker, -0.02, 0.28, 0.08, -0.08, -0.1, -0.1);
    put(g, new THREE.CylinderGeometry(0.045, 0.045, 0.28, 12), M.rust, 0.08, 0.29, 0.1, 0.1, 0, -0.22);
    put(g, new THREE.CylinderGeometry(0.05, 0.06, 0.1, 12), M.tin, 0.06, 0.27, 0.22);
    put(g, box(0.12, 0.11, 0.014, 0.006), M.canvas, 0.06, -0.05, Z + 0.172, 0.1, 0.3, 0.12); // 補丁
    for (const s of [-1, 1]) put(g, new THREE.BoxGeometry(0.035, 0.014, 0.22), M.rope, s * 0.12, 0.2, -0.05);
  },
  // 劫掠皮囊：鼓脹的獸皮大袋，毛皮翻蓋，鐵鏽橘布條交叉綁住，下面掛兩個小皮袋
  bag_plunder: (g, M) => {
    put(g, box(0.46, 0.36, 0.22, 0.09), M.hide, 0, 0.09, 0.11);
    put(g, box(0.48, 0.16, 0.24, 0.07), M.fur, 0, 0.22, 0.12);
    for (let i = 0; i < 9; i++) put(g, new THREE.ConeGeometry(0.036, 0.1, 6), M.fur, (i - 4) * 0.052, 0.13 - (i % 2) * 0.012, 0.225, Math.PI - 0.12);
    for (const s of [-1, 1]) {
      put(g, new THREE.BoxGeometry(0.045, 0.44, 0.014), M.rust, 0, 0.06, 0.232, 0, 0, s * 0.72);
      put(g, box(0.2, 0.17, 0.16, 0.06), M.leather, s * 0.115, -0.17, 0.09);
      put(g, box(0.2, 0.06, 0.03, 0.015), M.fur, s * 0.115, -0.115, 0.17, -0.1);
      put(g, new THREE.CylinderGeometry(0.012, 0.012, 0.07, 8), M.bone, s * 0.115, -0.155, 0.185, 0, 0, Math.PI / 2);
      put(g, new THREE.BoxGeometry(0.05, 0.014, 0.24), M.darkLeather, s * 0.13, 0.26, -0.06);
    }
    put(g, new THREE.BoxGeometry(0.035, 0.17, 0.01), M.rust, 0.03, -0.08, 0.235, 0, 0, 0.18);
    put(g, new THREE.SphereGeometry(0.032, 10, 8), M.bone, 0, 0.06, 0.243);
  },
  // 走私夾層包：灰油布大包，深色上蓋與琥珀色扣件，底下一排三個夾層袋
  bag_smuggler: (g, M) => {
    const d = 0.19;
    put(g, box(0.42, 0.46, d, 0.045), M.oilcloth, 0, 0.05, d / 2);
    put(g, box(0.44, 0.25, 0.045, 0.02), M.oilDark, 0, 0.17, d + 0.008, -0.08);
    put(g, box(0.43, 0.05, d + 0.02, 0.02), M.oilDark, 0, 0.28, d / 2);
    for (const s of [-1, 1]) {
      put(g, new THREE.BoxGeometry(0.032, 0.32, 0.012), M.darkLeather, s * 0.13, 0.12, d + 0.036, -0.05);
      put(g, box(0.065, 0.055, 0.026, 0.01), M.amber, s * 0.13, 0.045, d + 0.045);
      put(g, box(0.15, 0.13, 0.08, 0.02), M.oilDark, s * 0.135, -0.13, d + 0.01);
      put(g, box(0.155, 0.045, 0.03, 0.012), M.oilcloth, s * 0.135, -0.085, d + 0.045, -0.1);
      put(g, new THREE.SphereGeometry(0.014, 8, 6), M.amber, s * 0.135, -0.105, d + 0.06);
      put(g, new THREE.BoxGeometry(0.045, 0.012, 0.24), M.darkLeather, s * 0.12, 0.27, -0.07);
    }
    put(g, box(0.085, 0.13, 0.07, 0.02), M.oilcloth, 0, -0.13, d + 0.01);
    put(g, new THREE.SphereGeometry(0.014, 8, 6), M.amber, 0, -0.1, d + 0.05);
  },
  // 審判官公事箱：黑色硬皮箱，深紅滾邊分成上面兩門、下面一層抽屜，中間銀色四芒星扣
  bag_case: (g, M) => {
    const d = 0.18, f = d + 0.004;
    put(g, box(0.42, 0.5, d, 0.02), M.black, 0, 0.02, d / 2);
    for (const y of [0.262, -0.222]) for (const z of [0.01, d]) put(g, box(0.436, 0.026, 0.026, 0.01), M.crimson, 0, y, z);
    for (const s of [-1, 1]) {
      for (const z of [0.01, d]) put(g, box(0.026, 0.5, 0.026, 0.01), M.crimson, s * 0.21, 0.02, z);
      put(g, box(0.026, 0.026, d, 0.01), M.crimson, s * 0.21, 0.262, d / 2);
      for (const y of [0.25, -0.21]) put(g, box(0.07, 0.07, 0.03, 0.01), M.silver, s * 0.19, y, f + 0.002);
      put(g, box(0.05, 0.02, 0.02, 0.006), M.silver, s * 0.1, -0.14, f + 0.01);
      put(g, new THREE.BoxGeometry(0.045, 0.012, 0.24), M.black, s * 0.12, 0.25, -0.07);
    }
    put(g, box(0.02, 0.32, 0.016, 0.006), M.crimson, 0, 0.1, f);
    put(g, box(0.4, 0.02, 0.016, 0.006), M.crimson, 0, -0.06, f);
    put(g, fourStar(0.1), M.silver, 0, 0.09, f + 0.006);
    put(g, new THREE.TorusGeometry(0.06, 0.014, 8, 16, Math.PI), M.black, 0, 0.27, d / 2);
  },
  // 樺皮弓袋：綠布小包蓋著白樺皮，右側一根出頭的樺皮筒插著箭，筒口與包緣是白毛
  bag_bow: (g, M) => {
    const d = 0.14;
    put(g, box(0.3, 0.32, d, 0.05), M.green, -0.06, 0.0, d / 2);
    put(g, box(0.31, 0.16, 0.035, 0.018), M.birch, -0.06, 0.09, d + 0.008, -0.08);
    for (const [x, y, w] of [[-0.13, 0.12, 0.07], [0.0, 0.085, 0.09], [-0.1, 0.05, 0.05]]) put(g, new THREE.BoxGeometry(w, 0.012, 0.008), M.bark, x, y, d + 0.028, -0.08);
    for (let i = 0; i < 6; i++) put(g, new THREE.SphereGeometry(0.036, 8, 6), M.whiteFur, -0.185 + i * 0.05, 0.18, d * 0.62 + (i % 2) * 0.012);
    put(g, new THREE.CylinderGeometry(0.014, 0.014, 0.08, 8), M.bone, -0.06, 0.0, d + 0.022, 0, 0, Math.PI / 2);
    const X = 0.17, Z = 0.085;
    put(g, new THREE.CylinderGeometry(0.066, 0.052, 0.62, 14), M.birch, X, 0.02, Z);
    for (const [y, a] of [[-0.18, 0.3], [-0.08, -0.5], [0.03, 0.5], [0.13, -0.1], [0.21, 0.6]]) put(g, new THREE.BoxGeometry(0.055, 0.014, 0.012), M.bark, X + Math.sin(a) * 0.06, y, Z + Math.cos(a) * 0.06, 0, a);
    for (const y of [-0.13, 0.08]) put(g, new THREE.CylinderGeometry(0.066, 0.066, 0.03, 14), M.green, X, y, Z);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; put(g, new THREE.SphereGeometry(0.032, 8, 6), M.whiteFur, X + Math.sin(a) * 0.055, 0.33, Z + Math.cos(a) * 0.055); }
    for (const [x, z, h] of [[-0.02, 0.01, 0.42], [0.02, -0.015, 0.45], [0.012, 0.025, 0.4]]) {
      put(g, new THREE.CylinderGeometry(0.006, 0.006, 0.2, 6), M.wood, X + x, h - 0.06, Z + z);
      for (const r of [0, Math.PI / 2]) put(g, new THREE.BoxGeometry(0.036, 0.075, 0.004), M.whiteFur, X + x, h, Z + z, 0, r);
    }
    for (const s of [-1, 1]) put(g, new THREE.BoxGeometry(0.045, 0.012, 0.24), M.leather, s * 0.12, 0.18, -0.07);
  },
  // 行軍背架：鐵灰方包架在鋼框上，頂上暗磚紅毯捲，左右各一根直放長槍的皮筒
  bag_march: (g, M) => {
    const d = 0.21;
    put(g, box(0.36, 0.46, d, 0.03), M.drab, 0, -0.03, d / 2 + 0.02);
    put(g, box(0.37, 0.19, 0.04, 0.02), M.drab, 0, 0.1, d + 0.026, -0.07);
    put(g, box(0.375, 0.022, 0.046, 0.01), M.brick, 0, 0.012, d + 0.032, -0.07);
    put(g, new THREE.CylinderGeometry(0.08, 0.08, 0.42, 14), M.brick, 0, 0.28, 0.13, 0, 0, Math.PI / 2);
    for (const y of [0.22, -0.28]) put(g, new THREE.CylinderGeometry(0.014, 0.014, 0.56, 8), M.steel, 0, y, 0.03, 0, 0, Math.PI / 2);
    for (const s of [-1, 1]) {
      put(g, new THREE.TorusGeometry(0.083, 0.012, 6, 14), M.darkLeather, s * 0.12, 0.28, 0.13, 0, Math.PI / 2, 0);
      put(g, new THREE.BoxGeometry(0.035, 0.34, 0.012), M.darkLeather, s * 0.1, 0.0, d + 0.048);
      put(g, new THREE.BoxGeometry(0.052, 0.045, 0.018), M.steel, s * 0.1, -0.02, d + 0.054);
      put(g, new THREE.CylinderGeometry(0.058, 0.048, 0.72, 12), M.darkLeather, s * 0.245, 0.02, 0.11);
      for (const y of [0.37, 0.08, -0.24]) put(g, new THREE.CylinderGeometry(0.064, 0.064, 0.032, 12), M.steel, s * 0.245, y, 0.11);
      put(g, new THREE.BoxGeometry(0.05, 0.012, 0.26), M.darkLeather, s * 0.13, 0.22, -0.06);
    }
  },
};

const packModels = new Map();
export function makePackModel(id) {
  if (!packModels.has(id)) {
    const g = new THREE.Group();
    (PACK_BUILDERS[id] || PACK_BUILDERS.bag_small)(g, packMats());
    packModels.set(id, g);
  }
  return packModels.get(id).clone();
}
