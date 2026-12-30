import { BOSS_SPAWNS } from '/src/data/bossSpawns.js';
import * as THREE from 'three';
import { D, openRaid, kit, gun, css } from './director.js';
import { makeItem, ITEMS } from '/src/data/items.js';
import { defaultSave, finishOpening, stashGrid } from '/src/core/save.js';
import { unlockAll } from '/src/core/progress.js';
import { StashScreen, showScreen, renderResult } from '/src/ui/screens.js';
import { MirrorScreen } from '/src/ui/mirror.js';
import { TRADERS } from '/src/data/traders.js';
import { innerGrid } from '/src/core/grid.js';
const $ = (s) => document.querySelector(s);
const ease = (k) => {
  k = Math.min(1, Math.max(0, k));
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};
const fill = (it, list) => {
  const g = innerGrid(it);
  for (const x of list) g.add(typeof x === 'string' ? makeItem(x) : x);
  return it;
};
export function newSave() {
  const s = finishOpening(defaultSave());
  delete s.intro;
  s.name = '無名傭兵';
  unlockAll(s);
  s.money = 184250;
  s.look = { hairStyle: 'tousled', hair: 'brown', eyes: 'blue', skin: 'fair', tunic: 'lake' };
  TRADERS.forEach((t, i) => (s.progress.trust[t.id] = [9999, 9999, 9999, 9999, 9999, 9999][i]));
  for (const q of [
    'otto_register',
    'otto_road',
    'otto_doors',
    'otto_kiln',
    'otto_ship',
    'otto_planks',
    'margot_satchel',
    'merrick_mix',
    'merrick_sample',
    'merrick_guest',
    'otto_rent',
  ])
    s.quests[q] = { state: 'done', prog: [] };
  s.armory = {
    level: { dolls: 3, rack: 3 },
    dolls: [
      ['armor_rampart', 'helm_rampart', 'bag_large'],
      ['tribe_stag', 'tribe_crown', 'bag_bow'],
      ['witch_judge', 'witch_tricorn', 'bag_case'],
    ].map(([a, h, b]) => ({ armor: [makeItem(a), makeItem(h)], backpack: makeItem(b) })),
    rack: [],
  };
  {
    const g = innerGridRack(s);
    for (const id of [
      'royalrifle',
      'antlerbow',
      'warhammer',
      'assassinxbow',
      'greatsword',
      'doublebarrel',
      'longbow',
      'crossbow',
      'leafspear',
      'rapier',
      'musket',
      'knightsword',
      'hornbow',
      'gildeddouble',
      'wallgun',
      'duelpistol',
      'repeater',
      'saber',
      'volleygun',
      'blunderbuss',
    ])
      if (ITEMS[id]) g.add(makeItem(id));
  }
  const L = s.loadout;
  L.weapons = [gun('musket'), null, makeItem('duelpistol')].map((x) => x);
  L.armor = [makeItem('army_infantry'), makeItem('army_helm')];
  L.backpack = makeItem('bag_march');
  L.vault = makeItem('vault_iron');
  L.pockets = [];
  L.runes = [makeItem('rune_quake'), null, null];
  return s;
}
import { rackGrid } from '/src/core/armory.js';
const innerGridRack = (s) => rackGrid(s);
/** 主程式已經在同一組元素上掛了監聽：換成乾淨的複製品再建自己的畫面 */
const fresh = (id) => {
  const o = document.getElementById(id),
    n = o.cloneNode(true);
  o.replaceWith(n);
  return n;
};
export function openStash(save) {
  ['stash', 'deploy'].forEach(fresh);
  D.save = save;
  D.scr = new StashScreen(
    () => D.save,
    (s) => {
      D.save = s;
    },
    () => {},
    () => {},
  );
  showScreen('stash');
  D.scr.render();
  return D.scr;
}
// ---------- 游標與時間表 ----------
export const cur = { x: 300, y: 500, el: null, down: false, mv: null };
function mkCursor() {
  const e = document.createElement('div');
  e.style.cssText = 'position:fixed;left:0;top:0;z-index:99999;pointer-events:none;width:34px;height:40px;filter:drop-shadow(0 2px 3px #000)';
  e.innerHTML =
    '<svg width="34" height="40" viewBox="0 0 22 26"><path d="M1.5 1.5V20l4.8-4.3 3.3 7.6 3.7-1.6-3.3-7.4h6.6z" fill="#f7e7b8" stroke="#2a1d08" stroke-width="1.6"/></svg><i style="position:absolute;left:-16px;top:-16px;width:36px;height:36px;border-radius:50%;border:3px solid #ffd77a;opacity:0"></i>';
  document.body.append(e);
  cur.el = e;
  cur.ring = e.querySelector('i');
}
const at = () => document.elementFromPoint(cur.x, cur.y) ?? document.body;
const fire = (type, o = {}, el = at()) =>
  el.dispatchEvent(
    new (type.startsWith('pointer') ? PointerEvent : MouseEvent)(type, {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: cur.x,
      clientY: cur.y,
      button: 0,
      buttons: cur.down ? 1 : 0,
      ...o,
    }),
  );
