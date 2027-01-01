import { ITEMS } from '../data/items.js';
import { CALM_WAIT, HINTS, HINT_SEEN, TIP_NUDGE, TIP_REST } from '../data/tutorial.js';
import { playTone } from '../core/audio.js';

const DONE_TIME = 0.9; // 完成後打勾停留的秒數
const isRanged = (it) => !!it && ITEMS[it.id].cat === 'weapon' && ITEMS[it.id].weapon.kind !== 'melee';
const holds = (w) => !!w && isRanged(w.item);
const isHeal = (it) => ITEMS[it.id].cat === 'med';
const hunting = (raid) => raid.enemies.filter((e) => !e.dead && e.foe?.actor === raid.player && !e.foe.wary && (e.state === 'combat' || e.state === 'track'));

const BALK_TIME = 3;    // 第一次搜刮想用拖曳時，改顯示按鍵幾秒

/** 遺體或地上那堆東西：口袋、拿著的武器、背包 */
const onBody = ({ grid, overflow, body }) => [...grid.items, ...(overflow?.items ?? []), ...(body?.weapons ?? []), ...(body?.backpack?.contents ?? [])].filter(Boolean);

/** 步驟：ready 現在做得到（不填 = 一直可以）、done 做到了、own(東西, 引導) 要對自己背包裡的哪件東西操作、find(東西, 引導) 要從遺體上找的東西（提示會標在最近那具有這樣東西的遺體上）。
 *  做不到的不一直提示：要找的東西哪裡都沒有了就算過；補滿血、把布包或槍丟了也算過 */
const STEPS = {
  move: { done: (t, s) => t.walked >= s.dist },
  search: { find: () => true, done: (t) => !!t.raid.lootTarget },
  kit: { find: isHeal, done: (t) => t.healed || t.carried(isHeal) },
  hotkey: { own: isHeal, ready: (t) => t.carried(isHeal), done: (t) => t.carried((it) => it.hot) },
  heal: { ready: (t) => t.carried(isHeal), done: (t) => t.healed || t.raid.player.hp >= t.raid.player.maxHp || (t.learned.has('kit') && !t.carried(isHeal)) },
  gun: { find: (it) => it.id === 'rifle', done: (t) => t.guns.length > 0 || t.carried((it) => isRanged(it) && it.id !== t.given) },
  ammo: { ready: (t) => t.learned.has('gun'), find: (it, t) => it.id === t.caliber, done: (t) => t.learned.has('gun') && (t.guns.some((w) => w.mag > 0) || t.raid.player.bag.count(t.caliber) > 0) },
  equip: { own: (it, t) => it === t.gun, ready: (t) => t.carried((it) => isRanged(it) && it.id !== t.given), done: (t) => t.guns.length > 0 },
  reload: { ready: (t) => t.guns.some((w) => t.raid.player.ammoFor(w) > 0), done: (t) => t.guns.some((w) => w.mag > 0) || (t.learned.has('ammo') && (!t.gun || !t.raid.player.bag.count(t.caliber))) },
  switch: { ready: (t) => t.raid.player.weapons.filter(Boolean).length > 1, done: (t) => t.switched },
  moves: {
    done(t, s) {
      if (t.cur === s && t.ran >= s.dist) t.learned.add('run'); // 從提示出現後才開始算，之前跑過也要教
      if (t.raid.player.skill.moving) t.learned.add('dodge');
      return s.parts.every(({ id }) => t.learned.has(id));
    },
  },
};

/** 教一個按鍵：按過任何一個就算會了 */
const teach = (...codes) => ({ when: (t, s) => t.calm && (t.cur === s || t.quiet >= CALM_WAIT), done: ({ raid }) => codes.some((c) => raid.input.wasPressed(c)) });

