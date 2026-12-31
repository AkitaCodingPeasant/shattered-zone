/**
 * 狀態效果（BUFF／DEBUFF），玩家與敵人共用，由 game/status.js 的 StatusEffects 執行。
 *
 *   type      buff 增益 / debuff 減益（UI 顏色）
 *   icon      HUD 與敵人頭上顯示的字
 *   dur       每次施加的持續秒數
 *   dps       每秒傷害（負數 = 每秒回復），每 TICK 秒結算一次；持續傷害不打斷治療
 *   heal      每秒回復生命上限的幾成，逐幀回復
 *   stack     疊加規則：
 *               refresh  只有一層，再施加就重設時間
 *               stack    每次施加多一層（最多 max 層），每層各自計時、效果相加
 *   max       最多幾層（stack 用）
 *   mods      數值修正（每層相乘），例如 { move: 0.8 } 移速 ×0.8、{ taken: 1.2 } 受到傷害 ×1.2（目前只有玩家）、
 *             { stamina: 0.5 } 奔跑消耗的體力 ×0.5、{ mana: 3 } 魔力回復 ×3
 *   alerts    受到持續傷害時，敵人會察覺來源
 *
 * 醫療包能止血，扣的耐久見 medkits.js。revive 以下是藥水（potions.js）給的。
 */
export const STATUS = {
  bleed: {
    name: '流血', type: 'debuff', icon: '血', color: '#e05050',
    dur: 3, dps: 5, stack: 'stack', max: 3, alerts: true,
    desc: '每層每秒 5 傷害，持續 3 秒，最多 3 層。醫療包可以止血。',
  },
  revive: {
    name: '復生', type: 'buff', icon: '復', color: '#ff6a5a',
    dur: 2, heal: 0.5, stack: 'refresh',
    desc: '2 秒內回滿生命。',
  },
  regen: {
    name: '緩癒', type: 'buff', icon: '癒', color: '#7ad08a',
    dur: 60, dps: -2, stack: 'refresh',
    desc: '每秒回復 2 HP，持續 60 秒。',
  },
  ironskin: {
    name: '鐵膚', type: 'buff', icon: '鐵', color: '#b4bcc6',
    dur: 60, mods: { taken: 0.85 }, stack: 'refresh',
    desc: '受到的傷害 -15%，持續 60 秒。',
  },
  haste: {
    name: '疾行', type: 'buff', icon: '疾', color: '#f0c050',
    dur: 60, mods: { stamina: 0.5 }, stack: 'refresh',
    desc: '奔跑消耗的體力減半，持續 60 秒。',
  },
  focus: {
    name: '凝神', type: 'buff', icon: '凝', color: '#7aa8ff',
    dur: 60, mods: { mana: 3 }, stack: 'refresh',
    desc: '魔力回復速度 ×3，持續 60 秒。',
  },
};

export const STATUS_TICK = 0.5;
