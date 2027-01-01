import { Box3, Vector3 } from 'three';
import { ITEMS, weaponSlots } from '../data/items.js';
import { MODS } from '../data/mods.js';
import { M, ball, box, group, hoop, lathe, rod, tube, wrap } from './weaponArt.js';

/**
 * 配件的外觀。武器裝了這裡有造型的配件，就拆掉原本同槽位的零件（weaponArt.js 的 stock()），換上配件的模型。
 * 同一種配件的各個稀有度外觀相同。沒列在 MOUNTS 的武器（Boss 武器）裝了配件也不改外觀。
 *
 * MOUNTS：各武器的安裝位置，武器座標（+z 朝前、+y 朝上）
 *  sight    iron 照門與準星環、scope 望遠瞄具的底座位置 [x, y, z]；s 大小；tilt 跟著弓身斜放；side 裝在左側，用支架接到弩身
 *  muzzle   y 槍管高度、z0～z1 喇叭口前後、r 槍管半徑、R 喇叭口半徑（只有喇叭槍要填；刺刀、悶音筒會自己找槍口）
 *  pommel   r 劍首半徑、z 位置、grip 握柄半徑
 *  magazine 弩匣的樣式：side 掛在弩身左側、top 放在弩身上方
 */
const long = (y, iron, scope, s = 1) => ({ sight: { iron: [0, y, iron], scope: [0, y, scope], s } });
// 拉栓槍：照門在槍栓後面，望遠瞄具要高過槍栓
const boltGun = { sight: { iron: [0, 0.108, 0.065], scope: [0, 0.155, 0.27], s: 1 } };
const bow = (z) => ({ sight: { iron: [-0.1, 0, z + 0.09], scope: [-0.135, 0.095, z - 0.03], s: 0.85, tilt: 0.28 } });
const pommel = (r, z, grip) => ({ pommel: { r, z, grip } });
export const MOUNTS = {
  musket: long(0.096, 0.32, 0.36), silentgun: long(0.096, 0.32, 0.36), birchgun: long(0.096, 0.32, 0.36), carbine: long(0.096, 0.28, 0.3), volleygun: long(0.105, 0.24, 0.26), wallgun: long(0.14, 0.34, 0.38, 1.2),
  rifle: boltGun, deerrifle: boltGun, lightrifle: boltGun, royalrifle: boltGun, tuberifle: boltGun,
  revolverrifle: long(0.174, 0.26, 0.32), doublebarrel: long(0.11, 0.4, 0.44), gildeddouble: long(0.122, 0.44, 0.5), overunder: long(0.175, 0.4, 0.44),
  longbow: bow(0.5), recurve: bow(0.47), warbow: bow(0.5), hornbow: bow(0.485), birchbow: bow(0.46), antlerbow: bow(0.5),
  crossbow: { sight: { iron: [0, 0.115, 0.2], scope: [0, 0.12, 0.13], s: 0.95 }, magazine: 'side' },
  heavyxbow: { sight: { iron: [0, 0.128, 0.22], scope: [0, 0.135, 0.13], s: 1 }, magazine: 'side' },
  windlassxbow: { sight: { iron: [0, 0.128, 0.2], scope: [0, 0.135, 0.13], s: 1 } },
  repeater: { sight: { iron: [-0.13, 0.17, 0.24], scope: [-0.13, 0.17, 0.26], s: 0.9, side: true }, magazine: 'top' },
  blunderbuss: { muzzle: { y: 0, z0: 0.5, z1: 0.885, r: 0.06, R: 0.178 } },
  boatgun: { muzzle: { y: 0, z0: 0.68, z1: 1.08, r: 0.069, R: 0.238 } },
  fowler: { muzzle: { y: 0.058, z0: 1.3, z1: 1.46, r: 0.031, R: 0.062 } },
  longsword: pommel(0.038, -0.13, 0.026), knightsword: pommel(0.042, -0.14, 0.026), greatsword: pommel(0.048, -0.31, 0.03),
  saber: pommel(0.032, -0.115, 0.026), rapier: pommel(0.032, -0.135, 0.023), warhammer: pommel(0.04, -0.165, 0.033),
};

for (const id of Object.keys(MOUNTS)) if (weaponSlots(id).includes('muzzle')) MOUNTS[id].muzzle ??= {};

