import * as THREE from 'three';
import { SOUNDS as LAUNCH_SOUNDS } from '../data/weaponSounds.js';
import { playLayers, playShot } from '../core/audio.js';
import { ITEMS } from '../data/items.js';
import { BOSS_SWING, PARRY_CLANG, swingSound } from '../data/meleeSounds.js';
import { RONIN_MOVES, RONIN_SNIPE, RONIN_VOLLEY } from '../data/ronin.js';
import { KATANA_YAW } from './bossGear.js';
import { poseChibi, poseChibiFeet } from './chibi.js';
import { meleeMotion } from './meleeMotion.js';
import { makeWeaponMesh, muzzleOf, TRIPLE_MUZZLES } from './models.js';
import { RoninEffects } from './roninEffects.js';
import {
  attachRoninGun, blendRoninPose, captureRoninPose, poseRonin, poseRoninDraw, RONIN_SWING, roninFlickAt, roninSnipeAt, roninStrikeAt, roninVolleyAt,
} from './roninMotion.js';

/**
 * 演出裡的打鬥：浪人的招式、一般演員揮武器與開槍、被打飛插在地上的武器。
 * 全部只有畫面與聲音，不做命中判定，誰倒下由演出的步驟決定（data/cutscenes.js 的 fall）。
 */
const SWING_VOLUME = 0.5, CLANG_VOLUME = 0.55, GUN_VOLUME = 0.5;
const CHEST = 1.05;          // 沒寫高度時瞄準身體中段（公尺）
const PARRY_TIME = 0.3;      // 浪人彈開一發子彈的動作長度
const DRAW_TIME = 0.12;      // 彈開的同時抬起左手的槍
const FADE = 0.06;           // 換動作時銜接的時間
const BLOOD = 0x7d0d14;

const strike = (id) => ({ pose: (t) => roninStrikeAt(id, Math.max(0, t - LATE)), end: RONIN_MOVES[id].end + LATE, move: RONIN_MOVES[id] });
const LATE = 0.05;            // 刀招晚這麼久起手：分鏡的時間點是照命中時刻排的，比戰鬥中慢一點（秒）
const CLOSE_LINE = 0.3;       // 斬痕與碎光的粗細，鏡頭近所以比戰鬥中細
const FAINT_TRAIL = 0x2c3850; // 特寫時刀光調暗，才看得到後面的刀和箭

/** 浪人可以在演出播放的動作（步驟 act 的 clip）。hold：播完停在最後的姿勢，直到換下一個動作 */
const RONIN_CLIPS = {
  slash: strike('slash'), double: strike('double'), counter: strike('counter'), sweep: strike('sweep'), riposte: strike('riposte'), thrust: strike('thrust'),
  cleave: { ...strike('slash'), bare: true }, // 只留刀身的殘光，近鏡頭才看得清楚刀刃
  volley: { pose: roninVolleyAt, end: RONIN_VOLLEY.duration },
  snipe: { pose: (t) => roninSnipeAt(t, RONIN_SNIPE), end: RONIN_SNIPE.end },
  parry: { parry: true, end: PARRY_TIME },
  draw: { parry: true, draw: true, end: PARRY_TIME },
  flick: { pose: roninFlickAt, end: Infinity },
};

/** 浪人利西昂的替身：招式姿勢、刀光、殘影與刀上的血 */
export class RoninStage {
  /** view：演出的鏡頭，星芒要正對它 */
  constructor(raid, char, view) {
    this.char = char;
    attachRoninGun(char);
    this.fx = new RoninEffects({ scene: raid.scene, effects: raid.effects, world: raid.world, player: raid.player, view, shake: 0 }, char, CLOSE_LINE);
    this.blood = this.makeBlood();
    this.clip = null;
    this.t = 0;
    this.last = null; // 上一幀的姿勢，換動作時從這裡銜接
    this.fade = null;
  }

  /** 刀身上的血痕，用步驟的 bloody 打開 */
  makeBlood() {
    const group = new THREE.Group(), material = new THREE.MeshStandardMaterial({ color: BLOOD, roughness: 0.35 });
    for (const [z, x, length, width] of [[0.62, -0.03, 0.2, 0.03], [0.86, -0.055, 0.3, 0.045], [1.14, -0.095, 0.26, 0.04]]) {
      const streak = new THREE.Mesh(new THREE.BoxGeometry(width, 0.034, length), material);
      streak.position.set(x, 0, z);
      streak.rotation.y = -0.13;
      group.add(streak);
    }
    group.rotation.y = KATANA_YAW;
    group.visible = false;
    this.char.userData.pivot.add(group);
    return group;
  }

