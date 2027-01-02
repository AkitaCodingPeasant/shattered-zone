import * as THREE from 'three';
import { RUNES, MANA, RUNE_SLOTS } from '../data/runes.js';
import { ITEMS } from '../data/items.js';
import { CELL } from '../config.js';
import { turnToward } from '../core/util.js';
import { chargeWave, takeoffDust } from './quakeArt.js';

/**
 * 符文手環：3 格符文銀片（Z／X／C）、魔力、各格冷卻、施放瞄準與震地擊的跳躍。
 * 玩家與（之後的）敵人共用；輸入由持有者決定（玩家在 player.js 讀按鍵）。
 * 施放方式見 data/runes.js 的 type；實際效果在 raid.js（castEcho、raiseWall…）。
 */
const AIM_COLOR = 0xffb347;
const BAD_COLOR = 0xff5a4a;
const WALL_PREVIEW = 5; // 石壁預覽最多幾格

export function startQuakeLeap(world, from, to, def) {
  return { def, t: 0, fx: from.x, fz: from.z, fy: from.y, tx: to.x, tz: to.z, ty: world.walkHeightAt(to.x, to.z, from.y) };
}

/** 推進跳躍，回傳顯示高度；落地時回傳 null。 */
export function advanceQuakeLeap(world, owner, leap, dt) {
  leap.t += dt;
  const k = Math.min(1, leap.t / leap.def.air);
  const p = owner.pos;
  p.set(THREE.MathUtils.lerp(leap.fx, leap.tx, k), THREE.MathUtils.lerp(leap.fy, leap.ty, k), THREE.MathUtils.lerp(leap.fz, leap.tz, k));
  if (k < 1) return p.y + leap.def.arc * 4 * k * (1 - k);
  if (world.deckAt(p.x, p.z, leap.ty)) return null; // 從橋上跳到橋上：留在橋面
  p.y = world.heightAt(p.x, p.z);
  world.collide(p, owner.radius);
  world.collide(p, owner.radius);
  p.y = world.heightAt(p.x, p.z);
  return null;
}

function makeMarkers() {
  const group = new THREE.Group();
  const mat = (opacity) => new THREE.MeshBasicMaterial({
    color: AIM_COLOR, transparent: true, opacity, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  });
  // 落點：半透明圓面＋外框（半徑 1，依符文縮放）
  const fill = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), mat(0.18));
  const edge = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2), mat(0.85));
  const land = new THREE.Group();
  land.add(fill, edge);
  // 最遠距離：圍著角色的細圈
  const range = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 96).rotateX(-Math.PI / 2), mat(0.3));
  // 石壁：預覽每一格
  const cellGeo = new THREE.PlaneGeometry(CELL * 0.92, CELL * 0.92).rotateX(-Math.PI / 2);
  const cells = [];
  for (let i = 0; i < WALL_PREVIEW; i++) {
    const c = new THREE.Mesh(cellGeo, mat(0.45));
    c.visible = false;
    cells.push(c);
    group.add(c);
  }
  group.add(land, range);
  group.traverse((o) => { o.renderOrder = 8; });
  group.visible = false;
  return { group, land, range, cells };
}

export class RuneBracelet {
  /** items：3 格符文銀片（物品實例或 null） */
  constructor(owner, raid, items = []) {
    this.owner = owner;
    this.raid = raid;
    this.slots = new Array(RUNE_SLOTS).fill(null);
    items.forEach((it, i) => { if (i < RUNE_SLOTS && it) this.slots[i] = it; });
    this.cd = new Array(RUNE_SLOTS).fill(0);
    this.mana = MANA.max;
    this.maxMana = MANA.max;
    this.aim = -1;      // 正在瞄準的格子（-1 = 沒有）
    this.leap = null;   // 震地擊跳躍中
    this.charge = null; // 蠻牛衝撞中 { def, t, heading, dist }
    this.volley = null; // 守將號角吹號中 { def, t, fired, spots 幻影站位 }
    this.target = null; // 瞄準中的落點 { x, z }；鎖定型是敵人；石壁另有 wallCells
    this.wallCells = [];
    this.markers = makeMarkers();
    raid.scene.add(this.markers.group);
  }

  defOf(i) {
    const it = this.slots[i];
    return it ? RUNES[ITEMS[it.id].rune] : null;
  }
  get airborne() { return !!this.leap; }
  get charging() { return !!this.charge; }
  get aiming() { return this.aim >= 0; }
  get aimDef() { return this.aiming ? this.defOf(this.aim) : null; }

