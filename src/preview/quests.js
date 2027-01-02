import { QUESTS, QUEST, requiresOf } from '../data/quests.js';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { OPERATION } from '../data/operations.js';
import { TRADERS, TRADER, TRUST_STEPS, QUEST_GOODS, FIRST_TRADER } from '../data/traders.js';
import { ITEMS, BOSS_NAMES } from '../data/items.js';
import { BOSS_SPAWNS } from '../data/bossSpawns.js';
import { DEPLOY_MAPS, DEFAULT_MAP, mapInfo } from '../data/map.js';
import { orderText } from '../data/customOrders.js';
import { objText, MODE_HINT } from '../game/quests.js';
import { iconURL } from '../ui/itemIcons.js';

/**
 * 任務線檢視（/quests.html，只在開發時用，唯讀）：
 *  - 流程圖：一欄是一步（前置任務的層數），一條橫帶是一位商人，連線是前置關係
 *  - 清單：所有任務的目標、報酬與信任
 *  - 右側：選中任務的劇情、目標、報酬、台詞，以及沿著前置任務做到這裡的累計
 *  - 地點篩選：清單只留符合的任務，流程圖把其他任務變淡（保留順序）
 * 內容直接讀遊戲資料，改了 quests.js 會自動重新整理；檢視、選中的任務與地點記在網址的 # 後面。
 */
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = (n) => `$${n.toLocaleString()}`;
const sum = (list, f) => list.reduce((n, x) => n + (f(x) || 0), 0);

// ---------- 任務關係 ----------
const problems = [];
/** 從第一個任務到 q 的前置任務（含 q） */
function chainOf(q) {
  const chain = [], path = [];
  const add = (x) => {
    if (path.includes(x)) { problems.push(`「${q.title}」的前置任務繞成一圈`); return; }
    if (chain.includes(x)) return;
    path.push(x);
    for (const id of requiresOf(x)) {
      if (QUEST[id]) add(QUEST[id]);
      else if (x === q) problems.push(`「${x.title}」的前置任務 ${id} 不存在`);
    }
    path.pop();
    chain.push(x);
  };
  add(q);
  return chain;
}
const CHAIN = Object.fromEntries(QUESTS.map((q) => [q.id, chainOf(q)]));
/** 第幾步：有好幾個前置時算最長的那條 */
const STEP = {};
for (const q of Object.values(CHAIN).flat()) STEP[q.id] ??= 1 + Math.max(0, ...requiresOf(q).map((id) => STEP[id] ?? 0));
const stepOf = (q) => STEP[q.id];
const nextOf = (q) => QUESTS.filter((x) => requiresOf(x).includes(q.id));
const levelOf = (trust) => TRUST_STEPS.filter((n) => trust >= n).length;
const lineTag = (q) => `<span class="tag ${q.side ? '' : 'main'}">${q.side ? '支線' : '主線'}</span>`;
/** 依步驟排序，同一步主線在前 */
const ORDERED = [...QUESTS].sort((a, b) => stepOf(a) - stepOf(b) || !!a.side - !!b.side);

// ---------- 地點 ----------
const ANY = 'any', HOME = 'home'; // 地圖以外的分類：任何地圖都能做、不用出戰
const placeName = (id) => (id === ANY ? '不限地圖' : id === HOME ? '不用出戰' : mapInfo(id).name);
/** Boss 正式出現的地圖（只在模擬器出現的點不算） */
const bossMaps = (boss) => [...new Set((BOSS_SPAWNS[boss] || []).filter((s) => !s.simulationOnly).map((s) => s.map))];
/** 目標在哪些地圖進行：目標寫的地圖 → 特殊行動的地圖 → Boss 出現的地圖；上交物品沒有地點 */
function goalMaps(o) {
  if (o.type === 'handover' || o.type === 'pay') return [];
  if (o.map) return [o.map];
  if (o.type === 'operation') return [OPERATION[o.op].map];
  const maps = o.target?.boss ? bossMaps(o.target.boss) : [];
  return maps.length ? maps : [ANY];
}
/** 任務牽涉的地點；只有上交物品的任務是「不用出戰」 */
export function placesOf(q) {
  const places = [...new Set(q.objectives.flatMap(goalMaps))];
  return places.length ? places : [HOME];
}
const PLACES = Object.fromEntries(QUESTS.map((q) => [q.id, placesOf(q)]));
const matches = (q) => !state.place || PLACES[q.id].includes(state.place);
const PLACE_IDS = [...new Set([...DEPLOY_MAPS.map((m) => m.id), ...Object.values(PLACES).flat().filter((id) => id !== ANY && id !== HOME), ANY, HOME])];

