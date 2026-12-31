/**
 * 遊戲（player.js、weapon.js、raid.js）與武器調整工具共用的戰鬥規則數值。
 */
export const WEAPON_DUR = 100;      // 武器的原始耐久（磨損見 durability.js）
export const CRIT_MUL = 1.25;      // 玩家遠程爆擊的傷害倍率
export const ENEMY_CRIT_MUL = 1.5; // 敵人與傭兵遠程爆擊的傷害倍率
export const HIT_RADIUS = 0.5;    // 遠程命中判定半徑（公尺）
export const CHAIN_AT = 0.4;      // 近戰收刀進行到 40% 就能接下一段／被移動取消（招式的 chainAt 優先）
export const BOW_COOL = 0.25;     // 弓射出後多久才能再拉弓（秒）
export const BLOOM_DECAY = 0.05;  // 射擊擴散（武器的 bloom）每秒收回多少（弧度）
export const BLOOM_MAX = 0.19;    // 射擊擴散累積上限（弧度）
// 停火越久回復越快：[停火滿幾秒, 回復倍率]，秒數由小到大
export const BLOOM_REST = [[0, 1], [0.5, 2], [1.25, 3]];
/** 射擊擴散 bloom 再過 dt 秒後剩多少；idle 是這段時間開始時已經停火幾秒 */
export function settleBloom(bloom, idle, dt) {
  const end = idle + dt;
  BLOOM_REST.forEach(([from, mul], i) => {
    const to = BLOOM_REST[i + 1]?.[0] ?? Infinity;
    bloom -= Math.max(0, Math.min(end, to) - Math.max(idle, from)) * mul * BLOOM_DECAY;
  });
  return Math.max(0, bloom);
}
// 散佈倍率：腰射（再乘武器的 hipSpread，射擊擴散不乘）、瞄準；散彈另外一組
export const HIP_MUL = 1.8, AIM_MUL = 0.6;
export const PELLET_HIP_MUL = 1.3, PELLET_AIM_MUL = 0.8;
// 移動中的額外散佈（弧度）
export const MOVE_SPREAD = 0.025, MOVE_SPREAD_BOW = 0.03;