const center = (t) => {
  if (typeof t === 'function') t = t();
  if (Array.isArray(t)) return t;
  const e = typeof t === 'string' ? $(t) : t;
  if (!e) {
    D.notes.push('MISS ' + D.t.toFixed(2));
    return [cur.x, cur.y];
  }
  const r = e.getBoundingClientRect();
  return [r.left + r.width * 0.5, r.top + r.height * 0.5];
};
export const A = {
  move: (t, d, to) => ({
    t,
    run() {
      const [x, y] = center(to);
      cur.mv = { t0: D.t, d, x0: cur.x, y0: cur.y, x, y };
    },
  }),
  down: (t) => ({
    t,
    run() {
      cur.down = true;
      cur.hit = at();
      fire('pointerdown', {}, cur.hit);
      fire('mousedown', {}, cur.hit);
      D.notes.push('down ' + D.t.toFixed(2));
      cur.pulse = D.t;
    },
  }),
  up: (t) => ({
    t,
    run() {
      cur.down = false;
      const e = at();
      fire('pointerup', {}, e);
      fire('mouseup', {}, e);
      if (e === cur.hit || cur.hit?.isConnected === false) fire('click', {}, e);
      D.notes.push('up ' + D.t.toFixed(2));
    },
  }),
  right: (t) => ({
    t,
    run() {
      fire('contextmenu', { button: 2 });
      D.notes.push('down ' + D.t.toFixed(2));
      cur.pulse = D.t;
    },
  }),
  key: (t, code) => ({
    t,
    run() {
      dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    },
  }),
  do: (t, f) => ({ t, run: f }),
};
A.click = (t) => [A.down(t), A.up(t + 0.05)];
A.go = (t, d, to) => [A.move(t, d, to), ...A.click(t + d + 0.02)];
A.drag = (t, a, d1, b, d2) => [A.move(t, d1, a), A.down(t + d1 + 0.03), A.move(t + d1 + 0.06, d2, b), A.up(t + d1 + d2 + 0.1)];
export function timeline(list) {
  D.tl = list.flat(9).sort((a, b) => a.t - b.t);
}
export function runTimeline() {
  while (D.tl?.length && D.tl[0].t <= D.t + 1e-6) D.tl.shift().run();
  if (cur.mv) {
    const m = cur.mv,
      k = ease((D.t - m.t0) / m.d);
    cur.x = m.x0 + (m.x - m.x0) * k;
    cur.y = m.y0 + (m.y - m.y0) * k;
    fire('pointermove');
    fire('mousemove');
    if (D.t >= m.t0 + m.d) cur.mv = null;
    const h = at().closest?.('button,.cell,.skill-card,.q-row,.m-row');
    if (h !== cur.hot) {
      cur.hot?.classList.remove('vhover');
      h?.classList.add('vhover');
      cur.hot = h;
    }
  }
  const p = (D.t - (cur.pulse ?? -9)) / 0.28;
  cur.ring.style.opacity = p < 1 ? 1 - p : 0;
  cur.ring.style.transform = `scale(${0.5 + p * 0.9})`;
  cur.el.style.transform = `translate(${cur.x}px,${cur.y}px) scale(${cur.down ? 0.86 : 1})`;
}
/** 鏡頭：[時間, 中心x, 中心y, 寬]，中間平滑移動；中心可給選擇器 */
export function camAt(keys, t) {
  const V = (k) => {
    if (!k.v) {
      let [, x, y, w] = k;
      if (typeof x !== 'number') {
        const c = center(x);
        x = c[0] + (k[4] ?? 0);
        y = c[1] + (y || 0);
      }
      k.v = [x, y, w];
    }
    return k.v;
  };
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1][0] <= t) i++;
  const a = keys[i],
    b = keys[i + 1];
  let v = V(a);
  if (b) {
    const d = b[5] ?? 0.5,
      k = ease((t - (b[0] - d)) / d);
    if (t > b[0] - d) {
      const q = V(b);
      v = v.map((n, j) => n + (q[j] - n) * k);
    }
  }
  let [x, y, w] = v;
  w *= 1 - 0.012 * (t % 4);
  const R = D.opt.ui ? 1600 / 1080 : 16 / 9;
  let h = w * R;
  if (h > innerHeight) {
    h = innerHeight;
    w = h / R;
  }
  const cx = Math.max(0, Math.min(innerWidth - w, x - w / 2)),
    cy = Math.max(0, Math.min(innerHeight - h, y - h / 2));
  return { x: cx, y: cy, width: w, height: h, scale: 1080 / w };
}
const byItem =
  (id, root = '#stash-grid') =>
  () =>
    [...document.querySelectorAll(root + ' .cell.gi')].find((c) => D.scr.list(D.scr.ctx(), c.dataset.src)?.get(+c.dataset.idx)?.id === id);
