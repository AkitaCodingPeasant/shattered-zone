import { angleDiff } from '../core/util.js';
import { muzzleOf } from './models.js';

/** 扇形散射：凱隆的散射與風行長弓的「扇射」共用。 */

/** count 支箭平均鋪滿 arc，每支和正面的夾角 */
export const fanOffsets = (count, arc) => Array.from({ length: count }, (_, i) => arc * (i / (count - 1) - 0.5));

/** 貼身時箭還沒散開：每個人只會中最接近的 maxHits 支，其餘穿過去。arrows 是 [[角度, 飛行物], …]，這次沒射的飛行物填 null */
export function limitFanHits(raid, shooter, arrows, maxHits) {
  for (const t of raid.targetsFor(shooter, null)) {
    const dx = t.pos.x - shooter.pos.x, dz = t.pos.z - shooter.pos.z;
    if (Math.hypot(dx, dz) > 6) continue;
    const at = Math.atan2(dx, dz);
    const near = [...arrows].sort(([a], [b]) => Math.abs(angleDiff(at, a)) - Math.abs(angleDiff(at, b)));
    for (const [, p] of near.slice(maxHits)) if (p) p.evadedBy ??= t;
  }
}

/**
 * 玩家的扇射（runes.js 的 ENGRAVES.fan）：出手時鎖定準星方向，從正上方看順時針在 sweep 秒內依序射完。
 * 穿甲看出手時用的箭。箭由呼叫的人先扣掉
 */
export function startFan(player, def, weapon) {
  return { def, weapon, t: 0, shot: 0, yaw: player.aimYaw(muzzleOf(player.pos, player.yaw)), pen: weapon.shot.pen, offsets: fanOffsets(def.count, -def.arc) };
}

/** 推進扇射，射完或換了武器時回傳 false */
export function updateFan(player, fan, dt) {
  const { def, weapon, yaw, offsets } = fan, { raid } = player;
  if (player.weapon !== weapon) return false;
  fan.t += dt;
  while (fan.shot < offsets.length && fan.t >= def.sweep * fan.shot / (offsets.length - 1)) {
    const n = fan.shot++;
    raid.fireProjectile(player, true, muzzleOf(player.pos, yaw), yaw + offsets[n], 0,
      { damage: def.damage, pen: fan.pen, speed: def.speed, range: def.range, type: 'arrow', power: 0.6, noise: weapon.shot.noise });
    const arrow = raid.projectiles.at(-1);
    if (weapon.def.trail) raid.effects.arrowTrail(arrow, weapon.def.trail);
    limitFanHits(raid, player, offsets.map((o, i) => [yaw + o, i === n ? arrow : null]), def.maxHits);
    player.recoilAnim = 0.5;
  }
  return fan.shot < offsets.length;
}
