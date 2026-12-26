/**
 * 聽風者索爾坎的戰鬥數值。距離為公尺，時間為秒，角度為弧度。
 * 他看不見，只知道最後聽到聲音的位置（地上的紅圈），所有遠距招式都打那裡。
 *
 * LISTENER_PROFILE：Enemy 的兵種設定。guard 天生護甲，規則見 warden.js，耳鳴與撲擊落地後歸零。
 * LISTENER_HEARING：各種動靜能傳多遠。run 奔跑、dodge 翻滾等位移技能、reload 換彈，breath 這麼近連呼吸都聽得到。走路沒有聲音，
 *   武器與符文用自己的 noise。poll 奔跑時每隔多久更新一次紅圈，hurt 被打中時依攻擊方向猜位置的誤差（每公尺距離偏多少，最多 hurtMax）。
 * LISTENER_AI：fresh 聽到聲音後多久內會出手，loud 累積幾次聲音就連丟三支矛，gap 收招後多久再出招，turn 轉速，near 走到紅圈多近停下，
 *   giveUp 頓矛聽音連續幾次沒找到人就放棄。
 * LISTENER_DODGE：聽聲閃彈。從紅圈 known 公尺內射來的箭矢與子彈都閃得掉（他知道你在那裡），dist、time、veer、stop 是墊步，意思同 DUELIST_DODGE。
 *   耳鳴時、撲擊落地後閃不掉。
 * LISTENER_TRACK：連續聽到聲音時推算移動方向，投矛與撲擊會打前方。window 兩次聲音隔多久內才算，max 推算的最高速度，lead 撲擊預判幾秒。
 * LISTENER_THROW：投矛。aim 第一支舉多久，next 連丟時每支的間隔，lock 出手前多久鎖定紅圈位置，end 最後一支後的收招，range 最遠，cooldown 冷卻，shot 射擊數值。
 * LISTENER_POUNCE：撲擊。range 最遠跳多遠，windup 蹲下蓄力，lock 起跳前多久鎖定落點，air 滯空，arc 跳多高，end 落地後的破綻，cooldown 冷卻，
 *   radius 落地範圍，damage、pen、knock、stagger 命中效果。
 * LISTENER_SWEEP：近身橫掃。欄位同 collector.js 的盾牌攻擊。near 多近使出。
 * LISTENER_BELLS：撒鈴。cast 出手時間，end 收招，count 每次幾個，max 場上最多幾個，spread 離紅圈多遠，clear 至少離自己多遠，flight 飛行時間，
 *   trip 走進多近會響，hit 飛行物離鈴多近算射中，cooldown 冷卻，mask 鈴響後多久內聽不到別的聲音，near 他離鈴多近會耳鳴，stun 耳鳴多久（護甲歸零）。
 * LISTENER_SONAR：頓矛聽音。silence 安靜多久後使用，plant 頓地的時間，end 收招，radius 音波半徑，speed 擴散速度。掩體與牆擋得住。
 */
export const LISTENER_PROFILE = {
  hp: 420, speed: 4.2, run: 8.6, view: 32, fov: Math.PI * 2, reaction: 0.2, poise: 0.2,
  guard: { ranged: 3, melee: 5, magic: 0 },
  armor: [null, null], loot: 'captain', attacks: { mercenary: true },
};

export const LISTENER_HEARING = { run: 18, dodge: 16, reload: 16, breath: 2.5, poll: 0.3, hurt: 0.12, hurtMax: 2.5 };

export const LISTENER_AI = { fresh: 1.2, loud: 3, gap: [0.2, 0.45], turn: 9, near: 1.2, giveUp: 3 };

export const LISTENER_DODGE = { known: 4.5, dist: 3, time: 0.15, veer: 0.6, stop: 2 };

export const LISTENER_TRACK = { window: 1.3, max: 7.6, lead: 0.5 };

export const LISTENER_THROW = {
  aim: 0.6, next: 0.42, lock: 0.14, end: 0.55, range: 32, cooldown: 1,
  shot: { damage: 28, pen: 4, speed: 42, range: 38, spread: 0.004 },
};

export const LISTENER_POUNCE = {
  range: 11, windup: 0.45, lock: 0.12, air: 0.42, arc: 1.7, end: 0.95, cooldown: 3.5,
  radius: 2.2, damage: 40, pen: 4, knock: 4, stagger: 0.35,
};

export const LISTENER_SWEEP = {
  near: 2.5, range: 2.9, arc: Math.PI * 1.5, ready: 0.28, lock: 0.32, hit: 0.45, active: 0.16, end: 1.15, cooldown: 1.6, damage: 30, pen: 3, knock: 4,
};

export const LISTENER_BELLS = {
  cast: 0.45, end: 0.85, count: 3, max: 6, spread: [2.5, 5], clear: 4.5, flight: 0.6, trip: 2, hit: 0.6, cooldown: 13,
  mask: 0.7, near: 3.5, stun: 1.8,
};

export const LISTENER_SONAR = { silence: 6, plant: 0.7, end: 1.5, radius: 18, speed: 24 };
