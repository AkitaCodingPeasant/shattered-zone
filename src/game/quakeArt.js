import * as THREE from 'three';
import { moteTexture } from './effects.js';
import { NOISE } from './groundWave.js';

/**
 * 砸地與重拳的特效：震地擊、鐵拳的拳風與衝撞。只影響畫面，判定看 raid.groundImpact() 與 raid.meleeStrike()。
 *  quake       砸地：發光的裂痕從落點岔開、震波推到傷害半徑、揚起一圈塵土、碎石彈起落下；裂痕冷卻後留一下才消失
 *  fistBlast   出拳：往前衝出的拳風，重拳多一圈氣環
 *  chargeWave  衝撞：罩在身前的氣浪，跟著角色跑，沿路揚塵
 *  wallCrash   衝撞撞上牆
 */
const GOLD = { hot: [1, 0.88, 0.55], glow: [1, 0.45, 0.07], spark: 0xffc25a }; // 玩家
const RED = { hot: [1, 0.72, 0.5], glow: [1, 0.13, 0.05], spark: 0xff6a3a };   // 敵人
const QUAKE_LIFE = 1.5;
const EDGE = 1.2;             // 地面網格比傷害半徑大多少，留給裂痕的光暈
const SKIRT = { segs: 48, rows: 4, height: 0.85 };
const ROCK = { count: 20, life: 1.25, gravity: 15, color: 0x8a7f70 };
const DUST = 0x9a8f78;
const FIST_HEIGHT = 0.95;
const BLAST = { out: 0.07, life: 0.26, heavyLife: 0.34 };
const _at = new THREE.Vector3(), _dir = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
const CHARGE = { width: 1.7, length: 2.3, nose: 1.0, fade: 0.2, step: 0.8 };

// 輸出預乘透明度：rgb 是疊加的光，a 是蓋掉背景的量
function shaderMaterial(vertexShader, fragmentShader, uniforms) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}
const OUTPUT = `
  gl_FragColor = vec4(light, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb, clamp(cover, 0.0, 1.0));`;

// ---------- 砸地 ----------
// 地面：position.xz 以傷害半徑為 1。塵土：uv.x 繞一圈、uv.y 由下到上，位置在頂點著色器跟著震波往外推
const quakeVertex = `
attribute float skirt;
uniform float age, radius;
varying vec2 vUv, vPos;
varying float vSkirt;
void main() {
  vUv = uv;
  vSkirt = skirt;
  vec3 p = position;
  if (skirt > 0.5) {
    float grow = 1.0 - pow(1.0 - min(age / 0.5, 1.0), 3.0);
    p.xz *= radius * (0.3 + 0.68 * grow) + uv.y * 0.35;
    p.y *= ${SKIRT.height} * (0.3 + 0.7 * grow);
  } else p.xz *= radius;
  vPos = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const quakeFragment = `
