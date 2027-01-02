import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { ECHO_BLADE } from './meleeTrails.js';
import { breachLocked, breachPose, breachRushing, breachTurn, startBreach, updateBreach } from './breach.js';
import { ITEMS, itemValue, fitsSlot, slotsFor, engraveOf, fixedEngraveOf, modFits, modSlotOf, BASE_VIEW, AMMO_GROUPS, makeItem, hasDur } from '../data/items.js';
import { armorMove, armorView, armorSkillCd, armorPoise, armorReload, armorReloadGuard, armorStamina, armorSteady, armorBloom, durOf } from '../data/armor.js';
import { durK, hitWear, jamChance, shotWear, wornMelee, wornSpread } from '../data/durability.js';
import { SIM_TRAVEL } from '../data/eventSim.js';
import { Carry } from '../core/grid.js';
import { pocketGrid } from '../core/save.js';
import { playLayers, playTone, playWhoosh } from '../core/audio.js';
import { PLAYER_HEAL_VOLUME, PLAYER_STEP_VOLUME, stepSound } from '../data/bodySounds.js';
import { PLAYER_HANDLING_VOLUME, SOUNDS } from '../data/weaponSounds.js';
import { HandlingSounds } from './weaponSounds.js';
import { muzzleOf } from './models.js';
import { makeChibi, setChibiLook, setChibiArmor, setChibiPack, setChibiWeapon, poseChibi, poseChibiFeet, footfall, bladeParryPose, updateChibiProps, tintChibi, tintChibiHex } from './chibi.js';
import { meleeMotion } from './meleeMotion.js';
import { Weapon } from './weapon.js';
import { startFan, updateFan } from './fanShot.js';
import { turnFlat } from './cameraRig.js';
import { Skill } from './skills.js';
import { RuneBracelet } from './runes.js';
import { StatusEffects } from './status.js';
import { STATUS } from '../data/status.js';
import { SunSword } from './sunSword.js';
import { ammoFits } from '../core/loadedAmmo.js';
import { hotKey } from '../core/hotbar.js';
import { pickKit } from '../data/medkits.js';
import { KitUse, missingHp } from './kitUse.js';
import { PotionUse } from './potionUse.js';
import { RUNE_KEYS, ENGRAVE_KEY, ENGRAVES } from '../data/runes.js';
import { BLADE_PARRY } from '../data/bladeParry.js';
import { AIM_MUL, BOW_COOL, HIP_MUL, MOVE_SPREAD, MOVE_SPREAD_BOW, PELLET_AIM_MUL, PELLET_HIP_MUL, hipAdd } from '../data/combatRules.js';
import { stepKnock, drawHeight } from '../core/util.js';

const CAST_ANIM = 0.45; // 施放符文後左手前伸的動畫秒數
const ROLL_AXIS = new THREE.Vector3();

export const SLOT_COUNT = 3; // 0、1 主武器，2 短武器

// 散佈倍率（腰射較散、瞄準較準）在 data/combatRules.js。散彈武器的彈丸散佈是設計的一部分，倍率差距較小
// 進入瞄準所需秒數、瞄準時移速倍率：武器的 aimTime、aimMove（瞄具會修正）
const AIM_TIME = 0.18;      // 沒拿武器、近戰時收回瞄準的速度
const AMMO_PICK_TIME = 5; // 彈藥清單沒有動作幾秒後收起
const ALT_BUFFER = 0.35; // 翻滾、冷卻快好時按下副攻擊，幾秒內都算數
const CANCEL_GUARD = 0.3; // 換彈、治療開始後幾秒內再按同一個鍵不算取消，免得連按時誤觸

export class Player {
  constructor(raid, loadout, skillId, look) {
    this.raid = raid;
    this.handling = new HandlingSounds({ fullDraw: true });
    this.faction = 'mercenary';
    this.squadId = 'player';
    this.pos = new THREE.Vector3();
    this.yaw = 0;
    this.hp = PLAYER.hp;
    this.maxHp = PLAYER.hp;
    this.radius = PLAYER.radius;
    this.alive = true;
    this.moving = false;
    this.sprinting = false;
    this.altReadyAt = 0;     // 副攻擊冷卻到什麼時候（raid.elapsed），換武器也沿用
    this.stamina = 1;        // 奔跑的體力 0～1
    this.winded = false;     // 跑到力竭：放開 Shift 並回復一些才能再跑
    this.moveX = 0;
    this.moveZ = 0;
    this.heal = null;        // 正在用的醫療包（KitUse）或藥水（PotionUse）
    this.triggerReady = true;
    this.hurtT = 0;
    this.stunT = 0;          // 蠻牛衝撞撞牆的暈眩秒數
    this.noAmmoWarned = false;
    this.skillBuffer = 0;    // 技能進行中按下的空白鍵，結束後補發
    this.aiming = false;     // 右鍵瞄準中
    this.aimK = 0;           // 瞄準程度 0～1（平滑過渡，影響散佈與準星）
    this.parry = null;       // 起手與首次彈開飛行物的時間（戰局秒數）
    this.parryReadyAt = 0;

    this.weapons = new Array(SLOT_COUNT).fill(null);
    this.states = new Array(SLOT_COUNT).fill(null);
    (loadout.weapons || []).forEach((w, i) => { if (i < SLOT_COUNT && w) this.setWeapon(i, w); });
    this.cur = Math.max(0, this.states.findIndex(Boolean));
    this.prev = this.cur;
    // 口袋＋背包。bag 對外像一個物品欄（彈藥、醫療用品的數量與消耗都從這裡算）
    this.pockets = pocketGrid(loadout.pockets || []);
    this.backpack = loadout.backpack || null;
    this.bag = new Carry(this.pockets, () => this.backpack);
    this.vault = loadout.vault || null; // 貼身鐵匣：裡面的彈藥、醫療用品要拿出來才能用，所以不算在 bag 裡
    this.armor = [0, 1].map((i) => (loadout.armor && loadout.armor[i]) || null); // [胸甲, 頭盔]
    this.skill = new Skill(skillId);
    this.runes = new RuneBracelet(this, raid, loadout.runes || []);
    this.holdFire = false;   // 符文施放用掉的左鍵：放開前不開火
    this.spell = null;       // 施放中的刻印動作：劍氣 { def, t, fired, s }，破陣見 breach.js
    this.fan = null;         // 進行中的扇射（fanShot.js）
    this.flow = null;        // 連舞 { def, t 剩餘秒數 }
    this.echo = null;        // 連舞等著補上的斬擊 { t 剩餘秒數, w 武器, args }
    this.mend = null;        // 癒合 { left 剩餘回復量, rate 每秒回復 }
    this.engravePending = 0; // 按下 Q 後等動作結束的緩衝秒數
    this.status = new StatusEffects(this); // BUFF／DEBUFF（流血等）

    this.sun = new SunSword(this); // 聖劍．豔陽帶在身上的效果與火光
    this.recoilAnim = 0;     // 開火後座動畫 0～1
    this.ammoPick = null;    // 按 B 打開的彈藥清單 { w, id 選中的, t 剩餘秒數, held B 還按著, scrolled 滾過 }
    this.castT = null;       // 施放符文的動畫進度 0～1
    this.mesh = makeChibi({ faction: 'player' });
    setChibiLook(this.mesh, look);
    this.refreshModel();
    setChibiArmor(this.mesh, this.armor);
    setChibiPack(this.mesh, this.backpack?.id);
  }

