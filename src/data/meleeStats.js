/**
 * 近戰連段的數值，一段一行。姿勢（關鍵影格）在 meleeAttacks.js，依段數一一對應。
 * 可用武器調整工具（/weapons.html）修改；工具靠「武器 id: [」和一段一行的格式找位置，不要改排版。
 *
 *  damage 傷害、range 距離（公尺）、arc 扇形角度（弧度）或 width 直線寬度（公尺）、pierce 貫穿
 *  windup 前搖秒數、recover 收招秒數、chainAt 收招進行到多少比例可以接下一段（不填用 combatRules.js 的 CHAIN_AT）
 *  lunge 突進距離、knock 擊退距離、stagger 硬直秒數、heavy 重擊、bleed 命中流血、blunt 鈍器（打不穿盔甲時傷害扣得比較少，見 armor.js 的 penMul；沒填就是利器）
 *  alt 副攻擊（按 Q，見 items.js 的 alt）：對 Boss 只有傷害，不擊退也不硬直。另外有自己的 pen 穿甲、
 *    cooldown 收招後多久才能再用、noise 聲音距離（沒填用武器的）、backstab 背刺倍率（沒填就沒有背刺）、
 *    glyph 技能格的圖示、fixed 數值不受配件影響。近戰武器用哪一種見 MELEE_ALT，依武器自己的連段推算：
 *    ofFirst 傷害是第一段的幾倍、ofHeavy 以最後一段為底而且傷害是它的幾倍、penAdd 武器穿甲再加多少
 *  dash 突進：lunge 這段路在幾秒內衝完，貫穿路上的敵人，每人只中一次；
 *    missRecover 整段都沒打中時的收招秒數。Boss 的擊退同樣以 BOSS_KNOCK 為限
 *  chop、bash 只影響特效，Boss 的招式資料也用：chop 是下劈（沒有揮動的刀光），bash 是盾擊或拳頭（命中是震波，沒有斬痕）
 *  slam 被這一擊打退時撞上牆、柱子或掩體，暈眩幾秒（Boss 不受影響，擊退也以 raid.js 的 BOSS_KNOCK 為限）
 */
