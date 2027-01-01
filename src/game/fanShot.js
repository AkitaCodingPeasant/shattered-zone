import { angleDiff } from '../core/util.js';
import { muzzleOf } from './models.js';

/** 扇形散射：凱隆的散射與風行長弓的「扇射」共用。 */

/** count 支箭平均鋪滿 arc，每支和正面的夾角 */
export const fanOffsets = (count, arc) => Array.from({ length: count }, (_, i) => arc * (i / (count - 1) - 0.5));

/** 貼身時箭還沒散開：每個人只會中最接近的 maxHits 支，其餘穿過去。arrows 是 [[角度, 飛行物], …]，這次沒射的飛行物填 null，from 是射出的位置 */
export function limitFanHits(raid, shooter, arrows, maxHits, from = shooter.pos) {
  for (const t of raid.targetsFor(shooter, null)) {
    const dx = t.pos.x - from.x, dz = t.pos.z - from.z;
    if (Math.hypot(dx, dz) > 6) continue;
    const at = Math.atan2(dx, dz);
    const near = [...arrows].sort(([a], [b]) => Math.abs(angleDiff(at, a)) - Math.abs(angleDiff(at, b)));
    for (const [, p] of near.slice(maxHits)) if (p) p.evadedBy ??= t;
  }
}

/**
 * 玩家的扇射（runes.js 的 ENGRAVES.fan）：凱隆的幻影在身後浮現，windup 秒後從正上方看順時針在 sweep 秒內依序射完。
 * 站位與方向在施放時固定，穿甲看施放時用的箭。箭由呼叫的人先扣掉
 */
export function startFan(player, def, weapon) {
  const { raid } = player;
  const fan = { def, weapon, t: 0, fired: 0, pen: weapon.shot.pen, offsets: fanOffsets(def.count, -def.arc), spots: raid.phantomSpots(player, { shots: 1, gap: 0, back: def.back }) };
  raid.phantoms.call('archer', player, fan, () => player.fan === fan);
  return fan;
}

/** 推進扇射，射完回傳 false */
export function updateFan(player, fan, dt) {
  const { def, weapon, offsets, spots: [{ pos, yaw, aim }] } = fan, { raid } = player;
  fan.t += dt;
  while (fan.fired < offsets.length && fan.t >= def.windup + def.sweep * fan.fired / (offsets.length - 1)) {
    const n = fan.fired++;
    raid.fireProjectile(player, true, muzzleOf(pos, yaw), yaw + offsets[n], 0,
      { damage: def.damage, pen: fan.pen, speed: def.speed, range: def.range, type: 'arrow', power: 0.6, noise: weapon.shot.noise, aim, from: pos });
    const arrow = raid.projectiles.at(-1);
    if (weapon.def.trail) raid.effects.arrowTrail(arrow, weapon.def.trail);
    limitFanHits(raid, player, offsets.map((o, i) => [yaw + o, i === n ? arrow : null]), def.maxHits, pos);
  }
  return fan.fired < offsets.length;
}