  /** 接在共用姿勢之後，每幀呼叫 */
  pose({ time, dt, moving, running, clip, t = 0, pos, yaw }) {
    const { char, fx } = this;
    if (clip !== this.clip || t < this.t) {
      if (this.last) this.fade = { from: this.last, t: 0 };
      this.last = null;
      this.clip = clip;
      this.t = -1;
    }
    const before = this.t, def = RONIN_CLIPS[clip], live = def && t < def.end ? def : null;
    this.t = t;
    let cutting = false;
    if (live?.parry) {
      poseChibi(char, { time, moving: 0, parry: { sweep: Math.min(1, t / PARRY_TIME) } });
      poseRonin(char, false, null);
      if (live.draw) poseRoninDraw(char, Math.min(1, t / DRAW_TIME));
    } else if (live) {
      const motion = live.pose(t);
      poseChibi(char, { time, moving: 0 });
      poseChibiFeet(char, 0, 0, 0, 0, null, motion);
      poseRonin(char, false, motion);
      if (live.move) cutting = this.strike(live, before - LATE, t - LATE, pos, yaw);
    } else poseRonin(char, moving && running, null);
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t < FADE) blendRoninPose(char, this.fade.from, this.fade.t / FADE);
      else this.fade = null;
    }
    this.last = captureRoninPose(char, this.last);
    fx.update(dt, cutting, false, false);
    if (live?.bare) fx.trail.mesh.material.color.setHex(FAINT_TRAIL);
  }

  /** 招式的刀光與聲音。回傳刀是不是正在揮 */
  strike({ move, bare }, before, t, pos, yaw) {
    const { fx } = this, { hit, rush } = move, passed = (at) => before < at && t >= at;
    if (passed(move.ready)) fx.glint(false);
    if (passed(hit - 0.06)) playLayers(BOSS_SWING, SWING_VOLUME);
    if (rush) {
      if (passed(hit)) { fx.kick(pos); this.from = pos.clone(); }
      for (const k of [0, 1, 2]) if (passed(hit + rush.time * k / 3)) fx.afterimage();
      if (passed(hit + rush.time)) fx.blade(this.from ?? pos, yaw, { range: (this.from ?? pos).distanceTo(pos) + rush.blade, width: move.width });
    } else if (passed(hit) && !bare) fx.cut(pos, yaw, move);
    if (move.chop && !bare) return false; // 下劈不畫刀身的殘光，只有特寫的 cleave 要
    return t > hit - RONIN_SWING && t < hit + (rush ? move.active : 0.04);
  }

  /** 左手火槍第 k 支槍管的槍口 */
  muzzle(k) {
    this.char.updateWorldMatrix(true, true);
    return this.char.userData.tripleGun.gun.localToWorld(new THREE.Vector3(...TRIPLE_MUZZLES[k % 3]));
  }

  /** 刀尖附近的位置 */
  bladeTip() {
    this.char.updateWorldMatrix(true, true);
    return this.blood.localToWorld(new THREE.Vector3(-0.1, 0, 1.2));
  }

  dispose(scene) {
    for (const root of this.fx.roots) scene.remove(root);
    for (const { mesh } of [this.fx.trail, this.fx.inkTrail]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    for (const { material } of this.fx.images.ghosts) material.dispose();
    this.blood.children[0].material.dispose();
    for (const streak of this.blood.children) streak.geometry.dispose();
  }
}

/** 一般演員揮一次手上的近戰武器。index 是連段的第幾招，slow 前搖放慢幾倍 */
export class StageSwing {
  constructor(weaponId, { index = 0, slow = 1.5 }) {
    this.weapon = ITEMS[weaponId].weapon;
    this.step = this.weapon.combo[index];
    this.windup = this.step.windup * slow;
    this.t = 0;
    this.sound = swingSound({ ...this.weapon, id: weaponId }, this.step);
  }

