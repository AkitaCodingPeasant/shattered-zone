import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RUNES } from '../data/runes.js';
import { makeGateGunner } from './bossModels.js';
import { poseChibi } from './chibi.js';

/**
 * 守將號角的幻影火槍手：吹號時在施放者身後列隊浮現，站在原地舉槍跟著準星轉，開火後消散。
 * 只有畫面，傷害由 raid.fireVolleyShot 計算；站位（raid.volleySpots）在吹號那一刻就固定。
 */
const COLOR = 0x6fb4ea, GLOW = 0x0c2c52;
const OPACITY = 0.7;
const APPEAR = 0.25;   // 浮現幾秒
const FADE = 0.6;      // 消散幾秒
const RISE = 0.35;     // 浮現時從多低升上來（公尺）
const RECOIL = 0.14;   // 開火後座（公尺）

/** 舉槍瞄準的火槍手，全身合成一個網格 */
let figure;
function figureGeometry() {
  if (figure) return figure;
  const char = makeGateGunner(), list = [];
  poseChibi(char, { time: 0, moving: 0, aimK: 1 });
  char.updateMatrixWorld(true);
  char.traverseVisible((o) => {
    if (!o.isMesh || o.material.transparent) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    list.push(g.applyMatrix4(o.matrixWorld));
  });
  figure = mergeGeometries(list);
  for (const g of list) g.dispose();
  figure.userData.shared = true;
  return figure;
}

// 先只寫深度，再畫顏色：半透明的身體才不會透出裡面的零件
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true, side: THREE.DoubleSide }); // transparent：和半透明物件同一批畫，不會先擋掉地面上的標記
depthOnly.userData.shared = true;

function makePhantom() {
  const group = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: COLOR, emissive: GLOW, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const depth = new THREE.Mesh(figureGeometry(), depthOnly), body = new THREE.Mesh(figureGeometry(), mat);
  depth.renderOrder = 5;
  body.renderOrder = 6;
  group.add(depth, body);
  return { group, mat };
}

export class PhantomGunners {
  constructor(raid) {
    this.raid = raid;
    this.list = [];
    // 載入時就備好一排，用完收回來重複使用；材質整場不釋放，吹號時才不會重新編譯著色器而卡頓
    this.idle = Array.from({ length: RUNES.volley.shots }, makePhantom);
  }

  /** 給 raid.prewarm 先畫過一次的樣本 */
  get samples() { return this.idle.map((p) => p.group); }

  /** 吹號：volley 是符文手環的 { def, t, fired, spots } */
  call(owner, volley) {
    for (let i = 0; i < volley.def.shots; i++) {
      const p = { ...(this.idle.pop() ?? makePhantom()), owner, volley, i, gone: null };
      this.place(p);
      this.raid.scene.add(p.group);
      this.list.push(p);
    }
  }

  place(p) {
    const spot = p.volley.spots[p.i], { x, y, z } = spot.pos;
    this.raid.aimVolley(p.owner, spot);
    p.group.position.set(x, y - RISE * (1 - Math.min(1, p.volley.t / APPEAR)), z);
    p.group.rotation.y = spot.yaw;
  }

  update(dt) {
    for (let k = this.list.length - 1; k >= 0; k--) {
      const p = this.list[k], { volley, owner } = p;
      if (p.gone == null) {
        const fired = volley.fired > p.i;
        if (!fired) this.place(p);
        p.mat.opacity = OPACITY * Math.min(1, volley.t / APPEAR);
        if (!fired && owner.alive && owner.runes?.volley === volley) continue;
        p.gone = 0;
        if (fired) p.group.translateZ(-RECOIL);
      }
      p.gone += dt;
      p.mat.opacity = Math.min(p.mat.opacity, OPACITY * Math.max(0, 1 - p.gone / FADE));
      if (p.gone < FADE) continue;
      this.raid.scene.remove(p.group);
      this.idle.push({ group: p.group, mat: p.mat });
      this.list.splice(k, 1);
    }
  }

  dispose() {
    for (const { mat } of [...this.idle, ...this.list]) mat.dispose();
  }
}
