import * as THREE from 'three';
import { CAMERA, CELL } from '../config.js';
import { CUTSCENES, CUTSCENE } from '../data/cutscenes.js';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { makeItem } from '../data/items.js';
import { angleDiff } from '../core/util.js';
import { buildProp } from './propArt.js';
import { FLESH_CUT, PARRY_CLANG } from '../data/meleeSounds.js';
import { playBlip, playLayers, playNoise, playTone } from '../core/audio.js';
import { SOUNDS as LAUNCH_SOUNDS } from '../data/weaponSounds.js';
import { stepSound } from '../data/bodySounds.js';
import { blips, voiceOf, VOICE_VOLUME } from '../data/voices.js';
import { CameraRig } from './cameraRig.js';
import { crouchFeet, footfall, makeChibi, poseChibi, poseChibiFeet, setChibiArmor, setChibiPack, setChibiWeapon } from './chibi.js';
import { FACTIONS } from './factions.js';
import { closeEyes, makeFall, poseFall } from './fallMotion.js';
import { makeBossModel, makeRaven } from './bossModels.js';
import { poseRavenCape, RAVEN_HAIR } from './ravenModel.js';
import { makeRise, riseEyes } from './riseMotion.js';
import { aimPoint, RoninStage, StageBlade, StageBolt, stageBlood, stageClash, stageShot, StageSwing } from './stageFight.js';
import { makeStageChip, makeTraderModel, poseTrader } from './traderModels.js';
import { makeVisClip } from './vision.js';
import { CityWall, Factory, Gust } from './wallBlast.js';
import { DEFAULT_NAME } from '../data/playerName.js';
import { askName, closeNameDialog } from '../ui/nameDialog.js';
import { REPLY_SPEAKER } from '../data/nameReplies.js';

const SHOWN_FRAMES = 2;    // 更新到第幾幀時，前一幀已經在畫面上
const SKIP_HOLD = 1;       // 按住空白鍵幾秒跳過
const RETURN_TIME = 0.7;   // 演完鏡頭回到玩家身上的時間
const CUT_TIME = 0.25;     // 跳過時先淡到黑的時間
const WALK = 2.2, RUN = 5.5;
const TURN = 9;            // 轉身快慢
const FACE_HEIGHT = 1;     // 鏡頭拉近時改看身體中段（公尺）
const LINE_TIME = [1.3, 0.15]; // 台詞沒寫 time 時停留的秒數：基本＋每個字
const SMOKE_LIFT = 0.5;
const STEP_VOLUME = 0.2;   // 演員走在鏡頭前的腳步聲，越遠越小，STEP_RANGE 公尺外聽不到
const STEP_RANGE = 26;
const KNOCK_GAP = 0.22;    // 'knock' 每一下隔幾秒，馬車的 jolt 要對上
const BEAM_LAYERS = 28;

const BEAM_SHARE = 10 / BEAM_LAYERS; // 層數越多越柔和，每層按比例變淡

const rad = (deg) => (deg * Math.PI) / 180;
const smooth = (k) => k * k * (3 - 2 * k);
const EASE = { smooth, linear: (k) => k, in: (k) => k * k * k, out: (k) => 1 - (1 - k) ** 3 };
const SWAY = 0.012;        // 手持晃動 1 時鏡頭轉動的幅度（弧度）
const lineTime = ({ text, time }) => time ?? LINE_TIME[0] + text.length * LINE_TIME[1];
/** 固定亂數：每次播放的倒法都一樣，鏡頭才對得準 */
const seeded = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const clamp01 = (k) => Math.min(1, Math.max(0, k));

/** 不是整件移動的道具：有自己的模擬 */
const BLAST_PROPS = { citywall: CityWall, factory: Factory, gust: Gust, bolt: StageBolt };

/** 演員填 shade 時全身用這種深色，只看得出輪廓 */
function silhouette(mesh, color) {
  const dark = new THREE.MeshStandardMaterial({ color, roughness: 1 });
  mesh.traverse((o) => { if (o.isMesh) o.material = dark; });
}

/** 演員填 dim 時保留原本的配色，全身乘暗 */
function dimmed(mesh, k) {
  const made = new Map();
  mesh.traverse((o) => {
    if (!o.isMesh) return;
    if (!made.has(o.material)) {
      const m = o.material.clone();
      m.color.multiplyScalar(k);
      made.set(o.material, m);
    }
    o.material = made.get(o.material);
  });
}

/** 渡鴉的臉藏在兜帽的陰影裡：頭上除了兜帽，臉、面罩與頭髮全部塗黑 */
const HOOD_SHADOW = new THREE.MeshBasicMaterial({ color: 0x050609 });
function hideFace(part) {
  if (part.name === 'hood') return;
  if (part.isMesh) part.material = HOOD_SHADOW;
  part.children.forEach(hideFace);
}

