// 演出專用的爆破場面：炸開的城牆（citywall）、燒到崩塌的工廠（factory）與夾著碎石的塵浪（gust）。用法見 data/cutscenes.js 的 props 與 act。
// 城牆平常是完整的一面，由 fracture.js 先切成拼得起來的不規則碎塊，炸開才散掉。
// 石塊逐塊模擬：受重力、落地彈跳、停下後墊高那一格，後來的石塊就會堆上去。石塊之間不互撞，數量才能多。
// 亂數固定，每次播放都一樣，鏡頭才對得準。火是不透明的低面數圓球、煙是半透明的圓球，靠縮放出現與消失，全部用 InstancedMesh。
import * as THREE from 'three';
import { WALL_STYLE } from '../data/terrain.js';
import { fracture } from './fracture.js';
import { WALL_COLORS } from './mapArt.js';
import { stoneChunk, stoneMaterial } from './propArt.js';
import { makeBreakableMaterial } from './wallArt.js';

const GRAVITY = 12;
const FLASH = { power: 1500, range: 50, fade: 0.95 }; // 爆炸的火光：亮度、照多遠（公尺）、幾秒退掉
const ROW = 0.62; // 判斷殘牆與倒塌順序用的一層高度（公尺）
const WALL = { half: 6.9, height: 5.6, depth: 1.45 }; // 城牆本體：半寬、高、內外兩半各多厚
const TOWER = { x: 8.6, half: 1.95, height: 8.2, thick: 0.95, stump: 3, topple: 0.55, crumble: 1.25 }; // 兩座城樓：離中心多遠、半寬、高、牆厚、留下幾層殘基、左樓幾秒後傾倒、右樓幾秒後垮下
const CORE = new THREE.Vector3(0, 1.7, -2.2);                             // 爆心，在牆內側，石塊才會往外（+z）噴
const CORE_R = 4.4;                                                       // 離爆心多近的石塊直接炸飛
const FIRE = [[0, 0xfff6d8], [0.18, 0xffc04a], [0.45, 0xf0601e], [0.75, 0x8e2418], [1, 0x2c1a1c]].map(([k, c]) => [k, new THREE.Color(c)]);

const PLANT = { half: 9, depth: 4.5, height: 5.6, thick: 0.6, roof: 2.8 }; // 工廠：半寬、半深、牆高、牆厚、屋脊比牆高多少
const STACKS = [{ x: 5.6, z: -0.6, height: 13, stump: 5.2, at: 0.25 }, { x: -6.4, z: -1.6, height: 10.5, stump: 4.4, at: 1.5 }]; // 兩支煙囪：位置、高、斷在多高、幾秒後倒
const STACK = { half: 0.95, thick: 0.4 };
const DOOR = { half: 1.4, height: 3.1 }, WINDOWS = [-7, -4.1, 4.1, 7], WINDOW = { half: 0.7, from: 1.5, to: 3.7 };
const BRICK = 0x8a5648, SOOT = 0x54403c, ROOF = 0x34333a; // 乘在石牆顏色上
const BLAZE = { power: 240, range: 46 };                  // 火光照亮四周的亮度與距離

const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _axis = new THREE.Vector3(), _c = new THREE.Color();
const ONE = new THREE.Vector3(1, 1, 1);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

function instanced(geometry, material, count, shadow) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = shadow;
  for (let k = 0; k < count; k++) { mesh.setMatrixAt(k, ZERO); mesh.setColorAt(k, _c.set(0xffffff)); } // 一開始就要有顏色，著色器才不用在爆炸當下重編
  return mesh;
}

/** 火球：不受光，所以每一面自己帶深淺，才有稜角 */
function fireBall() {
  const geometry = new THREE.IcosahedronGeometry(1, 1), n = geometry.attributes.position.count, colors = new Float32Array(n * 3), rnd = seeded(5);
  for (let k = 0; k < n; k += 3) colors.fill(0.62 + rnd() * 0.55, k * 3, k * 3 + 9);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** 一群圓球：先快速膨脹，後段縮小消失。滿了就蓋掉最舊的 */
class Puffs {
  constructor(count, fire) {
    this.fire = fire;
    this.mesh = instanced(fire ? fireBall() : new THREE.IcosahedronGeometry(1, 2), fire
      ? new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: false })
      : new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.4, depthWrite: false }), count, false);
    this.list = Array.from({ length: count }, () => ({ t: 1, life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion() }));
    this.next = 0;
  }

  /** drag 越大越快停住；lift 每秒平方往上加速多少（負的會掉下來） */
  add(p, v, { size, life, drag = 2, lift = 0, color = 0xffffff, delay = 0 }, rnd) {
    const i = this.next, e = this.list[i];
    this.next = (i + 1) % this.list.length;
    e.p.copy(p);
    e.v.copy(v);
    e.q.setFromAxisAngle(_axis.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), rnd() * 6);
    Object.assign(e, { t: -delay, size, life, drag, lift });
    if (!this.fire) this.mesh.setColorAt(i, _c.set(color).multiplyScalar(0.8 + rnd() * 0.4));
  }

  update(dt) {
    const { mesh } = this;
    this.list.forEach((e, i) => {
      if (e.t >= e.life) { mesh.setMatrixAt(i, ZERO); return; }
      e.t += dt;
      if (e.t <= 0) { mesh.setMatrixAt(i, ZERO); return; }
      const k = Math.min(1, e.t / e.life);
      e.v.multiplyScalar(Math.exp(-e.drag * dt));
      e.v.y += e.lift * dt;
      e.p.addScaledVector(e.v, dt);
      const s = e.size * (1 - (1 - Math.min(1, k * 1.6)) ** 3) * (k > 0.5 ? 1 - ((k - 0.5) * 2) ** 2 : 1);
      mesh.setMatrixAt(i, _m.compose(e.p, e.q, _v.setScalar(Math.max(0, s))));
      if (this.fire) {
        const n = Math.max(1, FIRE.findIndex(([at]) => at >= k)), [a, from] = FIRE[n - 1], [b, to] = FIRE[n];
        mesh.setColorAt(i, _c.lerpColors(from, to, (k - a) / (b - a)));
      }
    });
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  }
}

