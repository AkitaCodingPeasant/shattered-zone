/**
 * 藥劑師賀朗特的戰鬥數值。距離為公尺，時間為秒，角度為弧度。毒與麻痺的效果在 status.js 的 poison、numb。
 *
 * APOTHECARY_PROFILE：Enemy 的兵種設定。guard 天生護甲，規則見 warden.js。
 * APOTHECARY_AI：keep 想維持的距離 [近, 遠]，gap 收招後多久再出招，turn 轉速，strafe 每隔幾秒換一次左右方向，
 *   lob 目標躲起來後這段時間內仍會丟瓶，giveUp 追不到多久後放棄，opening 開戰後多久才丟第一次瓶子。
 * 繞在他身邊的毒霧會腐蝕箭矢與子彈，只有舉著瓶子和暈眩時打得進去（game/apothecary.js 的 interceptRanged）。
 * APOTHECARY_FLASK：擲瓶。count 一次丟幾瓶，hurt 生命低於一半時丟幾瓶：第一瓶丟向目標，其餘丟在他後退的路上（behind 離他多遠，fan 左右張開的角度）。raise 舉瓶多久才丟出（這段時間被打中就碎在手上，grab 之前瓶子還沒拿出來），end 收招，flight 飛行時間，arc 拋物線高度，
 *   lead 落點預判目標移動幾秒，range 最遠，cooldown 冷卻。
 * APOTHECARY_FOG：毒霧。radius 半徑，time 維持多久，max 場上最多幾團（再多就提早散掉最舊的），tick 每隔多久疊一層毒，grow 展開時間，fade 消散時間。
 * APOTHECARY_BREAK：瓶子碎在手上。stun 暈眩（護甲歸零），radius、time 腳下那團毒霧，noFlask 從碎瓶起算多久不能再丟。
 * APOTHECARY_NEEDLE：枴杖毒針。aim 紅線出現到發射，lock 發射前多久鎖定，turn 瞄準轉速，end 收招，cooldown 冷卻，shot 射擊數值，status 命中附加的狀態。
 *   shots 連射幾針，interval 間隔；第一針打目標現在的位置，之後的預判他的走位。
 * APOTHECARY_ESCAPE：脫身。near 多近觸發，smash 砸瓶的時間，hop 後跳 [開始, 落地]，dist 後跳距離，height 高度，end 收招，cooldown 冷卻，
 *   radius、time 留下的毒霧。
 */
export const APOTHECARY_PROFILE = {
  hp: 480, speed: 4.6, run: 7.4, view: 32, fov: Math.PI * 0.85, reaction: 0.25, poise: 0.3,
  guard: { ranged: 5, melee: 5, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const APOTHECARY_AI = { keep: [10, 16], gap: [0.2, 0.5], turn: 7, strafe: [0.9, 1.8], lob: 2, giveUp: 8, opening: 2 };

export const APOTHECARY_FLASK = { grab: 0.1, raise: 0.8, end: 1.15, flight: 0.65, arc: 3.2, lead: 0.35, range: 20, cooldown: 2.6, count: 2, hurt: 3, behind: 4.2, fan: 0.75 };

export const APOTHECARY_FOG = { radius: 3, time: 10, max: 7, tick: 0.5, grow: 0.35, fade: 1 };

export const APOTHECARY_BREAK = { stun: 1.6, radius: 2, time: 5, noFlask: 6 };

export const APOTHECARY_NEEDLE = {
  aim: 0.5, lock: 0.12, turn: 9, end: 0.35, cooldown: 1, shots: 3, interval: 0.3,
  shot: { damage: 15, pen: 3, speed: 60, range: 34, spread: 0.006 }, status: 'numb',
};

export const APOTHECARY_ESCAPE = {
  near: 3, smash: 0.3, hop: [0.34, 0.74], dist: 5.5, height: 0.5, end: 0.95, cooldown: 7, radius: 2.4, time: 7,
};
