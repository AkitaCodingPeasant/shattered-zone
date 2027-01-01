import * as THREE from 'three';
import { CUTAWAY } from '../config.js';

/**
 * 擋住玩家的牆、山與密林變半透明（純畫面，不影響視線、子彈與敵人顯示）。
 *
 * 作法：玩家身體被擋住時，附近的牆、山與密林換成「挖洞」材質，主場景不畫洞裡的部分，
 * 所以後面的地板照常寫入顏色與深度，視野陰影也照地板計算。
 * 被挖掉的部分另外畫進一張圖（vision.js 的 ghostRT），合成時依挖開的程度（寫在 alpha）半透明疊回去，邊緣漸漸變回實心。
 */
export const CUT_LAYER = 3;

/**
 * 會變半透明的網格（名稱見 mapArt.js）
 * low：比腳下高多少公尺以上才挖。地面要高一點，旁邊一層高的台階才不會被挖
 * near：從玩家往鏡頭多少公尺開始挖。樹冠會伸到玩家頭上，所以從身後一點就開始
 */
const SOLID = { low: 0.1, near: 0.1 }, FOREST = { low: 0.1, near: -0.8 };
const TRUNK = { low: 0.5, near: -0.8 }; // 樹幹留下半公尺，樹淡掉時靠它看出哪裡擋路
const TARGETS = {
  walls: SOLID, wallCaps: SOLID, cliffs: SOLID, rockCliffs: SOLID, mountains: SOLID, mountainTops: SOLID,
  ground: { low: 1, near: 0.1 }, forest: FOREST, forestTrunks: TRUNK,
};
const CROWN_RADIUS = 0.83; // 樹冠是多面體，判定遮擋用的球取內切與外接之間（乘上樹冠大小）
const CROWN_BUCKET = 6;    // 樹冠依位置分區，每區幾公尺；只檢查玩家周圍兩區
const REACH = 16;      // 玩家周圍幾公尺內的網格要換材質（最高的山擋得到的距離）
const REFRESH = 1;     // 玩家移動超過這麼多公尺才重新挑選網格
const PROBES = [[0, 0.3], [-0.4, 0.3], [0.4, 0.3], [0, 1.1]]; // 身體取樣點 [左右, 離地高度]，任一點被擋住就啟動