  /** 換外觀（藏身處的鏡子） */
  setLook(look) {
    setChibiLook(this.mesh, look);
    setChibiArmor(this.mesh, this.armor);
  }

  /** 背上／卸下背包（外觀跟著換） */
  setBackpack(item) {
    this.backpack = item;
    setChibiPack(this.mesh, item?.id);
  }

  get weapon() { return this.states[this.cur]; }
  get parryCooldown() { return Math.max(0, this.parryReadyAt - this.raid.elapsed); }
  get invuln() { return this.skill.invuln; }
  get airborne() { return this.runes.airborne; }
  /** 體力全滿能跑幾秒、從零回滿要幾秒；之後的升級從這裡加 */
  get runTime() { return PLAYER.stamina.run * armorStamina(this.armor) / this.status.mul('stamina'); }
  get restTime() { return PLAYER.stamina.rest; }
  ammoFor(w) { return w && w.def.ammo ? this.bag.count(w.ammoId) : 0; }
  /** 盔甲的移速倍率（只影響走路、奔跑） */
  get armorMove() { return armorMove(this.armor); }
  /** 被擊退、踉蹌的倍率（克西桑特的板甲） */
  get poise() { return armorPoise(this.armor); }
  /** 受到攻擊時的傷害倍率：裝填中有減傷（巴爾薩的圍裙） */
  get damageTaken() { return this.weapon?.reloading ? armorReloadGuard(this.armor) : 1; }

  /** 穿上／脫下盔甲（slot 0 胸甲、1 頭盔） */
  setArmor(slot, item) {
    this.armor[slot] = item;
    setChibiArmor(this.mesh, this.armor);
  }

  /** 奔跑與體力。can：這一幀的狀態允許奔跑 */
  updateSprint(dt, can) {
    const { raid } = this;
    // 開著背包、指著物品按下的 Shift 是要搬東西，不觸發奔跑；原本就在跑的不中斷
    const held = raid.input.isDown('ShiftLeft') && !(raid.invOpen && raid.ui.dd.shiftOnItem);
    if (this.winded && !held && this.stamina >= PLAYER.stamina.restart) this.winded = false;
    const endless = this.sun.endless || raid.event?.fastRun;
    if (endless) { this.stamina = 1; this.winded = false; }
    this.sprinting = can && held && !this.winded;
    if (this.sprinting && !endless) {
      this.stamina = Math.max(0, this.stamina - dt / this.runTime);
      if (!this.stamina) this.winded = true;
    } else if (!this.weapon?.dashing) this.stamina = Math.min(1, this.stamina + dt / this.restTime);
  }

  /**
   * 把第 slot 欄的武器拿到手上，裝填彈藥 id。
   * 換成另一種時，播完換彈動作才生效，途中被打斷就還是原本的彈藥（見 Weapon.finishReload）；弓的下一支箭直接換種類。
   */
  loadAmmo(slot, id) {
    const w = this.states[slot], raid = this.raid;
    if (!w || !ammoFits(w.item, id)) return false;
    if (this.bag.count(id) <= 0) { raid.ui.message(`沒有${ITEMS[id].name}！`, '#ff8a6a'); return false; }
    if (this.heal || w.jammed || (this.skill.active && w.usesMag && !w.def.flags?.reloadMobile)) return false;
    if (slot !== this.cur) this.switchTo(slot);
    raid.ui.invDirty = true;
    if (!w.usesMag) {
      if (id !== w.ammoId) this.ammoSwapped(w, id);
    } else if (id === w.ammoId) {
      if (w.swapping) w.cancel(); // 反悔：留著原本的
      this.reload();
    } else if (!w.swapping || w.swapTo !== id) {
      w.cancel();
      if (w.startReload(armorReload(this.armor), id)) raid.onPlayerReload();
    }
    return true;
  }

  ammoSwapped(w, id) {
    w.ammoId = id;
    playTone(380, 0.05, 0.06);
  }

  /** 彈藥清單要列的種類：身上有的，加上武器裡正在用的 */
  ammoKinds(w) { return AMMO_GROUPS[w.def.ammo].filter((id) => id === w.ammoId || this.bag.count(id) > 0); }

  /** 目前的彈藥用完了：自動換成身上的其他種類 */
  useOtherAmmo(w) {
    const kinds = AMMO_GROUPS[w.def.ammo], cur = kinds.indexOf(w.ammoId);
    const next = kinds.map((_, k) => kinds[(cur + k) % kinds.length]).find((id) => id !== w.ammoId && this.bag.count(id) > 0);
    return !!next && this.loadAmmo(this.cur, next);
  }

  /**
   * B：打開彈藥清單，滾輪選擇。再按一次 B、左鍵，或按住 B 滾動後放開都是確認；右鍵取消。
   * 開著時滾輪只給它用（互動清單在玩家之後更新）。
   */
  updateAmmoPick(dt, input, w) {
    if (this.raid.invOpen || this.ammoPick?.w !== w) this.ammoPick = null;
    const pick = this.ammoPick;
    if (!pick) {
      if (this.raid.invOpen || !input.wasPressed('KeyB')) return;
      if (!w.def.ammo) return;
      this.ammoPick = { w, id: w.swapping ? w.swapTo : w.ammoId, t: AMMO_PICK_TIME, held: true, scrolled: false };
      playTone(900, 0.04, 0.04, 'sine');
      return;
    }
    const kinds = this.ammoKinds(w);
    if (!kinds.includes(pick.id)) pick.id = w.ammoId;
    if (input.wheel) {
      const n = kinds.length;
      pick.id = kinds[(((kinds.indexOf(pick.id) + input.wheel) % n) + n) % n];
      pick.t = AMMO_PICK_TIME;
      pick.scrolled = true;
      input.wheel = 0;
    }
    const released = pick.held && !input.isDown('KeyB');
    if (released) pick.held = false;
    const click = input.wasPressed('Mouse0');
    if (click) this.holdFire = true; // 確認的這一下不開火
    if (input.wasPressed('Mouse2') || (!pick.held && (pick.t -= dt) <= 0)) this.ammoPick = null;
    else if (click || input.wasPressed('KeyB') || (released && pick.scrolled)) {
      this.ammoPick = null;
      if (pick.id !== (w.swapping ? w.swapTo : w.ammoId)) this.loadAmmo(this.cur, pick.id);
    }
  }

