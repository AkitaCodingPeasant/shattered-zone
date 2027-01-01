import * as THREE from 'three';
import { ITEMS, weaponBase } from '../data/items.js';
import { MODS } from '../data/mods.js';
import { RUNES } from '../data/runes.js';
import { makeWeaponMesh } from './models.js';
import { weaponLook } from './weaponModArt.js';
import { makeArmorModel } from './chibi.js';
import { PLATE_GLOW, makeRunePlate, makeAmmoModel, makePackModel } from './itemModels.js';
import { hasMiscModel, makeMiscModel } from './miscItemModels.js';

/**
 * 物品的 3D 模型：物品格圖示（ui/itemIcons.js）、詳情視窗與地上的物品（groundItems.js）共用。
 * VIEW：從哪個方向看（武器從左側看，槍口朝右；其他從正前方稍微偏上）
 */
const VIEW = {
  weapon: [-1, 0.32, 0.12],
  armor: [0.5, 0.45, 1],
  plate: [0, 0, 1],
  ammo: [0, 0, 1],
  pack: [0.55, 0.35, 1],
  misc: [0.3, 0.3, 1],
};

// 個別物品的擺法，變體武器沿用底版（模型原本的方向不適合放進格子時）
const POSE = {
  // 長弓平放在 x–z 平面（側面看只是一條線）：轉成弓身朝鏡頭、橫向展開
  longbow: (o) => {
    o.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), -Math.PI / 2);
    o.rotateOnWorldAxis(new THREE.Vector3(0, 0, 1), -Math.PI / 2);
  },
};

/**
 * 涵蓋物品模型所有材質種類（單雙面、貼圖、透明、平面著色、發光）的幾件物品，用來預先編譯著色器。
 * 新增的物品模型用了這裡沒有的材質組合時，要補一件進來，否則第一次出現會卡頓。
 */
export const MATERIAL_SAMPLES = ['arrow', 'helm_leather', 'longbow', 'rune_quake', 'eng_wave', 'kit_basic', 'box_potion', 'leather', 'ruby', 'sun_sword'];

/** 這件物品用哪個模型：{ key 快取鍵, kind 視角, make() } 或 null（沒有圖示）。ref 是物品（武器的配件會改外觀）、物品 id，或 { fixedEngrave }（武器內建刻印，沒有對應的物品） */
export function modelOf(ref) {
  if (ref.fixedEngrave) return { key: `fixed:${ref.fixedEngrave}`, kind: 'plate', make: () => makeRunePlate(ref.fixedEngrave, PLATE_GLOW.engrave) };
  const id = ref.id ?? ref;
  const d = ITEMS[id];
  if (d.weapon) return { key: weaponLook(ref).key, kind: 'weapon', make: () => makeWeaponMesh(ref) };
  if (d.armor) return { key: id, kind: 'armor', make: () => makeArmorModel(id) };
  if (d.cat === 'rune' || d.cat === 'engrave') {
    const glow = d.engrave ? PLATE_GLOW.engrave : RUNES[d.rune].bossSummon ? PLATE_GLOW.summon : PLATE_GLOW.rune;
    return { key: id, kind: 'plate', make: () => makeRunePlate(id, glow) };
  }
  if (d.pack) return { key: id, kind: 'pack', make: () => makePackModel(id) };
  if (d.ammo) return { key: `ammo:${id}`, kind: 'ammo', make: () => makeAmmoModel(id, d.ammo.group) };
  // 配件：同一種的各個稀有度共用圖示
  const model = d.mod ? `mod_${MODS[d.mod].base}` : id;
  if (hasMiscModel(model)) return { key: model, kind: 'misc', make: () => makeMiscModel(model) };
  return null;
}

/** 這件物品的模型：{ key, obj 擺好姿勢的模型, dir 鏡頭方向, dispose() }；沒有模型回傳 null。ref 同 modelOf */
export function openModel(ref) {
  const id = ref.id ?? ref;
  const m = modelOf(ref);
  if (!m) return null;
  const obj = new THREE.Group().add(m.make());
  (POSE[id] ?? POSE[weaponBase(id)])?.(obj.children[0]);
  // 武器、盔甲、背包的幾何與材質和戰局共用，不能釋放；其他是這裡自己建的（標了 shared 的材質留著重用）
  const dispose = () => {
    if (m.kind !== 'plate' && m.kind !== 'ammo' && m.kind !== 'misc') return;
    obj.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.material.userData.shared) return;
      o.material.map?.dispose();
      o.material.dispose();
    });
  };
  return { key: m.key, obj, dir: VIEW[m.kind], dispose };
}
