import * as THREE from 'three';
import { flushIcons, warmIcons } from './ui/itemIcons.js';
import './style.css';
import { Input } from './core/input.js';
import { initAudio, playMusic, stopMusic } from './core/audio.js';
import { loadSave, defaultSave, openSlot, peekSlot, slotInfo, currentSlot, stashGrid, writeSave, finishOpening, markOpeningSeen, openingLoadout } from './core/save.js';
import { restock, openMap, mapOpen, grantProgress } from './core/progress.js';
import { turnMarket } from './core/blackMarket.js';
import { MIN_RAID } from './data/insurance.js';
import { craftAt, tickCrafts } from './core/crafting.js';
import { fileClaim, settleGrave, tickClaims } from './core/insurance.js';
import { sendAid } from './core/aid.js';
import { graveCount, makeGrave } from './core/grave.js';
import { RECIPE } from './data/recipes.js';
import { deliverShipment } from './core/shipment.js';
import { makeItem, ITEMS } from './data/items.js';
import { deepClone } from './core/util.js';
import { Raid } from './game/raid.js';
import { freshEventClock } from './game/raidEvents.js';
import { acceptQuest, applyQuestResult, arrivalScene, canComplete, isBare, ownedCount, openQuests, questStatus, readyToast, returnQuestItems } from './game/quests.js';
import { Enemy } from './game/enemy.js';
import { neededItems } from './game/needs.js';
import { QUEST, QUESTS } from './data/quests.js';
import { CUTSCENE } from './data/cutscenes.js';
import { dueVisit, VISIT } from './data/visits.js';
import { HIDEOUT_MAP, ROOMS } from './data/hideout.js';
import { roomLevels } from './core/workshop.js';
import { armoryItems } from './core/armory.js';
import { START_CLOCK } from './data/dayCycle.js';
import { RaidUI } from './ui/raidUI.js';
import { questToast } from './ui/questToast.js';
import { addCounts, onAchieved } from './core/achievements.js';
import { AchievementScreen, achievementToast, collectTotal } from './ui/achievements.js';
import { StashScreen, showScreen, renderResult } from './ui/screens.js';
import { BossChallenge } from './ui/bossChallenge.js';
import { simulatorLoadout } from './ui/loadoutPicker.js';
import { recordBoss } from './core/bossRecords.js';
import { bindEventSimulator } from './ui/eventSimulator.js';
import { ArenaScreen, ArenaHud } from './ui/arena.js';
import { recoverKept, returnPasses } from './core/passes.js';
import { sendMail } from './core/mail.js';
import { giveSunSword } from './core/devGift.js';
import { MirrorScreen } from './ui/mirror.js';
import { nameDialogOpen } from './ui/nameDialog.js';
import { bindSaveSlots, renderSaveSlots } from './ui/saveSlots.js';
import { TitleMenu } from './ui/titleMenu.js';
import { ModePicker } from './ui/modePicker.js';
import { DEFAULT_MODE, gameMode } from './data/gameModes.js';
import { bindDisplayPanel, pauseSubpageOpen, showPausePanel } from './ui/displayPanel.js';
import { quality } from './core/quality.js';

// ---- 渲染器 ----
const renderer = new THREE.WebGLRenderer();
const MAX_RENDER_PIXELS = 1920 * 1080;
let renderScale = quality().scale ?? 1;

function resizeRenderer() {
  const width = Math.max(1, innerWidth);
  const height = Math.max(1, innerHeight);
  const ratio = renderScale * Math.min(devicePixelRatio, 1.25, Math.sqrt(MAX_RENDER_PIXELS / (width * height)));
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  renderer.setSize(width, height);
}

resizeRenderer();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.getElementById('app').appendChild(renderer.domElement);

const input = new Input(renderer.domElement);
const raidUI = new RaidUI();

let save = loadSave() ?? defaultSave(); // 讀不出來時先用全新的撐著，不會寫回去（core/save.js）
// 地圖編輯器的「從這裡試玩」：/?test=<地圖>&x=<格>&y=<格>（再加 &clock=<時刻> 指定幾點、&mode=<難度 id> 指定難度），直接用目前的裝備進戰局，結束後不寫存檔（只在開發時有效）
const testQ = new URLSearchParams(location.search);
const TEST = import.meta.env.DEV && testQ.has('test')
  ? { map: testQ.get('test'), spawn: testQ.has('x') && testQ.has('y')
    ? [+testQ.get('x'), +testQ.get('y'), testQ.has('level') ? +testQ.get('level') : undefined] : null, scene: testQ.get('scene'), mode: testQ.get('mode') ?? DEFAULT_MODE, clock: +(testQ.get('clock') ?? START_CLOCK) }
  : null;

const OPENING_MAP = 'opening';

