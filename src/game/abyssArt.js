import * as THREE from 'three';
import { CELL } from '../config.js';
import { LEVEL_H, WALL_STYLE, WALL_TYPE } from '../data/terrain.js';
import { MOUNTAIN_PAD, terrainNoise as noise } from '../data/wallGeometry.js';
import { abyssSurface, MIST_REACH } from '../data/abyssGeometry.js';
import { patternTexture } from './waterArt.js';

/**
 * 深淵的畫面：越往下越黑的階梯狀岩壁、浮在深處的兩層霧、漫到低處岸上的貼地薄霧。
 * 岩壁的明暗直接寫在頂點顏色，霧是半透明薄片，都不影響視線判定。
 */
const DARK_FROM = 1.5, DARK_TO = 12;  // 崖頂往下幾公尺開始變暗、幾公尺全黑
/** 深處的霧：depth 崖頂往下幾公尺、alpha 最濃時的不透明度、scale 霧團大小、speed 流動速度 */
const FOG_LAYERS = [
  { depth: 12, alpha: 0.6, scale: 34, speed: 0.6 },
  { depth: 7.5, alpha: 0.42, scale: 22, speed: 1 },
];
const MIST = { alpha: 0.3, scale: 24, speed: 0.7, lift: 0.32, rise: 3 }; // rise：高出最低崖頂幾層就沒有薄霧
const COLORS = { rock: 0x8f8a86, ledge: 0x77736f, fog: 0x6a727e, mist: 0x959ca5 };

const EDGES = [[0, -1, 1, 0, 0, 0], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1], [1, 0, 1, 1, 1, 0]];

