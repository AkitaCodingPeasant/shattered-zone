import * as THREE from 'three';
import { angleDiff } from '../core/util.js';
import { COVER_BREAK } from '../data/combatRules.js';
import { makeItem } from '../data/items.js';
import { BOSSES, makeBossModel } from './bossModels.js';
import { CoverBreaker } from './coverBreak.js';
import { Enemy } from './enemy.js';

const PROFILE = {
  name: BOSSES.josh.name, hp: 205, speed: 4.92, run: 7.08,
  fov: Math.PI * 0.82, view: 32, reaction: 0.23, armor: ['armor_studded'],
  weapon: BOSSES.josh.weaponId, skill: 'roll', loot: 'captain',
  aimTime: 0.28, dmgMul: 1, autoReload: false,
  attacks: { mercenary: true }, // 劫掠民對傭兵只是戒備，賈許看到就打
};
const PREFERRED = 16;
const CLOSE = 6;
const RETREAT_END = 9;
const HEARING = 9;
const MELEE_ROLL_LEAD = 0.25; // 近戰命中前幾秒翻滾，要短於翻滾的無敵時間
const ROLL_ANGLES = [1.87, 1.35, 0.7]; // 翻滾方向和對手的夾角：先往側後方，背後是牆才沿牆或從對手身旁翻過去
const RELATIVE_DIRECTIONS = Array.from({ length: 12 }, (_, i) => i * Math.PI / 6);

export class Josh extends Enemy {
  constructor(raid, pos) {
    super(raid, 'josh', pos, 'raider', PROFILE);
    this.name = PROFILE.name;
    this.isBoss = true;
    this.weapon.item.mods = { sight: makeItem('mod_peepsight') };
    this.weapon.ammoId = 'bolt_ap';
    this.weapon.refresh();
    // 賈許的連射節奏只屬於這個戰鬥實例，掉落的連弩沿用物品數值。
    this.weapon.def = { ...this.weapon.def, rpm: 165, burstGap: 0.18, cycle: 0.32 };
    this.skill.cdTime = 1.45;
    this.route = null;
    this.cue = null;
    this.nextRouteAt = 0;
    this.returning = false;
    this.retreating = false;
    this.burstShot = 0;
    this.lastBurstTarget = null;
    this.followUpUntil = 0;
    this.breaker = new CoverBreaker(this);
    this.breaking = false; // 破掩射擊：站定亮黃線，連射射穿掩體
  }

  makeModel() { return makeBossModel('josh'); }

  get breaksCover() { return this.breaking; }
  get aimDuration() { return this.breaking ? COVER_BREAK.josh.time : super.aimDuration; }

  get aimingWhileMoving() {
    return this.retreating || (this.route?.kind === 'angle' &&
      (this.aimT != null || this.weapon.burstLeft > 0 || this.recoilAnim > 0.15));
  }

  enterCombat() {
    if (this.state !== 'combat') {
      this.attackGap = 0.1;
      this.path = [];
      this.repathT = 0;
      this.route = null;
      this.lastBurstTarget = null;
    }
    this.state = 'combat';
    this.returning = false;
    this.lostT = 0;
  }

  hear(pos) {
    if (!this.returning && this.home.distanceTo(pos) < 18) super.hear(pos);
  }

  hearReload(owner) {
    if (this.dead || !this.hostileTo(owner) || this.pos.distanceTo(owner.pos) > HEARING) return;
    if (this.sees && this.target !== owner) return;
    this.cue = { owner, pos: owner.pos.clone(), until: this.raid.elapsed + 1.1 };
    this.target = owner;
    this.lastKnown.copy(this.cue.pos);
    this.enterCombat();
  }

  doSearch(dt) {
    if (!this.returning) { super.doSearch(dt); return; }
    if (this.pos.distanceTo(this.home) > 0.7) { this.chase(dt, this.home, this.t.speed); return; }
    this.state = 'patrol';
    this.returning = false;
    this.path = [];
    this.idleT = 1;
  }

