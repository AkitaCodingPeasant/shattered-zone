import { CELL } from '../config.js';
import { ITEMS } from '../data/items.js';
import { findKey } from './keyUse.js';

/**
 * 據點的通行證（maps/index.js 的 garrisons 填 pass：物品 id）。玩家帶在身上時，據點裡的守軍（包含駐守的 Boss 和手下）不攻擊玩家，
 * 玩家在外面殺人也當作沒看到、沒聽到。玩家打了守軍，或在據點裡殺了他們的人，這一局就失效。
 * 守軍的 enemy.truce 指向這裡，判斷在 Enemy、Grunt 與 Raid 的 makeNoise、provoke、onEnemyKilled。
 */
export class Truce {
  constructor(raid, { faction, area, pass }) {
    this.raid = raid;
    this.faction = faction;
    this.area = area;
    this.passes = [pass];
    this.broken = false;
    this.checked = { at: -1, has: false };
    for (const e of raid.enemies) if (this.guards(e)) e.truce = this;
  }

  /** 是據點的陣營，而且人在據點裡 */
  guards(e) {
    const [x, y, w, h] = this.area, cx = e.pos.x / CELL, cy = e.pos.z / CELL;
    return e.faction === this.faction && cx >= x && cx < x + w && cy >= y && cy < y + h;
  }

  /** actor 是玩家或他召喚的東西 */
  isPlayer(actor) { const p = this.raid.player; return !!actor && (actor === p || actor.summoner === p); }

  /** 守軍現在放過 actor */
  lets(actor) {
    if (this.broken || !this.isPlayer(actor)) return false;
    const { elapsed, player } = this.raid;
    if (this.checked.at !== elapsed) this.checked = { at: elapsed, has: !!findKey(player, this.passes) };
    return this.checked.has;
  }
  get active() { return this.lets(this.raid.player); }

  /** 守軍被打了，或有人死在據點裡 */
  struck(attacker) { if (this.isPlayer(attacker)) this.broken = true; }
  killed(e, killer) { if (this.guards(e)) this.struck(killer); }
}

/** 這張地圖有沒有認通行證的據點 */
export function makeTruce(raid, garrisons = []) {
  const site = garrisons.find((g) => g.pass && ITEMS[g.pass]);
  return site ? new Truce(raid, site) : null;
}