function renderPlaces() {
  $('place').innerHTML = `<option value="">全部（${QUESTS.length}）</option>${PLACE_IDS.map((id) =>
    `<option value="${id}">${esc(placeName(id))}（${QUESTS.filter((q) => PLACES[q.id].includes(id)).length}）</option>`).join('')}`;
}

// ---------- 報酬 ----------
const itemsValue = (list = []) => sum(list, ([id, n]) => ITEMS[id].value * n);
function itemHTML([id, n]) {
  const url = iconURL(id);
  return `<span class="it">${url ? `<img src="${url}" alt="">` : ''}${esc(ITEMS[id].name)} ×${n}</span>`;
}
const opensOf = ({ meets = [], maps = [], goods = [] }) => [
  ...meets.map((id) => `認識商人：${TRADER[id].person}`),
  ...maps.map((id) => `開放地圖：${mapInfo(id).name}`),
  ...goods.map((id) => `開放購買：${ITEMS[id].name}`),
];
function rewardHTML(q) {
  const rw = q.rewards || {};
  return `<span class="rw">${[
    rw.money && `<span class="money">${money(rw.money)}</span>`,
    rw.trust && `<span class="trust">${TRADER[q.trader].person}信任 +${rw.trust}</span>`,
    ...(rw.items || []).map(itemHTML),
    ...opensOf(rw).map((t) => `<span class="open">${esc(t)}</span>`),
  ].filter(Boolean).join('')}</span>`;
}

// ---------- 流程圖 ----------
const lanes = TRADERS.map((t) => ({ t, list: ORDERED.filter((q) => q.trader === t.id) })).filter((l) => l.list.length);

function renderFlow() {
  const steps = Math.max(...QUESTS.map(stepOf));
  let html = '<svg id="lines"></svg><div class="corner"></div>';
  for (let i = 1; i <= steps; i++) html += `<div class="step" style="grid-column:${i + 1}">第 ${i} 步</div>`;
  let row = 2;
  lanes.forEach(({ t, list }, n) => {
    const used = {}; // 步驟 → 這條橫帶裡已經放了幾張
    const cards = list.map((q) => {
      const step = stepOf(q);
      const at = (used[step] = (used[step] ?? -1) + 1);
      return `<button class="card ${q.side ? '' : 'main'}" data-quest="${q.id}" style="grid-column:${step + 1};grid-row:${row + at}">
        ${lineTag(q)}<h2>${esc(q.title)}</h2>
        <span class="goals">${q.objectives.map(shortGoal).join('、')}</span>${rewardHTML(q)}</button>`;
    }).join('');
    const span = Math.max(...Object.values(used)) + 1;
    const trust = sum(list, (q) => q.rewards?.trust);
    html += `<div class="lane ${n % 2 ? 'alt' : ''}" style="grid-row:${row}/span ${span}"></div>
      <div class="who" style="grid-row:${row}/span ${span}"><b>${t.person}</b><span class="dim">${t.name}<br>${list.length} 個任務<br>全做完信任 ${trust}<br>（${levelOf(trust)} 級）</span></div>${cards}`;
    row += span;
  });
  $('flow').style.gridTemplateColumns = `118px repeat(${steps}, 196px)`;
  $('flow').innerHTML = html;
}

