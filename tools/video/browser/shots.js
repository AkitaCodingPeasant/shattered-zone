import * as THREE from 'three';
import { D, openRaid, kit, gun, css } from './director.js';
import { CUTSCENE } from '/src/data/cutscenes.js';
import { BOSS_SPAWNS } from '/src/data/bossSpawns.js';
import { ITEMS, RARITY, makeItem } from '/src/data/items.js';
import { makeWeaponMesh } from '/src/game/models.js';
import { makeChibi, setChibiArmor, setChibiPack, setChibiWeapon, poseChibi, poseChibiFeet, updateChibiProps } from '/src/game/chibi.js';
import { FACTIONS } from '/src/game/factions.js';
const FONT = "font-family:'Noto Serif TC','Noto Serif HK',serif;";
const el = (html, style) => {
  const e = document.createElement('div');
  e.innerHTML = html;
  e.style.cssText = 'position:fixed;z-index:99;color:#f3ead2;text-align:center;left:0;right:0;' + FONT + style;
  document.body.append(e);
  return e;
};
const out = (k) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);
// ---------- 攝影棚 ----------
function studio() {
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 200);
  const bg = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { c: { value: new THREE.Color('#4f8fe8') }, p: { value: 1 }, cy: { value: 0.5 } },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}',
      fragmentShader: `varying vec2 v;uniform vec3 c;uniform float p,cy;void main(){vec2 q=(v-vec2(.5,cy))*vec2(1.,1.6);float d=length(q);float a=atan(q.y,q.x);float ray=.5+.5*sin(a*14.+p*.6);vec3 b=vec3(.012,.014,.02);b+=c*exp(-d*3.6)*(.42+.12*ray);b+=c*.03;gl_FragColor=vec4(b,1.);}`,
    }),
  );
  bg.frustumCulled = false;
  bg.renderOrder = -10;
  scene.add(bg);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3a2a, 1.5));
  const key = new THREE.DirectionalLight(0xfff0d8, 3.6);
  key.position.set(-3, 5, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6 });
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9cc4ff, 3);
  rim.position.set(4, 3, -5);
  scene.add(rim);
  D.scene = scene;
  D.cam = cam;
  D.bg = bg;
  D.rim = rim;
  return { scene, cam, bg };
}
/** 把武器置中、縮放成 size，最長邊沿 z */
function hero(id, size = 1) {
  const m = makeWeaponMesh(id),
    b = new THREE.Box3().setFromObject(m),
    c = b.getCenter(new THREE.Vector3()),
    s = b.getSize(new THREE.Vector3());
  const g = new THREE.Group();
  m.position.sub(c);
  const k = size / Math.max(s.x, s.y, s.z);
  const kind = ITEMS[id].weapon.kind,
    h = new THREE.Group();
  h.add(m);
  h.scale.setScalar(k);
  if (kind === 'melee' && !/hammer|axe|hatchet/.test(id)) h.rotation.z = Math.PI / 2;
  if (kind === 'xbow') h.rotation.z = 0.85;
  const sp = new THREE.Group();
  sp.add(h);
  if (kind === 'bow') {
    h.rotation.y = Math.PI / 2;
    sp.rotation.z = Math.PI / 2;
  }
  g.add(sp);
  g.userData.k = Math.min(
    1,
    kind === 'xbow' ? 0.95 : kind === 'bow' ? 0.92 : id === 'founder_cannon' ? 0.74 : 0.6 + (0.4 * Math.max(s.x, s.z)) / 1.1,
  );
  g.userData.dim = s;
  return g;
}
/** 武器快閃的順序 */
const HERO = [
  'royalrifle',
  'antlerbow',
  'gildeddouble',
  'greatsword',
  'assassinxbow',
  'revolverrifle',
  'warhammer',
  'volleygun',
  'leafspear',
  'repeater',
  'heron_spear',
  'founder_cannon',
];
const LOOKS = [
  // 陣營, 胸甲, 頭盔, 背包, 武器
  ['wanderer', 'scav_scrap', 'scav_pot', 'bag_basket', 'pipegun'],
  ['raider', 'armor_studded', 'raider_skull', 'bag_plunder', 'blunderbuss'],
  ['merchant', 'merchant_king', 'merchant_mask', 'bag_smuggler', 'silentgun'],
  ['witch', 'witch_judge', 'witch_tricorn', 'bag_case', 'repeater'],
  ['witch', 'witch_heavy', 'witch_mask', null, 'poleaxe'],
  ['regular', 'armor_cuirass', 'army_helm', 'bag_march', 'musket'],
  ['tribe', 'tribe_stag', 'tribe_crown', 'bag_bow', 'antlerbow'],
  ['tribe', 'tribe_warden', 'tribe_antler', 'bag_hunter', 'leafspear'],
  ['player', 'armor_rampart', 'helm_rampart', 'bag_large', 'royalrifle'],
  ['player', 'hunter_coat', 'leon_mask', null, 'hunter_musket'],
  ['player', 'white_feather', 'heron_helm', null, 'heron_spear'],
  ['player', 'founder_apron', 'helm_great', null, 'founder_cannon'],
];
const LABEL = { hunter_coat: '傳世遺物', white_feather: '傳世遺物', founder_apron: '傳世遺物', armor_rampart: '神工裝備' };
function dress([f, a, h, p, w], seed = 0) {
  const F = FACTIONS[f];
  const m = makeChibi({ faction: f, tunic: F?.color ?? 0x3f7a88, accent: F?.accent, skin: seed % 3, hair: seed % 5 });
  setChibiArmor(m, [makeItem(a), makeItem(h)]);
  setChibiPack(m, p);
  setChibiWeapon(m, w);
  m.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return m;
}
export default (shot) => {
  shot('duel', {
    sec: 12,
    async setup() {
      const [id, field = 'arena-terrace', type = 'mixed', n = 7, count = 1] = D.arg.split('=');
      const none = { kind: 'none', side: 2, hp: 1 };
      const r = await openRaid({
        map: field,
        extra: {
          arena: {
            field,
            noArmor: false,
            entries: [
              { kind: 'boss', boss: id, count: +count, escort: true, resist: 'none', side: 1, hp: 5 },
              { kind: 'squad', type, count: +n, gear: 'fine', side: 0, hp: 1 },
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
    },
    after() {
      const r = D.raid,
        b = D.b;
      r.enemies.forEach((e) => {
        if (e.arenaRing) e.arenaRing.visible = false;
      });
      const near = r.enemies
        .filter((e) => !e.dead && e.arenaSide !== b.arenaSide)
        .sort((a, c) => a.pos.distanceTo(b.pos) - c.pos.distanceTo(b.pos))[0];
      const m = b.pos.clone();
      let d = 5;
      if (near) {
        d = near.pos.distanceTo(b.pos);
        m.lerp(near.pos, 0.3);
      }
      D.g ??= m.clone();
      D.z ??= 0.4;
      D.g.lerp(m, 0.07);
      D.z += (0.3 + Math.min(0.2, d * 0.014) - D.z) * 0.04;
      const v = r.view;
      v.zoom = D.z;
      v.pitch = v.targetPitch = 0.62;
      v.yaw = v.targetYaw = 0.45 + D.t * 0.05;
      const sh = () => (Math.random() - 0.5) * r.shake * 0.6;
      v.place(r.camera, D.g.x + sh(), D.g.y + 0.8, D.g.z + sh());
    },
  });
  // ---------- 演出 ----------
  shot('scene', {
    sec: 40,
    async setup() {
      const id = D.arg,
        sc = CUTSCENE[id],
        map = sc.sim?.map ?? sc.on.map,
        at = sc.sim?.player ?? null;
      css('#cinema .band{display:none!important}');
      await openRaid({
        map,
        at,
        seen: Object.keys(CUTSCENE),
        loadout: kit({ weapons: ['rifle', null, 'dagger'], armor: ['armor_leather', 'helm_leather'], pack: 'bag_mid' }),
        extra: { event: { kind: 'scene', id, map, spawn: at, seen: [] } },
      });
      const cs = D.raid.cutscenes;
      cs.ask = function () {
        this.cur.asking = false;
      };
      if (!cs.active) D.notes.push('not active');
    },
    after() {
      if (!D.raid.cutscenes.active && !D.done) {
        D.done = 1;
        D.notes.push('end ' + D.t.toFixed(2));
      }
      const w = D.opt.wide;
      if (w) {
        const c = D.raid.camera,
          f = D.raid.cutscenes.fov ?? c.fov;
        c.fov = Math.min(100, (2 * Math.atan(Math.tan((f * Math.PI) / 360) * w) * 180) / Math.PI);
        c.updateProjectionMatrix();
        if (D.opt.pan) c.rotateY(-D.opt.pan);
      }
    },
  });
  // ---------- 武器快閃：0.25 秒一把 ----------
  shot('weapons', {
    sec: 3,
    noRaid: true,
    setup() {
      const { scene } = studio();
      D.cam.position.set(0, 0, 6);
      D.items = HERO.map((id) => {
        const g = hero(id, 1);
        g.visible = false;
        scene.add(g);
        return g;
      });
      D.name = el('', 'top:1450px;font-size:92px;font-weight:900;letter-spacing:4px;text-shadow:0 4px 24px #000');
      D.sub = el('', 'top:1580px;font-size:40px;font-weight:700;letter-spacing:10px;');
    },
    update(_, t) {
      const n = Math.min(HERO.length - 1, Math.floor(t / 0.25 + 1e-6)),
        k = (t - n * 0.25) / 0.25;
      if (D.n !== n) {
        D.n = n;
        D.items.forEach((g, i) => (g.visible = i === n));
        const it = ITEMS[HERO[n]],
          r = RARITY[it.rarity];
        D.name.textContent = it.name;
        D.sub.textContent = r.name;
        D.sub.style.color = r.color;
        D.bg.material.uniforms.c.value.set(r.color);
      }
      const g = D.items[n],
        dir = n % 2 ? 1 : -1,
        s = 2.6 * g.userData.k * (1 + 0.16 * (1 - out(k * 1.6)) + 0.03 * k);
      g.scale.setScalar(s);
      g.rotation.set(0, 0, 0);
      g.rotation.order = 'ZYX';
      g.rotation.z = dir * (0.95 - 0.1 * out(k));
      g.rotation.y = Math.PI / 2 + dir * (0.42 - 0.25 * k);
      if (dir < 0) g.rotation.y += Math.PI;
      g.position.y = 0.42;
      D.bg.material.uniforms.p.value = t * 2;
    },
    render() {
      D.renderer.render(D.scene, D.cam);
    },
  });
  // ---------- 武器牆：全部 65 把 ----------
  shot('wall', {
    sec: 2.5,
    noRaid: true,
    setup() {
      const { scene } = studio();
      const ids = Object.keys(ITEMS)
        .filter((i) => ITEMS[i].weapon && i !== 'sun_sword')
        .sort((a, b) => ITEMS[a].rarity - ITEMS[b].rarity || (a < b ? -1 : 1));
      const C = 5,
        R = 13;
      D.cells = ids.map((id, i) => {
        const g = hero(id, 1),
          len = Math.max(...g.userData.dim.toArray());
        const x = ((i % C) - (C - 1) / 2) * 1.18,
          y = ((R - 1) / 2 - Math.floor(i / C)) * 0.8;
        const s = 1.08 * Math.min(1, 0.62 + len * 0.28);
        g.position.set(x, y, 0);
        g.rotation.order = 'ZYX';
        g.rotation.z = 0.32;
        g.rotation.y = Math.PI / 2 + 0.12;
        const col = new THREE.Color(RARITY[ITEMS[id].rarity].color);
        const plate = new THREE.Mesh(
          new THREE.PlaneGeometry(1.12, 0.74),
          new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(0.16), toneMapped: false }),
        );
        plate.position.set(x, y, -0.35);
        const line = new THREE.Mesh(new THREE.PlaneGeometry(1.12, 0.03), new THREE.MeshBasicMaterial({ color: col, toneMapped: false }));
        line.position.set(x, y - 0.355, -0.34);
        scene.add(g, plate, line);
        return { g, s, plate, line, i };
      });
      D.bg.visible = false;
      scene.background = new THREE.Color(0x07090d);
      D.notes.push(ids.length);
    },
    update(_, t) {
      const k = out(t / 2.3);
      D.cam.position.set(0, -2.6 * (1 - k), 8 + 13.2 * k);
      D.cam.rotation.z = 0.12 * (1 - k);
      for (const c of D.cells) {
        const a = out((t - c.i * 0.004) / 0.3);
        c.g.scale.setScalar(Math.max(0.001, c.s * a));
      }
    },
    render() {
      D.renderer.render(D.scene, D.cam);
    },
  });
  // ---------- 裝備換裝：0.5 秒一套 ----------
  shot('outfits', {
    sec: 3,
    noRaid: true,
    setup() {
      const { scene } = studio();
      D.cam.position.set(0, 1.25, 7.2);
      D.cam.lookAt(0, 1.0, 0);
      D.bg.material.uniforms.cy.value = 0.55;
      const floor = new THREE.Mesh(new THREE.CircleGeometry(1.35, 48), new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.9 }));
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      scene.add(floor);
      D.ch = LOOKS.map((l, i) => {
        const m = dress(l, i);
        m.visible = false;
        scene.add(m);
        return m;
      });
      D.name = el('', 'top:1420px;font-size:92px;font-weight:900;letter-spacing:4px;text-shadow:0 4px 24px #000');
      D.sub = el('', 'top:1550px;font-size:40px;letter-spacing:4px;font-weight:700;color:#cfc6ad');
    },
    update(_, t, dt) {
      const n = Math.min(LOOKS.length - 1, Math.floor(t / 0.25 + 1e-6)),
        k = (t - n * 0.25) / 0.25,
        L = LOOKS[n];
      if (D.n !== n) {
        D.n = n;
        D.ch.forEach((g, i) => (g.visible = i === n));
        D.name.textContent = FACTIONS[L[0]]?.name ?? LABEL[L[1]];
        D.sub.textContent = [ITEMS[L[1]].name, ITEMS[L[2]].name, L[3] && ITEMS[L[3]].name].filter(Boolean).join('・');
        const c = new THREE.Color(L[0] === 'player' ? RARITY[ITEMS[L[1]].rarity].color : FACTIONS[L[0]].color);
        const h = {};
        c.getHSL(h);
        c.setHSL(h.h, Math.max(h.s, 0.4), 0.5);
        D.bg.material.uniforms.c.value.copy(c);
      }
      const m = D.ch[n],
        kind = ITEMS[L[4]].weapon.kind;
      m.rotation.y = (n % 2 ? 1 : -1) * (1.0 - 0.42 * out(k * 0.9));
      m.scale.setScalar(1.22 * (1 + 0.1 * (1 - out(k * 2.2))));
      const st = { time: t, moving: 0, aimK: kind === 'melee' ? 0 : out((k - 0.25) * 2) };
      poseChibiFeet(m, dt, 0, 0, 0);
      poseChibi(m, st);
      updateChibiProps(m, st);
      D.bg.material.uniforms.p.value = t * 2;
    },
    render() {
      D.renderer.render(D.scene, D.cam);
    },
  });
  // ---------- 空拍 ----------
  const AIR = {
    ferry: { map: 'ferry', a: [185, 190, 50, 0.5, 0.6], b: [205, 150, 44, 0.25, 0.5] },
    ferry2: { map: 'ferry', a: [350, 185, 48, -0.4, 0.6], b: [385, 160, 42, -0.2, 0.52] },
    harbor: { map: 'harbor', a: [335, 170, 64, 0.3, 0.62], b: [350, 125, 54, 0.1, 0.52] },
    dock: { map: 'harbor', a: [430, 330, 60, -0.5, 0.6], b: [446, 285, 50, -0.25, 0.5] },
    wind: { map: 'windpass', a: [205, 205, 60, 0.45, 0.6], b: [180, 165, 50, 0.7, 0.5] },
    title: { map: 'windpass', a: [200, 150, 62, -0.9, 0.5], b: [165, 150, 48, -1.15, 0.42] },
    falls: { map: 'windpass', a: [495, 375, 60, 0.35, 0.55], b: [515, 345, 46, 0.1, 0.45] },
    wind2: { map: 'windpass', a: [110, 190, 64, 0.6, 0.55], b: [95, 170, 48, 0.35, 0.42] },
    elosas: { map: 'elosas', a: [150, 110, 60, 0.3, 0.6], b: [165, 95, 50, 0.1, 0.5] },
  };
  shot('air', {
    sec: 3.2,
    async setup() {
      const A = (D.A = AIR[D.arg]);
      const r = await openRaid({
        map: A.map,
        at: [Math.round(A.b[0]), Math.round(A.b[1])],
        extra: { event: { kind: 'x', enemies: false, invincible: true } },
      }).catch((e) => {
        throw e;
      });
      D.renderer.toneMappingExposure = 1.35;
      r.vision.setLit(true);
      r.scene.fog.near = 90;
      r.scene.fog.far = 260;
      r.camera.far = 500;
      r.camera.updateProjectionMatrix();
      r.showExtracts(false);
      const c = r.sun.shadow;
      c.mapSize.set(4096, 4096);
      c.map?.dispose();
      c.map = null;
      Object.assign(c.camera, { left: -95, right: 95, top: 95, bottom: -95, near: -80, far: 220 });
      c.camera.updateProjectionMatrix();
    },
    after() {
      const r = D.raid,
        { a, b } = D.A,
        k = D.t / 3.2,
        v = a.map((x, i) => x + (b[i] - x) * k);
      const x = v[0],
        z = v[1];
      const y = (D.y ??= r.world.heightAt(b[0], b[1]));
      r.player.mesh.visible = false;
      const d = v[2] * 1.45,
        yaw = v[3],
        p = v[4];
      r.camera.position.set(x + Math.sin(yaw) * Math.cos(p) * d, y + Math.sin(p) * d, z + Math.cos(yaw) * Math.cos(p) * d);
      r.camera.lookAt(x, y, z);
      r.sun.target.position.set(x, y, z);
      r.sun.position.set(x + 18, y + 27, z - 12);
      r.sun.shadow.needsUpdate = true;
    },
  });
  // ---------- 實戰 ----------
  // foes: [兵種, dx, dy, 陣營]；acts: [時間, 動作]
  const F = {
    shotgun: {
      map: 'harbor',
      at: [290, 196],
      f: 'raider',
      w: ['gildeddouble', null, 'dagger'],
      armor: ['army_infantry', 'army_helm'],
      pack: 'bag_march',
      foes: [
        ['bandit', -2.5, -5.5],
        ['swordsman', 1.5, -5],
        ['bandit', 4, -6.5],
        ['swordsman', -5, -7],
      ],
      do: 'gun',
      hp: 0.35,
      zoom: 0.42,
      pitch: 0.72,
      yaw: 0.35,
    },
    bow: {
      map: 'windpass',
      at: [508, 176],
      f: 'witch',
      w: ['hornbow', null, 'dagger'],
      armor: ['tribe_stag', 'tribe_crown'],
      pack: 'bag_bow',
      foes: [
        ['swordsman', -2, -13],
        ['swordsman', 2, -14],
        ['bandit', 0, -16],
      ],
      do: 'bow',
      hp: 0.2,
      zoom: 0.5,
      pitch: 0.6,
      yaw: -0.25,
    },
    hammer: {
      map: 'ferry',
      at: [340, 154],
      f: 'witch',
      w: ['gate_hammer', null, 'dagger'],
      armor: ['armor_rampart', 'helm_rampart'],
      foes: [
        ['swordsman', -2, -3.4],
        ['swordsman', 1.6, -3.6],
        ['bandit', 0, -4.6],
        ['captain', 3, -4.6],
      ],
      do: 'q',
      hp: 0.4,
      zoom: 0.36,
      pitch: 0.68,
      yaw: 0.4,
    },
    cannon: {
      map: 'harbor',
      at: [289, 199],
      f: 'raider',
      w: ['founder_cannon', null, 'dagger'],
      armor: ['founder_apron', 'helm_great'],
      foes: [
        ['swordsman', -1, -6.5],
        ['bandit', 0.8, -7],
        ['swordsman', 2, -6.2],
        ['bandit', -2.4, -7.4],
      ],
      do: 'gun',
      hp: 0.4,
      zoom: 0.48,
      pitch: 0.68,
      yaw: -0.3,
    },
    spear: {
      map: 'ferry',
      at: [160, 152],
      f: 'raider',
      w: ['heron_spear', null, 'dagger'],
      armor: ['white_feather', 'heron_helm'],
      foes: [
        ['bandit', 0, -5.5],
        ['swordsman', 0.6, -7.5],
        ['bandit', -1.2, -6.6],
      ],
      do: 'q',
      hp: 0.3,
      zoom: 0.36,
      pitch: 0.6,
      yaw: -0.45,
    },
    volley: {
      map: 'windpass',
      at: [515, 344],
      f: 'merchant',
      w: ['volleygun', null, 'dagger'],
      armor: ['witch_heavy', 'witch_mask'],
      pack: 'bag_case',
      foes: [
        ['crossbowman', -2, -6.5],
        ['swordsman', 1, -6],
        ['musketeer', 3.5, -7.5],
      ],
      do: 'gun',
      hp: 0.35,
      zoom: 0.42,
      pitch: 0.62,
      yaw: 0.5,
    },
    rune: {
      map: 'ferry',
      at: [242, 136],
      f: 'raider',
      w: ['saber', null, 'dagger'],
      armor: ['armor_robe', 'helm_circlet'],
      runes: ['rune_quake'],
      foes: [
        ['bandit', -1.8, -4],
        ['swordsman', 1.6, -4.2],
        ['bandit', 0, -5.6],
        ['swordsman', 3.2, -5.6],
      ],
      do: 'rune',
      hp: 0.4,
      zoom: 0.42,
      pitch: 0.72,
      yaw: -0.3,
    },
    blade: {
      map: 'harbor',
      at: [351, 97],
      f: 'merchant',
      w: ['knightsword', null, 'dagger'],
      armor: ['armor_silvermail', 'helm_silver'],
      foes: [
        ['swordsman', -1.6, -2.8],
        ['swordsman', 1.6, -2.6],
        ['bandit', 0, -4],
      ],
      do: 'combo',
      hp: 0.5,
      zoom: 0.33,
      pitch: 0.6,
      yaw: 0.5,
    },
  };
  const project = (r, p, h = 1) => {
    const v = new THREE.Vector3(p.x, p.y + h, p.z).project(r.camera);
    D.input.mouse.x = ((v.x + 1) / 2) * innerWidth;
    D.input.mouse.y = ((1 - v.y) / 2) * innerHeight;
  };
  shot('fight', {
    sec: 5,
    async setup() {
      const c = (D.c = F[D.arg]);
      const cal = ITEMS[c.w[0]].weapon.ammo;
      const r = await openRaid({
        map: c.map,
        at: c.at,
        loadout: kit({ weapons: c.w, armor: c.armor, pack: c.pack, runes: c.runes ?? [], pockets: cal ? [[cal, 40]] : [] }),
        extra: { event: { kind: 'x', enemies: false, invincible: true } },
      });
      r.vision.setLit(true);
      r.showExtracts(false);
      r.soundCues.add = () => {};
      const p = r.player;
      D.foes = c.foes.map(([type, dx, dy]) => {
        let cell = [Math.round(c.at[0] + dx), Math.round(c.at[1] + dy)];
        const e = r.spawnEscort({ type, cell, difficulty: 3 }, c.f);
        e.hp = e.maxHp = e.maxHp * c.hp;
        e.yaw = e.yawTo(p.pos);
        e.syncMesh(0, 0, 0);
        r.actors.push(e);
        return e;
      });
      p.yaw = Math.atan2(D.foes[0].pos.x - p.pos.x, D.foes[0].pos.z - p.pos.z);
      Object.assign(r.view, { yaw: c.yaw, targetYaw: c.yaw, pitch: c.pitch, targetPitch: c.pitch, zoom: c.zoom });
      D.hit = 0;
      r.view.handleInput = () => {};
      const near = r.applyDamage.bind(r);
      D.log = [];
      const ok = r.onEnemyKilled.bind(r);
      r.onEnemyKilled = (e, ...a) => {
        D.notes.push('kill ' + D.t.toFixed(2));
        return ok(e, ...a);
      };
      const ps = r.onPlayerAttack.bind(r);
      r.onPlayerAttack = (...a) => {
        D.notes.push('atk ' + D.t.toFixed(2));
        return ps(...a);
      };
    },
    update(_, t) {
      const r = D.raid,
        c = D.c,
        i = D.input,
        p = r.player;
      const live = D.foes.filter((e) => !e.dead);
      let tgt = live.sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0];
      if (tgt) D.last = tgt.pos;
      if (D.last) project(r, D.last, 1);
      r.player.runes.mana = 100;
      const start = 0.5;
      const tap = (code) => i.pressed.add(code);
      if (c.do === 'gun') {
        i.mouse.aim = t > 0.15;
        const w = p.weapon;
        const go = t > start + 0.2 && tgt && w.cool <= 0 && p.aimK > 0.98 && p.triggerReady;
        i.mouse.down = !!go;
      }
      if (c.do === 'bow') {
        i.mouse.aim = true;
        const ph = t % 1.55;
        i.mouse.down = !!tgt && ph < 1.42;
      }
      if (c.do === 'q') {
        if (!D.q && t > start) {
          D.q = 1;
          tap('KeyQ');
        }
        if (t > start + 1.5 && tgt) {
          if (Math.floor(t * 60) % 14 === 0) {
            i.mouse.down = true;
            tap('Mouse0');
          } else i.mouse.down = false;
        }
      }
      if (c.do === 'rune') {
        if (!D.q && t > start) {
          D.q = 1;
          tap('KeyZ');
        }
        if (D.q === 1 && t > start + 0.45) {
          D.q = 2;
          tap('Mouse0');
        }
        if (t > start + 1.6 && tgt) {
          if (Math.floor(t * 60) % 14 === 0) {
            i.mouse.down = true;
          } else i.mouse.down = false;
        }
      }
      if (c.do === 'combo' && t > start && tgt) {
        i.mouse.down = Math.floor(t * 60) % 10 < 2;
      }
    },
    after() {
      const r = D.raid,
        c = D.c;
      r.view.zoom = c.zoom * (1 - 0.03 * D.t);
      const p = r.player.pos,
        l = D.foes.filter((e) => !e.dead),
        m = p.clone();
      if (l.length) {
        const q = new THREE.Vector3();
        l.forEach((e) => q.add(e.pos));
        q.divideScalar(l.length);
        m.lerp(q, 0.4);
      } else if (D.g) m.lerp(D.g, 0.6);
      D.g ??= m.clone();
      D.g.lerp(m, 0.06);
      const sh = () => (Math.random() - 0.5) * r.shake * 0.7;
      r.view.place(r.camera, D.g.x + sh(), D.g.y + 0.7, D.g.z + sh());
    },
  });
  // ---------- Boss 戰 ----------
  shot('boss', {
    sec: 14,
    async setup() {
      const [id, n = 0, w = 'rifle'] = D.arg.split('=');
      const site = BOSS_SPAWNS[id][+n];
      const cal = ITEMS[w].weapon.ammo;
      const r = await openRaid({
        map: site.map,
        at: null,
        loadout: kit({ weapons: [w, null, 'dagger'], armor: ['armor_cuirass', 'army_helm'], pack: 'bag_march', pockets: cal ? [[cal, 60]] : [] }),
        extra: { bossTest: { bossId: id, site, loadoutId: 'rifle', allied: true, hostile: false } },
      });
      r.vision.setLit(true);
      r.soundCues.add = () => {};
      r.player.damage = () => {};
      Object.assign(r.view, { pitch: 0.72, targetPitch: 0.72, zoom: 0.55 });
      r.view.handleInput = () => {};
    },
    update(_, t) {
      const r = D.raid,
        i = D.input,
        p = r.player,
        b = r.boss;
      project(r, b.pos, 1);
      const d = b.pos.distanceTo(p.pos);
      i.keys.clear();
      const s = Math.floor(t / 1.3) % 2;
      i.keys.add(s ? 'KeyA' : 'KeyD');
      if (d > 9) i.keys.add('KeyW');
      else if (d < 5) i.keys.add('KeyS');
      if (t % 2.6 > 2.55) i.pressed.add('Space');
      i.mouse.aim = t % 3 > 1.6;
      i.mouse.down = t % 3 > 2.3 && t % 3 < 2.4;
    },
    after() {
      const r = D.raid,
        b = r.boss,
        p = r.player;
      D.f ??= p.pos.clone();
      const m = b.pos.clone().lerp(p.pos, 0.45);
      D.f.lerp(m, 0.08);
      const d = b.pos.distanceTo(p.pos);
      r.view.zoom = 0.36 + Math.min(0.3, d * 0.016);
      r.view.place(r.camera, D.f.x, D.f.y + 0.6, D.f.z);
    },
  });
};
