/**
 * 武器調整工具（/weapons.html）的計算。時序照 game/weapon.js 與 player.js：
 * 先排出「每次出手的時間表」（timeline），DPS、爆發、擊殺時間都從它算。
 * 假設玩家操作完美：能開火就開火、近戰一到可接段就接、弓每箭拉滿；不含配件。
 */
import { shotDef } from '../data/items.js';
import { armorHit } from '../data/armor.js';
import { STATUS } from '../data/status.js';
import {
  AIM_MUL, BLOOM_MAX, BOW_COOL, CHAIN_AT, CRIT_MUL, HIP_MUL, HIT_RADIUS,
  MOVE_SPREAD, MOVE_SPREAD_BOW, PELLET_AIM_MUL, PELLET_HIP_MUL, hipAdd, settleBloom,
} from '../data/combatRules.js';

/** 打空後裝滿要幾秒（逐發裝填 = 每發秒數 × 彈匣） */
const fullReload = (def) => (def.reload ?? 0) * (def.reloadEach ? def.mag : 1);

export const BURST_TIME = 2; // 「爆發」算開打後幾秒內的傷害

/**
 * 前 n 次出手：[{ t 秒, dmg 每顆傷害, pellets, pen, spread 武器散佈, bloom 射擊擴散, bleed }]
 * t = 0 是按下攻擊的瞬間（彈匣全滿、弓還沒拉、近戰還沒起手）
 */
export function timeline(def, shot, n) {
  const out = [];
  if (def.kind === 'melee') {
    let t = 0;
    for (let i = 0; i < n; i++) {
      const s = def.combo[i % def.combo.length];
      t += s.windup;
      out.push({ t, dmg: s.damage, pellets: 1, pen: s.pen ?? def.pen, spread: 0, bleed: !!s.bleed, blunt: !!s.blunt });
      t += s.recover * (s.chainAt ?? CHAIN_AT);
    }
    return out;
  }
  if (def.kind === 'bow') {
    for (let i = 0; i < n; i++) {
      out.push({ t: def.draw + i * (def.draw + BOW_COOL), dmg: shot.dmgMax, pellets: 1, pen: shot.pen, spread: shot.spreadMin });
    }
    return out;
  }
  let t = 0, mag = def.mag, burst = 0, bloom = 0;
  for (let i = 0; i < n; i++) {
    if (!burst && def.burst) burst = def.burst;
    const last = def.lastBurstPen && burst === 1 ? def.lastBurstPen : 0;
    out.push({ t, dmg: shot.damage, pellets: shot.pellets || 1, pen: shot.pen + last, spread: shot.spread, bloom, blunt: !!shot.blunt });
    mag--;
    let wait = 60 / (def.rpm || 60);
    if (burst > 0) burst--;
    if (mag <= 0) burst = 0;
    if (burst > 0) wait = def.burstGap;
    else if (def.cycle && mag > 0) wait = Math.max(wait, def.cycle);
    if (mag <= 0) { wait = Math.max(wait, fullReload(def)); mag = def.mag; }
    bloom = Math.min(bloom + (def.bloom || 0), BLOOM_MAX);
    bloom = settleBloom(bloom, 0, wait);
    t += wait;
  }
  return out;
}

/** 幾次出手算一輪：一個彈匣、一套連段、一箭 */
const roundSize = (def) => (def.kind === 'melee' ? def.combo.length : def.kind === 'bow' ? 1 : def.mag);

/** 實際散佈半角（同 player.js 的 spreadOf） */
function realSpread(def, { spread, bloom = 0 }, sit) {
  const pel = (def.pellets || 1) > 1;
  const mul = sit.aim ? (pel ? PELLET_AIM_MUL : AIM_MUL) : (pel ? PELLET_HIP_MUL : HIP_MUL);
  const own = sit.aim ? mul : mul * (def.hipSpread ?? 1); // 射擊擴散不乘 hipSpread
  return (spread + (sit.moving ? (def.kind === 'bow' ? MOVE_SPREAD_BOW : MOVE_SPREAD) : 0)) * own + bloom * mul + (sit.aim ? 0 : hipAdd(def));
}

/** 準星對準時，一顆彈丸在距離 dist 打中人的機率（角度是兩個亂數相加的三角分佈，見 raid.js 的 fireHitscan） */
function hitChance(def, shot, sit) {
  if (def.kind === 'melee') return 1; // 近戰一律當作貼身打得到
  if (sit.dist > def.range + HIT_RADIUS) return 0;
  const s = realSpread(def, shot, sit);
  const a = Math.asin(Math.min(1, HIT_RADIUS / Math.max(HIT_RADIUS, sit.dist)));
  return a >= s ? 1 : 1 - (1 - a / s) ** 2;
}