/** 瞄具都以底座中心為原點 */
const SIGHTS = {
  // 照門：黑鋼底座、豎起的圓孔鑲黃銅
  peepsight: () => [
    box(0.056, 0.018, 0.1, M.blackSteel, 0, 0.006, 0), box(0.07, 0.034, 0.022, M.gunmetal, 0, 0.026, -0.02),
    hoop(0.036, 0.014, M.gunmetal, -0.02, 0.076), hoop(0.022, 0.007, M.brass, -0.02, 0.076), box(0.014, 0.05, 0.014, M.brass, 0, 0.035, 0.04),
  ],
  // 準星環：鋼製大圓環，中間一顆銅珠
  ringsight: () => [
    box(0.056, 0.018, 0.08, M.blackSteel, 0, 0.006, 0), box(0.018, 0.04, 0.018, M.gunmetal, 0, 0.03, 0),
    hoop(0.056, 0.01, M.steel, 0, 0.102), ball(0.014, M.brass, 0, 0.102, 0), box(0.108, 0.006, 0.006, M.steel, 0, 0.102, 0),
  ],
  // 黃銅望遠瞄具
  brassscope: () => [
    ...[-0.08, 0.08].map((z) => box(0.03, 0.05, 0.03, M.blackSteel, 0, 0.018, z)),
    rod(0.027, 0.3, M.brass, 0, 0.062), tube(0.027, 0.04, 0.12, 0.2, M.brass, 0.062), rod(0.043, 0.026, M.brass, 0.212, 0.062),
    rod(0.036, 0.05, M.leather, -0.165, 0.062), rod(0.03, 0.005, M.sapphire, 0.225, 0.062),
    ...[-0.08, 0.08].map((z) => rod(0.034, 0.022, M.blackSteel, z, 0.062)), rod(0.018, 0.03, M.blackSteel, 0, 0.09),
  ],
};
function sight(base, { iron, scope, s, tilt = 0, side }) {
  const at = base === 'brassscope' ? scope : iron;
  const g = group(SIGHTS[base]());
  g.scale.setScalar(s);
  g.position.set(...at);
  g.rotation.z = tilt;
  return side ? group(g, box(0.022, 0.13, 0.07, M.blackSteel, at[0] + 0.022, at[1] - 0.055, at[2]), box(0.07, 0.022, 0.07, M.blackSteel, at[0] + 0.04, at[1] - 0.11, at[2])) : g;
}

/** 武器最前端（槍口）：{ y 槍管下緣, top 上緣, w 半寬, z } */
function muzzleTip(weapon) {
  weapon.updateMatrixWorld(true);
  const z = new Box3().setFromObject(weapon).max.z, v = new Vector3();
  let y = Infinity, top = -Infinity, w = 0;
  weapon.traverse((o) => {
    const at = o.isMesh && o.geometry.attributes.position;
    for (let i = 0; at && i < at.count; i++) {
      if (v.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld).z <= z - 0.04) continue;
      y = Math.min(y, v.y);
      top = Math.max(top, v.y);
      w = Math.max(w, Math.abs(v.x));
    }
  });
  return { y, top, w, z };
}