  setWeapon(slot, item) {
    this.weapons[slot] = item;
    this.states[slot] = item ? new Weapon(item) : null;
    if (slot === this.cur) this.refreshModel();
  }

  refreshModel() {
    if (this.mesh) setChibiWeapon(this.mesh, this.weapon?.item ?? null);
  }

  carriedValue() {
    return this.pockets.totalValue() + [this.backpack, this.vault, ...this.weapons, ...this.armor].reduce((s, w) => s + itemValue(w), 0)
      + this.runes.slots.reduce((s, r) => s + itemValue(r), 0);
  }

  update(dt, input) {
    if (!this.alive) return;
    const raid = this.raid;
    const w = this.weapon;
    this.hurtT = Math.max(0, this.hurtT - dt);
    this.status.update(dt);
    if (!this.alive) return;
    this.sun.update(dt);
    if (this.fan && !updateFan(this, this.fan, dt)) this.fan = null;
    if (this.parry && (raid.elapsed - this.parry.start >= BLADE_PARRY.duration || !w?.def.bladeParry)) {
      this.parry = null;
    }
    this.slowT = Math.max(0, (this.slowT || 0) - dt);
    // ---- 符文：震地擊跳躍中不能做別的事 ----
    const preX = this.pos.x, preZ = this.pos.z;
    const leapY = this.runes.update(dt);
    if (this.runes.airborne || leapY != null) {
      this.yaw = Math.atan2(raid.aimPoint.x - this.pos.x, raid.aimPoint.z - this.pos.z);
      this.moving = this.sprinting = this.aiming = false;
      this.aimK = Math.max(0, this.aimK - dt / AIM_TIME);
      this.syncMesh(dt, 0, 0, leapY);
      return;
    }
    // ---- 蠻牛衝撞中、撞牆暈眩：不能做別的事 ----
    const charge = this.runes.charge;
    if (this.stunT > 0) this.stunT = Math.max(0, this.stunT - dt);
    if (charge || this.stunT > 0) {
      if (charge) this.yaw = charge.heading;
      this.moving = this.sprinting = !!charge && charge.t >= charge.def.windup;
      this.aiming = false;
      this.aimK = Math.max(0, this.aimK - dt / AIM_TIME);
      stepKnock(this, raid.world, dt);
      this.syncMesh(dt, this.pos.x - preX, this.pos.z - preZ);
      return;
    }
    stepKnock(this, raid.world, dt);

    // ---- 移動輸入 ----
    let mx = 0, mz = 0;
    if (input.isDown('KeyW')) mz -= 1;
    if (input.isDown('KeyS')) mz += 1;
    if (input.isDown('KeyA')) mx -= 1;
    if (input.isDown('KeyD')) mx += 1;
    const len = Math.hypot(mx, mz);
    if (len) { mx /= len; mz /= len; }
    // 按鍵是畫面上的方向，轉成世界方向
    ({ x: mx, z: mz } = turnFlat({ x: mx, z: mz }, raid.view.yaw));
    this.moveX = mx; this.moveZ = mz;

    if (input.wasPressed('Mouse2') && w?.def.bladeParry && this.parryCooldown === 0 &&
        !raid.invOpen && !this.heal && !this.skill.active && !this.spell && !this.runes.aiming && !w.melee) {
      this.parry = { start: raid.elapsed, contact: null };
      this.parryReadyAt = raid.elapsed + BLADE_PARRY.cooldown;
      this.skillBuffer = 0;
    }

    if (input.wasPressed('Mouse0') && !raid.invOpen) this.stopFeeding(w);

    // ---- 位移技能（空白鍵）----
    if (input.wasPressed('Space') && !raid.invOpen && !this.parry) {
      if (this.skill.ready) this.useSkill();
      else if (this.skill.active && this.skill.charges > 0) this.skillBuffer = 0.15;
    }
    if (this.skillBuffer > 0) {
      this.skillBuffer -= dt;
      if (this.skill.ready) { this.skillBuffer = 0; this.useSkill(); }
    }
    this.skill.cdTime = this.skill.def.cd * armorSkillCd(this.armor); // 賈許的披風：冷卻變短
    if (this.sun.freeSkill) this.skill.cd = this.skill.cdTime = 0; // 聖劍．豔陽：沒有冷卻
    const wasMoving = this.skill.moving;
    this.skill.update(dt, this.pos, raid.world, this.radius);
    if (wasMoving && Math.random() < 0.5) raid.effects.dust(this.pos);

    // ---- 右鍵瞄準（遠程武器）；換彈時不能瞄準，還按著的話裝好後接著瞄準 ----
    this.aiming = input.mouse.aim && !raid.invOpen && !this.heal && !this.skill.moving && !!w?.canAim && !w.reloading && !w.melee && !(w.kind === 'melee' && this.spell);
    this.aimK = Math.max(0, Math.min(1, this.aimK + (this.aiming ? dt : -dt) / (w?.canAim ? w.def.aimTime : AIM_TIME)));

    // ---- 一般移動 ----
    const walkX = this.pos.x, walkZ = this.pos.z;
    // 收招硬直只限制攻擊，不限制移動，翻滾結束可立即接著走
    this.moving = len > 0 && !this.skill.moving && !breachRushing(this.spell);
    this.updateSprint(dt, this.moving && !this.heal && !this.aiming && !w?.melee?.cast && !w?.melee?.alt);
    if (this.moving) {
      let speed = (this.sprinting ? PLAYER.sprint : PLAYER.speed) * this.armorMove * this.sun.move;
      const steady = armorSteady(this.armor); // 風行者的披肩：瞄準、拉弓不減速
      if (this.sprinting && raid.event?.fastRun) speed *= SIM_TRAVEL.run;
      if (w?.canAim && !steady) speed *= 1 - (1 - w.def.aimMove) * this.aimK;
      if (this.heal || this.spell) speed *= 0.5;
      else if (w && w.kind === 'bow' && w.draw > 0) speed *= steady ? 1 : 0.55;
      else if (w && w.melee) speed *= w.meleeMoveMul;
      if (this.slowT > 0) speed *= 0.4; // 被近戰打中短暫踉蹌
      if (w) speed *= w.def.move ?? 1; // 配件：持握時移速
      if (this.parry) speed *= BLADE_PARRY.move;
      speed *= this.status.mul('move');
      raid.world.move(this.pos, mx * speed * dt, mz * speed * dt, this.radius);
    }
    const stepX = this.pos.x - walkX, stepZ = this.pos.z - walkZ;
    if (stepX || stepZ) raid.achievements?.add('walk', Math.hypot(stepX, stepZ));

    // ---- 瞄準：永遠面向滑鼠（位移技能中也一樣），只有長矛突進與破陣會鎖住方向 ----
    if (w?.dashing) this.yaw = w.melee.dash.dir;
    else if (breachLocked(this.spell)) this.yaw = this.spell.dir;
    else {
      const aim = this.parry ? raid.parryAim : raid.aimPoint;
      this.yaw = Math.atan2(aim.x - this.pos.x, aim.z - this.pos.z);
    }

    if (this.parry) {
      this.syncMesh(dt, stepX, stepZ);
      return;
    }

    // ---- 切換武器 ----
    if (input.wasPressed('Digit1')) this.switchTo(0);
    if (input.wasPressed('Digit2')) this.switchTo(1);
    if (input.wasPressed('Digit3')) this.switchTo(2);
    if (input.wasPressed('Backquote')) this.switchTo(this.prev);

    // ---- 治療 ----
    if (input.wasPressed('KeyH')) this.quickHeal();
    if (!raid.invOpen) for (const code of input.pressed) if (hotKey(code)) this.useHot(hotKey(code)); // 開著背包時 4～9 是指定物品
    if (this.heal && !this.heal.update(dt)) {
      if (this.heal.opened) playTone(880, 0.12, 0.08, 'sine');
      this.heal = null;
      raid.ui.invDirty = true;
    }

    // ---- 癒合：持續回血 ----
    if (this.mend) {
      const h = Math.min(this.mend.left, this.mend.rate * dt);
      this.hp = Math.min(this.maxHp, this.hp + h);
      this.mend.left -= h;
      if (this.mend.left <= 1e-3 || this.hp >= this.maxHp) this.mend = null;
    }

    // ---- 符文（Z／X／C 瞄準，左鍵確認，右鍵／再按一次取消）----
    this.updateRunes(input, w);
    // ---- 刻印（Q）----
    this.updateEngrave(dt, input, this.weapon);

    // ---- 武器 ----
    if (!input.mouse.down) this.holdFire = false;
    for (const s of Object.values(this.states)) if (s && s !== w) s.settle(dt);
    if (!w || this.runes.aiming) this.ammoPick = null;
    if (w && !this.runes.aiming) this.updateWeapon(dt, input, w);
    else if (w) {
      if (w.update(dt) === 'reloaded') {
        this.finishReload(w);
        raid.ui.invDirty = true;
      }
      // 瞄準符文中：正在揮的這一刀照樣打完，但不接下一段
      if (w.melee) { w.melee.queued = false; this.tickMelee(dt, w); }
    }
    this.syncMesh(dt, stepX, stepZ);
  }

