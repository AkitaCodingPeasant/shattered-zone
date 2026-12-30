/**
 * 費用 { money 錢, items 材料 [[物品 id, 數量]] }，兩種可以只填一種。擴建設施與以物易物共用。
 * 材料從倉庫 stash 扣，容器裡的也算。
 */
export const canPay = (save, stash, { money = 0, items = [] }) => save.money >= money && items.every(([id, n]) => stash.count(id) >= n);

/** 付款；付不起就什麼都不扣，回傳 false */
export function payCost(save, stash, cost) {
  if (!canPay(save, stash, cost)) return false;
  save.money -= cost.money ?? 0;
  for (const [id, n] of cost.items ?? []) stash.consume(id, n);
  return true;
}
