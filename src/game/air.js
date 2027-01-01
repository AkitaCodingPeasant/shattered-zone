import * as THREE from 'three';
import { playLayers } from '../core/audio.js';
import { angleDiff, clamp } from '../core/util.js';
import {
  AIR_AI, AIR_BLINK, AIR_CHAIN, AIR_DODGE, AIR_DRINK, AIR_HITS, AIR_MANA, AIR_PALM, AIR_PICK, AIR_PIERCE, AIR_PROFILE, AIR_SLASH, AIR_SPENT,
} from '../data/air.js';
import { AIR_CUES } from '../data/airSounds.js';
import { HIT_RADIUS } from '../data/combatRules.js';
import { hitLayers } from '../data/meleeSounds.js';
import { Afterimages } from './afterimages.js';
import { AIR_CLIPS, airStance, poseAir } from './airMotion.js';
import { ClipBoss, flatDist } from './clipBoss.js';
import { makeWarning } from './ronin.js';

const BLUE = 0x6fc4ff;
const RED = 0xff3a28, YELLOW = 0xffc93a; // 黃色：這一擊會穿過矮掩體
const BLINK_SPEED = AIR_DODGE.dist / AIR_BLINK.time;
const SWORD = { kind: 'melee', id: 'greatsword' }; // 砍中的聲音比照大劍
const SWEEP = { range: 2.8, arc: Math.PI * 1.1 }; // 瞬斬收尾的弧形刀光，只是畫面
/** 各招從什麼時候起算收招：之後可以多花魔力取消，改成閃避 */
const RECOVER = {
  slash: AIR_SLASH.hit + AIR_SLASH.dash + 0.05, chain: AIR_CHAIN.hits[2] + 0.2, palm: AIR_PALM.hit + 0.12, pierce: AIR_PIERCE.hit + 0.15,
  blink: AIR_BLINK.time, blinkF: AIR_BLINK.time,
};
/** 出手之前隨時可以放棄這一招去閃避 */
const COMMIT = { slash: AIR_SLASH.hit, chain: AIR_CHAIN.hits[0], palm: AIR_PALM.hit, pierce: AIR_PIERCE.hit };
/** 一段衝刺斬，n 是第幾刀 */
const dashes = (at) => at.map((hit) => ({ hit, lock: hit - AIR_HITS.dash.lock }));
const CUTS = { slash: dashes([AIR_SLASH.hit]), chain: dashes(AIR_CHAIN.hits.slice(0, 2)) };

/**
 * 艾爾。出招、前衝、閃避都花同一份魔力（AIR_MANA），沒有無敵：閃避是真的移出彈道，被逼到沒路、沒看到或貼身開槍就躲不掉。
 *  有魔力：blink 閃避，slash／chain／palm／pierce 進攻，blinkF 拉近距離
 *  沒魔力：drink 喝藥水補滿；藥水喝完後是 spent 力竭。這兩段時間閃不了，護甲也歸零
 */
export class Air extends ClipBoss {
  constructor(raid, pos) {
    super(raid, 'air', pos, 'raider', AIR_PROFILE, AIR_CLIPS);
    this.mana = AIR_MANA.max;
    this.flasks = AIR_MANA.flasks;
    this.circle = 1;      // 對峙時往哪一側繞
    this.warnings = Object.fromEntries(['dash', 'cleave', 'palm', 'pierce'].map((id) => {
      const { range, arc, width, lunge = 0 } = AIR_HITS[id];
      return [id, makeWarning({ range: range + lunge, arc, width })];
    }));
    raid.scene.add(...Object.values(this.warnings));
    const light = new Set(Object.values(this.mesh.userData.mana));
    this.fx = new Afterimages(raid.scene, this.mesh, { color: 0x4f9fe8, count: 5, life: 0.26, opacity: 0.4, skip: (o) => light.has(o) });
  }

  stance(state, gait) { return airStance(state, gait); }

