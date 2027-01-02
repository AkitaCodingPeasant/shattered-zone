import * as THREE from 'three';
import { CELL, CUTAWAY } from '../config.js';
import { LEVEL_H, SIGHT_LEVELS, sightSkipTop } from '../data/terrain.js';
import { Cutaway, CUT_LAYER } from './cutaway.js';
import { DepthFocus } from './depthFocus.js';
import { LAMP_GLSL, makeLampMap } from './lampLight.js';
import { placeMergedParts } from './chibiMerge.js';

const BASE_RAYS = 360;      // 均勻射線（補足沒有牆角的方向）
const MAX_LIT_WALLS = 16384; // 同時點亮（含正在淡出）的牆格上限。別開成整張地圖的格數，大地圖每場要多上傳 20 MB
const MAX_RAYS = 24000;     // 均勻射線 + 牆邊頂點射線上限
const CORNER_EPS = 1e-6;    // 頂點兩側偏移角度（弧度）。要夠小：貼牆斜看時，角度誤差會在牆面上放大很多倍
// 視野距離由 update 的 sight 決定（見 Player.sight）：所有方向 base 公尺，瞄準扇形內 far 公尺
const SIGHT_EPS = 0.25;     // 視野距離變化超過這麼多公尺才重算
const YAW_EPS = 0.02;       // 瞄準方向變化超過這麼多弧度才重算
const WALL_FADE = 0.08;     // 牆格亮暗漸變時間常數（秒），吸收單幀的邊界抖動
const WALL_BITE = 0.3;      // 射線多伸進牆內一點，讓牆的正面被照亮
const DARKNESS = 0.28;      // 視野外變暗的程度（0 = 不變，1 = 全黑）
// 可視圖只涵蓋玩家周圍 VIS_SPAN 公尺見方（約 9 公分一像素），視窗對齊整數像素移動。
// 以前整張地圖塞進 1024 像素（約 23 公分一像素），陰影邊緣稍微一動就有整排像素來回翻轉，看起來在抖。
const VIS_RES = 2048;
const VIS_SPAN = 192;       // 要涵蓋最遠的瞄準視野（杭特的獵槍 90 公尺）再留一些
const VIS_TEXEL = VIS_SPAN / VIS_RES;
const VIS_BLUR = 0.2;       // 合成時邊緣柔化的取樣距離（公尺）
const HORIZON_ANGLES = 720;
const HORIZON_STEPS = 256;
const HORIZON_MARCH = 128;  // 陰影邊緣精確計算最多走幾格（要大於最遠視野的格數）
const TAU = Math.PI * 2;
const HORIZON_DIRS = Array.from({ length: HORIZON_ANGLES }, (_, i) => {
  const angle = (i + 0.5) * TAU / HORIZON_ANGLES;
  return [Math.cos(angle), Math.sin(angle)];
});
const FAN_STEP = 0.01;     // 玩家移動超過這麼多公尺就重算可視多邊形（便宜，幾乎每幀）
const MASK_STEP = 0.05;    // 地形仰角表的重算距離
const MASK_INTERVAL = 1 / 30; // 地形仰角表最快多久重算一次（比較貴）
const OUTLINE_COLOR = 0xff2a2a;
/** 放在這個圖層的敵人身體：被擋住的部分描紅色輪廓，被標記的敵人則整個剪影都描 */
export const OUTLINE_LAYER = 2;

