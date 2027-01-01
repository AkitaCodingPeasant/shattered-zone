import * as THREE from 'three';
import { D, openRaid, kit, css } from './director.js';
import { BOSS_SPAWNS } from '/src/data/bossSpawns.js';
import { ITEMS } from '/src/data/items.js';
import { newSave } from './ui.js';
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const COL = {
  idle: '#7fe0ff',
  return: '#7fe0ff',
  patrol: '#7fe0ff',
  combat: '#ff5a3c',
  alert: '#ffb03c',
  cover: '#ffb03c',
  track: '#ff9a3c',
  search: '#ffc94a',
  guard: '#ffc94a',
  suspect: '#ffc94a',
  flee: '#ff9a3c',
};
const NAME = {
  idle: '巡邏',
  return: '歸隊',
  patrol: '巡邏',
  combat: '交戰',
  alert: '警戒',
  cover: '找掩體',
  track: '追蹤',
  search: '搜索',
  guard: '盯守',
  suspect: '查看',
  flee: '逃跑',
};
const ROLE = { front: '正面', flank: '包抄', probe: '偵查', guard: '盯守' };
/** 找一個敵人看不到、走幾步就會被看到的位置 */
function peek(w, seers, center, [lo, hi], open = true) {
  const see = (q) => seers.filter((e) => flat(e.pos, q) < (e.view ?? 30) && w.hasSightLOS(e.pos.x, e.pos.z, q.x, q.z, e.pos.y, q.y)).length;
  const out = [];
  for (let a = 0; a < 48; a++)
    for (let d = lo; d <= hi; d += 1.5) {
      const x = center.x + Math.sin((a * Math.PI) / 24) * d,
        z = center.z + Math.cos((a * Math.PI) / 24) * d,
        c = w.toCell(x, z);
      if (!w.inBounds?.(...c) && w.inBounds) continue;
      if (w.isSolid(...c)) continue;
      const q = w.cellCenter(...c);
      if (Math.abs(q.y - center.y) > 1.6) continue;
      const n = see(q);
      if (!n) continue;
      for (let b = 0; b < 16; b++)
        for (const s of [3, 4.5]) {
          const c2 = w.toCell(q.x + Math.sin((b * Math.PI) / 8) * s, q.z + Math.cos((b * Math.PI) / 8) * s);
          if (w.isSolid(...c2)) continue;
          const h = w.cellCenter(...c2);
          if (see(h) || !w.clearPath(h, q, 0.45) || Math.abs(h.y - q.y) > 0.6) continue;
          const ux = (q.x - center.x) / d,
            uz = (q.z - center.z) / d;
          const f = (p, dx, dz) => w.opaqueDist(p.x, p.z, dx, dz, 12);
          const sc =
            n * 4 +
            f(center, uz, -ux) * 0.5 +
            f(center, -uz, ux) * 0.5 +
            f(center, -ux, -uz) * 0.6 +
            f(q, ux, uz) * 1.2 -
            Math.abs(d - (lo + hi) / 2) * 0.5;
          out.push({ sc, out: q, hide: h, n, d });
        }
    }
  return out.sort((a, b) => b.sc - a.sc);
}
function moveTo(q, run, stop = 0.35) {
  const r = D.raid,
    i = D.input,
    p = r.player,
    y = r.view.yaw,
    dx = q.x - p.pos.x,
    dz = q.z - p.pos.z,
    l = Math.hypot(dx, dz);
  if (l < stop) return true;
  const f = -(dx * Math.sin(y) + dz * Math.cos(y)) / l,
    s = (dx * Math.cos(y) - dz * Math.sin(y)) / l;
  if (f > 0.38) i.keys.add('KeyW');
  if (f < -0.38) i.keys.add('KeyS');
  if (s > 0.38) i.keys.add('KeyD');
  if (s < -0.38) i.keys.add('KeyA');
  if (run) i.keys.add('ShiftLeft');
  return false;
}
const aimAt = (q, h = 1) => {
  const v = new THREE.Vector3(q.x, q.y + h, q.z).project(D.raid.camera);
  D.input.mouse.x = ((v.x + 1) / 2) * innerWidth;
  D.input.mouse.y = ((1 - v.y) / 2) * innerHeight;
};
const scr = (p, h = 0) => {
  const v = new THREE.Vector3(p.x, p.y + h, p.z).project(D.raid.camera);
  return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight, v.z < 1];
};
// ---------- 疊圖 ----------
function overlay() {
  const o = document.createElement('div');
  o.id = 'ov';
  o.style.cssText = "position:fixed;inset:0;z-index:50;pointer-events:none;font-family:'Noto Sans TC','Microsoft JhengHei',sans-serif;color:#fff";
  o.innerHTML = '<svg style="position:absolute;inset:0;width:100%;height:100%"></svg><div class=tags></div><div class=pan></div>';
  document.body.append(o);
  D.ov = { o, svg: o.querySelector('svg'), tags: o.querySelector('.tags'), pan: o.querySelector('.pan'), cones: new Map() };
  css(
    '#ov .tag{position:absolute;transform:translate(-50%,-100%);font-size:22px;font-weight:700;padding:3px 10px;background:rgba(8,12,18,.86);border:2px solid;white-space:nowrap}#ov .chips{position:absolute;left:64px;top:1290px;display:flex;align-items:center;gap:12px;font-size:32px;font-weight:700}#ov .chips span{padding:8px 18px;background:rgba(10,14,20,.88);color:#9aa3ad}#ov .chips i{color:#8a929b;font-style:normal}#ov .box{position:absolute;left:64px;top:1370px;width:760px;background:rgba(8,12,18,.88);font-size:29px;font-weight:600}#ov .box h4{margin:0;padding:12px 20px;font-size:34px;color:#0b0f14}#ov .row{display:flex;justify-content:space-between;padding:7px 20px}#ov .row span{color:#aab2bb}',
  );
}
function cone(e, col, op) {
  const w = D.raid.world,
    n = 30,
    fov = e.t?.fov ?? 1.9,
    V = Math.min(e.view ?? 20, D.coneMax ?? 15);
  let m = D.ov.cones.get(e);
  if (!m) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 2) * 3), 3));
    const ix = [];
    for (let i = 0; i < n; i++) ix.push(0, i + 1, i + 2);
    g.setIndex(ix);
    m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.frustumCulled = false;
    m.renderOrder = 5;
    D.raid.scene.add(m);
    D.ov.cones.set(e, m);
  }
  m.visible = !e.dead;
  const a = m.geometry.attributes.position,
    y = e.pos.y + 0.12;
  a.setXYZ(0, e.pos.x, y, e.pos.z);
  for (let i = 0; i <= n; i++) {
    const t = e.yaw - fov / 2 + (fov * i) / n,
      dx = Math.sin(t),
      dz = Math.cos(t),
      d = w.opaqueDist(e.pos.x, e.pos.z, dx, dz, V, true);
    a.setXYZ(i + 1, e.pos.x + dx * d, y, e.pos.z + dz * d);
  }
  a.needsUpdate = true;
  m.material.color.set(col);
  m.material.opacity = op;
}
const line = (a, b, c, dash = 0, wd = 4) =>
  `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${c}" stroke-width="${wd}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
const ring = (p, c, r = 30) => {
  const s = scr(p);
  return `<ellipse cx="${s[0]}" cy="${s[1]}" rx="${r}" ry="${r * 0.62}" fill="none" stroke="${c}" stroke-width="4"/>`;
};
const tag = (p, h, t, c) => {
  const s = scr(p, h);
  D.tg ??= [];
  for (let k = 0; k < 6; k++) {
    const o = D.tg.find((q) => Math.abs(q[0] - s[0]) < 210 && Math.abs(q[1] - s[1]) < 40);
    if (!o) break;
    s[1] = o[1] - 42;
  }
  D.tg.push(s);
  return s[0] < 40 || s[0] > innerWidth - 40 || s[1] < 420 || s[1] > 1270
    ? ''
    : `<div class=tag style="left:${s[0]}px;top:${s[1]}px;color:${c};border-color:${c}">${t}</div>`;
};
const chips = (l, on, c) =>
  `<div class=chips>${l.map((t, i) => `<span ${i === on ? `style="background:${c};color:#0b0f14"` : ''}>${t}</span>`).join('<i>→</i>')}</div>`;
const reveal = (e) => {
  e.clip.set(false);
  e.clip.hide(false);
  e.indicator.userData.show(true);
  e.mesh.visible = true;
};
const sun = (q) => {
  const r = D.raid;
  r.camera.updateMatrixWorld();
  r.sun.target.position.set(q.x, q.y, q.z);
  r.sun.target.updateMatrixWorld();
  r.sun.position.set(q.x + 18, q.y + 27, q.z - 12);
  r.sun.shadow.needsUpdate = true;
};
const sees0 = () => D.s0 != null;
export default (shot) => {
  const pick = (r, min, range) => {
    const w = r.world,
      by = new Map();
    for (const e of r.enemies)
      if (e.group && !e.isBoss && e.memory) {
        if (!by.has(e.group)) by.set(e.group, []);
        by.get(e.group).push(e);
      }
    const L = [];
    for (const [g, m] of by) {
      if (m.length < min || m[0].f.flees) continue;
      const c = new THREE.Vector3();
      m.forEach((e) => c.add(e.pos));
      c.divideScalar(m.length);
      c.y = m[0].pos.y;
      if (m.some((e) => flat(e.pos, c) > 9)) continue;
      const near = r.enemies.filter((e) => !e.dead && e.memory && flat(e.pos, c) < 50);
      const k = peek(w, near, c, range)[0];
      if (k) L.push({ ...k, g, m, c });
    }
    return L.sort((a, b) => b.sc - a.sc);
  };
  // 小隊：squad@地圖=最少人數=第幾個候選
  shot('squad', {
    sec: 14,
    async setup() {
      const [map, min = 4, idx = 0] = D.arg.split('=');
      if (D.opt.pre) __vc.seed(D.opt.pre);
      const r = await openRaid({
        map,
        look: newSave().look,
        loadout: kit({ weapons: ['royalrifle', null, 'dagger'], armor: ['armor_cuirass', 'army_helm'], pack: 'bag_march', pockets: [['ball', 40]] }),
      });
      r.vision.setLit(true);
      r.soundCues.add = () => {};
      r.showExtracts(false);
      r.view.handleInput = () => {};
      r.player.damage = () => {};
      const L = pick(r, +min, [14, 20]);
      L.slice(0, 5).forEach((l, i) =>
        D.notes.push(i + ':' + l.m[0].faction + l.m.length + ' ' + r.world.toCell(l.c.x, l.c.z) + ' s' + l.sc.toFixed(0)),
      );
      const S = (D.S = L[+idx]);
      const p = r.player;
      p.pos.copy(S.hide);
      for (let i = 0; i < 20; i++) r.update(1 / 60);
      p.pos.copy(S.hide);
      const y = Math.atan2(S.c.x - S.out.x, S.c.z - S.out.z);
      D.yaw = y + +(D.opt.dyaw ?? 0);
      D.foc = S.c.clone().lerp(S.out, 0.5);
      overlay();
      D.stage = 0;
      D.phase = 0;
    },
    update(_, t) {
      const r = D.raid,
        i = D.input,
        S = D.S,
        p = r.player;
      i.keys.clear();
      i.mouse.down = false;
      const seen = S.m.some((e) => e.foe?.visible);
      if (seen && D.seen0 == null) {
        D.seen0 = t;
        D.notes.push('seen ' + t.toFixed(2));
      }
      if (D.seen0 == null) {
        if (t > 1.0) moveTo(S.out, false, 0.2);
        aimAt(S.c);
      } else if (t < D.seen0 + 0.3) {
        aimAt(S.c);
      } else {
        if (!D.gone) {
          aimAt(S.hide);
          moveTo(S.hide, true, 0.15);
          if (!S.m.concat(r.enemies).some((e) => e.foe?.visible) && flat(p.pos, S.hide) < 1.2) {
            D.gone = t;
            D.notes.push('gone ' + t.toFixed(2));
            let b = null;
            for (let k = 0; k < 400; k++) {
              const q = r.world.randomFloorNear(S.hide, 60);
              if (!q) continue;
              const l = flat(q, S.c);
              if (l < 38 || r.enemies.some((e) => !e.dead && flat(e.pos, q) < 32)) continue;
              b = q;
              break;
            }
            if (b) p.pos.copy(b);
            else D.notes.push('nofar');
          }
        }
      }
    },
    after() {
      const r = D.raid,
        S = D.S,
        p = r.player;
      const v = r.view;
      v.yaw = v.targetYaw = D.yaw + Math.PI * 0;
      v.pitch = v.targetPitch = +(D.opt.pitch ?? 0.82);
      v.zoom = +(D.opt.zoom ?? 0.78);
      {
        const n = S.m.filter((e) => !e.dead),
          c = new THREE.Vector3();
        n.forEach((e) => c.add(e.pos));
        if (n.length) c.divideScalar(n.length);
        const q = D.seen0 == null ? p.pos : (n.find((e) => e.foe)?.foe.pos ?? S.out);
        const g = c.clone().lerp(q, 0.5);
        g.x += Math.sin(D.yaw) * 3;
        g.z += Math.cos(D.yaw) * 3;
        D.foc.lerp(g, D.t === 0 ? 1 : 0.035);
      }
      v.place(r.camera, D.foc.x, D.foc.y, D.foc.z);
      sun(D.foc);
      const m = S.m.filter((e) => !e.dead);
      const all = r.enemies.filter((e) => !e.dead && e.memory && e.faction === m[0]?.faction && flat(e.pos, S.c) < 26);
      all.forEach(reveal);
      const roles = { front: 0, flank: 0, probe: 0, guard: 0 };
      let svg = '',
        tags = '';
      const cnt = {};
      const vis = all.some((e) => e.foe?.visible);
      for (const e of all) {
        const st = e.state,
          c = COL[st] ?? '#fff';
        const role = e.task?.role(e);
        if (role) roles[role]++;
        const key = st === 'combat' ? '交戰' : st === 'track' ? '追蹤' : /search|guard|suspect/.test(st) ? '搜索' : '巡邏待機';
        cnt[key] = (cnt[key] ?? 0) + 1;
        cone(e, c, 0.06);
        svg += ring(e.pos, c);
        tags += tag(e.pos, 2.6, `${e.t.name}　${NAME[st] ?? st}${role ? '・' + ROLE[role] : ''}`, c);
        if (e.path?.length && st !== 'idle') {
          let a = scr(e.pos);
          for (const q of e.path.slice(0, 8)) {
            const b = scr(q);
            svg += line(a, b, c, '10 8', 3);
            a = b;
          }
        }
        if (e.foe?.visible) svg += line(scr(e.pos, 1), scr(p.pos, 1), '#ff5a3c', 0, 3);
      }
      if (vis || D.seen0 == null) {
        svg += ring(p.pos, '#fff', 26);
        tags += tag(p.pos, 2.4, '玩家', '#ffffff');
      } else {
        const f = all.find((e) => e.foe)?.foe;
        if (f) {
          const s = scr(f.pos);
          svg +=
            line([s[0] - 16, s[1] - 10], [s[0] + 16, s[1] + 10], '#ff5a3c', 0, 6) +
            line([s[0] + 16, s[1] - 10], [s[0] - 16, s[1] + 10], '#ff5a3c', 0, 6);
          tags += tag(f.pos, 1.2, '最後目擊位置', '#ffffff');
        }
      }
      const know = all.filter((e) => e.foe).length,
        rs = roles.front + roles.flank + roles.probe + roles.guard;
      const st = rs && !vis ? 3 : know > 1 ? 2 : know ? 1 : 0;
      if (D.stage !== st) {
        D.stage = st;
        D.notes.push('st' + st + ' ' + D.t.toFixed(2));
      }
      const C = ['#7fe0ff', '#ff5a3c', '#ff9a3c', '#ffc94a'][st];
      const bar = (k, c) =>
        `<div class=row style="padding:4px 20px;justify-content:flex-start;gap:16px"><span style="width:130px;color:${cnt[k] ? c : '#77808a'}">${k}</span><b style="display:inline-block;height:16px;align-self:center;width:${((cnt[k] ?? 0) / Math.max(1, all.length)) * 150}px;background:${c}"></b><b style="margin-left:auto;color:${cnt[k] ? '#fff' : '#77808a'}">${cnt[k] ?? 0}</b></div>`;
      const F = m[0]?.f.name ?? '';
      D.ov.svg.innerHTML = svg;
      D.ov.tags.innerHTML = tags;
      D.tg = [];
      D.ov.pan.innerHTML =
        chips(['巡邏', '發現', '通報隊友', '分工搜索'], st, C) +
        `<div class=box style="width:900px;display:flex;padding:14px 0"><div style="width:470px;border-right:2px solid #39424c"><div style="padding:2px 20px 8px;font-size:32px;font-weight:800">${F}　${all.length} 人</div>${bar('巡邏待機', '#7fe0ff')}${bar('交戰', '#ff5a3c')}${bar('追蹤', '#ff9a3c')}${bar('搜索', '#ffc94a')}</div><div style="flex:1"><div style="padding:2px 20px 14px;font-size:32px;font-weight:800">搜索分工</div><div style="display:flex;justify-content:space-around;text-align:center">${[
          ['正面', roles.front + roles.probe],
          ['包抄', roles.flank],
          ['盯守', roles.guard],
        ]
          .map(
            ([k, n]) =>
              `<div style="color:${n ? '#ffc94a' : '#77808a'}">${k}<div style="font-size:72px;font-weight:900;line-height:1.2">${n}</div></div>`,
          )
          .join('')}</div></div></div>`;
    },
  });
  // 狙擊手：杭特照真正的巡路點走
  shot('patrol', {
    sec: 9,
    async setup() {
      const [n = 0] = (D.arg ?? '0').split('=');
      const site = BOSS_SPAWNS.hunter[+n];
      const r = await openRaid({
        map: site.map,
        look: newSave().look,
        loadout: kit({ weapons: ['musket', null, 'dagger'], armor: ['armor_cuirass', 'army_helm'], pack: 'bag_march' }),
        extra: { bossTest: { bossId: 'hunter', site, loadoutId: 'rifle', allied: false, hostile: false } },
      });
      r.vision.setLit(true);
      r.soundCues.add = () => {};
      r.view.handleInput = () => {};
      r.player.damage = () => {};
      const b = (D.b = r.boss);
      b.view ??= 100;
      D.notes.push('pts ' + b.patrolPoints.length + ' site ' + site.name);
      const p = r.player;
      const W = r.world;
      const goal = b.patrolPoints[(b.patrolIndex + 1) % b.patrolPoints.length];
      const dir = new THREE.Vector3().subVectors(goal, b.pos).setY(0).normalize();
      {
        const pa = W.findPath(b.pos, goal, 0.4) ?? [goal];
        const at = (d) => {
          let a = b.pos;
          for (const q of pa) {
            const l = flat(a, q);
            if (l >= d) return a.clone().lerp(q, d / l);
            d -= l;
            a = q;
          }
          return a.clone();
        };
        D.pa = [0, 2, 4, 6, 8, 10, 12, 14, 16].map(at);
        D.mid = at(+(D.opt.mid ?? 13));
      }
      const L = peek(
        W,
        D.pa.map((q) => ({ pos: q, view: 100 })),
        D.mid,
        [9, 15],
      );
      D.S = L[+(D.opt.idx ?? 0)];
      D.notes.push('peek ' + L.length);
      if (!D.S) throw new Error('no peek');
      {
        for (let k = 0; k < 600; k++) {
          const q = W.randomFloorNear(b.pos, 120);
          if (q && flat(q, b.pos) > 62 && !W.hasSightLOS(b.pos.x, b.pos.z, q.x, q.z, b.pos.y, q.y)) {
            p.pos.copy(q);
            D.notes.push('far ' + flat(q, b.pos).toFixed(0));
            break;
          }
        }
      }
      overlay();
      css('#ov .box{width:700px}');
      D.yaw = Math.atan2(D.mid.x - D.S.out.x, D.mid.z - D.S.out.z);
    },
    update(_, t) {
      const i = D.input,
        r = D.raid;
      i.keys.clear();
      i.mouse.down = false;
      aimAt(D.b.pos);
      const G = +(D.opt.go ?? 1.8);
      if (t > G && !D.in) {
        D.in = 1;
        r.player.pos.copy(D.S.hide);
      }
      if (t > G) moveTo(D.S.out, false, 0.2);
    },
    after() {
      const r = D.raid,
        b = D.b,
        p = r.player,
        v = r.view;
      reveal(b);
      const m = b.pos.clone();
      if (sees0()) m.lerp(p.pos, 0.48);
      else m.addScaledVector(new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw)), 1.5);
      m.x += Math.sin(D.yaw) * 2.5;
      m.z += Math.cos(D.yaw) * 2.5;
      D.g ??= m.clone();
      D.g.lerp(m, 0.09);
      v.yaw = v.targetYaw = D.yaw;
      v.pitch = v.targetPitch = 0.8;
      D.z ??= 0.62;
      D.z += ((sees0() ? Math.min(1.1, 0.46 + flat(b.pos, p.pos) * 0.028) : 0.62) - D.z) * 0.05;
      v.zoom = D.z;
      v.place(r.camera, D.g.x, D.g.y, D.g.z);
      sun(D.g);
      const sees = !!b.sees || b.state === 'combat';
      if (sees && D.s0 == null) {
        D.s0 = D.t;
        D.notes.push('seen ' + D.t.toFixed(2) + ' ' + b.state);
      }
      const st = !sees ? 0 : D.t < D.s0 + 0.7 ? 1 : 2,
        C = ['#7fe0ff', '#ffc94a', '#ff5a3c'][st];
      let svg = '',
        tags = '';
      b.patrolPoints.forEach((q, k) => {
        const n = b.patrolPoints[(k + 1) % b.patrolPoints.length];
        svg += line(scr(q), scr(n), '#7fe0ff', '4 14', 3) + ring(q, '#7fe0ff', 26);
        tags += tag(q, 0.9, '巡路點 ' + (k + 1), '#7fe0ff');
      });
      const goal = b.patrolPoints[b.patrolIndex];
      if (!sees) svg += line(scr(b.pos), scr(b.path?.[0] ?? goal), C, 0, 6);
      else {
        svg += line(scr(b.pos, 1.2), scr(p.pos, 1), C, 0, 4) + ring(p.pos, C, 34);
        p.mesh.visible = true;
        tags += tag(p.pos, 2.4, '目標：玩家', C);
      }
      svg += ring(b.pos, C, 38);
      const sp = D.lp ? flat(D.lp, b.pos) * 60 : 0;
      D.sp = (D.sp ?? sp) * 0.85 + sp * 0.15;
      D.lp = b.pos.clone();
      const row = (a, q, c = '#fff') => `<div class=row><span>${a}</span><b style="color:${c}">${q}</b></div>`;
      const s = scr(b.pos);
      svg += line([s[0] + 20, s[1] + 24], [764, 1400], C, 0, 3);
      D.ov.svg.innerHTML = svg;
      D.ov.tags.innerHTML = tags;
      D.tg = [];
      D.ov.pan.innerHTML =
        chips(['巡邏', '發現玩家', '交戰'], st, C) +
        `<div class=box><h4 style="background:${C}">狙擊手 杭特</h4>${row('狀態', NAME[b.state] ?? b.state, C)}${sees ? row('與玩家距離', flat(b.pos, p.pos).toFixed(1) + ' 公尺') : row('下一個巡路點', b.patrolIndex + 1 + ' 號，剩 ' + flat(b.pos, goal).toFixed(1) + ' 公尺')}${row('移動速度', D.sp.toFixed(1) + ' 公尺／秒')}${row('動作', b.aimT != null ? '瞄準' : sees ? '鎖定目標' : '沿路線行走')}</div>`;
    },
  });
  // 實機遊玩：保留介面、視野限制與準心。play@地圖=最少人數=候選
  shot('play', {
    hud: true,
    sec: 9,
    async setup() {
      const [map, min = 3, idx = 0, wp = 'revolverrifle'] = D.arg.split('=');
      if (D.opt.pre) __vc.seed(D.opt.pre);
      css('#fps,#keys,#msgs,#extracts{display:none!important}');
      const cal = ITEMS[wp].weapon.ammo;
      const r = await openRaid({
        map,
        look: newSave().look,
        loadout: kit({
          weapons: [wp, null, 'saber'],
          armor: ['armor_cuirass', 'army_helm'],
          pack: 'bag_march',
          runes: ['rune_quake'],
          pockets: [
            [cal, 40],
            ['kit_basic', 1],
          ],
        }),
      });
      r.soundCues.add = () => {};
      r.view.handleInput = () => {};
      const L = pick(r, +min, [13, 19]);
      L.slice(0, 6).forEach((l, i) =>
        D.notes.push(i + ':' + l.m[0].faction + l.m.length + ' ' + r.world.toCell(l.c.x, l.c.z) + ' s' + l.sc.toFixed(0)),
      );
      const S = (D.S = L[+idx]);
      const p = r.player;
      p.pos.copy(S.hide);
      D.yaw = Math.atan2(S.out.x - S.c.x, S.out.z - S.c.z);
      Object.assign(r.view, { yaw: D.yaw, targetYaw: D.yaw, zoom: +(D.opt.zoom ?? r.view.zoom * 0.8) });
      for (let i = 0; i < 20; i++) r.update(1 / 60);
      p.pos.copy(S.hide);
      const k = r.onEnemyKilled.bind(r);
      r.onEnemyKilled = (e, ...a) => {
        D.notes.push('kill ' + D.t.toFixed(2));
        return k(e, ...a);
      };
      const dmg = p.damage.bind(p);
      p.damage = (...a) => {
        if (p.hp > 45) return dmg(...a);
      };
    },
    update(_, t) {
      const r = D.raid,
        i = D.input,
        S = D.S,
        p = r.player,
        w = p.weapon;
      i.keys.clear();
      i.mouse.down = false;
      const live = S.m
        .filter((e) => !e.dead && r.world.hasSightLOS(p.pos.x, p.pos.z, e.pos.x, e.pos.z, p.pos.y, e.pos.y))
        .sort((a, b) => flat(a.pos, p.pos) - flat(b.pos, p.pos));
      const tg = live[0];
      const q = tg?.pos ?? S.m.find((e) => !e.dead)?.pos ?? S.c;
      D.am ??= q.clone();
      D.am.lerp(q, 0.16);
      aimAt(D.am);
      if (t < 1.6) {
        if (t > 0.5) moveTo(S.out, false, 0.25);
      } else {
        const d = tg ? flat(tg.pos, p.pos) : 9;
        if (!tg) moveTo(q, false, 3);
        else {
          i.keys.add(Math.floor(t / 0.9) % 2 ? 'KeyA' : 'KeyD');
          if (d < 5) i.keys.add('KeyS');
        }
        if (tg && d < 3.5 && t % 1.5 < 0.03) i.pressed.add('Space');
      }
      i.mouse.aim = t > 1.1;
      i.mouse.down = !!tg && t > 1.7 && w.cool <= 0 && p.aimK > 0.9 && (p.triggerReady ?? true);
    },
  });
};
