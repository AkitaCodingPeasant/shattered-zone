import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CAMERA } from '../config.js';
import { BOSS_NAMES, ITEMS, makeItem, modFits, modSlotOf, DEV_WEAPON_IDS, WEAPON_IDS } from '../data/items.js';
import { ARMOR, isLightArmor } from '../data/armor.js';
import { FACTION_ARMOR, NEUTRAL_ARMOR } from '../data/factionArmor.js';
import { FACTION_WEAPONS } from '../data/factionWeapons.js';
import { FACTION_PACKS } from '../data/factionPacks.js';
import { BLADE_PARRY } from '../data/bladeParry.js';
import { FACTIONS, addFactionGear } from '../game/factions.js';
import { Weapon } from '../game/weapon.js';
import { VISIBLE_MODS } from '../game/weaponModArt.js';
import { makeCharacter, setArmorModel, setWeaponModel, poseFeet, poseWeapon, makeMeleeShape } from '../game/models.js';
import { makeChibi, setChibiArmor, setChibiPack, setChibiHair, setChibiWeapon, poseChibi, poseChibiFeet, bladeParryPose, updateChibiProps, dimChibi } from '../game/chibi.js';
import { FALLS, closeEyes, makeFall, pickFall, poseFall } from '../game/fallMotion.js';
import { mergeChibi, unmergeChibi } from '../game/chibiMerge.js';
import { HAIR_COLORS, HAIR_STYLES, PLAYER_HAIR } from '../game/chibiHair.js';
import { meleeMotion } from '../game/meleeMotion.js';
import { BOSSES, makeBossModel, makeRaven, poseIronFists, setIronHelmetVisible } from '../game/bossModels.js';
import { ELEMENT_TRIO } from '../data/bossSpawns.js';
import { poseRavenCape, RAVEN_HAIR } from '../game/ravenModel.js';
import { poseWardenRun } from '../game/wardenModel.js';
import { BARON_CLIPS, baronPreviewAt, poseBaron } from '../game/baronMotion.js';
import { COLLECTOR_CLIPS, collectorPreviewAt, collectorStance, poseCollector } from '../game/collectorMotion.js';
import { applyPose, previewClips } from '../game/bossClips.js';
import { AIR_CLIPS, airStance, poseAir } from '../game/airMotion.js';
import { DUELIST_CLIPS, duelistStance } from '../game/duelistMotion.js';
import { APOTHECARY_CLIPS, apothecaryStance, holdsFlask } from '../game/apothecaryMotion.js';
import { FOUNDER_CLIPS, founderStance, poseFounder } from '../game/founderMotion.js';
import { FERRY_GUARDS } from '../data/ferryKnight.js';
import { GATE_GUNNER } from '../data/gatekeeper.js';
import { FERRY_GUARD_CLIPS, ferryGuardStance } from '../game/ferryGuardMotion.js';
import { FERRY_KNIGHT_CLIPS, ferryKnightStance } from '../game/ferryKnightMotion.js';
import { GATEKEEPER_CLIPS, gatekeeperStance } from '../game/gatekeeperMotion.js';
import { holdsSpear, LISTENER_CLIPS, listenerStance } from '../game/listenerMotion.js';
import { makeTrioModel, poseTrioRun, styleTrioHair } from '../game/elementTrio.js';
import { TRADER_MODELS, makeTraderModel, poseTrader, styleTraderHair } from '../game/traderModels.js';
import { IRON_FIST_ATTACKS, IRON_FIST_STUN_DURATION, ironFistMotionAt, ironFistStunMotionAt } from '../game/ironFistMotion.js';
import { RONIN_ATTACKS, RONIN_FOLLOW_DURATION, roninFollowUpAt, roninMotionAt, poseRonin } from '../game/roninMotion.js';

/**
 * 角色預覽（/characters.html，只在開發時用）：
 * 排出盔甲組合、陣營、武器，播放動作，用遊戲鏡頭確認實際大小。
 */
const $ = (id) => document.getElementById(id);

// ---------- 選項 ----------
const SETS = [
  { name: '無盔甲', ids: [null, null] },
  { name: '皮甲＋皮帽', ids: ['armor_leather', 'helm_leather'] },
  { name: '鉚釘皮甲＋鐵盔', ids: ['armor_studded', 'helm_iron'] },
  { name: '鎖子甲＋鐵盔', ids: ['armor_chain', 'helm_iron'] },
  { name: '板甲＋巨盔', ids: ['armor_plate', 'helm_great'] },
  { name: '法袍＋頭環', ids: ['armor_robe', 'helm_circlet'] },
  { name: '鋼片背心＋護面盔', ids: ['armor_vest', 'helm_visor'] },
  { name: '鱗甲＋鐵盔', ids: ['armor_scale', 'helm_iron'] },
  { name: '胸甲騎兵甲＋護面盔', ids: ['armor_cuirass', 'helm_visor'] },
  { name: '銀環鎖甲＋銀紋盔', ids: ['armor_silvermail', 'helm_silver'] },
  { name: '城壁重甲＋城壁重盔', ids: ['armor_rampart', 'helm_rampart'] },
  { name: '斷刃重甲＋巨盔', ids: ['armor_bladebreak', 'helm_great'] },
];
// 盔甲組合旁邊的 Boss 裝備（weaponId 沒填 = 用目前選的武器）
const BOSS_GEAR_SETS = [
  { name: '賈許的披風＋賈許的連弩', ids: ['josh_cloak', null], weaponId: 'josh_repeater' },
  { name: '賈許的披風＋皮帽', ids: ['josh_cloak', 'helm_leather'], weaponId: 'josh_repeater' },
  { name: '克西桑特的板甲', ids: ['ironfist_plate', null] },
  { name: '克西桑特的板甲＋鐵盔', ids: ['ironfist_plate', 'helm_iron'] },
  { name: '焚風的披風＋焚風的面具＋焚風的弩', ids: ['leon_cloak', 'leon_mask'], weaponId: 'leon_crossbow' },
  { name: '鉚釘皮甲＋焚風小隊面具', ids: ['armor_studded', 'flame_mask'] },
  { name: '胸甲騎兵甲＋鋼製半面罩', ids: ['armor_cuirass', 'helm_halfmask'] },
  { name: '杭特的大衣＋杭特的獵槍', ids: ['hunter_coat', null], weaponId: 'hunter_musket' },
  { name: '巴爾薩的圍裙＋巴爾薩的手砲', ids: ['founder_apron', null], weaponId: 'founder_cannon' },
  { name: '破門戰鎚', ids: ['armor_plate', null], weaponId: 'gate_hammer' },
  { name: '鎖子甲＋蒼鷺盔＋蒼鷺長矛', ids: ['armor_chain', 'heron_helm'], weaponId: 'heron_spear' },
  { name: '板甲＋獨眼重盔', ids: ['armor_plate', 'warden_helm'] },
  { name: '風行者的披肩＋風行長弓', ids: ['stag_mantle', null], weaponId: 'still_bow' },
  { name: '守軍半身甲＋守軍寬簷盔＋守軍火槍', ids: ['gate_coat', 'gate_helm'], weaponId: 'gate_musket' },
];
const FACTION_LIST = [
  { id: 'player', name: '玩家', color: 0x4f91ad },
  ...Object.entries(FACTIONS).map(([id, f]) => ({ id, name: f.name, color: f.color, accent: f.accent })),
];
/** 「盔甲組合」頁的分塊：每個陣營自己的胸甲與頭盔，加上「無」。傭兵代表中立裝備 */
const ARMOR_GROUPS = [...Object.entries(FACTION_ARMOR).map(([id, sets]) => [id, FACTIONS[id].name, Object.values(sets)]), ['mercenary', '中立裝備（玩家與傭兵）', NEUTRAL_ARMOR]]
  .map(([id, name, sets]) => ({ id, name, bodies: [null, ...sets.map((s) => s[0]).filter(Boolean)], heads: [null, ...sets.map((s) => s[1]).filter(Boolean)] }));