/** 卡片上的目標短句 */
function shortGoal(o) {
  switch (o.type) {
    case 'handover': return `上交${ITEMS[o.item].name} ×${o.count}`;
    case 'retrieve': return `帶出${ITEMS[o.item].name}`;
    case 'custom': return `改${orderText(o)}`;
    case 'take': return `拿到${ITEMS[o.item].name}`;
    case 'talk': return `和${o.who ?? QUEST_NPCS[o.npc].name}說話`;
    case 'visit': return `到${o.label}`;
    case 'plant': return `${o.verb ?? '安裝'}${ITEMS[o.item].name}`;
    case 'transit': return `搭「${o.exit}」到${placeName(o.to)}`;
    case 'operation': return `特殊行動「${OPERATION[o.op].name}」`;
    default: return objText(o);
  }
}

/** 前置關係的連線；選中任務的前置鏈畫亮 */
function drawLines() {
  const flow = $('flow'), svg = $('lines');
  svg.setAttribute('width', flow.scrollWidth);
  svg.setAttribute('height', flow.scrollHeight);
  const card = (id) => flow.querySelector(`[data-quest="${id}"]`);
  const hot = new Set(CHAIN[state.id].map((q) => q.id));
  svg.innerHTML = QUESTS.flatMap((q) => requiresOf(q).filter((id) => QUEST[id]).map((from) => ({ q, from })))
    .sort(({ q: a }, { q: b }) => hot.has(a.id) - hot.has(b.id) || !!b.side - !!a.side) // 亮的、主線畫在上面
    .map(({ q, from }) => {
      const a = card(from), b = card(q.id);
      const x1 = a.offsetLeft + a.offsetWidth, y1 = a.offsetTop + 22, x2 = b.offsetLeft, y2 = b.offsetTop + 22, mid = (x1 + x2) / 2;
      return `<path class="${q.side ? '' : 'main'} ${hot.has(q.id) ? 'hot' : ''}" d="M${x1} ${y1}H${mid}V${y2}H${x2}M${x2 - 6} ${y2 - 5}L${x2 - 1} ${y2}L${x2 - 6} ${y2 + 5}"/>`;
    }).join('');
}

// ---------- 清單 ----------
function renderList() {
  $('list').innerHTML = `<table><thead><tr><th>步驟</th><th>任務</th><th>委託人</th><th>前置</th><th>地點</th><th>目標</th><th class="r">金錢</th><th class="r">信任</th><th>物品與開放</th></tr></thead><tbody>${
    ORDERED.map((q) => {
      const rw = q.rewards || {};
      return `<tr data-quest="${q.id}"><td class="nw">${stepOf(q)} ${lineTag(q)}</td><td class="nw"><button class="link" data-quest="${q.id}">${esc(q.title)}</button></td><td class="nw">${TRADER[q.trader].person}</td>
        <td class="nw">${requiresOf(q).map((id) => esc(QUEST[id]?.title ?? id)).join('<br>') || '—'}</td><td class="nw">${PLACES[q.id].map((id) => esc(placeName(id))).join('<br>')}</td><td><ul>${q.objectives.map((o) => `<li>${esc(objText(o))}</li>`).join('')}</ul></td>
        <td class="r money">${rw.money ? money(rw.money) : '—'}</td><td class="r trust">${rw.trust ? `+${rw.trust}` : '—'}</td>
        <td><span class="rw">${(rw.items || []).map(itemHTML).join('')}${opensOf(rw).map((t) => `<span class="open">${esc(t)}</span>`).join('')}</span></td></tr>`;
    }).join('')}</tbody></table><p id="empty" class="dim">這個地點還沒有任務。</p>`;
}

// ---------- 詳情 ----------
const mapLink = (map, x, y, text) => `<a href="/maps.html?map=${map}&at=${Math.round(x)},${Math.round(y)}" target="_blank">${esc(text)}</a>`;
const questLinks = (list) => list.map((q) => `<button class="link" data-quest="${q.id}">${esc(q.title)}</button>`).join('、');
const lines = (list) => list.map((l) => `<p>${esc(l)}</p>`).join('');

