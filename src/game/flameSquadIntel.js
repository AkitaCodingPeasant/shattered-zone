import { CELL } from '../config.js';
import { FLAME_SQUAD } from '../data/windpassBosses.js';

const MAX_DISTANCE = Math.max(...Object.values(FLAME_SQUAD).map((role) => role.pursuitDistance));
const SCAN_INTERVAL = 0.12;
const horizontalDistance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class FlameSquadIntel {
  constructor(leader) {
    this.leader = leader;
    this.raid = leader.raid;
    this.contacts = new Map();
    this.nextScanAt = -Infinity;
    this.routeOrigin = -1;
    this.routeRevision = -1;
    this.detours = new Map();
    this.guardRoutes = new Map();
  }

  sightings() {
    const { elapsed, actors } = this.raid;
    if (elapsed < this.nextScanAt) return this.contacts;
    this.nextScanAt = elapsed + SCAN_INTERVAL;
    const observers = [this.leader, ...this.leader.members].filter((member) => member.alive);
    this.contacts.clear();
    for (const actor of actors) {
      if (observers.some((member) => member.hostileTo(actor) && member.canSee(actor))) {
        this.contacts.set(actor, actor.pos.clone());
      }
    }
    return this.contacts;
  }

  invalidateSightings() { this.nextScanAt = -Infinity; }

  within(pos, limit) {
    const { world } = this.raid, from = this.leader.pos;
    if (horizontalDistance(from, pos) > limit) return false;
    // 空地的最短可走路徑就是直線，無須換算成格子距離。
    if (world.clearPath(from, pos, this.leader.radius)) return true;

    const origin = world.cellIndex(from.x, from.z);
    const destination = world.cellIndex(pos.x, pos.z);
    if (origin < 0 || destination < 0) return false;
    if (origin !== this.routeOrigin || world.pathRevision !== this.routeRevision) {
      this.distances ??= new Float64Array(world.W * world.H);
      // 多留兩端所處格子內的走動距離。
      world.fillPathDistances(origin, MAX_DISTANCE + 2 * CELL, this.distances);
      this.routeOrigin = origin;
      this.routeRevision = world.pathRevision;
      this.detours.clear();
    }
    const fromCenter = world.cellCenter(origin % world.W, Math.floor(origin / world.W));
    const toCenter = world.cellCenter(destination % world.W, Math.floor(destination / world.W));
    const gridDistance = this.distances[destination] + horizontalDistance(from, fromCenter) +
      horizontalDistance(toCenter, pos);
    if (gridDistance <= limit) return true;

    // 格心折線可能比拉直的實際路徑長，界線外再確認一次，避免門口提早折返。
    return this.detourDistance(destination, pos) <= limit + 1e-6;
  }

  detourDistance(cell, pos) {
    const { world } = this.raid, from = this.leader.pos, radius = this.leader.radius;
    let saved = this.detours.get(cell);
    const endpointsUnchanged = saved && horizontalDistance(saved.origin, from) < CELL / 2 &&
      horizontalDistance(saved.target, pos) < CELL / 2;
    const canReuse = endpointsUnchanged && (!saved.turns ||
      (world.clearPath(from, saved.turns[0], radius) && world.clearPath(saved.turns.at(-1), pos, radius)));
    if (!canReuse) {
      const path = world.findPath(from, pos, radius);
      const complete = path?.length > 1 && horizontalDistance(path.at(-1), pos) < 1e-6 &&
        path.every((point, index) => world.clearPath(index === 0 ? from : path[index - 1], point, radius));
      saved = { origin: from.clone(), target: pos.clone(), turns: complete ? path.slice(0, -1) : null };
      this.detours.set(cell, saved);
    }
    if (!saved.turns) return Infinity;
    let distance = 0, start = from;
    for (const turn of saved.turns) {
      distance += horizontalDistance(start, turn);
      start = turn;
    }
    return distance + horizontalDistance(start, pos);
  }

  guardPoint(actor, seenAt) {
    const { world } = this.raid, from = this.leader.pos;
    const saved = this.guardRoutes.get(actor);
    if (saved?.revision === world.pathRevision &&
        horizontalDistance(saved.origin, from) < CELL / 2 &&
        horizontalDistance(saved.target, seenAt) < CELL / 2) return saved.point;

    // 用同一條可走路線量室內和室外，在斧手的接敵邊界停下。
    const path = world.findPath(from, seenAt, this.leader.radius);
    let remaining = FLAME_SQUAD.axe.engageDistance;
    let start = from;
    let point = null;
    for (const end of path ?? []) {
      if (!world.clearPath(start, end, this.leader.radius)) break;
      const length = horizontalDistance(start, end);
      if (length >= remaining) {
        point = start.clone().lerp(end, remaining / length);
        point.y = world.heightAt(point.x, point.z);
        break;
      }
      remaining -= length;
      start = point = end;
    }
    this.guardRoutes.set(actor, { revision: world.pathRevision, origin: from.clone(), target: seenAt.clone(), point });
    return point;
  }
}