uniform float age, radius, seed;
uniform vec3 hot, glow;
varying vec2 vUv, vPos;
varying float vSkirt;
${NOISE}
// 一圈岔開的裂痕。回傳到最近一道的距離（公尺）與那一道在這裡的半寬
vec2 cracks(float a, float r, float n, float from, float wide) {
  float s = a / 6.2831853 * n, cell = floor(s), k = cell * 7.3 + n + seed;
  float q = r * 7.0, i = floor(q);
  float zig = mix(hash(vec2(i, k)), hash(vec2(i + 1.0, k)), fract(q)); // 直線相連的折線
  float mid = 0.5 + (hash(vec2(k, 3.0)) - 0.5) * 0.4 + (zig - 0.5) * 0.5;
  float len = mix(0.6, 1.02, hash(vec2(k, 9.0)));
  float on = step(from, r) * (1.0 - smoothstep(len - 0.03, len, r));
  return vec2(abs(fract(s) - mid) * 6.2831853 * r / n * radius, wide * (1.0 - r / len) * on);
}
void main() {
  vec3 light;
  float cover;
  if (vSkirt > 0.5) {
    vec2 dir = vec2(cos(vUv.x * 6.2831853), sin(vUv.x * 6.2831853));
    float n = noise(dir * 5.0 + seed + vec2(0.0, vUv.y * 2.0 - age * 3.0)) * 0.6 + noise(dir * 12.0 - seed - vec2(vUv.y * 3.0, age * 4.0)) * 0.4;
    float gone = smoothstep(0.1, 0.6, age);
    float dust = smoothstep(0.2, 0.55, n - vUv.y * 0.5 - gone * 0.5 + 0.2) * (1.0 - vUv.y) * (1.0 - gone);
    cover = dust * 0.42;
    light = vec3(0.34, 0.29, 0.22) * cover + glow * dust * pow(1.0 - vUv.y, 3.0) * 0.5 * exp(-age * 7.0);
  } else {
    float r = length(vPos), a = atan(vPos.y, vPos.x) + 3.14159265;
    vec2 dir = vPos / max(r, 1e-3);
    float front = 0.12 + 0.88 * (1.0 - pow(1.0 - min(age / 0.24, 1.0), 3.0));
    float inside = 1.0 - smoothstep(front - 0.02, front, r);
    float heat = exp(-age * 3.2), linger = 1.0 - smoothstep(0.75, ${QUAKE_LIFE.toFixed(2)}, age);
    vec2 big = cracks(a, r, 9.0, 0.0, 0.085), thin = cracks(a, r, 19.0, 0.28, 0.045);
    float crack = 0.0, halo = 0.0;
    if (big.y > 0.001) { crack = 1.0 - smoothstep(big.y * 0.6, big.y, big.x); halo = exp(-big.x * 9.0) * min(1.0, big.y * 30.0); }
    if (thin.y > 0.001) { crack = max(crack, 1.0 - smoothstep(thin.y * 0.6, thin.y, thin.x)); halo = max(halo, exp(-thin.x * 14.0) * min(1.0, thin.y * 30.0) * 0.6); }
    crack *= inside; halo *= inside;
    // 震波：前緣細亮，後面拖著被紋路咬碎的光
    float ragged = noise(dir * 5.0 + seed) * 0.6 + noise(dir * 14.0 - seed) * 0.4;
    float back = front * (0.86 + 0.16 * ragged) - r, blow = 1.0 - smoothstep(0.16, 0.44, age);
    float flow = noise(dir * 7.0 + seed + r * 2.0) * 0.6 + noise(dir * 17.0 - seed + r * 5.0) * 0.4;
    float rim = smoothstep(0.0, 0.015, back) * (1.0 - smoothstep(0.02, 0.09, back)) * blow * smoothstep(0.3, 0.62, flow);
    float wake = smoothstep(0.0, 0.02, back) * (1.0 - smoothstep(0.0, 0.34, back + (0.5 - flow) * 0.5)) * blow;
    float core = exp(-r * r * 14.0) * exp(-age * 9.0);
    light = mix(glow, hot, heat * heat) * crack * heat * 1.5 + glow * halo * heat * 0.75
      + glow * wake * (0.1 + 0.55 * flow * flow) + hot * rim * 0.75 + hot * core * 1.4
      + glow * inside * 0.04 * exp(-age * 4.0);
    cover = max(crack * linger * 0.9, max(rim * 0.5, wake * 0.18));
    cover = max(cover, (1.0 - smoothstep(0.1, 0.75, r)) * 0.22 * linger * inside); // 落點壓暗一點
  }
  ${OUTPUT}
}`;

let quakeGeo, rockGeo, blastGeo; // 跨戰局共用
function quakeGeometry() {
  const position = [], uv = [], skirt = [], index = [], { segs, rows } = SKIRT;
  for (const [x, z] of [[-EDGE, -EDGE], [EDGE, -EDGE], [EDGE, EDGE], [-EDGE, EDGE]]) { position.push(x, 0, z); uv.push(0, 0); skirt.push(0); }
  index.push(0, 2, 1, 0, 3, 2);
  for (let i = 0; i <= segs; i++) {
    const a = i / segs * Math.PI * 2;
    for (let r = 0; r <= rows; r++) {
      position.push(Math.sin(a), r / rows, Math.cos(a));
      uv.push(i / segs, r / rows);
      skirt.push(1);
      if (i === segs || r === rows) continue;
      const n = 4 + i * (rows + 1) + r, m = n + rows + 1;
      index.push(n, n + 1, m, m, n + 1, m + 1);
    }
  }
  return geometryOf({ position: [position, 3], uv: [uv, 2], skirt: [skirt, 1] }, index);
}
function geometryOf(attributes, index) {
  const geo = new THREE.BufferGeometry();
  for (const [name, [data, size]] of Object.entries(attributes)) geo.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  if (index) geo.setIndex(index);
  geo.userData.shared = true;
  return geo;
}

/** 碎石合成一個網格，每塊的隨機數存在 chunk，飛行軌跡由頂點著色器算 */
function rockGeometry() {
  const position = [], normal = [], chunk = [];
  for (let i = 0; i < ROCK.count; i++) {
    const size = 0.06 + 0.12 * Math.random() ** 2;
    const stone = new THREE.DodecahedronGeometry(size, 0);
    stone.scale(1, 0.55 + Math.random() * 0.4, 0.7 + Math.random() * 0.6);
    stone.computeVertexNormals();
    position.push(...stone.attributes.position.array);
    normal.push(...stone.attributes.normal.array);
    const seed = [(i + Math.random() * 0.8) / ROCK.count * Math.PI * 2, Math.random(), Math.random(), Math.random()];
    for (let n = stone.attributes.position.count; n > 0; n--) chunk.push(...seed);
    stone.dispose();
  }
  return geometryOf({ position: [position, 3], normal: [normal, 3], chunk: [chunk, 4] });
}
const ROCK_VERTEX = `
attribute vec4 chunk;
uniform float age, radius;
vec3 tumble(vec3 v) {
  float up = 2.6 + 3.6 * chunk.z, t = min(age, up * ${(2 / ROCK.gravity).toFixed(4)});
  float a = t * (5.0 + 9.0 * chunk.w), b = chunk.x * 5.0, c = cos(a), s = sin(a);
  v.yz = mat2(c, s, -s, c) * v.yz;
  c = cos(b); s = sin(b);
  v.xz = mat2(c, s, -s, c) * v.xz;
  return v;
}`;
// 用受光的材質，夜裡和室內才會跟著變暗
function rockMaterial() {
  const mat = new THREE.MeshLambertMaterial({ color: ROCK.color }), uniforms = { age: { value: 0 }, radius: { value: 1 } };
  mat.userData.uniforms = uniforms;
  mat.customProgramCacheKey = () => 'quakeRock';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${ROCK_VERTEX}`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = tumble(normal);')
      .replace('#include <begin_vertex>', `
        float up = 2.6 + 3.6 * chunk.z, t = min(age, up * ${(2 / ROCK.gravity).toFixed(4)});
        float away = radius * (0.12 + 0.45 * chunk.y) + t * (0.8 + 2.2 * chunk.w);
        vec3 transformed = tumble(position) * (1.0 - smoothstep(0.85, ${ROCK.life.toFixed(2)}, age));
        transformed += vec3(sin(chunk.x) * away, up * t - ${(ROCK.gravity / 2).toFixed(2)} * t * t, cos(chunk.x) * away);`);
  };
  return mat;
}