  disengage() {
    this.target = null;
    this.sees = false;
    this.breaking = false;
    this.aimT = null;
    this.weapon.burstLeft = 0;
    if (this.weapon.mag === 0 && !this.weapon.reloading) this.weapon.startReload();
    this.route = null;
    this.cue = null;
    this.retreating = false;
    this.enterSearch(this.home);
    this.returning = true;
  }

  shotClear(from, to) {
    const w = this.raid.world;
    return w.hasLOS(from.x, from.z, to.x, to.z, from.y) && !w.coverBetween(from.x, from.z, to.x, to.z);
  }

  /** 現在射得到對手：沒有東西擋著，或他正隔著矮掩體露頭 */
  canFireAt(threat) {
    const { raid, pos, target } = this;
    return this.shotClear(pos, threat) || (this.sees && raid.world.hasLOS(pos.x, pos.z, target.pos.x, target.pos.z, pos.y) && raid.canShoot(pos, target));
  }

  /** 破掩射擊：鎖定前跟著轉向，時間到就照鎖定的方向射完一輪 */
  breakCover(dt, threat) {
    const { time, lock } = COVER_BREAK.josh, w = this.weapon;
    if (this.aimT != null) {
      if (this.aimT < time - lock) this.face(this.yawTo(threat), dt, 9);
      this.aimT += dt;
      if (this.aimT < time) return;
      this.aimT = null;
      w.burstLeft = Math.min(w.mag, w.def.burst);
      this.burstShot = 0;
    }
    if (w.burstLeft > 0 && w.ready()) this.fireBurstShot(threat);
    if (w.burstLeft <= 0) this.breaking = false;
  }

