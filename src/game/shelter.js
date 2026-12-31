import * as THREE from 'three';
import { SHELTER } from '../data/raidEvents.js';
import { FERRY_SHIELD } from '../data/ferryKnight.js';
import { angleDiff, clamp } from '../core/util.js';

const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const _spot = new THREE.Vector3();

/**
 * 隊伍裡有盾兵（MarchGroup 的 vanguard）時，近戰兵躲在他背後慢慢推進，盾兵夠近了才衝出去。
 * foe 是對手的位置。回傳 false＝不用躲，照一般打法。follow：自己還沒看到人，只管跟著盾兵走，不衝出去。
 */
export function advanceBehindShield(e, dt, foe, follow = false) {
  const shield = e.group.vanguard, S = SHELTER;
  if (!shield?.alive) return false;
  const gap = flat(shield.pos, foe), off = flat(shield.pos, e.pos);
  if (gap > S.near || follow) e.hideT = 0;
  else e.hideT += dt;
  if (follow || gap > S.back) e.brokeOut = false;
  else if (gap <= S.out || e.hideT > S.wait || flat(e.pos, foe) <= S.self) e.brokeOut = true;
  if (e.brokeOut || (off > S.far && !follow)) return false;

  // 對手看不到的那一側；對手繞出盾牌擋得住的角度，就只能躲到邊緣為止。兩人以上左右錯開
  const half = FERRY_SHIELD.arc / 2, yaw = shield.yaw + clamp(angleDiff(shield.yaw, shield.yawTo(foe)), -half, half);
  const mates = e.group.alive.filter((o) => o.isMelee), n = mates.indexOf(e), side = (n - (mates.length - 1) / 2) * S.side;
  const sin = Math.sin(yaw), cos = Math.cos(yaw), { world } = e.raid;
  _spot.set(shield.pos.x - sin * S.behind + cos * side, shield.pos.y, shield.pos.z - cos * S.behind - sin * side);
  if (!world.standable(_spot, e.radius)) _spot.copy(shield.pos);
  const d = flat(e.pos, _spot);
  e.face(e.yawTo(foe), dt, 7);
  e.attackGap -= dt;
  if (d < 0.15) { e.path = []; return true; }
  const speed = d > 2.5 ? e.t.run : shield.t.speed * 1.2 / e.moveMul;
  if (world.clearPath(e.pos, _spot, e.radius)) {
    e.path = [];
    e.running = d > 2.5;
    e.stepAlong((_spot.x - e.pos.x) / d, (_spot.z - e.pos.z) / d, Math.min(d, speed * e.moveMul * dt));
  } else e.chase(dt, _spot, speed);
  return true;
}

/**
 * 盾兵在交戰、追人或查看聲音，自己卻沒有對手可打：跟在他後面走，不留在原地。
 * 自己正在搜索的人，只有盾兵交戰時才放下搜索跟過去。回傳 true＝正在跟
 */
export function followShield(e, dt) {
  const shield = e.group.vanguard;
  if (!e.isMelee || !shield?.alive || shield.resting || e.state === 'combat' || e.state === 'track' || e.state === 'flee') return false;
  if ((e.state === 'search' || e.station) && shield.state !== 'combat') return false; // 守點的隊伍不去查看聲音
  return advanceBehindShield(e, dt, shield.lastKnown, true);
}
