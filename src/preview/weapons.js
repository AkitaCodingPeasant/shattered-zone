import { AMMO_GROUPS, DEV_WEAPON_IDS, ITEMS, KIND_NAME, RARITY, SLOT_NAME, WEAPON_DEFAULTS, WEAPON_IDS } from '../data/items.js';
import { ARMOR, ENEMY_ARMOR } from '../data/armor.js';
import { CHAIN_AT } from '../data/combatRules.js';
import { ENEMY_TYPES } from '../game/enemy.js';
import { iconURL } from '../ui/itemIcons.js';
import { dominates, metrics } from './weaponMetrics.js';

/**
 * 武器調整工具（/weapons.html，只在開發時用）：
 *  - 排名：所有武器的 DPS、爆發、擊殺時間等，可依情境（目標、距離、彈藥）重算
 *  - 調整：改數值立刻重算；「存回資料檔」寫進 items.js、weaponVariants.js、meleeStats.js
 *  - 草稿：複製現有武器來試新設計，存在 weaponDrafts.json，不會進遊戲
 * 計算在 weaponMetrics.js，存檔 API 在 tools/weaponTunerServer.js。
 */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const num = (v, d = 2) => (Number.isFinite(v) ? String(+v.toFixed(d)) : '—');

// ---------- 可調欄位：[欄位, 名稱, 每次增減] ----------
const AIM_FIELDS = [['aimTime', '進入瞄準（秒）', 0.05], ['aimMove', '瞄準移速 ×', 0.05], ['hipSpread', '腰射散佈 ×', 0.1],
  ['aimView', '瞄準視野（m）', 1], ['aimPush', '鏡頭推遠（m）', 1], ['aimCone', '瞄準扇形半角', 0.01]];
const COMMON = [['move', '持握移速 ×', 0.01], ['noise', '聲音距離（m）', 1]];
const MAG = [['mag', '彈匣', 1], ['reload', '裝填（秒，逐發的是每發）', 0.05], ['cycle', '拉栓／上弦（秒）', 0.05], ['rpm', '射速（發／分）', 10]];
const FIELDS = {
  gun: [['damage', '每顆傷害', 1], ['pellets', '彈丸數', 1], ...MAG, ['spread', '散佈（弧度）', 0.001], ['bloom', '射擊擴散（弧度／發）', 0.005], ['range', '射程（m）', 1], ['recoilV', '後座力', 0.1], ...COMMON, ...AIM_FIELDS],
  xbow: [['damage', '每發傷害', 1], ...MAG, ['burst', '每次連發', 1], ['burstGap', '連發間隔（秒）', 0.01], ['speed', '箭速', 1], ['spread', '散佈（弧度）', 0.001], ['bloom', '射擊擴散（弧度／發）', 0.005], ['range', '射程（m）', 1], ['recoilV', '後座力', 0.1], ...COMMON, ...AIM_FIELDS],
  bow: [['draw', '拉滿（秒）', 0.05], ['dmgMin', '最小傷害', 1], ['dmgMax', '滿弓傷害', 1], ['speedMin', '最低箭速', 1], ['speedMax', '滿弓箭速', 1], ['spreadMin', '滿弓散佈', 0.001], ['spreadMax', '最大散佈', 0.01], ['range', '射程（m）', 1], ['recoilV', '後座力', 0.1], ...COMMON, ...AIM_FIELDS],
  melee: [['pen', '穿甲等級', 1], ['backstab', '背刺倍率', 0.1], ...COMMON],
};
const STEP_FIELDS = [['damage', '傷害', 1], ['range', '距離', 0.1], ['arc', '扇形', 0.05], ['width', '寬度', 0.05], ['windup', '前搖', 0.01],
  ['recover', '收招', 0.01], ['chainAt', '接段點', 0.01], ['lunge', '突進', 0.02], ['knock', '擊退', 0.05], ['stagger', '硬直', 0.01]];
const INT = new Set(['mag', 'pellets', 'burst', 'pen', 'value']);
// 這些填 0 會算不出來
const POSITIVE = new Set(['value', 'mag', 'pellets', 'burst', 'rpm', 'draw', 'range', 'windup', 'recover']);

// ---------- 排名表欄位：[欄位, 名稱, 小數位, 越大越好 1／越小越好 -1／中性 0] ----------
const COLS = [
  ['value', '價值', 0, 0], ['hit', '單發', 0, 1], ['burst', '2 秒爆發', 0, 1], ['dps', '持續 DPS', 1, 1],
  ['distDps', '距離 DPS', 1, 1], ['chance', '命中率 %', 0, 1], ['ttk', '擊殺（秒）', 2, -1], ['hits', '擊殺次數', 0, -1],
  ['pen', '穿甲', 0, 1], ['range', '射程', 1, 1], ['spread', '散佈 °', 1, -1], ['reload', '裝填', 1, -1],
  ['noise', '聲音', 0, -1], ['move', '移速', 2, 1], ['perK', 'DPS／千元', 1, 1],
];