  // ---------- 魔力 ----------
  afford(kind, extra = 0) { return this.mana >= AIR_MANA.cost[kind] + extra; }
  /** 花魔力出招，extra 是取消收招的加價 */
  cast(kind, data, extra = 0) {
    this.mana = Math.max(0, this.mana - AIR_MANA.cost[kind] - extra);
    return this.play(kind, data);
  }
  refill() {
    if (this.flasks > 0) { this.flasks--; this.play('drink', { exposed: true }); }
    else this.play('spent', { exposed: true });
  }

  // ---------- 找下一招 ----------
  think(dt) {
    if (!this.afford('blink')) { this.refill(); return; }
    const { target } = this, P = AIR_PICK;
    if (!this.sees || !target) { this.pursue(dt, this.t.run, AIR_AI.giveUp); return; }
    this.lostT = 0;
    const d = flatDist(this.pos, target.pos), yaw = this.yawTo(target.pos), ready = this.gapT <= 0 || this.healing;
    this.face(yaw, dt, AIR_AI.turn);
    if (!this.exposed) {
      // 對手躲在矮掩體後面：隔著掩體打穿，不然就繞過去
      if (ready && d <= P.pierce.range && this.afford('pierce')) this.cast('pierce', { hits: new Set() });
      else this.chase(dt, target.pos, this.t.run);
      return;
    }
    const clear = this.straightTo(target.pos, 0.1);
    if (ready && this.choose(d, yaw, clear)) return;
    if (d > AIR_AI.far || !clear) { this.chase(dt, target.pos, this.t.run); return; }
    this.path = [];
    if (!this.walk(dt, yaw + this.circle * (d < AIR_AI.keep ? 2.2 : 1.3), AIR_AI.strafe)) this.circle *= -1;
  }

  /** 依距離挑招，回傳有沒有出手 */
  choose(d, yaw, clear) {
    const P = AIR_PICK, lucky = (kind) => d <= P[kind].range && this.afford(kind) && Math.random() < P[kind].chance;
    const start = (kind) => { this.cast(kind, { hits: new Set() }); return true; };
    if (lucky('palm')) return start('palm');
    if (clear && lucky('chain')) return start('chain');
    if (clear && d <= P.slash.range) return start('slash');
    if (lucky('pierce')) return start('pierce');
    if (d <= P.rush || !clear) return false;
    const turn = [0.35, -0.35].sort(() => Math.random() - 0.5).find((o) => this.open(yaw + o, P.dashTo));
    if (turn == null) return false;
    this.startBlink(yaw + turn, P.dashTo, 'blinkF');
    return true;
  }

  finish() {
    this.circle = Math.random() < 0.5 ? 1 : -1;
    this.idle(AIR_AI.gap);
  }

  advance(dt, a) {
    switch (a.kind) {
      case 'slash': case 'chain': this.advanceCuts(dt, a); break;
      case 'palm': this.advanceBurst(dt, a, AIR_HITS.palm, AIR_PALM); break;
      case 'pierce': this.advanceBurst(dt, a, AIR_HITS.pierce, AIR_PIERCE); break;
      case 'blink': case 'blinkF': this.advanceBlink(dt, a); break;
      case 'drink':
        if (a.t >= AIR_DRINK.toss) this.mana = AIR_MANA.max;
        if (a.t >= AIR_DRINK.end) this.finish();
        break;
      case 'spent':
        if (a.t < AIR_SPENT.end) break;
        this.mana = AIR_MANA.rest;
        this.finish();
    }
  }

