import * as THREE from 'three';
import { DEFAULT_LOOK } from '../data/appearance.js';
import { setChibiArmor, setChibiLook, setChibiPack, setChibiWeapon } from './chibi.js';
import { MENU_STAGES } from './menuStages.js';

const WIDE = 16 / 9; // 視角以這個畫面比例為準，比較窄的畫面會拉寬，角色才不會被切掉

/** 用自己的渲染器把一種背景（MENU_STAGES 的代號）畫在 canvas 上（要開反鋸齒）。進戰局時 dispose()，回主選單再建一個 */
export class MenuScene {
  constructor(canvas, id, save) {
    this.id = id;
    this.canvas = canvas;
    const renderer = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true }));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.stage = MENU_STAGES[id]();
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
    stage.sky?.position.copy(camera.position);
    stage.update(t, dt);
    this.renderer.render(stage.scene, camera);
  }

  dispose() {
    this.events.abort();
    this.stage.dispose?.();
    // 標記為 shared 的幾何、材質、貼圖會跨場景共用，不釋放
    this.stage.scene.traverse((o) => {
      if (o.isInstancedMesh || o.isLight) o.dispose();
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