/** 石塊、碎石、火與煙，以及它們的物理。座標都是世界座標 */
class BlastProp {
  constructor(raid, { at, hide, face = 0 }, pos, { seed, smoke, fire }) {
    this.raid = raid;
    this.pos = pos.clone();
    this.face = (face * Math.PI) / 180;
    this.rnd = seeded(seed);
    this.goal = null;    // 和其他道具同樣的介面；這種道具不會移動
    this.time = -1;      // 引爆後幾秒，-1 = 還沒引爆
    this.stones = [];
    this.heap = new Map(); // 每一格被落下的石塊墊高多少公尺
    this.fire = new Puffs(fire, true);
    this.smoke = new Puffs(smoke, false);
    this.root = new THREE.Group();
    this.root.visible = !hide;
    this.root.add(this.fire.mesh, this.smoke.mesh);
    raid.scene.add(this.root);
  }

  range(a, b) { return a + (b - a) * this.rnd(); }

  /** 一塊石頭。kind：'chunk' 碎石、'piece' 牆的碎塊（要附 geometry） */
  stone(kind, p, size, geometry) {
    const s = { kind, geometry, home: p.clone(), p: p.clone(), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), size, r: (size.x + size.y + size.z) / 6.6, state: 'held' };
    this.stones.push(s);
    return s;
  }

  /** 石頭都排好之後建立網格 */
  build() {
    this.meshes = {};
    const chunks = this.stones.filter((s) => s.kind === 'chunk'), pieces = this.stones.filter((s) => s.kind === 'piece');
    const mesh = this.meshes.chunk = instanced(stoneChunk(), stoneMaterial(), chunks.length, true);
    chunks.forEach((s, i) => { s.i = i; mesh.setColorAt(i, _c.setScalar(this.range(0.78, 1.16))); });
    if (pieces.length) {
      const batch = this.meshes.piece = new THREE.BatchedMesh(pieces.length, pieces.reduce((n, s) => n + s.geometry.attributes.position.count, 0), 0, makeBreakableMaterial(WALL_COLORS[WALL_STYLE.fort]));
      batch.frustumCulled = batch.perObjectFrustumCulled = batch.sortObjects = false;
      batch.castShadow = batch.receiveShadow = true;
      for (const s of pieces) {
        s.i = batch.addInstance(batch.addGeometry(s.geometry));
        if (s.tint) batch.setColorAt(s.i, _c.set(s.tint).multiplyScalar(this.range(0.86, 1.1)));
        s.geometry.dispose();
        s.geometry = null;
      }
    }
    for (const s of this.stones) this.place(s);
    this.root.add(...Object.values(this.meshes));
  }

  place(s) { this.meshes[s.kind].setMatrixAt(s.i, s.hidden ? ZERO : _m.compose(s.p, s.q, s.kind === 'piece' ? ONE : s.size)); }

  /** 開始飛：v 是速度，spin 是翻滾快慢 */
  loose(s, v, spin) {
    s.state = 'fly';
    s.hidden = false;
    s.v.copy(v);
    s.spin.set(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).multiplyScalar(spin * 2);
  }

  fly(s, dt) {
    const { p, v } = s;
    v.y -= GRAVITY * dt;
    p.addScaledVector(v, dt);
    const turn = s.spin.length();
    if (turn > 0.01) s.q.premultiply(_q.setFromAxisAngle(_axis.copy(s.spin).divideScalar(turn), turn * dt));
    if (s.trail && (s.trail -= dt) > 0 && this.rnd() < dt * 26) this.smoke.add(p, _v.set(0, 0.4, 0), { size: this.range(0.25, 0.5), life: 0.9, color: 0x9a8a86 }, this.rnd);
    const key = Math.floor(p.x) * 10000 + Math.floor(p.z), ground = this.raid.world.heightAt(p.x, p.z) + (this.heap.get(key) ?? 0) + s.r * 0.8;
    if (p.y > ground) return;
    if (p.y < ground - 1.2) { v.x *= -0.2; v.z *= -0.2; } // 撞上高起來的地形：彈回去
    p.y = Math.max(p.y, Math.min(ground, p.y + 1.2));
    const hit = -v.y;
    if (hit > 5 && s.r > 0.25 && this.rnd() < 0.5) {
      this.smoke.add(p, _v.set(this.range(-2, 2), this.range(0.3, 1.4), this.range(-1, 3)), { size: this.range(0.5, 1.2), life: this.range(0.8, 1.6), color: 0xb09c90 }, this.rnd);
    }
    v.set(v.x * 0.6, hit * 0.26, v.z * 0.6);
    s.spin.multiplyScalar(0.55);
    if (v.length() > 1.1) return;
    s.state = 'rest';
    this.heap.set(key, Math.min(1.7, (this.heap.get(key) ?? 0) + s.size.x * s.size.y * s.size.z * 0.75));
  }

  jump(pos) { this.pos.copy(pos); }

  act({ hide, charge, blast }) {
    if (hide != null) this.root.visible = !hide;
    if (charge) this.charge = { time: charge, t: 0 };
    if (blast) { this.time = 0; this.explode(); }
  }

  update(dt) {
    if (!this.root.visible) return;
    if (this.time >= 0) this.time += dt;
    this.tick?.(dt);
    for (const s of this.stones) {
      if (s.state === 'fly') this.fly(s, dt);
      if (s.state !== 'rest' || !s.done) this.place(s);
      s.done = s.state === 'rest';
    }
    this.meshes.chunk.instanceMatrix.needsUpdate = true;
    this.fire.update(dt);
    this.smoke.update(dt);
  }

  dispose() {
    this.raid.scene.remove(this.root);
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.material !== stoneMaterial()) o.material.dispose(); // 石材質是全部道具共用的
      o.dispose?.();
    });
  }
}

