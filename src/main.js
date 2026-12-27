import * as THREE from 'three';
import './style.css';
import { Input } from './core/input.js';
import { initAudio } from './core/audio.js';
import { loadSave, openSlot, currentSlot, stashGrid, writeSave, finishOpening, markOpeningSeen } from './core/save.js';
import { restock, openMap, mapOpen } from './core/progress.js';
import { deliverShipment } from './core/shipment.js';
import { makeItem, ITEMS } from './data/items.js';
import { deepClone } from './core/util.js';
import { Raid } from './game/raid.js';
import { applyQuestResult, ownedCount, openQuests } from './game/quests.js';
import { Enemy } from './game/enemy.js';
import { RaidUI } from './ui/raidUI.js';
import { StashScreen, showScreen, renderResult } from './ui/screens.js';
import { bindBossSimulator, simulatorLoadout } from './ui/bossSimulator.js';
import { bindEventSimulator } from './ui/eventSimulator.js';
import { bindSaveSlots, renderSaveSlots } from './ui/saveSlots.js';

// ---- 渲染器 ----
const renderer = new THREE.WebGLRenderer();
const MAX_RENDER_PIXELS = 1920 * 1080;
let renderScale = 1;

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

let save = loadSave();
// 地圖編輯器的「從這裡試玩」：/?test=<地圖>&x=<格>&y=<格>，直接用目前的裝備進戰局，結束後不寫存檔（只在開發時有效）
const testQ = new URLSearchParams(location.search);
const TEST = import.meta.env.DEV && testQ.has('test')
  ? { map: testQ.get('test'), spawn: testQ.has('x') && testQ.has('y')
    ? [+testQ.get('x'), +testQ.get('y'), testQ.has('level') ? +testQ.get('level') : undefined] : null, scene: testQ.get('scene') }
  : null;

const OPENING_MAP = 'opening';

function mapTestLoadout(map) {
  if (map === OPENING_MAP) return { weapons: [null, null, makeItem('dagger')], armor: [null, null], pockets: [], vault: makeItem('vault_iron'), skill: 'roll' };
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
    pockets: [['ball', 20], ['bolt', 20], ['bandage', 3]].map(([id, qty], x) => ({ ...makeItem(id, qty), x, y: 0 })),
    skill: 'dash',
  };
}
let raid = null;
let state = 'menu';
let paused = false;
let resultFromBossTest = false;
let resultFromEvent = false;
let resultTo = null; // 剛從轉移撤離點離開：可以直接接著去的地圖
let resultFromOpening = false;
// 開發時讓測試腳本看得到戰局（量效能用）
if (import.meta.env.DEV) window.__game = { get raid() { return raid; }, renderer };

const stash = new StashScreen(() => save, (s) => { save = s; }, deploy);

function goStash() {
  state = 'stash';
  stash.closeShipping();
  if (deliverShipment(save)) writeSave(save); // 託運到一半改回倉庫，或關掉遊戲再進來
  showScreen('stash');
  stash.render();
}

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
  showScreen('menu');
}

function goSaves() {
  state = 'saves';
  renderSaveSlots();
  showScreen('saves');
}

/** 模擬器的設定畫面：'boss-sim' 或 'event-sim' */
function goSimulator(id) {
  state = id;
  document.getElementById(`${id}-error`).classList.add('hidden');
  showScreen(id);
}
const goBossSimulator = () => goSimulator('boss-sim');
const goEventSimulator = () => goSimulator('event-sim');

