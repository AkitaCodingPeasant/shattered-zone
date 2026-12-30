import * as THREE from 'three';
import { buildMap } from '../data/map.js';
import { buildMapArt, cellHeight, waterHeight } from './mapArt.js';
import { buildPlatformMeshes, platformDecks } from './platforms.js';
import { buildProp } from './propArt.js';
import { makeChibi, poseChibi, poseChibiFeet } from './chibi.js';
import { Factory } from './wallBlast.js';

/**
 * 主選單的背景。每一種回傳 { scene, player, cam, update(t, dt) }，可以再給 sky（跟著鏡頭走）、exposure（曝光）與 dispose()。
 * 座標是該地圖的公尺（一格 1 公尺），改動那一帶的地形時要回來看構圖。cam 是 [位置, 看的點, 視角]，左邊三分之一留給標題與選項。
 */
const flicker = (t, seed) => 1 + 0.1 * Math.sin(t * 9.1 + seed) + 0.07 * Math.sin(t * 23.7 + seed * 2.3) + 0.05 * Math.sin(t * 4.3 + seed * 5);

/** 往上飄的火星或水面的光點 */
function makeMotes(count, area, color, size, rise) {
  const base = Array.from({ length: count }, () => area.map(([a, b]) => a + Math.random() * (b - a)));
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  const mesh = new THREE.Points(geometry, new THREE.PointsMaterial({ color, size, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  mesh.frustumCulled = false;
  const [y0, y1] = area[1];
  return { mesh, update(t) {
    base.forEach(([x, y, z], i) => geometry.attributes.position.setXYZ(i, x + 0.25 * Math.sin(t * 0.5 + i), y0 + (y - y0 + t * rise * (0.6 + (i % 5) / 6)) % (y1 - y0), z + 0.25 * Math.cos(t * 0.4 + i * 2)));
    geometry.attributes.position.needsUpdate = true;
  } };
}

function pointLight(scene, color, power, [x, y, z], distance) {
  const light = new THREE.PointLight(color, power, distance, 1.7);
  light.position.set(x, y, z);
  scene.add(light);
  return light;
}

/** 天空：top、mid、low 是天頂到地平線的顏色；halo 是太陽（月亮、火光）周圍的光暈，disc 是看得到的圓盤，不給就沒有 */
function makeSky(dir, { top, mid, low, halo, disc = null, size = 0.9988 }) {
  const c = (hex) => ({ value: new THREE.Color(hex) });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { top: c(top), mid: c(mid), low: c(low), halo: c(halo), disc: c(disc ?? 0), size: { value: disc == null ? 2 : size }, sun: { value: dir.clone().normalize() } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, halo, disc, sun; uniform float size;
      void main(){
        vec3 n = normalize(d); float h = max(n.y, 0.0), near = max(dot(n, sun), 0.0);
        vec3 col = mix(low, mid, smoothstep(0.0, 0.16, h)); col = mix(col, top, smoothstep(0.1, 0.5, h));
        col += halo * (0.35 * pow(near, 10.0) + 0.5 * pow(near, 90.0));
        col = mix(col, disc, smoothstep(size, size + 0.0004, near));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1;
  return sky;
}

/** 地圖的地形、牆、道具與橋。skip 回傳 true 的道具不畫（擋住鏡頭的） */
function addMap(scene, id, skip = () => false) {
  const map = buildMap(id);
  map.props = map.props.filter((p) => !skip(p));
  const river = buildMapArt(scene, map);
  buildPlatformMeshes(scene, platformDecks(map.platforms, map.floorLinks), map);
  return { map, river };
}

/** 主要光源，影子只涵蓋 at 附近 span 公尺。dir 是光從哪裡來 */
function mainLight(scene, color, power, at, dir, span = 40) {
  const sun = new THREE.DirectionalLight(color, power);
  sun.position.set(...at).addScaledVector(dir.clone().normalize(), 60);
  sun.target.position.set(...at);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 130 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  return sun;
}

function addPlayer(scene, at, turn) {
  const player = makeChibi({ faction: 'player' });
  player.position.set(...at);
  player.rotation.y = turn;
  scene.add(player);
  return player;
}

/** 站著不動、武器放鬆拿著（扛肩或垂在身側）：借用巡邏的拿法，腳不動就不會擺手，呼吸另外加 */
function idle(player, t) {
  poseChibi(player, { time: t, moving: 1, calm: true });
  poseChibiFeet(player);
  const { inner, head } = player.userData;
  inner.position.y += 0.009 * Math.sin(t * 1.7);
  inner.rotation.z += 0.012 * Math.sin(t * 0.45);
  head.rotation.set(0.02 * Math.sin(t * 0.6), 0.16 * Math.sin(t * 0.31) + 0.06 * Math.sin(t * 0.83), 0);
}

/** 柳渡村溪口的黃昏，角色背對鏡頭，沿著溪水看向水磨坊 */
function ferry() {
  const scene = new THREE.Scene();
  const { map, river } = addMap(scene, 'ferry', (p) => p.cx > 184 && p.cx < 194 && p.cz > 232 && p.cz < 263);
  const sunDir = new THREE.Vector3(-0.17, 0.1, -0.98);
  scene.background = new THREE.Color(0xe09a6c);
  scene.fog = new THREE.Fog(0xe09a6c, 30, 190);
  const sky = makeSky(sunDir, { top: 0x34456e, mid: 0xb5705f, low: 0xffc27a, halo: new THREE.Color().setRGB(1, 0.62, 0.28), disc: new THREE.Color().setRGB(1, 0.93, 0.74) });
  scene.add(sky, new THREE.HemisphereLight(0xc8a8c0, 0x6a5458, 2.1));
  const ground = cellHeight(map, 191, 255), at = [191.6, ground, 255.2];
  mainLight(scene, 0xffa45c, 3.4, at, sunDir.clone().setY(0.34));
  const player = addPlayer(scene, at, Math.PI + 0.3);
  const barge = buildProp('barge');
  barge.position.set(185.7, waterHeight(map, 185, 243) - 0.5, 243.6); // 船底吃水約 0.35
  barge.rotation.y = 0.35;
  scene.add(barge);
  scene.traverse((o) => { if (o.name === 'river') o.material.roughness = 0.32; }); // 映出夕陽的反光
  // 村裡剛點上的燈
  const glow = [[174, 211], [186, 211], [205, 211], [180, 200], [200, 200]].map(([x, z], i) => ({ i, light: pointLight(scene, 0xffa040, 40, [x, cellHeight(map, x, z) + 2, z], 16) }));
  const motes = makeMotes(70, [[178, 196], [ground, ground + 3.5], [238, 260]], 0xffd29a, 0.035, 0.06);
  scene.add(motes.mesh);
  return { scene, sky, player, cam: [[189.4, ground + 1.75, 262.2], [187.6, ground + 1.7, 248], 40], update(t) {
    if (river) river.value = t;
    for (const { light, i } of glow) light.intensity = 40 * flicker(t * 0.6, i * 3);
    motes.update(t);
    idle(player, t);
  } };
}

/** 新手關開場那座燒著的工廠，角色站在路堤上回頭看。還沒有存檔時用這個 */
function factory() {
  const scene = new THREE.Scene();
  const { map } = addMap(scene, 'opening', (p) => p.cx > 40 && p.cx < 62 && p.cz > 28 && p.cz < 60);
  const ground = cellHeight(map, 49, 42), at = [49.2, ground, 42.8], fireDir = new THREE.Vector3(-0.12, 0.3, -1);
  scene.background = new THREE.Color(0x3a1d1a);
  scene.fog = new THREE.Fog(0x3a1d1a, 34, 120);
  const sky = makeSky(new THREE.Vector3(-0.1, 0.12, -1), { top: 0x0d1020, mid: 0x33191f, low: 0x9a3d1c, halo: 0xa03c12 });
  scene.add(sky, new THREE.HemisphereLight(0x5a6494, 0x3a2420, 1.5));
  const fill = new THREE.DirectionalLight(0xc4a4a0, 1.7); // 角色背光，從鏡頭這邊補一點光
  fill.position.set(-0.6, 0.5, 1);
  scene.add(fill);
  const blaze = mainLight(scene, 0xff8a42, 2.6, at, fireDir);
  const lamp = pointLight(scene, 0xffa860, 0, [47, 10, 40], 62);
  // 工廠本來是戰局演出的道具，這裡只給它用得到的部分
  const plant = new Factory({ scene, world: { heightAt: (x, z) => cellHeight(map, Math.floor(x), Math.floor(z)) }, effects: { flash: lamp, flashT: 0 } }, {}, new THREE.Vector3(47, cellHeight(map, 47, 22), 22));
  const player = addPlayer(scene, at, Math.PI + 0.25);
  const motes = makeMotes(130, [[38, 60], [ground, ground + 9], [30, 47]], 0xff9a48, 0.06, 0.9);
  scene.add(motes.mesh);
  return { scene, sky, player, cam: [[46.2, ground + 1.35, 49.6], [43.3, ground + 4.9, 30], 54], update(t, dt) {
    plant.update(dt);
    blaze.intensity = 2.6 * flicker(t * 0.7, 2);
    motes.update(t);
    idle(player, t);
  }, dispose() { plant.dispose(); } };
}

/** 海崖港城的夜晚：角色站在中央長棧橋上，看向乾船塢 */
function harbor() {
  const scene = new THREE.Scene();
  const { map, river } = addMap(scene, 'harbor', (p) => p.cx > 443 && p.cx < 453 && p.cz > 363 && p.cz < 380);
  const ground = cellHeight(map, 449, 368), at = [449.4, ground, 367.4], moonDir = new THREE.Vector3(0.12, 0.3, -1);
  scene.background = new THREE.Color(0x1c2c48);
  scene.fog = new THREE.Fog(0x1c2c48, 35, 210);
  const sky = makeSky(moonDir, { top: 0x070c1c, mid: 0x14233f, low: 0x3a5273, halo: 0x54709c, disc: 0xf2f4ff, size: 0.9996 });
  scene.add(sky, new THREE.HemisphereLight(0x6f8cc8, 0x2a2a3a, 2.2));
  mainLight(scene, 0x9fbcf2, 2.2, at, moonDir.clone().setY(0.5));
  const player = addPlayer(scene, at, Math.PI + 0.3);
  scene.traverse((o) => { if (o.name === 'river') o.material.roughness = 0.3; });
  const glow = [[447.6, 365.6, 14], [431, 340, 30], [449, 330, 30], [468, 312, 50], [432, 300, 50], [491, 325, 60], [448, 272, 80], [428, 262, 80], [470, 262, 80]].map(([x, z, power], i) => ({ i, power, light: pointLight(scene, 0xffa24a, power, [x, cellHeight(map, Math.floor(x), Math.floor(z)) + 2.2, z], 20) }));
  return { scene, sky, player, cam: [[447.2, ground + 1.7, 374.4], [445.4, ground + 1.9, 360], 40], update(t) {
    if (river) river.value = t;
    for (const { light, i, power } of glow) light.intensity = power * flicker(t * 0.6, i * 3);
    idle(player, t);
  } };
}

/** 斷風山驛的冷天傍晚：角色站在斷風吊橋東端，看著對岸的焚風要塞 */
function windpass() {
  const scene = new THREE.Scene();
  const { map, river } = addMap(scene, 'windpass', (p) => p.cx > 203 && p.cx < 213 && p.cz > 147 && p.cz < 160);
  const ground = cellHeight(map, 206, 154), at = [205.2, ground, 152.6], sunDir = new THREE.Vector3(-0.95, 0.15, -0.16);
  scene.background = new THREE.Color(0xa9bccb);
  scene.fog = new THREE.Fog(0xa9bccb, 22, 130);
  const sky = makeSky(sunDir, { top: 0x56789e, mid: 0x9fb4c6, low: 0xf0dcc4, halo: 0xd8a878, disc: 0xfff2dc, size: 0.9994 });
  scene.add(sky, new THREE.HemisphereLight(0xc4d6ea, 0x6a6660, 2.0));
  mainLight(scene, 0xffdcb0, 2.6, at, sunDir.clone().setY(0.42));
  const player = addPlayer(scene, at, -Math.PI / 2 + 0.3);
  const motes = makeMotes(160, [[190, 212], [ground - 2, ground + 5], [140, 160]], 0xffffff, 0.04, -0.25);
  scene.add(motes.mesh);
  return { scene, sky, player, cam: [[212, ground + 1.7, 155.2], [196, ground + 2.3, 155.6], 42], update(t) {
    if (river) river.value = t;
    motes.update(t);
    idle(player, t);
  } };
}

function makeCandle([x, y, z, h]) {
  const root = new THREE.Group();
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, h, 10).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color: 0xe9dcb8, roughness: 0.6, emissive: 0x7a4a18, emissiveIntensity: 0.6 }));
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: 0xffd98a, toneMapped: false }));
  flame.position.y = h + 0.06;
  root.add(wax, flame);
  root.position.set(x, y, z);
  return { root, flame };
}