// ---- 可視圖裁切：敵人只畫出在玩家視野內的部分 ----
const partBounds = new THREE.Box3();
const TERRAIN_HORIZON = /* glsl */ `
uniform sampler2D tHorizon, tSurface;
uniform vec3 horizonEye;
uniform float horizonRange, horizonSkip;
uniform vec2 mapSize;

// 從眼睛沿 dir（XZ 單位向量）逐格走過高度圖，回傳 limit 公尺內地形的最大仰角（同 rebuildHorizon 的算法）。
// 只用在陰影邊緣附近的像素：仰角表是每 0.5° 一條射線，射線掃過懸崖角時數值會跳，邊緣跟著前後抖。
float exactPeak(vec2 dir, float limit) {
  const float CELL_M = ${CELL.toFixed(4)};
  vec2 o = horizonEye.xz;
  vec2 cell = floor(o / CELL_M);
  vec2 stp = vec2(dir.x < 0.0 ? -1.0 : 1.0, dir.y < 0.0 ? -1.0 : 1.0);
  vec2 ad = max(abs(dir), vec2(1e-6));
  vec2 tDelta = CELL_M / ad;
  vec2 nxt = (stp * ((cell + max(stp, 0.0)) * CELL_M - o)) / ad;
  vec2 cells = mapSize / CELL_M;
  float start = 0.0, peak = -1e6;
  for (int i = 0; i < ${HORIZON_MARCH}; i++) {
    if (any(lessThan(cell, vec2(0.0))) || any(greaterThanEqual(cell, cells))) break;
    float end = min(min(nxt.x, nxt.y), limit);
    if (end > start) {
      vec4 h = texture2D(tSurface, (cell + 0.5) / cells);
      for (int k = 0; k < 3; k++) {
        float t = mix(start, end, float(k) * 0.5);
        vec2 f = clamp((o + dir * t) / CELL_M - cell, 0.0, 1.0);
        float y = mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
        if (y >= horizonSkip) peak = max(peak, (y - horizonEye.y) / max(t, 0.001));
      }
    }
    if (end >= limit) break;
    start = end;
    if (nxt.x < nxt.y) { cell.x += stp.x; nxt.x += tDelta.x; }
    else { cell.y += stp.y; nxt.y += tDelta.y; }
  }
  return peak;
}

bool blockedByTerrain(vec3 point) {
  vec3 offset = point - horizonEye;
  float d = length(offset.xz);
  // 第 col 欄存的是距離 (col + 1) 格以內的最大仰角。取「離這一點還差一格」處的仰角
  // （不會被這一點自己所在的柱子擋住），並在距離與方向上都連續內插：
  // 只取整數格時，玩家稍微一動，陰影邊緣附近的點就會在相鄰兩格之間來回跳，看起來在抖。
  float col = d * ${HORIZON_STEPS}.0 / horizonRange - 2.0;
  if (col < 0.0) return false;
  float col0 = floor(col);
  float row = fract(atan(offset.z, offset.x) / 6.283185307 + 1.0) * ${HORIZON_ANGLES}.0 - 0.5;
  float row0 = floor(row);
  vec2 u = (vec2(col0, min(col0 + 1.0, ${HORIZON_STEPS - 1}.0)) + 0.5) / ${HORIZON_STEPS}.0;
  vec2 v = (mod(vec2(row0, row0 + 1.0), ${HORIZON_ANGLES}.0) + 0.5) / ${HORIZON_ANGLES}.0;
  // 沒有遮擋物的方向存的是極小值，先夾到「剛好擋不住這一點」附近再內插，邊緣才不會偏向一邊
  float own = offset.y / d - 1.0;
  float s00 = max(texture2D(tHorizon, vec2(u.x, v.x)).r, own);
  float s10 = max(texture2D(tHorizon, vec2(u.y, v.x)).r, own);
  float s01 = max(texture2D(tHorizon, vec2(u.x, v.y)).r, own);
  float s11 = max(texture2D(tHorizon, vec2(u.y, v.y)).r, own);
  float need = (offset.y + 0.025) / d;
  float lo = min(min(s00, s10), min(s01, s11)), hi = max(max(s00, s10), max(s01, s11));
  if (need >= hi) return false;
  if (need < lo) return true;
  // 相鄰取樣的結果不一致：這一點在陰影邊緣上，沿它自己的方向精確計算
  return need < exactPeak(offset.xz / d, d - horizonRange / ${HORIZON_STEPS}.0);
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
uniform vec2 visOrigin;
uniform float clipOn, clipFootY, clipOnDeck, clipHide, clipMark, clipSeen, outlinePass;
varying vec3 vClipW;
${TERRAIN_HORIZON}
${PLATFORM_SIGHT}
`;
// 腳下的平台決定採樣高度，各部位沿同一張 XZ 視野邊界垂直裁切。
// 描邊那一輪（outlinePass）裡，被標記或看得到的敵人不裁切，輪廓才會沿整個剪影描出。
// 只露出一部分的敵人被樹擋住時，照視野裁切會只剩一小截紅框，甚至完全沒有。
const CLIP_TEST = /* glsl */ `
  if (outlinePass < 0.5 || max(clipMark, clipSeen) < 0.5) {
  if (clipHide > 0.5) discard;
  vec3 footprint = raisedSightPoint(vClipW, clipFootY);
  vec2 clipUv = (vClipW.xz - visOrigin) / ${VIS_SPAN.toFixed(1)};
  float clipVis = clipUv == clamp(clipUv, 0.0, 1.0) ? texture2D(tVisClip, clipUv).r : 0.0;
  if (clipOn > 0.5 && (clipVis < 0.5 || blockedByTerrain(footprint))) discard;
  if ((clipOn > 0.5 || clipOnDeck > 0.5) && blockedBySlab(footprint)) discard;
  }
`;
// 描邊那一輪的顏色不是拿來看的：紅色通道記錄這個像素是不是被標記的敵人
const CLIP_TAIL = '  if (outlinePass > 0.5) gl_FragColor = vec4(clipMark, 0.0, 0.0, 1.0);\n';

