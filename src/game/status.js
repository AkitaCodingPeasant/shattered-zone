import * as THREE from 'three';
import { STATUS, STATUS_TICK } from '../data/status.js';

/**
 * 角色身上的狀態效果（玩家、敵人共用）。
 * owner 需要有 damage(amount, attacker, { dot: true })；回復用 owner.hp / owner.maxHp。
 * 每個實例：{ id, def, left 剩餘秒數, source 施加者 }；stack 規則的狀態每層是一個實例。
 */
export class StatusEffects {
  constructor(owner) {
    this.owner = owner;
    this.list = [];
    this.tickT = 0;
  }

  /** 施加狀態，回傳 true 表示有生效 */
  add(id, source = null) {
    const def = STATUS[id];
    if (!def) return false;
    const same = this.list.filter((s) => s.id === id);
    if (def.stack === 'stack') {
      if (same.length >= (def.max || Infinity)) {
        // 層數滿了：重設最舊那一層的時間
        same.reduce((a, b) => (a.left < b.left ? a : b)).left = def.dur;
      } else this.list.push({ id, def, left: def.dur, source });
    } else if (same.length) {
      same[0].left = def.dur;
      same[0].source = source;
    } else this.list.push({ id, def, left: def.dur, source });
    return true;
  }

  remove(id) {
    const n = this.list.length;
    this.list = this.list.filter((s) => s.id !== id);
    return this.list.length < n;
  }

  clear() { this.list.length = 0; }
  has(id) { return this.list.some((s) => s.id === id); }
  stacks(id) { return this.list.reduce((n, s) => n + (s.id === id), 0); }

  /** 數值修正（每層相乘），例如 mul('move') */
  mul(key) {
    let m = 1;
    for (const s of this.list) if (s.def.mods && s.def.mods[key] != null) m *= s.def.mods[key];
    return m;
  }

  /** 推進計時；持續傷害／回復每 STATUS_TICK 秒結算一次 */
  update(dt) {
    if (!this.list.length) { this.tickT = 0; return; }
    this.tickT += dt;
    while (this.tickT >= STATUS_TICK) {
      this.tickT -= STATUS_TICK;
      this.tick(STATUS_TICK);
      if (!this.list.length) break;
    }
    const o = this.owner;
    for (const s of this.list) {
      if (s.def.heal && o.hp > 0) o.hp = Math.min(o.maxHp, o.hp + o.maxHp * s.def.heal * Math.min(dt, s.left));
      s.left -= dt;
    }
    this.list = this.list.filter((s) => s.left > 0);
  }

  tick(dt) {
    const o = this.owner;
    // 同一來源的持續傷害合併成一次（敵人察覺、擊殺歸屬都算來源）
    const dmg = new Map(), kind = new Map();
    for (const s of this.list) {
      const dps = s.def.dps || 0;
      if (dps > 0) { dmg.set(s.source, (dmg.get(s.source) || 0) + dps * dt); kind.set(s.source, s.id); }
      else if (dps < 0 && o.hp > 0) o.hp = Math.min(o.maxHp, o.hp - dps * dt);
    }
    for (const [source, amount] of dmg) {
      if (!o.alive) break;
      o.damage(amount, source, { dot: true, status: kind.get(source) });
    }
  }

  /** UI 用：每種狀態一筆 { id, def, stacks, left 最長剩餘秒數 } */
  summary() {
    const out = new Map();
    for (const s of this.list) {
      const e = out.get(s.id);
      if (e) { e.stacks++; e.left = Math.max(e.left, s.left); }
      else out.set(s.id, { id: s.id, def: s.def, stacks: 1, left: s.left });
    }
    return [...out.values()];
  }
}

// ---------- 敵人頭上的狀態圖示 ----------
const texCache = new Map();

function statusTexture(def, stacks) {
  const key = `${def.icon}${def.color}${stacks}`;
  let t = texCache.get(key);
  if (t) return t;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(20,12,12,0.75)';
  c.beginPath();
  c.roundRect(6, 8, 116, 48, 10);
  c.fill();
  c.strokeStyle = def.color;
  c.lineWidth = 4;
  c.stroke();
  c.font = 'bold 34px sans-serif';
  c.textBaseline = 'middle';
  c.fillStyle = def.color;
  c.textAlign = 'center';
  c.fillText(def.icon, stacks > 1 ? 44 : 64, 33);
  if (stacks > 1) {
    c.fillStyle = '#fff';
    c.font = 'bold 28px sans-serif';
    c.fillText(`×${stacks}`, 88, 34);
  }
  t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.shared = true;
  texCache.set(key, t);
  return t;
}

/** 敵人頭上的狀態圖示（只顯示第一個狀態；之後狀態變多再改成一排） */
export function makeStatusMark() {
  // 一開始就帶貼圖（和頭上的 ! ? 提示同一組著色器），之後只換貼圖
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: statusTexture(Object.values(STATUS)[0], 1), depthTest: false, transparent: true }));
  sp.scale.set(1.1, 0.55, 1);
  sp.position.y = 2.95;
  sp.renderOrder = 10;
  sp.visible = false;
  sp.userData.key = '';
  return sp;
}

export function updateStatusMark(sp, status) {
  const list = status.summary();
  if (!list.length) { sp.visible = false; return; }
  const e = list[0];
  const key = `${e.id}${e.stacks}`;
  if (sp.userData.key !== key) {
    sp.material.map = statusTexture(e.def, e.stacks);
    sp.userData.key = key;
  }
  sp.visible = true;
  sp.material.opacity = e.left < 0.8 ? 0.4 + 0.6 * Math.abs(Math.sin(e.left * 10)) : 1;
}
