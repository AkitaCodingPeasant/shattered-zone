import * as THREE from 'three';

/**
 * 浪人下劈放出的劍氣：貼地的月牙、翻起的波峰和中央豎起的刀氣，裡面有往後流動的紋路，經過的地面留下發亮的刀痕。
 * 平常是白刃銀藍身，強化後是黑身白刃。只影響畫面，判定看 raid.updateWaves()，數值在 data/ronin.js 的 RONIN_WAVE。
 * 網格以公尺計，朝 +z 前進，弧的正前方在原點。
 */
const BEND = 1.15;    // 月牙半邊的弧度
const WIDER = 0.2;    // 兩側比判定寬度多畫多少（身體也有寬度）
const DEPTH = 1.9;    // 貼地的紋路往後拖多長
const CREST = 0.6;    // 波峰高度
const FIN = { height: 1.5, length: 2.1 }; // 中央刀氣
const UNFOLD = 1.5;   // 飛出這麼遠時完全展開
const ECHO = { gap: 0.7, life: 0.3, opacity: 0.28 }; // 沿路的殘影
const SCAR = { length: 1.5, width: 0.13, life: 0.55 }; // 地面的刀痕，強化後底下多一道黑邊
const SPARK = 0xbfe0ff, DARK = 0x060606;

/** 雜訊函式，quakeArt.js 也用 */
export const NOISE = `
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}`;