const SOUNDS = {
  // 大火：低沉的呼嘯加上木頭爆裂聲
  blaze: () => {
    playNoise({ vol: 0.4, from: 320, to: 130, dur: 3.2, type: 'lowpass' });
    for (let k = 0; k < 14; k++) setTimeout(() => playNoise({ vol: 0.1 + (k % 4) * 0.05, from: 2600 - (k * 391) % 1500, to: 600, dur: 0.035, q: 2 }), k * 190 + (k * 67) % 130);
  },
  cut: () => playLayers(FLESH_CUT, 0.5),
  xbow: () => playLayers(LAUNCH_SOUNDS.xbowShot, 0.6),
  split: () => { playLayers(PARRY_CLANG, 0.6); playNoise({ vol: 0.5, from: 2600, to: 700, dur: 0.1, q: 1.2 }); },
  clang: () => playLayers(PARRY_CLANG, 0.16),
  flick: () => playNoise({ vol: 0.4, from: 900, to: 4200, dur: 0.16, type: 'bandpass', q: 0.8 }),
  stab: () => { playNoise({ vol: 0.5, from: 900, to: 160, dur: 0.12, type: 'lowpass' }); playTone(1900, 0.5, 0.05, 'triangle'); playTone(2870, 0.35, 0.03, 'sine'); },
  whirl: () => { for (let k = 0; k < 5; k++) setTimeout(() => playNoise({ vol: 0.16 + k * 0.05, from: 500, to: 1700, dur: 0.12, type: 'bandpass', q: 1 }), k * 130); },
  // 爆炸：尖銳的爆裂、壓下去的低頻、拖長的轟隆
  blast: () => {
    playNoise({ vol: 1, from: 5200, to: 500, dur: 0.16, type: 'lowpass' });
    playNoise({ vol: 1, from: 1100, to: 45, dur: 1.5, type: 'lowpass' });
    playNoise({ vol: 0.8, from: 260, to: 32, dur: 3.4, type: 'lowpass' });
    for (const [f, dur, vol, d] of [[74, 0.35, 0.5, 0], [48, 0.9, 0.5, 60], [33, 1.8, 0.4, 160]]) setTimeout(() => playTone(f, dur, vol, 'sine'), d);
  },
  crack: () => { for (const [k, d] of [0, 70, 260, 330, 380, 620, 660, 760, 830].entries()) setTimeout(() => { playNoise({ vol: 0.3 + k * 0.04, from: 3200 - (k % 3) * 700, to: 300, dur: 0.07, q: 1.4 }); playNoise({ vol: 0.35, from: 240, to: 70, dur: 0.16, type: 'lowpass' }); }, d); },
  debris: () => { for (let k = 0; k < 16; k++) setTimeout(() => playNoise({ vol: 0.5 * (1 - k / 22), from: 620 - (k * 137) % 380, to: 70, dur: 0.12 + (k % 4) * 0.05, type: 'lowpass' }), k * 85 + (k * 53) % 70); },
  gust: () => { playNoise({ vol: 0.8, from: 200, to: 1300, dur: 0.35, type: 'bandpass', q: 0.7 }); setTimeout(() => playNoise({ vol: 0.8, from: 1300, to: 120, dur: 1.4, type: 'bandpass', q: 0.6 }), 250); },
  rumble: () => { playNoise({ vol: 0.9, from: 220, to: 40, dur: 2.2, type: 'lowpass' }); playTone(46, 1.8, 0.3, 'sine'); },
  sting: () => { playTone(98, 0.9, 0.22, 'sawtooth'); playNoise({ vol: 0.5, from: 500, to: 80, dur: 0.5, type: 'lowpass' }); },
  cart: () => { for (let k = 0; k < 9; k++) setTimeout(() => playNoise({ vol: 0.16 + (k % 3) * 0.05, from: 260 - (k % 2) * 70, to: 90, dur: 0.16, q: 2 }), k * 330 + (k % 3) * 40); },
  bell: () => {
    for (const d of [0, 1100]) for (const [f, dur, vol] of [[196, 2.6, 0.2], [392, 1.9, 0.12], [470, 1.5, 0.09], [588, 1.1, 0.06]]) setTimeout(() => playTone(f, dur, vol, 'sine'), d);
  },
  march: () => { for (let k = 0; k < 5; k++) setTimeout(() => { playNoise({ vol: 0.4, from: 240, to: 70, dur: 0.14, type: 'lowpass' }); playNoise({ vol: 0.12, from: 3200, to: 1500, dur: 0.08, type: 'bandpass', q: 2 }); }, k * 560); },
  boots: () => { for (let k = 0; k < 9; k++) setTimeout(() => playNoise({ vol: 0.13, from: 700, to: 180, dur: 0.06, q: 2 }), k * 170 + (k % 3) * 35); },
  cock: () => { for (const d of [0, 90, 150, 260, 330]) setTimeout(() => { playNoise({ vol: 0.22, from: 2400, to: 900, dur: 0.05, q: 3 }); playTone(900, 0.03, 0.04, 'square'); }, d); },
  slam: () => { playNoise({ vol: 1, from: 300, to: 60, dur: 0.35, type: 'lowpass' }); playTone(60, 0.5, 0.35, 'sine'); },
  riser: () => { playNoise({ vol: 0.35, from: 90, to: 1600, dur: 1.4, type: 'bandpass', q: 1.5 }); for (let k = 0; k < 6; k++) setTimeout(() => playTone(70 + k * 9, 0.5, 0.06 + k * 0.02, 'sawtooth'), k * 220); },
  ring: () => { playTone(3100, 3.2, 0.05, 'sine'); playTone(3135, 2.6, 0.03, 'sine'); },
  heart: () => { for (const d of [0, 190, 950, 1140]) setTimeout(() => playTone(d % 950 ? 44 : 54, 0.22, 0.4, 'sine'), d); },
  water: () => { for (let k = 0; k < 4; k++) setTimeout(() => playNoise({ vol: 0.12, from: 700, to: 240, dur: 0.7, type: 'lowpass' }), k * 1100); },
  latch: () => { for (const [d, f] of [[0, 1500], [140, 900]]) setTimeout(() => playNoise({ vol: 0.3, from: f, to: f / 3, dur: 0.07, q: 3 }), d); },
  creak: () => { for (let k = 0; k < 6; k++) setTimeout(() => playTone(150 + (k % 3) * 28 + k * 9, 0.16, 0.035, 'sawtooth'), k * 130); playNoise({ vol: 0.16, from: 300, to: 120, dur: 0.8, type: 'lowpass' }); },
  drag: () => { for (let k = 0; k < 4; k++) setTimeout(() => playNoise({ vol: 0.26, from: 320, to: 150, dur: 0.3, q: 1.4 }), k * 230); },
  cloth: () => { playNoise({ vol: 0.3, from: 1900, to: 500, dur: 0.22, q: 0.8 }); },
  buckle: () => { playNoise({ vol: 0.3, from: 2600, to: 900, dur: 0.06, q: 4 }); playTone(70, 0.16, 0.22, 'sine'); },
  lamp: () => { playNoise({ vol: 0.22, from: 500, to: 1500, dur: 0.2, q: 1 }); playTone(520, 0.12, 0.03, 'sine'); },
  quill: () => { for (let k = 0; k < 7; k++) setTimeout(() => playNoise({ vol: 0.09, from: 3400 - (k % 2) * 900, to: 2300, dur: 0.08, q: 2 }), k * 125); },
  book: () => { playNoise({ vol: 0.5, from: 480, to: 90, dur: 0.16, type: 'lowpass' }); },
  knock: () => { for (const k of [0, 1, 2]) setTimeout(() => playNoise({ vol: 0.5, from: 420, to: 160, dur: 0.09, q: 3 }), k * KNOCK_GAP * 1000); },
};

