import * as THREE from 'three';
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

const strike = (id) => ({ pose: (t) => roninStrikeAt(id, t), end: RONIN_MOVES[id].end, move: RONIN_MOVES[id], around: id === 'sweep' || id === 'riposte' });
/** 浪人可以在演出播放的動作（步驟 act 的 clip）。hold：播完停在最後的姿勢，直到換下一個動作 */
const RONIN_CLIPS = {
  slash: strike('slash'), double: strike('double'), counter: strike('counter'), sweep: strike('sweep'), riposte: strike('riposte'), thrust: strike('thrust'),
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
    this.fx = new RoninEffects({ scene: raid.scene, effects: raid.effects, world: raid.world, player: raid.player, view, shake: 0 }, char);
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
      if (live.move) cutting = this.strike(live, before, t, pos, yaw);
    } else poseRonin(char, moving && running, null);
    if (this.fade) {
      this.fade.t += dt;
      if (this.fade.t < FADE) blendRoninPose(char, this.fade.from, this.fade.t / FADE);
      else this.fade = null;
    }
    this.last = captureRoninPose(char, this.last);
    fx.update(dt, cutting, false, false);
  }

  /** 招式的刀光與聲音。回傳刀是不是正在揮 */
  strike({ move, around }, before, t, pos, yaw) {
    const { fx } = this, { hit, rush } = move, passed = (at) => before < at && t >= at;
    if (passed(move.ready)) fx.glint(false);
    if (passed(hit - 0.06)) playLayers(BOSS_SWING, SWING_VOLUME);
    if (rush) {
      if (passed(hit)) { fx.kick(pos); this.from = pos.clone(); }
      for (const k of [0, 1, 2]) if (passed(hit + rush.time * k / 3)) fx.afterimage();
      if (passed(hit + rush.time)) fx.lance(this.from ?? pos, yaw, (this.from ?? pos).distanceTo(pos) + rush.blade, false);
    } else if (passed(hit)) (around ? fx.sweep(pos, yaw) : fx.chop(pos, yaw));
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
    for (const { material } of this.fx.ghosts) material.dispose();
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

/** 開一槍。shooter 是演員；to 是瞄準的位置；deflect：被刀彈開，stray 是彈開後偏離來向幾度；smoke false = 不冒煙，免得擋住鏡頭 */
export function stageShot(raid, view, shooter, to, { deflect = false, stray = 60, barrel = 0, smoke = true }) {
  const { effects } = raid, from = shooter.stage ? shooter.stage.muzzle(barrel) : muzzleOf(shooter.pos, shooter.yaw);
  shooter.recoil = 1;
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
