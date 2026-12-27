import * as THREE from 'three';
import { WALL_STYLE } from '../data/terrain.js';
import { TILE, M, fillAll, tone, stone, courses, planks, detailTexture } from './groundArt.js';

/**
 * 牆面材質：每種建築一張細節貼圖，全部放在同一個貼圖陣列。牆是每格一個方塊的實例網格，
 * 著色器依方塊所在的格子查牆的種類，並用世界座標貼圖，磚縫才會跨格連續。
 * 貼圖接近白色，實際顏色由 mapArt.js 的 WALL_COLORS 決定。
 */
const BASE = [206, 203, 198];
const AVERAGES = Object.fromEntries(['fort', 'stone', 'timber', 'armory', 'ruin'].map((name) => [name, [190, 190, 189]])); // 各張的平均色，偏灰才不會改變 WALL_COLORS 的色調

/** 錯縫的石塊；h 是每排高度，一張貼圖（TILE 公尺）要剛好放整數排 */
function blocks(c, random, h, w0, w1, look) {
  fillAll(c, tone(BASE, -0.34));
  courses(random, h * M, w0 * M, w1 * M, (x, y, w, bh) => stone(c, random, x, y, w, bh, BASE, look));
}

const PAINT = {
  fort: (c, random) => blocks(c, random, TILE / 12, 1.0, 1.7, { gap: 1.3, chip: 3, bevel: 0.13, vary: 0.11 }),
  stone: (c, random) => blocks(c, random, TILE / 16, 0.6, 1.15, { gap: 1.2, chip: 3, bevel: 0.11, vary: 0.1 }),
  // 直立的木板
  timber(c, random) {
    c.translate(0, TILE * M);
    c.rotate(-Math.PI / 2);
    planks(c, random, [212, 200, 184], M / 2, 2);
  },
  armory: (c, random) => blocks(c, random, TILE / 10, 1.5, 2.1, { gap: 1.2, chip: 1, bevel: 0.12, vary: 0.06 }),
  ruin: (c, random) => blocks(c, random, TILE / 16, 0.5, 1.2, { gap: 1.8, chip: 8, bevel: 0.13, vary: 0.17 }),
};
const LAYERS = Object.keys(PAINT);
const LAYER_OF = { [WALL_STYLE.outer]: 'fort', [WALL_STYLE.fort]: 'fort', [WALL_STYLE.stone]: 'stone', [WALL_STYLE.timber]: 'timber', [WALL_STYLE.armory]: 'armory', [WALL_STYLE.ruin]: 'ruin' };

let shared = null; // 跨戰局共用

/** 網格要是 1 × 1 × 1 的方塊實例，每個實例的中心在自己的格子裡 */
export function makeWallMaterial(map, cell) {
  shared ??= detailTexture(PAINT, 5003, (name) => AVERAGES[name]);
  const styles = new THREE.DataTexture(Uint8Array.from(map.wallStyle, (s) => Math.max(0, LAYERS.indexOf(LAYER_OF[s]))), map.W, map.H, THREE.RedFormat);
  styles.unpackAlignment = 1;
  styles.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  material.addEventListener('dispose', () => styles.dispose());
  const uniforms = { tWall: { value: shared }, tStyles: { value: styles } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `
      uniform highp sampler2D tStyles;
      varying vec3 vWall; // 貼圖座標、第幾張
      varying float vWallUp;
    ` + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 wallAt = (instanceMatrix * vec4(position, 1.0)).xyz;
      float wallLayer = floor(texelFetch(tStyles, ivec2(floor(instanceMatrix[3].xz / ${cell.toFixed(1)})), 0).r * 255.0 + 0.5);
      vWall = vec3((abs(normal.x) > 0.5 ? wallAt.zy : abs(normal.y) > 0.5 ? wallAt.xz : wallAt.xy) / ${TILE.toFixed(1)}, wallLayer);
      vWallUp = (position.y + 0.5) * length(instanceMatrix[1].xyz);
    `);
    shader.fragmentShader = `
      varying vec3 vWall;
      varying float vWallUp;
      uniform highp sampler2DArray tWall;
    ` + shader.fragmentShader.replace('#include <map_fragment>', `
      diffuseColor.rgb *= texture(tWall, vec3(vWall.xy, floor(vWall.z + 0.5))).rgb;
      diffuseColor.rgb *= mix(0.78, 1.0, smoothstep(0.0, 0.7, vWallUp)); // 牆腳稍暗，跟地面分得開
    `);
  };
  material.customProgramCacheKey = () => 'wall';
  return material;
}

/** 演出裡會炸開的城牆：和地圖上的堡壘牆同一張石面，貼圖座標寫在 skin 屬性（見 fracture.js）；敲開的斷面是素色 */
export function makeBreakableMaterial(color) {
  shared ??= detailTexture(PAINT, 5003, (name) => AVERAGES[name]);
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.92 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tWall = { value: shared };
    shader.vertexShader = 'attribute vec3 skin;\nvarying vec3 vSkin;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkin = skin;');
    shader.fragmentShader = 'varying vec3 vSkin;\nuniform highp sampler2DArray tWall;\n' + shader.fragmentShader.replace('#include <map_fragment>', `
      vec3 face = texture(tWall, vec3(vSkin.xy / ${TILE.toFixed(1)}, ${LAYERS.indexOf('fort').toFixed(1)})).rgb;
      diffuseColor.rgb *= vSkin.z > 0.5 ? face : vec3(0.62, 0.55, 0.5);
    `);
  };
  material.customProgramCacheKey = () => 'breakable-wall';
  return material;
}
