import { CHASE, MEMORY } from '../data/enemyAI.js';

const NEVER = -Infinity;

/**
 * 敵人的感知記憶：所有看見、被打、聽到與隊友回報都只寫進這裡，不直接改狀態或目標。
 *  foes       敵對對象，每人一筆
 *  threat     拾荒者正在躲的對象
 *  watch      正在戒備的對象
 *  suspicion  可疑來源（流彈、聲音），只留最新、最嚴重的一筆
 *  firedAt    每個人最後一次打中我、或子彈從我身邊飛過的時間
 *
 * foes 的欄位：
 *  pos／infoAt   最後得知的位置與時間（自己看見或隊友回報）
 *  visible       自己現在看得到；own 位置是自己親眼看見的（才能轉告別人）
 *  hitMeAt       最後打中我的時間；hitUsAt 含隊友
 *  blind         位置是被打中時猜的
 *  wary          因戒備而起，對方沒出手，容易解除
 *  lost          已經跟丟；cleared 已經查過、不再處理
 *  watchT        槍盯著消失點多久了
 */
export class EnemyMemory {
  constructor(owner) {
    this.owner = owner;
    this.foes = new Map();
    this.threat = null;
    this.watch = null;
    this.suspicion = null;
    this.firedAt = new WeakMap();
  }

  get now() { return this.owner.raid.elapsed; }

  entry(actor) {
    let f = this.foes.get(actor);
    if (!f) {
      f = { actor, pos: actor.pos.clone(), infoAt: this.now, visible: false, own: false, hitMeAt: NEVER, hitUsAt: NEVER,
        blind: false, wary: false, lost: false, cleared: false, watchT: 0 };
      this.foes.set(actor, f);
      if (this.foes.size > MEMORY.limit) this.dropLeast(f);
    }
    return f;
  }

  /** 收到新位置：重新開始追 */
  locate(f, pos) {
    f.pos.copy(pos);
    f.infoAt = this.now;
    f.blind = f.lost = f.cleared = false;
    f.watchT = 0;
  }

  /** 掃描前先把「看得到」全部清掉，再由 see 逐一補上 */
  beginScan() { for (const f of this.foes.values()) f.visible = false; }

  see(actor) {
    const f = this.entry(actor);
    this.locate(f, actor.pos);
    f.visible = f.own = true;
    return f;
  }

  attackedBy(actor) { this.firedAt.set(actor, this.now); }

  /** 這名敵人剛打過我或隊友，或子彈剛從我身邊飛過（不管現在看不看得到） */
  provokedBy(f) { return this.now - Math.max(f.hitUsAt, this.firedAt.get(f.actor) ?? NEVER) < CHASE.recentHit; }

  /** 正在交火：看得到對方，而且他剛打過我 */
  get underFire() {
    for (const [actor, f] of this.foes) {
      if (f.visible && this.now - (this.firedAt.get(actor) ?? NEVER) < CHASE.recentHit) return true;
    }
    return false;
  }

  /** 被打中。看不到兇手時只猜得到大概位置；repeat = 流血等持續傷害，不提供新線索 */
  hit(actor, repeat = false) {
    const known = this.foes.has(actor);
    if (repeat && known) return;
    this.attackedBy(actor);
    const f = this.entry(actor);
    const age = this.now - f.infoAt;
    f.hitMeAt = f.hitUsAt = this.now;
    f.wary = false;
    if (f.visible || (known && age < 1 && !f.lost)) return;
    const { pos, raid } = this.owner;
    this.locate(f, raid.world.randomFloorNear(actor.pos, actor.pos.distanceTo(pos) * MEMORY.blindError) ?? actor.pos);
    f.blind = true;
    f.own = false;
  }

  /** 隊友親眼看見的消息 */
  told(from) {
    const f = this.entry(from.actor);
    f.hitUsAt = Math.max(f.hitUsAt, from.hitUsAt);
    if (!f.visible) { this.locate(f, from.pos); f.own = false; }
  }

  suspect(kind, pos) {
    const old = this.suspicion;
    if (old?.kind === 'shot' && kind !== 'shot' && this.now - old.at < 1) return;
    // 同一個地方又有動靜：接著查，不要每響一聲就重新轉頭
    if (old && old.pos.distanceTo(pos) < 3) { old.at = this.now; if (kind === 'shot') old.kind = kind; return; }
    this.suspicion = { kind, pos: pos.clone(), at: this.now, phase: 'turn', t: 0 };
  }

  /** 威脅等級：3 攻擊過我方、2 敵對 */
  tier(f) { return f.hitUsAt > NEVER && (f.visible || this.now - f.infoAt < MEMORY.grudgeTime) ? 3 : 2; }

  forget(actor) { this.foes.delete(actor); }

  update(busy) {
    const { owner, now } = this;
    const { world } = owner.raid;
    for (const [actor, f] of this.foes) {
      if (!actor.alive) {
        // 看得到屍體就知道死了；沒看到的人仍會去找
        const d = Math.hypot(actor.pos.x - owner.pos.x, actor.pos.z - owner.pos.z);
        if (f.visible || (d < owner.view && world.hasSightLOS(owner.pos.x, owner.pos.z, actor.pos.x, actor.pos.z, owner.pos.y, actor.pos.y))) {
          this.foes.delete(actor);
          continue;
        }
      }
      const age = now - f.infoAt;
      if (f.wary && (f.visible ? actor.pos.distanceTo(owner.pos) > MEMORY.waryRelease : age > MEMORY.waryForget)) {
        this.foes.delete(actor);
        owner.grudge.delete(actor);
        continue;
      }
      if (!f.visible && age >= MEMORY.lostTime) f.lost = true;
      if (!f.visible && age >= MEMORY.forgetTime) this.foes.delete(actor);
    }
    if (this.threat && (!this.threat.actor.alive || now - this.threat.at > MEMORY.threatTime)) this.threat = null;
    if (this.suspicion && busy && now - this.suspicion.at > MEMORY.suspicionTime) this.suspicion = null;
  }

  dropLeast(keep) {
    let least = null;
    for (const f of this.foes.values()) {
      if (f === keep || f === this.owner.foe) continue;
      if (!least || this.tier(f) < this.tier(least) || (this.tier(f) === this.tier(least) && f.infoAt < least.infoAt)) least = f;
    }
    if (least) this.foes.delete(least.actor);
  }
}
