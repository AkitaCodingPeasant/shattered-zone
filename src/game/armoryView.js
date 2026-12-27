import * as THREE from 'three';
import { DOLL_SPOTS, DOLL_Y, DOLL_YAW, RACK_WALL } from '../data/hideout.js';
import { itemSize } from '../data/items.js';
import { rackGrid } from '../core/armory.js';
import { makeChibi, poseChibi, setChibiArmor, setChibiPack } from './chibi.js';
import { mat } from './chibiParts.js';
import { layFlat } from './groundItems.js';

const FILL = 0.96;       // 武器佔自己那幾格的比例
const LINE = 0.018;      // 格線寬（公尺）
const WOOD = 0xb98d5c;

/** 木頭假人：角色的身體，沒有臉和頭髮 */
function makeDoll() {
  const doll = makeChibi({ faction: 'player', tunic: WOOD, accent: 0x7a5634, skin: 0, hair: 0, plain: true });
  const u = doll.userData, wood = mat('doll-wood', WOOD, { r: 0.8 });
  for (const part of u.faceParts.slice(1)) part.removeFromParent();
  u.faceParts[0].material = u.skin = wood;
  u.hairMesh.removeFromParent();
  return doll;
}

/** 軍械廳的展示：假人身上的裝備、武器牆上的武器，內容照 save.armory 的複製品 */
export class ArmoryView {
  constructor(scene, heightAt) {
    this.root = new THREE.Group();
    scene.add(this.root);
    this.dolls = DOLL_SPOTS.map(([x, y]) => {
      const doll = makeDoll();
      doll.position.set(x + 0.5, heightAt(x + 0.5, y + 0.5) + DOLL_Y, y + 0.5);
      doll.rotation.y = DOLL_YAW;
      doll.visible = false;
      this.root.add(doll);
      return doll;
    });
    // 板面座標：x 往右、z 沿著板面往下、y 朝外，和平放在地上的物品相同
    this.wall = new THREE.Group();
    this.wall.position.set(RACK_WALL.x, heightAt(RACK_WALL.x, RACK_WALL.y) + RACK_WALL.h, RACK_WALL.y);
    this.wall.rotation.x = RACK_WALL.tilt;
    this.root.add(this.wall);
    this.parts = [];
    this.board = null;
    this.boardMats = [new THREE.MeshStandardMaterial({ color: 0x5b3f2c, roughness: 0.95 }), new THREE.MeshStandardMaterial({ color: 0x3c291d, roughness: 1 })];
    this.key = null;
  }

  /** 換上目前的內容；和上次一樣就不重做 */
  set(armory) {
    const key = JSON.stringify(armory);
    if (key === this.key) return;
    this.key = key;
    this.dolls.forEach((doll, i) => {
      const d = armory.dolls[i];
      doll.visible = !!d;
      if (!d) return;
      setChibiArmor(doll, d.armor);
      setChibiPack(doll, d.backpack?.id ?? null);
      poseChibi(doll, {});
      doll.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    });
    this.clearWall();
    const grid = rackGrid({ armory });
    if (grid) this.hang(grid);
  }

  hang(grid) {
    const { cell } = RACK_WALL, W = grid.w * cell, H = grid.h * cell;
    this.board = new THREE.Group();
    const slab = (w, h, d, x, y, z, m) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.boardMats[m]);
      mesh.position.set(x, y, z);
      mesh.receiveShadow = true;
      this.board.add(mesh);
    };
    slab(W, 0.05, H, 0, 0, 0, 0);
    for (let i = 0; i <= grid.w; i++) slab(LINE, 0.012, H, i * cell - W / 2, 0.03, 0, 1);
    for (let i = 0; i <= grid.h; i++) slab(W, 0.012, LINE, 0, 0.03, i * cell - H / 2, 1);
    this.wall.add(this.board);
    for (const it of grid.items) {
      const [w, h] = itemSize(it), [w0, h0] = itemSize(it, false);
      const part = layFlat(it, (size) => FILL * cell * Math.min(w0 / size.x, h0 / size.z));
      part.holder.position.set((it.x + w / 2) * cell - W / 2, 0.05, (it.y + h / 2) * cell - H / 2);
      if (it.r) part.holder.rotation.y = -Math.PI / 2; // 和物品格圖示轉的方向相同
      this.wall.add(part.holder);
      this.parts.push(part);
    }
  }

  clearWall() {
    for (const part of this.parts) { part.holder.removeFromParent(); part.dispose(); }
    this.parts = [];
    this.board?.traverse((o) => o.geometry?.dispose());
    this.board?.removeFromParent();
    this.board = null;
  }

  dispose() {
    this.clearWall();
    for (const m of this.boardMats) m.dispose();
    this.root.removeFromParent();
  }
}
