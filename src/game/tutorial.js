import { ITEMS } from '../data/items.js';
import { playTone } from '../core/audio.js';

const DONE_TIME = 0.9; // 完成後打勾停留的秒數
const isRanged = (it) => !!it && ITEMS[it.id].cat === 'weapon' && ITEMS[it.id].weapon.kind !== 'melee';
const holds = (w) => !!w && isRanged(w.item);
const isHeal = (it) => ITEMS[it.id].cat === 'med';
const hunting = (raid) => raid.enemies.filter((e) => !e.dead && e.foe?.actor === raid.player && !e.foe.wary && (e.state === 'combat' || e.state === 'track'));

/** 步驟：ready 現在做得到（不填 = 一直可以）、done 做到了 */
const STEPS = {
  move: { done: (t, s) => t.walked >= s.dist },
  search: { done: (t) => t.raid.lootTarget?.kind === 'body' },
  bandage: { done: (t) => t.healed || t.carried(isHeal) },
  heal: { ready: (t) => t.raid.player.hp < t.raid.player.maxHp && t.carried(isHeal), done: (t) => t.healed },
  gun: { done: (t) => t.guns.length > 0 || t.carried((it) => isRanged(it) && it.id !== t.given) },
  ammo: { done: (t) => t.guns.some((w) => w.mag > 0) || ['long', 'small'].some((id) => t.raid.player.bag.count(id) > 0) },
  equip: { ready: (t) => t.carried((it) => isRanged(it) && it.id !== t.given), done: (t) => t.guns.length > 0 },
  reload: { ready: (t) => t.guns.some((w) => t.raid.player.ammoFor(w) > 0), done: (t) => t.guns.some((w) => w.mag > 0) },
  switch: { ready: (t) => t.raid.player.weapons.filter(Boolean).length > 1, done: (t) => t.switched },
  run: { done: (t, s) => t.ran >= s.dist },
};

/** 情境提示：when 該出現了、done 做到了（不填 = 時間到就收起） */
const TIPS = {
  extract: { when: (t) => !!t.raid.extractZone },
  bleed: { when: (t) => t.raid.player.status.has('bleed') && t.carried(isHeal), done: (t) => t.healed },
  dodge: { when: (t) => hunting(t.raid).length > 0, done: (t) => t.raid.player.skill.moving },
  cover: { when: (t) => hunting(t.raid).some((e) => e.posts) },
  attack: {
    when: (t, s) => t.raid.enemies.some((e) => !e.dead && e.mesh.visible && e.pos.distanceTo(t.raid.player.pos) < s.range),
    done: (t) => t.attacked,
  },
};

/** 新手引導（data/tutorial.js）。只看玩家做了什麼，不影響遊戲；raid.ui 讀 view 畫出來 */
export class Tutorial {
  /** learned：之前學過的 id；ordered：要不要從頭帶步驟（指定位置試玩時不要） */
  constructor(raid, { steps, tips }, { learned = [], ordered = true } = {}) {
    this.raid = raid;
    this.steps = ordered ? steps : [];
    this.tips = tips;
    this.learned = new Set(learned);
    this.given = raid.player.states.find(holds)?.item.id ?? null; // 一開始就帶著的手弩：教撿槍與裝填時不算
    this.start = raid.player.pos.clone();
    this.last = raid.player.pos.clone();
    this.walked = this.ran = 0;
    this.healed = this.switched = this.attacked = false;
    this.cur = null;  // 顯示中的步驟或提示
    this.t = 0;       // 顯示了幾秒
    this.doneT = 0;   // 打勾剩餘秒數
    this.before = { heal: null, slot: raid.player.cur, weapon: null, mag: 0 };
  }

  /** 裝在身上的遠程武器，不含一開始就帶著的 */
  get guns() { return this.raid.player.states.filter((w) => holds(w) && w.item.id !== this.given); }
  carried(test) { const { bag } = this.raid.player; return [bag.pockets, bag.pack].some((g) => g?.items.some(test)); }

  update(dt) {
    this.watch();
    if (this.doneT > 0) {
      this.doneT -= dt;
      if (this.doneT <= 0) this.cur = null;
      return;
    }
    this.t += dt;
    const { cur } = this;
    for (const s of this.steps) if (!this.learned.has(s.id) && STEPS[s.id].done(this, s)) this.finish(s);
    for (const s of this.tips) {
      if (this.learned.has(s.id)) continue;
      if (TIPS[s.id].done?.(this, s) && (s === cur || s.id === 'dodge')) this.finish(s);
      else if (s === cur && this.t >= s.time) { this.learned.add(s.id); this.cur = null; }
    }
    if (this.doneT <= 0) this.choose();
  }

  finish(s) {
    this.learned.add(s.id);
    if (s !== this.cur) return;
    this.doneT = DONE_TIME;
    playTone(740, 0.08, 0.05, 'sine');
  }

  choose() {
    const open = (s) => !this.learned.has(s.id);
    const showing = this.tips.indexOf(this.cur);
    const next = this.tips.find((s, i) => open(s) && (i === showing || TIPS[s.id].when(this, s)))
      ?? this.steps.find((s) => open(s) && (!s.near || this.raid.player.pos.distanceTo(this.start) < s.near) && (STEPS[s.id].ready?.(this) ?? true)) ?? null;
    if (next !== this.cur) { this.cur = next; this.t = 0; }
  }

  /** 記下這一幀玩家做了什麼 */
  watch() {
    const { raid, before: b } = this, p = raid.player, w = p.weapon;
    const step = Math.hypot(p.pos.x - this.last.x, p.pos.z - this.last.z);
    this.last.copy(p.pos);
    if (p.moving) this.walked += step;
    if (p.moving && p.sprinting) this.ran += step;
    if (b.heal && !p.heal && b.heal.t >= b.heal.dur) this.healed = true;
    if (p.cur !== b.slot && ['Digit1', 'Digit2', 'Digit3'].some((k) => raid.input.wasPressed(k))) this.switched = true;
    this.attacked = !!w && (w.kind === 'melee' ? !!w.melee : w === b.weapon && w.mag < b.mag);
    Object.assign(b, { heal: p.heal, slot: p.cur, weapon: w, mag: w?.mag ?? 0 });
  }

  /** 要顯示的文字；沒有就是 null */
  get view() {
    const { cur, raid } = this, w = raid.player.weapon;
    if (!cur || !raid.player.alive) return null;
    let { text } = cur;
    if (this.tips.includes(cur)) {
      if (cur.melee && w?.kind === 'melee') text = w.def.backstab > 1 ? cur.stab : cur.melee;
    } else if (raid.invOpen) text = (raid.lootTarget && cur.loot) || cur.inv || text;
    else if (cur.draw && !this.guns.includes(w)) text = cur.draw;
    return { text, done: this.doneT > 0 };
  }
}
