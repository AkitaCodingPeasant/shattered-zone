/**
 * 鏡頭的執行環境：在遊戲頁面裡開一場戰局或介面，由 capture.mjs 一格一格推進。
 * 鏡頭寫在 shots.js（演出、空拍、實戰）、ui.js（介面、藏身處、Boss 單挑）、ai.js（敵人 AI 疊圖、實機遊玩）。清單與選項見 docs/video.md。
 */
import * as THREE from 'three';
import { Raid } from '/src/game/raid.js';
import { Input } from '/src/core/input.js';
import { RaidUI } from '/src/ui/raidUI.js';
import { showScreen } from '/src/ui/screens.js';
import { initAudio } from '/src/core/audio.js';
import { makeItem } from '/src/data/items.js';
export const D = { THREE, raid: null, t: 0, dt: 1 / 60, shot: null, notes: [] };
export const css = (s) => {
  const e = document.createElement('style');
  e.textContent = s;
  document.head.append(e);
};
export function makeRenderer(ratio = 1.5) {
  const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  r.setPixelRatio(ratio);
  r.setSize(innerWidth, innerHeight);
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  const a = document.getElementById('app');
  a.replaceChildren(r.domElement);
  showScreen(null);
  return (D.renderer = r);
}
export const gun = (id, mods, ammo) => {
  const i = makeItem(id);
  if (mods) i.mods = Object.fromEntries(Object.entries(mods).map(([k, v]) => [k, makeItem(v)]));
  if (ammo) i.ammo = ammo;
  return i;
};
export function kit({
  weapons = ['musket', null, 'dagger'],
  armor = ['armor_leather', 'helm_leather'],
  pack = null,
  runes = [],
  skill = 'roll',
  pockets = [],
} = {}) {
  return {
    weapons: weapons.map((w) => w && (typeof w === 'string' ? makeItem(w) : w)),
    armor: armor.map((a) => a && makeItem(a)),
    backpack: pack && makeItem(pack),
    runes: [0, 1, 2].map((i) => (runes[i] ? makeItem(runes[i]) : null)),
    pockets: pockets.map(([id, q], x) => ({ ...makeItem(id, q), x, y: 0 })),
    vault: null,
    skill,
  };
}
export async function openRaid(o) {
  const renderer = D.renderer ?? makeRenderer();
  const input = new Input(renderer.domElement);
  const ui = new RaidUI();
  const raid = new Raid({
    renderer,
    input,
    ui,
    onEnd: () => {},
    loadout: o.loadout ?? kit(),
    mapId: o.map,
    spawnAt: o.at ?? null,
    look: o.look ?? null,
    seenScenes: o.seen ?? [],
    testContent: true,
    questOwned: () => 0,
    tips: [],
    quests: null,
    ...o.extra,
  });
  D.raid = raid;
  D.input = input;
  await raid.prewarm();
  input.setMode(true);
  return raid;
}
const reg = {};
export const shot = (name, def) => {
  reg[name] = def;
};
export async function load(name, opt) {
  const base = name.split('@')[0];
  D.arg = name.split('@')[1];
  D.opt = opt;
  await import('./shots.js').then((m) => m.default(shot));
  await import('./ui.js').then((m) => {
    m.default(shot);
    m.vsShot(shot);
    m.siteShot(shot);
  });
  await import('./ai.js').then((m) => m.default(shot));
  const s = reg[base];
  if (!s) throw new Error(`沒有鏡頭「${base}」，可用：${Object.keys(reg).join('、')}`);
  D.shot = s;
  initAudio();
  makeRenderer(opt.ratio || 1.5);
  if (s.hud !== true)
    css('#hud,#hud *,#crosshair,.hud{visibility:hidden!important} #fps{display:none!important} #cinema-skip,#cinema-line{display:none!important}');
  await s.setup(D);
  if (opt.lift) css(`#speech,#speaker,#status,#weapon,#skill,#runes,#buffs,#prompt{translate:0 -${opt.lift}px!important}`);
  __vc.seed(s.seed ?? 7);
  __vc.take();
  if (s.begin) s.begin(D);
  return { sec: s.sec };
}
export function step(draw) {
  const { shot: s, dt } = D;
  __vc.adv(dt * 1000);
  s.update?.(D, D.t, dt);
  const slow = s.speed?.(D.t) ?? 1;
  if (D.raid && !s.noRaid) D.raid.update(dt * slow);
  s.after?.(D, D.t, dt);
  if (draw) {
    if (s.render) s.render(D);
    else D.raid?.render();
  }
  D.input?.endFrame();
  D.t += dt;
  const c = D.clip?.() ?? null;
  return new Promise((r) => (draw ? requestAnimationFrame(() => r(c)) : r(c)));
}
export const report = () => D.notes;
