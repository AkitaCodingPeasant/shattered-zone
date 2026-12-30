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

/** 玩家的扇射（runes.js 的 ENGRAVES.fan）：朝準星方向一次射出，穿甲看用的箭。箭由呼叫的人先扣掉 */
export function shootFan(player, def, weapon) {
  const { raid } = player, muzzle = muzzleOf(player.pos, player.yaw), yaw = player.aimYaw(muzzle);
  const arrows = fanOffsets(def.count, def.arc).map((offset, i) => {
    raid.fireProjectile(player, true, muzzle, yaw + offset, 0,
      { damage: def.damage, pen: weapon.shot.pen, speed: def.speed, range: def.range, type: 'arrow', power: i ? 0 : 1, noise: weapon.shot.noise }); // 只有第一支出聲
    return [yaw + offset, raid.projectiles.at(-1)];
  });
  limitFanHits(raid, player, arrows, def.maxHits);
}
