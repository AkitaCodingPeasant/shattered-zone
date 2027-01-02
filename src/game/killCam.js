import * as THREE from 'three';
import { BOSS_DROPS, ITEMS } from '../data/items.js';
import { STATUS } from '../data/status.js';

/** 陣亡鏡頭：先停在自己身上，再平移到擊殺者那裡跟著他一下。只影響畫面，不影響結算 */
const HOLD = 0.9;          // 停在自己身上幾秒，看倒下的動作
const PAN = [0.6, 1.4];    // 平移最短、最長幾秒
const PAN_SPEED = 32;      // 平移每秒幾公尺，超出上下限就用上下限
const FOLLOW = 2.8;        // 跟著擊殺者幾秒
const ZOOM = 0.82;         // 跟拍時的鏡頭距離倍率
const SKIP_KEYS = ['Space', 'KeyE', 'Mouse0'];

/** 不是物品的 Boss 武器 */
const BOSS_ARMS = { baron_halberd: '腥紅斧槍', ronin_katana: '武士刀', rune_gun: '符文銃', still_bow: '風行長弓' };
/** 武器直接做在模型裡、也沒有對應遺物的 Boss */
const BUILT_IN = { duelist: '決鬥劍', listener: '投矛', air: '大劍' };
const BARE = '徒手';

/** 角色手上拿的武器叫什麼。外觀代號優先，才會是 Boss 自己的武器而不是底下借用的那把 */
export function armsName(actor) {
  const look = actor.mesh?.userData.weaponId, held = actor.weapon?.id;
  const relic = actor.isBoss && BOSS_DROPS[actor.typeId]?.find((id) => ITEMS[id].weapon);
  return ITEMS[relic]?.name ?? BUILT_IN[actor.typeId] ?? ITEMS[look]?.name ?? BOSS_ARMS[look] ?? ITEMS[held]?.name ?? BARE;
}

/** 致命一擊的說明 { name 誰, weapon 用什麼 }；不知道是誰就是 null */
export function killedBy(attacker, { status, weapon } = {}) {
  if (!attacker?.name) return null;
  return { name: attacker.name, weapon: status ? STATUS[status].name : weapon ?? armsName(attacker) };
}

export class KillCam {
  constructor(raid, killer) {
    this.raid = raid;
    this.killer = killer;
    this.from = raid.camFocus.clone();
    this.focus = this.from.clone();
    this.pan = Math.max(PAN[0], Math.min(PAN[1], this.from.distanceTo(killer.pos) / PAN_SPEED));
    this.length = HOLD + this.pan + FOLLOW;
    this.zoom = raid.view.zoom;
    this.t = 0;
    this.arrived = false;
  }

  /** 開始離開自己的身體了，可以寫出是誰 */
  get revealed() { return this.t >= HOLD * 0.6; }

  update(dt) {
    const { raid, killer } = this;
    this.t += dt;
    if (this.t > HOLD && SKIP_KEYS.some((k) => raid.input.wasPressed(k))) raid.deathT = 0;
    const k = THREE.MathUtils.smootherstep(this.t, HOLD, HOLD + this.pan);
    // 視野、聲音與樓板遮擋都以 player.pos 為準。平移到一半換成擊殺者的位置；倒下的身體留在原處
    if (k >= 0.5) {
      if (!this.arrived) {
        this.arrived = true;
        raid.player.pos = killer.pos.clone();
      } else raid.player.pos.copy(killer.pos);
    }
    this.focus.lerpVectors(this.from, killer.pos, k);
    raid.view.zoom = this.zoom + (ZOOM - this.zoom) * k;
  }
}