export const MELEE_STATS = {
  // 長劍
  longsword: [
    { name: '橫斬', damage: 34, range: 2.3, arc: 1.9, windup: 0.16, recover: 0.24, lunge: 0.32, knock: 0.42, stagger: 0.19 },
    { name: '直刺', damage: 38, range: 2.8, width: 0.5, windup: 0.2, recover: 0.32, lunge: 0.52, knock: 0.48, stagger: 0.21 },
    { name: '下劈', damage: 60, range: 2.4, arc: 0.95, windup: 0.35, recover: 0.53, chainAt: 0.78, lunge: 0.38, knock: 0.85, stagger: 0.34, heavy: true },
  ],
  // 長槍
  spear: [
    { name: '踏步貫刺', damage: 52, range: 3.4, width: 0.55, pierce: true, windup: 0.28, recover: 0.45, chainAt: 0.58, lunge: 0.68, knock: 0.8, stagger: 0.3 },
  ],
  // 長槍類火器的副攻擊：槍托
  butt: [
    { name: '槍托', damage: 20, pen: 1, range: 1.5, arc: 1.7, windup: 0.2, recover: 0.35, chainAt: 1, cooldown: 1.5, lunge: 0.25, knock: 1.2, stagger: 0.4, noise: 5, blunt: true, alt: true, glyph: 'butt' },
  ],
  // 弩的副攻擊：用弩身推開，傷害比槍托低
  shove: [
    { name: '推擊', damage: 10, pen: 1, range: 1.5, arc: 1.7, windup: 0.2, recover: 0.35, chainAt: 1, cooldown: 1.5, lunge: 0.25, knock: 1.2, stagger: 0.4, noise: 5, blunt: true, alt: true, glyph: 'shove' },
  ],
  // 刺刀：裝在槍口，取代槍托
  bayonet: [
    { name: '刺刀', damage: 30, pen: 3, range: 2.2, width: 0.5, windup: 0.25, recover: 0.35, chainAt: 1, cooldown: 0, lunge: 0.5, knock: 0.4, stagger: 0.2, noise: 5, backstab: 1.5, alt: true, glyph: 'bayonet' },
  ],
  // 劍類的副攻擊：把人踢開
  kick: [
    { name: '踢擊', damage: 12, pen: 1, range: 1.4, arc: 1.22, windup: 0.15, recover: 0.3, chainAt: 1, cooldown: 1.5, lunge: 0.25, knock: 1.5, stagger: 0.45, blunt: true, alt: true, fixed: true, glyph: 'kick' },
  ],
  // 長柄類的副攻擊：用桿身橫掃
  sweep: [
    { name: '橫掃', ofFirst: 0.55, pen: 2, range: 2.6, arc: 2.79, windup: 0.3, recover: 0.45, chainAt: 1, cooldown: 2, lunge: 0.3, knock: 1, stagger: 0.3, blunt: true, alt: true, glyph: 'sweep' },
  ],
  // 鎚斧類的副攻擊：蓄力重擊，範圍與動作同連段的最後一段
  crush: [
    { name: '蓄力重擊', ofHeavy: 1.4, penAdd: 1, windup: 0.8, recover: 0.6, chainAt: 1, cooldown: 2.5, knock: 0.6, stagger: 0.8, alt: true, glyph: 'crush' },
  ],
  // 短刀（第一段也是杭特槍托推擊的底）
  dagger: [
    { name: '低身切入', damage: 22, range: 1.6, arc: 1.3, windup: 0.1, recover: 0.17, lunge: 0.27, knock: 0.25, stagger: 0.15 },
    { name: '反手回切', damage: 23, range: 1.65, arc: 1.4, windup: 0.09, recover: 0.17, lunge: 0.24, knock: 0.28, stagger: 0.16 },
    { name: '跨步突刺', damage: 33, range: 1.8, width: 0.55, windup: 0.16, recover: 0.32, chainAt: 0.62, lunge: 0.46, knock: 0.6, stagger: 0.26, heavy: true },
  ],
  // 大劍：長劍放大，重、慢、搆得遠
  greatsword: [
    { name: '橫斬', damage: 48, range: 2.8, arc: 1.9, windup: 0.22, recover: 0.34, lunge: 0.32, knock: 0.59, stagger: 0.27 },
    { name: '直刺', damage: 53, range: 3.3, width: 0.5, windup: 0.28, recover: 0.45, lunge: 0.52, knock: 0.67, stagger: 0.29 },
    { name: '下劈', damage: 84, range: 2.9, arc: 0.95, windup: 0.49, recover: 0.74, chainAt: 0.78, lunge: 0.38, knock: 1.19, stagger: 0.48, heavy: true },
  ],
  // 軍刀：長劍縮小，快、橫斬更寬、命中流血
  saber: [
    { name: '橫斬', damage: 27, range: 2.3, arc: 2.3, windup: 0.13, recover: 0.19, lunge: 0.32, knock: 0.42, stagger: 0.19, bleed: true },
    { name: '直刺', damage: 30, range: 2.4, width: 0.5, windup: 0.16, recover: 0.26, lunge: 0.52, knock: 0.48, stagger: 0.21, bleed: true },
    { name: '下劈', damage: 48, range: 2.4, arc: 0.95, windup: 0.28, recover: 0.42, chainAt: 0.78, lunge: 0.38, knock: 0.85, stagger: 0.34, heavy: true, bleed: true },
  ],
  // 長柄斧：長槍的刺，加上一記慢而重的劈砍
  poleaxe: [
    { name: '踏步貫刺', damage: 46, range: 3.4, width: 0.55, pierce: true, windup: 0.28, recover: 0.45, chainAt: 0.58, lunge: 0.68, knock: 0.8, stagger: 0.3 },
    { name: '舉斧劈', damage: 85, range: 3, arc: 0.8, windup: 0.45, recover: 0.7, chainAt: 0.8, lunge: 0.45, knock: 1.1, stagger: 0.45, heavy: true },
  ],
  // 獵豬矛：短一點的長槍，兩段快速連刺
  boarspear: [
    { name: '連刺', damage: 42, range: 2.9, width: 0.55, pierce: true, windup: 0.2, recover: 0.3, chainAt: 0.58, lunge: 0.5, knock: 0.8, stagger: 0.3 },
    { name: '連刺', damage: 42, range: 2.9, width: 0.55, pierce: true, windup: 0.2, recover: 0.3, chainAt: 0.58, lunge: 0.5, knock: 0.8, stagger: 0.3 },
  ],
  // 破甲錐：傷害低、範圍窄
  stiletto: [
    { name: '低身切入', damage: 18, range: 1.6, arc: 0.91, windup: 0.1, recover: 0.17, lunge: 0.27, knock: 0.25, stagger: 0.15 },
    { name: '反手回切', damage: 18, range: 1.65, arc: 0.98, windup: 0.09, recover: 0.17, lunge: 0.24, knock: 0.28, stagger: 0.16 },
    { name: '跨步突刺', damage: 26, range: 1.8, width: 0.39, windup: 0.16, recover: 0.32, chainAt: 0.62, lunge: 0.46, knock: 0.6, stagger: 0.26, heavy: true },
  ],
  // 騎士長劍：長劍的每段傷害 ×1.3
  knightsword: [
    { name: '橫斬', damage: 44, range: 2.3, arc: 1.9, windup: 0.16, recover: 0.24, lunge: 0.32, knock: 0.42, stagger: 0.19 },
    { name: '直刺', damage: 49, range: 2.8, width: 0.5, windup: 0.2, recover: 0.32, lunge: 0.52, knock: 0.48, stagger: 0.21 },
    { name: '下劈', damage: 78, range: 2.4, arc: 0.95, windup: 0.35, recover: 0.53, chainAt: 0.78, lunge: 0.38, knock: 0.85, stagger: 0.34, heavy: true },
  ],
  // 聖劍．豔陽（開發者武器）：長劍的節奏、大劍的距離，每段傷害 100
  sun_sword: [
    { name: '橫斬', damage: 100, range: 2.8, arc: 1.9, windup: 0.16, recover: 0.24, lunge: 0.32, knock: 0.59, stagger: 0.27 },
    { name: '直刺', damage: 100, range: 3.3, width: 0.5, windup: 0.2, recover: 0.32, lunge: 0.52, knock: 0.67, stagger: 0.29 },
    { name: '下劈', damage: 100, range: 2.9, arc: 0.95, windup: 0.35, recover: 0.53, chainAt: 0.78, lunge: 0.38, knock: 1.19, stagger: 0.48, heavy: true },
  ],
  // 短柄斧
  hatchet: [
    { name: '劈砍', damage: 40, range: 1.5, arc: 1.2, windup: 0.22, recover: 0.32, lunge: 0.25, knock: 0.45, stagger: 0.22 },
    { name: '重劈', damage: 52, range: 1.5, arc: 0.9, windup: 0.3, recover: 0.42, chainAt: 0.7, lunge: 0.35, knock: 0.8, stagger: 0.32, heavy: true },
  ],
  // 草叉
  pitchfork: [
    { name: '叉刺', damage: 36, range: 3.4, width: 0.85, windup: 0.28, recover: 0.45, chainAt: 0.58, lunge: 0.68, knock: 0.7, stagger: 0.3 },
  ],
  // 刺劍
  rapier: [
    { name: '快刺', damage: 28, range: 2.9, width: 0.3, windup: 0.12, recover: 0.2, lunge: 0.4, knock: 0.2, stagger: 0.12 },
    { name: '追刺', damage: 28, range: 2.9, width: 0.3, windup: 0.12, recover: 0.2, lunge: 0.4, knock: 0.2, stagger: 0.12 },
    { name: '弓步刺', damage: 44, range: 3.1, width: 0.3, windup: 0.2, recover: 0.36, chainAt: 0.7, lunge: 0.7, knock: 0.35, stagger: 0.2, heavy: true },
  ],
  // 戰鎚
  warhammer: [
    { name: '橫鎚', damage: 48, range: 1.9, arc: 1.5, windup: 0.24, recover: 0.34, lunge: 0.32, knock: 0.7, stagger: 0.32, blunt: true },
    { name: '砸落', damage: 72, range: 1.9, arc: 0.95, windup: 0.36, recover: 0.5, chainAt: 0.78, lunge: 0.38, knock: 1.2, stagger: 0.54, heavy: true, blunt: true },
  ],
  // 破門戰鎚（奧德溫的遺物）
  gate_hammer: [
    { name: '橫鎚', damage: 58, range: 2.3, arc: 1.5, windup: 0.28, recover: 0.4, lunge: 0.32, knock: 0.8, stagger: 0.36, blunt: true },
    { name: '砸落', damage: 90, range: 2.3, arc: 0.95, windup: 0.42, recover: 0.6, chainAt: 0.78, lunge: 0.38, knock: 1.2, stagger: 0.6, heavy: true, blunt: true },
  ],
  // 破門戰鎚的內建刻印（Q），不在連段裡
  gate_smash: [
    { name: '破門重砸', damage: 90, range: 2.3, arc: 0.95, windup: 0.42, recover: 0.6, chainAt: 0.78, lunge: 0.38, knock: 2.6, stagger: 0.6, slam: 1.2, heavy: true, blunt: true },
  ],
  // 蒼鷺長矛（艾德蒙的遺物）
  heron_spear: [
    { name: '貫刺', damage: 56, range: 3.6, width: 0.55, pierce: true, windup: 0.28, recover: 0.45, chainAt: 0.58, lunge: 0.68, knock: 0.8, stagger: 0.3 },
  ],
  // 蒼鷺長矛的內建刻印（Q），不在連段裡
  heron_dash: [
    { name: '突進貫刺', damage: 85, range: 2.8, width: 0.7, pierce: true, windup: 0.2, recover: 0.5, missRecover: 0.9, chainAt: 1, lunge: 4.5, dash: 0.3, knock: 1.5, stagger: 0.45, heavy: true },
  ],
  // 葉刃長矛：最長，命中流血
  leafspear: [
    { name: '踏步貫刺', damage: 52, range: 3.8, width: 0.5, pierce: true, windup: 0.32, recover: 0.5, chainAt: 0.58, lunge: 0.68, knock: 0.8, stagger: 0.3, bleed: true },
  ],
  // 骨柄獵刀：比剝皮刀長，稍慢，每段流血
  hornknife: [
    { name: '低身切入', damage: 25, range: 1.75, arc: 1.3, windup: 0.12, recover: 0.19, lunge: 0.27, knock: 0.25, stagger: 0.15, bleed: true },
    { name: '反手回切', damage: 26, range: 1.8, arc: 1.4, windup: 0.11, recover: 0.19, lunge: 0.24, knock: 0.28, stagger: 0.16, bleed: true },
    { name: '跨步突刺', damage: 37, range: 2, width: 0.55, windup: 0.18, recover: 0.34, chainAt: 0.62, lunge: 0.46, knock: 0.6, stagger: 0.26, heavy: true, bleed: true },
  ],
  // 剝皮刀：每段流血
  skinner: [
    { name: '低身切入', damage: 22, range: 1.6, arc: 1.3, windup: 0.1, recover: 0.17, lunge: 0.27, knock: 0.25, stagger: 0.15, bleed: true },
    { name: '反手回切', damage: 23, range: 1.65, arc: 1.4, windup: 0.09, recover: 0.17, lunge: 0.24, knock: 0.28, stagger: 0.16, bleed: true },
    { name: '跨步突刺', damage: 33, range: 1.8, width: 0.55, windup: 0.16, recover: 0.32, chainAt: 0.62, lunge: 0.46, knock: 0.6, stagger: 0.26, heavy: true, bleed: true },
  ],
};

/** 近戰武器的副攻擊（Q）。沒列到的沒有（短刀類），裝了刻印就由刻印取代 */
export const MELEE_ALT = {
  longsword: 'kick', knightsword: 'kick', saber: 'kick', greatsword: 'kick', rapier: 'kick',
  spear: 'sweep', leafspear: 'sweep', boarspear: 'sweep', poleaxe: 'sweep', pitchfork: 'sweep',
  warhammer: 'crush', hatchet: 'crush',
};
