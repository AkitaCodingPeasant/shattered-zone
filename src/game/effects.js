import * as THREE from 'three';
import { groundWaveEcho } from './groundWave.js';
import { fistBlast, prewarmQuake } from './quakeArt.js';
import { waveEcho } from './swordWave.js';
import { makeTrail, spreadOf, startTrail, trailLife, trailStyle, TRAILS, updateTrail } from './meleeTrails.js';

const impactGeo = new THREE.SphereGeometry(0.12, 6, 4);
const smokeGeo = new THREE.SphereGeometry(0.35, 8, 6);
const ringGeo = new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2); // 半徑 1，縮放成實際半徑
impactGeo.userData.shared = smokeGeo.userData.shared = ringGeo.userData.shared = true;

const BLADE_COLOR = 0xa9cdf2; // 沒有指定顏色的刀光：刀身淡藍，刃口偏白

// 子彈路徑：先一道閃光，接著留下淡煙。width 是全寬（公尺），煙從 from 散開到 to，rise 每秒上飄多少公尺，霰彈的每顆彈丸乘上 pellet
const FLASH = { life: 0.1, width: 0.16, opacity: 1 };
const TRAIL = { life: 1.1, delay: 0.05, from: 0.1, to: 0.34, opacity: 0.3, rise: 0.14, pellet: 0.45, color: 0xe8e8e2, tile: 5 };
const TINTED = { life: 1.7, opacity: 0.75, wide: 2, gap: 0.9, puffs: 70 }; // 有顏色的煙塵：wide 寬度倍率，每 gap 公尺一團，最多 puffs 團

// 每幀更新函式寫在模組層級，避免每個特效都建立閉包
const growImpact = (e, k) => e.obj.scale.setScalar(1 + (1 - k) * 1.5);
const growDust = (e, k) => e.obj.scale.setScalar(0.4 + (1 - k) * 1.2);
// 震波：從 30% 半徑快速擴張到滿半徑（先快後慢）
const growRing = (e, k) => { const f = 1 - k * k; e.obj.scale.setScalar(e.radius * (0.3 + 0.7 * (1 - (1 - f) ** 3))); };
const driftSmoke = (e, k, dt) => {
  e.obj.position.addScaledVector(e.vel, dt);
  e.vel.multiplyScalar(1 - dt * 2.2);
  e.obj.scale.setScalar(0.5 + (1 - k) * 2.4);
};
const _dir = new THREE.Vector3(), _side = new THREE.Vector3(), _face = new THREE.Vector3(), _basis = new THREE.Matrix4();
/** 沿 from→to 的長條，繞著長軸轉到正對鏡頭 */
const faceStreak = (e, width) => {
  _dir.subVectors(e.to, e.from);
  const length = Math.max(_dir.length(), 1e-3);
  _dir.divideScalar(length);
  e.obj.position.addVectors(e.from, e.to).multiplyScalar(0.5);
  _side.crossVectors(_dir, _face.subVectors(e.camera.position, e.obj.position));
  if (_side.lengthSq() < 1e-8) _side.set(1, 0, 0);
  _side.normalize();
  e.obj.quaternion.setFromRotationMatrix(_basis.makeBasis(_dir, _side, _face.crossVectors(_dir, _side)));
  e.obj.scale.set(length, width, 1);
};
const fadeFlash = (e, k) => faceStreak(e, FLASH.width * (0.35 + 0.65 * k));
const fadeTrail = (e, k, dt) => {
  const t = (1 - k) * e.max;
  e.mat.opacity = e.baseOpacity * Math.min(1, t / TRAIL.delay) * k ** 1.4;
  e.from.y += TRAIL.rise * dt;
  e.to.y += TRAIL.rise * dt;
  faceStreak(e, (TRAIL.from + (TRAIL.to - TRAIL.from) * (1 - k * k)) * (e.wide ?? 1));
};
/** 飛散的火星與血滴：沿速度方向拉長，受重力落下 */
const flySpark = (e, k, dt) => {
  e.vel.y -= 9.8 * dt;
  e.vel.multiplyScalar(1 - Math.min(0.5, dt * 1.5));
  e.to.addScaledVector(e.vel, dt);
  e.from.copy(e.to).addScaledVector(e.vel, -e.stretch);
  faceStreak(e, e.width * (0.4 + 0.6 * k));
};
/** 長條的貼圖：兩側柔和淡出。wisps 是煙的濃淡不均，左右接得起來 */
function streakTexture(wisps) {
  const w = wisps ? 128 : 4, h = 32, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = x / w * Math.PI * 2, wave = wisps ? 0.16 * Math.sin(a * 2 + 1) + 0.1 * Math.sin(a * 5) : 0;
      const v = Math.min(1, Math.abs((y + 0.5) / h * 2 - 1 - wave) / (wisps ? 0.74 : 1));
      const dense = wisps ? 0.72 + 0.18 * Math.sin(a * 3 + 2) + 0.1 * Math.sin(a * 7) : 1;
      data.set([255, 255, 255, 255 * dense * (1 - v * v) ** 2], (y * w + x) * 4);
    }
  }
  const map = new THREE.DataTexture(data, w, h);
  map.wrapS = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