  // ---------- 瞬斬、折光連斬 ----------
  advanceCuts(dt, a) {
    const time = a.kind === 'slash' ? AIR_SLASH.dash : AIR_CHAIN.dash, H = AIR_HITS.dash;
    const n = CUTS[a.kind].findIndex(({ hit }) => a.t < hit + time + 0.04), cut = CUTS[a.kind][n];
    if (!cut) {
      if (a.kind === 'chain') this.advanceCleave(dt, a);
      if (!this.dead && this.act === a && a.t >= (a.kind === 'slash' ? AIR_SLASH : AIR_CHAIN).end) this.finish();
      return;
    }
    if (a.n !== n) Object.assign(a, { n, hits: new Set(), moved: 0, cut: false, locked: false });
    if (!a.locked) {
      this.face(this.yawTo(this.lastKnown), dt, 16);
      a.reach = Math.min(H.lunge, flatDist(this.pos, this.lastKnown) + H.past);
      a.anchor = this.pos.clone();
      a.locked = a.t >= cut.lock;
    }
    if (a.t < cut.hit) { this.raid.warnOfMelee(this, { ...H, range: H.range + a.reach }, cut.hit - a.t, a); return; }
    if (!a.cut) {
      a.cut = true;
      this.surge();
      this.raid.effects.slash(a.anchor, this.yaw, { range: a.reach + H.range, width: H.width }, BLUE);
    }
    const moved = clamp((a.t - cut.hit) / time, 0, 1) * a.reach;
    this.glide(moved - a.moved);
    if (a.moved < a.reach && moved >= a.reach) this.raid.effects.slash(this.pos, this.yaw, SWEEP, BLUE, n % 2 ? -1 : 1);
    a.moved = moved;
    this.hurt(a.hits, H, this.pos);
  }

  /** 第三刀：躍起停半拍，落在對手面前劈下 */
  advanceCleave(dt, a) {
    const H = AIR_HITS.cleave, hit = AIR_CHAIN.hits[2], rise = hit - H.rise;
    if (a.t < rise) { this.face(this.yawTo(this.lastKnown), dt, 16); return; }
    if (!a.leap) {
      this.yaw = this.yawTo(this.lastKnown);
      a.leap = clamp(flatDist(this.pos, this.lastKnown) - H.stop, 0.01, H.leap);
      a.hits = new Set();
      a.moved = 0;
      a.anchor = this.pos.clone();
      // 預警畫在落點：撞到牆會提早落地，先試走一次
      this.raid.world.move(a.anchor, Math.sin(this.yaw) * a.leap, Math.cos(this.yaw) * a.leap, this.radius);
      this.surge();
    }
    const moved = clamp((a.t - rise) / H.rise, 0, 1) * a.leap;
    this.glide(moved - a.moved);
    a.moved = moved;
    if (a.t < hit) { this.raid.warnOfMelee(this, H, hit - a.t, a); return; }
    if (!a.landed) {
      a.landed = true;
      this.raid.effects.slash(this.pos, this.yaw, H, BLUE);
      this.raid.effects.dust(this.pos);
    }
    if (a.t < hit + 0.08) this.hurt(a.hits, H, this.pos);
  }

  // ---------- 掌前衝擊、貫穿衝擊 ----------
  advanceBurst(dt, a, H, M) {
    if (a.t < M.hit - H.lock) this.face(this.yawTo(this.lastKnown), dt, 14);
    a.anchor = this.pos;
    if (a.t < M.hit) { this.raid.warnOfMelee(this, H, M.hit - a.t, a); return; }
    if (!a.struck) {
      a.struck = true;
      const { raid, pos } = this, far = a.kind === 'pierce';
      const range = far ? this.beamLength() : H.range;
      raid.effects.slash(pos, this.yaw, { ...H, range }, BLUE);
      raid.effects.dust(pos);
      if (far) raid.effects.tracer(new THREE.Vector3(pos.x, pos.y + 1.1, pos.z), new THREE.Vector3(pos.x + Math.sin(this.yaw) * range, pos.y + 1.1, pos.z + Math.cos(this.yaw) * range), BLUE);
      this.hurt(a.hits, { ...H, range }, pos, far);
    }
    if (!this.dead && a.t >= M.end) this.finish();
  }

