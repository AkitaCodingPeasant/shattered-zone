import * as THREE from 'three';
import { OUTPUT, shaderMaterial } from './fxKit.js';
import { NOISE } from './groundWave.js';
import { rocks, softDust } from './quakeArt.js';

/**
 * 爆炸的特效：翻滾的火球燒成黑煙、參差的震波、地上的焦痕與餘燼、碎石與火星。只影響畫面。
 * 用在巴爾薩的炸彈（raid.groundImpact 的 kind: 'ranged'）與會爆炸的砲彈（raid.explodeShell）。
 */
const FIRE_LIFE = 0.75;
const BLOBS = 11;                 // 火球由幾團組成
const SCORCH_LIFE = 3;
const EDGE = 1.15;                // 地面網格比爆炸半徑大多少
const SOOT = 0x3b3530, SPARK = 0xffa63c;
const SHELL_TRAIL = { color: 0xff8a3a, length: 2.4, width: 0.3, opacity: 0.8, fade: 0.25, motes: { gap: 0.5, size: 0.14, life: [0.2, 0.45], drift: 0.5, rise: 0.4 } };
const SHELL_FIRE = { size: 0.3, height: 0.25 }; // size 火球是爆炸半徑的幾倍，height 離地多高
const _at = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);

const NOISE3 = `
float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  vec2 o = vec2(0.0, 1.0);
  return mix(mix(mix(hash3(i), hash3(i + o.yxx), f.x), mix(hash3(i + o.xyx), hash3(i + o.yyx), f.x), f.y),
    mix(mix(hash3(i + o.xxy), hash3(i + o.yxy), f.x), mix(hash3(i + o.xyy), hash3(i + 1.0), f.x), f.y), f.z);
}`;

// ---------- 火球 ----------
// position 是單位球面，blob 是這一團的方向與亂數
const fireVertex = `
attribute vec4 blob;
uniform float age, size, seed;
varying vec3 vDir;
varying float vRand, vFace;
${NOISE3}
void main() {
  float t = age / ${FIRE_LIFE.toFixed(2)}, grow = 1.0 - pow(1.0 - min(age / 0.18, 1.0), 3.0);
  vDir = position;
  vFace = normalize(normalMatrix * position).z;
  vRand = blob.w * 17.0 + seed;
  float lump = noise3(position * 2.3 + vRand + vec3(0.0, -age * 2.5, 0.0));
  vec3 p = blob.xyz * size * 0.62 * grow;
  p.y += size * (0.15 + t * (0.25 + 0.5 * blob.w));
  p += position * size * (0.3 + 0.24 * blob.w) * (0.3 + 0.7 * grow) * (1.0 + 0.3 * t) * (0.72 + 0.56 * lump);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const fireFragment = `