  /** 可不可以施放第 i 格：回傳 null，或空字串＝不能施放（原因看手環與血條就知道，不提示） */
  blocker(i) {
    const def = this.defOf(i);
    if (!def) return '';
    if (this.cd[i] > 0) return '';
    if (this.mana < def.mana) return '';
    if (def.type === 'self' && def.heal && this.owner.hp >= this.owner.maxHp) return '';
    return null;
  }

  /** 開始（或取消）瞄準第 i 格。回傳不行的原因 */
  toggleAim(i) {
    if (this.aim === i) { this.cancelAim(); return null; }
    const why = this.blocker(i);
    if (why != null) return why;
    this.aim = i;
    this.target = null;
    return null;
  }

  cancelAim() {
    if (this.aim < 0) return false;
    this.aim = -1;
    this.markers.group.visible = false;
    return true;
  }

  /** 扣魔力、進冷卻 */
  pay(i) {
    const def = this.defOf(i);
    this.mana -= def.mana;
    this.cd[i] = def.cd || 0;
    this.owner.castT = 0; // 施放動畫
    return def;
  }

  /** 自身型：按下直接施放。回傳不行的原因 */
  castSelf(i) {
    const why = this.blocker(i);
    if (why != null) return why;
    const fail = this.raid.castSelfRune(this.owner, this.defOf(i));
    if (fail) return fail;
    this.pay(i);
    return null;
  }

  /** 更新瞄準中的落點（aimX/aimZ：滑鼠指的地面位置） */
  updateAim(aimX, aimZ) {
    const def = this.defOf(this.aim);
    if (!def) { this.cancelAim(); return; }
    const o = this.owner.pos, w = this.raid.world;
    const { group, land, range, cells } = this.markers;
    group.visible = true;
    range.position.set(o.x, o.y + 0.05, o.z);
    range.scale.setScalar(def.range);
    land.visible = true;
    for (const c of cells) c.visible = false;
    let r = def.radius ?? 0.6;
    switch (def.type) {
      case 'leap':
        this.target = w.leapTarget(o.x, o.z, aimX, aimZ, def.range, this.owner.radius);
        break;
      case 'blink':
        this.target = w.blinkTarget(o.x, o.z, aimX, aimZ, def.range, this.owner.radius);
        r = this.owner.radius + 0.1;
        break;
      case 'charge': {
        // 落點：沿滑鼠方向衝到最遠（被牆擋住就停在牆前）
        let dx = aimX - o.x, dz = aimZ - o.z;
        const d0 = Math.hypot(dx, dz) || 1;
        dx /= d0; dz /= d0;
        const d = Math.max(0, Math.min(def.range, w.rayDist(o.x, o.z, dx, dz, def.range, o.y) - this.owner.radius));
        this.target = { x: o.x + dx * d, z: o.z + dz * d };
        r = this.owner.radius + 0.2;
        break;
      }
      case 'target': {
        const e = this.raid.runeTargetAt(aimX, aimZ, o, def);
        this.target = e;
        r = 0.8;
        if (!e) { land.visible = false; return; }
        land.position.set(e.pos.x, e.pos.y + 0.06, e.pos.z);
        land.scale.setScalar(r);
        return;
      }
      case 'volley':
        this.target = { x: aimX, z: aimZ };
        range.scale.setScalar(0.001);
        r = 0.45;
        break;
      case 'point': {
        // 落點不超過施放距離；石壁還要擋在牆前面（不能隔牆升起）
        let dx = aimX - o.x, dz = aimZ - o.z;
        const d0 = Math.hypot(dx, dz) || 1;
        dx /= d0; dz /= d0;
        let d = Math.min(d0, def.range);
        if (def.length) d = Math.min(d, Math.max(0, w.rayDist(o.x, o.z, dx, dz, d, o.y) - 0.5));
        this.target = { x: o.x + dx * d, z: o.z + dz * d };
        if (def.length) {
          this.wallCells = this.raid.wallCellsAt(this.target, dx, dz, def.length);
          land.visible = false;
          this.wallCells.forEach(({ cx, cz, ok }, k) => {
            const c = cells[k];
            c.visible = true;
            c.position.set((cx + 0.5) * CELL, w.cellHeight(cx, cz) + 0.07, (cz + 0.5) * CELL);
            c.material.color.setHex(ok ? AIM_COLOR : BAD_COLOR);
          });
          return;
        }
        break;
      }
    }
    land.position.set(this.target.x, w.heightAt(this.target.x, this.target.z) + 0.06, this.target.z);
    land.scale.setScalar(r);
  }