  /** 貫穿衝擊打到牆為止 */
  beamLength() {
    const { pos, yaw, raid } = this;
    return Math.max(1, raid.world.shotDist(pos.x, pos.y + 1, pos.z, Math.sin(yaw), 0, Math.cos(yaw), AIR_HITS.pierce.range));
  }

  /** 打中範圍內還沒中過的人。pierce：矮掩體擋不住 */
  hurt(hits, H, from, pierce = false) {
    const { raid } = this, { world } = raid;
    for (const t of raid.targetsFor(this, from)) {
      if (hits.has(t) || t.invuln || t.airborne || world.bigGap(from.y, t.pos.y) || !raid.meleeReach({ pos: from }, t, H, this.yaw) ||
        !world.hasLOS(from.x, from.z, t.pos.x, t.pos.z, from.y)) continue;
      hits.add(t);
      const dx = t.pos.x - from.x, dz = t.pos.z - from.z;
      const hit = raid.hitTarget(t, H.damage, this, from, { kind: H.kind, pen: H.pen, pierce });
      raid.showMeleeHit(t, Math.atan2(dx, dz), H, hit);
      if (!hit) continue;
      if (H.kind === 'melee') {
        const { pen, piece } = raid.lastHit;
        raid.playMelee(this, hitLayers(SWORD, {}, { blocked: !pen, pierced: pen && !!piece }), t.pos);
      } else raid.enemySound(this, 'impact', t.pos);
      // 衝過身邊時位置可能重疊，用面向推開
      raid.knockFrom(t, dx + Math.sin(this.yaw), dz + Math.cos(this.yaw), H.knock);
    }
  }

  // ---------- 踏空 ----------
  /** 朝 yaw 走 dist 公尺有沒有路 */
  open(yaw, dist) {
    const to = new THREE.Vector3(this.pos.x + Math.sin(yaw) * dist, this.pos.y, this.pos.z + Math.cos(yaw) * dist);
    to.y = this.raid.world.walkHeightAt(to.x, to.z, this.pos.y);
    return this.straightTo(to);
  }
  glide(dist, yaw = this.yaw) {
    if (dist > 0) this.raid.world.move(this.pos, Math.sin(yaw) * dist, Math.cos(yaw) * dist, this.radius);
  }
  /** 魔力從腳下爆發 */
  surge() {
    this.fx.leave();
    this.ghostT = 0;
    this.raid.effects.dust(this.pos);
  }

  startBlink(yaw, dist, kind = 'blink', extra = 0) {
    this.surge();
    // 主手在角色的左側（+x），依去的方向挑倒向哪邊的動作
    const side = Math.cos(this.yaw) * Math.sin(yaw) - Math.sin(this.yaw) * Math.cos(yaw) >= 0 ? 'blinkR' : 'blinkL';
    return this.cast(kind, { clip: AIR_CLIPS[kind === 'blinkF' ? 'blinkF' : side], yaw, dist, moved: 0 }, extra);
  }
  advanceBlink(dt, a) {
    const moved = Math.min(1, a.t / AIR_BLINK.time) * a.dist;
    this.glide(moved - a.moved, a.yaw);
    a.moved = Math.max(a.moved, moved);
    this.face(this.yawTo(this.lastKnown), dt, AIR_AI.turn);
    if (a.t >= AIR_DODGE.next) this.idle(0);
  }

  /** 現在能不能閃，回傳要多花多少魔力；不能閃是 null */
  get dodgeCost() {
    if (this.dead || this.state !== 'combat') return null;
    const a = this.act;
    const early = a && a.t < COMMIT[a.kind];
    if (a && !early && !(a.t >= RECOVER[a.kind])) return null;
    const extra = !a || early || a.kind.startsWith('blink') ? 0 : AIR_MANA.cancel;
    return this.afford('blink', extra) ? extra : null;
  }