/** 演出中的一個角色：另外擺的演員，或借用場上本人的模型（演完放回原位） */
class Actor {
  constructor(raid, mesh, pos, own) {
    this.raid = raid;
    this.mesh = mesh;
    this.pos = pos.clone();
    this.own = own;          // true = 演員，演完移除
    this.yaw = this.wantYaw = mesh.rotation.y;
    this.fall = null;        // 倒下（fallMotion.js），倒下後一直維持倒地姿勢
    this.rise = null;        // 爬起來（riseMotion.js）
    this.t = 0;              // 倒下或爬起來過了幾秒
    this.goal = null;        // 移動中：{ to, speed, run, face }
    this.motion = null;      // 正在播的招式影格 { id, t }，只有用影格動作的 Boss 有；播完停在最後一格
    this.aimK = this.aimTo = 0; // 舉槍程度
    this.crouchK = this.crouchTo = 0; // 蹲下程度
    this.signalK = this.signalTo = 0; // 舉拳示意的程度
    this.swing = null;       // 正在揮的武器（stageFight.js 的 StageSwing）
    this.stage = null;       // 浪人的招式與刀光（stageFight.js 的 RoninStage）
    this.leap = null;        // 跳起來：{ height, time, t }
    this.recoil = 0;         // 剛開槍的後座
    this.gesture = null;     // 商人的手勢（traderModels.js 的 STAGE_POSES）
    this.saved = own ? null : { pos: mesh.position.clone(), rot: mesh.rotation.clone(), visible: mesh.visible };
    if (own) {
      this.clip = makeVisClip(mesh, raid.vision);
      this.clip.set(false);
      raid.scene.add(mesh);
    }
  }

  /** 借用的本人整隻顯示，不照玩家視野裁切。觸發演出的那一幀視野還會再算一次，所以每幀都要設 */
  reveal() {
    if (this.own) return;
    this.mesh.visible = !this.hidden;
    this.borrowed?.set(false);
    this.borrowed?.hide(false);
  }

  /** 位置直接換過去 */
  jump(pos) {
    this.pos.copy(pos);
    this.goal = null;
    this.ride = null;
  }

  act({ face, fall, rise, hide, weapon, clip, aim, crouch, signal, gesture, swing, leap, bloody }) {
    if (gesture !== undefined) this.gesture = gesture;
    if (face != null) this.wantYaw = rad(face);
    if (clip !== undefined) this.motion = clip && { id: clip, t: 0 };
    if (swing) this.swing = new StageSwing(this.mesh.userData.weaponId, swing);
    if (leap) this.leap = { ...leap, t: 0 };
    if (bloody != null) this.stage.blood.visible = bloody;
    if (aim != null) this.aimTo = aim ? 1 : 0;
    if (crouch != null) this.crouchTo = crouch ? 1 : 0;
    if (signal != null) this.signalTo = signal ? 1 : 0;
    if (fall) this.drop(fall);
    if (rise && this.fall) {
      this.rise = makeRise(this.fall, rise === true ? undefined : rise);
      this.t = 0;
    }
    if (hide != null) {
      this.hidden = hide;
      this.mesh.visible = !hide;
    }
    if (weapon !== undefined && this.own) {
      setChibiWeapon(this.mesh, weapon);
      this.clip.track(this.mesh.userData.weaponMesh);
    }
  }

  /** 倒下：push 是被推往的方向（度，相對面向；180 = 往後） */
  drop({ kind = 'front', push = 180, side = 1, delay = 0, laid = false, seed = 7 }) {
    this.goal = this.swing = null;
    this.rise = null;
    this.yaw = this.wantYaw;
    this.fall = makeFall(this.mesh, { kind, side, push: rad(push), origin: this.pos, yaw: this.yaw, random: seeded(seed) });
    this.t = laid ? this.fall.duration : -delay;
    this.landed = laid;
  }

  /** 倒下、躺著與爬起來。回傳 false = 已經站好了 */
  lying(dt, state) {
    const { fall, rise, mesh } = this;
    if (!fall) return false;
    this.t += dt;
    if (rise) {
      if (this.t >= rise.duration) {
        this.fall = this.rise = null;
        closeEyes(mesh, 0);
        return false;
      }
      poseFall(mesh, rise, this.t, state);
      closeEyes(mesh, riseEyes(rise, this.t));
      return true;
    }
    poseFall(mesh, fall, Math.min(fall.duration, Math.max(0, this.t)), state);
    if (!this.landed && this.t >= (fall.fly?.land ?? fall.duration * 0.7)) {
      this.landed = true;
      for (let k = 0; k < 3; k++) this.raid.effects.dust(mesh.position);
    }
    return true;
  }

