import { FRIENDS, HUNT_DRILL, HUNT_SKIP, FRIEND_GIFT, FRIEND_LINES, FRIEND_NAMES, LOCAL_EVENTS } from '../data/localEvents.js';
import { BOSS_DROPS, BOSS_NAMES, ITEMS, makeItem, rollTable } from '../data/items.js';
import { rollMercenaryLoadout } from '../data/mercenaryLoadout.js';
import { pick, rand, shuffle } from '../core/util.js';
import { FriendSquad } from './friendSquad.js';
import { LocalKind } from './localKind.js';
import { createSquad } from './mercenaries.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const { hunt: HUNT, escort: ESCORT } = FRIENDS;
const ROAM = [80, 220];     // 趕路時下一個目的地多遠（公尺）
const GOAL_REACHED = 5;
const LOST = 5;             // 走不到目的地幾次就放棄
const CORPSE_REACH = 3;     // 領隊離 Boss 屍體多近開始搜（公尺）
const FAR_NEWS = 500;       // 太遠的事件不提（公尺）
const PARTING = 30;         // 時間到還在交戰，最多再等多久才告別（秒）
const DIRECTIONS = ['南', '東南', '東', '東北', '北', '西北', '西', '西南'];

const weighted = (table) => {
  let r = Math.random() * Object.values(table).reduce((a, b) => a + b, 0);
  return Number((Object.entries(table).find(([, w]) => (r -= w) < 0) ?? Object.entries(table)[0])[0]);
};

/**
 * 奧托的熟人：要物資、打聽消息、一起打 Boss、同行，四選一。小隊怎麼走、打誰在 friendSquad.js，數值與台詞在 data/localEvents.js。
 * phase：idle 自己休息或趕路 → hunt 去打 Boss（tale 是進度）或 escort 和玩家同行 → 告別（事件結束，小隊自己走去撤離點）
 */
export class Friends extends LocalKind {
  start() {
    const { raid, variant, map } = this, { world } = raid, [x, z] = world.toCell(this.site.x, this.site.z);
    const size = variant.size ?? weighted(FRIENDS.sizes), heavy = variant.heavy ?? Math.random() < FRIENDS.heavy[size > 1 ? 1 : 0];
    const boss = !map.easy && (variant.invite ?? Math.random() < HUNT.chance) ? this.findBoss(variant.invite ? Infinity : HUNT.range) : null;
    this.names = shuffle([...FRIEND_NAMES]);
    this.boss = boss;       // 想去打的那一位
    this.phase = 'idle';
    this.roams = variant.moving ?? Math.random() < FRIENDS.moving;
    this.limit = rand(...FRIENDS.time);
    this.chosen = false;    // 四個選項已經選過一項
    this.refs = { gift: {}, news: {}, hunt: {}, escort: {} };
    this.awayT = 0;
    const squad = this.squad = createSquad(raid, `friends-${Math.round(raid.elapsed)}`, { x, z, pos: this.site }, Infinity, FriendSquad);
    squad.onWarn = () => this.d.msg(`${squad.leader.nick}：喂！看清楚再打！`, 'danger');
    squad.onBetray = () => this.d.msg('奧托的熟人和你翻臉了', 'danger');
    squad.onMurder = () => this.shun();
    // 要去打 Boss 的人不會只帶短刀
    const weights = { ...raid.difficulty.mercenaries, ...(boss && { light: 0 }) };
    this.d.jobs.push({
      left: size,
      add: () => {
        const n = squad.members.length;
        const m = squad.recruit({ gear: rollMercenaryLoadout(weights, { heavy: heavy && n === size - 1, evasions: FRIENDS.evade.skills, arms: FRIENDS.arms[size]?.[n] }), drill: boss && HUNT_DRILL });
        m.nick = this.names[n];
        m.name = `奧托的熟人・${m.nick}`;
      },
      done: () => {
        squad.leader = squad.members[0];
        raid.mercenaries.push(...squad.members);
        this.d.join(squad.members);
        this.l.squads.push(squad);
        this.ready = true;
      },
    });
  }

  /** 這一局之後，連同接下來幾局都不再遇到熟人 */
  shun() {
    this.d.shunned = true;
    if (this.d.clock) this.d.clock.shunned = FRIENDS.shun;
  }