  /**
   * 離開從 (dx, dz) 方向飛來、自己偏離 lateral 公尺的彈道，要偏到 need 公尺才安全。
   * instant：子彈瞬間就到，先移動剛好離開彈道的一段，其餘照常播完
   */
  sidestep(dx, dz, lateral, need, instant, d) {
    const extra = this.dodgeCost;
    if (extra == null) return false;
    const near = lateral >= 0 ? 1 : -1, lean = d > 7 ? AIR_DODGE.lean : d < 4 ? -AIR_DODGE.lean : 0;
    for (const dist of [AIR_DODGE.dist, AIR_DODGE.short]) for (const side of [near, -near]) for (const tilt of [lean, 0]) {
      // 垂直彈道的方向，再往來向斜一點
      const yaw = Math.atan2(dz * side, -dx * side), x = Math.sin(yaw) * Math.cos(tilt) - dx * Math.sin(tilt), z = Math.cos(yaw) * Math.cos(tilt) - dz * Math.sin(tilt);
      const way = Math.atan2(x, z), gap = (need - side * lateral) / Math.cos(tilt);
      if (gap > dist || !this.open(way, dist)) continue;
      const a = this.startBlink(way, dist, 'blink', extra);
      if (instant) { a.t = gap / BLINK_SPEED * (AIR_DODGE.dist / dist); this.glide(gap, way); a.moved = gap; }
      return true;
    }
    return false;
  }

  /** 看到有人朝自己開火：子彈到之前踏空離開彈道 */
  onAttack(attacker, origin, yaw, shot) {
    if (!shot?.hitscan || this.dodgeCost == null || !this.hostileTo(attacker) || !this.canSee(attacker)) return;
    const dx = Math.sin(yaw), dz = Math.cos(yaw), ox = this.pos.x - origin.x, oz = this.pos.z - origin.z, along = ox * dx + oz * dz;
    if (along < AIR_DODGE.near) return;
    const lateral = ox * dz - oz * dx, need = HIT_RADIUS + AIR_DODGE.margin + Math.min(0.9, along * (shot.spread ?? 0));
    if (Math.abs(lateral) < need) this.sidestep(dx, dz, lateral, need, true, along);
  }

  /** 飛過來的箭與其他飛行物 */
  watchShots() {
    const need = HIT_RADIUS + AIR_DODGE.margin;
    for (const p of this.raid.projectiles) {
      if (p.stray || p.shooter === this || !this.hostileTo(p.shooter)) continue;
      const ox = this.pos.x - p.x, oz = this.pos.z - p.z, along = ox * p.dx + oz * p.dz, lateral = ox * p.dz - oz * p.dx;
      if (along <= 0 || along > p.range - p.dist || Math.abs(lateral) >= need || (along - HIT_RADIUS) / p.speed > AIR_DODGE.lead) continue;
      if (Math.abs(angleDiff(this.yaw, Math.atan2(-p.dx, -p.dz))) > AIR_DODGE.arc / 2) continue;
      if (this.raid.world.shotDist(p.x, p.y, p.z, p.dx, p.slope, p.dz, along) < along - 0.1) continue;
      if (this.sidestep(p.dx, p.dz, lateral, need, false, flatDist(this.pos, p.shooter.pos))) return;
    }
  }

  /** 近戰快打中時往後、往斜後方退開 */
  leaveSwing(attacker) {
    const extra = this.dodgeCost;
    if (extra == null || !this.canSee(attacker)) return;
    const away = Math.atan2(this.pos.x - attacker.pos.x, this.pos.z - attacker.pos.z), s = this.circle;
    const turn = [0.5 * s, -0.5 * s, 1.2 * s, -1.2 * s].find((o) => this.open(away + o, AIR_DODGE.dist));
    if (turn != null) this.startBlink(away + turn, AIR_DODGE.dist, 'blink', extra);
  }
  onMeleeThreat(attacker, eta) { if (eta <= AIR_DODGE.swing && this.hostileTo(attacker)) this.leaveSwing(attacker); }
  watchSwing() {
    const { player } = this.raid, w = player.weapon, m = w?.melee;
    if (!m || m.hit || !player.alive || !this.hostileTo(player)) return;
    const step = w.meleeStep;
    if (w._windup(step) - m.t <= AIR_DODGE.swing && this.raid.meleeReach(player, this, { ...step, range: step.range + (step.lunge ?? 0) }, player.yaw)) this.leaveSwing(player);
  }

