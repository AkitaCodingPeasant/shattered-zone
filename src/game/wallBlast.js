// 演出專用的爆破場面：炸開的城牆（citywall）與掃過馬車隊的塵浪（gust）。用法見 data/cutscenes.js 的 props 與 act。
// 石塊逐塊模擬：受重力、落地彈跳、停下後墊高那一格，後來的石塊就會堆上去。石塊之間不互撞，數量才能多。
// 亂數固定，每次播放都一樣，鏡頭才對得準。火是不透明的低面數圓球、煙是半透明的圓球，靠縮放出現與消失，全部用 InstancedMesh。
import * as THREE from 'three';
import { stoneBlock, stoneChunk, stoneMaterial } from './propArt.js';

const GRAVITY = 12;
const FLASH = { power: 1500, range: 50, fade: 0.95 }; // 爆炸的火光：亮度、照多遠（公尺）、幾秒退掉
const WALL = { half: 6.9, rows: 9, row: 0.62, depth: 1.45 };              // 城牆本體：半寬、層數、層高、內外兩層石塊各多厚
const TOWER = { x: 8.6, half: 1.95, rows: 14, stump: 3, topple: 0.55, crumble: 1.25 }; // 兩座城樓：離中心多遠、半寬、層數、留下幾層殘基、左樓幾秒後傾倒、右樓幾秒後垮下
const CORE = new THREE.Vector3(0, 1.7, -2.2);                             // 爆心，在牆內側，石塊才會往外（+z）噴
const CORE_R = 4.4;                                                       // 離爆心多近的石塊直接炸飛
const FIRE = [[0, 0xfff6d8], [0.18, 0xffc04a], [0.45, 0xf0601e], [0.75, 0x8e2418], [1, 0x2c1a1c]].map(([k, c]) => [k, new THREE.Color(c)]);

