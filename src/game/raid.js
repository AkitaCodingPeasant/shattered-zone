import * as THREE from 'three';
import { SIM_TIME, EXTRACT_TIME, EXTRACT_RADIUS, EXTRACT_MIN_TRAVEL, EXTRACT_SHARE, BOSS_MIN_SPAWN, CAMERA, CELL, PLAYER, POCKETS, TRANSIT_COLOR } from '../config.js';
import { buildMap, mapInfo } from '../data/map.js';
import { LEVEL_H, surfaceSightLift } from '../data/terrain.js';
import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { rollBossSite, simulationStart } from '../data/bossSites.js';
import { BOSS_SQUADS } from '../data/windpassBosses.js';
import { ENEMY_AUDIO, MAX_PAN, MIN_AUDIBLE_GAIN } from '../data/enemyAudio.js';
import { MERCENARY_EVASION_REACTION_WINDOW, mercKitDrop } from '../data/mercenaryLoadout.js';
import { difficultyOf } from '../data/difficulty.js';
import { DEFAULT_MODE, gameMode } from '../data/gameModes.js';
import { NEAR_SHOT_RANGE } from '../data/enemyField.js';
import { BLADE_PARRY } from '../data/bladeParry.js';
import { CRIT_MUL, ENEMY_CRIT_MUL, EXPOSE, HIT_RADIUS } from '../data/combatRules.js';
import { RONIN_PARRY } from '../data/ronin.js';
import { ITEMS, WEAPON_IDS, DEV_WEAPON_IDS, LOOT, rollLoot, rollWorn, rollBossDrops, rollEnemyPack, ownAmmo, BOSS_DROPS, SQUAD_DROPS, BOSS_LOOT_ROLLS, makeItem, fitsSlot, slotsFor, modSlotOf, modFits, weaponSlots, effectiveDef, packOf, boxOf, canUse } from '../data/items.js';
import { canMoveItem, canWear, moveItem, planSplit, transfer, transferSplit, gridList, partPlace, slotIndexOf, weaponModList, itemDropTarget, packSlotList, nestedList, locateNested } from '../core/slots.js';
import { AMMO_SLOT, ammoFits, unloadAmmo } from '../core/loadedAmmo.js';
import { assignHot, hotKey, tidyHot } from '../core/hotbar.js';
import { Carry, Grid, packGrid, boxGrid, packItems, holds, hiddenItem } from '../core/grid.js';
import { setListenerIndoor, playShot, playLayers, playTone, playNoise, playWhoosh } from '../core/audio.js';
import { rand, pick, shuffle, deepClone, angleDiff, addKnock } from '../core/util.js';
import { quality } from '../core/quality.js';
import { World } from './world.js';
import { PLAYER_SEARCH_VOLUME, RUMMAGE_GAP, openSound, rummageSound } from '../data/bodySounds.js';
import { GROUND, PARRY_CLANG, PLAYER_MELEE_VOLUME, groundLayers, hitLayers, swingSound } from '../data/meleeSounds.js';
import { PLAYER_LAUNCH_VOLUME, SOUNDS, launchSound } from '../data/weaponSounds.js';
import { indoorCells } from '../data/rooms.js';
import { CameraRig, turnFlat } from './cameraRig.js';
import { AchievementTracker } from './achievements.js';
import { KillCam, armsName, killedBy } from './killCam.js';
import { PathQueue } from './pathQueue.js';
import { Player, SLOT_COUNT } from './player.js';
import { ENEMY_TYPES, enemyProfile } from './enemy.js';
import { Grunt } from './grunt.js';
import { BossSummons } from './bossSummons.js';
import { EnemyFieldActions } from './enemyField.js';
import { EnemyGroup, escortGroup, groupStyle } from './enemyGroup.js';
import { SimTravel } from './simTravel.js';
import { spawnMercenarySquads, spawnSimulationMercenaries } from './mercenaries.js';
import { BOSSES, makeBossModel, setIronHelmetVisible } from './bossModels.js';
import { makeTrioModel } from './elementTrio.js';
import { IronFist } from './ironFist.js';
import { Ronin } from './ronin.js';
import { Warden } from './warden.js';
import { Baron } from './baron.js';
import { Collector } from './collector.js';
import { Air } from './air.js';
import { Duelist } from './duelist.js';
import { StagArcher } from './stagArcher.js';
import { Founder } from './founder.js';
import { FerryKnight } from './ferryKnight.js';
import { Raven, WhiteRaven } from './raven.js';
import { Gatekeeper } from './gatekeeper.js';
import { Listener } from './listener.js';
import { Josh } from './josh.js';
import { Hunter, Leon } from './windpassBosses.js';
import { FACTIONS, sameCombatSide } from './factions.js';
import { planGroups } from './spawnPlan.js';
import { factionPack } from '../data/factionPacks.js';
import { Effects } from './effects.js';
import { makeSwordWave, WAVE_COLOR } from './swordWave.js';
import { SKILLS } from './skills.js';
import { SoundCues } from './soundCues.js';
import { makeVisClip, OUTLINE_LAYER, Vision } from './vision.js';
import { CUT_LAYER } from './cutaway.js';
import { freezeMatrices } from './matrices.js';
import { mergeChibi, unmergeChibi } from './chibiMerge.js';
import { Falls } from './falls.js';
import { ScoutField } from './scout.js';
import { Sunfire } from './sunfire.js';
import { Phantoms } from './phantoms.js';
import { QuestTracker } from './quests.js';
import { OPERATION } from '../data/operations.js';
import { OperationTracker } from './operations.js';
import { RaidEvents } from './raidEvents.js';
import { CUTSCENE } from '../data/cutscenes.js';
import { SCRIPTED_MAPS } from '../data/scriptedMaps.js';
import { TUTORIAL } from '../data/tutorial.js';
import { Tutorial } from './tutorial.js';
import { Dialogue } from './dialogue.js';
import { Cutscenes } from './cutscene.js';
import { placeSpots } from '../data/footprints.js';
import { Hideout } from './hideout.js';
import { ArenaMatch } from './arena.js';
import { Interactions } from './interactions.js';
import { Door } from './doors.js';
import { GroundItems, GroundView } from './groundItems.js';
import { MATERIAL_SAMPLES } from './itemModel.js';
import { spendKey, keyNames } from './keyUse.js';
import { makeTruce } from './truce.js';
import { Reinforcements, inGarrison } from './reinforcements.js';
import { BODY_LIMIT } from '../data/reinforcements.js';
import { DAWN, LIGHTS, SKY_SHIFT, lightAt, passTime } from '../data/dayCycle.js';
import { blast, shellBlast, shellTrail } from './blastArt.js';
import { ENEMY_BLADE } from './meleeTrails.js';
import { quake, wallCrash } from './quakeArt.js';
import { makeWeaponMesh } from './models.js';
import { buildCargoWagon, buildProp } from './propArt.js';
import { makeChibi, poseChibi, setChibiArmor, setChibiPack, setChibiWeapon } from './chibi.js';
import { RUNES } from '../data/runes.js';
import { rollSpot } from '../data/groundLoot.js';
import { CONTAINERS } from '../data/containers.js';
import { insuredParts } from '../core/insurance.js';
import { makeContainerMesh, makeGraveMesh, makeRemainsMesh, containerYaw, markSearched } from './containerArt.js';
import { wearDroppedWeapon } from '../data/durability.js';
import { armorHit, guardHit, armorFits, armorIndex, armorAfterimage, wearDropped } from '../data/armor.js';

// 箱子以外的容器（欄位同 data/containers.js）；bossGrid Boss 屍體的格子
const CONTAINER_INFO = {
  ...CONTAINERS,
  body: { label: '屍體', reveal: 0.7, grid: [POCKETS, 1], bossGrid: [4, 3] },
  pile: { label: '地面物品', reveal: 0, grid: [8, 6] },
  grave: { label: '墓碑', reveal: 0, grid: [POCKETS, 1] },
  cargo: { label: '貨車', reveal: 0.5, grid: [10, 6] },
};
const UNSEARCHED = ['pile', 'grave']; // 玩家自己的東西，不用搜
const BODY_SLOTS = ['bodyWeapon', 'bodyArmor', 'bodyPackSlot'];
const isLootSource = (src) => src === 'loot' || src === 'bodyPack' || src === 'bodyOverflow' || BODY_SLOTS.includes(src) || src.startsWith('open.');
/** 下一件要揭示的物品：由上而下、由左而右 */
const nextHidden = (grid) => grid?.items.filter(hiddenItem).sort((a, b) => a.y - b.y || a.x - b.x)[0] || null;

const AIM_LOOK = 0.5;      // 瞄準時鏡頭往準星方向偏移的比例（不瞄準時是 CAMERA.lookAhead）
const AIM_KICK_TIME = 0.1; // 每發後座力移動準星的時間（秒）
// 太陽：相對玩家的位置固定；陰影貼圖範圍 ±SHADOW_HALF 公尺、SHADOW_RES 像素
const SUN_OFFSET = new THREE.Vector3(18, 27, -12);
const SHADOW_HALF = 34, SHADOW_RES = 1024;
const SHADOW_TEXEL = (SHADOW_HALF * 2) / SHADOW_RES;
// 陰影相機的橫、縱軸（同 lookAt 的算法）：跟著玩家移動時對齊到整數像素，陰影邊緣才不會閃動
const SUN_AXIS_X = new THREE.Vector3(0, 1, 0).cross(SUN_OFFSET.clone().normalize()).normalize();
const SUN_AXIS_Y = SUN_OFFSET.clone().normalize().cross(SUN_AXIS_X);
/** 判斷敵人是否部分可見的取樣點：中心與身體左右兩側（公尺，身體半徑約 0.41） */
const SEEN_OFFSETS = [0, -0.38, 0.38];
// 光線的顏色（data/dayCycle.js）先換成 Color，日夜漸變時每幀都要混色
const SKY = Object.fromEntries(Object.entries(LIGHTS).map(([id, l]) => [id, { ...l, ...Object.fromEntries(['sky', 'ground', 'sun', 'fog'].map((k) => [k, new THREE.Color(l[k])])) }]));
const GROUP_SPREAD = 4;      // 同群成員離生成點多遠（公尺）
const ALLY_RANGE = 16;       // 同陣營互相支援的距離
const BOSS_TYPES = { ironFist: IronFist, josh: Josh, hunter: Hunter, leon: Leon, ronin: Ronin, warden: Warden, baron: Baron, collector: Collector,
  duelist: Duelist, listener: Listener, founder: Founder, ferryKnight: FerryKnight, gatekeeper: Gatekeeper, raven: Raven, whiteRaven: WhiteRaven,
  stagArcher: StagArcher, air: Air };

// 箭矢、弩矢、費里的能量砲、索爾坎的投矛與巴爾薩的砲彈（共用幾何與材質）
const PROJ = {
  arrow: { geo: new THREE.BoxGeometry(0.035, 0.035, 0.8), mat: new THREE.MeshBasicMaterial({ color: 0xd8b878 }) },
  bolt:  { geo: new THREE.BoxGeometry(0.05, 0.05, 0.45), mat: new THREE.MeshBasicMaterial({ color: 0xb0b0b0 }) },
  energy: { geo: new THREE.BoxGeometry(0.1, 0.1, 1.1), mat: new THREE.MeshBasicMaterial({ color: 0x9cf1ff }) },
  javelin: { geo: new THREE.CylinderGeometry(0.035, 0.035, 1.6, 6).rotateX(Math.PI / 2), mat: new THREE.MeshBasicMaterial({ color: 0xc9a878 }) },
  cannonball: { geo: new THREE.SphereGeometry(0.17, 12, 9), mat: new THREE.MeshBasicMaterial({ color: 0xff8a3a }) },
};
for (const k in PROJ) { PROJ[k].geo.userData.shared = true; PROJ[k].mat.userData.shared = true; }
/** 砲彈的爆炸聲：比炸彈短而輕 */
const shellBoom = (vol) => { playTone(64, 0.32, vol * 0.6, 'sine'); playNoise({ vol: vol * 0.7, from: 1600, to: 110, dur: 0.4, type: 'lowpass' }); };
const EVENT_END_TIME = 3; // 特殊事件模擬器：行動有結果後幾秒結算
const STUCK_TIME = 4; // 插在牆上的箭停留秒數
const CRIT_RADIUS = 0.6;  // 準星射線到角色身體軸線的距離（公尺）
const CRIT_COLOR = 0xffd34d;
const ENERGY_COLOR = 0x7fe9ff; // 能量砲打中牆面、被刀返抵銷
const ARMOR_COLOR = 0x9fc0dc; // 打在盔甲上沒打穿
const GAP_COLOR = 0x9a9a9a;  // 高低差太大或目標在掩體後、沒爆擊：打到但無效
const BOSS_KNOCK = 1.2;         // 戰鎚重砸、長矛突進對 Boss 的擊退距離上限（和一般戰鎚相同）
const SLAM_TIME = 0.35;         // 被破門重砸打退後，多久內撞上東西才會暈眩
const PHANTOM_COLOR = 0x9fd9ff; // 守將號角的幻影槍彈
// 敵人的近戰若已進入命中結算，高低差不會另外抵銷傷害。
const ENEMY_GAP_DAMAGE = true;

// ---- 符文、刻印的共用網格 ----
const WALL_H = 0.8;       // 石壁高度（和矮掩體一樣）
const WALL_RISE = 0.25;   // 石壁升起、沉下的秒數
const BRAND_COLOR = 0xffc94d;

function pickWeighted(list) {
  let r = Math.random() * list.reduce((s, e) => s + e[1], 0);
  for (const [id, w] of list) { r -= w; if (r <= 0) return id; }
  return list[0][0];
}

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _s1 = new THREE.Vector3();
const _s2 = new THREE.Vector3();
const _aimLow = new THREE.Vector3();
const _aimHigh = new THREE.Vector3();
const _aimHit = new THREE.Vector3();
const _aimBest = new THREE.Vector3();
const _seenBounds = new THREE.Box3();
/** 傷害種類 → 倒下方式（fallMotion.js 的 pickFall） */
const FALL_CAUSE = { ranged: 'shot', melee: 'melee', magic: 'blast' };
const measureSeenBounds = (enemy) => enemy.clip.modelBounds(_seenBounds);

/** 射線 vs 圓（XZ 平面），回傳命中距離或 null */
const PARRY_SIDE = Math.tan(BLADE_PARRY.halfAngle);

function rayCircle(ox, oz, dx, dz, cx, cz, r) {
  const lx = cx - ox, lz = cz - oz;
  const t = lx * dx + lz * dz;
  const d2 = lx * lx + lz * lz - t * t;
  if (d2 > r * r) return null;
  const reach = Math.sqrt(r * r - d2);
  return t + reach >= 0 ? t - reach : null;
}