  update(dt, time) {
    const { goal, pos, mesh, ride } = this, x = pos.x, z = pos.z;
    this.reveal();
    if (ride) pos.copy(ride.on.pos).add(ride.offset);
    else if (goal) {
      const dx = goal.to.x - x, dz = goal.to.z - z, d = Math.hypot(dx, dz), step = goal.speed * dt;
      if (d > 0.01 && !goal.back) this.wantYaw = Math.atan2(dx, dz);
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
    if (this.lying(dt, { time, calm: true })) return;
    mesh.rotation.set(0, this.yaw, 0, 'YXZ');
    mesh.position.copy(pos);
    if (this.leap) {
      const k = (this.leap.t += dt) / this.leap.time;
      if (k < 1) mesh.position.y += 4 * this.leap.height * k * (1 - k);
      else this.leap = null;
    }
    const swing = this.swing?.advance(dt) ?? null;
    if (!swing) this.swing = null;
    poseChibiFeet(mesh, dt, ride ? 0 : pos.x - x, ride ? 0 : pos.z - z, 0, null, swing?.attackMotion ?? null);
    if (!ride && footfall(mesh)) this.raid.cutscenes.step(pos, !!goal?.run);
    this.aimK += (this.aimTo - this.aimK) * (1 - Math.exp(-dt * 8));
    this.recoil *= Math.exp(-dt * 14);
    this.crouchK += ((goal ? 0 : this.crouchTo) - this.crouchK) * (1 - Math.exp(-dt * 11)); // 走動時站起來，停下才蹲
    this.signalK += (this.signalTo - this.signalK) * (1 - Math.exp(-dt * 12));
    if (this.crouchK > 0.01) crouchFeet(mesh, this.crouchK);
    poseChibi(mesh, { crouch: this.crouchK, signal: this.signalK, time, moving: goal ? 1 : 0, running: !!goal?.run && !swing, calm: !this.aimTo && !swing, aimK: this.aimK, recoil: this.recoil, ...swing });
    if (this.motion) this.motion.t += dt;
    mesh.userData.ownPose?.({ time, dt, pos, yaw: this.yaw, moving: !!goal, running: !!goal?.run, clip: this.motion?.id, t: this.motion?.t, aimK: this.aimK, gesture: this.gesture }); // 有專屬姿勢的 Boss 與手下
  }

  dispose() {
    if (this.own) {
      this.raid.scene.remove(this.mesh);
      this.stage?.dispose(this.raid.scene);
      this.clip.dispose();
      return;
    }
    if (this.fall) closeEyes(this.mesh, 0);
    const { pos, rot, visible } = this.saved;
    this.mesh.position.copy(pos);
    this.mesh.rotation.copy(rot);
    this.mesh.visible = visible;
  }
}

/** 演出用的道具：馬車、箱子、牆塊、小船。直線移動，可以傾倒或沉下去 */
class PropActor {
  constructor(raid, { kind, at, face = 0, hide, faction }, pos) {
    this.raid = raid;
    this.mesh = kind === 'chip' ? makeStageChip() : buildProp(kind, faction);
    this.pos = pos;
    this.lift = at[2] ?? 0;
    this.yaw = rad(face);
    this.goal = null;
    this.turn = null; // 慢慢轉向：{ from, to, time, t }，門板用
    this.fall = null; // 倒塌：{ tilt 弧度, sink 公尺, time, t }
    this.shake = null; // 裡面的東西在撞：{ power, hits, t }
    this.rolled = 0;  // 馬車一共走了幾公尺
    this.mesh.visible = !hide;
    raid.scene.add(this.mesh);
  }

  jump(pos) { this.pos.copy(pos); this.goal = null; }

  act({ face, time = 0, hide, fall, jolt, lamp }) {
    if (lamp != null) this.mesh.userData.lamp.visible = lamp;
    if (jolt) this.shake = { power: jolt.power ?? 1, hits: jolt.hits ?? 1, t: 0 };
    if (face != null && time) this.turn = { from: this.yaw, to: rad(face), time, t: 0 };
    else if (face != null) { this.yaw = rad(face); this.turn = null; }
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
      this.rolled += (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) * k; // 往車頭方向走是正的
      if (k === 1) this.goal = null;
      const ground = this.raid.world.heightAt(pos.x, pos.z) + this.lift;
      pos.y += (ground - pos.y) * (1 - Math.exp(-dt * 14));
    }
    if (this.turn) {
      const { from, to, time } = this.turn;
      const k = clamp01((this.turn.t += dt) / time);
      this.yaw = from + (to - from) * smooth(k);
      if (k === 1) this.turn = null;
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
    if (mesh.userData.wheels) this.rattle(dt);
  }

  /** 馬車：輪子依走過的距離滾動，車身在石板路上顛簸，箱子被撞時整台跳一下再晃幾下 */
  rattle(dt) {
    const { body, wheels, radius } = this.mesh.userData, { rolled, shake } = this;
    for (const w of wheels) w.rotation.x = rolled / radius;
    let hop = 0, sway = Math.sin(rolled * 5.3) * 0.024 + Math.sin(rolled * 8.9) * 0.014, nod = Math.sin(rolled * 6.7 + 1) * 0.015;
    if (shake) {
      shake.t += dt;
      for (let n = 0; n < shake.hits; n++) {
        const t = shake.t - n * KNOCK_GAP;
        if (t <= 0) continue;
        const side = n % 2 ? -1 : 1, fade = shake.power * Math.exp(-t * 8);
        hop += Math.max(0, Math.sin(Math.min(t / 0.13, 1) * Math.PI)) * 0.07 * shake.power;
        sway += side * Math.sin(t * 42) * 0.075 * fade;
        nod += Math.sin(t * 35) * 0.035 * fade;
      }
      if (shake.t > shake.hits * KNOCK_GAP + 0.9) this.shake = null;
    }
    body.position.y = hop + Math.abs(Math.sin(rolled * 7.1)) * 0.022;
    body.rotation.set(nod, 0, sway);
    this.mesh.position.y += Math.max(0, hop - 0.05); // 撞得夠大力時連輪子一起離地
  }