// ---------- 目標：兵種血量＋最常見的盔甲 ----------
const common = (list) => [...list].sort((a, b) => b[1] - a[1])[0][0];
const TARGETS = [
  { name: '無甲 100 HP', hp: 100, body: null, head: null },
  { name: '全裝傭兵 抗射 6', hp: 110, body: 'armor_rampart', head: 'helm_rampart' },
  { name: '全裝傭兵 抗近戰 6', hp: 110, body: 'armor_bladebreak', head: 'helm_great' },
  ...Object.keys(ENEMY_ARMOR).map((k) => ({
    name: ENEMY_TYPES[k].name, hp: ENEMY_TYPES[k].hp, body: common(ENEMY_ARMOR[k].body), head: common(ENEMY_ARMOR[k].head),
  })),
];
const targetText = (t) => `${t.name}（${t.name.includes('HP') ? '' : `${t.hp} HP、`}${[t.body, t.head].map((a) => (a ? ARMOR[a].name : null)).filter(Boolean).join('＋') || '沒穿盔甲'}）`;

// ---------- 狀態 ----------
const KEY = 'weaponTuner';
const st = Object.assign({
  slot: '', kind: '', boss: true, draft: true, sort: 'dps', desc: true, sel: 'longsword', cmp: '',
  target: 0, dist: 10, ammo: 'base', aim: true, moving: false, crit: false,
  edits: {}, // { 武器 id: { 路徑: { from, to } } }，存回資料檔之前都留在瀏覽器
}, JSON.parse(localStorage.getItem(KEY) || '{}'));
const remember = () => localStorage.setItem(KEY, JSON.stringify(st));
let drafts = [];

const clone = (o) => JSON.parse(JSON.stringify(o));
/** 把資料檔或草稿的武器攤成 { id, name, base, value, rarity, def, draft, boss } */
const fromItem = (id) => {
  const d = ITEMS[id];
  return { id, name: d.name, base: d.base, value: d.value, rarity: d.rarity, boss: !!d.boss, def: d.weapon };
};
const fromDraft = (d) => ({ ...d, draft: true, def: { ...WEAPON_DEFAULTS, ...d.def } });

function get(w, path) {
  const [g, a, b] = path.split('.');
  if (g === 'c') return w.def.combo[a][b] ?? (b === 'chainAt' ? CHAIN_AT : undefined);
  return g === 'w' ? w.def[a] : w[g];
}
function put(w, path, v) {
  const [g, a, b] = path.split('.');
  if (g === 'c') w.def.combo[a][b] = v;
  else if (g === 'w') w.def[a] = v;
  else w[g] = v;
}
/** 套上未存修改的武器 */
function edited(w) {
  const e = st.edits[w.id];
  if (!e || w.draft) return w;
  const out = { ...w, def: { ...w.def, ...(w.def.combo && { combo: w.def.combo.map((s) => ({ ...s })) }) } };
  for (const [p, c] of Object.entries(e)) put(out, p, c.to);
  return out;
}

const originals = () => [...[...WEAPON_IDS, ...DEV_WEAPON_IDS].map(fromItem), ...drafts.map(fromDraft)];
const situation = () => ({ target: TARGETS[st.target] ?? TARGETS[0], dist: st.dist, aim: st.aim, moving: st.moving, crit: st.crit });

/** 情境選的彈藥：基本是預設彈藥，穿甲、破甲是同類中穿甲不超過 5、6 的最高一種 */
function ammoFor(def) {
  if (!def.ammo) return null;
  const list = AMMO_GROUPS[ITEMS[def.ammo].ammo.group];
  const cap = { ap: 5, breach: 6 }[st.ammo];
  if (!cap) return def.ammo;
  return list.filter((id) => ITEMS[id].ammo.pen <= cap).reduce((a, b) => (ITEMS[b].ammo.pen > ITEMS[a].ammo.pen ? b : a));
}
const toRow = (w) => ({ ...w, slot: w.def.slot, melee: w.def.kind === 'melee', m: metrics(w, situation(), ammoFor(w.def)) });
const cell = (r, key) => (key === 'value' ? r.value : key === 'chance' ? r.m.chance * 100 : r.m[key]);