const ARMOR_ROW_WIDTH = 24; // 一列最寬幾公尺，超過就換行
const MODES = { falls: '倒下動作', armor: '盔甲組合', faction: '陣營', weapons: '武器', packs: '背包', compare: '新舊對照', merge: '合併樣本', single: '單一角色', boss: 'Boss', hair: '髮型比較' };
const ACTIONS = { idle: '待機', walk: '走路', calm: '巡邏', run: '跑步', aim: '瞄準', attack: '攻擊', parry: '刀返', reload: '裝填', heal: '治療', drink: '喝藥水', searchCrate: '搜尋寶箱', searchBody: '搜尋屍體', cast: '施放符文', roll: '翻滾', fall: '倒下', give: '遞出證件' };
// 商人不拿武器，只有這些動作
const TRADER_ACTIONS = new Set(['idle', 'walk', 'calm', 'run', 'give']);
// 倒下方式選單：直接指定動作，或模擬受擊情況（game/fallMotion.js 的 pickFall 參數）
const FALL_CASES = {
  front: { name: '正面中彈', cause: 'shot', push: Math.PI },
  behind: { name: '背後中彈', cause: 'shot', push: 0 },
  flank: { name: '側面中彈', cause: 'shot', push: Math.PI / 2 },
  melee: { name: '近戰', cause: 'melee', push: Math.PI },
  dot: { name: '持續傷害', cause: 'dot' },
  blast: { name: '爆炸與重擊', cause: 'blast' },
};
const FALL_CYCLE = 4, FALL_START = 0.4; // 每輪秒數、站多久後倒下

// 艾德蒙的手下，只在自己的分類出現
const FERRY_KINDS = { ferry_shield: 'shield', ferry_spear: 'spear', ferry_bow: 'bow' };
const bossInfo = (id) => BOSSES[id] ?? ELEMENT_TRIO[id] ?? { name: FERRY_GUARDS[FERRY_KINDS[id]].name, color: '#a9cfc9' };

const ui = { mode: 'armor', armorFaction: '', weaponFaction: '', bossLineup: 'comparison', action: 'idle', faction: 'player', weapon: 'musket', mod: '', set: 0, yaw: 0, spin: false, speed: 1, fixedTime: null };
/** 「隨機」髮型：同一個角色換武器、換動作時不變，重新載入頁面才重抽。Boss 與商人維持自己的髮型 */
const RANDOM_HAIR = 'random', hairSalt = Math.floor(Math.random() * 1e6);
function randomHair(faction, seed) {
  const styles = Object.keys(HAIR_STYLES);
  let h = hairSalt + seed * 7919;
  for (const ch of faction) h = (h * 31 + ch.charCodeAt(0)) % 1000003;
  const v = Math.sin(h) * 43758.5453;
  return styles[Math.floor((v - Math.floor(v)) * styles.length)];
}
const hairPreview = { style: RANDOM_HAIR, color: '', ironHelmet: true };
let meleeWeaponIds = [];
let actionTime = 0;

// ---------- 場景（燈光與遊戲相同） ----------
const FLOOR = 240; // 地板邊長，Boss 合覽拉遠時也要蓋滿畫面
const view = $('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
view.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202937);
scene.add(new THREE.HemisphereLight(0xb8d2ff, 0x5f5450, 1.9));
const sun = new THREE.DirectionalLight(0xffe0bd, 1.8);
sun.position.set(18, 27, -12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 80 });
sun.shadow.bias = -0.0006;
scene.add(sun, sun.target);

// 地面：石磚
{
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#8a8780';
  c.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const v = 125 + Math.floor(Math.random() * 18);
      c.fillStyle = `rgb(${v},${v - 3},${v - 8})`;
      c.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20 * FLOOR / 80, 20 * FLOOR / 80);
  tex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(FLOOR, FLOOR), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
}

const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.3, 200);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

// ---------- 文字標籤（平放在地上） ----------
function label(text, x, z, size = 0.32, color = '#e8e2d0') {
  const cv = document.createElement('canvas');
  const c = cv.getContext('2d');
  c.font = 'bold 40px system-ui, sans-serif';
  cv.width = Math.ceil(c.measureText(text).width) + 16;
  cv.height = 56;
  c.font = 'bold 40px system-ui, sans-serif';
  c.textBaseline = 'middle';
  c.lineWidth = 6;
  c.strokeStyle = 'rgba(0,0,0,.75)';
  c.strokeText(text, 8, 30);
  c.fillStyle = color;
  c.fillText(text, 8, 30);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const h = size, w = (cv.width / cv.height) * h;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.02, z);
  return m;
}

// ---------- 角色 ----------
let actors = [];   // { mesh, old, weapon(Weapon 狀態), weaponId, base: Vector3 }
let layoutGroup = new THREE.Group();
scene.add(layoutGroup);
let center = new THREE.Vector3();

const armorItems = (ids) => ids.map((id) => id && makeItem(id));
/** 算不算輕裝（被射倒會不會擊飛） */
const isLight = ([body]) => isLightArmor(armorItems([body])[0]);
const factionOf = (id) => FACTION_LIST.find((f) => f.id === id);

const isRaven = (boss) => boss === 'raven' || boss === 'whiteRaven';

function makeActor({ faction, armor, boss, spare, hair, trader, weaponId, hairStyle, pack = null, old = false, seed = 0 }) {
  const f = factionOf(faction);
  const randomStyle = boss || trader || old || hairStyle ? null : randomHair(faction, seed);
  let mesh;
  if (ELEMENT_TRIO[boss]) {
    mesh = makeTrioModel(boss);
  } else if (trader) {
    mesh = makeTraderModel(trader);
  } else if (isRaven(boss)) {
    mesh = makeRaven(weaponId, spare, hair, boss === 'whiteRaven');
  } else if (boss) {
    mesh = makeBossModel(boss, BOSSES[boss]?.weaponLook ?? weaponId);
    weaponId = BOSSES[boss]?.weaponId ?? weaponId;
  } else if (old) {
    mesh = makeCharacter(f.color, faction === 'player' ? 'player' : 'swordsman');
    if (faction !== 'player') addFactionGear(mesh, faction);
    setArmorModel(mesh, armorItems(armor));
    setWeaponModel(mesh, weaponId);
  } else {
    mesh = makeChibi({
      tunic: f.color, accent: f.accent, faction, skin: faction === 'player' ? 0 : seed % 4,
      hair: faction === 'player' ? PLAYER_HAIR.color : (seed * 7) % HAIR_COLORS.length, hairStyle,
    });
    mesh.userData.presetHair = mesh.userData.hairStyle;
    // 合併樣本建好後就不能再換髮型，要先套上
    if (randomStyle && hairPreview.style === RANDOM_HAIR) setChibiHair(mesh, randomStyle, mesh.userData.hairColor);
    setChibiArmor(mesh, armorItems(armor));
    setChibiWeapon(mesh, withMod(weaponId));
    setChibiPack(mesh, pack);
  }
  mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // 僅有模型的武器借用既有裝填資料。
  const itemId = PREVIEW_MODELS[weaponId]?.base ?? weaponId;
  const w = itemId ? new Weapon(makeItem(itemId)) : null;
  const moves = old ? [] : w?.def.combo ?? [];
  const attackShapes = moves.map((attack) => {
    const shape = makeMeleeShape(attack, 0xffca60, 0);
    shape.visible = false;
    shape.raycast = () => {};
    mesh.add(shape);
    return shape;
  });
  const defaultHair = [mesh.userData.presetHair ?? mesh.userData.hairStyle, mesh.userData.hairColor];
  return { mesh, old, boss, trader, light: !boss && isLight(armor), defaultHair, randomStyle, weapon: w, weaponId, attackShapes, t0: (seed * 0.37) % 1.5, state: { melee: { wait: 0 } } };
}

function updateHairPreview() {
  for (const { mesh, old, boss, trader, defaultHair: [style, color], randomStyle } of actors) {
    if (old || mesh.userData.merge) continue; // 換髮型會拆回零件
    const previewStyle = ui.mode === 'hair' ? style : hairPreview.style === RANDOM_HAIR ? randomStyle ?? style : hairPreview.style || style;
    setChibiHair(mesh, previewStyle, hairPreview.color === '' ? color : +hairPreview.color);
    if (ELEMENT_TRIO[boss]) styleTrioHair(mesh, boss, hairPreview.color === '');
    if (trader) styleTraderHair(mesh, hairPreview.color === '');
    if (boss === 'ironFist') setIronHelmetVisible(mesh, hairPreview.ironHelmet);
  }
}

