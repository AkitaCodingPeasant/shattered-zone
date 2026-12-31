import * as THREE from 'three';
import { DEV_TOOLS } from '../config.js';
import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { CHALLENGE_BOSSES } from '../data/bossSites.js';
import { mapInfo } from '../data/map.js';
import { BOSS_NAMES } from '../data/items.js';
import { bossRecords, recordText } from '../core/bossRecords.js';
import { BossFigure } from '../game/bossStage.js';
import { FACTIONS } from '../game/factions.js';
import { renderModel } from './itemIcons.js';
import { DEFAULT_LOADOUT, loadoutCards, validLoadout } from './loadoutPicker.js';

/** Boss 挑戰的選擇畫面：左邊選 Boss、中間看外觀、右邊選地點與裝備 */
const $ = (id) => document.getElementById(`boss-sim-${id}`);
/** 還沒正式開放的（重作中、只有外觀、渡鴉），只在開發版列出 */
const DEV_BOSSES = DEV_TOOLS ? Object.keys(BOSS_SPAWNS).filter((id) => !CHALLENGE_BOSSES.includes(id)) : [];
/** 地點有陪練敵人的 Boss 屬於哪個陣營，用來分出手下和對手 */
const SIDES = { josh: 'raider', ironFist: 'witch', collector: 'witch', baron: 'raider' };
const FACE = 128;       // 頭像的像素
const TURN = 0.01;      // 每拖 1 像素轉多少弧度
/** 一開始面向哪邊；歐德的大盾會擋住臉，要從另一側看 */
const startYaw = (id) => (id === 'collector' ? -0.95 : 0.35);
// 暖色主光從左上打來並投影，右側留暗，背後一道冷色輪廓光（欄位見 itemIcons.js 的 setLight）
const LIGHT = {
  env: 0.22, ambient: 0.14, sun: 3.4, color: 0xffe8c8, from: [-2.6, 3, 3.6], shadow: true,
  rim: { color: 0x9cc4ff, power: 6, from: [3, 2.6, -2.6] },
};
const FLOOR = { r: 1.45, color: 0x5a6152 }; // 腳下受光的地面，往外淡出

/** 腳下的圓形地面：接住影子，邊緣淡出融進背景 */
function makeFloor() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, '#fff');
  fade.addColorStop(0.35, '#999');
  fade.addColorStop(1, '#000');
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(FLOOR.r, 48).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: FLOOR.color, alphaMap: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
  floor.receiveShadow = true;
  return floor;
}

/** 這位 Boss 選得到的地點；試驗用地圖上的只在開發版列出 */
const sitesOf = (id) => BOSS_SPAWNS[id].filter((s) => DEV_TOOLS || !mapInfo(s.map).testOnly);
const nameOf = (id) => BOSS_SPAWNS[id][0].displayName ?? BOSS_NAMES[id];

export class BossChallenge {
  constructor(getSave, onStart, onBack) {
    this.getSave = getSave;
    this.boss = CHALLENGE_BOSSES[0];
    this.loadout = DEFAULT_LOADOUT;
    this.figures = new Map(); // 模型建一次就留著
    this.faces = [];          // 還沒畫的頭像
    this.floor = makeFloor();
    this.stage = new THREE.Group().add(this.floor);
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 40);
    this.canvas = $('view');
    this.time = 0;
    this.yaw = startYaw(this.boss);