let streakMaps;
/** 魔法軌跡的貼圖：尾端淡到透明，頭端最濃，中間一條亮芯，兩側微微起伏 */
function magicTexture() {
  const w = 128, h = 32, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w, v = (y + 0.5) / h * 2 - 1;
      const wide = (0.35 + 0.6 * u) * (1 + 0.12 * Math.sin(u * 34)), edge = Math.min(1, Math.abs(v) / wide), core = Math.max(0, 1 - Math.abs(v) / 0.22);
      data.set([150 + 105 * core, 225 + 30 * core, 185 + 70 * core, 255 * u ** 1.3 * Math.min(1, 0.6 * (1 - edge * edge) + 0.4 * core)], (y * w + x) * 4);
    }
  }
  const map = new THREE.DataTexture(data, w, h);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
let magicMap;

// 聖陽閃焰的火柱：height 是柱高，burn 落地後燒幾秒，spin 火焰紋路往下捲的速度
const PILLAR = { height: 22, burn: 0.55, spin: 3.2, layers: [[1.05, 0.55, [1, 0.3, 0.04]], [0.62, 0.8, [1, 0.62, 0.14]], [0.26, 1, [1, 0.96, 0.75]]] };
let fireMap, pillarGeo; // 所有火柱共用
/** 火焰紋路：直向拉長的亮暗條紋，上下左右都接得起來 */
function fireTexture() {
  const w = 64, h = 64, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w * Math.PI * 2, v = y / h * Math.PI * 2;
      const n = 0.5 + 0.22 * Math.sin(u * 3 + 1.4 * Math.sin(v)) + 0.18 * Math.sin(u * 7 - v * 2 + 1) + 0.1 * Math.sin(u * 5 + v * 3);
      data.set([255, 255, 255, 255 * Math.min(1, 0.25 + n * 0.85)], (y * w + x) * 4);
    }
  }
  const map = new THREE.DataTexture(data, w, h);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