function goalHTML(q, o) {
  const extra = [];
  if (o.after != null) extra.push(`完成「${esc(shortGoal(q.objectives[o.after]))}」後開放`);
  if (MODE_HINT[o.mode]) extra.push(MODE_HINT[o.mode]);
  if (o.spots) extra.push(`隨機出現在 ${o.spots.length} 個候選點之一：${o.spots.map(([x, y]) => mapLink(o.map, x, y, `${x},${y}`)).join(' ')}`);
  else if (o.x != null) extra.push(mapLink(o.map, o.x, o.y, '在地圖上看位置'));
  if (o.target?.boss && !o.map) extra.push(`出現地點：${bossMaps(o.target.boss).map((id) => mapInfo(id).name).join('、') || '還沒有正式出現點'}`);
  if (o.type === 'operation') {
    const op = OPERATION[o.op];
    extra.push(op.brief, mapLink(op.map, op.trigger.x, op.trigger.y, `觸發點：${op.trigger.label}`));
    for (const s of op.stages) if (s.boss) extra.push(`Boss：${BOSS_NAMES[s.boss]}`);
  }
  const talk = o.lines ? `<details><summary>${esc(QUEST_NPCS[o.npc].name)}的台詞</summary>${lines(o.lines)}</details>` : '';
  return `<li>${esc(objText(o))}${extra.map((t) => `<div class="dim">${t}</div>`).join('')}${talk}</li>`;
}

function renderDetail(q) {
  const t = TRADER[q.trader], chain = CHAIN[q.id], rw = q.rewards || {}, next = nextOf(q);
  const people = TRADERS.map((p) => [p.person, sum(chain.filter((x) => x.trader === p.id), (x) => x.rewards?.trust)]).filter(([, n]) => n);
  $('detail').innerHTML = `
    ${lineTag(q)} <span class="dim">第 ${stepOf(q)} 步・${t.person}（${t.name}）</span>
    <h2>${esc(q.title)}</h2>
    <h3>順序</h3>
    <p>前置：${requiresOf(q).map((id) => (QUEST[id] ? questLinks([QUEST[id]]) : `<span class="bad">${esc(id)}（不存在）</span>`)).join('、') || '無，一開始就能接'}</p>
    <p>接著開放：${next.length ? questLinks(next) : '沒有後續任務'}</p>
    <h3>目標</h3><ul>${q.objectives.map((o) => goalHTML(q, o)).join('')}</ul>
    ${q.give ? `<h3>接受時寄出的任務物品</h3><div class="rw">${q.give.map(itemHTML).join('')}</div>` : ''}
    <h3>報酬</h3>${rewardHTML(q)}
    ${rw.items ? `<p class="dim">物品價值共 ${money(itemsValue(rw.items))}</p>` : ''}
    <h3>做到這裡的累計（只算必經的 ${chain.length} 個任務）</h3>
    <p><span class="money">${money(sum(chain, (x) => x.rewards?.money))}</span>，物品價值 ${money(sum(chain, (x) => itemsValue(x.rewards?.items)))}</p>
    <p class="trust">${people.map(([name, n]) => `${name}信任 ${n}（${levelOf(n)} 級）`).join('<br>')}</p>
    <h3>劇情</h3>${lines(q.story)}
    <h3>接受時</h3>${lines(q.accept)}
    <h3>交付時</h3>${lines(q.complete)}
    <p class="dim">任務 id：${q.id}</p>`;
}