  dispose() {
    this.raid.scene.remove(this.mesh);
    this.mesh.traverse((o) => { o.geometry?.dispose(); if (o.userData.ownMaterial) { o.material.map?.dispose(); o.material.dispose(); } }); // 其他材質是全部道具共用的
  }
}

/** 戰局裡的演出：觸發、排隊與播放。播放時 raid.update() 只更新這裡，其他全部停住 */
export class Cutscenes {
  /** test：開發模式試玩，包含 testOnly 的；seen：這個存檔看過的演出 id（once 用）；only：只有這一段會播（特殊事件模擬器） */
  constructor(raid, { test = false, seen = [], only = null } = {}) {
    this.raid = raid;
    this.rig = new CameraRig();
    this.focus = new THREE.Vector3();
    this.list = raid.bossTest ? [] : only ? [CUTSCENE[only]] : CUTSCENES.filter((s) => s.on && (!s.testOnly || test) && !(s.once && seen.includes(s.id)) && !(s.again && !seen.includes(s.again)));
    this.watched = [];   // 這局看過的 once 演出 id
    this.queue = [];
    this.shown = 0;  // 演出畫過幾幀（到 SHOWN_FRAMES 為止）
    this.held = [];  // 等畫面出來才執行的聲音與字幕（見 whenShown）
    this.cur = null;
    this.skipped = false; // 上一段（或正在收尾的這段）是不是被跳過的
    this.actors = new Map();
    this.beams = new Map();
    this.clock = 0;      // 累計演出時間，讓水面在暫停時繼續流動
  }

  get active() { return !!this.cur; }

