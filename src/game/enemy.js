import { AIM_MUL } from '../data/combatRules.js';
import { AMBUSH, HOLD } from '../data/enemyAI.js';
import * as THREE from 'three';
import { PLAYER } from '../config.js';
import { rand, randInt, pick, shuffle, angleDiff, turnToward, stepKnock, drawHeight } from '../core/util.js';
import { ITEMS, makeItem, weaponSlots, modFits, MODS_BY_RARITY, ENGRAVE_ITEM_IDS, AMMO_GROUPS } from '../data/items.js';
import { ENEMY_MOD_GRADES, MODS } from '../data/mods.js';
import { CONVOY } from '../data/raidEvents.js';
import { DEFAULT_DIFFICULTY } from '../data/difficulty.js';
import { DEFAULT_MODE, gameMode } from '../data/gameModes.js';
import { ENEMY_ARMOR, ARMOR, MASTER_ARMOR, armorMove, armorView } from '../data/armor.js';
import { factionPiece, factionWear } from '../data/factionArmor.js';
import { FACTION_WEAPONS, WEAPON_TACTICS } from '../data/factionWeapons.js';
import { ENEMY_SKILL } from '../data/enemyCombat.js';
import { LOOT_AWARENESS, SUMMON_FOLLOW_GAP, SUMMON_FOLLOW_BUFFER } from '../data/enemyField.js';
import { StatusEffects, makeStatusMark, updateStatusMark } from './status.js';
import { layAimFan, makeAimFan, makeIndicator, makeAimLine, makeMeleeShape, muzzleOf, tintAimLine } from './models.js';
import { makeChibi, setChibiArmor, setChibiPack, setChibiWeapon, poseChibi, poseChibiFeet, footfall, updateChibiProps, tintChibi, tintChibiHex } from './chibi.js';
import { weaponLook } from './weaponModArt.js';
import { meleeMotion } from './meleeMotion.js';
import { playLayers } from '../core/audio.js';
import { stepSound } from '../data/bodySounds.js';
import { Weapon } from './weapon.js';
import { HandlingSounds } from './weaponSounds.js';
import { Skill } from './skills.js';
import { makeVisClip } from './vision.js';
import { skipHiddenMatrices } from './matrices.js';
import { unmergeChibi } from './chibiMerge.js';
import { HAIR_STYLES } from './chibiHair.js';
import { PATH_NODE_LIMIT } from './world.js';
import { FACTIONS, factionOf, sameCombatSide, WARY_WATCH, WARY_RANGE, WARY_WARN, STRAY_PROVOKE } from './factions.js';

/**
 * 敵人種類。一般敵人不分職業：血量相同，位移技能、閃避與體力共用（data/enemyCombat.js），這裡的分類只決定拿哪一類武器，
 * 以及那類武器的傷害、前搖、瞄準與掉落。bandit 短兵、swordsman 長兵、musketeer 火槍、crossbowman 弓弩、captain 隊長。
 *  weapons：武器池 [[武器 id, 權重], ...]，生成時依權重抽一把。各陣營有自己的池（factionWeapons.js），這裡的給傭兵陣營與競技場。
 *           指定 weapon（Boss、傭兵、試玩場哨兵）時優先用 weapon
 *  windupMul：近戰前搖倍率（比玩家慢，留反應時間）
 *  aimTime：遠程瞄準時間
 *  band：遠程敵人偏好的交戰距離 [近, 遠]
 *  dodge：玩家朝他攻擊時閃避的機率（一般敵人省略，用 enemyCombat.js 的 ENEMY_EVADE）
 *  poise：被近戰擊退／硬直的倍率（越小越難打斷）
 *  mods：武器隨機帶幾個配件 [最少, 最多]，'all' = 每個槽都裝（只抽裝得上的）；死亡時整把武器連配件掉落
 *  crit：遠程爆擊機率（套用爆擊倍率、看玩家的頭盔，且打不穿掩體）
 *  ap：用穿甲彈的機率（死亡時掉落）；ap5：穿甲彈裡是穿甲 5 的機率，其餘是穿甲 4
 *  attacks：在陣營表之外，額外看到就攻擊的陣營（例如賈許會打傭兵）
 *  wary：在陣營表之外，額外戒備的陣營
 *  hatedBy：看到他就會主動攻擊的陣營（陣營表之外，例如黑商對男爵）
 *  tunic：衣服顏色，省略時用陣營色（Boss 競技場的隊伍色）
 *  mods：武器裝幾個配件（[最少, 最多] 或 'all'）；modGrades：配件稀有度機率（mods.js 的 ENEMY_MOD_GRADES，預設 soldier）
 * 盔甲等級見 difficulty.js 的 gear，沒列的陣營用 armor.js 的 ENEMY_ARMOR，換成陣營自己的裝備見 factionArmor.js；死亡時盔甲一定掉落
 */
export const DORMANT_RANGE = 70;   // 離玩家這麼遠、還在巡邏的敵人暫停更新（公尺），地圖大、敵人多時省效能
const GAP_SPREAD_MUL = 2.2; // 高低差太大時的散佈倍率（敵人沒有爆擊，改成準度下降）
const GAP_SPREAD_ADD = 0.05;
export const NORMAL_MODE = gameMode(DEFAULT_MODE);
const WARN_TIME = 0.35;     // 出手前多久閃白光（秒）：提示玩家閃避
const AIM_LINE_LEAD = 0.3;  // 開火前顯示紅線的秒數
const QUICK_TURN = 14;       // 看到人馬上開火的槍手，轉身對準的速度（弧度／秒）
const FLEE_DIST = 14;       // 逃跑時一次往外跑多遠
const FLEE_CALM = 3;        // 看不到威脅多久後停止逃跑
const CORNERED_DIST = 2.5;  // 威脅追到這麼近就反擊
const SEARCH_TIME = [5, 8]; // 搜索與躲掩體時的警戒時間（秒）

// 一般敵人與傭兵使用玩家的基礎速度。Boss 與特殊遭遇的自訂配置仍可指定速度。
export const STANDARD_ENEMY_MOVEMENT = { speed: PLAYER.speed, run: PLAYER.sprint };

export const ENEMY_TYPES = {
  bandit: {
    name: '短兵', hp: 100, speed: 3.3, run: 5.0, weapons: [['dagger', 6], ['skinner', 3], ['stiletto', 2]],
    dmgMul: 0.8, view: 20, fov: Math.PI * 0.65, reaction: 0.6, windupMul: 2.2, attackGap: [0.5, 1.0],
    loot: 'bandit', mods: [0, 1], modGrades: 'bandit',
  },
  swordsman: {
    name: '長兵', hp: 100, speed: 3.0, run: 4.4, weapons: [['longsword', 6], ['saber', 3], ['greatsword', 1.5]],
    dmgMul: 0.55, view: 22, fov: Math.PI * 0.65, reaction: 0.55, windupMul: 2.0, attackGap: [0.6, 1.2],
    loot: 'merc', mods: [1, 2],
  },
  musketeer: {
    name: '火槍', hp: 100, speed: 2.8, run: 4.0, weapons: [['musket', 6], ['carbine', 3], ['rifle', 1.5]],
    dmgMul: 0.45, view: 28, fov: Math.PI * 0.6, reaction: 0.6, aimErr: 0.02, aimTime: 1.0, band: [10, 24],
    loot: 'merc', mods: [1, 2], crit: 0.2, ap: 0.25, ap5: 0.1,
  },
  crossbowman: {
    name: '弓弩', hp: 100, speed: 3.0, run: 4.4, weapons: [['crossbow', 6], ['repeater', 1.5]],
    dmgMul: 0.65, view: 26, fov: Math.PI * 0.6, reaction: 0.55, aimErr: 0.03, aimTime: 0.6, band: [8, 20],
    loot: 'merc', mods: [1, 2], crit: 0.15, ap: 0.25, ap5: 0.3,
  },
  captain: {
    name: '衛兵隊長', hp: 220, speed: 3.0, run: 4.2,
    // 長柄武器為主；約 1 成拿 4 級遠程武器（aimErr、aimTime、band、crit 給遠程用）
    weapons: [['spear', 5], ['poleaxe', 3], ['boarspear', 2], ['deerrifle', 0.3], ['lightrifle', 0.3], ['heavyxbow', 0.3], ['duelpistol', 0.3]],
    dmgMul: 0.6, view: 24, fov: Math.PI * 0.7, reaction: 0.4, windupMul: 1.7, attackGap: [0.5, 1.0], poise: 0.5,
    aimErr: 0.02, aimTime: 0.8, band: [10, 24], crit: 0.15,
    loot: 'captain', mods: 'all', modGrades: 'elite',
  },
};