  /** 最近的一位有遺物可拿、走得到的 Boss */
  findBoss(range) {
    const { raid, site } = this;
    return raid.bosses.filter((b) => b.alive && BOSS_DROPS[b.typeId] && !HUNT_SKIP.includes(b.typeId) && !b.marching && flat(b.pos, site) <= range && raid.world.connected(site, b.pos))
      .sort((a, b) => flat(a.pos, site) - flat(b.pos, site))[0] ?? null;
  }

  bossName(b = this.boss) { return BOSS_NAMES[b.typeId] ?? b.name; }
  get solo() { return this.squad.members.length === 1; }
  get playerGap() { return flat(this.squad.leader.pos, this.raid.player.pos); }

  // ---------- 進度 ----------
  update(dt) {
    this.t += dt;
    const { squad } = this;
    if (!this.ready) return false;
    if (!squad.alive.length) {
      if (this.phase !== 'idle' && !squad.killed) this.d.msg(this.solo ? '奧托的熟人倒下了' : '奧托的熟人全倒下了', 'danger');
      return true;
    }
    if (!squad.leader.alive) return false; // 下一格小隊會換領隊
    this.site = squad.leader.pos;
    if (squad.betrayed) return (this.angryT = (this.angryT ?? 0) + dt) > 120;
    if (this.phase === 'hunt') return this.updateHunt(dt);
    if (this.phase === 'escort') return this.updateEscort(dt);
    if (this.boss && !this.boss.alive) this.boss = null;
    this.idle();
    return this.t > this.limit && squad.mode !== 'meet' && !squad.fighting;
  }

  /** 還沒和玩家同行：休息或趕路，玩家走近就停下來 */
  idle() {
    const { squad, raid } = this, gap = Math.min(...squad.alive.map((m) => flat(m.pos, raid.player.pos)));
    if (gap < (squad.mode === 'meet' ? FRIENDS.forget : FRIENDS.notice)) { squad.mode = 'meet'; return; }
    if (!this.roams) { squad.mode = 'camp'; return; }
    if (squad.mode !== 'walk' || !squad.goal || squad.stuck > LOST || flat(squad.goal, squad.leader.pos) < GOAL_REACHED) {
      if (squad.mode === 'walk' || !squad.goal) squad.goal = this.l.search((pos) => { const d = flat(pos, this.site); return d >= ROAM[0] && d <= ROAM[1]; });
      squad.stuck = 0;
      squad.mode = squad.goal ? 'walk' : 'camp';
      if (!squad.goal) this.roams = false;
    }
  }

  // ---------- 一起打 Boss ----------
  startHunt() {
    if (!this.boss?.alive) return false; // 說話時 Boss 被打倒了，還可以選別的
    this.phase = 'hunt';
    this.tale = 'lead'; // lead 帶路 → fight 開打 → loot 他們先搜
    this.huntT = 0;
    this.together = this.squad.joined = true;
    this.squad.goal = this.boss.pos.clone();
    this.squad.mode = 'lead';
    this.boss.fromPlayer ??= 0;
  }

  updateHunt(dt) {
    const { squad, boss } = this;
    this.huntT += dt;
    if (this.tale === 'loot') return this.updateLoot(dt);
    if (!boss.alive) return true; // 被別人打倒了，onKill 已經處理過說法
    if (this.together) this.keepPace(dt);
    if (this.huntT > HUNT.limit) { this.d.msg('他們放棄這次的目標，先走了', 'end'); return true; }
    const seen = squad.alive.some((m) => m.canSee(boss));
    if (this.tale === 'lead' && (flat(squad.leader.pos, boss.pos) < HUNT.engage || seen || squad.foes.has(boss))) {
      if (squad.mode === 'hold' && !squad.foes.has(boss)) return false; // 等玩家跟上再動手
      this.tale = 'fight';
      this.d.msg(this.together ? `前面就是${this.bossName()}，動手！` : `奧托的熟人和${this.bossName()}打起來了`, 'danger');
    }
    if (this.tale === 'fight') {
      squad.mode = 'fight';
      for (const o of [boss, ...boss.members ?? []]) if (o.alive) squad.foes.add(o);
    }
    this.aimGoal(dt);
    if (squad.stuck > LOST * 3) { this.d.msg('他們找不到路過去，先走了', 'end'); return true; }
    if (squad.mode === 'lead') squad.stuck = squad.leader.path.length ? 0 : squad.stuck;
    return false;
  }

