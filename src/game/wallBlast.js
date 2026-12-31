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

// 工廠：中央大廳（階梯山牆、大圓窗、拱門）與左右兩翼（鋸齒屋頂），單位公尺，x 從正中央往右
const PLANT = { hall: 6, hallTop: 10.8, hallRoof: 3.4, wing: 14.6, wingTop: 6.2, depth: 7, thick: 0.7 };
const GABLE = [[4.4, 10.8, 12.3], [2.8, 12.3, 13.7], [1.2, 13.7, 15]];         // 山牆每一階：[半寬, 下緣, 上緣]
const DOOR = { half: 2.1, height: 4.4 }, ROSE = { y: 7.9, half: 2.35, radius: 2.1 }; // 大門；圓窗的中心高、方框半寬、窗洞半徑
const WINDOW = { half: 0.8, from: 1.5, to: 4.6 }, WINDOWS = [7.5, 10.3, 13.1];  // 兩翼的長窗，左右對稱
const TEETH = { count: 3, rise: 2.3 };                                         // 每一翼的鋸齒屋頂：幾齒、每齒多高
const STACKS = [ // 煙囪：位置、半寬、高、斷在多高、崩塌後幾秒倒、倒向哪側
  { x: -9.6, z: -2.6, half: 1.3, height: 21, stump: 8.5, at: 0.45, side: -1 }, { x: 8.4, z: -3.8, half: 1.05, height: 17, stump: 8, at: 1.3, side: 1 }, { x: 12.2, z: -1.4, half: 0.85, height: 13.5, stump: 7.4, at: 1.9, side: 1 },
];
const TANK = { x: 18.6, z: 1.5, radius: 2.1, from: 3.4, height: 5.2, at: 1.1 }; // 右側架高的鐵槽
const BRICK = 0x8a5648, SOOT = 0x54403c, ROOF = 0x34333a, IRON = 0x1c1c22;     // 乘在石牆顏色上（IRON 是鐵件本身的顏色）
const BLAZE = { power: 420, range: 62 };                                       // 火光照亮四周的亮度與距離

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
      for (const m of [o.material].flat()) if (m !== stoneMaterial()) m.dispose(); // 石材質是全部道具共用的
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
 * 燒起來的磚造鑄廠，正面朝 +z，原點在正中央的地面。一出現就在燒；blast：屋頂塌陷、正面往外倒、煙囪折斷。
 * 塌掉之後繼續悶燒，lit: false 收掉照亮四周的火光（和槍口閃光共用一盞燈，要開槍之前先收）。
 */