  /** 前進 dt，回傳 poseChibi 的狀態；揮完回傳 null */
  advance(dt) {
    const { step, windup, sound } = this, before = this.t;
    this.t += dt;
    const passed = (at) => before <= at && this.t > at;
    if (passed(Math.max(0, windup - sound.lead))) playLayers(sound.layers, SWING_VOLUME);
    const phase = this.t < windup ? 'windup' : 'recover';
    const k = phase === 'windup' ? this.t / windup : (this.t - windup) / step.recover;
    if (k >= 1) return null;
    const melee = { s: step, phase, k, side: 1 };
    return { melee, attackMotion: meleeMotion(melee) };
  }
}

/** 開一槍。shooter 是演員；to 是瞄準的位置；deflect：被刀彈開，stray 是彈開後偏離來向幾度，0 = 原路彈回去打中開槍的人；smoke false = 不冒煙，免得擋住鏡頭 */
export function stageShot(raid, view, shooter, to, { deflect = false, stray = 60, barrel = 0, smoke = true, bolt = false }) {
  const { effects } = raid, from = shooter.stage ? shooter.stage.muzzle(barrel) : muzzleOf(shooter.pos, shooter.yaw);
  shooter.recoil = bolt ? 0.4 : 1;
  if (bolt) { // 弩箭：沒有槍火與煙
    playLayers(LAUNCH_SOUNDS.xbowShot, 0.6);
    effects.shotTrail(from, to, 0xc8d2e6);
    effects.impact(to, 0xc8d2e6);
    return;
  }
  effects.muzzle(from, false);
  if (smoke) effects.smoke(from, shooter.yaw);
  playShot(GUN_VOLUME, 0.8, 0.45);
  const dir = to.clone().sub(from).normalize();
  if (!deflect) {
    effects.shotTrail(from, to, 0xffe2a0);
    effects.impact(to, 0xffd27a);
    return;
  }
  const point = to.clone().addScaledVector(dir, -0.75);
  effects.shotTrail(from, point, 0xffe2a0);
  if (!stray) { // 原路彈回去
    effects.shotTrail(point, from, 0xfff2d0);
    effects.impact(from, 0xffd27a);
    stageClash(raid, view, point);
    return;
  }
  const out = dir.negate().applyAxisAngle(new THREE.Vector3(0, 1, 0), stray * Math.PI / 180);
  out.y = 0.25;
  effects.shotTrail(point, point.clone().addScaledVector(out.normalize(), 9), 0xfff2d0);
  stageClash(raid, view, point);
}

/** 刀劍相擊：火星、白圈與「鏘」 */
export function stageClash({ effects }, view, point) {
  effects.spray(point, { count: 16, speed: 7, color: 0xffc56a, width: 0.045 });
  effects.parryRing(point, view, 0.42);
  playLayers(PARRY_CLANG, CLANG_VOLUME);
}

/** 甩刀時從刀尖沿 dir 灑出去的血，落地留下幾點 */
export function stageBlood({ effects, world }, from, yaw) {
  const dir = new THREE.Vector3(Math.sin(yaw), 0.05, Math.cos(yaw));
  effects.spray(from, { count: 28, dir, spread: 0.4, speed: 4, color: 0x9c1018, width: 0.09, glow: false, life: 0.5 });
  for (let k = 0; k < 9; k++) {
    const d = 0.5 + k * 0.17, side = ((k * 37) % 10) / 10 - 0.45;
    const x = from.x + dir.x * d + dir.z * side * 0.5, z = from.z + dir.z * d - dir.x * side * 0.5;
    effects.stain(new THREE.Vector3(x, world.heightAt(x, z) + 0.02 + k * 0.001, z), 0.04 + ((k * 13) % 5) * 0.016, BLOOD);
  }
}

export const aimPoint = (point, given) => (given ? point : point.setY(point.y + CHEST));

const DOWN = new THREE.Vector3(0, -1, 0), FORWARD = new THREE.Vector3(0, 0, 1), UP = new THREE.Vector3(0, 1, 0);
const WOBBLE = { time: 1.1, angle: 0.16, rate: 38 };