function clearLayout() {
  for (const a of actors) {
    unmergeChibi(a.mesh);
    for (const shape of a.attackShapes) {
      shape.geometry.dispose();
      shape.material.dispose();
    }
  }
  for (const child of layoutGroup.children) {
    if (!child.isMesh) continue; // 地上的文字標籤
    child.geometry.dispose();
    child.material.map.dispose();
    child.material.dispose();
  }
  scene.remove(layoutGroup);
  layoutGroup = new THREE.Group();
  scene.add(layoutGroup);
  actors = [];
}

function place(a, x, z) {
  a.mesh.position.set(x, 0, z);
  a.base = new THREE.Vector3(x, 0, z);
  layoutGroup.add(a.mesh);
  actors.push(a);
}

const DX = 1.8, DZ = 2.2;
const TRADER_SPACING = 1.95;
const BOSS_SPACING = 2.55; // 轉到側面時，長槍和武士刀也要避開相鄰角色。
const PACK_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].pack);
const PREVIEW_MODELS = {
  rune_gun: { name: '符文銃', base: 'musket' },
  triple_gun: { name: '三管火槍', base: 'musket' },
};
const PREVIEW_WEAPONS = [...WEAPON_IDS, ...DEV_WEAPON_IDS, ...Object.keys(PREVIEW_MODELS)];
/** 只有模型的武器借用底版的數值 */
const weaponDef = (id) => ITEMS[PREVIEW_MODELS[id]?.base ?? id].weapon;
/** 「武器」頁的分塊：每個陣營會拿的武器，沒有陣營拿的放最後一塊 */
const WEAPON_GROUPS = (() => {
  const pools = Object.entries(FACTION_WEAPONS).map(([id, types]) => [id, FACTIONS[id].name, new Set(Object.values(types).flat().map(([w]) => w))]);
  pools.push(['', '其他（Boss、神工與特殊武器）', new Set(PREVIEW_WEAPONS.filter((w) => !pools.some((p) => p[2].has(w))))]);
  return pools.map(([id, name, set]) => ({
    id: id || 'other', name, look: id || 'player',
    own: new Set(id ? [...set].filter((w) => pools.every((p) => p[0] === id || !p[2].has(w))) : []),
    ids: PREVIEW_WEAPONS.filter((w) => set.has(w)),
  }));
})();
/** 不分陣營：每把武器只排一次 */
const ALL_WEAPONS = { id: 'all', name: '不分陣營', look: 'player', own: new Set(), ids: PREVIEW_WEAPONS };
/** 選了配件而且這把裝得上時，回傳裝好配件的武器 */
const withMod = (id) => (ui.mod && ITEMS[id] && modFits(ui.mod, id) ? { id, mods: { [modSlotOf(ui.mod)]: { id: ui.mod } } } : id);
const weaponName = (id) => id ? (PREVIEW_MODELS[id] ?? ITEMS[id]).name : '空手';
/** 「背包」頁的分塊：每個陣營會背的背包 */
const PACK_GROUPS = Object.entries(FACTION_PACKS).map(([id, pool]) => {
  const ids = pool.map(([p]) => p), shared = Object.entries(FACTION_PACKS).filter(([f]) => f !== id).flatMap(([, list]) => list.map(([p]) => p));
  return { id, name: FACTIONS[id].name, look: id, own: new Set(ids.filter((p) => !shared.includes(p))), ids: PACK_IDS.filter((p) => ids.includes(p)) };
});
const ALL_PACKS = { ...ALL_WEAPONS, ids: PACK_IDS };
/** 一個陣營一塊，兩塊並排。共用的每個陣營都排，只有這個陣營有的標成金色。回傳 [欄數, 列數] */
function layoutBlocks(groups, { perRow, dx, dz, nameOf, actor }) {
  const shown = groups.filter((g) => !ui.weaponFaction || g.id === ui.weaponFaction), block = perRow * dx + 1.6;
  let z = 0, right = 0, low = 0;
  for (let n = 0; n < shown.length; n += 2) {
    shown.slice(n, n + 2).forEach((g, side) => {
      const x = side * block;
      layoutGroup.add(label(g.name, x - 0.4, z - 2.4, 0.5, '#ffd27a'));
      g.ids.forEach((id, i) => {
        const wx = x + (i % perRow) * dx, wz = z + Math.floor(i / perRow) * dz;
        place(actor(g, id, i), wx, wz);
        layoutGroup.add(label(nameOf(id), wx - 0.4, wz + 1.1, 0.28, g.own.has(id) ? '#ffd27a' : undefined));
        right = Math.max(right, wx);
        low = Math.max(low, wz);
      });
    });
    z = low + dz * 1.8;
  }
  return [1 + right / DX, 1 + low / DZ];
}
/** 陣營選單：武器頁多一項「其他」 */
function syncFactionMenu() {
  const groups = ui.mode === 'packs' ? PACK_GROUPS : WEAPON_GROUPS;
  if (ui.weaponFaction !== 'all' && !groups.some((g) => g.id === ui.weaponFaction)) ui.weaponFaction = '';
  $('weapon-faction').replaceChildren(new Option('全部陣營', ''), new Option(ALL_WEAPONS.name, ALL_WEAPONS.id), ...groups.map((g) => new Option(g.name, g.id)));
  $('weapon-faction').value = ui.weaponFaction;
}
function buildLayout() {
  syncFactionMenu();
  clearLayout();
  const fac = ui.faction, wid = ui.weapon || null;
  const nameOf = (id) => (id ? ARMOR[id].name : '無');
  let cols = 0, rows = 0;
  if (ui.mode === 'armor') {
    // 一個陣營一塊：欄是頭盔、列是胸甲，只排自己陣營的裝備。每列塊數滿了就換行
    const GAP = 1.4 * DX, shown = ARMOR_GROUPS.filter((g) => !ui.armorFaction || g.id === ui.armorFaction);
    let x = 0, z = 0, low = 0, right = 0;
    for (const g of shown) {
      const { bodies, heads } = g;
      if (x > 0 && x + (heads.length - 1) * DX > ARMOR_ROW_WIDTH) { x = 0; z = low + 2.3 * DZ; }
      layoutGroup.add(label(g.name, x - 1.9, z - 2.6, 0.42, '#ffd27a'));
      heads.forEach((h, c) => layoutGroup.add(label(nameOf(h), x + c * DX, z - 1.85, 0.3)));
      bodies.forEach((b, r) => {
        layoutGroup.add(label(nameOf(b), x - 1.6, z + r * DZ + 0.75, 0.3));
        heads.forEach((h, c) => place(makeActor({ faction: g.id, armor: [b, h], weaponId: wid, seed: r * 5 + c }), x + c * DX, z + r * DZ));
      });
      right = Math.max(right, x + (heads.length - 1) * DX);
      low = Math.max(low, z + (bodies.length - 1) * DZ);
      x += (heads.length - 1) * DX + GAP + DX;
    }
    cols = 1 + right / DX; rows = 1 + low / DZ;
    if (!ui.armorFaction) {
      // 旁邊另站一排 Boss 遺物
      const bx = right + 1.9 * DX;
      layoutGroup.add(label('Boss 裝備', bx, -1.4, 0.32, '#ffd27a'));
      BOSS_GEAR_SETS.forEach((s, r) => {
        place(makeActor({ faction: 'player', armor: s.ids, weaponId: s.weaponId === undefined ? wid : s.weaponId, seed: 40 + r }), bx, r * DZ);
        layoutGroup.add(label(s.name, bx, r * DZ + 1.0, 0.22, '#ffd27a'));
      });
      cols = 1 + bx / DX;
    }
  } else if (ui.mode === 'faction') {
    // 一列一個陣營，一欄一個等級，只穿自己陣營的裝備；玩家與傭兵沒有專屬裝備，排中立的組合
    const FZ = DZ * 1.15;
    cols = 6; rows = 1 + (FACTION_LIST.length - 1) * FZ / DZ;
    ['無裝備', '1 級', '2 級', '3 級', '4 級', '5 級'].forEach((name, c) => layoutGroup.add(label(name, c * DX, -1.1, 0.26)));
    FACTION_LIST.forEach((f, r) => {
      const own = FACTION_ARMOR[f.id];
      const sets = own ? Object.entries(own) : NEUTRAL_ARMOR.map((ids, i) => [i + 1, ids]);
      layoutGroup.add(label(own ? f.name : `${f.name}（中立裝備）`, -2.3, r * FZ));
      for (const [c, ids] of [[0, [null, null]], ...sets]) {
        place(makeActor({ faction: f.id, armor: ids, weaponId: wid, seed: r * 6 + +c }), c * DX, r * FZ);
        if (+c) layoutGroup.add(label(ids.filter(Boolean).map(nameOf).join('＋'), c * DX, r * FZ + 1.0, 0.17));
      }
    });
  } else if (ui.mode === 'weapons') {
    const all = ui.weaponFaction === 'all';
    [cols, rows] = layoutBlocks(all ? [ALL_WEAPONS] : WEAPON_GROUPS, { perRow: all ? 12 : 6, dx: DX * 1.3, dz: DZ * 1.4, nameOf: weaponName,
      actor: (g, id, i) => makeActor({ faction: g.look, armor: SETS[ui.set].ids, weaponId: id, seed: i }) });
  } else if (ui.mode === 'packs') {
    // 轉過身，讓背後朝鏡頭
    const all = ui.weaponFaction === 'all';
    [cols, rows] = layoutBlocks(all ? [ALL_PACKS] : PACK_GROUPS, { perRow: all ? 8 : 5, dx: DX, dz: DZ * 1.2, nameOf: (id) => ITEMS[id].name,
      actor: (g, id, i) => Object.assign(makeActor({ faction: g.look, armor: SETS[ui.set].ids, weaponId: null, pack: id, seed: i }), { yawOffset: Math.PI * 0.85 }) });
  } else if (ui.mode === 'boss') {
    rows = 1;
    const addBoss = (id, x, z = 0, labelOffset = 1.27) => {
      const boss = bossInfo(id);
      place(makeActor({ boss: id }), x, z);
      layoutGroup.add(label(boss.name, x, z + labelOffset, 0.27, boss.color));
    };
    if (ui.bossLineup === 'leon') {
      cols = 5;
      addBoss('leon', 2 * DX, -0.85, 1.65);
      const squad = [
        ['saber', '焚風刀手', 0, -0.17], ['poleaxe', '焚風斧手', 1, 0.24],
        ['poleaxe', '焚風斧手', 3, 0.24], ['saber', '焚風刀手', 4, -0.17],
        ['handxbow', '焚風弩手', 2, -4.3],
      ];
      for (const [weaponId, name, column, z] of squad) {
        const x = column * DX;
        place(makeActor({ boss: 'flameteam', weaponId }), x, z);
        layoutGroup.add(label(name, x, z + (weaponId === 'poleaxe' ? 1.87 : 1.33), 0.24, '#ebbcad'));
      }
    } else if (ui.bossLineup === 'ferrySquad') {
      // 陣形：騎士居中，兩側盾兵掩護身後的弩兵，槍兵守外側
      cols = 1;
      addBoss('ferryKnight', 0, -0.2, 1.85);
      for (const s of [-1, 1]) {
        for (const [kind, x, z, labelZ, labelX = 0] of [['shield', 1.75, 0.3, 1.15], ['bow', 1.75, -0.75, -0.1, 0.8], ['spear', 3.4, 0, 1.85]]) {
          place(makeActor({ boss: `ferry_${kind}` }), s * x, z);
          layoutGroup.add(label(FERRY_GUARDS[kind].name, s * (x + labelX), z + labelZ, 0.24, '#a9cfc9'));
        }
      }
    } else if (ui.bossLineup === 'raven') {
      // 左邊渡鴉、右邊白渡鴉，四種配備各一，拿弩背劍、拿劍背弩；後排同樣的人背對鏡頭
      const side = 4 * DX + 0.8;
      cols = 1 + (side + 3 * DX) / DX;
      for (const [n, boss] of ['raven', 'whiteRaven'].entries()) for (const [r, yaw] of [0, Math.PI].entries()) {
        if (!r) layoutGroup.add(label(BOSS_NAMES[boss], n * side + 1.5 * DX, 2.05, 0.3, n ? '#f2f4fa' : '#aab4c8'));
        [['crossbow', 'longsword'], ['repeater', 'greatsword'], ['longsword', 'crossbow'], ['greatsword', 'repeater']].forEach(([weaponId, spare], c) => {
          const x = n * side + c * DX, a = makeActor({ boss, weaponId, spare, hair: RAVEN_HAIR[c % RAVEN_HAIR.length] });
          a.yawOffset = yaw;
          place(a, x, -r * 2.8);
          if (!r) layoutGroup.add(label(`${ITEMS[weaponId].name}＋${ITEMS[spare].name}`, x, 1.5, 0.2, '#aab4c8'));
        });
      }
    } else if (ui.bossLineup === 'gateSquad') {
      cols = 1;
      addBoss('gatekeeper', 0, -0.2, 2.05);
      for (const [x, z] of [[-5, -0.2], [-3.4, 0.2], [-1.8, 0.6], [1.8, 0.6], [3.4, 0.2], [5, -0.2]]) {
        place(makeActor({ boss: 'gate_gunner', weaponId: GATE_GUNNER.weapon }), x, z);
        layoutGroup.add(label(GATE_GUNNER.name, x, z + 1.3, 0.24, '#d8b98c'));
      }
    } else if (ui.bossLineup === 'traders') {
      const lineup = Object.entries(TRADER_MODELS);
      cols = 1 + (lineup.length - 1) * TRADER_SPACING / DX;
      lineup.forEach(([id, { name, color }], index) => {
        place(makeActor({ trader: id, armor: [null, null] }), index * TRADER_SPACING, 0);
        layoutGroup.add(label(name, index * TRADER_SPACING, 1.2, 0.25, color));
      });
    } else if (ui.bossLineup === 'stagArcher') {
      // 正面、側面、背面，再加一名穿戴遺物的玩家比較
      const views = [['正面', 0], ['側面', Math.PI * 0.45], ['背面', Math.PI]];
      cols = views.length + 1;
      views.forEach(([name, yaw], c) => {
        const a = makeActor({ boss: 'stagArcher' });
        a.yawOffset = yaw;
        place(a, c * DX, 0);
        layoutGroup.add(label(c ? name : bossInfo('stagArcher').name, c * DX, 1.35, 0.25, '#a9cdb0'));
      });
      place(makeActor({ faction: 'player', armor: ['stag_mantle', null], weaponId: 'still_bow' }), views.length * DX, 0);
      layoutGroup.add(label('玩家穿戴遺物', views.length * DX, 1.35, 0.25, '#a9cdb0'));
    } else if (ui.bossLineup === 'air') {
      const views = [['正面', 0], ['側面', Math.PI * 0.45], ['背面', Math.PI]];
      cols = views.length;
      views.forEach(([name, yaw], c) => {
        const a = makeActor({ boss: 'air' });
        a.yawOffset = yaw;
        place(a, c * DX, 0);
        layoutGroup.add(label(c ? name : bossInfo('air').name, c * DX, 1.5, 0.25, bossInfo('air').color));
      });
    } else if (ui.bossLineup === 'baron') {
      cols = 1;
      addBoss('baron', 0, 0, 2.05);
    } else {
      const lineup = [...Object.keys(BOSSES), ...Object.keys(ELEMENT_TRIO)];
      cols = 1 + (lineup.length - 1) * BOSS_SPACING / DX;
      lineup.forEach((id, index) => addBoss(id, index * BOSS_SPACING, 0, 2.05));
    }
  } else if (ui.mode === 'hair') {
    // 每種髮型一欄：正面、側面、背面、低頭（頭頂朝鏡頭）
    const styles = Object.entries(HAIR_STYLES), HX = 1.25, HZ = 2.05;
    const views = [['正面', 0], ['側面', Math.PI * 0.42], ['背面', Math.PI], ['俯視', 0, 0.75]];
    cols = 1 + (styles.length - 1) * HX / DX; rows = 1 + (views.length - 1) * HZ / DZ;
    styles.forEach(([hairStyle, name], c) => {
      views.forEach(([, yaw, bow], r) => {
        const a = makeActor({ faction: 'player', armor: [null, null], weaponId: null, hairStyle });
        a.yawOffset = yaw;
        a.bow = bow;
        place(a, c * HX, r * HZ);
      });
      layoutGroup.add(label(name, c * HX, (views.length - 1) * HZ + 0.95, 0.2, hairStyle === PLAYER_HAIR.style ? '#ffd27a' : undefined));
    });
    views.forEach(([name], r) => layoutGroup.add(label(name, -0.95, r * HZ, 0.22)));
  } else if (ui.mode === 'falls') {
    // 一欄一種動作，每列換陣營、盔甲與武器
    const FX = 2.9, FZ = 2.9, kinds = Object.entries(FALLS);
    const looks = [
      ['player', 1, wid], ['raider', 0, 'longsword'], ['mercenary', 3, 'crossbow'], ['witch', 0, 'spear'], ['wanderer', 2, 'flintpistol'],
    ];
    cols = 1 + (kinds.length - 1) * FX / DX; rows = 1 + (looks.length - 1) * FZ / DZ;
    kinds.forEach(([kind, name], c) => {
      looks.forEach(([faction, set, weaponId], r) => {
        const a = makeActor({ faction, armor: SETS[set].ids, weaponId, pack: r === 2 ? PACK_IDS.at(-1) : null, seed: r * kinds.length + c });
        a.fallKind = kind;
        place(a, c * FX, r * FZ);
      });
      layoutGroup.add(label(name, c * FX, -3.1, 0.36));
    });
  } else if (ui.mode === 'merge') {
    // 同一個角色上下各一：上排是零件，下排合併成骨架網格（game/chibiMerge.js，戰局的一般敵人與傭兵使用）
    cols = SETS.length; rows = 2;
    SETS.forEach((s, c) => {
      const look = { faction: fac, armor: s.ids, weaponId: wid, seed: c };
      const original = makeActor(look), merged = makeActor(look);
      place(original, c * DX, 0);
      place(merged, c * DX, DZ * 1.2);
      const { before, after } = mergeChibi(merged.mesh);
      layoutGroup.add(label(s.name, c * DX, -1.1, 0.26));
      layoutGroup.add(label(`${before} 個網格`, c * DX, 1.05, 0.22));
      layoutGroup.add(label(`${after} 個網格`, c * DX, DZ * 1.2 + 1.05, 0.22, '#9fe0a8'));
    });
    layoutGroup.add(label('原本', -1.9, 0));
    layoutGroup.add(label('合併', -1.9, DZ * 1.2));
  } else if (ui.mode === 'single') {
    cols = 1; rows = 1;
    place(makeActor({ faction: fac, armor: SETS[ui.set].ids, weaponId: wid, seed: 0 }), 0, 0);
  } else {
    cols = SETS.length; rows = 2;
    SETS.forEach((s, c) => {
      place(makeActor({ faction: fac, armor: s.ids, weaponId: wid, old: true, seed: c }), c * DX, 0);
      place(makeActor({ faction: fac, armor: s.ids, weaponId: wid, seed: c }), c * DX, DZ * 1.2);
      layoutGroup.add(label(s.name, c * DX - 0.7, -1.1, 0.26));
    });
    layoutGroup.add(label('舊版', -1.9, 0));
    layoutGroup.add(label('新版', -1.9, DZ * 1.2));
  }
  center.set(((cols - 1) * DX) / 2, 0, ((rows - 1) * DZ) / 2);
  $('regular-options').hidden = ui.mode === 'boss' || ui.mode === 'hair';
  $('armor-faction-row').hidden = ui.mode !== 'armor';
  $('weapon-faction-row').hidden = ui.mode !== 'weapons' && ui.mode !== 'packs';
  $('faction-row').hidden = ui.mode === 'armor' || ui.mode === 'weapons' || ui.mode === 'packs' || ui.mode === 'faction' || ui.mode === 'falls';
  $('armorset-row').hidden = ui.mode !== 'weapons' && ui.mode !== 'packs' && ui.mode !== 'single';
  $('boss-options').hidden = ui.mode !== 'boss';
  $('boss-hair-options').hidden = !showsIronFist();
  $('hair-style-options').hidden = ui.mode === 'hair';
  updateHairPreview();
  syncMeleeControls();
}

