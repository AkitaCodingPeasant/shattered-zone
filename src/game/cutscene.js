import * as THREE from 'three';
import { CELL } from '../config.js';
import { CUTSCENES, CUTSCENE } from '../data/cutscenes.js';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { makeItem } from '../data/items.js';
import { angleDiff } from '../core/util.js';
import { buildProp } from './propArt.js';
import { playNoise, playTone } from '../core/audio.js';
import { CameraRig } from './cameraRig.js';
import { makeChibi, poseChibi, poseChibiFeet, setChibiArmor, setChibiWeapon } from './chibi.js';
import { FACTIONS } from './factions.js';
import { makeVisClip } from './vision.js';

const SKIP_HOLD = 1;       // 按住空白鍵幾秒跳過
const RETURN_TIME = 0.7;   // 演完鏡頭回到玩家身上的時間
const CUT_TIME = 0.25;     // 跳過時先淡到黑的時間
const WALK = 2.2, RUN = 5.5;
const TURN = 9;            // 轉身快慢
const FACE_HEIGHT = 1;     // 鏡頭拉近時改看身體中段（公尺）
const LIE_HEIGHT = 0.4;    // 躺著時模型離地多高，和陣亡姿勢一樣
const LINE_TIME = [1.3, 0.15]; // 台詞沒寫 time 時停留的秒數：基本＋每個字
const SMOKE_LIFT = 0.5;
const BEAM_LAYERS = 10;

const rad = (deg) => (deg * Math.PI) / 180;
const smooth = (k) => k * k * (3 - 2 * k);
const lineTime = ({ text, time }) => time ?? LINE_TIME[0] + text.length * LINE_TIME[1];
const clamp01 = (k) => Math.min(1, Math.max(0, k));

const SOUNDS = {
  rumble: () => { playNoise({ vol: 0.9, from: 220, to: 40, dur: 2.2, type: 'lowpass' }); playTone(46, 1.8, 0.3, 'sine'); },
  sting: () => { playTone(98, 0.9, 0.22, 'sawtooth'); playNoise({ vol: 0.5, from: 500, to: 80, dur: 0.5, type: 'lowpass' }); },
  cart: () => { for (let k = 0; k < 9; k++) setTimeout(() => playNoise({ vol: 0.16 + (k % 3) * 0.05, from: 260 - (k % 2) * 70, to: 90, dur: 0.16, q: 2 }), k * 330 + (k % 3) * 40); },
  water: () => { for (let k = 0; k < 4; k++) setTimeout(() => playNoise({ vol: 0.12, from: 700, to: 240, dur: 0.7, type: 'lowpass' }), k * 1100); },
  knock: () => { for (const d of [0, 220, 440]) setTimeout(() => playNoise({ vol: 0.5, from: 420, to: 160, dur: 0.09, q: 3 }), d); },
};

/** 演出中的一個角色：另外擺的演員，或借用場上本人的模型（演完放回原位） */
class Actor {
  constructor(raid, mesh, pos, own) {
    this.raid = raid;
    this.mesh = mesh;
    this.pos = pos.clone();
    this.own = own;          // true = 演員，演完移除
    this.yaw = this.wantYaw = mesh.rotation.y;
    this.lie = this.lieTo = 0;
    this.lieTime = 1;
    this.goal = null;        // 移動中：{ to, speed, run, face }
    this.saved = own ? null : { pos: mesh.position.clone(), rot: mesh.rotation.clone(), visible: mesh.visible };
    if (own) {
      this.clip = makeVisClip(mesh, raid.vision);
      this.clip.set(false);
      raid.scene.add(mesh);
    }
  }

  /** 位置直接換過去 */
  jump(pos) {
    this.pos.copy(pos);
    this.goal = null;
    this.ride = null;
  }

  act({ face, lie, hide, weapon, time = 0.8 }) {
    if (face != null) this.wantYaw = rad(face);
    if (lie != null) {
      this.lieTo = lie ? 1 : 0;
      this.lieTime = time;
      if (lie) this.lie = 1; // 倒下只用在畫面外切換，爬起才有動作
    }
    if (hide != null) this.mesh.visible = !hide;
    if (weapon !== undefined && this.own) {
      setChibiWeapon(this.mesh, weapon);
      this.clip.track(this.mesh.userData.weaponMesh);
    }
  }