const ageQuake = (e, k) => {
  e.mat.uniforms.age.value = (1 - k) * e.max;
  e.mat.uniformsNeedUpdate = true;
};
const ageRocks = (e, k) => { e.mat.userData.uniforms.age.value = (1 - k) * e.max; };

const driftDust = (e, k, dt) => {
  e.obj.position.addScaledVector(e.vel, dt);
  e.vel.multiplyScalar(1 - Math.min(0.5, dt * 3));
  e.obj.scale.setScalar(e.size * (0.5 + 1.1 * (1 - k * k)));
};
/** 一團柔邊的塵土，以 (vx, vz) 散開 */
function dust(effects, x, y, z, vx, vz, size = 1.1) {
  const e = effects.spawn('softDust', () => {
    const mat = new THREE.SpriteMaterial({ map: moteTexture(), color: DUST, transparent: true, depthWrite: false });
    const obj = new THREE.Sprite(mat);
    obj.geometry.userData.shared = true; // 所有 Sprite 共用同一個網格
    return { obj, mat, vel: new THREE.Vector3() };
  }, 0.5 + Math.random() * 0.4, 0.55, driftDust);
  e.size = size * (0.75 + Math.random() * 0.5);
  e.vel.set(vx, 0.3 + Math.random() * 0.5, vz);
  e.obj.position.set(x, y + 0.2, z);
  driftDust(e, 1, 0);
}
/** 往外散開的一圈塵土 */
function ringDust(effects, pos, radius, count, speed) {
  for (let i = 0; i < count; i++) {
    const a = (i + Math.random() * 0.7) / count * Math.PI * 2, v = speed * (0.6 + Math.random() * 0.6);
    dust(effects, pos.x + Math.sin(a) * radius, pos.y || 0, pos.z + Math.cos(a) * radius, Math.sin(a) * v, Math.cos(a) * v);
  }
}