/**
 * 敵人 AI 有限狀態機：
 *  patrol（巡邏）→ alert（發現，反應延遲）→ combat（交戰）→ search（搜索最後位置）→ patrol
 *  來彈警戒時先朝射擊方向查看，沒找到敵人就切到 cover（躲掩體）。
 *  flee（逃跑，只有拾荒者）→ patrol
 * 交戰行為依武器分成近戰與遠程兩套。
 * 目標（target）可以是玩家或其他陣營的敵人，見 hostileTo。
 */
const _flee = new THREE.Vector3();

/** 近戰武器的傷害倍率、前搖與出手間隔看武器：副武器欄的短兵用 bandit，其餘用 swordsman */
export function meleeHandling(id) {
  const { dmgMul, windupMul, attackGap } = ENEMY_TYPES[ITEMS[id].weapon.slot === 'side' ? 'bandit' : 'swordsman'];
  return { dmgMul, windupMul, attackGap };
}

/** 一般敵人的設定，套上地圖強度（data/difficulty.js）、陣營的武器池與這張地圖的裝備等級 */
export function enemyProfile(typeId, faction, { maxWeaponRarity = Infinity, ap, reaction, gear } = DEFAULT_DIFFICULTY) {
  const t = ENEMY_TYPES[typeId], pool = FACTION_WEAPONS[faction]?.[typeId] ?? t.weapons, own = gear?.[faction], captain = typeId === 'captain';
  const rarity = own ? (captain && own.captainWeapon) || own.weapon : maxWeaponRarity;
  const weapon = pickW(pool.filter(([id]) => ITEMS[id].rarity <= rarity));
  return {
    ...t, ...STANDARD_ENEMY_MOVEMENT,
    ...(!captain && ITEMS[weapon].weapon.kind === 'melee' && meleeHandling(weapon)),
    name: captain ? t.name : null, standard: true, skill: ENEMY_SKILL, weapon,
    ap: (t.ap ?? 0) * ap, reaction: t.reaction * reaction, reactionMul: reaction,
    ...(own && { armorTiers: captain ? [[own.captain, 1]] : own.tiers, masterArmor: captain ? own.master : 0 }),
  };
}

// 單發已經很重的武器，敵人不裝加傷配件，否則一箭就能打死沒穿盔甲的玩家
const NO_DAMAGE_MODS = ['windlassxbow'];

/** 敵人的武器：依 range 隨機裝上配件（刻印也算，但敵人不會施放）；grades 是 ENEMY_MOD_GRADES 的 key */
export function rollWeapon(id, range, grades = 'soldier') {
  const item = makeItem(id);
  if (!range) return item;
  const slots = shuffle([...weaponSlots(id)]);
  let n = range === 'all' ? slots.length : randInt(range[0], range[1]);
  for (const slot of slots) {
    if (n <= 0) break;
    const rarity = pickW(ENEMY_MOD_GRADES[grades]);
    const fits = (ids) => ids.filter((m) => modFits(m, id, slot) && !MODS[ITEMS[m].mod]?.noEnemy && !(NO_DAMAGE_MODS.includes(id) && MODS[ITEMS[m].mod]?.mul?.damage > 1));
    const opts = slot === 'engrave' ? fits(ENGRAVE_ITEM_IDS) : fits(MODS_BY_RARITY[rarity]);
    if (!opts.length) continue;
    (item.mods ||= {})[slot] = makeItem(pick(opts));
    n--;
  }
  return item;
}

/** 依權重抽一個 */
function pickW(list) {
  let r = Math.random() * list.reduce((s, e) => s + e[1], 0);
  for (const [v, w] of list) { r -= w; if (r <= 0) return v; }
  return list[0][0];
}

// 獵巫者依兵種抽盔甲時，有機會穿抗魔的法袍、頭環（隊長除外）
const WITCH_GEAR = { body: 0.25, head: 0.2 };

/** 指定裝備的盔甲：耐久是滿的，神工盔甲例外，隨機 50%～100% */
function wornArmor(id) {
  const it = makeItem(id);
  if (MASTER_ARMOR.includes(id)) it.dur = Math.round(ARMOR[id].dur * rand(0.5, 1));
  return it;
}

/** 抽到的盔甲：耐久隨機 50%～100% */
function usedArmor(id) {
  const it = makeItem(id);
  it.dur = Math.round(ARMOR[id].dur * rand(0.5, 1));
  return it;
}

/** 敵人的盔甲 [胸甲, 頭盔]：地圖訂了這個陣營的等級就照等級抽整套，否則依兵種抽 */
function rollArmor(typeId, faction, { masterArmor = 0, armorTiers }) {
  const table = ENEMY_ARMOR[typeId], tier = armorTiers && pickW(armorTiers);
  if (!armorTiers && !table) return [null, null];
  const master = Math.random() < masterArmor ? pick(MASTER_ARMOR) : null;
  return ['body', 'head'].map((slot, i) => {
    let id;
    if (armorTiers) id = tier ? factionPiece(faction, i, tier) : null;
    else {
      id = factionWear(faction, pickW(table[slot]));
      if (faction === 'witch' && typeId !== 'captain' && Math.random() < WITCH_GEAR[slot]) id = slot === 'body' ? 'armor_robe' : 'helm_circlet';
    }
    if (master && ARMOR[master].slot === slot) id = master;
    return id && usedArmor(id);
  });
}

export class Enemy {
  constructor(raid, typeId, pos, faction = 'raider', profile = enemyProfile(typeId, faction)) {
    this.raid = raid;
    this.handling = new HandlingSounds();
    this.typeId = typeId;
    this.t = profile;
    this.faction = faction;
    this.f = FACTIONS[faction];
    this.name = this.t.name ? `${this.f.name}・${this.t.name}` : this.f.name;
    this.grudge = new Set();  // 打過自己的對象：不論陣營關係都會攻擊
    this.target = null;       // 目前（或最後）交戰的對象
    this.threat = null;       // 拾荒者正在躲的對象
    this.watch = null;        // 正在戒備（盯著）的對象，見 FACTIONS 的 wary
    this.warnT = 0;           // 戒備對象待在 WARY_RANGE 內多久了
    this.watching = false;    // 這一格停下來盯人（舉起武器）
    this.held = false;        // 這一格扣著扳機等對方露頭（holdsFire），還沒要開火，不閃白光
    this.calmT = 0;
    this.pos = pos.clone();
    this.home = pos.clone();
    this.yaw = rand(-Math.PI, Math.PI);
    this.fitHp();
    this.fromPlayer = 0;      // 玩家總共造成多少傷害
    this.radius = 0.45;
    this.dead = false;
    this.state = 'patrol';
    this.followingSummoner = false;
    this.path = [];
    this.repathT = 0;
    this.idleT = rand(0.5, 3);
    this.lastKnown = new THREE.Vector3();
    this.alertT = 0;
    this.shotThreat = null;   // 觸發來彈警戒時的射擊位置
    this.lostT = 0;
    this.searchT = 0;
    this.searchPhase = 'go';
    this.strafeT = 0;
    this.strafeDir = 0;
    this.attackGap = 0;
    this.aimT = null;
    this.perceiveT = rand(0, 0.12);
    this.sees = false;
    this.flashT = 0;
    this.staggerT = 0;
    this.kbX = this.kbZ = 0;

    const weaponId = this.t.weapon ?? (this.t.weapons ? pickW(this.t.weapons) : null);
    const poor = faction === 'wanderer'; // 拾荒者的武器沒有配件，也不帶穿甲彈
    this.weapon = weaponId ? new Weapon(rollWeapon(weaponId, poor ? null : this.t.mods, this.t.modGrades)) : null;
    // 穿甲彈：多半是穿甲 4，少數是 5（穿甲 6 只有傭兵會帶）
    if (!poor && this.t.ap && this.weapon?.def.ammo && Math.random() < this.t.ap) {
      const pen = Math.random() < (this.t.ap5 ?? 0) ? 5 : 4;
      this.weapon.ammoId = AMMO_GROUPS[this.weapon.def.ammo].find((id) => ITEMS[id].ammo.pen === pen);
    }
    this.armor = this.t.armor ? this.t.armor.map((id) => id ? wornArmor(id) : null) : rollArmor(typeId, faction, this.t);
    this.refreshEquipmentStats();
    this.status = new StatusEffects(this);
    // 敵人冷卻 ×2（維持原本的難度）
    this.skill = this.t.skill ? new Skill(this.t.skill, 2) : null;

    this.mesh = this.makeModel();
    skipHiddenMatrices(this.mesh);
    this.aimAnim = 0;    // 舉槍程度（動畫用）
    this.guardAnim = 0;  // 近戰架刀程度（動畫用）
    this.restAnim = 0;   // 垂下武器程度（動畫用）
    this.recoilAnim = 0; // 開火後座（動畫用）
    this.animT0 = Math.random() * 10; // 呼吸擺動錯開
    // 身體與武器：被擋住時描紅色輪廓（之後加上的提示圖示、預警線不算）
    // 只畫出在玩家視野內的部分（之後加上的提示圖示、預警線不裁切）
    this.clip = makeVisClip(this.mesh, raid.vision);
    this.clip.outline(true);
    this.indicator = makeIndicator();
    this.mesh.add(this.indicator);
    this.statusMark = makeStatusMark();
    this.mesh.add(this.statusMark);
    this.buildAttackWarnings();
  }

