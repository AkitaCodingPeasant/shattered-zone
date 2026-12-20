import * as THREE from 'three';
import { CELL } from '../config.js';
import { LEVEL_H, SIGHT_LEVELS } from '../data/terrain.js';

const BASE_RAYS = 360;      // 均勻射線（補足沒有牆角的方向）
const MAX_RAYS = 24000;     // 均勻射線 + 牆邊頂點射線上限
const CORNER_EPS = 1e-6;    // 頂點兩側偏移角度（弧度）。要夠小：貼牆斜看時，角度誤差會在牆面上放大很多倍
// 視野距離由 update 的 sight 決定（見 Player.sight）：所有方向 base 公尺，瞄準扇形內 far 公尺
const SIGHT_EPS = 0.25;     // 視野距離變化超過這麼多公尺才重算
const YAW_EPS = 0.02;       // 瞄準方向變化超過這麼多弧度才重算
const WALL_FADE = 0.08;     // 牆格亮暗漸變時間常數（秒），吸收單幀的邊界抖動
const WALL_BITE = 0.3;      // 射線多伸進牆內一點，讓牆的正面被照亮
const DARKNESS = 0.28;      // 視野外變暗的程度（0 = 不變，1 = 全黑）
const VIS_RES = 1024;       // 可視圖解析度（寬）
const HORIZON_ANGLES = 720;
const HORIZON_STEPS = 256;
const TAU = Math.PI * 2;
const HORIZON_DIRS = Array.from({ length: HORIZON_ANGLES }, (_, i) => {
  const angle = (i + 0.5) * TAU / HORIZON_ANGLES;
  return [Math.cos(angle), Math.sin(angle)];
});
const MASK_STEP = 0.1;     // 視野遮罩是畫面效果，敵人能見度仍逐幀判定
const MASK_INTERVAL = 1 / 30;
const OUTLINE_COLOR = 0xff2a2a;
/** 放在這個圖層的物件（看得到的敵人身體）被擋住時，會描出紅色輪廓 */
export const OUTLINE_LAYER = 2;
/** 同上，但不裁切（被探知、玩家死亡時整隻顯示的敵人）：描輪廓時另外畫一次 */
export const OUTLINE_FULL_LAYER = 3;

// ---- 可視圖裁切：敵人只畫出在玩家視野內的部分 ----
const partBounds = new THREE.Box3();
const TERRAIN_HORIZON = /* glsl */ `
uniform sampler2D tHorizon;
uniform vec3 horizonEye;
uniform float horizonRange;

bool blockedByTerrain(vec3 point) {
  vec3 offset = point - horizonEye;
  float d = length(offset.xz);
  float col = floor(d * ${HORIZON_STEPS}.0 / horizonRange) - 1.0;
  if (col < 0.0) return false;
  float angle = fract(atan(offset.z, offset.x) / 6.283185307 + 1.0);
  float slope = texture2D(tHorizon, vec2((col + 0.5) / ${HORIZON_STEPS}.0, angle)).r;
  return offset.y + 0.025 < slope * d;
}
`;
const PLATFORM_SIGHT = /* glsl */ `
#if SIGHT_SLABS > 0
uniform vec3 sightEye;
uniform vec3 slabMin[SIGHT_SLABS];
uniform vec3 slabMax[SIGHT_SLABS];
#endif

// 以眼睛到這個像素的世界座標線段查樓板。保留起點與終點表面的微小容差。
bool blockedBySlab(vec3 point) {
#if SIGHT_SLABS > 0
  vec3 delta = point - sightEye;
  vec3 safeDelta = (step(vec3(0.0), delta) * 2.0 - 1.0) * max(abs(delta), vec3(0.00001));
  vec3 inv = 1.0 / safeDelta;
  for (int i = 0; i < SIGHT_SLABS; i++) {
    // 從深度圖還原的橋面可能略低於實際表面。同側觀看時避免樓板擋住自己。
    if (sightEye.y >= slabMax[i].y && point.y >= slabMax[i].y - 0.015) continue;
    if (sightEye.y <= slabMin[i].y && point.y <= slabMin[i].y + 0.015) continue;
    vec3 lo = (slabMin[i] - sightEye) * inv;
    vec3 hi = (slabMax[i] - sightEye) * inv;
    vec3 enter = min(lo, hi), exit = max(lo, hi);
    float first = max(max(enter.x, enter.y), max(enter.z, 0.00001));
    float last = min(min(exit.x, exit.y), min(exit.z, 0.99999));
    if (first < last) return true;
  }
#endif
  return false;
}

// 超過三層後逐漸縮短牆頂與高台的可見深度，採樣高度和腳下高差連續變化。
vec3 raisedSightPoint(vec3 point, float surfaceY) {
  const float threshold = ${(SIGHT_LEVELS * LEVEL_H).toFixed(4)};
  float gap = surfaceY - (horizonEye.y - 1.0);
  return vec3(point.x, surfaceY + threshold / max(gap, threshold), point.z);
}
`;
const CLIP_HEAD = /* glsl */ `
uniform sampler2D tVisClip;
uniform vec2 clipMapSize;
uniform float clipOn, clipDeckY;
varying vec3 vClipW;
${TERRAIN_HORIZON}
${PLATFORM_SIGHT}
`;
// 腳下的平台決定採樣高度，各部位沿同一張 XZ 視野邊界垂直裁切。
const CLIP_TEST = /* glsl */ `
  if (clipOn > 0.5 && (texture2D(tVisClip, vClipW.xz / clipMapSize).r < 0.5 || blockedByTerrain(vClipW))) discard;
  if (clipDeckY >= 0.0 && blockedBySlab(raisedSightPoint(vClipW, clipDeckY))) discard;
  if (clipDeckY < 0.0 && clipOn > 0.5 && blockedBySlab(vClipW)) discard;
`;

