import * as THREE from 'three';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { makeChibi, poseChibi, setChibiPack } from '../game/chibi.js';
import { makeNpcModel, poseNpc } from '../game/questNpc.js';
import { renderModel } from './itemIcons.js';

const VIEW = { y: 1.02, dist: 3.5 }; // 鏡頭看的高度與距離（公尺）：半身，連帽子和手上的東西
const YAW = 0.35;                    // 稍微側向台詞那一邊
// 暖色主光從台詞那一側的上方打來，另一側留暗，背後一道冷色輪廓光（欄位見 itemIcons.js 的 setLight）
const LIGHT = {
  env: 0.18, ambient: 0.12, sun: 4, color: 0xffe6c4, from: [2.8, 3.2, 2.6], shadow: true,
  rim: { color: 0x9cc4ff, power: 3.5, from: [-3, 2, -2] },
};

/** 對話時畫面左下方的人像：用說話的人自己的 3D 模型，持續播待機動作 */
export class Speaker {
  constructor(canvas) {
    this.canvas = canvas;
    this.camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);
    this.camera.position.set(0, VIEW.y + 0.2, VIEW.dist);
    this.camera.lookAt(0, VIEW.y, 0);
    this.models = new Map(); // 任務 NPC：建過的留著重複使用
    this.guest = null;       // 戰局裡的角色：只留最近一位 { person, key, mesh }
    this.time = 0;
  }

  model(id) {
    if (!this.models.has(id)) {
      this.models.set(id, this.stand(makeNpcModel(id)));
    }
    return this.models.get(id);
  }

  stand(mesh) {
    mesh.rotation.y = YAW;
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
    return mesh;
  }

  /** 戰局裡的角色，換人或換了裝備才重做 */
  guestModel(person) {
    const key = person.portraitKey;
    if (this.guest?.person !== person || this.guest.key !== key) {
      this.forget();
      this.guest = { person, key, mesh: this.stand(person.makePortrait()) };
    }
    return this.guest.mesh;
  }

  /** 放掉戰局裡的角色（戰局結束時） */
  forget() {
    if (this.guest) this.guest.person.raid.disposeModel(this.guest.mesh);
    this.guest = null;
  }

  /** 進戰局前先把每個人畫過一次，第一次說話才不會卡頓 */
  warm() {
    if (this.models.size) return;
    for (const id of Object.keys(QUEST_NPCS)) this.drawNpc(id, 64, 64);
    // 任務 NPC 不背背包，另外畫一個背著的，背包的貼圖材質才會先編譯。留著不釋放，著色器才不會跟著清掉
    this.sample = this.stand(makeChibi({ faction: 'mercenary' }));
    setChibiPack(this.sample, 'bag_mid');
    this.draw(this.sample, 64, 64);
  }

  /** 每幀呼叫；speech 是 Dialogue.speech()，沒有說話的人就收起來 */
  update(dt, speech) {
    const { npc, person } = speech || {};
    this.canvas.classList.toggle('hidden', !npc && !person);
    if (!npc && !person) return;
    this.time += dt;
    const ratio = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(this.canvas.clientWidth * ratio), h = Math.round(this.canvas.clientHeight * ratio);
    if (npc) { this.drawNpc(npc, w, h); return; }
    const mesh = this.guestModel(person);
    poseChibi(mesh, { time: this.time, calm: true, rest: 1 }); // 武器垂下或扛著
    this.draw(mesh, w, h);
  }

  drawNpc(id, w, h) {
    const mesh = this.model(id);
    poseNpc(mesh, this.time);
    this.draw(mesh, w, h);
  }

  draw(mesh, w, h) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    renderModel(mesh, this.camera, this.canvas, w, h, LIGHT);
  }
}