/** 被打飛的武器：打著轉飛過去，刀尖朝下插進地面，刀身顫幾下。介面和道具演員相同 */
export class StageBlade {
  constructor(raid, { weapon, face = 0, tilt = 16, hide }, pos) {
    this.raid = raid;
    this.pos = pos;
    this.goal = null;
    this.flight = null;
    this.mesh = new THREE.Group();
    this.model = makeWeaponMesh(weapon);
    this.length = new THREE.Box3().setFromObject(this.model).max.z;
    this.model.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.mesh.add(this.model);
    this.lean = new THREE.Vector3(Math.sin(face * Math.PI / 180), 0, Math.cos(face * Math.PI / 180)); // 握把倒向哪邊
    this.tilt = tilt * Math.PI / 180;
    this.mesh.visible = !hide;
    this.stuck = 0;
    raid.scene.add(this.mesh);
    this.plant(0);
  }

  jump(pos) { this.pos.copy(pos); this.flight = null; }

  act({ hide, fly }) {
    if (hide != null) this.mesh.visible = !hide;
    if (fly) {
      this.mesh.visible = true;
      this.flight = { from: this.raid.cutscenes.point(fly.from), to: this.raid.cutscenes.point(fly.to), time: fly.time ?? 1, height: fly.height ?? 2, spins: fly.spins ?? 3, t: 0 };
    }
  }

  /** 插在地上：刀尖埋進地裡一截，握把往 lean 歪 */
  plant(shake) {
    const angle = this.tilt + shake, dir = DOWN.clone().multiplyScalar(Math.cos(angle)).addScaledVector(this.lean, -Math.sin(angle));
    this.mesh.quaternion.setFromUnitVectors(FORWARD, dir);
    this.mesh.position.copy(this.pos).addScaledVector(dir, 0.22 - this.length);
  }

  update(dt) {
    const { flight } = this;
    if (!flight) {
      this.stuck += dt;
      const left = Math.max(0, 1 - this.stuck / WOBBLE.time);
      this.plant(Math.sin(this.stuck * WOBBLE.rate) * WOBBLE.angle * left ** 2);
      return;
    }
    flight.t += dt;
    const k = flight.t / flight.time, { from, to, height, spins } = flight;
    if (k >= 1) {
      this.jump(to);
      this.stuck = 0;
      this.plant(0);
      this.raid.effects.spray(to, { count: 9, speed: 4, color: 0xffc56a, width: 0.035 });
      return;
    }
    // 轉到最後剛好刀尖朝下，中心從出發點走到插著時的中心
    const heading = to.clone().sub(from).setY(0).normalize(), axis = new THREE.Vector3().crossVectors(UP, heading);
    const angle = Math.PI / 2 - this.tilt - (1 - k) * spins * Math.PI * 2;
    const dir = heading.multiplyScalar(Math.cos(angle)).addScaledVector(UP, -Math.sin(angle));
    this.mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(axis, new THREE.Vector3().crossVectors(dir, axis), dir));
    this.pos.lerpVectors(from, to, k);
    const middle = this.length / 2, drop = 4 * height * k * (1 - k);
    this.mesh.position.set(this.pos.x, this.pos.y + drop + (middle - 0.22) * k, this.pos.z).addScaledVector(dir, -middle);
  }

  /** 武器幾何和戰局共用，只移除不釋放 */
  dispose() { this.raid.scene.remove(this.mesh); }
}

const BOLT = { radius: 0.013, tail: -0.36, neck: 0.2, tip: 0.32 };
const boltMaterials = () => ({
  wood: new THREE.MeshStandardMaterial({ color: 0x8a5f36, roughness: 0.75 }),
  split: new THREE.MeshStandardMaterial({ color: 0xe0b982, roughness: 0.9, side: THREE.DoubleSide }),
  steel: new THREE.MeshStandardMaterial({ color: 0xc3ccd6, roughness: 0.3, metalness: 0.6, side: THREE.DoubleSide }),
  cloth: new THREE.MeshStandardMaterial({ color: 0xa3242c, roughness: 0.9, side: THREE.DoubleSide }),
});

