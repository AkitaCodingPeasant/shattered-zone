import * as THREE from 'three';
import { CELL } from '../config.js';
import { DOOR_SIDES } from '../data/keys.js';

/** 上鎖的門與單向門：外觀與開門動畫。規則（擋路、鑰匙）在 world.openDoor() 與 interactions.js，資料格式見 data/keys.js */
const HEIGHT = 2.15;
const POST = 0.16;        // 門框粗細
const OPEN_ANGLE = 1.62;  // 門扇打開的角度
const OPEN_TIME = 0.7;    // 打開要幾秒
const LOOKS = {
  wood: { leaf: 0x8a6038, frame: 0x5e422c, band: 0x55585f, lock: 0xc99a4c },
  vault: { leaf: 0x7f8a99, frame: 0x535b67, band: 0xc79c4e, lock: 0xe6bd60 },
  gate: { leaf: 0x6a4a50, frame: 0x4a4852, band: 0xa83c38, lock: 0xb9c6d8 },
};

/** 門的模型：原點在佔地中心的地面，門扇沿 x 軸排開 */
export function makeDoorMesh(door) {
  const look = LOOKS[door.style] ?? LOOKS.wood;
  const upright = door.h > door.w;
  const span = (upright ? door.h : door.w) * CELL;
  const mat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0.1 }); // 金屬感太高在背光面會變成全黑
  const M = { leaf: mat(look.leaf), frame: mat(look.frame), band: mat(look.band), lock: mat(look.lock) };
  const box = (parent, w, h, d, material, x, y, z = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
  };
  const group = new THREE.Group();
  for (const s of [-1, 1]) box(group, POST, HEIGHT + 0.12, 0.42, M.frame, s * (span - POST) / 2, (HEIGHT + 0.12) / 2);
  box(group, span, 0.2, 0.42, M.frame, 0, HEIGHT + 0.2);

  const inner = span - POST * 2, double = span >= 1.9;
  const width = double ? inner / 2 : inner;
  const leaves = (double ? [-1, 1] : [-1]).map((side) => {
    const hinge = new THREE.Group();
    hinge.position.x = side * inner / 2;
    const at = (x) => -side * x; // 從鉸鏈往門縫的距離
    box(hinge, width - 0.02, HEIGHT, 0.14, M.leaf, at(width / 2), HEIGHT / 2);
    for (const y of [0.35, HEIGHT / 2, HEIGHT - 0.35]) box(hinge, width - 0.04, 0.12, 0.2, M.band, at(width / 2), y);
    box(hinge, 0.16, 0.26, 0.26, M.lock, at(width - 0.14), 1.12);
    group.add(hinge);
    return { hinge, side };
  });
  // 單向門：門閂橫在裡面那一側，從外面看不到
  const [sx, sz] = DOOR_SIDES[door.inside] ?? [0, 0];
  if (door.inside) {
    const bar = new THREE.Group();
    box(bar, inner - 0.1, 0.17, 0.12, M.band, 0, 1.12, (sx + sz) * 0.2);
    group.add(bar);
    group.userData.bar = bar;
  }
  group.rotation.y = upright ? Math.PI / 2 : 0;
  group.position.set(door.cx * CELL, 0, door.cz * CELL);
  group.userData.leaves = leaves;
  return group;
}

export class Door {
  constructor(raid, data) {
    this.data = data;
    this.name = data.name;
    this.keys = data.keys;
    this.inside = data.inside ?? null;
    this.boss = data.boss ?? null;
    this.cells = data.cells;
    this.mesh = makeDoorMesh(data);
    this.y = this.mesh.position.y = raid.world.cellHeight(data.x, data.y);
    raid.scene.add(this.mesh);
    this.open = false;
    this.t = 0;
    this.swing = 1;
  }

  /** 玩家到門佔地範圍的水平距離 */
  distanceTo(pos) {
    const { x, y, w, h } = this.data;
    return Math.hypot(Math.max(x * CELL - pos.x, 0, pos.x - (x + w) * CELL), Math.max(y * CELL - pos.z, 0, pos.z - (y + h) * CELL));
  }

  /** 單向門：從這個位置拉不拉得到門閂 */
  reachesBar(pos) {
    const { cx, cz } = this.data, [sx, sz] = DOOR_SIDES[this.inside];
    return (pos.x - cx * CELL) * sx + (pos.z - cz * CELL) * sz > 0;
  }

  /** 門扇往玩家的另一側打開 */
  unlock(from) {
    const { cx, cz, w, h } = this.data;
    this.swing = (h > w ? from.x - cx * CELL : from.z - cz * CELL) >= 0 ? 1 : -1;
    this.open = this.data.open = true;
    if (this.mesh.userData.bar) this.mesh.userData.bar.visible = false;
  }

  update(dt) {
    if (!this.open || this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / OPEN_TIME);
    const k = 1 - (1 - this.t) ** 3;
    for (const { hinge, side } of this.mesh.userData.leaves) hinge.rotation.y = -side * this.swing * OPEN_ANGLE * k;
  }
}