function mapTestLoadout(map) {
  if (map === OPENING_MAP) return { ...openingLoadout(), skill: 'roll' };
  // 鑰匙與門試驗場：鑰匙收在鐵匣裡的鑰匙串，憑證收在銀片包
  const keys = map === 'lock-test' && {
    backpack: makeItem('bag_mid'),
    vault: { ...makeItem('vault_iron'), contents: [
      { ...makeItem('box_keys'), x: 0, y: 0, contents: [{ ...makeItem('key_test_copper'), x: 0, y: 0 }, { ...makeItem('key_test_iron'), x: 1, y: 0 }] },
      { ...makeItem('box_silver'), x: 1, y: 0, contents: [{ ...makeItem('token_test'), x: 0, y: 0 }] },
    ] },
  };
  return {
    ...(map === 'ground-test' && { backpack: makeItem('bag_large') }),
    ...keys,
    weapons: ['musket', 'crossbow', 'dagger'].map((id) => makeItem(id)),
    armor: ['armor_studded', 'helm_iron'].map((id) => makeItem(id)),
    pockets: [['ball', 20], ['bolt', 20], ['kit_basic', 1]].map(([id, qty], x) => ({ ...makeItem(id, qty), x, y: 0 })),
    skill: 'dash',
  };
}
let raid = null;
let state = 'menu';
let paused = false;
let resultFromBossTest = null; // 剛結束的 Boss 挑戰設定，重新挑戰時沿用
let resultFromEvent = false;
let resultTo = null; // 剛從轉移撤離點離開：可以直接接著去的地圖
let resultFromOpening = false;
// 開發時讓測試腳本看得到戰局（量效能用）
if (import.meta.env.DEV) window.__game = { get raid() { return raid; }, renderer };

const stash = new StashScreen(() => save, (s) => { save = s; }, () => departHideout(), () => goHideout());

const mirror = new MirrorScreen(() => save, () => goHideout(), input);

/** 託運的東西送進倉庫，再補回弄丟的任務物品（戰局結束時已經補過，這裡處理以前就弄丟的） */
function settleStash() {
  const shipped = deliverShipment(save);
  if (returnQuestItems(save).length || shipped) writeSave(save);
}

function goStash() {
  state = 'stash';
  stash.closeShipping();
  settleStash(); // 託運到一半改回倉庫，或關掉遊戲再進來
  showScreen('stash');
  stash.render();
}

/** 藏身處用的裝備：出戰裝備的複製品，以及玩家擁有的彈藥種類（訓練時無限；手上武器正在用的那種也算） */
function hideoutKit() {
  const deep = (it) => (it ? [it, ...(it.contents || []).flatMap(deep)] : []);
  const lo = save.loadout;
  const all = [...save.stash, ...(lo.pockets || []), lo.backpack, lo.vault, ...lo.weapons, ...armoryItems(save)].flatMap(deep);
  const ammo = new Set(all.flatMap((it) => [ITEMS[it.id].ammo && it.id, it.ammo ?? ITEMS[it.id].weapon?.ammo]).filter(Boolean));
  return { loadout: { ...deepClone(lo), skill: save.skill }, ammo, look: save.look, armory: deepClone(save.armory), trophies: save.achievements.levels };
}

// ---- 序章（save.intro，見 core/save.js）----
const FIRST_QUEST = 'otto_register', FIRST_MAP = 'ferry';

/** 進藏身處時要播的演出：第一次是奧托給裝備、登記名字，之後是商人登門拜訪。中途離開的話下次再播 */
function playArrival(hideoutRaid) {
  if (save.visit) { playVisit(hideoutRaid); return; }
  if (save.intro?.next !== 'arrival') return;
  const target = save;
  hideoutRaid.cutscenes.play('hideout_arrival', { worn: save.intro.worn, name: save.name, named: (name) => { target.name = name; giveSunSword(target); } }, () => {
    target.intro = { next: 'departure' };
    if (save === target) writeSave(save);
  });
}

/** 商人登門（save.visit，見 data/visits.js）：進門 → 換到別張地圖播回憶畫面 → 回藏身處道別。跳過任何一段就直接結束 */
let visitBack = false; // 回憶畫面播完，正要回藏身處道別
function playVisit(hideoutRaid) {
  const target = save, from = save.visit, { scenes: [enter, memory, leave], gift } = VISIT[from], { cutscenes } = hideoutRaid;
  const end = () => {
    delete target.visit;
    target.seenScenes = [...new Set([...target.seenScenes, leave])];
    if (gift) sendMail(target, { from, title: gift.title, text: gift.text, items: gift.items.map(([id, n]) => makeItem(id, n)) });
    if (save === target) writeSave(save);
  };
  const back = visitBack;
  visitBack = false;
  if (back) { cutscenes.play(leave, {}, end); return; }
  cutscenes.play(enter, {}, () => {
    if (cutscenes.skipped) { end(); return; }
    playScene(memory, (skipped) => {
      if (skipped) end(); else visitBack = true;
      raidUI.cinema.hold('#000');
      state = 'scene'; // 還是 'raid' 的話 goHideout() 不會動作
      goHideout();
    });
  });
}

/** 從選地圖畫面出發。第一次去柳渡村先播奧托在門邊交代委託，播完自動接下任務 */
async function departHideout() {
  if (save.intro?.next !== 'departure' || save.map !== FIRST_MAP || TEST) return deploy();
  const quest = QUEST[FIRST_QUEST];
  if (raid?.hideout && questStatus(save, quest) !== 'done') {
    await goHideout();
    await new Promise((resolve) => raid.cutscenes.play('hideout_departure', {}, resolve));
    raidUI.cinema.hold('#fff6e0');
  }
  acceptQuest(save, quest);
  delete save.intro;
  writeSave(save);
  const ok = await deploy();
  if (!ok) goStash();
  return ok;
}

