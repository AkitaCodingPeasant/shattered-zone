import * as THREE from 'three';
import { buildMap } from '../data/map.js';
import { DEFAULT_LOOK } from '../data/appearance.js';
import { buildMapArt, cellHeight } from '../game/mapArt.js';
import { buildPlatformMeshes, platformDecks } from '../game/platforms.js';
import { makeChibi, poseChibi, poseChibiFeet, setChibiArmor, setChibiLook, setChibiPack, setChibiWeapon } from '../game/chibi.js';
import { makeWeaponMesh } from '../game/models.js';
import { buildProp } from '../game/propArt.js';

/**
 * 主選單背景的試作（/menu-lab.html）：用遊戲的地圖與角色模型搭出場景，角色穿存檔裡的外觀與裝備。
 * 座標用公尺（一格 1 公尺），鏡頭 cam 是 [位置, 看的點, 視角]。
 */
const flicker = (t, seed) => 1 + 0.1 * Math.sin(t * 9.1 + seed) + 0.07 * Math.sin(t * 23.7 + seed * 2.3) + 0.05 * Math.sin(t * 4.3 + seed * 5);

function makePlayer(save, weapon) {
  const mesh = makeChibi({ faction: 'player' }), { armor, backpack } = save.loadout;
  setChibiLook(mesh, { ...DEFAULT_LOOK, ...save.look });
  setChibiArmor(mesh, armor);
  if (backpack) setChibiPack(mesh, backpack.id);
  setChibiWeapon(mesh, weapon);
  mesh.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return mesh;
}

function addMap(scene, id, clear) {
  const map = buildMap(id);
  if (clear) map.props = map.props.filter((p) => !clear(p)); // 擋住鏡頭的樹
  const river = buildMapArt(scene, map);
  buildPlatformMeshes(scene, platformDecks(map.platforms, map.floorLinks));
  return { map, river };
}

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

function pointLight(scene, color, power, [x, y, z], distance, shadow = false) {
  const light = new THREE.PointLight(color, power, distance, 1.7);
  light.position.set(x, y, z);
  if (shadow) {
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.002;
    light.shadow.normalBias = 0.03;
    light.shadow.radius = 5;
  }
  scene.add(light);
  return light;
}

function makeCandle(h) {
  const root = new THREE.Group();
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, h, 10).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color: 0xe9dcb8, roughness: 0.6, emissive: 0x7a4a18, emissiveIntensity: 0.6 }));
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.028, 10, 8).scale(1, 2.1, 1), new THREE.MeshBasicMaterial({ color: 0xffd98a, toneMapped: false }));
  flame.position.y = h + 0.06;
  root.add(wax, flame);
  root.userData.flame = flame;
  return root;
}

/** A：藏身處夜裡，坐在地圖桌旁擦槍 */
function hideoutNight(save) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07080b);
  scene.fog = new THREE.Fog(0x07080b, 8, 24);
  addMap(scene, 'hideout');
  scene.add(new THREE.HemisphereLight(0x8fa0cc, 0x3a2c22, 0.75));
  const moon = new THREE.DirectionalLight(0x7f9fe0, 0.5);
  moon.position.set(6, 9, 12); moon.target.position.set(17, 0, 18);
  const fill = new THREE.DirectionalLight(0xffcfa0, 0.55);
  fill.position.set(19.5, 2.2, 26); fill.target.position.set(17.5, 0.6, 20.9);
  scene.add(moon, moon.target, fill, fill.target);

  const player = makePlayer(save, save.loadout.weapons.find(Boolean) ?? null);
  player.position.set(17.5, 0.24, 20.95);
  player.rotation.y = -0.95;
  scene.add(player);
  const wood = new THREE.MeshStandardMaterial({ color: 0x5b3d27, roughness: 0.85 });
  const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.29, 0.42, 16), wood);
  stool.position.set(17.58, 0.21, 20.9);
  stool.castShadow = stool.receiveShadow = true;
  scene.add(stool);

  // 桌面：蠟燭與擺著的第二把武器
  const candles = [[16.0, 0.87, 19.75, 0.2], [16.13, 0.87, 19.6, 0.12], [18.3, 0.87, 18.6, 0.24]].map(([x, y, z, h]) => {
    const c = makeCandle(h); c.position.set(x, y, z); scene.add(c); return c;
  });
  const spare = save.loadout.weapons.filter(Boolean)[1];
  if (spare) {
    const mesh = makeWeaponMesh(spare);
    mesh.position.set(17.1, 0.93, 19.3); mesh.rotation.set(0, -1.25, 0);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(mesh);
  }
  const lights = [
    [pointLight(scene, 0xffc48a, 7, [16.3, 1.75, 21.1], 10, true), 1],
    [pointLight(scene, 0xffbe80, 5, [18.6, 1.6, 18.5], 8), 4],
    [pointLight(scene, 0xffb878, 14, [20.9, 1.9, 17.8], 9), 7],
    [pointLight(scene, 0xffb878, 12, [12.9, 1.9, 17.8], 8), 9],
  ].map(([light, seed]) => ({ light, seed, power: light.intensity }));
  const motes = makeMotes(46, [[12.5, 21], [0.4, 3.4], [16.5, 22]], 0xffb066, 0.022, 0.09);
  scene.add(motes.mesh);
  return { scene, exposure: 1.12, cam: [[16.0, 1.35, 25.2], [16.45, 0.95, 19.6], 34], player, update(t) {
    for (const { light, seed, power } of lights) light.intensity = power * flicker(t, seed);
    candles.forEach((c, i) => c.userData.flame.scale.setScalar(0.9 + 0.12 * flicker(t, i * 3)));
    motes.update(t);
    poseChibi(player, { time: t });
    poseChibiFeet(player);
    player.userData.boots.forEach((boot) => { boot.position.z += 0.26; boot.position.y += 0.02; boot.rotation.x = -0.3; });
  } };
}