/** 在材質的著色器裡加上可視圖裁切；uniforms 需含 clipOn */
function injectClip(mat, clipShared, uniforms) {
  mat.defines = { ...mat.defines, SIGHT_SLABS: clipShared.slabMin.value.length };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clipShared, uniforms);
    shader.vertexShader = 'varying vec3 vClipW;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n  vClipW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );
    shader.fragmentShader = CLIP_HEAD + shader.fragmentShader.replace('void main() {', 'void main() {\n' + CLIP_TEST);
  };
  mat.customProgramCacheKey = () => 'visclip';
  return mat;
}

/**
 * 讓 root 底下所有網格只畫出可視圖內的部分：材質換成裁切版本（每個 root 自己一份，
 * 才能單獨開關），陰影也用裁切過的深度材質，看不到的部分不會投出影子。
 * outline(on)：要不要描紅色輪廓；開著時依裁切與否放在 OUTLINE_LAYER 或 OUTLINE_FULL_LAYER
 * setDeckHeight(y)：設定腳下樓板高度。modelBounds(out)：只量角色模型與裝備的範圍。
 */
export function makeVisClip(root, vision) {
  const shared = vision.clipUniforms;
  const uniforms = { clipOn: { value: 1 }, clipDeckY: { value: -1 } };
  const { clipOn, clipDeckY } = uniforms;
  const mats = new Map();
  const depth = injectClip(new THREE.MeshDepthMaterial(), shared, uniforms);
  const meshes = new Map();
  let outlined = false;
  const setLayers = () => {
    for (const o of meshes.keys()) {
      o.layers.disable(OUTLINE_LAYER);
      o.layers.disable(OUTLINE_FULL_LAYER);
      if (outlined) o.layers.enable(clipOn.value ? OUTLINE_LAYER : OUTLINE_FULL_LAYER);
    }
  };
  const track = (...parts) => {
    for (const part of parts) part?.traverse((o) => {
      if (!o.isMesh || meshes.get(o) === o.material) return;
      let m = mats.get(o.material);
      if (!m) {
        m = injectClip(o.material.clone(), shared, uniforms);
        delete m.userData.shared; // 複製品是這個 root 自己的，戰局結束要釋放
        mats.set(o.material, m);
      }
      o.material = m;
      o.customDepthMaterial = depth;
      meshes.set(o, m);
    });
    setLayers();
  };
  const untrack = (...parts) => {
    for (const part of parts) part?.traverse((o) => meshes.delete(o));
  };
  track(root);
  return {
    mats,
    track,
    untrack,
    setDeckHeight(y) { clipDeckY.value = y ?? -1; },
    modelBounds(out) {
      root.updateWorldMatrix(true, true);
      out.makeEmpty();
      for (const o of meshes.keys()) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        out.union(partBounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
      }
      return out;
    },
    get on() { return clipOn.value === 1; },
    set(on) {
      const v = on ? 1 : 0;
      if (v === clipOn.value) return;
      clipOn.value = v;
      setLayers();
    },
    outline(on) { outlined = !!on; setLayers(); },
    dispose() { for (const m of mats.values()) m.dispose(); depth.dispose(); },
  };
}