export class Raid {
  constructor({ renderer, loadout, input, ui, onEnd, mapId, spawnAt, bossTest = null, event = null, quests = null, questStash = null, questOwned, testContent = false, hints = [], onHint = null, seenScenes = [], tips = [], hideout = null, arena = null, look = null, clock = null, eventClock = null, mode = DEFAULT_MODE, achievements = null, mapMeshes = null, grave = null, needs = null, bareEntry = false }) {
    const info = (this.mapInfo = mapInfo(mapId));
    const ENEMY_COUNT = info.enemyCount;
    this.bareEntry = bareEntry; // 空手進場（game/quests.js 的 isBare），任務用
    this.needs = needs; // 有用途的物品（game/needs.js 的 neededItems），背包介面加藍框用；出發後不會變
    this.renderer = renderer;
    this.input = input;
    this.ui = ui;
    this.onEnd = onEnd;
    this.hotItems = []; // 上次畫背包時登記著快捷鍵的物品（core/hotbar.js）
    this.bossTest = bossTest;
    /**
     * 特殊事件模擬器：{ kind 'level' 劇情關卡／'operation' 特殊行動／'scene' 只播一段演出／'random' 隨機事件（variant 指定形式）, id, map, spawn,
     *   stage 行動從第幾階段開始（null = 自己觸發）, seen 不播的演出, enemies 要不要一般敵人, invincible 玩家無敵, fastRun 奔跑加速、不耗體力 }
     */
    this.event = event;
    this.eventLeft = EVENT_END_TIME;
    this.mode = gameMode(mode); // 遊戲難度，建好之後還能換（開場在選難度時就先載入），見 set mode
    this.hideout = null; // 藏身處（game/hideout.js），下面建立玩家後才有
    const noEnemies = !!event && !event.enemies;
    this.simulationAllies = []; // Boss 模擬中和玩家同隊的陪練角色
    this.ended = false;
    this.elapsed = 0;
    this.time = bossTest ? SIM_TIME : Infinity; // 剩餘時間：只有 Boss 戰模擬有上限
    this.kills = 0;
    this.shake = 0;
    this.invOpen = false;
    this.lootTarget = null;
    this.interactions = new Interactions(this);
    this.dialogue = new Dialogue(this);
    this.aimTarget = null;  // 準星下方的敵人（爆擊目標）
    this.packSearches = new WeakMap(); // 背包 → 搜索進度
    this.revealedItem = null; // 剛揭示的物品（UI 播放出現動畫用）
    this.extractT = 0;
    this.extractZone = null;
    this.deathT = null;
    this.killCam = null;  // 陣亡後跟拍擊殺者（game/killCam.js）
    this.killedBy = null; // 被誰、用什麼擊倒
    this.bossDownT = null; // Boss 模擬：等 Boss 倒下的動作播完才結算

    // ---- 場景 ----
    const scene = (this.scene = new THREE.Scene());
    this.clock = clock;       // 現在幾點（data/dayCycle.js）；null＝沒有時間（模擬器、競技場、新手關），固定用地圖自己的光線
    const sky = info.night ? SKY.gloom : info.indoor ? SKY.indoor : SKY.day;
    this.omen = null;         // 事件蓋過的天空 { sky, k 0～1 }
    this.daylight = clock != null && !info.night && !info.indoor;
    scene.background = sky.fog.clone();
    scene.fog = new THREE.Fog(sky.fog, 43, 83);
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, innerWidth / innerHeight, 0.5, 200);
    this.view = new CameraRig(); // 鏡頭方向（J／K 旋轉、L 俯視）
    this.hemi = new THREE.HemisphereLight(sky.sky, sky.ground, sky.skyPower);
    scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight(sky.sun, sky.sunPower));
    this.lightBase = { sky: this.hemi.color.clone(), sun: sun.color.clone(), skyPower: sky.skyPower, sunPower: sky.sunPower };
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW_RES, SHADOW_RES);
    sun.shadow.autoUpdate = false;
    sun.shadow.needsUpdate = true;
    this.nextShadowUpdate = 0;
    this.shadowRate = null; // 目前套用的陰影更新次數（core/quality.js）
    Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 1, far: 90 });
    sun.shadow.bias = -0.0006;
    scene.add(sun, sun.target);

    // ---- 地圖 ----
    const map = buildMap(info.id, { rooms: hideout?.rooms });
    this.world = new World(map);
    this.indoorCells = info.indoor ? new Uint8Array(map.W * map.H).fill(1) : indoorCells(map); // 槍聲回音用
    this.falls = new Falls(this.world);
    this.paths = new PathQueue(this.world);
    this.riverTime = this.world.buildMeshes(scene, mapMeshes); // mapMeshes：重新挑戰時沿用上一場的地圖模型（releaseMap）
    this.vision = new Vision(renderer, this.world, scene);
    this.vision.setLamps(sky.lamps);
    this.updateDaylight();

    // ---- 出生點與撤離點（隨機開放全部撤離點的 EXTRACT_SHARE）----
    const bossSite = bossTest?.site;
    const spawn = bossSite ? bossSite.player ?? simulationStart(map, bossSite.boss) : spawnAt || pick(map.playerSpawns);
    // Boss 不會出現在隨機出生點附近；指定出生座標（試玩、特殊行動）時不限制
    const awayFromSpawn = ({ boss: [x, y] }) => !!spawnAt || Math.hypot(x - spawn[0], y - spawn[1]) * CELL >= BOSS_MIN_SPAWN;
    const bossSites = bossTest ? [[bossTest.bossId, bossTest.site]] : noEnemies ? [] : Object.entries(BOSS_SPAWNS)
      .map(([id, sites]) => [id, rollBossSite(sites.filter((s) => s.map === info.id), awayFromSpawn)])
      .filter(([, site]) => site);
    // 先從離出生點 EXTRACT_MIN_TRAVEL 以上的撤離點隨機抽，不夠時補上其餘最遠的
    const travel = (e) => Math.hypot(e.x - spawn[0], e.y - spawn[1]) * CELL;
    // 轉移撤離點（EXTRACTS 的 to）：每局都有，不佔名額；有填 quest 的要接了任務才開放
    const transits = map.extracts.filter((e) => e.to && (!e.quest || testContent || quests?.[e.quest]));
    const open = map.extracts.filter((e) => !e.keys && !e.to);
    const far = shuffle(open.filter((e) => travel(e) > EXTRACT_MIN_TRAVEL));
    const close = open.filter((e) => !far.includes(e)).sort((a, b) => travel(b) - travel(a));
    this.extracts = bossTest ? [] : [
      ...[...far, ...close].slice(0, Math.ceil(open.length * EXTRACT_SHARE)),
      ...transits,
      ...map.extracts.filter((e) => e.keys && !e.to), // 上鎖的門後面的撤離點固定開放，不佔名額
    ].map((e) => this.makeExtract(e));

    // ---- 玩家 ----
    this.player = new Player(this, loadout, loadout.skill, look);
    this.player.pos.copy(this.world.cellCenter(spawn[0], spawn[1]));
    // 觸發點上可能站著 NPC，站到旁邊
    if (event?.kind === 'operation' && event.stage == null) this.player.pos.copy(this.world.randomFloorNear(this.player.pos, 3) || this.player.pos);
    if (Number.isInteger(spawnAt?.[2]) && !bossTest) {
      const { x, z } = this.player.pos;
      const deck = this.world.deckAt(x, z, spawnAt[2] * LEVEL_H);
      if (deck) this.player.pos.y = deck.height;
    }
    if (bossTest) this.player.yaw = Math.atan2(bossSite.boss[0] - spawn[0], bossSite.boss[1] - spawn[1]);
    this.player.syncMesh();
    scene.add(this.player.mesh);
    this.startValue = this.player.carriedValue();
    this.achievements = achievements && new AchievementTracker(this, achievements); // 只有正式戰局才有
    this.spawnPos = this.player.pos.clone();

    this.difficulty = difficultyOf(bossTest ? null : info.difficulty); // Boss 模擬一律用預設強度
    // ---- 容器 ----
    this.containers = [];
    const finds = new Map(); // 箱子 → 額外開出的物品（crateFinds）
    for (const { id, chance, areas } of info.crateFinds ?? []) {
      if (Math.random() >= chance) continue;
      const inside = map.crates.filter((c) => !c.lock && this.openToSpawn(c.cx * CELL, c.cz * CELL)
        && areas.some(([ax, ay, aw, ah]) => c.cx >= ax && c.cx < ax + aw && c.cz >= ay && c.cz < ay + ah));
      if (!inside.length) continue;
      const crate = pick(inside);
      finds.set(crate, [...(finds.get(crate) ?? []), makeItem(id)]);
    }
    for (const c of map.crates) {
      const x = c.cx * CELL, z = c.cz * CELL;
      this.addContainer(c.kind, new THREE.Vector3(x, this.world.heightAt(x, z), z), [...(finds.get(c) ?? []), ...rollLoot(c.kind, this.difficulty.crateSwap)], undefined, undefined,
        { yaw: containerYaw(c, (cx, cy) => this.world.isSolid(cx, cy), Math.random()) }).lock = c.lock ?? null;
    }
    for (const c of this.containers) {
      if (c.lock) this.addPadlock(c);
      freezeMatrices(c.mesh); // 箱子不會動
    }
    this.doors = map.doors.map((d) => new Door(this, d));
    // 直接擺在地上或桌上的物品（data/groundLoot.js）
    this.ground = new GroundItems(this);
    for (const spot of map.itemSpots) {
      const item = rollSpot(spot);
      if (!item) continue;
      const c = this.addContainer('pile', this.world.cellCenter(spot.x, spot.y), [item]);
      c.pickup = true;
      c.lift = spot.lift;
    }

    this.scripted = SCRIPTED_MAPS[info.id] ?? null;
    // ---- 敵人：以生成點為中心成群出現，同一群是同一陣營（分配方式見 spawnPlan.js） ----
    this.enemies = [];
    // 敵人離出生點 40 公尺以上
    const pts = bossTest || noEnemies ? [] : shuffle(map.enemySpawns.filter((s) => Math.hypot(s[0] - spawn[0], s[1] - spawn[1]) * CELL > 40 &&
      bossSites.every(([, site]) => Math.hypot(s[0] - site.boss[0], s[1] - site.boss[1]) * CELL > 9)));
    const bossGarrisons = bossSites.map(([, site]) => site.garrison).filter(Boolean);
    const groups = planGroups(pts, info, bossGarrisons).map((plan) => {
      const members = Array.from({ length: plan.size }, (_, i) => this.makeGrunt(plan, i));
      this.enemies.push(...members);
      for (const e of members) scene.add(e.mesh);
      this.groupUp(plan, members);
      return { plan, members, renew: !inGarrison(plan, bossGarrisons) };
    });
    for (const { cell, level, name, yaw } of map.testSentries) {
      const pos = this.world.cellCenter(...cell, level * LEVEL_H);
      const profile = { ...ENEMY_TYPES.musketeer, name, speed: 0, run: 0, mods: [0, 0], weapon: 'musket' };
      const enemy = new Grunt(this, 'musketeer', pos, 'witch', profile);
      enemy.yaw = yaw;
      this.enemies.push(enemy);
      scene.add(enemy.mesh);
    }
    if (this.scripted) this.placeScripted(noEnemies ? { ...this.scripted, squads: [] } : this.scripted);
    if (this.scripted?.startHp && !spawnAt) this.player.hp = this.scripted.startHp;
    this.bosses = [];
    this.entrances = []; // 還沒出現、等玩家走進入場範圍的 Boss：[代號, Boss 點]
    for (const [id, site] of bossSites) {
      if (site.entrance && !bossTest) { this.entrances.push([id, site]); continue; }
      if (site.appearanceOnly) {
        const members = site.displayMembers ?? { [id]: { cell: site.boss } };
        const models = Object.entries(members).map(([member, { cell }]) => {
          const model = site.displayMembers ? makeTrioModel(member) : makeBossModel(member);
          model.position.copy(this.world.cellCenter(...cell));
          model.rotation.y = Math.atan2(this.player.pos.x - model.position.x, this.player.pos.z - model.position.z);
          poseChibi(model);
          scene.add(model);
          return model;
        });
        this.bossDisplay = { name: site.displayName ?? BOSSES[id].name, models };
        continue;
      }
      const [boss] = this.spawnBoss(id, site, !!bossTest);
      if (bossTest) {
        const guards = [];
        for (const spawn of site.enemies) {
          if (!(spawn.faction === boss.faction ? bossTest.allied : bossTest.hostile)) continue;
          const enemy = this.spawnEscort(spawn, spawn.faction);
          if (site.escort && spawn.faction === boss.faction) guards.push(enemy);
          if (spawn.faction === site.allyFaction) {
            enemy.playerAlly = true;
            enemy.clip.outline(false);
            this.simulationAllies.push(enemy);
          }
        }
        if (guards.length) escortGroup(this, boss, guards);
      }
    }
    this.bossSites = bossSites;
    this.mercenarySquads = bossTest
      ? spawnSimulationMercenaries(this, bossTest)
      : noEnemies ? [] : spawnMercenarySquads(this, spawn);
    this.mercenaries = this.mercenarySquads.flatMap((squad) => squad.members);
    for (const member of this.mercenaries) {
      this.enemies.push(member);
      scene.add(member.mesh);
      member.syncMesh(0, 0, 0);
    }
    // 身上的掉落物先裝進口袋與背包，戰局中可用掉或補充
    for (const e of this.enemies) {
      this.packEnemyLoot(e);
      e.syncMesh(0, 0, 0); // 一開始就休眠的也要擺到定位，別人才看得見他
    }
    if (hideout) {
      this.hideout = new Hideout(this, hideout);
      this.enemies.push(...this.hideout.dummies);
    }
    // 會互相看見、攻擊的所有角色
    this.actors = [this.player, ...this.enemies];
    this.truce = bossTest || event || arena ? null : makeTruce(this, info.garrisons);
    this.roused = new Set(); // 已經整個陣營與玩家為敵的（格森斯獵團），之後才進場的人也一樣
    this.reinforcements = bossTest || noEnemies || this.scripted ? null : new Reinforcements(this, { groups, squadCap: info.mercenaries?.[1] ?? 0 });
    this.remains = []; // 換成遺物袋的屍體，以及玩家的墓碑 [{ mesh, pos, found 玩家看過 }]
    this.grave = grave?.map === info.id ? this.placeGrave(grave) : null; // 上一局陣亡的墓碑（core/grave.js）
    this.summons = new BossSummons(this, BOSS_TYPES);

    this.effects = new Effects(scene, this.camera);
    this.soundCues = new SoundCues(scene);
    this.projectiles = [];
    this.stuck = [];
    this.waves = [];     // 劍氣斬波
    this.walls = [];     // 石壁
    this.revealT = 0;    // 探知剩餘秒數
    this.revealR = 0;
    this.scout = new ScoutField(this); // 探測箭的探測區（焚風的弩）
    this.sunfire = new Sunfire(this);  // 聖陽閃焰的火柱（聖劍．豔陽）
    this.phantoms = new Phantoms(this); // 守將號角的火槍手、風行長弓召喚的凱隆
    this.squadDropMisses = {};         // 小兵專屬掉落的保底計數（SQUAD_DROPS）
    this.makeSpellMeshes();

    // ---- 瞄準 ----
    this.raycaster = new THREE.Raycaster();
    this.aimPoint = this.player.pos.clone().add(new THREE.Vector3(0, 1, -5)); // 實際瞄準點（含敵人吸附）
    this.rawAim = this.aimPoint.clone(); // 準星指向的地形位置
    this.aimKicks = [];
    this.camFocus = this.player.pos.clone();
    const sight = this.player.sight;
    this.updateCamera(1, sight.push);
    this.updateVisibility(sight);
    this.vision.update(this.player.pos, 1 / 60, sight);
    // 任務追蹤（Boss 模擬、試玩不算）：quests 是存檔裡任務進度的副本
    this.quests = quests && !bossTest ? new QuestTracker(this, quests, info.id, questStash, questOwned) : null;

    this.cutscenes = new Cutscenes(this, { test: testContent, seen: seenScenes, only: event?.kind === 'scene' ? event.id : null });
    // 特殊行動（data/operations.js）：Boss 模擬沒有
    const simOp = event?.kind === 'operation' ? OPERATION[event.id] : null;
    // 特殊事件模擬器從觸發點開始時，直接給前置道具；放不下的照常擺在地圖上
    if (simOp && event.stage == null) for (const { item, count = 1 } of simOp.needs ?? []) if (item) this.player.bag.add(makeItem(item, count));
    this.operations = bossTest ? null : new OperationTracker(this, { test: testContent, owned: simOp ? (id) => this.player.bag.count(id) : questOwned, only: simOp?.id ?? null });

    // 隨機事件（game/raidEvents.js）：eventClock 是存檔裡累積的時間，模擬器則直接開始選好的那一件
    const simEvent = event?.kind === 'random' ? { id: event.id, variant: event.variant } : null;
    this.events = eventClock || simEvent ? new RaidEvents(this, { clock: eventClock, sim: simEvent }) : null;

    // 新手引導（data/tutorial.js），tips 是之前學過的；指定位置試玩時只留情境提示
    // HINTS 是每張地圖都有的首次提示：hints 是看過的，新看過一則就呼叫 onHint(id)
    this.tutorial = arena ? null : new Tutorial(this, { steps: [], tips: [], ...TUTORIAL[info.id] }, { learned: [...tips ?? [], ...hints], ordered: !spawnAt, onHint });

    this.travel = event && event.kind !== 'scene' ? new SimTravel(this) : null; // 模擬器的順移工具

    this.arena = arena && new ArenaMatch(this, arena); // Boss 競技場（game/arena.js）

    ui.bind(this);
    const intro = this.bossDisplay ? `${this.bossDisplay.name}外觀展示 · ${bossSite.name}`
      : bossTest ? `${this.boss.name} · ${bossSite.name}`
      : `進入「${info.name}」。撤離點：${this.extracts.map((e) => e.name + (e.to ? `（前往${mapInfo(e.to).name}）` : '') + (e.keys ? `（需要${keyNames(e.keys)}）` : '')).join('、')}`;
    if (!info.story) ui.message(intro, '#9fe0a8');
    if (info.testOnly) ui.message(info.desc, '#9fc8ff');
    this.cutscenes.emit('start');
    if (event) this.beginEvent(event);
  }

  /** 特殊事件模擬器：直接觸發選好的事件 */
  beginEvent({ kind, id, stage }) {
    if (kind === 'operation' && stage != null) this.operations.start(this.operations.spots[0], stage);
    if (kind !== 'scene' || this.cutscenes.active) return;
    const { on, sim } = CUTSCENE[id];
    if (on?.type === 'boss') this.releaseBoss({ id: on.boss, cell: sim.boss }); // 出現時就會播
    else if (on?.type === 'entrance') this.enterBoss(on.boss, BOSS_SPAWNS[on.boss].find((s) => s.map === this.mapInfo.id));
    else this.cutscenes.play(id);
  }

  // =========================================================
  //  建立物件
  // =========================================================
  /** 生成 Boss 與隨從，回傳 [Boss, ...隨從]。face：面向玩家 */
  spawnBoss(id, site, face = false) {
    const boss = new BOSS_TYPES[id](this, this.world.cellCenter(...site.boss), site);
    this.bosses.push(boss);
    this.boss ??= boss;
    boss.simulationEncounter = !!site.simulationOnly;
    const squad = site.members?.map(({ role, cell }) => [role, this.world.cellCenter(...cell)])
      ?? (BOSS_SQUADS[id] ?? []).map((role) => [role, this.world.randomFloorNear(boss.pos, GROUP_SPREAD) || boss.pos]);
    for (const [role, pos] of squad) {
      const member = boss.makeMember(role, pos);
      member.simulationEncounter = boss.simulationEncounter;
      boss.members.push(member);
    }
    const units = [boss, ...(squad.length ? boss.members : [])];
    for (const unit of units) {
      if (face) unit.yaw = unit.yawTo(this.player.pos);
      this.enemies.push(unit);
      this.scene.add(unit.mesh);
      unit.syncMesh(0, 0, 0);
    }
    return units;
  }

  /** 跟著 Boss 出現的一般敵人。difficulty 是強度等級，省略時用預設強度 */
  spawnEscort({ type, cell, difficulty }, faction) {
    const enemy = new Grunt(this, type, this.world.cellCenter(...cell), faction, enemyProfile(type, faction, difficultyOf(difficulty)));
    this.enemies.push(enemy);
    this.scene.add(enemy.mesh);
    return enemy;
  }

  /** 劇情地圖：固定站位的敵人與一開始就在場上的屍體（data/scriptedMaps.js） */
  placeScripted({ squads = [], bodies = [] }) {
    for (const { faction, style, wake, members: list } of squads) {
      const members = list.map(({ type, at, face, weapon, armor, hp, posts }) => {
        const profile = { ...enemyProfile(type, faction, this.difficulty), ...(weapon && { weapon }), ...(hp && { hp }) };
        const e = new Grunt(this, type, this.world.cellCenter(...at), faction, profile);
        e.yaw = (face * Math.PI) / 180;
        if (armor) e.setLootArmor(armor.map((id) => id && makeItem(id)));
        if (posts) e.posts = posts.map(([x, y]) => new THREE.Vector3(x * CELL, e.pos.y, y * CELL));
        this.enemies.push(e);
        this.scene.add(e.mesh);
        return e;
      });
      const center = members[0].pos.clone();
      const group = new EnemyGroup(this, center, members, style);
      if (wake) group.wake = { x: (wake.x + 0.5) * CELL, z: (wake.y + 0.5) * CELL, r: wake.r * CELL };
    }
    for (const { name, at, face, look, armor = [null, null], weapon = null, spent = false, pack = null, items = [] } of bodies) {
      const worn = armor.map((id) => id && makeItem(id)), held = weapon && makeItem(weapon);
      if (spent) held.mag = 0;
      const heldSlot = held ? slotsFor(weapon)[0] : null;
      const weapons = Array(SLOT_COUNT).fill(null);
      if (held) weapons[heldSlot] = held;
      const mesh = makeChibi(look), pos = this.world.cellCenter(...at);
      setChibiArmor(mesh, worn);
      setChibiWeapon(mesh, held);
      if (pack) setChibiPack(mesh, pack);
      this.falls.lay(mesh, { kind: pick(['back', 'front', 'side']), pos, yaw: (face * Math.PI) / 180, dark: 0.62 });
      this.scene.add(mesh);
      this.addContainer('body', pos, items.map(([id, n]) => makeItem(id, n)), `${name}的屍體`, mesh).body = { weapons, heldSlot, armor: worn, backpack: pack && makeItem(pack) };
    }
  }

  /** 演出把光線染色：{ color, power 倍率, time }；null 立刻恢復 */
  setLight(light) {
    const { hemi, sun, lightBase: base } = this;
    const color = light?.color != null && new THREE.Color(light.color);
    const power = light?.power ?? 1;
    const to = { sky: color || base.sky, sun: color || base.sun, skyPower: base.skyPower * power, sunPower: base.sunPower * power };
    this.lightFade = { from: { sky: hemi.color.clone(), sun: sun.color.clone(), skyPower: hemi.intensity, sunPower: sun.intensity }, to, time: light?.time ?? 0, t: 0 };
    this.fadeLight(0);
  }

  fadeLight(dt) {
    const f = this.lightFade;
    if (!f) return;
    f.t += dt;
    const k = f.time > 0 ? Math.min(1, f.t / f.time) : 1, { hemi, sun } = this;
    hemi.color.lerpColors(f.from.sky, f.to.sky, k);
    sun.color.lerpColors(f.from.sun, f.to.sun, k);
    hemi.intensity = f.from.skyPower + (f.to.skyPower - f.from.skyPower) * k;
    sun.intensity = f.from.sunPower + (f.to.sunPower - f.from.sunPower) * k;
    if (k === 1) this.lightFade = null;
  }

  /** 事件把天空染色（白渡鴉的血色長夜）：慢慢變色、時間停住，結束後慢慢轉成早上 */
  shiftSky(dt) {
    const sky = this.events?.sky;
    if (sky && this.omen?.sky !== sky) this.omen = { sky, k: 0 };
    if (!this.omen) return;
    if (!sky && !this.omen.over) { this.omen.over = true; this.clock = DAWN; }
    this.omen.k = Math.min(1, this.omen.k + (sky ? dt : -dt) / SKY_SHIFT);
    if (this.omen.k <= 0) this.omen = null;
  }

  /** 依現在的時刻調整光線。演出把光線染色時不蓋掉，演完由 setLight(null) 恢復 */
  updateDaylight() {
    if (!this.daylight) return;
    const [from, to, k] = lightAt(this.clock), a = SKY[from], b = SKY[to], { hemi, sun, scene, lightBase: base } = this;
    const omen = this.omen && SKY[this.omen.sky], o = this.omen?.k ?? 0;
    const mix = (key) => { const v = a[key] + (b[key] - a[key]) * k; return omen ? v + (omen[key] - v) * o : v; };
    base.sky.lerpColors(a.sky, b.sky, k);
    base.sun.lerpColors(a.sun, b.sun, k);
    base.skyPower = mix('skyPower');
    base.sunPower = mix('sunPower');
    hemi.groundColor.lerpColors(a.ground, b.ground, k);
    scene.fog.color.lerpColors(a.fog, b.fog, k);
    if (omen) {
      base.sky.lerp(omen.sky, o);
      base.sun.lerp(omen.sun, o);
      hemi.groundColor.lerp(omen.ground, o);
      scene.fog.color.lerp(omen.fog, o);
    }
    scene.background.copy(scene.fog.color);
    this.vision.setLamps(mix('lamps'));
    if (this.lightFade) return;
    hemi.color.copy(base.sky);
    sun.color.copy(base.sun);
    hemi.intensity = base.skyPower;
    sun.intensity = base.sunPower;
  }

  // ---------- 一般敵人：開局與中途補人（game/reinforcements.js）共用 ----------
  pickEnemyType() { return pickWeighted(this.difficulty.types); }

  /** 依分配結果（spawnPlan.js）建立一群裡的第 i 個，還沒放進場 */
  makeGrunt({ x, y, faction, captain }, i) {
    const center = this.world.cellCenter(x, y);
    const type = i === 0 && captain ? 'captain' : this.pickEnemyType();
    const pos = i === 0 ? center : this.world.randomFloorNear(center, GROUP_SPREAD) || center;
    return new Grunt(this, type, pos, faction, enemyProfile(type, faction, this.difficulty));
  }

  groupUp({ x, y }, members) { return new EnemyGroup(this, this.world.cellCenter(x, y), members, groupStyle(members)); }

  /** 中途進場的角色 */
  join(units) {
    for (const e of units) {
      this.enemies.push(e);
      this.actors.push(e);
      this.scene.add(e.mesh);
      e.syncMesh(0, 0, 0);
      this.packEnemyLoot(e);
      if (this.truce?.guards(e)) e.truce = this.truce;
      if (this.roused.has(e.faction)) e.provokedBy(this.player);
    }
  }

  /** 屍體太多時，把最舊的一具換成遺物袋：沒在畫面上的優先。一幀只換一具 */
  tidyBodies() {
    const bodies = this.enemies.filter((e) => e.corpse && !e.isBoss);
    if (bodies.length <= BODY_LIMIT) return;
    const ready = bodies.filter((e) => !e.mesh.userData.fall?.active && e.corpse !== this.lootTarget);
    const e = ready.find((o) => !o.mesh.visible) ?? ready[0];
    if (!e) return;
    const c = e.corpse, empty = this.bodyEmpty(c);
    this.enemies = this.enemies.filter((o) => o !== e);
    this.actors = this.actors.filter((o) => o !== e);
    this.mercenaries = this.mercenaries.filter((o) => o !== e);
    this.discard(e);
    if (empty) { this.containers = this.containers.filter((o) => o !== c); return; }
    c.bagged = true;
    c.label = `${e.name}的遺物袋`;
    c.mesh = makeRemainsMesh();
    c.mesh.position.copy(c.pos);
    c.mesh.rotation.y = rand(0, Math.PI * 2);
    freezeMatrices(c.mesh);
    this.scene.add(c.mesh);
    this.remains.push({ mesh: c.mesh, pos: c.pos, found: !!e.corpseFound });
  }

  /** 換掉屍體背著的背包 */
  setBodyPack(c, it) {
    c.body.backpack = it;
    if (c.bagged) return; // 已經換成遺物袋
    setChibiPack(c.mesh, it?.id);
    this.falls.refresh(c.mesh);
  }

  bodyEmpty({ grid, overflow, body }) {
    return grid.isEmpty() && (!overflow || overflow.isEmpty()) && !body.backpack && ![...body.weapons, ...body.armor].some(Boolean);
  }

  /** 事件的人離場：不留屍體 */
  withdraw(e) {
    e.gone = true;
    this.paths.cancel(e);
    e.task?.lost?.(e);
    if (e.group) e.group.members = e.group.members.filter((o) => o !== e);
    this.enemies = this.enemies.filter((o) => o !== e);
    this.actors = this.actors.filter((o) => o !== e);
    this.bosses = this.bosses.filter((o) => o !== e);
    // 預警範圍與瞄準線直接放在場景裡
    for (const o of [...Object.values(e.warnings ?? {}), e.aimLine, e.buttstrokeWarning]) if (o?.isObject3D) o.removeFromParent();
    this.discard(e);
  }

  /** 角色離場：釋放模型 */
  discard(e) {
    this.scene.remove(e.mesh);
    unmergeChibi(e.mesh);
    e.clip.dispose();
    this.disposeModel(e.mesh);
  }

  /** 把敵人的掉落物裝進他的口袋與背包 */
  packEnemyLoot(e) {
    const [w, h] = e.isBoss ? CONTAINER_INFO.body.bossGrid : CONTAINER_INFO.body.grid;
    const pockets = new Grid(w, h, [], { only1x1: !e.isBoss });
    const gear = e.spawnGear;
    const swap = ownAmmo(e.weapon?.id);
    const items = gear ? gear.supplies : Array.from({ length: e.isBoss ? BOSS_LOOT_ROLLS : 1 }, () => rollWorn(LOOT[e.t.loot], swap)).flat();
    // haul 指定背什麼、裡面裝什麼 { id, items }（localEventKinds.js）
    e.pack = e.haul ? Object.assign(makeItem(e.haul.id), { contents: e.haul.items }) : gear ? gear.pack : e.isBoss ? null : rollEnemyPack(e.t.loot, this.difficulty.packs, swap, (id) => factionPack(e.faction, id));
    e.bag = new Carry(pockets, () => e.pack);
    e.unpackedLoot = gear ? items.filter((it) => e.bag.add(it) > 0) : packItems(pockets, items);
    if (!e.simulationEncounter) e.field = new EnemyFieldActions(e);
    if (e.pack) {
      if (!gear) {
        const loose = e.pack.contents;
        e.pack.contents = [];
        e.unpackedLoot.push(...packItems(e.bag.pack, loose));
      }
      setChibiPack(e.mesh, e.pack.id);
      e.clip.track(e.mesh.userData.packMesh);
    }
  }

  /** 上鎖的箱子正面掛一個大鎖，開鎖後拿掉 */
  addPadlock(c) {
    const [, h, d] = CONTAINER_INFO[c.kind].size;
    const mat = new THREE.MeshStandardMaterial({ color: 0xd6ab4e, roughness: 0.4, metalness: 0.5 });
    const lock = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.12), mat);
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16, Math.PI), mat);
    loop.position.y = 0.13;
    lock.add(body, loop);
    lock.position.set(0, h * 0.62, d / 2 + 0.1);
    c.mesh.add(lock);
    c.padlock = lock;
  }

  /** 箱子旁邊（緊鄰的格子）有沒有從出生點不用鑰匙就走得到的地方。只看一格，才不會隔著牆算到屋外 */
  openToSpawn(x, z) {
    const w = this.world, p = new THREE.Vector3();
    for (let dz = -CELL; dz <= CELL; dz += CELL) {
      for (let dx = -CELL; dx <= CELL; dx += CELL) {
        p.set(x + dx, 0, z + dz);
        if (w.isSolid(Math.floor(p.x / CELL), Math.floor(p.z / CELL))) continue;
        p.y = w.heightAt(p.x, p.z);
        if (w.connected(this.spawnPos, p)) return true;
      }
    }
    return false;
  }

  makeExtract(e) {
    const pos = this.world.cellCenter(e.x, e.y);
    const g = new THREE.Group();
    const color = e.to ? TRANSIT_COLOR : 0x86eca2;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(EXTRACT_RADIUS - 0.25, EXTRACT_RADIUS, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.04;
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(EXTRACT_RADIUS, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.09, depthWrite: false }),
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = 0.03;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 2.35, 0.14),
      new THREE.MeshStandardMaterial({ color: 0x695340, roughness: 0.9 }),
    );
    post.position.set(-0.92, 1.175, -1.58);
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.68, 0.09),
      new THREE.MeshStandardMaterial({ color: e.to ? TRANSIT_COLOR : 0x83b48c, roughness: 0.95 }),
    );
    flag.position.set(-0.46, 1.88, -1.58);
    flag.rotation.z = -0.13;
    g.add(ring, disc, post, flag);
    g.position.copy(pos);
    this.scene.add(g);
    return { name: e.name, keys: e.keys ?? null, to: e.to ?? null, pos, group: g, ring, closed: false };
  }

  /** 關閉目前所有撤離點，回傳恢復原狀的函式 */
  closeExtracts() {
    const exits = this.extracts.filter((ex) => !ex.closed);
    for (const ex of exits) this.setExtractClosed(ex, true);
    return () => { for (const ex of exits) this.setExtractClosed(ex, false); };
  }

  setExtractClosed(ex, closed) { ex.closed = closed; ex.group.visible = !closed; }

  /** 演出時撤離圈不入鏡 */
  showExtracts(on) { for (const ex of this.extracts) ex.group.visible = on && !ex.closed; }

  /** 開放特殊撤離點 { name, x, y }，或地圖上原有的 { name }；undo 恢復原狀（原本沒有的移除） */
  openExtract({ name, x, y }) {
    const old = x == null && this.extracts.find((ex) => ex.name === name);
    if (old) {
      const { closed } = old;
      this.setExtractClosed(old, false);
      return { exit: old, undo: () => this.setExtractClosed(old, closed) };
    }
    const exit = this.makeExtract(x == null ? this.world.map.extracts.find((e) => e.name === name) : { name, x, y });
    this.extracts.push(exit);
    return { exit, undo: () => {
      this.extracts = this.extracts.filter((ex) => ex !== exit);
      this.scene.remove(exit.group);
      this.disposeModel(exit.group);
    } };
  }

  /** 在隨機一個候選點 [x, y] 擺出任務道具 */
  placeQuestItem(id, cells) {
    const { map } = this.world;
    const spot = pick(placeSpots(map, cells.map(([x, y]) => ({ x, y })), map.props));
    const c = this.addContainer('pile', this.world.cellCenter(spot.x, spot.y), [makeItem(id)]);
    c.pickup = true;
    c.lift = spot.lift;
  }

  /** 墓碑：死在走不到的地方（例如上鎖的房間裡）就移到最近走得到的位置。搜刮介面和屍體一樣，符文放在口袋 */
  placeGrave({ pos, weapons, runes, armor, pockets, backpack }) {
    const mesh = makeGraveMesh();
    mesh.position.copy(this.world.reachableNear(this.spawnPos, new THREE.Vector3(...pos)));
    freezeMatrices(mesh);
    this.scene.add(mesh);
    const c = this.addContainer('grave', mesh.position, [...pockets, ...runes.filter(Boolean)], undefined, mesh);
    c.body = { weapons, heldSlot: null, armor, backpack };
    c.bagged = true; // 外觀不跟著拿走的裝備變
    this.remains.push({ mesh, pos: c.pos, found: true });
    this.graveInsured = new Set(insuredParts(this.itemsIn(c)));
    return c;
  }

  addContainer(kind, pos, items, label, mesh, { bossBody = false, yaw = 0 } = {}) {
    const info = CONTAINER_INFO[kind];
    const [w, h] = bossBody ? info.bossGrid : info.grid;
    const fixed = kind === 'body';
    const grid = new Grid(w, h, [], { hidden: hiddenItem, only1x1: fixed && !bossBody });
    let overflow = null;
    for (const it of items) {
      if (!fixed) grid.addGrow(it);
      else if (grid.add(it) > 0) {
        // 口袋尺寸固定，放不下的掉落仍可從屍體旁搜到
        overflow ??= new Grid(w, 1, [], { hidden: hiddenItem });
        overflow.addGrow(it);
      }
    }
    // 背包的內容由 onEnemyKilled 標記。地面物品與墓碑是玩家自己的，不用搜；其他容器的內容物要打開後逐一揭示
    if (!UNSEARCHED.includes(kind)) for (const it of grid.items) it.hidden = true;
    if (overflow) for (const it of overflow.items) it.hidden = true;
    if (!mesh) {
      if (kind === 'pile') {
        mesh = new THREE.Group(); // 模型由 GroundItems 依內容放進來
        mesh.position.copy(pos);
      } else {
        mesh = makeContainerMesh(kind);
        mesh.position.copy(pos);
        mesh.rotation.y = yaw;
      }
      this.scene.add(mesh);
    }
    const c = {
      kind, pos: pos.clone(), grid, overflow, mesh,
      label: label || info.label,
      reveal: info.reveal,
      searchT: 0, // 目前這件物品的搜索進度（離開容器後保留）
      searched: UNSEARCHED.includes(kind),
      walkable: kind === 'body' || UNSEARCHED.includes(kind),
    };
    this.containers.push(c);
    return c;
  }

  // =========================================================
  //  主更新
  // =========================================================
  update(dt) {
    if (this.ended) return;
    if (this.arena) { this.arena.update(dt); return; }
    if (this.cutscenes.active) { this.falls.update(dt); this.cutscenes.update(dt); return; } // 演出期間整個戰局暫停，只把倒下的動作播完
    const input = this.input;
    this.elapsed += dt;
    if (this.clock != null && !this.hideout) {
      if (!this.events?.sky) this.clock = passTime(this.clock, dt);
      this.shiftSky(dt);
      this.updateDaylight();
    }
    this.summons.update();
    if (this.bossDisplay) {
      for (const model of this.bossDisplay.models) poseChibi(model, { time: this.elapsed });
    }

    if (this.deathT != null) {
      this.deathT -= dt;
      if (this.killCam) {
        // 跟拍時其他人照常行動
        for (const squad of this.mercenarySquads) squad.update(dt);
        for (const e of this.enemies) e.update(dt);
        this.paths.update(dt);
        this.killCam.update(dt);
      }
      this.updateCommon(dt);
      if (this.deathT <= 0) this.finish(this.deathOutcome);
      return;
    }

    this.time -= dt;
    if (this.time <= 0) {
      this.time = 0;
      this.killPlayer('mia');
    }

    if (input.wasPressed('Tab') || input.wasPressed('KeyI')) {
      if (this.hideout) { this.hideout.onUse('stash'); return; }
      this.toggleInv();
    }
    if (!this.invOpen) this.view.handleInput(dt, input);

    this.travel?.update(input);
    this.updateAimKick(dt);
    this.computeAim();
    this.player.update(dt, input);
    this.reinforcements?.update();
    this.tidyBodies();
    for (const squad of this.mercenarySquads) squad.update(dt);
    for (const e of this.enemies) e.update(dt);
    this.paths.update(dt);
    this.updateSpells(dt);
    this.dialogue.update(dt);
    this.updateInteraction(dt, input);
    this.quests?.update(dt, input);
    this.operations?.update(dt);
    this.events?.update(dt);
    this.cutscenes.checkAreas();
    this.checkEntrances();
    this.updateExtraction(dt);
    this.tutorial?.update(dt);
    this.updateCommon(dt);
    // 特殊事件模擬器：行動有結果後，留一點時間看完再結算
    if (this.event?.kind === 'operation' && this.operations.results.length && this.player.alive) {
      this.eventLeft -= dt;
      if (this.eventLeft <= 0) this.finish('eventDone');
    }
    if (this.bossTest && this.boss?.dead && this.player.alive && (this.boss.members?.every((member) => member.dead) ?? true)) {
      this.bossDownT ??= 1.4;
      this.deathOutcome = 'bossDown'; // 等待期間按放棄也算獲勝
      this.bossDownT -= dt;
      if (this.bossDownT <= 0) this.finish('bossDown');
    }
  }

  updateCommon(dt) {
    this.updateProjectiles(dt);
    this.updateWaves(dt);
    this.falls.update(dt);
    this.effects.update(dt);
    this.soundCues.update(dt, this.player.pos);
    setListenerIndoor(this.indoorCells[this.world.cellIndex(this.player.pos.x, this.player.pos.z)] === 1);
    const sight = this.player.sight;
    this.updateVisibility(sight);
    this.mergeVisible();
    this.updateCamera(dt, sight.push);
    this.hideout?.update(dt);
    this.vision.update(this.player.pos, dt, sight);
    this.vision.cutaway.update(this.player.pos, dt, this.camera, this.view.yaw);
    for (const door of this.doors) door.update(dt);
    for (const ex of this.extracts) ex.ring.material.opacity = 0.6 + Math.sin(this.elapsed * 4) * 0.3;
    this.ui.update(dt);
  }

  computeAim() {
    const { x, y } = this.input.mouse;
    const ndc = _v2.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
    this.raycaster.setFromCamera(ndc, this.camera);
    this.world.aimRay(this.raycaster.ray, this.rawAim, 1, this.player.pos.y + 1);
    const a = this.aimPoint.copy(this.rawAim);
    const p = this.player;
    // 用畫面上的準星射線找敵人，把高度也帶入開火方向。
    const ray = this.raycaster.ray;
    let best = null, bestDistance = CRIT_RADIUS ** 2;
    for (const e of this.enemies) {
      if (e.dead || !e.mesh.visible || sameCombatSide(p, e)) continue;
      const { x, y, z } = e.mesh.position;
      _aimLow.set(x, y + 0.5, z);
      _aimHigh.set(x, y + 1.55 * e.mesh.scale.y, z);
      const distance = ray.distanceSqToSegment(_aimLow, _aimHigh, _aimHit);
      if (distance >= bestDistance) continue;
      const w = this.world, deck = w.deckAt(e.pos.x, e.pos.z, e.pos.y);
      const aimHeight = _aimHit.y - 1;
      if (!w.hasLOS(p.pos.x, p.pos.z, _aimHit.x, _aimHit.z, p.pos.y, aimHeight)) continue;
      const footY = deck?.height ?? e.pos.y;
      const shadowY = footY + surfaceSightLift(p.pos.y, footY) - 1;
      if (!e.clip.marked && !w.hasSightLOS(p.pos.x, p.pos.z, _aimHit.x, _aimHit.z, p.pos.y, shadowY)) continue;
      if (e.clip.marked && deck && w.floorBlocks(p.pos, { x: _aimHit.x, y: shadowY, z: _aimHit.z })) continue;
      bestDistance = distance;
      best = e;
      _aimBest.copy(_aimHit);
    }
    this.aimTarget = best;
    if (best && (p.weapon?.kind !== 'melee' || (p.weapon.canAim && p.aimK > 0))) a.copy(_aimBest);
  }

  get mode() { return this._mode; }
  /** 換難度：其他倍率用到的當下才讀，只有已經在場的敵人要重算血量 */
  set mode(mode) {
    this._mode = mode;
    for (const e of this.enemies ?? []) e.fitHp();
  }

  get parryAim() { return this.aimTarget ? _aimBest : this.aimPoint; }

  /** 沿角色到準星的方向，把準星往外推。 */
  kickAim({ recoilV = 0 }) {
    if (recoilV <= 0) return;
    const p = this.player.pos, a = this.rawAim;
    const distance = Math.hypot(a.x - p.x, a.z - p.z);
    const travel = Math.min(recoilV, distance - 1.5);
    if (travel <= 0) return;
    _s1.copy(a).lerp(_v.set(p.x, p.y + 1, p.z), travel / distance).project(this.camera);
    _s2.copy(a).project(this.camera);
    this.aimKicks.push({
      x: (_s2.x - _s1.x) * innerWidth / 2 * PLAYER.aimRecoilMul,
      y: (_s1.y - _s2.y) * innerHeight / 2 * PLAYER.aimRecoilMul,
      remaining: AIM_KICK_TIME,
    });
  }

  updateAimKick(dt) {
    if (!this.aimKicks.length) return;
    let dx = 0, dy = 0;
    // 每發各自計時，連射時也能疊加，並保留玩家同時輸入的滑鼠移動。
    for (let i = this.aimKicks.length - 1; i >= 0; i--) {
      const kick = this.aimKicks[i];
      const step = Math.min(dt, kick.remaining);
      dx += kick.x * step / AIM_KICK_TIME;
      dy += kick.y * step / AIM_KICK_TIME;
      kick.remaining -= step;
      if (kick.remaining <= 0) this.aimKicks.splice(i, 1);
    }
    this.input.moveAim(dx, dy);
  }

  /** 散佈角換算成準星位置的螢幕像素：子彈在準星距離上可能偏離的最大半徑 */
  spreadPixels(spread) {
    const p = this.player.pos, a = this.aimPoint;
    const len = Math.hypot(a.x - p.x, a.z - p.z);
    if (len < 1e-3 || spread <= 0) return 0;
    const r = Math.max(1.5, len) * Math.tan(spread);
    // 往射擊方向的垂直方向偏移 r，投影到螢幕量距離
    _s1.set(a.x - ((a.z - p.z) / len) * r, a.y, a.z + ((a.x - p.x) / len) * r).project(this.camera);
    _s2.copy(a).project(this.camera);
    return Math.hypot(((_s1.x - _s2.x) * innerWidth) / 2, ((_s1.y - _s2.y) * innerHeight) / 2);
  }

  updateCamera(dt, push = this.player.sight.push) {
    const p = this.player.pos;
    // 鏡頭跟隨準星指向的地形，開火震動在下方另行疊加。
    const off = _v.copy(this.rawAim).sub(p);
    // 旋轉時偏移量跟著轉，玩家在畫面上的位置才不會晃動
    const turn = this.view.update(dt);
    if (turn) {
      turnFlat(off, turn);
      turnFlat(this.camFocus.sub(p), turn).add(p);
    }
    off.y = 0;  // 加回 p 之後，鏡頭高度跟著角色所在的地面
    // 瞄準時鏡頭往準星方向推遠（距離依武器與瞄具），看得到更遠的地方
    const k = this.player.alive ? this.player.aimK : 0;
    off.multiplyScalar(CAMERA.lookAhead + ((this.player.weapon?.def.aimLook ?? AIM_LOOK) - CAMERA.lookAhead) * k);
    const maxOff = CAMERA.maxLookAhead + Math.max(0, push - CAMERA.maxLookAhead) * k;
    if (off.length() > maxOff) off.setLength(maxOff);
    if (this.invOpen) off.set(0, 0, 0);
    off.add(p);
    if (this.killCam) this.camFocus.copy(this.killCam.focus);
    else this.camFocus.lerp(off, 1 - Math.exp(-dt * 6));
    this.shake = Math.max(0, this.shake - dt * 3);
    const sx = (Math.random() - 0.5) * this.shake, sz = (Math.random() - 0.5) * this.shake;
    const fy = this.camFocus.y;
    this.view.place(this.camera, this.camFocus.x + sx, fy, this.camFocus.z + sz);
    this.placeSun(p);
  }

  /** 太陽與陰影範圍跟著 p，對齊整數像素 */
  placeSun(p) {
    const snap = (axis) => {
      const d = p.dot(axis);
      return (Math.round(d / SHADOW_TEXEL) * SHADOW_TEXEL - d);
    };
    const t = this.sun.target.position.copy(p)
      .addScaledVector(SUN_AXIS_X, snap(SUN_AXIS_X))
      .addScaledVector(SUN_AXIS_Y, snap(SUN_AXIS_Y));
    this.sun.position.copy(t).add(SUN_OFFSET);
  }

  /**
   * 只顯示玩家視線內的敵人：俯視角的緊張感來源。
   * 視野距離見 Player.sight：所有方向 base 公尺，瞄準時準星方向的扇形延伸到 far。
   * 身體只露出一部分時整隻都算「看得到」（血條照常顯示），
   * 身體本身由可視圖裁切，只畫出視野內的部分（見 makeVisClip）。
   * 頭上的 ! / ? 不會被裁切，身體中心露出來才顯示；只露出武器或只有標記紅光時不顯示。
   */
  updateVisibility(sight = this.player.sight) {
    const p = this.player, w = this.world;
    const afterimage = armorAfterimage(p.armor); // 殘影：看不到之後繼續顯示幾秒（焚風的披風、面具）
    // 同一角色的可見度與樓板遮擋檢查共用包圍盒，只有走到需要尺寸的分支才量。
    let measuredEnemy;
    const boundsFor = (enemy) => {
      if (measuredEnemy !== enemy) {
        measureSeenBounds(enemy);
        measuredEnemy = enemy;
      }
      return _seenBounds;
    };
    w.updatePlatformCutaway(p.pos);
    this.ground.update(sight);
    this.quests?.updateVisibility(sight);
    this.operations?.updateVisibility(sight);
    for (const r of this.remains) {
      const deck = w.deckAt(r.pos.x, r.pos.z, r.pos.y);
      r.found ||= !p.alive || this.bodySeen(r, deck?.height ?? r.pos.y, sight);
      r.mesh.visible = r.found && (deck ? !w.isDeckFaded(deck) : !w.floorBlocks(p.pos, r.pos));
    }
    for (const e of this.enemies) {
      const deck = w.deckAt(e.pos.x, e.pos.z, e.pos.y);
      const footY = deck?.height ?? e.pos.y;
      e.clip.setFootHeight(footY, !e.dead && !!deck);
      if (e.dead) {
        // 屍體：玩家看到（哪怕只露出一部分）之後就一直完整顯示；還沒發現、在陰影裡的不顯示
        if (!e.corpseFound && (!p.alive || this.partlySeen(e, footY, sight, boundsFor))) {
          e.corpseFound = true;
          e.clip.set(false);
          e.clip.hide(false); // 死在視野外的，活著時最後一次設定是整隻不畫
        }
        e.mesh.visible = !!e.corpseFound && (deck ? !w.isDeckFaded(deck) : !w.floorBlocks(p.pos, e.pos));
        continue;
      }
      const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
      const seen = this.partlySeen(e, footY, sight, boundsFor);
      if (seen) e.seenAt = this.elapsed;
      // 隊友正看著的 Boss 整隻顯示，視野陰影照常蓋在上面
      const shared = p.alive && !!e.isBoss && this.simulationAllies.some((ally) => ally.alive && ally.sees && ally.target === e);
      // 被標記（探知範圍內、探測箭的探測區內、奧托的熟人看著、殘影時間內）：整個剪影描紅光，隔著牆和樓板也看得到。
      // 身體不受標記影響，仍依視野顯示全部、一部分或完全不顯示。
      const marked = p.alive && ((this.revealT > 0 && d < this.revealR) || this.scout.covers(e.pos) || !!this.events?.local.shows(e) ||
        (!seen && afterimage > 0 && e.seenAt != null && this.elapsed - e.seenAt <= afterimage));
      e.clip.set(p.alive && !shared);
      e.clip.hide(p.alive && !seen && !shared);
      e.clip.mark(marked);
      e.clip.seen(p.alive && (seen || shared));
      e.indicator.userData.show(!p.alive || shared || (seen && this.bodySeen(e, footY, sight)));
      // 一定要是布林值：Three.js 只略過 visible === false，undefined 會當成看得見，全圖的敵人每幀都要檢查
      // 玩家死亡後整隻顯示，樓板擋住的除外
      e.mesh.visible = p.alive ? marked || seen || shared : !w.floorBlocks(p.pos, e.pos) && (!deck || !this.deckHidesEnemy(p.pos, e, footY, boundsFor));
    }
  }

  /** 看得到的敵人和傭兵合併成骨架網格。剛出現或換過裝備的先用零件畫，一幀只合併一個，避免卡頓 */
  mergeVisible() {
    const e = this.enemies.find(({ mergesModel, mesh }) => mergesModel && mesh.visible && !mesh.userData.merge && !mesh.userData.fall?.active);
    if (e) mergeChibi(e.mesh, e.clip);
  }

  /** 只有整個模型的水平範圍都被遮住才隱藏角色，其餘交給著色器沿橋面視野邊界裁切。 */
  deckHidesEnemy(from, enemy, deckY, boundsFor = measureSeenBounds) {
    const w = this.world;
    const y = deckY + surfaceSightLift(from.y, deckY) - 1;
    if (!w.floorBlocks(from, { x: enemy.pos.x, y, z: enemy.pos.z })) return false;
    const { min, max } = boundsFor(enemy);
    for (const x of [min.x, max.x]) {
      for (const z of [min.z, max.z]) {
        if (!w.floorBlocks(from, { x, y, z })) return false;
      }
    }
    return true;
  }

  /** 腳下平面 footY 上的某一點看不看得到，回傳檢查用的函式 (x, z) => boolean */
  groundSight(footY, s) {
    const p = this.player, w = this.world;
    const y = footY + surfaceSightLift(p.pos.y, footY) - 1;
    return (x, z) => {
      const ax = x - p.pos.x, az = z - p.pos.z;
      const dd = Math.hypot(ax, az);
      const range = dd < s.base ? s.base
        : Math.abs(angleDiff(s.yaw, Math.atan2(ax, az))) < s.cone ? s.far : s.base;
      return dd < range && w.hasSightLOS(p.pos.x, p.pos.z, x, z, p.pos.y, y);
    };
  }

  /** 身體（中心與左右兩側）看不看得到，不算伸出去的武器和肢體 */
  bodySeen(e, footY, s = this.player.sight, seen = this.groundSight(footY, s)) {
    const p = this.player;
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    const nx = d > 1e-4 ? -dz / d : 1, nz = d > 1e-4 ? dx / d : 0;
    return SEEN_OFFSETS.some((o) => seen(e.pos.x + nx * o, e.pos.z + nz * o));
  }

  /** 只檢查腳下平面的能見度，整個模型由相同的地面視野邊界裁切。 */
  partlySeen(e, footY, s = this.player.sight, boundsFor = measureSeenBounds) {
    const p = this.player;
    if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) > Math.max(s.base, s.far) + 2) return false;
    const seen = this.groundSight(footY, s);
    if (this.bodySeen(e, footY, s, seen)) return true;
    // 模型前後伸出的武器或肢體也可能先越過陰影邊界。
    const { min, max } = boundsFor(e);
    for (const x of [min.x, e.pos.x, max.x]) {
      for (const z of [min.z, e.pos.z, max.z]) {
        if (seen(x, z)) return true;
      }
    }
    return false;
  }

  // =========================================================
  //  戰鬥
  // =========================================================
  /** 攻擊能命中不同隊的傭兵及不同陣營，包含戰鬥範圍內的第三方。 */
  targetsFor(attacker, from = attacker.pos) {
    return this.actors.filter((other) => other.alive && other !== attacker &&
      !sameCombatSide(attacker, other) && (attacker.canHit?.(other) ?? true) &&
      (!from || !this.world.floorBlocks(from, other.pos)));
  }

  nearbyMercenary(pos, range) {
    const r2 = range * range;
    return this.mercenaries.some((m) => m.alive && m.pos.distanceToSquared(pos) <= r2);
  }

  /** 子彈的上下斜率：從槍口飛向瞄準點的高度（aimY）。 */
  slopeTo(origin, aimX, aimY, aimZ) {
    const d = Math.max(0.05, Math.hypot(aimX - origin.x, aimZ - origin.z));
    return (aimY - origin.y) / d;
  }

  aimHeightFor(shooter) {
    if (shooter === this.player) return this.aimPoint;
    const t = shooter.target || shooter;
    const h = this.world.visibleBodyHeight(shooter.pos, t.mesh.position, t.mesh.scale.y) ?? 1;
    return _v2.set(t.pos.x, t.mesh.position.y + h, t.pos.z);
  }

  /** 有樓板時也比對彈道高度，避免同一個平面位置上不同樓層的人互相擋彈。 */
  rangedHitDist(origin, dx, dz, slope, target, radius = HIT_RADIUS, minDist = 0) {
    const t = target.pos;
    const near = rayCircle(origin.x, origin.z, dx, dz, t.x, t.z, radius);
    if (near == null) return null;
    const bottom = target.mesh.position.y + 0.08, top = target.mesh.position.y + 1.65 * target.mesh.scale.y;
    const center = (t.x - origin.x) * dx + (t.z - origin.z) * dz;
    const start = Math.max(minDist, near);
    if (Math.abs(slope) < 1e-5) {
      return origin.y >= bottom && origin.y <= top && start <= 2 * center - near ? start : null;
    }
    const yEnter = (bottom - origin.y) / slope, yExit = (top - origin.y) / slope;
    const entry = Math.max(start, Math.min(yEnter, yExit));
    const exit = Math.min(2 * center - near, Math.max(yEnter, yExit));
    return entry <= exit ? entry : null;
  }

  /** 槍口往前伸時，仍需能從射手的位置看到實際命中處。 */
  canReachImpact(from, shot, dx, dz, slope, distance) {
    return this.world.hasLOS(from.x, from.z, shot.x + dx * distance, shot.z + dz * distance,
      from.y, shot.y + slope * distance - 1);
  }

  bladeParryImpact(shooter, from, origin, dx, dz, slope, limit, speed = Infinity) {
    const p = this.player;
    if (!p.parry || !p.alive || p.invuln || this.invOpen || !p.weapon?.def.bladeParry ||
        shooter === p || sameCombatSide(shooter, p) || shooter.canHit?.(p) === false) return null;
    const time = this.elapsed - p.parry.start;
    if (time >= BLADE_PARRY.window) return null;
    const rx = origin.x - p.pos.x, rz = origin.z - p.pos.z;
    const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw);
    const forward = (rx * fx + rz * fz) * PARRY_SIDE;
    const lateral = rx * fz - rz * fx;
    const forwardSpeed = (dx * fx + dz * fz) * PARRY_SIDE;
    const lateralSpeed = dx * fz - dz * fx;
    // 裁切扇形兩側；飛行物通過最靠近玩家的位置後，已經是在遠離玩家。
    let start = 0;
    let stop = Math.min(limit, -(rx * dx + rz * dz), (BLADE_PARRY.window - time) * speed);
    for (const side of [-1, 1]) {
      const edge = forward + side * lateral, speedAcross = forwardSpeed + side * lateralSpeed;
      if (speedAcross > 1e-8) start = Math.max(start, -edge / speedAcross);
      else if (speedAcross < -1e-8) stop = Math.min(stop, -edge / speedAcross);
      else if (edge < -1e-8) return null;
    }
    if (start >= stop - 1e-7) return null;
    const d = this.rangedHitDist(origin, dx, dz, slope, p, HIT_RADIUS + p.radius, start);
    if (d == null || d >= stop || !this.canReachImpact(from, origin, dx, dz, slope, d)) return null;
    return new THREE.Vector3(origin.x + dx * d, origin.y + slope * d, origin.z + dz * d);
  }

  bladeParryContact(pos) {
    const p = this.player;
    if (p.parry.contact == null) {
      p.parry.contact = this.elapsed;
      this.achievements?.add('parries');
      playLayers(PARRY_CLANG, PLAYER_MELEE_VOLUME);
    }
    p.parryReadyAt = this.elapsed;
    this.effects.parrySparks(pos);
  }

  bladeParryDirection(pos) {
    const aim = this.parryAim;
    const yaw = Math.hypot(aim.x - pos.x, aim.z - pos.z) > 1.5
      ? Math.atan2(aim.x - pos.x, aim.z - pos.z) : this.player.yaw;
    return { dx: Math.sin(yaw), dz: Math.cos(yaw), slope: this.slopeTo(pos, aim.x, aim.y, aim.z) };
  }

  /** 浪人彈開的飛行物往隨機方向偏飛，之後不會傷人。 */
  strayDirection(pos, dx, dz) {
    const yaw = Math.atan2(-dx, -dz) + rand(...RONIN_PARRY.strayTurn) * (Math.random() < 0.5 ? -1 : 1);
    this.effects.parrySparks(pos, 2);
    this.effects.parryRing(pos, this.view);
    return { dx: Math.sin(yaw), dz: Math.cos(yaw), slope: rand(0, 0.35) };
  }

  /** 只檢查飛行物實際飛過的線段，子彈停在牆上後不會讓牆另一側的人警戒。 */
  warnNearbyOfShot(shooter, from, origin, dx, dz, slope, distance, hit = null) {
    if (distance <= 0) return;
    const lenSq = 1 + slope * slope;
    const endX = dx * distance, endY = slope * distance, endZ = dz * distance;
    const minX = Math.min(0, endX) - NEAR_SHOT_RANGE, maxX = Math.max(0, endX) + NEAR_SHOT_RANGE;
    const minY = Math.min(0, endY) - NEAR_SHOT_RANGE, maxY = Math.max(0, endY) + NEAR_SHOT_RANGE;
    const minZ = Math.min(0, endZ) - NEAR_SHOT_RANGE, maxZ = Math.max(0, endZ) + NEAR_SHOT_RANGE;
    for (const e of this.enemies) {
      if (e === hit || e === shooter || e.truce?.lets(shooter)) continue;
      const { x, y, z } = e.pos;
      const ox = x - origin.x, oy = y + 1 - origin.y, oz = z - origin.z;
      // 先以來彈線段外擴的盒子排除遠處角色，再算精確距離與遮擋。
      if (ox < minX || ox > maxX || oy < minY || oy > maxY || oz < minZ || oz > maxZ) continue;
      if (!(e.canReactToShot || (e.alive && e.noteShot)) || sameCombatSide(shooter, e) || shooter.canHit?.(e) === false) continue;
      const along = Math.max(0, Math.min(distance, (ox * dx + oy * slope + oz * dz) / lenSq));
      if ((ox - dx * along) ** 2 + (oy - slope * along) ** 2 + (oz - dz * along) ** 2 > NEAR_SHOT_RANGE ** 2) continue;
      const atX = origin.x + dx * along, atY = origin.y + slope * along, atZ = origin.z + dz * along;
      if (!this.world.hasLOS(x, z, atX, atZ, y, atY - 1)) continue;
      e.noteShot?.(shooter);
      if (e.canReactToShot) e.reactToShot(from, shooter);
    }
  }

  /** 火槍開火前每幀呼叫：通知會看預警閃避的敵人（白渡鴉）。limit 是紅線長度，eta 是離開火還有幾秒 */
  warnOfGun(shooter, origin, yaw, limit, eta) {
    for (const e of this.enemies) if (e !== shooter && !e.dead) e.onGunThreat?.(shooter, origin, yaw, limit, eta);
  }

  warnMercenariesOfGun(shooter, origin, yaw, slope, limit) {
    this.warnOfGun(shooter, origin, yaw, limit, Math.max(0, shooter.aimDuration - shooter.aimT));
    if (!this.mercenaries.length) return;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const from = shooter.pos;
    shooter.shotEvasionChecks ??= new Set();
    this.checkMercenaryEvasion({ shooter, origin, from, dx, dz, slope }, limit, null,
      shooter.shotEvasionChecks, Math.max(0, shooter.aimDuration - shooter.aimT));
  }

  /** 正在開火露頭：遠程開火後 EXPOSE.time 秒內，或正在拉弓。這時矮掩體不一定擋得住（EXPOSE.pierce） */
  isExposed(t) {
    return t.exposedUntil > this.elapsed || (t === this.player ? t.weapon?.kind === 'bow' && t.weapon.drawK > 0 : t.drawK > 0);
  }
  /** 從 from 射 t 有沒有機會打中：中間沒有掩體，或只隔著矮掩體而他正露頭 */
  canShoot(from, t) {
    const { world } = this;
    return !world.coverBetween(from.x, from.z, t.pos.x, t.pos.z) || (this.isExposed(t) && world.lowCoverBetween(from, t.pos));
  }

  checkMercenaryEvasion(ray, limit, cover, checked, timeToImpact) {
    const { shooter, origin = ray, from, dx, dz, slope, isPlayer, crit, pastCover, speed } = ray;
    if (ray.smash || shooter.breaksCover) cover = Infinity;
    for (const member of this.mercenaries) {
      if (!member.alive || member.invuln || checked.has(member) || member === shooter ||
          sameCombatSide(shooter, member) || shooter.canHit?.(member) === false) continue;
      const d = this.rangedHitDist(origin, dx, dz, slope, member);
      if (d == null || d >= limit) continue;
      if (cover == null) {
        // 只有預測路徑真的靠近傭兵時，才額外查射線前方的掩體。
        limit = this.world.shotDist(origin.x, origin.y, origin.z, dx, slope, dz, limit);
        cover = this.world.coverDist(origin.x, origin.z, dx, dz, limit, from.x, from.z);
      }
      if (d >= limit || ((pastCover || d > cover) && !(isPlayer && (member === crit || member.brandT > 0)) && !this.isExposed(member)) ||
          !this.canReachImpact(from, origin, dx, dz, slope, d)) continue;
      checked.add(member);
      const lateral = (member.pos.x - origin.x) * dz - (member.pos.z - origin.z) * dx;
      const clearance = Math.max(0, HIT_RADIUS - Math.abs(lateral));
      const answer = member.tryShotEvasion(shooter, Math.atan2(dx, dz), timeToImpact ?? d / speed, lateral, clearance);
      if (answer === 'later') checked.delete(member); // 現在閃不了，下一幀再問
    }
  }

  /**
   * 火器：瞬間命中，可多顆彈丸。critTarget：打中這個目標就爆擊（看頭盔、套用爆擊倍率）。
   * def 是裝上彈藥後的射擊數值（Weapon.shot），pen = 穿甲等級。
   * 玩家爆擊可以射穿矮掩體。實心牆、樓板與地形始終擋住彈道。
   */
  fireHitscan(shooter, isPlayer, origin, yaw, spread, def, dmgMul, critTarget = null, lockedSlope = null) {
    if (def.speed) { this.fireShell(shooter, isPlayer, origin, yaw, spread, def, dmgMul, critTarget); return; }
    if (isPlayer && this.achievements) this.achievements.fired = true;
    shooter.exposedUntil = this.elapsed + EXPOSE.time;
    const checked = shooter.shotEvasionChecks ?? new Set();
    shooter.shotEvasionChecks = null;
    let slope = lockedSlope;
    if (slope == null) {
      const aim = this.aimHeightFor(shooter);
      slope = this.slopeTo(origin, aim.x, aim.y, aim.z);
    }
    this.onAttack(shooter, origin, yaw, { hitscan: true, spread, pellets: def.pellets });
    const targets = this.targetsFor(shooter, null);
    const hitInfo = { hit: false, crit: false, armor: false, cover: false };
    for (let i = 0; i < (def.pellets || 1); i++) {
      const a = yaw + (Math.random() + Math.random() - 1) * spread;
      this.traceBullet({ shooter, origin, from: shooter.pos, isPlayer,
        dx: Math.sin(a), dz: Math.cos(a), slope, range: def.range,
        damage: def.damage * dmgMul, pen: def.pen ?? 0, smash: def.smash, critTarget, checked, targets, parried: false, scatter: def.pellets > 1, color: def.color, smoke: def.smoke }, hitInfo);
    }
    if (hitInfo.crit) this.onCrit();
    else if (hitInfo.hit) this.hitSound(hitInfo.armor);
    else if (hitInfo.cover) this.onGapBlocked();
    this.gunReport(shooter, isPlayer, origin, yaw, def);
  }

  /** 火器射出會飛行、命中就爆炸的砲彈（def.speed、def.splash）：巴爾薩的手砲 */
  fireShell(shooter, isPlayer, origin, yaw, spread, def, dmgMul, crit) {
    shooter.shotEvasionChecks = null;
    this.fireProjectile(shooter, isPlayer, origin, yaw, spread, {
      type: 'cannonball', damage: def.damage * dmgMul, pen: def.pen, blunt: def.blunt, speed: def.speed, range: def.range, smash: def.smash, fizzle: true,
      splash: def.splash, knock: def.knock, stagger: def.stagger, crit, weaponId: shooter.weapon?.id, silent: true,
    });
    this.gunReport(shooter, isPlayer, origin, yaw, def);
  }

  /** 火器開火的火光、煙、槍聲與噪音 */
  gunReport(shooter, isPlayer, origin, yaw, def) {
    this.effects.muzzle(origin, isPlayer);
    this.effects.smoke(origin, yaw, def.smoke);
    const tone = def.smash ? 0.55 : def.pellets > 1 ? 0.65 : 0.8;
    // 一發（含所有彈丸）打得越重，回音越明顯；80 傷害以下的槍只有短而小的回音。只看槍本身，不算彈藥的傷害倍率
    const power = def.blast ?? def.damage * (def.pellets || 1);
    const echo = power < 80 ? 0.35 : Math.min(1, 0.4 + (power - 80) / 100);
    const loud = Math.min(1, (def.noise ?? 36) / 36); // 噪音低的槍（刺客長銃）聽起來也小聲
    if (isPlayer) {
      playShot(0.75 * loud, tone, echo * loud);
      this.shake = Math.min(this.shake + 0.55, 1);
      this.ui.flashGun();
      this.makeNoise(origin, def.noise);
    } else this.enemySound(shooter, 'gun', origin, (vol, pan) => playShot(vol * loud, tone, echo * loud, pan));
  }

  /** 彈丸或飛行物從 origin 往 (dx, dz) 飛了 distance 公尺：通知場上有東西可以射的 Boss（索爾坎的銅鈴）。 */
  shotPassed(shooter, origin, dx, dz, distance) {
    for (const boss of this.bosses) if (!boss.dead) boss.onShotPassed?.(shooter, origin, dx, dz, distance);
  }

  /** 解析一顆彈丸的路徑，刀返後從接觸點重新解析。 */
  traceBullet(shot, info) {
    const { shooter, origin, from, isPlayer, dx, dz, slope, range, damage, pen, critTarget, checked, parried } = shot;
    const pierceT = isPlayer ? critTarget : null;
    let best = this.world.shotDist(origin.x, origin.y, origin.z, dx, slope, dz, range);
    const coverD = shot.smash ? best : this.world.coverDist(origin.x, origin.z, dx, dz, best, from.x, from.z);
    if (this.mercenaries.length) {
      this.checkMercenaryEvasion({ shooter, origin, from, dx, dz, slope, isPlayer, crit: critTarget }, best, coverD, checked, 0);
    }
    let hit = null, behind = null, behindD = Infinity;
    for (const t of shot.targets ?? this.targetsFor(shooter, null)) {
      if (t.invuln) continue;
      const d = this.rangedHitDist(origin, dx, dz, slope, t);
      if (d == null || d >= best || !this.canReachImpact(from, origin, dx, dz, slope, d)) continue;
      if (d > coverD && t !== pierceT && !(isPlayer && t.brandT > 0) && !(this.isExposed(t) && Math.random() < EXPOSE.pierce)) {
        if (d < behindD) { behind = t; behindD = d; }
        continue;
      }
      best = d; hit = t;
    }
    const contact = this.bladeParryImpact(shooter, from, origin, dx, dz, slope, hit ? best : Math.min(best, coverD));
    if (contact) {
      this.warnNearbyOfShot(shooter, from, origin, dx, dz, slope, (contact.x - origin.x) * dx + (contact.z - origin.z) * dz);
      this.effects.shotTrail(origin, contact, 0xff7a5a, shot.scatter);
      this.bladeParryContact(contact);
      if (!parried) {
        this.traceBullet({ ...shot, ...this.bladeParryDirection(contact), shooter: this.player,
          from: { x: contact.x, y: contact.y - 1, z: contact.z }, origin: contact, isPlayer: true,
          critTarget: this.aimTarget, checked: new Set(), targets: this.targetsFor(this.player, null), parried: true }, info);
      }
      return;
    }
    if (!hit && coverD < best && !pierceT) {
      best = coverD;
      info.cover ||= !!behind && isPlayer;
    }
    const end = new THREE.Vector3(origin.x + dx * best, origin.y + slope * best, origin.z + dz * best);
    this.shotPassed(shooter, origin, dx, dz, best);
    const guard = hit?.interceptRanged?.(shooter, from);
    if (guard === 'evade') {
      this.traceBullet({ ...shot, targets: (shot.targets ?? this.targetsFor(shooter, null)).filter((t) => t !== hit) }, info);
      return;
    }
    if (guard === 'block') {
      this.effects.shotTrail(origin, end, isPlayer ? 0xffe08a : 0xff7a5a, shot.scatter);
      this.effects.impact(end, ARMOR_COLOR);
      this.warnNearbyOfShot(shooter, from, origin, dx, dz, slope, best, hit);
      return;
    }
    if (guard) {
      this.effects.shotTrail(origin, end, isPlayer ? 0xffe08a : 0xff7a5a, shot.scatter);
      const stray = this.strayDirection(end, dx, dz);
      const d = this.world.shotDist(end.x, end.y, end.z, stray.dx, stray.slope, stray.dz, RONIN_PARRY.strayRange);
      this.effects.shotTrail(end, new THREE.Vector3(end.x + stray.dx * d, end.y + stray.slope * d, end.z + stray.dz * d), 0xffbe62);
      this.warnNearbyOfShot(shooter, from, origin, dx, dz, slope, best, hit);
      return;
    }
    this.effects.shotTrail(origin, end, shot.color ?? (isPlayer ? 0xffe08a : 0xff7a5a), shot.scatter, shot.smoke);
    if (hit) {
      const crit = hit === critTarget || (isPlayer && hit.brandT > 0);
      this.applyDamage(hit, damage * (crit ? (isPlayer ? CRIT_MUL : ENEMY_CRIT_MUL) : 1), shooter, { crit, kind: 'ranged', pen, attackFrom: from, weaponId: shot.weaponId });
      this.effects.impact(end, this.hitColor(crit));
      info.hit ||= isPlayer;
      info.crit ||= crit && isPlayer;
      info.armor ||= isPlayer && !this.lastHit.pen;
    } else if (best < range) this.effects.impact(end, 0xc8b89a);
    this.warnNearbyOfShot(shooter, from, origin, dx, dz, slope, best, hit);
    if (!hit && behind) behind.onAttacked?.(shooter, true);
  }

  /** 砲彈 p 在目前位置爆炸，波及周圍；direct 是直接打中的人，已經算過傷害。自己人與射手不受傷，牆擋得住 */
  explodeShell(p, direct = null) {
    const { splash, shooter } = p, at = p.mesh.position.clone();
    if (!direct) { at.x -= p.dx * 0.3; at.y -= p.slope * 0.3; at.z -= p.dz * 0.3; } // 離開牆面，才不會被那道牆自己擋住
    const ground = this.world.walkHeightAt(at.x, at.z, at.y - 1);
    shellBlast(this.effects, at, splash.radius, at.y - ground < splash.radius ? ground : null);
    const vol = p.isPlayer ? Math.max(0, 1 - at.distanceTo(this.player.pos) / 60) * 0.45 : 0;
    if (vol) shellBoom(vol);
    else if (!p.isPlayer) this.enemySound(shooter, 'gun', at, (v) => shellBoom(v * 0.7));
    if (p.stray) return;
    let pen = null;
    for (const t of this.targetsFor(shooter, null)) {
      if (t === direct || t.invuln || t.airborne) continue;
      const dx = t.pos.x - at.x, dz = t.pos.z - at.z, d = Math.hypot(dx, dz);
      if (d > splash.radius + t.radius || Math.abs(t.pos.y + 1 - at.y) > splash.radius + 0.8) continue;
      if (!this.world.hasLOS(at.x, at.z, t.pos.x, t.pos.z, at.y - 1, t.pos.y)) continue;
      const mul = splash.center + (splash.edge - splash.center) * Math.min(1, d / splash.radius);
      this.applyDamage(t, p.damage * mul, shooter, { kind: p.kind, pen: p.pen, blunt: p.blunt, attackFrom: at, arms: p.arms, weaponId: p.weaponId });
      pen ||= this.lastHit.pen;
      if (splash.knock) this.cannonKnock(t, d > 0.05 ? dx : p.dx, d > 0.05 ? dz : p.dz, splash.knock, splash.stagger);
      this.effects.impact(new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z), this.hitColor(false));
    }
    if (p.isPlayer && !direct && pen != null) this.hitSound(!pen);
  }

  /** 巴爾薩的手砲打中人：擊退並硬直，強韌的敵人較輕，Boss 不受影響 */
  cannonKnock(t, dx, dz, knock, stagger) {
    if (t === this.player) this.knockPlayer(dx, dz, knock, stagger);
    else if (!t.dead && !t.isBoss) {
      addKnock(t, dx, dz, knock * (t.t.poise ?? 1));
      t.stagger(stagger);
    }
  }

  /**
   * 弓弩與能量砲：實體飛行物，有飛行時間。opt 除了射擊數值還有：
   * kind 傷害種類（預設 'ranged'），aim 指定瞄準點（只用來算高低角度），sound [ENEMY_AUDIO 的種類, 播放函式]，
   * fizzle 被刀返時直接消失、打到牆也不會插著，smash 轟穿矮掩體與窗戶（牆、樹照樣擋得住），strict 對方開火露頭也穿不過掩體，
   * blunt 鈍器，splash 命中、撞牆或飛到盡頭時爆炸（見 explodeShell），knock、stagger 直接打中的擊退與硬直，silent 發射聲由呼叫端播。
   */
  fireProjectile(shooter, isPlayer, origin, yaw, spread, opt) {
    if (isPlayer && this.achievements) this.achievements.fired = true;
    if (!opt.from) shooter.exposedUntil = this.elapsed + EXPOSE.time; // from：由幻影從那裡射出，施放的人沒有露頭
    this.onAttack(shooter, origin, yaw, { spread, speed: opt.speed });
    const a = yaw + (Math.random() + Math.random() - 1) * spread;
    const aim = opt.aim ?? this.aimHeightFor(shooter);
    const slope = this.slopeTo(origin, aim.x, aim.y, aim.z);
    const look = PROJ[opt.type] || PROJ.bolt;
    const mesh = new THREE.Mesh(look.geo, look.mat);
    mesh.position.copy(origin);
    mesh.rotation.set(-Math.atan(slope), a, 0, 'YXZ');
    this.scene.add(mesh);
    this.projectiles.push({
      x: origin.x, y: origin.y, z: origin.z, dx: Math.sin(a), dz: Math.cos(a),
      speed: opt.speed, range: opt.range, dist: 0, damage: opt.damage, pen: opt.pen ?? 0, isPlayer, shooter, mesh, arms: isPlayer ? null : armsName(shooter), crit: opt.crit || null,
      from: (opt.from ?? shooter.pos).clone(), slope, kind: opt.kind ?? 'ranged', fizzle: !!opt.fizzle, smash: !!opt.smash,
      blunt: !!opt.blunt, splash: opt.splash ?? null, knock: opt.knock ?? 0, stagger: opt.stagger ?? 0, weaponId: opt.weaponId,
      lucky: !opt.strict && Math.random() < EXPOSE.pierce, overFor: null, // 穿得過掩體的箭，與它越過掩體要打的露頭對象
      evasionChecks: new Set(),
    });
    if (opt.splash) shellTrail(this.effects, this.projectiles.at(-1));
    if (opt.silent) return;
    const launch = SOUNDS[launchSound(opt.type, shooter.weapon?.def)];
    if (isPlayer) {
      playLayers(launch, PLAYER_LAUNCH_VOLUME * (opt.power ?? 1));
      this.makeNoise(origin, opt.noise);
    } else {
      const [sound, play] = opt.sound ?? ['projectile', (vol, pan) => playLayers(launch, vol, pan)];
      this.enemySound(shooter, sound, origin, play);
    }
  }

  updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const step = Math.min(p.speed * dt, p.range - p.dist);
      if (this.mercenaries.length && !p.stray) {
        const lead = Math.min(p.speed * (SKILLS.roll.dur + MERCENARY_EVASION_REACTION_WINDOW), p.range - p.dist);
        this.checkMercenaryEvasion(p, lead, null, p.evasionChecks);
      }
      const wallD = this.world.shotDist(p.x, p.y, p.z, p.dx, p.slope, p.dz, step);
      // 掩體：離射手超過一格的擋箭；爆擊的箭可以射穿，穿過後只打得到爆擊的目標
      const coverD = p.smash ? wallD : this.world.coverDist(p.x, p.z, p.dx, p.dz, wallD, p.from.x, p.from.z);
      // 玩家的箭有爆擊目標，或場上有烙印目標時，可以穿過掩體（穿過後只打得到爆擊、烙印目標）；敵人的爆擊不能
      const targets = p.stray ? [] : this.targetsFor(p.shooter, null);
      if (p.lucky && !p.overFor && coverD < wallD) {
        p.overFor = targets.find((t) => !t.invuln && this.isExposed(t) && this.rangedHitDist(p, p.dx, p.dz, p.slope, t) != null) ?? null;
      }
      const pierce = !!p.overFor || (p.isPlayer && (!!p.crit || this.anyBranded()));
      const stopD = pierce ? wallD : Math.min(wallD, coverD);
      let best = stopD, hit = null;
      for (const t of targets) {
        if (t.invuln || t === p.evadedBy) continue;
        const d = this.rangedHitDist(p, p.dx, p.dz, p.slope, t);
        if (d == null || d >= best || !this.canReachImpact(p.from, p, p.dx, p.dz, p.slope, d)) continue;
        if ((p.pastCover || d > coverD) && t !== p.overFor && !(p.isPlayer && (t === p.crit || t.brandT > 0))) continue;
        best = d; hit = t;
      }
      const contact = !p.stray && this.bladeParryImpact(p.shooter, p.from, p, p.dx, p.dz, p.slope, hit ? best : Math.min(best, coverD), p.speed);
      if (contact) {
        this.warnNearbyOfShot(p.shooter, p.from, p, p.dx, p.dz, p.slope, (contact.x - p.x) * p.dx + (contact.z - p.z) * p.dz);
        this.bladeParryContact(contact);
        if (p.parried || p.fizzle) {
          if (p.fizzle) this.effects.impact(contact, ENERGY_COLOR);
          this.scene.remove(p.mesh);
          this.projectiles.splice(i, 1);
        } else {
          const { dx, dz, slope } = this.bladeParryDirection(contact);
          Object.assign(p, { x: contact.x, y: contact.y, z: contact.z, dx, dz, slope, dist: 0,
            shooter: this.player, isPlayer: true, crit: this.aimTarget, parried: true, pastCover: false, overFor: null,
            from: { x: contact.x, y: contact.y - 1, z: contact.z } });
          p.evasionChecks.clear();
          p.mesh.position.copy(contact);
          p.mesh.rotation.set(-Math.atan(slope), Math.atan2(dx, dz), 0, 'YXZ');
        }
        continue;
      }
      const guard = hit?.interceptRanged?.(p.shooter, p.from);
      if (guard === 'evade') { p.evadedBy = hit; continue; }
      if (guard === 'block') {
        this.warnNearbyOfShot(p.shooter, p.from, p, p.dx, p.dz, p.slope, best, hit);
        this.effects.impact(new THREE.Vector3(p.x + p.dx * best, p.y + p.slope * best, p.z + p.dz * best), ARMOR_COLOR);
        if (p.splash) { p.mesh.position.set(p.x + p.dx * best, p.y + p.slope * best, p.z + p.dz * best); this.explodeShell(p, hit); }
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }
      if (guard) {
        this.warnNearbyOfShot(p.shooter, p.from, p, p.dx, p.dz, p.slope, best, hit);
        const x = p.x + p.dx * best, y = p.y + p.slope * best, z = p.z + p.dz * best;
        p.mesh.position.set(x, y, z);
        const { dx, dz, slope } = this.strayDirection(p.mesh.position, p.dx, p.dz);
        Object.assign(p, { x, y, z, dx, dz, slope, dist: 0, range: RONIN_PARRY.strayRange, speed: p.speed * 0.6,
          stray: true, isPlayer: false, crit: null, from: { x, y: y - 1, z } });
        p.mesh.rotation.set(-Math.atan(slope), Math.atan2(dx, dz), 0, 'YXZ');
        continue;
      }
      if (pierce && coverD < best) p.pastCover = true;
      if (!p.stray) this.warnNearbyOfShot(p.shooter, p.from, p, p.dx, p.dz, p.slope, best, hit);
      if (!p.stray) this.shotPassed(p.shooter, p, p.dx, p.dz, best);
      p.x += p.dx * best; p.z += p.dz * best; p.dist += best;
      p.y += p.slope * best;
      p.mesh.position.set(p.x, p.y, p.z);
      if (hit) {
        const crit = hit === p.crit || (p.isPlayer && hit.brandT > 0);
        this.applyDamage(hit, p.damage * (crit ? (p.isPlayer ? CRIT_MUL : ENEMY_CRIT_MUL) : 1), p.shooter, { crit, kind: p.kind, pen: p.pen, blunt: p.blunt, attackFrom: p.from, arms: p.arms, weaponId: p.weaponId });
        this.effects.impact(p.mesh.position, this.hitColor(crit));
        if (crit && p.isPlayer) this.onCrit();
        else if (p.isPlayer) this.hitSound(!this.lastHit.pen);
        if (p.knock) this.cannonKnock(hit, p.dx, p.dz, p.knock, p.stagger);
        if (p.splash) this.explodeShell(p, hit);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      } else if (stopD < step) {
        // 插在牆或掩體上一段時間；能量砲直接消失
        if (p.splash) this.explodeShell(p);
        else this.effects.impact(p.mesh.position, p.fizzle ? ENERGY_COLOR : 0xc8b89a);
        if (p.fizzle) this.scene.remove(p.mesh);
        else this.stuck.push({ mesh: p.mesh, t: STUCK_TIME });
        this.projectiles.splice(i, 1);
        // 箭被掩體擋下，後面其實有人：那個人知道被攻擊了；玩家射的就提示怎麼射穿
        if (coverD < wallD) {
          let behind = null, bd = p.range - p.dist;
          for (const t of targets) {
            const d = this.rangedHitDist(p, p.dx, p.dz, p.slope, t);
            if (d != null && d < bd) { behind = t; bd = d; }
          }
          if (behind) {
            if (behind.onAttacked) behind.onAttacked(p.shooter, true);
            if (p.isPlayer) this.onGapBlocked();
          }
        }
      } else if (p.dist >= p.range - 1e-3) {
        if (p.splash) this.explodeShell(p);
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }
    for (let i = this.stuck.length - 1; i >= 0; i--) {
      if ((this.stuck[i].t -= dt) <= 0) { this.scene.remove(this.stuck[i].mesh); this.stuck.splice(i, 1); }
    }
  }

  /** 近戰突進：朝 yaw 推進 dist；前方已經貼到對手就停住（through：直接穿過去） */
  meleeLunge(attacker, isPlayer, yaw, dist, through = false) {
    const dirX = Math.sin(yaw), dirZ = Math.cos(yaw);
    if (!through) for (const t of this.targetsFor(attacker)) {
      const dx = t.pos.x - attacker.pos.x, dz = t.pos.z - attacker.pos.z;
      if (dx * dirX + dz * dirZ > 0 && Math.hypot(dx, dz) < attacker.radius + t.radius + 0.25) return;
    }
    this.world.move(attacker.pos, dirX * dist, dirZ * dist, attacker.radius);
  }

  meleeReach(attacker, target, step, yaw) {
    const dirX = Math.sin(yaw), dirZ = Math.cos(yaw);
    const dx = target.pos.x - attacker.pos.x, dz = target.pos.z - attacker.pos.z;
    if (step.width) {
      const along = dx * dirX + dz * dirZ;
      const lat = Math.abs(dx * dirZ - dz * dirX);
      return along > -0.3 && along < step.range + 0.4 && lat < step.width / 2 + 0.45;
    }
    const d = Math.hypot(dx, dz);
    return d < step.range + 0.45 && (d < 0.7 || Math.abs(angleDiff(yaw, Math.atan2(dx, dz))) < step.arc / 2);
  }

  /** 近戰前搖中，這一擊照現在的位置會不會打中 target */
  meleeThreatens(attacker, target, step) {
    const { x, y, z } = attacker.pos;
    return target.alive && !target.invuln && !target.airborne && target !== attacker &&
      !sameCombatSide(attacker, target) && attacker.canHit?.(target) !== false &&
      this.meleeReach(attacker, target, step, attacker.yaw) &&
      !this.world.floorBlocks(attacker.pos, target.pos) && !this.world.bigGap(y, target.pos.y) &&
      this.world.hasLOS(x, z, target.pos.x, target.pos.z, y);
  }

  /** 近戰前搖每幀呼叫：通知會閃避的 Boss（賈許）與傭兵。玩家的揮砍由 onPlayerAttack 通知 Boss */
  warnOfMelee(attacker, step, timeToImpact, attack) {
    if (attacker !== this.player) for (const boss of this.bosses) {
      if (boss.onMeleeThreat && this.meleeThreatens(attacker, boss, step)) boss.onMeleeThreat(attacker, timeToImpact);
    }
    if (!this.mercenaries.length) return;
    const checked = attack.evasionChecks ??= new Set();
    const { x, z } = attacker.pos;
    for (const member of this.mercenaries) {
      if (checked.has(member) || !this.meleeThreatens(attacker, member, step)) continue;
      checked.add(member);
      const distance = Math.hypot(member.pos.x - x, member.pos.z - z);
      if (member.tryMeleeEvasion(attacker, Math.max(0, timeToImpact), Math.max(0, step.range + 0.45 - distance)) === 'later') checked.delete(member);
    }
  }

  /** 播放近戰聲：玩家固定音量，敵人依距離與方向 */
  playMelee(attacker, layers, origin = attacker.pos, kind = 'melee') {
    if (attacker === this.player) playLayers(layers, PLAYER_MELEE_VOLUME);
    else this.enemySound(attacker, kind, origin, (vol, pan) => playLayers(layers, vol, pan));
  }

  /** 前搖快結束時先播揮砍聲，最響的時候剛好打中。left 是離出刀還有幾秒，每一段（weapon.melee）只播一次 */
  meleeSwing(attacker, step, left) {
    const w = attacker.weapon, m = w.melee, sound = swingSound(w, step);
    if (left > sound.lead || m.swung) return;
    m.swung = true;
    this.playMelee(attacker, sound.layers, attacker.pos, 'meleeSwing');
  }

  /** 近戰打到 t 的特效，接在 hitTarget() 之後呼叫。hit 是它的回傳值（false = 隔著掩體或高低差，無效），yaw 是攻擊方向，tint 指定火花顏色 */
  showMeleeHit(t, yaw, step, hit, side = 1, tint = null) {
    const pos = new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z);
    if (hit) this.effects.meleeHit(pos, yaw, step, this.hitColor(false), { side, tint, blocked: !!this.lastHit && !this.lastHit.pen });
    else this.effects.impact(pos, GAP_COLOR);
  }

  /**
   * 近戰判定：扇形（劍、刀）或直線貫穿（長槍）。回傳打中幾個人。
   * struck：突進每一幀都判定時，記錄已經打過的對手（Set），同一趟不重複打，揮砍的特效與聲音也只出一次
   * tint：刀光、斬痕與火花改用這個顏色（連舞補上的斬擊）
   * step.damageOnly：只造成傷害，沒有擊退和硬直，也不會打斷對方的動作
   */
  meleeStrike(attacker, isPlayer, step, yaw, dmgMul, backstabMul, noise, stepIdx = 0, struck = null, tint = null) {
    const fresh = !struck?.size;
    struck?.add(attacker);
    const dirX = Math.sin(yaw), dirZ = Math.cos(yaw);
    const ax = attacker.pos.x, az = attacker.pos.z;
    const side = stepIdx % 2 === 0 ? 1 : -1; // 與 poseWeapon 的揮砍方向一致
    const wdef = attacker.weapon && attacker.weapon.def;
    let blocked = false, pierced = false, struckPos = null;
    if (fresh) this.effects.slash(attacker.pos, yaw, step, tint ?? (isPlayer ? wdef?.trail : ENEMY_BLADE), side);
    let hits = 0;
    for (const t of this.targetsFor(attacker)) {
      if (t.invuln || t.airborne || struck?.has(t)) continue; // 跳在空中的砍不到（子彈打得到）
      const dx = t.pos.x - ax, dz = t.pos.z - az;
      // 近戰構不到高低差太大的對手（也沒有爆擊）
      if (!this.meleeReach(attacker, t, step, yaw) || this.world.bigGap(attacker.pos.y, t.pos.y) ||
          !this.world.hasLOS(ax, az, t.pos.x, t.pos.z, attacker.pos.y)) continue;
      struck?.add(t);
      if (t.evadeMelee?.(attacker)) continue;
      let dmg = step.damage * dmgMul;
      const o = { kind: 'melee', pen: step.pen ?? wdef?.pen ?? 0, blunt: step.blunt };
      // 背刺：從背後出手，或對方還沒察覺（短刀背刺無視盔甲）
      if (isPlayer && backstabMul > 1 && !t.noBackstab) {
        const behind = Math.abs(angleDiff(t.yaw, Math.atan2(ax - t.pos.x, az - t.pos.z))) > 1.9;
        if (behind || t.resting) {
          dmg *= backstabMul;
          o.ignoreArmor = !!wdef?.backstabPierce;
        }
      }
      if (!this.hitTarget(t, dmg, attacker, attacker.pos, o)) {
        // 隔著掩體砍不痛（攻擊者離掩體超過一格才會發生，例如長槍隔著掩體刺）
        this.showMeleeHit(t, yaw, step, false);
        if (isPlayer) this.onGapBlocked();
        continue;
      }
      // 擊退＋硬直（重擊加倍）；玩家被打只會被推開、短暫踉蹌
      let knock = step.knock ?? (step.heavy ? 1.0 : 0.5);
      const stag = step.stagger ?? (step.heavy ? 0.5 : 0.22);
      const kx = dx || dirX, kz = dz || dirZ;
      if (step.damageOnly) { /* 不推開、不打斷 */ }
      else if (t !== this.player) {
        if ((step.slam || step.dash) && t.isBoss) knock = Math.min(knock, BOSS_KNOCK);
        if (!t.dead && !(step.alt && t.isBoss)) { addKnock(t, kx, kz, knock * (t.t.poise ?? 1)); t.stagger(stag); }
        if (step.slam && !t.isBoss && !t.dead) t.slam = { t: SLAM_TIME, stun: step.slam };
      } else if (t.alive) this.knockPlayer(kx, kz, knock, 0.15);
      // 配件：鋸齒刃命中造成流血（要打穿盔甲）
      const pen = this.lastHit.pen;
      if (step.bleed && pen && t.status && t.alive) t.status.add('bleed', attacker);
      if (pen) pierced ||= !!this.lastHit.piece; else blocked = true;
      struckPos ??= t.pos;
      this.showMeleeHit(t, Math.atan2(kx, kz), step, true, side, tint);
      hits++;
    }
    // 沒有前搖可以提早播的攻擊（拳頭、槍托），在出手時才播揮砍聲
    if (fresh && !tint && !attacker.weapon?.melee?.swung) this.playMelee(attacker, swingSound(attacker.weapon, step).layers, attacker.pos, 'meleeSwing');
    const ground = fresh && groundLayers(attacker.weapon, step);
    if (ground) this.playMelee(attacker, ground);
    if (hits) {
      this.playMelee(attacker, hitLayers(attacker.weapon, step, { blocked, pierced }), struckPos);
      if (isPlayer) this.shake = Math.min(this.shake + (step.heavy ? 0.45 : 0.22), 0.8);
    }
    if (isPlayer && fresh) this.makeNoise(attacker.pos, noise);
    return hits;
  }

  /**
   * 砸地攻擊：同一高度的對手受傷並向外擊退，傷害隨距離在中心值與邊緣值間變化。
   * 玩家震地擊使用法術傷害，鐵拳的物理砸擊由 def 提供穿甲與遮蔽物規則。
   */
  groundImpact(attacker, pos, def) {
    const isPlayer = attacker === this.player;
    let hits = 0;
    for (const t of this.targetsFor(attacker, pos)) {
      if (t.invuln || t.airborne) continue;
      const dx = t.pos.x - pos.x, dz = t.pos.z - pos.z;
      const d = Math.hypot(dx, dz);
      if (d > def.radius + t.radius || this.world.bigGap(pos.y, t.pos.y)) continue;
      if (def.blockWalls && !this.world.hasLOS(pos.x, pos.z, t.pos.x, t.pos.z, pos.y)) continue;
      const k = Math.min(1, d / def.radius);
      this.applyDamage(t, def.dmgCenter + (def.dmgEdge - def.dmgCenter) * k, attacker, { kind: def.kind ?? 'magic', pen: def.pen, blunt: def.blunt });
      const kx = d > 0.05 ? dx : Math.sin(attacker.yaw), kz = d > 0.05 ? dz : Math.cos(attacker.yaw);
      if (t !== this.player) {
        if (!t.dead) { addKnock(t, kx, kz, def.knock * (t.t.poise ?? 1)); t.stagger(def.stagger); }
      } else if (t.alive) this.knockPlayer(kx, kz, def.knock, 0.3);
      this.effects.impact(new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z), 0xd03030);
      hits++;
    }
    if (def.kind === 'ranged') blast(this.effects, _v.set(pos.x, pos.y + 0.4, pos.z), def.radius, pos.y); // 炸彈
    else quake(this.effects, pos, def.radius, !isPlayer);
    if (isPlayer) {
      playLayers(GROUND.stomp, PLAYER_MELEE_VOLUME);
      this.shake = Math.min(this.shake + (hits ? 0.7 : 0.5), 1);
      this.makeNoise(pos, def.noise);
    } else this.enemySound(attacker, 'slam', pos);
    return hits;
  }

  // =========================================================
  //  符文與刻印
  // =========================================================
  /** 共用網格：石壁、烙印圈 */
  makeSpellMeshes() {
    const shared = (o) => { o.userData.shared = true; return o; };
    this.wallGeo = shared(new THREE.BoxGeometry(CELL * 0.98, WALL_H, CELL * 0.98).translate(0, WALL_H / 2, 0));
    this.wallMat = shared(new THREE.MeshStandardMaterial({ color: 0x8b8579, roughness: 0.95 }));
    this.wallCapGeo = shared(new THREE.BoxGeometry(CELL * 1.02, 0.08, CELL * 1.02).translate(0, WALL_H, 0));
    this.wallCapMat = shared(new THREE.MeshStandardMaterial({ color: 0x6f6a60, roughness: 0.9 }));
    this.brandGeo = shared(new THREE.RingGeometry(0.62, 0.78, 32).rotateX(-Math.PI / 2));
    this.brandMat = shared(new THREE.MeshBasicMaterial({ color: BRAND_COLOR, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  }

  /** 自身型符文。失敗時回傳原因，呼叫端不扣魔力。 */
  castSelfRune(owner, def) {
    if (def.bossSummon) {
      const why = this.summons.cast(owner, def);
      if (why) return why;
      this.effects.impact(owner.mesh.position.clone().add(new THREE.Vector3(0, 1, 0)), 0x8bd7ff);
      playTone(520, 0.25, 0.08, 'sine');
      playTone(780, 0.35, 0.05, 'sine');
    } else if (def === RUNES.reveal) {
      this.revealT = def.dur;
      this.revealR = def.radius;
      this.effects.shockwave(owner.pos, def.radius * 0.35);
      playTone(520, 0.25, 0.08, 'sine');
      playTone(780, 0.35, 0.05, 'sine');
    } else if (def === RUNES.mend) {
      owner.mend = { left: def.heal, rate: def.heal / def.dur };
      playTone(700, 0.2, 0.07, 'sine');
      playTone(1050, 0.3, 0.05, 'sine');
    }
    this.ui.invDirty = true;
    return null;
  }

  /** 鎖定型符文：滑鼠附近、看得到、在施放距離內最近的敵人 */
  runeTargetAt(x, z, from, def) {
    let best = null, bd = def.pick;
    for (const e of this.enemies) {
      if (e.dead || !e.mesh.visible || sameCombatSide(this.player, e)) continue;
      if (Math.hypot(e.pos.x - from.x, e.pos.z - from.z) > def.range) continue;
      const d = Math.hypot(e.pos.x - x, e.pos.z - z);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  /** 烙印：目標腳下出現金色圈，期間玩家的遠程命中一律爆擊 */
  brand(owner, e, def) {
    e.brandT = def.dur;
    if (!e.brandMark) {
      e.brandMark = new THREE.Mesh(this.brandGeo, this.brandMat);
      e.brandMark.position.y = 0.06;
      e.brandMark.renderOrder = 6;
      e.mesh.add(e.brandMark);
    }
    e.brandMark.visible = true;
    playTone(1300, 0.08, 0.07, 'square');
    playTone(1950, 0.12, 0.05, 'triangle');
  }
  anyBranded() { return this.enemies.some((e) => e.brandT > 0 && !e.dead); }

  /** 回聲：在落點製造聲音，範圍內的敵人過去查看 */
  castEcho(owner, to, def) {
    const pos = new THREE.Vector3(to.x, this.world.heightAt(to.x, to.z), to.z);
    this.makeNoise(pos, def.radius);
    this.effects.shockwave(pos, 1.6);
    const vol = Math.max(0.15, 1 - owner.pos.distanceTo(pos) / 40);
    playTone(240, 0.18, 0.12 * vol, 'square');
    playNoise({ vol: 0.3 * vol, from: 2400, to: 300, dur: 0.25, type: 'bandpass' });
  }

  /** 閃現：瞬間移到落點 */
  blink(owner, to, def) {
    const from = owner.pos.clone();
    owner.pos.x = to.x;
    owner.pos.z = to.z;
    this.world.collide(owner.pos, owner.radius);
    owner.pos.y = this.world.heightAt(owner.pos.x, owner.pos.z);
    owner.drawY = owner.pos.y;
    // 沿路留下一串塵土
    const n = Math.max(2, Math.round(from.distanceTo(owner.pos) / 1.2));
    for (let i = 0; i <= n; i++) this.effects.dust(_v.lerpVectors(from, owner.pos, i / n));
    playWhoosh(0.45);
    playTone(1400, 0.06, 0.05, 'sine');
    if (owner === this.player) this.makeNoise(owner.pos, def.noise);
  }

  /** 石壁會佔的格子：以落點為中心、垂直於施放方向排成一列。ok = 這格升得起來 */
  wallCellsAt(target, dx, dz, length) {
    const [cx, cz] = this.world.toCell(target.x, target.z);
    const alongX = Math.abs(dz) >= Math.abs(dx); // 往南北施放：牆沿東西向
    const out = [];
    const h = (length - 1) / 2;
    for (let k = -Math.floor(h); k <= Math.ceil(h); k++) {
      const x = alongX ? cx + k : cx, z = alongX ? cz : cz + k;
      out.push({ cx: x, cz: z, ok: this.canRaiseAt(x, z) });
    }
    return out;
  }

  /** 這格能不能升起石壁：一般地面、沒有人站著、沒有屍體或地面物品 */
  canRaiseAt(cx, cz) {
    if (!this.world.canRaiseCover(cx, cz)) return false;
    const x0 = cx * CELL, z0 = cz * CELL;
    const overlaps = (p, r) => {
      const px = Math.max(x0, Math.min(p.x, x0 + CELL)), pz = Math.max(z0, Math.min(p.z, z0 + CELL));
      return (p.x - px) ** 2 + (p.z - pz) ** 2 < r * r;
    };
    if (this.actors.some((a) => a.alive && overlaps(a.pos, a.radius + 0.05))) return false;
    if (this.containers.some((c) => c.walkable && overlaps(c.pos, 0.4))) return false;
    return true;
  }

  raiseWall(cells, def) {
    const group = new THREE.Group();
    const ids = [];
    for (const { cx, cz } of cells) {
      // 確認施放的這一幀再檢查一次（有人剛好走進來）
      if (!this.canRaiseAt(cx, cz)) continue;
      const y = this.world.cellHeight(cx, cz);
      const block = new THREE.Mesh(this.wallGeo, this.wallMat);
      const cap = new THREE.Mesh(this.wallCapGeo, this.wallCapMat);
      block.position.set((cx + 0.5) * CELL, y, (cz + 0.5) * CELL);
      cap.position.copy(block.position);
      block.rotation.y = cap.rotation.y = rand(-0.06, 0.06);
      block.castShadow = block.receiveShadow = true;
      group.add(block, cap);
      ids.push(cz * this.world.W + cx);
      this.effects.dust(block.position);
    }
    if (!ids.length) return;
    group.position.y = -WALL_H;
    this.scene.add(group);
    this.walls.push({ group, saved: this.world.addTempCover(ids), t: 0, dur: def.dur });
    this.sun.shadow.needsUpdate = true;
    playTone(90, 0.25, 0.25, 'sine');
    playNoise({ vol: 0.25, from: 600, to: 120, dur: 0.3, type: 'lowpass' });
  }

  /** 把 t 往 (dx, dz) 推開；玩家另外短暫踉蹌，其他角色依韌性硬直。 */
  knockFrom(t, dx, dz, knock, stagger = 0.22) {
    if (t === this.player) {
      if (t.alive) this.knockPlayer(dx, dz, knock, 0.15);
    } else if (!t.dead) {
      addKnock(t, dx, dz, knock * (t.t.poise ?? 1));
      t.stagger(stagger);
    }
  }

  /** 玩家被打：只會被推開、短暫踉蹌（克西桑特的板甲減半） */
  knockPlayer(dx, dz, knock, slow) {
    const p = this.player, poise = p.poise;
    addKnock(p, dx, dz, knock * 0.6 * poise);
    p.slowT = Math.max(p.slowT || 0, slow * poise);
  }

  /** 蠻牛衝撞：撞到第一個擋在前面的對手就停下，造成傷害並震退。回傳有沒有撞到 */
  chargeHit(owner, dx, dz, def) {
    for (const t of this.targetsFor(owner)) {
      if (t.invuln || t.airborne || this.world.bigGap(owner.pos.y, t.pos.y)) continue;
      const rx = t.pos.x - owner.pos.x, rz = t.pos.z - owner.pos.z;
      if (rx * dx + rz * dz < -0.1 || Math.hypot(rx, rz) > owner.radius + t.radius + 0.5) continue;
      this.applyDamage(t, def.damage, owner, { kind: 'magic' });
      if (t !== this.player) {
        if (!t.dead) { addKnock(t, dx, dz, def.knock * (t.t.poise ?? 1)); t.stagger(def.stagger); }
      } else if (t.alive) this.knockPlayer(dx, dz, def.knock, 0.3);
      this.effects.impact(new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z), this.hitColor(false));
      if (owner === this.player) {
        playTone(120, 0.16, 0.25, 'square');
        this.shake = Math.min(this.shake + 0.5, 0.8);
        this.makeNoise(owner.pos, def.noise);
      } else this.enemySound(owner, 'impact', owner.pos, (vol) => playTone(120, 0.16, vol, 'square'));
      return true;
    }
    return false;
  }

  /** 被破門戰鎚打退的人撞上牆：暈眩（強韌的敵人較短） */
  slamStun(e, time) {
    e.stagger(time);
    this.effects.dust(e.pos);
    this.effects.impact(new THREE.Vector3(e.pos.x, e.pos.y + 1.1, e.pos.z), 0xffca78);
    playTone(94, 0.18, 0.3, 'triangle');
    playNoise({ vol: 0.3, from: 420, to: 60, dur: 0.3, type: 'lowpass' });
    this.shake = Math.min(this.shake + 0.25, 0.8);
  }

  /** 守將號角：吹號，附近的敵人會聽到 */
  soundVolleyHorn(owner, def) {
    const horn = (vol) => { playTone(220, 0.16, vol, 'sawtooth'); playTone(165, 0.5, vol * 0.75, 'sawtooth'); };
    if (owner !== this.player) { this.enemySound(owner, 'horn', owner.pos, horn); return; }
    horn(0.22);
    this.makeNoise(owner.pos, def.noise);
  }

  /** 幻影的站位：施放那一刻排在 owner 身後 def.back 公尺、瞄準準星，位置 pos、方向 yaw、高低 slope 與目標點 aim 之後都不再改變。身後是牆就貼著牆前 */
  phantomSpots(owner, def) {
    const p = owner.pos, aim = new THREE.Vector3().copy(this.aimHeightFor(owner));
    const yaw = Math.atan2(aim.x - p.x, aim.z - p.z), sin = Math.sin(yaw), cos = Math.cos(yaw);
    return Array.from({ length: def.shots }, (_, i) => {
      const side = (i - (def.shots - 1) / 2) * def.gap, far = Math.hypot(side, def.back) || 1e-6; // back 是 0 時站在 owner 的位置
      const ox = (cos * side - sin * def.back) / far, oz = (-sin * side - cos * def.back) / far;
      const d = Math.max(0, Math.min(far, this.world.rayDist(p.x, p.z, ox, oz, far + 0.2, p.y) - 0.2));
      const pos = new THREE.Vector3(p.x + ox * d, p.y, p.z + oz * d);
      if (Math.hypot(aim.x - pos.x, aim.z - pos.z) <= 1) return { pos, yaw, slope: 0, aim }; // 準星就在腳邊：照施放者的方向
      return { pos, yaw: Math.atan2(aim.x - pos.x, aim.z - pos.z), slope: this.slopeTo({ x: pos.x, y: pos.y + 1.35, z: pos.z }, aim.x, aim.y, aim.z), aim };
    });
  }

  /** 一名幻影槍手開火，從他站的位置射出 */
  fireVolleyShot(owner, def, { pos: p, yaw: a, slope }) {
    const isPlayer = owner === this.player;
    const origin = new THREE.Vector3(p.x, p.y + 1.35, p.z);
    const info = { hit: false, crit: false, armor: false, cover: false };
    this.traceBullet({ shooter: owner, origin, from: p, isPlayer, dx: Math.sin(a), dz: Math.cos(a), slope, range: def.range,
      damage: def.damage, pen: def.pen, critTarget: null, checked: new Set(), targets: this.targetsFor(owner, null), parried: false, color: PHANTOM_COLOR, weaponId: 'rune_volley' }, info);
    if (info.hit) this.hitSound(info.armor);
    this.effects.muzzle(origin, isPlayer);
    if (isPlayer) { playShot(0.4, 1.15); this.shake = Math.min(this.shake + 0.15, 1); } else this.enemySound(owner, 'gun', origin, (vol, pan) => playShot(vol, 1.15, undefined, pan));
  }

  /** 蠻牛衝撞撞牆：自己暈眩 */
  chargeStun(owner, def) {
    owner.stunT = def.stun;
    wallCrash(this.effects, owner.pos, owner.yaw);
    if (owner === this.player) {
      playTone(94, 0.18, 0.3, 'triangle');
      this.shake = Math.min(this.shake + 0.4, 0.8);
    } else this.enemySound(owner, 'impact');
  }

  /** 刻印・劍氣：往 yaw 揮出一道斬波 */
  fireWave(owner, def, yaw) {
    const { mesh, ...look } = makeSwordWave(this.effects, def.width, yaw);
    this.launchWave(owner, def, yaw, mesh, { start: 0.6, ...look });
    this.effects.trail('ground', owner.pos, yaw, { range: 2.2, arc: 1.3 }, WAVE_COLOR, 1); // 劈下去的瞬間，腳前推開一圈光
    if (owner === this.player) {
      this.playMelee(owner, swingSound(owner.weapon, { heavy: true }).layers);
      playWhoosh(0.35);
      this.makeNoise(owner.pos, def.noise);
    } else this.enemySound(owner, 'melee', owner.pos, (vol, pan) => { playLayers(swingSound(owner.weapon, { heavy: true }).layers, vol, pan); playWhoosh(vol * 0.7); });
  }

  /**
   * 放出一道沿 yaw 前進的斬波。start 離 owner 多遠出現，hit 可讓多道波共用命中名單，
   * lift 是網格離地高度，scale 是網格大小，onMove(wv) 每次前進後呼叫，onEnd(wv, 是否撞牆) 在消失時呼叫。
   */
  launchWave(owner, def, yaw, mesh, { start, hit = new Set(), lift = 0.9, scale = def.width / 1.4, onMove = null, onEnd = null }) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const x = owner.pos.x + dx * start, z = owner.pos.z + dz * start, y = owner.pos.y;
    mesh.scale.setScalar(scale);
    mesh.rotation.y = yaw;
    mesh.renderOrder = 7;
    mesh.position.set(x, y + lift, z);
    this.scene.add(mesh);
    this.waves.push({ owner, def, x, z, y, dx, dz, dist: 0, hit, mesh, lift, onMove, onEnd });
  }

  updateWaves(dt) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wv = this.waves[i], def = wv.def;
      const step = Math.min(def.speed * dt, def.range - wv.dist);
      // 牆、高地擋得住，掩體擋不住
      const wall = this.world.rayDist(wv.x, wv.z, wv.dx, wv.dz, step, wv.y);
      const move = Math.min(step, wall);
      for (const t of this.targetsFor(wv.owner)) {
        if (wv.hit.has(t) || t.invuln || t.airborne || this.world.bigGap(wv.y, t.pos.y)) continue;
        const rx = t.pos.x - wv.x, rz = t.pos.z - wv.z;
        const along = rx * wv.dx + rz * wv.dz;
        if (along < -0.3 || along > move + 0.3) continue;
        if (Math.abs(rx * wv.dz - rz * wv.dx) > def.width / 2 + t.radius) continue;
        wv.hit.add(t);
        this.applyDamage(t, def.damage, wv.owner, { kind: 'magic' });
        if (t !== this.player) {
          if (!t.dead) { addKnock(t, wv.dx, wv.dz, def.knock * (t.t.poise ?? 1)); t.stagger(def.stagger); }
        } else if (t.alive) this.knockPlayer(wv.dx, wv.dz, def.knock, 0.2);
        this.effects.meleeHit(new THREE.Vector3(t.pos.x, t.pos.y + 1.1, t.pos.z), Math.atan2(wv.dx, wv.dz), { heavy: true }, 0xd03030);
        if (wv.owner === this.player) playTone(200, 0.1, 0.15, 'square');
        else this.enemySound(wv.owner, 'impact', t.pos, (vol) => playTone(200, 0.1, vol, 'square'));
      }
      wv.x += wv.dx * move; wv.z += wv.dz * move; wv.dist += move;
      wv.mesh.position.set(wv.x, wv.y + wv.lift, wv.z);
      wv.onMove?.(wv);
      wv.mesh.material.opacity = 0.85 * Math.min(1, (def.range - wv.dist) / 3 + 0.2);
      if (wall < step || wv.dist >= def.range - 1e-3) {
        if (wv.onEnd) wv.onEnd(wv, wall < step);
        else if (wall < step) this.effects.impact(wv.mesh.position, 0xcfe8ff);
        this.scene.remove(wv.mesh);
        wv.mesh.material.dispose();
        this.waves.splice(i, 1);
      }
    }
  }

  /** 每幀：探知、烙印、石壁的時間 */
  updateSpells(dt) {
    this.revealT = Math.max(0, this.revealT - dt);
    this.scout.update(dt);
    this.sunfire.update(dt);
    this.phantoms.update(dt);
    for (const e of this.enemies) {
      if (!(e.brandT > 0)) continue;
      e.brandT -= dt;
      if (e.brandT <= 0 || e.dead) { e.brandT = 0; e.brandMark.visible = false; }
      else e.brandMark.material.opacity = e.brandT < 2 ? 0.4 + 0.5 * Math.abs(Math.sin(this.elapsed * 8)) : 0.9;
    }
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i];
      w.t += dt;
      // 升起 → 維持 → 沉下（沉到一半就不擋了）
      const rise = Math.min(1, w.t / WALL_RISE), sink = Math.max(0, (w.t - w.dur) / WALL_RISE);
      w.group.position.y = -WALL_H * (1 - rise + sink);
      if (sink > 0 && w.saved) { this.world.removeTempCover(w.saved); w.saved = null; }
      if (sink >= 1) { this.scene.remove(w.group); this.walls.splice(i, 1); }
      if (w.t < WALL_RISE * 2 || sink > 0) this.sun.shadow.needsUpdate = true;
    }
  }

  /** t 對從 from 來的攻擊有沒有屏障：'gap' 高低差太大、'cover' 躲在掩體後、null 沒有 */
  shieldOf(t, from) {
    if (this.world.bigGap(from.y, t.pos.y)) return 'gap';
    if (this.world.coverBetween(from.x, from.z, t.pos.x, t.pos.z)) return 'cover';
    return null;
  }

  /**
   * 近戰命中結算會另外檢查樓板、高低差和矮掩體。
   * from 是攻擊者出手的位置，o 見 applyDamage。
   * 回傳 false = 打到但被屏障擋掉；盔甲結果記在 this.lastHit
   */
  hitTarget(t, dmg, attacker, from = t.pos, o = {}) {
    if (this.world.floorBlocks(from, t.pos)) return false;
    const shield = o.pierce ? null : this.shieldOf(t, from);
    if (shield && (attacker === this.player || shield === 'cover' || !ENEMY_GAP_DAMAGE)) {
      // 沒有傷害，但還是被攻擊了：記仇、反擊（例如黑商被玩家隔著掩體射）
      if (t.onAttacked) t.onAttacked(attacker, true);
      return false;
    }
    this.applyDamage(t, dmg, attacker, o);
    return true;
  }

  /**
   * 經過盔甲後造成傷害。o：kind 'ranged' / 'melee' / 'magic'、pen 穿甲等級、blunt 鈍器、
   * crit 爆擊（遠程看頭盔）、ignoreArmor 無視盔甲（短刀背刺）。結果記在 this.lastHit = { dmg, pen, piece, broke }
   */
  applyDamage(t, dmg, attacker, o = {}) {
    // 對付玩家以外的角色時另有倍率（例如男爵的對群強度）
    const peers = this.arena && attacker?.isBoss && t.isBoss; // 競技場的 Boss 互打不套傷害加成，減傷看設定（arena.js 的 RESIST_MODES）
    if (this.arena) dmg *= this.arena.rage;
    if (t !== this.player && attacker !== this.player) {
      if (!peers) dmg *= attacker?.t?.npcDealt ?? 1;
      if (peers ? t.arenaResist === 'all' : t.arenaResist !== 'none') dmg *= t.t.npcTaken ?? 1;
    }
    const noArmor = this.arena?.setup.noArmor; // 競技場的裝甲無效模式
    const r = o.ignoreArmor || noArmor ? { dmg, pen: true, piece: null, broke: false }
      : t.guard ? guardHit(t.guard, dmg, o.kind || 'ranged', o.pen ?? 0, o.blunt)
        : armorHit(t.armor, dmg, o.kind || 'ranged', o.pen ?? 0, !!o.crit, o.blunt);
    if (t === this.player && !noArmor) r.dmg *= t.damageTaken;
    this.lastHit = r;
    // 任務的「用指定武器擊殺」：記下玩家最後一次用武器造成傷害的是哪把（魔法傷害不算武器）
    if (attacker === this.player && t !== this.player) t.lastPlayerWeapon = o.kind === 'magic' ? null : (o.weaponId ?? this.player.weapon?.id ?? null);
    if (attacker === this.player) t.lastPlayerCrit = !!o.crit;
    t.damage(r.dmg, attacker, { crit: !!o.crit && o.kind === 'ranged', armored: !r.pen, attackFrom: o.attackFrom, cause: FALL_CAUSE[o.kind || 'ranged'], weapon: o.arms });
    if (r.broke) this.onArmorBroke(t);
    return r;
  }

  /** 命中火花顏色：爆擊金色、被盔甲擋下（沒打穿）淡藍、一般紅色。讀 this.lastHit */
  hitColor(crit) {
    if (this.lastHit && !this.lastHit.pen) return ARMOR_COLOR;
    return crit ? CRIT_COLOR : 0xd03030;
  }

  /** 玩家命中音：打穿是清脆的「噠」，被盔甲擋下是悶的金屬聲 */
  hitSound(armored) {
    if (armored) playTone(700, 0.05, 0.07, 'triangle');
    else playTone(1800, 0.03, 0.06);
  }

  /** 盔甲被打壞 */
  onArmorBroke(t) {
    if (t === this.player) playTone(260, 0.12, 0.1, 'sawtooth');
    else this.enemySound(t, 'armorBreak');
    if (this.ui) this.ui.invDirty = true;
  }

  /** 高低差、掩體擋掉傷害的回饋：悶響 */
  onGapBlocked() {
    playTone(420, 0.05, 0.05, 'triangle');
  }

  /** 爆擊回饋：準星閃金色、較尖的命中音 */
  onCrit() {
    this.ui.critFlash = 0.2;
    playTone(2600, 0.05, 0.08, 'square');
  }

  /** 聲音在畫面上的左右方向，-1 左～1 右（跟著鏡頭旋轉）；貼身時收回中間，才不會在兩耳間跳動 */
  soundPan(origin) {
    const dx = origin.x - this.player.pos.x, dz = origin.z - this.player.pos.z, yaw = this.view.yaw;
    return MAX_PAN * (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.max(Math.hypot(dx, dz), 4);
  }

  /** 玩家的隊友：同隊、召喚的幫手、同行的熟人 */
  isMate(actor) { return sameCombatSide(this.player, actor) || !!actor.squad?.joined; }

  /** 播放敵人聲音，方位提示和音效共用同一個衰減與可聽門檻。play 收到音量與左右方向 */
  enemySound(source, kind, origin = source.pos, play = null) {
    const watching = !!this.arena && !this.arena.active; // 競技場觀戰：player.pos 是鏡頭看的地方
    if ((!this.player.alive && !watching) || source === this.player) return 0;
    const def = ENEMY_AUDIO[kind];
    const strength = 1 - origin.distanceTo(this.player.pos) / def.range;
    const vol = strength * def.volume;
    if (vol < MIN_AUDIBLE_GAIN) return 0;
    const pan = def.centered ? 0 : this.soundPan(origin);
    if (play) play(vol, pan);
    else if (def.layers) playLayers(def.layers, vol, pan);
    else if (def.noise) playNoise({ ...def.noise, vol });
    else if (def.tone) {
      const [frequency, duration, wave] = def.tone;
      playTone(frequency, duration, vol, wave);
    }
    // 隊友只出聲，不畫方位
    if (!watching && !this.isMate(source)) this.soundCues.add(source, origin, this.player.pos, strength);
    return vol;
  }

  /** 讓會翻滾的敵人有機會閃避正在跟他交戰的對象的攻擊 */
  /** shot 是射擊的 { hitscan 瞬間命中, spread, pellets, speed }，近戰沒有 */
  onAttack(attacker, origin, yaw, shot) {
    for (const e of this.enemies) if (e !== attacker) e.onAttack(attacker, origin, yaw, shot);
  }
  onPlayerAttack(origin, yaw) { this.onAttack(this.player, origin, yaw); }

  onPlayerReload() {
    for (const boss of this.bosses) boss.hearReload?.(this.player);
  }

  makeNoise(pos, radius) {
    this.events?.onNoise(pos);
    for (const e of this.enemies) {
      if (!e.dead && !e.truce?.active && e.pos.distanceTo(pos) < radius * e.awarenessScale) e.hear(pos);
    }
  }

  /** 進入交戰時，附近巡邏中的同陣營過來支援 */
  alertNearby(src) {
    for (const e of this.enemies) {
      if (e === src || e.dead || e.isBoss || !sameCombatSide(src, e) || !e.resting || e.truce?.lets(src.target)) continue;
      if (e.pos.distanceTo(src.pos) < ALLY_RANGE * e.awarenessScale) e.enterSearch(src.lastKnown);
    }
  }

  /** 團結的陣營（factions.js 的 unites）被玩家攻擊：這局整張地圖的同陣營都把玩家當敵人 */
  rouseFaction(src, attacker) {
    const p = this.player, { unites } = FACTIONS[src.faction];
    if (!unites || src.forced || src.arenaSide != null || src.playerAlly || !attacker || (attacker !== p && attacker.summoner !== p)) return;
    this.roused.add(src.faction);
    for (const e of this.enemies) if (e.faction === src.faction) e.provokedBy(p);
  }

  /** src 被原本不敵對的 attacker 攻擊：src 與附近同陣營都對 attacker 記仇 */
  provoke(src, attacker) {
    this.rouseFaction(src, attacker);
    for (const e of this.enemies) {
      if (e.dead || !sameCombatSide(src, e) || e.truce?.lets(attacker)) continue;
      // 一般敵人要聯絡得到彼此才會一起記仇，其餘只看距離
      if (e !== src && !src.squad && (e.linkedTo ? !e.linkedTo(src) : e.pos.distanceTo(src.pos) >= ALLY_RANGE)) continue;
      e.provokedBy(attacker);
      if (e !== src && !e.isBoss && (e.state === 'patrol' || e.state === 'search' || e.state === 'flee')) e.enterSearch(attacker.pos);
    }
  }

  onPlayerHit(amount, opts = {}) {
    // 持續傷害（流血等）：輕微的畫面回饋，不打斷治療
    if (opts.dot) { this.ui.flashDamage(amount * 0.6); playTone(150, 0.05, 0.06, 'sawtooth'); return; }
    this.shake = Math.min(this.shake + (opts.armored ? 0.25 : 0.5), 1);
    this.ui.flashDamage(amount);
    playTone(120, 0.12, 0.2, 'sawtooth');
    this.interactions.interrupt();
    this.player.heal = null;
  }

  onEnemyKilled(e, killer = null, attackFrom = killer?.pos, cause = 'dot') {
    if (e.dead) return;
    this.rouseFaction(e, killer); // 一擊斃命不會經過 provoke
    this.truce?.killed(e, killer);
    // 一般敵人要聯絡得到死者才會知道，其餘只看距離
    const witnesses = this.enemies.filter((o) => o !== e && o.alive && sameCombatSide(e, o) &&
      (o.linkedTo ? o.linkedTo(e) : o.pos.distanceTo(e.pos) < ALLY_RANGE));
    e.die();
    e.squad?.onLoss?.(killer);
    // 擊飛時身體會離開原地，搜索點與視野判定跟著落地處
    e.pos.copy(this.falls.start(e, { cause, from: attackFrom }));
    if (e.summoner) return;
    this.arena?.onKill(e);
    if (attackFrom && killer && !sameCombatSide(e, killer)) {
      for (const ally of witnesses) {
        if (ally.truce?.lets(killer)) continue;
        if (!ally.hostileTo(killer)) ally.provokedBy(killer);
        ally.reactToShot(attackFrom);
      }
    }
    const shared = !!this.events?.local.credits(e, killer); // 和奧托的熟人一起打贏的 Boss
    const byPlayer = killer === this.player || shared;
    if (byPlayer) {
      this.kills++;
      this.quests?.onKill(e, e.lastPlayerWeapon ?? null);
      this.operations?.onKill(e);
      this.achievements?.onKill(e, shared ? null : cause);
    }
    if (e === this.boss) this.bossDefeatedByPlayer = byPlayer || killer?.summoner === this.player;
    killer?.squad?.onKill(e);
    killer?.reportKill?.(e);
    const items = [...(e.bag?.pockets.items ?? []), ...(e.unpackedLoot ?? [])];
    if (e.spawnGear) items.push(...mercKitDrop([...items, ...(e.pack?.contents ?? [])]));
    let heldSlot = e.weapon ? slotsFor(e.weapon.id)[0] : null;
    const weapons = Array(SLOT_COUNT).fill(null);
    const armor = [e.armor[0] ?? null, e.armor[1] ?? null];
    armor.forEach(wearDropped);
    if (e.isBoss && BOSS_DROPS[e.typeId]) {
      // Boss 的武器與胸甲由遺物掉落表決定；頭盔照常保留，掉了遺物頭部（焚風的面具）就戴面具、頭盔收進口袋
      armor[0] = null;
      for (const it of rollBossDrops(e.typeId)) {
        if (ITEMS[it.id].weapon) weapons[heldSlot ??= slotsFor(it.id)[0]] = it;
        else if (armorFits(it.id, 0)) armor[0] = it;
        else if (armorFits(it.id, 1)) {
          if (armor[1]) items.unshift(armor[1]);
          armor[1] = it;
        } else items.unshift(it);
      }
      // 沒掉胸甲時，stuckArmor 的衣甲留在身上：當作打爛了脫不下來
      const u = e.mesh.userData, stuck = !armor[0] && u.stuckArmor;
      u.armorStuck = !!stuck;
      for (const part of u.bossArmorParts ?? []) if (!stuck || !stuck.includes(part)) part.removeFromParent();
      this.refreshBodyArmor(e.mesh, armor);
      setChibiWeapon(e.mesh, weapons[heldSlot] ?? null);
      this.falls.refresh(e.mesh);
    } else if (heldSlot != null) {
      weapons[heldSlot] = e.weapon.item;
      // 另外背著的武器（渡鴉的弩或劍）
      const spare = e.spareItem;
      if (spare) weapons[slotsFor(spare.id).find((slot) => !weapons[slot])] = spare;
    }
    // 小兵的專屬掉落（焚風小隊面具）：機率掉落，連續沒掉到保底次數必掉
    const squadDrop = SQUAD_DROPS[e.typeId];
    if (squadDrop) {
      const misses = this.squadDropMisses[e.typeId] ?? 0;
      if (misses >= squadDrop.pity - 1 || Math.random() < squadDrop.chance) {
        items.unshift(makeItem(squadDrop.id));
        this.squadDropMisses[e.typeId] = 0;
      } else this.squadDropMisses[e.typeId] = misses + 1;
    }
    for (const { type, id, chance } of this.mapInfo.enemyFinds ?? []) {
      if (type === e.typeId && Math.random() < chance) items.unshift(makeItem(id));
    }
    // 用的彈藥（精英的穿甲彈也是）
    const ammo = e.weapon?.ammoId;
    if (ammo && Math.random() < 0.6) items.push(makeItem(ammo, 4 + Math.floor(Math.random() * 8)));
    const corpse = e.corpse = this.addContainer('body', e.pos, items, `${e.name}的屍體`, e.mesh, { bossBody: e.isBoss });
    if (!e.isBoss) weapons.forEach(wearDroppedWeapon); // Boss 遺物是全新的
    corpse.body = { weapons, heldSlot, armor, backpack: e.pack ?? null };
    for (const it of e.pack?.contents ?? []) it.hidden = true;
    this.events?.local.onKill(e, killer);
    if (byPlayer) {
      playTone(600, 0.1, 0.08, 'triangle');
    }
  }

  refreshBodyArmor(mesh, armor) {
    if (mesh.userData.ownOutfit) { this.falls.refresh(mesh); return; } // 整身是專屬造型的 Boss，不套一般盔甲的外觀
    if (mesh.userData.helmetMesh) {
      const originalHelmet = armor[1]?.id === 'helm_iron';
      setIronHelmetVisible(mesh, originalHelmet);
      setChibiArmor(mesh, originalHelmet ? [armor[0], null] : armor);
      if (originalHelmet) mesh.userData.hairMesh.visible = false;
    } else {
      setChibiArmor(mesh, armor);
    }
    if (mesh.userData.armorStuck) { // 身上還穿著脫不下來的衣甲，不畫胸甲欄的外觀
      mesh.userData.armorGroup.visible = false;
      for (const part of mesh.userData.limbGear) part.visible = false;
    }
    this.falls.refresh(mesh);
  }

  setBodyWeapon(c, slot, item) {
    const old = c.body.weapons[slot];
    c.body.weapons[slot] = item;
    if (c.bagged) return;
    if (slot !== c.body.heldSlot) {
      const spare = c.mesh.userData.back?.children.find((o) => o.visible && o.name === old?.id); // 渡鴉背上的武器
      if (spare) spare.visible = false;
      return;
    }
    setChibiWeapon(c.mesh, item ?? null);
    this.falls.refresh(c.mesh);
  }

  setBodyArmor(c, slot, item) {
    c.body.armor[slot] = item;
    if (!c.bagged) this.refreshBodyArmor(c.mesh, c.body.armor);
  }

  addBodyOverflow(c, it) {
    c.overflow ??= new Grid(c.grid.w, 1, [], { hidden: hiddenItem });
    c.overflow.addGrow(it);
  }

  /** hit：{ cause, from } 致命一擊的方式與來處，決定倒下的動作；{ killer, status, weapon } 是誰、用什麼 */
  killPlayer(outcome, hit = {}) {
    if (this.deathT != null || this.bossDownT != null) return; // Boss 模擬已經獲勝
    this.cutscenes.abort();
    const p = this.player;
    p.alive = false;
    p.heal = null;
    p.runes.cancelAim();
    p.runes.leap = null;
    this.falls.start(p, { ...hit, dark: 1 });
    this.closeInv();
    this.deathT = 2;
    this.killedBy = killedBy(hit.killer, hit);
    this.achievements?.onDeath(hit.killer);
    if (!this.arena && hit.killer?.alive && hit.killer !== p) {
      p.aimK = 0; // 視野不要還朝著瞄準方向延伸
      this.killCam = new KillCam(this, hit.killer);
      this.deathT = this.killCam.length;
    }
    this.deathOutcome = outcome;
    this.operations?.settle(outcome);
  }

  // =========================================================
  //  搜刮與背包
  // =========================================================
  updateInteraction(dt, input) {
    const p = this.player;
    if (this.lootTarget && this.lootTarget.pos.distanceTo(p.pos) > 3.2) this.closeInv();
    this.updateSearch(dt);
    this.interactions.update(dt, input);
  }

  /** 用鑰匙開鎖：扣次數、提示剩餘次數（不限次數的不提示） */
  spendKey(key) {
    const left = spendKey(key);
    if (left !== Infinity) this.ui.message(`${ITEMS[key.item.id].name} 剩 ${left} 次`, '#e8c470');
    this.ui.invDirty = true;
    playTone(330, 0.05, 0.12, 'square');
    playTone(520, 0.14, 0.1, 'triangle');
  }

  unlockContainer(c, key) {
    this.spendKey(key);
    c.lock = null;
    c.mesh.remove(c.padlock);
    this.disposeModel(c.padlock);
    c.padlock = null;
  }

  /** 用鑰匙開鎖；單向門沒有鑰匙，從裡面直接打開 */
  openDoor(door, key = null) {
    if (key) this.spendKey(key);
    else playTone(150, 0.12, 0.14, 'square');
    door.unlock(this.player.pos);
    this.world.openDoor(door.cells);
    this.vision.invalidate();
    this.ui.map.refresh();
    if (door.boss) this.releaseBoss(door.boss);
  }

  /**
   * 開門或特殊行動叫出的 Boss：出現後立刻察覺玩家。回傳 [Boss, ...隨從]。
   * escort：一起出現的一般敵人（格式見 spawnEscort），home：追丟玩家後回到哪裡，不填 = 出現的地方
   */
  releaseBoss({ id, cell, escort = [], home = null }) {
    const units = this.spawnBoss(id, { boss: cell }, true);
    if (home) for (const unit of units) unit.home = home.clone();
    const guards = escort.map((spawn) => this.spawnEscort(spawn, units[0].faction));
    for (const unit of guards) {
      unit.yaw = units[0].yaw;
      unit.syncMesh(0, 0, 0);
    }
    if (guards.length) escortGroup(this, units[0], guards);
    this.actors.push(...units);
    for (const unit of units) {
      this.packEnemyLoot(unit);
      unit.reactToShot(this.player.pos, this.player);
    }
    this.actors.push(...guards);
    for (const unit of guards) this.packEnemyLoot(unit);
    this.cutscenes.emit('boss', { boss: id }, { boss: units[0] });
    return units;
  }

  /** 玩家走進 Boss 點的入場範圍（data/bossSites.js 的 entrance）*/
  checkEntrances() {
    if (!this.entrances.length || !this.player.alive || this.cutscenes.active) return;
    const { pos } = this.player, x = pos.x / CELL, z = pos.z / CELL;
    const hit = this.entrances.find(([, site]) => site.entrance.some(([a, b, w, h]) => x >= a && x < a + w && z >= b && z < b + h));
    if (!hit) return;
    this.entrances.splice(this.entrances.indexOf(hit), 1);
    this.enterBoss(...hit);
  }

  /** 帶著手下入場：先站好位置，演完（或跳過）才開打 */
  enterBoss(id, site) {
    const units = this.spawnBoss(id, site), [boss, ...members] = units;
    for (const unit of units) {
      unit.yaw = unit.homeYaw ?? unit.yawTo(this.player.pos);
      unit.syncMesh(0, 0, 0);
      this.packEnemyLoot(unit);
    }
    this.actors.push(...units);
    const begin = () => boss.begin(this.player);
    const live = { boss, ...Object.fromEntries(members.map((m, i) => [`m${i}`, m])) };
    if (!this.cutscenes.emit('entrance', { boss: id }, live, begin)) begin();
  }

  /** 站在 pos 搜不搜得到容器 c：距離、高低差夠近，而且沒有隔著牆或關著的門（玩家與敵人共用） */
  inLootReach(pos, c, distance = Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z)) {
    return distance < (c.walkable ? 1.8 : 2.4) && Math.abs(c.pos.y - pos.y) < 1.2 && this.world.canReach(pos, c.pos);
  }

  isLootPointerBusy(c) {
    return this.lootTarget === c && !!(this.ui.dd?.press || this.ui.dd?.drag);
  }

  /**
   * 搜索：容器打開時依格子順序逐一揭示內容物，每件花 reveal 秒，裡面的背包也要搜。
   * 玩家與敵人共用每個容器的搜尋進度。眼前的搜完（或沒有開容器）才輪到身上沒搜完的背包，關上背包介面就暫停。
   */
  updateSearch(dt) {
    if (!this.invOpen) return;
    const c = this.lootTarget;
    if (c) this.advanceContainerSearch(c, dt);
    if (this.wornSearch()) this.searchWorn(dt);
  }

  /** 正在搜身上的背包：回傳要揭示的物品 */
  wornSearch() {
    if (this.lootTarget && this.nextSearchItem(this.lootTarget)) return null;
    return nextHidden(this.player.bag.pack);
  }

  /** 背包 pack 的搜索進度：跟著背包走，換到別處也接著算 */
  packSearch(pack) {
    let state = this.packSearches.get(pack);
    if (!state) this.packSearches.set(pack, state = { kind: 'body', reveal: CONTAINER_INFO.body.reveal, searchT: 0 });
    return state;
  }

  /** 容器 c 裡還有沒搜完的背包（屍體背著的，或放在裡面、已經看得到的） */
  unsearchedPack(c) {
    return [c.body?.backpack, ...c.grid.items, ...(c.overflow?.items ?? [])]
      .find((it) => it && !it.hidden && packOf(it) && it.contents?.some(hiddenItem)) ?? null;
  }

  /** 目前這件搜到幾成（0～1），介面的進度條用 */
  get searchProgress() {
    const c = this.lootTarget;
    let s = c;
    if (!c || !this.nextSearchItem(c)) s = this.player.backpack && this.packSearch(this.player.backpack);
    else if (!this.nextLooseItem(c)) s = this.packSearch(this.unsearchedPack(c));
    return s ? Math.min(1, s.searchT / s.reveal) : 0;
  }

  advanceContainerSearch(c, dt, searcher = this.player) {
    if (c.searchFrame === this.elapsed) return;
    const it = this.nextSearchItem(c);
    if (c.searched && !it) return;
    c.searched = false; // 搜過的容器也可能又放進沒搜完的背包
    c.searchFrame = this.elapsed;
    const open = this.lootTarget === c;
    if (it) {
      const s = this.nextLooseItem(c) ? c : this.packSearch(this.unsearchedPack(c));
      this.rummage(c, dt, searcher);
      s.searchT += dt;
      if (s.searchT < s.reveal) return;
      s.searchT = 0;
      delete it.hidden;
      if (open) {
        this.revealedItem = it;
        playTone(520, 0.04, 0.05, 'triangle');
      }
    }
    if (!this.nextSearchItem(c)) {
      c.searched = true;
      if (searcher === this.player && !UNSEARCHED.includes(c.kind) && !c.counted) { c.counted = true; this.achievements?.add('searches'); }
      markSearched(c.mesh);
      if (open) playTone(660, 0.08, 0.08, 'triangle');
    }
    if (open) this.ui.renderInv();
  }

  /** 搜身上的背包 */
  searchWorn(dt) {
    const s = this.packSearch(this.player.backpack), it = this.wornSearch();
    this.rummage(s, dt, this.player);
    s.searchT += dt;
    if (s.searchT < s.reveal) return;
    s.searchT = 0;
    delete it.hidden;
    this.revealedItem = it;
    playTone(520, 0.04, 0.05, 'triangle');
    if (!nextHidden(this.player.bag.pack)) playTone(660, 0.08, 0.08, 'triangle');
    this.ui.renderInv();
  }

  /** 翻找的聲音：還有東西沒搜出來時，每隔不固定的時間響一下 */
  rummage(c, dt, searcher) {
    c.rummageT = (c.rummageT ?? 0) - dt;
    if (c.rummageT > 0) return;
    c.rummageT = RUMMAGE_GAP[0] + Math.random() * (RUMMAGE_GAP[1] - RUMMAGE_GAP[0]);
    const layers = rummageSound(c.kind);
    if (searcher === this.player) playLayers(layers, PLAYER_SEARCH_VOLUME);
    else this.enemySound(searcher, 'search', c.pos, (vol, pan) => playLayers(layers, vol, pan));
  }

  /** 直接放在容器裡、還沒搜到的物品 */
  nextLooseItem(c) { return nextHidden(c.grid) ?? nextHidden(c.overflow); }

  /** 下一件要揭示的：先搜容器本身，再搜裡面的背包 */
  nextSearchItem(c) {
    return this.nextLooseItem(c) ?? nextHidden(packGrid(this.unsearchedPack(c)));
  }

  updateExtraction(dt) {
    const p = this.player;
    let zone = null;
    for (const ex of this.extracts) {
      if (!ex.closed && this.inExtractZone(p.pos, ex)) zone = ex;
    }
    if (zone && p.alive) {
      if (!this.extractZone) playTone(440, 0.1, 0.08, 'sine');
      this.extractT += dt;
      if (this.extractT >= EXTRACT_TIME) {
        const leave = () => this.finish('extracted', zone);
        // 沒有離開演出就直接結算，由撤離配樂接手，不另外出聲
        if (this.cutscenes.emit('extract', { exit: zone.name, quest: this.quests?.leavingBy(zone) }, {}, leave)) playTone(990, 0.3, 0.1, 'sine');
        else leave();
      }
    } else {
      this.extractT = 0;
    }
    this.extractZone = zone;
  }

  inExtractZone(pos, exit) {
    return Math.hypot(exit.pos.x - pos.x, exit.pos.z - pos.z) < EXTRACT_RADIUS && Math.abs(exit.pos.y - pos.y) < 1.2;
  }

  withdrawMercenary(member) {
    member.extracted = true;
    this.enemies = this.enemies.filter((e) => e !== member);
    this.actors = this.actors.filter((e) => e !== member);
    this.mercenaries = this.mercenaries.filter((e) => e !== member);
    this.discard(member);
  }

  toggleInv() {
    if (this.invOpen) this.closeInv();
    else if (this.player.alive) { this.invOpen = true; this.ui.openInv({ showQuests: true }); }
  }

  openLoot(c) {
    this.lootTarget = c;
    this.revealedItem = null;
    playLayers(openSound(c.kind), PLAYER_SEARCH_VOLUME);
    c.rummageT = 0.35; // 開蓋聲響完再開始翻
    this.invOpen = true;
    this.ui.openInv();
  }

  closeInv() {
    this.invOpen = false;
    this.lootTarget = null;
    this.ui.fw.closeAll();
    this.ui.closeInv();
    // 清掉空的地面物品
    this.containers = this.containers.filter((c) => {
      if (c.kind === 'pile' && c.grid.isEmpty()) { this.ground.remove(c); return false; }
      return true;
    });
  }

  /** 撿起擺放點的物品：直接放進背包，放不下就留在原地 */
  pickUp(c) {
    const [it] = c.grid.items;
    if (!transfer(gridList(c.grid), it.y * c.grid.w + it.x, this.player.bag)) {
      this.ui.message('背包已滿', '#ff8a6a');
      playTone(170, 0.09, 0.08, 'square');
      return;
    }
    this.containers = this.containers.filter((o) => o !== c);
    this.ground.remove(c);
    this.ui.invDirty = true;
    playTone(660, 0.08, 0.08, 'triangle');
  }

  // ---------- 背包欄位（拖曳、搬移共用，見 core/slots.js）----------
  /**
   * src：pocket 口袋 / pack 身上背包的內容 / packslot 背包槽 / loot 打開的容器
   *      vault 貼身鐵匣的內容（鐵匣本身戰局中不能卸下，不顯示欄位）
   *      weapon 武器欄 / armor 盔甲（0 胸甲、1 頭盔）/ rune 符文手環
   *      詳情視窗（ui.fw）裡的：open.<視窗 id> 容器裡背包的內容、mod.<視窗 id> 武器的配件槽；
   *      ammo.<視窗 id> 是武器裡的彈藥，不是欄位，另外處理（ammoDropSlot、unload）
   */
  invList(src) {
    const p = this.player;
    const loot = this.lootTarget;
    const [base, wid] = src.split('.');
    const win = wid ? this.ui.fw.get(wid) : null;
    switch (base) {
      case 'pocket': return gridList(p.pockets, { swapFallback: p.bag });
      case 'pack': return p.bag.pack ? gridList(p.bag.pack, { swapFallback: p.bag }) : null;
      case 'packslot': return packSlotList(() => p.backpack, (it) => p.setBackpack(it));
      case 'vault': return p.vault ? gridList(boxGrid(p.vault), { swapFallback: p.bag }) : null;
      case 'in': return nestedList(src, (s) => this.invList(s));
      case 'loot': return loot ? gridList(loot.grid, { auto: loot.kind === 'pile' }) : null; // 地上的物品不能自己排位置
      case 'bodyOverflow': return loot?.overflow ? gridList(loot.overflow, { takeOnly: true, swapFallback: p.bag }) : null;
      case 'bodyPack': return loot?.body?.backpack ? gridList(packGrid(loot.body.backpack)) : null;
      case 'bodyPackSlot': return loot?.body ? packSlotList(() => loot.body.backpack, (it) => this.setBodyPack(loot, it)) : null;
      case 'bodyWeapon': return loot?.body ? {
        get: (i) => loot.body.weapons[i] || null,
        set: (i, it) => this.setBodyWeapon(loot, i, it),
        accepts: (it, i) => i >= 0 && i < SLOT_COUNT && fitsSlot(it.id, i),
      } : null;
      case 'bodyArmor': return loot?.body ? {
        get: (i) => loot.body.armor[i] || null,
        set: (i, it) => this.setBodyArmor(loot, i, it),
        accepts: (it, i) => armorFits(it.id, i),
      } : null;
      case 'open': return win && packOf(win.item) && (loot?.grid.has(win.item) || loot?.overflow?.has(win.item))
        ? gridList(packGrid(win.item))
        : win && boxOf(win.item) && holds(p.vault, win.item) ? gridList(boxGrid(win.item)) : null;
      case 'weapon': return {
        get: (i) => p.weapons[i] || null,
        set: (i, it) => {
          if (!it) { p.removeWeapon(i); return; }
          p.setWeapon(i, it);
          if (!p.weapon) { p.cur = i; p.refreshModel(); }
        },
        accepts: (it, i) => fitsSlot(it.id, i),
      };
      case 'rune': return {
        get: (i) => p.runes.slots[i] || null,
        set: (i, it) => p.runes.setSlot(i, it),
        accepts: (it) => ITEMS[it.id].cat === 'rune',
      };
      case 'armor': return {
        get: (i) => p.armor[i] || null,
        set: (i, it) => p.setArmor(i, it),
        accepts: (it, i) => armorFits(it.id, i),
      };
      case 'mod': return win && ITEMS[win.item.id].weapon ? this.modList(win.item) : null;
    }
    return null;
  }

  /** 候選配件的來源，裡面的背包與容器也算 */
  nestRoots() { const p = this.player; return [['pocket', p.pockets], ['pack', p.bag.pack], ['vault', boxGrid(p.vault)]]; }

  /** 物品在哪一格：{ src, idx }（找不到 null）；收在沒打開的容器裡時 src 是 in.…，另外帶 holder */
  locate(it) {
    if (!it) return null;
    for (const src of ['weapon', 'armor', 'rune', 'packslot', 'pocket', 'pack', 'vault', ...BODY_SLOTS, 'bodyPack', 'loot', 'bodyOverflow', ...this.ui.fw.wins.filter((w) => !w.host).map((w) => `open.${w.id}`)]) {
      const l = this.invList(src);
      if (!l) continue;
      const i = l.grid ? (l.grid.isHidden(it) ? -1 : l.grid.indexOf(it)) : slotIndexOf(l, it, l.packSlot ? 1 : SLOT_COUNT);
      if (i >= 0) return { src, idx: i };
    }
    return locateNested(it, this.nestRoots()); // 從候選配件打開的詳情：收在沒打開的容器裡
  }

  /** 屍體：先放背包、再放口袋，尺寸都固定；其他容器放不下時往下長，地面還會自動整理 */
  lootStore(c = this.lootTarget) {
    if (c.kind === 'body') return new Carry(c.grid, () => c.body?.backpack);
    if (c.kind === 'pile') return { add: (it) => { const left = c.grid.addGrow(it); c.grid.sort(); return left; }, grids: () => [c.grid] };
    return { add: (it) => c.grid.addGrow(it), grids: () => [c.grid] };
  }

  /** 身上的武器可改裝，屍體上搜出的武器可拆配件 */
  modList(w) {
    const p = this.player;
    const owned = p.weapons.includes(w) || p.bag.has(w);
    const loc = !owned && this.lootTarget?.body ? this.locate(w) : null;
    const detachOnly = !!loc && isLootSource(loc.src);
    return weaponModList(w, (item) => this.afterModChange(item), {
      readonly: !owned && !detachOnly,
      detachOnly,
      swapFallback: p.bag,
    });
  }

  /** 配件變了：彈匣超過新容量的彈藥退回背包（滿了掉在地上），出戰武器重新計算數值 */
  afterModChange(w) {
    const def = effectiveDef(w);
    if (def.mag && w.mag > def.mag) {
      const ammo = w.ammo || def.ammo;
      const extra = makeItem(ammo, w.mag - def.mag);
      w.mag = def.mag;
      const left = this.player.bag.add(extra);
      if (left > 0) {
        this.addContainer('pile', this.player.pos, [makeItem(ammo, left)]);
        this.ui.message('背包已滿，退出的彈藥放在地上', '#ff8a6a');
      }
    }
    this.player.onModsChanged(w);
    // 屍體手上那把的配件被拆走
    const body = this.containers.find((c) => c.body && c.body.heldSlot != null && c.body.weapons[c.body.heldSlot] === w);
    if (body) this.setBodyWeapon(body, body.body.heldSlot, w);
    this.ui.invDirty = true;
  }

  /** 彈藥拖到身上武器的武器欄或彈匣格：回傳那把武器的欄位，不是這種情況回傳 -1 */
  ammoDropSlot(src, idx, dst, didx) {
    const { weapons } = this.player;
    const it = src === 'pocket' || src === 'pack' ? this.invList(src)?.get(idx) : null;
    const w = dst === 'weapon' ? weapons[didx] : dst.startsWith(`${AMMO_SLOT}.`) ? this.ui.fw.get(dst.slice(5))?.item : null;
    return it && w && ammoFits(w, it.id) ? weapons.indexOf(w) : -1;
  }

  /** 右鍵彈匣格：退出彈藥，放回背包 */
  unload(w) {
    if (this.modList(w).readonly) return;
    this.player.states.find((s) => s?.item === w)?.cancel();
    const left = unloadAmmo(w, (id, n) => this.player.bag.add(makeItem(id, n)));
    if (left) this.ui.message('背包已滿', '#ff8a6a');
  }

  /** 能不能從這格開始拖曳 */
  canDrag(src, idx) {
    const l = this.invList(src);
    if (isLootSource(src) && l?.get(idx) && this.tutorial?.balk(l.get(idx))) return false; // 新手關第一次搜刮只能用 Shift＋左鍵
    return !!l && !l.readonly && !!l.get(idx) && this.player.alive;
  }

  dragItem(src, idx) { return this.invList(src)?.get(idx) || null; }

  /** 拖放的實際目的地（配件拖到武器上、物品拖到背包槽） */
  dropTarget(src, idx, dst, didx, opts) {
    const from = this.invList(src);
    const pack = dst === 'bodyPackSlot' ? 'bodyPack' : 'pack';
    const [to, ti, o] = itemDropTarget(this.invList(dst), didx, from?.get(idx), (w) => this.modList(w), { ...opts, busy: this.player.heal?.item }, () => this.invList(pack));
    return { from, to, ti, o };
  }

  /** 放置目標是不是鐵匣，或鐵匣裡打開著的容器 */
  staysInVault(dst) {
    return dst === 'vault' || (dst.startsWith('open.') && holds(this.player.vault, this.ui.fw.get(dst.slice(5))?.item));
  }

  canDrop(src, idx, dst, didx, opts = {}) {
    if (!this.player.alive) return false;
    if (!opts.split && this.ammoDropSlot(src, idx, dst, didx) >= 0) return 'slot';
    const { from, to, ti, o } = this.dropTarget(src, idx, dst, didx, opts);
    if (opts.split) return planSplit(from, idx, to, ti, o, opts.split)?.kind || false;
    if (boxOf(from?.get(idx)) && !this.staysInVault(dst)) return false; // 鐵匣裡的容器：戰局中不能拿出來
    return canMoveItem(from, idx, to, ti, o);
  }

  /** 拖曳放下；opts.split：只拆出這個數量 */
  invDrop(src, idx, dst, didx, opts = {}) {
    if (!this.player.alive) return;
    const gun = opts.split ? -1 : this.ammoDropSlot(src, idx, dst, didx);
    if (gun >= 0) {
      this.player.loadAmmo(gun, this.invList(src).get(idx).id);
      this.ui.renderInv();
      return;
    }
    const { from, to, ti, o } = this.dropTarget(src, idx, dst, didx, opts);
    if (opts.split) {
      planSplit(from, idx, to, ti, o, opts.split)?.();
    } else if (boxOf(from?.get(idx)) && !this.staysInVault(dst)) this.ui.message('戰局中不能把容器拿出鐵匣', '#ff8a6a');
    else moveItem(from, idx, to, ti, o);
    this.ui.renderInv();
  }

  /** 拖到背包介面外：丟在地上。正在看屍體或箱子時留在原本的畫面，東西放進腳邊的地面物品。n：只丟這個數量 */
  invDropOutside(src, idx, n = 0) {
    const from = this.invList(src);
    if (!from || from.readonly || !from.get(idx) || !this.player.alive) return;
    if (boxOf(from.get(idx))) { this.ui.message('戰局中不能把容器拿出鐵匣', '#ff8a6a'); return; }
    const loot = this.lootTarget;
    let pile = loot;
    if (!loot) pile = this.lootTarget = this.dropPile();
    else if (loot.kind !== 'pile') pile = this.pileAtFeet() ?? this.dropPile();
    if (from.grid?.items === pile.grid.items) return; // 本來就在地上這一堆
    const store = this.lootStore(pile);
    if (!(n ? transferSplit(from, idx, store, n) : transfer(from, idx, store))) this.ui.message('地上放不下了', '#ff8a6a');
    this.ui.renderInv();
  }

  /** Delete：把自己的東西丟在地上。屍體、箱子與地上的東西不是自己的，不動 */
  invDiscard(src, idx, n = 0) {
    if (!isLootSource(src) || this.staysInVault(src)) this.invDropOutside(src, idx, n);
  }

  /** 滑鼠指著物品時按 4～9：放進快捷欄 */
  invKey(code, src, idx) {
    const key = hotKey(code), it = key ? this.invList(src)?.get(idx) : null;
    if (!it) return;
    assignHot(this.player.bag.items(), key, it);
    this.ui.renderInv();
  }

  /** 離開身上的物品解除快捷鍵（畫背包時呼叫） */
  tidyHot() { this.hotItems = tidyHot(this.hotItems, this.player.bag.items()); }

  /** Shift＋左鍵：搬移。箱子、屍體 → 身上，對應的裝備欄空著就直接穿上；身上 → 打開的容器，沒打開就穿上或在口袋與背包之間移動 */
  moveOnly(src, idx) {
    const list = this.invList(src), it = list.get(idx), p = this.player;
    if (boxOf(it) && this.staysInVault(src)) this.fromVault(list, idx); // 說明容器拿不出來
    else if (isLootSource(src)) {
      if (!this.wearFree(list, idx) && !transfer(list, idx, p.bag)) this.ui.message(packOf(it) ? '背包裡只放得下空背包' : '背包已滿', '#ff8a6a');
    } else if ((src === 'pocket' || src === 'pack') && !this.lootTarget) {
      if (this.wearFree(list, idx)) return;
      const other = src === 'pocket' ? p.bag.pack : p.pockets;
      if (!other || !transfer(list, idx, other)) this.ui.message(src === 'pocket' ? '背包放不下' : '口袋放不下', '#ff8a6a');
    } else this.stowWorn(src, list, idx);
  }

  /** 身上的東西收起來：鐵匣裡的拿到背包，其他放到容器或背包 */
  stowWorn(src, list, idx) {
    if (src === 'vault' || src.startsWith('in.')) this.fromVault(list, idx); // in.：改裝面板列出的、鐵匣容器裡的配件
    else if (src === 'packslot' && !this.lootTarget) this.ui.message('要卸下背包：打開容器後 Shift＋左鍵，或拖到外面丟在地上', '#ff8a6a');
    else this.stow(list, idx);
  }

  /** 右鍵穿在身上的裝備 src：開著屍體時和它同一欄的交換，那欄是空的就穿給它。武器同一格沒有的話，換它另一把同類的 */
  swapWithBody(src, idx) {
    const body = this.lootTarget?.body, to = { weapon: 'bodyWeapon', armor: 'bodyArmor', packslot: 'bodyPackSlot' }[src];
    if (!body || !to) return;
    const { weapons, states } = this.player;
    const slot = src === 'weapon' ? [idx, ...slotsFor(weapons[idx].id)].find((i) => body.weapons[i]) ?? idx : idx;
    if (src === 'weapon') states[idx]?.cancel();
    moveItem(this.invList(src), idx, this.invList(to), slot);
  }

  /** 右鍵、Alt＋左鍵：換上裝備；已經穿著的改和屍體交換 */
  equipOnly(src, idx) {
    if (['weapon', 'armor', 'rune', 'packslot'].includes(src)) { this.swapWithBody(src, idx); return; }
    const it = this.invList(src).get(idx), { cat } = ITEMS[it.id];
    if (cat === 'weapon') this.equipWeapon(src, idx);
    else if (cat === 'rune') this.equipRune(src, idx);
    else if (cat === 'armor' || packOf(it)) this.equipGear(src, idx);
    else if (modSlotOf(it.id)) this.quickInstall(src, idx);
  }

  /** 打開詳情視窗（武器是改裝面板；容器裡的背包會列出內容） */
  openDetail(item) {
    this.ui.fw.toggle(item, { modSel: 0 });
  }

  /** 配件快速安裝到出戰武器（優先目前武器的空槽） */
  quickInstall(src, idx) {
    const from = this.invList(src);
    const it = from && from.get(idx);
    if (!it) return;
    const s = this.player.modTarget(it.id);
    if (s < 0) { this.ui.message(`出戰武器沒有能裝${ITEMS[it.id].name}的槽位`, '#ff8a6a'); return; }
    const w = this.player.weapons[s];
    moveItem(from, idx, this.modList(w), weaponSlots(w.id).indexOf(modSlotOf(it.id)));
  }

  /** 裝備武器：有空的對應欄位就放，否則和目前（或第一個）對應欄位交換，換下來的放回原處 */
  equipWeapon(src, idx) {
    const p = this.player;
    const list = this.invList(src);
    const it = list.get(idx);
    const slots = slotsFor(it.id);
    const s = slots.find((i) => !p.weapons[i]) ?? (fitsSlot(it.id, p.cur) ? p.cur : slots[0]);
    if (p.states[s]) p.states[s].cancel();
    if (!moveItem(list, idx, this.invList('weapon'), s, {})) { this.ui.message('背包放不下換下來的武器', '#ff8a6a'); return; }
    p.switchTo(s);
    p.refreshModel();
  }

  /** 裝上符文（手環滿了就不動） */
  equipRune(src, idx) {
    const s = this.player.runes.slots.findIndex((x) => !x);
    if (s >= 0) moveItem(this.invList(src), idx, this.invList('rune'), s);
  }

  /** 穿上盔甲、背上背包（換下來的放回原處） */
  equipGear(src, idx) {
    const it = this.invList(src).get(idx);
    const ok = packOf(it)
      ? moveItem(this.invList(src), idx, this.invList('packslot'), 0)
      : moveItem(this.invList(src), idx, this.invList('armor'), armorIndex(it.id));
    if (!ok) this.ui.message('換下來的裝備放不下', '#ff8a6a');
  }

  /** 身上的東西放到容器（開著時）或背包 */
  stow(list, idx) {
    if (this.lootTarget) {
      if (!transfer(list, idx, this.lootStore())) this.ui.message(this.lootTarget.body ? '屍體身上放不下' : '容器已滿', '#ff8a6a');
    }
    else if (!transfer(list, idx, this.player.bag)) this.ui.message('背包已滿', '#ff8a6a');
  }

  /**
   * 背包 UI 操作。kind：detail（雙擊、中鍵 = 詳情）/ primary（左鍵 = 詳情視窗裡選槽）/ secondary（右鍵 = 使用醫療包或換上裝備，不搬移）/ move（Shift＋左鍵 = 搬移）/ equip（Alt＋左鍵 = 只裝備）/ install（改裝面板的候選配件）/ panel（面板按鈕）
   * win：install、panel 時是哪一個詳情視窗；arg：install 的槽位序號或 AMMO_SLOT、panel 的按鈕
   */
  invAction(kind, src, idx, arg, win = null) {
    const p = this.player;
    if (!p.alive) return;
    if (kind === 'panel') { if (win) this.panelAction(arg, win); this.ui.renderInv(); return; }
    const list = this.invList(src);
    const it = list && list.get(idx);

    if (kind === 'install') {
      // 候選配件：裝進面板選中的槽
      if (it && win && arg === AMMO_SLOT) p.loadAmmo(p.weapons.indexOf(win.item), it.id); // 候選彈藥：拿到手上換彈
      else if (it && win) moveItem(list, idx, this.invList(`mod.${win.id}`), arg);
    } else if (src.startsWith(`${AMMO_SLOT}.`)) {
      const w = this.ui.fw.get(src.slice(5));
      if (w && kind === 'primary') w.modSel = AMMO_SLOT;
      else if (w) this.unload(w.item);
    } else if (src.startsWith('mod.')) {
      if (kind === 'primary') { const w = this.ui.fw.get(src.slice(4)); if (w) w.modSel = idx; } // 選槽：列出可用配件
      else if (it && !list.readonly) transfer(list, idx, p.bag) || this.ui.message('背包已滿', '#ff8a6a'); // 右鍵：拆回背包
    } else if (!it) {
      return;
    } else if (kind === 'detail') {
      this.openDetail(it);
    } else if (kind === 'move') {
      if (isLootSource(src)) this.tutorial?.grabbed();
      this.moveOnly(src, idx);
    } else if (kind === 'equip') {
      this.equipOnly(src, idx);
    } else if (kind === 'secondary') {
      if (!canUse(it.id)) { if (canWear(it)) this.equipOnly(src, idx); }
      else if (p.bag.has(it)) p.useItem(it); // 還在箱子、屍體上的不能用
    }
    this.ui.renderInv();
  }

  /** 鐵匣裡的東西拿到背包、口袋 */
  fromVault(list, idx) {
    if (boxOf(list.get(idx))) this.ui.message('戰局中不能把容器拿出鐵匣', '#ff8a6a');
    else if (!transfer(list, idx, this.player.bag)) this.ui.message('背包已滿', '#ff8a6a');
  }

  /** 詳情面板的按鈕 */
  panelAction(act, win) {
    const p = this.player;
    const it = win.item;
    if (act === 'close') { this.ui.fw.close(win); return; }
    if (act === 'flip') { win.info = !win.info; win.fitted = false; return; } // 容器：格子 ↔ 詳情
    if (act === 'tidy') { boxGrid(it).tidy(); return; }
    if (win.host) { // 裝在武器上的配件
      const parts = this.modList(win.host);
      if (act === 'detach' && win.item.loaded) this.unload(win.host);
      else if (act === 'detach' && !parts.readonly && !transfer(parts, partPlace(win), p.bag)) this.ui.message('背包已滿', '#ff8a6a');
      return;
    }
    const loc = this.locate(it);
    if (!loc) return;
    const list = this.invList(loc.src);
    if (act === 'equip') {
      const cat = ITEMS[it.id].cat;
      if (cat === 'weapon') this.equipWeapon(loc.src, loc.idx);
      else if (cat === 'rune') this.equipRune(loc.src, loc.idx);
      else this.equipGear(loc.src, loc.idx);
    } else if (act === 'unequip') this.stow(list, loc.idx);
    else if (act === 'vault') { if (!transfer(list, loc.idx, boxGrid(p.vault))) this.ui.message('貼身鐵匣放不下', '#ff8a6a'); }
    else if (act === 'unvault') this.fromVault(list, loc.idx);
    else if (act === 'take') this.giveToPlayer(list, loc.idx);
    else if (act === 'use') p.useItem(it);
    else if (act === 'install') this.quickInstall(loc.src, loc.idx);
    else if (act === 'drop') this.invDropOutside(loc.src, loc.idx);
  }

  /** 詳情面板的按鈕清單（依物品種類與所在位置） */
  detailButtons(it, loc) {
    const d = ITEMS[it.id];
    const btns = [];
    const worn = ['weapon', 'armor', 'rune', 'packslot'].includes(loc.src);
    const carried = loc.src === 'pocket' || loc.src === 'pack';
    const away = this.lootTarget ? '放到容器' : '卸到背包';
    const toVault = !boxOf(it) && boxGrid(this.player.vault)?.accepts(it) ? [{ act: 'vault', label: '放進鐵匣' }] : [];
    if (boxOf(it)) {
      // 鐵匣裡的容器拿不出來，只能打開
    } else if (isLootSource(loc.src) || loc.src.startsWith('in.')) {
      if (d.weapon || d.armor || d.rune || packOf(it)) btns.push({ act: 'equip', label: packOf(it) ? '背上' : d.armor ? '穿上' : '裝備' });
      btns.push({ act: 'take', label: '拿取' }, ...toVault);
    } else if (loc.src === 'vault') {
      btns.push({ act: 'unvault', label: '拿到背包' });
    } else if (worn) {
      if (loc.src === 'packslot') btns.push(this.lootTarget ? { act: 'unequip', label: '卸下放到容器' } : { act: 'drop', label: '卸下丟在地上' });
      else btns.push({ act: 'unequip', label: away });
    } else if (carried) {
      if (d.weapon || d.rune) btns.push({ act: 'equip', label: '裝備' });
      if (d.armor) btns.push({ act: 'equip', label: '穿上' });
      if (canUse(it.id)) btns.push({ act: 'use', label: '使用' });
      if (modSlotOf(it.id) && this.player.modTarget(it.id) >= 0) btns.push({ act: 'install', label: '裝到出戰武器' });
      btns.push(...toVault, { act: 'drop', label: '丟在地上' });
    }
    btns.push({ act: 'close', label: '關閉' });
    return btns;
  }

  takeAll() {
    const loot = this.lootTarget;
    if (!loot || !this.player.alive) return;
    for (const src of [...BODY_SLOTS, 'loot', 'bodyPack', 'bodyOverflow']) {
      const list = this.invList(src);
      if (!list) continue;
      const indices = list.grid
        ? list.grid.items.filter((it) => !list.grid.isHidden(it)).map((it) => list.grid.indexOf(it))
        : Array.from({ length: list.packSlot ? 1 : SLOT_COUNT }, (_, i) => i);
      for (const i of indices) this.giveToPlayer(list, i, true);
    }
    this.ui.renderInv();
  }

  /** 武器、符文、盔甲、背包：身上對應的欄位空著就穿上，回傳有沒有穿上。不會換掉原本的 */
  wearFree(list, idx) {
    const p = this.player, it = list.get(idx), { cat } = ITEMS[it.id];
    const [src, s] = cat === 'weapon' ? ['weapon', slotsFor(it.id).find((i) => !p.weapons[i]) ?? -1]
      : cat === 'rune' ? ['rune', p.runes.slots.findIndex((x) => !x)]
      : cat === 'armor' ? ['armor', p.armor[armorIndex(it.id)] ? -1 : armorIndex(it.id)]
      : ['packslot', packOf(it) && !p.backpack ? 0 : -1];
    return s >= 0 && moveItem(list, idx, this.invList(src), s);
  }

  /** 從容器拿東西：武器、符文、盔甲、背包、配件有空位就直接裝上，否則放進口袋／背包 */
  giveToPlayer(list, idx, quiet = false) {
    const p = this.player;
    const it = list && list.get(idx);
    if (!it) return; // 還沒搜到的拿不走
    if (this.wearFree(list, idx)) return;
    // 配件、刻印：出戰武器有空的對應槽就直接裝上
    const slot = modSlotOf(it.id);
    if (slot) {
      const s = p.modTarget(it.id, true);
      if (s >= 0) {
        const w = p.weapons[s];
        if (moveItem(list, idx, this.modList(w), weaponSlots(w.id).indexOf(slot))) return;
      }
    }
    if (!transfer(list, idx, p.bag) && !quiet) this.ui.message(packOf(it) ? '已經背著背包了' : '背包已滿', '#ff8a6a');
  }

  /** 武器會不會磨損：藏身處、模擬器與競技場不會 */
  get wearsGear() { return !this.hideout && !this.arena && !this.bossTest && !this.event; }

  /** 地上、箱子裡和屍體上的東西：戰局結束時從這裡找出玩家留下的投保裝備 */
  get leftBehind() { return this.containers.flatMap((c) => this.itemsIn(c)); }

  /** 容器、屍體或墓碑裡最外層的東西 */
  itemsIn({ grid, overflow, body }) {
    return [...grid.items, ...(overflow?.items ?? []), ...(body ? [...body.weapons, ...body.armor, body.backpack] : [])].filter(Boolean);
  }

  dropPile() { return this.addContainer('pile', this.player.pos, []); }

  /** 腳邊已經有的地面物品（不含擺放點），連續丟東西才會放在同一堆 */
  pileAtFeet() {
    const { pos } = this.player;
    return this.containers.find((c) => c.kind === 'pile' && !c.pickup && c.pos.distanceTo(pos) < 1);
  }

  // =========================================================
  //  結束
  // =========================================================
  finish(outcome, exit = null) {
    if (this.ended) return;
    this.ended = true;
    // 沒搜完的背包帶出去就全部看得到。要在結算任務與存檔之前，倉庫裡沒有搜索，留著標記就永遠看不到了
    for (const it of this.player.backpack?.contents ?? []) delete it.hidden;
    this.operations?.settle(outcome, exit); // 要在算任務進度之前
    const p = this.player;
    // 投保的裝備還留在墓碑裡：上次陣亡時已經登記在找，不能再賠一次（core/insurance.js）
    if (this.grave) for (const it of insuredParts(this.itemsIn(this.grave))) if (this.graveInsured.has(it)) it.ins = 'grave';
    this.onEnd({
      outcome,
      kills: this.kills,
      killedBy: this.killedBy,
      elapsed: this.elapsed,
      clock: this.events?.sky ? DAWN : this.clock, // 血色長夜中離開，外面已經天亮
      weapons: deepClone(p.weapons),
      pockets: deepClone(p.pockets.items),
      backpack: deepClone(p.backpack),
      vault: deepClone(p.vault), // 貼身鐵匣：陣亡也保留
      runes: deepClone(p.runes.slots),
      armor: deepClone(p.armor),
      dropped: deepClone(this.leftBehind),
      spot: { map: this.mapInfo.id, pos: p.pos.toArray() }, // 結束時的位置，陣亡就是墓碑的位置
      graveLeft: this.grave && deepClone(this.itemsIn(this.grave)), // 墓碑剩下的東西，這局沒有墓碑是 null
      startValue: this.startValue,
      endValue: p.carriedValue(),
      place: [this.mapInfo.name, exit?.name].filter(Boolean).join('・'),
      bossDefeatedByPlayer: this.bossDefeatedByPlayer,
      bossName: this.boss?.name,
      quests: this.quests?.result(outcome, exit) ?? null,
      achievements: this.achievements?.result(outcome, exit) ?? null,
      to: outcome === 'extracted' ? exit?.to ?? null : null, // 從轉移撤離點離開：目的地地圖
      operations: this.operations?.results ?? [],
      events: this.events?.state ?? null, // 隨機事件累積的時間
      scenes: this.cutscenes.watched,
      tips: [...(this.tutorial?.learned ?? [])],
    });
  }

  /**
   * 預先編譯著色器：戰局中途才會出現的物件（特效、箭矢、撿到的武器）各放一個進場景，
   * 編譯完再收回，避免第一次開火、揮砍時才編譯而卡頓。
   * 著色器依渲染目標而不同，所以要在主場景的渲染目標下編譯。
   * onCompiled：編譯完、試畫之前呼叫，這時才能釋放上一場（太早放，共用的著色器要重編）。
   */
  async prewarm(onCompiled = null) {
    this.player.sun.prewarm(); // 要在編譯前決定好燈的數量
    // 描邊與半透明那兩輪也要有同樣的光。燈的數量每輪不同時，Three.js 每幀都會重新檢查所有敵人材質，很耗 CPU
    this.scene.traverse((o) => { if (o.isLight) { o.layers.enable(OUTLINE_LAYER); o.layers.enable(CUT_LAYER); } });
    const weaponIds = [...WEAPON_IDS, ...DEV_WEAPON_IDS];
    this.effects.prewarm(ITEMS.longsword.weapon.combo[0]);
    const samples = new THREE.Group();
    for (const k in PROJ) samples.add(new THREE.Mesh(PROJ[k].geo, PROJ[k].mat));
    for (const id of weaponIds) samples.add(makeWeaponMesh(id));
    // 合併後的角色：板甲同時有單面與雙面材質。整場保留，著色器才不會在沒有合併角色時被釋放
    const chibi = makeChibi({ faction: 'raider' });
    setChibiArmor(chibi, [makeItem('armor_plate'), makeItem('helm_iron')]);
    this.mergeSample = { mesh: chibi, clip: makeVisClip(chibi, this.vision) };
    this.mergeSample.clip.outline(true);
    mergeChibi(chibi, this.mergeSample.clip);
    samples.add(chibi, ...this.phantoms.samples);
    samples.add(buildCargoWagon('witch'), buildProp('campfire')); // 事件中途才出現的貨車與營火：地圖上的道具是大量複製的畫法，著色器不同
    // 符文、刻印的網格（材質一樣就共用同一組著色器）
    samples.add(new THREE.Mesh(this.wallGeo, this.wallMat), new THREE.Mesh(this.wallCapGeo, this.wallCapMat), new THREE.Mesh(this.brandGeo, this.brandMat));
    samples.position.y = -50;
    // 地上的物品：整場保留，著色器才不會在撿走最後一件時被釋放、下次丟下又要重編
    this.groundSamples = MATERIAL_SAMPLES.map((id) => new GroundView([{ id }], this.vision, { glow: true }));
    for (const { root } of this.groundSamples) { root.position.y = -50; this.scene.add(root); }
    this.scene.add(samples);
    const r = this.renderer;
    r.setRenderTarget(this.vision.sceneRT);
    const restore = [];
    try {
      await r.compileAsync(this.scene, this.camera);
      onCompiled?.();
      // 再真的畫一次：有些顯示卡驅動到第一次拿來畫才真正編譯完，戰鬥中第一次出現時會卡上百毫秒。
      // 暫時關掉視錐剔除、顯示所有隱藏物件（看不到的敵人、預警範圍、瞄準線），陰影與敵人輪廓也一起畫
      this.scene.traverse((o) => {
        if (o.frustumCulled || !o.visible) restore.push([o, o.frustumCulled, o.visible]);
        o.frustumCulled = false;
        o.visible = true;
      });
      // 陰影更新與輪廓的各種組合都畫過（輪廓那一輪沒有光源，深度材質會是另一組著色器）
      for (const [shadow, outline] of [[true, true], [true, false], [false, true], [false, false]]) {
        this.sun.shadow.needsUpdate = shadow;
        this.vision.render(this.scene, this.camera, outline);
      }
      this.vision.cutaway.prewarm(() => this.vision.render(this.scene, this.camera, false));
    } finally {
      for (const [o, culled, visible] of restore) { o.frustumCulled = culled; o.visible = visible; }
      r.setRenderTarget(null);
      this.scene.remove(samples);
      for (const { root } of this.groundSamples) this.scene.remove(root);
      this.effects.releaseAll();
    }
  }

  render() {
    const scene = this.cutscenes.active;
    this.riverTime.value = this.elapsed + this.cutscenes.clock;
    const { shadow } = this.sun, rate = quality().shadows;
    // 暫停中換畫質也要馬上重畫。關陰影只調成透明、不拿掉燈的陰影，著色器才不用重編
    if (rate !== this.shadowRate) {
      this.shadowRate = rate;
      shadow.intensity = rate ? 1 : 0;
      shadow.needsUpdate = true;
      this.nextShadowUpdate = this.elapsed;
    }
    if (scene) shadow.needsUpdate = true;
    const delay = this.elapsed - this.nextShadowUpdate;
    if (rate && delay >= 0) {
      shadow.needsUpdate = true;
      this.nextShadowUpdate += (Math.floor(delay * rate) + 1) / rate;
    }
    if (!rate) shadow.needsUpdate = false;
    const outline = !scene && this.player.alive && this.enemies.some((e) => !e.dead && e.mesh.visible);
    this.vision.render(this.scene, this.camera, outline);
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
    this.vision.resize();
  }

  /** 戰局已經結束、先不釋放（重新挑戰）：放開 HUD，之後還是要呼叫 dispose() */
  park() {
    this.cutscenes.abort();
    this.ui.unbind();
  }

  /** 交出地圖的模型，給同一張地圖的下一場用。之後這一場不能再畫 */
  releaseMap() {
    this.vision.cutaway.select(() => false);
    return this.world.takeMeshes(this.scene);
  }

  dispose() {
    this.cutscenes.abort();
    if (this.ui.raid === this) this.ui.unbind(); // 下一場可能已經接上 HUD
    this.player.runes.dispose();
    this.ground.dispose();
    for (const view of this.groundSamples ?? []) view.dispose(); // 載入失敗時還沒有樣本
    this.quests?.dispose();
    this.operations?.dispose();
    this.events?.dispose();
    this.vision.dispose();
    this.scout.dispose();
    this.hideout?.dispose();
    for (const e of [...this.enemies, this.mergeSample]) {
      if (!e) continue; // 載入失敗時還沒有樣本
      unmergeChibi(e.mesh);
      e.clip.dispose();
    }
    this.effects.dispose();
    this.phantoms.dispose();
    this.soundCues.dispose();
    this.sun.shadow.dispose();
    for (const wv of this.waves) wv.mesh.material.dispose();
    for (const k of ['wallGeo', 'wallMat', 'wallCapGeo', 'wallCapMat', 'brandGeo', 'brandMat']) this[k].dispose();
    this.disposeModel(this.scene);
  }

  disposeModel(root) {
    // 標記為 shared 的幾何、材質、貼圖會跨戰局共用，不釋放
    root.traverse((o) => {
      if (o.isInstancedMesh) o.dispose();
      if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
      if (o.material) {
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if (m.userData.shared) continue;
          if (m.map && !m.map.userData.shared) m.map.dispose();
          m.dispose();
        }
      }
    });
  }
}