/** 情境提示：when 該出現了、done 做到了（不填 = 沒有按鍵可做，顯示一次就好） */
const TIPS = {
  extract: { when: (t) => !!t.raid.extractZone },
  bleed: { when: (t) => t.raid.player.status.has('bleed') && t.carried(isHeal), done: (t) => t.treated },
  dodge: { when: (t) => !t.teachingMoves && hunting(t.raid).length > 0, done: (t) => t.raid.player.skill.moving },
  cover: { when: (t) => hunting(t.raid).some((e) => e.posts) },
  attack: {
    when: (t, s) => !t.teachingMoves && t.raid.enemies.some((e) => !e.dead && e.mesh.visible && e.pos.distanceTo(t.raid.player.pos) < s.range),
    done: (t) => t.attacked,
  },
  onward: { when: (t, s) => t.fought && t.peace >= s.wait && !t.raid.invOpen },
  // 同時有好幾件事可以做：滾輪選過一次就會
  wheel: { when: ({ raid }) => raid.interactions.list.length > 1 && !raid.player.ammoPick, done: ({ raid }) => !!raid.interactions.picked },
  jam: { when: ({ raid }) => !!raid.player.weapon?.jammed || raid.player.weapon?.jamSafe > 0 },
  key_o: teach('KeyO'),
  key_m: teach('KeyM'),
  key_turn: teach('KeyJ', 'KeyK'),
  key_top: teach('KeyL'),
};

/** 新手引導（data/tutorial.js）。只看玩家做了什麼，不擋路；唯一的限制是第一次搜刮只能用 Shift＋左鍵。raid.ui 讀 view 畫出來 */
export class Tutorial {
  /** learned：之前學過的 id；ordered：要不要從頭帶步驟（指定位置試玩時不要） */
  constructor(raid, { steps, tips, grab = null }, { learned = [], ordered = true, onHint = null } = {}) {
    this.raid = raid;
    this.steps = ordered ? steps : [];
    // 劇情地圖、藏身處與模擬器不教按鍵：那裡沒有地圖和撤離點可看
    const plain = !raid.mapInfo.story && !raid.bossTest && !raid.event;
    this.tips = [...tips, ...HINTS.filter((s) => plain || !s.calm)];
    this.quiet = 0;   // 平靜了幾秒，期間沒有其他提示
    this.onHint = onHint;
    this.learned = new Set(learned);
    this.given = raid.player.states.find(holds)?.item.id ?? null; // 一開始就帶著的手弩：教撿槍與裝填時不算
    this.start = raid.player.pos.clone();
    this.last = raid.player.pos.clone();
    this.placed = new Set(raid.containers.filter((c) => c.kind === 'pile')); // 本來就擺在地圖上的物品，離得很遠，不算找得到
    this.walked = this.ran = 0;
    this.healed = this.treated = this.switched = this.attacked = false; // treated：用醫療包止了血
    this.fought = false; // 打過一場了（被敵人盯上，或偷襲得手）
    this.peace = 0;      // 沒有敵人追著打幾秒了
    this.cur = null;  // 顯示中的步驟或提示
    this.t = 0;       // 顯示了幾秒
    this.resting = new Map(); // 沒照做而收起的提示 → 還要隔幾秒
    this.doneT = 0;   // 打勾剩餘秒數
    this.grab = ordered && !this.learned.has('grab') ? grab : null; // 還沒學會 Shift＋左鍵：只能這樣拿
    this.balkT = this.balks = 0;  // 剛剛想用拖曳拿：還要顯示幾秒、總共幾次
    this.before = { heal: null, slot: raid.player.cur, weapon: null, mag: 0 };
  }

  /** 裝在身上的遠程武器，不含一開始就帶著的 */
  get guns() { return this.raid.player.states.filter((w) => holds(w) && w.item.id !== this.given); }
  /** 撿來的槍：裝在身上的，或還在背包裡的 */
  get gun() {
    const { bag } = this.raid.player;
    return this.guns[0]?.item ?? [bag.pockets, bag.pack].flatMap((g) => g?.items ?? []).find((it) => isRanged(it) && it.id !== this.given) ?? null;
  }
  /** 撿來的槍用哪種彈藥 */
  get caliber() { const { gun } = this; return gun ? ITEMS[gun.id].weapon.ammo : 'long'; }
  /** 還沒學完奔跑與翻滾：先不教攻擊 */
  get teachingMoves() { return this.steps.some((s) => s.id === 'moves') && !this.learned.has('moves'); }

