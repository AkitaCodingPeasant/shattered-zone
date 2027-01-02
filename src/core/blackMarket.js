import { ITEMS } from '../data/items.js';
import { MARKET_FEE, MARKET_FINE_LEVEL, MARKET_SLOTS, MARKET_TRADER, MARKET_TURN } from '../data/blackMarket.js';
import { trustOf } from './progress.js';

/**
 * 黑市的進貨、刷新與購買（資料見 data/blackMarket.js）。
 * 存在 save.progress.market = { items: [{ slot 哪一類, id, sold 賣掉了 }], paid 這一局之間花錢換過幾次 }，第一次打開黑市時建立。
 */
const ids = (slot) => MARKET_SLOTS[slot].pool.map(([id]) => id);
const pick = (list) => list[Math.floor(Math.random() * list.length)];

/** 補滿每一類的空位；gone 是剛換掉的物品，貨夠的話不會馬上又出現 */
function fill(save, gone = []) {
  const { items } = save.progress.market;
  for (const [slot, { n }] of Object.entries(MARKET_SLOTS)) {
    const from = slot === 'fine' && trustOf(save, MARKET_TRADER).level < MARKET_FINE_LEVEL ? 'gear' : slot;
    while (items.filter((x) => x.slot === slot).length < n) {
      const free = ids(from).filter((id) => !items.some((x) => x.id === id)), fresh = free.filter((id) => !gone.includes(id));
      if (!free.length) break;
      items.push({ slot, id: pick(fresh.length ? fresh : free) });
    }
  }
}

/** 黑市目前的貨；第一次打開，或有物品已經不賣了就補貨。有變動時 changed 是 true，要存檔 */
export function openMarket(save) {
  const market = save.progress.market ??= { items: [], paid: 0 }, before = market.items.length;
  market.items = market.items.filter(({ slot, id }) => MARKET_SLOTS[slot] && (ids(slot).includes(id) || (slot === 'fine' && ids('gear').includes(id))));
  const kept = market.items.length;
  fill(save);
  return { items: market.items, changed: kept !== before || market.items.length !== kept };
}

/** 一件貨的內容，格式同 traders.js 的 traderStock()，另外帶 price */
export function marketStock({ slot, id }) {
  const kind = ids(slot).includes(id) ? slot : 'gear'; // 名匠的位子放著精工裝備
  const [, qty] = MARKET_SLOTS[kind].pool.find(([x]) => x === id);
  return { id, qty, market: true, price: Math.round(ITEMS[id].value * qty * MARKET_SLOTS[kind].mul) };
}

/** 同 progress.js 的 offerOf()：每件只賣一份 */
export function marketOffer(save, id) {
  const it = save.progress.market?.items.find((x) => x.id === id);
  return it && !it.sold ? { ok: true, left: 1, tag: '', why: '' } : { ok: false, left: 0, tag: '售完', why: '已售完' };
}
export function marketSold(save, id) { save.progress.market.items.find((x) => x.id === id).sold = true; }

/** 打完一局：補滿賣掉的，再隨機換掉 MARKET_TURN 件，刷新價格重算 */
export function turnMarket(save) {
  const { market } = save.progress;
  if (!market) return;
  const left = market.items.filter((x) => !x.sold), gone = market.items.filter((x) => x.sold);
  for (let i = 0; i < MARKET_TURN && left.length; i++) gone.push(...left.splice(Math.floor(Math.random() * left.length), 1));
  market.items = left;
  market.paid = 0;
  fill(save, gone.map((x) => x.id));
}

export const marketFee = (save) => MARKET_FEE * 2 ** (save.progress.market?.paid ?? 0);

/** 花錢全部換新；錢不夠回傳 false */
export function refreshMarket(save) {
  const fee = marketFee(save), { market } = save.progress;
  if (save.money < fee) return false;
  save.money -= fee;
  const gone = market.items.map((x) => x.id);
  market.items = [];
  market.paid++;
  fill(save, gone);
  return true;
}
