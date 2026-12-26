import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { mapInfo } from '../data/map.js';
import { ITEMS, makeItem } from '../data/items.js';
import { packGrid, packItems } from '../core/grid.js';
import { pocketGrid } from '../core/save.js';
import { deepClone } from '../core/util.js';
import { BOSSES } from '../game/bossModels.js';
import { FACTIONS } from '../game/factions.js';

const SETS = {
  current: { name: '目前出戰裝備' },
  crossbow: {
    name: '穿甲弩手 · 十字弩、鋼錐弩矢、鉚釘皮甲',
    weapons: ['crossbow', null, 'dagger'], ammo: 'bolt_ap',
    armor: ['armor_studded', 'helm_iron'], runes: ['rune_quake'], skill: 'roll',
  },
  rifle: {
    name: '穿甲槍手 · 線膛槍、鐵芯丸、板甲',
    weapons: ['rifle', null, 'dagger'], ammo: 'ball_ap',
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
  const start = document.getElementById('boss-sim-start');
  const allied = document.getElementById('boss-sim-allied');
  const hostile = document.getElementById('boss-sim-hostile');
  boss.replaceChildren(...Object.entries(BOSS_SPAWNS).map(([id, sites]) =>
    new Option(sites[0].displayName ?? BOSSES[id].name, id)));
  const selectedSite = () => BOSS_SPAWNS[boss.value][site.value];
  const refreshEnemies = () => {
    const setup = selectedSite();
    start.textContent = setup.appearanceOnly ? '查看外觀' : '開始模擬';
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
  boss.onchange = refreshSites;
  site.onchange = refreshEnemies;
  refreshSites();
  loadout.replaceChildren(...loadoutOptions());
  loadout.value = 'crossbow';
  document.getElementById('boss-sim-back').onclick = onBack;
  start.onclick = () => onStart({
    bossId: boss.value,
    site: selectedSite(),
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
  const weapons = items(set.weapons, 3);
  const bag = [makeItem('medkit', 3)];
  if (set.ammo) {
    weapons[0].ammo = set.ammo;
    bag.push(makeItem(set.ammo, 40), makeItem(set.ammo, 30));
  }
  const extraAmmo = addSecondWeapon(weapons);
  if (extraAmmo) bag.push(extraAmmo);
  const backpack = makeItem('bag_mid');
  packItems(packGrid(backpack), bag);
  return { weapons, pockets: [], backpack, armor: items(set.armor, 2), runes: items(set.runes, 3), skill: set.skill };
}