const stage = (cam) => {
  mkCursor();
  D.camKeys = cam;
  D.clip = () => (D.opt.full ? null : camAt(D.camKeys, D.t));
  css('#fps{display:none}');
};
export default (shot) => {
  const ui = {
    hud: true,
    noRaid: true,
    sec: 4,
    render() {},
    update() {
      runTimeline();
    },
  };
  const hide = () => css('button.demo,#btn-reset{display:none!important}');
  const boot = (tab, sub, fn) => {
    const s = newSave();
    fn?.(s);
    openStash(s);
    D.scr.tab = tab;
    if (sub) D.scr.sub = sub;
    D.scr.render();
    hide();
    return s;
  };
  const tab = (t, id) => A.do(t, () => document.querySelector(`#stash-tabs [data-tab="${id}"]`).click());
  shot('look', {
    ...ui,
    async setup() {
      const a = D.arg.split('=');
      boot(a[0], a[1], stashSome);
      stage([[0, 700, 550, 600]]);
      D.opt.full = 1;
    },
  });
  // 商人：四位商人輪流換貨架，最後點開一把買下
  shot('shop', {
    ...ui,
    async setup() {
      boot('otto', 'shop', (s) => stashSome(s));
      stage([
        [0, 401, 400, 612],
        [2.95, '#stash-wins .fwin', 0, 540, 0, 0.45],
      ]);
      cur.x = 560;
      cur.y = 900;
      timeline([
        tab(0.5, 'margot'),
        tab(1, 'sai'),
        tab(1.5, 'urga'),
        tab(2, 'merrick'),
        A.go(2.0, 0.35, byShop('gildeddouble')),
        A.go(2.75, 0.35, '#stash-wins [data-act="buy"]'),
      ]);
    },
  });
  shot('quest', {
    ...ui,
    async setup() {
      boot('merrick', 'quest', (s) => {
        stashSome(s);
        s.quests.otto_medicine = { state: 'active', prog: [0, 0] };
      });
      stage([
        [0, 330, 300, 450],
        [0.9, 401, 560, 612, 0, 0.4],
        [1.75, 330, 300, 450, 0, 0.35],
        [2.45, 401, 560, 612, 0, 0.35],
        [3.0, 330, 300, 450, 0, 0.3],
      ]);
      cur.x = 520;
      cur.y = 560;
      timeline([
        A.go(0.35, 0.3, () => [...document.querySelectorAll('.q-row')].find((e) => e.textContent.includes('蒼鷺'))),
        A.go(1.1, 0.4, '[data-qact="accept"]'),
        tab(2.25, 'otto'),
        A.do(2.25, () => {
          [...document.querySelectorAll('.q-row')].find((e) => e.textContent.includes('常備藥'))?.click();
        }),
        A.go(2.35, 0.4, '[data-qact="complete"]'),
      ]);
    },
  });
  // 倉庫：亂的 → 一鍵整理 → 打開武器箱 → 拖出來
  shot('stash', {
    ...ui,
    async setup() {
      boot('stash', null, (s) => {
        stashSome(s, false);
        messy(s);
      });
      stage([[0, 430, 560, 612]]);
      cur.x = 420;
      cur.y = 860;
      timeline([
        A.go(0.35, 0.4, '#btn-sort'),
        A.go(1.1, 0.4, byItem('box_weapons')),
        A.drag(1.9, byWin('hornbow'), 0.35, freeCell, 0.5),
        A.drag(3.0, byItem('helm_rampart'), 0.3, '#sec-load [data-src="armor"][data-idx="1"]', 0.45),
      ]);
    },
  });
  shot('mods', {
    ...ui,
    async setup() {
      boot('stash', null, (s) => {
        stashSome(s);
        fill(
          s.stash.find((i) => i.id === 'box_mods'),
          [
            'mod_longbarrel_4',
            'mod_heavycharge_4',
            'mod_heavystock_4',
            'mod_shortbarrel_3',
            'mod_lightstock_3',
            ...Object.keys(ITEMS)
              .filter((i) => /^mod_.*(ringsight|brassscope)/.test(i))
              .slice(-2),
          ],
        );
        s.loadout.weapons[0] = gun('musket');
      });
      stage([
        [0, 800, 420, 600],
        [0.8, '#stash-wins .fwin', 20, 540, 0, 0.4],
      ]);
      cur.x = 900;
      cur.y = 400;
      const sl = (i) => `#stash-wins .cell[data-src^="mod."][data-idx="${i}"]`,
        inst = () => document.querySelector('#stash-wins .cell[data-install]');
      timeline([
        A.go(0.05, 0.2, '#sec-load [data-src="weapon"][data-idx="0"]'),
        A.move(0.6, 0.3, inst),
        A.click(1.1),
        A.go(1.4, 0.2, sl(1)),
        A.go(1.75, 0.25, inst),
        A.go(2.2, 0.2, sl(2)),
        A.go(2.5, 0.25, inst),
        A.go(2.95, 0.2, sl(3)),
        A.go(3.25, 0.25, inst),
      ]);
    },
  });
  shot('armory', {
    ...ui,
    async setup() {
      boot('armory', null, stashSome);
      stage([[0, 372, 560, 600]]);
    },
  });
  shot('craft', {
    ...ui,
    async setup() {
      boot('craft', null, stashSome);
      stage([[0, 372, 560, 600]]);
    },
  });
  shot('mirror', {
    ...ui,
    async setup() {
      fresh('mirror');
      D.save = newSave();
      D.scr = new MirrorScreen(
        () => D.save,
        () => {},
        D.input,
      );
      showScreen('mirror');
      D.scr.open();
      stage([[0, 360, 500, 720]]);
      const P = (k, i) => () => document.querySelectorAll(`#mirror-options [data-kind="${k}"]`)[i];
      cur.x = 500;
      cur.y = 800;
      timeline(
        [
          [0.1, 'hairStyle', 4],
          [0.4, 'hair', 8],
          [0.7, 'eyes', 3],
          [1.0, 'tunic', 6],
          [1.3, 'hairStyle', 7],
          [1.6, 'hair', 4],
          [1.9, 'tunic', 11],
          [2.2, 'skin', 3],
        ].map(([t, k, i]) => A.go(t, 0.17, P(k, i))),
      );
    },
    update(_, t, dt) {
      runTimeline();
      D.scr.update(dt);
    },
  });
  // 藏身處 3D
  const hide3d = (o) =>
    openRaid({
      map: 'hideout',
      at: o.at,
      loadout: kit({ weapons: ['royalrifle', null, 'dagger'], armor: ['army_infantry', 'army_helm'], pack: 'bag_march', ...o.kit }),
      extra: {
        hideout: { ammo: new Set(Object.keys(ITEMS).filter((i) => ITEMS[i].ammo)), armory: newSave().armory, onUse() {}, craftNote: () => '' },
        look: newSave().look,
      },
    });
  shot('hide', {
    noRaid: false,
    hud: false,
    sec: 4,
    async setup() {
      const r = await hide3d({ at: [17, 23] });
      r.vision.setLit(true);
      r.showExtracts?.(false);
      r.view.handleInput = () => {};
    },
    after() {
      const r = D.raid,
        K = HPATH[D.arg ?? 'hall'],
        k = ease2(D.t / K.d),
        v = K.a.map((x, i) => x + (K.b[i] - x) * k),
        y = r.world.heightAt(v[0], v[1]);
      if (K.hidePlayer) r.player.mesh.visible = false;
      r.camera.position.set(v[0] + Math.sin(v[3]) * Math.cos(v[4]) * v[2], y + Math.sin(v[4]) * v[2], v[1] + Math.cos(v[3]) * Math.cos(v[4]) * v[2]);
      r.camera.lookAt(v[0], y + 0.8, v[1]);
    },
  });
  // 訓練場：對假人射擊，看得到傷害數字
  shot('range', {
    sec: 4,
    async setup() {
      css(
        '#damage-numbers,#damage-numbers *{visibility:visible!important}#damage-numbers b{font-size:58px!important}#damage-numbers b.crit{font-size:76px!important}#damage-numbers span{font-size:28px!important}',
      );
      const r = await hide3d({ at: [37, 18.5].map(Math.round), kit: { weapons: [D.arg ?? 'revolverrifle', null, 'dagger'] } });
      r.vision.setLit(true);
      r.view.handleInput = () => {};
      D.dum = r.hideout.dummies;
      Object.assign(r.view, { yaw: -1.5, targetYaw: -1.5, pitch: 0.5, targetPitch: 0.5, zoom: 0.34 });
    },
    update(_, t) {
      const r = D.raid,
        i = D.input,
        p = r.player,
        q = D.dum[1].pos;
      const v = new THREE.Vector3(q.x, q.y + 1.1, q.z).project(r.camera);
      i.mouse.x = ((v.x + 1) / 2) * innerWidth;
      i.mouse.y = ((1 - v.y) / 2) * innerHeight;
      i.mouse.aim = t > 0.1;
      const w = p.weapon;
      i.mouse.down = t > 0.55 && w.cool <= 0 && p.aimK > 0.98 && (p.triggerReady ?? true);
    },
    after() {
      const r = D.raid,
        p = r.player.pos,
        m = p.clone().lerp(D.dum[1].pos, 0.5);
      r.view.zoom = 0.44 - 0.012 * D.t;
      r.view.place(r.camera, m.x, m.y + 0.8, m.z);
    },
  });
  // 局內對話：瑪戈
  shot('talk', {
    hud: true,
    sec: 4,
    async setup() {
      css(
        '#hud>*{visibility:hidden!important} #hud>#speech,#hud>#speaker{visibility:visible!important} #crosshair,#fps,#arena-hud{display:none!important}',
      );
      const m = D.arg === 'sai',
        q = m ? 'merrick_guest' : 'otto_kiln';
      const r = await openRaid({
        map: m ? 'harbor' : 'ferry',
        at: m ? [68, 274] : [353, 70],
        loadout: kit({ weapons: ['musket', null, 'dagger'], armor: ['armor_leather', null], pack: 'bag_mid' }),
        extra: {
          quests: { [q]: { state: 'active', prog: m ? [1, 0] : [0] } },
          questStash: stashGrid(newSave()),
          look: newSave().look,
          event: { kind: 'x', enemies: false, invincible: true },
        },
      });
      r.vision.setLit(true);
      r.view.handleInput = () => {};
      Object.assign(r.view, { pitch: 0.55, targetPitch: 0.55, zoom: 0.24, yaw: 0.5, targetYaw: 0.5 });
    },
    update(_, t) {
      const r = D.raid;
      const n = [...r.quests.npcs.values()][0];
      if (n) {
        const v = n.pos
          .clone()
          .setY(n.pos.y + 1)
          .project(r.camera);
        D.input.mouse.x = ((v.x + 1) / 2) * innerWidth;
        D.input.mouse.y = ((1 - v.y) / 2) * innerHeight;
      }
      if (!D.k && t > 0.15) {
        D.k = 1;
        D.input.pressed.add('KeyE');
      }
      if (D.k === 1 && t > +(D.opt.page ?? 1.6)) {
        D.k = 2;
        D.input.pressed.add('KeyE');
      }
    },
    after() {
      const r = D.raid,
        p = r.player.pos;
      r.view.place(r.camera, p.x, p.y + 0.2, p.z - 1);
      if (Math.abs(D.t - 1) < 0.01) D.notes.push('talk ' + JSON.stringify(r.dialogue.speech()));
    },
  });
  // 搜刮：打開箱子
  shot('loot', {
    hud: true,
    sec: 4,
    async setup() {
      css('#hud,#hud *,#crosshair,#fps{visibility:hidden!important}');
      const [type, x, y] = (D.arg ?? 'crate=226=140').split('=');
      const r = await openRaid({
        map: 'ferry',
        at: [+x, +y],
        loadout: kit({ weapons: ['royalrifle', null, 'duelpistol'], armor: ['army_infantry', 'army_helm'], pack: 'bag_march' }),
        extra: { event: { kind: 'x', enemies: false, invincible: true } },
      });
      r.vision.setLit(true);
      r.view.handleInput = () => {};
      Object.assign(r.view, { zoom: 0.3, pitch: 0.6, targetPitch: 0.6 });
      const c = (D.c = r.containers.slice().sort((a, b) => a.pos.distanceTo(r.player.pos) - b.pos.distanceTo(r.player.pos))[0]);
      for (const it of [...c.grid.items]) c.grid.remove(it);
      for (const id of (D.opt.items ?? 'armor_silvermail,gildeddouble,rune_echo,medkit').split(',')) c.grid.add(makeItem(id));
      for (const it of c.grid.items) it.hidden = true;
      D.notes.push(c.kind + ' ' + c.grid.w + 'x' + c.grid.h + ' ' + c.grid.items.length + ' ' + Object.keys(c).join());
      mkCursor();
      cur.el.style.display = 'none';
    },
    speed: (t) => (t > 0.35 && t < 1.5 ? +(D.opt.fast ?? 4) : 1),
    update(_, t) {
      const r = D.raid;
      if (!D.k && t > 0.3) {
        D.k = 1;
        r.openLoot(D.c);
        cur.el.style.display = '';
        cur.x = innerWidth * 0.75;
        cur.y = innerHeight * 0.7;
        timeline([A.go(1.45, 0.35, () => [...document.querySelectorAll('#inv button')].find((b) => b.textContent.includes('全部拿')))]);
        D.camKeys = [
          [0.4, innerWidth / 2, innerHeight / 2, innerWidth],
          [1.0, innerWidth * +(D.opt.cx ?? 0.61), innerHeight * +(D.opt.cy ?? 0.5), innerWidth * +(D.opt.cw ?? 0.78), 0, 0.5],
        ];
        D.clip = () => camAt(D.camKeys, D.t);
      }
      runTimeline();
    },
  });
  shot('exit', {
    hud: true,
    sec: 4,
    async setup() {
      css(
        '#hud,#hud *,#crosshair,#fps{visibility:hidden!important} #prompt,#prompt *{visibility:visible!important} #prompt{bottom:420px!important;font-size:26px;min-width:420px!important} #prompt .bar{height:9px!important}',
      );
      const r = await openRaid({
        map: 'ferry',
        at: [300, 182],
        loadout: kit({ weapons: ['royalrifle', null, 'duelpistol'], armor: ['army_infantry', 'army_helm'], pack: 'bag_large' }),
        extra: { event: { kind: 'x', enemies: false, invincible: true } },
      });
      r.vision.setLit(true);
      r.view.handleInput = () => {};
      Object.assign(r.view, { zoom: 0.5, yaw: -0.5, targetYaw: -0.5, pitch: 0.62, targetPitch: 0.62 });
      D.ex = r.extracts.find((e) => !e.closed && e.name === '東岸大道') ?? r.extracts.find((e) => !e.closed);
      D.notes.push(D.ex.name);
      {
        const e = D.ex.pos;
        let best = null;
        for (let a = 0; a < 6.28; a += 0.2) {
          const x = e.x + Math.cos(a) * 7.5,
            z = e.z + Math.sin(a) * 7.5;
          let ok = true;
          for (let k = 0; k <= 1; k += 0.1) {
            const X = e.x + (x - e.x) * k,
              Z = e.z + (z - e.z) * k;
            if (Math.abs(r.world.heightAt(X, Z) - e.y) > 0.3 || r.world.solidAt?.(X, Z)) ok = false;
          }
          if (ok) {
            best = [x, z];
            break;
          }
        }
        D.notes.push(JSON.stringify(best));
        if (best) r.player.pos.set(best[0], r.world.heightAt(...best), best[1]);
      }
    },
    speed: (t) => (t > 1.6 ? 2.5 : 1),
    update(_, t) {
      const r = D.raid,
        i = D.input,
        p = r.player;
      const v = D.ex.pos.clone().project(r.camera);
      i.mouse.x = ((v.x + 1) / 2) * innerWidth;
      i.mouse.y = ((1 - v.y) / 2) * innerHeight;
      const d = D.ex.pos.clone().sub(p.pos);
      i.keys.clear();
      if (Math.hypot(d.x, d.z) > 1) {
        const y = r.view.yaw,
          f = -(d.x * Math.sin(y) + d.z * Math.cos(y)),
          s = d.x * Math.cos(y) - d.z * Math.sin(y);
        if (f > 0.4) i.keys.add('KeyW');
        if (f < -0.4) i.keys.add('KeyS');
        if (s > 0.4) i.keys.add('KeyD');
        if (s < -0.4) i.keys.add('KeyA');
        i.keys.add('ShiftLeft');
      }
      if (r.extractT > 0 && !D.m) {
        D.m = 1;
        D.notes.push('zone ' + t.toFixed(2));
      }
      r.finish ??= 0;
      if (!D.f0) {
        D.f0 = 1;
        r.finish = () => {
          if (!D.f1) {
            D.f1 = 1;
            D.notes.push('fin ' + D.t.toFixed(2));
          }
        };
      }
    },
    after() {
      const r = D.raid,
        p = r.player.pos,
        m = p.clone().lerp(D.ex.pos, 0.35);
      r.view.zoom = 0.46 - 0.03 * D.t;
      r.view.place(r.camera, m.x, m.y + 0.6, m.z);
    },
  });
  shot('result', {
    ...ui,
    sec: 3,
    async setup() {
      const it = (l) => l.map((i) => makeItem(i));
      renderResult({ outcome: 'extracted', elapsed: 1127, kills: 14, startValue: 21600, endValue: 86450, operations: [], crafted: [], vault: null, place: '海崖港城・往山驛的礦車道', haul: it(['musket', 'armor_plate', 'helm_iron', 'crossbow', 'bandage']) });
      showScreen('result');
      stage([[0, 360, 640, 470]]);
      cur.el.style.display = 'none';
    },
  });
  shot('deploy', {
    ...ui,
    sec: 3,
    async setup() {
      boot('stash', null, stashSome);
      D.scr.openDeploy();
      await new Promise((r) => setTimeout(r, 6000));
      stage([
        [0, 325, 420, 612],
        [0.75, 1050, 620, 612, 0, 0.45],
      ]);
      cur.x = 420;
      cur.y = 520;
      timeline([A.go(0.0, 0.25, '#map-select [data-map="harbor"]'), A.go(0.8, 0.35, '#btn-deploy')]);
    },
  });
};
const ease2 = (k) => {
  k = Math.min(1, Math.max(0, k));
  return k * k * (3 - 2 * k);
};
const HPATH = {
  hall: { d: 4, a: [13, 20, 21, 0.6, 0.8], b: [16.5, 18.5, 14, 0.3, 0.62] },
  armory: { d: 2.1, a: [19.5, 7.2, 10.5, -0.12, 0.9], b: [26.2, 6.4, 8.8, 0.1, 0.8], hidePlayer: true },
  stash: { d: 4, a: [11, 11, 9, 0.3, 0.6], b: [12, 9, 7, 0.1, 0.55] },
};
const byShop = (id) => () =>
  [...document.querySelectorAll('#shop-grid .cell.gi')].find((c) => D.scr.list(D.scr.ctx(), 'shop')?.get(+c.dataset.idx)?.id === id);