  /** 換彈完成（逐發裝填是裝好一發），子彈從背包扣 */
  finishReload(w) {
    const swap = w.swapTo;
    w.finishReload((n) => this.bag.consume(w.ammoId, n), () => this.ammoFor(w), (id, n) => {
      const left = this.bag.add(makeItem(id, n));
      if (left <= 0) return;
      this.raid.addContainer('pile', this.pos, [makeItem(id, left)]);
      this.raid.ui.message('背包已滿，退出的彈藥放在地上', '#ff8a6a');
    });
    if (swap && w.ammoId === swap) this.ammoSwapped(w, swap);
  }

  updateWeapon(dt, input, w) {
    const raid = this.raid;
    if (w.update(dt) === 'reloaded') {
      this.finishReload(w);
      raid.ui.invDirty = true;
    }
    this.resumeReload(input, w);
    // 排除啞火被翻滾、換武器或治療打斷：動作結束後從頭再來
    if (w.jammed && !w.clearing && !this.heal && !this.skill.active && !this.spell && !w.melee) w.clearJam();
    if (input.wasPressed('KeyR')) {
      if (!w.reloading) this.reload();
      else if (!raid.invOpen) this.cancelReload(input, w); // 背包開著時 R 是旋轉物品
    }
    this.updateAmmoPick(dt, input, w);

    const down = input.mouse.down && !this.holdFire;
    if (!down) { this.triggerReady = true; this.noAmmoWarned = false; }
    const free = !raid.invOpen && !this.heal && !this.skill.active && !this.spell;
    const can = free && !this.sprinting;
    if (w.melee?.alt) { this.tickMelee(dt, w); return; } // 副攻擊中不能開火

    switch (w.kind) {
      case 'gun':
      case 'xbow':
        // 點射進行中：放開滑鼠也會把這一串打完
        if (w.burstLeft > 0) {
          if (!can) {
            // 點射被打斷：剩下的不打，但還是要上弦
            w.burstLeft = 0;
            if (w.def.cycle && w.mag > 0) w.cycleT = w.def.cycle;
          }
          else if (w.cool <= 0) this.shootRanged(w);
          break;
        }
        if (!down || !can) break;
        if (w.mag <= 0 && !w.reloading) {
          if (this.triggerReady) { playTone(1400, 0.03, 0.05); this.triggerReady = false; }
          this.reload();
        } else if (w.ready() && (w.def.auto || this.triggerReady)) {
          this.triggerReady = false;
          if (w.def.burst) w.burstLeft = w.def.burst;
          this.shootRanged(w);
        }
        break;

      case 'bow':
        // 扣弦箭台：翻滾、衝刺中保持拉弓進度（結束後放開就射出）
        if (w.def.flags?.drawHold && this.skill.active && w.draw > 0) break;
        if (down && can && w.cool <= 0) {
          if (this.ammoFor(w) > 0) w.draw += dt;
          else if (!this.noAmmoWarned) {
            // 這種箭用完了：自動換成背包裡的其他箭
            if (!this.useOtherAmmo(w)) raid.ui.message(`沒有${ITEMS[w.ammoId].name}！`, '#ff8a6a');
            this.noAmmoWarned = true;
          }
        } else if (w.draw > 0) {
          // 放開就射出；拉太短不算
          if (!down && can && w.draw >= 0.12) this.shootBow(w);
          w.draw = 0;
        }
        break;

      case 'melee': {
        if (this.aiming) { // 有 aimShot 的近戰武器：完全舉起後才射得出去
          if (down && can && this.aimK >= 1 && w.cool <= 0) this.shootAim(w);
          break;
        }
        if (down && can) {
          const fresh = !w.melee;
          if (this.triggerReady) { this.triggerReady = false; w.startMelee(); } // 點擊：開始或預約下一段
          else if (!w.melee) w.startMelee();                                     // 按住：自動繼續
          else if (w.melee.hit) w.melee.queued = true;
          if (w.melee && this.engravePending > 0) w.melee.queued = false; // 按住攻擊時也讓 Q 插得進來
          if (fresh && w.melee) raid.onPlayerAttack(this.pos, this.yaw);        // 會翻滾的敵人可能閃開
        }
        this.tickMelee(dt, w);
        break;
      }
    }
  }

