import { LOADOUT_GROUPS, LOADOUT_SETS, SIM_KIT } from '../data/loadoutSets.js';
import { ITEMS, makeItem } from '../data/items.js';
import { ammoFits } from '../core/loadedAmmo.js';
import { packGrid, packItems } from '../core/grid.js';
import { assignHot } from '../core/hotbar.js';
import { currentSlot, pocketGrid, slotInfo } from '../core/save.js';
import { deepClone } from '../core/util.js';
import { describeItem, iconHTML, itemColor } from './itemCell.js';

/** 模擬用的玩家套裝：Boss 挑戰與競技場的卡片、特殊事件模擬器的下拉選單共用。'current' 是目前存檔的出戰裝備 */
export const DEFAULT_LOADOUT = 'crossbow';
const EXTRA_AMMO = 'bolt';

/** 自己的裝備少一把主武器時補上：遠程補大劍，近戰補十字弩。回傳要另外帶的彈藥 */
function addSecondWeapon(weapons) {
  const main = weapons.find(Boolean), free = [0, 1].find((slot) => !weapons[slot]);
  if (!main || free == null) return null;
  const melee = ITEMS[main.id].weapon.kind === 'melee';
  weapons[free] = makeItem(melee ? 'crossbow' : 'greatsword');
  if (!melee) return null;
  weapons[free].ammo = EXTRA_AMMO;
  return makeItem(EXTRA_AMMO, 40);
}

/**
 * 附上模擬用的醫療包（SIM_KIT）並登記快捷鍵，直接改傳入的 loadout。沒有背包就給一個；
 * 背包太滿時重新排過，先放彈藥與醫療用品，還是放不下的就不帶（裝備是複製品，不影響存檔）
 */
function addSimKit(loadout) {
  const kit = makeItem(SIM_KIT.id), pack = packGrid(loadout.backpack ||= makeItem('bag_mid')), pockets = pocketGrid(loadout.pockets ||= []);
  if (pack.add(kit) > 0) {
    const old = pack.items.splice(0), needed = (it) => ['ammo', 'med'].includes(ITEMS[it.id].cat);
    pack.add(kit);
    for (const list of [old.filter(needed), old.filter((it) => !needed(it))]) packItems(pockets, packItems(pack, list));
  }
  assignHot([...pockets.items, ...pack.items], SIM_KIT.key, kit);
  return loadout;
}

/** 目前的存檔已經離開新手關，才能用自己的裝備 */
const hasOwn = () => { const info = slotInfo(currentSlot()); return !!info && !info.broken && !info.opening; };
/** 選得到就原樣回傳，否則換成預設套裝 */
export const validLoadout = (id) => (LOADOUT_SETS[id] || (id === 'current' && hasOwn()) ? id : DEFAULT_LOADOUT);
const loadoutName = (id) => LOADOUT_SETS[id]?.name ?? '目前出戰裝備';

/** 下拉選單的選項 */
export const loadoutOptions = () => ['current', ...Object.keys(LOADOUT_SETS)].map((id) => new Option(loadoutName(id), id));

/** 依套裝建立一份新的出戰裝備 */
export function simulatorLoadout(id, save) {
  const set = LOADOUT_SETS[id];
  if (!set) {
    const loadout = { ...deepClone(save.loadout), skill: save.skill };
    const ammo = addSecondWeapon(loadout.weapons);
    if (ammo) {
      const rest = loadout.backpack ? packItems(packGrid(loadout.backpack), [ammo]) : [ammo];
      packItems(pocketGrid(loadout.pockets ||= []), rest);
    }
    return addSimKit(loadout);
  }
  const items = (ids, n) => Array.from({ length: n }, (_, i) => (ids[i] ? makeItem(ids[i]) : null));
  const weapons = set.weapons.map((entry) => {
    const [weapon, mods] = [entry].flat(), item = makeItem(weapon);
    if (mods) item.mods = Object.fromEntries(Object.entries(mods).map(([slot, mod]) => [slot, makeItem(mod)]));
    return item;
  });
  const bag = [];
  for (let i = 0; i < set.medkits; i++) bag.push(makeItem('kit_fine'));
  for (const ammo of set.ammo) {
    for (const w of weapons) if (ammoFits(w, ammo)) w.ammo = ammo;
    bag.push(makeItem(ammo, 40), makeItem(ammo, 30));
  }
  const backpack = makeItem(set.pack);
  packItems(packGrid(backpack), bag);
  return addSimKit({ weapons, pockets: [], backpack, armor: items(set.armor, 2), runes: items(set.runes, 3), skill: set.skill });
}

const plain = (html) => html.replace(/<[^>]*>/g, '').replace(/"/g, '&quot;');
function gearHTML(items) {
  return items.filter(Boolean).map((it) => `<span class="ls-item" style="--c:${itemColor(ITEMS[it.id])}" title="${plain([ITEMS[it.id].name, ...describeItem(it).lines].join('\n'))}">${iconHTML(it)}</span>`).join('');
}

/** 一張套裝卡片：上排武器，下排盔甲與符文 */
export function loadoutCard(id, save, { on = false, attrs = '' } = {}) {
  const lo = simulatorLoadout(id, save);
  return `<button type="button" class="ls-card${on ? ' on' : ''}" data-loadout="${id}" aria-pressed="${on}" ${attrs}><b>${loadoutName(id)}</b>
    <span class="ls-row">${gearHTML(lo.weapons)}</span><span class="ls-row small">${gearHTML([...lo.armor, ...lo.runes])}</span></button>`;
}

/** 全部的卡片：一般與頂級各一欄，自己的裝備排在最上面 */
export function loadoutCards(chosen, save) {
  const card = (id) => loadoutCard(id, save, { on: id === chosen });
  const columns = Object.entries(LOADOUT_GROUPS).map(([group, name]) =>
    `<div><h4>${name}</h4>${Object.keys(LOADOUT_SETS).filter((id) => LOADOUT_SETS[id].group === group).map(card).join('')}</div>`);
  return `${hasOwn() ? `<div class="ls-own">${card('current')}</div>` : ''}<div class="ls-cols">${columns.join('')}</div>`;
}