/** 一段城牆加兩座城樓。charge：石塊被撐開、縫裡透出紅光；blast：炸開 */
export class CityWall extends BlastProp {
  constructor(raid, def, pos) {
    super(raid, def, pos, { seed: 77, smoke: 420, fire: 380 });
    const y0 = pos.y - 0.3;
    this.core = CORE.clone().add(pos);
    // 切一片牆板。side：外表面朝哪邊（'z' 或 'x' 加正負號）；at 是外表面的位置，u、v 是相對中心與牆腳的公尺數
    const slab = (axis, sign, at, rect, depth, spacing) => fracture({ rect, depth, spacing,
      place: (u, v, w) => (axis === 'z' ? new THREE.Vector3(pos.x + u, y0 + v, pos.z + at - sign * w) : axis === 'x' ? new THREE.Vector3(pos.x + at - sign * w, y0 + v, pos.z + u) : new THREE.Vector3(pos.x + u, y0 + at - w, pos.z + v)),
    }, this.rnd).map(({ center, size, geometry }) => {
      const s = this.stone('piece', center, size, geometry);
      s.row = Math.floor((center.y - y0) / ROW);
      return s;
    });
    // 本體：內外兩半各自龜裂，靠近爆心的碎塊比較小
    const near = (u, v) => 0.5 + Math.min(0.75, Math.hypot(u, v - CORE.y) * 0.11);
    for (const sign of [1, -1]) slab('z', sign, sign * WALL.depth, [-WALL.half, 0, WALL.half, WALL.height], WALL.depth, near);
    const merlon = (x, y, z, w, d) => slab('z', 1, z + d / 2, [x - w / 2, y, x + w / 2, y + 0.75], d, () => 0.6);
    for (let x = -WALL.half + 0.9; x < WALL.half - 0.4; x += 1.7) merlon(x, WALL.height, WALL.depth - 0.27, 0.95, 0.54);
    // 城樓：四面牆、樓頂與一圈外挑的垛口
    this.towers = [-1, 1].map((side) => {
      const { half, height, thick } = TOWER, x = side * TOWER.x, size = () => 0.95, lip = half + 0.2, top = height + 0.7;
      const stones = [1, -1].flatMap((sign) => [
        ...slab('z', sign, sign * half, [x - half, 0, x + half, height], thick, size),
        ...slab('x', sign, x + sign * half, [thick - half, 0, half - thick, height], thick, size),
      ]);
      stones.push(...slab('y', 1, top, [x - lip, -lip, x + lip, lip], 0.7, size));
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) if (a || b) stones.push(...merlon(x + a * (lip - 0.4), top, b * (lip - 0.27), 0.8, 0.54));
      const tower = { side, stones, angle: 0.05, speed: 0.3 };
      for (const s of stones) s.tower = tower;
      return tower;
    });
    // 碎石先藏在牆裡，炸開才出現
    for (let k = 0; k < 260; k++) {
      const size = this.range(0.1, 0.34);
      const s = this.stone('chunk', new THREE.Vector3(pos.x + this.range(-4, 4), y0 + this.range(0.3, 5), pos.z + this.range(-1, 1)), new THREE.Vector3(size, size * this.range(0.6, 1), size));
      s.hidden = true;
    }
    this.build();
    // 牆心的紅光，從石縫透出來
    this.glow = new THREE.Mesh(new THREE.BoxGeometry(WALL.half * 1.8, WALL.height - 0.4, WALL.depth * 2 - 0.36), new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, fog: false }));
    this.glow.position.set(pos.x, y0 + WALL.height / 2, pos.z);
    this.root.add(this.glow);
  }

  explode() {
    const { core, rnd } = this;
    this.glow.visible = false;
    this.charge = null;
    const away = new THREE.Vector3();
    for (const s of this.stones) {
      away.subVectors(s.home, core);
      const d = away.length(), x = s.home.x - this.pos.x;
      away.normalize();
      if (s.kind === 'chunk') {
        this.loose(s, away.multiplyScalar(this.range(7, 22)).add(_v.set(this.range(-4, 4), this.range(1, 7), this.range(0, 5))), 9);
        if (rnd() < 0.14) s.trail = 1.2;
      } else if (!s.tower && d < CORE_R + this.range(-0.5, 0.7)) { // 炸飛
        s.at = d * 0.012;
        s.push = away.multiplyScalar(this.range(0.75, 1.25) * 27 * Math.exp(-d / 6)).add(_v.set(this.range(-1.5, 1.5), this.range(1.5, 5), 0)).clone();
        if (rnd() < 0.25) s.trail = 1.6;
      } else if (!s.tower) { // 兩側失去支撐，由內往外一路垮下
        if (s.row < 4 - (WALL.half - Math.abs(x)) * 1.6 + this.range(-0.6, 0.6)) continue; // 貼著城樓的殘牆留著
        s.at = 0.16 + Math.max(0, Math.abs(x) - 3) * 0.13 + this.range(0, 0.12);
        s.push = new THREE.Vector3(-Math.sign(x) * this.range(0, 1.8), this.range(-0.5, 0.8), s.row * this.range(0.25, 0.6) + this.range(-0.6, 0.8));
      }
    }
    // 火球、黑煙、火星與貼地的塵浪
    for (let k = 0; k < 190; k++) {
      const a = this.range(-1.5, 1.5), up = this.range(-0.1, 1.2), sp = this.range(6, 34);
      this.fire.add(_axis.set(core.x + this.range(-2, 2), core.y + this.range(-0.8, 2), core.z + 2), away.set(Math.sin(a) * Math.cos(up) * sp, Math.sin(up) * sp, Math.cos(a) * Math.cos(up) * sp).clone(),
        { size: this.range(0.45, 1.45), life: this.range(0.4, 1.1), drag: 4, lift: 3 }, rnd);
    }
    for (let k = 0; k < 150; k++) {
      this.fire.add(core, away.set(this.range(-12, 12), this.range(3, 17), this.range(2, 17)), { size: this.range(0.04, 0.11), life: this.range(0.9, 2.6), drag: 0.6, lift: -9 }, rnd);
    }
    for (let k = 0; k < 60; k++) {
      this.smoke.add(_axis.set(core.x + this.range(-4, 4), core.y + this.range(0, 3), core.z + this.range(0, 2)), away.set(this.range(-5, 5), this.range(3, 13), this.range(-3, 4)),
        { size: this.range(0.9, 2.3), life: this.range(1.6, 3.4), drag: 1.7, lift: 1.6, color: 0x8a7c7c, delay: this.range(0.1, 0.6) }, rnd);
    }
    this.raid.effects.shockwave(_v.set(this.pos.x, this.pos.y + 0.1, this.pos.z + 2), 17);
  }

  tick(dt) {
    const { charge, rnd, pos } = this;
    if (charge) { // 裂縫從爆心往外蔓延，碎塊慢慢被撐開並抖動
      charge.t += dt;
      const k = Math.min(1, charge.t / charge.time), reach = k * 10;
      for (const s of this.stones) {
        if (s.kind !== 'piece' || s.tower) continue;
        const near = Math.min(1, Math.max(0, reach - s.home.distanceTo(this.core)) / 6);
        s.p.copy(s.home).addScaledVector(_v.subVectors(s.home, this.core), near * 0.1);
        s.p.x += (rnd() - 0.5) * near * 0.04;
        s.p.y += (rnd() - 0.5) * near * 0.04;
      }
      this.glow.material.color.set(0xff5a32).multiplyScalar(k * 1.5);
      if (rnd() < dt * 22 * k) this.smoke.add(_axis.set(pos.x + this.range(-5, 5), pos.y + this.range(2, 5.5), pos.z + 1.7), _v.set(0, -0.5, 0.6), { size: this.range(0.15, 0.4), life: 0.9, lift: -3, color: 0x8a7468 }, rnd);
    }
    const t = this.time;
    if (t < 0) return;
    this.flash(t);
    for (const s of this.stones) if (s.state === 'held' && s.at != null && t >= s.at) this.loose(s, s.push, s.at < 0.1 ? 7 : 3);
    this.topple(this.towers[0], dt, t);
    this.crumble(this.towers[1], t);
    // 廢墟持續冒煙與火
    if (t < 4 && rnd() < dt * 34) {
      this.smoke.add(_axis.set(pos.x + this.range(-6, 6), pos.y + 0.6, pos.z + this.range(-1, 3)), _v.set(this.range(-1, 1), this.range(2, 5), this.range(-0.5, 1.5)), { size: this.range(0.9, 2), life: this.range(1.6, 2.8), drag: 0.8, lift: 0.8, color: 0x94827e }, rnd);
      this.fire.add(_axis.set(pos.x + this.range(-4, 4), pos.y + 0.8, pos.z + this.range(-1, 1.5)), _v.set(0, this.range(1, 3), 0), { size: this.range(0.12, 0.42), life: this.range(0.4, 0.8), drag: 1, lift: 2 }, rnd);
    }
  }

  /** 借用槍口閃光的那盞燈照亮四周：另外加燈會讓所有著色器重編 */
  flash(t) {
    const { effects } = this.raid, { flash } = effects;
    if (t > FLASH.fade) { this.dimFlash(); return; }
    this.lamp ??= flash.distance;
    flash.distance = FLASH.range;
    flash.position.copy(this.core).add(_v.set(0, 2, 5));
    flash.intensity = FLASH.power * (1 - t / FLASH.fade) ** 2;
    effects.flashT = 0.1;
  }

  dimFlash() {
    if (this.lamp == null) return;
    const { effects } = this.raid;
    effects.flash.distance = this.lamp;
    effects.flash.intensity = effects.flashT = 0;
    this.lamp = null;
  }

  dispose() {
    this.dimFlash();
    super.dispose();
  }

  /** 整座往缺口外側傾倒，碰到地的石塊就地散開 */
  topple(tower, dt, t) {
    if (t < TOWER.topple) return;
    tower.speed += Math.sin(tower.angle) * 4.6 * dt;
    tower.angle += tower.speed * dt;
    const axis = tower.axis ??= new THREE.Vector3(1, 0, -0.42).normalize(); // 往 +z 偏缺口（+x）倒
    const hinge = tower.hinge ??= new THREE.Vector3(this.pos.x + tower.side * TOWER.x + 0.8, this.pos.y - 0.3 + TOWER.stump * ROW, this.pos.z + TOWER.half);
    _q.setFromAxisAngle(axis, tower.angle);
    const turn = _q.clone(), arm = new THREE.Vector3();
    for (const s of tower.stones) {
      if (s.state !== 'held' || s.row < TOWER.stump) continue;
      arm.subVectors(s.home, hinge).applyQuaternion(turn);
      s.p.copy(hinge).add(arm);
      s.q.copy(turn);
      s.limit ??= this.range(0.75, 1.5); // 有些石塊倒到一半就鬆脫
      if (tower.angle < s.limit && s.p.y > this.raid.world.heightAt(s.p.x, s.p.z) + 0.45) continue;
      this.loose(s, _v.crossVectors(axis, arm).multiplyScalar(tower.speed * 0.8).add(_axis.set(this.range(-1, 1), this.range(-0.5, 1.5), this.range(-0.5, 1.5))), 3);
    }
  }

  /** 從底部垮掉，整座垂直沉下去 */
  crumble(tower, t) {
    if (t < TOWER.crumble) return;
    for (const s of tower.stones) {
      if (s.state !== 'held' || s.row < TOWER.stump - 1) continue;
      s.at = TOWER.crumble + s.row * 0.035 + this.range(0, 0.12);
      s.push = new THREE.Vector3(this.range(-2.6, 0.8), 0, this.range(-0.6, 2.6));
    }
  }
}

