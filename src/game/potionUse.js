import { ITEMS } from '../data/items.js';

/** 喝一瓶藥水（data/potions.js）。介面和 KitUse 相同，都放在 player.heal；途中丟掉這個物件就是中斷，藥水還在。 */
export class PotionUse {
  constructor(item, actor) {
    this.item = item;
    this.id = item.id;
    this.actor = actor;
    this.t = 0;
    this.opened = false; // 喝完了
  }

  get progress() { return Math.min(1, this.t / ITEMS[this.id].potion.drink); }

  /** 推進 dt 秒，喝完或東西不在身上了就回傳 false */
  update(dt) {
    const { actor, item } = this;
    if (!actor.bag.has(item)) return false;
    this.t += dt;
    if (this.progress < 1) return true;
    this.opened = true;
    actor.bag.remove(item);
    actor.status.add(ITEMS[this.id].potion.status);
    return false;
  }
}
