import * as THREE from 'three';
import { CUTAWAY } from '../config.js';

/**
 * 擋住玩家的牆與山變半透明（純畫面，不影響視線、子彈與敵人顯示）。
 *
 * 作法：玩家身體被擋住時，附近的牆與山換成「挖洞」材質，主場景不畫洞裡的部分，
 * 所以後面的地板照常寫入顏色與深度，視野陰影也照地板計算。
 * 被挖掉的部分另外畫進一張圖（vision.js 的 ghostRT），合成時依挖開的程度（寫在 alpha）半透明疊回去，邊緣漸漸變回實心。
 */
export const CUT_LAYER = 3;

/** 會變半透明的網格（名稱見 mapArt.js）→ 比腳下高多少公尺以上才挖。地面要高一點，旁邊一層高的台階才不會被挖 */
const TARGETS = { walls: 0.1, wallCaps: 0.1, cliffs: 0.1, rockCliffs: 0.1, mountains: 0.1, mountainTops: 0.1, ground: 1 };
const REACH = 16;      // 玩家周圍幾公尺內的網格要換材質（最高的山擋得到的距離）
const REFRESH = 1;     // 玩家移動超過這麼多公尺才重新挑選網格
const PROBES = [[0, 0.3], [-0.4, 0.3], [0.4, 0.3], [0, 1.1]]; // 身體取樣點 [左右, 離地高度]，任一點被擋住就啟動

/** 洞的濃度：0 = 不挖，1 = 完全挖開。洞是玩家腳下平面上的一個柔邊圓，只挖玩家靠鏡頭那一側的東西 */
const CUT_FADE = /* glsl */ `
uniform vec3 cutEye, cutFoot;
uniform vec2 cutSide;
uniform float cutStrength;
vec3 cutGround(vec3 p) {
  vec3 ray = p - cutEye;
  return p + ray * ((cutFoot.y + 0.06 - p.y) / min(ray.y, -0.001));
}
float cutFade(vec3 p) {
  float r = distance(cutGround(p).xz, cutFoot.xz);
  return cutStrength * smoothstep(0.1, 0.5, dot(p.xz - cutFoot.xz, cutSide))
    * (1.0 - smoothstep(${CUTAWAY.inner.toFixed(2)}, ${CUTAWAY.outer.toFixed(2)}, r));
}
`;

const CUT_HEAD = /* glsl */ `
varying vec3 vCutW;
uniform sampler2D tSurface;
uniform vec2 mapSize;
uniform float cutPass, cutLow;
${CUT_FADE}
// 沿鏡頭方向穿過這個表面之後，會不會再進到空中（0～1，剛露出一點空間時漸漸變大，邊界才不會是一條硬線）。
// 不會的話，後面是山體內部或牆腳，挖開只會看到一片空洞，所以保留原樣。
float cutOpens(vec3 p) {
  vec3 g = cutGround(p);
  float air = 0.0;
  for (int i = 0; i < 14; i++) {
    vec3 q = mix(g, p, float(i) / 14.0);
    vec2 uv = q.xz / mapSize;
    if (uv != clamp(uv, 0.0, 0.9999)) continue;
    vec2 cells = vec2(textureSize(tSurface, 0));
    vec2 cell = floor(uv * cells);
    vec4 h = texelFetch(tSurface, ivec2(cell), 0);
    vec2 f = uv * cells - cell;
    air = max(air, q.y - mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y));
  }
  return smoothstep(0.04, ${CUTAWAY.openFade.toFixed(2)}, air);
}
`;
const CUT_TEST = /* glsl */ `
  float cutAmount = cutStrength > 0.0 && vCutW.y > cutFoot.y + cutLow ? cutFade(vCutW) : 0.0;
  if (cutAmount > 0.004) cutAmount *= cutOpens(vCutW);
  if ((cutAmount > 0.004) != (cutPass > 0.5)) discard;
`;
const CUT_TAIL = '  if (cutPass > 0.5) gl_FragColor.a = cutAmount;\n';