const visible = (r) => (!st.slot || r.slot === st.slot) && (st.boss || !r.boss) && (st.draft || !r.draft) &&
  (!st.kind || (st.kind === 'ranged' ? !r.melee : r.def.kind === st.kind));
function sorted(rows) {
  const dir = st.desc ? -1 : 1;
  // 算不出來的（打不死）永遠排最後
  return rows.filter(visible).sort((a, b) => {
    if (st.sort === 'name') return a.name.localeCompare(b.name, 'zh-Hant') * -dir;
    const x = cell(a, st.sort), y = cell(b, st.sort);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return Number.isFinite(y) - Number.isFinite(x);
    return (x - y) * dir;
  });
}

let rows = [], before = []; // 修改後、修改前
function recompute() {
  before = originals().map(toRow);
  rows = originals().map((w) => toRow(edited(w)));
}

// ---------- 排名表 ----------
function drawTable() {
  const list = sorted(rows), oldRank = new Map(sorted(before).map((r, i) => [r.id, i]));
  const arrow = (k) => (st.sort === k ? (st.desc ? ' ↓' : ' ↑') : '');
  $('table').tHead.innerHTML = `<tr><th class="l">#</th><th class="l${st.sort === 'name' ? ' on' : ''}" data-k="name">武器${arrow('name')}</th>${
    COLS.map(([k, n]) => `<th data-k="${k}" class="${st.sort === k ? 'on' : ''}">${n}${arrow(k)}</th>`).join('')}</tr>`;
  const max = Object.fromEntries(COLS.map(([k]) => [k, Math.max(...list.map((r) => cell(r, k)).filter(Number.isFinite), 1e-9)]));
  $('table').tBodies[0].innerHTML = list.map((r, i) => {
    const move = (oldRank.get(r.id) ?? i) - i;
    const rank = `${i + 1}${move ? ` <span class="${move > 0 ? 'up' : 'down'}">${move > 0 ? '▲' : '▼'}${Math.abs(move)}</span>` : ''}`;
    const cls = [r.id === st.sel && 'sel', st.edits[r.id] && !r.draft && 'edited'].filter(Boolean).join(' ');
    return `<tr data-id="${esc(r.id)}" class="${cls}"><td class="l">${rank}</td>` +
      `<td class="l"><span class="name" style="color:${RARITY[r.rarity]?.color ?? '#ddd'}">${esc(r.name)}</span>${r.draft ? ' <span class="tag">草稿</span>' : ''}</td>` +
      COLS.map(([k, , d]) => {
        const v = cell(r, k);
        return `<td${k === st.sort ? ` class="meter" style="--p:${Number.isFinite(v) ? (v / max[k]) * 100 : 0}%"` : ''}>${num(v, d)}</td>`;
      }).join('') + '</tr>';
  }).join('');
  const n = Object.values(st.edits).reduce((s, e) => s + Object.keys(e).length, 0);
  $('save').textContent = n ? `存回資料檔（${n} 項）` : '存回資料檔';
  $('save').disabled = $('reset-all').disabled = !n;
}

// ---------- 詳情 ----------
function input(w, orig, path, step) {
  const v = get(w, path), key = path.split('.').pop();
  if (v == null) return '';
  const was = get(orig, path);
  const title = w.draft || v === was ? '' : ` title="原本 ${num(was, 4)}"`;
  return `<input type="number" step="${step}" min="0" value="${num(v, 4)}" data-p="${path}" aria-label="${key}" class="${!w.draft && v !== was ? 'changed' : ''}"${title} />`;
}