  /** 第一次搜刮：不給拖曳，改提示按鍵。回傳有沒有擋下來 */
  balk(item) {
    if (!this.grab) return false;
    this.balkItem = item;
    this.balkT = BALK_TIME;
    this.balks++;
    return true;
  }

  /** 用 Shift＋左鍵拿過一次（放不下也算會了），之後可以拖曳 */
  grabbed() {
    if (!this.grab) return;
    this.grab = null;
    this.balkT = 0;
    this.learned.add('grab');
  }

  carried(test) { const { bag } = this.raid.player; return [bag.pockets, bag.pack].some((g) => g?.items.some(test)); }

  /** 帶著的醫療用品在快捷欄的哪個數字鍵，沒有就是 0 */
  get healKey() {
    return this.raid.player.bag.items().find((it) => it.hot && isHeal(it))?.hot ?? 0;
  }

  update(dt) {
    this.watch();
    const fighting = hunting(this.raid).length > 0;
    if (fighting || this.raid.kills) this.fought = true;
    this.peace = fighting ? 0 : this.peace + dt;
    this.balkT = Math.max(0, this.balkT - dt);
    this.quiet = this.calm && !this.cur ? this.quiet + dt : 0;
    if (this.doneT > 0) {
      this.doneT -= dt;
      if (this.doneT <= 0) this.cur = null;
      return;
    }
    this.t += dt;
    const { cur } = this;
    for (const s of this.steps) {
      if (this.learned.has(s.id)) continue;
      if (STEPS[s.id].done(this, s) || this.gone(s)) this.finish(s);
      else if (s === cur && s.time && this.t >= s.time) { this.resting.set(s.id, Infinity); this.cur = null; }
    }
    for (const s of this.tips) {
      if (this.learned.has(s.id)) continue;
      const { when, done } = TIPS[s.id], rest = this.resting.get(s.id);
      if (done?.(this, s)) this.finish(s);
      else if (HINTS.includes(s)) {
        if (s !== cur || (!(this.t >= s.time) && when(this, s))) continue; // 沒有 time 的一直顯示
        if (s.calm) { if (this.t >= s.time) this.resting.set(s.id, Infinity); }
        else if (s.time && this.t >= HINT_SEEN) this.learn(s);
        this.cur = null;
      }
      else if (s === cur && this.t >= s.time) {
        if (done) this.resting.set(s.id, TIP_REST); // 還沒做過：先收起，下次遇到再出現
        else this.learn(s);
        this.cur = null;
      } else if (rest != null) {
        if (rest > 0) this.resting.set(s.id, rest - dt);
        else if (!when(this, s)) this.resting.delete(s.id); // 這次的情況過去了
      }
    }
    if (this.doneT <= 0) this.choose();
  }

  /** 沒在戰鬥、也沒開著背包 */
  get calm() { return !this.raid.invOpen && !hunting(this.raid).length; }

  learn(s) {
    this.learned.add(s.id);
    if (HINTS.includes(s)) this.onHint?.(s.id);
  }

  finish(s) {
    this.learn(s);
    if (s !== this.cur) return;
    this.doneT = DONE_TIME;
    playTone(740, 0.08, 0.05, 'sine');
  }

  choose() {
    const open = (s) => !this.learned.has(s.id) && !this.resting.has(s.id);
    const from = this.raid.player.pos.distanceTo(this.start);
    const showing = this.tips.indexOf(this.cur);
    const next = this.tips.find((s, i) => open(s) && (i === showing || TIPS[s.id].when(this, s)))
      ?? this.steps.find((s) => open(s) && (from > s.away || (s.away && s === this.cur)))
      ?? this.steps.find((s) => open(s) && !(from > s.near) && (STEPS[s.id].ready?.(this) ?? true)) ?? null;
    if (next !== this.cur) {
      this.cur = next;
      this.t = this.ran = 0;
    }
  }

