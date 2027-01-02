import { ITEMS, rarityOf } from './items.js';
import { FACTION_ARMOR } from './factionArmor.js';
import { FACTION_WEAPONS } from './factionWeapons.js';
import { FACTION_PACKS } from './factionPacks.js';

/**
 * 黑市：賽伊的隨機貨架。行為在 core/blackMarket.js，目前的貨存在 save.progress.market。
 *   MARKET_TRADER  由哪位商人經營
 *   MARKET_TURN    打完一局，從還沒賣掉的貨裡隨機換掉幾件（賣掉的空位也會補滿）
 *   MARKET_FEE     花錢全部換新的第一次價格，同一局之間每次加倍，打完一局後重算
 *   MARKET_SLOTS   每一類 { n 固定幾件, mul 價格是物品價值的幾倍, pool [[物品 id, 一份幾個]] }，同一批不會有重複的物品
 *   MARKET_FINE_LEVEL  名匠裝備需要的信任等級，還不到時那幾格放精工裝備、照精工的倍率賣
 * 不會出現：Boss 遺物、神工、傳世、紫色配件、鑰匙、復生靈藥、穿甲 6 的彈藥。
 * mul 不能低於收購價（雜物與配件是價值的 0.75 倍），不然換來轉賣會賺錢。
 */
export const MARKET_TRADER = 'sai';
export const MARKET_TURN = 10;
export const MARKET_FEE = 2000;
export const MARKET_FINE_LEVEL = 2;

const MERCHANT_GOODS = new Set([
  ...Object.values(FACTION_WEAPONS.merchant).flat().map(([id]) => id),
  ...Object.values(FACTION_ARMOR.merchant).flat(),
  ...FACTION_PACKS.merchant.map(([id]) => id),
]);
const one = (ids) => ids.map((id) => [id, 1]);
const all = Object.keys(ITEMS);
const gear = all.filter((id) => {
  const d = ITEMS[id];
  return (d.weapon || d.armor || d.pack) && !d.boss && (!d.noShop || MERCHANT_GOODS.has(id));
});
const ammo = (pen, qty) => all.filter((id) => ITEMS[id].ammo?.pen === pen).map((id) => [id, qty]);

export const MARKET_SLOTS = {
  material: { n: 8, mul: 3, pool: [
    ['gears', 2], ['springs', 2], ['blank_silver', 2], ['lock_core', 1], ['tool_wrench', 1], ['tool_saw', 1], ['tool_caliper', 1], ['copperpot', 1],
    ['toolkit', 1], ['doctor_bag', 1], ['powder_keg', 1], ['rune_ink', 1], ['amber', 1], ['ruby', 1], ['mithril_bar', 1],
  ] },
  mod: { n: 9, mul: 2, pool: one(all.filter((id) => ITEMS[id].mod && rarityOf(ITEMS[id]) === 3)) },
  gear: { n: 8, mul: 2, pool: one(gear.filter((id) => rarityOf(ITEMS[id]) === 3 || (rarityOf(ITEMS[id]) === 2 && MERCHANT_GOODS.has(id)))) },
  supply: { n: 3, mul: 2, pool: [...ammo(4, 20), ...ammo(5, 10), ['potion_regen', 1], ['potion_iron', 1], ['potion_haste', 1], ['potion_focus', 1]] },
  fine: { n: 2, mul: 4, pool: one(gear.filter((id) => rarityOf(ITEMS[id]) === 4)) },
};
