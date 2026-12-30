import { UNLOCK_TIME, UNBAR_TIME, DOOR_REACH } from '../data/keys.js';
import { ITEMS, usesText } from '../data/items.js';
import { playTone } from '../core/audio.js';
import { findKey, keyNames } from './keyUse.js';

/**
 * 玩家的互動：搜索箱子與屍體、撿起擺在地上的物品、開鎖、開門、安裝任務物品、和任務 NPC 說話、特殊行動，全部用 E。
 * 同時有好幾項可以做時列成清單，用滑鼠滾輪選。
 *
 * 每一項（action）：
 *   ref     對象本身，用來認出「還是同一項」
 *   text    清單文字；note 補充（要用的鑰匙、缺什麼）
 *   d       距離，預設選最近的可用項目
 *   ok      現在能不能做（缺鑰匙是 false，仍會列出來）
 *   hold    要按住幾秒；0＝按一下
 *   fragile 按住途中受傷會中斷；broken 中斷時的訊息
 *   run()   執行
 */
export class Interactions {
  constructor(raid) {
    this.raid = raid;
    this.list = [];
    this.sel = null;     // 目前選中的 action
    this.picked = null;  // 玩家用滾輪選的對象（離開範圍才放掉）
    this.holding = null; // 進行中：{ ref, t }
  }

  get progress() { return this.holding && this.sel ? Math.min(1, this.holding.t / this.sel.hold) : 0; }

  update(dt, input) {
    const { raid } = this;
    if (!raid.player.alive || raid.invOpen) {
      this.list = [];
      this.sel = this.holding = null;
      return;
    }
    // 已經在清單裡的維持原本順序，走動時才不會跳來跳去
    const order = new Map(this.list.map((a, i) => [a.ref, i]));
    this.list = this.collect().sort((a, b) => (order.get(a.ref) ?? 1e3 + a.d) - (order.get(b.ref) ?? 1e3 + b.d));
    this.choose(input);
    const a = this.sel;

    if (this.holding) {
      if (!a || a.ref !== this.holding.ref || !a.ok || !input.isDown('KeyE')) this.holding = null;
      else {
        this.holding.t += dt;
        if (this.holding.t >= a.hold) { this.holding = null; a.run(); }
      }
      return;
    }
    // 要重新按下 E 才算，避免開完一個鎖後接著觸發下一項
    if (!a || !input.wasPressed('KeyE')) return;
    if (!a.ok) playTone(170, 0.09, 0.08, 'square');
    else if (a.hold) this.holding = { ref: a.ref, t: 0 };
    else a.run();
  }

  choose(input) {
    const { list } = this;
    const find = (ref) => list.find((a) => a.ref === ref);
    if (this.holding) { this.sel = find(this.holding.ref) ?? null; return; }
    if (this.picked && !find(this.picked)) this.picked = null;
    const nearest = (items) => items.reduce((a, b) => (a && a.d <= b.d ? a : b), null);
    this.sel = find(this.picked) ?? nearest(list.filter((a) => a.ok)) ?? nearest(list);
    if (input.wheel && list.length > 1) {
      const n = list.length;
      this.sel = list[(((list.indexOf(this.sel) + input.wheel) % n) + n) % n];
      this.picked = this.sel.ref;
    }
  }

  collect() {
    const { raid } = this, p = raid.player, out = [];
    if (raid.dialogue.active) return [raid.dialogue.next()]; // 說話途中 E 只用來往下一句
    const talk = raid.quests?.talkAction();
    if (talk) out.push(talk);
    for (const c of raid.containers) {
      if (c.kind === 'pile' && c.grid.isEmpty()) continue;
      const d = Math.hypot(c.pos.x - p.pos.x, c.pos.z - p.pos.z);
      if (!raid.inLootReach(p.pos, c, d)) continue;
      if (c.pickup) {
        const [it] = c.grid.items;
        out.push({ ref: c, text: `撿起 ${ITEMS[it.id].name}${it.qty > 1 ? ` ×${it.qty}` : ''}`, note: usesText(it), d, ok: true, hold: 0, run: () => raid.pickUp(c) });
      } else if (c.lock) out.push(this.unlockAction(c, c.label, c.lock.keys, d, (key) => raid.unlockContainer(c, key)));
      else {
        const note = c.guard?.() ?? ''; // 有守軍看著的軍需箱
        out.push({ ref: c, text: `${c.searched ? '打開' : '搜索'} ${c.label}`, note, d, ok: !note, hold: 0, run: () => raid.openLoot(c) });
      }
    }
    for (const door of raid.doors) {
      if (door.open || Math.abs(door.y - p.pos.y) >= 1.2) continue;
      const d = door.distanceTo(p.pos);
      if (d >= DOOR_REACH) continue;
      if (door.inside) {
        const ok = door.reachesBar(p.pos);
        out.push({ ref: door, text: `拉開門閂 ${door.name}`, note: ok ? '打開後就能來回走' : '從另一側閂住了，要從裡面打開', d, ok, hold: UNBAR_TIME, fragile: true, run: () => raid.openDoor(door) });
      } else out.push(this.unlockAction(door, door.name, door.keys, d, (key) => raid.openDoor(door, key)));
    }
    const plant = raid.quests?.plantAction();
    if (plant) out.push(plant);
    if (raid.hideout) out.push(...raid.hideout.actions());
    if (raid.operations) out.push(...raid.operations.actions());
    if (raid.events) out.push(...raid.events.actions());
    return out;
  }

  unlockAction(ref, name, keys, d, open) {
    const key = findKey(this.raid.player, keys);
    const note = !key ? `需要 ${keyNames(keys)}`
      : `${ITEMS[key.item.id].name} ${usesText(key.item)}`.trim();
    return { ref, text: `開鎖 ${name}`, note, d, ok: !!key, hold: UNLOCK_TIME, fragile: true, run: () => open(key) };
  }

  /** 玩家受到直接傷害 */
  interrupt() {
    const { dialogue } = this.raid;
    if (dialogue.active) { dialogue.end(); this.holding = null; return; }
    if (!this.holding || !this.sel?.fragile) return;
    this.holding = null;
    this.raid.ui.message(this.sel.broken ?? '開門被打斷！', '#ff8a6a');
  }
}