  refreshEquipmentStats() {
    const w = this.weapon, tactics = WEAPON_TACTICS[w?.id];
    if (tactics || this.plainT || this.t.meleeTraits) { // 換了武器就換打法，換回一般武器時還原
      this.plainT ??= this.t;
      this.t = { ...this.plainT, ...tactics };
    }
    this.isMelee = !w || w.kind === 'melee';
    this.moveMul = armorMove(this.armor);
    const { meleeTraits: m } = this.t; // 鎮壓部隊拿近戰武器的人（data/raidEvents.js 的 ELITE）
    if (m && this.isMelee) Object.assign(this.t, { dodge: m.dodge, run: m.run / this.moveMul });
    // 視野：兵種的基礎視野＋瞄具加成＋頭盔
    this.view = this.t.view + (w ? Math.max(0, w.def.aimView - ITEMS[w.id].weapon.aimView) : 0) + armorView(this.armor);
  }

  buildAttackWarnings() {
    // 攻擊預警：近戰 = 地上的紅色範圍；遠程 = 紅色瞄準線，霰彈槍是扇形
    if (this.weapon && this.isMelee) {
      this.telegraphs = this.weapon.def.combo.map((step) => {
        const shape = makeMeleeShape(step, 0xff2020, 0.3);
        shape.visible = false;
        this.mesh.add(shape);
        return shape;
      });
    } else if (this.weapon) {
      this.aimFan = this.weapon.def.pellets > 1;
      this.aimLine = this.aimFan ? makeAimFan() : makeAimLine();
      (this.t.warnAll ? this.raid.scene : this.mesh).add(this.aimLine); // 遠處的狙擊手看不到人，紅線照樣要看得到
    }
  }

  setLootWeapon(item) {
    const u = this.mesh.userData;
    this.weapon = new Weapon(item);
    this.aimT = null;
    this.refreshEquipmentStats();
    if (u.weaponKey !== weaponLook(item).key) {
      unmergeChibi(this.mesh); // 先拆回零件，裁切清單才找得到舊武器
      this.clip.untrack(u.weaponMesh, u.arrow, ...Object.values(u.reloadProps ?? {}));
      setChibiWeapon(this.mesh, item);
      this.clip.track(u.weaponMesh, u.arrow, ...Object.values(u.reloadProps));
    }
    for (const warning of [...(this.telegraphs || []), this.aimLine].filter(Boolean)) {
      warning.removeFromParent();
      warning.geometry.dispose();
      warning.material.dispose();
    }
    this.telegraphs = this.aimLine = null;
    this.buildAttackWarnings();
  }

  setLootArmor(armor) {
    const u = this.mesh.userData;
    unmergeChibi(this.mesh);
    this.clip.untrack(u.armorGroup, u.headGear);
    this.armor = armor;
    setChibiArmor(this.mesh, armor);
    this.clip.track(u.armorGroup, u.headGear, u.hands.l.userData.fist, u.hands.r.userData.fist);
    this.refreshEquipmentStats();
  }

  /** 換背包（內容跟著走） */
  setPack(item) {
    const u = this.mesh.userData;
    this.pack = item;
    if ((u.packId ?? null) === (item?.id ?? null)) return; // 同款不用換模型，重複套裁切會讓著色器編譯失敗
    unmergeChibi(this.mesh);
    if (u.packMesh) this.clip.untrack(u.packMesh);
    setChibiPack(this.mesh, item?.id ?? null);
    if (u.packMesh) this.clip.track(u.packMesh);
  }

  /** 外觀要不要合併成骨架網格（chibiMerge.js）。Boss 有自己的活動零件，不合併 */
  get mergesModel() { return false; }

  get awarenessScale() { return this.field?.searching ? LOOT_AWARENESS : 1; }

  /** look 指定長相（makeChibi 的 skin、hair、hairStyle），不填隨機 */
  makeModel(look) {
    const mesh = makeChibi({ tunic: this.t.tunic ?? this.f.color, accent: this.t.tunic == null ? this.f.accent : undefined, faction: this.faction, captain: this.typeId === 'captain', badge: this.t.badge, feather: this.t.feather, hairStyle: pick(Object.keys(HAIR_STYLES)), ...look });
    setChibiArmor(mesh, this.armor);
    setChibiWeapon(mesh, this.weapon?.item ?? null);
    return mesh;
  }

  get invuln() { return !!(this.skill && this.skill.invuln); }
  get alive() { return !this.dead && !this.gone; } // gone：已經離場（Raid.withdraw）
  /** 拉弓進度 0～1（不是弓就是 0） */
  get drawK() { return this.weapon?.kind === 'bow' && this.aimT != null ? Math.min(1, this.aimT / this.aimDuration) : 0; }
  get aimDuration() { return (this.weapon?.kind === 'bow' ? this.weapon.def.draw : this.t.aimTime) * this.mode.pace; }
  /** 套用在自己身上的遊戲難度（gameModes.js）。Boss 不受影響，一般敵人與傭兵改讀這一局的 */
  get mode() { return NORMAL_MODE; }
  /** 正在出射穿掩體的攻擊（預警線是黃色） */
  get breaksCover() { return false; }
  /** 開火前多久亮紅線（秒） */
  get aimLineLead() { return AIM_LINE_LEAD; }
  /** 近戰前搖倍率 */
  get windupMul() { return (this.t.windupMul ?? 1) * this.mode.tempo; }
  /** 難度的血量倍率，Boss 也算；玩家召喚的不變弱 */
  get hpMul() { return this.summoner && this.summoner === this.raid.player ? 1 : this.raid.mode.hp; }
  /** 依 hpMul 重設血量上限，保留目前的血量比例。難度或敵我改變時再呼叫一次 */
  fitHp() {
    const share = this.maxHp ? this.hp / this.maxHp : 1;
    this.maxHp = Math.round(this.t.hp * this.hpMul);
    this.hp = this.maxHp * share;
  }
  /** 反應時間（秒） */
  get reaction() { return this.t.reaction * this.mode.pace; }

  /** 會不會攻擊 o：記仇的對象，或陣營表（加上兵種的 attacks）上會主動攻擊的對象 */
  hostileTo(o) {
    if (!o || o === this || !o.alive) return false;
    if (this.arenaSide != null) return !sameCombatSide(this, o); // Boss 競技場：其他隊伍一律是敵人
    if (this.truce?.lets(o)) return false; // 帶著據點的通行證（truce.js）
    if (this.spares?.(o) || (this.isBoss && o.spares?.(this))) return false; // 白渡鴉不找 Boss，Boss 也不理他
    if (this.ownSide != null) return !sameCombatSide(this, o);
    if (this.summoner) return this.canHit(o);
    if (this.grudge.has(o)) return true;
    const of = this.relationKey(o);
    return !sameCombatSide(this, o) && !!(this.f.attacks[of] || this.t.attacks?.[of] || o.t?.hatedBy?.[this.faction]);
  }

  /** 戒備 o：陣營表上戒備、還沒有敵對（記仇或任務目標會變成敵對） */
  waryOf(o) {
    if (!o || o === this || !o.alive || this.hostileTo(o) || sameCombatSide(this, o)) return false;
    if (this.group?.busy && this.pos.distanceTo(o.pos) > WARY_RANGE + 1) return false; // 趕路的隊伍只理會擋在眼前的人
    return !!(this.f.wary?.[this.relationKey(o)] || this.t.wary?.[this.relationKey(o)]);
  }

  /** 查陣營表用的鍵：玩家本身算傭兵陣營，但在 attacks／wary 裡另外用 'player' 查 */
  relationKey(o) { return o === this.raid.player || o.summoner === this.raid.player ? 'player' : factionOf(o); }

  /** 拾荒者會躲 o：o 會攻擊或戒備自己（玩家一律算） */
  fears(o) {
    if (!this.f.flees || !o.alive || this.hostileTo(o)) return false;
    return o.hostileTo ? o.hostileTo(this) || !!o.waryOf?.(this) : true;
  }