// ---------- 鏡頭 ----------
function camGame(target = center) {
  controls.target.copy(target);
  camera.position.set(target.x, target.y + CAMERA.height, target.z + CAMERA.back);
  camera.fov = CAMERA.fov;
  camera.updateProjectionMatrix();
}
function camNear(target = center, dist = 7) {
  controls.target.copy(target).add(new THREE.Vector3(0, 0.7, 0));
  const dir = new THREE.Vector3(0, CAMERA.height, CAMERA.back).normalize().multiplyScalar(dist);
  camera.position.copy(controls.target).add(dir);
}

/** Boss 陣容：沿 dir 方向看，把所有角色連同名字放在畫面正中央，距離剛好放得下 */
const BOSS_TOP = 2.3, FILL_X = 0.94, FILL_Y = 0.84; // 含高舉武器的高度、左右與上下最多佔畫面多少
function camBosses(dir, minDist) {
  const points = actors.flatMap(({ base: b }) => [-0.6, 0.6].flatMap((x) => [new THREE.Vector3(b.x + x, BOSS_TOP, b.z - 0.3), new THREE.Vector3(b.x + x, 0, b.z + 0.4)]));
  for (const { isMesh, position: o, geometry } of layoutGroup.children) {
    if (!isMesh) continue;
    const { width, height } = geometry.parameters;
    for (const x of [-0.5, 0.5]) points.push(new THREE.Vector3(o.x + x * width, 0, o.z + height / 2));
  }
  dir.normalize();
  controls.target.copy(center);
  let dist = minDist;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), box = new THREE.Box2(), mid = new THREE.Vector2(), size = new THREE.Vector2(), v = new THREE.Vector3();
  const place = () => {
    camera.position.copy(controls.target).addScaledVector(dir, dist);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
  };
  // 透視會讓近的東西變大，反覆修正幾次就會收斂
  for (let i = 0; i < 8; i++) {
    place();
    box.makeEmpty();
    for (const p of points) box.expandByPoint(mid.copy(v.copy(p).project(camera)));
    box.getCenter(mid);
    box.getSize(size);
    controls.target.add(v.set(mid.x * camera.aspect, mid.y, 0).multiplyScalar(dist * tan).applyQuaternion(camera.quaternion));
    dist = Math.max(minDist, dist * Math.max(size.x / FILL_X, size.y / FILL_Y) / 2);
  }
  place();
}