/** 進入戰局。opening：新存檔的新手關；event：特殊事件模擬器的設定（見 Raid）；to：搭轉移撤離點過去的地圖（不填 = 倉庫選的地圖）；button 是按下的按鈕 */
async function deploy(bossTest = null, { opening = false, event = null, button = null, to = null } = {}) {
  const sim = bossTest ? 'boss-sim' : event ? 'event-sim' : null; // 從哪個模擬器進來
  button ??= document.getElementById(sim ? `${sim}-start` : 'btn-deploy');
  if (button.disabled) return;
  const label = button.textContent;
  input.setCapturing(true);
  initAudio();
  button.disabled = true;
  if (sim) {
    document.getElementById(`${sim}-error`).classList.add('hidden');
    document.getElementById(`${sim}-back`).disabled = true;
  }
  button.textContent = '準備戰局…';
  // 先讓瀏覽器畫出載入狀態，再建立場景並提交第一幀。
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  let nextRaid;
  try {
    const practice = !!sim || !!TEST || opening; // 試玩、模擬、新手關不算任務
    const useTestKit = !event && ['bridge-test', 'abyss-test', 'windpass', 'lock-test', 'ground-test', OPENING_MAP].includes(TEST?.map) || (TEST && save.opening);
    const loadout = event?.map === OPENING_MAP ? mapTestLoadout(OPENING_MAP)
      : sim ? simulatorLoadout((bossTest ?? event).loadoutId, save)
      : useTestKit ? mapTestLoadout(TEST.map) : { ...deepClone(save.loadout), skill: save.skill };
    const insured = !loadout.weapons.some(Boolean);
    if (insured) loadout.weapons[2] = makeItem('dagger');
    nextRaid = new Raid({
      renderer, loadout, input, ui: raidUI, onEnd: onRaidEnd, bossTest, event,
      mapId: bossTest?.site.map ?? event?.map ?? (TEST ? TEST.map : opening ? OPENING_MAP : to ?? save.map), spawnAt: event ? event.spawn : TEST?.spawn,
      quests: practice ? null : deepClone(save.quests || {}),
      questStash: practice ? null : stashGrid(save),
      questOwned: (id) => (TEST || event ? 0 : ownedCount(save, id)),
      testContent: !!TEST || !!event,
      seenScenes: event ? event.seen ?? [] : TEST?.spawn ? ['opening'] : bossTest || TEST ? [] : save.seenScenes, // 指定位置試玩時不播開場
      tips: TEST || event ? [] : save.tips, // 新手引導裡學過的步驟，陣亡重來不再提示
    });
    if (TEST?.scene && !sim) nextRaid.cutscenes.play(TEST.scene);
    await nextRaid.prewarm();
    nextRaid.render();
    if (insured) raidUI.message('你沒有攜帶武器，已發放保底短刀', '#9fc8ff');
    nextRaid.opening = opening;
    raid = nextRaid;
    paused = false;
    state = 'raid';
    input.setMode(true);
    showScreen(null);
    return true;
  } catch (error) {
    renderer.setRenderTarget(null);
    nextRaid?.dispose();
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
    if (button.textContent === '準備戰局…') button.textContent = label;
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
    finishOpening(save);
    markOpeningSeen();
  }
  writeSave(save);
  closeRaid();
  if (!resultFromOpening) { stash.reset(); goStash(); return; }
  state = 'result';
  renderResult(res, false, true);
  showScreen('result');
}

function onRaidEnd(res) {
  resultFromOpening = false;
  if (raid.opening) { onOpeningEnd(res); return; }
  resultFromBossTest = !!raid.bossTest;
  const { event } = raid;
  resultFromEvent = !!event;
  resultTo = !TEST && !resultFromBossTest && !event ? res.to : null;
  if (!TEST && !resultFromBossTest && !event) {
    const st = save.stats;
    st.raids++;
    st.kills += res.kills;
    applyQuestResult(save, res.quests);
    save.seenScenes = [...new Set([...save.seenScenes, ...res.scenes])];
    restock(save);
    if (res.outcome === 'extracted') {
      st.extracted++;
      st.earned += Math.max(0, res.endValue - res.startValue);
      save.loadout = carriedOut(res);
      if (res.to) {
        const known = openQuests(save);
        res.opened = !mapOpen(save, res.to);
        openMap(save, res.to);
        res.offers = openQuests(save).filter((q) => !known.includes(q));
      }
    } else {
      st.deaths++;
      // 陣亡：只留下貼身鐵匣和裡面的東西
      save.loadout = { weapons: [null, null, null], runes: [null, null, null], armor: [null, null], pockets: [], backpack: null, vault: res.vault };
    }
    writeSave(save);
  }
  closeRaid();
  state = 'result';
  renderResult(res, resultFromBossTest, false, event);
  showScreen('result');
}