  /** 找視線內最近的敵對目標（目前的目標還看得到就不換）；拾荒者另外找威脅；沒有敵對目標時找戒備對象 */
  scan() {
    if (this.target && !this.target.alive) this.target = null;
    const actors = this.raid.actors;
    const view = this.view * this.awarenessScale * 1.15;
    const near = [];
    for (const o of actors) {
      if (o === this || !o.alive) continue;
      const d = Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z);
      if (d <= view && (this.hostileTo(o) || this.fears(o) || (d <= WARY_WATCH && this.waryOf(o)))) near.push([d, o]);
    }
    near.sort((a, b) => a[0] - b[0]);
    let foe = null, threat = null, watch = null;
    if (this.target && this.hostileTo(this.target) && this.canSee(this.target)) foe = this.target;
    for (const [, o] of near) {
      if (foe && (threat || !this.f.flees)) break;
      const kind = this.hostileTo(o) ? 'foe' : this.fears(o) ? 'threat' : 'watch';
      if (kind === 'foe' ? foe : kind === 'threat' ? threat : watch || foe || this.isBoss) continue;
      if (!this.canSee(o)) continue;
      if (kind === 'foe') foe = o; else if (kind === 'threat') threat = o; else watch = o;
    }
    if (foe) this.target = foe;
    this.sees = !!foe;
    this.threat = threat;
    this.watch = foe ? null : watch;
    if (!this.watch) this.warnT = 0;
  }

  /**
   * 戒備：盯著戒備對象、舉起武器，被靠進 WARY_RANGE 就往後退；對方在 WARY_RANGE 內待滿 WARY_WARN 秒就記仇開打。
   * 回傳 true = 這一格只做戒備（停下巡邏）。傭兵照小隊路線走，只計算警告時間。
   */
  doWatch(dt) {
    const o = this.watch;
    if (!o.alive) { this.watch = null; this.warnT = 0; return false; }
    const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < WARY_RANGE) {
      this.warnT += dt;
      if (this.warnT >= WARY_WARN) {
        this.provokedBy(o);
        this.watch = null;
        this.warnT = 0;
        this.target = o;
        this.sees = true;
        this.lastKnown.copy(o.pos);
        this.path = [];
        this.enterCombat();
        return true;
      }
    } else this.warnT = 0;
    if (this.squad) return false;
    this.field?.stop();
    this.path = [];
    this.watching = true;
    const yaw = Math.atan2(dx, dz);
    this.face(yaw, dt, 5);
    if (d < WARY_RANGE + 1.5) {
      const sp = this.t.speed * 0.5 * dt;
      this.raid.world.move(this.pos, -Math.sin(yaw) * sp, -Math.cos(yaw) * sp, this.radius);
    }
    return true;
  }

  update(dt) {
    if (this.dead) return;
    this.running = false;
    this.watching = false;
    this.held = false;
    this.status.update(dt);
    if (this.dead) return;
    const p = this.raid.player;
    if (!this.alwaysActive && !this.squad && this.state === 'patrol' && Math.hypot(p.pos.x - this.pos.x, p.pos.z - this.pos.z) > Math.max(DORMANT_RANGE, this.view * 1.15) &&
      !this.raid.nearbyMercenary(this.pos, this.view * 1.15)) return;
    if (this.target && !this.target.alive) { this.target = null; this.sees = false; }
    this.tickBody(dt);

    this.perceiveT -= dt;
    if (this.perceiveT <= 0) {
      this.perceiveT = this.t.perceiveInterval ?? 0.12;
      this.scan();
    }
    const tg = this.target;
    if (this.followingSummoner && (this.sees || (this.state !== 'patrol' && this.state !== 'search'))) {
      this.followingSummoner = false;
      this.path = [];
    }

    if (this.tickBusy(dt)) return;

    const walkX = this.pos.x, walkZ = this.pos.z;
    if (this.state !== 'alert' && this.state !== 'cover') this.shotThreat = null;
    if (this.avoid?.(dt)) { // 躲開攻擊優先於其他行動（奧托的熟人）
      this.syncMesh(dt, this.pos.x - walkX, this.pos.z - walkZ);
      return;
    }
    // 拾荒者：沒有要反擊的對象時，看到威脅就逃
    if (this.threat && !this.sees && !this.shotThreat && this.state !== 'combat' && this.state !== 'flee') this.enterFlee();
    // 戒備：巡邏或搜索中看到戒備對象
    if (this.watch && !this.sees && (this.state === 'patrol' || this.state === 'search') && this.doWatch(dt)) {
      this.syncMesh(dt, this.pos.x - walkX, this.pos.z - walkZ);
      return;
    }
    if (this.field?.update(dt)) {
      this.syncMesh(dt, this.pos.x - walkX, this.pos.z - walkZ);
      return;
    }
    switch (this.state) {
      case 'patrol':
        if (this.summoner && !this.leader && !this.sees) this.followSummoner(dt);
        else this.doPatrol(dt);
        if (this.sees) {
          const d = this.pos.distanceTo(tg.pos);
          this.state = 'alert';
          this.alertT = this.reaction * (0.5 + d / this.view);
          this.lastKnown.copy(tg.pos);
          this.path = [];
        }
        break;
      case 'alert': {
        const lookYaw = this.yawTo(this.shotThreat && this.sees ? tg.pos : this.shotThreat ?? this.lastKnown);
        this.face(lookYaw, dt, 5);
        if (this.sees) this.lastKnown.copy(tg.pos);
        this.alertT -= dt;
        if (this.alertT > 0) break;
        if (this.shotThreat && !this.sees) {
          if (Math.abs(angleDiff(this.yaw, lookYaw)) > 1e-5) break;
          this.scan();
          if (this.state !== 'alert') break;
          if (!this.sees) {
            this.state = 'cover';
            this.path = this.raid.world.findCoverPath(this.pos, this.shotThreat, this.radius, this.view) ?? [];
            this.searchT = rand(...SEARCH_TIME);
            break;
          }
        }
        if (this.sees) {
          this.lastKnown.copy(this.target.pos);
          this.shotThreat = null;
          this.enterCombat();
        } else this.enterSearch(this.lastKnown);
        break;
      }
      case 'cover':
        if (this.sees) {
          this.shotThreat = null;
          this.path = [];
          this.lastKnown.copy(tg.pos);
          this.enterCombat();
        } else if ((this.searchT -= dt) <= 0) {
          this.shotThreat = null;
          this.path = [];
          this.state = 'patrol';
        } else if (this.path.length) {
          this.followPath(dt, this.t.run, this.path.length === 1 ? 0.05 : undefined);
        } else this.face(this.yawTo(this.shotThreat), dt, 5);
        break;
      case 'combat':
        this.doCombat(dt);
        break;
      case 'search':
        if (this.summoner && !this.leader && !this.sees) {
          this.state = 'patrol';
          this.followSummoner(dt);
        } else this.doSearch(dt);
        if (this.sees) {
          this.state = 'alert';
          this.alertT = 0.25 * (this.t.reactionMul ?? 1) * this.mode.pace;
          this.lastKnown.copy(tg.pos);
        }
        break;
      case 'flee':
        this.doFlee(dt);
        break;
    }
    this.syncMesh(dt, this.pos.x - walkX, this.pos.z - walkZ);
  }

  /** 武器、受擊閃光與擊退 */
  tickBody(dt) {
    const w = this.weapon;
    if (w?.update(dt) === 'reloaded') w.finishReload();
    if (w?.usesMag && w.mag <= 0 && !w.reloading && this.t.autoReload !== false && !this.field?.heal && !this.field?.searching) w.startReload(1.2);
    this.flashT = Math.max(0, this.flashT - dt);
    const blocked = stepKnock(this, this.raid.world, dt);
    // 破門重砸：被打退的途中撞上東西就暈眩
    if (this.slam && blocked) this.raid.slamStun(this, this.slam.stun);
    if (this.slam && (blocked || (this.slam.t -= dt) <= 0)) this.slam = null;
  }

  /** 位移技能或硬直占用這一格時回傳 true */
  tickBusy(dt) {
    // 位移技能進行中：只移動，不做其他事
    if (this.skill) {
      const was = this.skill.moving;
      this.skill.update(dt, this.pos, this.raid.world, this.radius);
      if (was && Math.random() < 0.4) this.raid.effects.dust(this.pos);
      if (this.skill.active) {
        this.syncMesh(dt);
        return true;
      }
    }

    // 硬直：什麼都不能做
    if (this.staggerT > 0) {
      this.staggerT -= dt;
      this.syncMesh(dt);
      return true;
    }
    return false;
  }

  /** 平時（沒有警戒任何人）：可以搜刮、支援同伴，也會被背刺 */
  get resting() { return this.state === 'patrol'; }
  /** 正在應戰時不受視野角度限制 */
  get wideView() { return this.state === 'combat' || this.state === 'flee'; }
  /** 頭上的提示圖示 */
  get mood() {
    return this.state === 'combat' ? 'combat'
      : this.state === 'alert' || this.state === 'cover' || this.state === 'flee' ? 'alert' : this.state === 'search' ? 'search' : null;
  }

  /** 舉起遠程武器，否則放在腰間 */
  get raisesWeapon() { return this.aimT != null || !!this.watching || (this.state === 'combat' && this.sees); }
  /** 走路時放鬆地扛著或垂著武器 */
  get relaxed() { return (this.state === 'patrol' || this.state === 'idle') && !this.watching && !this.summoner; }
  /** 拿近戰武器時擺出架刀姿勢 */
  get guardsBlade() { return false; }
  /** 站著時把武器垂下 */
  get restsWeapon() { return false; }

  canSee(o) {
    if (!o.alive) return false;
    const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const view = this.view * this.awarenessScale * (o.sprinting ? 1.15 : 1);
    if (d > view) return false;
    if (!this.wideView && d > 3) {
      if (Math.abs(angleDiff(this.yaw, Math.atan2(dx, dz))) > this.t.fov / 2) return false;
    }
    return this.raid.world.visibleBodyHeight(this.pos, o.mesh.position, o.mesh.scale.y, true) != null;
  }

  yawTo(v) { return Math.atan2(v.x - this.pos.x, v.z - this.pos.z); }
  face(target, dt, rate) { this.yaw = turnToward(this.yaw, target, rate * dt); }

  enterCombat() {
    if (this.state !== 'combat') this.attackGap = rand(0.2, 0.6);
    this.state = 'combat';
    this.lostT = 0;
    this.raid.alertNearby(this);
  }

  enterSearch(pos, reached = false) {
    this.field?.stop();
    this.state = 'search';
    this.shotThreat = null;
    this.lastKnown.copy(pos);
    this.searchPhase = reached ? 'look' : 'go';
    this.searchT = rand(...SEARCH_TIME);
    this.path = [];
    this.repathT = 0;
    this.idleT = 0;
    this.aimT = null;
  }

  /** 聽到聲音就去查看；拾荒者不會靠近聲音 */
  hear(pos) {
    if (this.dead || this.f.flees || this.state === 'combat' || this.state === 'alert' || this.state === 'cover' || this.state === 'flee') return;
    this.enterSearch(pos);
  }

  get canReactToShot() {
    return this.alive && !this.squad?.withdrawing && (this.state === 'patrol' || this.state === 'search');
  }

  reactToShot(from) {
    if (!this.canReactToShot) return;
    this.field?.stop();
    this.shotThreat = new THREE.Vector3().copy(from);
    this.path = [];
    this.aimT = null;
    this.alertT = this.reaction;
    this.state = 'alert';
  }

  enterFlee() {
    this.field?.stop();
    this.state = 'flee';
    this.calmT = FLEE_CALM;
    this.path = [];
    this.repathT = 0;
    this.aimT = null;
  }

  /** 被 attacker 打或逼到：記仇，之後會反擊 */
  provokedBy(attacker) {
    if (!attacker || attacker === this || !attacker.alive || sameCombatSide(this, attacker) || this.truce?.lets(attacker)) return;
    this.grudge.add(attacker);
  }

  /** 正在交戰的對象朝這個方向攻擊時：會翻滾的敵人有機率閃開 */
  onAttack(attacker, origin, yaw) {
    if (this.dead || !this.skill || !this.skill.def.iframes || !this.skill.ready || this.staggerT > 0) return;
    if (this.state !== 'combat' || !this.sees || this.target !== attacker || this.weapon.melee) return;
    const dx = this.pos.x - origin.x, dz = this.pos.z - origin.z;
    const d = Math.hypot(dx, dz);
    if (d > 20 || Math.abs(angleDiff(yaw, Math.atan2(dx, dz))) > 0.3) return;
    if (Math.random() > this.t.dodge) return;
    const side = Math.random() < 0.5 ? 1 : -1;
    this.startDodge(Math.atan2(dx, dz) + (Math.PI / 2) * side);
  }

  startDodge(angle) { return this.skill.start(Math.sin(angle), Math.cos(angle)); }

  /** 被近戰打中：中斷攻擊、短暫無法行動 */
  stagger(time) {
    if (this.dead) return;
    this.field?.stop();
    this.staggerT = Math.max(this.staggerT, time * (this.t.poise ?? 1));
    if (this.weapon) {
      this.weapon.melee = null;
      this.weapon.burstLeft = 0;
    }
    this.aimT = null;
    this.path = [];
  }

  /** opts.dot：持續傷害（流血等），翻滾無敵擋不掉；一樣會讓敵人察覺來源 */
  damage(amount, attacker = null, opts = {}) {
    if (this.dead || (this.invuln && !opts.dot)) return;
    this.truce?.struck(attacker);
    if (attacker === this.raid.player) this.fromPlayer += Math.min(amount, this.hp);
    this.hp -= amount;
    this.flashT = opts.dot ? 0.06 : 0.12;
    if (this.hp <= 0) { this.raid.onEnemyKilled(this, attacker, opts.attackFrom, opts.dot ? 'dot' : opts.cause); return; }
    if (!opts.dot) this.field?.stop();
    this.onAttacked(attacker, false, !!opts.dot);
  }

  /**
   * 被 attacker 攻擊（有沒有造成傷害都算，blocked = 被掩體擋下）：記仇、轉向、進入交戰。
   * 被不相干的人誤傷（對方的目標不是自己，例如流彈）：被掩體擋下不理會；
   * 受傷時 STRAY_PROVOKE 機率附近同陣營一起記仇，否則只有自己記仇。玩家打的一律連坐。
   */
  onAttacked(attacker, blocked = false) {
    if (this.dead) return;
    if (!attacker || !attacker.alive || sameCombatSide(this, attacker)) return;
    this.truce?.struck(attacker);
    if (!this.hostileTo(attacker)) {
      const stray = attacker !== this.raid.player && attacker.target !== this;
      if (stray && blocked) return;
      // 原本不敵對的對象打過來：自己與附近同陣營一起記仇反擊
      if (!stray || Math.random() < STRAY_PROVOKE) this.raid.provoke(this, attacker);
      else this.provokedBy(attacker);
    }
    if (blocked && this.shotThreat && (this.state === 'alert' || this.state === 'cover')) return;
    this.field?.stop();
    // 正在打別人且還看得到，就不轉移目標
    if (!this.sees || !this.target || this.target === attacker) {
      this.target = attacker;
      this.lastKnown.copy(attacker.pos);
      if (this.weapon && !this.weapon.melee && this.aimT == null) this.yaw = this.yawTo(this.lastKnown);
    }
    this.enterCombat();
  }

  doPatrol(dt) {
    if (this.marching) { this.followMarch(dt); return; }
    if (this.path.length) { this.followPath(dt, this.t.speed * 0.55); return; }
    this.idleT -= dt;
    if (this.idleT <= 0) {
      this.idleT = rand(1.5, 4.5);
      const tgt = this.raid.world.randomFloorNear(this.home, 10);
      if (tgt) this.path = this.raid.world.findPath(this.pos, tgt) || [];
    } else {
      this.yaw += Math.sin(this.raid.elapsed * 0.8 + this.home.x) * dt * 0.6;
    }
  }

  /** 押送中不理會離車隊太遠的人，免得被路過的敵人引走；玩家除外 */
  outsideMarch(o) {
    if (!this.marching || o === this.raid.player) return false;
    const { rally } = this.marching;
    return Math.hypot(o.pos.x - rally.x, o.pos.z - rally.z) > CONVOY.leash;
  }

  /** 跟著行軍隊伍走的 Boss 與手下（marchGroup.js）：手下站在隊形裡，Boss 走在集合點附近 */
  followMarch(dt) {
    if (this.marching.followers.includes(this)) {
      const to = this.marching.slotOf(this), off = Math.hypot(to.x - this.pos.x, to.z - this.pos.z);
      if (off > (this.path.length ? 0.9 : 2)) this.chase(dt, to, off > 14 ? this.t.run : this.t.speed * (off > 6 ? 1 : off > 3 ? 0.75 : 0.5));
      else { this.path = []; this.face(this.marching.heading, dt, 2); }
      return;
    }
    const { rally } = this.marching, d = this.pos.distanceTo(rally);
    if (d > (this.path.length ? 2.2 : 3.6)) this.chase(dt, rally, d > 12 ? this.t.run : this.t.speed);
    else this.path = [];
  }

  followSummoner(dt) {
    const from = this.summoner.pos;
    const stop = this.radius + this.summoner.radius + SUMMON_FOLLOW_GAP;
    const distance = this.pos.distanceTo(from);
    this.followingSummoner = distance > stop + (this.followingSummoner ? 0 : SUMMON_FOLLOW_BUFFER);
    if (this.followingSummoner) this.chase(dt, from, this.t.run);
    else this.path = [];
  }

  doCombat(dt) {
    const p = this.target;
    // 揮砍到一半要打完
    if (this.weapon.melee) { this.meleeAttacking(dt); return; }
    if (!this.sees || !p) {
      this.aimT = null;
      this.lostT += dt;
      const arrived = this.chase(dt, this.lastKnown, this.t.run);
      if (arrived || this.lostT > 8) this.enterSearch(this.lastKnown, true);
      return;
    }
    this.lastKnown.copy(p.pos);
    this.lostT = 0;
    const d = this.pos.distanceTo(p.pos);
    const desired = this.yawTo(p.pos);
    if (this.isMelee) this.meleeCombat(dt, d, desired);
    else this.rangedCombat(dt, d, desired);
  }

  // ---------- 近戰 ----------
  meleeCombat(dt, d, desired) {
    const w = this.weapon;
    this.face(desired, dt, 7);
    this.attackGap -= dt;
    const reach = w.def.combo[0].range + 0.3;
    if (this.outOfReach(d, reach * 0.85)) {
      this.chase(dt, this.target.pos, this.t.run);
    } else {
      this.path = [];
      if (this.attackGap <= 0 && Math.abs(angleDiff(this.yaw, desired)) < 0.4) w.startMelee(false);
    }
  }

  meleeAttacking(dt) {
    const w = this.weapon;
    const pose = w.meleePose(this.windupMul);
    // 前搖時慢慢轉向，玩家可以繞開或翻滾
    if (pose?.phase === 'windup') {
      if (this.target) this.face(this.yawTo(this.target.pos), dt, this.windupTurn(pose.windup - w.melee.t));
      this.raid.warnOfMelee(this, pose.s, pose.windup - w.melee.t, w.melee);
      this.raid.meleeSwing(this, pose.s, pose.windup - w.melee.t);
    }
    // 敵人收刀要整段做完才接下一段，留給玩家反擊的空檔
    const ev = w.updateMelee(dt, this.windupMul, false);
    if (ev && ev.lunge) this.raid.meleeLunge(this, false, this.yaw, ev.lunge);
    if (ev && ev.strike) {
      this.raid.meleeStrike(this, false, ev.strike, this.yaw, this.t.dmgMul, 1, w.def.noise, ev.step);
      this.onStruck();
      // 有機率接下一段連擊
      if (w.melee && ev.step < w.def.combo.length - 1 && Math.random() < 0.4) w.melee.queued = true;
    }
    if (!w.melee) this.attackGap = rand(...this.t.attackGap) * this.mode.tempo;
  }

  /** 近戰前搖時的轉速（弧度／秒），left 是離出刀還有幾秒 */
  windupTurn() { return 2.5; }

  // ---------- 遠程 ----------
  rangedCombat(dt, d, desired) {
    const w = this.weapon;
    const { near, far, reach, speed } = this.fireBand();
    this.push = null;
    if (this.aimT != null) {
      // 瞄準中：站定、慢慢追蹤，玩家橫移可以躲開
      this.face(desired, dt, this.quick ? QUICK_TURN : 2.2);
      if (this.holdsFire(dt)) return;
      this.aimT += dt;
      if (this.aimT >= this.aimDuration) { this.fire(); this.aimT = null; this.attackGap = rand(0.3, 0.8); }
      return;
    }
    this.face(desired, dt, 6);
    // 目標躲在掩體後（中間的掩體離自己超過一格）：射不穿，留在原地等他露頭，或逼近、繞過去找射擊位置
    const tp = this.target.pos;
    // 正在繞側面的人不為了露頭停下來，由留在原地的人抓
    const { world } = this.raid;
    let covered = this.flankT > 0 ? world.coverBetween(this.pos.x, this.pos.z, tp.x, tp.z) : !this.raid.canShoot(this.pos, this.target);
    if (covered && d >= near && d <= reach && this.lurks(dt, desired)) return;
    // 從牆角只看得到對方半個身子、彈道會打到牆：一樣要換位置
    if (this.ambushes) covered ||= !world.hasLOS(this.pos.x, this.pos.z, tp.x, tp.z, this.pos.y, tp.y);
    const range = this.rangeMove(d, near, far);
    if (range > 0 || covered) {
      const flank = covered && this.ambushes, goal = flank ? this.flankSpot(near, far) : tp;
      // 視線斷了還會繼續走完（enemyStates.js 的 pressOn）；走向對方的，進到射程內就停
      if (this.ambushes && !this.holding) this.push = { pos: goal.clone(), stop: flank ? 0 : far * HOLD.far, until: this.raid.elapsed + AMBUSH.push };
      this.chase(dt, goal, speed);
    } else if (range < 0) {
      // 太近就後退拉開距離
      const sp = this.t.speed * this.moveMul * 0.8 * dt;
      this.sidle(desired + Math.PI, sp);
      this.path = [];
    } else {
      this.strafeT -= dt;
      if (this.strafeT <= 0) { this.strafeT = rand(0.8, 1.8); this.strafeDir = pick([-1, 0, 1]); }
      if (this.strafeDir) {
        const a = desired + (Math.PI / 2) * this.strafeDir;
        const sp = this.t.speed * this.moveMul * 0.6 * dt;
        if (!this.sidle(a, sp)) this.strafeDir = 0;
      }
      this.path = [];
    }
    this.attackGap -= dt;
    if (this.attackGap <= 0 && !covered && w.ready() && d <= reach && (this.quick || Math.abs(angleDiff(this.yaw, desired)) < 0.3) && this.clearShot()) {
      this.aimT = 0;
      this.shotEvasionChecks = null;
    }
  }

  /** 交戰中橫移、後退一步。Boss 以外的人不會自己走進牆角後面：前方或實際走到的地方（可能沿牆滑開）看不到或打不到目標就不走，回傳 false */
  sidle(yaw, step) {
    const { world } = this.raid, { pos } = this, to = this.target.pos, sin = Math.sin(yaw), cos = Math.cos(yaw);
    const clear = (x, z) => world.hasLOS(x, z, to.x, to.z, pos.y, to.y) && world.visibleBodyHeight({ x, y: pos.y, z }, to, 1, true) != null;
    const guards = !this.isBoss && clear(pos.x, pos.z); // 本來就被擋住的照走
    if (guards && !clear(pos.x + sin * AMBUSH.edge, pos.z + cos * AMBUSH.edge)) return false;
    const from = guards && pos.clone();
    world.move(pos, sin * step, cos * step, this.radius);
    if (!guards || clear(pos.x, pos.z)) return true;
    pos.copy(from);
    return false;
  }

  // ---------- 對付躲在矮掩體後的人（AMBUSH）----------
  /** 會不會等人露頭、繞側面；Boss 用自己的打法 */
  get ambushes() { return false; }

  /** 還沒瞄準時：決定留下來等還是繞過去。回傳 true = 留在原地 */
  lurks(dt, desired) {
    if (!this.ambushes || !this.raid.world.lowCoverBetween(this.pos, this.target.pos)) return false;
    if (this.flankT > 0 && !this.holding) { this.flankT -= dt; return false; }
    if (!(this.lurkT > 0)) {
      if (!this.holding && Math.random() >= AMBUSH.share) { this.flankT = rand(...AMBUSH.flank); return false; }
      this.lurkT = rand(...AMBUSH.wait);
    }
    this.path = [];
    this.attackGap -= dt;
    if (this.attackGap <= 0 && this.weapon.ready() && Math.abs(angleDiff(this.yaw, desired)) < 0.3 && this.clearShot()) {
      this.aimT = 0;
      this.shotEvasionChecks = null;
    }
    return true;
  }

  /** 瞄準中：對方躲著就扣住這一發，露頭後 AMBUSH.react 秒開火。等太久就放棄，改繞側面 */
  holdsFire(dt) {
    if (!(this.lurkT > 0) || this.raid.isExposed(this.target) || !this.raid.world.lowCoverBetween(this.pos, this.target.pos)) return false;
    this.lurkT -= dt;
    this.held = true;
    this.aimT = Math.min(this.aimT + dt, Math.max(0, this.aimDuration - AMBUSH.react * this.mode.pace));
    if (this.lurkT <= 0) { this.aimT = null; this.flankT = rand(...AMBUSH.flank); }
    return true;
  }

  /** 對方側面打得到他的最近位置；對方沒換地方時，去過的不再去，免得在兩處之間來回。找不到就直接走過去 */
  flankSpot(near, far) {
    const { raid: { world, elapsed }, target: { pos: to }, pos } = this;
    const last = this.flank, same = last?.to.distanceTo(to) < 2;
    if (same && elapsed < last.until && last.pos.distanceTo(pos) > 0.6) return last.pos;
    const tried = same ? [...last.tried, last.pos] : [];
    const from = Math.atan2(pos.x - to.x, pos.z - to.z), d = Math.max(near, Math.min(far, pos.distanceTo(to)));
    let best = to, bestD = Infinity;
    for (const r of [d, Math.max(near, d * 0.7)]) for (const a of AMBUSH.angles) for (const side of [-a, a]) {
      const [x, z] = world.toCell(to.x + Math.sin(from + side) * r, to.z + Math.cos(from + side) * r);
      if (world.isSolid(x, z)) continue;
      const p = world.cellCenter(x, z), walk = p.distanceTo(pos);
      if (walk >= bestD || tried.some((q) => q.distanceTo(p) < AMBUSH.apart) || world.bigGap(p.y, to.y) || !world.hasLOS(p.x, p.z, to.x, to.z, p.y, to.y) || world.coverBetween(p.x, p.z, to.x, to.z)) continue;
      best = p; bestD = walk;
    }
    this.flank = { pos: best.clone(), to: same ? last.to : to.clone(), tried, until: elapsed + AMBUSH.push };
    return this.flank.pos;
  }

  /** 遠程的交戰距離：near～far 之間停下，reach 內才開火，speed 是逼近的速度 */
  fireBand() {
    const { range } = this.weapon.def, far = Math.min(this.t.band[1], range);
    return { near: Math.min(this.t.band[0], far * 0.8), far, reach: range, speed: this.t.speed };
  }

  /** 刀要不要再靠近 */
  outOfReach(d, reach) { return d > reach; }
  /** 槍要前進（1）、後退（-1）還是留在原地（0） */
  rangeMove(d, near, far) { return d > far ? 1 : d < near ? -1 : 0; }
  /** 剛打出一次攻擊 */
  onStruck() {}

  /** 開火前的額外檢查，子類別可改成避免誤傷 */
  clearShot() { return true; }
  /** 和目標之間的射線上沒有不該打的第三方 */
  noBystander() {
    const { pos, target } = this;
    const dx = target.pos.x - pos.x, dz = target.pos.z - pos.z, d = Math.hypot(dx, dz) || 1;
    return !this.raid.actors.some((o) => {
      if (o === this || o === target || !o.alive || sameCombatSide(this, o) || this.hostileTo(o)) return false;
      const ox = o.pos.x - pos.x, oz = o.pos.z - pos.z;
      const along = (ox * dx + oz * dz) / d;
      return along > 0 && along < d && Math.abs(ox * dz - oz * dx) / d < 0.7;
    });
  }

  /** 現在開火的散佈（弧度），彈丸最多偏這麼多 */
  get shotSpread() {
    const w = this.weapon;
    const spread = w.spread + (this.isBoss ? 0 : w.bloom * AIM_MUL) + (this.t.aimErr || 0) * this.mode.error; // 敵人都是瞄準後開火；Boss 不受射擊擴散影響
    return this.target && this.raid.world.bigGap(this.pos.y, this.target.pos.y) ? spread * GAP_SPREAD_MUL + GAP_SPREAD_ADD : spread;
  }

  fire(muzzle = muzzleOf(this.pos, this.yaw), shot = this.weapon.shot) {
    const w = this.weapon;
    if (w.kind === 'bow') w.draw = w.def.draw;
    const spread = this.shotSpread;
    w.fire();
    this.recoilAnim = 1;
    // 爆擊：這一發打中目標就套用爆擊倍率、看頭盔
    const crit = this.t.crit && Math.random() < this.t.crit ? this.target : null;
    if (w.kind === 'gun') this.raid.fireHitscan(this, false, muzzle, this.yaw, spread, shot, this.t.dmgMul, crit);
    else this.raid.fireProjectile(this, false, muzzle, this.yaw, spread, {
      damage: (shot.damage ?? shot.dmgMax) * this.t.dmgMul, pen: shot.pen, speed: shot.speed ?? shot.speedMax,
      range: shot.range, type: w.kind === 'bow' ? 'arrow' : 'bolt', noise: shot.noise, crit, smash: shot.smash,
    });
    w.draw = 0;
  }

  // ---------- 逃跑（拾荒者）----------
  doFlee(dt) {
    // 出現要反擊的對象（記仇）：改成交戰
    if (this.sees) { this.lastKnown.copy(this.target.pos); this.enterCombat(); return; }
    const th = this.threat;
    if (th) {
      this.calmT = FLEE_CALM;
      // 被追上：反擊
      if (Math.hypot(th.pos.x - this.pos.x, th.pos.z - this.pos.z) < CORNERED_DIST) { this.cornered(th); return; }
    } else if ((this.calmT -= dt) <= 0) {
      // 安全了：就地重新開始巡邏，不走回危險的地方
      this.state = 'patrol';
      this.home.copy(this.pos);
      this.path = [];
      this.idleT = rand(1, 3);
      return;
    }
    this.repathT -= dt;
    if ((this.repathT <= 0 || !this.path.length) && th) {
      this.repathT = 0.8;
      let dx = this.pos.x - th.pos.x, dz = this.pos.z - th.pos.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l; dz /= l;
      const w = this.raid.world;
      // 往遠離威脅的方向找落腳點，走不通就往兩側偏
      this.path = [];
      for (const off of [0, 0.7, -0.7, 1.4, -1.4]) {
        const a = Math.atan2(dx, dz) + off;
        _flee.set(this.pos.x + Math.sin(a) * FLEE_DIST, this.pos.y, this.pos.z + Math.cos(a) * FLEE_DIST);
        const tgt = w.randomFloorNear(_flee, 4);
        const path = tgt && w.findPath(this.pos, tgt);
        if (path && path.length) { this.path = path; break; }
      }
      // 無路可逃：反擊
      if (!this.path.length) { this.cornered(th); return; }
    }
    this.followPath(dt, this.t.run);
  }

  cornered(th) {
    this.raid.provoke(this, th);
    this.target = th;
    this.sees = true;
    this.lastKnown.copy(th.pos);
    this.path = [];
    this.enterCombat();
  }

  // ---------- 搜索與移動 ----------
  doSearch(dt) {
    if (this.searchPhase === 'go') {
      if (this.chase(dt, this.lastKnown, this.t.speed * 1.1)) this.searchPhase = 'look';
      return;
    }
    this.searchT -= dt;
    if (this.path.length) this.followPath(dt, this.t.speed * 0.8);
    else {
      this.idleT -= dt;
      this.yaw += dt * 1.5;
      if (this.idleT <= 0) {
        this.idleT = rand(0.8, 1.6);
        const tgt = this.raid.world.randomFloorNear(this.lastKnown, 6);
        if (tgt) this.path = this.raid.world.findPath(this.pos, tgt) || [];
      }
    }
    if (this.searchT <= 0) { this.state = 'patrol'; this.path = []; this.idleT = rand(1, 3); }
  }

  /** 走向 target。能直走就直走，要繞路的排隊計算。回傳 true = 到了，或沒有路 */
  chase(dt, target, speed) {
    const { paths, world, elapsed } = this.raid;
    this.chaseAt = elapsed;
    this.repathT -= dt;
    if (this.noWay) {
      this.noWay = false;
      if (!this.path.length) return true;
    }
    if ((this.repathT <= 0 || !this.path.length) && !paths.pending(this)) {
      this.repathT = rand(0.35, 0.55); // 錯開重新尋路的時間，避免多個敵人擠在同一幀
      const straight = world.straightPath(this.pos, target);
      if (straight) this.path = straight;
      else {
        const queued = paths.request(this, this.pos, target, 0.45, (path, reached) => {
          if (this.dead || this.raid.elapsed - this.chaseAt > 0.1) return; // 已經改做別的事
          this.path = path ?? [];
          this.noWay = !this.path.length;
          if (!reached) this.repathT = rand(1.2, 1.8); // 太遠或走不到：先走算好的這段，不用一直重算
        }, null, PATH_NODE_LIMIT);
        if (!queued && !this.path.length) return true;
      }
    }
    return !!this.path.length && this.followPath(dt, speed);
  }

  followPath(dt, speed, arrival = 0.35) {
    if (!this.path.length) return true;
    const t = this.path[0];
    const dx = t.x - this.pos.x, dz = t.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < arrival) {
      this.path.shift();
      return this.path.length === 0;
    }
    this.stepAlong(dx / d, dz / d, Math.min(d, speed * this.moveMul * dt));
    this.running = speed === this.t.run;
    if (!(this.state === 'combat' && this.sees)) this.face(Math.atan2(dx, dz), dt, 7);
    return false;
  }

  /** 記錄 target 遠離自己的速度（公尺／秒，短時間平均）。近戰追擊時每幀呼叫。 */
  trackRetreat(dt, target) {
    const { x, z } = target.pos, now = this.raid.elapsed, last = this.retreat, yaw = this.yawTo(target.pos);
    // 換了對手或中斷過（例如剛揮完一招）就重新估計
    const fresh = last?.target !== target || now - last.at > 0.1;
    const away = fresh ? 0 : ((x - last.x) * Math.sin(yaw) + (z - last.z) * Math.cos(yaw)) / dt;
    this.retreat = { target, x, z, at: now, speed: fresh ? 0 : last.speed + (away - last.speed) * Math.min(1, dt / 0.12) };
  }

  /** 已經貼近正在後退的對手：用他的速度跟著走，不要停一下跑一下。 */
  followRetreat(dt, yaw) {
    const speed = Math.min(this.retreat.speed, this.t.run * this.moveMul);
    if (speed < 0.5) return;
    this.stepAlong(Math.sin(yaw), Math.cos(yaw), speed * dt);
    this.running = speed > this.t.speed * 1.2;
  }

  stepAlong(dx, dz, step) { this.raid.world.move(this.pos, dx * step, dz * step, this.radius); }

  syncMesh(dt, stepX, stepZ) {
    // 刀返可能在敵人開火的同一幀擊殺射手，保留 raid.falls 擺好的姿勢。
    if (this.dead) { this.handling.stop(); return; }
    const u = this.mesh.userData;
    this.mesh.position.set(this.pos.x, this.jumpY ?? drawHeight(this, dt), this.pos.z);
    const sk = this.skill;
    const back = sk?.moving && this.rollBack; // 後滾：面向前方往後翻（渡鴉）
    const turns = sk?.moving && !back;
    this.mesh.rotation.y = turns ? Math.atan2(sk.act.dx, sk.act.dz) : this.yaw;
    // 翻滾前翻一圈；硬直時身體往後仰
    const rolling = sk?.moving && sk.def.iframes;
    const roll = rolling ? sk.progress * Math.PI * 2 * (back ? -1 : 1) : 0;
    if (sk?.active && !this.soundedSkill) this.raid.enemySound(this, 'rush');
    this.soundedSkill = !!sk?.active;
    this.handling.update(this.weapon, u.hold, (layers) => {
      let stop = null;
      this.raid.enemySound(this, 'handling', this.pos, (vol, pan) => { stop = playLayers(layers, vol, pan); });
      return stop;
    }, this.drawK);
    this.handling.heal(this.field?.healProgress ?? null,
      (layers) => this.raid.enemySound(this, 'heal', this.pos, (vol, pan) => playLayers(layers, vol, pan)));
    const pose = this.weapon?.meleePose(this.windupMul);
    const attackMotion = this.attackMotion(pose);
    if (sk?.active) poseChibiFeet(this.mesh, 0, 0, 0, roll);
    else poseChibiFeet(this.mesh, dt, stepX, stepZ, 0, null, attackMotion);
    if (footfall(this.mesh)) {
      this.raid.enemySound(this, this.running ? 'run' : 'walk', this.pos,
        (vol, pan) => playLayers(stepSound(this.running, this.raid.world.softGround(this.pos)), vol, pan));
    }
    // 受傷閃紅優先；否則出手前閃白光（一亮起就該閃避，之後淡出到出手瞬間）
    if (this.flashT > 0) tintChibiHex(this.mesh, 0xaa1c1c);
    else {
      const w = this.attackWarn(pose);
      tintChibi(this.mesh, w, w, w);
    }
    this.indicator.userData.set(this.summoner ? null : this.mood);
    updateStatusMark(this.statusMark, this.status);

    this.poseBody(dt, pose, attackMotion, !!(stepX || stepZ));
    if (rolling) u.inner.rotation.x = roll;
    else if (this.staggerT > 0 && !attackMotion) u.inner.rotation.x = -0.28;
    this.telegraphs?.forEach((shape, index) => {
      shape.visible = pose?.phase === 'windup' && pose.step === index;
      if (shape.visible) shape.material.opacity = 0.15 + 0.35 * pose.k;
    });
    if (this.aimLine) this.updateAimLine();
  }

  attackMotion(pose) { return meleeMotion(pose); }

  /** 雙手、武器和軀幹的動作。 */
  poseBody(dt, pose, attackMotion, moving) {
    const w = this.weapon;
    const ranged = w.kind !== 'melee';
    const want = ranged && this.raisesWeapon ? 1 : 0;
    this.aimAnim += (want - this.aimAnim) * (1 - Math.exp(-8 * dt));
    // 出手時很快收掉架刀，招式從待機姿勢開始
    const guard = !ranged && !pose && !attackMotion && this.guardsBlade ? 1 : 0;
    this.guardAnim += (guard - this.guardAnim) * (1 - Math.exp(-(guard ? 8 : 25) * dt));
    const rest = this.restsWeapon && !pose && !attackMotion ? 1 : 0;
    this.restAnim += (rest - this.restAnim) * (1 - Math.exp(-(rest ? 5 : 12) * dt));
    this.recoilAnim *= Math.exp(-14 * dt);
    const st = {
      time: this.raid.elapsed + this.animT0,
      moving: moving ? 1 : 0,
      running: moving && this.running && !pose && !this.aimingWhileMoving,
      calm: this.relaxed,
      aimK: this.aimAnim,
      guard: this.guardAnim,
      rest: this.restAnim,
      recoil: this.recoilAnim,
      reload: w.reloading ? w.reloadProgress : null,
      feed: w.feed,
      cycle: w.cycling ? w.cycleProgress : null,
      draw: this.drawK,
      heal: this.field?.healProgress,
      search: this.field?.searching,
      melee: pose,
      attackMotion,
    };
    poseChibi(this.mesh, st);
    if (this.mesh.userData.weaponMechanism) updateChibiProps(this.mesh, st);
  }

  /** 出手前的白光強度 0～1：近戰前搖、遠程瞄準剩下 WARN_TIME 秒內亮起並淡出 */
  attackWarn(pose) {
    let left = Infinity, total = Infinity;
    if (pose && pose.phase === 'windup') {
      total = pose.windup;
      left = (1 - pose.k) * total;
    } else if (this.aimT != null && !this.held) {
      total = this.aimDuration;
      left = total - this.aimT;
    }
    const win = Math.min(WARN_TIME, total);
    if (left > win) return 0;
    return 0.25 + 0.75 * (left / win);
  }

  /** 紅色預警線：長度到牆為止，越接近開火越亮。霰彈槍畫成彈丸會散到的扇形 */
  updateAimLine() {
    const line = this.aimLine;
    if (this.aimT == null || (this.typeId !== 'josh' && !this.t.warnAll && this.aimDuration - this.aimT > this.aimLineLead)) {
      line.visible = false;
      return;
    }
    const k = this.aimT / this.aimDuration;
    const m = muzzleOf(this.pos, this.yaw);
    const aim = this.raid.aimHeightFor(this);
    const slope = this.raid.slopeTo(m, aim.x, aim.y, aim.z);
    const reach = (a) => Math.max(0.01, this.raid.world.shotDist(m.x, m.y, m.z, Math.sin(this.yaw + a), slope, Math.cos(this.yaw + a), this.weapon.def.range));
    const len = reach(0);
    line.visible = true;
    if (this.aimFan) {
      layAimFan(line, this.shotSpread, slope, reach);
      if (this.t.warnAll) { line.position.copy(m); line.rotation.y = this.yaw; }
      else line.position.set(0.24, 1.0, 0.9);
      line.material.opacity = k > 0.85 ? 0.3 : 0.07 + 0.15 * k;
      this.raid.warnMercenariesOfGun(this, m, this.yaw, slope, len);
      return;
    }
    line.scale.set(k > 0.85 ? 1.8 : 1, k > 0.85 ? 1.8 : 1, Math.hypot(len, slope * len));
    tintAimLine(line, this.breaksCover);
    line.rotation.x = -Math.atan(slope);
    if (this.t.warnAll) {
      line.rotation.set(-Math.atan(slope), this.yaw, 0, 'YXZ');
      line.position.set(m.x + Math.sin(this.yaw) * len / 2, m.y + slope * len / 2, m.z + Math.cos(this.yaw) * len / 2);
    } else line.position.set(0.24, 1.0 + slope * len / 2, 0.9 + len / 2);
    line.material.opacity = 0.25 + 0.6 * k;
    if (this.weapon.kind === 'gun') this.raid.warnMercenariesOfGun(this, m, this.yaw, slope, len);
  }

  /** 停下所有動作。倒下的姿勢由 raid.onEnemyKilled 交給 raid.falls */
  die() {
    this.dead = true;
    this.field?.stop();
    this.clip.outline(false);
    this.clip.set(false);
    this.aimT = null;
    this.weapon?.cancel();
    this.indicator.userData.set(null);
    this.status.clear();
    this.statusMark.visible = false;
    this.telegraphs?.forEach((shape) => { shape.visible = false; });
    if (this.aimLine) this.aimLine.visible = false;
    const u = this.mesh.userData;
    u.inner.rotation.x = 0;
    poseChibiFeet(this.mesh);
    poseChibi(this.mesh, {});
    u.inner.rotation.x = 0;
  }
}
