import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ENGRAVES, RUNES } from '../data/runes.js';
import { makeBossModel, makeGateGunner } from './bossModels.js';
import { poseChibi } from './chibi.js';

/**
 * 幻影：守將號角的火槍手、風行長弓召喚的凱隆。施放時浮現（火槍手在施放者身後，凱隆在施放者的位置），站位與方向當下就固定，出手後消散。
 * 只有畫面，傷害由 raid.fireVolleyShot 與 fanShot.js 計算；站位見 raid.phantomSpots。
 * FIGURES：make 建模型，draws 每格動作的拉弓程度（施放中依序播放，出手後回到第一格），count 一次施放幾名，fired 第 i 名出手完了沒。
 */
const FIGURES = {
  gunner: { make: makeGateGunner, draws: [0], color: 0x6fb4ea, glow: 0x0c2c52, count: RUNES.volley.shots, fired: (cast, i) => cast.fired > i },
  archer: { make: () => makeBossModel('stagArcher'), draws: [0, 0.25, 0.5, 0.75, 1], color: 0x62dca0, glow: 0x0c4a30, count: 1, fired: (cast) => cast.fired >= ENGRAVES.fan.count },
};
const OPACITY = 0.7;
const APPEAR = 0.25;   // 浮現幾秒
const FADE = 0.6;      // 消散幾秒
const RISE = 0.35;     // 浮現時從多低升上來（公尺）
const RECOIL = 0.14;   // 出手後座（公尺）

/** 舉起武器瞄準的人影，每格動作全身合成一個網格 */
const geometries = {};
function figureGeometries(kind) {
  return geometries[kind] ??= FIGURES[kind].draws.map((draw) => {
    const char = FIGURES[kind].make(), list = [];
    poseChibi(char, { time: 0, moving: 0, aimK: 1, draw });
    char.updateMatrixWorld(true);
    char.traverseVisible((o) => {
      if (!o.isMesh || o.material.transparent) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
      list.push(g.applyMatrix4(o.matrixWorld));
    });
    const figure = mergeGeometries(list);
    for (const g of list) g.dispose();
    figure.userData.shared = true;
    return figure;
  });
}

// 先只寫深度，再畫顏色：半透明的身體才不會透出裡面的零件
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide }); // transparent：和半透明物件同一批畫，不會先擋掉地面上的標記
depthOnly.userData.shared = true;

function makePhantom(kind) {
  const group = new THREE.Group(), { color, glow } = FIGURES[kind], [geo] = figureGeometries(kind);
  const mat = new THREE.MeshLambertMaterial({ color, emissive: glow, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const depth = new THREE.Mesh(geo, depthOnly), body = new THREE.Mesh(geo, mat);
  depth.renderOrder = 5;
  body.renderOrder = 6;
  group.add(depth, body);
  return { kind, group, mat };
}

export class Phantoms {
  constructor(raid) {
    this.raid = raid;
    this.list = [];
    // 載入時就備好，用完收回來重複使用；材質整場不釋放，施放時才不會重新編譯著色器而卡頓
    this.idle = Object.keys(FIGURES).flatMap((kind) => Array.from({ length: FIGURES[kind].count }, () => makePhantom(kind)));
  }

  /** 給 raid.prewarm 先畫過一次的樣本 */
  get samples() { return this.idle.map((p) => p.group); }

  /** 施放：cast 是 { def, t, fired, spots }，由施放者推進；active() 回傳這次施放還在不在進行 */
  call(kind, owner, cast, active) {
    for (let i = 0; i < FIGURES[kind].count; i++) {
      const at = this.idle.findIndex((p) => p.kind === kind);
      const p = { ...(at < 0 ? makePhantom(kind) : this.idle.splice(at, 1)[0]), owner, cast, active, i, gone: null };
      this.place(p);
      this.raid.scene.add(p.group);
      this.list.push(p);
    }
  }

  place({ kind, cast, group, i }) {
    const { pos: { x, y, z }, yaw } = cast.spots[i], frames = figureGeometries(kind);
    const geo = frames[cast.fired ? 0 : Math.round(Math.min(1, cast.t / cast.def.windup) * (frames.length - 1))];
    for (const o of group.children) o.geometry = geo;
    group.position.set(x, y - RISE * (1 - Math.min(1, cast.t / APPEAR)), z);
    group.rotation.y = yaw;
  }

  update(dt) {
    for (let k = this.list.length - 1; k >= 0; k--) {
      const p = this.list[k], { cast, owner } = p;
      if (p.gone == null) {
        const fired = FIGURES[p.kind].fired(cast, p.i);
        this.place(p);
        p.mat.opacity = OPACITY * Math.min(1, cast.t / APPEAR);
        if (!fired && owner.alive && p.active()) continue;
        p.gone = 0;
        if (fired) p.group.translateZ(-RECOIL);
      }
      p.gone += dt;
      p.mat.opacity = Math.min(p.mat.opacity, OPACITY * Math.max(0, 1 - p.gone / FADE));
      if (p.gone < FADE) continue;
      this.raid.scene.remove(p.group);
      this.idle.push({ kind: p.kind, group: p.group, mat: p.mat });
      this.list.splice(k, 1);
    }
  }

  dispose() {
    for (const { mat } of [...this.idle, ...this.list]) mat.dispose();
  }
}