/** 藏身處：還開著就換上目前的裝備回到原地，沒有就載入。倉庫或工作室的等級變了要重新載入，玩家一律站到那間的門口，才不會卡進新家具。載入失敗時改開倉庫 */
async function goHideout(button = document.getElementById('btn-hideout')) {
  if (state === 'raid' || button.disabled) return;
  settleStash();
  stash.leave();
  const levels = roomLevels(save), rebuilt = raid?.hideout && Object.keys(ROOMS).find((id) => raid.hideout.rooms[id] !== levels[id]);
  if (raid?.hideout && !rebuilt) {
    raid.hideout.equip(hideoutKit());
    playArrival(raid);
    paused = false;
    state = 'raid';
    input.pressed.clear(); // 關倉庫的 Tab、Esc 不要再被戰局讀到
    showScreen(null);
    syncInputMode();
    return;
  }
  if (!await deploy(null, { hideout: true, spawnAt: rebuilt ? ROOMS[rebuilt].door : null, button })) goStash();
}

/** 藏身處裡按 E 或 Tab：開倉庫、選地圖、製作、照鏡子、換難度、看戰績牆。藏身處留著，回來時還在原地 */
function useHideout(use, id) {
  if (use === 'mirror') {
    state = 'mirror';
    showScreen('mirror');
    mirror.open();
    return;
  }
  if (use === 'trophies') {
    state = 'achievements';
    showScreen('achievements');
    achievements.open({ save, onBack: () => goHideout() });
    return;
  }
  if (use === 'mode') {
    state = 'mode';
    showScreen('mode');
    modes.open({ id: save.mode, fresh: false, onPick: (id) => { save.mode = id; writeSave(save); goHideout(); }, onBack: () => goHideout() });
    return;
  }
  goStash();
  if (use === 'stash') stash.openStash();
  if (use === 'deploy') stash.openDeploy(() => goHideout());
  if (use === 'stash-up') stash.openStashUp();
  if (use === 'craft') stash.openCraft(id);
  if (use === 'armory') stash.openArmory();
}

/** 在休息處睡到 hour 點：畫面淡黑再亮起 */
let sleeping = false;
function sleepUntil(hour) {
  if (sleeping) return;
  sleeping = true;
  const target = save, bed = raid;
  target.clock = hour;
  writeSave(target);
  raidUI.cinema.release();
  raidUI.cinema.fade(1, '#000');
  setTimeout(() => {
    sleeping = false;
    raidUI.cinema.release();
    if (raid !== bed) return;
    bed.clock = hour;
  }, 900);
}

/** 設施的製作進度（藏身處的互動提示） */
function craftNote(station) {
  const c = craftAt(save, station);
  if (!c) return '';
  const name = ITEMS[RECIPE[c.id].out[0]].name;
  return c.sec ? `${name}，剩 ${Math.ceil(c.sec / 60)} 分` : `${name}做好了`;
}

/** 離開藏身處，釋放場景 */
function leaveHideout() { if (raid?.hideout) closeRaid(); }

/** 從轉移撤離點直接前往：先挑東西託運回倉庫，再帶著剩下的出發 */
function goShipping(to) {
  state = 'stash';
  stash.openShipping(to, async () => {
    stash.closeShipping(true); // 出發後不再接受操作，避免改到已經帶進戰局的東西
    deliverShipment(save);
    writeSave(save);
    const ok = await deploy(null, { to, button: document.getElementById('btn-ready') });
    stash.closeShipping();
    if (!ok) goStash();
  });
}

function goMenu() {
  state = 'menu';
  collectTotal();
  showScreen('menu');
  title.open();
}

/** 主選單的總成就 */
function goAchievements() {
  state = 'achievements';
  showScreen('achievements');
  achievements.open({ onBack: goMenu });
}

function goSaves() {
  state = 'saves';
  title.backdrop();
  renderSaveSlots();
  showScreen('saves');
}

/** 模擬器的設定畫面：'boss-sim'（Boss 挑戰）、'event-sim' 或 'arena'（Boss 競技場） */
function goSimulator(id) {
  state = id;
  document.getElementById(`${id}-error`).classList.add('hidden');
  showScreen(id);
}
function goBossSimulator() { goSimulator('boss-sim'); bossChallenge.open(); }
const bossChallenge = new BossChallenge(() => save, deploy, goMenu);
const goEventSimulator = () => goSimulator('event-sim');
function goArena() { goSimulator('arena'); arenaScreen.open(); }
const arenaScreen = new ArenaScreen(() => save, (arena) => deploy(null, { arena }), goMenu);
/** 離開競技場的對戰：回設定畫面，或再打一場 */
function leaveArena(then) {
  arenaHud.unbind();
  closeRaid();
  then();
}
const arenaHud = new ArenaHud({
  onRematch: () => leaveArena(() => { goArena(); arenaScreen.start(); }),
  onSetup: () => leaveArena(goArena),
  onMenu: () => leaveArena(goMenu),
});

/** 正式戰局、新手關與試玩才套用難度；模擬器與競技場固定用一般難度 */
const modeFor = (sim, from) => (sim ? DEFAULT_MODE : TEST ? TEST.mode : from.mode);

/** 預先編譯並畫好第一幀，進場才不會卡頓。title 要先關掉：它會釋放和戰局共用的材質，編好的著色器會跟著作廢，戰鬥中第一次用到就卡頓 */
async function warmRaid(next, bag = true) {
  await next.prewarm();
  warmIcons();
  if (bag) { raidUI.renderInv(); await flushIcons(); } // 身上物品的圖示先畫好，第一次打開背包才不會停住
  raidUI.speaker.warm();
  next.render();
}