/**
 * 燒起來的磚造工廠，正面朝 +z，原點在正中央的地面。一出現就在燒；blast：屋頂塌陷、正面往外倒、煙囪折斷。
 * 塌掉之後繼續悶燒，lit: false 收掉照亮四周的火光（和槍口閃光共用一盞燈，要開槍之前先收）。
 */
export class Factory extends BlastProp {
  constructor(raid, def, pos) {
    super(raid, def, pos, { seed: 53, smoke: 420, fire: 720 });
    const { half, depth, height, thick, roof } = PLANT, y0 = this.y0 = pos.y - 0.2;
    this.lit = true;
    this.heat = 1; // 火勢
    const slab = (part, rect, d, spacing, tint, place) => fracture({ rect, depth: d, spacing: () => spacing, place }, this.rnd).map(({ center, size, geometry }) => {
      const s = this.stone('piece', center, size, geometry);
      return Object.assign(s, { part, tint });
    });
    const onZ = (x, z, sign) => (u, v, w) => new THREE.Vector3(pos.x + x + u, y0 + v, pos.z + z - sign * w);
    const onX = (x, z, sign) => (u, v, w) => new THREE.Vector3(pos.x + x - sign * w, y0 + v, pos.z + z + u);
    // 正面：門與四扇窗之間的牆
    const front = (rect) => slab('front', rect, thick, 1.05, BRICK, onZ(0, depth, 1));
    const holes = [...WINDOWS.map((x) => [x - WINDOW.half, x + WINDOW.half, WINDOW.from, WINDOW.to]), [-DOOR.half, DOOR.half, 0, DOOR.height]].sort((a, b) => a[0] - b[0]);
    let left = -half;
    for (const [a, b, low, high] of holes) {
      front([left, 0, a, height]);
      if (low) front([a, 0, b, low]);
      front([a, high, b, height]);
      left = b;
    }
    front([left, 0, half, height]);
    slab('back', [-half, 0, half, height], thick, 1.5, SOOT, onZ(0, -depth, -1));
    // 兩側的階梯形山牆，蓋住屋頂的三角形
    for (const sign of [-1, 1]) {
      const wall = (rect) => slab('side', rect, thick, 1.15, BRICK, onX(sign * half, 0, sign));
      wall([-depth + thick, 0, depth - thick, height]);
      for (const [w, a, b] of [[3.9, 0, 1.15], [2.5, 1.15, 2.3], [1.1, 2.3, 3.4]]) wall([-w, height + a, w, height + b]);
    }
    // 兩片斜屋頂
    const run = depth + 0.35, slope = Math.hypot(run, roof), up = roof / slope, out = run / slope;
    for (const sign of [-1, 1]) slab('roof', [-half + thick, 0, half - thick, slope], 0.3, 1.25, ROOF,
      (u, v, w) => new THREE.Vector3(pos.x + u, y0 + height + v * up - w * out, pos.z + sign * (run - v * out - w * up)));
    this.stacks = STACKS.map((def) => {
      const { half: r, thick: t } = STACK, stones = [];
      for (const sign of [-1, 1]) {
        stones.push(...slab('stack', [-r, 0, r, def.height], t, 0.85, SOOT, onZ(def.x, def.z + sign * r, sign)));
        stones.push(...slab('stack', [t - r, 0, r - t, def.height], t, 0.85, SOOT, onX(def.x + sign * r, def.z, sign)));
      }
      const lip = r + 0.18;
      for (const sign of [-1, 1]) {
        stones.push(...slab('stack', [-lip, def.height - 0.9, lip, def.height - 0.3], 0.3, 0.9, BRICK, onZ(def.x, def.z + sign * lip, sign)));
        stones.push(...slab('stack', [-lip, def.height - 0.9, lip, def.height - 0.3], 0.3, 0.9, BRICK, onX(def.x + sign * lip, def.z, sign)));
      }
      return { ...def, stones, angle: 0.03, speed: 0.22, hinge: new THREE.Vector3(pos.x + def.x, y0 + def.stump, pos.z + def.z + STACK.half) };
    });
    for (let k = 0; k < 240; k++) {
      const size = this.range(0.12, 0.38);
      this.stone('chunk', new THREE.Vector3(pos.x + this.range(-half, half), y0 + this.range(1, height + 1.5), pos.z + this.range(-depth, depth)), new THREE.Vector3(size, size * this.range(0.6, 1), size)).hidden = true;
    }
    this.build();
    // 屋裡的火光，從門窗透出來
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(half * 2 - 1.4, height - 0.6), new THREE.MeshBasicMaterial({ color: 0xff8a2c, toneMapped: false, fog: false }));
    this.glow.position.set(pos.x, y0 + height / 2 - 0.1, pos.z + depth - thick - 0.7);
    // 門楣上的記號：圓環裡一道往下的箭形。劇情之後才解釋
    const iron = new THREE.MeshStandardMaterial({ color: 0x16151a, roughness: 0.7 });
    this.sign = new THREE.Group();
    const bar = (w, h, x, y, turn) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.12), iron); m.position.set(x, y, 0); m.rotation.z = turn; return m; };
    this.sign.add(new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.1, 6, 20), iron), bar(0.15, 1.5, 0, 0, 0), bar(0.15, 0.72, -0.24, -0.36, 0.72), bar(0.15, 0.72, 0.24, -0.36, -0.72));
    this.sign.position.set(pos.x, y0 + 4.45, pos.z + depth + 0.1);
    this.root.add(this.glow, this.sign);
    for (let k = 0; k < 90; k++) { this.burn(1 / 30); this.fire.update(1 / 30); this.smoke.update(1 / 30); } // 一開場就燒得很旺
  }

  act(a) {
    super.act(a);
    if (a.lit != null) this.lit = a.lit;
    if (a.hide || a.lit === false) this.dim();
  }

  explode() {
    const { rnd, pos, y0 } = this;
    this.glow.visible = false;
    for (const s of this.stones) {
      const x = s.home.x - pos.x, z = s.home.z - pos.z, y = s.home.y - y0, mid = Math.abs(x) / PLANT.half;
      if (s.kind === 'chunk') {
        s.at = this.range(0.1, 0.9);
        s.push = new THREE.Vector3(this.range(-5, 5), this.range(1, 8), this.range(-2, 9));
        if (rnd() < 0.16) s.trail = 1.2;
      } else if (s.part === 'roof') { // 屋脊中間先陷下去，往兩側蔓延
        s.at = mid * 0.55 + this.range(0, 0.15);
        s.push = new THREE.Vector3(-Math.sign(x) * this.range(0, 1), -1.5, -Math.sign(z) * this.range(0.3, 1.4));
      } else if (s.part === 'front') { // 上半往外倒，下緣留一排殘牆
        if (y < 0.9 + mid * 2.2 + this.range(-0.5, 0.5)) continue;
        s.at = 0.4 + mid * 0.5 + this.range(0, 0.12);
        s.push = new THREE.Vector3(this.range(-0.8, 0.8), this.range(-0.3, 1), 0.8 + y * this.range(0.45, 0.8));
      } else if (s.part === 'side' || s.part === 'back') {
        if (y < 2.4 + this.range(-0.8, 1.4)) continue;
        s.at = 0.75 + this.range(0, 0.4);
        s.push = new THREE.Vector3(-Math.sign(x) * this.range(0, 2) * (s.part === 'side' ? 1 : 0), 0, s.part === 'back' ? this.range(0, 2) : this.range(-0.6, 0.6));
      }
    }
    // 屋頂塌下去，把火壓出門窗、往上衝
    for (let k = 0; k < 150; k++) {
      this.fire.add(_axis.set(pos.x + this.range(-7, 7), y0 + this.range(1, 5), pos.z + this.range(-2, 4)), _v.set(this.range(-4, 4), this.range(5, 19), this.range(-1, 9)),
        { size: this.range(0.3, 1.1), life: this.range(0.6, 1.5), drag: 2.2, lift: 3, delay: this.range(0.1, 0.8) }, rnd);
    }
    for (let k = 0; k < 170; k++) {
      this.fire.add(_axis.set(pos.x + this.range(-7, 7), y0 + 4, pos.z), _v.set(this.range(-9, 9), this.range(6, 20), this.range(-3, 13)), { size: this.range(0.04, 0.12), life: this.range(1.4, 3.6), drag: 0.6, lift: -6, delay: this.range(0.1, 0.9) }, rnd);
    }
    for (let k = 0; k < 90; k++) {
      this.smoke.add(_axis.set(pos.x + this.range(-9, 9), y0 + this.range(0.3, 2), pos.z + 4 + this.range(0, 2)), _v.set(this.range(-5, 5), this.range(0.3, 4), this.range(3, 10)),
        { size: this.range(0.9, 2.2), life: this.range(1.6, 3.2), drag: 1.5, lift: 0.8, color: 0x7c6a60, delay: this.range(0.5, 1.3) }, rnd);
    }
  }

  /** 每秒往外冒的火與煙 */
  burn(dt) {
    const { rnd, pos, y0, heat } = this, { half, depth, height, roof } = PLANT, fallen = this.time > 0.9;
    const often = (rate) => { let n = Math.floor(rate * dt); if (rnd() < rate * dt - n) n++; return n; };
    for (let k = often(330 * heat); k > 0; k--) {
      const spot = rnd();
      if (fallen) _axis.set(pos.x + this.range(-half, half) * 0.9, y0 + this.range(0.2, 1.4), pos.z + this.range(-depth, depth));
      else if (spot < 0.4) _axis.set(pos.x + [...WINDOWS, 0][Math.floor(rnd() * 5)] + this.range(-0.5, 0.5), y0 + this.range(1.8, 3.2), pos.z + depth + 0.1); // 從門窗竄出來
      else { const z = this.range(-depth, depth); _axis.set(pos.x + this.range(-half, half) * 0.92, y0 + height + roof * (1 - Math.abs(z) / depth), pos.z + z); } // 屋頂
      this.fire.add(_axis, _v.set(this.range(-0.7, 0.7), this.range(1.5, 4), !fallen && spot < 0.4 ? this.range(0.5, 1.6) : this.range(-0.5, 0.5)), { size: this.range(0.14, 0.62), life: this.range(0.45, 1), drag: 0.6, lift: 5 }, rnd);
    }
    for (let k = often(34 * heat); k > 0; k--) this.fire.add(_axis.set(pos.x + this.range(-half, half), y0 + this.range(3, 7), pos.z + this.range(-depth, depth)), _v.set(this.range(-1, 3), this.range(3, 8), this.range(0, 3)), { size: this.range(0.03, 0.08), life: this.range(1.2, 3), drag: 0.3, lift: 0.5 }, rnd); // 火星
    for (let k = often(30 * Math.max(0.5, heat)); k > 0; k--) this.smoke.add(_axis.set(pos.x + this.range(-half, half) * 0.8, y0 + (fallen ? 1.5 : height + roof), pos.z + this.range(-2, 2)), _v.set(this.range(0.2, 2.2), this.range(3, 6), this.range(-0.6, 0.6)), { size: this.range(1.3, 3), life: this.range(3, 5), drag: 0.2, lift: 0.4, color: 0x3a3234 }, rnd);
  }

  tick(dt) {
    const t = this.time;
    if (t > 1.5) this.heat = Math.max(0.4, this.heat - dt * 0.12);
    this.burn(dt);
    this.glow.material.color.set(0xff8a2c).multiplyScalar(0.9 + 0.2 * this.rnd());
    this.light(t);
    if (t < 0) return;
    if (t > 0.55 && this.sign.visible) { // 記號跟著正面牆掉下來
      this.sign.position.y -= (t - 0.55) * 9 * dt;
      this.sign.position.z += 2.6 * dt;
      this.sign.rotation.x += 1.5 * dt;
      if (this.sign.position.y < this.y0 + 0.3) this.sign.visible = false;
    }
    for (const s of this.stones) if (s.state === 'held' && s.at != null && t >= s.at) this.loose(s, s.push, 3);
    this.stacks.forEach((stack, i) => { if (t >= stack.at) this.topple(stack, dt, i ? -1 : 1); });
  }

  /** 煙囪從中間折斷，往 side 那側與正面傾倒，碰到東西就散開 */
  topple(stack, dt, side) {
    stack.speed += Math.sin(stack.angle) * 2.6 * dt;
    stack.angle += stack.speed * dt;
    const axis = stack.axis ??= new THREE.Vector3(1, 0, -0.55 * side).normalize(), turn = new THREE.Quaternion().setFromAxisAngle(axis, stack.angle), arm = new THREE.Vector3();
    for (const s of stack.stones) {
      if (s.state !== 'held' || s.home.y < stack.hinge.y + ((s.home.x * 7.3) % 1) * 0.6) continue;
      arm.subVectors(s.home, stack.hinge).applyQuaternion(turn);
      s.p.copy(stack.hinge).add(arm);
      s.q.copy(turn);
      s.limit ??= this.range(0.8, 1.6);
      if (stack.angle < s.limit && s.p.y > this.raid.world.heightAt(s.p.x, s.p.z) + 0.6) continue;
      this.loose(s, _v.crossVectors(axis, arm).multiplyScalar(stack.speed * 0.8).add(_axis.set(this.range(-1, 1), this.range(-0.5, 1.5), this.range(-0.5, 1.5))), 3);
    }
  }

  /** 搖曳的火光，借用槍口閃光的燈 */
  light(t) {
    if (!this.lit) return;
    const { effects } = this.raid, { flash } = effects, burst = t > 0 ? 1.6 * Math.exp(-t * 1.2) : 0;
    this.lamp ??= flash.distance;
    flash.distance = BLAZE.range;
    flash.position.set(this.pos.x, this.y0 + 6, this.pos.z + 8);
    flash.intensity = BLAZE.power * (this.heat + burst) * (0.88 + 0.24 * this.rnd());
    effects.flashT = 0.1;
  }

  dim() {
    if (this.lamp == null) return;
    const { effects } = this.raid;
    effects.flash.distance = this.lamp;
    effects.flash.intensity = effects.flashT = 0;
    this.lamp = null;
  }

  dispose() {
    this.dim();
    super.dispose();
  }
}