// 雙擊角色：拉近
const ray = new THREE.Raycaster();
renderer.domElement.addEventListener('dblclick', (e) => {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hits = ray.intersectObjects(actors.map((a) => a.mesh), true);
  if (!hits.length) return;
  let o = hits[0].object;
  while (o.parent && o.parent !== layoutGroup) o = o.parent;
  camNear(o.position, 3.2);
});

// ---------- 動作 ----------
const smooth = (x) => x * x * (3 - 2 * x);
function showsIronFist() {
  return ui.mode === 'boss' && ui.bossLineup === 'comparison';
}
const showsTraders = () => ui.mode === 'boss' && ui.bossLineup === 'traders';
const showsBaron = () => ui.mode === 'boss' && ['comparison', 'baron'].includes(ui.bossLineup);

// 換彈與翻滾鈕直接播放對應招式，攻擊鈕依選單播放單招或全部。
function baronMotionFor([selected, clip]) {
  const time = ui.fixedTime ?? actionTime;
  if (ui.action === 'attack') return !selected || selected === 'baron' ? baronPreviewAt(time, selected ? clip : null) : null;
  return ui.action === 'roll' || ui.action === 'reload' ? baronPreviewAt(time, ui.action) : null;
}
// 歐德的攻擊鈕同樣可播單招或全部，裝填鈕播裝填。
function collectorMotionFor([selected, clip], st, gait) {
  const time = ui.fixedTime ?? actionTime;
  if (ui.action === 'attack' && (!selected || selected === 'collector')) return collectorPreviewAt(time, selected ? clip : null);
  if (ui.action === 'reload') return collectorPreviewAt(time, 'reload');
  return collectorStance({ moving: st.moving, running: st.running, alert: ui.action === 'calm' ? 0 : 1 }, gait);
}

