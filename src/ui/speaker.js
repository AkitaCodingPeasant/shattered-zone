import * as THREE from 'three';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { makeNpcModel, poseNpc } from '../game/questNpc.js';
import { renderModel } from './itemIcons.js';

const VIEW = { y: 1.02, dist: 3.5 }; // 鏡頭看的高度與距離（公尺）：半身，連帽子和手上的東西
const YAW = 0.35;                    // 稍微側向台詞那一邊
const LIGHT = 0.6;                   // 和鏡子（mirror.js）一樣，顏色才接近戰局裡看到的

/** 對話時畫面左下方的人像：用 NPC 自己的 3D 模型，持續播待機動作 */
export class Speaker {
  constructor(canvas) {
    this.canvas = canvas;
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
    this.camera.position.set(0, VIEW.y + 0.2, VIEW.dist);
    this.camera.lookAt(0, VIEW.y, 0);
    this.models = new Map(); // 建過的留著重複使用
    this.time = 0;
  }

  model(id) {
    if (!this.models.has(id)) {
      const mesh = makeNpcModel(id);
      mesh.rotation.y = YAW;
      this.models.set(id, mesh);
    }
    return this.models.get(id);
  }

  /** 進戰局前先把每個人畫過一次，第一次說話才不會卡頓 */
  warm() {
    if (this.models.size) return;
    for (const id of Object.keys(QUEST_NPCS)) this.draw(id, 64, 64);
  }

  /** 每幀呼叫；id 沒有值就收起來 */
  update(dt, id) {
    this.canvas.classList.toggle('hidden', !id);
    if (!id) return;
    this.time += dt;
    const ratio = Math.min(2, devicePixelRatio || 1);
    this.draw(id, Math.round(this.canvas.clientWidth * ratio), Math.round(this.canvas.clientHeight * ratio));
  }

  draw(id, w, h) {
    const mesh = this.model(id);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    poseNpc(mesh, this.time);
    renderModel(mesh, this.camera, this.canvas, w, h, LIGHT);
  }
}
