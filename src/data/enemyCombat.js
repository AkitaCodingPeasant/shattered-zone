/**
 * 一般敵人（不含 Boss、渡鴉、傭兵）共用的身手。強弱靠武器、盔甲與配件區分，不分職業。
 *
 * ENEMY_SKILLS：每人隨機抽一種位移技能（skills.js），冷卻是玩家的 2 倍
 *
 * ENEMY_EVADE（玩家或其他對手出手時的閃避）：
 *  melee、ranged    手上是近戰、遠程武器時的閃避機率。事件部隊（raidEvents.js 的 ELITE）用自己的
 *  meleeRange       對手揮砍時，離他這麼近才需要閃（公尺）
 *  shotRange        多遠以內的射擊會閃（公尺）
 *  lead             火槍瞬間命中：衝刺、墊步在子彈判定前先移動多久（秒）；翻滾有無敵，不需要
 *
 * MELEE_PRESS（近戰前搖時跟著往前踏，直線後退會被打中）：
 *  speed            前踏速度（公尺／秒，再乘盔甲的移動倍率）
 *  thrustLock       突刺（meleeStats.js 有 width 的招式）出刀前多久鎖定方向，之後側移就躲得開（秒）
 *  swingLock        揮砍（有 arc 的招式）出刀前多久鎖定方向，比較短，側移不容易躲開（秒）
 *  stop             離目標近到武器距離的幾成就不再往前；minGap 是最近的距離（公尺）
 *
 * ENEMY_STAMINA（主動逼近的敵人的體力；拾荒者逃跑時不消耗）：
 *  run              全滿能奔跑幾秒
 *  rest             從零回滿要幾秒
 *  restart          力竭後回復到幾成才能再跑
 *  retreat          力竭時離對手比這更遠就先退到掩體或槍手旁邊（公尺）
 */
export const ENEMY_SKILLS = ['roll', 'dash', 'step'];

export const ENEMY_EVADE = { melee: 0.35, ranged: 0.2, meleeRange: 4.5, shotRange: 20, lead: 0.06 };

export const MELEE_PRESS = { speed: 5, thrustLock: 0.25, swingLock: 0.1, stop: 0.6, minGap: 1.1 };

export const ENEMY_STAMINA = { run: 3, rest: 6, restart: 0.6, retreat: 8 };