  update(dt, time) {
    const { goal, pos, mesh, ride } = this, x = pos.x, z = pos.z;
    if (ride) pos.copy(ride.on.pos).add(ride.offset);
    else if (goal) {
      const dx = goal.to.x - x, dz = goal.to.z - z, d = Math.hypot(dx, dz), step = goal.speed * dt;
      if (d > 0.01) this.wantYaw = Math.atan2(dx, dz);
      if (d <= step) {
        pos.x = goal.to.x;
        pos.z = goal.to.z;
        if (goal.face != null) this.wantYaw = rad(goal.face);
        this.goal = null;
      } else {
        pos.x += (dx / d) * step;
        pos.z += (dz / d) * step;
      }
      const ground = this.raid.world.heightAt(pos.x, pos.z);
      pos.y += (ground - pos.y) * (1 - Math.exp(-dt * 14));
    }
    this.yaw += angleDiff(this.yaw, this.wantYaw) * (1 - Math.exp(-dt * TURN));
    const turn = dt / Math.max(0.01, this.lieTime);
    this.lie = this.lieTo > this.lie ? Math.min(this.lieTo, this.lie + turn) : Math.max(this.lieTo, this.lie - turn);
    const lie = smooth(this.lie);
    mesh.rotation.set((-Math.PI / 2) * lie, this.yaw, 0, 'YXZ');
    mesh.position.set(pos.x, pos.y + LIE_HEIGHT * lie, pos.z);
    poseChibiFeet(mesh, dt, ride ? 0 : pos.x - x, ride ? 0 : pos.z - z);
    poseChibi(mesh, { time, moving: goal ? 1 : 0, running: !!goal?.run });
  }

  dispose() {
    if (this.own) {
      this.raid.scene.remove(this.mesh);
      this.clip.dispose();
      return;
    }
    const { pos, rot, visible } = this.saved;
    this.mesh.position.copy(pos);
    this.mesh.rotation.copy(rot);
    this.mesh.visible = visible;
  }
}

/** 演出用的道具：馬車、箱子、牆塊、小船。直線移動，可以傾倒或沉下去 */
class PropActor {
  constructor(raid, { kind, at, face = 0, hide }, pos) {
    this.raid = raid;
    this.mesh = buildProp(kind);
    this.pos = pos;
    this.lift = at[2] ?? 0;
    this.yaw = rad(face);
    this.goal = null;
    this.fall = null; // 倒塌：{ tilt 弧度, sink 公尺, time, t }
    this.mesh.visible = !hide;
    raid.scene.add(this.mesh);
  }

  jump(pos) { this.pos.copy(pos); this.goal = null; }

  act({ face, hide, fall }) {
    if (face != null) this.yaw = rad(face);
    if (hide != null) this.mesh.visible = !hide;
    if (fall) this.fall = { tilt: rad(fall.tilt ?? 0), sink: fall.sink ?? 0, time: fall.time ?? 1, t: -(fall.delay ?? 0) };
  }

  update(dt) {
    const { goal, pos, mesh, fall } = this;
    if (goal) {
      const dx = goal.to.x - pos.x, dz = goal.to.z - pos.z, d = Math.hypot(dx, dz), step = goal.speed * dt;
      const k = d <= step ? 1 : step / d;
      pos.x += dx * k;
      pos.z += dz * k;
      if (k === 1) this.goal = null;
      const ground = this.raid.world.heightAt(pos.x, pos.z) + this.lift;
      pos.y += (ground - pos.y) * (1 - Math.exp(-dt * 14));
    }
    let tilt = 0, sink = 0;
    if (fall) {
      fall.t += dt;
      const k = clamp01(fall.t / fall.time) ** 2; // 越倒越快
      tilt = fall.tilt * k;
      sink = fall.sink * k;
    }
    mesh.position.set(pos.x, pos.y - sink, pos.z);
    mesh.rotation.set(tilt, this.yaw, 0, 'YXZ');
  }

  dispose() {
    this.raid.scene.remove(this.mesh);
    this.mesh.traverse((o) => o.geometry?.dispose()); // 材質是全部道具共用的
  }
}

/** 戰局裡的演出：觸發、排隊與播放。播放時 raid.update() 只更新這裡，其他全部停住 */
export class Cutscenes {
  /** test：開發模式試玩，包含 testOnly 的；seen：這個存檔看過的演出 id（once 用） */
  constructor(raid, { test = false, seen = [] } = {}) {
    this.raid = raid;
    this.rig = new CameraRig();
    this.focus = new THREE.Vector3();
    this.list = raid.bossTest ? [] : CUTSCENES.filter((s) => s.on && (!s.testOnly || test) && !(s.once && seen.includes(s.id)));
    this.watched = [];   // 這局看過的 once 演出 id
    this.queue = [];
    this.cur = null;
    this.actors = new Map();
    this.beams = new Map();
    this.clock = 0;      // 累計演出時間，讓水面在暫停時繼續流動
  }