export class Factory extends BlastProp {
  constructor(raid, def, pos) {
    super(raid, def, pos, { seed: 53, smoke: 460, fire: 1000 });
    const { hall, hallTop, hallRoof, wing, wingTop, depth, thick } = PLANT, y0 = this.y0 = pos.y - 0.2;
    this.lit = true;
    this.heat = 1; // 火勢
    const slab = (part, rect, d, spacing, tint, place) => fracture({ rect, depth: d, spacing: () => spacing, place }, this.rnd).map(({ center, size, geometry }) => {
      const s = this.stone('piece', center, size, geometry);
      return Object.assign(s, { part, tint });
    });
    const at = (x, y, z) => new THREE.Vector3(pos.x + x, y0 + y, pos.z + z);
    const onZ = (x, z, sign) => (u, v, w) => at(x + u, v, z - sign * w);
    const onX = (x, z, sign) => (u, v, w) => at(x - sign * w, v, z + u);
    // 正面有洞的牆：holes 是 [左, 右, 下, 上]，由左到右
    const facade = (part, x0, x1, top, z, holes) => {
      const wall = (rect) => slab(part, rect, thick, 1.3, BRICK, onZ(0, z, 1));
      let left = x0;
      for (const [a, b, low, high] of holes) {
        wall([left, 0, a, top]);
        if (low) wall([a, 0, b, low]);
        wall([a, high, b, top]);
        left = b;
      }
      wall([left, 0, x1, top]);
    };
    const front = depth + 0.8; // 大廳比兩翼突出
    const jamb = (x0, x1, y1, y2) => slab('front', [x0, y1, x1, y2], thick, 1.3, BRICK, onZ(0, front, 1));
    for (const sign of [-1, 1]) jamb(...(sign < 0 ? [-hall, -ROSE.half] : [ROSE.half, hall]), 0, hallTop);
    for (const [a, b] of [[-ROSE.half, -DOOR.half], [DOOR.half, ROSE.half]]) jamb(a, b, 0, DOOR.height);
    jamb(-ROSE.half, ROSE.half, DOOR.height, ROSE.y - ROSE.half);
    jamb(-ROSE.half, ROSE.half, ROSE.y + ROSE.half, hallTop);
    for (const z of [front, -depth]) for (const [w, a, b] of GABLE) slab(z > 0 ? 'front' : 'back', [-w, a, w, b], thick, 1.1, BRICK, onZ(0, z, Math.sign(z)));
    for (const x of [-hall + 0.35, -3.1, 3.1, hall - 0.35]) slab('front', [x - 0.35, 0, x + 0.35, hallTop + 0.5], 0.4, 1.2, SOOT, onZ(0, front + 0.3, 1)); // 扶壁
    slab('back', [-wing, 0, wing, wingTop], thick, 1.9, SOOT, onZ(0, -depth, -1));
    slab('back', [-hall, wingTop, hall, hallTop], thick, 1.8, SOOT, onZ(0, -depth, -1));
    // 大廳的側牆與兩片斜屋頂，屋脊從前到後
    const slope = Math.hypot(hall + 0.3, hallRoof), up = hallRoof / slope, out = (hall + 0.3) / slope;
    for (const sign of [-1, 1]) {
      slab('side', [-depth + thick, wingTop, front - thick, hallTop], thick, 1.6, BRICK, onX(sign * hall, 0, sign));
      slab('roof', [-depth + thick, 0, front - thick, slope], 0.35, 1.6, ROOF, (u, v, w) => at(sign * (hall + 0.3 - v * out - w * up), hallTop + v * up - w * out, u));
    }
    // 兩翼：長窗、外側牆與鋸齒屋頂。鋸齒的直立面是玻璃，透出火光
    const span = (wing - hall) / TEETH.count;
    this.panes = [];
    for (const sign of [-1, 1]) {
      const spots = WINDOWS.map((x) => sign * x).sort((a, b) => a - b);
      facade('front', ...(sign < 0 ? [-wing, -hall] : [hall, wing]), wingTop, depth, spots.map((x) => [x - WINDOW.half, x + WINDOW.half, WINDOW.from, WINDOW.to]));
      slab('side', [-depth + thick, 0, depth - thick, wingTop], thick, 1.5, BRICK, onX(sign * wing, 0, sign));
      const long = Math.hypot(span, TEETH.rise);
      for (let k = 0; k < TEETH.count; k++) {
        const a = sign * (hall + span * k), b = a + sign * span; // 直立面在外側 b，往內側 a 斜下去
        slab('roof', [-depth + thick, 0, depth - thick, long], 0.28, 1.6, ROOF, (u, v, w) => at(a + (b - a) * v / long, wingTop + TEETH.rise * v / long - w, u));
        for (const z of [depth, -depth + thick]) slab(z > 0 ? 'front' : 'back', [0, 0, span, TEETH.rise], thick, 1.2, BRICK, (u, v, w) => at(a + sign * u, wingTop + v * Math.max(0.03, u / span), z - w));
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(depth * 2 - thick * 2 - 0.4, TEETH.rise - 0.5).rotateY(sign * Math.PI / 2));
        pane.position.copy(at(b - sign * 0.02, wingTop + TEETH.rise / 2, 0));
        this.panes.push(pane);
      }
    }
    this.stacks = STACKS.map((def) => {
      const { half: r } = def, t = 0.4, stones = [];
      const ring = (reach, y1, y2, d, size, tint) => {
        for (const sign of [-1, 1]) {
          stones.push(...slab('stack', [-reach, y1, reach, y2], d, size, tint, onZ(def.x, def.z + sign * reach, sign)));
          stones.push(...slab('stack', [d - reach, y1, reach - d, y2], d, size, tint, onX(def.x + sign * reach, def.z, sign)));
        }
      };
      ring(r, 0, def.height, t, 1.15, SOOT);
      ring(r + 0.22, def.height - 1.2, def.height - 0.3, 0.35, 1.1, BRICK);
      ring(r + 0.1, def.height * 0.72, def.height * 0.72 + 0.35, 0.2, 1.2, ROOF); // 鐵箍
      return { ...def, stones, angle: 0.03, speed: 0.2, hinge: at(def.x, def.stump, def.z + r) };
    });
    for (let k = 0; k < 320; k++) {
      const size = this.range(0.14, 0.45);
      this.stone('chunk', at(this.range(-wing, wing), this.range(1, 9), this.range(-depth, depth)), new THREE.Vector3(size, size * this.range(0.6, 1), size)).hidden = true;
    }
    this.build();
    // 屋裡的火光，從門窗與玻璃透出來
    this.glow = new THREE.MeshBasicMaterial({ color: 0xff8a2c, toneMapped: false, fog: false, side: THREE.DoubleSide });
    const back = (w, h, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h)); m.position.copy(at(0, y, z)); this.panes.push(m); };
    back(wing * 2 - 1.6, wingTop - 0.5, wingTop / 2, depth - thick - 0.5);
    back(hall * 2 - 1.6, hallTop - 0.6, hallTop / 2, front - thick - 0.5);
    for (const m of this.panes) m.material = this.glow;
    this.addIronwork(at, front);
    this.root.add(...this.panes, this.sign, this.tank);
    for (let k = 0; k < 90; k++) { this.burn(1 / 30); this.fire.update(1 / 30); this.smoke.update(1 / 30); } // 一開場就燒得很旺
  }

  /** 圓窗與窗格，還有右側架高的鐵槽與接到屋裡的粗管 */
  addIronwork(at, front) {
    const iron = new THREE.MeshStandardMaterial({ color: IRON, roughness: 0.65, metalness: 0.2, flatShading: true });
    const stone = new THREE.MeshStandardMaterial({ color: 0x4a3530, roughness: 0.95, flatShading: true });
    const add = (group, geometry, material, x, y, z, turn = 0) => {
      const m = new THREE.Mesh(geometry, material);
      m.position.set(x, y, z);
      m.rotation.z = turn;
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    };
    // 方形石框挖出圓窗，窗格就是工廠的記號：圓環裡一道往下的箭形。劇情之後才解釋
    this.sign = new THREE.Group();
    // 石框正面和牆面齊平、邊緣又重疊，用深度偏移固定蓋在牆前面，邊緣才不會閃爍。側面不能偏移，不然會透出牆外變成黑色虛線
    const trim = stone.clone();
    Object.assign(trim, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
    const h = ROSE.half + 0.05, frame = new THREE.Shape([[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => new THREE.Vector2(x, y)));
    frame.holes.push(new THREE.Path().absarc(0, 0, ROSE.radius, 0, Math.PI * 2, true));
    add(this.sign, new THREE.ExtrudeGeometry(frame, { depth: 0.55, bevelEnabled: false, curveSegments: 14 }), [trim, stone], 0, 0, -0.55);
    add(this.sign, new THREE.TorusGeometry(ROSE.radius, 0.2, 6, 28), iron, 0, 0, 0.05);
    add(this.sign, new THREE.TorusGeometry(1.35, 0.1, 5, 24), iron, 0, 0, -0.1);
    add(this.sign, new THREE.BoxGeometry(0.3, ROSE.radius * 2, 0.2), iron, 0, 0, 0);
    for (const side of [-1, 1]) add(this.sign, new THREE.BoxGeometry(0.28, 1.75, 0.2), iron, side * 0.6, -1.05, 0, side * -0.76);
    this.sign.position.copy(at(0, ROSE.y, front));
    const { radius, from, height } = TANK, tank = this.tank = new THREE.Group(), top = from + height;
    add(tank, new THREE.CylinderGeometry(radius, radius, height, 14), iron, 0, from + height / 2, 0);
    add(tank, new THREE.ConeGeometry(radius + 0.25, 1.2, 14), iron, 0, top + 0.6, 0);
    add(tank, new THREE.ConeGeometry(radius, 1.1, 14), iron, 0, from - 0.55, 0, Math.PI);
    for (const y of [from + 0.5, from + height / 2, top - 0.5]) add(tank, new THREE.TorusGeometry(radius + 0.04, 0.12, 5, 18).rotateX(Math.PI / 2), stone, 0, y, 0);
    for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) add(tank, new THREE.BoxGeometry(0.28, from + 0.6, 0.28), iron, x, (from + 0.6) / 2, z);
    const reach = TANK.x - PLANT.wing + 1;
    add(tank, new THREE.CylinderGeometry(0.5, 0.5, reach, 10), iron, -reach / 2, from + 1.4, 0.6, Math.PI / 2);
    tank.position.copy(at(TANK.x, 0, TANK.z));
  }

  act(a) {
    super.act(a);
    if (a.lit != null) this.lit = a.lit;
    if (a.hide || a.lit === false) this.dim();
  }

  explode() {
    const { rnd, pos, y0 } = this, { hall, wing, depth } = PLANT;
    for (const m of this.panes) m.visible = false;
    for (const s of this.stones) {
      const x = s.home.x - pos.x, z = s.home.z - pos.z, y = s.home.y - y0, mid = Math.abs(x) / wing;
      if (s.kind === 'chunk') {
        s.at = this.range(0.1, 1.2);
        s.push = new THREE.Vector3(this.range(-6, 6), this.range(1, 9), this.range(-2, 10));
        if (rnd() < 0.16) s.trail = 1.2;
      } else if (s.part === 'roof') { // 大廳的屋脊先陷下去，往兩翼蔓延
        s.at = mid * 1.1 + this.range(0, 0.18);
        s.push = new THREE.Vector3(-Math.sign(x) * this.range(0, 1.2), -1.5, this.range(-1, 1));
      } else if (s.part === 'front') { // 上半往外倒，下緣留一排殘牆
        if (y < 1 + mid * 2.6 + this.range(-0.6, 0.6)) continue;
        s.at = 0.45 + mid * 1.1 + this.range(0, 0.14);
        s.push = new THREE.Vector3(this.range(-0.9, 0.9), this.range(-0.3, 1), 0.5 + y * this.range(0.14, 0.26));
      } else if (s.part === 'side' || s.part === 'back') {
        if (y < 2.8 + this.range(-0.8, 1.6)) continue;
        s.at = 0.8 + mid * 0.7 + this.range(0, 0.4);
        s.push = new THREE.Vector3(-Math.sign(x) * this.range(0, 2) * (s.part === 'side' ? 1 : 0), 0, s.part === 'back' ? this.range(0, 2) : this.range(-0.6, 0.6));
      }
    }
    // 屋頂塌下去，把火壓出門窗、往上衝
    for (let k = 0; k < 210; k++) {
      const x = this.range(-wing, wing) * 0.85;
      this.fire.add(_axis.set(pos.x + x, y0 + this.range(1, Math.abs(x) < hall ? 9 : 5), pos.z + this.range(-3, depth)), _v.set(this.range(-4, 4), this.range(5, 21), this.range(-1, 9)),
        { size: this.range(0.35, 1.3), life: this.range(0.6, 1.6), drag: 2.2, lift: 3, delay: this.range(0.1, 1.2) }, rnd);
    }
    for (let k = 0; k < 230; k++) {
      this.fire.add(_axis.set(pos.x + this.range(-wing, wing) * 0.8, y0 + 5, pos.z), _v.set(this.range(-10, 10), this.range(7, 23), this.range(-3, 14)), { size: this.range(0.05, 0.14), life: this.range(1.4, 3.6), drag: 0.6, lift: -6, delay: this.range(0.1, 1.2) }, rnd);
    }
    for (let k = 0; k < 130; k++) {
      this.smoke.add(_axis.set(pos.x + this.range(-wing, wing), y0 + this.range(0.3, 2), pos.z + depth + this.range(0, 2)), _v.set(this.range(-5, 5), this.range(0.3, 4), this.range(3, 9)),
        { size: this.range(1, 2.5), life: this.range(1.6, 3.2), drag: 1.5, lift: 0.8, color: 0x7c6a60, delay: this.range(0.6, 1.8) }, rnd);
    }
  }

  /** 屋頂上某一點離地多高 */
  roofAt(x) {
    const { hall, hallTop, hallRoof, wing, wingTop } = PLANT, d = Math.abs(x);
    if (d < hall) return hallTop + hallRoof * (1 - d / hall);
    const span = (wing - hall) / TEETH.count;
    return wingTop + TEETH.rise * (((d - hall) % span) / span);
  }

  /** 每秒往外冒的火與煙 */
  burn(dt) {
    const { rnd, pos, y0, heat } = this, { hall, wing, depth } = PLANT, fallen = this.time > 1.4;
    const often = (rate) => { let n = Math.floor(rate * dt); if (rnd() < rate * dt - n) n++; return n; };
    for (let k = often(520 * heat); k > 0; k--) {
      const spot = fallen ? 1 : rnd(), x = this.range(-wing, wing) * 0.95;
      let size = this.range(0.18, 0.72);
      if (fallen) _axis.set(pos.x + x, y0 + this.range(0.2, 1.8), pos.z + this.range(-depth, depth));
      else if (spot < 0.4) { // 從長窗竄出來
        const w = WINDOWS[Math.floor(rnd() * 3)] * (rnd() < 0.5 ? -1 : 1);
        _axis.set(pos.x + w + this.range(-0.6, 0.6), y0 + this.range(3, 4.4), pos.z + depth + 0.15);
        size *= 0.8;
      } else if (spot < 0.5) _axis.set(pos.x + this.range(-1.8, 1.8), y0 + this.range(3, 4.2), pos.z + depth + 1); // 大門上緣
      else _axis.set(pos.x + x, y0 + this.roofAt(x), pos.z + this.range(-depth, depth + (Math.abs(x) < hall ? 0.5 : 0)));
      this.fire.add(_axis, _v.set(this.range(-0.7, 0.7), this.range(1.5, 4.5), spot < 0.5 ? this.range(0.5, 1.6) : this.range(-0.5, 0.5)), { size, life: this.range(0.5, 1.1), drag: 0.6, lift: 5 }, rnd);
    }
    for (let k = often(50 * heat); k > 0; k--) this.fire.add(_axis.set(pos.x + this.range(-wing, wing), y0 + this.range(3, 10), pos.z + this.range(-depth, depth)), _v.set(this.range(-1, 3), this.range(3, 9), this.range(0, 3)), { size: this.range(0.03, 0.09), life: this.range(1.2, 3), drag: 0.3, lift: 0.5 }, rnd); // 火星
    for (let k = often(36 * Math.max(0.5, heat)); k > 0; k--) {
      const x = this.range(-wing, wing) * 0.85;
      this.smoke.add(_axis.set(pos.x + x, y0 + (fallen ? 1.5 : this.roofAt(x) + 0.5), pos.z + this.range(-4, 2)), _v.set(this.range(0.2, 2.2), this.range(4, 7), this.range(-0.6, 0.6)), { size: this.range(1.5, 3.4), life: this.range(3, 5), drag: 0.2, lift: 0.4, color: 0x2e282a }, rnd);
    }
  }

  tick(dt) {
    const t = this.time;
    if (t > 1.5) this.heat = Math.max(0.4, this.heat - dt * 0.12);
    this.burn(dt);
    this.glow.color.set(0xff8a2c).multiplyScalar(0.9 + 0.2 * this.rnd());
    this.light(t);
    if (t < 0) return;
    if (t > 0.6 && this.sign.visible) { // 記號跟著正面牆掉下來
      this.sign.position.y -= (t - 0.6) * 11 * dt;
      this.sign.position.z += 2.6 * dt;
      this.sign.rotation.x += 1.5 * dt;
      if (this.sign.position.y < this.y0 + 0.3) this.sign.visible = false;
    }
    for (const s of this.stones) if (s.state === 'held' && s.at != null && t >= s.at) this.loose(s, s.push, 3);
    for (const stack of this.stacks) if (t >= stack.at) this.topple(stack, dt, stack.side);
    if (t > TANK.at) { // 鐵槽往屋子那側歪倒
      const k = Math.min(1, (t - TANK.at) / 1.3) ** 2;
      this.tank.rotation.z = 0.5 * k;
      this.tank.position.y = this.y0 - 1.6 * k;
    }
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
    flash.position.set(this.pos.x, this.y0 + 8, this.pos.z + 13);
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