const byWin = (id) => () =>
  [...document.querySelectorAll('#stash-wins .cell.gi')].find((c) => D.scr.list(D.scr.ctx(), c.dataset.src)?.get(+c.dataset.idx)?.id === id);
const freeCell = () => {
  const g = document.querySelector('#stash-grid .igrid').getBoundingClientRect();
  return [g.left + 150, g.top + 560];
};
/** 把倉庫弄亂：每件隨機換位置 */
function messy(s) {
  const g = stashGrid(s),
    all = g.items.splice(0);
  let q = 5;
  const R = () => (q = (q * 16807) % 2147483647) / 2147483647;
  for (const it of all) {
    for (let k = 0; k < 4000; k++) {
      const x = Math.floor(R() * 12),
        y = Math.floor(R() * 14),
        r = false;
      if (g.fits(it, x, y, r)) {
        g.place(it, x, y, r);
        break;
      }
    }
  }
}
export function stashSome(s, sort = true) {
  s.stash.length = 0;
  const g = stashGrid(s);
  const put = (x) => g.addGrow(typeof x === 'string' ? makeItem(x) : x, 9999);
  put(fill(makeItem('box_weapons'), ['volleygun', 'rapier', 'hornbow', 'repeater', 'knightsword']));
  put(fill(makeItem('box_silver'), ['rune_echo']));
  put(makeItem('box_ammo'));
  put(makeItem('box_mods'));
  for (const id of [
    'royalrifle',
    'greatsword',
    'antlerbow',
    'crossbow',
    'armor_rampart',
    'helm_rampart',
    'tribe_stag',
    'tribe_crown',
    'witch_tricorn',
    'leafspear',
    'bag_large',
    'bag_hunter',
    'armor_silvermail',
    'helm_silver',
    'toolkit',
    'doctor_bag',
    'tool_hammer',
    'tool_saw',
    'lamp_oil',
    'planks',
  ])
    if (ITEMS[id]) put(id);
    else D.notes.push('no ' + id);
  put(makeItem('medkit', 3));
  put(makeItem('bandage', 5));
  put(makeItem('ball', 40));
  put(makeItem('bolt', 40));
  if (sort) g.sort();
  return g;
}
// ---------- 玩家單挑 Boss（競技場場地） ----------
const VS = {
  // 場地, 武器, [胸甲,頭盔], 背包, 打法, 理想距離
  ronin: ['arena-flat', 'knightsword', ['armor_cuirass', 'army_helm'], 'bag_march', 'melee', 2.2],
  baron: ['arena-flat', 'royalrifle', ['armor_rampart', 'helm_rampart'], 'bag_large', 'gun', 5.5],
  ferryKnight: ['arena-flat', 'greatsword', ['armor_silvermail', 'helm_silver'], null, 'melee', 2.2],
  collector: ['arena-flat', 'leafspear', ['tribe_stag', 'tribe_crown'], 'bag_bow', 'melee', 2.8],
  ironFist: ['arena-flat', 'revolverrifle', ['army_infantry', 'army_helm'], 'bag_march', 'gun', 5],
  josh: ['arena-cover', 'royalrifle', ['armor_rampart', 'helm_rampart'], 'bag_large', 'gun', 5],
  founder: ['arena-terrace', 'repeater', ['witch_heavy', 'witch_mask'], 'bag_case', 'gun', 6],
  gatekeeper: ['arena-town', 'gildeddouble', ['witch_judge', 'witch_tricorn'], 'bag_case', 'gun', 4.5],
  hunter: ['arena-cover', 'royalrifle', ['tribe_warden', 'tribe_antler'], 'bag_hunter', 'gun', 5.5],
  leon: ['arena-terrace', 'repeater', ['armor_cuirass', 'army_helm'], 'bag_march', 'gun', 6],
};
export const vsShot = (shot) =>
  shot('vs', {
    sec: 12,
    async setup() {
      const id = D.arg.split('=')[0],
        c = (D.c = VS[id]);
      const field = D.arg.split('=')[1] || c[0];
      const none = { kind: 'none', side: 2, hp: 1 };
      const cal = ITEMS[c[1]].weapon.ammo;
      const r = await openRaid({
        map: field,
        look: newSave().look,
        loadout: kit({ weapons: [c[1], null, 'dagger'], armor: c[2], pack: c[3], pockets: cal ? [[cal, 60]] : [] }),
        extra: {
          arena: {
            field,
            noArmor: false,
            entries: [
              { kind: 'player', loadout: 'rifle', side: 0, hp: 1 },
              { kind: 'boss', boss: id, count: 1, escort: true, resist: 'none', side: 1, hp: 6 },
              none,
              none,
            ],
          },
        },
      });
      css('#arena-hud,[id^=arena]{visibility:hidden!important}');
      r.vision.setLit(true);
      r.soundCues.add = () => {};
      for (let i = 0; i < 60 * 3.2; i++) r.arena.update(1 / 60);
      D.b = r.enemies.find((e) => e.isBoss) ?? r.boss;
      r.view.handleInput = () => {};
      r.player.damage = () => {};
      // 把距離拉近，不必等雙方走過來
      const b = D.b.pos,
        p = r.player.pos,
        dx = p.x - b.x,
        dz = p.z - b.z,
        l = Math.hypot(dx, dz);
      for (let k = 0.5; k < 1; k += 0.04) {
        const x = b.x + (dx / l) * Math.max(9, l * (1 - k)),
          z = b.z + (dz / l) * Math.max(9, l * (1 - k));
        if (!r.world.solidAt?.(x, z)) {
          p.set(x, r.world.heightAt(x, z), z);
        }
      }
      D.yaw = Math.atan2(p.x - b.x, p.z - b.z);
      D.notes.push(id + ' d' + p.distanceTo(b).toFixed(1));
    },
    update(_, t) {
      const r = D.raid,
        i = D.input,
        p = r.player,
        b = D.b,
        c = D.c;
      const d = b.pos.distanceTo(p.pos);
      const v = new THREE.Vector3(b.pos.x, b.pos.y + 1, b.pos.z).project(r.camera);
      i.mouse.x = ((v.x + 1) / 2) * innerWidth;
      i.mouse.y = ((1 - v.y) / 2) * innerHeight;
      i.keys.clear();
      const side = Math.floor(t / 1.1) % 2;
      i.keys.add(side ? 'KeyA' : 'KeyD');
      if (d > c[5] + 1) i.keys.add('KeyW');
      else if (d < c[5] - 1) i.keys.add('KeyS');
      if (t % 2.2 > 2.17) i.pressed.add('Space');
      const w = p.weapon;
      if (c[4] === 'gun') {
        i.mouse.aim = t > 0.1;
        i.mouse.down = t > 0.5 && w.cool <= 0 && p.aimK > 0.9 && (p.triggerReady ?? true);
      } else i.mouse.down = d < c[5] + 1.2 && Math.floor(t * 60) % 12 < 3;
    },
    after() {
      const r = D.raid,
        b = D.b.pos,
        p = r.player.pos;
      r.enemies.forEach((e) => {
        if (e.arenaRing) e.arenaRing.visible = false;
      });
      if (r.player.arenaRing) r.player.arenaRing.visible = false;
      const want = Math.atan2(p.x - b.x, p.z - b.z) + 0.1;
      let dy = want - D.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      D.yaw += dy * 0.1;
      const d = p.distanceTo(b);
      const m = p.clone().lerp(b, D.far ? 0.45 : 0.52);
      D.g ??= m.clone();
      D.g.lerp(m, 0.16);
      D.z ??= 0.36;
      D.z += (0.21 + Math.min(D.far ? 0.42 : 0.26, d * 0.025) - D.z) * 0.05;
      const v = r.view;
      v.zoom = D.z;
      v.pitch = v.targetPitch = 0.6;
      v.yaw = v.targetYaw = D.yaw;
      const sh = () => (Math.random() - 0.5) * r.shake * 0.5;
      v.place(r.camera, D.g.x + sh(), D.g.y + 0.8, D.g.z + sh());
    },
  });

