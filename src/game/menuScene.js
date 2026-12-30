import * as THREE from 'three';
import { buildMap } from '../data/map.js';
import { DEFAULT_LOOK } from '../data/appearance.js';
import { buildMapArt, cellHeight } from './mapArt.js';
import { buildPlatformMeshes, platformDecks } from './platforms.js';
import { buildProp } from './propArt.js';
import { makeChibi, poseChibi, poseChibiFeet, setChibiArmor, setChibiLook, setChibiPack, setChibiWeapon } from './chibi.js';

/**
 * 主選單的背景：柳渡村溪口的黃昏，玩家的角色穿著目前存檔的外觀與裝備站在沙灘上。
 * 座標是柳渡村地圖的公尺（一格 1 公尺），改動溪口的地形時要回來看構圖。cam 是 [位置, 看的點, 視角]。
 */
const WIDE = 16 / 9; // 視角以這個畫面比例為準，比較窄的畫面會拉寬，角色才不會被切掉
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

/** 黃昏的溪口沙灘，角色背對鏡頭，沿著溪水看向柳渡村的水磨坊 */
function ferryDusk() {
  const scene = new THREE.Scene();
  const map = buildMap('ferry');
  map.props = map.props.filter((p) => !(p.cx > 184 && p.cx < 194 && p.cz > 232 && p.cz < 263)); // 擋住鏡頭的樹
  const river = buildMapArt(scene, map);
  buildPlatformMeshes(scene, platformDecks(map.platforms, map.floorLinks));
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
  const player = makeChibi({ faction: 'player' });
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
  return { scene, sky, sun, player, cam: [[189.4, ground + 1.75, 262.2], [187.6, ground + 1.7, 248], 40], update(t) {
    if (river) river.value = t;
    for (const { light, i } of glow) light.intensity = 40 * flicker(t * 0.6, i * 3);
    motes.update(t);
    // 站著不動、武器放鬆拿著（扛肩或垂在身側）：借用巡邏的拿法，腳不動就不會擺手，呼吸另外加
    poseChibi(player, { time: t, moving: 1, calm: true });
    poseChibiFeet(player);
    const { inner, head } = player.userData;
    inner.position.y += 0.009 * Math.sin(t * 1.7);
    inner.rotation.z += 0.012 * Math.sin(t * 0.45);
    head.rotation.set(0.02 * Math.sin(t * 0.6), 0.16 * Math.sin(t * 0.31) + 0.06 * Math.sin(t * 0.83), 0);
  } };
}

/** 用自己的渲染器畫在 canvas 上（要開反鋸齒）。進戰局時 dispose()，回主選單再建一個 */
export class MenuScene {
  constructor(canvas, save) {
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.stage = ferryDusk();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.1, 600);
    this.look = new THREE.Vector3();
    this.mouse = { x: 0, y: 0, sx: 0, sy: 0 };
    this.time = 0;
    this.events = new AbortController();
    addEventListener('pointermove', (e) => { this.mouse.x = e.clientX / innerWidth - 0.5; this.mouse.y = e.clientY / innerHeight - 0.5; }, { signal: this.events.signal });
    addEventListener('resize', () => this.resize(), { signal: this.events.signal });
    this.dress(save);
    this.resize();
  }

  /** 換上存檔的外觀與裝備，手上拿第一把武器 */
  dress({ look, loadout }) {
    const { player } = this.stage;
    setChibiLook(player, { ...DEFAULT_LOOK, ...look });
    setChibiArmor(player, loadout.armor);
    setChibiPack(player, loadout.backpack?.id ?? null);
    setChibiWeapon(player, loadout.weapons.find(Boolean) ?? null);
    player.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    this.renderer.shadowMap.autoUpdate = false; // 只有角色輕微晃動，影子換裝時畫一次就好
    this.renderer.shadowMap.needsUpdate = true;
  }

  resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25, Math.sqrt(1920 * 1080 / Math.max(1, innerWidth * innerHeight))));
    this.renderer.setSize(innerWidth, innerHeight, false);
    const { camera, stage: { cam } } = this, aspect = innerWidth / Math.max(1, innerHeight);
    camera.aspect = aspect;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cam[2] / 2)) * Math.max(1, WIDE / aspect)));
    camera.updateProjectionMatrix();
  }

  /** 每幀呼叫：滑鼠移動時畫面輕微跟著偏 */
  render(dt) {
    const t = (this.time += dt), { stage, camera, mouse } = this, [pos, target] = stage.cam, k = 1 - Math.exp(-3 * dt);
    mouse.sx += (mouse.x - mouse.sx) * k;
    mouse.sy += (mouse.y - mouse.sy) * k;
    camera.position.set(pos[0] + mouse.sx * 0.25 + 0.05 * Math.sin(t * 0.25), pos[1] - mouse.sy * 0.12 + 0.02 * Math.sin(t * 0.4), pos[2]);
    camera.lookAt(this.look.fromArray(target));
    stage.sky.position.copy(camera.position);
    stage.update(t);
    this.renderer.render(stage.scene, camera);
  }

  dispose() {
    this.events.abort();
    this.stage.sun.shadow.dispose();
    // 標記為 shared 的幾何、材質、貼圖會跨場景共用，不釋放
    this.stage.scene.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      for (const m of [o.material].flat()) {
        if (!m || m.userData.shared) continue;
        if (m.map && !m.map.userData.shared) m.map.dispose();
        m.dispose();
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
