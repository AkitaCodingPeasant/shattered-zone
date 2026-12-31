import { DRINK_CUES, HEAL_CUES, KIT_POSE } from '../data/bodySounds.js';
import { CLEAR_CUES, CYCLE_CUES, RELOAD_CUES, SOUNDS, drawSound } from '../data/weaponSounds.js';
import { reloadStyle } from './reloadMotion.js';

/** 換彈、拉栓、拉弓與治療的聲音：看動作進度走過哪些時間點就播哪些聲音。動作中斷，後面的聲音就不會響。玩家與敵人各持有一個。 */
export class HandlingSounds {
  /** fullDraw：拉滿弓時響一聲提示（只給玩家，敵人拉滿就射了） */
  constructor({ fullDraw = false } = {}) {
    this.cues = null;
    this.k = 0;
    this.healK = 0; // 治療聲播到哪個進度
    this.drinkK = 0; // 喝藥水的聲音播到哪個進度
    this.drawing = false;
    this.stopDraw = null;
    this.fullDraw = fullDraw;
    this.full = false; // 這次拉弓已經提示過
  }

  /** 每幀呼叫。hold 是角色模型的握法，play 收到要播的聲音內容並回傳停止用的函式，draw 是拉弓進度 0～1 */
  update(weapon, hold = {}, play, draw = 0) {
    if (draw > 0 !== this.drawing) {
      this.stop();
      this.drawing = draw > 0;
      if (this.drawing) this.stopDraw = play(drawSound(weapon.def.draw));
    }
    if (this.fullDraw && draw >= 1 && !this.full) {
      this.full = true;
      play(SOUNDS.fullDraw);
    }
    const cues = weapon?.reloading ? RELOAD_CUES[reloadStyle(hold)] ?? RELOAD_CUES.default
      : weapon?.cycling ? CYCLE_CUES[hold.cycle] ?? CYCLE_CUES.default
        : weapon?.clearing ? CYCLE_CUES[hold.cycle] ?? CLEAR_CUES[weapon.kind] : null;
    if (!cues) { this.cues = null; return; }
    const k = weapon.reloading ? weapon.reloadProgress : weapon.cycling ? weapon.cycleProgress : weapon.clearProgress;
    // 換了動作，或進度往回（逐發裝填的下一發、重新開始）就從頭算
    const from = cues === this.cues && k >= this.k ? this.k : 0;
    this.cues = cues;
    this.k = k;
    for (const [at, name] of cues) if (at > from && at <= k) play(SOUNDS[name]);
  }

  /** 每幀呼叫。k 是治療動作的進度 0～1（KitUse.pose），沒在治療就是 null */
  heal(k, play) {
    if (k == null) { this.healK = 0; return; }
    const from = k >= this.healK ? this.healK : KIT_POSE.open; // 往回是循環的下一圈
    this.healK = k;
    for (const [at, layers] of HEAL_CUES) if (at > from && at <= k) play(layers);
  }

  /** 每幀呼叫。k 是喝藥水的進度 0～1，沒在喝就是 null */
  drink(k, play) {
    for (const [at, layers] of DRINK_CUES) if (k != null && at > this.drinkK && at <= k) play(layers);
    this.drinkK = k ?? 0;
  }

  /** 放箭、放棄拉弓或倒下時停掉嘎吱聲 */
  stop() {
    this.stopDraw?.();
    this.stopDraw = null;
    this.drawing = false;
    this.full = false;
  }
}
