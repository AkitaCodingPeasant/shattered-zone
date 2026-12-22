import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { makeItem } from '../data/items.js';
import { packGrid, packItems } from '../core/grid.js';
import { deepClone } from '../core/util.js';
import { BOSSES } from '../game/bossModels.js';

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

export function bindBossSimulator(onStart, onBack) {
  const boss = document.getElementById('boss-sim-boss');
  const site = document.getElementById('boss-sim-site');
  const loadout = document.getElementById('boss-sim-loadout');
  const start = document.getElementById('boss-sim-start');
  const allied = document.getElementById('boss-sim-allied');
  const hostile = document.getElementById('boss-sim-hostile');
  boss.replaceChildren(...Object.keys(BOSS_SPAWNS).map((id) => new Option(BOSSES[id].name, id)));
  const selectedSite = () => BOSS_SPAWNS[boss.value].find((s) => s.id === site.value);
  const refreshEnemies = () => {
    const setup = selectedSite();
    start.textContent = setup.appearanceOnly ? '查看外觀' : '開始模擬';
    const hasExtras = setup.enemies.length > 0;
    for (const [toggle, available] of [[allied, hasExtras], [hostile, hasExtras || !!setup.mercenaries?.length]]) {
      toggle.closest('label').classList.toggle('hidden', !available);
      toggle.disabled = !available;
    }
  };
  const refreshSites = () => {
    site.replaceChildren(...BOSS_SPAWNS[boss.value].map((s) => new Option(s.name, s.id)));
    refreshEnemies();
  };
  boss.onchange = refreshSites;
  site.onchange = refreshEnemies;
  refreshSites();
  loadout.replaceChildren(...Object.entries(SETS).map(([id, set]) => new Option(set.name, id)));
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
  if (!set.weapons) return { ...deepClone(save.loadout), skill: save.skill };
  const items = (ids, n) => Array.from({ length: n }, (_, i) => ids[i] ? makeItem(ids[i]) : null);
  const weapons = items(set.weapons, 3);
  const bag = [makeItem('medkit', 3)];
  if (set.ammo) {
    weapons[0].ammo = set.ammo;
    bag.push(makeItem(set.ammo, 40), makeItem(set.ammo, 30));
  }
  const backpack = makeItem('bag_mid');
  packItems(packGrid(backpack), bag);
  return { weapons, pockets: [], backpack, armor: items(set.armor, 2), runes: items(set.runes, 3), skill: set.skill };
}