const SKY = { top: 0x34456e, mid: 0xb5705f, low: 0xffc27a };
function makeSky(sunDir) {
  const c = (hex) => ({ value: new THREE.Color(hex) });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { top: c(SKY.top), mid: c(SKY.mid), low: c(SKY.low), sun: { value: sunDir.clone().normalize() } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, mid, low, sun;
      void main(){
        vec3 n = normalize(d); float h = max(n.y, 0.0), near = max(dot(n, sun), 0.0);
        vec3 col = mix(low, mid, smoothstep(0.0, 0.16, h)); col = mix(col, top, smoothstep(0.1, 0.5, h));
        col += vec3(1.0, 0.62, 0.28) * (0.35 * pow(near, 10.0) + 0.5 * pow(near, 90.0));
        col = mix(col, vec3(1.0, 0.93, 0.74), smoothstep(0.9988, 0.9992, near));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -1;
  return sky;
}

/** B：黃昏的溪口沙灘，角色背對鏡頭，沿著溪水看向柳渡村的水磨坊 */
function ferryDusk(save) {
  const scene = new THREE.Scene();
  const { map, river } = addMap(scene, 'ferry', (p) => p.cx > 184 && p.cx < 194 && p.cz > 232 && p.cz < 263);
  const sunDir = new THREE.Vector3(-0.17, 0.1, -0.98);
  scene.background = new THREE.Color(0xe09a6c);
  scene.fog = new THREE.Fog(0xe09a6c, 30, 190);
  const sky = makeSky(sunDir);
  scene.add(sky, new THREE.HemisphereLight(0xc8a8c0, 0x6a5458, 2.1));
  const at = [191.6, 255.2], ground = cellHeight(map, 191, 255), water = ground - 0.35;
  const sun = new THREE.DirectionalLight(0xffa45c, 3.4);
  sun.position.set(at[0], ground, at[1]).addScaledVector(sunDir.clone().setY(0.34).normalize(), 60);
  sun.target.position.set(at[0], ground, at[1]);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 130 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  const player = makePlayer(save, save.loadout.weapons.find(Boolean) ?? null);
  player.position.set(at[0], ground, at[1]);
  player.rotation.y = Math.PI + 0.3;
  scene.add(player);
  const barge = buildProp('barge');
  barge.position.set(185.7, water, 243.6);
  barge.rotation.y = 0.35;
  scene.add(barge);
  scene.traverse((o) => { if (o.name === 'river') o.material.roughness = 0.32; }); // 映出夕陽的反光
  // 村裡剛點上的燈
  const glow = [[174, 211], [186, 211], [205, 211], [180, 200], [200, 200]].map(([x, z], i) => ({ i, light: pointLight(scene, 0xffa040, 40, [x, cellHeight(map, x, z) + 2, z], 16) }));
  const motes = makeMotes(70, [[178, 196], [ground, ground + 3.5], [238, 260]], 0xffd29a, 0.035, 0.06);
  scene.add(motes.mesh);
  return { scene, exposure: 1.0, cam: [[189.4, ground + 1.75, 262.2], [188.1, ground + 1.7, 248], 40], player, sky, ground, update(t) {
    if (river) river.value = t;
    for (const { light, i } of glow) light.intensity = 40 * flicker(t * 0.6, i * 3);
    motes.update(t);
    poseChibi(player, { time: t });
    poseChibiFeet(player);
  } };
}

export const MENU_SCENES = { hideout: hideoutNight, ferry: ferryDusk };

/** 開始播放。回傳的 stage 可以改 cam 調鏡頭；滑鼠移動時畫面輕微跟著偏 */
export function playMenuScene(canvas, id, save) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const stage = MENU_SCENES[id](save), camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600), look = new THREE.Vector3(), mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  renderer.toneMappingExposure = stage.exposure;
  addEventListener('pointermove', (e) => { mouse.x = e.clientX / innerWidth - 0.5; mouse.y = e.clientY / innerHeight - 0.5; });
  const resize = () => { renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; };
  addEventListener('resize', resize);
  resize();
  renderer.setAnimationLoop((ms) => {
    const t = ms / 1000, [pos, target, fov] = stage.cam;
    mouse.sx += (mouse.x - mouse.sx) * 0.05; mouse.sy += (mouse.y - mouse.sy) * 0.05;
    camera.fov = fov;
    camera.position.set(pos[0] + mouse.sx * 0.25 + 0.05 * Math.sin(t * 0.25), pos[1] - mouse.sy * 0.12 + 0.02 * Math.sin(t * 0.4), pos[2]);
    camera.lookAt(look.fromArray(target));
    camera.updateProjectionMatrix();
    stage.sky?.position.copy(camera.position);
    stage.update(t);
    renderer.render(stage.scene, camera);
    stage.ready = true;
  });
  return stage;
}
