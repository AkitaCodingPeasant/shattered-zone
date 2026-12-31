import { COVER_BREAK } from '../data/combatRules.js';

/** Boss 對躲在矮掩體後的對手擲「破掩攻擊」（黃線）的計時：累計被擋住的時間，每 COVER_BREAK.every 秒擲一次 */
export class CoverBreaker {
  constructor(boss) {
    this.boss = boss;
    this.chance = COVER_BREAK.chance[boss.typeId];
    this.t = 0;
  }

  /** 每幀呼叫一次。回傳 true = 擲中，該出破掩攻擊了 */
  tick(dt) {
    const { raid, pos, target, sees } = this.boss;
    if (!sees || !target?.alive || !raid.world.lowCoverBetween(pos, target.pos)) return false;
    if ((this.t += dt) < COVER_BREAK.every) return false;
    this.t = 0;
    return Math.random() < this.chance;
  }
}