  get active() { return !!this.cur; }

  // ---------- 觸發 ----------
  /**
   * 發生了某件事：播放符合的演出。live 是可以入鏡的本人 { 代號: 有 mesh、pos 的角色 }，
   * done 在全部播完後執行。回傳有沒有演出；沒有的話 done 不會執行。
   */
  emit(type, data = {}, live = {}, done = null) {
    if (!this.raid.player.alive || this.raid.ended) return false;
    const event = { type, map: this.raid.mapInfo.id, ...data };
    const hits = this.list.filter(({ on }) => on.type === type && Object.keys(on).every((k) => on[k] === event[k]));
    this.launch(hits, live, done);
    return hits.length > 0;
  }

  launch(scenes, live, done) {
    this.list = this.list.filter((s) => !scenes.includes(s));
    scenes.forEach((scene, i) => this.play(scene, live, i === scenes.length - 1 ? done : null));
  }

  /** 走到地點觸發的演出，每幀檢查 */
  checkAreas() {
    const { raid } = this, p = raid.player.pos;
    const hits = this.list.filter(({ on }) => on.type === 'area' && on.map === raid.mapInfo.id
      && Math.hypot((on.x + 0.5) * CELL - p.x, (on.y + 0.5) * CELL - p.z) <= on.r * CELL);
    if (hits.length) this.launch(hits, {}, null);
  }

  /** 播放一段演出（id 或資料）；正在播就排在後面 */
  play(scene, live = {}, done = null) {
    const entry = { scene: typeof scene === 'string' ? CUTSCENE[scene] : scene, live, done };
    if (this.cur) this.queue.push(entry);
    else this.begin(entry);
  }

  // ---------- 開始與結束 ----------
  begin({ scene, live, done }) {
    const { raid, rig } = this;
    if (scene.once) this.watched.push(scene.id);
    raid.closeInv();
    raid.dialogue.end();
    this.releaseInput();
    this.home = { pos: raid.camFocus.clone(), yaw: raid.view.yaw, pitch: raid.view.pitch, zoom: 1 };
    this.focus.copy(this.home.pos);
    Object.assign(rig, { yaw: this.home.yaw, pitch: this.home.pitch, zoom: 1 });
    this.cur = { scene, live, done, i: -1, t: 0, time: 0, line: null, cam: null, follow: null, shake: 0, fade: null, black: 0, skip: 0, leaving: null };
    this.actors = new Map();
    this.beams = new Map();
    for (const [id, def] of Object.entries(scene.props ?? {})) this.actors.set(id, new PropActor(raid, def, this.point(def.at)));
    for (const [id, def] of Object.entries(scene.actors ?? {})) this.addActor(id, def);
    for (const [id, def] of Object.entries(scene.beams ?? {})) this.addBeam(id, def);
    raid.showExtracts(false);
    raid.vision.setLit(true);
    raid.ui.cinema.open();
    this.nextStep();
    this.frame(0);
  }

  addActor(id, def) {
    const { raid } = this, npc = def.npc && QUEST_NPCS[def.npc];
    const look = npc?.look ?? def.look ?? { tunic: FACTIONS[def.faction].color, faction: def.faction };
    const mesh = makeChibi(look);
    setChibiArmor(mesh, (def.armor ?? npc?.armor ?? [null, null]).map((it) => it && makeItem(it)));
    setChibiWeapon(mesh, def.weapon ?? null);
    mesh.rotation.y = rad(def.face ?? 0);
    const actor = new Actor(raid, mesh, this.point(def.at), true);
    if (def.lie) actor.act({ lie: true });
    mesh.visible = !def.hide;
    this.actors.set(id, actor);
  }

