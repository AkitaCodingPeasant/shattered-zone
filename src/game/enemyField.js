import { armorDef, durOf, maxDurOf } from '../data/armor.js';
import { LOOT_SCAN_INTERVAL } from '../data/enemyField.js';
import { ITEMS, effectiveDef, fitsSlot, itemValue, slotsFor } from '../data/items.js';
import { packGrid } from '../core/grid.js';
import { gridList, transfer } from '../core/slots.js';

function armorScore(item) {
  const def = armorDef(item);
  if (!def) return 0;
  return (def.ranged + def.melee) * (durOf(item) / maxDurOf(item)) + def.magic;
}

function bestWeaponSlot(enemy, corpse) {
  const current = enemy.weapon;
  let score = itemValue(current?.item), slot = -1;
  for (const [i, item] of corpse.weapons.entries()) {
    if (!item || effectiveDef(item).kind !== current?.kind) continue;
    const value = itemValue(item);
    if (value <= score) continue;
    score = value;
    slot = i;
  }
  return slot;
}

function hasSupplies(c) {
  return !c.grid.isEmpty() || (c.overflow && !c.overflow.isEmpty()) || c.body?.backpack?.contents?.length > 0;
}

const packCells = (item) => (item ? packGrid(item).cells : 0);
const biggerPack = (e, c) => packCells(c.body?.backpack) > packCells(e.pack);

/** 巡邏空檔的治療、搜刮與屍體換裝。戰鬥與逃跑沿用敵人的狀態機。 */
export class EnemyFieldActions {
  constructor(enemy) {
    this.enemy = enemy;
    this.target = null;
    this.approach = null;
    this.heal = null;
    this.searching = null;
    this.searchT = 0;
    this.nextScan = 0;
    this.checked = new WeakSet();
  }

  get healProgress() { return this.heal ? this.heal.t / this.heal.def.useTime : null; }

  stop() {
    if (this.target) {
      this.enemy.path = [];
      this.enemy.repathT = 0;
    }
    this.target = null;
    this.approach = null;
    this.heal = null;
    this.searching = null;
    this.searchT = 0;
  }

  update(dt) {
    const e = this.enemy;
    if (!e.resting || e.sees || e.threat || e.watch || e.squad?.withdrawing) {
      this.stop();
      return false;
    }
    return this.updateHeal(dt) || this.updateLoot(dt);
  }

  updateLoot(dt) {
    const e = this.enemy;
    if (!e.f.loots && !e.scavenges) return false;

    if (!this.target && e.raid.elapsed >= this.nextScan) {
      this.nextScan = e.raid.elapsed + LOOT_SCAN_INTERVAL;
      this.target = this.findLoot();
      if (this.target) {
        this.approach = this.searchSpot(this.target);
        e.path = [];
        e.repathT = 0;
      }
    }
    const c = this.target;
    if (!c) return false;
    const near = () => e.pos.distanceTo(this.approach) < e.radius + 0.4 && e.raid.inLootReach(e.pos, c);
    if (!near()) {
      this.searching = null;
      this.searchT = 0;
      if (e.chase(dt, this.approach, e.t.speed) && !near()) {
        this.checked.add(c);
        this.stop();
      }
      return true;
    }

    if (!this.searching) e.weapon?.cancel();
    this.searching = c.body ? 'body' : 'crate';
    this.searchT += dt;
    e.face(e.yawTo(c.pos), dt, 5);
    e.raid.advanceContainerSearch(c, dt, e);
    if (!c.searched || this.searchT < c.reveal || e.raid.isLootPointerBusy(c)) return true;
    if (c.body && (e.faction === 'wanderer' || e.f.upgrades)) this.upgrade(c);
    if (e.swapsPack) this.swapPack(c);
    this.takeSupplies(c);
    this.checked.add(c);
    this.stop();
    return true;
  }

  searchSpot(c) {
    if (c.walkable) return c.pos;
    const { world } = this.enemy.raid;
    const [x, z] = world.toCell(c.pos.x, c.pos.z);
    let spot = null, best = Infinity;
    // 箱子的兩格佔地向西多一格，搜尋點要落在佔地外。
    for (const [dx, dz] of [[-2, 0], [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1]]) {
      if (world.isSolid(x + dx, z + dz)) continue;
      const candidate = world.cellCenter(x + dx, z + dz);
      if (!this.enemy.raid.inLootReach(candidate, c)) continue;
      const distance = this.enemy.pos.distanceTo(candidate);
      if (distance >= best) continue;
      spot = candidate;
      best = distance;
    }
    return spot ?? c.pos;
  }