/** 在材質的著色器裡加上可視圖裁切；uniforms 需含 clipOn */
function injectClip(mat, clipShared, uniforms, source = null) {
  // 合併角色的材質自己也改過著色器，先套用它的再加裁切
  const own = source && Object.hasOwn(source, 'onBeforeCompile') ? source : null;
  mat.defines = { ...mat.defines, SIGHT_SLABS: clipShared.slabMin.value.length };
  mat.onBeforeCompile = (shader) => {
    own?.onBeforeCompile(shader);
    Object.assign(shader.uniforms, clipShared, uniforms);
    shader.vertexShader = 'varying vec3 vClipW;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\n  vClipW = (modelMatrix * vec4(transformed, 1.0)).xyz;',
    );
    const body = shader.fragmentShader.replace('void main() {', 'void main() {\n' + CLIP_TEST);
    const end = body.lastIndexOf('}');
    shader.fragmentShader = CLIP_HEAD + body.slice(0, end) + CLIP_TAIL + body.slice(end);
  };
  const key = own ? `visclip ${own.customProgramCacheKey()}` : 'visclip';
  mat.customProgramCacheKey = () => key;
  return mat;
}

/**
 * 讓 root 底下所有網格只畫出可視圖內的部分：材質換成裁切版本（每個 root 自己一份，
 * 才能單獨開關），陰影也用裁切過的深度材質，看不到的部分不會投出影子。
 * outline(on)：要不要描紅色輪廓。setFootHeight(y, onDeck)：設定整個模型共用的腳下高度。
 * modelBounds(out)：只量角色模型與裝備的範圍。
 */
