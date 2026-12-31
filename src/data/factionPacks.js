/**
 * 各陣營的背包池：FACTION_PACKS[陣營] = [[背包 id, 權重], ...]。常見背包互相共用，每個陣營再加一個招牌。
 *   拾荒者 拾荒背簍；劫掠民 劫掠皮囊；黑商 走私夾層包；獵巫者 審判官公事箱；格森斯獵團 樺皮弓袋；曼斯頓正規軍 行軍背架
 * 背不背、背多大由機率表決定（items.js 的 ENEMY_PACKS、difficulty.js 的 packs），這裡只把抽到的換成自己陣營同級距的款式。
 * 沒列的陣營（傭兵）照機率表原樣。
 */
import { packCells } from './items.js';

export const FACTION_PACKS = {
  wanderer: [['bag_pouch', 5], ['bag_satchel', 3], ['bag_basket', 4], ['bag_twin', 3], ['bag_plunder', 1]],
  raider: [['bag_pouch', 4], ['bag_vest', 4], ['bag_plunder', 4], ['bag_twin', 3], ['bag_small', 3]],
  merchant: [['bag_satchel', 1], ['bag_courier', 1], ['bag_smuggler', 5], ['bag_mid', 3], ['bag_large', 1]],
  witch: [['bag_case', 4], ['bag_small', 4], ['bag_courier', 3], ['bag_mid', 1], ['bag_march', 1]],
  regular: [['bag_small', 1], ['bag_mid', 1], ['bag_march', 5], ['bag_large', 3]],
  tribe: [['bag_bow', 4], ['bag_small', 3], ['bag_hunter', 3], ['bag_hauler', 1]],
};

const STEPS = [20, 30, 38]; // 大小級距的上限（格數），超過最後一個的算最大級
const stepOf = (id) => { const n = packCells({ id }), i = STEPS.findIndex((max) => n <= max); return i < 0 ? STEPS.length : i; };

/** 把抽到的背包 id 換成陣營自己同級距的一個；沒有那一級就用小一點的，再沒有才用自己最小的 */
export function factionPack(faction, id) {
  const pool = FACTION_PACKS[faction];
  if (!pool) return id;
  const steps = pool.map(([p]) => stepOf(p)), lower = steps.filter((s) => s <= stepOf(id));
  const step = lower.length ? Math.max(...lower) : Math.min(...steps);
  const fits = pool.filter((_, i) => steps[i] === step);
  let r = Math.random() * fits.reduce((s, [, w]) => s + w, 0);
  return (fits.find(([, w]) => (r -= w) < 0) ?? fits[0])[0];
}
