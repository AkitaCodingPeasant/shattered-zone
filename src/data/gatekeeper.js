/**
 * 城堡守將鐵閘・奧德溫與六名火槍手的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 * 看得到人就下令齊射，人躲起來就衝過去撞，貼近了用重鎚。玩家離開中庭（Boss 點的 arena，含四周迴廊，往北要穿過通往主堡的門才算）會進入追擊，比待在中庭難打。
 *
 * GATEKEEPER_PROFILE：Enemy 的兵種設定。guard 天生護甲，規則見 warden.js，露出破綻時歸零。
 * GATEKEEPER_AI：gap 兩次出招之間走動多久，turn 平時轉速，near 這個距離內用重鎚，hide 對手躲到只剩一把槍打得到（槍手倒光後是奧德溫自己看不到）多久後改用衝撞，far 比這更遠時開始用跑的，追到 walk 以內才改回走路（兩者差太近會在跑和走之間抖動）。
 * GATEKEEPER_HUNT：field 押送車隊時離隊伍多遠算離開（代替中庭）；離開中庭 grace 秒後開始追擊，回到中庭 back 秒後結束；giveUp 沒人看到對手多久後退回中庭，escortGiveUp 押送時多久後回到車隊。
 *   run 奔跑速度（平時用兵種設定），gap 出招間隔的倍率，stuck 破綻時間的倍率。
 * GATEKEEPER_COMMAND：下令齊射。hit 舉鎚到開火，lock 開火前多久鎖定方向（之後紅線變粗、不再跟著人），end 收招，
 *   gap 兩次齊射至少隔多久（中間要排得下輪射，見 GATE_GUNNER_AI.round），ripple 每名火槍手依序晚多久開火，
 *   hush 齊射後多久內，沒跟著開火的火槍手也不攻擊（舉鎚期間同樣不攻擊）。從舉鎚到收招都是破綻，不受 stuck 影響。
 * GATEKEEPER_CHARGE：破門衝撞。windup 蓄勢，lock 起跑前多久鎖定方向，speed、dist 衝刺，min、max 目標在這個距離內才衝，width 撞得到的寬度，
 *   end 衝完沒撞到東西的收招，crash 撞上牆或柱子後暈多久（破綻），gap 沒有躲藏時兩次衝撞至少隔多久。
 * GATEKEEPER_HAMMER：重鎚。欄位同 ferryKnight.js 的招式，miss 砸空後鎚頭卡在地上多久（破綻）。
 *
 * GATE_GUNNER：火槍手的兵種設定，weapon、armor 是他們專屬的制式裝備，倒下時整套掉落。GATE_GUNNER_AI：close 對手在這個距離內而且站在同一層時自行開火，reload 裝填時間，
 *   run 追擊時的奔跑速度，aimTime、gap 自行開火的瞄準時間與間隔。
 *   shift 守在迴廊時，每開完一槍走到幾公尺外的新位置，roam 新位置離原本的站位最遠多少，walk 走動速度，blind 站著打不到人多久後另找位置，
 *   round 兩次齊射之間每隔多久輪射一次，pair 一次最多幾人同時開火。會來不及為下一次齊射裝填時先不開。
 * GATE_SHOT：火槍手的子彈，齊射和自行開火共用。spread 齊射時的散佈。齊射中三發就會讓滿血的玩家倒下，是刻意的設計。
 */
export const GATEKEEPER_PROFILE = {
  hp: 350, speed: 3, run: 5.6, view: 40, fov: Math.PI * 0.9, reaction: 0.3, poise: 0,
  guard: { ranged: 4, melee: 4, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const GATEKEEPER_AI = { gap: [0.9, 1.4], turn: 5, near: 3.1, hide: 1, far: 9, walk: 5 };

export const GATEKEEPER_HUNT = { field: 26, grace: 2, back: 1, giveUp: 20, escortGiveUp: 6, run: 7, gap: 0.7, stuck: 0.6 };

export const GATEKEEPER_COMMAND = { hit: 1, lock: 0.25, end: 1.5, gap: 9.5, ripple: 0.05, hush: 1.5 };

export const GATEKEEPER_CHARGE = { bash: true, windup: 0.5, lock: 0.15, speed: 18, dist: 15, min: 3.5, max: 13, width: 1.5, damage: 55, pen: 5, knock: 9, end: 0.7, crash: 2.2, gap: 6 };

export const GATEKEEPER_HAMMER = { chop: true, hit: 0.35, active: 0.12, lock: 0.15, range: 3, arc: 2, lunge: 0.6, damage: 55, pen: 5, blunt: true, knock: 6, end: 1.2, miss: 1.3 };

export const GATE_GUNNER = {
  name: '城堡火槍手', weapon: 'gate_musket', hp: 95, speed: 3.4, run: 4.6, view: 45, fov: Math.PI, reaction: 0.3, poise: 1,
  dmgMul: 1, aimErr: 0.02, aimTime: 0.8, band: [8, 18], armor: ['gate_coat', 'gate_helm'],
  mods: null, ap: 0, crit: 0, loot: 'merc', attacks: { mercenary: true },
};
export const GATE_GUNNER_AI = { close: 5, reload: 2.6, run: 6.8, aimTime: 0.7, gap: [0.2, 0.5], shift: [1.4, 3], roam: 3.5, walk: 2.4, blind: 2, round: 2, pair: 2 };

export const GATE_SHOT = { damage: 35, pen: 3, range: 60, spread: 0.006 };