const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _axis = new THREE.Vector3(), _c = new THREE.Color();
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

  /** 一塊石頭。mesh：'block' 方石、'chunk' 碎石 */
  stone(kind, p, size) {
    const s = { kind, home: p.clone(), p: p.clone(), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), size, r: (size.x + size.y + size.z) / 6.6, state: 'held' };
    this.stones.push(s);
    return s;
  }

  /** 石頭都排好之後建立網格 */
  build() {
    this.meshes = {};
    for (const [kind, geometry] of [['block', stoneBlock()], ['chunk', stoneChunk()]]) {
      const list = this.stones.filter((s) => s.kind === kind);
      const mesh = this.meshes[kind] = instanced(geometry, stoneMaterial(), Math.max(1, list.length), true);
      list.forEach((s, i) => { s.i = i; mesh.setColorAt(i, _c.setScalar(this.range(0.78, 1.16))); this.place(s); });
      this.root.add(mesh);
    }
  }

  place(s) { this.meshes[s.kind].setMatrixAt(s.i, s.hidden ? ZERO : _m.compose(s.p, s.q, s.size)); }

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
    if (hit > 5 && s.kind === 'block' && this.rnd() < 0.5) {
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
    for (const mesh of Object.values(this.meshes)) mesh.instanceMatrix.needsUpdate = true;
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
    const add = (x, y, z, w, h, d) => this.stone('block', new THREE.Vector3(pos.x + x, y0 + y, pos.z + z), new THREE.Vector3(w - 0.035, h - 0.035, d));
    // 本體：每層石塊寬窄不一，接縫自然錯開
    for (let r = 0; r < WALL.rows; r++) for (const side of [-1, 1]) {
      for (let x = -WALL.half; x < WALL.half - 0.01;) {
        let w = Math.min(this.range(0.75, 1.35), WALL.half - x);
        if (WALL.half - x - w < 0.45) w = WALL.half - x;
        const s = add(x + w / 2, (r + 0.5) * WALL.row, side * WALL.depth / 2, w, WALL.row, WALL.depth + this.range(-0.06, 0.1));
        s.row = r;
        x += w;
      }
    }
    const top = WALL.rows * WALL.row;
    for (let x = -WALL.half + 0.6; x < WALL.half; x += 1.4) add(x, top + 0.38, WALL.depth - 0.25, 0.8, 0.76, 0.5).row = WALL.rows;
    // 城樓：四面石塊圍起來，頂上一圈城垛
    this.towers = [-1, 1].map((side) => {
      const tower = { side, stones: [], angle: 0.05, speed: 0.3 };
      const n = 4, w = (TOWER.half * 2) / n;
      const ring = (y, h, pick, out = 0) => {
        for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
          if ((a % (n - 1) && b % (n - 1)) || !pick(a, b)) continue;
          const u = (a - (n - 1) / 2) * (w + out), v = (b - (n - 1) / 2) * (w + out);
          const s = add(side * TOWER.x + u, y, v, w + out, h, w + out - 0.03);
          s.tower = tower;
          tower.stones.push(s);
          s.row = Math.floor(y / WALL.row);
        }
      };
      for (let r = 0; r < TOWER.rows; r++) ring((r + 0.5) * WALL.row, WALL.row, () => true, r === TOWER.rows - 1 ? 0.14 : (r % 2) * 0.03);
      ring(TOWER.rows * WALL.row + 0.35, 0.7, (a, b) => (a + b) % 2 === 0, 0.1);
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
    this.glow = new THREE.Mesh(new THREE.BoxGeometry(WALL.half * 1.7, top - 0.5, 0.9), new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false, fog: false }));
    this.glow.position.set(pos.x, y0 + top / 2 - 0.2, pos.z);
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
    if (charge) { // 石塊從爆心往外撐開並抖動，縫越來越大
      charge.t += dt;
      const k = Math.min(1, charge.t / charge.time) ** 2;
      for (const s of this.stones) {
        if (s.kind !== 'block' || s.tower) continue;
        const near = Math.max(0, 1 - s.home.distanceTo(this.core) / 7.5) * k;
        s.p.copy(s.home).addScaledVector(_v.subVectors(s.home, this.core), near * 0.16);
        s.p.x += (rnd() - 0.5) * near * 0.06;
        s.p.y += (rnd() - 0.5) * near * 0.06;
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
    const hinge = tower.hinge ??= new THREE.Vector3(this.pos.x + tower.side * TOWER.x + 0.8, this.pos.y - 0.3 + TOWER.stump * WALL.row, this.pos.z + TOWER.half);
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

/** 爆炸的塵浪與碎石從 face 的反方向掃過來。at 是被掃到的地方 */
export class Gust extends BlastProp {
  constructor(raid, def, pos) {
    super(raid, def, pos, { seed: 31, smoke: 130, fire: 60 });
    for (let k = 0; k < 46; k++) {
      const big = k < 9, size = big ? this.range(0.35, 0.6) : this.range(0.08, 0.22);
      this.stone(big ? 'block' : 'chunk', pos, new THREE.Vector3(size, size * this.range(0.7, 1), size)).hidden = true;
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
      if (s.kind === 'block') s.trail = 1.5;
    }
    for (let k = 0; k < 110; k++) {
      this.smoke.add(from(this.range(6, 17), this.range(-7, 7), this.range(0, 0.7)), blow(this.range(12, 21), this.range(0, 1.6)),
        { size: this.range(0.5, 1.5), life: this.range(0.8, 1.7), drag: 0.9, lift: 0.7, color: 0xc0a698 }, rnd);
    }
    for (let k = 0; k < 60; k++) this.fire.add(from(this.range(4, 16), this.range(-5, 5), this.range(0.4, 3)), blow(this.range(10, 20), this.range(0, 3)), { size: this.range(0.02, 0.05), life: this.range(0.8, 1.8), drag: 0.5, lift: -3 }, rnd);
  }
}