  doCombat(dt) {
    if (!this.act?.exposed && this.afford('blink')) this.mana = Math.min(AIR_MANA.max, this.mana + AIR_MANA.regen * dt);
    if (this.dodgeCost != null) { this.watchShots(); this.watchSwing(); }
    super.doCombat(dt);
  }

  // ---------- 聲音 ----------
  /** 播放目前動作已經到時間的聲音。換成別的動作時，還在響的聚氣聲跟著停 */
  sound(a) {
    if (a !== this.sounding) {
      this.stopGather?.();
      this.stopGather = null;
      this.sounding = a;
      this.cue = 0;
    }
    const cues = a && AIR_CUES[a.kind];
    while (cues && this.cue < cues.length && a.t >= cues[this.cue][0]) {
      const [, kind, layers] = cues[this.cue++];
      const play = layers && ((vol, pan) => {
        const stop = playLayers(layers, vol, pan);
        if (kind === 'airGather') this.stopGather = stop;
      });
      this.raid.enemySound(this, kind, this.pos, play);
    }
  }

  // ---------- 畫面 ----------
  updateExtras(dt, a) {
    this.sound(a);
    for (const w of Object.values(this.warnings)) w.visible = false;
    if (a) this.showWarning(a);
    const fast = a && (a.kind.startsWith('blink') ? a.t < AIR_BLINK.time : a.cut && a.moved < a.reach);
    if (fast && (this.ghostT = (this.ghostT ?? 0) + dt) > 0.035) { this.ghostT = 0; this.fx.leave(); }
    this.fx.update(dt);
  }
  showWarning(a) {
    const show = (id, from, k, length = 1) => {
      const w = this.warnings[id];
      w.visible = true;
      w.position.set(from.x, from.y + 0.07, from.z);
      w.rotation.y = this.yaw;
      w.scale.z = length;
      w.material.opacity = 0.18 + 0.32 * clamp(k, 0, 1);
      return w;
    };
    if (a.kind === 'palm' || a.kind === 'pierce') {
      const M = a.kind === 'palm' ? AIR_PALM : AIR_PIERCE;
      if (a.t >= M.hit) return;
      const w = show(a.kind, this.pos, a.t / M.hit, a.kind === 'pierce' ? this.beamLength() / AIR_HITS.pierce.range : 1);
      w.material.color.setHex(a.kind === 'pierce' && !this.exposed ? YELLOW : RED);
    } else if (a.leap) {
      if (!a.landed) show('cleave', a.anchor, (a.t - AIR_CHAIN.hits[2]) / AIR_HITS.cleave.rise + 1);
    } else if (CUTS[a.kind] && a.anchor && !a.cut) {
      const { dash } = AIR_HITS, { hit } = CUTS[a.kind][a.n];
      show('dash', a.anchor, 1 - (hit - a.t) / AIR_SLASH.hit, (a.reach + dash.range) / (dash.lunge + dash.range));
    }
  }

  poseBody(dt, pose, attackMotion, moving) {
    super.poseBody(dt, pose, attackMotion, moving);
    const a = this.act, kind = a && (Object.keys(AIR_CLIPS).find((id) => AIR_CLIPS[id] === a.clip) ?? null);
    poseAir(this.mesh, this.motion, { time: this.raid.elapsed + this.animT0, stepping: !!this.gaitWas.moving && !a, kind, t: a?.t ?? 0 });
    if (!this.flasks) this.mesh.userData.vial.visible = false;
  }
}
