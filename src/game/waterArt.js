import * as THREE from 'three';
import { CELL } from '../config.js';

/**
 * 水面材質（河流與海面共用）：離岸越遠顏色越深、岸邊有晃動的白沫、水面有不規則的水光與反光。
 * 離岸距離先算成一張貼圖；水光的圖樣也只算一次，著色器裡只查貼圖。
 */
const TEXELS = 2;      // 距離圖每格幾個像素
const MAX_DIST = 8;    // 離岸超過這麼多公尺就當成最深
const EDGE = 8;        // 距離圖往地圖外多算幾格
const PATTERN_PX = 256;
const PATTERN_CELLS = 9; // 水光圖樣一張有幾 × 幾個格胞

const COLORS = { shallow: 0x557a70, mid: 0x2d5259, deep: 0x1a3d47, foam: 0xb4c0b9, glint: 0x7ba09e };

/** 每個像素離最近的岸多遠（公尺），存成單色貼圖。isWater(x, y)：格子是不是水，可以問地圖外的格子 */
function shoreTexture(map, isWater) {
  const W = (map.W + EDGE * 2) * TEXELS, H = (map.H + EDGE * 2) * TEXELS;
  const far = MAX_DIST * TEXELS / CELL + 2;
  const d = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) d[y * W + x] = isWater(Math.floor(x / TEXELS) - EDGE, Math.floor(y / TEXELS) - EDGE) ? far : 0;
  }
  // 兩次掃描的近似距離（直走 1、斜走 √2）
  const D = Math.SQRT2;
  const relax = (i, x, y, dx, dy, cost) => {
    const nx = x + dx, ny = y + dy;
    if (nx >= 0 && ny >= 0 && nx < W && ny < H) d[i] = Math.min(d[i], d[ny * W + nx] + cost);
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!d[i]) continue;
    relax(i, x, y, -1, 0, 1); relax(i, x, y, 0, -1, 1); relax(i, x, y, -1, -1, D); relax(i, x, y, 1, -1, D);
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!d[i]) continue;
    relax(i, x, y, 1, 0, 1); relax(i, x, y, 0, 1, 1); relax(i, x, y, 1, 1, D); relax(i, x, y, -1, 1, D);
  }
  const data = new Uint8Array(W * H);
  for (let i = 0; i < data.length; i++) data[i] = Math.min(255, Math.max(0, (d[i] - 0.5) / TEXELS * CELL / MAX_DIST * 255));
  const tex = new THREE.DataTexture(data, W, H, THREE.RedFormat);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

