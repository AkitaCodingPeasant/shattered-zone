/**
 * 狀態效果（BUFF／DEBUFF），玩家與敵人共用，由 game/status.js 的 StatusEffects 執行。
 *
 *   type      buff 增益 / debuff 減益（UI 顏色）
 *   icon      HUD 與敵人頭上顯示的字
 *   dur       每次施加的持續秒數
 *   dps       每秒傷害（負數 = 每秒回復），每 TICK 秒結算一次；持續傷害不打斷治療
 *   stack     疊加規則：
 *               refresh  只有一層，再施加就重設時間
 *               stack    每次施加多一層（最多 max 層），每層各自計時、效果相加
 *   max       最多幾層（stack 用）
 *   mods      數值修正（每層相乘），例如 { move: 0.8 } 移速 ×0.8、{ taken: 1.2 } 受到傷害 ×1.2
 *   alerts    受到持續傷害時，敵人會察覺來源
 *
 *   cured     被醫療用品清除時的提示
 *
 * 醫療用品的 cures 欄位列出它能清除的狀態（見 items.js）。
 */
export const STATUS = {
  bleed: {
    name: '流血', type: 'debuff', icon: '血', color: '#e05050',
    dur: 3, dps: 5, stack: 'stack', max: 3, alerts: true, cured: '止血',
    desc: '每層每秒 5 傷害，持續 3 秒，最多 3 層。繃帶、治療藥劑可以止血。',
  },
  poison: {
    name: '中毒', type: 'debuff', icon: '毒', color: '#9ad04a',
    dur: 3, dps: 3, stack: 'stack', max: 4, alerts: true, cured: '解毒',
    desc: '每層每秒 3 傷害，持續 3 秒，最多 4 層。離開毒霧就不再增加，治療藥劑可以解毒。',
  },
  numb: {
    name: '麻痺', type: 'debuff', icon: '麻', color: '#b79be0',
    dur: 2, stack: 'refresh', mods: { move: 0.7 },
    desc: '移動速度降低 30%，持續 2 秒。',
  },
};

export const STATUS_TICK = 0.5;