function drawDetail() {
  const r = rows.find((x) => x.id === st.sel);
  const box = $('detail');
  if (!r) { box.innerHTML = '<p class="dim">從左邊選一把武器。</p>'; return; }
  const o = before.find((x) => x.id === r.id);
  const other = rows.find((x) => x.id === st.cmp && x.id !== r.id);
  const beat = rows.filter((x) => !x.boss && !x.draft && dominates(x, r)), wins = rows.filter((x) => !x.boss && !x.draft && dominates(r, x));
  const dirty = !r.draft && !!st.edits[r.id];
  const diff = (a, b, dir) => {
    if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) < 0.005) return '';
    return ` <span class="${!dir ? 'dim' : (a - b) * dir > 0 ? 'good' : 'bad'}">${a > b ? '+' : ''}${num(a - b, 2)}</span>`;
  };
  let icon = null;
  try { icon = iconURL(ITEMS[r.id] ? r.id : r.base); } catch (e) { console.warn(e); }
  box.innerHTML = `
    <h2 style="color:${RARITY[r.rarity]?.color ?? '#ddd'}">${esc(r.name)}</h2>
    <div class="dim">${SLOT_NAME[r.slot]}・${KIND_NAME[r.def.kind]}${r.draft ? `・草稿，外觀借用${esc(ITEMS[r.base]?.name ?? '')}` : ''}</div>
    ${r.note ? `<div>${esc(r.note)}</div>` : ''}
    ${icon ? `<img class="icon" src="${icon}" alt="" />` : ''}
    ${beat.length ? `<p class="warn">被${beat.map((x) => esc(x.name)).join('、')}全面壓制：價值不更高，各項也都不輸。</p>` : ''}
    ${wins.length ? `<p class="warn">全面壓制${wins.map((x) => esc(x.name)).join('、')}。</p>` : ''}
    <div class="row">
      <button data-act="copy">複製成草稿</button>
      ${r.draft ? '<button data-act="rename">改名</button><button data-act="delete">刪除草稿</button>' : `<button data-act="reset" ${dirty ? '' : 'disabled'}>還原這把</button>`}
    </div>
    <h3>基本</h3>
    <div class="fields">
      <label>價值 ${input(r, o, 'value', 100)}</label>
      <label>稀有度 <select data-p="rarity" class="${!r.draft && r.rarity !== o.rarity ? 'changed' : ''}">${RARITY.map((x, i) => (x ? `<option value="${i}"${i === r.rarity ? ' selected' : ''}>${i} ${x.name}</option>` : '')).join('')}</select></label>
      ${FIELDS[r.def.kind].filter(([k]) => r.def[k] != null).map(([k, n, s]) => `<label>${n} ${input(r, o, `w.${k}`, s)}</label>`).join('')}
    </div>
    ${r.melee ? `<h3>連段</h3><table class="steps"><tr><th></th>${r.def.combo.map((s) => `<th>${esc(s.name)}</th>`).join('')}</tr>${
      STEP_FIELDS.filter(([k]) => r.def.combo.some((s, i) => get(r, `c.${i}.${k}`) != null)).map(([k, n, s]) =>
        `<tr><td>${n}</td>${r.def.combo.map((_, i) => `<td>${input(r, o, `c.${i}.${k}`, s)}</td>`).join('')}</tr>`).join('')}</table>` : ''}
    <h3>計算結果</h3>
    <label>對照 <select id="cmp"><option value="">不對照</option>${rows.filter((x) => x.id !== r.id).map((x) => `<option value="${esc(x.id)}"${x.id === st.cmp ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <table><tr><th></th><th>目前</th>${dirty ? '<th>修改前（差）</th>' : ''}${other ? `<th>${esc(other.name)}（差）</th>` : ''}</tr>
      ${COLS.map(([k, n, d, dir]) => `<tr><td>${n}</td><td>${num(cell(r, k), d)}</td>${
        dirty ? `<td>${num(cell(o, k), d)}${diff(cell(r, k), cell(o, k), dir)}</td>` : ''}${
        other ? `<td>${num(cell(other, k), d)}${diff(cell(r, k), cell(other, k), dir)}</td>` : ''}</tr>`).join('')}
      ${r.melee ? `<tr><td>第一段背刺</td><td>${num(r.m.backstab, 0)}</td></tr>` : ''}
    </table>`;
}

function refresh(detail = true) {
  recompute();
  drawTable();
  if (detail) drawDetail();
  remember();
}

// ---------- 修改 ----------
let msgT;
function say(text, bad = false) {
  $('msg').textContent = text;
  $('msg').className = bad ? 'bad' : '';
  clearTimeout(msgT);
  if (!bad) msgT = setTimeout(() => { $('msg').textContent = ''; }, 4000);
}
async function post(url, body) {
  const res = await (await fetch(url, body && { method: 'POST', body: JSON.stringify(body) })).json();
  if (!res.ok) throw new Error(res.error);
  return res;
}
const saveDrafts = () => post('/__weapons/drafts', { drafts }).catch((e) => say(`草稿沒存成功：${e.message}`, true));

function change(path, v) {
  const key = path.split('.').pop();
  if (!Number.isFinite(v) || v < 0 || (POSITIVE.has(key) && v <= 0)) { say('這個欄位要填大於 0 的數字', true); drawDetail(); return; }
  if (INT.has(key)) v = Math.max(key === 'pen' ? 0 : 1, Math.round(v));
  const d = drafts.find((x) => x.id === st.sel);
  if (d) { put(d, path, v); saveDrafts(); } else {
    const from = get(fromItem(st.sel), path);
    const e = (st.edits[st.sel] ??= {});
    if (v === from) delete e[path]; else e[path] = { from, to: v };
    if (!Object.keys(e).length) delete st.edits[st.sel];
  }
  say('');
  refresh();
}

$('detail').addEventListener('change', (e) => {
  if (e.target.id === 'cmp') { st.cmp = e.target.value; refresh(); return; }
  const path = e.target.dataset.p;
  if (!path) return;
  change(path, e.target.value === '' ? NaN : +e.target.value);
  $('detail').querySelector(`[data-p="${path}"]`)?.focus(); // 重畫後把焦點放回去，才能繼續按上下鍵
});
$('detail').addEventListener('click', (e) => {
  const act = e.target.dataset.act;
  if (!act) return;
  const r = rows.find((x) => x.id === st.sel);
  if (act === 'reset') delete st.edits[r.id];
  if (act === 'copy') {
    const name = prompt('草稿名稱', `${r.name}（改）`);
    if (!name) return;
    const { name: _, ...def } = r.def;
    if (def.combo) def.combo = def.combo.map((s) => Object.fromEntries(['name', ...STEP_FIELDS.map((f) => f[0]), 'pierce', 'heavy', 'bleed'].filter((k) => s[k] != null).map((k) => [k, s[k]])));
    const id = `draft_${Date.now().toString(36)}`;
    drafts.push(clone({ id, name, base: ITEMS[r.id] ? r.id : r.base, value: r.value, rarity: r.rarity, note: r.note, def }));
    st.sel = id;
    st.draft = $('f-draft').checked = true;
    saveDrafts();
  }
  const d = drafts.find((x) => x.id === r.id);
  if (act === 'rename') {
    const name = prompt('草稿名稱', d.name);
    if (!name) return;
    d.name = name;
    saveDrafts();
  }
  if (act === 'delete') {
    if (!confirm(`刪除草稿「${d.name}」？`)) return;
    drafts = drafts.filter((x) => x !== d);
    st.sel = d.base;
    saveDrafts();
  }
  refresh();
});

$('table').addEventListener('click', (e) => {
  const th = e.target.closest('th'), tr = e.target.closest('tbody tr');
  if (th?.dataset.k) {
    const k = th.dataset.k;
    // 第一次點：好的排前面
    if (st.sort === k) st.desc = !st.desc;
    else { st.sort = k; st.desc = k === 'name' || (COLS.find((c) => c[0] === k)[3] >= 0); }
    refresh(false);
  } else if (tr) { st.sel = tr.dataset.id; refresh(); $('detail').scrollTop = 0; }
});

$('reset-all').addEventListener('click', () => {
  if (confirm('放棄所有還沒存的修改？')) { st.edits = {}; refresh(); }
});
$('save').addEventListener('click', async () => {
  const changes = Object.entries(st.edits).flatMap(([id, e]) => Object.entries(e).map(([path, c]) => ({ id, path, ...c })));
  $('save').disabled = true;
  try {
    await post('/__weapons/save', { changes });
    st.edits = {};
    remember();
    location.reload(); // 重新讀資料檔，確認存進去的就是畫面上的
  } catch (e) {
    say(`沒有存檔：${e.message}`, true);
    drawTable();
  }
});

// ---------- 篩選與情境 ----------
$('s-target').innerHTML = TARGETS.map((t, i) => `<option value="${i}">${esc(targetText(t))}</option>`).join('');
for (const [id, key] of [['f-slot', 'slot'], ['f-kind', 'kind'], ['f-boss', 'boss'], ['f-draft', 'draft'], ['s-target', 'target'],
  ['s-dist', 'dist'], ['s-ammo', 'ammo'], ['s-aim', 'aim'], ['s-moving', 'moving'], ['s-crit', 'crit']]) {
  const el = $(id), check = el.type === 'checkbox';
  if (check) el.checked = st[key]; else el.value = st[key];
  el.addEventListener('change', () => {
    st[key] = check ? el.checked : key === 'dist' ? Math.min(100, Math.max(1, +el.value || 1)) : key === 'target' ? +el.value : el.value;
    if (key === 'dist') el.value = st.dist;
    refresh();
  });
}

// 資料檔在別處改過的話，舊的修改對不上：丟掉並說明
let stale = 0;
for (const [id, e] of Object.entries(st.edits)) {
  for (const [p, c] of Object.entries(e)) {
    if (!ITEMS[id]?.weapon || get(fromItem(id), p) !== c.from) { delete e[p]; stale++; }
  }
  if (!Object.keys(e).length) delete st.edits[id];
}
try { drafts = (await post('/__weapons/drafts')).drafts; } catch (e) { say(`讀不到草稿：${e.message}`, true); }
refresh();
if (stale) say(`資料檔已在別處改過，丟掉 ${stale} 項對不上的修改`, true);
window.__weapons = { st, rows: () => rows };
