/**
 * 彈藥。火器分四種口徑，每種口徑穿甲 0～6 各一種；弓用箭矢、弩用弩矢。
 *   small 小鉛丸：手槍        ball 鉛丸：單發裝填的長槍
 *   long  長彈：連發步槍      shot 霰彈：散彈槍
 * 物品 id 是「口徑＋等級字尾」，穿甲 2 沒有字尾，是這種口徑的預設彈藥（武器的 ammo 欄位填它）。
 *
 * AMMO 的欄位（併進 items.js 的 ITEMS）：
 *   value 每發價值；ammo.group 口徑；ammo.pen 穿甲 0～6
 *   ammo.dmg 傷害倍率；ammo.pellets 彈丸數倍率（總傷害不變）；ammo.spread 散佈倍率、spreadAdd 再加多少弧度
 */

/** 穿甲 → 物品 id 的字尾、名稱、鉛丸的單價、傷害倍率 */
export const GUN_GRADES = [
  { suffix: '_soft', prefix: '軟鉛', value: 4, dmg: 1.3 },
  { suffix: '_heavy', prefix: '重鉛', value: 5, dmg: 1.2 },
  { suffix: '', prefix: '', value: 6 },
  { suffix: '_hard', prefix: '硬鉛', value: 10, dmg: 0.93 },
  { suffix: '_ap', prefix: '鐵芯', value: 16, dmg: 0.85 },
  { suffix: '_steel', prefix: '鋼芯', value: 67, dmg: 0.8 },
  { suffix: '_breach', prefix: '破甲', value: 178, dmg: 0.7 },
];

/** 火器口徑：name 預設彈藥的名稱、noun 加上等級後的名稱、cost 單價倍率 */
export const CALIBERS = {
  small: { name: '小鉛丸', noun: '小丸', cost: 0.7 },
  ball: { name: '鉛丸', noun: '丸', cost: 1 },
  long: { name: '長彈', noun: '長彈', cost: 1.3 },
  shot: { name: '霰彈', noun: '霰彈', cost: 1 },
};
export const CALIBER_IDS = Object.keys(CALIBERS);

/** 四種口徑同一級的彈藥 id，例如 gunAmmo('_ap') */
export const gunAmmo = (suffix = '') => CALIBER_IDS.map((c) => c + suffix);

const item = (name, value, ammo) => ({ name, cat: 'ammo', value, stack: 40, ammo });

export const AMMO = {
  ...Object.fromEntries(CALIBER_IDS.flatMap((group) => GUN_GRADES.map(({ suffix, prefix, value, dmg }, pen) => {
    const { name, noun, cost } = CALIBERS[group];
    return [group + suffix, item(prefix ? prefix + noun : name, Math.round(value * cost), { group, pen, ...(dmg && { dmg }) })];
  }))),
  // 穿甲 1 的霰彈不加傷害，改成彈丸更多、散得更開
  shot_heavy: item('密集霰彈', 5, { group: 'shot', pen: 1, pellets: 1.5, spread: 1.4, spreadAdd: 0.02 }),

  arrow: item('獵箭', 4, { group: 'arrow', pen: 2 }),
  arrow_broad: item('寬頭箭', 7, { group: 'arrow', pen: 1, dmg: 1.25 }),
  arrow_bodkin: item('錐頭箭', 12, { group: 'arrow', pen: 4, dmg: 0.9 }),
  arrow_steel: item('鋼錐箭', 58, { group: 'arrow', pen: 5, dmg: 0.85 }),
  bolt: item('鐵頭弩矢', 5, { group: 'bolt', pen: 3 }),
  bolt_bodkin: item('錐頭弩矢', 14, { group: 'bolt', pen: 4, dmg: 0.95 }),
  bolt_ap: item('鋼錐弩矢', 58, { group: 'bolt', pen: 5, dmg: 0.9 }),
  bolt_broad: item('寬刃弩矢', 8, { group: 'bolt', pen: 1, dmg: 1.25 }),
  bolt_breach: item('破甲弩矢', 142, { group: 'bolt', pen: 6, dmg: 0.8 }),
};

/** 穿甲 0～6 → 顯示用的稀有度顏色（items.js 的 RARITY）：0 和 1 同色，5 紅、6 橘 */
export const PEN_RARITY = [1, 1, 2, 3, 4, 6, 5];

/** 掉落表裡的「自己武器用的彈藥」：敵人身上會換成他手上武器的口徑，近戰敵人隨機一種 */
export const OWN_AMMO = 'ammo:own';
