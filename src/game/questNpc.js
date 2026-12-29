import { makeItem } from '../data/items.js';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { makeChibi, poseChibi, setChibiArmor } from './chibi.js';
import { makeTraderModel, poseTrader } from './traderModels.js';
import { angleDiff } from '../core/util.js';
import { makeVisClip } from './vision.js';

const NOTICE = 6;   // 玩家走到多近會轉過來（公尺）
const TURN = 5;     // 轉身快慢

/**
 * 任務 NPC（外觀見 data/questNpcs.js）：只有玩家看得到，不放進 raid.enemies，
 * 所以敵人不理會、子彈打不到、也不擋路。由 QuestTracker 建立與更新。
 */
export class QuestNpc {
  constructor(raid, id, pos, face = 0) {
    const def = QUEST_NPCS[id];
    this.raid = raid;
    this.name = def.name;
    this.pos = pos.clone();
    this.face = face;
    this.time = 0;
    this.trader = !!def.trader;
    this.mesh = this.trader ? makeTraderModel(def.trader) : makeChibi(def.look);
    if (!this.trader) setChibiArmor(this.mesh, def.armor.map((armor) => armor && makeItem(armor)));
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = face;
    this.mesh.visible = false;
    this.clip = makeVisClip(this.mesh, raid.vision);
    raid.scene.add(this.mesh);
  }

  update(dt, target) {
    this.time += dt;
    const dx = target.x - this.pos.x, dz = target.z - this.pos.z;
    const want = Math.hypot(dx, dz) < NOTICE ? Math.atan2(dx, dz) : this.face;
    this.mesh.rotation.y += angleDiff(this.mesh.rotation.y, want) * (1 - Math.exp(-dt * TURN));
    poseChibi(this.mesh, { time: this.time });
    if (this.trader) poseTrader(this.mesh, { time: this.time });
  }

  updateVisibility(sight) {
    const { world: w, player: p } = this.raid;
    const deck = w.deckAt(this.pos.x, this.pos.z, this.pos.y), footY = deck?.height ?? this.pos.y;
    this.clip.setFootHeight(footY, !!deck);
    this.clip.set(p.alive);
    this.mesh.visible = p.alive ? this.raid.partlySeen(this, footY, sight) : !w.floorBlocks(p.pos, this.pos);
  }

  dispose() { this.clip.dispose(); }
}
