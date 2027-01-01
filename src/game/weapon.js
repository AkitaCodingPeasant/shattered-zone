import { effectiveDef, shotDef } from '../data/items.js';
import { BLOOM_MAX, CHAIN_AT, settleBloom } from '../data/combatRules.js';
import { JAM_CLEAR, JAM_SAFE } from '../data/durability.js';

const COMBO_WINDOW = 0.45; // 連段中斷後多久內再出手仍接續
const LUNGE_WIN = 0.06;    // 突進在出刀前後各 0.06 秒內完成

/**
 * 武器的執行狀態，玩家與敵人共用。
 * 彈匣數存在物品實例上（item.mag），跨戰局保留。
 * 數值 def 是套用配件後的結果（effectiveDef）；改裝後呼叫 refresh()。
 */
export class Weapon {
  constructor(item) {
    this.item = item;
    this.id = item.id;
    this.def = effectiveDef(item);
    this.kind = this.def.kind;
    if (this.def.mag && item.mag == null) item.mag = this.def.mag;
    this.cool = 0;
    this.reloadT = 0;
    this.reloadDur = 0;
    this.swapTo = null; // 換彈完成時要換成的彈藥 id；裝好之前彈匣裡還是原本的，中斷就不換
    this.resume = null; // 換彈被位移技能打斷：{ swapTo }，動作結束後由 Player.resumeReload() 從頭再裝；cancel() 會清掉
    this.fed = 0;       // 逐發裝填（def.reloadEach）：這一輪已經裝了幾發
    this.bloom = 0;     // 射擊擴散目前累積多少（弧度）
    this.idle = 0;      // 距離上一次開火幾秒
    this.draw = 0;      // 弓的拉弓秒數
    this.melee = null;  // { step, t, hit, queued, windupBonus, cast, alt, dash }，cast 是內建刻印的招式，alt 是副攻擊，dash 是其中的突進，額外前搖在起手時固定
    this.comboT = 0;    // 連段記憶剩餘秒數
    this.comboNext = 0;
    this.burstLeft = 0; // 點射剩餘發數
    this.cycleT = 0;    // 拉栓／上弦剩餘秒數（def.cycle：每發之間的動作）
    this.jammed = false; // 啞火、卡弦（只有玩家的武器會），排除完才能開火
    this.jamT = 0;      // 排除動作剩餘秒數；被打斷歸零，由 Player 從頭再排除
    this.jamSafe = 0;   // 還有幾發保證不會啞火
  }

  /** 配件改變後重新計算數值（中斷換彈、揮砍等動作） */
  refresh() {
    this.def = effectiveDef(this.item);
    this.cancel();
    this.comboT = 0;
  }

  /** 目前用的彈藥 id（存在 item.ammo，沒有就是這類的預設彈藥） */
  get ammoId() { return this.item.ammo || this.def.ammo || null; }
  set ammoId(id) { this.item.ammo = id; }
  /** 裝上目前彈藥後的射擊數值（傷害、彈丸、散佈、穿甲 pen） */
  get shot() { return this.def.ammo ? shotDef(this.def, this.ammoId) : this.def; }

  /** 能不能按住右鍵瞄準：遠程武器，以及有 aimShot 的近戰武器 */
  get canAim() { return this.kind !== 'melee' || !!this.def.aimShot; }

  get usesMag() { return !!this.def.mag; }
  get mag() { return this.item.mag ?? 0; }
  set mag(v) { this.item.mag = v; }
  get reloading() { return this.reloadT > 0; }
  /** 正在換成另一種彈藥，而且還沒換成 */
  get swapping() { return this.reloading && !!this.swapTo; }
  get reloadProgress() { return this.reloadDur ? 1 - this.reloadT / this.reloadDur : 0; }
  /** 這次換彈已經過了幾秒；逐發裝填裝好第一發後一律算很久 */
  get reloadElapsed() { return this.fed > 0 ? Infinity : this.reloadDur - this.reloadT; }
  get drawK() { return this.def.draw ? Math.min(1, this.draw / this.def.draw) : 0; }
  get cycling() { return this.cycleT > 0; }
  get cycleProgress() { return this.def.cycle ? 1 - this.cycleT / this.def.cycle : 0; }
  /** 正在排除啞火 */
  get clearing() { return this.jamT > 0; }
  get clearProgress() { return 1 - this.jamT / JAM_CLEAR; }
  get busy() { return this.reloadT > 0 || this.melee != null; }

  /** 武器本身的散佈，不含射擊擴散 bloom（兩者的腰射倍率不同，由開火的人相加） */
  get spread() {
    if (this.kind === 'melee') return 0;
    const d = this.shot;
    if (this.kind === 'bow') return d.spreadMax + (d.spreadMin - d.spreadMax) * this.drawK;
    return d.spread;
  }

  /** 射擊擴散慢慢收回；收起來的武器也要呼叫 */
  settle(dt) {
    this.bloom = settleBloom(this.bloom, this.idle, dt);
    this.idle += dt;
  }

