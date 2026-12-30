import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { ITEMS } from '../data/items.js';
import { CUT_LAYER } from './cutaway.js';
import { OUTLINE_LAYER } from './vision.js';
import { SUN_SWORD_BLADE, sunFlare } from './sunSwordArt.js';

const LIGHT = { color: 0xff8a30, power: 16, flare: 14, distance: 10, decay: 1.4 }; // 火光照亮周圍，flare 是揮砍時多亮多少
const EMBER = { every: 0.12, swing: 0.02, color: 0xffa040 }; // 幾秒飄一顆火星，swing 是揮砍時
const _v = new THREE.Vector3();

/** 清單和裡面的容器中，第一件有 blessing 的物品的效果 */
function findBlessing(list) {
  for (const it of list ?? []) {
    const found = it && (ITEMS[it.id].blessing ?? findBlessing(it.contents));
    if (found) return found;
  }
  return null;
}

/**
 * 聖劍．豔陽：帶在身上（武器欄、口袋、背包、貼身鐵匣）就有 items.js 的 blessing 效果，拿在手上時發出火光。
 * 帶兩把不會疊加。離身時生命上限恢復原樣。
 */
export class SunSword {
  constructor(player) {
    this.player = player;
    this.blessing = null;
    this.healT = 0;
    this.emberT = 0;
    this.light = null; // 沒帶這把劍的戰局不多花一盞燈
    this.refresh();
  }

  get endless() { return !!this.blessing?.stamina; }
  get move() { return this.blessing?.move ?? 1; }
  get freeSkill() { return !!this.blessing?.freeSkill; }

  /**
   * 戰局開始、預先編譯著色器之前呼叫。場景裡燈的數量一變，所有材質都要重新編譯，
   * 所以燈要先放好：進場就帶著劍，或在藏身處（隨時可能從倉庫拿出來）。
   */
  prewarm() {
    if (this.blessing || this.player.raid.hideout) this.addLight();
  }

  addLight() {
    if (this.light) return;
    this.light = new THREE.PointLight(LIGHT.color, 0, LIGHT.distance, LIGHT.decay);
    // 描邊、半透明那兩輪也要照到，每輪燈的數量才會一樣（見 Raid.prewarm）
    this.light.layers.enable(OUTLINE_LAYER);
    this.light.layers.enable(CUT_LAYER);
    this.player.raid.scene.add(this.light);
  }

  refresh() {
    const p = this.player, was = this.blessing;
    this.blessing = findBlessing([...p.weapons, ...p.pockets.items, p.backpack, p.vault]);
    if (this.blessing === was) return;
    p.maxHp = this.blessing?.hp ?? PLAYER.hp;
    p.hp = this.blessing ? p.maxHp : Math.min(p.hp, p.maxHp);
    this.healT = 0;
  }

  update(dt) {
    this.refresh();
    const p = this.player, b = this.blessing;
    if (b) {
      this.healT += dt;
      const n = Math.floor(this.healT / b.every + 1e-6);
      this.healT -= n * b.every;
      p.hp = Math.min(p.maxHp, p.hp + n * b.heal);
      p.runes.mana = Math.min(p.runes.maxMana, p.runes.mana + n * b.mana);
    }
    this.updateFire(dt);
  }

  updateFire(dt) {
    const p = this.player, { effects, elapsed } = p.raid;
    if (this.blessing) this.addLight(); // 戰局中途才拿到劍（正常玩不會發生）
    if (!this.light) return;
    const w = p.weapon, held = !!w && !!ITEMS[w.item.id].blessing;
    const swing = held && !!(w.melee || p.spell);
    sunFlare.value += ((swing ? 1 : held ? p.aimK * 0.5 : 0) - sunFlare.value) * Math.min(1, dt * 12);
    if (!held) { this.light.intensity = 0; return; }
    const blade = p.mesh.userData.weaponMesh, [z0, z1] = SUN_SWORD_BLADE;
    blade.localToWorld(this.light.position.set(0, 0, (z0 + z1) / 2));
    this.light.position.y = Math.max(this.light.position.y, p.pos.y + 0.9); // 劍尖朝下時燈不會埋進地面
    this.light.intensity = LIGHT.power * (1 + 0.1 * Math.sin(elapsed * 11) + 0.06 * Math.sin(elapsed * 27)) + LIGHT.flare * sunFlare.value;
    this.emberT -= dt;
    if (this.emberT > 0) return;
    this.emberT = swing ? EMBER.swing : EMBER.every;
    blade.localToWorld(_v.set((Math.random() - 0.5) * 0.25, 0, z0 + Math.random() * (z1 - z0)));
    effects.spray(_v, { count: 1, dir: new THREE.Vector3(0, 1, 0), spread: 0.5, speed: 1.8, color: EMBER.color, width: 0.05, life: 0.5 });
  }
}
