/**
 * 商人：每個商人賣自己類別的貨（無限量），收購什麼都收。
 *   自家類別：收購價 = 物品價值（全價）；其他類別：乘上 SELL_OFF（打折）。
 *   買價 = 物品價值 × BUY_MUL。
 * 物品歸哪個商人由 homeTrader() 依類別決定；Boss 遺物、5 級（傳世）、紫色配件、任務物品不上架，任務物品也不能賣（canSell）。
 * 貨架數量：彈藥一份 AMMO_QTY 發（穿甲 4 以上 AMMO_QTY_AP 發），其他一次一件。
 */
import { ITEMS, makeItem, rarityOf, usesLeft } from './items.js';
import { MODS } from './mods.js';

export const BUY_MUL = 1.5;   // 買價倍率
export const SELL_OFF = 0.6;  // 非自家類別的收購折扣
const AMMO_QTY = 20, AMMO_QTY_AP = 10;

/**
 * 商人清單（分頁順序）。person 店主名字、greetings 每次拜訪隨機說一句；
 * groups：貨架分區 [標題, 判斷物品 id 的函式]。任務在 quests.js（依 trader 欄位對應）。
 */
export const TRADERS = [
  {
    id: 'grocer', name: '雜貨商人', person: '瑪塔嬸', desc: '盔甲、背包、容器、醫療用品；雜物在這裡賣最好',
    greetings: ['「又是你啊。鞋底的泥先在門口蹭一蹭。」', '「吃過沒有？沒吃也別在我店裡吃，油會沾到貨上。」',
      '「今天的貨不多，那些劫掠民把北邊的路都堵了。」', '「活著回來就好。來，看看要什麼。」'],
    groups: [['盔甲', (d) => d.armor && d.armor.slot === 'body'], ['頭盔', (d) => d.armor && d.armor.slot !== 'body'],
      ['背包', (d) => d.pack], ['容器', (d) => d.box], ['醫療', (d) => d.cat === 'med']],
  },
  {
    id: 'guild', name: '獵巫公會', person: '審判官赫爾曼', desc: '火器、弓弩、彈藥與遠程配件',
    greetings: ['「說重點。」', '「你的武器保養得不錯。至少這點像個人樣。」',
      '「街上又多了三具屍體。不是劫掠民就是狂信派——都一樣。」', '「公會的錢不是白給的。你知道規矩。」'],
    groups: [['武器', (d) => d.weapon], ['彈藥', (d) => d.ammo], ['配件', (d) => d.mod]],
  },
  {
    id: 'black', name: '黑市商人', person: '灰鴉', desc: '近戰武器、符文、刻印與近戰配件',
    greetings: ['「……你身上有血的味道。生意不錯？」', '「坐。今天不賣便宜貨。」',
      '「我的人說，你在城東很活躍。很好。」', '「別碰櫃檯上的東西。那些已經有買主了。」'],
    groups: [['武器', (d) => d.weapon], ['符文', (d) => d.rune], ['刻印', (d) => d.engrave], ['配件', (d) => d.mod]],
  },
];
export const TRADER = Object.fromEntries(TRADERS.map((t) => [t.id, t]));

const isMelee = (weaponId) => ITEMS[weaponId].weapon.kind === 'melee';

/** 物品的自家商人 id */
export function homeTrader(id) {
  const d = ITEMS[id];
  if (d.weapon) return isMelee(id) ? 'black' : 'guild';
  if (d.ammo) return 'guild';
  if (d.rune || d.engrave) return 'black';
  if (d.mod) return MODS[d.mod].weapons.some((w) => !isMelee(w)) ? 'guild' : 'black';
  return 'grocer'; // 盔甲、背包、容器、醫療、雜物
}

/** 裝著東西的容器：要先清空才能賣 */
export const isFilledBox = (it) => !!ITEMS[it.id].box && !!it.contents?.length;

/** 任務物品與 Demo 護符不能賣，裝有這些物品的背包亦同；容器要清空才能賣。 */
export const canSell = (it) => !isFilledBox(it) && !ITEMS[it.id].quest && !ITEMS[it.id].demoOnly && !(it.contents || []).some((c) => !canSell(c));

/** 商人 traderId 收購 id 的倍率 */
export const sellRate = (traderId, id) => (homeTrader(id) === traderId ? 1 : SELL_OFF);

/** 賣給商人的價格（武器配件、背包內容物各自依類別算） */
export function sellValue(traderId, it) {
  if (!it) return 0;
  const d = ITEMS[it.id];
  let v = d.value * it.qty;
  if (d.armor) v *= Math.max(0.2, (it.dur ?? d.armor.dur) / d.armor.dur); // 盔甲依耐久折價（同 itemValue）
  v *= usesLeft(it) * sellRate(traderId, it.id);
  if (it.mods) for (const m of Object.values(it.mods)) if (m) v += ITEMS[m.id].value * sellRate(traderId, m.id);
  if (it.contents) for (const c of it.contents) v += sellValue(traderId, c);
  return Math.round(v);
}

/** 貨架：[{ title, items: [{ id, qty }] }] */
const STOCK = new Map();
export function traderStock(traderId) {
  if (STOCK.has(traderId)) return STOCK.get(traderId);
  const t = TRADER[traderId];
  const ids = Object.keys(ITEMS).filter((id) => !ITEMS[id].boss && !ITEMS[id].noShop && !ITEMS[id].quest && rarityOf(ITEMS[id]) !== 5 && !(ITEMS[id].mod && ITEMS[id].rarity >= 4) && homeTrader(id) === traderId);
  const groups = t.groups.map(([title, test]) => ({
    title,
    items: ids.filter((id) => test(ITEMS[id])).sort((a, b) => ITEMS[a].value - ITEMS[b].value).map((id) => {
      const a = ITEMS[id].ammo;
      return { id, qty: a ? (a.pen >= 4 ? AMMO_QTY_AP : AMMO_QTY) : 1 };
    }),
  })).filter((g) => g.items.length);
  STOCK.set(traderId, groups);
  return groups;
}
export const buyPrice = (s) => Math.round(ITEMS[s.id].value * s.qty * BUY_MUL);
/** 買下來的物品實例 */
export const buyItem = (s) => makeItem(s.id, s.qty);
