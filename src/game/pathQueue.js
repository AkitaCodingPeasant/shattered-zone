import { PATHING } from '../data/enemyAI.js';

/**
 * 尋路排隊：把同一刻的大量尋路分散到幾幀，避免掉幀。
 * 每個 owner 同時只有一個請求，新的會取代舊的；走不到的目標在 retryDelay 秒內不再重算。
 */
export class PathQueue {
  constructor(world) {
    this.world = world;
    this.jobs = new Map();       // owner → 請求，依加入順序處理
    this.failed = new WeakMap(); // owner → { goal, until }
    this.now = 0;
  }

  /**
   * 排入一條路線。done(path, reached, limited)：path 走不動時為 null，reached 表示能走到目標，
   * limited 表示目標太遠、這次只算出前半段。
   * 回傳 false = 這個目標剛確認走不到，先不排。weights 見 World.findPath；limit 最多展開幾格，長路線要給大一點。
   */
  request(owner, from, to, r, done, weights = null, limit = PATHING.nodeLimit) {
    if (this.unreachable(owner, to)) return false;
    this.jobs.delete(owner);
    this.jobs.set(owner, { from: from.clone(), to: to.clone(), r, done, weights, limit });
    return true;
  }

  pending(owner) { return this.jobs.has(owner); }
  cancel(owner) { this.jobs.delete(owner); }

  unreachable(owner, to) {
    const f = this.failed.get(owner);
    return !!f && this.now < f.until && f.goal.distanceTo(to) < PATHING.sameGoal;
  }

  /** 每幀呼叫一次；至少處理一個請求，用完時間就停 */
  update(dt) {
    this.now += dt;
    if (!this.jobs.size) return;
    const end = performance.now() + PATHING.frameBudget;
    for (const [owner, job] of this.jobs) {
      this.jobs.delete(owner);
      const result = { reached: false };
      const path = this.world.findPath(job.from, job.to, job.r, { limit: job.limit, weights: job.weights, result });
      const limited = result.limited && !!path?.length;
      if (result.reached || limited) this.failed.delete(owner);
      else this.failed.set(owner, { goal: job.to, until: this.now + PATHING.retryDelay });
      job.done(path, result.reached, limited);
      if (performance.now() >= end) break;
    }
  }
}