  /** 推進目前的近戰揮砍（不讀攻擊輸入） */
  tickMelee(dt, w) {
    // 收刀後段：移動可取消（沒有預約下一段時）
    if (w.melee && !w.melee.queued && (this.moveX || this.moveZ) && w.meleeCancelable) w.endMelee();
    const pose = w.meleePose();
    if (pose?.phase === 'windup') {
      this.raid.warnOfMelee(this, pose.s, pose.windup - w.melee.t, w.melee);
      this.raid.meleeSwing(this, pose.s, pose.windup - w.melee.t);
    }
    const dash = w.melee?.dash;
    const ev = w.updateMelee(dt);
    if (ev) {
      const yaw = dash ? dash.dir : this.yaw;
      if (ev.lunge) this.raid.meleeLunge(this, true, yaw, ev.lunge, !!dash);
      if (ev.lunge && dash && Math.random() < 0.6) this.raid.effects.dust(this.pos);
      if (ev.strike) {
        const args = [ev.strike, yaw, wornMelee(w.item), ev.strike.alt ? ev.strike.backstab ?? 1 : w.def.backstab, ev.strike.noise ?? w.def.noise, ev.step];
        const hits = this.raid.meleeStrike(this, true, ...args, dash?.struck);
        if (this.flow && this.engrave === this.flow.def) this.echo = { t: this.flow.def.delay, w, args };
        if (hits) this.wearWeapon(w, hitWear(ev.strike.damage));
        if (dash && hits) dash.landed = true;
      }
    }
  }

  /** 符文施放：哪些狀態不能開始瞄準 */
  runeBlocked(w) {
    return this.raid.invOpen || !!this.heal;
  }

  updateRunes(input, w) {
    const r = this.runes, raid = this.raid;
    const fail = (why) => { if (why) raid.ui.message(why, '#ff8a6a'); playTone(300, 0.05, 0.05); };
    RUNE_KEYS.forEach((code, i) => {
      if (!input.wasPressed(code)) return;
      if (r.aim === i) { r.cancelAim(); return; }
      if (this.runeBlocked(w)) return;
      // 自身型：按下直接施放（不影響其他符文的瞄準）
      if (r.defOf(i)?.type === 'self') {
        const why = r.castSelf(i);
        if (why != null) fail(why);
        return;
      }
      const why = r.toggleAim(i);
      if (why != null) fail(why);
      else playTone(900, 0.04, 0.04, 'sine');
    });
    if (!r.aiming) { this.castPending = false; return; }
    // 瞄準中變成不能施放的狀態（被打開背包、開始治療等）就取消
    if (this.runeBlocked(w) || input.wasPressed('Mouse2')) { r.cancelAim(); return; }
    this.aiming = false;
    r.updateAim(raid.rawAim.x, raid.rawAim.z);
    if (input.wasPressed('Mouse0')) { this.holdFire = true; this.castPending = true; }
    // 會移動角色的符文（跳躍、瞬移）：揮砍、翻滾／衝刺中按確認，等動作結束再施放；其他立即生效
    const moves = ['leap', 'blink', 'charge'].includes(r.aimDef?.type);
    if (this.castPending && (!moves || (!(w && w.melee) && !this.skill.active && !this.spell))) {
      this.castPending = false;
      const why = r.confirm();
      if (why != null) { fail(why); return; }
      if (moves) {
        // 起跳：打斷換彈、拉弓、點射
        w?.cancel();
        playWhoosh(0.35);
        raid.effects.dust(this.pos);
      }
      raid.ui.invDirty = true;
    }
  }

  // ---------- 刻印（Q）----------
  /** 目前武器上的刻印定義（沒有回傳 null）：近戰武器刻印槽裡的，或武器內建的（Boss 遺物） */
  get engrave() {
    const w = this.weapon;
    if (!w) return null;
    const fixed = fixedEngraveOf(w.item.id);
    if (fixed) return fixed;
    const e = w.kind === 'melee' && w.item.mods && w.item.mods.engrave;
    return e ? engraveOf(e.id) : null;
  }

  /** 副攻擊還要冷卻幾秒 */
  get altCooldown() { return Math.max(0, this.altReadyAt - this.raid.elapsed); }

  updateAlt(dt, input, w) {
    const raid = this.raid, { alt } = w.def;
    if (input.wasPressed(ENGRAVE_KEY) && !raid.invOpen) {
      if (this.heal || this.sprinting || this.altCooldown > ALT_BUFFER) { if (!w.melee?.alt) playTone(300, 0.05, 0.05); } // 連按時，打到一半的不算按錯
      else this.engravePending = ALT_BUFFER;
    }
    if (!(this.engravePending > 0)) return;
    this.engravePending -= dt;
    if (this.heal || this.sprinting) { this.engravePending = 0; return; }
    if ((w.melee && !w.meleeCancelable) || w.burstLeft > 0 || this.altCooldown || this.skill.active || this.spell || this.runes.aiming) return;
    this.engravePending = 0;
    w.endMelee();
    const resume = w.reloading ? { swapTo: w.swapTo } : w.resume; // 打斷換彈，打完從頭再裝
    w.cancel();
    w.resume = resume;
    w.startAlt();
    this.altReadyAt = raid.elapsed + alt.windup + alt.recover + alt.cooldown;
    raid.onPlayerAttack(this.pos, this.yaw);
  }

  updateEngrave(dt, input, w) {
    this.updateFlow(dt);
    if (w?.def.alt && !this.engrave) { this.updateAlt(dt, input, w); return; }
    const raid = this.raid;
    if (input.wasPressed(ENGRAVE_KEY) && !raid.invOpen) {
      const def = this.engrave;
      const noArrows = def?.arrows && this.ammoFor(w) < def.arrows;
      if (!def || this.heal || this.runes.mana < def.mana || noArrows) {
        if (noArrows && !this.heal && this.runes.mana >= def.mana) raid.ui.message(`沒有${ITEMS[w.ammoId].name}！`, '#ff8a6a');
        playTone(300, 0.05, 0.05);
      } else this.engravePending = 0.35; // 揮砍、翻滾中按下：動作結束後施放（緩衝）
    }
    if (this.engravePending > 0) {
      this.engravePending -= dt;
      const def = this.engrave;
      if (!def || this.heal) this.engravePending = 0;
      else if (!(w.melee && !w.meleeCancelable) && !this.skill.active && !this.spell && !this.fan && !this.runes.aiming) {
        this.engravePending = 0;
        if (this.runes.mana < def.mana) return;
        this.runes.mana -= def.mana;
        if (w.melee) w.endMelee();
        this.castEngrave(def, w);
      }
    }
    const sp = this.spell;
    if (sp?.def === ENGRAVES.breach) {
      if (!updateBreach(raid, this, sp, dt)) this.spell = null;
    } else if (sp) { // 劍氣：前搖 → 揮出斬波 → 收招
      sp.t += dt;
      if (!sp.fired && sp.t >= sp.def.windup) {
        sp.fired = true;
        raid.fireWave(this, sp.def, this.yaw);
      }
      if (sp.t >= sp.def.windup + sp.def.recover) this.spell = null;
    }
  }