  /** 確認施放瞄準中的符文。回傳不行的原因 */
  confirm() {
    const i = this.aim;
    const why = this.blocker(i);
    if (why != null) { this.cancelAim(); return why; }
    const def = this.defOf(i);
    // 鎖定型沒有目標、石壁沒有可用的格子：保持瞄準
    if (def.type === 'target' && !this.target) return '沒有可以鎖定的目標';
    if (def.length && !this.wallCells.some((c) => c.ok)) return '這裡升不起石壁';
    this.pay(i);
    this.cancelAim();
    const o = this.owner.pos, w = this.raid.world;
    const to = this.target || { x: o.x, z: o.z };
    switch (def.type) {
      case 'leap':
        this.leap = startQuakeLeap(w, o, to, def);
        takeoffDust(this.raid.effects, o);
        break;
      case 'blink':
        this.raid.blink(this.owner, to, def);
        break;
      case 'charge':
        this.charge = { def, t: 0, heading: Math.atan2(to.x - o.x, to.z - o.z), dist: 0 };
        break;
      case 'volley': {
        this.volley = { def, t: 0, fired: 0, spots: this.raid.phantomSpots(this.owner, def) };
        this.raid.soundVolleyHorn(this.owner, def);
        const cast = this.volley;
        this.raid.phantoms.call('gunner', this.owner, cast, () => this.volley === cast);
        break;
      }
      case 'target':
        this.raid.brand(this.owner, this.target, def);
        break;
      case 'point':
        if (def.length) this.raid.raiseWall(this.wallCells.filter((c) => c.ok), def);
        else this.raid.castEcho(this.owner, to, def);
        break;
    }
    return null;
  }

  /** 每幀：魔力回復、冷卻、跳躍、衝撞。回傳跳躍中的畫面高度（沒在跳回傳 null） */
  update(dt) {
    this.mana = Math.min(this.maxMana, this.mana + MANA.regen * this.owner.status.mul('mana') * dt);
    for (let i = 0; i < RUNE_SLOTS; i++) this.cd[i] = Math.max(0, this.cd[i] - dt);
    if (this.charge) this.updateCharge(dt);
    const V = this.volley;
    if (V) {
      V.t += dt;
      while (V.fired < V.def.shots && V.t >= V.def.windup + V.fired * V.def.ripple) this.raid.fireVolleyShot(this.owner, V.def, V.spots[V.fired++]);
      if (V.fired >= V.def.shots) this.volley = null;
    }
    const L = this.leap;
    if (!L) return null;
    const drawY = advanceQuakeLeap(this.raid.world, this.owner, L, dt);
    if (drawY == null) {
      this.leap = null;
      this.raid.groundImpact(this.owner, this.owner.pos, L.def);
    }
    return drawY;
  }

  /** 蠻牛衝撞：蓄力 → 直線衝出（朝滑鼠微調）→ 撞到敵人或衝完就停，撞牆暈眩 */
  updateCharge(dt) {
    const C = this.charge, def = C.def, o = this.owner, raid = this.raid;
    C.t += dt;
    if (C.t < def.windup) return;
    if (!C.wave) { C.wave = true; chargeWave(raid.effects, o, () => this.charge === C && o.alive, false); }
    const aim = raid.rawAim;
    if (aim) C.heading = turnToward(C.heading, Math.atan2(aim.x - o.pos.x, aim.z - o.pos.z), def.turnRate * dt);
    const step = Math.min(def.speed * dt, def.range - C.dist);
    const dx = Math.sin(C.heading), dz = Math.cos(C.heading);
    const wall = raid.world.move(o.pos, dx * step, dz * step, o.radius, true);
    C.dist += step;
    if (raid.chargeHit(o, dx, dz, def)) this.charge = null;
    else if (wall) {
      this.charge = null;
      raid.chargeStun(o, def);
    } else if (C.dist >= def.range - 1e-3) this.charge = null;
  }

  setSlot(i, item) { this.slots[i] = item; if (this.aim === i) this.cancelAim(); }

  dispose() {
    this.raid.scene.remove(this.markers.group);
    const geos = new Set(), mats = new Set();
    this.markers.group.traverse((o) => { if (o.isMesh) { geos.add(o.geometry); mats.add(o.material); } });
    for (const g of geos) g.dispose();
    for (const m of mats) m.dispose();
  }
}