/** 新手關的戰局。from：用哪一份存檔開始 */
function makeOpening(from) {
  const next = new Raid({
    renderer, loadout: { ...deepClone(from.loadout), skill: from.skill }, input, ui: raidUI, onEnd: onRaidEnd, mapId: OPENING_MAP, mode: from.mode,
    questOwned: (id) => ownedCount(from, id), seenScenes: from.seenScenes, look: from.look, tips: from.tips,
    hints: from.hints, onHint: (id) => { save.hints = [...save.hints ?? [], id]; writeSave(save); },
  });
  next.opening = true;
  return next;
}

// ---- 選難度時先在背景載入開場 ----
let preload = null;                   // { raid: Promise<Raid|null> }
let preloadDone = Promise.resolve();  // 上一次的背景載入（含取消後的釋放）結束。渲染器與 HUD 同時只能給一場戰局用

/** 開始載入存檔 n 的開場，失敗時 raid 是 null，按下開始再照平常的方式載入 */
function preloadOpening(n) {
  const job = preload = { dropped: false };
  title.close(); // 選難度的畫面沒有背景，而且它和戰局共用材質，不能同時開著
  job.raid = preloadDone.then(async () => {
    await new Promise((resolve) => setTimeout(resolve, 120)); // 先讓選難度的畫面出來
    if (job.dropped) return null;
    let next = null;
    try {
      document.body.classList.add('preloading');
      next = makeOpening(peekSlot(n));
      await warmRaid(next);
      return next;
    } catch (error) {
      console.error('開場預先載入失敗', error);
      renderer.setRenderTarget(null);
      next?.dispose();
      return null;
    }
  });
  preloadDone = job.raid;
}

/** 沒有要開始：載入完就放掉 */
function dropPreload() {
  const job = preload;
  if (!job) return;
  preload = null;
  job.dropped = true;
  preloadDone = job.raid.then((next) => { next?.dispose(); document.body.classList.remove('preloading'); });
}

/** 選好難度，播開場。背景還沒載入完就等它 */
async function startOpening(button) {
  const job = preload, label = button.textContent;
  button.disabled = true;
  button.textContent = '準備戰局…';
  initAudio();
  input.setCapturing(true); // 要在按下按鈕的當下鎖定滑鼠
  const next = await job.raid;
  preload = null;
  document.body.classList.remove('preloading');
  button.disabled = false;
  button.textContent = label;
  if (!next) { if (!await deploy(null, { opening: true, button })) goSaves(); return; }
  next.mode = gameMode(save.mode);
  enterRaid(next);
  input.setCapturing(false);
}

/** 畫面切到準備好的戰局 */
function enterRaid(next, watching = false) {
  title.close();
  raid = next;
  raid.resize(); // 載入途中視窗可能改過大小
  paused = false;
  state = 'raid';
  if (!watching) input.setMode(true);
  showScreen(null);
}