  castEngrave(def, w) {
    const raid = this.raid;
    raid.ui.invDirty = true;
    if (def === ENGRAVES.wave) {
      // 借用重擊的揮砍動作
      const heavy = w.def.combo[w.def.combo.length - 1];
      this.spell = { def, t: 0, fired: false, s: { ...heavy, windup: def.windup, recover: def.recover } };
      playWhoosh(0.3);
    } else if (def === ENGRAVES.breach) {
      this.spell = startBreach(def, this.yaw);
      this.sprinting = false;
      raid.onPlayerAttack(this.pos, this.yaw);
    } else if (def === ENGRAVES.scout) {
      raid.scout.fire(this, raid.aimPoint, def);
      playTone(880, 0.08, 0.06, 'triangle');
    } else if (def === ENGRAVES.fan) {
      if (this.bag.consume(w.ammoId, def.arrows) !== def.arrows) return;
      this.fan = startFan(this, def, w);
      this.castT = 0;
      playTone(660, 0.25, 0.06, 'sine');
      this.wearWeapon(w, shotWear(w.def));
      w.draw = 0;
      w.cool = BOW_COOL;
    } else if (def === ENGRAVES.sunfire) {
      if (raid.sunfire.cast(def)) this.castT = 0;
      else {
        this.runes.mana += def.mana;
        raid.ui.message('視野內沒有敵人', '#ff8a6a');
        playTone(300, 0.05, 0.05);
      }
    } else if (def === ENGRAVES.flow) {
      this.flow = { def, t: def.dur };
      playTone(660, 0.12, 0.08, 'sine');
      playTone(990, 0.18, 0.06, 'sine');
    } else if (def.strike) {
      // 武器自己的招式（長矛突進、戰鎚重砸）：往準星方向出手，之後和一般揮砍一樣推進
      w.startCast(this.yaw);
      this.sprinting = false;
      raid.onPlayerAttack(this.pos, this.yaw);
    }
  }

  /** 連舞的剩餘時間，以及補上的斬擊：從現在的位置、照原本的方向再打一次。換了武器就不補 */
  updateFlow(dt) {
    const { echo } = this;
    if (echo && (echo.t -= dt) <= 0) {
      this.echo = null;
      if (echo.w === this.weapon) {
        const [step, yaw, mul, ...rest] = echo.args;
        playWhoosh(0.22);
        this.raid.meleeStrike(this, true, { ...step, damageOnly: true }, yaw, mul * ENGRAVES.flow.echo, ...rest, null, ECHO_BLADE);
      }
    }
    if (this.flow && (this.flow.t -= dt) <= 0) this.flow = null;
  }

  /**
   * 配件快速安裝要裝在哪一把出戰武器：優先目前武器的空槽，其次其他武器的空槽，
   * 都沒有就換掉目前武器（或第一把能裝的）上的同槽配件。回傳武器欄位，沒有能裝的回傳 -1
   */
  modTarget(modId, onlyEmpty = false) {
    const slot = modSlotOf(modId);
    const fits = [0, 1, 2].filter((i) => this.weapons[i] && modFits(modId, this.weapons[i].id));
    const empty = (i) => !(this.weapons[i].mods && this.weapons[i].mods[slot]);
    const s = fits.find((i) => i === this.cur && empty(i)) ?? fits.find(empty);
    if (s != null) return s;
    if (onlyEmpty || !fits.length) return -1;
    return fits.includes(this.cur) ? this.cur : fits[0];
  }

  /** 出戰武器的配件變了：重新計算數值、更新手上的模型 */
  onModsChanged(item) {
    const i = this.weapons.indexOf(item);
    if (i < 0 || !this.states[i]) return;
    this.states[i].refresh();
    if (i === this.cur) { this.spell = null; this.engravePending = 0; this.refreshModel(); }
  }

  /**
   * 目前的視野：base 所有方向的距離；瞄準時準星方向（yaw ± cone）的扇形延伸到 far。
   * 瞄準程度 aimK 由 0 到 1 時，far 從 base 漸漸拉長到武器的瞄準視野
   */
  get sight() {
    const w = this.weapon;
    const ranged = !!w?.canAim;
    // 頭盔可能遮住視線（巨盔 -6m）
    const base = BASE_VIEW + armorView(this.armor);
    const far = ranged ? base + Math.max(0, w.def.aimView - BASE_VIEW) * this.aimK : base;
    return { base, far, yaw: this.yaw, cone: ranged ? w.def.aimCone : 0, push: ranged ? w.def.aimPush : 0 };
  }

  aimYaw(muzzle) {
    const aim = this.raid.aimPoint;
    const d = Math.hypot(aim.x - muzzle.x, aim.z - muzzle.z);
    return d > 1.5 ? Math.atan2(aim.x - muzzle.x, aim.z - muzzle.z) : this.yaw;
  }

  /** 目前實際散佈（弧度）：(武器散佈 + 移動懲罰) × 腰射／瞄準倍率 + 射擊擴散 + 火器腰射的固定散佈。射擊擴散不乘武器的 hipSpread，否則精準武器會放大十幾倍。準星間距也用這個值 */
  spreadOf(w) {
    if (!w || w.kind === 'melee') return w?.def.aimShot?.spread ?? 0;
    const pellets = (w.def.pellets || 1) > 1;
    const hip = pellets ? PELLET_HIP_MUL : HIP_MUL;
    const aim = pellets ? PELLET_AIM_MUL : AIM_MUL;
    const move = this.moving ? (w.kind === 'bow' ? MOVE_SPREAD_BOW : MOVE_SPREAD) : 0;
    const mul = (h) => h + (aim - h) * this.aimK;
    return (w.spread * wornSpread(w.item) + move) * mul(hip * (w.def.hipSpread ?? 1)) + w.bloom * mul(hip) + hipAdd(w.def) * (1 - this.aimK);
  }

  /** 武器磨損 amount 點耐久；藏身處、模擬器與競技場不會磨損 */
  wearWeapon(w, amount) {
    const { item } = w;
    if (!this.raid.wearsGear || !hasDur(item) || durK(item) <= 0) return;
    item.dur = Math.max(0, durOf(item) - amount);
  }

