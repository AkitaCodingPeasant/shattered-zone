import * as THREE from 'three';
import { SUNFIRE_STRIKE, PLAYER_MELEE_VOLUME } from '../data/meleeSounds.js';
import { playLayers } from '../core/audio.js';

const _at = new THREE.Vector3();

/**
 * 聖陽閃焰（聖劍．豔陽內建，見 runes.js 的 ENGRAVES.sunfire）：
 * 施放時記下玩家看得到的所有人，由近到遠一個一個降下火柱。火柱落地前會跟著目標走。
 */
export class Sunfire {
  constructor(raid) {
    this.raid = raid;
    this.strikes = []; // { target, def, t 負的是還要等幾秒, pillar }
  }

  /** 玩家現在看得到的人，近的在前。只看視野，不算探知等標記 */
  targets() {
    const { raid } = this, { player, world } = raid, sight = player.sight;
    return raid.targetsFor(player, null)
      .filter((t) => raid.partlySeen(t, this.footY(t, world), sight))
      .sort((a, b) => a.pos.distanceToSquared(player.pos) - b.pos.distanceToSquared(player.pos));
  }

  footY({ pos }, world = this.raid.world) { return world.deckAt(pos.x, pos.z, pos.y)?.height ?? pos.y; }

  /** 施放。視野內沒有人回傳 false */
  cast(def) {
    const targets = this.targets();
    targets.forEach((target, i) => this.strikes.push({ target, def, t: -i * def.gap, pillar: null }));
    return targets.length > 0;
  }

  update(dt) {
    for (const s of [...this.strikes]) {
      const { target, def } = s;
      s.t += dt;
      if (s.t < 0) continue;
      // 還沒落下就先死了或離場：跳過
      if (!target.alive) { this.remove(s); continue; }
      _at.set(target.pos.x, this.footY(target), target.pos.z);
      if (!s.pillar) {
        s.t = 0;
        s.pillar = this.raid.effects.firePillar(_at, def.fall);
        continue;
      }
      s.pillar.at.copy(_at);
      if (s.t < def.fall) continue;
      if (target.invuln) { s.pillar.life = s.pillar.max - def.fall; continue; } // 無敵閃避中：火柱燒著等他
      this.remove(s);
      this.strike(target, def, _at);
    }
  }

  remove(s) { this.strikes.splice(this.strikes.indexOf(s), 1); }

  strike(target, def, at) {
    const { raid } = this, { effects, player } = raid, pos = at.clone();
    raid.applyDamage(target, def.damage, player, { kind: 'magic', ignoreArmor: true });
    raid.makeNoise(pos, def.noise);
    effects.shockwave(pos, 2);
    pos.y += 0.3;
    effects.spray(pos, { count: 14, dir: new THREE.Vector3(0, 0.8, 0), speed: 7, color: 0xffa040, width: 0.07, life: 0.5 });
    pos.y += 1.2;
    effects.muzzle(pos, true); // 借用槍口的燈照亮四周
    raid.shake = Math.min(raid.shake + 0.35, 1);
    playLayers(SUNFIRE_STRIKE, PLAYER_MELEE_VOLUME);
  }
}