function rocks(effects, pos, radius) {
  const e = effects.spawn('quakeRocks', () => {
    const mat = rockMaterial(), obj = new THREE.Mesh(rockGeo ??= rockGeometry(), mat);
    obj.frustumCulled = false; // 位置由著色器算，網格的外框不準
    return { obj, mat };
  }, ROCK.life, 1, ageRocks);
  e.obj.position.set(pos.x, (pos.y || 0) + 0.05, pos.z);
  e.obj.rotation.y = Math.random() * Math.PI * 2;
  e.mat.userData.uniforms.radius.value = radius;
  ageRocks(e, 1);
}

/** 砸地，radius 是傷害半徑。foe：敵人的紅色，玩家是金色 */
export function quake(effects, pos, radius, foe = false) {
  const tone = foe ? RED : GOLD;
  const e = effects.spawn('quake', () => {
    const mat = shaderMaterial(quakeVertex, quakeFragment, {
      age: { value: 0 }, radius: { value: 1 }, seed: { value: 0 }, hot: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
    });
    const obj = new THREE.Mesh(quakeGeo ??= quakeGeometry(), mat);
    obj.frustumCulled = false;
    obj.renderOrder = 4;
    return { obj, mat };
  }, QUAKE_LIFE, 1, ageQuake);
  const u = e.mat.uniforms;
  u.radius.value = radius;
  u.seed.value = Math.random() * 50;
  u.hot.value.setRGB(...tone.hot);
  u.glow.value.setRGB(...tone.glow);
  e.obj.position.set(pos.x, (pos.y || 0) + 0.07, pos.z);
  ageQuake(e, 1);
  rocks(effects, pos, radius);
  ringDust(effects, pos, radius * 0.6, 12, 2.8);
  effects.spray(_at.set(pos.x, (pos.y || 0) + 0.2, pos.z), { count: 12, dir: _up, spread: 0.9, speed: 5.5, color: tone.spark, width: 0.09, life: 0.4 });
}

/** 起跳時蹬起的塵土 */
export const takeoffDust = (effects, pos) => ringDust(effects, pos, 0.3, 6, 2.2);