/** 進入戰局。opening：新存檔的新手關；event：特殊事件模擬器的設定（見 Raid）；arena：Boss 競技場的設定（data/arena.js）；hideout：進藏身處，spawnAt 是站的格子（不填 = 出生點）；to：搭轉移撤離點過去的地圖（不填 = 倉庫選的地圖）；button 是按下的按鈕；old：重新挑戰時的上一場，沿用它的地圖模型與著色器，用完在這裡釋放 */
async function deploy(bossTest = null, { opening = false, event = null, arena = null, button = null, to = null, hideout = false, spawnAt = null, old = null } = {}) {
  const sim = bossTest ? 'boss-sim' : event ? 'event-sim' : arena ? 'arena' : null; // 從哪個模擬器進來
  button ??= document.getElementById(sim ? `${sim}-start` : 'btn-deploy');
  if (button.disabled) return;
  const label = button.textContent;
  const watching = !!arena && !arena.entries.some((t) => t.kind === 'player'); // 觀戰用一般游標，不鎖滑鼠
  if (!watching) input.setCapturing(true);
  initAudio();
  button.disabled = true;
  if (sim) {
    document.getElementById(`${sim}-error`).classList.add('hidden');
    document.getElementById(`${sim}-back`).disabled = true;
  }
  const busy = hideout ? '前往藏身處…' : '準備戰局…';
  button.textContent = busy;
  // 先讓瀏覽器畫出載入狀態，再建立場景並提交第一幀。
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  await preloadDone;
  let nextRaid, mapMeshes = null;
  if (raid?.hideout) { raid.dispose(); raid = null; } // 從藏身處出發：先放掉它，HUD 才不會接錯戰局
  try {
    const kit = hideout ? hideoutKit() : null;
    const practice = !!sim || !!TEST || opening || hideout; // 試玩、模擬、新手關、藏身處不算任務
    const useTestKit = !event && ['bridge-test', 'abyss-test', 'windpass', 'lock-test', 'ground-test', OPENING_MAP].includes(TEST?.map) || (TEST && save.opening);
    const loadout = kit ? kit.loadout : event?.map === OPENING_MAP ? mapTestLoadout(OPENING_MAP)
      : event?.kind === 'scene' ? { ...deepClone(save.loadout), skill: save.skill } // 單看演出：穿自己目前的裝備
      : arena ? simulatorLoadout(arena.entries.find((t) => t.kind === 'player')?.loadout ?? 'rifle', save)
      : sim ? simulatorLoadout((bossTest ?? event).loadoutId, save)
      : useTestKit ? mapTestLoadout(TEST.map) : { ...deepClone(save.loadout), skill: save.skill };
    const insured = !hideout && event?.kind !== 'scene' && !loadout.weapons.some(Boolean);
    const bareEntry = isBare(loadout);
    if (insured) loadout.weapons[2] = makeItem('dagger');
    mapMeshes = old?.releaseMap() ?? null;
    nextRaid = opening ? makeOpening(save) : new Raid({
      renderer, loadout, input, ui: raidUI, onEnd: onRaidEnd, bossTest, event, arena, mapMeshes,
      mapId: hideout ? HIDEOUT_MAP : bossTest?.site.map ?? event?.map ?? arena?.field ?? (TEST ? TEST.map : to ?? save.map), spawnAt: hideout ? spawnAt : arena ? null : event ? event.spawn : TEST?.spawn,
      quests: practice ? null : deepClone(save.quests || {}),
      achievements: practice ? null : { counts: () => save.achievements.counts, onProgress: (delta) => { addCounts(save, delta); writeSave(save); } },
      questStash: practice ? null : stashGrid(save),
      needs: practice ? null : neededItems(save),
      bareEntry,
      questOwned: (id) => (TEST || event ? 0 : ownedCount(save, id) + graveCount(save.grave, to ?? save.map, id)),
      grave: practice ? null : deepClone(save.grave),
      testContent: !!TEST || !!event,
      seenScenes: event ? event.seen ?? [] : TEST?.spawn ? ['opening'] : bossTest || arena || TEST ? [] : save.seenScenes, // 指定位置試玩時不播開場
      hints: save.hints,
      onHint: TEST || event || bossTest ? null : (id) => { save.hints = [...save.hints ?? [], id]; writeSave(save); },
      tips: TEST || event ? [] : save.tips, // 新手引導裡學過的步驟，陣亡重來不再提示
      look: save.look,
      hideout: kit && { ammo: kit.ammo, rooms: roomLevels(save), armory: kit.armory, trophies: kit.trophies, onUse: useHideout, craftNote, modeName: () => gameMode(save.mode).name, onSleep: sleepUntil },
      eventClock: practice ? null : save.raidEvents ?? freshEventClock(),
      mode: modeFor(sim, save),
      clock: event?.clock ?? (sim || TEST?.map === OPENING_MAP ? null : hideout || !TEST ? save.clock : TEST.clock),
    });
    if (arena) arenaHud.bind(nextRaid);
    if (TEST?.scene && !sim) nextRaid.cutscenes.play(TEST.scene);
    if (hideout) playArrival(nextRaid);
    title.close();
    await warmRaid(nextRaid, !watching);
    old?.dispose(); // 全部畫過才放掉：陰影、遮罩等著色器要到真的畫才會接手，太早放會被刪掉再重編，卡上好幾秒
    old = null;
    if (insured) raidUI.message('你沒有攜帶武器，已發放保底短刀', '#9fc8ff');
    enterRaid(nextRaid, watching);
    return true;
  } catch (error) {
    renderer.setRenderTarget(null);
    nextRaid?.dispose();
    if (!nextRaid) for (const mesh of mapMeshes?.meshes ?? []) old.scene.add(mesh); // 沒交接成功，跟著上一場一起釋放
    old?.dispose();
    if (arena) arenaHud.unbind();
    console.error('戰局載入失敗', error);
    if (sim) {
      const errorText = document.getElementById(`${sim}-error`);
      errorText.textContent = '模擬載入失敗，請再試一次';
      errorText.classList.remove('hidden');
    } else if (opening) alert('戰局載入失敗，請再試一次');
    else stash.flash('戰局載入失敗，請再試一次');
    return false;
  } finally {
    input.setCapturing(false);
    button.disabled = false;
    raidUI.cinema.release();
    if (button.textContent === busy) button.textContent = label;
    if (sim) document.getElementById(`${sim}-back`).disabled = false;
  }
}

/** 放掉目前的戰局：延後一幀釋放場景，避免在更新途中銷毀 */
function closeRaid() {
  const old = raid;
  raid = null;
  input.setMode(false);
  requestAnimationFrame(() => old.dispose());
}

/** Boss 挑戰結束後先留著，重新挑戰時沿用；離開結算畫面才放掉 */
let parked = null;
function parkRaid() {
  parked = raid;
  raid = null;
  input.setMode(false);
  parked.park();
}
function dropParked() {
  parked?.dispose();
  parked = null;
}

const carriedOut = (res) => ({ weapons: res.weapons, runes: res.runes, armor: res.armor, pockets: res.pockets, backpack: res.backpack, vault: res.vault });

/** 新手關：成功撤離才進倉庫，沒撐過去就從頭再來。陣亡不算進紀錄 */
function onOpeningEnd(res) {
  save.seenScenes = [...new Set([...save.seenScenes, ...res.scenes])];
  save.tips = res.tips;
  resultFromOpening = res.outcome !== 'extracted';
  if (!resultFromOpening) {
    save.loadout = carriedOut(res);
    save.stats.raids++;
    save.stats.extracted++;
    save.stats.kills += res.kills;
    addCounts(save, { extract: 1, kills: res.kills });
    finishOpening(save);
    markOpeningSeen();
  }
  writeSave(save);
  closeRaid();
  state = 'result';
  if (!resultFromOpening) { raidUI.cinema.hold('#000'); stash.reset(); goHideout(); return; }
  renderResult(res, false, true);
  showScreen('result');
}

