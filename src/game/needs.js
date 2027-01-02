import { ARMORY, WORKSHOP } from '../data/hideout.js';
import { QUESTS, fromStash, objNeed } from '../data/quests.js';
import { partItems } from '../data/customOrders.js';
import { kitOpened } from '../data/medkits.js';
import { upgradeCost } from '../core/armory.js';
import { workshopCost } from '../core/workshop.js';
import { nextStash } from '../core/stashSize.js';
import { traderMet } from '../core/progress.js';
import { questStatus } from './quests.js';

/** 藏身處各設施的下一級：[{ text 顯示的名稱, cost }]，滿級的不列 */
function nextUpgrades(save) {
  const row = (name, level, cost) => ({ text: level ? `${name}升到 ${level + 1} 級` : `擴建${name}`, cost });
  return [
    row('倉庫', save.stashLevel ?? 1, nextStash(save)?.cost),
    ...Object.entries(WORKSHOP).map(([id, { name }]) => row(name, save.workshop[id], workshopCost(save, id))),
    ...Object.entries(ARMORY).map(([id, { name }]) => row(name, save.armory.level[id], upgradeCost(save, id))),
  ].filter((u) => u.cost);
}

/**
 * 目前哪些物品有用途：物品 id → [{ text 用在哪裡, n 要幾個 }]。
 * 包含看得到、還沒交付的任務（進行中、可以接的）要交的物品，以及各設施下一級的材料。
 * 物品格的藍框與詳情頁的「需要用到」都讀這一份（ui/gridView.js）。
 */
export function neededItems(save) {
  const needs = new Map();
  const add = (id, text, n) => needs.set(id, [...needs.get(id) ?? [], { text, n }]);
  for (const q of QUESTS) {
    if (!traderMet(save, q.trader) || !['active', 'available'].includes(questStatus(save, q))) continue;
    for (const o of q.objectives) {
      const text = `任務「${q.title}」`;
      if (fromStash(o)) add(o.item, text, objNeed(o));
      if (o.type === 'custom') for (const id of [o.weapon, ...(o.parts ?? []).flatMap(partItems)].filter(Boolean)) add(id, text, 1);
    }
  }
  for (const { text, cost } of nextUpgrades(save)) for (const [id, n] of cost.items ?? []) add(id, text, n);
  return needs;
}

/** 這件物品的用途清單，沒有用途回傳 null。用過的醫療包不能交付，不算 */
export const needsOf = (needs, item) => (kitOpened(item) ? null : needs?.get(item.id) ?? null);