  /** 領隊的目的地：看得到 Boss 的射擊位置，找不到就直接走過去 */
  aimGoal(dt) {
    const { squad, boss, raid } = this, { world } = raid, [near, far] = HUNT_DRILL.stand, from = squad.leader.pos;
    this.goalT = (this.goalT ?? 0) - dt;
    if (this.goalT > 0 && flat(squad.goal, from) > 2) return;
    this.goalT = 3;
    let best = null;
    if (flat(from, boss.pos) < HUNT.engage * 2) for (let i = 0; i < 40; i++) {
      const q = world.randomFloorNear(boss.pos, far);
      if (q && flat(q, boss.pos) >= near && (!best || flat(q, from) < flat(best, from)) && world.hasSightLOS(q.x, q.z, boss.pos.x, boss.pos.z, q.y, boss.pos.y)) best = q;
    }
    squad.goal = best ?? boss.pos.clone();
  }

  /** 玩家落後就停下來等，等太久或離太遠就自己去打 */
  keepPace(dt) {
    const { squad, playerGap: gap } = this, behind = gap > HUNT.wait;
    if (this.tale === 'lead' && !squad.fighting) squad.mode = behind ? 'hold' : 'lead';
    if (gap > HUNT.lost || (this.tale === 'lead' && behind)) this.awayT += dt; else this.awayT = 0;
    if (gap <= HUNT.lost && this.awayT <= HUNT.patience) return;
    // 開打後拉開距離可能只是在閃躲，一樣給一段時間
    if (this.tale === 'fight' && this.awayT <= HUNT.patience) return;
    this.together = squad.joined = false;
    if (this.tale === 'lead') squad.mode = 'lead';
    this.d.msg('他們不等你了，自己去打', 'end');
  }

  /** 他們打倒的 Boss：玩家出過力就算一起打贏 */
  credits(e, killer) {
    return e === this.boss && this.phase === 'hunt' && this.together && killer?.squad === this.squad && e.fromPlayer >= e.maxHp * HUNT.share;
  }

  onKill(e, killer) {
    const { squad, raid } = this, ours = killer?.squad === squad;
    if (this.phase === 'escort' && ours && e.corpse) this.claim(e.corpse, killer);
    if (e !== this.boss || this.phase !== 'hunt') return;
    if (!ours) {
      const p = raid.player;
      if (killer === p || killer?.summoner === p) this.d.msg(this.together ? '最後一刀是你的，東西都歸你' : `${this.bossName()}倒下了`, 'chance');
      else this.d.msg(`${this.bossName()}被別人打倒了`, 'end');
      return;
    }
    this.tale = 'loot';
    this.lootT = this.deadT = 0;
    this.looted = false;
    squad.mode = 'loot';
    squad.goal = e.corpse.pos.clone();
    e.corpse.guard = () => (!this.looted && !squad.betrayed && squad.alive.length ? '他們打倒的，讓他們先挑' : '');
    this.d.msg(this.together ? '最後一刀是他們的，讓他們先挑' : `奧托的熟人打倒了${this.bossName()}`, 'chance');
  }

  updateLoot(dt) {
    const { squad, boss } = this, c = boss.corpse, lead = squad.leader;
    this.deadT += dt;
    if (!lead.sees && flat(lead.pos, c.pos) < CORPSE_REACH) this.lootT += dt;
    if (this.lootT < HUNT.loot && this.deadT < HUNT.lootLimit) return false;
    this.takeSpoils(c, lead, !this.together);
    this.looted = true;
    this.d.msg(this.together ? '他們挑好了，剩下的都是你的' : 'Boss 被他們搜光了', 'end');
    return true;
  }

  /** 領隊拿走 Boss 的東西：全部，或一件遺物加一半的物資。打倒他就會掉出來 */
  takeSpoils(c, lead, all) {
    const { raid } = this, { body } = c, relics = BOSS_DROPS[this.boss.typeId];
    const worn = [
      ...body.weapons.map((it, i) => ({ it, off: () => raid.setBodyWeapon(c, i, null) })),
      ...body.armor.map((it, i) => ({ it, off: () => raid.setBodyArmor(c, i, null) })),
    ].filter(({ it }) => it);
    const loose = [c.grid, c.overflow].filter(Boolean).flatMap((g) => g.items.map((it) => ({ it, off: () => g.remove(it) })));
    const every = [...worn, ...loose], relic = ({ it }) => relics.includes(it.id);
    const supplies = shuffle(loose.filter((o) => !relic(o) && ITEMS[o.it.id].rarity < 6));
    const taken = all ? every : [...shuffle(every.filter(relic)).slice(0, 1), ...supplies.slice(0, Math.ceil(supplies.length / 2))];
    for (const { it, off } of taken) {
      off();
      delete it.hidden;
      lead.unpackedLoot.push(it);
    }
    if (raid.lootTarget === c) raid.ui.invDirty = true;
  }

