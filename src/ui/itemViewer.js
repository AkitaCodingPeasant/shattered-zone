import * as THREE from 'three';
import { renderModel } from './itemIcons.js';
import { modelOf, openModel } from '../game/itemModel.js';

/**
 * 詳情視窗的 3D 檢視：左鍵拖曳旋轉，連點兩下轉回原本的角度。
 * 畫面由 itemIcons.js 的離屏渲染器畫好再貼到自己的畫布，只在角度或大小改變時重畫。
 * 元素（el）由視窗保管，視窗內容重畫時整個搬過去，角度不會跳掉（見 floatWin.js 的 setContent）。
 */
const TURN = 0.01;    // 每拖 1 像素轉多少弧度
const MARGIN = 1.15;  // 模型四周留白
const MAX_POINTS = 3000; // 計算外框時最多取幾個頂點

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

export class ItemViewer {
  /** 這件物品沒有模型時 el 是 null */
  constructor(item) {
    this.key = modelOf(item)?.key;
    this.el = null;
    this.model = openModel(item);
    if (!this.model) return;
    // 繞著外框中心轉：root（轉動）→ 模型往回移到中心
    const { obj, dir } = this.model;
    obj.updateMatrixWorld(true);
    const center = new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
    this.points = samplePoints(obj, center);
    obj.position.sub(center);
    this.root = new THREE.Group().add(obj);
    this.radius = Math.max(0.01, ...this.points.map((p) => p.length()));

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, this.radius * 4);
    this.camera.position.set(...dir).setLength(this.radius * 2);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    this.up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    this.home = this.extents(); // 原本角度的大小：轉動時維持這個比例，超出畫面才縮小

    this.el = document.createElement('div');
    this.el.className = 'dt-icon dt-view';
    this.canvas = document.createElement('canvas');
    this.el.append(this.canvas);
    this.el.addEventListener('pointerdown', (e) => this.startTurn(e));
    this.el.addEventListener('dblclick', () => { this.root.quaternion.identity(); this.draw(); });
  }

  /** 目前角度下，從中心往左右、上下最遠多少 */
  extents() {
    let w = 0, h = 0;
    for (const p of this.points) {
      _v.copy(p).applyQuaternion(this.root.quaternion);
      w = Math.max(w, Math.abs(_v.dot(this.right)));
      h = Math.max(h, Math.abs(_v.dot(this.up)));
    }
    return { w: w * MARGIN, h: h * MARGIN };
  }

  // 監聽掛在 window：拖到視窗外、或拖到一半視窗內容重畫都不會中斷
  startTurn(e) {
    if (e.button !== 0) return;
    e.preventDefault();
    this.stopTurn?.();
    let x = e.clientX, y = e.clientY;
    this.el.classList.add('turning');
    const move = (ev) => {
      if (ev.pointerId !== e.pointerId) return;
      if (!(ev.buttons & 1)) { this.stopTurn(); return; } // 在瀏覽器外放開
      this.turn(ev.clientX - x, ev.clientY - y);
      x = ev.clientX;
      y = ev.clientY;
    };
    const up = (ev) => { if (ev.pointerId === e.pointerId) this.stopTurn(); };
    this.stopTurn = () => {
      this.el.classList.remove('turning');
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
      removeEventListener('pointercancel', up);
      this.stopTurn = null;
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  /** 依畫面方向轉動（往右拖就往右轉，往下拖就往下翻） */
  turn(dx, dy) {
    const q = this.root.quaternion;
    q.premultiply(_q.setFromAxisAngle(this.up, dx * TURN));
    q.premultiply(_q.setFromAxisAngle(this.right, dy * TURN)).normalize();
    this.queued ??= requestAnimationFrame(() => { this.queued = null; this.draw(); });
  }

  /** 放進視窗之後呼叫：大小變了才重畫 */
  refresh() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (w && h && (w !== this.w || h !== this.h)) this.draw();
  }

  draw() {
    const w = this.w = this.el.clientWidth, h = this.h = this.el.clientHeight;
    if (!w || !h) return;
    const now = this.extents(), aspect = w / h;
    const half = Math.max(this.home.h, this.home.w / aspect, now.h, now.w / aspect);
    const c = this.camera;
    c.top = half; c.bottom = -half;
    c.right = half * aspect; c.left = -c.right;
    c.updateProjectionMatrix();
    const ratio = Math.min(2, devicePixelRatio || 1);
    renderModel(this.root, c, this.canvas, Math.round(w * ratio), Math.round(h * ratio));
  }

  dispose() {
    this.stopTurn?.();
    if (this.queued != null) cancelAnimationFrame(this.queued);
    this.queued = null;
    this.model?.dispose();
    this.model = null;
  }
}

/** 模型的頂點（相對於 center），太多就抽樣 */
function samplePoints(obj, center) {
  const meshes = [];
  let total = 0;
  obj.traverse((o) => { if (o.isMesh) { meshes.push(o); total += o.geometry.attributes.position.count; } });
  const step = Math.max(1, Math.ceil(total / MAX_POINTS));
  const out = [];
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    for (let i = 0; i < pos.count; i += step) out.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).sub(center));
  }
  return out;
}