const LOOKS = {
  // 刺刀：套筒扣在槍口下面，三角長刃往前伸
  bayonet: (_, mount, weapon) => {
    const { y, z } = muzzleTip(weapon), at = y - 0.022;
    return group(
      box(0.03, 0.04, 0.05, M.gunmetal, 0, at + 0.012, z - 0.05), rod(0.02, 0.15, M.blackSteel, z - 0.06, at),
      tube(0.019, 0.016, z + 0.01, z + 0.3, M.steel, at), tube(0.016, 0.001, z + 0.3, z + 0.42, M.steel, at), rod(0.026, 0.018, M.brass, z + 0.015, at),
    );
  },
  // 悶音筒：包皮的粗鋼筒，兩端黃銅箍，套住整個槍口（雙管的做成扁圓）
  silencer: (_, mount, weapon) => {
    const { y, top, w, z } = muzzleTip(weapon), h = (top - y) / 2, pad = 0.02;
    const can = group(rod(1, 0.34, M.leather, 0.07), ...[-0.1, 0.24].map((at) => rod(1.1, 0.03, M.brass, at)),
      ...[-0.015, 0.07, 0.155].map((at) => rod(1.05, 0.014, M.blackSteel, at)), rod(0.5, 0.006, M.recess, 0.256));
    can.scale.set(w + pad, h + pad, 1);
    can.position.set(0, y + h, z);
    return can;
  },
  peepsight: sight, ringsight: sight, brassscope: sight,
  // 擴口：更大的黃銅喇叭口
  flaremuzzle: (_, { y, z0, z1, r, R }) => {
    const L = z1 - z0, W = R * 1.3;
    return group(
      lathe([[r, z0], [r * 1.12, z0 + L * 0.3], [R * 0.72, z0 + L * 0.7], [W, z1 - L * 0.06]], M.brass, y),
      lathe([[W * 0.95, z1 - L * 0.1], [W * 1.06, z1 - L * 0.06], [W * 1.06, z1], [W * 0.78, z1], [R * 0.6, z1 - L * 0.28], [r, z0 + L * 0.45]], M.brass, y),
      rod(r * 1.05, 0.012, M.recess, z0 + L * 0.5, y), rod(r * 1.25, 0.03, M.gunmetal, z0 + 0.015, y),
    );
  },
  // 收束口：喇叭口換成往前收窄的鋼套筒，黃銅箍
  chokemuzzle: (_, { y, z0, z1, r }) => {
    const L = z1 - z0;
    return group(
      tube(r * 1.15, r * 1.6, z0, z0 + L * 0.35, M.gunmetal, y), tube(r * 1.6, r * 0.95, z0 + L * 0.35, z1, M.gunmetal, y),
      rod(r * 1.7, L * 0.08, M.brass, z0 + L * 0.35, y), rod(r * 1.4, L * 0.07, M.brass, z0 + L * 0.2, y),
      rod(r * 1.12, L * 0.09, M.blackSteel, z1 - L * 0.045, y), rod(r * 0.7, 0.005, M.recess, z1 + 0.001, y),
    );
  },
  // 重劍首：大鋼球，黃銅箍
  heavypommel: (_, { r, z }) => group(
    ball(r * 1.7, M.gunmetal, 0, 0, z - r * 0.6), hoop(r * 1.62, r * 0.2, M.brass, z - r * 0.6), rod(r * 0.85, r * 0.5, M.brass, z + r * 1.05), rod(r * 0.6, r * 0.5, M.brass, z - r * 2.3),
  ),
  // 輕柄：小鋼球柄帽，淺色握柄纏繩
  lightgrip: (_, { r, z, grip }) => group(
    ball(r * 0.72, M.steel, 0, 0, z + r * 0.3), rod(grip + 0.004, 0.11, M.oak, z + r + 0.055), wrap(grip + 0.008, z + r, z + r + 0.11, M.rope, 5),
  ),
  // 擴充弩匣：加大的木匣
  bigmag: (_, where) => (where === 'top'
    ? group(box(0.106, 0.165, 0.4, M.cherry, 0, 0.213, 0.375), ...[0.2, 0.375, 0.55].map((z) => box(0.112, 0.171, 0.028, M.steel, 0, 0.213, z)), box(0.06, 0.012, 0.3, M.brass, 0, 0.3, 0.33))
    : group(box(0.15, 0.13, 0.26, M.cherry, -0.145, 0.012, 0.3), ...[0.19, 0.41].map((z) => box(0.158, 0.138, 0.028, M.steel, -0.145, 0.012, z)), box(0.012, 0.05, 0.12, M.brass, -0.224, 0.012, 0.3))),
  // 快拆弩匣：短小的淺木匣，後面有皮拉環
  quickmag: (_, where) => {
    const [x, y, z] = where === 'top' ? [0, 0.18, 0.44] : [-0.12, 0.015, 0.33];
    return group(box(0.1, 0.1, 0.2, M.oak, x, y, z), box(0.106, 0.03, 0.206, M.brass, x, y + 0.02, z),
      box(0.02, 0.02, 0.09, M.leather, x - 0.025, y + 0.02, z - 0.14), box(0.02, 0.02, 0.09, M.leather, x + 0.025, y + 0.02, z - 0.14), box(0.07, 0.02, 0.02, M.leather, x, y + 0.02, z - 0.185));
  },
};
/** 直接加上去、不拆原廠零件的配件 */
const ADDED = new Set(['bayonet', 'silencer']);
/** 會改變外觀的配件（原本的 key，不分稀有度） */
export const VISIBLE_MODS = Object.keys(LOOKS);

/**
 * 武器的外觀：{ id, mods { 槽位: 配件 }, key 快取鍵 }。
 * ref 是武器物品（含 mods）或武器 id（沒有配件）；key 相同就是同一個模型。
 */
export function weaponLook(ref) {
  if (typeof ref === 'string') return { id: ref, mods: {}, key: ref };
  const mods = {};
  let key = ref.id;
  for (const slot of Object.keys(MOUNTS[ref.id] ?? {}).sort()) {
    const base = MODS[ITEMS[ref.mods?.[slot]?.id]?.mod]?.base;
    if (!LOOKS[base]) continue;
    mods[slot] = base;
    key += `+${base}`;
  }
  return { id: ref.id, mods, key };
}

/** 把配件裝到還沒合併的武器模型 weapon 上 */
export function applyModLooks(weapon, { id, mods }) {
  for (const [slot, base] of Object.entries(mods)) {
    const old = [];
    if (!ADDED.has(base)) weapon.traverse((o) => { if (o.name === `mod:${slot}`) old.push(o); });
    // 原廠零件在活動零件裡（弩匣）就裝在同一個零件上；折開式的瞄具跟著槍管走
    const holder = old[0]?.parent ?? (slot === 'sight' || slot === 'muzzle' ? weapon.getObjectByName('joint:barrel')?.children[0] : null) ?? weapon;
    for (const o of old) o.removeFromParent();
    holder.add(LOOKS[base](base, MOUNTS[id][slot], weapon));
  }
  return weapon;
}
