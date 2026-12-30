/**
 * 風行者・凱隆的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 * 低級裝備、靠身法：沒有天生護甲、沒有無敵時間，也不會自動閃避。
 *
 * STAG_PROFILE：Enemy 的兵種設定。armor 是身上的盔甲（會照常掉落），poise 被打中時的硬直倍率。
 * STAG_AI：near、far 想保持的距離，glide 橫移速度，turn 轉身速度，flip 每隔多久換一次橫移方向，
 *   giveUp 多久沒看到對手就改成搜索，leash 離護送對象（沒有就是出生點）最遠多遠，超過就放棄追擊。
 * STAG_SHOT：單射，邊橫移邊拉弓。draw 拉弓時間，lock 放箭前多久鎖定方向，slow 拉弓時的橫移倍率，gap 兩次出手的間隔，shot 射擊數值。
 * STAG_VOLLEY：散射，站定後連放兩輪。count 第一輪支數，arc 第一輪張開的角度；第二輪少一支，剛好補在第一輪的空隙。
 *   windup 第一輪的預告，lock 第一支紅線出現後多久鎖定方向，second 第二輪在第一輪後多久，end 收勢的破綻，
 *   first 交戰後多久第一次使出，cooldown 收勢後多久可以再用，range 多近才使出，maxHits 每輪最多幾支打中同一個人，shot 射擊數值。
 * STAG_SLIDE：滑退。near 對手多近時使出，dist、time 滑多遠、花多久，count 最多連續幾次，gap 兩次之間的停頓，rest 用完後多久才能再滑。
 */
export const STAG_PROFILE = {
  hp: 240, speed: 4.2, run: 6.4, view: 34, fov: Math.PI * 0.8, reaction: 0.3, poise: 0.5, dmgMul: 1,
  weapon: 'longbow', armor: ['tribe_hide', null], loot: 'captain',
};

export const STAG_AI = { near: 14, far: 22, glide: 4.2, turn: 9, flip: [0.9, 2], giveUp: 6, leash: 60 };

export const STAG_SHOT = {
  draw: 0.7, lock: 0.12, slow: 0.6, gap: [0.8, 1.5],
  shot: { damage: 25, pen: 2, speed: 46, range: 45, spread: 0.01 },
};

export const STAG_VOLLEY = {
  count: 9, arc: Math.PI * 100 / 180, windup: 0.6, lock: 0.25, second: 0.5, end: 1.2,
  first: 2.5, cooldown: [4, 5.5], range: 24, maxHits: 2,
  shot: { damage: 20, pen: 2, speed: 36, range: 30, spread: 0 },
};

export const STAG_SLIDE = { near: 9, dist: 4.5, time: 0.35, count: 2, gap: 0.25, rest: 3 };