// ---------- 還沒接上任務的內容 ----------
function renderNotes() {
  const given = (key) => new Set(QUESTS.flatMap((q) => q.rewards?.[key] || []));
  const met = given('meets'), maps = given('maps'), goods = given('goods');
  const rows = [
    ['還沒有任務的商人', TRADERS.filter((t) => !QUESTS.some((q) => q.trader === t.id)).map((t) => t.person)],
    ['沒有任務會介紹的商人', TRADERS.filter((t) => t.id !== FIRST_TRADER && !met.has(t.id)).map((t) => t.person)],
    ['沒有任務會開放的地圖', DEPLOY_MAPS.filter((m) => m.id !== DEFAULT_MAP && !maps.has(m.id)).map((m) => m.name)],
    ['沒有任務會開放的任務限定貨品', QUEST_GOODS.filter((id) => !goods.has(id)).map((id) => ITEMS[id].name)],
  ].filter(([, list]) => list.length);
  $('notes').innerHTML = `${problems.length ? `<b class="bad">資料錯誤</b><ul class="bad">${[...new Set(problems)].map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
    ${rows.length ? `<b>還沒接上任務線的內容</b><ul>${rows.map(([name, list]) => `<li>${name}：${list.map(esc).join('、')}</li>`).join('')}</ul>` : ''}`;
}

// ---------- 狀態：#檢視/任務 id/地點 ----------
const state = { view: 'flow', id: ORDERED[0].id, place: '' };
function readHash() {
  const [view, id, place] = location.hash.slice(1).split('/');
  if (view === 'flow' || view === 'list') state.view = view;
  if (Object.hasOwn(QUEST, id ?? '')) state.id = id;
  state.place = PLACE_IDS.includes(place) ? place : '';
}
const writeHash = () => history.replaceState(null, '', `#${state.view}/${state.id}${state.place ? `/${state.place}` : ''}`);
function refresh() {
  $('place').value = state.place;
  $('empty').hidden = QUESTS.some(matches);
  $('flow').hidden = state.view !== 'flow';
  $('list').hidden = state.view !== 'list';
  for (const b of document.querySelectorAll('[data-view]')) {
    b.classList.toggle('on', b.dataset.view === state.view);
    b.setAttribute('aria-pressed', b.dataset.view === state.view);
  }
  const chain = new Set(CHAIN[state.id].map((q) => q.id));
  for (const el of document.querySelectorAll('.card, tr[data-quest]')) {
    el.classList.toggle('sel', el.dataset.quest === state.id);
    el.classList.toggle('chain', chain.has(el.dataset.quest));
    const hit = matches(QUEST[el.dataset.quest]);
    if (el.matches('tr')) el.hidden = !hit;
    else el.classList.toggle('off', !hit);
  }
  if (state.view === 'flow') drawLines();
  renderDetail(QUEST[state.id]);
}
document.addEventListener('click', (e) => {
  const view = e.target.closest('[data-view]')?.dataset.view, id = e.target.closest('[data-quest]')?.dataset.quest;
  const fromDetail = !!e.target.closest('#detail'); // refresh() 會重畫詳情，要先記下來
  if (!view && !id) return;
  if (view) state.view = view;
  if (id) state.id = id;
  writeHash();
  refresh();
  $('detail').scrollTop = 0;
  // 從詳情點前置或後續任務時，把它捲進畫面
  if (id && fromDetail) document.querySelector(state.view === 'flow' ? '.card.sel' : 'tr.sel').scrollIntoView({ block: 'nearest', inline: 'center' });
});
$('place').addEventListener('change', (e) => {
  state.place = e.target.value;
  // 選中的任務被篩掉時，改選第一個符合的
  const first = ORDERED.find(matches);
  if (first && !matches(QUEST[state.id])) state.id = first.id;
  writeHash();
  refresh();
  $('detail').scrollTop = 0;
  document.querySelector(state.view === 'flow' ? '.card.sel' : 'tr.sel').scrollIntoView({ block: 'nearest', inline: 'nearest' });
});
window.addEventListener('hashchange', () => { readHash(); refresh(); });

renderPlaces();
readHash();
renderFlow();
renderList();
renderNotes();
const mains = QUESTS.filter((q) => !q.side).length;
$('total').textContent = `主線 ${mains}、支線 ${QUESTS.length - mains}；全部做完 ${money(sum(QUESTS, (q) => q.rewards?.money))}，物品價值 ${money(sum(QUESTS, (q) => itemsValue(q.rewards?.items)))}`;
refresh();
new ResizeObserver(() => { if (state.view === 'flow') drawLines(); }).observe($('flow')); // 圖示載入後卡片會變高