// ---------- 拳風與衝撞 ----------
// 朝 +z 的子彈形氣浪，鼻尖在 z = 0，往後張開。uv.x 繞一圈，uv.y 從鼻尖 0 到尾端 1
const blastVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const blastFragment = `
uniform float time, fade, seed;
uniform vec3 hot, glow;
varying vec2 vUv;
${NOISE}
void main() {
  float v = vUv.y;
  vec2 dir = vec2(cos(vUv.x * 6.2831853), sin(vUv.x * 6.2831853));
  float flow = noise(dir * 4.0 + seed + vec2(0.0, v * 1.2 - time * 7.0)) * 0.55 + noise(dir * 10.0 - seed + vec2(v * 1.5 - time * 11.0, 0.0)) * 0.45;
  float silk = smoothstep(0.42, 0.7, flow);
  float torn = 1.0 - smoothstep(0.2, 0.6, v - flow * 0.6 + (1.0 - fade) * 0.45);
  float body = torn * pow(1.0 - v, 1.2), nose = exp(-v * 9.0);
  vec3 light = (glow * body * (0.12 + 0.75 * silk) + mix(glow, hot, 0.7) * nose * (0.3 + 0.5 * flow)) * fade;
  float cover = (body * silk * 0.3 + nose * 0.25) * fade;
  ${OUTPUT}
}`;
function blastGeometry() {
  const position = [], uv = [], index = [], segs = 28, rows = 10;
  for (let i = 0; i <= segs; i++) {
    const a = i / segs * Math.PI * 2;
    for (let r = 0; r <= rows; r++) {
      const v = (r / rows) ** 1.6, wide = 0.5 * v ** 0.42;
      position.push(Math.cos(a) * wide, Math.sin(a) * wide, -v);
      uv.push(i / segs, v);
      if (i === segs || r === rows) continue;
      const n = i * (rows + 1) + r, m = n + rows + 1;
      index.push(n, n + 1, m, m, n + 1, m + 1);
    }
  }
  return geometryOf({ position: [position, 3], uv: [uv, 2] }, index);
}
function spawnBlast(effects, yaw, foe, life, tick) {
  const e = effects.spawn('fistBlast', () => {
    const mat = shaderMaterial(blastVertex, blastFragment, {
      time: { value: 0 }, fade: { value: 1 }, seed: { value: 0 }, hot: { value: new THREE.Color() }, glow: { value: new THREE.Color() },
    });
    const obj = new THREE.Mesh(blastGeo ??= blastGeometry(), mat);
    obj.renderOrder = 6;
    return { obj, mat };
  }, life, 1, tick);
  const tone = foe ? RED : GOLD, u = e.mat.uniforms;
  u.seed.value = Math.random() * 50;
  u.hot.value.setRGB(...tone.hot);
  u.glow.value.setRGB(...tone.glow);
  e.t = 0;
  e.obj.visible = true;
  e.obj.rotation.y = yaw;
  return e;
}
function burn(e, fade, dt) {
  e.t += dt;
  e.mat.uniforms.time.value = e.t;
  e.mat.uniforms.fade.value = fade;
  e.mat.uniformsNeedUpdate = true;
}
const pushBlast = (e, k, dt) => {
  burn(e, Math.min(1, k * 1.5), dt);
  const t = (1 - k) * e.max, out = Math.min(1, t / BLAST.out), reach = e.range * (0.45 + 0.55 * out) + (1 - k) * 0.25;
  const wide = e.width * (0.7 + 0.45 * (1 - k));
  e.obj.position.set(e.from.x + Math.sin(e.yaw) * reach, e.from.y, e.from.z + Math.cos(e.yaw) * reach);
  e.obj.scale.set(wide, wide, reach * 0.9);
};
/** 氣環：立在拳頭前方，邊擴開邊往前推 */
const pushRing = (e, k, dt) => {
  e.obj.scale.setScalar(e.radius * (0.35 + 0.65 * (1 - k * k)));
  e.obj.position.addScaledVector(e.vel, dt);
};