/** 三層同心圓柱（外焰、內焰、白芯）合成一個網格，底部在 y = 0，越往天上越淡 */
function pillarGeometry() {
  const position = [], uv = [], color = [], index = [], SEGS = 14, ROWS = [[0, 1.25, 1], [0.06, 1, 1], [0.55, 0.9, 0.8], [1, 0.8, 0]];
  for (const [radius, alpha, tint] of PILLAR.layers) {
    const base = position.length / 3;
    for (const [t, wide, fade] of ROWS) {
      for (let i = 0; i <= SEGS; i++) {
        const a = i / SEGS * Math.PI * 2;
        position.push(Math.sin(a) * radius * wide, t * PILLAR.height, Math.cos(a) * radius * wide);
        uv.push(i / SEGS * 2, t * 2.5);
        color.push(...tint, alpha * fade);
      }
    }
    for (let r = 0; r < ROWS.length - 1; r++) {
      for (let i = 0; i < SEGS; i++) {
        const a = base + r * (SEGS + 1) + i, b = a + SEGS + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  return geo.setIndex(index);
}
/** 從天空往下伸到地面，落地後變粗再收細熄滅 */
const burnPillar = (e, k, dt) => {
  e.t += dt;
  e.mat.map.offset.y = (performance.now() / 1000 * PILLAR.spin) % 1;
  const down = Math.min(1, e.t / e.fall), left = Math.min(1, Math.max(0, e.life) / PILLAR.burn);
  const wide = down < 1 ? 0.45 : 1.25 * Math.sqrt(left);
  e.obj.position.set(e.at.x, e.at.y + PILLAR.height * (1 - down * down), e.at.z);
  e.obj.scale.set(wide, 1, wide);
  e.mat.opacity = down < 1 ? 1 : Math.min(1, left * 1.6);
};
/** 跟著飛行物走：飛行中一直接在後面，停下或消失後原地散掉；被彈開改變方向時從新位置重新拉長 */
const followArrow = (e, k, dt) => {
  const { arrow } = e;
  if (arrow) {
    const { x, y, z } = arrow;
    if (arrow.dx !== e.dx || arrow.dz !== e.dz) { Object.assign(e, { dx: arrow.dx, dz: arrow.dz }); e.from.set(x, y, z); }
    if (dt > 0 && e.to.x === x && e.to.z === z) e.arrow = null;
    else {
      e.life = e.max;
      e.to.set(x, y, z);
      const long = e.from.distanceTo(e.to);
      if (long > e.length) e.from.lerp(e.to, 1 - e.length / long);
    }
  }
  faceStreak(e, e.width * (0.5 + 0.5 * k));
};

// 魔法光點：一道軌跡的光點共用一個 Points，只畫一次。滿了就從最舊的開始重用
const MOTES = 104;
let moteMap;
/** 圓形光點的貼圖：中間亮、往外淡出 */
export function moteTexture() {
  if (moteMap) return moteMap;
  const n = 32, data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const r = Math.hypot((i % n + 0.5) / n * 2 - 1, (Math.floor(i / n) + 0.5) / n * 2 - 1);
    data.set([255, 255, 255, 255 * Math.max(0, 1 - r) ** 1.5], i * 4);
  }
  const map = new THREE.DataTexture(data, n, n);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return moteMap = map;
}
/** 沿著飛行物經過的路徑撒光點，各自飄散、變淡 */
const driftMotes = (e, k, dt) => {
  const { arrow, motes, last } = e, { position, color } = e.obj.geometry.attributes, spread = () => (Math.random() - 0.5) * 2;
  if (arrow) {
    const dx = arrow.x - last.x, dy = arrow.y - last.y, dz = arrow.z - last.z, d = Math.hypot(dx, dy, dz);
    if (dt > 0 && d < 1e-6) e.arrow = null;
    else e.life = e.max;
    for (e.left += d; e.left >= motes.gap; e.left -= motes.gap) {
      const i = e.next++ % MOTES, f = d ? 1 - (e.left - motes.gap) / d : 1, r = 0.06;
      position.setXYZ(i, last.x + dx * f + spread() * r, last.y + dy * f + spread() * r, last.z + dz * f + spread() * r);
      e.vel.set([spread() * motes.drift, motes.rise * (0.3 + Math.random()), spread() * motes.drift], i * 3);
      e.ages[i] = e.lives[i] = motes.life[0] + Math.random() * (motes.life[1] - motes.life[0]);
    }
    last.set(arrow.x, arrow.y, arrow.z);
  }
  e.mat.opacity = e.baseOpacity;
  const slow = 1 - Math.min(0.5, dt * 1.2);
  for (let i = 0; i < MOTES; i++) {
    if (e.ages[i] <= 0) continue;
    e.ages[i] -= dt;
    position.setXYZ(i, position.getX(i) + e.vel[i * 3] * dt, position.getY(i) + e.vel[i * 3 + 1] * dt, position.getZ(i) + e.vel[i * 3 + 2] * dt);
    e.vel[i * 3] *= slow; e.vel[i * 3 + 2] *= slow;
    color.setW(i, Math.max(0, e.ages[i] / e.lives[i]));
  }
  position.needsUpdate = color.needsUpdate = true;
};

/** 命中的斬痕：正對鏡頭的細長亮線，快速拉長再收細 */
const fadeCut = (e, k) => {
  const half = e.length * (0.25 + 0.25 * (1 - k ** 3));
  e.from.copy(e.at).addScaledVector(e.along, -half);
  e.to.copy(e.at).addScaledVector(e.along, half);
  faceStreak(e, e.width * k);
};
const _spray = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

/**
 * 子彈路徑的閃光與煙痕、命中、槍口閃光、火藥白煙、近戰刀光與斬痕。
 * 特效用物件池管理：結束的特效不釋放，下次同類特效直接重用它的網格與材質，
 * 戰鬥中不會一直建立、釋放 GPU 資源。每個進行中的特效仍有自己的材質，才能各自淡出。
 */
export class Effects {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.list = [];
    this.pools = new Map(); // 種類 → 閒置的特效
    this.flash = new THREE.PointLight(0xffc070, 0, 9, 1.5);
    scene.add(this.flash);
    this.flashT = 0;
    this.playerFlash = false;
  }

  /** 從物件池取出一個特效（池裡沒有就用 create 建立）並加進場景 */
  spawn(key, create, life, baseOpacity, tick = null) {
    let pool = this.pools.get(key);
    if (!pool) this.pools.set(key, (pool = []));
    const e = pool.pop() || { ...create(), pool };
    e.life = e.max = life;
    e.baseOpacity = baseOpacity;
    e.tick = tick;
    e.mat.opacity = baseOpacity;
    this.scene.add(e.obj);
    this.list.push(e);
    return e;
  }

  tracer(from, to, color) {
    const e = this.spawn('tracer', () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const mat = new THREE.LineBasicMaterial({ transparent: true });
      const obj = new THREE.Line(geo, mat);
      obj.frustumCulled = false; // 端點每次都不同，不重算包圍球
      return { obj, mat };
    }, 0.07, 0.9);
    const pos = e.obj.geometry.attributes.position;
    pos.setXYZ(0, from.x, from.y, from.z);
    pos.setXYZ(1, to.x, to.y, to.z);
    pos.needsUpdate = true;
    e.mat.color.setHex(color);
  }

  /** 子彈路徑上的一層長條，kind 是 'flash' 或 'smoke' */
  streak(kind, from, to, life, opacity, tick) {
    const e = this.spawn(`streak-${kind}`, () => {
      streakMaps ??= { flash: streakTexture(false), smoke: streakTexture(true) };
      const mat = new THREE.MeshBasicMaterial({ map: streakMaps[kind], transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: kind === 'flash' ? THREE.AdditiveBlending : THREE.NormalBlending });
      const obj = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      return { obj, mat, from: new THREE.Vector3(), to: new THREE.Vector3(), camera: this.camera };
    }, life, opacity, tick);
    e.from.copy(from);
    e.to.copy(to);
    // 煙的紋路依長度重複，每發從不同的地方開始
    const uv = e.obj.geometry.attributes.uv, u = Math.random(), v = u + from.distanceTo(to) / TRAIL.tile;
    for (const [i, value] of [u, v, u, v].entries()) uv.setX(i, value);
    uv.needsUpdate = true;
    tick(e, 1, 0);
    return e;
  }

  /** 飛行物 arrow（raid.projectiles 的一筆）後面拖一道半透明的魔法軌跡，沿路飄散光點 */
  arrowTrail(arrow, { color, length, width, opacity, fade, motes }) {
    const e = this.spawn('magicTrail', () => {
      const mat = new THREE.MeshBasicMaterial({ map: magicMap ??= magicTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide });
      return { obj: new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat), mat, from: new THREE.Vector3(), to: new THREE.Vector3(), camera: this.camera };
    }, fade, opacity, followArrow);
    Object.assign(e, { arrow, length, width, dx: arrow.dx, dz: arrow.dz });
    e.mat.color.setHex(color);
    e.from.set(arrow.x, arrow.y, arrow.z);
    e.to.copy(e.from);
    followArrow(e, 1, 0);
    const m = this.spawn('magicMotes', () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MOTES * 4).fill(1), 4));
      const mat = new THREE.PointsMaterial({ map: moteTexture(), transparent: true, depthWrite: false, vertexColors: true, blending: THREE.AdditiveBlending });
      const obj = new THREE.Points(geo, mat);
      obj.frustumCulled = false; // 光點一直在動，不重算包圍球
      return { obj, mat, vel: new Float32Array(MOTES * 3), ages: new Float32Array(MOTES), lives: new Float32Array(MOTES), last: new THREE.Vector3() };
    }, motes.life[1], 1, driftMotes);
    Object.assign(m, { arrow, motes, next: 0, left: 0 });
    m.ages.fill(0);
    const { color: tint } = m.obj.geometry.attributes;
    for (let i = 0; i < MOTES; i++) tint.setW(i, 0);
    tint.needsUpdate = true;
    m.mat.size = motes.size;
    m.mat.color.setHex(color);
    m.last.copy(e.from);
  }

  /**
   * 子彈飛過的路徑：一道閃光，隨後留下淡淡的煙痕再消失。scatter：霰彈的其中一顆，煙淡一點。
   * smoke：有顏色的煙塵（聖劍．豔陽），比一般煙痕濃、寬，沿路再揚起一團團的塵
   */
  shotTrail(from, to, color, scatter = false, smoke = null) {
    this.streak('flash', from, to, FLASH.life, FLASH.opacity, fadeFlash).mat.color.setHex(color);
    const e = this.streak('smoke', from, to, TRAIL.life * (smoke ? TINTED.life : 0.85 + Math.random() * 0.3), smoke ? TINTED.opacity : TRAIL.opacity * (scatter ? TRAIL.pellet : 1), fadeTrail);
    e.mat.color.setHex(smoke ?? TRAIL.color);
    e.wide = smoke ? TINTED.wide : 1;
    if (!smoke) return;
    const n = Math.min(TINTED.puffs, Math.floor(from.distanceTo(to) / TINTED.gap));
    for (let i = 1; i <= n; i++) {
      const p = this.puff(smoke, 0.2, 0.5 + Math.random() * 1.2, driftSmoke);
      p.obj.position.lerpVectors(from, to, (i - Math.random() * 0.8) / n);
      p.obj.scale.setScalar(0.5);
      p.vel.set((Math.random() - 0.5) * 0.7, 0.2 + Math.random() * 0.4, (Math.random() - 0.5) * 0.7);
    }
  }

  impact(pos, color) {
    const e = this.spawn('impact', () => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true });
      return { obj: new THREE.Mesh(impactGeo, mat), mat };
    }, 0.18, 1, growImpact);
    e.obj.position.copy(pos);
    e.obj.scale.setScalar(1);
    e.mat.color.setHex(color);
  }

  /** size 放大火花範圍與數量。 */
  parrySparks(pos, size = 1) {
    const end = new THREE.Vector3();
    for (let i = 0; i < 5 * size; i++) {
      const yaw = Math.random() * Math.PI * 2;
      const reach = (0.14 + Math.random() * 0.24) * size;
      end.set(pos.x + Math.sin(yaw) * reach, pos.y + (0.06 + Math.random() * 0.22) * size, pos.z + Math.cos(yaw) * reach);
      this.tracer(pos, end, i % 2 ? 0xffbe62 : 0xffefc4);
    }
  }

  /**
   * 近鏡頭看得清楚的火星或血滴（演出用）。dir 不填 = 往四面八方，spread 偏離 dir 的程度；
   * glow false = 不發光，畫血滴用。
   */
  spray(pos, { count = 12, dir = null, spread = 1, speed = 6, color, width = 0.04, glow = true, life = 0.32 }) {
    for (let i = 0; i < count; i++) {
      const e = this.streak(glow ? 'flash' : 'smoke', pos, pos, life * (0.6 + Math.random() * 0.6), 1, fadeFlash);
      const a = Math.random() * Math.PI * 2, up = Math.random() * 1.6 - 0.5;
      e.vel = new THREE.Vector3(Math.sin(a), up, Math.cos(a)).multiplyScalar(dir ? spread : 1);
      if (dir) e.vel.add(dir);
      e.vel.multiplyScalar(speed * (0.4 + Math.random() * 0.8));
      e.stretch = glow ? 0.045 : 0.03;
      e.width = width;
      e.tick = flySpark;
      e.mat.color.setHex(color);
      flySpark(e, 1, 0);
    }
  }

  /** 地上的一點污漬，慢慢淡掉 */
  stain(pos, radius, color) {
    const e = this.spawn('stain', () => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
      return { obj: new THREE.Mesh(new THREE.CircleGeometry(1, 10).rotateX(-Math.PI / 2), mat), mat };
    }, 12, 0.9);
    e.obj.position.copy(pos);
    e.obj.scale.set(radius, 1, radius * 1.5);
    e.mat.color.setHex(color);
  }

  /** 浪人彈反：正對鏡頭、快速擴開的白圈。 */
  parryRing(pos, view, radius = 0.95) {
    const e = this.spawn('parryRing', () => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xf2f8ff, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      return { obj: new THREE.Mesh(ringGeo, mat), mat };
    }, 0.18, 0.9, growRing);
    e.radius = radius;
    e.obj.position.copy(pos);
    view.face(e.obj);
    e.obj.rotateX(Math.PI / 2); // 圓圈的幾何是平放的，立起來正對鏡頭
    growRing(e, 1);
  }

  muzzle(pos, player) {
    if (!player && this.playerFlash && this.flashT > 0) return;
    this.playerFlash = player;
    this.flash.position.copy(pos);
    this.flash.intensity = player ? 65 : 25;
    this.flashT = player ? 0.08 : 0.05;
  }

  /** 煙、塵共用的半透明圓球 */
  puff(color, opacity, life, tick) {
    const e = this.spawn('puff', () => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
      return { obj: new THREE.Mesh(smokeGeo, mat), mat, vel: new THREE.Vector3() };
    }, life, opacity, tick);
    e.mat.color.setHex(color);
    return e;
  }

  /** 黑火藥白煙：純視覺，不影響視野判定 */
  smoke(pos, yaw, color = 0xe8e8e2) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let i = 0; i < 7; i++) {
      const e = this.puff(color, 0.42, 1.1 + Math.random() * 0.7, driftSmoke);
      e.obj.position.copy(pos);
      e.obj.scale.setScalar(0.5);
      const sp = 0.6 + Math.random() * 2.2;
      e.vel.set(fx * sp + (Math.random() - 0.5) * 0.8, 0.25 + Math.random() * 0.4, fz * sp + (Math.random() - 0.5) * 0.8);
    }
  }

  /** 啞火：火藥池噴出一小陣灰煙和幾點火星，沒有槍口的火光 */
  fizzle(pos, yaw) {
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    for (let i = 0; i < 6; i++) {
      const e = this.puff(i % 2 ? 0x8d8a84 : 0xc9c6bd, 0.5, 0.8 + Math.random() * 0.6, driftSmoke);
      e.obj.position.copy(pos);
      e.obj.scale.setScalar(0.5);
      e.vel.set(fx * 0.3 + (Math.random() - 0.5) * 0.9, 0.9 + Math.random() * 0.9, fz * 0.3 + (Math.random() - 0.5) * 0.9);
    }
    this.parrySparks(pos);
  }

  /**
   * 近戰出手：地上鋪出攻擊範圍，橫斬與突刺加上刀光（見 meleeTrails.js）。
   * side 與 poseWeapon 一致（1 = 從 +x 掃向 -x）。下劈沒有刀光，落地推出一道地面波並揚起塵土。
   * step.fist（鐵拳的拳頭）改成往前衝的拳風。
   * ink：黑色刀光，只剩刃口是白的（浪人強化後）。沒有指定 color 時範圍也是黑的。
   */
  slash(pos, yaw, step, tint = null, side = 1, ink = false) {
    const color = tint ?? (ink ? 0xffffff : BLADE_COLOR);
    const chop = trailStyle(step) === 'chop', style = chop ? 'ground' : trailStyle(step);
    this.trail('zone', pos, yaw, step, color, side, ink && tint === null);
    if (step.fist) { fistBlast(this, pos, yaw, step); return; }
    if (ink) this.trail(style, pos, yaw, step, color, side, true);
    this.trail(style, pos, yaw, step, color, side, false, ink);
    if (!chop) return;
    const reach = step.range * 0.85, spread = Math.min(0.7, spreadOf(step));
    for (let i = 0; i < 4; i++) {
      const p = this.puff(0x9a8f78, 0.4, 0.4 + Math.random() * 0.2, growDust), a = yaw + (Math.random() - 0.5) * spread;
      p.obj.position.set(pos.x + Math.sin(a) * reach, (pos.y || 0) + 0.15, pos.z + Math.cos(a) * reach);
      p.obj.scale.setScalar(0.4);
    }
  }

  /** 一層刀光或範圍。ink 畫成黑色，rim 只留刃口 */
  trail(style, pos, yaw, step, color, side, ink = false, rim = false) {
    const e = this.spawn('trail', makeTrail, trailLife(style, step.heavy, ink), TRAILS[style].opacity, updateTrail);
    startTrail(e, style, step, color, side, ink, rim);
    e.obj.position.set(pos.x, pos.y || 0, pos.z);
    e.obj.rotation.y = yaw;
    updateTrail(e, 1);
  }

  /** 一道斬痕：中心在 at、沿 along（單位向量）拉長到 length。dark 畫成不發光的深色 */
  gash(at, along, length, { width, life, color = 0xffffff, dark = false }) {
    const e = this.streak(dark ? 'smoke' : 'flash', at, at, life, 1, fadeFlash);
    Object.assign(e, { at: at.clone(), along, length, width, tick: fadeCut });
    e.mat.color.setHex(color);
    fadeCut(e, 1);
  }

  /** 從 pos 緩緩升起、散開的一團煙 */
  wisp(pos, color, opacity, life) {
    const e = this.puff(color, opacity, life, driftSmoke);
    e.obj.position.copy(pos);
    e.obj.scale.setScalar(0.5);
    e.vel.set((Math.random() - 0.5) * 0.8, 0.9 + Math.random() * 0.9, (Math.random() - 0.5) * 0.8);
  }

  /** 立起來的氣環，中心在 at、面向 normal（單位向量），擴開的方式由 tick 決定 */
  airRing(at, normal, radius, color, tick) {
    const e = this.spawn('airRing', () => {
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
      return { obj: new THREE.Mesh(ringGeo, mat), mat, vel: new THREE.Vector3() };
    }, 0.24, 0.55, tick);
    e.radius = radius;
    e.mat.color.setHex(color);
    e.obj.position.copy(at);
    e.obj.quaternion.setFromUnitVectors(UP, normal);
    e.obj.scale.setScalar(radius * 0.35);
    return e;
  }

  /**
   * 近戰命中：利器在目標身上留一道斬痕（突刺順著刺的方向），鈍器與盾擊、拳頭（bash）是一圈震波，橘色與 color 兩色的火花往攻擊方向噴。
   * yaw 是攻擊方向，side 是揮刀方向。沒打穿盔甲（blocked）時火花是淡黃與淡藍，而且往回彈。
   * tint 把斬痕和火花都換成這個顏色。
   */
  meleeHit(pos, yaw, step, color, { side = 1, blocked = false, tint = null } = {}) {
    const heavy = !!step.heavy, dx = Math.sin(yaw), dz = Math.cos(yaw);
    if (step.blunt || step.bash) {
      const e = this.spawn('hitRing', () => {
        const mat = new THREE.MeshBasicMaterial({ color: 0xffe9c4, transparent: true, depthWrite: false, side: THREE.DoubleSide });
        return { obj: new THREE.Mesh(ringGeo, mat), mat };
      }, 0.2, 0.8, growRing);
      e.radius = heavy ? 1.15 : 0.8;
      e.obj.position.copy(pos);
      growRing(e, 1);
    } else {
      const along = step.width ? new THREE.Vector3(dx, 0, dz) : new THREE.Vector3(-dz * side, heavy ? -1.2 : -0.35, dx * side).normalize();
      this.gash(pos, along, heavy ? 2.8 : 2, { width: heavy ? 0.18 : 0.12, life: heavy ? 0.2 : 0.15, color: tint ?? 0xffffff });
    }
    _spray.set(dx, 0.25, dz).multiplyScalar(blocked ? -0.5 : 0.9);
    const spray = { dir: _spray, spread: blocked ? 0.9 : 0.55, speed: heavy ? 8 : 6, width: 0.13, life: 0.28 }, count = heavy ? 8 : 5;
    this.spray(pos, { ...spray, count, color: tint ?? (blocked ? 0xffe9a8 : 0xff8a1e) });
    this.spray(pos, { ...spray, count, color: tint ?? color });
  }

  /** 翻滾／衝刺揚起的塵土 */
  dust(pos) {
    const e = this.puff(0x9a8f78, 0.35, 0.4, growDust);
    e.obj.position.set(pos.x, (pos.y || 0) + 0.2, pos.z);
    e.obj.scale.setScalar(0.4);
  }

  /** 擴張的震波圈＋一圈塵土（震地擊與鐵拳砸地另用 quakeArt.js） */
  shockwave(pos, radius) {
    const e = this.spawn('ring', () => {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffe2a8, transparent: true, depthWrite: false, side: THREE.DoubleSide });
      return { obj: new THREE.Mesh(ringGeo, mat), mat };
    }, 0.4, 0.85, growRing);
    e.radius = radius;
    e.obj.position.set(pos.x, (pos.y || 0) + 0.08, pos.z);
    growRing(e, 1);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const d = radius * (0.55 + Math.random() * 0.4);
      const p = this.puff(0x9a8f78, 0.45, 0.55 + Math.random() * 0.25, growDust);
      p.obj.position.set(pos.x + Math.sin(a) * d, (pos.y || 0) + 0.25, pos.z + Math.cos(a) * d);
      p.obj.scale.setScalar(0.5);
    }
  }

  /** 聖陽閃焰：火柱花 fall 秒從天空落到 at（落地前可以繼續改 at 跟著目標），落地後燒一下就熄滅 */
  firePillar(at, fall) {
    const e = this.spawn('pillar', () => {
      pillarGeo ??= pillarGeometry();
      pillarGeo.userData.shared = true;
      const mat = new THREE.MeshBasicMaterial({ map: fireMap ??= fireTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
      return { obj: new THREE.Mesh(pillarGeo, mat), mat, at: new THREE.Vector3() };
    }, fall + PILLAR.burn, 1, burnPillar);
    e.at.copy(at);
    Object.assign(e, { t: 0, fall });
    burnPillar(e, 1, 0);
    return e;
  }

  /** 每種特效各產生一個留在場景裡，讓戰局開始前的著色器預先編譯涵蓋到；編譯完呼叫 releaseAll() */
  prewarm(step) {
    const p = new THREE.Vector3(0, -50, 0);
    this.tracer(p, p, 0xffffff);
    this.shotTrail(p, p, 0xffffff);
    this.arrowTrail({ x: p.x, y: p.y, z: p.z, dx: 0, dz: 1 }, { color: 0xffffff, length: 1, width: 0.1, opacity: 1, fade: 1, motes: { gap: 1, size: 0.1, life: [1, 1], drift: 0, rise: 0 } });
    this.impact(p, 0xffffff);
    this.dust(p);
    this.shockwave(p, 1);
    this.firePillar(p, 0.1);
    this.slash(p, 0, step);
    waveEcho(this, 1, p, 0);
    groundWaveEcho(this, 1, p, 0);
    prewarmQuake(this, p);
    this.meleeHit(p, 0, { blunt: true }, 0xffffff);
    // 沒有法線的幾何要另一組著色器：浪人的星芒與地面裂痕等
    this.spawn('bare', () => {
      const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 0, 1], 3));
      const mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
      return { obj: new THREE.Mesh(geo, mat), mat };
    }, 1, 1).obj.position.copy(p);
  }

  /** 把所有進行中的特效收回物件池 */
  releaseAll() {
    for (const e of this.list) { this.scene.remove(e.obj); e.pool.push(e); }
    this.list.length = 0;
  }

  update(dt) {
    this.flashT -= dt;
    if (this.flashT <= 0) this.flash.intensity = 0;
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      e.life -= dt;
      const k = Math.max(0, e.life / e.max);
      e.mat.opacity = e.baseOpacity * k;
      if (e.tick) e.tick(e, k, dt);
      if (e.life <= 0) {
        this.scene.remove(e.obj);
        e.pool.push(e);
        // 從尾端補位移除（尾端的已經在這一幀更新過了）
        list[i] = list[list.length - 1];
        list.pop();
      }
    }
  }

  /** 釋放所有特效（含物件池裡閒置的） */
  dispose() {
    this.releaseAll();
    for (const pool of this.pools.values()) {
      for (const e of pool) {
        e.obj.traverse((o) => {
          if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
        });
        e.mat.dispose();
      }
    }
    this.pools.clear();
  }
}
