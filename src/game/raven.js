import * as THREE from 'three';
import { angleDiff, pick, rand, shuffle } from '../core/util.js';
import { HIT_RADIUS } from '../data/combatRules.js';
import { ITEMS, makeItem } from '../data/items.js';
import { RAVEN, RAVEN_ARMS, RAVEN_CHARGE, RAVEN_EVADE, RAVEN_FLANK, RAVEN_LEASH, RAVEN_SWAP, WHITE_RAVEN } from '../data/raven.js';
import { makeRaven } from './bossModels.js';
import { sameCombatSide } from './factions.js';
import { Grunt } from './grunt.js';
import { holdRaven, poseRavenCape, RAVEN_HAIR } from './ravenModel.js';
import { Skill, SKILLS } from './skills.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const BLINK_SPEED = 40;  // 對手一格內移動得比這更快（公尺／秒）就當成瞬移，不拿來預判
const COVER_LIMIT = 600; // 找掩體時單次尋路的格數上限

function pickW(list) {
  let r = Math.random() * list.reduce((sum, [, w]) => sum + w, 0);
  return (list.find(([, w]) => (r -= w) < 0) ?? list[0])[0];
}

/** from 到 to 的線段離 p 最近多遠 */
function passes(from, to, p) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const k = Math.max(0, Math.min(1, ((p.x - from.x) * dx + (p.z - from.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(from.x + dx * k - p.x, from.z + dz * k - p.z);
}

const WAYS = 72; // 閃避時試幾個方向

/** 地上的紅色範圍拆成三角形（世界座標 [x, z] ×3）；完整的圓環代表整個圓 */
function groundTriangles(root) {
  const out = [];
  root.updateMatrixWorld();
  root.traverseVisible((o) => { if (o.geometry) out.push(...trianglesOf(o)); });
  return out;
}

function trianglesOf(mesh) {
  const { index, attributes: { position } } = mesh.geometry, v = new THREE.Vector3(), out = [];
  const at = (i) => { v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld); return [v.x, v.z]; };
  for (let i = 0, n = index?.count ?? position.count; i + 2 < n; i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  if (!(mesh.geometry.parameters?.innerRadius > 0 && mesh.geometry.parameters.thetaLength >= 6.28)) return out;
  const { x, z } = v.setFromMatrixPosition(mesh.matrixWorld);
  return out.flatMap(([a, b, c]) => [[[x, z], a, b], [[x, z], b, c], [[x, z], c, a]]);
}

/** 點在三角形內，或離邊不到 gap */
function nearTriangle(tri, x, z, gap) {
  let plus = false, minus = false;
  for (let i = 0; i < 3; i++) {
    const [ax, az] = tri[i], [bx, bz] = tri[(i + 1) % 3], ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az;
    const k = Math.max(0, Math.min(1, (px * ex + pz * ez) / (ex * ex + ez * ez || 1)));
    if (Math.hypot(px - ex * k, pz - ez * k) < gap) return true;
    if (ex * pz - ez * px >= 0) plus = true; else minus = true;
  }
  return plus !== minus;
}

/**
 * 渡鴉：獵巫者的祕密精銳，每人一把弩、一把劍。
 * 記憶、選目標、搜索與傳訊沿用 Grunt，交戰與追蹤（combat、track）改用 fight()：
 *  弩  不停繞到對手側面與背後，邊走邊射；沒箭就躲到掩體後裝填
 *  劍  對手靠近、或躲到掩體後時拔劍；對手逃跑就換回弩
 * 閃箭先用跑的，來不及才翻滾。閃避優先於一切動作：揮砍、瞄準會被打斷，裝填則邊滾邊繼續。數值在 data/raven.js。
 */
export class Raven extends Grunt {
  /** hairs：這一隊還沒用過的髮型，第一個給自己，剩下的留給隊友 */
  constructor(raid, pos, site, hairs = shuffle(RAVEN_HAIR), typeId = 'raven', profile = RAVEN) {
    super(raid, typeId, pos, 'witch', { ...profile, weapon: pickW(profile.guns), blade: pickW(profile.blades), hair: hairs[0] });
    this.hairs = hairs.slice(1);
    this.pressing = false;         // 拿著弩逼近，準備貼身才拔劍（白渡鴉）
    this.gunThreats = new Map();   // 正在瞄準的槍（白渡鴉）：射手 → { x, z, dx, dz, limit, at 開火時間 }
    this.nextStep = null;          // 連墊的第二步 { x, z, front }
    this.name = profile.name;
    this.members = [];             // 模擬器的小隊成員（raid.spawnBoss）
    this.skill = new Skill(profile.skill, profile.skill === 'roll' ? RAVEN_EVADE.rollCd / SKILLS.roll.cd : 1);
    this.gunItem = this.weapon.item;
    this.bladeItem = makeItem(this.t.blade);
    this.swapT = 0;
    this.swapAt = 0;               // 這之前不能再換武器
    this.intent = 'flank';         // 翻滾方向：chase 往前、retreat 往後、flank 往側面
    this.charge = null;            // 衝鋒到什麼時候
    this.coveredAt = null;         // 對手躲到掩體後，幾秒時會反應過來
    this.openT = 0;                // 看到對手待在空地多久了
    this.foeVel = new THREE.Vector3();
    this.foeAt = null;             // 上一格看到對手的位置
    this.foeYaw = 0;               // 最後看到對手面向哪裡
    this.seenT = 0;                // 連續看到對手多久
    this.unseenT = 0;
    this.fleeT = 0;
    this.vel = new THREE.Vector3(); // 自己的速度，判斷會不會走進彈道
    this.noticed = new WeakMap();  // 箭 → 幾秒時會反應過來
    this.swing = null;             // 正在防備的對手揮砍 { melee, at, dodge }
    this.dodging = null;           // 正在用跑的閃 { x, z, until }
    this.side = pick([-1, 1]);
    this.aimAt = new THREE.Vector3(); // 正在瞄準的落點
    this.leading = false;          // 這一箭要不要預判移動
    this.flank = null;             // 包抄路線 { goal, foe, until, look }
    this.cover = null;
    this.coverFindAt = 0;
    this.useArm();
    if (this.t.ammo) this.weapon.ammoId = this.t.ammo;
  }

  get mergesModel() { return false; } // 常換武器，不合併模型
  /** 閃避的數值 */
  get dodges() { return this.t.evade ?? RAVEN_EVADE; }
  /** 用墊步閃避（白渡鴉）：沒有無敵，要往彈道外側移開 */
  get steps() { return !this.skill.def.iframes; }
  /** 追擊與拉開距離時，墊步要留一次給閃避 */
  get canSpare() { return this.skill.charges > (this.steps ? 1 : 0); }
  get rushes() { return true; }       // 會親自去查聲音與消失點
  get aimingWhileMoving() { return this.aimT != null; }
  /** 沒拿在手上的那一把，死亡時一起掉落 */
  get spareItem() { return this.isMelee ? this.gunItem : this.bladeItem; }

  makeModel() { return makeRaven(this.weapon.id, this.t.blade, this.t.hair, this.typeId === 'whiteRaven'); }

  /** 外觀固定，和實際穿的盔甲無關 */
  setLootArmor(armor) {
    this.armor = armor;
    this.refreshEquipmentStats();
  }

  poseBody(dt, pose, attackMotion, moving) {
    super.poseBody(dt, pose, attackMotion, moving);
    poseRavenCape(this.mesh, { dt, time: this.raid.elapsed + this.animT0, moving: moving ? 1 : 0, rolling: this.skill.active });
  }

  /** Boss 模擬的小隊：髮型不重複，三種都用過才重新輪 */
  makeMember(role, pos) {
    const mate = new (role === 'whiteRaven' ? WhiteRaven : Raven)(this.raid, pos, null, this.hairs.length ? this.hairs : undefined);
    this.hairs = mate.hairs;
    return mate;
  }

  useArm() {
    Object.assign(this.t, RAVEN_ARMS[this.weapon.id]);
    if (this.t.instant) this.t.aimTime = 0;
  }

  swapTo(blade) {
    const now = this.raid.elapsed;
    if (this.isMelee === blade || now < this.swapAt || this.weapon.melee) return;
    this.setLootWeapon(blade ? this.bladeItem : this.gunItem);
    holdRaven(this.mesh, this.weapon.id);
    this.useArm();
    const swap = this.t.swap ?? RAVEN_SWAP;
    this.swapT = swap.time;
    this.swapAt = now + swap.lock;
    this.attackGap = blade ? 0 : rand(...RAVEN_FLANK.gap);
    this.fleeT = 0;
    this.flank = this.cover = null;
    this.stopMoving();
  }

  // ---------- 每格更新 ----------
  update(dt) {
    const { x, z } = this.pos;
    super.update(dt);
    if (this.dead || dt <= 0) return;
    this.vel.set((this.pos.x - x) / dt, 0, (this.pos.z - z) / dt);
  }

  updateLeash() { this.leashed = !this.memory.underFire && !this.resting && this.pos.distanceTo(this.origin) > RAVEN_LEASH; }

  act(dt) {
    this.swapT = Math.max(0, this.swapT - dt);
    this.watchFoe(dt);
    if (this.foe) this.watchCover(dt);
    if (this.evade(dt)) return;
    if ((this.state === 'combat' && this.alertT <= 0) || this.state === 'track') { this.fight(dt); return; }
    // 沒在交戰：收劍，順便把弩裝滿
    if (this.state !== 'combat') {
      this.charge = this.flank = this.cover = null;
      this.swapTo(false);
      if (!this.isMelee && this.weapon.mag < this.weapon.def.mag) this.weapon.startReload(1.2);
    }
    super.act(dt);
  }

  /** 記下對手的速度、面向，以及看到與看不到多久 */
  watchFoe(dt) {
    const { foe } = this;
    if (!this.sees || !foe?.actor.alive) {
      this.foeAt = null;
      this.foeVel.set(0, 0, 0);
      this.seenT = 0;
      this.unseenT += dt;
      return;
    }
    const { pos, yaw } = foe.actor;
    if (this.foeAt?.actor === foe.actor) {
      const k = this.foeAt.fresh ? 1 : 1 - Math.exp(-12 * dt); // 剛看到時直接採用，不用慢慢估
      const vx = (pos.x - this.foeAt.x) / dt, vz = (pos.z - this.foeAt.z) / dt;
      if (Math.hypot(vx, vz) < BLINK_SPEED) { // 閃現之類的瞬移不算移動
        this.foeVel.x += (vx - this.foeVel.x) * k;
        this.foeVel.z += (vz - this.foeVel.z) * k;
      }
    } else {
      // 剛看到人：不等反應與出手間隔，補到一半的弩匣也先放下，立刻瞄準
      this.foeVel.set(0, 0, 0);
      this.alertT = 0;
      if (!this.isMelee) {
        this.attackGap = 0;
        if (this.weapon.reloading && this.weapon.mag > 0) this.weapon.cancel(); // 只是在補滿，先射再說
      }
    }
    this.foeAt = { actor: foe.actor, x: pos.x, z: pos.z, fresh: this.foeAt?.actor !== foe.actor };
    this.foeYaw = yaw;
    this.seenT += dt;
    this.unseenT = 0;
  }

  /** 對手是不是躲在掩體或牆後：從他那邊往我看，近處就有東西擋著（擋在我這邊的不算） */
  foeCovered() {
    const { world } = this.raid, { actor } = this.foe;
    // 剛躲進去時知道他往哪裡躲，久了就只記得最後看到的位置
    const at = this.sees || this.unseenT < RAVEN_CHARGE.track ? actor.pos : this.foe.pos;
    const d = flat(this.pos, at);
    if (d < 0.01 || d > RAVEN_CHARGE.range) return false;
    const dx = (this.pos.x - at.x) / d, dz = (this.pos.z - at.z) / d, near = Math.min(d, RAVEN_CHARGE.hug);
    return world._dda(world.map.shotBlock, at.x, at.z, dx, dz, near) < near ||
      world.coverDist(at.x, at.z, dx, dz, near, this.pos.x, this.pos.z) < near;
  }

  /** 對手躲到掩體後：反應過來就拔劍衝鋒，不跟他隔著掩體耗 */
  watchCover(dt) {
    const { actor } = this.foe, now = this.raid.elapsed;
    if (!actor.alive || !this.foeCovered()) {
      this.coveredAt = null;
      if (this.sees) this.openT += dt; // 繞路時暫時看不到不算
      return;
    }
    this.openT = 0;
    this.coveredAt ??= now + rand(...RAVEN_CHARGE.reaction);
    if (now < this.coveredAt || this.charge || this.weapon.melee || (!this.isMelee && now < this.swapAt) || this.mateFencing()) return;
    if (this.unseenT < RAVEN_CHARGE.track) this.memory.locate(this.foe, actor.pos);
    this.charge = now + RAVEN_CHARGE.time;
    this.aimT = null;
    this.weapon.burstLeft = 0;
    this.thinkSoon();
  }

  /** 已經有同伴拿劍貼上同一個對手，其他人留在外圈射擊 */
  mateFencing() {
    return this.raid.enemies.some((o) => o !== this && o.alive && o instanceof Raven && (o.isMelee || o.pressing) && o.target && o.target === this.target);
  }

  /** 有更近的同伴在拿劍打同一個人：讓給他，自己換回弩。被貼到身上時例外 */
  crowding(d) {
    return d > RAVEN_SWAP.mateGap && this.raid.enemies.some((o) => o !== this && o.alive && o instanceof Raven && o.isMelee &&
      o.target === this.target && flat(o.pos, this.target.pos) < d);
  }

  // ---------- 閃避 ----------
  get canEvade() { return this.alive && !this.resting && this.staggerT <= 0 && !this.skill.active; }

  /** 從 dx, dz 方向飛來的東西看不看得到 */
  facesShot(dx, dz) { return Math.abs(angleDiff(this.yaw, Math.atan2(-dx, -dz))) < this.dodges.arc / 2; }

  open(dx, dz, dist) {
    const to = this.pos.clone();
    to.x += dx * dist;
    to.z += dz * dist;
    to.y = this.raid.world.walkHeightAt(to.x, to.z, this.pos.y);
    return this.raid.world.standable(to, this.radius) && this.raid.world.clearPath(this.pos, to, this.radius);
  }

  /** 回傳 true = 這一格用來閃避 */
  evade(dt) {
    if (this.staggerT > 0) this.nextStep = null;
    if (!this.canEvade) return false;
    if (this.nextStep) {
      const { x, z, front } = this.nextStep;
      this.nextStep = null;
      if (this.leap(x, z, front)) return true;
    }
    if (this.steps ? this.stepSwings() || this.leaveWarnings(dt) : this.dodgeSwing()) return true;
    const { raid } = this, now = raid.elapsed, speed = this.t.run * this.moveMul;
    const need = HIT_RADIUS + this.dodges.margin;
    let nearest = null;
    const incoming = [];
    for (const p of raid.projectiles) {
      if (p.stray || p.shooter === this || sameCombatSide(this, p.shooter)) continue;
      const ox = this.pos.x - p.x, oz = this.pos.z - p.z, along = ox * p.dx + oz * p.dz;
      if (along <= 0 || along > p.range - p.dist || !this.facesShot(p.dx, p.dz)) continue;
      const eta = Math.max(0, along - HIT_RADIUS) / p.speed;
      const lateral = ox * p.dz - oz * p.dx, drift = this.vel.x * p.dz - this.vel.z * p.dx;
      const safe = Math.abs(lateral) >= need && Math.abs(lateral + drift * eta) >= need;
      if (safe && !this.steps) continue;
      if (raid.world.shotDist(p.x, p.y, p.z, p.dx, p.slope, p.dz, along) < along - 0.1) continue;
      incoming.push({ dx: p.dx, dz: p.dz, speed: p.speed, along, lateral, need });
      if (safe) continue;
      if (!this.noticed.has(p)) this.noticed.set(p, now + rand(...this.dodges.reaction));
      if (now < this.noticed.get(p)) continue;
      if (!nearest || eta < nearest.eta) nearest = { p, eta, lateral };
    }
    // 墊步版（白渡鴉）：跑得掉就斜著往前跑，跑不掉才往斜前方墊步
    const run = nearest && this.steps && this.forwardWay(incoming, speed, Infinity, 0.6);
    const { dist, dur } = this.skill.def;
    const jump = nearest && this.steps && !run && this.skill.ready && nearest.eta <= this.dodges.rollEta && this.forwardWay(incoming, dist / dur, dur, dist);
    if (jump && this.leap(jump.x, jump.z, this.sees && this.target ? this.yawTo(this.target.pos) : this.yaw)) return true;
    // 有預警的槍：開火前一刻先跑出彈道，省下墊步；跑不掉時由 onAttack 在開火瞬間墊步
    const aimed = !nearest && this.steps ? this.aimedLines(speed) : [];
    const dash = aimed.length && this.forwardWay([...incoming, ...aimed], speed, Infinity, 0.6);
    if (run || dash) this.dodging = { ...(run || dash), until: now + dt };
    else if (nearest) {
      const { p, eta, lateral } = nearest;
      // 兩側各要跑多久才離開彈道；跑得掉就用跑的
      const ways = [1, -1].map((s) => {
        const dist = Math.max(0, need - s * lateral);
        return { x: p.dz * s, z: -p.dx * s, time: dist / speed, dist };
      }).filter((w) => this.open(w.x, w.z, w.dist + 0.2)).sort((a, b) => a.time - b.time);
      const way = ways[0];
      if (way && way.time <= eta) this.dodging = { ...way, until: now + Math.max(way.time, dt) };
      else if (eta <= this.dodges.rollEta && (this.steps ? way && this.leap(way.x, way.z) : this.roll())) return true;
      else if (way) this.dodging = { ...way, until: now + dt }; // 翻滾還在冷卻：能躲多少算多少
    }
    if (!this.dodging) return false;
    if (now > this.dodging.until) { this.dodging = null; return false; }
    this.dropAction();
    if (this.target && this.sees) this.face(this.yawTo(this.target.pos), dt, 6);
    this.stride(dt, this.dodging.x, this.dodging.z, this.t.run);
    return true;
  }

  /** 火槍瞬間命中，跑不掉，只能趁對手扣扳機時翻滾 */
  onAttack(attacker, origin, yaw, shot) {
    if (!shot || !this.canEvade || !this.skill.ready) return;
    if (!this.steps && attacker.weapon?.kind !== 'gun') return;
    if (!this.memory.foes.get(attacker)?.visible || (attacker === this.target && this.seenT < this.dodges.gunWatch)) return;
    const dx = this.pos.x - origin.x, dz = this.pos.z - origin.z, d = Math.hypot(dx, dz);
    if (!shot.hitscan && d > shot.speed * (this.dodges.nearTime ?? 0)) return; // 飛得夠久的弩箭由 evade 處理
    if (d < this.dodges.gunMin || !this.facesShot(Math.sin(yaw), Math.cos(yaw))) return;
    if (Math.abs(angleDiff(yaw, Math.atan2(dx, dz))) * d > 1.5 || Math.random() > this.dodges.gunChance) return;
    if (!this.steps) { this.roll(); return; }
    // 子彈判定前先移開一段：盡量往斜前方；散彈打得寬，或前面沒路時，往離彈道近的那一側
    const { dist, dur } = this.skill.def, { gunStep } = this.dodges, wide = shot.pellets > 1;
    const ray = { dx: Math.sin(yaw), dz: Math.cos(yaw), lateral: dx * Math.cos(yaw) - dz * Math.sin(yaw), need: this.shotGap(d, shot.spread) };
    if (!wide && Math.abs(ray.lateral) >= ray.need) return; // 已經跑出彈道
    const ahead = !wide && this.forwardWay([ray], dist / dur, gunStep, dist);
    if (ahead) {
      if (this.leap(ahead.x, ahead.z)) this.skill.update(gunStep, this.pos, this.raid.world, this.radius);
      return;
    }
    const px = Math.cos(yaw), pz = -Math.sin(yaw), near = dx * px + dz * pz >= 0 ? 1 : -1;
    const side = [near, -near].find((s) => this.open(px * s, pz * s, this.skill.def.dist));
    if (side && this.leap(px * side, pz * side)) this.skill.update(this.dodges.gunStep, this.pos, this.raid.world, this.radius);
  }

  /** 離彈道多遠才算安全，散佈越大要越遠 */
  shotGap(d, spread = 0) { return HIT_RADIUS + this.dodges.margin + Math.min(0.3, d * spread); }

  /** 有人舉槍瞄準（紅線）時由 Raid 每幀通知，eta 是離開火還有幾秒 */
  onGunThreat(shooter, origin, yaw, limit, eta) {
    if (!this.steps || sameCombatSide(this, shooter)) return;
    this.gunThreats.set(shooter, { x: origin.x, z: origin.z, dx: Math.sin(yaw), dz: Math.cos(yaw), limit, at: this.raid.elapsed + eta });
  }

  /** 快要開火、而且正對著自己的槍，給 forwardWay 用。太早跑對方會跟著轉，所以等到剛好來得及斜著離開才動 */
  aimedLines(speed) {
    const now = this.raid.elapsed, out = [];
    for (const [shooter, t] of this.gunThreats) {
      if (!shooter.alive || now > t.at + 0.05) { this.gunThreats.delete(shooter); continue; }
      const ox = this.pos.x - t.x, oz = this.pos.z - t.z, along = ox * t.dx + oz * t.dz, lateral = ox * t.dz - oz * t.dx;
      const need = this.shotGap(along), eta = Math.max(0, t.at - now);
      if (along <= 0 || along > t.limit + HIT_RADIUS || Math.abs(lateral) >= need || !this.facesShot(t.dx, t.dz)) continue;
      if (eta <= (need - Math.abs(lateral)) / speed * this.dodges.lineLead + this.dodges.stepLead) out.push({ dx: t.dx, dz: t.dz, lateral, need, eta });
    }
    return out;
  }

  /** 對手近戰起手：來得及反應就後滾 */
  dodgeSwing() {
    const foe = this.sees && this.target, m = foe && foe.weapon?.melee;
    if (!m || m.hit) { this.swing = null; return false; }
    const now = this.raid.elapsed;
    if (this.swing?.melee !== m) this.swing = { melee: m, at: now + this.dodges.meleeReaction, dodge: Math.random() < this.dodges.meleeChance };
    if (!this.swing.dodge || now < this.swing.at) return false;
    if (!this.raid.meleeReach(foe, this, foe.weapon.meleeStep, foe.yaw)) return false;
    this.swing.dodge = false;
    return this.roll('retreat');
  }

  /**
   * 在躲得掉所有來彈的方向裡，挑移動後離對手最近的。
   * shots：{ dx, dz 飛行方向, lateral 自己偏離彈道多遠, need 要偏多遠才安全, along 距離, speed 速度 }，沒有 speed 表示瞬間命中：eta 秒後判定，省略就是 time 秒後。
   * speed、time 是自己移動的速度與時間，reach 用來檢查前方有沒有路，也是比較遠近時的移動距離。
   */
  forwardWay(shots, speed, time, reach) {
    const foe = this.sees && this.target ? this.target.pos : null;
    let best = null;
    for (let i = 0; i < WAYS; i++) {
      const a = i / WAYS * Math.PI * 2, x = Math.sin(a), z = Math.cos(a);
      const clear = shots.every((s) => {
        const side = (x * s.dz - z * s.dx) * speed, closing = -(x * s.dx + z * s.dz) * speed;
        const eta = s.eta ?? (s.speed ? Math.max(0, (s.along - HIT_RADIUS) / Math.max(1, s.speed + closing) - 1 / 60) : time);
        return Math.abs(s.lateral + side * Math.min(eta, time)) >= s.need;
      });
      if (!clear) continue;
      const gap = foe ? Math.hypot(this.pos.x + x * reach - foe.x, this.pos.z + z * reach - foe.z) : 0;
      const score = gap < this.dodges.hug ? this.dodges.hug * 2 - gap + reach : gap; // 不要撞進對手懷裡
      if ((!best || score < best.score) && this.open(x, z, reach)) best = { x, z, score };
    }
    return best;
  }

  /** 站在對手招式的紅色範圍裡：走最短的路離開，來不及跑就墊步，一步出不去就連墊兩步 */
  leaveWarnings(dt) {
    const red = [];
    for (const e of this.raid.enemies) {
      if (!e.warnings || e === this || !e.alive || sameCombatSide(this, e)) continue;
      for (const mesh of Object.values(e.warnings)) if (mesh?.visible && !mesh.userData.harmless && Math.abs(mesh.position.y - this.pos.y) < 2) red.push(...groundTriangles(mesh));
    }
    const { redGap, redRun } = this.dodges, { dist } = this.skill.def, speed = this.t.run * this.moveMul;
    const inside = (x, z) => red.some((t) => nearTriangle(t, x, z, redGap));
    if (!red.length || !inside(this.pos.x, this.pos.z)) return false;
    const foe = this.target?.pos, steps = this.skill.ready ? this.skill.charges : 0;
    let best = null;
    for (let i = 0; i < WAYS / 3; i++) {
      const a = i / WAYS * 3 * Math.PI * 2, x = Math.sin(a), z = Math.cos(a);
      let out = 0.3;
      while (out <= dist * 2 && inside(this.pos.x + x * out, this.pos.z + z * out)) out += 0.3;
      // 同樣遠時，挑離對手近的
      const score = out + (foe ? 0.1 * Math.hypot(this.pos.x + x * out - foe.x, this.pos.z + z * out - foe.z) : 0);
      if ((!best || score < best.score) && this.open(x, z, Math.min(out, dist * 2))) best = { x, z, out, score };
    }
    if (!best) return false;
    const { x, z, out } = best, front = foe ? this.yawTo(foe) : this.yaw;
    if (out > speed * redRun && steps) {
      const n = Math.min(steps, Math.ceil(out / dist));
      if (this.open(x, z, dist) && this.leap(x, z, front)) {
        if (n > 1) this.nextStep = { x, z, front };
        return true;
      }
    }
    this.dropAction();
    this.face(front, dt, 9);
    this.stride(dt, x, z, this.t.run);
    return true;
  }

  /** 墊步閃近戰：看準出刀前一刻退到刀尖外，一步不夠遠就連墊兩步 */
  stepSwings() {
    const { dist, dur } = this.skill.def;
    for (const [foe, { visible }] of this.memory.foes) {
      const m = visible && foe.alive && foe.weapon?.melee;
      if (!m || m.hit) continue;
      const step = foe.weapon.meleeStep, left = foe.weapon._windup(step) - m.t;
      const dx = this.pos.x - foe.pos.x, dz = this.pos.z - foe.pos.z, away = Math.atan2(dx, dz);
      // 突進的方向已經鎖定，離開那條路就好；其他招式對手會跟著轉，要拉開到打不到的距離
      const safe = m.dash ? step.width / 2 + this.dodges.dashGap : step.range + (step.lunge ?? 0) + this.dodges.meleeGap;
      const gap = (x, z) => (m.dash ? Math.abs(x * Math.cos(m.dash.dir) - z * Math.sin(m.dash.dir)) : Math.hypot(x, z));
      if (gap(dx, dz) >= safe) continue;
      if (Math.abs(angleDiff(foe.yaw, away)) > (step.arc ?? 1) / 2 + 0.4) continue;
      if (!this.skill.ready) { // 墊步用完：能跑多遠算多遠
        const side = Math.sign(dx * Math.cos(foe.yaw) - dz * Math.sin(foe.yaw)) || 1;
        const a = m.dash ? m.dash.dir + side * Math.PI / 2 : away;
        if (left > (safe - gap(dx, dz)) / (this.t.run * this.moveMul) + this.dodges.stepLead) continue;
        this.dodging = { x: Math.sin(a), z: Math.cos(a), until: this.raid.elapsed };
        return false; // 由 evade 接著跑
      }
      const turns = m.dash ? [Math.PI / 2, -Math.PI / 2] : [0, 0.5, -0.5, 1, -1];
      let best = null;
      for (let n = 1; n <= this.skill.charges && !(best?.gap >= safe); n++) for (const turn of turns) {
        const x = Math.sin(away + turn), z = Math.cos(away + turn), reach = gap(dx + x * dist * n, dz + z * dist * n);
        if ((!best || reach > best.gap) && this.open(x, z, dist * n)) best = { x, z, n, gap: reach };
        if (best?.gap >= safe) break;
      }
      if (!best || left > best.n * dur + this.dodges.stepLead) continue;
      if (!this.leap(best.x, best.z, this.yawTo(foe.pos))) return false;
      if (best.n > 1) this.nextStep = { x: best.x, z: best.z, front: this.yaw };
      return true;
    }
    return false;
  }

  /** 為了閃避放下手上的攻擊；裝填不中斷 */
  dropAction() {
    this.aimT = null;
    this.weapon.burstLeft = 0;
    this.weapon.melee = null;
  }

  /** 依目前的意圖選方向：追擊往前、撤退往後、包抄往側面。那邊有牆就換別的方向 */
  roll(intent = this.intent) {
    if (!this.skill.ready) return false;
    const { dist } = this.skill.def;
    const front = this.target ? this.yawTo(this.sees ? this.target.pos : this.lastKnown) : this.yaw;
    const sides = [this.side, -this.side].map((s) => front + s * Math.PI / 2);
    const near = this.target && flat(this.pos, this.target.pos) < dist + 1; // 太近時往前會撞進懷裡
    const ways = intent === 'chase' && !near ? [front, ...sides, front + Math.PI]
      : intent === 'retreat' ? [front + Math.PI, ...sides] : [...sides, front + Math.PI];
    const yaw = ways.find((a) => this.open(Math.sin(a), Math.cos(a), dist));
    return yaw != null && this.leap(Math.sin(yaw), Math.cos(yaw), front);
  }

  /** 往 x, z 方向翻滾或墊步，身體面向 front */
  leap(x, z, front = this.yaw) {
    if (!this.skill.start(x, z)) return false;
    this.rollBack = this.steps || Math.abs(angleDiff(Math.atan2(x, z), front)) > Math.PI * 0.75; // 墊步時身體不轉向
    this.yaw = front;
    this.dropAction();
    this.dodging = null;
    this.stopMoving();
    return true;
  }

  // ---------- 交戰 ----------
  stride(dt, x, z, speed) {
    const step = speed * this.moveMul * dt;
    this.running = speed === this.t.run;
    this.raid.world.move(this.pos, x * step, z * step, this.radius);
  }

  fight(dt) {
    const { foe } = this, now = this.raid.elapsed;
    const at = this.sees ? this.target.pos : foe.pos, d = flat(this.pos, at);
    const away = d > 0.01 ? (this.foeVel.x * (at.x - this.pos.x) + this.foeVel.z * (at.z - this.pos.z)) / d : 0;
    this.fleeT = away > RAVEN_SWAP.fleeSpeed && d > RAVEN_SWAP.fleeMin ? this.fleeT + dt : 0;
    this.away = away;
    this.attackGap -= dt;

    if (this.charge && (now > this.charge || (this.openT > RAVEN_CHARGE.open && d > RAVEN_CHARGE.giveUp))) this.charge = null;
    this.chooseWeapon(d);
    if (this.isMelee) this.fence(dt, at, d);
    else this.shoot(dt, at, d);
  }

  /** 依距離與情況決定拿劍還是拿弩 */
  chooseWeapon(d) {
    if (this.charge) this.swapTo(true);
    else if (!this.isMelee) {
      const reach = this.mateFencing() ? RAVEN_SWAP.mateGap : this.weapon.mag > 0 && !this.weapon.reloading ? RAVEN_SWAP.draw : RAVEN_SWAP.drawEmpty;
      if (this.sees && d < reach && this.fleeT <= 0) this.swapTo(true);
    } else if (d > RAVEN_SWAP.sheath || this.crowding(d) || this.fleeT > RAVEN_SWAP.fleeTime || this.unseenT > RAVEN_SWAP.unseen) this.swapTo(false);
  }

  /** 拿劍時靠到多近就出刀 */
  strikeRange() { return (this.weapon.def.combo[0].range + 0.3) * 0.85; }

  /** 拿弩時沒在瞄準要往哪裡走 */
  approach(dt, at) { this.goAround(dt, at); }

  giveUpOn(foe) { foe.lost = true; this.thinkSoon(); }

  // ---------- 劍 ----------
  fence(dt, at, d) {
    this.intent = 'chase';
    if (!this.sees) { if (this.chase(dt, at, this.t.run)) this.giveUpOn(this.foe); return; }
    const w = this.weapon, yaw = this.yawTo(at);
    this.face(yaw, dt, 9);
    if (this.outOfReach(d, this.strikeRange())) {
      const [near, far] = RAVEN_CHARGE.roll;
      if (d > near && d < far && this.canSpare && Math.random() < RAVEN_CHARGE.rollChance * dt && this.open(Math.sin(yaw), Math.cos(yaw), this.skill.def.dist) && this.roll('chase')) return;
      this.chase(dt, at, this.t.run);
      return;
    }
    this.path = [];
    if (this.attackGap <= 0 && this.swapT <= 0 && Math.abs(angleDiff(this.yaw, yaw)) < 0.4) {
      w.startMelee(false);
      this.charge = null;
      return;
    }
    this.circle(dt, yaw, 0.6);
  }

  meleeAttacking(dt) {
    if (this.evade(dt)) return;
    super.meleeAttacking(dt);
    if (!this.weapon.melee && this.canSpare && Math.random() < this.dodges.disengage) this.roll('retreat');
  }

  /** 面向對手橫移，碰壁就換邊 */
  circle(dt, yaw, rate) {
    this.strafeT -= dt;
    const dir = () => yaw + this.side * Math.PI / 2;
    if (this.strafeT <= 0 || !this.open(Math.sin(dir()), Math.cos(dir()), 0.6)) {
      if (this.strafeT <= 0 ? Math.random() < 0.5 : true) this.side = -this.side;
      this.strafeT = rand(0.5, 1.2);
    }
    this.stride(dt, Math.sin(dir()), Math.cos(dir()), this.t.speed * rate);
  }

  // ---------- 弩 ----------
  /** 這一箭要瞄準的方向：預判對手的移動（leading），或射他現在的位置 */
  leadYaw(d) {
    // 離放箭還有多久也要算進去，因為放箭前就會鎖定方向
    const wait = this.aimT != null ? this.aimDuration - this.aimT : 0;
    const t = this.leading ? (wait + d / this.weapon.shot.speed) * RAVEN_FLANK.lead : 0, p = this.target.pos;
    this.aimAt.set(p.x + this.foeVel.x * t, p.y, p.z + this.foeVel.z * t);
    return this.yawTo(this.aimAt);
  }

  shoot(dt, at, d) {
    const w = this.weapon;
    if (w.reloading || w.mag <= 0) { this.refill(dt, at); return; }
    this.cover = null;
    this.intent = 'flank';
    if (!this.sees) { this.aimT = null; w.burstLeft = 0; }
    if (w.burstLeft > 0) {
      this.leading = true; // 連射的第一箭射現在的位置，後面幾箭預判
      this.face(this.leadYaw(d), dt, this.t.turn ?? RAVEN_FLANK.turn);
      this.circle(dt, this.yawTo(at), RAVEN_FLANK.aimWalk);
      if (w.cool <= 0) this.fire();
      return;
    }
    if (this.aimT != null) {
      this.aimT += dt;
      this.circle(dt, this.yawTo(at), RAVEN_FLANK.aimWalk);
      // 預判的箭提早鎖定落點，變向就躲得掉；射現在位置的一路瞄到放箭
      const locked = this.leading && this.aimDuration - this.aimT <= RAVEN_FLANK.lock;
      this.face(locked ? this.yawTo(this.aimAt) : this.leadYaw(d), dt, this.t.turn ?? RAVEN_FLANK.turn);
      if (this.aimT < this.aimDuration) return;
      this.release();
      return;
    }
    if (this.sees) {
      const yaw = this.leadYaw(d);
      this.face(yaw, dt, this.t.turn ?? RAVEN_FLANK.turn);
      if (this.attackGap <= 0 && this.swapT <= 0 && w.ready() && d <= w.def.range && Math.abs(angleDiff(this.yaw, yaw)) < 0.5 &&
          !this.raid.world.coverBetween(this.pos.x, this.pos.z, at.x, at.z) && this.clearShot()) {
        this.leading = !w.def.burst && Math.random() < RAVEN_FLANK.leadChance;
        this.shotEvasionChecks = null;
        if (this.t.instant) { this.yaw = this.leadYaw(d); this.release(); return; }
        this.aimT = 0;
        this.stopMoving();
        return;
      }
    }
    this.approach(dt, at);
  }

  refill(dt, at) { this.hideAndReload(dt, at); }

  /** 放箭；連弩接著射完整輪 */
  release() {
    const w = this.weapon;
    this.aimT = null;
    this.attackGap = rand(...RAVEN_FLANK.gap);
    if (w.def.burst) w.burstLeft = Math.min(w.def.burst, w.mag);
    this.fire();
  }

  /** 躲到掩體後裝填，附近沒有就邊退邊裝 */
  hideAndReload(dt, at) {
    const { world, elapsed } = this.raid;
    this.intent = 'retreat';
    this.aimT = null;
    this.flank = null;
    if (this.cover && !world.shelteredFrom(at, this.cover)) this.cover = null;
    if (!this.cover && elapsed >= this.coverFindAt) {
      this.coverFindAt = elapsed + RAVEN_FLANK.coverRetry;
      const path = world.findCoverPath(this.pos, at, this.radius, RAVEN_FLANK.cover, { limit: COVER_LIMIT });
      this.cover = path && (path.at(-1) ?? this.pos).clone();
      this.stopMoving();
    }
    const yaw = this.yawTo(at);
    if (this.cover) {
      if (flat(this.pos, this.cover) < 0.5 || this.chase(dt, this.cover, this.t.run)) this.face(yaw, dt, 6);
      return;
    }
    this.face(yaw, dt, 6);
    const back = [Math.PI, Math.PI * 0.75, -Math.PI * 0.75].map((a) => yaw + a).find((a) => this.open(Math.sin(a), Math.cos(a), 0.8));
    if (back == null) this.circle(dt, yaw, 0.8);
    else this.stride(dt, Math.sin(back), Math.cos(back), this.t.speed);
  }

  /** 繞到對手的側面或背後，到位就換下一處 */
  goAround(dt, at) {
    const now = this.raid.elapsed;
    let f = this.flank;
    if (!f || now > f.until || flat(f.foe, at) > RAVEN_FLANK.moved || (this.blocked && !this.path.length)) f = this.flank = this.planFlank(at);
    if (!f.goal) { if (this.chase(dt, at, this.t.run)) this.giveUpOn(this.foe); return; }
    if (flat(this.pos, f.goal) >= 0.6 && !this.chase(dt, f.goal, this.t.run)) return;
    if (this.sees) { this.flank = null; return; }
    // 繞到位了卻沒看到人：看一下，再直接去找
    this.watching = true;
    this.face(this.yawTo(at), dt, 6);
    if ((f.look += dt) > RAVEN_FLANK.look) this.flank = { goal: null, foe: at.clone(), until: Infinity, look: 0 };
  }

  planFlank(at) {
    const { world, elapsed, enemies } = this.raid;
    const bearing = Math.atan2(this.pos.x - at.x, this.pos.z - at.z);
    const mates = enemies.filter((o) => o !== this && o.alive && o instanceof Raven && flat(o.pos, this.pos) < 30);
    let best = null, bestScore = Infinity;
    for (const side of [this.side, -this.side]) for (const turn of RAVEN_FLANK.turns) for (const r of RAVEN_FLANK.distances) {
      const a = bearing + side * turn;
      const [cx, cz] = world.toCell(at.x + Math.sin(a) * r, at.z + Math.cos(a) * r);
      if (world.isSolid(cx, cz)) continue;
      const p = world.cellCenter(cx, cz);
      if (!world.standable(p, this.radius) || !world.hasSightLOS(p.x, p.z, at.x, at.z, p.y, at.y)) continue;
      // 離對手正面越遠越好；隊友在的那一側不去，才會從不同方向夾擊
      const score = flat(p, this.pos) * 0.6 - Math.abs(angleDiff(this.foeYaw, a)) * 6 + (side === this.side ? 0 : 4)
        + (world.clearPath(this.pos, p, this.radius) ? 0 : 8) + (world.coverBetween(p.x, p.z, at.x, at.z) ? 6 : 0)
        + (passes(this.pos, p, at) < RAVEN_FLANK.avoid ? 12 : 0)
        + (mates.some((o) => flat(o.flank?.goal ?? o.pos, p) < 7) ? 10 : 0) + rand(0, 3);
      if (score < bestScore) { best = { p, side }; bestScore = score; }
    }
    if (best) this.side = best.side;
    this.stopMoving();
    return { goal: best?.p ?? null, foe: at.clone(), until: elapsed + RAVEN_FLANK.replan, look: 0 };
  }
}

/** 白渡鴉：打法相同，但看到就出手（弩不用瞄、沒有紅線，近戰是武器原本的前後搖），用兩次一組的墊步閃避。跟著他的隊員是一般渡鴉 */
export class WhiteRaven extends Raven {
  constructor(raid, pos, site, hairs) { super(raid, pos, site, hairs, 'whiteRaven', WHITE_RAVEN); }

  /** 換武器會重建武器狀態，弩剩下的拉栓時間要自己記著 */
  swapTo(blade) {
    const old = this.weapon, now = this.raid.elapsed;
    super.swapTo(blade);
    if (this.weapon === old) return;
    if (blade) this.gunReadyAt = now + Math.max(old.cool, old.cycleT);
    else this.weapon.cool = Math.max(0, (this.gunReadyAt ?? 0) - now);
  }

  /** 看不到對手就拔劍跑過去；看得到時一路拿弩，砍得到的瞬間才拔劍 */
  chooseWeapon(d) {
    const w = this.weapon, { draw, drawEmpty, unseen, hold } = this.t.swap;
    const empty = !this.isMelee && (w.reloading || w.mag <= 0);
    this.pressing = this.sees && this.fleeT <= 0 && (!!this.charge || d < (empty ? drawEmpty : draw)) && !this.mateFencing();
    if (!this.sees) {
      if (this.unseenT > unseen && !empty) this.swapTo(true); // 弩是空的就先裝好
      return;
    }
    const reach = this.strikeRange();
    if (this.isMelee) {
      if (d <= reach + hold && !this.crowding(d)) return;
      this.swapTo(false);
      if (!this.isMelee) this.attackGap = 0; // 換好弩就射
      return;
    }
    if (d > reach || (this.mateFencing() && d > this.t.swap.mateGap)) return;
    this.swapTo(true);
    if (this.isMelee) this.yaw = this.yawTo(this.target.pos);
  }

  /** 出刀時剛好砍得到的距離：突進只有一半在出刀前完成，前搖期間對手會退多遠也算進去 */
  strikeRange() {
    const step = ITEMS[this.bladeItem.id].weapon.combo[0];
    return step.range + (step.lunge ?? 0) / 2 + this.t.swap.strikeGap - Math.max(0, this.away ?? 0) * step.windup;
  }

  /** 逼近時直接衝向對手，途中能射就射 */
  approach(dt, at) {
    if (this.pressing) { this.flank = null; this.chase(dt, at, this.t.run); } else super.approach(dt, at);
  }

  /** 逼近時邊跑邊裝填，不躲 */
  refill(dt, at) {
    if (this.pressing) { this.cover = null; this.chase(dt, at, this.t.run); } else super.refill(dt, at);
  }
}