/** 出拳。step 是招式（range、width、heavy） */
export function fistBlast(effects, pos, yaw, step, foe = true) {
  const e = spawnBlast(effects, yaw, foe, step.heavy ? BLAST.heavyLife : BLAST.life, pushBlast);
  Object.assign(e, { from: new THREE.Vector3(pos.x, (pos.y || 0) + FIST_HEIGHT, pos.z), yaw, range: step.range, width: step.width });
  pushBlast(e, 1, 0);
  const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), tip = e.from.clone().addScaledVector(ahead, step.range * 0.8);
  effects.spray(tip, { count: step.heavy ? 8 : 4, dir: ahead, spread: 0.45, speed: step.heavy ? 8 : 6, color: RED.spark, width: 0.08, life: 0.22 });
  if (!step.heavy) return;
  const ring = effects.airRing(tip, ahead, step.width * 0.75, 0xffb08a, pushRing);
  ring.vel.copy(ahead).multiplyScalar(3);
  for (const side of [-0.35, 0, 0.35]) {
    const a = yaw + side;
    dust(effects, pos.x + Math.sin(a) * step.range * 0.7, pos.y || 0, pos.z + Math.cos(a) * step.range * 0.7, Math.sin(a) * 3, Math.cos(a) * 3);
  }
}

const followCharge = (e, k, dt) => {
  const { owner } = e;
  if (owner && !e.active()) e.owner = null;
  if (e.owner) {
    e.life = e.max;
    const { x, z } = owner.pos, y = owner.pos.y || 0, dx = Math.sin(owner.yaw), dz = Math.cos(owner.yaw);
    e.obj.visible = owner.mesh.visible;
    e.obj.position.set(x + dx * CHARGE.nose, y + FIST_HEIGHT, z + dz * CHARGE.nose);
    e.obj.rotation.y = owner.yaw;
    e.run += Math.hypot(x - e.lastX, z - e.lastZ);
    e.lastX = x; e.lastZ = z;
    if (e.run >= CHARGE.step && owner.mesh.visible) {
      e.run = 0;
      for (const side of [-0.4, 0.4]) {
        dust(e.effects, x + dz * side, y, z - dx * side, dz * side * 4 - dx, -dx * side * 4 - dz);
      }
    }
  }
  burn(e, Math.min(1, e.t / 0.12) * (e.owner ? 1 : k), dt);
};
/** 衝撞的氣浪，active() 變成 false 就散掉 */
export function chargeWave(effects, owner, active, foe = true) {
  const e = spawnBlast(effects, owner.yaw, foe, CHARGE.fade, followCharge);
  Object.assign(e, { effects, owner, active, run: CHARGE.step, lastX: owner.pos.x, lastZ: owner.pos.z });
  e.obj.scale.set(CHARGE.width, CHARGE.width, CHARGE.length);
  followCharge(e, 1, 0);
}

/** 衝撞撞上牆：碎石與塵土往回濺 */
export function wallCrash(effects, pos, yaw) {
  const back = new THREE.Vector3(-Math.sin(yaw), 0.5, -Math.cos(yaw));
  const at = new THREE.Vector3(pos.x - back.x * 0.5, (pos.y || 0) + 1, pos.z - back.z * 0.5);
  effects.airRing(at, _dir.set(back.x, 0, back.z), 1.3, 0xffe2c4, pushRing).vel.set(0, 0, 0);
  effects.spray(at, { count: 14, dir: back, spread: 0.9, speed: 6, color: RED.spark, width: 0.09, life: 0.35 });
  rocks(effects, pos, 0.9);
  ringDust(effects, pos, 0.5, 9, 2.4);
}

/** 各產生一個，讓著色器先編譯好 */
export function prewarmQuake(effects, pos) {
  quake(effects, pos, 1);
  fistBlast(effects, pos, 0, { range: 1, width: 1, heavy: true });
}