// ---------- Boss 生成點實戰：site@boss=n[=角度(度)] ----------
const EXTRA = { ronin: { map: 'windpass', name: '瀑布古道場', boss: [517, 341], enemies: [] } };
export const siteShot = (shot) => {
  let vs;
  vsShot((n, d) => {
    vs = d;
  });
  shot('site', {
    sec: 12,
    async setup() {
      const [id, n = 0, deg = ''] = D.arg.split('=');
      const c = (D.c = VS[id]);
      const site = { ...(EXTRA[id] ?? BOSS_SPAWNS[id][+n]) };
      const cal = ITEMS[c[1]].weapon.ammo;
      const r = await openRaid({
        map: site.map,
        look: newSave().look,
        loadout: kit({ weapons: [c[1], null, 'dagger'], armor: c[2], pack: c[3], pockets: cal ? [[cal, 60]] : [] }),
        extra: { bossTest: { bossId: id, site, loadoutId: 'rifle', allied: true, hostile: false } },
      });
      r.vision.setLit(true);
      r.soundCues.add = () => {};
      r.view.handleInput = () => {};
      r.player.damage = () => {};
      const b = (D.b = r.boss),
        w = r.world,
        far = (D.far = id === 'hunter' || id === 'josh'),
        p = r.player;
      b.maxHp *= 6;
      b.hp = b.maxHp;
      for (const m of b.members ?? [])
        if (m !== b) {
          m.maxHp *= 4;
          m.hp = m.maxHp;
        }
      // 挑一個和 Boss 之間沒有阻擋、背後與兩側都空曠的位置，鏡頭才不會被牆擋住
      let best = null;
      const list = deg !== '' ? [+deg] : Array.from({ length: 36 }, (_, i) => i * 10);
      for (const a of list)
        for (const d of [8, 6.5]) {
          const ux = Math.sin((a * Math.PI) / 180),
            uz = Math.cos((a * Math.PI) / 180),
            x = b.pos.x + ux * d,
            z = b.pos.z + uz * d;
          const q = w.cellCenter(...w.toCell(x, z));
          if (w.isSolid(...w.toCell(x, z)) || !w.clearPath(b.pos, q, 0.5) || Math.abs(q.y - b.pos.y) > 1.3) continue;
          const f = (x, z, dx, dz) => w.opaqueDist(x, z, dx, dz, 10);
          const sc =
            f(q.x, q.z, ux, uz) * 1.6 +
            f(q.x, q.z, uz, -ux) +
            f(q.x, q.z, -uz, ux) +
            f(b.pos.x, b.pos.z, uz, -ux) * 0.6 +
            f(b.pos.x, b.pos.z, -uz, ux) * 0.6 +
            (d === 8 ? 3 : 0);
          if (!best || sc > best.sc) best = { sc, q, a, d };
        }
      if (best) {
        p.pos.copy(best.q);
        D.notes.push(id + ' ' + site.name + ' a' + best.a + ' d' + best.d + ' s' + best.sc.toFixed(0));
      } else D.notes.push(id + ' ' + site.name + ' NOSPOT ' + p.pos.distanceTo(b.pos).toFixed(1));
      b.yaw = Math.atan2(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
      D.yaw = Math.atan2(p.pos.x - b.pos.x, p.pos.z - b.pos.z);
    },
    update: vs.update,
    after: vs.after,
  });
};