  // ---------- 同行 ----------
  startEscort() {
    const { squad } = this;
    this.phase = 'escort';
    this.escortT = rand(...ESCORT.time);
    this.awayT = 0;
    squad.mode = 'escort';
    squad.joined = true;
    this.claims = []; // 他打倒、還沒搜的屍體 { c, friend, t 已經留了多久 }
  }

  updateEscort(dt) {
    const { squad } = this;
    this.escortT -= dt;
    this.updateClaims(dt);
    // 正在繞路找玩家就不算跟丟
    if (this.playerGap <= ESCORT.lost) this.awayT = 0;
    else if (!squad.regrouping) this.awayT += dt;
    if (this.awayT > ESCORT.patience) { this.d.msg(`${squad.leader.nick}跟丟了你，自己走了`, 'end'); return true; }
    if (this.escortT > 0 || (squad.fighting && this.escortT > -PARTING)) return false;
    this.d.msg(`${squad.leader.nick}：我就送到這裡，保重！`, 'end');
    return true;
  }

  /** 他打倒的人讓他先搜：直到他搜完、沒有想要的、遲遲沒去搜、死了、背包滿了或離開 */
  claim(c, friend) {
    const { squad } = this;
    c.claim = squad;
    c.guard = (who) => (c.claim === squad && who?.squad !== squad && this.phase === 'escort' && squad.joined && friend.alive && !friend.full ? `${friend.nick}打倒的，讓他先搜` : '');
    this.claims.push({ c, friend, t: 0 });
  }

  updateClaims(dt) {
    const { squad } = this;
    this.claims = this.claims.filter((o) => {
      const { field } = o.friend, busy = squad.fighting || field.heal || field.target;
      if (!busy) o.t += dt;
      if (!squad.regrouping && o.t < ESCORT.claim && (field.target === o.c || field.wants(o.c))) return true;
      o.c.claim = null;
      return false;
    });
  }

  end() {
    const { squad } = this;
    if (this.phase === 'idle' && !squad.betrayed && squad.alive.length && this.playerGap < FRIENDS.forget * 2) this.d.msg('奧托的熟人先走一步了', 'end');
    this.phase = 'over';
    squad.betrayed = squad.betrayed && this.angryT <= 120; // 找不到玩家太久，就不找了
    for (const m of squad.alive) m.fitHp();
    if (!squad.betrayed) squad.depart();
  }

  // ---------- 對話 ----------
  /** 物資、消息、打 Boss、同行只能選一項，選完就沒有別的可談 */
  actions() {
    const { squad, raid } = this;
    if (!this.ready || this.chosen || squad.betrayed || squad.fighting || this.phase !== 'idle') return [];
    const { dialogue } = raid, near = squad.alive.filter((m) => dialogue.inReach(m.pos)).sort((a, b) => dialogue.distance(a.pos) - dialogue.distance(b.pos))[0];
    if (!near) return [];
    const topic = (id, open, pages, close, done) => dialogue.opening({
      ref: this.refs[id], name: near.nick, pos: near.pos, person: near, open, pages, close, done: () => { this.chosen = done() !== false; },
    });
    const say = (id) => (this.said ??= {})[id] ??= pick(FRIEND_LINES[id]);
    const list = [topic('gift', '要一些物資', [say('gift')], '收下物資', () => this.gift())];
    if (this.news === undefined) this.news = this.findNews();
    const { news } = this;
    if (news) list.push(topic('news', '打聽消息', [say('news').replace('{news}', news.text)], '標在地圖上', () => this.shareNews(news)));
    if (this.boss?.alive) list.push(topic('hunt', `一起去打${this.bossName()}`, FRIEND_LINES[this.solo ? 'huntAlone' : 'hunt'].map((s) => s.replace('{boss}', this.bossName())), '一起去', () => this.startHunt()));
    if (this.solo) list.push(topic('escort', '邀他同行', FRIEND_LINES.escort, '一起走', () => this.startEscort()));
    return list;
  }

