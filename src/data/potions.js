/**
 * 藥水：喝下去才生效，一瓶用一次，沒有冷卻。由 items.js 併進 ITEMS，喝的過程在 game/potionUse.js。
 *   potion.drink   喝完要幾秒，途中中斷不會消耗
 *   potion.status  喝完得到的狀態（status.js），效果、持續時間與顏色都在那裡。同一種再喝只重設時間
 *   potion.heals   只用來補血，血滿時不能喝
 * noShop 的商店不賣，只能撿到或製作（recipes.js）。
 */
export const POTIONS = {
  potion_revive: { name: '復生靈藥', value: 8000, rarity: 5, size: [1, 1], noShop: true, potion: { drink: 1, status: 'revive', heals: true }, desc: '瓶底沉著一點紅光，搖一搖會亮起來。' },
  potion_regen:  { name: '緩癒藥水', value: 2500, rarity: 3, size: [1, 1], potion: { drink: 1, status: 'regen' }, desc: '濃稠的草藥汁，喝下去整個胃都是暖的。' },
  potion_iron:   { name: '鐵膚藥水', value: 3000, rarity: 4, size: [1, 1], potion: { drink: 1, status: 'ironskin' }, desc: '嚐起來像舔過一把舊劍，皮膚會微微發麻。' },
  potion_haste:  { name: '疾行藥水', value: 1800, rarity: 3, size: [1, 1], potion: { drink: 1, status: 'haste' }, desc: '驛站信差私下流傳的配方，酸得讓人想跑。' },
  potion_focus:  { name: '凝神藥水', value: 2500, rarity: 3, size: [1, 1], potion: { drink: 1, status: 'focus' }, desc: '冰涼的藍色藥水，喝完耳邊會安靜下來。' },
};