/** 藏身處的夜裡：角色站在點著蠟燭的地圖桌前 */
function hideout() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080b);
  scene.fog = new THREE.Fog(0x07080b, 8, 24);
  addMap(scene, 'hideout');
  scene.add(new THREE.HemisphereLight(0x8fa0cc, 0x3a2c22, 0.85));
  const fill = new THREE.DirectionalLight(0xffcfa0, 0.7);
  fill.position.set(19.5, 2.2, 26);
  fill.target.position.set(17.5, 0.6, 20.9);
  scene.add(fill, fill.target);
  const player = addPlayer(scene, [17.7, 0, 21], -0.5);
  const candles = [[16, 0.87, 19.75, 0.2], [16.13, 0.87, 19.6, 0.12], [18.3, 0.87, 18.6, 0.24]].map(makeCandle);
  scene.add(...candles.map((c) => c.root));
  const lights = [[7, [16.3, 1.75, 21.1], 10], [5, [18.6, 1.6, 18.5], 8], [14, [20.9, 1.9, 17.8], 9], [12, [12.9, 1.9, 17.8], 8]].map(([power, at, range], i) => ({ i, power, light: pointLight(scene, 0xffbc7e, power, at, range) }));
  const { light } = lights[0];
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.bias = -0.004;
  const motes = makeMotes(46, [[12.5, 21], [0.4, 3.4], [16.5, 22]], 0xffb066, 0.022, 0.09);
  scene.add(motes.mesh);
  return { scene, player, cam: [[16, 1.35, 25.4], [16.3, 1.05, 19.6], 36], update(t) {
    for (const { light, power, i } of lights) light.intensity = power * flicker(t, i * 3);
    candles.forEach((c, i) => c.flame.scale.setScalar(0.9 + 0.12 * flicker(t, i * 3)));
    motes.update(t);
    idle(player, t);
  } };
}

export const MENU_STAGES = { factory, ferry, harbor, windpass, hideout };