const newArmor = (target) => [target.body, target.head].map((id) => (id ? { id } : null));

/** 對目標打到死：{ time, hits }；打不死回傳 null。傷害用命中率的期望值 */
function kill(def, events, sit) {
  const armor = newArmor(sit.target);
  const bleed = STATUS.bleed;
  let hp = sit.target.hp, t0 = 0, stacks = [];
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    // 兩次出手之間的流血：每層各自計時
    for (let t = t0; stacks.length && t < e.t;) {
      const next = Math.min(e.t, ...stacks);
      const rate = stacks.length * bleed.dps;
      if (hp <= rate * (next - t)) return { time: t + hp / rate, hits: i };
      hp -= rate * (next - t);
      t = next;
      stacks = stacks.filter((x) => x > t + 1e-9);
    }
    t0 = e.t;
    const crit = sit.crit && def.kind !== 'melee';
    const raw = e.dmg * e.pellets * hitChance(def, e, sit) * (crit ? CRIT_MUL : 1);
    if (raw > 0) {
      const r = armorHit(armor, raw, def.kind === 'melee' ? 'melee' : 'ranged', e.pen, crit, e.blunt);
      hp -= r.dmg;
      if (e.bleed && r.pen) {
        if (stacks.length >= bleed.max) stacks.shift();
        stacks.push(e.t + bleed.dur);
      }
    }
    if (hp <= 1e-6) return { time: e.t, hits: i + 1 };
  }
  return null;
}

/**
 * 一把武器的所有計算結果。w 是 { value, def }；
 * sit 情境：{ ammo 'base'|'ap', aim, moving, crit, dist, target { hp, body, head } }
 */
export function metrics(w, sit, ammoId) {
  const def = w.def;
  const melee = def.kind === 'melee';
  const shot = melee ? def : shotDef(def, ammoId);
  const n = roundSize(def);
  const ev = timeline(def, shot, Math.max(400, n * 2 + 1));
  const total = (list, chance) => list.reduce((s, e) => s + e.dmg * e.pellets * (chance ? hitChance(def, e, sit) : 1), 0);
  const period = ev[n].t - ev[0].t;
  const round = ev.slice(0, n);
  // 流血：命中次數 × 持續時間 ÷ 一輪時間 = 平均層數
  const layers = Math.min(STATUS.bleed.max, round.filter((e) => e.bleed).length * STATUS.bleed.dur / period);
  const bleedDps = layers * STATUS.bleed.dps;
  const burst = ev.filter((e) => e.t <= BURST_TIME + 1e-9);
  const k = kill(def, ev, sit);
  const trigger = melee ? 1 : def.burst || 1;
  const dps = total(round) / period + bleedDps;
  return {
    hit: melee ? Math.max(...def.combo.map((s) => s.damage)) : total(ev.slice(0, trigger)),
    round: total(round),
    burst: total(burst),
    dps,
    distDps: total(round, true) / period + bleedDps,
    ttk: k ? k.time : Infinity,
    hits: k ? k.hits : Infinity,
    pen: shot.pen ?? 0,
    range: melee ? Math.max(...def.combo.map((s) => s.range)) : def.range,
    chance: total(round, true) / total(round),
    spread: melee ? 0 : realSpread(def, ev[0], sit) * 180 / Math.PI,
    reload: fullReload(def),
    noise: def.noise,
    move: def.move,
    aimTime: melee ? 0 : def.aimTime,
    perK: dps / (w.value / 1000),
    backstab: melee ? def.combo[0].damage * def.backstab : null,
    period,
  };
}

// 全面壓制的比較項目：[欄位, 越大越好 1／越小越好 -1]
const DOMINATE = [['value', -1], ['hit', 1], ['burst', 1], ['dps', 1], ['ttk', -1], ['range', 1], ['pen', 1],
  ['spread', -1], ['noise', -1], ['move', 1], ['aimTime', -1]];

/** a 是否全面壓制 b：同欄位、同為遠程或近戰，每一項都不輸且至少一項明顯較好。row = { slot, melee, value, m } */
export function dominates(a, b) {
  if (a === b || a.slot !== b.slot || a.melee !== b.melee) return false;
  let better = false;
  for (const [key, dir] of DOMINATE) {
    const x = key === 'value' ? a.value : a.m[key], y = key === 'value' ? b.value : b.m[key];
    if (x === y) continue;
    if ((x - y) * dir < -1e-6) return false;
    if (Math.abs(x - y) > Math.abs(y) * 0.03) better = true;
  }
  return better;
}
