import { ENEMY_FLOW, SQUAD_FLOW } from '../data/reinforcements.js';
import { rand, randInt, shuffle } from '../core/util.js';
import { createSquad, squadSpots, TEAM_LIMIT } from './mercenaries.js';

const CHECK = 1; // 隔多久檢查一次（秒）

/**
 * 戰局中持續補人（數值在 data/reinforcements.js）：傭兵小隊走了一隊，過一陣子來一隊；一般敵人整群倒下後，慢慢補回來。
 * 都從玩家看不到的遠處出現。角色一幀只建立一個，整隊建好才一起放進場，避免卡頓。
 */
export class Reinforcements {
  /** groups：開局的一般敵人 [{ plan, members, renew 會不會補 }]；squadCap 傭兵人數上限 */
  constructor(raid, { groups, squadCap }) {
    this.raid = raid;
    this.groups = groups;
    this.squadCap = squadCap;
    this.squadCount = raid.mercenarySquads.length;
    this.arrivals = []; // 還沒進場的傭兵小隊各在什麼時候到
    const people = groups.reduce((n, g) => n + g.members.length, 0);
    this.enemyGap = people >= ENEMY_FLOW.crowd ? ENEMY_FLOW.crowded : ENEMY_FLOW.every;
    this.nextEnemies = this.enemyGap;
    this.checkAt = 0;
    this.building = null; // 正在建立的一隊：{ left 還差幾人, add 建立一個, done 全部建好 }
  }

  update() {
    const { building, raid } = this;
    if (building) {
      if (building.left-- > 0) building.add();
      else { this.building = null; building.done(); }
      return;
    }
    if (raid.elapsed < this.checkAt) return;
    this.checkAt = raid.elapsed + CHECK;
    this.checkSquads();
    if (!this.building) this.checkEnemies();
  }

  hidden(pos, distance) { return hiddenFrom(this.raid, pos, distance); }

  checkSquads() {
    const { raid } = this, { elapsed } = raid;
    raid.mercenarySquads = raid.mercenarySquads.filter((squad) => {
      if (squad.members.some((m) => m.alive)) return true;
      this.arrivals.push(elapsed + rand(...SQUAD_FLOW.gap));
      return false;
    });
    const due = this.arrivals.findIndex((at) => at <= elapsed);
    if (due < 0) return;
    const room = this.squadCap - raid.mercenaries.filter((m) => m.alive && !m.squad.friendly).length;
    if (room <= 0) return;
    const spot = squadSpots(raid).find(({ pos }) => this.hidden(pos, SQUAD_FLOW.distance)
      && !raid.actors.some((a) => a.alive && a.pos.distanceTo(pos) < 15));
    if (!spot) return; // 下一次檢查再找
    this.arrivals.splice(due, 1);
    const squad = createSquad(raid, ++this.squadCount, spot, rand(...SQUAD_FLOW.stay));
    this.building = {
      left: randInt(1, Math.min(room, TEAM_LIMIT)),
      add: () => squad.recruit(),
      done: () => {
        squad.leader = squad.members[0];
        raid.mercenarySquads.push(squad);
        raid.mercenaries.push(...squad.members);
        raid.join(squad.members);
      },
    };
  }

  checkEnemies() {
    const { raid } = this, { elapsed } = raid;
    for (const g of this.groups) if (g.goneAt == null && !g.members.some((e) => e.alive)) g.goneAt = elapsed;
    if (elapsed < this.nextEnemies) return;
    const group = shuffle(this.groups).find((g) => g.renew && g.goneAt != null && elapsed - g.goneAt >= ENEMY_FLOW.rest
      && this.hidden(raid.world.cellCenter(g.plan.x, g.plan.y), ENEMY_FLOW.distance));
    if (!group) return;
    this.nextEnemies = elapsed + this.enemyGap;
    const members = [];
    this.building = {
      left: group.plan.size,
      add: () => members.push(raid.makeGrunt(group.plan, members.length)),
      done: () => {
        raid.groupUp(group.plan, members);
        raid.join(members);
        Object.assign(group, { members, goneAt: null });
      },
    };
  }
}

/** pos 離玩家 distance 公尺以上，而且玩家看不到 */
export function hiddenFrom(raid, pos, distance) {
  const p = raid.player, { sight } = p, d = Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z);
  return d >= distance && (d > Math.max(sight.base, sight.far) + 5 || !raid.world.hasSightLOS(p.pos.x, p.pos.z, pos.x, pos.z, p.pos.y));
}

/** 駐地裡是 Boss 的手下，倒下就不再補 */
export const inGarrison = ({ x, y }, garrisons) => garrisons.some(({ area: [ax, ay, w, h] }) => x >= ax && x < ax + w && y >= ay && y < ay + h);