/** 接著播別張地圖的演出（用演出的 sim 安排），載入時蓋黑。播完、放棄或載入失敗都執行 then(有沒有跳過) */
async function playScene(id, then) {
  if (raid) closeRaid();
  state = 'scene';
  raidUI.cinema.hold('#000');
  const { map, player, clock } = CUTSCENE[id].sim;
  if (!await deploy(null, { event: { kind: 'scene', id, map, clock, spawn: player, then } })) then(true);
}

/** 特殊事件模擬器：連著播幾段演出，不寫存檔。跳過任何一段就回設定畫面 */
function playChain([id, ...rest]) {
  playScene(id, (skipped) => { if (rest.length && !skipped) playChain(rest); else goEventSimulator(); });
}

/** 單獨播放的演出結束：特殊事件模擬器回設定畫面，任務的演出接著做 then */
function endScene() {
  const { then = goEventSimulator } = raid.event, skipped = raid.cutscenes.skipped || raid.cutscenes.active;
  closeRaid();
  then(skipped);
}

function onRaidEnd(res) {
  resultFromOpening = false;
  if (raid.opening) { onOpeningEnd(res); return; }
  resultFromBossTest = raid.bossTest;
  if (res.outcome === 'bossDown') res.record = recordBoss(raid.bossTest.bossId, res.elapsed);
  const { event } = raid;
  resultFromEvent = !!event;
  resultTo = !TEST && !resultFromBossTest && !event ? res.to : null;
  let arrival = null;
  const toasts = []; // 撤離才算達成的任務
  if (!TEST && !resultFromBossTest && !event) {
    const st = save.stats;
    st.raids++;
    st.kills += res.kills;
    addCounts(save, res.achievements);
    arrival = arrivalScene(save, res.quests);
    const ready = () => QUESTS.filter((q) => canComplete(save, q, stashGrid(save)));
    const known = new Set([...ready().map((q) => q.id), ...(raid.quests?.announced ?? [])]);
    applyQuestResult(save, res.quests);
    save.seenScenes = [...new Set([...save.seenScenes, ...res.scenes])];
    save.clock = res.outcome === 'extracted' ? res.clock : Math.random() * 24; // 陣亡後不知道過了多久
    save.raidEvents = res.events ?? save.raidEvents; // 隨機事件跨局累積的時間
    restock(save);
    if (res.elapsed >= MIN_RAID) turnMarket(save); // 不能靠一直進出戰局來換貨
    res.crafted = tickCrafts(save, res.elapsed);
    settleGrave(save, res.graveLeft);
    delete save.grave; // 只留一場
    res.found = tickClaims(save, res);
    if (res.outcome === 'extracted') {
      st.extracted++;
      const gain = Math.max(0, res.endValue - res.startValue);
      st.earned += gain;
      addCounts(save, { extract: 1, earned: gain });
      save.loadout = carriedOut(res);
      res.claimed = fileClaim(save, res); // 留在戰局裡的投保裝備
      save.visit ??= dueVisit(save)?.id; // 下一次進藏身處時有人來
      if (res.to) {
        const known = openQuests(save);
        res.opened = !mapOpen(save, res.to);
        openMap(save, res.to);
        returnPasses(save, res.to);
        if (arrival) grantProgress(save, arrival.q.trader, { meets: arrival.q.rewards.meets });
        res.offers = openQuests(save).filter((q) => !known.includes(q));
      }
    } else {
      st.deaths++;
      addCounts(save, { deaths: 1 });
      // 陣亡：只留下貼身鐵匣和裡面的東西，通行證一類的道具回到倉庫
      res.kept = recoverKept(save, res);
      res.claimed = fileClaim(save, res);
      save.grave = makeGrave(res);
      save.loadout = { weapons: [null, null, null], runes: [null, null, null], armor: [null, null], pockets: [], backpack: null, vault: res.vault };
      res.aid = sendAid(save); // 要等身上的東西清掉才判斷
    }
    const returned = returnQuestItems(save); // 要等身上的東西與墓碑更新完
    if (res.kept) res.kept.push(...returned);
    for (const q of ready()) if (!known.has(q.id)) toasts.push(readyToast(q)); // 帶出來的任務道具也算，要等身上的東西更新完
    writeSave(save);
  }
  if (arrival) { toasts.forEach(questToast); playScene(arrival.scene, goStash); return; }
  if (resultFromBossTest) parkRaid(); else closeRaid();
  state = 'result';
  const extracted = renderResult(res, !!resultFromBossTest, false, event);
  showScreen('result');
  if (extracted) playMusic('extract');
  toasts.forEach(questToast); // 配樂播完才會跳出來
}

/** 依戰局狀態決定滑鼠用來瞄準、操作背包（或藏身處的倉庫），還是交還給系統 */
function syncInputMode() {
  if (nameDialogOpen()) { input.setMode(false); return; } // 正在輸入名字
  const live = state === 'raid' && !paused && !!raid?.player.alive && !raid.arena?.finished;
  const stashOpen = state === 'mirror' || ['mode', 'achievements'].includes(state) && !!raid?.hideout || state === 'stash' && !!raid?.hideout && !stash.choosingMap;
  input.setMode(live && !raid.invOpen, stashOpen || (live && raid.invOpen));
}

