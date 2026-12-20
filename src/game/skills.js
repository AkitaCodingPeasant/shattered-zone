/**
 * 位移技能（體術），玩家與敵人共用。
 *  charges：可連續使用的次數，每次各自回充 cd 秒
 *  refillAll：冷卻 cd 秒結束後一次補滿所有次數（冷卻從第一次使用起算）
 *  hold：按住型（高速衝刺）：按住期間加速移動、消耗耐力，沒有冷卻。
 *        speed 移動速度、stamina 耐力上限、drain／regen 每秒消耗／回復、
 *        regenDelay 停止後多久開始回復、minStart 耐力低於這個比例時無法開始
 */
export const SKILLS = {
  dash: {
    name: '衝刺',
    desc: '0.15 秒內朝移動方向高速衝出 5 公尺。冷卻 1.5 秒，結束後可立即攻擊。',
    dist: 5, dur: 0.15, cd: 1.5, charges: 1, iframes: false, recover: 0,
  },
  step: {
    name: '墊步',
    desc: '短距離衝刺 2.2 公尺，可連續使用 2 次。冷卻 1.2 秒後一次恢復全部次數。',
    dist: 2.2, dur: 0.09, cd: 1.2, charges: 2, refillAll: true, iframes: false, recover: 0,
  },
  sprint: {
    name: '高速衝刺',
    desc: '按住空白鍵高速奔跑（每秒 10.5 公尺），消耗耐力。耐力用完後要回復到 30% 才能再跑；奔跑中無法攻擊或瞄準。',
    hold: true, speed: 10.5, stamina: 100, drain: 38, regen: 28, regenDelay: 0.6, minStart: 30,
    dist: 0, dur: 0, cd: 0, charges: 1, iframes: false, recover: 0,
  },
  roll: {
    name: '翻滾',
    desc: '翻滾 4 公尺，期間 0.35 秒無敵，可躲開子彈、箭矢與刀劍。冷卻 1 秒，結束後短暫無法攻擊。',
    dist: 4, dur: 0.35, cd: 1, charges: 1, iframes: true, recover: 0.12,
  },
};
export const SKILL_IDS = Object.keys(SKILLS);

export class Skill {
  /** cdMul：冷卻倍率（敵人用較長的冷卻，避免太難） */
  constructor(id, cdMul = 1, variant = null) {
    this.id = SKILLS[id] ? id : 'roll';
    this.def = variant ?? SKILLS[this.id];
    this.cdTime = this.def.cd * cdMul;
    this.maxCharges = this.def.charges || 1;
    this.charges = this.maxCharges;
    this.cd = 0;       // 下一格充能的剩餘時間
    this.act = null;   // { t, dx, dz }
    // 按住型
    this.stamina = this.def.stamina || 0;
    this.holding = false;
    this.regenT = 0;
    this.regenMul = 1; // 耐力回復倍率（賈許的披風）
  }

  get hold() { return !!this.def.hold; }
  get ready() {
    if (this.hold) return this.holding || this.stamina >= this.def.stamina * this.def.minStart / 100;
    return this.charges > 0 && !this.act;
  }
  /** 技能進行中（含收招硬直） */
  get active() { return !!this.act; }
  /** 正在位移 */
  get moving() { return !!this.act && this.act.t < this.def.dur; }
  get invuln() { return this.def.iframes && this.moving; }
  get progress() { return this.act ? Math.min(1, this.act.t / this.def.dur) : 0; }
  /** 下一格充能還差多少（0 = 已充滿） */
  get cdK() {
    if (this.hold) return 1 - this.stamina / this.def.stamina;
    return this.charges >= this.maxCharges ? 0 : this.cd / this.cdTime;
  }

  /** 按住型：want = 這一幀想不想跑（按著空白鍵且在移動）。回傳是否正在高速衝刺 */
  setHold(want) {
    this.holding = want && this.ready && this.stamina > 0;
    return this.holding;
  }

  start(dx, dz) {
    if (!this.ready) return false;
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) return false;
    this.act = { t: 0, dx: dx / l, dz: dz / l };
    if (this.charges === this.maxCharges) this.cd = this.cdTime; // 開始回充
    this.charges--;
    return true;
  }

  update(dt, pos, world, radius) {
    if (this.hold) {
      const d = this.def;
      if (this.holding) {
        this.stamina = Math.max(0, this.stamina - d.drain * dt);
        this.regenT = d.regenDelay;
        if (this.stamina <= 0) this.holding = false;
      } else if ((this.regenT -= dt) <= 0) {
        this.stamina = Math.min(d.stamina, this.stamina + d.regen * this.regenMul * dt);
      }
      return;
    }
    if (this.charges < this.maxCharges) {
      this.cd -= dt;
      if (this.cd <= 0) {
        // refillAll：冷卻結束一次補滿；否則逐格回充
        this.charges = this.def.refillAll ? this.maxCharges : this.charges + 1;
        this.cd = this.charges < this.maxCharges ? this.cd + this.cdTime : 0;
      }
    }
    const a = this.act;
    if (!a) return;
    const d = this.def;
    if (a.t < d.dur) {
      const step = (Math.min(dt, d.dur - a.t) * d.dist) / d.dur;
      world.move(pos, a.dx * step, a.dz * step, radius);
    }
    a.t += dt;
    if (a.t >= d.dur + d.recover) this.act = null;
  }
}
