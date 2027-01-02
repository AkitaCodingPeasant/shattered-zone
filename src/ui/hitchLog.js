import { Raid } from '../game/raid.js';
import { Player } from '../game/player.js';
import { ItemViewer } from './itemViewer.js';
import { RaidUI } from './raidUI.js';

/**
 * 開發模式的卡頓記錄：戰局中有一幀超過 LIMIT 毫秒，或超過 MINOR 毫秒且是平常的 MINOR_MUL 倍，就把前後的操作與時間花在哪裡寫進專案根目錄的 .hitches.jsonl（tools/hitchLogServer.js）。
 * 只在外面包一層計時，不改遊戲的行為。每筆的欄位：
 *   at 時間；ms 這一幀多久；usual 平常一幀多久；map、elapsed 地圖與開局幾秒；inv 背包開著
 *   search 搜索狀態 { loot 容器種類, searched, next 下一件, worn 身上的背包還有幾件沒搜到 }
 *   actions 之前 BEFORE 毫秒內的操作 [距離這一幀開始幾毫秒（負的是之前）, 操作]
 *   spent 這一幀各段花的毫秒與次數（外層包含裡層）。全部加起來遠小於 ms，代表在等顯示卡或瀏覽器
 *   browser 瀏覽器自己的長影格記錄：render、style 是從幀開始到那個階段的毫秒，scripts 是跑了哪些程式
 *   heap 記憶體變化（MB，大幅下降代表在回收記憶體）；scale 畫面解析度倍率 [之前, 之後]；programs 著色器數量 [之前, 之後]
 * 開過火的每 FIGHT 毫秒另外記一筆 fight，看得出沒有單一大停頓、但整體變慢：
 *   shots 玩家開火次數；frames 幀數；ms 一幀多久 [中位, 95%, 最長]；update、render 平均一幀花的毫秒；shotMs 開火後 SHOT 毫秒內的幀 [中位, 最長]
 */
const LIMIT = 100;
const MINOR = 25;
const MINOR_MUL = 2.5;
const MINOR_GAP = 1000; // 小停頓最多多久記一筆，免得寫檔本身造成卡頓
const FIGHT = 10000;
const SHOT = 200;
const BEFORE = 3000;
const SETTLE = 1000;  // 等瀏覽器的長影格記錄送到再寫檔（毫秒）
const MAX = 10000;    // 比這更久的是分頁停住或電腦睡眠

const r1 = (v) => Math.round(v * 10) / 10;