/** 放棄戰局要按兩次。第一次之後停一下才收第二次，連點兩下不會直接陣亡 */
let abandonArmed = false;
const ABANDON_WAIT = 600; // 毫秒
function confirmAbandon(button) {
  if (abandonArmed) return true;
  abandonArmed = true;
  button.textContent = '確定放棄？身上的東西會遺失';
  button.disabled = true;
  setTimeout(() => { button.disabled = false; }, ABANDON_WAIT);
  return false;
}

function setPaused(v) {
  paused = v;
  showPausePanel('main');
  syncInputMode();
  abandonArmed = false;
  if (v) document.getElementById('btn-abandon').textContent = raid?.hideout ? '回到主選單' : raid?.arena ? '結束對戰' : raid?.event?.then ? '略過演出' : raid?.bossTest ? '結束挑戰' : raid?.event ? '結束模擬' : raid?.opening ? '回到主選單（下次從頭開始）' : '放棄戰局（視為陣亡）';
  document.getElementById('btn-retry').classList.toggle('hidden', !raid?.bossTest);
  showScreen(v ? 'pause' : null);
}

/** Boss 挑戰：同一個 Boss、地點與裝備從頭開始 */
async function retryBoss(bossTest, button) {
  const back = document.getElementById('btn-result-ok');
  state = 'boss-sim';
  if (raid) parkRaid();
  const old = parked;
  parked = null;
  back.disabled = true; // 載入中不能離開結算畫面
  const ok = await deploy(bossTest, { button, old });
  back.disabled = false;
  if (!ok) goBossSimulator();
}

// ---- 按鈕 ----
document.getElementById('btn-start').addEventListener('click', () => { initAudio(); goSaves(); });
/** 從選存檔畫面打開存檔 n。還沒離開城外的先選難度，返回時不留下空存檔 */
function pickSlot(n, skip, button) {
  const info = slotInfo(n);
  if (info && !info.opening) { playSlot(n, false, button); return; }
  state = 'mode';
  if (!skip) preloadOpening(n);
  modes.open({
    id: peekSlot(n)?.mode, fresh: true,
    onPick: (id, ok) => playSlot(n, skip, ok, id),
    onBack: () => { dropPreload(); goSaves(); },
  });
  showScreen('mode');
}
/** 打開存檔 n 開始玩。mode：剛選的難度；button 是顯示載入文字的元素 */
function playSlot(n, skip, button, mode = null) {
  const opened = openSlot(n);
  if (!opened) { dropPreload(); goSaves(); return; } // 讀不出來：留在選存檔畫面，那裡會說明並提供備份
  save = opened;
  stash.reset();
  if (mode) save.mode = mode;
  if (save.opening && skip) finishOpening(save);
  if (mode) writeSave(save);
  if (save.opening && preload) startOpening(button);
  else if (save.opening) deploy(null, { opening: true, button });
  else goHideout(button);
}
const title = new TitleMenu(() => save, { onContinue: (n, label) => playSlot(n, false, label) });
const modes = new ModePicker();
const achievements = new AchievementScreen();
onAchieved((gained) => gained.forEach(achievementToast));
bindSaveSlots({
  onOpen: pickSlot,
  onChange: (n) => { if (n === currentSlot()) save = loadSave() ?? defaultSave(); }, // 刪掉或還原目前的存檔：手上那份跟著換
  onBack: goMenu,
});
document.getElementById('btn-menu').addEventListener('click', () => {
  const shipping = !!stash.shipTo;
  if (!stash.tableEmpty()) return;
  stash.reset();
  if (shipping) goStash(); else { leaveHideout(); goMenu(); }
});
document.getElementById('btn-boss-sim').addEventListener('click', goBossSimulator);
document.getElementById('btn-arena').addEventListener('click', goArena);
document.getElementById('btn-achievements').addEventListener('click', goAchievements);
document.getElementById('btn-event-sim').addEventListener('click', goEventSimulator);
bindEventSimulator((event) => (event.chain ? playChain(event.chain) : deploy(null, { event })), goMenu);
document.getElementById('result-btns').addEventListener('click', stopMusic);
document.getElementById('btn-result-ok').addEventListener('click', (e) => {
  if (resultFromOpening) deploy(null, { opening: true, button: e.currentTarget });
  else if (resultFromBossTest) { dropParked(); goBossSimulator(); }
  else if (resultFromEvent) goEventSimulator();
  else goHideout(e.currentTarget);
});
document.getElementById('btn-result-go').addEventListener('click', () => { if (resultTo) goShipping(resultTo); });
document.getElementById('btn-result-menu').addEventListener('click', goMenu);
document.getElementById('btn-resume').addEventListener('click', () => setPaused(false));
document.getElementById('btn-retry').addEventListener('click', (e) => { if (raid?.bossTest) retryBoss(raid.bossTest, e.currentTarget); });
document.getElementById('btn-result-retry').addEventListener('click', (e) => retryBoss(resultFromBossTest, e.currentTarget));
document.getElementById('btn-abandon').addEventListener('click', (e) => {
  if (!raid) return;
  // 會失去東西的只有正式戰局；模擬器、競技場、藏身處與新手關照舊按一次
  if (!raid.hideout && !raid.opening && !raid.arena && !raid.event && !raid.bossTest && !confirmAbandon(e.currentTarget)) return;
  setPaused(false);
  if (raid.hideout) { leaveHideout(); goMenu(); return; }
  if (raid.opening) {
    save.tips = [...raid.tutorial.learned];
    writeSave(save);
    closeRaid();
    goMenu();
    return;
  }
  if (raid.arena) { leaveArena(goArena); return; }
  if (raid.event) { endScene(); return; }
  raid.killPlayer('kia');
  raid.deathT = 0;
});

