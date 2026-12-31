import * as THREE from 'three';
import { CAT_COLOR, ITEMS, RARITY, rarityOf } from '../data/items.js';
import { openModel } from './itemModel.js';
import { makeVisClip } from './vision.js';

/**
 * 地上的物品（raid.containers 裡 kind 是 'pile' 的）：玩家丟的東西，以及地圖擺放點（data/groundLoot.js）。
 * 用物品格圖示的同一批模型，平放在地上，從上方看到的樣子和圖示一樣。
 * 和敵人用同一套視野裁切：看不到就不顯示，露出一部分就只畫那一部分。
 */
const LENGTH = [0, 0.75, 1, 1.15, 1.25, 1.45]; // 依物品最長邊的格數，模型的長度（公尺）。比實物略大，俯視才認得出來
const MAX_SHOWN = 6;    // 一堆裡最多畫幾件
const SPREAD = 0.57;    // 一堆裡每件之間的距離
const GLOW_R = 0.8;     // 擺放點光暈的半徑
const TURN = 0.35;      // 隨機轉一點角度，看起來才不死板

let glowTexture = null;
function glowMap() {
  if (glowTexture) return glowTexture;
  const N = 128, cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d'), fade = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  fade.addColorStop(0, 'rgba(255,255,255,0.55)');
  fade.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, N, N);
  glowTexture = new THREE.CanvasTexture(cv);
  glowTexture.userData.shared = true;
  return glowTexture;
}

/** 平放的物品模型：圖示的視線方向朝上、圖示的上方朝北，底部貼著 y = 0。scaleOf(外框大小) 自訂縮放（軍械廳的武器牆） */
export function layFlat(item, scaleOf = null) {
  const { obj, dir, dispose } = openModel(item);
  const d = new THREE.Vector3(...dir).normalize();
  const right = new THREE.Vector3(0, 1, 0).cross(d).normalize();
  const up = d.clone().cross(right);
  // 這個矩陣的列就是新的 x、y、z 軸在模型座標裡的方向
  const turn = new THREE.Matrix4().set(
    right.x, right.y, right.z, 0,
    d.x, d.y, d.z, 0,
    -up.x, -up.y, -up.z, 0,
    0, 0, 0, 1,
  );
  const holder = new THREE.Group();
  obj.quaternion.setFromRotationMatrix(turn);
  holder.add(obj);
  const box = new THREE.Box3().setFromObject(holder), size = box.getSize(new THREE.Vector3());
  const cells = Math.max(...ITEMS[item.id].size);
  const k = scaleOf ? scaleOf(size) : LENGTH[Math.min(cells, LENGTH.length - 1)] / Math.max(size.x, size.z);
  obj.scale.setScalar(k);
  obj.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2).multiplyScalar(k);
  holder.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { holder, dispose };
}

/** 一堆地上物品的畫面。glow：底下加稀有度顏色的光暈（地圖擺放點） */
export class GroundView {
  constructor(items, vision, { glow = false } = {}) {
    this.root = new THREE.Group();
    this.parts = items.slice(0, MAX_SHOWN).map((it, i) => {
      const part = layFlat(it);
      const a = i * 2.4, r = SPREAD * Math.sqrt(i);
      part.holder.position.set(Math.cos(a) * r, 0.03, Math.sin(a) * r);
      part.holder.rotation.y = (Math.random() - 0.5) * 2 * TURN;
      this.root.add(part.holder);
      return part;
    });
    // 裁切會把材質換成複製品，先記下原本的才能釋放
    this.originals = [];
    this.root.traverse((o) => { if (o.isMesh) this.originals.push([o, o.material]); });
    if (glow && items.length) {
      const def = ITEMS[items[0].id], color = RARITY[rarityOf(def)]?.color ?? CAT_COLOR[def.cat];
      this.glow = new THREE.Mesh(new THREE.CircleGeometry(GLOW_R, 32), new THREE.MeshBasicMaterial({ color, map: glowMap(), transparent: true, depthWrite: false }));
      this.glow.rotation.x = -Math.PI / 2;
      this.glow.position.y = 0.02;
      this.originals.push([this.glow, this.glow.material]);
      this.root.add(this.glow);
    }
    this.clip = makeVisClip(this.root, vision);
  }

  dispose() {
    this.root.removeFromParent();
    this.clip.dispose();
    for (const [mesh, material] of this.originals) mesh.material = material;
    for (const part of this.parts) part.dispose();
    this.glow?.geometry.dispose();
    this.glow?.material.dispose();
  }
}

/** 地上物品的模型和格子內容保持一致，並依視野顯示 */
export class GroundItems {
  constructor(raid) {
    this.raid = raid;
    this.views = new Map(); // 容器 → { view, items }
  }

  update(sight) {
    const { raid } = this, { world: w, player: p } = raid;
    for (const c of raid.containers) {
      if (c.kind !== 'pile') continue;
      const v = this.sync(c);
      if (!v) continue;
      const deck = w.deckAt(c.pos.x, c.pos.z, c.pos.y), footY = deck?.height ?? c.pos.y;
      v.clip.setFootHeight(footY, !!deck);
      v.clip.set(p.alive);
      v.root.visible = p.alive ? raid.partlySeen({ pos: c.pos, clip: v.clip }, footY, sight) : !w.floorBlocks(p.pos, c.pos);
    }
  }

  /** 內容變了就重做模型 */
  sync(c) {
    const now = c.grid.items, old = this.views.get(c);
    if (old && old.items.length === now.length && old.items.every((it, i) => it === now[i])) return old.view;
    old?.view.dispose();
    this.views.delete(c);
    if (!now.length) return null;
    const view = new GroundView(now, this.raid.vision, { glow: !!c.pickup });
    view.root.position.set(0, c.lift ?? 0, 0);
    c.mesh.add(view.root);
    this.views.set(c, { view, items: [...now] });
    return view;
  }

  remove(c) {
    this.views.get(c)?.view.dispose();
    this.views.delete(c);
    this.raid.scene.remove(c.mesh);
  }

  dispose() {
    for (const { view } of this.views.values()) view.dispose();
    this.views.clear();
  }
}