  /** 在當前交戰位置旁尋找掩體、射角或可拉開距離的路線。 */
  planRoute(kind, threat) {
    if (this.raid.elapsed < this.nextRouteAt) return false;
    this.nextRouteAt = this.raid.elapsed + 0.42;
    const world = this.raid.world, yaw = this.yawTo(threat);
    const hiding = kind === 'cover';
    const retreat = kind === 'retreat';
    const currentDistance = this.pos.distanceTo(threat);
    const candidates = [];
    for (const distance of hiding ? [3, 6, 9, 13] : [3, 5, 7]) {
      for (const offset of RELATIVE_DIRECTIONS) {
        const a = yaw + offset;
        const [x, z] = world.toCell(this.pos.x + Math.sin(a) * distance, this.pos.z + Math.cos(a) * distance);
        if (world.isSolid(x, z)) continue;
        const pos = world.cellCenter(x, z);
        const separation = pos.distanceTo(threat);
        if (separation < 4 || (!hiding && separation > this.weapon.def.range)) continue;
        const clear = hiding ? this.shotClear(threat, pos) : this.shotClear(pos, threat);
        if (retreat ? separation < currentDistance + 0.9 : hiding === clear) continue;
        let score = distance;
        if (retreat) score = 0.4 * distance - separation + (clear ? 0 : 3);
        else if (!hiding) score = 0.7 * Math.abs(separation - PREFERRED) + distance * 0.3 - 2 * Math.abs(Math.sin(offset));
        candidates.push({ pos, score });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const { pos } of candidates.slice(0, 5)) {
      const path = world.findPath(this.pos, pos, this.radius);
      if (!path?.length || path.at(-1).distanceTo(pos) > 0.55) continue;
      if (retreat && path[0].distanceTo(threat) < currentDistance - 0.5) continue;
      if (path.reduce((sum, p, i) => sum + p.distanceTo(i ? path[i - 1] : this.pos), 0) > 19) continue;
      this.path = path;
      this.route = { kind, until: this.raid.elapsed + 3.7 };
      this.aimT = null;
      return true;
    }
    return false;
  }

  dodgeFrom(threat) {
    if (!this.skill.ready || this.staggerT > 0) return false;
    const a = this.yawTo(threat);
    const w = this.raid.world;
    const options = ROLL_ANGLES.flatMap((turn) => [-1, 1].map((side) => {
      const angle = a + side * turn;
      const dx = Math.sin(angle), dz = Math.cos(angle);
      const end = this.pos.clone().add(new THREE.Vector3(dx, 0, dz).multiplyScalar(this.skill.def.dist));
      end.y = w.walkHeightAt(end.x, end.z, this.pos.y);
      return { dx, dz, end, exposed: this.shotClear(threat, end) };
    }).sort((a, b) => Number(a.exposed) - Number(b.exposed)));
    for (const { dx, dz, end } of options) {
      if (!w.clearPath(this.pos, end, this.radius)) continue;
      if (!this.skill.start(dx, dz)) return false;
      this.breaking = false;
      this.weapon.burstLeft = 0; // 只中斷連射；換彈不取消，翻滾途中繼續裝填
      this.aimT = null;
      this.path = [];
      this.route = null;
      this.attackGap = 0.14;
      return true;
    }
    return false;
  }

  /** 閃不閃得了 attacker 的攻擊：目前的目標，或其他看得到的敵人 */
  noticesAttack(attacker) {
    if (this.dead || this.state !== 'combat' || !this.skill.ready) return false;
    return this.target === attacker ? this.sees : this.hostileTo(attacker) && this.canSee(attacker);
  }

  /** 其他角色的近戰快打中時由 Raid 通知，eta 是離命中還有幾秒。玩家的揮砍走 onAttack */
  onMeleeThreat(attacker, eta) {
    if (eta <= MELEE_ROLL_LEAD && this.noticesAttack(attacker)) this.dodgeFrom(attacker.pos);
  }

  onAttack(attacker, origin, yaw) {
    if (!this.noticesAttack(attacker)) return;
    const d = this.pos.distanceTo(origin);
    const toward = Math.atan2(this.pos.x - origin.x, this.pos.z - origin.z);
    if (d <= 21 && Math.abs(angleDiff(yaw, toward)) < 0.28) this.dodgeFrom(origin);
  }

  doCombat(dt) {
    const target = this.target, w = this.weapon;
    if (!target) { this.disengage(); return; }
    this.attackGap = Math.max(0, this.attackGap - dt);
    const visible = this.sees && this.raid.world.hasSightLOS(this.pos.x, this.pos.z, target.pos.x, target.pos.z, this.pos.y);
    const heard = this.cue?.owner === target && this.cue.until > this.raid.elapsed;
    if (visible) this.lastKnown.copy(target.pos);
    else if (heard) this.lastKnown.copy(this.cue.pos);
    this.lostT = visible || heard ? 0 : this.lostT + dt;
    if (this.lostT >= 4.5 || (!visible && this.pos.distanceTo(this.home) > 45)) { this.disengage(); return; }

    const threat = this.lastKnown;
    const distance = this.pos.distanceTo(threat), yaw = this.yawTo(threat);
    const opening = heard || (visible && !!target.weapon?.reloading);
    const clear = visible && this.canFireAt(threat);
    if (this.breaking) { this.breakCover(dt, threat); return; }
    if (!clear && !w.reloading && w.mag > 0 && distance <= w.def.range && this.breaker.tick(dt)) {
      this.breaking = true;
      this.aimT = 0;
      this.route = null;
      this.path = [];
      w.burstLeft = 0;
      return;
    }
    const retreating = visible && distance < (this.retreating ? RETREAT_END : CLOSE);
    if (retreating !== this.retreating) {
      this.retreating = retreating;
      this.route = null;
      this.path = [];
      this.nextRouteAt = 0;
    }
    if (retreating) { this.retreatAndFire(dt, threat, opening); return; }
    if (w.reloading) return;
    if (w.mag === 0 && !this.shotClear(threat, this.pos)) {
      this.route = null;
      this.path = [];
      w.startReload();
      return;
    }

    if (this.route && (this.raid.elapsed >= this.route.until || opening && clear && w.mag > 0)) {
      this.route = null;
      this.path = [];
    }
    if (this.route) {
      if (!this.followPath(dt, this.t.run)) {
        if (this.route.kind === 'angle' && visible && w.mag > 0 &&
          this.pos.distanceTo(threat) <= w.def.range && this.canFireAt(threat)) {
          this.shootAt(dt, threat, opening);
        } else {
          this.aimT = null;
          w.burstLeft = 0;
          if (visible) this.face(yaw, dt, 7);
        }
        return;
      }
      this.route = null;
    }
    if (w.mag === 0) {
      w.burstLeft = 0;
      if (this.planRoute('cover', threat)) return;
      w.startReload();
      return;
    }

    if (!visible || !this.canFireAt(threat)) {
      this.aimT = null;
      w.burstLeft = 0;
      if (this.planRoute('angle', threat)) return;
      // 保持距離等待對手探身；聽到裝填，或失去視線較久時才向最後線索靠近。
      if (opening || this.lostT > 1.1 || distance > PREFERRED + 5) this.chase(dt, threat, this.t.speed);
      else this.face(yaw, dt, 5);
      return;
    }

    if (this.pos.distanceTo(threat) > w.def.range) {
      if (!this.planRoute('angle', threat)) this.chase(dt, threat, this.t.speed);
      return;
    }
    this.shootAt(dt, threat, opening);
  }

  retreatAndFire(dt, threat, opening) {
    if (this.route && this.raid.elapsed >= this.route.until) {
      this.path = [];
      this.route = null;
    }
    if (!this.route) this.planRoute('retreat', threat);
    if (this.route) {
      if (this.followPath(dt, this.t.run)) this.route = null;
    } else {
      const yaw = this.yawTo(threat);
      const step = this.t.run * this.moveMul * dt;
      this.raid.world.move(this.pos, -Math.sin(yaw) * step, -Math.cos(yaw) * step, this.radius);
      this.running = true;
    }
    if (this.weapon.mag === 0 && !this.weapon.reloading) this.weapon.startReload();
    if (this.canFireAt(threat) && !this.weapon.reloading) this.shootAt(dt, threat, opening);
    else {
      this.aimT = null;
      this.weapon.burstLeft = 0;
      this.face(this.yawTo(threat), dt, 12);
    }
  }

  shootAt(dt, threat, opening) {
    const w = this.weapon;
    const yaw = this.yawTo(threat);
    this.face(yaw, dt, this.retreating ? 12 : this.aimT == null ? 7 : 4);
    if (w.burstLeft > 0) {
      if (w.ready()) this.fireBurstShot(threat);
      return;
    }
    if (!w.ready() || (this.attackGap > 0 && !opening)) return;
    if (Math.abs(angleDiff(this.yaw, yaw)) > 0.23) return;
    this.aimT = (this.aimT ?? 0) + dt;
    const followUp = this.lastBurstTarget === this.target && this.raid.elapsed <= this.followUpUntil;
    const aimTime = followUp ? 0.18 : opening ? 0.12 : this.retreating ? 0.15 : this.t.aimTime;
    if (this.aimT >= aimTime) {
      w.burstLeft = Math.min(w.mag, w.def.burst);
      this.burstShot = 0;
      this.aimT = null;
      this.fireBurstShot(threat);
    }
  }

  fireBurstShot(threat) {
    // 貼身時從身前的握位發射，避免弩口已經越過目標。
    const closeOrigin = this.retreating && this.pos.distanceTo(threat) < 1.1
      ? this.pos.clone().add(new THREE.Vector3(0, 1, 0))
      : undefined;
    this.burstShot++;
    this.fire(closeOrigin, { ...this.weapon.shot, damage: 35, pen: this.burstShot === 3 ? 5 : 4, smash: this.breaking });
    if (this.weapon.burstLeft > 0) return;
    this.attackGap = 0.34;
    this.lastBurstTarget = this.target;
    this.followUpUntil = this.raid.elapsed + 1.12;
    if (!this.retreating && !this.route && this.weapon.mag > 0) this.planRoute('angle', threat);
  }
}