export class Cutaway {
  constructor(scene, world, surfaceUniforms) {
    this.world = world;
    this.strength = 0;
    this.footReady = false;
    this.uniforms = {
      cutEye: { value: new THREE.Vector3() },
      cutFoot: { value: new THREE.Vector3() },
      cutSide: { value: new THREE.Vector2(0, 1) }, // 玩家往鏡頭的水平方向
      cutStrength: { value: 0 },
    };
    this.pass = { value: 0 };
    this.shared = { ...this.uniforms, cutPass: this.pass, tSurface: surfaceUniforms.tSurface, mapSize: surfaceUniforms.mapSize };
    this.picked = new THREE.Vector2(Infinity, Infinity);
    this.parts = [];
    const materials = new Map();
    const sphere = new THREE.Sphere();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh || !(o.name in TARGETS)) return;
      if (!materials.has(o.material)) materials.set(o.material, this.cutMaterial(o.material, TARGETS[o.name]));
      if (o.isInstancedMesh) { o.computeBoundingSphere(); sphere.copy(o.boundingSphere); }
      else { o.geometry.computeBoundingSphere(); sphere.copy(o.geometry.boundingSphere); }
      sphere.applyMatrix4(o.matrixWorld);
      this.parts.push({ mesh: o, solid: o.material, cut: materials.get(o.material), x: sphere.center.x, z: sphere.center.z, r: sphere.radius, on: false });
    });
    this.materials = [...materials.values()];
  }

  get active() { return this.strength > 0; }

  cutMaterial(source, low) {
    const material = source.clone();
    const own = Object.hasOwn(source, 'onBeforeCompile') ? source : null; // 地面自己也改過著色器，先套用它的再加挖洞
    material.onBeforeCompile = (shader) => {
      own?.onBeforeCompile(shader);
      Object.assign(shader.uniforms, this.shared, { cutLow: { value: low } });
      shader.vertexShader = 'varying vec3 vCutW;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
  vec4 cutW = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    cutW = instanceMatrix * cutW;
  #endif
  vCutW = (modelMatrix * cutW).xyz;`);
      const body = shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${CUT_TEST}`);
      const end = body.lastIndexOf('}');
      shader.fragmentShader = CUT_HEAD + body.slice(0, end) + CUT_TAIL + body.slice(end);
    };
    const key = own ? `cutaway ${own.customProgramCacheKey()}` : 'cutaway';
    material.customProgramCacheKey = () => key;
    return material;
  }

  /** 從身體往鏡頭看，有沒有牆或山擋著 */
  hides(pos, camera) {
    const c = camera.position, toward = this.uniforms.cutSide.value;
    return PROBES.some(([side, up]) => {
      const x = pos.x + side * toward.y, y = pos.y + up, z = pos.z - side * toward.x;
      const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
      if (d < 1e-3) return false; // 鏡頭在正上方
      return this.world.terrainDist(x, y, z, dx / d, (c.y - y) / d, dz / d, d) < d - 1e-6;
    });
  }

  /** yaw：鏡頭的水平角度（cameraRig.js） */
  update(pos, dt, camera, yaw) {
    this.uniforms.cutSide.value.set(Math.sin(yaw), Math.cos(yaw));
    const foot = this.uniforms.cutFoot.value;
    const on = this.hides(pos, camera);
    this.strength = on ? Math.min(1, this.strength + dt / CUTAWAY.fadeIn) : Math.max(0, this.strength - dt / CUTAWAY.fadeOut);
    this.uniforms.cutStrength.value = this.strength;
    // 高度平滑跟上，翻越或走樓梯時洞的邊緣才不會跳
    const y = this.footReady ? foot.y + (pos.y - foot.y) * (1 - Math.exp(-dt * 12)) : pos.y;
    foot.set(pos.x, y, pos.z);
    this.footReady = true;
    if (!this.active) {
      if (this.picked.x !== Infinity) { this.picked.set(Infinity, Infinity); this.select(() => false); }
    } else if (Math.hypot(pos.x - this.picked.x, pos.z - this.picked.y) > REFRESH) {
      this.picked.set(pos.x, pos.z);
      this.select((p) => Math.hypot(p.x - pos.x, p.z - pos.z) < p.r + REACH);
    }
  }

  select(test) {
    for (const p of this.parts) {
      const on = test(p);
      if (on === p.on) continue;
      p.on = on;
      p.mesh.material = on ? p.cut : p.solid;
      if (on) p.mesh.layers.enable(CUT_LAYER); else p.mesh.layers.disable(CUT_LAYER);
    }
  }

  /** 開場預編譯：fn 執行期間，全部網格都用挖洞材質 */
  prewarm(fn) {
    this.strength = this.uniforms.cutStrength.value = 1;
    this.select(() => true);
    try { fn(); } finally {
      this.strength = this.uniforms.cutStrength.value = 0;
      this.picked.set(Infinity, Infinity);
      this.select(() => false);
    }
  }

  dispose() {
    for (const material of this.materials) material.dispose();
  }
}