  updateHeal(dt) {
    const e = this.enemy;
    if (!this.heal) {
      const missing = e.maxHp - e.hp;
      let id = null;
      for (const grid of e.bag.grids()) {
        for (const item of grid.items) {
          const def = ITEMS[item.id];
          if (!def.heal) continue;
          if (def.cures?.some((s) => e.status.has(s))) {
            id = item.id;
            break;
          }
          const best = ITEMS[id]?.heal ?? 0;
          if (missing > 0 && (Math.min(missing, def.heal) > Math.min(missing, best) ||
            (def.heal >= missing && def.heal < best))) id = item.id;
        }
        if (id && ITEMS[id].cures?.some((s) => e.status.has(s))) break;
      }
      if (!id) return false;
      this.stop();
      e.weapon?.cancel();
      this.heal = { id, def: ITEMS[id], t: 0 };
    }
    this.heal.t += dt;
    if (this.heal.t >= this.heal.def.useTime) {
      const { id, def } = this.heal;
      if (e.bag.consume(id, 1) === 1) {
        e.hp = Math.min(e.maxHp, e.hp + def.heal);
        for (const s of def.cures || []) e.status.remove(s);
      }
      this.heal = null;
    }
    return true;
  }

  findLoot() {
    const e = this.enemy;
    let best = null, bestPriority = -1, bestDistance = Infinity;
    for (const c of e.raid.containers) {
      if (c.kind === 'pile' || c.lock || c.guard?.(e) || this.checked.has(c)) continue;
      const distance = c.pos.distanceTo(e.pos);
      if (distance > e.view || (e.squad && !e.squad.allowsLoot(e, c)) || (e.group && !e.group.allowsLoot(e, c))) continue;
      const body = e.faction === 'wanderer' || e.f.upgrades ? c.body : null;
      const upgrade = body && (bestWeaponSlot(e, body) >= 0 ||
        (e.f.upgrades && body.armor.some((item, i) => armorScore(item) > armorScore(e.armor[i]))));
      if (!upgrade && !hasSupplies(c) && !(e.swapsPack && biggerPack(e, c))) continue;
      const priority = upgrade ? 1 : 0;
      if (priority < bestPriority || (priority === bestPriority && distance >= bestDistance)) continue;
      if (!e.raid.world.hasSightLOS(e.pos.x, e.pos.z, c.pos.x, c.pos.z, e.pos.y)) continue;
      best = c;
      bestPriority = priority;
      bestDistance = distance;
    }
    return best;
  }

  upgrade(c) {
    const e = this.enemy;
    const slot = bestWeaponSlot(e, c.body);
    if (slot >= 0) {
      const item = c.body.weapons[slot];
      const old = e.weapon.item;
      if (fitsSlot(old.id, slot)) e.raid.setBodyWeapon(c, slot, old);
      else {
        e.raid.setBodyWeapon(c, slot, null);
        const spare = slotsFor(old.id).find((i) => !c.body.weapons[i]);
        if (spare == null) e.raid.addBodyOverflow(c, old);
        else e.raid.setBodyWeapon(c, spare, old);
      }
      e.setLootWeapon(item);
    }
    if (!e.f.upgrades) return; // 拾荒者只換武器，不穿別人的盔甲
    const armor = e.armor.slice();
    for (const [i, item] of c.body.armor.entries()) {
      if (armorScore(item) <= armorScore(armor[i])) continue;
      e.raid.setBodyArmor(c, i, armor[i]);
      armor[i] = item;
    }
    if (armor.some((item, i) => item !== e.armor[i])) e.setLootArmor(armor);
  }

  /** 屍體的背包比較大就換過來，自己的東西一起搬，舊背包留在屍體上（奧托的熟人） */
  swapPack(c) {
    if (!biggerPack(this.enemy, c)) return;
    const e = this.enemy, pack = c.body.backpack, old = e.pack, mine = old?.contents?.splice(0) ?? [];
    e.raid.setBodyPack(c, old ?? null);
    e.setPack(pack);
    for (const it of mine) if (e.bag.add(it) > 0) e.raid.addBodyOverflow(c, it);
  }

  takeSupplies(c) {
    const e = this.enemy;
    const grids = [c.grid, c.overflow, c.body?.backpack && packGrid(c.body.backpack)];
    for (const grid of grids) {
      if (!grid) continue;
      const from = gridList(grid);
      for (const item of [...grid.items]) transfer(from, grid.indexOf(item), e.bag);
    }
    if (e.raid.lootTarget === c) e.raid.ui.invDirty = true;
  }
}