export function initHitchLog(game) {
  let spent = {};
  const actions = [], long = [];
  const note = (text) => {
    const now = performance.now();
    actions.push([now, text]);
    while (actions[0][0] < now - BEFORE - MAX) actions.shift();
  };

  /** 計時：name 是記錄裡的名稱 */
  const time = (proto, key, name = key) => {
    const run = proto[key];
    proto[key] = function (...args) {
      const t = performance.now();
      try { return run.apply(this, args); } finally {
        const s = spent[name] ??= [0, 0];
        s[0] += performance.now() - t;
        s[1]++;
      }
    };
  };
  /** 記下操作：text(參數) 在執行之前算 */
  const watch = (proto, key, text) => {
    const run = proto[key];
    proto[key] = function (...args) {
      note(text.apply(this, args));
      return run.apply(this, args);
    };
  };

  for (const key of ['update', 'render', 'updateSearch', 'mergeVisible', 'updateVisibility', 'setBodyPack', 'setBodyWeapon', 'setBodyArmor', 'invDrop', 'invAction']) time(Raid.prototype, key);
  for (const key of ['update', 'renderInv', 'renderWins']) time(RaidUI.prototype, key, `ui.${key}`);
  time(Player.prototype, 'setBackpack');
  time(ItemViewer.prototype, 'draw', '詳情 3D 檢視');
  time(Storage.prototype, 'setItem', '寫存檔');
  const gl = WebGL2RenderingContext.prototype;
  for (const key of ['compileShader', 'linkProgram', 'getProgramParameter', 'getProgramInfoLog', 'bufferData', 'texImage2D', 'texStorage2D', 'texSubImage2D', 'renderbufferStorageMultisample',
    'getBufferSubData', 'clientWaitSync', 'readPixels']) time(gl, key, `gl.${key}`);
  time(CanvasRenderingContext2D.prototype, 'drawImage', 'canvas.drawImage');
  time(HTMLCanvasElement.prototype, 'toDataURL', 'canvas.toDataURL');

  const item = (raid, src, idx) => raid.invList(src)?.get(idx)?.id ?? '空';
  watch(Raid.prototype, 'openLoot', (c) => `打開 ${c.label}`);
  watch(Raid.prototype, 'closeInv', () => '關閉背包');
  watch(Raid.prototype, 'invDrop', function (src, idx, dst, didx) { return `拖放 ${item(this, src, idx)}：${src} → ${dst}（${item(this, dst, didx)}）`; });
  watch(Raid.prototype, 'invAction', function (kind, src, idx, arg) { return `${kind} ${src ?? arg}${src ? `（${item(this, src, idx)}）` : ''}`; });
  watch(Raid.prototype, 'setBodyPack', (c, it) => `屍體背包換成 ${it?.id ?? '空'}`);
  watch(Player.prototype, 'setBackpack', (it) => `身上背包換成 ${it?.id ?? '空'}`);
  addEventListener('keydown', (e) => { if (!e.repeat) note(`按鍵 ${e.code}`); }, true);
  addEventListener('mousedown', (e) => note(`滑鼠按下 ${e.button}`), true);
  addEventListener('mouseup', (e) => note(`滑鼠放開 ${e.button}`), true);

  if (PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    new PerformanceObserver((list) => {
      long.push(...list.getEntries());
      long.splice(0, long.length - 20);
    }).observe({ type: 'long-animation-frame' });
  }

  let shots = [];
  const fire = Raid.prototype.fireHitscan;
  Raid.prototype.fireHitscan = function (shooter, isPlayer, ...rest) {
    if (isPlayer) { shots.push(performance.now()); note(`開火 ${shooter.weapon?.id}`); }
    return fire.call(this, shooter, isPlayer, ...rest);
  };
  const send = (entry) => fetch('/__hitch', { method: 'POST', body: JSON.stringify(entry) }).catch(() => {});

  const sample = (raid) => ({ heap: (performance.memory?.usedJSHeapSize ?? 0) / 1048576, scale: game.renderScale, programs: raid.renderer.info.programs.length });
  const searchState = (raid) => {
    const c = raid.lootTarget;
    return { loot: c?.kind ?? null, searched: c?.searched, next: c ? raid.nextSearchItem(c)?.id ?? null : null, worn: raid.player.backpack?.contents?.filter((it) => it.hidden).length ?? 0 };
  };

  const report = (raid, from, to, was, now, usual, used) => {
    const entry = {
      at: new Date().toLocaleString('sv'), ms: Math.round(to - from), usual: r1(usual), map: raid.mapInfo.id, elapsed: r1(raid.elapsed), inv: !!raid.invOpen, search: searchState(raid),
      actions: actions.filter(([t]) => t > from - BEFORE && t <= to).map(([t, text]) => [Math.round(t - from), text]),
      spent: Object.fromEntries(Object.entries(used).filter(([, [ms]]) => ms >= 1).sort((a, b) => b[1][0] - a[1][0]).map(([k, [ms, n]]) => [k, [r1(ms), n]])),
      heap: [r1(was.heap), r1(now.heap)], scale: [was.scale, now.scale], programs: [was.programs, now.programs],
    };
    setTimeout(() => {
      entry.browser = long.filter((e) => e.startTime < to && e.startTime + e.duration > from).map((e) => ({
        start: Math.round(e.startTime - from), ms: Math.round(e.duration), render: Math.round(e.renderStart && e.renderStart - e.startTime), style: Math.round(e.styleAndLayoutStart && e.styleAndLayoutStart - e.startTime),
        scripts: e.scripts.map((s) => `${Math.round(s.duration)}ms ${s.invoker} ${s.sourceFunctionName}`),
      }));
      send(entry);
    }, SETTLE);
  };

  let fight = { at: 0, frames: [], update: 0, render: 0 };
  const at = (list, k) => r1([...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * k)] ?? 0);
  /** 累計一幀；滿 FIGHT 毫秒就結算，這段時間開過火才寫 */
  const addFrame = (raid, from, to, used) => {
    fight.frames.push([from, to - from]);
    fight.update += used.update?.[0] ?? 0;
    fight.render += used.render?.[0] ?? 0;
    if (to - fight.at < FIGHT) return;
    const { frames } = fight, all = frames.map(([, ms]) => ms), fired = frames.filter(([t, ms]) => shots.some((s) => t + ms >= s && t < s + SHOT)).map(([, ms]) => ms);
    if (shots.length) {
      send({ at: new Date().toLocaleString('sv'), fight: { shots: shots.length, frames: all.length, ms: [at(all, 0.5), at(all, 0.95), at(all, 1)], update: r1(fight.update / all.length), render: r1(fight.render / all.length), shotMs: [at(fired, 0.5), at(fired, 1)] },
        map: raid.mapInfo.id, elapsed: r1(raid.elapsed), weapon: raid.player.weapon?.id, scale: game.renderScale, screen: [innerWidth, innerHeight, devicePixelRatio], heap: r1((performance.memory?.usedJSHeapSize ?? 0) / 1048576) });
    }
    fight = { at: to, frames: [], update: 0, render: 0 };
    shots = [];
  };

  let last = 0, lastRaid = null, usual = 16, was = null, minorAt = 0;
  const tick = (now) => {
    requestAnimationFrame(tick);
    const raid = game.state === 'raid' ? game.raid : null, t = performance.now(), ms = t - last, used = spent;
    const state = raid && sample(raid);
    spent = {};
    // 剛進戰局、切到別的分頁都不算
    if (raid && raid === lastRaid && !document.hidden && ms < MAX) {
      addFrame(raid, last, t, used);
      const minor = ms > MINOR && ms > usual * MINOR_MUL && t - minorAt > MINOR_GAP;
      if (minor) minorAt = t;
      if (ms > LIMIT || minor) report(raid, last, t, was, state, usual, used);
      if (ms <= LIMIT) usual += (ms - usual) * 0.02;
    }
    last = t;
    was = state;
    lastRaid = document.hidden ? null : raid;
  };
  requestAnimationFrame(tick);
}
