import { CYCLE_CUES, RELOAD_CUES, SOUNDS } from '../data/weaponSounds.js';
import { reloadStyle } from './reloadMotion.js';

/** 換彈與拉栓的聲音：看動作進度走過哪些時間點就播哪些聲音。動作中斷，後面的聲音就不會響。玩家與敵人各持有一個。 */
export class HandlingSounds {
  constructor() { this.cues = null; this.k = 0; }

  /** 每幀呼叫。hold 是角色模型的握法，play 收到要播的 SOUNDS 內容 */
  update(weapon, hold = {}, play) {
    const cues = weapon?.reloading ? RELOAD_CUES[reloadStyle(hold)] ?? RELOAD_CUES.default
      : weapon?.cycling ? CYCLE_CUES[hold.cycle] ?? CYCLE_CUES.default : null;
    if (!cues) { this.cues = null; return; }
    const k = weapon.reloading ? weapon.reloadProgress : weapon.cycleProgress;
    // 換了動作，或進度往回（逐發裝填的下一發、重新開始）就從頭算
    const from = cues === this.cues && k >= this.k ? this.k : 0;
    this.cues = cues;
    this.k = k;
    for (const [at, name] of cues) if (at > from && at <= k) play(SOUNDS[name]);
  }
}