// 用影格動作的 Boss：攻擊鈕播單招或全部，其他按鈕看站姿與走跑。
const CLIP_BOSSES = {
  air: { clips: AIR_CLIPS, stance: airStance, pose: poseAir },
  duelist: { clips: DUELIST_CLIPS, stance: duelistStance },
  apothecary: { clips: APOTHECARY_CLIPS, stance: apothecaryStance },
  listener: { clips: LISTENER_CLIPS, stance: listenerStance },
  ferryKnight: { clips: FERRY_KNIGHT_CLIPS, stance: ferryKnightStance },
  gatekeeper: { clips: GATEKEEPER_CLIPS, stance: gatekeeperStance },
  ...Object.fromEntries(Object.entries(FERRY_KINDS).map(([id, kind]) => [id, { clips: FERRY_GUARD_CLIPS[kind], stance: ferryGuardStance(kind) }])),
  founder: { clips: FOUNDER_CLIPS, stance: founderStance, pose: poseFounder },
};
function poseClipBoss(a, [selected, clip], st, t) {
  const { clips, stance, pose = applyPose } = CLIP_BOSSES[a.boss], u = a.mesh.userData;
  const playing = ui.action === 'attack' && (!selected || selected === a.boss) ? previewClips(clips, ui.fixedTime ?? actionTime, selected ? clip : null) : null;
  pose(a.mesh, playing?.pose ?? stance({ moving: st.moving, running: st.running, alert: ui.action === 'calm' ? 0 : 1 }, u.gait), { time: t, stepping: !!st.moving, kind: playing?.id, t: playing?.t });
  if (a.boss === 'apothecary') u.flask.visible = !!playing && holdsFlask(playing.id, playing.t);
  if (a.boss === 'listener') u.spear.visible = !playing || holdsSpear(playing.id, playing.t);
}

const BARON_POSES = new Set(['idle', 'walk', 'calm', 'run', 'aim', 'attack', 'reload', 'roll']);

const canPreviewParry = (a) => !a.old && (a.boss === 'ronin' || (!a.boss && a.weapon?.def.bladeParry));

/** 依動作與武器算出這一幀的姿勢狀態 */
function stateFor(a, t, dt) {
  const def = a.weaponId ? a.weapon.def : null;
  const kind = def ? def.kind : null;
  const st = { time: t, moving: 0, aimK: 0 };
  const act = ui.action;
  if (act === 'parry' && canPreviewParry(a)) {
    // 在有效時間內模擬一次成功彈開，讓架刀和甩刀都能定格檢查。
    const cycle = a.boss === 'ronin' ? BLADE_PARRY.duration + RONIN_FOLLOW_DURATION + 0.36 : BLADE_PARRY.cooldown;
    const phase = (ui.fixedTime ?? actionTime) % cycle;
    st.parry = bladeParryPose(phase, BLADE_PARRY.window * 0.75);
    if (a.boss === 'ronin') st.followUp = roninFollowUpAt(phase - BLADE_PARRY.duration);
  }
  if (act === 'searchCrate' || act === 'searchBody') st.search = act === 'searchBody' ? 'body' : 'crate';
  if (act === 'walk' || act === 'calm' || act === 'run') st.moving = 1;
  if (act === 'calm') st.calm = true;
  if (act === 'run') st.running = true;
  if (act === 'aim' && kind && kind !== 'melee') {
    const p = (t % 3) / 3;
    st.aimK = p < 0.15 ? smooth(p / 0.15) : p < 0.75 ? 1 : 1 - smooth((p - 0.75) / 0.15);
  }
  if (act === 'attack' && kind) {
    if (a.weaponId === 'rune_gun') {
      // 預覽每輪快速後退，再平順推回原位。槍口和肩膀維持水平。
      const phase = (ui.fixedTime ?? actionTime) * 8 % 1;
      st.aimK = 1;
      st.kickback = 0.12 * (phase < 0.25 ? smooth(phase / 0.25) : smooth((1 - phase) / 0.75));
      return st;
    }
    if (kind === 'melee') {
      // 連段打完停一下再重來（定格時從頭模擬到指定時間）
      if (ui.fixedTime != null) return meleeAt(a, st, t);
      const w = a.weapon;
      if (!w.melee) {
        a.state.melee.wait -= dt;
        if (a.state.melee.wait <= 0) { w.comboT = 0; w.cool = 0; w.startMelee(false); }
      }
      if (w.melee) {
        if (w.melee.step < w.def.combo.length - 1) w.melee.queued = true;
        w.updateMelee(dt);
        if (!w.melee) a.state.melee.wait = 0.7;
      }
      st.melee = w.meleePose();
    } else if (kind === 'bow') {
      const cyc = def.draw + 1.2, p = t % cyc;
      st.aimK = 1;
      st.draw = p < def.draw ? p / def.draw : p < def.draw + 0.4 ? 1 : 0;
      const since = p - def.draw - 0.4;
      st.recoil = since > 0 ? Math.exp(-since * 14) * 0.5 : 0;
    } else if (def.cycle) {
      // 開火 → 拉栓／上弦 → 停一下
      const shotT = 0.25, cyc = shotT + def.cycle + 0.35, p = t % cyc;
      st.aimK = 1;
      st.recoil = Math.exp(-p * 14);
      st.cycle = p >= shotT && p < shotT + def.cycle ? (p - shotT) / def.cycle : null;
    } else {
      st.aimK = 1;
      st.recoil = Math.exp(-(t % 1.1) * 14);
    }
    // 火器開火時肩膀往後帶，身體比槍口慢一點回正。
    if (kind === 'gun') st.bodyRecoil = Math.sqrt(st.recoil) * (def.recoilV / ITEMS.musket.weapon.recoilV);
  }
  if (act === 'reload' && kind && def.mag) {
    const rounds = def.reloadEach ? def.mag : 1;
    const cyc = def.reload * rounds + 0.7, p = t % cyc, n = Math.floor(p / def.reload);
    st.reload = n < rounds ? p / def.reload - n : null;
    if (def.reloadEach) st.feed = { first: n === 0, last: n === rounds - 1 };
  } else if (act === 'reload' && kind === 'bow') {
    const p = t % 1.6;
    st.draw = p < 0.85 ? p / 0.85 : 0;
  }
  if (act === 'drink') { const p = t % 1.6; st.drink = p < 1 ? p : null; st.flask = '#ff6a5a'; }
  if (act === 'heal') { const p = t % 2.2; st.heal = p < 1.6 ? p / 1.6 : null; }
  if (act === 'cast') { const p = t % 1.6; st.cast = p < 1.0 ? p : null; }
  return st;
}

/** 定格用：從頭模擬近戰連段到時間 t */
function meleeAt(a, st, t) {
  const w = new Weapon(makeItem(PREVIEW_MODELS[a.weaponId]?.base ?? a.weaponId));
  let wait = 0;
  const dt = 1 / 120;
  for (let x = 0; x < t; x += dt) {
    if (!w.melee) { wait -= dt; if (wait <= 0) { w.comboT = 0; w.cool = 0; w.startMelee(false); } }
    if (w.melee) {
      if (w.melee.step < w.def.combo.length - 1) w.melee.queued = true;
      w.updateMelee(dt);
      if (!w.melee) wait = 0.7;
    }
  }
  st.melee = w.meleePose();
  return st;
}

/** 逐段展示完整收招，攻擊模型、時間和範圍與戰局共用。 */
function meleeAttackAt(combo, time, selected) {
  const steps = selected < 0 ? combo : [combo[selected]];
  const duration = steps.reduce((total, step) => total + step.windup + step.recover, 0);
  let elapsed = time % (duration + 0.55);
  for (const [index, step] of steps.entries()) {
    const impactAge = elapsed - step.windup;
    if (impactAge < step.recover) {
      const motion = meleeMotion(impactAge < 0
        ? { s: step, phase: 'windup', k: elapsed / step.windup }
        : { s: step, phase: 'recover', k: impactAge / step.recover });
      const opacity = impactAge < 0 ? 0.08 + 0.18 * elapsed / step.windup : 0.62 * Math.max(0, 1 - impactAge / 0.18);
      return { index: selected < 0 ? index : selected, motion, opacity };
    }
    elapsed -= step.windup + step.recover;
  }
  return null;
}