  // ---------- 觸發 ----------
  /**
   * 發生了某件事：播放符合的演出。live 是可以入鏡的本人 { 代號: 有 mesh、pos 的角色 }，
   * live.worn 是步驟 wear 會動到的裝備，live.name、live.named(名字) 是步驟 ask 沒輸入時用的名字與回答（見 data/cutscenes.js）。done 在全部播完後執行。回傳有沒有演出；沒有的話 done 不會執行。
   */
  emit(type, data = {}, live = {}, done = null) {
    if (!this.raid.player.alive || this.raid.ended) return false;
    const event = { type, map: this.raid.mapInfo.id, ...data };
    const hits = this.list.filter(({ on }) => on?.type === type && Object.keys(on).every((k) => on[k] === event[k]));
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
    const hits = this.list.filter(({ on }) => on?.type === 'area' && on.map === raid.mapInfo.id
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
    this.home = { pos: raid.camFocus.clone(), yaw: raid.view.yaw, pitch: raid.view.pitch, zoom: 1, roll: 0, fov: CAMERA.fov };
    this.focus.copy(this.home.pos);
    Object.assign(rig, { yaw: this.home.yaw, pitch: this.home.pitch, zoom: 1, roll: 0 });
    this.fov = CAMERA.fov;
    this.cur = { scene, live, done, i: -1, t: 0, time: 0, line: null, cam: null, follow: null, sway: 0, speed: 1, eyes: null, open: 1, blur: 0, shake: 0, fade: null, black: 0, skip: 0, leaving: null, asking: false, name: live.name ?? DEFAULT_NAME, cues: [], focus: null };
    this.actors = new Map();
    this.beams = new Map();
    raid.hideout?.showDoor(!scene.props?.door);
    for (const [id, def] of Object.entries(scene.props ?? {})) this.actors.set(id, new (def.weapon ? StageBlade : BLAST_PROPS[def.kind] ?? PropActor)(raid, def, this.point(def.at)));
    for (const [id, def] of Object.entries(scene.actors ?? {})) this.addActor(id, def);
    for (const [id, def] of Object.entries(scene.beams ?? {})) this.addBeam(id, def);
    if (scene.empty) for (const e of raid.enemies) e.mesh.visible = false; // 演完由 updateVisibility 恢復
    if (scene.noBodies) this.showBodies(false);
    raid.showExtracts(false);
    raid.vision.setLit(true);
    raid.ui.cinema.open();
    this.nextStep();
    this.frame(0);
  }

  addActor(id, def) {
    const { raid } = this;
    const trader = def.trader ?? QUEST_NPCS[def.npc]?.trader;
    if (trader) { // 商人有自己的模型與隨身物，不穿盔甲也不拿武器
      const mesh = makeTraderModel(trader);
      mesh.userData.ownPose = (st) => poseTrader(mesh, st);
      mesh.rotation.y = rad(def.face ?? 0);
      const actor = new Actor(raid, mesh, this.point(def.at), true);
      actor.act({ hide: !!def.hide, gesture: def.gesture ?? null });
      this.actors.set(id, actor);
      return;
    }
    if (def.boss) { // Boss 的替身：另外做一個模型，不需要本人在場
      const mesh = makeBossModel(def.boss);
      const stage = def.boss === 'ronin' ? new RoninStage(raid, mesh, this.rig) : null;
      if (stage) mesh.userData.ownPose = (st) => stage.pose(st);
      mesh.rotation.y = rad(def.face ?? 0);
      const actor = new Actor(raid, mesh, this.point(def.at), true);
      actor.stage = stage;
      actor.act({ hide: !!def.hide });
      this.actors.set(id, actor);
      return;
    }
    if (def.raven) {
      const { weapon = 'crossbow', spare = 'longsword', hair = 0 } = def.raven, mesh = makeRaven(weapon, spare, RAVEN_HAIR[hair]);
      if (def.dim) dimmed(mesh, def.dim);
      hideFace(mesh.userData.head);
      mesh.userData.ownPose = ({ dt, time, moving }) => poseRavenCape(mesh, { dt, time, moving: moving ? 1 : 0 });
      mesh.rotation.y = rad(def.face ?? 0);
      const actor = new Actor(raid, mesh, this.point(def.at), true);
      actor.act({ hide: !!def.hide });
      this.actors.set(id, actor);
      return;
    }
    const npc = def.npc && QUEST_NPCS[def.npc];
    const look = npc?.look ?? def.look ?? { tunic: FACTIONS[def.faction].color, accent: FACTIONS[def.faction].accent, faction: def.faction };
    const mesh = makeChibi(look);
    setChibiArmor(mesh, (def.armor ?? npc?.armor ?? [null, null]).map((it) => it && makeItem(it)));
    setChibiWeapon(mesh, def.weapon ?? null);
    if (def.shade != null) silhouette(mesh, def.shade);
    mesh.rotation.y = rad(def.face ?? 0);
    const actor = new Actor(raid, mesh, this.point(def.at), true);
    if (def.lie) actor.act({ fall: { kind: def.lie, laid: true } });
    mesh.visible = !def.hide;
    this.actors.set(id, actor);
  }

  /** 地圖上固定擺放的遺體（scriptedMaps.js）藏起來或放回去 */
  showBodies(on) {
    this.cur.noBodies = !on;
    for (const c of this.raid.containers) if (c.kind === 'body') c.mesh.visible = on;
  }

  /** 玩家身上的裝備逐件藏起來或穿上，只換外觀，不動真正的裝備 */
  wear(parts) {
    const { player } = this.raid, { cur } = this, only = cur.live.worn;
    cur.bare ??= {};
    for (const [part, on] of Object.entries(parts)) if (on || !only || part === 'weapon' || only.includes(part)) cur.bare[part] = !on;
    const { armor, helm, pack, weapon } = cur.bare;
    setChibiArmor(player.mesh, [armor ? null : player.armor[0], helm ? null : player.armor[1]]);
    setChibiPack(player.mesh, pack ? null : player.backpack?.id);
    setChibiWeapon(player.mesh, weapon ? null : player.weapon?.item ?? null);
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
      actor.borrowed = unit.clip ?? null;
      actor.reveal();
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
    if (this.cur.asking) closeNameDialog();
    if (this.cur.noBodies) this.showBodies(true);
    if (this.cur.bare) this.wear({ armor: true, helm: true, pack: true, weapon: true });
    raid.hideout?.showDoor(true);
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
    this.setFov(CAMERA.fov);
    this.cur = null;
    this.releaseInput();
    raid.showExtracts(true);
    raid.vision.setLit(false);
    raid.vision.setFocus(null);
    raid.ui.cinema.close();
  }

  /** 演員的一步。畫面還全黑、沒有鏡頭時當作就在旁邊 */
  step(pos, run) {
    const { cur, raid } = this;
    if (cur.stomp) return;
    const near = cur.cam ? clamp01(1.2 - raid.camera.position.distanceTo(pos) / STEP_RANGE) : 1;
    playLayers(stepSound(run, raid.world.softGround(pos)), STEP_VOLUME * near);
  }

  /** 照台詞的進度發出講話聲 */
  talk(dt) {
    const { voice } = this.cur;
    if (!voice) return;
    voice.t += dt;
    for (; voice.list[voice.i]?.at <= voice.t; voice.i++) playBlip(voice.list[voice.i], VOICE_VOLUME);
  }

  setFov(fov) {
    const { camera } = this.raid;
    this.fov = fov;
    if (camera.fov === fov) return;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }

  /** 戰局結束（放棄、釋放場景）：全部取消 */
  abort() {
    this.queue.length = this.held.length = 0;
    if (this.cur) this.clear();
  }

  // ---------- 播放 ----------
  update(dt) {
    const { cur } = this, { input } = this.raid;
    if (this.shown < SHOWN_FRAMES && ++this.shown === SHOWN_FRAMES) for (const fn of this.held.splice(0)) fn();
    if (cur.asking) { // 等玩家輸入：步驟與字幕停住，畫面照樣動
      this.clock += dt;
      this.frame(dt);
      return;
    }
    if (cur.reply) { this.updateReply(dt); return; }
    cur.t += dt;
    cur.time += dt * cur.speed;
    this.clock += dt;
    if (cur.leaving) {
      cur.leaving.t += dt;
      if (cur.leaving.t >= cur.leaving.time) {
        if (cur.unasked) this.ask(); else { this.finish(); return; }
      }
    } else {
      cur.skip = input.isDown('Space') ? cur.skip + dt : 0;
      this.raid.ui.cinema.skip(clamp01(cur.skip / SKIP_HOLD));
      if (cur.skip >= SKIP_HOLD) this.leave(true);
      else if (this.stepDone()) this.nextStep();
    }
    this.runCues();
    this.frame(dt);
  }

  stepDone() {
    const { cur } = this;
    const { wait = 0, line } = cur.scene.steps[cur.i];
    if (cur.cues.length) return false; // 節拍都走完才換下一步
    if (line && !line.over && cur.line) return false;
    return wait === 'move' ? [...this.actors.values()].every((a) => !a.goal) : cur.t >= wait;
  }

  nextStep() {
    const { cur } = this, step = cur.scene.steps[++cur.i];
    cur.t = 0;
    if (!step) { this.leave(false); return; }
    this.run(step);
    cur.cues = (step.cues ?? []).map(([delay, beat]) => ({ at: cur.time + delay, beat }));
  }

  /** 照演員的時間走的節拍，慢動作時一起變慢 */
  runCues() {
    const { cur } = this;
    while (cur.cues.length && cur.cues[0].at <= cur.time) this.run(cur.cues.shift().beat);
  }

  /** 執行一步（或一個節拍）的全部動作 */
  run(step) {
    const { cur, raid } = this;
    for (const [id, a] of Object.entries(step.act ?? {})) {
      const actor = this.actor(id);
      if (a.at) actor.jump(this.point(a.at));
      if (a.ride) actor.ride = { on: this.actor(a.ride[0]), offset: new THREE.Vector3(...a.ride.slice(1)) };
      actor.act(a);
    }
    if (step.wear) this.wear(step.wear);
    if (step.bodies != null) this.showBodies(step.bodies);
    for (const [id, m] of Object.entries(step.move ?? {})) {
      if (!m) { this.actor(id).goal = null; continue; }
      this.actor(id).goal = { to: this.point(m.to), speed: m.speed ?? (m.run ? RUN : WALK), run: m.run, face: m.face, back: m.back };
    }
    for (const shot of [step.camera ?? []].flat()) this.aimCamera(shot);
    if (step.focus !== undefined) {
      const from = cur.focus ? this.focusNow() : null, was = cur.focus?.now ?? 0, wasFront = cur.focus?.nowFront ?? 0;
      cur.focus = step.focus && { ...step.focus, from, was, now: was, wasFront, nowFront: wasFront, t: 0 };
    }
    if (step.speed != null) cur.speed = step.speed;
    if (step.eyes) {
      const { open = cur.open, blur = cur.blur, time = 0 } = step.eyes;
      cur.eyes = { from: [cur.open, cur.blur], to: [open, blur], time, t: 0 };
    }
    if (step.fade) cur.fade = { from: cur.black, to: step.fade.to, color: step.fade.color ?? '#000', time: step.fade.time ?? 0, t: 0 };
    if (step.light) raid.setLight(step.light);
    for (const [id, { to, time = 0 }] of Object.entries(step.beam ?? {})) {
      const b = this.beams.get(id);
      Object.assign(b, { from: b.mesh.material.opacity, to: to * BEAM_SHARE, time, t: 0 });
    }
    if (step.shake) cur.shake = Math.max(cur.shake, step.shake);
    const sounds = [step.sound ?? []].flat();
    if (step === cur.scene.steps[cur.i]) cur.stomp = sounds.includes('march') || sounds.includes('boots'); // 這兩種已經是整段的腳步聲
    for (const id of sounds) this.whenShown(SOUNDS[id]);
    for (const { from, to, ...opt } of step.shot ?? []) stageShot(raid, this.rig, this.actor(from), aimPoint(this.point(to), typeof to !== 'string' && to[2] != null && typeof to[0] !== 'string'), opt);
    for (const at of step.clash ?? []) stageClash(raid, this.rig, this.point(at));
    if (step.blood) stageBlood(raid, this.actor(step.blood.from).stage.bladeTip(), rad(step.blood.yaw));
    for (const at of step.smoke ?? []) raid.effects.smoke(this.point(at).add(new THREE.Vector3(0, SMOKE_LIFT, 0)), Math.random() * Math.PI * 2, step.dust);
    // 沒有新台詞的步驟讓上一句繼續（跨鏡頭的台詞）
    if (step.line) {
      const text = step.line.text.replaceAll('{名字}', cur.name);
      this.say({ ...step.line, text, left: lineTime({ ...step.line, text }) });
    }
    if (step.ask) this.ask();
  }

  /** 跳出輸入欄問名字 */
  ask() {
    const { cur } = this;
    cur.asking = true;
    cur.unasked = false;
    askName(this.raid.input, cur.name, (name) => {
      cur.asking = false;
      this.say(null); // 問句不要蓋住接著的簿子特寫
      cur.name = name;
      cur.live.named?.(name);
    }, (lines) => {
      cur.asking = false;
      cur.skip = 0;
      cur.reply = [...lines];
      this.nextReply();
    });
  }

  /** 取了別人的名字：奧托一句一句說完再問一次。步驟停住；按住空白鍵只跳過這段話，跳過演出後的黑畫面也照樣說 */
  updateReply(dt) {
    const { cur } = this;
    this.clock += dt;
    cur.time += dt * cur.speed;
    cur.skip = this.raid.input.isDown('Space') ? cur.skip + dt : 0;
    this.raid.ui.cinema.skip(clamp01(cur.skip / SKIP_HOLD));
    if (cur.skip >= SKIP_HOLD) { cur.reply.length = 0; this.say(null); }
    this.frame(dt);
    if (!cur.line) this.nextReply();
  }

  nextReply() {
    const { cur } = this, text = cur.reply.shift();
    if (text) { this.say({ name: REPLY_SPEAKER, text, left: lineTime({ text }) }); return; }
    cur.reply = null;
    cur.skip = 0;
    this.raid.ui.cinema.skip(0);
    this.ask();
  }

  /**
   * 聲音與字幕要等畫面出來才開始。跟著戰局開始的演出，第一步在載入時就先擺好（演員才會一起預先編譯著色器），
   * 那時還看不到畫面，先留著，畫出第一幀之後再放。
   */
  whenShown(fn) {
    if (this.shown < SHOWN_FRAMES) this.held.push(fn);
    else fn();
  }

  say(line) {
    const voice = line && voiceOf(line.name);
    this.cur.voice = voice ? { list: blips(line.text, line.left, voice), t: 0, i: 0 } : null;
    this.cur.line = line;
    this.whenShown(() => this.raid.ui.cinema.line(line));
  }

  aimCamera({ at, zoom, yaw, pitch, roll, fov, lift, time = 0, ease = 'smooth', follow = false, sway = 0 }) {
    const { cur, rig, focus } = this;
    const from = this.lens();
    const to = { pos: at ? this.point(at) : focus.clone(), yaw: yaw == null ? rig.yaw : rad(yaw), pitch: pitch == null ? rig.pitch : rad(pitch), zoom: zoom ?? rig.zoom,
      roll: roll == null ? rig.roll : rad(roll), fov: fov ?? this.fov };
    // 拉近時看身體中段，遊戲鏡頭的距離則看腳下
    if (at) to.pos.y += lift ?? FACE_HEIGHT * clamp01((1 - to.zoom) * 2);
    cur.cam = { from, to, time, ease: EASE[ease], t: 0 };
    cur.sway = sway;
    const actor = follow && this.actor(Array.isArray(at) ? at[0] : at);
    cur.follow = actor ? { actor, last: actor.pos.clone() } : null;
    if (!time) this.moveCamera(0); // 直接切：同一步後面還有鏡頭時從這裡接下去
  }

  /** 目前的鏡頭 */
  lens() {
    const { rig, focus } = this;
    return { pos: focus.clone(), yaw: rig.yaw, pitch: rig.pitch, zoom: rig.zoom, roll: rig.roll, fov: this.fov };
  }

  moveCamera(dt) {
    const { cur, rig, focus } = this, { cam, follow } = cur;
    if (!cam) return;
    if (follow) { // 整段運鏡跟著演員平移
      const step = follow.actor.pos.clone().sub(follow.last);
      cam.from.pos.add(step);
      cam.to.pos.add(step);
      follow.last.copy(follow.actor.pos);
    }
    cam.t += dt;
    const { from, to, time } = cam, k = time > 0 ? cam.ease(clamp01(cam.t / time)) : 1;
    const mix = (key) => from[key] + (to[key] - from[key]) * k;
    focus.lerpVectors(from.pos, to.pos, k);
    rig.yaw = from.yaw + angleDiff(from.yaw, to.yaw) * k;
    rig.pitch = mix('pitch');
    rig.zoom = mix('zoom');
    rig.roll = mix('roll');
    this.setFov(mix('fov'));
  }

  /** 對焦的東西離鏡頭多遠（公尺，沿鏡頭方向） */
  focusDistance({ at, gun }) {
    const { camera } = this.raid, point = gun ? this.actor(gun).stage.muzzle(0) : this.point(at);
    return Math.max(0.3, point.sub(camera.position).dot(camera.getWorldDirection(new THREE.Vector3())));
  }

  /** 目前的對焦距離：移焦途中在兩者之間 */
  focusNow() {
    const { focus } = this.cur, k = focus.time ? smooth(clamp01(focus.t / focus.time)) : 1, to = this.focusDistance(focus);
    focus.now = focus.was + (focus.blur - focus.was) * k;
    focus.nowFront = focus.wasFront + ((focus.front ? 1 : 0) - focus.wasFront) * k;
    return focus.from == null ? to : focus.from + (to - focus.from) * k;
  }

  /** 演完：鏡頭回到玩家身上。跳過或畫面已經全黑／全白就直接切回去 */
  leave(skipped) {
    const { cur } = this;
    this.skipped = skipped;
    if (skipped) cur.unasked = cur.scene.steps.slice(cur.i + 1).some((s) => s.ask); // 跳過也要問名字
    this.say(null);
    cur.focus = null;
    cur.cues = [];
    cur.speed = 1;
    cur.sway = 0;
    if (skipped) {
      cur.fade = { from: cur.black, to: 1, color: '#000', time: CUT_TIME, t: 0 };
      cur.leaving = { t: 0, time: CUT_TIME };
    } else if (cur.black > 0.9) cur.leaving = { t: 0, time: 0 };
    else {
      cur.follow = null;
      cur.cam = { from: this.lens(), to: this.home, time: RETURN_TIME, ease: smooth, t: 0 };
      cur.leaving = { t: 0, time: RETURN_TIME };
    }
  }

  /** 依目前的進度擺好演員、鏡頭與淡入淡出 */
  frame(dt) {
    const { raid, cur, rig, focus } = this;
    const slow = dt * cur.speed; // 慢動作只影響人、道具與煙塵，運鏡與字幕照常
    for (const actor of this.actors.values()) actor.update(slow, cur.time);
    for (const b of this.beams.values()) {
      b.t += dt;
      b.mesh.material.opacity = b.from + (b.to - b.from) * (b.time > 0 ? clamp01(b.t / b.time) : 1);
      b.mesh.visible = b.mesh.material.opacity > 0.001;
    }
    raid.fadeLight(dt);
    this.moveCamera(dt);
    cur.shake = Math.max(0, cur.shake - dt * 0.9);
    const jolt = () => (Math.random() - 0.5) * cur.shake * rig.zoom;
    rig.place(raid.camera, focus.x + jolt(), focus.y + jolt(), focus.z + jolt());
    if (cur.sway) { // 手持：幾個不同步的慢波疊起來
      const t = this.clock, a = cur.sway * SWAY;
      raid.camera.rotation.x += a * (Math.sin(t * 1.9) + Math.sin(t * 3.7) * 0.5);
      raid.camera.rotation.y += a * (Math.sin(t * 1.3 + 1) + Math.sin(t * 4.3) * 0.4);
      raid.camera.rotation.z += a * Math.sin(t * 1.1 + 2);
    }
    if (cur.focus) {
      cur.focus.t += dt;
      raid.camera.updateMatrixWorld();
      const distance = this.focusNow();
      raid.vision.setFocus({ distance, blur: cur.focus.now, front: cur.focus.nowFront });
    } else raid.vision.setFocus(null);
    raid.placeSun(focus);
    raid.vision.cutaway.update(focus, dt, raid.camera, rig.yaw, !cur.scene.solid);
    raid.effects.update(slow);
    this.talk(dt);
    if (cur.line && !cur.asking && (cur.line.left -= dt) <= 0) this.say(null);
    if (cur.eyes) {
      const { from, to, time } = cur.eyes;
      cur.eyes.t += dt;
      const k = time > 0 ? smooth(clamp01(cur.eyes.t / time)) : 1;
      cur.open = from[0] + (to[0] - from[0]) * k;
      cur.blur = from[1] + (to[1] - from[1]) * k;
      raid.ui.cinema.eyes(cur.open, cur.blur);
      if (k === 1) cur.eyes = null;
    }
    if (cur.fade) {
      const f = cur.fade;
      f.t += dt;
      cur.black = f.from + (f.to - f.from) * (f.time > 0 ? clamp01(f.t / f.time) : 1);
      raid.ui.cinema.fade(cur.black, f.color);
    }
  }
}