/**
 * 視野遮罩：
 * 1. 從玩家向四周發射射線，得到「可視多邊形」
 * 2. 由正上方把多邊形畫進一張可視圖（白 = 看得到）
 * 3. 合成時用深度還原每個像素的世界座標，查可視圖，看不到的地方疊一層暗色
 */
export class Vision {
  constructor(renderer, world) {
    this.renderer = renderer;
    this.world = world;
    this.mapW = world.W * CELL;
    this.mapH = world.H * CELL;
    const slabs = world.decks.flatMap((deck) => deck.slabs);
    this.sightEye = new THREE.Vector3();
    const slabUniforms = {
      sightEye: { value: this.sightEye },
      slabMin: { value: slabs.map((slab) => slab.min) },
      slabMax: { value: slabs.map((slab) => slab.max) },
    };
    this.horizon = new Float32Array(HORIZON_STEPS * HORIZON_ANGLES);
    this.horizonTexture = new THREE.DataTexture(this.horizon, HORIZON_STEPS, HORIZON_ANGLES, THREE.RedFormat, THREE.FloatType);
    this.horizonEye = new THREE.Vector3();
    this.horizonRange = { value: 1 };
    const surfaceCorners = new Float32Array(world.W * world.H * 4);
    for (let i = 0; i < world.W * world.H; i++) {
      surfaceCorners[i * 4] = world.columnHeight(i, 0, 0);
      surfaceCorners[i * 4 + 1] = world.columnHeight(i, 1, 0);
      surfaceCorners[i * 4 + 2] = world.columnHeight(i, 0, 1);
      surfaceCorners[i * 4 + 3] = world.columnHeight(i, 1, 1);
    }
    this.surfaceTexture = new THREE.DataTexture(surfaceCorners, world.W, world.H, THREE.RGBAFormat, THREE.FloatType);
    this.surfaceTexture.needsUpdate = true;
    const horizonUniforms = {
      tHorizon: { value: this.horizonTexture },
      horizonEye: { value: this.horizonEye },
      horizonRange: this.horizonRange,
    };

    // ---- 可視圖 ----
    this.visRT = new THREE.WebGLRenderTarget(VIS_RES, Math.round((VIS_RES * this.mapH) / this.mapW), {
      depthBuffer: false,
    });
    this.clipUniforms = {
      ...slabUniforms, ...horizonUniforms,
      tVisClip: { value: this.visRT.texture },
      clipMapSize: { value: new THREE.Vector2(this.mapW, this.mapH) },
    };
    this.visScene = new THREE.Scene();
    this.visScene.background = new THREE.Color(0x000000);
    // 正交相機：x = 世界 X，y = 世界 Z
    this.visCam = new THREE.OrthographicCamera(0, this.mapW, this.mapH, 0, -1, 1);
    const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });

    // 扇形三角形（相鄰兩條射線構成一個三角形）
    this.fanPos = new Float32Array(MAX_RAYS * 9);
    this.angles = new Float64Array(MAX_RAYS);
    this.hitX = new Float32Array(MAX_RAYS);
    this.hitZ = new Float32Array(MAX_RAYS);
    this.corners = null;
    this.sight = { base: 32, far: 32, yaw: 0, cone: 0 };
    this.litWalls = new Set();
    const fanGeo = new THREE.BufferGeometry();
    fanGeo.setAttribute('position', new THREE.BufferAttribute(this.fanPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.fan = new THREE.Mesh(fanGeo, white);
    this.fan.frustumCulled = false;
    this.visScene.add(this.fan);

    // 被看到的牆整格點亮，避免牆面一半亮一半暗
    // 用 Max 混合：牆格亮度與扇形取較亮者，不會互相覆蓋
    const wallMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation,
    });
    this.wallQuads = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL, CELL), wallMat, world.W * world.H);
    this.wallQuads.setColorAt(0, new THREE.Color(0)); // 建立 instanceColor
    this.wallQuads.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wallQuads.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.wallQuads.count = 0;
    this.wallLevel = new Float32Array(world.W * world.H);
    this.activeWalls = new Set();
    this.firstUpdate = true;
    this.maskDirty = true;
    this.wallsFading = false;
    this.maskOrigin = new THREE.Vector2();
    this.maskTime = 0;
    this.maskElapsed = 0;
    this._c = new THREE.Color();
    this.wallQuads.frustumCulled = false;
    this.visScene.add(this.wallQuads);
    this._m = new THREE.Matrix4();

    // ---- 主場景渲染目標（含深度）----
    this.sceneRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    // ---- 被擋住的敵人：只畫敵人的深度，合成時和場景深度比較，描出被擋住部分的輪廓 ----
    this.outlineRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    // 輪廓也要裁切：不然牆後面看不到的那一半會被描出完整身形
    this.outlineMat = injectClip(new THREE.MeshBasicMaterial({ color: 0xffffff }), this.clipUniforms,
      { clipOn: { value: 1 }, clipDeckY: { value: -1 } });
    this.outlineFullMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.resize();

    // ---- 合成 ----
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: {
        ...slabUniforms,
        ...horizonUniforms,
        tSurface: { value: this.surfaceTexture },
        tColor: { value: this.sceneRT.texture },
        tDepth: { value: this.sceneRT.depthTexture },
        tVis: { value: this.visRT.texture },
        tEnemyDepth: { value: this.outlineRT.depthTexture },
        screenTexel: { value: new THREE.Vector2(1, 1) },
        camNear: { value: 0.5 },
        camFar: { value: 200 },
        outlineOn: { value: 0 },
        outlineColor: { value: new THREE.Color(OUTLINE_COLOR) },
        projInv: { value: new THREE.Matrix4() },
        viewInv: { value: new THREE.Matrix4() },
        mapSize: { value: new THREE.Vector2(this.mapW, this.mapH) },
        texel: { value: new THREE.Vector2(1 / this.visRT.width, 1 / this.visRT.height) },
        darkness: { value: DARKNESS },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      defines: { OUTLINE_PX: '2.0', SIGHT_SLABS: slabs.length },
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth, tVis, tEnemyDepth, tSurface;
        uniform mat4 projInv, viewInv;
        uniform vec2 mapSize, texel, screenTexel;
        uniform float darkness, camNear, camFar, outlineOn;
        uniform vec3 outlineColor;
        varying vec2 vUv;
        ${TERRAIN_HORIZON}
        ${PLATFORM_SIGHT}
        float columnTopAt(vec2 xz) {
          vec2 cell = xz / ${CELL.toFixed(4)};
          vec2 uv = (floor(cell) + 0.5) * ${CELL.toFixed(4)} / mapSize;
          vec4 h = texture2D(tSurface, uv);
          vec2 f = fract(cell);
          return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
        }

        vec3 faceSightPoint(vec3 point, vec3 normal) {
          // 直立的臨崖面朝低處取樣，避免角度取樣誤把這一面當成它自己的遮擋物。
          const float cellSize = ${CELL.toFixed(4)};
          vec2 axis = abs(normal.x) > abs(normal.z) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
          float edge = dot(round(point.xz / cellSize) * cellSize - point.xz, axis);
          if (abs(edge) > 0.025) return point;
          vec2 seam = point.xz + edge * axis;
          float a = columnTopAt(seam - 0.028 * axis);
          float b = columnTopAt(seam + 0.028 * axis);
          if (point.y <= min(a, b) + 0.01 || point.y > max(a, b) + 0.02) return point;
          vec2 outside = a < b ? -axis : axis;
          vec2 observer = horizonEye.xz - seam;
          if (dot(observer, outside) <= 0.0) return point;
          float bias = clamp(length(observer) * 3.141592654 / ${HORIZON_ANGLES}.0 + 0.015, 0.028, cellSize * 0.16);
          vec2 sampleXZ = seam + outside * bias;
          return vec3(sampleXZ.x, point.y, sampleXZ.y);
        }

        vec3 surfaceSightPoint(vec3 point, vec3 normal) {
          if (abs(normal.y) < 0.35 * length(normal)) return faceSightPoint(point, normal);
        #if SIGHT_SLABS > 0
          for (int i = 0; i < SIGHT_SLABS; i++) {
            if (abs(point.y - slabMax[i].y) <= 0.018 &&
                all(greaterThanEqual(point.xz, slabMin[i].xz - vec2(0.002))) &&
                all(lessThanEqual(point.xz, slabMax[i].xz + vec2(0.002)))) {
              return raisedSightPoint(point, slabMax[i].y);
            }
          }
        #endif
          vec2 cell = point.xz / ${CELL.toFixed(4)};
          vec2 uv = (floor(cell) + 0.5) * ${CELL.toFixed(4)} / mapSize;
          if (min(uv.x, uv.y) <= 0.0 || max(uv.x, uv.y) >= 1.0) return point;
          vec4 h = texture2D(tSurface, uv);
          vec2 f = fract(cell);
          float height = mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
          float tolerance = abs(h.x - h.w) + abs(h.y - h.z) > 0.001 ? 0.10 : 0.018;
          return abs(point.y - height) <= tolerance ? raisedSightPoint(point, point.y) : point;
        }
        float linearZ(float d) {
          float z = d * 2.0 - 1.0;
          return 2.0 * camNear * camFar / (camFar + camNear - z * (camFar - camNear));
        }
        // 這個像素是不是「敵人被別的東西擋住」：敵人深度比場景深度遠
        float hidden(vec2 uv) {
          float e = texture2D(tEnemyDepth, uv).x;
          if (e >= 1.0) return 0.0;
          return linearZ(e) > linearZ(texture2D(tDepth, uv).x) + 0.25 ? 1.0 : 0.0;
        }
        void main() {
          vec4 col = texture2D(tColor, vUv);
          float depth = texture2D(tDepth, vUv).x;
          vec4 v = projInv * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          vec3 wp = (viewInv * (v / v.w)).xyz;
          vec3 normal = cross(dFdx(wp), dFdy(wp));
          float vis = 1.0;
          if (depth < 1.0) {
            vec2 uv = wp.xz / mapSize;
            // 5 點取樣讓邊緣柔和
            vec2 o = texel * 1.5;
            vis = texture2D(tVis, uv).r * 0.4
                + texture2D(tVis, uv + vec2(o.x, 0.0)).r * 0.15
                + texture2D(tVis, uv - vec2(o.x, 0.0)).r * 0.15
                + texture2D(tVis, uv + vec2(0.0, o.y)).r * 0.15
                + texture2D(tVis, uv - vec2(0.0, o.y)).r * 0.15;
            // 樓板陰影依每個像素的位置變暗，角色輪廓仍由垂直視野遮罩裁切。
            vec3 samplePoint = surfaceSightPoint(wp, normal);
            if (blockedByTerrain(samplePoint) || blockedBySlab(samplePoint)) vis = 0.0;
          }
          col.rgb *= mix(1.0 - darkness, 1.0, vis);
          // 被擋住部分的外輪廓：本身被擋住、而且旁邊有不是「被擋住」的像素
          if (outlineOn > 0.5 && hidden(vUv) > 0.5) {
            vec2 o = screenTexel * OUTLINE_PX;
            float edge = 0.0;
            edge += 1.0 - hidden(vUv + vec2(o.x, 0.0));
            edge += 1.0 - hidden(vUv - vec2(o.x, 0.0));
            edge += 1.0 - hidden(vUv + vec2(0.0, o.y));
            edge += 1.0 - hidden(vUv - vec2(0.0, o.y));
            edge += 1.0 - hidden(vUv + o);
            edge += 1.0 - hidden(vUv - o);
            edge += 1.0 - hidden(vUv + vec2(o.x, -o.y));
            edge += 1.0 - hidden(vUv + vec2(-o.x, o.y));
            if (edge > 0.0) col.rgb = mix(col.rgb, outlineColor, 0.95);
          }
          gl_FragColor = col;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      depthTest: false,
      depthWrite: false,
    });
    this.quadScene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.quadMat);
    this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.addPlatformShading();
  }

  /** 淡出的橋不寫入場景深度，直接在材質上計算橋面各處的陰影。 */
  addPlatformShading() {
    const { sightEye, slabMin, slabMax, darkness, tHorizon, horizonEye, horizonRange } = this.quadMat.uniforms;
    for (const { deck, materials } of this.world.deckMeshes) {
      const deckY = { value: deck.height };
      for (const material of materials) {
        material.defines = { ...material.defines, SIGHT_SLABS: slabMin.value.length };
        material.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, { sightEye, slabMin, slabMax, darkness, tHorizon, horizonEye, horizonRange, deckY });
          shader.vertexShader = 'varying vec3 vDeckWorld;\n' + shader.vertexShader.replace(
            '#include <project_vertex>',
            '#include <project_vertex>\n  vDeckWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
          );
          shader.fragmentShader = `
varying vec3 vDeckWorld;
uniform float deckY, darkness;
${TERRAIN_HORIZON}
${PLATFORM_SIGHT}
` + shader.fragmentShader.replace('#include <opaque_fragment>', `
  vec3 point = raisedSightPoint(vDeckWorld, deckY);
  if (opacity < 1.0 && (blockedBySlab(point) || blockedByTerrain(point))) outgoingLight *= 1.0 - darkness;
  #include <opaque_fragment>
`);
        };
      }
    }
  }

  resize() {
    const pr = this.renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(innerWidth * pr)), h = Math.max(1, Math.floor(innerHeight * pr));
    this.sceneRT.setSize(w, h);
    this.outlineRT.setSize(w, h);
  }

  /**
   * 找出所有遮擋格的頂點（每個視線高度各算一次）。
   * 對每個頂點兩側各射一條線：任何部分可見的牆面，其可見區段的端點
   * 不是牆面自己的頂點，就是遮擋物的牆角，因此一定會被至少一條射線打到。
   */
  findCorners() {
    if (this.corners) return this.corners;
    const w = this.world;
    const g = w.opaque;
    const blocks = (x, z) => !w.inBounds(x, z) || g[z * w.W + x] === 1;
    const out = [];
    for (let j = 0; j <= w.H; j++) {
      for (let i = 0; i <= w.W; i++) {
        const a = blocks(i - 1, j - 1), b = blocks(i, j - 1);
        const c = blocks(i - 1, j), d = blocks(i, j);
        const n = a + b + c + d;
        if (n > 0 && n < 4) out.push(i * CELL, j * CELL);
      }
    }
    return (this.corners = new Float32Array(out));
  }

  /** 記錄每個方向與距離前方最高的地形仰角，供場景和角色共用。 */
  rebuildHorizon(origin) {
    const w = this.world, m = w.map;
    const x = origin.x, z = origin.z, eye = origin.y + 1;
    const range = Math.max(this.sight.base, this.sight.far);
    const step = range / HORIZON_STEPS;
    this.horizonEye.set(x, eye, z);
    this.horizonRange.value = range;
    for (let i = 0; i < HORIZON_ANGLES; i++) {
      const [dx, dz] = HORIZON_DIRS[i];
      const row = i * HORIZON_STEPS;
      let col = 0, peak = -10000;
      w.traceTerrain(x, z, dx, dz, range, (cell, cx, cz, start, end) => {
        const curved = m.ramp[cell] || m.slope[cell];
        const flat = w.columnHeight(cell, 0, 0);
        const sample = (d) => {
          const y = curved ? w.columnHeight(cell, (x + dx * d) / CELL - cx, (z + dz * d) / CELL - cz) : flat;
          peak = Math.max(peak, (y - eye) / Math.max(d, 0.001));
        };
        sample(start);
        while (col < HORIZON_STEPS && (col + 1) * step <= end) {
          sample((col + 1) * step);
          this.horizon[row + col++] = peak;
        }
        sample(end);
        return false;
      });
      this.horizon.fill(peak, row + col, row + HORIZON_STEPS);
    }
    this.horizonTexture.needsUpdate = true;
  }

  /** 角度 a 方向的視野距離 */
  viewAt(a) {
    const s = this.sight;
    if (s.far <= s.base || !s.cone) return s.base;
    const d = Math.abs(Math.atan2(Math.sin(a - s.yaw), Math.cos(a - s.yaw)));
    return d < s.cone ? s.far : s.base;
  }

  /** 依玩家位置重算可視多邊形與被看到的牆 */
  rebuildFan(origin) {
    const w = this.world;
    const ox = origin.x, oz = origin.z;
    const s = this.sight;
    const wide = s.far > s.base && s.cone > 0;

    // ---- 1. 收集射線角度：均勻射線 + 瞄準扇形的兩條邊 + 每個牆邊頂點的兩側 ----
    const ang = this.angles;
    let n = 0;
    for (let i = 0; i < BASE_RAYS; i++) ang[n++] = (i / BASE_RAYS) * Math.PI * 2 - Math.PI;
    if (wide) {
      // 扇形邊界兩側各一條，邊緣才會俐落；扇形內再補一些射線（遠處射線間隔會變寬）
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      for (const e of [-s.cone, s.cone]) { ang[n++] = wrap(s.yaw + e - CORNER_EPS); ang[n++] = wrap(s.yaw + e + CORNER_EPS); }
      for (let i = 1; i < 60; i++) ang[n++] = wrap(s.yaw - s.cone + (2 * s.cone * i) / 60);
    }
    const cs = this.findCorners();
    const base2 = s.base * s.base, far2 = s.far * s.far;
    for (let k = 0; k < cs.length && n < MAX_RAYS - 2; k += 2) {
      const dx = cs[k] - ox, dz = cs[k + 1] - oz;
      const d2 = dx * dx + dz * dz;
      if (d2 > (wide ? far2 : base2)) continue;
      const a = Math.atan2(dx, dz);
      if (d2 > base2 && this.viewAt(a) <= s.base) continue;
      ang[n++] = a - CORNER_EPS;
      ang[n++] = a + CORNER_EPS;
    }
    const sorted = ang.subarray(0, n).sort();

    // ---- 2. 依角度順序發射射線 ----
    // 射線打到的牆格 = 被看到的牆（DDA 直接回報格子，不用反推）
    const hx = this.hitX, hz = this.hitZ;
    const lit = this.litWalls;
    lit.clear();
    for (let i = 0; i < n; i++) {
      const a = sorted[i];
      const dx = Math.sin(a), dz = Math.cos(a);
      const view = this.viewAt(a);
      let d = w.opaqueDist(ox, oz, dx, dz, view);
      if (d < view) {
        if (w.hitCell >= 0) lit.add(w.hitCell);
        d += WALL_BITE;
      }
      hx[i] = ox + dx * d;
      hz[i] = oz + dz * d;
    }

    // ---- 3. 組成扇形（最後一條接回第一條）----
    const pos = this.fanPos;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const k = i * 9;
      pos[k] = ox; pos[k + 1] = oz; pos[k + 2] = 0;
      pos[k + 3] = hx[i]; pos[k + 4] = hz[i]; pos[k + 5] = 0;
      pos[k + 6] = hx[j]; pos[k + 7] = hz[j]; pos[k + 8] = 0;
    }
    const positions = this.fan.geometry.attributes.position;
    positions.clearUpdateRanges();
    positions.addUpdateRange(0, n * 9);
    positions.needsUpdate = true;
    this.fan.geometry.setDrawRange(0, n * 3);
  }

  /** sight：{ base, far, yaw, cone }（見 Player.sight） */
  update(origin, dt = 1 / 60, sight = null) {
    this.sightEye.set(origin.x, origin.y + 1, origin.z);
    this.maskTime += dt;
    this.maskElapsed += dt;
    if (!this.firstUpdate && this.maskTime + 1e-6 < MASK_INTERVAL) return;
    this.maskTime = this.firstUpdate ? 0 : Math.max(0, (this.maskTime + 1e-6) % MASK_INTERVAL - 1e-6);
    const elapsed = this.maskElapsed;
    this.maskElapsed = 0;
    const dx = origin.x - this.maskOrigin.x;
    const dz = origin.z - this.maskOrigin.y;
    // 視野距離、瞄準方向變了也要重算（瞄準扇形）
    const s = this.sight;
    let sightChanged = false;
    if (sight) {
      const wide = sight.far > sight.base + 0.01 && sight.cone > 0;
      const wasWide = s.far > s.base + 0.01 && s.cone > 0;
      sightChanged = Math.abs(sight.base - s.base) > 1e-3 || wide !== wasWide
        || (wide && (Math.abs(sight.far - s.far) > SIGHT_EPS || Math.abs(sight.cone - s.cone) > 1e-3
          || Math.abs(Math.atan2(Math.sin(sight.yaw - s.yaw), Math.cos(sight.yaw - s.yaw))) > YAW_EPS));
      if (sightChanged) Object.assign(s, { base: sight.base, far: wide ? sight.far : sight.base, yaw: sight.yaw, cone: sight.cone });
    }
    if (this.firstUpdate || sightChanged || dx * dx + dz * dz >= MASK_STEP * MASK_STEP ||
        Math.abs(this.sightEye.y - this.horizonEye.y) >= MASK_STEP) {
      this.maskOrigin.set(origin.x, origin.z);
      const hx = origin.x - this.horizonEye.x, hz = origin.z - this.horizonEye.z;
      if (this.firstUpdate || hx * hx + hz * hz >= MASK_STEP * MASK_STEP ||
          Math.abs(this.sightEye.y - this.horizonEye.y) >= MASK_STEP ||
          Math.abs(Math.max(s.base, s.far) - this.horizonRange.value) > SIGHT_EPS) {
        this.rebuildHorizon(origin);
      }
      this.rebuildFan(origin);
      this.wallsFading = true;
    }
    if (!this.wallsFading) return;

    // ---- 4. 被看到的牆整格點亮 ----
    // 亮度漸變：真正的視野變化幾乎立即反映，單幀抖動則看不出來
    this.maskDirty = true;
    this.wallsFading = false;
    const k = this.firstUpdate ? 1 : 1 - Math.exp(-elapsed / WALL_FADE);
    this.firstUpdate = false;
    const w = this.world;
    const lit = this.litWalls;
    for (const i of lit) this.activeWalls.add(i);
    const level = this.wallLevel;
    let q = 0;
    for (const i of this.activeWalls) {
      const target = lit.has(i) ? 1 : 0;
      level[i] += (target - level[i]) * k;
      if (Math.abs(level[i] - target) < 0.01) level[i] = target;
      else this.wallsFading = true;
      if (level[i] === 0 && target === 0) { this.activeWalls.delete(i); continue; }
      this._m.makeTranslation(((i % w.W) + 0.5) * CELL, (((i / w.W) | 0) + 0.5) * CELL, 0);
      this.wallQuads.setMatrixAt(q, this._m);
      this.wallQuads.setColorAt(q, this._c.setScalar(level[i]));
      q++;
    }
    this.wallQuads.count = q;
    if (q > 0) {
      const { instanceMatrix, instanceColor } = this.wallQuads;
      instanceMatrix.clearUpdateRanges();
      instanceColor.clearUpdateRanges();
      instanceMatrix.addUpdateRange(0, q * 16);
      instanceColor.addUpdateRange(0, q * 3);
      instanceMatrix.needsUpdate = true;
      instanceColor.needsUpdate = true;
    }
  }

  /**
   * outline：有要描輪廓的敵人（放在 OUTLINE_LAYER）時為 true
   * outlineFull：有不裁切的敵人（放在 OUTLINE_FULL_LAYER）時為 true
   */
  render(scene, camera, outline = false, outlineFull = false) {
    const r = this.renderer;
    if (this.maskDirty) {
      r.setRenderTarget(this.visRT);
      r.render(this.visScene, this.visCam);
      this.maskDirty = false;
    }
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);
    const u = this.quadMat.uniforms;
    if (outline) {
      // 只畫敵人：關掉背景，將受視野裁切後的深度寫進 outlineRT。
      const bg = scene.background, fog = scene.fog, mat = scene.overrideMaterial, mask = camera.layers.mask;
      const hasDecks = this.world.decks.length > 0;
      // 有樓板時使用敵人自己的材質，讓輪廓深度使用同樣的樓層裁切。
      scene.background = null; scene.fog = null; scene.overrideMaterial = hasDecks ? null : this.outlineMat;
      camera.layers.set(OUTLINE_LAYER);
      if (hasDecks && outlineFull) camera.layers.enable(OUTLINE_FULL_LAYER);
      r.setRenderTarget(this.outlineRT);
      r.clear();
      r.render(scene, camera);
      if (outlineFull && !hasDecks) {
        // 不裁切的敵人另外畫一次，深度疊進同一張圖（不清除）
        const autoClear = r.autoClear;
        r.autoClear = false;
        scene.overrideMaterial = this.outlineFullMat;
        camera.layers.set(OUTLINE_FULL_LAYER);
        r.render(scene, camera);
        r.autoClear = autoClear;
      }
      scene.background = bg; scene.fog = fog; scene.overrideMaterial = mat;
      camera.layers.mask = mask;
    }
    r.setRenderTarget(null);
    u.outlineOn.value = outline ? 1 : 0;
    u.screenTexel.value.set(1 / this.sceneRT.width, 1 / this.sceneRT.height);
    u.camNear.value = camera.near;
    u.camFar.value = camera.far;
    u.projInv.value.copy(camera.projectionMatrixInverse);
    u.viewInv.value.copy(camera.matrixWorld);
    r.render(this.quadScene, this.quadCam);
  }

  dispose() {
    this.horizonTexture.dispose();
    this.surfaceTexture.dispose();
    this.visRT.dispose();
    this.sceneRT.dispose();
    this.sceneRT.depthTexture.dispose();
    this.outlineRT.dispose();
    this.outlineRT.depthTexture.dispose();
    this.outlineMat.dispose();
    this.outlineFullMat.dispose();
    this.quadMat.dispose();
    this.quad.geometry.dispose();
    this.fan.geometry.dispose();
    this.fan.material.dispose();
    this.wallQuads.dispose();
    this.wallQuads.geometry.dispose();
    this.wallQuads.material.dispose();
  }
}
