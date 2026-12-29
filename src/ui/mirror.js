import * as THREE from 'three';
import { COLORS, DEFAULT_LOOK, colorIndex } from '../data/appearance.js';
import { HAIR_STYLES } from '../game/chibiHair.js';
import { makeChibi, poseChibi, setChibiArmor, setChibiLook, setChibiPack } from '../game/chibi.js';
import { writeSave } from '../core/save.js';
import { giveSunSword } from '../core/devGift.js';
import { askName } from './nameDialog.js';
import { renderModel } from './itemIcons.js';

/**
 * 藏身處的鏡子：換髮型、髮色、眼睛、皮膚、衣服的顏色，也能改名（可選的在 data/appearance.js）。
 * 點了立刻存檔，走出鏡子時由 Hideout.equip() 套到身上。滑鼠可能是自己畫的游標，所以只用按鈕，不用調色盤輸入框。
 */
const $ = (id) => document.getElementById(id);
const KINDS = { hair: '髮色', eyes: '眼睛', skin: '皮膚', tunic: '衣服' };
const VIEWS = { body: { y: 0.8, dist: 4.4 }, face: { y: 1.2, dist: 2.1 } }; // 鏡頭看的高度與距離（公尺）
const TURN = 0.01;      // 每拖 1 像素轉多少弧度
const LIGHT = 0.6;      // 圖示的打光太亮，調暗後顏色才和色塊、藏身處裡看到的接近
const START_YAW = 0.35; // 打開時稍微側身
const css = (hex) => `#${hex.toString(16).padStart(6, '0')}`;

export class MirrorScreen {
  constructor(getSave, onClose, input) {
    this.getSave = getSave;
    this.canvas = document.querySelector('#mirror canvas');
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
    this.mesh = null; // 第一次照鏡子才建立，之後重複使用
    this.time = 0;
    $('btn-mirror-done').addEventListener('click', onClose);
    $('btn-mirror-undo').addEventListener('click', () => this.set(this.before));
    $('btn-mirror-name').addEventListener('click', () => {
      const save = this.getSave();
      askName(input, save.name, (name) => { save.name = name; giveSunSword(save); writeSave(save); $('mirror-name').textContent = name; });
    });
    $('mirror-options').addEventListener('click', (e) => {
      const { kind, id } = e.target.closest('button')?.dataset ?? {};
      if (kind) this.set({ ...this.look, [kind]: id });
    });
    document.querySelector('.mirror-view').addEventListener('click', (e) => {
      const view = e.target.closest('button')?.dataset.view;
      if (view === 'gear') { this.gear = !this.gear; this.dress(); } else if (view) this.view = view;
      this.renderViews();
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      let x = e.clientX;
      const move = (ev) => {
        if (!(ev.buttons & 1)) { stop(); return; }
        this.yaw += (ev.clientX - x) * TURN;
        x = ev.clientX;
      };
      const stop = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', stop); };
      addEventListener('pointermove', move);
      addEventListener('pointerup', stop);
    });
  }

  get look() { return { ...DEFAULT_LOOK, ...this.getSave().look }; }

  open() {
    this.before = this.look;
    $('mirror-name').textContent = this.getSave().name;
    this.mesh ??= makeChibi({ faction: 'player' });
    this.yaw = START_YAW;
    this.view = 'body';
    this.zoom = 0;
    this.gear = false; // 裝備會蓋住頭髮和衣服，先脫掉
    this.dress();
    this.renderViews();
    this.renderOptions();
  }

  set(look) {
    const save = this.getSave();
    save.look = { ...look };
    writeSave(save);
    this.dress();
    this.renderOptions();
  }

  dress() {
    const { armor, backpack } = this.getSave().loadout;
    setChibiLook(this.mesh, this.look);
    setChibiArmor(this.mesh, this.gear ? armor : [null, null]);
    setChibiPack(this.mesh, this.gear ? backpack?.id : null);
  }

  renderViews() {
    for (const b of document.querySelectorAll('.mirror-view button')) {
      b.classList.toggle('on', b.dataset.view === 'gear' ? this.gear : b.dataset.view === this.view);
    }
  }

  renderOptions() {
    const { look } = this;
    const styles = Object.entries(HAIR_STYLES).map(([id, name]) =>
      `<button data-kind="hairStyle" data-id="${id}" class="${id === look.hairStyle ? 'on' : ''}">${name}</button>`).join('');
    const colors = Object.entries(KINDS).map(([kind, label]) => {
      const cur = COLORS[kind][colorIndex(kind, look[kind])];
      const swatches = COLORS[kind].map((c) =>
        `<button data-kind="${kind}" data-id="${c.id}" title="${c.name}" aria-label="${label}：${c.name}" class="swatch ${c === cur ? 'on' : ''}" style="--c:${css(c.hex)}"></button>`).join('');
      return `<h3>${label} <span class="dim small">${cur.name}</span></h3><div class="swatches">${swatches}</div>`;
    }).join('');
    $('mirror-options').innerHTML = `<h3>髮型</h3><div class="hair-styles">${styles}</div>${colors}`;
  }

  /** 每幀畫一次鏡子裡的人 */
  update(dt) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.time += dt;
    this.zoom += ((this.view === 'face' ? 1 : 0) - this.zoom) * Math.min(1, dt * 9);
    const { lerp } = THREE.MathUtils, { body, face } = VIEWS;
    const y = lerp(body.y, face.y, this.zoom);
    this.camera.aspect = w / h;
    this.camera.position.set(0, y + 0.25, lerp(body.dist, face.dist, this.zoom));
    this.camera.lookAt(0, y, 0);
    this.camera.updateProjectionMatrix();
    this.mesh.rotation.y = this.yaw;
    poseChibi(this.mesh, { time: this.time });
    const ratio = Math.min(2, devicePixelRatio || 1);
    renderModel(this.mesh, this.camera, this.canvas, Math.round(w * ratio), Math.round(h * ratio), LIGHT);
  }
}