    const face = (id) => `<button type="button" data-boss="${id}" title="${nameOf(id)}"><canvas width="${FACE}" height="${FACE}"></canvas><i></i><span>${nameOf(id)}</span></button>`;
    $('list').innerHTML = `<div>${CHALLENGE_BOSSES.map(face).join('')}</div>${DEV_BOSSES.length ? `<h4>開發版</h4><div>${DEV_BOSSES.map(face).join('')}</div>` : ''}`;
    $('list').addEventListener('click', (e) => { const id = e.target.closest('button')?.dataset.boss; if (id && !this.busy) this.choose(id); });
    $('loadouts').addEventListener('click', (e) => {
      const id = e.target.closest('button')?.dataset.loadout;
      if (id && !this.busy) { this.loadout = id; this.renderLoadouts(); }
    });
    $('site').onchange = () => this.renderSite();
    $('back').onclick = onBack;
    $('start').onclick = () => onStart(this.setup());
    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.drag = e.clientX;
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.drag == null) return;
      this.yaw += (e.clientX - this.drag) * TURN;
      this.drag = e.clientX;
    });
    for (const type of ['pointerup', 'pointercancel']) this.canvas.addEventListener(type, () => { this.drag = null; });
  }

  /** 正在載入戰局，不再接受操作 */
  get busy() { return $('start').disabled; }
  get site() { return sitesOf(this.boss)[$('site').value]; }

  open() {
    if (!this.opened) { this.opened = true; this.faces = [...$('list').querySelectorAll('button')]; }
    const times = bossRecords();
    for (const b of $('list').querySelectorAll('button')) b.querySelector('i').textContent = times[b.dataset.boss] == null ? '' : recordText(times[b.dataset.boss]);
    this.choose(this.boss, $('site').value);
    this.renderLoadouts();
  }

  choose(id, site = 0) {
    if (id !== this.boss) this.yaw = startYaw(id);
    this.boss = id;
    for (const b of $('list').querySelectorAll('button')) {
      b.classList.toggle('on', b.dataset.boss === id);
      b.setAttribute('aria-pressed', b.dataset.boss === id);
    }
    $('name').textContent = nameOf(id);
    const best = bossRecords()[id];
    $('best').textContent = best == null ? '尚未擊敗' : `最快擊敗 ${recordText(best)}`;
    $('site').replaceChildren(...sitesOf(id).map((s, n) => new Option(`${mapInfo(s.map).name}・${s.name}`, n)));
    $('site').value = sitesOf(id)[site] ? site : 0;
    this.renderSite();
  }

  /** 換地點：只留下這個地點用得到的選項 */
  renderSite() {
    const { site } = this, side = SIDES[this.boss];
    const own = site.enemies.some((e) => e.faction === side), others = site.enemies.some((e) => e.faction !== side);
    const show = (id, on, label) => {
      const el = $(id);
      el.closest('label').classList.toggle('hidden', !on);
      el.disabled = !on;
      if (label) el.nextElementSibling.textContent = label;
    };
    show('count', !!site.pickCount);
    show('allied', own);
    show('hostile', others || !!site.mercenaries?.length,
      site.allyFaction ? `${FACTIONS[site.allyFaction].name}隊友` : site.mercenaries?.length ? '其他傭兵' : '其他陣營的敵人');
    $('allied').checked = !!site.escort; // 平時就帶手下的 Boss 預設勾選
    $('start').textContent = site.appearanceOnly ? '查看外觀' : '開始挑戰';
  }

  renderLoadouts() {
    this.loadout = validLoadout(this.loadout);
    $('loadouts').innerHTML = loadoutCards(this.loadout, this.getSave());
  }

  setup() {
    const { site } = this;
    return {
      bossId: this.boss, loadoutId: this.loadout,
      site: site.pickCount ? { ...site, members: site.members.slice(0, $('count').value - 1) } : site, // 第一人是地點本身
      allied: !$('allied').disabled && $('allied').checked,
      hostile: !$('hostile').disabled && $('hostile').checked,
    };
  }

  figure(id) {
    if (!this.figures.has(id)) {
      const f = new BossFigure(id);
      f.root.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
      this.figures.set(id, f);
    }
    return this.figures.get(id);
  }

  /** 每幀呼叫：畫中間的 Boss，頭像一幀補一張 */
  update(dt) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.time += dt;
    const { camera } = this, next = this.faces.shift();
    if (next) {
      const f = this.figure(next.dataset.boss);
      f.pose(0, 0);
      f.root.rotation.y = startYaw(next.dataset.boss);
      this.aim(1, f.headY + 0.1, 2.5, 0.06);
      this.render(f, next.querySelector('canvas'), FACE, FACE);
    }
    const f = this.figure(this.boss), ratio = Math.min(1.5, devicePixelRatio || 1), tall = f.headY + 0.75;
    f.pose(this.time, dt);
    f.root.rotation.y = this.yaw;
    this.aim(w / h, tall / 2, tall * 2.9 * Math.max(1, (f.members.length > 1 ? 1.5 : 0.8) / (w / h)), 0.16);
    this.render(f, this.canvas, Math.round(w * ratio), Math.round(h * ratio));
  }

  render(f, canvas, w, h) {
    const group = f.members.length > 1, wide = group ? 2.8 : 1.9; // 要包住武器與落在地上的影子
    this.floor.scale.setScalar(group ? 1.8 : 1);
    this.stage.add(f.root);
    renderModel(this.stage, this.camera, canvas, w, h, { ...LIGHT, shadow: { w: wide, h: 2.1, y: f.headY / 2 } });
    this.stage.remove(f.root);
  }

  /** 鏡頭看高度 y、距離 dist；tilt 越大越往下看 */
  aim(aspect, y, dist, tilt) {
    const { camera } = this;
    camera.aspect = aspect;
    camera.position.set(0, y + dist * tilt, dist);
    camera.lookAt(0, y, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }
}
