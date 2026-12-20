import { CELL } from '../config.js';
import { HUNTER_AVOID_DISTANCE, HUNTER_PREFERRED_DISTANCE } from '../data/windpassBosses.js';

const ROUTE_ANGLES = Array.from({ length: 16 }, (_, i) => i * Math.PI / 8);
export const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function distanceToSegment(pos, from, to) {
  const dx = to.x - from.x, dz = to.z - from.z;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq === 0) return horizontalDistance(pos, from);
  const fraction = Math.max(0, Math.min(1, ((pos.x - from.x) * dx + (pos.z - from.z) * dz) / lengthSq));
  return Math.hypot(pos.x - from.x - dx * fraction, pos.z - from.z - dz * fraction);
}

/** 已在警戒範圍內就往外繞，在範圍外就避免跑進去。檢查整條路，不只看終點。 */
export function hunterPathIsSafe(from, path, threats) {
  return threats.every((threat) => {
    const margin = Math.min(horizontalDistance(from, threat), HUNTER_AVOID_DISTANCE) - CELL * 0.35;
    let start = from;
    for (const end of path) {
      if (distanceToSegment(threat, start, end) < margin) return false;
      start = end;
    }
    return true;
  });
}

/** 直達路線和 A* 都必須抵達指定點，並讓整段路在牆邊留有餘量。 */
function pathTo(world, from, goal, radius) {
  const path = world.findPath(from, goal, radius);
  if (!path?.length || horizontalDistance(path.at(-1), goal) > CELL * 0.35) return null;
  let start = from;
  for (const end of path) {
    if (!world.clearPath(start, end, radius)) return null;
    start = end;
  }
  return path;
}

export function findHunterRoute(world, from, waypoint, threats, options) {
  const { radius, budget, repositioning, blockedGoal } = options;
  const clearance = Math.min(CELL * 0.49, radius + CELL * 0.04);
  const nearest = (pos) => threats.reduce((distance, threat) => Math.min(distance, horizontalDistance(pos, threat)), Infinity);
  const currentSafety = nearest(from);
  const avoiding = currentSafety <= HUNTER_AVOID_DISTANCE;
  const blocked = (goal) => blockedGoal && horizontalDistance(blockedGoal, goal) < CELL;
  const acceptable = (path) => path?.length && hunterPathIsSafe(from, path, threats);

  // 平時依序走巡路點，閃避或換彈跑位才從附近可通行的路線挑選。
  if (!repositioning && !avoiding && !blocked(waypoint)) {
    const patrol = pathTo(world, from, waypoint, clearance);
    if (acceptable(patrol)) return patrol;
  }

  const goals = new Map();
  const addGoal = (goal) => {
    const distance = horizontalDistance(from, goal);
    if (distance < CELL * 0.5 || distance > budget || blocked(goal)) return;
    const [x, z] = world.toCell(goal.x, goal.z);
    if (world.isSolid(x, z) || world.collide(goal.clone(), clearance)) return;
    const safety = nearest(goal);
    if (avoiding && safety < currentSafety) return;
    goals.set(z * world.W + x, { goal, waypointDistance: horizontalDistance(goal, waypoint), safety });
  };

  const yaw = Math.atan2(waypoint.x - from.x, waypoint.z - from.z);
  for (const reach of [budget - CELL * 0.5, budget / 2, CELL * 1.5]) {
    for (const offset of ROUTE_ANGLES) {
      const angle = yaw + offset;
      const cell = world.toCell(from.x + Math.sin(angle) * reach, from.z + Math.cos(angle) * reach);
      if (!world.isSolid(...cell)) addGoal(world.cellCenter(...cell));
    }
  }
  addGoal(waypoint);

  const ranked = [...goals.values()].sort((a, b) => {
    if (avoiding) {
      const safety = Math.min(b.safety, HUNTER_PREFERRED_DISTANCE) - Math.min(a.safety, HUNTER_PREFERRED_DISTANCE);
      if (safety) return safety;
    }
    return b.goal.y - a.goal.y || a.waypointDistance - b.waypointDistance;
  });
  const lengthFits = (path) => {
    let distance = 0, start = from;
    for (const end of path) {
      distance += horizontalDistance(start, end);
      start = end;
    }
    return distance <= budget;
  };

  for (const { goal } of ranked) {
    if (world.clearPath(from, goal, clearance) && acceptable([goal])) return [goal];
  }
  for (const { goal } of ranked.slice(0, 6)) {
    const path = pathTo(world, from, goal, clearance);
    if (acceptable(path) && lengthFits(path)) return path;
  }
  return [];
}