  /** 記下這一幀玩家做了什麼 */
  watch() {
    const { raid, before: b } = this, p = raid.player, w = p.weapon;
    const step = Math.hypot(p.pos.x - this.last.x, p.pos.z - this.last.z);
    this.last.copy(p.pos);
    if (p.moving) this.walked += step;
    if (p.moving && p.sprinting) this.ran += step;
    if (b.heal?.opened && !p.heal) this.healed = true;
    this.treated = !!b.heal?.staunched;
    if (p.cur !== b.slot && ['Digit1', 'Digit2', 'Digit3'].some((k) => raid.input.wasPressed(k))) this.switched = true;
    this.attacked = !!w && (w.kind === 'melee' ? !!w.melee : w === b.weapon && w.mag < b.mag);
    Object.assign(b, { heal: p.heal, slot: p.cur, weapon: w, mag: w?.mag ?? 0 });
  }

  /** 要找的東西哪裡都沒有了（例如藏進箱子）：不能卡住，當作做過 */
  gone(s) {
    const { find, ready } = STEPS[s.id];
    return !!find && (ready?.(this) ?? true) && !this.targetOf(s);
  }

  get target() { return this.targetOf(this.cur); }

  /** 步驟 s 要找的東西在哪具遺體上：最近的一具，沒有就是 null */
  targetOf(s) {
    const find = STEPS[s?.id]?.find, { pos } = this.raid.player;
    if (!find) return null;
    let best = null;
    for (const c of this.raid.containers) if ((c.body || (c.kind === 'pile' && !this.placed.has(c))) && onBody(c).some((it) => find(it, this)) && (!best || c.pos.distanceTo(pos) < best.pos.distanceTo(pos))) best = c;
    return best;
  }

  /** 同時教的幾個按鍵排成一行，{ } 內是已經做到的 */
  partsText({ parts }) { return parts.map(({ id, text }) => (this.learned.has(id) && this.doneT <= 0 ? `{${text}}` : text)).join('　'); }

  /** 要顯示的提示 { id, text, done 剛做到, nudge 提醒過幾次, at 標在哪個位置上（null = 角色下方）,
   *  item 背包開著時標在哪件物品上方 { loot 在搜刮的那一邊, test(東西) }，null = 畫面上方 }；沒有就是 null */
  get view() {
    const { cur, raid } = this, w = raid.player.weapon;
    if (!cur || !raid.player.alive) return null;
    if (this.grab && this.balkT > 0 && raid.lootTarget) return { id: `${cur.id}|grab`, text: this.grab, done: false, nudge: this.balks, at: null, item: { loot: true, test: (it) => it === this.balkItem } };
    const [far, near] = (this.caliber === 'small' && cur.small) || [cur.text ?? this.partsText(cur), cur.loot];
    let text = cur.hot && this.healKey ? cur.hot.replace('#', this.healKey) : far, at = null, item = null;
    const done = this.doneT > 0;
    if (this.tips.includes(cur)) {
      if (cur.melee && w?.kind === 'melee') text = w.def.backstab > 1 ? cur.stab : cur.melee;
    } else if (raid.invOpen) {
      const { lootTarget: open } = raid, { find, own } = STEPS[cur.id];
      if (open && find && !done && !onBody(open).some((it) => find(it, this))) text = '[Tab] 換一具遺體';
      else {
        text = (open && near) || cur.inv || text;
        const test = open && near ? find : own;
        if (test) item = { loot: !!(open && near), test: (it) => test(it, this) };
      }
    } else if (cur.draw && !this.guns.includes(w)) text = cur.draw;
    else if (!done) at = this.target?.pos ?? null;
    return { id: cur.id, text, done, nudge: Math.floor(this.t / TIP_NUDGE), at, item };
  }
}