// ---------- 倒下 ----------
let fallSeed = 0;
/** 固定種子的亂數，拖曳定格時間時姿勢不會跳動 */
function seededRandom(seed) {
  let s = Math.imul(seed + 1, 0x9e3779b1);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  };
}
function previewFall(a, index, yaw) {
  const time = ui.fixedTime ?? actionTime;
  const key = [Math.floor(time / FALL_CYCLE), fallSeed, $('fall-kind').value, yaw].join();
  if (a.fallKey !== key) {
    a.fallKey = key;
    const random = seededRandom(Math.floor(time / FALL_CYCLE) * 7919 + fallSeed * 104729 + index * 131);
    const choice = $('fall-kind').value, boss = !!a.boss;
    const kind = a.fallKind ?? (choice.startsWith('kind:') ? choice.slice(5) : null);
    const cases = Object.values(FALL_CASES);
    const { cause, push = random() * Math.PI * 2 } = FALL_CASES[choice] ?? cases[Math.floor(random() * cases.length)];
    a.fall = makeFall(a.mesh, { ...(kind ? { kind } : pickFall({ cause, push, light: a.light, boss, random })), origin: a.base, yaw, boss, random });
  }
  const t = Math.max(0, time % FALL_CYCLE - FALL_START);
  poseFall(a.mesh, a.fall, t);
  dimChibi(a.mesh, 1 - 0.55 * smooth(Math.min(1, t / a.fall.duration)));
}
function standUp(a) {
  a.fall = a.fallKey = null;
  a.mesh.position.copy(a.base);
  a.mesh.rotation.set(0, 0, 0);
  closeEyes(a.mesh, 0);
  dimChibi(a.mesh, 1);
}

// ---------- UI ----------
function buttons(el, map, key, after) {
  el.innerHTML = Object.entries(map).map(([k, v]) => `<button data-k="${k}">${v}</button>`).join('');
  const refresh = () => el.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.k === String(ui[key])));
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    ui[key] = isNaN(+b.dataset.k) ? b.dataset.k : +b.dataset.k;
    refresh();
    after && after();
  });
  refresh();
}
function syncMeleeControls() {
  meleeWeaponIds = ui.action === 'attack'
    ? [...new Set(actors.filter((a) => a.attackShapes.length).map((a) => a.weaponId))]
    : [];
  const select = $('melee-step');
  const previous = select.value;
  const individual = meleeWeaponIds.flatMap((id) => weaponDef(id).combo.map((attack, index) => {
    const name = meleeWeaponIds.length > 1 ? `${weaponName(id)}・${attack.name}` : attack.name;
    return new Option(name, `${id}:${index}`);
  }));
  if (ui.action === 'attack' && showsIronFist()) {
    for (const [id, moves] of [['ironFist', IRON_FIST_ATTACKS], ['ronin', RONIN_ATTACKS]]) {
      individual.push(...moves.map(({ name }, index) => new Option(`${BOSSES[id].name}・${name}`, `${id}:${index}`)));
    }
  }
  if (ui.action === 'attack' && showsBaron()) {
    individual.push(...Object.entries(BARON_CLIPS).map(([id, { name }]) => new Option(`${BOSSES.baron.name}・${name}`, `baron:${id}`)));
  }
  if (ui.action === 'attack' && showsIronFist()) {
    individual.push(...Object.entries(COLLECTOR_CLIPS).map(([id, { name }]) => new Option(`${BOSSES.collector.name}・${name}`, `collector:${id}`)));
  }
  if (ui.action === 'attack' && ui.mode === 'boss') {
    for (const [boss, { clips }] of Object.entries(CLIP_BOSSES)) {
      if (!actors.some((a) => a.boss === boss)) continue;
      individual.push(...Object.entries(clips).map(([id, { name }]) => new Option(`${bossInfo(boss).name}・${name}`, `${boss}:${id}`)));
    }
  }
  $('melee-actions').hidden = !individual.length;
  $('fall-options').hidden = ui.action !== 'fall';
  select.replaceChildren(new Option('完整播放', ''), ...individual);
  if (individual.some((option) => option.value === previous)) select.value = previous;
  actionTime = 0;
}
function syncActions() {
  const traders = showsTraders(), usable = (k) => (traders ? TRADER_ACTIONS.has(k) : k !== 'give');
  for (const b of $('actions').children) b.hidden = !usable(b.dataset.k);
  if (!usable(ui.action)) $('actions').querySelector('[data-k="idle"]').click();
}
function showLayout() {
  syncActions();
  // 倒下動作的排列直接播放倒下
  if (ui.mode === 'falls' && ui.action !== 'fall') $('actions').querySelector('[data-k="fall"]').click();
  buildLayout();
  if (ui.mode === 'hair') camNear(center, Math.max(13.5, 17.5 / camera.aspect));
  else if (ui.mode !== 'boss') camGame();
  else if (ui.bossLineup === 'comparison' || ui.bossLineup === 'traders') camBosses(new THREE.Vector3(0, 0.6, 0.8), 7);
  else camBosses(new THREE.Vector3(0, CAMERA.height, CAMERA.back), 5);
}

buttons($('modes'), MODES, 'mode', showLayout);
$('boss-lineup').onchange = (e) => {
  ui.bossLineup = e.target.value;
  showLayout();
};
buttons($('actions'), ACTIONS, 'action', syncMeleeControls);
$('melee-step').onchange = () => { actionTime = 0; };
$('fall-kind').replaceChildren(new Option('隨機受擊', ''),
  ...Object.entries(FALL_CASES).map(([id, { name }]) => new Option(`情況：${name}`, id)),
  ...Object.entries(FALLS).map(([kind, name]) => new Option(`動作：${name}`, `kind:${kind}`)));
$('fall-kind').onchange = () => { fallSeed++; actionTime = 0; };
$('fall-again').onclick = () => { fallSeed++; actionTime = 0; };
buttons($('speeds'), { 1: '1×', 0.5: '0.5×', 0.25: '0.25×' }, 'speed');
$('faction').innerHTML = FACTION_LIST.map((f) => `<option value="${f.id}">${f.name}</option>`).join('');
$('armor-faction').replaceChildren(new Option('全部陣營', ''), ...ARMOR_GROUPS.map((g) => new Option(g.name, g.id)));
$('armor-faction').onchange = (e) => { ui.armorFaction = e.target.value; showLayout(); };
$('weapon-faction').onchange = (e) => { ui.weaponFaction = e.target.value; showLayout(); };
$('faction').onchange = (e) => { ui.faction = e.target.value; buildLayout(); };
$('weapon').replaceChildren(...['', ...PREVIEW_WEAPONS].map((id) => new Option(weaponName(id), id, false, id === ui.weapon)));
$('weapon').onchange = (e) => { ui.weapon = e.target.value; buildLayout(); };
$('weapon-mod').replaceChildren(new Option('不裝配件', ''), ...VISIBLE_MODS.map((k) => new Option(ITEMS[`mod_${k}`].name, `mod_${k}`)));
$('weapon-mod').onchange = (e) => { ui.mod = e.target.value; buildLayout(); };
$('armorset').innerHTML = SETS.map((s, i) => `<option value="${i}" ${i === ui.set ? 'selected' : ''}>${s.name}</option>`).join('');
$('armorset').onchange = (e) => { ui.set = +e.target.value; buildLayout(); };
$('hair-style').replaceChildren(new Option('隨機', RANDOM_HAIR), new Option('依角色設定', ''), ...Object.entries(HAIR_STYLES).map(([id, name]) => new Option(name, id)));
$('hair-color').replaceChildren(new Option('依角色設定', ''), ...HAIR_COLORS.map(({ name }, index) => new Option(name, index)));
$('hair-style').onchange = (e) => { hairPreview.style = e.target.value; updateHairPreview(); };
$('hair-color').onchange = (e) => { hairPreview.color = e.target.value; updateHairPreview(); };
$('iron-helmet').onchange = (e) => { hairPreview.ironHelmet = e.target.checked; updateHairPreview(); };
$('yaw').oninput = (e) => { ui.yaw = +e.target.value; };
$('spin').onchange = (e) => { ui.spin = e.target.checked; };
const syncFreeze = () => {
  const v = +$('ftime').value;
  $('ftime-v').textContent = v.toFixed(2);
  ui.fixedTime = $('freeze').checked ? v : null;
};
$('freeze').onchange = syncFreeze;
$('ftime').oninput = () => { $('freeze').checked = true; syncFreeze(); };
$('cam-game').onclick = () => camGame();
$('cam-near').onclick = () => (ui.mode === 'boss' ? showLayout() : camNear());

