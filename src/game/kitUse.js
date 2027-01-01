import { ITEMS } from '../data/items.js';
import { BLEED_COST, kitLeft } from '../data/medkits.js';
import { KIT_POSE } from '../data/bodySounds.js';

const EPS = 0.01;
/** 差這麼一點就算滿血，免得為了零頭又打開一包 */
export const missingHp = (actor) => { const n = actor.maxHp - actor.hp; return n > EPS ? n : 0; };

/**
 * 使用一個醫療包（data/medkits.js），玩家與敵人共用：先打開，再持續回血，補多少扣多少耐久。
 * 途中丟掉這個物件就是中斷，已經補的血和扣掉的耐久都留著。
 */
export class KitUse {
  constructor(item, actor) {
    this.item = item;
    this.id = item.id;
    this.actor = actor;
    this.t = 0;
    this.opened = false;    // 打開了，開始回血
    this.staunched = false; // 這次有止血
  }

  get def() { return ITEMS[this.id].kit; }
  get left() { return kitLeft(this.item); }

  spend(n) {
    this.item.left = this.left - n;
    if (this.item.left < EPS) this.actor.bag.remove(this.item);
  }

  /** 推進 dt 秒，用完、補滿或東西不在身上了就回傳 false */
  update(dt) {
    const { actor, def, item } = this;
    if (!actor.bag.has(item)) return false;
    this.t += dt;
    if (this.t < def.open) return true;
    this.opened = true;
    if (actor.status.has('bleed')) {
      actor.status.remove('bleed');
      this.staunched = true;
      this.spend(Math.min(BLEED_COST, this.left));
    }
    const missing = missingHp(actor), n = Math.min(def.rate * dt, this.left, missing);
    if (n > 0) {
      actor.hp = n === missing ? actor.maxHp : actor.hp + n;
      this.spend(n);
    }
    return this.left >= EPS && missingHp(actor) > 0;
  }

  /** 還要回血幾秒：補滿或用完為止 */
  get healing() { return Math.min(this.left, missingHp(this.actor)) / this.def.rate; }

  /** 整個過程的進度 0～1，從打開算到補完（畫面的進度條）。途中又受傷，要補的變多就會退一點 */
  get progress() { return this.t / (Math.max(this.t, this.def.open) + this.healing); }

  /** 動作與聲音的進度 0～1（KIT_POSE）：打開走一次、回血時循環、快好了就收尾 */
  get pose() {
    const { raise, open, loop, end, turn, close } = KIT_POSE, { def, t } = this;
    if (!this.opened) return t < raise.sec ? raise.k * t / raise.sec : raise.k + (open - raise.k) * Math.min(1, (t - raise.sec) / (def.open - raise.sec));
    const rest = this.healing;
    return rest < close ? 1 - (1 - end) * rest / close : open + (loop - open) * ((t - def.open) / turn % 1);
  }
}