export function makeVisClip(root, vision) {
  const shared = vision.clipUniforms;
  const uniforms = { clipOn: { value: 1 }, clipFootY: { value: 0 }, clipOnDeck: { value: 0 }, clipHide: { value: 0 }, clipMark: { value: 0 }, clipSeen: { value: 0 } };
  const { clipOn, clipFootY, clipOnDeck, clipHide, clipMark, clipSeen } = uniforms;
  const mats = new Map();
  const depth = injectClip(new THREE.MeshDepthMaterial(), shared, uniforms);
  const skinDepth = injectClip(new THREE.MeshDepthMaterial(), shared, uniforms); // 骨架網格分開用，同一個材質輪流畫兩種網格會一直重新檢查
  const meshes = new Map();
  const covers = new Set(); // 合併後的骨架網格（chibiMerge.js）
  let outlined = false;
  const setLayers = () => {
    for (const o of [...meshes.keys(), ...covers]) {
      if (o.userData.mergedOut) continue; // 已經由合併後的網格代替
      if (outlined) o.layers.enable(OUTLINE_LAYER);
      else o.layers.disable(OUTLINE_LAYER);
    }
  };
  const clipped = (source) => {
    let m = mats.get(source);
    if (!m) {
      m = injectClip(source.clone(), shared, uniforms, source);
      delete m.userData.shared; // 複製品是這個 root 自己的，戰局結束要釋放
      mats.set(source, m);
    }
    return m;
  };
  const track = (...parts) => {
    for (const part of parts) part?.traverse((o) => {
      if (!o.isMesh || meshes.get(o) === o.material) return;
      const m = clipped(o.material);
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
    /** 合併後的網格代替原本的零件來畫。零件仍留在清單裡，modelBounds 照零件量範圍 */
    cover(parts) {
      for (const o of parts) {
        o.material = clipped(o.material);
        o.customDepthMaterial = skinDepth;
        covers.add(o);
      }
      setLayers();
    },
    uncover(parts) {
      for (const o of parts) covers.delete(o);
      setLayers();
    },
    setFootHeight(y, onDeck) {
      clipFootY.value = y;
      clipOnDeck.value = onDeck ? 1 : 0;
    },
    modelBounds(out) {
      root.updateWorldMatrix(true, true);
      placeMergedParts(root);
      out.makeEmpty();
      for (const o of meshes.keys()) {
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        out.union(partBounds.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
      }
      return out;
    },
    get on() { return clipOn.value === 1; },
    set(on) { clipOn.value = on ? 1 : 0; },
    outline(on) { outlined = !!on; setLayers(); },
    /** 身體完全不畫（視野外但被標記，只剩紅色輪廓） */
    hide(on) { clipHide.value = on ? 1 : 0; },
    /** 被標記（探知、探測箭、殘影）：不管看不看得到，整個剪影都描紅光 */
    mark(on) { clipMark.value = on ? 1 : 0; },
    /** 看得到（只露出一部分也算）：被東西擋住的部分描出完整輪廓 */
    seen(on) { clipSeen.value = on ? 1 : 0; },
    get marked() { return clipMark.value === 1; },
    dispose() { for (const m of mats.values()) m.dispose(); depth.dispose(); skinDepth.dispose(); },
  };
}

/**
 * 視野遮罩：
 * 1. 從玩家向四周發射射線，得到「可視多邊形」
 * 2. 由正上方把多邊形畫進一張可視圖（白 = 看得到）
 * 3. 合成時用深度還原每個像素的世界座標，查可視圖，看不到的地方疊一層暗色
 */
export class Vision {
  constructor(renderer, world, scene) {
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
    this.horizonSkip = { value: 0 };
    const horizonUniforms = {
      tSurface: { value: this.surfaceTexture },
      mapSize: { value: new THREE.Vector2(this.mapW, this.mapH) },
      horizonSkip: this.horizonSkip,
      tHorizon: { value: this.horizonTexture },
      horizonEye: { value: this.horizonEye },
      horizonRange: this.horizonRange,
    };

    // ---- 可視圖 ----
    this.visRT = new THREE.WebGLRenderTarget(VIS_RES, VIS_RES, { depthBuffer: false });
    this.visOrigin = new THREE.Vector2();
    this.clipUniforms = {
      ...slabUniforms, ...horizonUniforms,
      tVisClip: { value: this.visRT.texture },
      visOrigin: { value: this.visOrigin },
      outlinePass: { value: 0 },
    };
    this.visScene = new THREE.Scene();
    this.visScene.background = new THREE.Color(0x000000);
    // 正交相機：x = 世界 X，y = 世界 Z；範圍跟著玩家（見 moveVisWindow）
    this.visCam = new THREE.OrthographicCamera(0, VIS_SPAN, VIS_SPAN, 0, -1, 1);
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
    this.wallQuads = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL, CELL), wallMat, Math.min(MAX_LIT_WALLS, world.W * world.H));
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
    // ---- 擋住玩家而被挖開的牆與山：只畫挖掉的部分，合成時依挖開的程度疊回去 ----
    this.cutaway = new Cutaway(scene, world, horizonUniforms);
    this.ghostRT = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(1, 1),
    });
    this.resize();

    // ---- 合成 ----
    this.lampMap = makeLampMap(world);
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: {
        ...slabUniforms,
        ...horizonUniforms,
        ...this.cutaway.uniforms,
        tGhost: { value: this.ghostRT.texture },
        tGhostDepth: { value: this.ghostRT.depthTexture },
        ghostOn: { value: 0 },
        tColor: { value: this.sceneRT.texture },
        tDepth: { value: this.sceneRT.depthTexture },
        tVis: { value: this.visRT.texture },
        visOrigin: { value: this.visOrigin },
        tEnemyDepth: { value: this.outlineRT.depthTexture },
        tEnemyMark: { value: this.outlineRT.texture },
        screenTexel: { value: new THREE.Vector2(1, 1) },
        camNear: { value: 0.5 },
        camFar: { value: 200 },
        outlineOn: { value: 0 },
        outlineColor: { value: new THREE.Color(OUTLINE_COLOR) },
        projInv: { value: new THREE.Matrix4() },
        viewInv: { value: new THREE.Matrix4() },
        darkness: { value: DARKNESS },
        tLamps: { value: this.lampMap },
        lampPower: { value: 0 },
        lampSize: { value: new THREE.Vector2(this.mapW, this.mapH) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      defines: { OUTLINE_PX: '2.0', SIGHT_SLABS: slabs.length },
      fragmentShader: /* glsl */ `
        uniform sampler2D tColor, tDepth, tVis, tEnemyDepth, tEnemyMark, tGhost, tGhostDepth;
        uniform mat4 projInv, viewInv;
        uniform vec2 visOrigin, screenTexel;
        uniform float darkness, camNear, camFar, outlineOn, ghostOn;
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
        // 這個像素要不要算進紅色輪廓：被標記的敵人，或敵人被別的東西擋住（敵人深度比場景深度遠）
        float hidden(vec2 uv) {
          float e = texture2D(tEnemyDepth, uv).x;
          if (e >= 1.0) return 0.0;
          if (texture2D(tEnemyMark, uv).r > 0.5) return 1.0;
          // 變半透明的牆與樹冠不在場景深度裡，要另外比
          float front = texture2D(tDepth, uv).x;
          if (ghostOn > 0.5) front = min(front, texture2D(tGhostDepth, uv).x);
          return linearZ(e) > linearZ(front) + 0.25 ? 1.0 : 0.0;
        }
        vec3 worldAt(vec2 uv, float depth) {
          vec4 v = projInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
          return (viewInv * (v / v.w)).xyz;
        }
        // 這個表面點看不看得到（1 = 看得到，0 = 在視野陰影裡）
        float visibility(vec3 wp, vec3 normal, float depth) {
          float vis = 0.0;
          vec2 uv = (wp.xz - visOrigin) / ${VIS_SPAN.toFixed(1)};
          // 5 點取樣讓邊緣柔和
          vec2 o = vec2(${(VIS_BLUR / VIS_SPAN).toFixed(6)});
          if (uv == clamp(uv, 0.0, 1.0)) vis = texture2D(tVis, uv).r * 0.4
              + texture2D(tVis, uv + vec2(o.x, 0.0)).r * 0.15
              + texture2D(tVis, uv - vec2(o.x, 0.0)).r * 0.15
              + texture2D(tVis, uv + vec2(0.0, o.y)).r * 0.15
              + texture2D(tVis, uv - vec2(0.0, o.y)).r * 0.15;
          if (vis <= 0.0) return 0.0; // 已經在陰影裡，不必再查地形與樓板（這兩項很貴）
          // 樓板陰影依每個像素的位置變暗，角色輪廓仍由垂直視野遮罩裁切。
          vec3 samplePoint = surfaceSightPoint(wp, normal);
          if (blockedByTerrain(samplePoint) || blockedBySlab(samplePoint)) {
            // 敵人的模型已用腳下高度裁切，場景遮罩不再沿角色高度重新分配陰影。
            float enemy = outlineOn > 0.5 ? texture2D(tEnemyDepth, vUv).x : 1.0;
            if (enemy >= 1.0 || abs(linearZ(enemy) - linearZ(depth)) > 0.02) vis = 0.0;
          }
          return vis;
        }
        ${LAMP_GLSL}
        void main() {
          vec4 col = texture2D(tColor, vUv);
          float depth = texture2D(tDepth, vUv).x;
          vec3 wp = worldAt(vUv, depth);
          vec3 normal = cross(dFdx(wp), dFdy(wp));
          float ghostDepth = ghostOn > 0.5 ? texture2D(tGhostDepth, vUv).x : 1.0;
          vec3 ghostPoint = worldAt(vUv, ghostDepth);
          vec3 ghostNormal = cross(dFdx(ghostPoint), dFdy(ghostPoint));
          float vis = depth < 1.0 ? visibility(wp, normal, depth) : 1.0;
          if (depth < 1.0) col.rgb *= lampLight(wp);
          col.rgb *= mix(1.0 - darkness, 1.0, vis);
          if (ghostDepth < 1.0 && ghostDepth < depth) {
            vec4 cut = texture2D(tGhost, vUv); // a = 挖開的程度（見 cutaway.js）
            vec3 ghost = cut.rgb * lampLight(ghostPoint) * mix(1.0 - darkness, 1.0, visibility(ghostPoint, ghostNormal, ghostDepth));
            col.rgb = mix(col.rgb, ghost, mix(1.0, ${CUTAWAY.opacity.toFixed(3)}, cut.a));
          }
          // 紅色輪廓：本身要描、而且旁邊有不用描的像素。畫在半透明的牆之後，才不會被沖淡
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
    const { sightEye, slabMin, slabMax, darkness, tHorizon, horizonEye, horizonRange, tSurface, mapSize, horizonSkip } = this.quadMat.uniforms;
    for (const { deck, materials } of this.world.deckMeshes) {
      const deckY = { value: deck.height };
      for (const material of materials) {
        material.defines = { ...material.defines, SIGHT_SLABS: slabMin.value.length };
        material.onBeforeCompile = (shader) => {
          Object.assign(shader.uniforms, { sightEye, slabMin, slabMax, darkness, tHorizon, horizonEye, horizonRange, tSurface, mapSize, horizonSkip, deckY });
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

  /** 演出的景深：{ distance 對焦距離（公尺）, blur 最大模糊半徑（畫面高度的比例）}，null = 關閉 */
  setFocus(focus) { this.focus = focus; }

  /** 路燈照亮周圍的強度，0 = 不亮 */
  setLamps(power) { this.quadMat.uniforms.lampPower.value = this.lampMap ? power : 0; }

  /** 演出時取消視野外的暗色 */
  setLit(on) { this.quadMat.uniforms.darkness.value = on ? 0 : DARKNESS; }

  resize() {
    const pr = this.renderer.getPixelRatio();
    const w = Math.max(1, Math.floor(innerWidth * pr)), h = Math.max(1, Math.floor(innerHeight * pr));
    for (const target of [this.sceneRT, this.outlineRT, this.ghostRT]) {
      target.setSize(w, h);
      // 立刻重建。輪廓與半透明那兩張不是每幀都畫，合成時先讀到還沒重建的深度圖，之後就再也畫不進去（牆與樹整個消失）
      this.renderer.initRenderTarget(target);
    }
  }

  /**
   * 找出所有遮擋格的頂點（每個視線高度各算一次）。
   * 對每個頂點兩側各射一條線：任何部分可見的牆面，其可見區段的端點
   * 不是牆面自己的頂點，就是遮擋物的牆角，因此一定會被至少一條射線打到。
   */
  findCorners() {
    if (this.corners) return this.corners;
    const w = this.world;
    const g = w.sightOpaque;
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

  /** 遮擋格改變後（開門）：牆角重算，下一次 update 立即套用 */
  invalidate() {
    this.corners = null;
    this.firstUpdate = true;
  }

  /** 記錄每個方向與距離前方最高的地形仰角，供場景和角色共用。比腳下高不到 SIGHT_LEVELS 層的地形不算（見 sightSkipTop）。 */
  rebuildHorizon(origin) {
    const w = this.world, m = w.map;
    const x = origin.x, z = origin.z, eye = origin.y + 1;
    const skip = (this.horizonSkip.value = sightSkipTop(origin.y));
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
          if (y >= skip) peak = Math.max(peak, (y - eye) / Math.max(d, 0.001));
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

  /** 可視圖的範圍移到玩家周圍，對齊整數像素（同一個世界位置永遠落在同一個像素格上） */
  moveVisWindow(x, z) {
    const snap = (v) => Math.round((v - VIS_SPAN / 2) / VIS_TEXEL) * VIS_TEXEL;
    const ox = snap(x), oz = snap(z);
    if (ox === this.visOrigin.x && oz === this.visOrigin.y) return;
    this.visOrigin.set(ox, oz);
    Object.assign(this.visCam, { left: ox, right: ox + VIS_SPAN, bottom: oz, top: oz + VIS_SPAN });
    this.visCam.updateProjectionMatrix();
  }

  /** 依玩家位置重算可視多邊形與被看到的牆 */
  rebuildFan(origin) {
    const w = this.world;
    const ox = origin.x, oz = origin.z;
    this.moveVisWindow(ox, oz);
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
      let d = w.opaqueDist(ox, oz, dx, dz, view, true);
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
    const elapsed = dt;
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
    // 可視多邊形每幀都可以重算（便宜）；地形仰角表較貴，限制頻率
    const hx = origin.x - this.horizonEye.x, hz = origin.z - this.horizonEye.z;
    const horizonDue = this.firstUpdate || (this.maskTime + 1e-6 >= MASK_INTERVAL &&
      (hx * hx + hz * hz >= MASK_STEP * MASK_STEP ||
        Math.abs(this.sightEye.y - this.horizonEye.y) >= MASK_STEP ||
        Math.abs(Math.max(s.base, s.far) - this.horizonRange.value) > SIGHT_EPS));
    if (this.firstUpdate || sightChanged || horizonDue || dx * dx + dz * dz >= FAN_STEP * FAN_STEP) {
      this.maskOrigin.set(origin.x, origin.z);
      if (horizonDue) {
        this.rebuildHorizon(origin);
        this.maskTime = 0;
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
      if (q === MAX_LIT_WALLS) continue;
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

  render(scene, camera, outline = false) {
    const r = this.renderer;
    if (this.maskDirty) {
      r.setRenderTarget(this.visRT);
      r.render(this.visScene, this.visCam);
      this.maskDirty = false;
    }
    const cut = this.cutaway;
    cut.uniforms.cutEye.value.copy(camera.position);
    r.setRenderTarget(this.sceneRT);
    r.render(scene, camera);
    const u = this.quadMat.uniforms;
    u.ghostOn.value = cut.active ? 1 : 0;
    if (cut.active) {
      const bg = scene.background, mask = camera.layers.mask, auto = scene.matrixWorldAutoUpdate;
      scene.background = null;
      scene.matrixWorldAutoUpdate = false; // 主場景剛更新過
      camera.layers.set(CUT_LAYER);
      cut.pass.value = 1;
      r.setRenderTarget(this.ghostRT);
      r.clear();
      r.render(scene, camera);
      cut.pass.value = 0;
      scene.background = bg;
      scene.matrixWorldAutoUpdate = auto;
      camera.layers.mask = mask;
    }
    if (outline) {
      // 只畫敵人：關掉背景，將受視野裁切後的深度寫進 outlineRT。
      const bg = scene.background, mat = scene.overrideMaterial, mask = camera.layers.mask;
      // 使用敵人自己的材質，讓輪廓依各自的腳下高度裁切。
      scene.background = null; scene.overrideMaterial = null;
      camera.layers.set(OUTLINE_LAYER);
      r.setRenderTarget(this.outlineRT);
      r.clear();
      this.clipUniforms.outlinePass.value = 1;
      r.render(scene, camera);
      this.clipUniforms.outlinePass.value = 0;
      scene.background = bg; scene.overrideMaterial = mat;
      camera.layers.mask = mask;
    }
    u.tColor.value = this.focus ? (this.depthFocus ??= new DepthFocus(r)).render(this.sceneRT, camera, this.focus) : this.sceneRT.texture;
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
    this.depthFocus?.dispose();
    this.sceneRT.depthTexture.dispose();
    this.outlineRT.dispose();
    this.outlineRT.depthTexture.dispose();
    this.ghostRT.dispose();
    this.ghostRT.depthTexture.dispose();
    this.cutaway.dispose();
    this.quadMat.dispose();
    this.lampMap?.dispose();
    this.quad.geometry.dispose();
    this.fan.geometry.dispose();
    this.fan.material.dispose();
    this.wallQuads.dispose();
    this.wallQuads.geometry.dispose();
    this.wallQuads.material.dispose();
  }
}
