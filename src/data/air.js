/**
 * 艾爾的招式時間（秒），目前只有動作用得到，戰鬥還沒做。
 *
 * AIR_BLINK：踏空閃避。time 爆發位移多久，end 站穩。
 * AIR_SLASH：瞬斬。hit 壓低身體到出劍，dash 衝刺多久，end 整招結束。
 * AIR_CHAIN：折光連斬。hits 三刀各自出劍的時間（第三刀慢半拍），dash、end 同上。
 * AIR_PALM：掌前衝擊。AIR_PIERCE：貫穿衝擊。hit 放出衝擊的時間，end 整招結束。
 * AIR_DRINK：喝藥水。grab 從腰間取下瓶子，sip 瓶口到嘴邊，toss 把空瓶甩掉，end 結束。
 * AIR_SPENT：魔力見底，以劍撐地喘氣。down 撐住地面，end 結束。
 */
export const AIR_BLINK = { time: 0.16, end: 0.42 };
export const AIR_SLASH = { hit: 0.25, dash: 0.16, end: 0.85 };
export const AIR_CHAIN = { hits: [0.25, 0.68, 1.36], dash: 0.16, end: 2.05 };
export const AIR_PALM = { hit: 0.32, end: 0.85 };
export const AIR_PIERCE = { hit: 0.5, end: 1.15 };
export const AIR_DRINK = { grab: 0.22, sip: 0.45, toss: 0.95, end: 1.2 };
export const AIR_SPENT = { down: 0.3, end: 1.5 };
