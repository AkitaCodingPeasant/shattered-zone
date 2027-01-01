import { STATIONS, DUMMIES, EXIT_DOOR } from '../data/hideout.js';
import { SLEEP, clockText } from '../data/dayCycle.js';
import { CELL } from '../config.js';
import { ITEMS } from '../data/items.js';
import { Carry } from '../core/grid.js';
import { pocketGrid } from '../core/save.js';
import { DamageNumbers } from '../ui/damageNumbers.js';
import { RuneBracelet } from './runes.js';
import { Skill } from './skills.js';
import { TrainingDummy } from './trainingDummy.js';
import { buildProp } from './propArt.js';
import { ArmoryView } from './armoryView.js';
import { TrophyWall } from './trophyWall.js';

/** 藏身處的背包：彈藥無限（只限玩家擁有的種類），其他東西也不會真的用掉 */
class TrainingBag extends Carry {
  constructor(pockets, getPack, ammo) {
    super(pockets, getPack);
    this.ammo = ammo;
  }

  count(id) { return ITEMS[id].ammo ? (this.ammo.has(id) ? Infinity : 0) : super.count(id); }
  consume(id, n) { return this.count(id) > 0 ? n : 0; }
  add() { return 0; } // 換彈藥時退回的子彈直接收掉
}

/**
 * 藏身處裡和戰局不同的部分：可以按 E 的地點、訓練場的假人與傷害數字、把倉庫裡換好的裝備穿到身上。
 * 玩家身上的裝備是存檔的複製品，在這裡用掉或磨損都不影響存檔。
 * onUse('stash' | 'stash-up' | 'deploy' | 'craft' | 'mirror' | 'armory' | 'mode' | 'trophies')：開倉庫、擴建倉庫、選地圖、製作、換外觀、軍械廳、換難度、戰績牆，由 main.js 處理；craftNote(設施 id) 是製作進度的說明，modeName() 是目前的難度。
 * onSleep(時刻)：在休息處睡覺，調整存檔的時間。
 */
export class Hideout {
  constructor(raid, { ammo, rooms, armory, trophies, onUse, craftNote, modeName, onSleep }) {
    this.raid = raid;
    this.rooms = rooms; // 場景是照這些等級建的，擴建後由 main.js 重新載入
    this.onUse = onUse;
    this.craftNote = craftNote;
    this.modeName = modeName;
    this.onSleep = onSleep;
    this.dummies = DUMMIES.map(({ x, y, yaw }) => new TrainingDummy(raid, raid.world.cellCenter(x, y), yaw));
    for (const dummy of this.dummies) raid.scene.add(dummy.mesh);
    this.exit = ['doorframe', 'door'].map((kind) => {
      const mesh = buildProp(kind), [x, y] = kind === 'door' ? EXIT_DOOR.hinge : EXIT_DOOR.frame;
      mesh.position.set((x + 0.5) * CELL, raid.world.heightAt((x + 0.5) * CELL, (EXIT_DOOR.frame[1] + 1) * CELL), (y + 0.5) * CELL);
      raid.scene.add(mesh);
      return mesh;
    });
    this.armoryView = new ArmoryView(raid.scene, (x, z) => raid.world.heightAt(x * CELL, z * CELL));
    this.setArmory(armory);
    this.trophyWall = new TrophyWall(raid.scene, (x, z) => raid.world.heightAt(x * CELL, z * CELL));
    this.trophyWall.set(trophies);
    this.numbers = new DamageNumbers();
    this.setAmmo(ammo);
  }

  /** 有自己的門要開的演出先把這扇藏起來 */
  showDoor(on) { for (const mesh of this.exit) mesh.visible = on; }

  setAmmo(ammo) {
    const p = this.raid.player;
    p.bag = new TrainingBag(p.pockets, () => p.backpack, ammo);
  }

  /** 軍械廳展示的東西（存檔的複製品） */
  setArmory(armory) {
    this.armory = armory;
    this.armoryView.set(armory);
  }

  /** 從倉庫回來：換上目前的出戰裝備，留在原地 */
  equip({ loadout, ammo, look, armory, trophies }) {
    const p = this.raid.player;
    this.trophyWall.set(trophies);
    this.setArmory(armory);
    p.runes.dispose();
    Object.assign(p, { heal: null, spell: null, flow: null, echo: null, mend: null, parry: null, engravePending: 0, skillBuffer: 0, aimK: 0 });
    p.runes = new RuneBracelet(p, this.raid, loadout.runes || []);
    p.skill = new Skill(loadout.skill);
    p.states.forEach((_, i) => p.setWeapon(i, loadout.weapons[i] || null));
    if (!p.weapon) p.cur = Math.max(0, p.states.findIndex(Boolean));
    if (!p.states[p.prev]) p.prev = p.cur;
    p.refreshModel();
    [0, 1].forEach((i) => p.setArmor(i, loadout.armor?.[i] || null));
    p.pockets = pocketGrid(loadout.pockets || []);
    p.setLook(look);
    p.setBackpack(loadout.backpack || null);
    p.vault = loadout.vault || null;
    this.setAmmo(ammo);
  }

  /** 互動清單的項目（格式見 interactions.js） */
  actions() {
    const { pos } = this.raid.player;
    return STATIONS.flatMap((s) => {
      const d = Math.hypot(s.x - pos.x, s.y - pos.z);
      if (d > s.reach) return [];
      if (s.use === 'sleep') return SLEEP.map((o) => ({ ref: o, text: o.text, note: `現在是${clockText(this.raid.clock)}`, d, ok: true, hold: 0, run: () => this.onSleep(o.hour) }));
      return [s.use ? { ref: s, text: this.rooms[s.id] === 0 ? `擴建${s.name}` : s.text, note: this.noteOf(s), d, ok: true, hold: 0, run: () => this.onUse(s.use, s.id) }
        : { ref: s, text: s.name, note: '尚未擴建', d, ok: false, hold: 0 }];
    });
  }

  noteOf(s) {
    if (s.use === 'craft') return this.craftNote(s.id);
    if (s.use === 'armory') return this.armory.level[s.id] ? `${this.armory.level[s.id]} 級` : '還沒擴建，可以升級';
    if (s.use === 'trophies') return `已達成 ${this.trophyWall.done} 項`;
    if (s.use === 'mode') return `目前是${this.modeName()}`;
    return s.note;
  }

  update(dt) {
    for (const dummy of this.dummies) {
      for (const hit of dummy.takeHits(this.raid.elapsed)) this.numbers.pop(dummy, hit);
    }
    this.numbers.update(dt, this.raid.camera, this.dummies);
  }

  dispose() { this.numbers.dispose(); this.armoryView.dispose(); this.trophyWall.dispose(); }
}