uniform float age;
varying vec3 vDir;
varying float vRand, vFace;
${NOISE3}
void main() {
  float t = age / ${FIRE_LIFE.toFixed(2)};
  vec3 q = vDir * 2.6 + vRand + vec3(0.0, -age * 3.0, 0.0);
  float n = noise3(q) * 0.6 + noise3(q * 2.7) * 0.4;
  // 每一團邊緣柔和，後段越來越薄，散成煙
  float alpha = smoothstep(0.05, 0.3 + 0.5 * t, vFace + (n - 0.5) * 0.35) * (1.0 - smoothstep(0.35, 1.0, t + (0.5 - n) * 0.3));
  float heat = 1.15 - t * 2.1 + (n - 0.5) * 1.5;
  vec3 soot = vec3(0.07, 0.06, 0.052) * (0.7 + 0.9 * max(0.0, vDir.y));
  vec3 color = mix(soot, vec3(0.5, 0.05, 0.01), smoothstep(0.05, 0.3, heat));
  color = mix(color, vec3(1.0, 0.3, 0.03), smoothstep(0.25, 0.55, heat));
  color = mix(color, vec3(1.25, 0.8, 0.28), smoothstep(0.55, 0.9, heat));
  color = mix(color, vec3(1.5, 1.35, 1.0), smoothstep(0.95, 1.4, heat));
  gl_FragColor = vec4(color, alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// ---------- 地面：震波、焦痕、餘燼 ----------
const scorchVertex = `
varying vec2 vPos;
void main() {
  vPos = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const scorchFragment = `
uniform float age, seed, radius;
varying vec2 vPos;
${NOISE}
void main() {
  float r = length(vPos);
  vec2 dir = vPos / max(r, 1e-3);
  float ragged = noise(dir * 5.0 + seed) * 0.6 + noise(dir * 13.0 - seed) * 0.4;
  float front = (0.15 + 0.85 * (1.0 - pow(1.0 - min(age / 0.2, 1.0), 3.0))) * (0.88 + 0.14 * ragged);
  float back = front - r, blow = 1.0 - smoothstep(0.1, 0.36, age);
  float flow = noise(dir * 8.0 + seed + r * 2.0) * 0.6 + noise(dir * 19.0 - seed + r * 5.0) * 0.4;
  float rim = smoothstep(0.0, 0.03, back) * (1.0 - smoothstep(0.02, 0.1, back)) * blow * smoothstep(0.38, 0.7, flow);
  float wake = smoothstep(0.0, 0.03, back) * (1.0 - smoothstep(0.0, 0.4, back + (0.5 - flow) * 0.5)) * blow * flow;
  float grain = noise(vPos * 9.0 + seed), linger = 1.0 - smoothstep(1.4, ${SCORCH_LIFE.toFixed(2)}, age);
  float burnt = (1.0 - smoothstep(0.25, 0.85, r / (0.55 + 0.6 * ragged))) * step(r, front);
  float ember = burnt * smoothstep(0.72, 0.9, noise(vPos * radius * 9.0 - seed)) * exp(-age * 1.8);
  vec3 light = vec3(1.0, 0.75, 0.4) * rim * 0.7 + vec3(1.0, 0.3, 0.05) * (wake * 0.6 + ember * 1.3);
  float cover = max(burnt * (0.5 + 0.3 * grain) * linger, max(rim * 0.35, wake * 0.15));
  ${OUTPUT}
}`;

let fireGeo, scorchGeo; // 跨戰局共用
function fireGeometry() {
  const ball = new THREE.IcosahedronGeometry(1, 3), { array, count } = ball.attributes.position;
  const position = new Float32Array(array.length * BLOBS), blob = new Float32Array(count * BLOBS * 4);
  for (let i = 0; i < BLOBS; i++) {
    position.set(array, i * array.length);
    // 第一團在正中間，其餘平均分布在上半球
    const y = i ? (i - 0.5) / (BLOBS - 1) * 0.95 : 0, a = i * 2.4, flat = i ? Math.sqrt(1 - y * y) : 0, rand = i ? (i * 0.618) % 1 : 1;
    for (let n = 0; n < count; n++) blob.set([Math.sin(a) * flat, y, Math.cos(a) * flat, rand], (i * count + n) * 4);
  }
  ball.dispose();
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setAttribute('blob', new THREE.BufferAttribute(blob, 4));
  geo.userData.shared = true;
  return geo;
}
function groundGeometry() {
  const geo = new THREE.PlaneGeometry(EDGE * 2, EDGE * 2).rotateX(-Math.PI / 2);
  geo.userData.shared = true;
  return geo;
}

const ageUniform = (e, k) => {
  e.mat.uniforms.age.value = (1 - k) * e.max;
  e.mat.uniformsNeedUpdate = true;
};

/** 在 at 爆炸，radius 是傷害半徑。ground 是地面高度，不填 = 在半空中，不留焦痕。size 火球大小（公尺） */
export function blast(effects, at, radius, ground = null, size = Math.min(3, Math.max(0.7, radius * 0.6))) {
  const fire = effects.spawn('blastFire', () => {
    const mat = new THREE.ShaderMaterial({ vertexShader: fireVertex, fragmentShader: fireFragment, transparent: true, depthWrite: false, uniforms: { age: { value: 0 }, size: { value: 1 }, seed: { value: 0 } } });
    const obj = new THREE.Mesh(fireGeo ??= fireGeometry(), mat);
    obj.renderOrder = 7;
    obj.frustumCulled = false; // 大小由著色器決定，網格的外框不準
    return { obj, mat };
  }, FIRE_LIFE, 1, ageUniform);
  fire.obj.position.copy(at);
  fire.obj.rotation.y = Math.random() * Math.PI * 2;
  fire.mat.uniforms.size.value = size;
  fire.mat.uniforms.seed.value = Math.random() * 40;
  ageUniform(fire, 1);
  effects.flare(at, 45 * size, 0.14);
  effects.spray(at, { count: Math.round(8 + size * 5), dir: _up, spread: 1.1, speed: 5 + size * 2, color: SPARK, width: 0.1, life: 0.45 });
  const puffs = Math.round(5 + size * 3);
  for (let i = 0; i < puffs; i++) {
    const a = (i + Math.random() * 0.7) / puffs * Math.PI * 2, r = size * (0.3 + Math.random() * 0.4), v = size * (0.5 + Math.random() * 0.5);
    softDust(effects, at.x + Math.sin(a) * r, at.y, at.z + Math.cos(a) * r, Math.sin(a) * v, Math.cos(a) * v, { size: size * 1.1, color: SOOT, life: 1 + Math.random() * 0.6, rise: 1 + Math.random() });
  }
  if (ground == null) return;
  const scorch = effects.spawn('blastScorch', () => {
    const mat = shaderMaterial(scorchVertex, scorchFragment, { age: { value: 0 }, seed: { value: 0 }, radius: { value: 1 } });
    const obj = new THREE.Mesh(scorchGeo ??= groundGeometry(), mat);
    obj.renderOrder = 4;
    return { obj, mat };
  }, SCORCH_LIFE, 1, ageUniform);
  scorch.obj.position.set(at.x, ground + 0.06, at.z);
  scorch.obj.scale.set(radius, 1, radius);
  scorch.mat.uniforms.radius.value = radius;
  scorch.mat.uniforms.seed.value = Math.random() * 50;
  ageUniform(scorch, 1);
  rocks(effects, _at.set(at.x, ground, at.z), Math.min(radius, 3));
}

/** 砲彈的爆炸：火球小而貼近地面，主要看地上的震波與焦痕 */
export function shellBlast(effects, at, radius, ground = null) {
  const low = ground == null ? at : new THREE.Vector3(at.x, Math.min(at.y, ground + SHELL_FIRE.height), at.z);
  blast(effects, low, radius, ground, radius * SHELL_FIRE.size);
}

/** 砲彈 shell（raid.projectiles 的一筆）後面拖著的火光 */
export const shellTrail = (effects, shell) => effects.arrowTrail(shell, SHELL_TRAIL);