/** 爆炸的塵浪與碎石從 face 的反方向掃過來。at 是被掃到的地方 */
export class Gust extends BlastProp {
  constructor(raid, def, pos) {
    super(raid, def, pos, { seed: 31, smoke: 130, fire: 60 });
    for (let k = 0; k < 46; k++) {
      const big = k < 9, size = big ? this.range(0.35, 0.6) : this.range(0.08, 0.22);
      this.stone('chunk', pos, new THREE.Vector3(size, size * this.range(0.7, 1), size)).hidden = true;
    }
    this.build();
  }

  explode() {
    const { rnd } = this, wind = new THREE.Vector3(Math.sin(this.face), 0, Math.cos(this.face)), side = new THREE.Vector3(wind.z, 0, -wind.x);
    const from = (back, wide, y) => {
      const p = this.pos.clone().addScaledVector(wind, -back).addScaledVector(side, wide);
      p.y = this.raid.world.heightAt(p.x, p.z) + y;
      return p;
    };
    const blow = (speed, up) => wind.clone().multiplyScalar(speed).addScaledVector(side, this.range(-1.5, 1.5)).setY(up);
    for (const s of this.stones) {
      s.p.copy(from(this.range(7, 17), this.range(-5, 5), this.range(0.6, 3.4)));
      this.loose(s, blow(this.range(11, 18), this.range(1, 5)), 9);
      if (s.r > 0.2) s.trail = 1.5;
    }
    for (let k = 0; k < 110; k++) {
      this.smoke.add(from(this.range(6, 17), this.range(-7, 7), this.range(0, 0.7)), blow(this.range(12, 21), this.range(0, 1.6)),
        { size: this.range(0.5, 1.5), life: this.range(0.8, 1.7), drag: 0.9, lift: 0.7, color: 0xc0a698 }, rnd);
    }
    for (let k = 0; k < 60; k++) this.fire.add(from(this.range(4, 16), this.range(-5, 5), this.range(0.4, 3)), blow(this.range(10, 20), this.range(0, 3)), { size: this.range(0.02, 0.05), life: this.range(0.8, 1.8), drag: 0.5, lift: -3 }, rnd);
  }
}
