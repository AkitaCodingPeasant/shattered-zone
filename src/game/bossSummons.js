import { CELL } from '../config.js';
import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { sameCombatSide } from './factions.js';
import { FlameSquadMember } from './windpassBosses.js';

const SPAWN_REACH = 4; // 從玩家所在格往外找空位的格數
const SPAWN_RADIUS = CELL * 0.49; // 預留體型最大的鐵拳所需空間

function canSummonHit(target) {
  return !!target?.alive && !sameCombatSide(this, target);
}

function spawnPositions(raid, owner, count) {
  const w = raid.world, from = owner.pos;
  const [cx, cz] = w.toCell(from.x, from.z);
  const points = [];
  for (let z = cz - SPAWN_REACH; z <= cz + SPAWN_REACH; z++) {
    for (let x = cx - SPAWN_REACH; x <= cx + SPAWN_REACH; x++) {
      if (w.isSolid(x, z)) continue;
      const point = w.cellCenter(x, z);
      point.y = w.walkHeightAt(point.x, point.z, from.y);
      if (w.bigGap(from.y, point.y) || w.floorBlocks(from, point) || w.collide(point.clone(), SPAWN_RADIUS)) continue;
      if (raid.actors.some((a) => a.alive && !w.bigGap(a.pos.y, point.y) &&
          Math.hypot(a.pos.x - point.x, a.pos.z - point.z) < a.radius + SPAWN_RADIUS)) continue;
      points.push(point);
    }
  }
  points.sort((a, b) => a.distanceToSquared(from) - b.distanceToSquared(from));
  const spots = [];
  for (const point of points) {
    if (!w.clearPath(from, point, SPAWN_RADIUS)) continue;
    spots.push(point);
    if (spots.length === count) break;
  }
  return spots;
}

export class BossSummons {
  constructor(raid, types) {
    this.raid = raid;
    this.types = types;
    this.groups = new Map();
  }

  remaining(id) {
    const group = this.groups.get(id);
    return group?.units.some((unit) => unit.alive) ? Math.max(0, group.until - this.raid.elapsed) : 0;
  }

  cast(owner, { bossSummon: id, dur }) {
    if (this.groups.has(id)) return '同一款召喚仍在場上';
    const raid = this.raid;
    const members = BOSS_SPAWNS[id][0].members ?? [];
    const points = spawnPositions(raid, owner, members.length + 1);
    if (points.length < members.length + 1) return '附近沒有足夠空間召喚';

    const Boss = this.types[id];
    const boss = new Boss(raid, points[0], { boss: raid.world.toCell(points[0].x, points[0].z) });
    const units = [boss];
    members.forEach(({ role }, i) => {
      const member = new FlameSquadMember(raid, points[i + 1], role, boss);
      boss.members.push(member);
      units.push(member);
    });
    for (const unit of units) {
      unit.summoner = owner;
      unit.faction = owner.faction;
      unit.squadId = owner.squadId;
      // 杭特原本只會打傭兵，召喚後與其他召喚盟友使用相同的敵我規則。
      unit.canHit = canSummonHit;
      unit.alwaysActive = true;
      unit.yaw = owner.yaw;
      unit.clip.outline(false);
      raid.scene.add(unit.mesh);
      raid.actors.push(unit);
      raid.enemies.push(unit);
      unit.syncMesh(0);
    }
    this.groups.set(id, { until: raid.elapsed + dur, units });
    return null;
  }

  update() {
    const raid = this.raid;
    const removed = new Set();
    for (const [id, group] of this.groups) {
      const expired = raid.elapsed >= group.until;
      for (const unit of group.units) {
        if (expired || unit.dead) {
          unit.dead = true;
          removed.add(unit);
        } else if (!unit.leader) unit.home.copy(unit.summoner.pos);
      }
      group.units = group.units.filter((unit) => unit.alive);
      if (!group.units.length) this.groups.delete(id);
    }
    if (!removed.size) return;
    raid.enemies = raid.enemies.filter((unit) => !removed.has(unit));
    raid.actors = raid.actors.filter((unit) => !removed.has(unit));
    for (const unit of removed) {
      unit.clip.dispose();
      // 瞄準線、鐵拳與浪人的預警、浪人的刀光殘影設在場景上，必須和模型一起清理。
      const roots = [unit.mesh, ...Object.values(unit.warnings ?? {}), ...(unit.fx?.roots ?? [])];
      if (unit.aimLine?.parent === raid.scene) roots.push(unit.aimLine);
      for (const root of roots) {
        root.removeFromParent();
        raid.disposeModel(root);
      }
    }
  }
}