function resizeView() {
  resizeRenderer();
  if (raid) raid.resize();
}
addEventListener('resize', resizeView);
bindDisplayPanel(() => {
  renderScale = quality().scale ?? 1; // 選「自動」時從最清楚重新開始
  resizeView();
});

// ---- 主迴圈 ----
let last = performance.now();
const menuFrameTimes = [];
let slowFrameMs = 25;
let frameWindowStart = 0;
let frames = 0;
let slowFrames = 0;
let scaleAfter = 0;

function adjustRenderScale(now, frameMs) {
  if (quality().scale || document.hidden || paused || frameMs >= 250 || now < scaleAfter) {
    frameWindowStart = 0;
    return;
  }
  if (!frameWindowStart) {
    frameWindowStart = now;
    frames = slowFrames = 0;
    return;
  }
  frames++;
  if (frameMs > slowFrameMs) slowFrames++;
  if (now - frameWindowStart < 2500) return;
  frameWindowStart = 0;
  if (frames < 15 || slowFrames / frames < 0.14 || renderScale <= 0.7) return;
  // 一場中只降低解析度，避免畫質來回變動及反覆配置渲染目標。
  renderScale = Math.max(0.7, renderScale * 0.88);
  resizeRenderer();
  raid.resize();
  scaleAfter = now + 1000;
}

const fpsEl = document.getElementById('fps');
let fpsStart = 0;
let fpsFrames = 0;

/** 右上角的幀率：每半秒更新一次，取這段時間的平均 */
function updateFps(now) {
  if (!fpsStart) { fpsStart = now; return; }
  fpsFrames++;
  if (now - fpsStart < 500) return;
  fpsEl.textContent = `${Math.round(fpsFrames * 1000 / (now - fpsStart))} FPS`;
  fpsStart = now;
  fpsFrames = 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  updateFps(now);
  const frameMs = now - last;
  const dt = Math.min(0.05, frameMs / 1000);
  last = now;

  if (state === 'raid' && raid) {
    if (input.wasPressed('Escape')) {
      if (raid.invOpen) { if (!raidUI.help.close()) raid.closeInv(); } // 先關說明，再關背包
      else if (paused && pauseSubpageOpen()) showPausePanel('main');
      else if (!paused && raidUI.map.close()) { /* 先關大地圖 */ }
      else if (!paused && raid.player.runes.cancelAim()) { /* 先取消符文瞄準 */ }
      else setPaused(!paused);
    }
    // 開發模式可設 window.__freeze = true 凍結遊戲（除錯、截圖用）
    const frozen = import.meta.env.DEV && window.__freeze;
    if (!paused && !frozen) raid.update(dt);
    // 特殊事件模擬器只看演出：播完就回到設定畫面
    if (raid?.event?.kind === 'scene' && !raid.cutscenes.active) endScene();
    if (raid) {
      syncInputMode();
      input.uiCursor.update();
      if (!frozen) adjustRenderScale(now, frameMs);
      raid.render();
    }
  } else {
    if (state === 'stash') {
      // 倉庫開著時再按一次 Tab 就回藏身處
      if (input.wasPressed('Escape')) stash.escape();
      else if (input.wasPressed('Tab') && !stash.shipTo && !stash.choosingMap && stash.tableEmpty()) goHideout();
      syncInputMode();
      input.uiCursor.update();
    }
    if (state === 'mirror') {
      if (['Escape', 'Tab', 'KeyE'].some((key) => input.wasPressed(key))) goHideout();
      syncInputMode();
      input.uiCursor.update();
      if (state === 'mirror') mirror.update(dt);
    }
    if (state === 'mode') {
      if (input.wasPressed('Escape')) modes.back();
      syncInputMode();
      input.uiCursor.update();
    }
    if (state === 'achievements') {
      if (['Escape', 'Tab', 'KeyE'].some((key) => input.wasPressed(key))) achievements.back();
      syncInputMode();
      input.uiCursor.update();
    }
    if (state === 'boss-sim') bossChallenge.update(dt);
    if (state === 'menu' || state === 'saves') title.render(dt);
    frameWindowStart = 0;
    if (!document.hidden && menuFrameTimes.length < 24 && frameMs >= 4 && frameMs < 100) {
      menuFrameTimes.push(frameMs);
      if (menuFrameTimes.length === 24) {
        menuFrameTimes.sort((a, b) => a - b);
        slowFrameMs = Math.max(22, menuFrameTimes[12] * 1.4);
      }
    }
  }
  input.endFrame();
}
requestAnimationFrame(frame);
if (TEST) { goStash(); deploy(); } else goMenu();

// 開發模式下暴露狀態，方便在主控台除錯
if (import.meta.env.DEV) {
  window.__game = {
    get raid() { return raid; }, get save() { return save; }, get state() { return state; }, get renderScale() { return renderScale; },
  };
  window.__mods = { ITEMS, Enemy };
  import('./ui/aiDebug.js').then((m) => m.initAiDebug(() => raid));
  import('./ui/hitchLog.js').then((m) => m.initHitchLog(window.__game));
}