let pattern = null;
/** 可以無縫重複的水光圖樣：R = 格胞邊界的亮線，G = 平滑的起伏 */
export function patternTexture() {
  if (pattern) return pattern;
  const N = PATTERN_PX, C = PATTERN_CELLS;
  const hash = (x, y, k) => {
    const v = Math.sin(((x + C) % C) * 127.1 + ((y + C) % C) * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const smooth = (t) => t * t * (3 - 2 * t);
  const data = new Uint8Array(N * N * 4);
  for (let py = 0; py < N; py++) {
    for (let px = 0; px < N; px++) {
      const u = px / N * C, v = py / N * C, cx = Math.floor(u), cy = Math.floor(v);
      let f1 = 9, f2 = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const dist = Math.hypot(cx + i + hash(cx + i, cy + j, 1) - u, cy + j + hash(cx + i, cy + j, 2) - v);
        if (dist < f1) { f2 = f1; f1 = dist; } else if (dist < f2) f2 = dist;
      }
      const line = 1 - smooth(Math.min(1, (f2 - f1) / 0.32));
      const fu = smooth(u - cx), fv = smooth(v - cy);
      const top = hash(cx, cy, 3) * (1 - fu) + hash(cx + 1, cy, 3) * fu;
      const bottom = hash(cx, cy + 1, 3) * (1 - fu) + hash(cx + 1, cy + 1, 3) * fu;
      const k = (py * N + px) * 4;
      data[k] = line * 255;
      data[k + 1] = (top * (1 - fv) + bottom * fv) * 255;
      data[k + 3] = 255;
    }
  }
  pattern = new THREE.DataTexture(data, N, N);
  pattern.wrapS = pattern.wrapT = THREE.RepeatWrapping;
  pattern.magFilter = THREE.LinearFilter;
  pattern.minFilter = THREE.LinearMipmapLinearFilter;
  pattern.generateMipmaps = true;
  pattern.anisotropy = 4;
  pattern.needsUpdate = true;
  return pattern;
}

/** 回傳 { material, time }；time.value 由主迴圈更新（秒） */
export function makeWater(map, isWater) {
  const time = { value: 0 };
  const shore = shoreTexture(map, isWater);
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
  material.addEventListener('dispose', () => shore.dispose());
  const uniforms = {
    waterTime: time, tShore: { value: shore }, tPattern: { value: patternTexture() },
    shoreOrigin: { value: new THREE.Vector2(-EDGE * CELL, -EDGE * CELL) },
    shoreSize: { value: new THREE.Vector2((map.W + EDGE * 2) * CELL, (map.H + EDGE * 2) * CELL) },
    ...Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [`${k}Color`, { value: new THREE.Color(v) }])),
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec2 vWater;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vWater = (modelMatrix * vec4(position, 1.0)).xz;
    `);
    shader.fragmentShader = `
      varying vec2 vWater;
      uniform float waterTime;
      uniform sampler2D tShore, tPattern;
      uniform vec2 shoreOrigin, shoreSize;
      uniform vec3 shallowColor, midColor, deepColor, foamColor, glintColor;
      float shoreDistance(vec2 p) {
        vec2 uv = (p - shoreOrigin) / shoreSize;
        return uv == clamp(uv, 0.0, 1.0) ? texture2D(tShore, uv).r * ${MAX_DIST.toFixed(1)} : ${MAX_DIST.toFixed(1)};
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `
      #include <color_fragment>
      // 大片緩慢的起伏，用來扭曲波紋，也讓顏色深淺不均
      vec2 drift = vec2(0.12, -0.35) * waterTime;
      float swellA = texture2D(tPattern, (vWater + drift) / 57.0).g;
      float swellB = texture2D(tPattern, (vWater.yx - drift * 0.6) / 31.0).g;
      vec2 warp = (vec2(swellA, swellB) - 0.5) * 3.0;
      // 兩層水光疊在一起，只留重疊處的碎光，而且一片一片出現
      float lineA = texture2D(tPattern, (vWater + warp + drift) / 14.0).r;
      float lineB = texture2D(tPattern, (vWater.yx * vec2(1.0, -1.0) - warp + drift.yx * 0.7) / 19.0).r;
      float shoreD = shoreDistance(vWater);
      float depthK = shoreD + (swellA - 0.5) * 1.6;
      vec3 water = mix(shallowColor, midColor, smoothstep(0.0, 2.2, depthK));
      water = mix(water, deepColor, smoothstep(1.8, 7.0, depthK));
      water *= 0.9 + 0.2 * swellB;
      float patchy = smoothstep(0.35, 0.75, swellA * 0.6 + swellB * 0.4);
      float glint = smoothstep(0.30, 0.85, lineA * lineB) * patchy;
      water = mix(water, glintColor, glint * 0.28 + lineA * patchy * 0.05);
      // 岸邊的白沫：貼岸一圈，外面再一圈往岸邊推的細浪
      float ragged = (swellB - 0.5) * 0.35 + lineA * 0.12;
      float foam = 1.0 - smoothstep(0.10, 0.34, shoreD - ragged * 0.6);
      float phase = fract(waterTime * 0.16 + swellA * 1.5);
      float ringAt = mix(1.7, 0.3, phase);
      float ring = (1.0 - smoothstep(0.0, 0.13, abs(shoreD - ringAt + ragged))) * sin(phase * 3.14159) * smoothstep(0.25, 0.6, swellB);
      water = mix(water, foamColor, clamp(foam * 0.75 + ring * 0.4, 0.0, 0.85));
      diffuseColor.rgb = water;
    `).replace('#include <emissivemap_fragment>', `
      #include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vec3(0.24, 0.21, 0.15); // 墊一點亮度，陰影裡的水才不會變成死藍
    `).replace('#include <normal_fragment_maps>', `
      #include <normal_fragment_maps>
      normal = normalize(normal + (viewMatrix * vec4((swellA - 0.5) * 0.30, 0.0, (swellB - 0.5) * 0.30, 0.0)).xyz);
    `);
  };
  return { material, time };
}