  /** 送一些物資，放不下的擺在腳邊 */
  gift() {
    const { raid } = this, p = raid.player, ammo = p.weapon?.def.ammo;
    const items = [...rollTable(FRIEND_GIFT.table), ...(ammo ? [makeItem(ammo, FRIEND_GIFT.ammo)] : [])];
    const left = items.filter((it) => p.bag.add(it) > 0);
    raid.ui.invDirty = true;
    if (!left.length) return;
    raid.addContainer('pile', p.pos, left);
    this.d.msg('背包已滿，放不下的在腳邊', 'chance');
  }

  /** 一處待命事件或一位 Boss（各半，只有一種就說那一種） */
  findNews() {
    const { l, raid, site } = this, near = (a, b) => flat(a.pos, site) - flat(b.pos, site);
    if (!l.waiting.length && !raid.bosses.some((b) => b.alive)) l.place();
    const event = l.waiting.filter((w) => flat(w.pos, site) < FAR_NEWS).sort(near)[0], boss = raid.bosses.filter((b) => b.alive && b !== this.boss).sort(near)[0] ?? (this.boss?.alive ? this.boss : null);
    if (!event && !boss) return null;
    const useEvent = event && (!boss || Math.random() < 0.5), target = useEvent ? event : boss;
    const pos = target.pos.clone(), where = this.bearing(pos);
    return { target, event: !!useEvent, pos, text: useEvent ? `${where}有動靜，像是「${LOCAL_EVENTS[event.id].name}」` : `${this.bossName(boss)}就在${where}` };
  }

  bearing(pos) {
    const { site } = this, d = flat(pos, site), a = Math.atan2(pos.x - site.x, pos.z - site.z);
    return `${DIRECTIONS[(Math.round(a / (Math.PI / 4)) + 8) % 8]}邊大約 ${Math.max(10, Math.round(d / 10) * 10)} 公尺的地方`;
  }

  shareNews(news) {
    const { l } = this, { target } = news;
    if (news.event) target.t = 0; // 重新算待命時間，不會剛講完就不見
    l.tips.push({ pos: news.pos, r: news.event ? 30 : 20, ...(news.event ? { tone: LOCAL_EVENTS[target.id].tone, icon: LOCAL_EVENTS[target.id].icon, label: LOCAL_EVENTS[target.id].name } : { tone: 'danger', icon: 'helm', label: this.bossName(target) }), over: () => (news.event ? !l.waiting.includes(target) : !target.alive) });
  }

  // ---------- 給畫面用 ----------
  shows(e) { return this.squad.joined && e.alive && this.squad.spotted.has(e); }

  marks() {
    const at = this.spot();
    if (this.phase === 'hunt' && this.boss.alive) return [at, { ...this.circle(20, this.boss.pos), tone: 'danger' }, this.spot(this.boss.pos, { tone: 'danger', icon: 'helm', label: this.bossName() })];
    return this.phase === 'idle' ? [this.circle(20), at] : [at];
  }

  left() {
    if (!this.ready || this.squad.betrayed) return null;
    return this.phase === 'escort' ? this.escortT : this.phase === 'hunt' ? (this.tale === 'loot' ? null : HUNT.limit - this.huntT) : this.limit - this.t;
  }

  text() {
    const { squad } = this;
    if (!this.ready) return '帽子上插著藍羽毛';
    if (squad.betrayed) return '他們和你翻臉了';
    if (this.phase === 'escort') return squad.regrouping ? `${squad.leader.nick}正避開敵人，繞路來找你` : this.awayT ? '你離太遠了，他快跟丟了' : `${squad.leader.nick}和你同行`;
    if (this.phase === 'hunt') {
      if (this.tale === 'loot') return '他們正在搜 Boss';
      if (!this.together) return `他們自己去打${this.bossName()}`;
      if (squad.mode === 'hold') return '他們停下來等你';
      return this.tale === 'fight' ? `一起打倒${this.bossName()}，最後一刀決定東西歸誰` : `跟著他們去找${this.bossName()}`;
    }
    const n = squad.alive.length;
    return `${n === 1 ? '一個人' : `${n} 個人`}${this.roams ? '正在趕路' : '在休息'}，帽子上插著藍羽毛`;
  }
}
