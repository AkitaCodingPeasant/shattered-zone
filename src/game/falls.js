import { isLightArmor } from '../data/armor.js';
import { dimChibi, tintChibi } from './chibi.js';
import { unmergeChibi } from './chibiMerge.js';
import { makeFall, pickFall, poseFall, refitWeapon } from './fallMotion.js';

/**
 * 戰局中倒下的角色（raid.falls）：選動作、避開牆與高低差、逐幀播放。動作本身在 fallMotion.js。
 * 只影響畫面：死亡當下就能搜刮，不用等動作播完。
 * 狀態存在 mesh.userData.fall：{ ...makeFall 的結果, t 秒數, dark 躺好後的亮度, active 還在播 }
 */
const DARK = 0.45;
const REACH = 0.8;      // 身體中心到頭頂，停下時頭不能穿牆
const SPACE = 0.25;     // 找空間用的半徑
const STEP = 0.1;
const FLAT_GAP = 0.3;   // 地面高度差超過這麼多就停，不飛出高台或階梯

export class Falls {
  constructor(world) {
    this.world = world;
    this.active = [];
  }

  /**
   * actor 倒下。cause 見 pickFall，from 是攻擊來處（沒有就當作正面）。
   * 回傳身體落地的位置，屍體的搜索點用它
   */
  start(actor, { cause = 'dot', from = null, dark = DARK } = {}) {
    const { mesh, pos, yaw } = actor, boss = !!actor.isBoss;
    const dx = from ? pos.x - from.x : 0, dz = from ? pos.z - from.z : 0;
    const push = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) - yaw : Math.PI;
    const choice = pickFall({ cause, push, light: isLightArmor(actor.armor?.[0] ?? null), boss });
    return this.begin(mesh, { ...choice, pos, yaw, boss, dark });
  }

  /** 一開場就躺著的屍體 */
  lay(mesh, { kind, pos, yaw, dark = DARK }) {
    this.begin(mesh, { kind, pos, yaw, dark });
    mesh.userData.fall.t = Infinity;
    this.update(0);
  }

  begin(mesh, { pos, yaw, dark, ...choice }) {
    unmergeChibi(mesh); // 眼睛要動，播完再由 raid.mergeVisible 合併
    tintChibi(mesh);
    const fall = makeFall(mesh, { ...choice, origin: pos, yaw, room: (heading, want) => this.room(pos, heading, want) });
    mesh.userData.fall = Object.assign(fall, { t: 0, dark, active: true });
    this.active.push(mesh);
    this.pose(mesh);
    return fall.landing;
  }

  /** 從 pos 往 heading 最多能移動多遠（身體不穿牆、不跨高低差）；空間不夠時是負的，身體往反方向讓 */
  room(pos, heading, want) {
    const probe = pos.clone(), dx = Math.sin(heading) * STEP, dz = Math.cos(heading) * STEP;
    const heights = [pos.y];
    for (let d = STEP; d < want + REACH; d += STEP) {
      if (this.world.move(probe, dx, dz, SPACE, true) || Math.abs(probe.y - pos.y) > FLAT_GAP) break;
      heights.push(probe.y);
    }
    const travel = Math.max(-0.3, Math.min(want, (heights.length - 1) * STEP - REACH));
    return { travel, y: heights[Math.max(0, Math.round(travel / STEP))] };
  }

  update(dt) {
    if (!this.active.length) return;
    this.active = this.active.filter((mesh) => {
      const { fall } = mesh.userData;
      fall.t += dt;
      fall.active = fall.t < fall.duration;
      this.pose(mesh);
      return fall.active;
    });
  }

  pose(mesh) {
    const { fall } = mesh.userData, k = Math.min(1, fall.t / fall.duration);
    poseFall(mesh, fall, Math.min(fall.t, fall.duration));
    if (fall.dark !== 1) dimChibi(mesh, 1 - (1 - fall.dark) * k * k * (3 - 2 * k));
  }

  /** 屍體換過武器、盔甲或背包之後呼叫：維持原本的姿勢與亮度 */
  refresh(mesh) {
    refitWeapon(mesh, mesh.userData.fall);
    this.pose(mesh);
  }
}