/** 依戰局狀態決定滑鼠用來瞄準、操作背包，還是交還給系統 */
function syncInputMode() {
  const live = !paused && !!raid?.player.alive;
  input.setMode(live && !raid.invOpen, live && raid.invOpen);
}

function setPaused(v) {
  paused = v;
  syncInputMode();
  if (v) document.getElementById('btn-abandon').textContent = raid?.bossTest || raid?.event ? '結束模擬' : raid?.opening ? '回到主選單（下次從頭開始）' : '放棄戰局（視為陣亡）';
  showScreen(v ? 'pause' : null);
}

// ---- 按鈕 ----
document.getElementById('btn-start').addEventListener('click', () => { initAudio(); goSaves(); });
bindSaveSlots({
  onOpen: (n, skip, button) => {
    save = openSlot(n);
    stash.reset();
    if (save.opening && skip) { finishOpening(save); writeSave(save); }
    if (save.opening) deploy(null, { opening: true, button });
    else goStash();
  },
  onDelete: (n) => { if (n === currentSlot()) save = loadSave(); }, // 刪掉目前的存檔：手上那份換成全新的
  onBack: goMenu,
});
document.getElementById('btn-menu').addEventListener('click', () => {
  const shipping = !!stash.shipTo;
  stash.reset();
  if (shipping) goStash(); else goMenu();
});
document.getElementById('btn-boss-sim').addEventListener('click', goBossSimulator);
bindBossSimulator(deploy, goMenu);
document.getElementById('btn-event-sim').addEventListener('click', goEventSimulator);
bindEventSimulator((event) => deploy(null, { event }), goMenu);
document.getElementById('btn-result-ok').addEventListener('click', (e) => {
  if (resultFromOpening) deploy(null, { opening: true, button: e.currentTarget });
  else if (resultFromBossTest) goBossSimulator();
  else if (resultFromEvent) goEventSimulator();
  else goStash();
});
document.getElementById('btn-result-go').addEventListener('click', () => { if (resultTo) goShipping(resultTo); });
document.getElementById('btn-result-menu').addEventListener('click', goMenu);
document.getElementById('btn-resume').addEventListener('click', () => setPaused(false));
document.getElementById('btn-abandon').addEventListener('click', () => {
  if (!raid) return;
  setPaused(false);
  if (raid.opening) {
    save.tips = [...raid.tutorial.learned];
    writeSave(save);
    closeRaid();
    goMenu();
    return;
  }
  if (raid.event) { closeRaid(); goEventSimulator(); return; }
  raid.killPlayer('kia');
  raid.deathT = 0;
});

addEventListener('resize', () => {
  resizeRenderer();
  if (raid) raid.resize();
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
  if (document.hidden || paused || frameMs >= 250 || now < scaleAfter) {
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
      if (raid.invOpen) raid.closeInv();
      else if (!paused && raidUI.map.close()) { /* 先關大地圖 */ }
      else if (!paused && raid.player.runes.cancelAim()) { /* 先取消符文瞄準 */ }
      else setPaused(!paused);
    }
    // 開發模式可設 window.__freeze = true 凍結遊戲（除錯、截圖用）
    const frozen = import.meta.env.DEV && window.__freeze;
    if (!paused && !frozen) raid.update(dt);
    // 特殊事件模擬器只看演出：播完就回到設定畫面
    if (raid?.event?.kind === 'scene' && !raid.cutscenes.active) { closeRaid(); goEventSimulator(); }
    if (raid) {
      syncInputMode();
      input.uiCursor.update();
      if (!frozen) adjustRenderScale(now, frameMs);
      raid.render();
    }
  } else {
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
showScreen('menu');
if (TEST) { goStash(); deploy(); }

// 開發模式下暴露狀態，方便在主控台除錯
if (import.meta.env.DEV) {
  window.__game = {
    get raid() { return raid; }, get save() { return save; }, get state() { return state; }, get renderScale() { return renderScale; },
  };
  window.__mods = { ITEMS, Enemy };
  import('./ui/aiDebug.js').then((m) => m.initAiDebug(() => raid));
}