// ---------- 主迴圈 ----------
function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

// 單獨檢視巴斯蒂安時，讓他實際移動，鏡頭跟著走。
const travelled = new THREE.Vector3();
function followTravel(a, [side, forward], yaw) {
  travelled.set(side * Math.cos(yaw) + forward * Math.sin(yaw), 0, forward * Math.cos(yaw) - side * Math.sin(yaw))
    .add(a.base).sub(a.mesh.position);
  a.mesh.position.add(travelled);
  camera.position.add(travelled);
  controls.target.add(travelled);
}

// WASD 平移：沿地面移動，離得越遠移得越快
const PAN_KEYS = { KeyW: [0, 1], KeyS: [0, -1], KeyA: [-1, 0], KeyD: [1, 0] };
const PAN_SPEED = 0.9; // 每秒移動鏡頭距離的幾倍
const held = new Set(), panRight = new THREE.Vector3(), panMove = new THREE.Vector3();
addEventListener('keydown', (e) => {
  if (!PAN_KEYS[e.code] || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault(); // 選單還在焦點上時，按字母會換選項
  document.activeElement?.blur();
  held.add(e.code);
});
addEventListener('keyup', (e) => held.delete(e.code));
addEventListener('blur', () => held.clear());
function panCamera(dt) {
  let x = 0, z = 0;
  for (const code of held) { x += PAN_KEYS[code][0]; z += PAN_KEYS[code][1]; }
  if (!x && !z) return;
  panRight.setFromMatrixColumn(camera.matrix, 0).setY(0).normalize();
  panMove.set(panRight.z, 0, -panRight.x).multiplyScalar(z).addScaledVector(panRight, x)
    .setLength(PAN_SPEED * dt * camera.position.distanceTo(controls.target));
  camera.position.add(panMove);
  controls.target.add(panMove);
}

let last = performance.now(), time = 0;
function frame(now) {
  panCamera(Math.min(0.05, (now - last) / 1000));
  const dt = Math.min(0.05, (now - last) / 1000) * ui.speed;
  last = now;
  time += dt;
  if (ui.fixedTime != null) time = ui.fixedTime;
  else actionTime += dt;
  if (ui.spin) { ui.yaw = ((ui.yaw + dt * 40 + 180) % 360) - 180; $('yaw').value = ui.yaw; }
  const yaw = (ui.yaw * Math.PI) / 180;
  const [selectedWeapon, selectedStep] = $('melee-step').value.split(':');
  const attacks = new Map();
  for (const id of meleeWeaponIds) {
    if (!selectedWeapon || id === selectedWeapon) {
      attacks.set(id, meleeAttackAt(weaponDef(id).combo, ui.fixedTime ?? actionTime, selectedWeapon ? +selectedStep : -1));
    }
  }
  const ironMotion = ui.action === 'attack' && showsIronFist() && (!selectedWeapon || selectedWeapon === 'ironFist')
    ? ironFistMotionAt(ui.fixedTime ?? actionTime, selectedWeapon ? +selectedStep : -1)
    : null;
  const roninMotion = ui.action === 'attack' && ui.mode === 'boss' && ui.bossLineup === 'comparison'
    && (!selectedWeapon || selectedWeapon === 'ronin')
    ? roninMotionAt(ui.fixedTime ?? actionTime, selectedWeapon ? +selectedStep : -1)
    : null;
  for (const [index, a] of actors.entries()) {
    if (ui.action === 'fall' && !a.old) {
      a.attackShapes.forEach((shape) => { shape.visible = false; });
      previewFall(a, index, yaw + (a.yawOffset || 0));
      continue;
    }
    if (a.fall) standUp(a);
    const t = ui.fixedTime ?? (time + a.t0);
    const u = a.mesh.userData;
    a.mesh.rotation.y = yaw + (a.yawOffset || 0);
    const attack = attacks.get(a.weaponId);
    const st = ui.action === 'attack' && a.attackShapes.length
      ? { time: t, moving: 0, attackMotion: attack?.motion }
      : stateFor(a, t, dt);
    if (a.boss === 'ironFist') {
      if (ui.action === 'heal') {
        st.heal = null;
        st.attackMotion = ironFistStunMotionAt((ui.fixedTime ?? actionTime) % (IRON_FIST_STUN_DURATION + 0.55));
      } else st.attackMotion = ironMotion;
    }
    const moveSpeed = st.moving * (st.running ? 7.6 : 3);
    const stepX = Math.sin(yaw) * moveSpeed * dt, stepZ = Math.cos(yaw) * moveSpeed * dt;
    // 翻滾：0.45 秒往前翻一圈
    const rp = ui.action === 'roll' && a.boss !== 'baron' ? (t % 1.4) / 0.45 : 2;
    const roll = rp < 1 ? rp * Math.PI * 2 : 0;
    if (a.old) {
      u.inner.rotation.set(roll, 0, 0);
      poseWeapon(a.mesh, st.melee || null);
      if (st.kickback) u.pivot.position.z -= st.kickback;
      if (roll) u.inner.rotation.x = roll;
      poseFeet(a.mesh, dt, stepX, stepZ, roll);
    } else {
      const footMotion = a.boss === 'ronin' ? st.followUp ?? roninMotion : st.attackMotion;
      poseChibiFeet(a.mesh, dt, stepX, stepZ, roll, ui.fixedTime, footMotion);
      poseChibi(a.mesh, st);
      if (a.trader) poseTrader(a.mesh, ui.action === 'give' ? { ...st, gesture: 'give' } : st);
      if (st.running && ELEMENT_TRIO[a.boss]) poseTrioRun(a.mesh, a.boss);
      if (isRaven(a.boss)) poseRavenCape(a.mesh, { ...st, rolling: !!roll });
      if (a.boss === 'warden') poseWardenRun(a.mesh, st.running ? 1 : 0);
      if (a.boss === 'ronin') poseRonin(a.mesh, st.running, footMotion);
      if (a.boss === 'baron' && BARON_POSES.has(ui.action)) {
        st.motion = baronMotionFor([selectedWeapon, selectedStep]);
        poseBaron(a.mesh, st);
        if (ui.bossLineup === 'baron') followTravel(a, st.motion?.travel ?? [0, 0], yaw);
      }
      if (a.boss === 'collector' && BARON_POSES.has(ui.action)) {
        const motion = collectorMotionFor([selectedWeapon, selectedStep], st, u.gait);
        poseCollector(a.mesh, motion, { time: t, stepping: !!st.moving });
      }
      if (CLIP_BOSSES[a.boss] && BARON_POSES.has(ui.action)) poseClipBoss(a, [selectedWeapon, selectedStep], st, t);
      if (a.boss === 'ironFist' && !st.search) poseIronFists(a.mesh, st);
      updateChibiProps(a.mesh, st);
      if (roll) { u.inner.rotation.set(roll, 0, 0); u.inner.position.y = 0.8; }
      if (a.bow) u.head.rotation.x += a.bow;
      a.attackShapes.forEach((shape, index) => {
        shape.visible = index === attack?.index && attack.opacity > 0;
        if (shape.visible) shape.material.opacity = attack.opacity;
      });
    }
  }
  controls.update();
  renderer.render(scene, camera);
  const actionLabel = showsIronFist() && ui.action === 'heal' ? '治療／鐵拳暈眩' : ACTIONS[ui.action];
  const parryHint = ui.action === 'parry' && !actors.some(canPreviewParry) ? ' · 請切到 Boss 合覽查看浪人利西昂，或選用長劍、大劍、軍刀' : '';
  $('hint').textContent = `${MODES[ui.mode]} · ${actionLabel} · 角色 ${actors.length}${parryHint}`;
  requestAnimationFrame(frame);
}

buildLayout();
resize();
camGame();
requestAnimationFrame(frame);
window.__preview = { ui, get actors() { return actors; }, buildLayout, camGame, camNear, camera, controls };