/** 半支矢：+z 朝前，side 是哪一半（1 = +x）。木桿、剖面、矢頭與尾羽 */
function halfBolt(side, { wood, split, steel, cloth }) {
  const { radius, tail, neck, tip } = BOLT, half = new THREE.Group(), length = neck - tail, middle = (neck + tail) / 2;
  const add = (geometry, material) => half.add(new THREE.Mesh(geometry, material));
  add(new THREE.CylinderGeometry(radius, radius, length, 8, 1, true, side > 0 ? 0 : Math.PI, Math.PI).rotateX(Math.PI / 2).translate(0, 0, middle), wood);
  add(new THREE.PlaneGeometry(length, radius * 2).rotateY(Math.PI / 2).translate(0, 0, middle), split);
  const flat = (points, material) => {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x * side, z)));
    add(new THREE.ExtrudeGeometry(shape, { depth: 0.008, bevelEnabled: false }).translate(0, 0, -0.004).rotateX(Math.PI / 2), material);
  };
  flat([[0, neck - 0.02], [0.012, neck - 0.02], [0.036, neck + 0.015], [0, tip]], steel);
  flat([[radius, tail + 0.01], [0.042, tail - 0.01], [0.042, tail + 0.09], [radius, tail + 0.14]], cloth);
  add(new THREE.BoxGeometry(0.004, 0.036, 0.11).translate(side * 0.002, radius + 0.016, tail + 0.06), cloth);
  return half;
}

const BOLT_GROW = 0.14; // 放大到定案大小的時間

/** 弩擊發：弦彈回去，搭著的矢離開弩身。回傳矢原本的位置 */
function fireCrossbow(mesh) {
  const from = new THREE.Vector3();
  mesh.updateWorldMatrix(true, true);
  mesh.traverse((node) => {
    if (node.userData.joint === 'quarrel') {
      new THREE.Box3().setFromObject(node).getCenter(from);
      node.visible = false;
    } else if (node.userData.joint === 'string') {
      const { x, length } = node.userData;
      node.rotation.set(0, Math.atan2(-x, 0), 0);
      node.scale.z = Math.abs(x) / length;
    }
  });
  return from;
}

/** 弩射出的矢：直線飛，split 之後沿長軸裂成兩半往兩側翻開。介面和道具演員相同 */
export class StageBolt {
  constructor(raid, { hide, scale = 1 }, pos) {
    this.raid = raid;
    this.pos = pos;
    this.goal = this.flight = this.broken = null;
    this.materials = boltMaterials();
    this.halves = [1, -1].map((side) => halfBolt(side, this.materials));
    this.mesh = new THREE.Group().add(...this.halves);
    this.scale = scale;
    this.mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.mesh.visible = !hide;
    this.mesh.position.copy(pos);
    raid.scene.add(this.mesh);
  }

  jump(pos) { this.pos.copy(pos); this.flight = null; }

  act({ hide, shoot, split }) {
    if (hide != null) this.mesh.visible = !hide;
    if (shoot) {
      const { cutscenes } = this.raid, to = cutscenes.point(shoot.to);
      const from = typeof shoot.from === 'string' ? fireCrossbow(cutscenes.actor(shoot.from).mesh) : cutscenes.point(shoot.from);
      this.flight = { from, to, time: shoot.time, t: 0 };
      this.pos.copy(from);
      this.mesh.visible = true;
      this.mesh.lookAt(to);
    }
    // 特寫看的：火星要細，不加彈刀的白圈，才不會蓋住裂開的箭
    if (split) this.raid.effects.spray(this.pos, { count: 12, speed: 2.6, color: 0xffc56a, width: 0.01 });
    if (split) this.broken = { t: 0, speed: this.flight ? this.flight.from.distanceTo(this.flight.to) / this.flight.time * 0.22 : 0 };
  }

  update(dt) {
    const { flight, broken } = this;
    if (broken) {
      // 往前的速度剩一點，兩半向外翻、慢慢往下掉
      const t = (broken.t += dt);
      this.halves.forEach((half, i) => {
        const side = i ? -1 : 1;
        half.position.set(side * 0.9 * t, 0.5 * t - 4.9 * t * t, broken.speed * t);
        half.rotation.set((i ? 2.2 : 3.1) * t, side * 3.4 * t, side * -4 * t);
      });
    } else if (flight) {
      flight.t = Math.min(flight.time, flight.t + dt);
      this.pos.lerpVectors(flight.from, flight.to, flight.t / flight.time);
      this.mesh.rotateZ(dt * 5);
      this.mesh.scale.setScalar(1 + (this.scale - 1) * Math.min(1, flight.t / BOLT_GROW)); // 離弦後才放大，看不出換了一支
    }
    this.mesh.position.copy(this.pos);
  }

  dispose() {
    this.raid.scene.remove(this.mesh);
    this.mesh.traverse((o) => o.geometry?.dispose());
    for (const material of Object.values(this.materials)) material.dispose();
  }
}