  /** 回傳 'reloaded' 表示換彈完成 */
  update(dt) {
    this.cool = Math.max(0, this.cool - dt);
    this.settle(dt);
    if (this.cycleT > 0) this.cycleT = Math.max(0, this.cycleT - dt);
    if (this.jamT > 0 && (this.jamT -= dt) <= 0) { this.jamT = 0; this.jammed = false; }
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { this.reloadT = 0; this.cycleT = 0; return 'reloaded'; }
    }
    return null;
  }

  ready() { return !this.jammed && this.cool <= 0 && this.cycleT <= 0 && this.reloadT <= 0 && (!this.usesMag || this.mag > 0); }

  /** 啞火：子彈還在槍裡，中斷點射，開始排除 */
  jam() {
    this.burstLeft = 0;
    this.jammed = true;
    this.jamSafe = JAM_SAFE;
    this.clearJam();
  }
  clearJam() { this.jamT = JAM_CLEAR; }

  /** 遠程開火：扣彈匣、進入冷卻、累積射擊擴散（這一發的散佈要在呼叫前先算好）。bloomMul：盔甲的擴散倍率 */
  fire(bloomMul = 1) {
    if (this.usesMag) this.mag--;
    if (this.jamSafe > 0) this.jamSafe--;
    this.cool = 60 / (this.def.rpm || 60);
    if (this.burstLeft > 0) {
      // 點射中：下一發用短間隔，打完（或沒子彈）才進入完整冷卻
      this.burstLeft--;
      if (this.mag <= 0) this.burstLeft = 0;
      if (this.burstLeft > 0) this.cool = this.def.burstGap;
    }
    // 拉栓／上弦：還有子彈才需要（打空直接換彈）；點射要整串打完才做
    if (this.def.cycle && this.usesMag && this.mag > 0 && this.burstLeft <= 0) this.cycleT = this.def.cycle;
    this.bloom = Math.min(this.bloom + (this.def.bloom || 0) * bloomMul, BLOOM_MAX);
    this.idle = 0;
  }

  /** swapTo：換成另一種彈藥（彈匣還是滿的也能換） */
  startReload(timeMul = 1, swapTo = null) {
    if (!this.usesMag || this.jammed || this.melee || this.reloadT > 0 || (!swapTo && this.mag >= this.def.mag)) return false;
    this.swapTo = swapTo;
    this.reloadDur = this.reloadT = this.def.reload * timeMul;
    this.fed = 0;
    return true;
  }

  /**
   * update() 回傳 'reloaded' 後呼叫：take(n) 取出 n 發並回傳實際拿到的數量，stock() 是還剩幾發。
   * 逐發裝填的槍一次裝一發，還沒滿就接著裝下一發（回傳 true）。
   * 換彈藥種類（swapTo）在這一刻才生效：裝進新的，原本的交給 give(id, n)。逐發裝填在第一發裝好時就算換成。
   */
  finishReload(take = (n) => n, stock = () => Infinity, give = () => {}) {
    const each = this.def.reloadEach;
    const old = { id: this.ammoId, n: this.mag }, swap = this.swapTo;
    if (swap) {
      this.swapTo = null;
      this.ammoId = swap;
      if (stock() <= 0) { this.ammoId = old.id; return false; } // 新彈藥在途中被拿走了
      this.mag = 0;
    }
    this.mag += take(each ? 1 : this.def.mag - this.mag);
    if (swap && old.n) give(old.id, old.n);
    this.fed++;
    if (!each || this.mag >= this.def.mag || stock() <= 0) return false;
    this.reloadT = this.reloadDur;
    return true;
  }

  /** 逐發裝填的動作銜接：是不是第一發、最後一發（其他武器是 null） */
  get feed() { return this.def.reloadEach ? { first: this.fed === 0, last: (this.swapTo ? 0 : this.mag) + 1 >= this.def.mag } : null; }

  /** 中斷換彈、拉弓、揮砍（翻滾、切換武器時） */
  cancel() {
    this.burstLeft = 0;
    this.reloadT = 0;
    this.jamT = 0; // 還是卡著，之後從頭排除
    this.swapTo = null;
    this.resume = null;
    this.draw = 0;
    this.melee = null;
  }

  // ---------- 近戰 ----------
  /**
   * 近戰流程（每一段）：前搖 windup → 出刀（判定）→ 收刀 recover
   *  - 揮砍中任何時候點擊都會被記住（queued），收刀到招式的接招點就接下一段
   *  - 收刀過了 CHAIN_AT 可被移動取消；結束後 COMBO_WINDOW 秒內再出手會接續連段
   *  - 突進（lunge）在出刀前後 LUNGE_WIN 秒內平滑推進
   */
  startMelee(chain = true) {
    const m = this.melee;
    if (m) { m.queued = true; return; }
    if (this.cool > 0) return;
    const step = chain && this.comboT > 0 ? this.comboNext : 0;
    this.melee = { step, t: 0, hit: false, queued: false, windupBonus: this.windupBonus ?? 0 };
  }

  /** 內建刻印的招式（def.cast），打完連段從頭開始。突進招式鎖定方向 dir；struck 記錄這一趟已經打過誰，landed 有沒有打中 */
  startCast(dir) {
    this.melee = {
      step: this.def.combo.length - 1, t: 0, hit: false, queued: false, windupBonus: this.windupBonus ?? 0, cast: true,
      dash: this.def.cast.dash ? { dir, struck: new Set(), landed: false } : null,
    };
  }

  /** 副攻擊（def.alt）：只有一段。冷卻由 Player 計時 */
  startAlt() {
    this.melee = { step: 0, t: 0, hit: false, queued: false, windupBonus: 0, alt: true };
  }

  /** 目前這一段的招式 */
  get meleeStep() { return this.melee.alt ? this.def.alt : this.melee.cast ? this.def.cast : this.def.combo[this.melee.step]; }
  /** 這一段從起手到開始收招的秒數（突進要等衝完） */
  _strikeEnd(s) { return this._windup(s) + (s.dash ?? 0); }
  _recover(s) { return this.melee.dash && !this.melee.dash.landed ? s.missRecover : s.recover; }
  /** 突進起手或衝刺中：方向鎖定 */
  get dashing() { return !!this.melee?.dash && this.melee.t < this._strikeEnd(this.def.cast); }

  /** 結束目前揮砍，保留連段記憶 */
  endMelee() {
    const m = this.melee;
    if (!m) return;
    if (m.alt) { this.melee = null; return; } // 不動開火的冷卻
    this.comboNext = (m.step + 1) % this.def.combo.length;
    this.comboT = COMBO_WINDOW;
    this.melee = null;
    this.cool = 0.04;
  }

  /** 收刀進入可取消段（可以移動取消、接下一段） */
  get meleeCancelable() {
    const m = this.melee;
    if (!m || !m.hit) return false;
    const s = this.meleeStep;
    return m.t >= this._strikeEnd(s) + this._recover(s) * (s.chainAt ?? CHAIN_AT);
  }

  _windup(s, mul = this._wm || 1) { return s.windup * mul + (this.melee?.windupBonus ?? 0); }

  /**
   * 推進揮砍。windupMul 放大前搖（敵人用）；earlyChain=false 時要收刀完才接下一段（敵人用，留反擊空檔）。
   * 回傳 { strike, step }（這一幀出刀）與 lunge（這一幀的突進距離）。
   */
  updateMelee(dt, windupMul = 1, earlyChain = true) {
    if (this.comboT > 0) this.comboT -= dt;
    const m = this.melee;
    if (!m) return null;
    this._wm = windupMul;
    const s = this.meleeStep;
    const windup = this._windup(s), end = this._strikeEnd(s), recover = this._recover(s);
    const t0 = m.t;
    m.t += dt;
    const out = { strike: null, step: m.step, lunge: 0 };
    // 突進：[windup - LUNGE_WIN, windup + LUNGE_WIN] 之間平均推進
    if (s.lunge) {
      const a = m.dash ? windup : Math.max(0, windup - LUNGE_WIN), b = m.dash ? end : windup + LUNGE_WIN;
      const ov = Math.min(m.t, b) - Math.max(t0, a);
      if (ov > 0) out.lunge = s.lunge * ov / (b - a);
    }
    // 突進整段都在判定，其他招式只判定一次
    if (m.t >= windup && (!m.hit || (m.dash && t0 < end))) { m.hit = true; out.strike = s; }
    const chainAt = end + recover * (earlyChain ? (s.chainAt ?? CHAIN_AT) : 1);
    if (m.queued && m.hit && m.t >= chainAt) {
      const next = m.step + 1;
      if (next >= this.def.combo.length) this.comboT = 0;
      this.melee = { step: next % this.def.combo.length, t: 0, hit: false, queued: false, windupBonus: this.windupBonus ?? 0 };
    } else if (m.t >= end + recover) {
      this.endMelee();
    }
    return out;
  }

  /** 揮砍時的移動速度倍率：前搖可走、出刀瞬間最慢、收刀逐漸恢復 */
  get meleeMoveMul() {
    const m = this.melee;
    if (!m) return 1;
    const s = this.meleeStep;
    const windup = this._windup(s);
    if (m.dash) return m.t < windup ? 1 : m.t < this._strikeEnd(s) ? 0 : 0.35; // 助跑、衝刺中不能轉彎、收招走不快
    if (m.t < windup) return 0.75;
    if (m.t < windup + 0.14) return 0.35;
    return 0.9;
  }

  /** 動畫用：目前揮砍階段與進度 */
  meleePose(windupMul = 1) {
    const m = this.melee;
    if (!m) return null;
    const s = this.meleeStep;
    const windup = this._windup(s, windupMul);
    if (m.t < windup) return { phase: 'windup', k: m.t / windup, step: m.step, s, windup };
    // 突進中停在刺出的姿勢，衝完才收招
    return { phase: 'recover', k: Math.max(0, Math.min(1, (m.t - windup - (s.dash ?? 0)) / this._recover(s))), step: m.step, s };
  }
}
