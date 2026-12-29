import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { mapInfo } from '../data/map.js';
import { BOSS_NAMES, ITEMS, makeItem } from '../data/items.js';
import { ammoFits } from '../core/loadedAmmo.js';
import { packGrid, packItems } from '../core/grid.js';
import { pocketGrid } from '../core/save.js';
import { deepClone } from '../core/util.js';
import { FACTIONS } from '../game/factions.js';

// 武器可以寫成 [物品 id, { 槽: 配件 id }]
const ELITE_SWORD = ['knightsword', { engrave: 'eng_wave', pommel: 'mod_lightgrip_4', blade: 'mod_serrated' }];
const ELITE_RUNES = ['rune_mend', 'rune_blink', 'rune_reveal'];
/** 對上這些對手時預設用的套裝 */
const DEFAULT_SET = { raven: 'eliteRifle', whiteRaven: 'eliteRifle' };
const SETS = {
  current: { name: '目前出戰裝備' },
  eliteRifle: {
    name: '頂級槍手 · 王室拉栓槍、騎士長劍、城壁重甲',
    weapons: [['royalrifle', { barrel: 'mod_longbarrel_4', stock: 'mod_lightstock_4', sight: 'mod_peepsight_4' }], ELITE_SWORD, 'royalpistol'], ammo: ['long_steel', 'small_steel'],
    armor: ['armor_rampart', 'helm_silver'], runes: ELITE_RUNES, skill: 'roll', pack: 'bag_large', medkits: 6,
  },
  eliteCrossbow: {
    name: '頂級弩手 · 紫配件重弩、騎士長劍、斷刃重甲',
    weapons: [['heavyxbow', { limb: 'mod_steellimb_4', magazine: 'mod_bigmag_4', sight: 'mod_peepsight_4' }], ELITE_SWORD, 'twinhandxbow'], ammo: ['bolt_ap'],
    armor: ['armor_bladebreak', 'helm_silver'], runes: ELITE_RUNES, skill: 'roll', pack: 'bag_large', medkits: 6,
  },
  crossbow: {
    name: '穿甲弩手 · 十字弩、鋼錐弩矢、鉚釘皮甲',
    weapons: ['crossbow', null, 'dagger'], ammo: ['bolt_ap'],
    armor: ['armor_studded', 'helm_iron'], runes: ['rune_quake'], skill: 'roll',
  },
  rifle: {
    name: '穿甲槍手 · 拉栓步槍、鐵芯長彈、板甲',
    weapons: ['rifle', null, 'dagger'], ammo: ['long_ap'],
    armor: ['armor_plate', 'helm_great'], runes: ['rune_quake'], skill: 'roll',
  },
  melee: {
    name: '近戰符文 · 長槍、板甲、震地擊',
    weapons: ['spear', null, 'dagger'],
    armor: ['armor_plate', 'helm_great'], runes: ['rune_quake'], skill: 'dash',
  },
  blade: {
    name: '刀返 · 軍刀、板甲、震地擊',
    weapons: ['saber', null, 'dagger'],
    armor: ['armor_plate', 'helm_great'], runes: ['rune_quake'], skill: 'dash',
  },
};

const EXTRA_AMMO = 'bolt';

/** 遠程套裝補一把大劍，近戰套裝補一把十字弩，放進空著的主武器欄。回傳要另外帶的彈藥。 */
function addSecondWeapon(weapons) {
  const main = weapons.find(Boolean);
  const free = [0, 1].find((slot) => !weapons[slot]);
  if (!main || free == null) return null;
  const melee = ITEMS[main.id].weapon.kind === 'melee';
  weapons[free] = makeItem(melee ? 'crossbow' : 'greatsword');
  if (!melee) return null;
  weapons[free].ammo = EXTRA_AMMO;
  return makeItem(EXTRA_AMMO, 40);
}

/** 玩家套裝的選項，特殊事件模擬器共用 */
export const loadoutOptions = () => Object.entries(SETS).map(([id, set]) => new Option(set.name, id));