const vertexShader = `
attribute float flat01;
varying vec2 vUv;
varying float vFlat;
void main() {
  vUv = uv;
  vFlat = flat01;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// uv.x 是橫向 -1～1，uv.y 從刃口 0 到尾端 1。輸出預乘透明度：rgb 是疊加的光，a 是蓋掉背景的量，所以同一個材質能發光也能畫黑色
const fragmentShader = `
uniform float fade, time, ink, seed;
varying vec2 vUv;
varying float vFlat;
${NOISE}
void main() {
  float u = vUv.x, v = vUv.y;
  float ends = 1.0 - smoothstep(0.72, 1.0, abs(u));
  // 細長的流紋，兩層速度不同；尾端被紋路咬成參差的絲
  float flow = noise(vec2(u * 9.0 + seed, v * 2.6 - time * 5.0)) * 0.6 + noise(vec2(u * 21.0 - seed, v * 4.0 - time * 8.0)) * 0.4;
  float silk = smoothstep(0.38, 0.72, flow);
  float torn = 1.0 - smoothstep(0.25, 0.55, v - flow * 0.55);
  float body = torn * pow(1.0 - v, 1.3) * ends;
  float rim = smoothstep(0.0, 0.025, v) * (1.0 - smoothstep(0.05, 0.13, v)) * ends;
  float halo = exp(-v * 9.0) * ends;
  vec3 deep = vec3(0.03, 0.20, 0.95), pale = vec3(0.30, 0.66, 1.0);
  vec3 light = mix(deep, pale, silk) * body * (0.3 + 0.9 * silk) + pale * halo * 0.35;
  light = mix(light, vec3(0.8) * body * silk * silk * 0.3, ink) + vec3(1.0) * rim * 1.5;
  float cover = mix(body * 0.35, min(1.0, body * 1.9 + halo * 0.6), ink);
  cover = max(cover, rim * 0.8);
  gl_FragColor = vec4(light * mix(0.8, 1.0, vFlat), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb, cover) * fade;
}`;

function makeMaterial(ink) {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { fade: { value: 1 }, time: { value: 0 }, ink: { value: ink ? 1 : 0 }, seed: { value: Math.random() * 50 } },
  });
}

/** 淡出由外面改 material.opacity，畫之前才抄進著色器 */
function beforeRender() {
  const { material } = this;
  material.uniforms.fade.value = material.opacity;
  material.uniforms.time.value = performance.now() / 1000 % 100;
  material.uniformsNeedUpdate = true;
}

function makeMesh(geometry, ink) {
  const mesh = new THREE.Mesh(geometry, makeMaterial(ink));
  mesh.onBeforeRender = beforeRender;
  return mesh;
}

/** 幾片曲面合成一個網格。at(u, v) 傳回位置 */
function build(sheets) {
  const position = [], uv = [], flat = [], index = [];
  for (const { cols, rows, level, at } of sheets) {
    const first = position.length / 3;
    for (let i = 0; i <= cols; i++) {
      for (let r = 0; r <= rows; r++) {
        const u = i / cols * 2 - 1, v = r / rows;
        position.push(...at(u, v));
        uv.push(u, v);
        flat.push(level);
        if (i === cols || r === rows) continue;
        const a = first + i * (rows + 1) + r, b = a + rows + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('flat01', new THREE.Float32BufferAttribute(flat, 1));
  geometry.setIndex(index);
  geometry.userData.shared = true;
  return geometry;
}

const shapes = new Map(); // 寬度 → 網格，跨戰局共用
function shapeOf(width) {
  if (shapes.has(width)) return shapes.get(width);
  const radius = (width / 2 + WIDER) / Math.sin(BEND);
  const arcX = (u) => Math.sin(u * BEND) * radius, arcZ = (u) => (Math.cos(u * BEND) - 1) * radius;
  const full = (u) => Math.max(0, 1 - u * u);
  const ground = { cols: 32, rows: 6, level: 1, at: (u, v) => [arcX(u) * (1 - 0.15 * v), 0, arcZ(u) - v * DEPTH * full(u) ** 0.6] };
  // 波峰：刃口在上緣，往後彎下到地面
  const crest = { cols: 32, rows: 5, level: 0, at: (u, v) => {
    const h = CREST * full(u) ** 0.8;
    return [arcX(u) * 0.96, h * (1 - v * v), arcZ(u) - 0.25 - h * (0.5 + 0.9 * v)];
  } };
  // 中央刀氣：從前端的地面往後上方掃起的彎刀，兩端收尖
  const fin = { cols: 24, rows: 5, level: 0, at: (u, v) => {
    const a = (u + 1) / 2 * 2.1, thick = 0.62 * full(u) ** 0.7 * v;
    return [0, Math.max(0, Math.sin(a) * (FIN.height - thick)), (Math.cos(a) - 1) * FIN.length / 1.5 - Math.cos(a) * thick];
  } };
  const shape = { full: build([ground, crest, fin]), echo: build([ground]) };
  shapes.set(width, shape);
  return shape;
}

const fadeEcho = (e, k) => {
  e.mat.opacity = e.baseOpacity * k * k;
  e.obj.scale.set(e.size * (1 + 0.15 * (1 - k)), 1, e.size * (0.45 + 0.55 * k));
};

/** 在 at 留下一道貼地的殘影 */
export function groundWaveEcho(effects, width, at, yaw, { ink = false, size = 1, life = ECHO.life, opacity = ECHO.opacity } = {}) {
  const e = effects.spawn('groundWaveEcho', () => { const obj = makeMesh(shapeOf(width).echo, ink); return { obj, mat: obj.material }; }, life, opacity, fadeEcho);
  e.obj.geometry = shapeOf(width).echo;
  e.obj.renderOrder = 6;
  e.obj.position.copy(at);
  e.obj.rotation.y = yaw;
  e.mat.uniforms.ink.value = ink ? 1 : 0;
  e.size = size;
  fadeEcho(e, 1);
}

/** 一道劍氣的網格與動態，交給 raid.launchWave()。ink 是強化後的黑色版本 */
export function makeGroundWave(effects, width, yaw, ink = false) {
  const mesh = makeMesh(shapeOf(width).full, ink);
  const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), side = new THREE.Vector3(ahead.z, 0, -ahead.x);
  const unfold = (dist) => 0.5 + 0.5 * Math.min(1, dist / UNFOLD);
  const color = ink ? 0xffffff : SPARK;
  let next = 0.4;
  return {
    mesh, scale: unfold(0),
    onMove(wave) {
      const size = unfold(wave.dist);
      mesh.scale.setScalar(size);
      if (wave.dist < next) return;
      next = wave.dist + ECHO.gap;
      const at = mesh.position;
      groundWaveEcho(effects, width, at, yaw, { ink, size });
      const scar = at.clone().addScaledVector(ahead, -0.5);
      if (ink) effects.gash(scar, ahead, SCAR.length * 1.1, { width: SCAR.width * 3, life: SCAR.life * 1.3, color: DARK, dark: true });
      effects.gash(scar, ahead, SCAR.length, { width: SCAR.width, life: SCAR.life, color });
      const off = (Math.random() < 0.5 ? -1 : 1) * width * (0.2 + Math.random() * 0.3);
      const edge = at.clone().addScaledVector(side, off);
      effects.spray(edge, { count: 2, dir: ahead.clone().setY(0.5), spread: 0.4, speed: 5, color, width: 0.08, life: 0.35 });
      effects.dust({ x: edge.x, y: wave.y, z: edge.z });
      if (ink) effects.wisp(scar, DARK, 0.5, 0.5 + Math.random() * 0.3);
    },
    /** 飛到盡頭散開；撞牆時往回濺出光屑 */
    onEnd(wave, blocked) {
      groundWaveEcho(effects, width, mesh.position, yaw, { ink, life: 0.4, opacity: blocked ? 0.8 : 0.4 });
      if (!blocked) return;
      const back = ahead.clone().multiplyScalar(-0.6).setY(0.6);
      effects.spray(mesh.position, { count: 12, dir: back, spread: 0.9, speed: 6, color, width: 0.1, life: 0.35 });
    },
  };
}