  /** 這一發有沒有啞火、卡弦。啞火時火藥池只冒一陣煙，敵人聽不到 */
  misfire(w) {
    if (w.jamSafe > 0 || Math.random() >= jamChance(w.def, w.item)) return false;
    w.jam();
    playLayers(SOUNDS.latch, PLAYER_HANDLING_VOLUME);
    if (w.kind === 'gun') {
      const muzzle = muzzleOf(this.pos, this.yaw);
      this.raid.effects.fizzle(muzzle.lerp(new THREE.Vector3(this.pos.x, muzzle.y, this.pos.z), 0.35), this.yaw);
      playLayers(SOUNDS.fizzle, PLAYER_HANDLING_VOLUME);
    }
    return true;
  }

  // 爆擊目標 = 開火瞬間準星下方的敵人（raid.aimTarget），這一發命中時套用爆擊倍率
  shootRanged(w) {
    if (this.misfire(w)) return;
    const spread = this.spreadOf(w);
    // 賈許的連弩：點射的最後一發穿甲加成
    const lastPen = w.def.lastBurstPen && w.burstLeft === 1 ? w.def.lastBurstPen : 0;
    w.fire(armorBloom(this.armor));
    this.wearWeapon(w, shotWear(w.def));
    const muzzle = muzzleOf(this.pos, this.yaw);
    const yaw = this.aimYaw(muzzle);
    const crit = this.raid.aimTarget;
    const s = lastPen ? { ...w.shot, pen: w.shot.pen + lastPen } : w.shot;
    if (w.kind === 'gun') this.raid.fireHitscan(this, true, muzzle, yaw, spread, s, 1, crit);
    else this.raid.fireProjectile(this, true, muzzle, yaw, spread, { damage: s.damage, pen: s.pen, speed: s.speed, range: s.range, type: 'bolt', noise: s.noise, crit });
    this.raid.kickAim(w.def);
    this.recoilAnim = 1;
    // 拉栓步槍：打空自動換彈
    if (w.def.autoReload && w.mag <= 0) this.reload();
  }

  /** 近戰武器的瞄準射擊（def.aimShot）：不用彈藥，一次一發，要放開左鍵才能再射 */
  shootAim(w) {
    const s = w.def.aimShot, muzzle = muzzleOf(this.pos, this.yaw);
    w.cool = 60 / s.rpm;
    this.wearWeapon(w, hitWear(s.damage));
    this.holdFire = true;
    this.raid.fireHitscan(this, true, muzzle, this.aimYaw(muzzle), s.spread, s, 1, this.raid.aimTarget);
    this.raid.kickAim(s);
    this.recoilAnim = s.recoilV > 0 ? 1 : 0;
  }

  shootBow(w) {
    const d = w.shot;
    const k = w.drawK;
    if (this.bag.consume(w.ammoId, 1) !== 1) return;
    const spread = this.spreadOf(w);
    const muzzle = muzzleOf(this.pos, this.yaw);
    this.raid.fireProjectile(this, true, muzzle, this.aimYaw(muzzle), spread, {
      damage: d.dmgMin + (d.dmgMax - d.dmgMin) * k,
      speed: d.speedMin + (d.speedMax - d.speedMin) * k,
      range: d.range, type: 'arrow', power: 0.5 + 0.5 * k, noise: d.noise, crit: this.raid.aimTarget, pen: d.pen,
    });
    if (w.def.trail) this.raid.effects.arrowTrail(this.raid.projectiles.at(-1), w.def.trail);
    this.raid.kickAim(d);
    this.recoilAnim = 0.5;
    w.cool = BOW_COOL;
    this.wearWeapon(w, shotWear(w.def));
    this.raid.ui.invDirty = true;
  }

  useSkill() {
    // 有移動輸入就往移動方向，否則往面向
    let dx = this.moveX, dz = this.moveZ;
    if (!dx && !dz) { dx = Math.sin(this.yaw); dz = Math.cos(this.yaw); }
    if (!this.skill.start(dx, dz)) return;
    const w = this.weapon;
    if (w) {
      // 配件：快裝機構換彈不中斷、扣弦箭台保持拉弓
      const f = w.def.flags || {};
      const { reloadT, reloadDur, swapTo, draw } = w;
      const resume = w.reloading ? { swapTo } : w.resume; // 連續墊步時沿用上一次記下的
      w.cancel();
      if (f.reloadMobile) Object.assign(w, { reloadT, reloadDur, swapTo });
      else w.resume = resume;
      if (f.drawHold) w.draw = draw;
    }
    this.heal = null;
    this.spell = null;
    playWhoosh(0.3);
    this.raid.effects.dust(this.pos);
  }

  /** 位移技能打斷的換彈，動作結束後從頭再裝。這時按著攻擊而且還有子彈，就先開槍、不裝了 */
  resumeReload(input, w) {
    if (!w.resume || this.skill.active || w.melee) return;
    const { swapTo } = w.resume;
    w.resume = null;
    if (input.mouse.down && !this.holdFire && this.triggerReady && w.mag > 0 && !this.raid.invOpen) return;
    if (swapTo) this.loadAmmo(this.cur, swapTo);
    else this.reload();
  }

  /** 左鍵：逐發裝填的槍已經有子彈，就停止裝填，同一下直接開槍。這一下要留給彈藥清單、符文瞄準的確認時不算 */
  stopFeeding(w) {
    if (this.ammoPick || this.runes.aiming) return;
    if (w?.reloading && w.def.reloadEach && w.mag > 0) w.cancel();
  }

  /** 換彈中再按一次 R：取消 */
  cancelReload(input, w) {
    if (w.reloadElapsed < CANCEL_GUARD) return;
    w.cancel();
    if (input.mouse.down) this.holdFire = true; // 左鍵還按著的話，免得空槍馬上又開始換彈
  }

  /** 治療、喝藥中再按一次 H 或那件物品的快捷鍵：取消 */
  cancelHeal() {
    if (this.heal.t < CANCEL_GUARD) return;
    this.heal = null;
    this.raid.ui.invDirty = true;
  }

  reload() {
    const w = this.weapon;
    if (!w || !w.usesMag || w.reloading || w.melee || this.heal || (this.skill.active && !w.def.flags?.reloadMobile)) return;
    if (w.mag >= w.def.mag) return;
    if (this.ammoFor(w) <= 0) {
      // 這種彈藥用完、彈匣也空了：自動換成背包裡的其他彈藥
      if (w.mag <= 0 && this.useOtherAmmo(w)) return;
      this.raid.ui.message(`沒有${ITEMS[w.ammoId].name}！`, '#ff8a6a');
      return;
    }
    if (w.startReload(armorReload(this.armor))) {
      this.raid.onPlayerReload();
    }
  }

  switchTo(slot) {
    if (slot === this.cur || !this.states[slot]) return;
    if (this.weapon) this.weapon.cancel();
    this.spell = null;
    this.engravePending = 0;
    this.prev = this.cur;
    this.cur = slot;
    this.refreshModel();
    playTone(500, 0.04, 0.05);
  }