/** 洞的濃度：0 = 不挖，1 = 完全挖開。洞是玩家腳下平面上的一個柔邊圓，只挖玩家靠鏡頭那一側的東西 */
const CUT_FADE = /* glsl */ `
uniform vec3 cutEye, cutFoot;
uniform vec2 cutSide;
uniform float cutStrength, cutNear;
vec3 cutGround(vec3 p) {
  vec3 ray = p - cutEye;
  return p + ray * ((cutFoot.y + 0.06 - p.y) / min(ray.y, -0.001));
}
float cutFade(vec3 p) {
  float r = distance(cutGround(p).xz, cutFoot.xz);
  return cutStrength * smoothstep(cutNear, cutNear + 0.4, dot(p.xz - cutFoot.xz, cutSide))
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
    this.crowns = new Map(); // 樹冠分區 → [x, y, z, 水平半徑, 垂直半徑]
    const materials = new Map();
    const sphere = new THREE.Sphere();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!o.isMesh || !(o.name in TARGETS)) return;
      if (o.name === 'forest') this.addCrowns(o);
      if (!materials.has(o.material)) materials.set(o.material, this.cutMaterial(o.material, TARGETS[o.name]));
      if (o.isInstancedMesh) { o.computeBoundingSphere(); sphere.copy(o.boundingSphere); }
      else { o.geometry.computeBoundingSphere(); sphere.copy(o.geometry.boundingSphere); }
      sphere.applyMatrix4(o.matrixWorld);
      this.parts.push({ mesh: o, solid: o.material, cut: materials.get(o.material), x: sphere.center.x, z: sphere.center.z, r: sphere.radius, on: false });
    });
    this.materials = [...materials.values()];
  }

  get active() { return this.strength > 0; }

  cutMaterial(source, { low, near }) {
    const material = source.clone();
    const own = Object.hasOwn(source, 'onBeforeCompile') ? source : null; // 地面自己也改過著色器，先套用它的再加挖洞
    material.onBeforeCompile = (shader) => {
      own?.onBeforeCompile(shader);
      Object.assign(shader.uniforms, this.shared, { cutLow: { value: low }, cutNear: { value: near } });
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

  addCrowns(mesh) {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let n = 0; n < mesh.count; n++) {
      mesh.getMatrixAt(n, m);
      m.decompose(p, q, s);
      const key = `${Math.floor(p.x / CROWN_BUCKET)},${Math.floor(p.z / CROWN_BUCKET)}`;
      if (!this.crowns.has(key)) this.crowns.set(key, []);
      this.crowns.get(key).push([p.x, p.y, p.z, s.x * CROWN_RADIUS, s.y * CROWN_RADIUS]);
    }
  }

  /** 玩家附近的樹冠，換區才重新收集 */
  crownsNear(pos) {
    const bx = Math.floor(pos.x / CROWN_BUCKET), bz = Math.floor(pos.z / CROWN_BUCKET), key = `${bx},${bz}`;
    if (this.nearKey === key) return this.near;
    this.nearKey = key;
    this.near = [];
    for (let z = bz - 2; z <= bz + 2; z++) for (let x = bx - 2; x <= bx + 2; x++) this.near.push(...this.crowns.get(`${x},${z}`) ?? []);
    return this.near;
  }

  /** 從身體往鏡頭看，有沒有牆、山或樹冠擋著 */
  hides(pos, camera) {
    const crowns = this.crownsNear(pos);
    const c = camera.position, toward = this.uniforms.cutSide.value;
    return PROBES.some(([side, up]) => {
      const x = pos.x + side * toward.y, y = pos.y + up, z = pos.z - side * toward.x;
      const dx = c.x - x, dz = c.z - z, d = Math.hypot(dx, dz);
      if (d < 1e-3) return false; // 鏡頭在正上方
      if (this.world.terrainDist(x, y, z, dx / d, (c.y - y) / d, dz / d, d) < d - 1e-6) return true;
      return crowns.some(([cx, cy, cz, r, ry]) => {
        // 垂直方向換算成球，再看線段離球心多近
        const k = r / ry, ax = cx - x, ay = (cy - y) * k, az = cz - z, vy = (c.y - y) * k;
        const t = Math.min(1, Math.max(0, (ax * dx + ay * vy + az * dz) / (dx * dx + vy * vy + dz * dz)));
        return (ax - dx * t) ** 2 + (ay - vy * t) ** 2 + (az - dz * t) ** 2 < r * r;
      });
    });
  }

  /** yaw：鏡頭的水平角度（cameraRig.js）；allow：false = 牆一律維持實心（局內演出的 solid） */
  update(pos, dt, camera, yaw, allow = true) {
    this.uniforms.cutSide.value.set(Math.sin(yaw), Math.cos(yaw));
    const foot = this.uniforms.cutFoot.value;
    const on = allow && this.hides(pos, camera);
    this.strength = !allow ? 0 : on ? Math.min(1, this.strength + dt / CUTAWAY.fadeIn) : Math.max(0, this.strength - dt / CUTAWAY.fadeOut);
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

  /** 開場預編譯：fn 執行期間，全部網格都用挖洞材質，高台都是半透明 */
  prewarm(fn) {
    this.strength = this.uniforms.cutStrength.value = 1;
    this.select(() => true);
    try { this.world.prewarmDecks(fn); } finally {
      this.strength = this.uniforms.cutStrength.value = 0;
      this.picked.set(Infinity, Infinity);
      this.select(() => false);
    }
  }

  dispose() {
    for (const material of this.materials) material.dispose();
  }
}