function fogMaterial({ alpha, scale, speed }, color, time) {
  const material = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false });
  const uniforms = { fogTime: time, tPattern: { value: patternTexture() }, fogShape: { value: new THREE.Vector3(alpha, scale, speed) } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'attribute float density;\nvarying float vDensity;\nvarying vec2 vFog;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vDensity = density;
      vFog = (modelMatrix * vec4(position, 1.0)).xz;
    `);
    shader.fragmentShader = `
      varying float vDensity;
      varying vec2 vFog;
      uniform float fogTime;
      uniform sampler2D tPattern;
      uniform vec3 fogShape;
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      vec2 drift = vec2(1.0, 0.35) * fogTime * fogShape.z;
      float broad = texture2D(tPattern, (vFog + drift) / (fogShape.y * 2.0)).g;
      vec2 swirl = vec2(broad, texture2D(tPattern, (vFog.yx - drift * 0.6) / (fogShape.y * 1.6)).g) * 3.0;
      float fine = texture2D(tPattern, (vFog + swirl - drift * vec2(0.5, -0.8)) / fogShape.y).g;
      float wisp = texture2D(tPattern, (vFog * vec2(1.0, 1.35) + swirl * 0.7 + drift * 0.7) / (fogShape.y * 0.42)).g;
      float cloud = smoothstep(0.34, 0.74, broad * 0.35 + fine * 0.4 + wisp * 0.25);
      diffuseColor.a *= vDensity * fogShape.x * (0.06 + 0.94 * cloud);
    `);
  };
  material.customProgramCacheKey = () => 'abyss-fog';
  return material;
}

/** 深淵與霧。cliff、stone：岩壁與岩面貼圖（和高山共用）；rockUV：岩壁貼圖座標；time：流動時間 */
export function addAbyss(scene, map, { cliff, stone, rockUV, time }) {
  const S = abyssSurface(map);
  if (!S) return;
  const { W, H } = map, P = MOUNTAIN_PAD;
  const buffers = () => ({ positions: [], normals: [], uvs: [], colors: [], density: [], indices: [] });
  const side = buffers(), top = buffers(), fogs = FOG_LAYERS.map(buffers), mist = buffers();
  const tone = new THREE.Color(), rock = new THREE.Color(COLORS.rock), ledge = new THREE.Color(COLORS.ledge);
  const index = (g) => { const n = g.positions.length / 3 - 4; g.indices.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); };
  const quad = (g, points, normal, uvOf, base, grain, bright) => {
    points.forEach((p, k) => {
      g.positions.push(...p); g.normals.push(...normal); g.uvs.push(...uvOf(p));
      tone.copy(base).offsetHSL(0, 0, grain).multiplyScalar(bright(k));
      g.colors.push(tone.r, tone.g, tone.b);
    });
    index(g);
  };
  const light = (rim, h) => (1 - THREE.MathUtils.smoothstep(rim - h, DARK_FROM, DARK_TO)) ** 1.4;
  const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 1]];
  // 格角四周的平均，相鄰格子算出來一樣，霧面才會連續
  const around = (fn, x, y) => {
    let sum = 0, n = 0;
    for (const [a, b] of [[x - 1, y - 1], [x, y - 1], [x - 1, y], [x, y]]) { const v = fn(a, b); if (Number.isFinite(v)) { sum += v; n++; } }
    return n ? sum / n : 0;
  };
  for (let y = -P; y < H + P; y++) for (let x = -P; x < W + P; x++) {
    const h = S.at(x, y);
    if (Number.isNaN(h)) continue;
    const rim = S.rim(x, y), grain = (noise(x + 40, y + 40) - 0.5) * 0.07;
    const dark = CORNERS.map(([u, v]) => [[u - 1, v - 1], [u, v - 1], [u - 1, v], [u, v]].some(([a, b]) => !(S.at(x + a, y + b) <= h + 0.1)));
    quad(top, CORNERS.map(([u, v]) => [(x + u) * CELL, h, (y + v) * CELL]), [0, 1, 0], (p) => [p[0] / 12, p[2] / 12], ledge, grain,
      (k) => light(rim, h) * (dark[k] ? 0.6 : 1));
    for (const [dx, dy, ua, va, ub, vb] of EDGES) {
      const low = S.at(x + dx, y + dy);
      if (!(h - low > 0.02)) continue;
      quad(side, [[ua, va, h], [ub, vb, h], [ua, va, low], [ub, vb, low]].map(([u, v, e]) => [(x + u) * CELL, e, (y + v) * CELL]),
        [dx, 0, dy], (p) => rockUV(p[0] + p[2], p[1]), rock, grain, (k) => light(rim, k < 2 ? h : low));
    }
    FOG_LAYERS.forEach((layer, n) => {
      for (const [u, v] of CORNERS) {
        fogs[n].positions.push((x + u) * CELL, around(S.rim, x + u, y + v) - layer.depth, (y + v) * CELL);
        // 越貼近岩面越淡，霧才不會在岩壁上切出一條水面似的邊
        fogs[n].density.push(THREE.MathUtils.smoothstep(fogs[n].positions.at(-2) - around(S.at, x + u, y + v), 0.5, 6));
      }
      index(fogs[n]);
    });
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, type = map.wallType[i];
    if (!(S.shore(x, y) <= MIST_REACH) || !Number.isNaN(S.at(x, y))) continue;
    if ((type === WALL_TYPE.outer || type === WALL_TYPE.building) && map.wallStyle[i] !== WALL_STYLE.forest) continue;
    const h = map.top[i] * LEVEL_H, high = 1 - (h - S.low(x, y)) / (MIST.rise * LEVEL_H);
    if (high <= 0) continue;
    for (const [u, v] of CORNERS) {
      mist.positions.push((x + u) * CELL, h + MIST.lift, (y + v) * CELL);
      mist.density.push(Math.min(1, high) * Math.max(0, 1 - around(S.shore, x + u, y + v) / MIST_REACH));
    }
    index(mist);
  }
  const mesh = (name, g, material, attributes) => {
    const geometry = new THREE.BufferGeometry();
    for (const [key, list, size] of attributes) geometry.setAttribute(key, new THREE.Float32BufferAttribute(list, size));
    geometry.setIndex(g.indices);
    const m = new THREE.Mesh(geometry, material);
    m.name = name;
    scene.add(m);
    return m;
  };
  for (const [g, tex] of [[side, cliff], [top, stone]]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    mesh('abyss', g, new THREE.MeshStandardMaterial({ map: tex, vertexColors: true, roughness: 1 }),
      [['position', g.positions, 3], ['normal', g.normals, 3], ['uv', g.uvs, 2], ['color', g.colors, 3]]).receiveShadow = true;
  }
  const sheets = [...FOG_LAYERS.map((layer, n) => [fogs[n], layer, COLORS.fog]), [mist, MIST, COLORS.mist]];
  sheets.forEach(([g, layer, color], n) => {
    if (g.indices.length) mesh('abyssFog', g, fogMaterial(layer, color, time), [['position', g.positions, 3], ['density', g.density, 1]]).renderOrder = n - sheets.length;
  });
}