  quickHeal() {
    if (this.heal) { this.cancelHeal(); return; }
    const kit = pickKit(this.bag.items(), missingHp(this));
    if (!kit) { this.raid.ui.message('沒有醫療用品', '#ff8a6a'); return; }
    this.useItem(kit);
  }

  /** 使用登記在數字鍵 key 的那一件（core/hotbar.js） */
  useHot(key) {
    const it = this.bag.items().find((o) => o.hot === key);
    if (it && this.heal?.item === it) this.cancelHeal();
    else if (it) this.useItem(it);
  }

  /** 使用身上的醫療包或藥水 item */
  useItem(item) {
    if (this.heal || this.skill.active) return;
    const { potion } = ITEMS[item.id];
    if ((potion ? potion.heals : !this.status.has('bleed')) && !missingHp(this)) return;
    if (this.weapon) this.weapon.cancel();
    this.spell = null;
    this.heal = potion ? new PotionUse(item, this) : new KitUse(item, this);
  }

  /** 拿到一把武器：有空的對應欄位就直接裝上 */
  tryEquip(item) {
    const s = slotsFor(item.id).find((i) => !this.weapons[i]);
    if (s == null) return false;
    this.setWeapon(s, item);
    if (!this.weapon) { this.cur = s; this.refreshModel(); }
    return true;
  }

  removeWeapon(slot) {
    this.setWeapon(slot, null);
    if (this.cur === slot) {
      const other = this.states.findIndex(Boolean);
      if (other >= 0) this.cur = other;
      this.refreshModel();
    }
  }

  /** opts.dot：持續傷害（流血等），翻滾無敵擋不掉、不打斷治療與癒合 */
  damage(amount, attacker = null, opts = {}) {
    if (!this.alive || (this.invuln && !opts.dot) || this.raid.event?.invincible || this.raid.hideout) return;
    amount *= this.raid.mode.damage * this.status.mul('taken');
    this.hp -= amount;
    this.hurtT = opts.dot ? 0.06 : 0.12;
    this.raid.onPlayerHit(amount, opts);
    if (!opts.dot) this.mend = null;
    if (this.hp <= 0) {
      this.hp = 0;
      this.raid.killPlayer('kia', { cause: opts.dot ? 'dot' : opts.cause, from: opts.attackFrom ?? attacker?.pos, killer: attacker, status: opts.status, weapon: opts.weapon });
    }
  }

  syncMesh(dt, stepX, stepZ, leapY = null) {
    const u = this.mesh.userData;
    if (leapY != null) this.drawY = leapY;
    this.mesh.position.set(this.pos.x, leapY ?? drawHeight(this, dt), this.pos.z);
    this.mesh.rotation.y = this.yaw + breachTurn(this.spell); // 永遠面向滑鼠，破陣旋斬時轉一圈
    // ---- 動作（雙手、武器） ----
    const w = this.weapon;
    const sp = this.spell;
    const moving = !!(stepX || stepZ);
    const melee = sp?.def === ENGRAVES.breach ? breachPose(sp) : sp
      // 劍氣也沿用這把武器的最後一招，節奏由符文決定。
      ? (sp.t < sp.s.windup
        ? { phase: 'windup', k: sp.t / sp.s.windup, step: 2, s: sp.s }
        : { phase: 'recover', k: Math.min(1, (sp.t - sp.s.windup) / sp.s.recover), step: 2, s: sp.s })
      : w?.meleePose();
    const attackMotion = meleeMotion(melee);
    this.handling.update(w, this.mesh.userData.hold, (layers) => playLayers(layers, PLAYER_HANDLING_VOLUME), w?.kind === 'bow' ? w.drawK : 0);
    const parry = this.parry;
    this.recoilAnim *= Math.exp(-14 * dt);
    if (this.castT != null) { this.castT += dt / CAST_ANIM; if (this.castT >= 1) this.castT = null; }
    const st = {
      time: this.raid.elapsed,
      moving: moving ? 1 : 0,
      running: moving && this.sprinting && !melee && !parry,
      aimK: w?.canAim ? this.aimK : 0,
      recoil: this.recoilAnim,
      reload: w && w.reloading ? w.reloadProgress : null,
      feed: w?.feed,
      cycle: w && w.cycling ? w.cycleProgress : null,
      clear: w && w.clearing ? { k: w.clearProgress, kind: w.kind } : null, // 排除啞火、卡弦
      draw: w && w.kind === 'bow' ? w.drawK : 0,
      melee,
      attackMotion,
      parry: parry && bladeParryPose(this.raid.elapsed - parry.start,
        parry.contact == null ? null : parry.contact - parry.start),
      heal: this.heal?.pose ?? null,
      drink: this.heal instanceof PotionUse ? this.heal.progress : null,
      flask: this.heal && STATUS[ITEMS[this.heal.id].potion?.status]?.color,
      // 符文：瞄準中左手往前伸住，施放後再伸一下
      cast: this.runes.aiming ? 0.5 : this.castT,
    };
    u.feet.rotation.set(0, 0, 0);
    if (this.skill.moving) poseChibiFeet(this.mesh);
    else poseChibiFeet(this.mesh, dt, stepX, stepZ, 0, null, attackMotion);
    if (footfall(this.mesh)) playLayers(stepSound(this.sprinting, this.raid.world.softGround(this.pos)), PLAYER_STEP_VOLUME);
    this.handling.heal(st.heal, (layers) => playLayers(layers, PLAYER_HEAL_VOLUME));
    this.handling.drink(st.drink, (layers) => playLayers(layers, PLAYER_HEAL_VOLUME));
    poseChibi(this.mesh, st);
    updateChibiProps(this.mesh, st);
    // 翻滾時身體沿移動方向翻一圈（面向不變，所以翻轉軸要換算到角色自己的座標）
    const roll = this.skill.moving && this.skill.def.iframes ? this.skill.progress * Math.PI * 2 : 0;
    if (roll) {
      const a = Math.atan2(this.skill.act.dx, this.skill.act.dz) - this.yaw;
      ROLL_AXIS.set(Math.cos(a), 0, -Math.sin(a));
      u.inner.quaternion.setFromAxisAngle(ROLL_AXIS, roll);
      u.feet.quaternion.copy(u.inner.quaternion);
    }
    // 受傷紅、無敵藍；癒合綠、連舞紫（慢慢閃爍）
    const pulse = 0.6 + 0.4 * Math.sin(this.raid.elapsed * 6);
    if (this.hurtT > 0) tintChibiHex(this.mesh, 0x661111);
    else if (this.invuln) tintChibiHex(this.mesh, 0x223355);
    else if (this.mend) tintChibi(this.mesh, 0.04 * pulse, 0.22 * pulse, 0.08 * pulse);
    else if (this.flow) tintChibi(this.mesh, 0.2 * pulse, 0.08 * pulse, 0.3 * pulse);
    else tintChibi(this.mesh);
  }
}
