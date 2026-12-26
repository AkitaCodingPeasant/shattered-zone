/**
 * 決鬥者萊卡的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 *
 * DUELIST_PROFILE：Enemy 的兵種設定。guard 天生護甲，規則見 warden.js。
 * DUELIST_AI：walk 這個距離內改用走的、keep 走到多近停下、gap 收招後多久再出招、turn 平時轉速、hide 看不到人多久後用跑的、giveUp 多久後放棄。
 * DUELIST_COIL：刺擊前的收劍，劍尖一直跟著目標。first 第一劍收多久，fast、slow 連刺中兩劍之間的間隔（slowChance 是慢的機率），
 *   turn 追蹤轉速，step 邊收劍邊逼近的速度，near 逼近到多近。
 * 刺擊（DUELIST_THRUST 連刺、DUELIST_LONG 長刺、DUELIST_COUNTER 反刺）：時間從劍尖反光起算，反光那一刻鎖死方向。
 *   hit 命中，active 前衝與判定持續，end 整劍結束，range 與 width 判定的長寬，lunge 前衝距離，reach 劍尖在身前多遠，
 *   damage、pen 傷害與穿甲，knock 擊退。miss 沒刺中時改成這個時間才結束（劍卡住）。
 * DUELIST_COMBO：shots 連刺劍數 [最少, 最多]，hurt 生命低於 hurtAt（比例）時的劍數，start 多近開始，rest 收招破綻。
 * DUELIST_SALUTE：舉劍禮。time 舉多久，grace 開始後這段時間內的動作不算（留給已經出手的攻擊），range 使用距離，
 *   chance 每次收招後使用的機率，cooldown 冷卻，wait 對方忍住時，到長刺反光前的停頓。
 * DUELIST_SLIP：反刺前的側閃。time 時間（全程無敵），side 停在目標身旁多遠，maxDist 最多移動多遠。
 */
const deg = Math.PI / 180;

export const DUELIST_PROFILE = {
  hp: 300, speed: 4.2, run: 8.5, view: 32, fov: Math.PI * 0.85, reaction: 0.25, poise: 0.3,
  guard: { ranged: 2, melee: 2, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const DUELIST_AI = { walk: 6, keep: 2.6, gap: [0.3, 0.7], turn: 8, hide: 0.4, giveUp: 8 };

export const DUELIST_COIL = { first: 0.35, fast: 0.35, slow: 0.9, slowChance: 0.45, turn: 720 * deg, step: 5, near: 2.4 };

const thrust = { pen: 3, hit: 0.4, active: 0.12, knock: 0.8, reach: 1.7 };
export const DUELIST_THRUST = { ...thrust, damage: 25, width: 0.9, range: 4.2, lunge: 2.5, end: 0.62 };
export const DUELIST_LONG = { ...thrust, damage: 35, width: 1, range: 7, lunge: 5.3, active: 0.16, end: 1.1, miss: 2.06, knock: 2 };
export const DUELIST_COUNTER = { ...thrust, damage: 40, width: 1.3, range: 5, lunge: 3.3, end: 1.2, knock: 2 };

export const DUELIST_COMBO = { shots: [1, 3], hurt: [2, 4], hurtAt: 0.5, start: 4, rest: 1 };

export const DUELIST_SALUTE = { time: 1.2, grace: 0.25, range: 8, chance: 0.45, cooldown: 7, wait: 0.25 };

export const DUELIST_SLIP = { time: 0.16, side: 2.4, maxDist: 6.5 };
