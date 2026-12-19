import { IRON_FIST_SPAWNS } from '../data/bossSpawns.js';
import { makeItem } from '../data/items.js';
import { deepClone } from '../core/util.js';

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
};

export function bindBossSimulator(onStart, onBack) {
  const site = document.getElementById('boss-sim-site');
  const loadout = document.getElementById('boss-sim-loadout');
  site.replaceChildren(...IRON_FIST_SPAWNS.map((s) => new Option(s.name, s.id)));
  loadout.replaceChildren(...Object.entries(SETS).map(([id, set]) => new Option(set.name, id)));
  loadout.value = 'crossbow';
  document.getElementById('boss-sim-back').onclick = onBack;
  document.getElementById('boss-sim-start').onclick = () => onStart({
    site: IRON_FIST_SPAWNS.find((s) => s.id === site.value),
    loadoutId: loadout.value,
    witch: document.getElementById('boss-sim-witch').checked,
    hostile: document.getElementById('boss-sim-hostile').checked,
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
  return { weapons, bag, armor: items(set.armor, 2), runes: items(set.runes, 3), skill: set.skill };
}