  /** 沖天的光柱：一開始看不到，由步驟的 beam 調亮 */
  addBeam(id, { at, radius = 2, height = 40, color }) {
    // 好幾層由粗到細疊起來，邊緣才會柔和
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1.35, 1, height, 24, 1, true).translate(0, height / 2, 0),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), BEAM_LAYERS);
    const size = new THREE.Matrix4();
    for (let k = 0; k < BEAM_LAYERS; k++) {
      const r = radius * (k + 1) / BEAM_LAYERS;
      mesh.setMatrixAt(k, size.makeScale(r, 1, r));
    }
    mesh.position.copy(this.point(at));
    this.raid.scene.add(mesh);
    this.beams.set(id, { mesh, from: 0, to: 0, time: 0, t: 0 });
  }

  /** 演員；第一次用到本人時才借用模型 */
  actor(id) {
    if (!this.actors.has(id)) {
      const unit = id === 'player' ? this.raid.player : this.cur.live[id];
      if (!unit) throw new Error(`演出 ${this.cur.scene.id} 沒有演員「${id}」`);
      const actor = new Actor(this.raid, unit.mesh, unit.pos, false);
      unit.clip?.set(false);
      unit.mesh.visible = true;
      this.actors.set(id, actor);
    }
    return this.actors.get(id);
  }

  /** 位置：格子 [x, y]、[x, y, 離地公尺]、演員代號，或 [演員代號, dx, dy] */
  point(at) {
    if (typeof at === 'string') return this.actor(at).pos.clone();
    if (typeof at[0] === 'string') {
      const p = this.actor(at[0]).pos.clone();
      p.x += at[1] * CELL;
      p.z += at[2] * CELL;
      p.y = this.raid.world.heightAt(p.x, p.z);
      return p;
    }
    const x = (at[0] + 0.5) * CELL, z = (at[1] + 0.5) * CELL;
    return new THREE.Vector3(x, this.raid.world.heightAt(x, z) + (at[2] ?? 0), z);
  }

  /** 演出用的按鍵不要帶回戰局（例如按住空白鍵跳過後立刻翻滾） */
  releaseInput() {
    const { input } = this.raid;
    input.pressed.clear();
    for (const code of ['Space', 'KeyE']) input.keys.delete(code);
    input.mouse.down = false;
  }

  finish() {
    const { raid } = this, { done } = this.cur;
    this.clear();
    const next = this.queue.shift();
    if (next) this.begin(next);
    done?.();
  }

  /** 收掉畫面與演員，不執行 done */
  clear() {
    const { raid } = this;
    for (const actor of this.actors.values()) actor.dispose();
    this.actors.clear();
    for (const { mesh } of this.beams.values()) {
      raid.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.beams.clear();
    raid.setLight(null);
    this.cur = null;
    this.releaseInput();
    raid.showExtracts(true);
    raid.vision.setLit(false);
    raid.ui.cinema.close();
  }

  /** 戰局結束（放棄、釋放場景）：全部取消 */
  abort() {
    this.queue.length = 0;
    if (this.cur) this.clear();
  }

  // ---------- 播放 ----------
  update(dt) {
    const { cur } = this, { input } = this.raid;
    cur.t += dt;
    cur.time += dt;
    this.clock += dt;
    if (cur.leaving) {
      cur.leaving.t += dt;
      if (cur.leaving.t >= cur.leaving.time) { this.finish(); return; }
    } else {
      cur.skip = input.isDown('Space') ? cur.skip + dt : 0;
      this.raid.ui.cinema.skip(clamp01(cur.skip / SKIP_HOLD));
      if (cur.skip >= SKIP_HOLD) this.leave(true);
      else if (this.stepDone()) this.nextStep();
    }
    this.frame(dt);
  }

  stepDone() {
    const { cur } = this;
    const { wait = 0, line } = cur.scene.steps[cur.i];
    if (line && cur.line) {
      if (cur.t < lineTime(line)) return false;
      cur.line = null;
      this.raid.ui.cinema.line(null);
    }
    return wait === 'move' ? [...this.actors.values()].every((a) => !a.goal) : cur.t >= wait;
  }

  nextStep() {
    const { cur, raid } = this, step = cur.scene.steps[++cur.i];
    cur.t = 0;
    if (!step) { this.leave(false); return; }
    for (const [id, a] of Object.entries(step.act ?? {})) {
      const actor = this.actor(id);
      if (a.at) actor.jump(this.point(a.at));
      if (a.ride) actor.ride = { on: this.actor(a.ride[0]), offset: new THREE.Vector3(...a.ride.slice(1)) };
      actor.act(a);
    }
    for (const [id, m] of Object.entries(step.move ?? {})) {
      this.actor(id).goal = { to: this.point(m.to), speed: m.speed ?? (m.run ? RUN : WALK), run: m.run, face: m.face };
    }
    if (step.camera) this.aimCamera(step.camera);
    if (step.fade) cur.fade = { from: cur.black, to: step.fade.to, color: step.fade.color ?? '#000', time: step.fade.time ?? 0, t: 0 };
    if (step.light) raid.setLight(step.light);
    for (const [id, { to, time = 0 }] of Object.entries(step.beam ?? {})) {
      const b = this.beams.get(id);
      Object.assign(b, { from: b.mesh.material.opacity, to, time, t: 0 });
    }
    if (step.shake) cur.shake = Math.max(cur.shake, step.shake);
    if (step.sound) SOUNDS[step.sound]();
    for (const at of step.smoke ?? []) raid.effects.smoke(this.point(at).add(new THREE.Vector3(0, SMOKE_LIFT, 0)), Math.random() * Math.PI * 2);
    cur.line = step.line ?? null;
    raid.ui.cinema.line(cur.line);
  }

  aimCamera({ at, zoom, yaw, pitch, time = 0, follow = false }) {
    const { cur, rig, focus } = this;
    const from = { pos: focus.clone(), yaw: rig.yaw, pitch: rig.pitch, zoom: rig.zoom };
    const to = { pos: at ? this.point(at) : focus.clone(), yaw: yaw == null ? rig.yaw : rad(yaw), pitch: pitch == null ? rig.pitch : rad(pitch), zoom: zoom ?? rig.zoom };
    // 拉近時看身體中段，遊戲鏡頭的距離則看腳下
    if (at) to.pos.y += FACE_HEIGHT * clamp01((1 - to.zoom) * 2);
    cur.cam = { from, to, time, t: 0 };
    cur.follow = follow ? { actor: this.actor(at), offset: to.pos.clone().sub(this.actor(at).pos) } : null;
  }

  /** 演完：鏡頭回到玩家身上。跳過或畫面已經全黑／全白就直接切回去 */
  leave(skipped) {
    const { cur } = this;
    cur.line = null;
    this.raid.ui.cinema.line(null);
    if (skipped) {
      cur.fade = { from: cur.black, to: 1, color: '#000', time: CUT_TIME, t: 0 };
      cur.leaving = { t: 0, time: CUT_TIME };
    } else if (cur.black > 0.9) cur.leaving = { t: 0, time: 0 };
    else {
      const { rig, focus } = this;
      cur.follow = null;
      cur.cam = { from: { pos: focus.clone(), yaw: rig.yaw, pitch: rig.pitch, zoom: rig.zoom }, to: this.home, time: RETURN_TIME, t: 0 };
      cur.leaving = { t: 0, time: RETURN_TIME };
    }
  }

  /** 依目前的進度擺好演員、鏡頭與淡入淡出 */
  frame(dt) {
    const { raid, cur, rig, focus } = this;
    for (const actor of this.actors.values()) actor.update(dt, cur.time);
    for (const b of this.beams.values()) {
      b.t += dt;
      b.mesh.material.opacity = b.from + (b.to - b.from) * (b.time > 0 ? clamp01(b.t / b.time) : 1);
      b.mesh.visible = b.mesh.material.opacity > 0.001;
    }
    raid.fadeLight(dt);
    if (cur.follow) cur.cam.to.pos.copy(cur.follow.actor.pos).add(cur.follow.offset);
    if (cur.cam) {
      const { from, to, time } = cur.cam;
      cur.cam.t += dt;
      const k = time > 0 ? smooth(clamp01(cur.cam.t / time)) : 1;
      focus.lerpVectors(from.pos, to.pos, k);
      rig.yaw = from.yaw + angleDiff(from.yaw, to.yaw) * k;
      rig.pitch = from.pitch + (to.pitch - from.pitch) * k;
      rig.zoom = from.zoom + (to.zoom - from.zoom) * k;
    }
    cur.shake = Math.max(0, cur.shake - dt * 0.9);
    const jolt = () => (Math.random() - 0.5) * cur.shake * rig.zoom;
    rig.place(raid.camera, focus.x + jolt(), focus.y + jolt(), focus.z + jolt());
    raid.placeSun(focus);
    raid.vision.cutaway.update(focus, dt, raid.camera, rig.yaw);
    raid.effects.update(dt);
    if (cur.fade) {
      const f = cur.fade;
      f.t += dt;
      cur.black = f.from + (f.to - f.from) * (f.time > 0 ? clamp01(f.t / f.time) : 1);
      raid.ui.cinema.fade(cur.black, f.color);
    }
  }
}
