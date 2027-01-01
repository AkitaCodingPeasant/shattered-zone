/**
 * 風行者・凱隆的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 * 低級裝備、靠身法：沒有天生護甲、沒有無敵時間，滑步躲箭是真的移開，躲不掉就會中。
 *
 * STAG_PROFILE：Enemy 的兵種設定。armor 是身上的盔甲（會照常掉落），poise 被打中時的硬直倍率。
 * STAG_AI：near、far 想保持的距離，glide 橫移速度，turn 轉身速度，flip 每隔多久換一次橫移方向，
 *   giveUp 多久沒看到對手就改成搜索，leash 離護送對象（沒有就是出生點）最遠多遠，超過就放棄追擊。
 * STAG_SHOT：單射。ready 敵人在多近時就先拉弓（不必看到人），draw 拉滿要多久，lock 拉滿後要看到對手多久才放箭，
 *   slow 拉著弓時的橫移倍率，gap 放箭後多久才能再放，warn 放箭前多久才亮紅線，shot 射擊數值。
 *   aims 每箭瞄哪裡的 [機率, 預判比例]：0 是對手現在的位置，1 是照他現在的走法、箭到時會在的位置，0.5 是兩點的中點。maxLead 預判時採用的目標速度上限。
 * STAG_VOLLEY：散射，邊移動邊連放幾輪。counts 每輪支數，每輪差一支，才會落在前一輪的空隙；step 相鄰兩支的夾角。
 *   每輪從正上方看順時針依序射出，sweep 秒內射完。windup 第一輪的預告，lock 第一支紅線出現後多久鎖定方向，
 *   next 射完一輪後隔多久射下一輪，end 收勢多久，slow 散射與收勢時的橫移倍率，
 *   first 交戰後多久第一次使出，cooldown 收勢後多久可以再用，range 多近才使出，maxHits 每輪最多幾支打中同一個人，shot 射擊數值。
 * STAG_SLIDE：滑步。near 對手多近時往後滑，dist、time 滑多遠、花多久，count 最多連續幾次，gap 兩次之間的停頓，rest 用完後多久才能再滑。
 *   dodge 有人瞄準他開火時往旁邊滑開的機率（和往後滑共用次數），step 開火的瞬間先滑開多久。
 * STAG_TRAIL：箭後面拖的魔法軌跡。color 顏色，length 最長幾公尺，width 全寬，opacity 濃度，fade 箭停下後多久散掉。
 *   motes 沿路飄散的光點：gap 每隔幾公尺一顆，size 大小，life 各自飄多久，drift 往四周飄的速度，rise 往上飄的速度。
 */
export const STAG_PROFILE = {
  hp: 240, speed: 2.94, run: 4.48, view: 34, fov: Math.PI * 0.8, reaction: 0.1, poise: 0.5, dmgMul: 1,
  weapon: 'longbow', armor: ['tribe_hide', null], loot: 'captain',
};

export const STAG_AI = { near: 14, far: 22, glide: 2.94, turn: 9, flip: [0.9, 2], giveUp: 6, leash: 60 };

export const STAG_SHOT = {
  ready: 40, draw: 0.6, lock: 0.1, slow: 0.75, gap: [0.6, 1], warn: 0.25,
  aims: [[0.35, 0], [0.35, 1], [0.3, 0.5]], maxLead: 7,
  shot: { damage: 65, pen: 5, speed: 70, range: 45, spread: 0.01 },
};

export const STAG_VOLLEY = {
  counts: [5, 6, 7], step: Math.PI * 10 / 180, sweep: 0.2, windup: 0.5, lock: 0.2, next: 0.25, end: 0.7, slow: 0.5,
  first: 2, cooldown: [3, 4], range: 24, maxHits: 2,
  shot: { damage: 25, pen: 5, speed: 52, range: 30, spread: 0 },
};

export const STAG_SLIDE = { near: 9, dist: 4.5, time: 0.35, count: 2, gap: 0.25, rest: 3, dodge: 0.5, step: 0.05 };

export const STAG_TRAIL = {
  color: 0x4fe39a, length: 9, width: 0.17, opacity: 0.75, fade: 0.35,
  motes: { gap: 0.45, size: 0.36, life: [0.45, 1.1], drift: 0.8, rise: 0.5 },
};