export function bindBossSimulator(onStart, onBack) {
  const boss = document.getElementById('boss-sim-boss');
  const site = document.getElementById('boss-sim-site');
  const loadout = document.getElementById('boss-sim-loadout');
  const count = document.getElementById('boss-sim-count');
  const start = document.getElementById('boss-sim-start');
  const allied = document.getElementById('boss-sim-allied');
  const hostile = document.getElementById('boss-sim-hostile');
  boss.replaceChildren(...Object.entries(BOSS_SPAWNS).map(([id, sites]) =>
    new Option(sites[0].displayName ?? BOSS_NAMES[id], id)));
  const selectedSite = () => BOSS_SPAWNS[boss.value][site.value];
  // 可選人數的地點：只留下選定的人數（第一人是地點本身）
  const sized = (setup) => (setup.pickCount ? { ...setup, members: setup.members.slice(0, count.value - 1) } : setup);
  const refreshEnemies = () => {
    const setup = selectedSite();
    start.textContent = setup.appearanceOnly ? '查看外觀' : '開始模擬';
    for (const el of [count, count.labels[0]]) el.classList.toggle('hidden', !setup.pickCount);
    const hasExtras = setup.enemies.length > 0;
    for (const [toggle, available] of [[allied, hasExtras], [hostile, hasExtras || !!setup.mercenaries?.length]]) {
      toggle.closest('label').classList.toggle('hidden', !available);
      toggle.disabled = !available;
    }
    allied.checked = !!setup.escort; // 平時就帶手下的 Boss 預設勾選
    hostile.nextSibling.textContent = setup.allyFaction
      ? ` ${FACTIONS[setup.allyFaction].name}隊友（與 Boss 敵對，和你共享視野）` : ' 與 Boss 敵對的附近雜兵';
  };
  const refreshSites = () => {
    site.replaceChildren(...BOSS_SPAWNS[boss.value].map((s, n) => new Option(`${mapInfo(s.map).name}・${s.name}`, n)));
    refreshEnemies();
  };
  boss.onchange = () => {
    refreshSites();
    if (DEFAULT_SET[boss.value]) loadout.value = DEFAULT_SET[boss.value];
  };
  site.onchange = refreshEnemies;
  refreshSites();
  loadout.replaceChildren(...loadoutOptions());
  loadout.value = 'crossbow';
  document.getElementById('boss-sim-back').onclick = onBack;
  start.onclick = () => onStart({
    bossId: boss.value,
    site: sized(selectedSite()),
    loadoutId: loadout.value,
    allied: !allied.disabled && allied.checked,
    hostile: !hostile.disabled && hostile.checked,
  });
}

export function simulatorLoadout(id, save) {
  const set = SETS[id];
  if (!set.weapons) {
    const loadout = { ...deepClone(save.loadout), skill: save.skill };
    const ammo = addSecondWeapon(loadout.weapons);
    if (ammo) {
      const rest = loadout.backpack ? packItems(packGrid(loadout.backpack), [ammo]) : [ammo];
      packItems(pocketGrid(loadout.pockets ||= []), rest);
    }
    return loadout;
  }
  const items = (ids, n) => Array.from({ length: n }, (_, i) => ids[i] ? makeItem(ids[i]) : null);
  const weapons = Array.from({ length: 3 }, (_, i) => {
    if (!set.weapons[i]) return null;
    const [id, mods] = [set.weapons[i]].flat();
    const item = makeItem(id);
    if (mods) item.mods = Object.fromEntries(Object.entries(mods).map(([slot, mod]) => [slot, makeItem(mod)]));
    return item;
  });
  const bag = [];
  for (let left = set.medkits ?? 3; left > 0; left -= 3) bag.push(makeItem('medkit', Math.min(left, 3)));
  if (set.ammo) {
    for (const id of set.ammo) {
      for (const w of weapons) if (w && ammoFits(w, id)) w.ammo = id;
      bag.push(makeItem(id, 40), makeItem(id, 30));
    }
  }
  const extraAmmo = addSecondWeapon(weapons);
  if (extraAmmo) bag.push(extraAmmo);
  const backpack = makeItem(set.pack ?? 'bag_mid');
  packItems(packGrid(backpack), bag);
  return { weapons, pockets: [], backpack, armor: items(set.armor, 2), runes: items(set.runes, 3), skill: set.skill };
}
