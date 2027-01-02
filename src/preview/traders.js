import { TRADERS, TRADER, TRUST_STEPS, TRUST_MAPS, traderStock, goodsLevel, stockLimit, buyPrice, barterOf } from '../data/traders.js';
import { ITEMS, CAT_NAME, CAT_ORDER, RARITY, rarityOf } from '../data/items.js';
import { MARKET_SLOTS, MARKET_TRADER } from '../data/blackMarket.js';
import { mapInfo } from '../data/map.js';
import { QUESTS } from '../data/quests.js';
import { marketStock } from '../core/blackMarket.js';
import { iconURL } from '../ui/itemIcons.js';

/**
 * 商人商品表（/traders.html，只在開發時用，唯讀）：每位商人的貨依信任等級與任務解鎖分組，標出價格、每局限量與以物易物的材料；賽伊下面另外列出黑市的貨池。
 * 內容直接讀遊戲資料，改了 traders.js 會自動重新整理；選中的商人記在網址的 # 後面。
 */
const SLOT_NAME = { material: '設施材料', mod: '配件', gear: '裝備', supply: '彈藥與藥水', fine: '名匠裝備' };
const $ = (id) => document.getElementById(id);
const money = (n) => `$${n.toLocaleString()}`;
const icon = (id) => `<img src="${iconURL({ id }) ?? ''}" alt="">`;
/** 目前所有任務加起來能拿到多少信任 */
const maxTrust = (tid) => QUESTS.reduce((n, q) => n + (q.trader === tid ? q.rewards?.trust ?? 0 : 0), 0);

function itemHTML(tid, s, byQuest) {
  const d = ITEMS[s.id], swap = s.market ? null : barterOf(tid, s.id), limit = s.market ? Infinity : stockLimit(s.id, tid);
  const quest = byQuest && QUESTS.find((q) => q.rewards?.goods?.includes(s.id));
  const from = quest ? `<div class="from">${TRADER[quest.trader].person}「${quest.title}」</div>` : '<div class="warn">還沒有任務會開放</div>';
  const needs = swap?.map(([id, n]) => `<div>${icon(id)}<span>${ITEMS[id].name}</span><b>×${n}</b></div>`).join('');
  return `<div class="it${swap ? ' swap' : ''}" style="--c:${RARITY[rarityOf(d)]?.color ?? '#999'}">${icon(s.id)}
    <div class="nm">${d.name}${s.qty > 1 ? ` ×${s.qty}` : ''}</div>
    <div class="row">${swap ? '<span class="tag">⇄ 交換</span>' : `<span class="price">${money(buyPrice(s))}</span>`}${limit === Infinity ? '' : `<span class="left">每局 ${limit}</span>`}</div>
    ${byQuest ? from : ''}${swap ? `<div class="needs">${needs}</div>` : ''}</div>`;
}

/** 一個信任等級（或任務解鎖）的商品，依種類分列；以物易物排前面，其他由便宜到貴 */
function groupHTML(tid, { title, sub, warn = '', goods, byQuest = false }) {
  const cats = [...new Set(goods.map((s) => ITEMS[s.id].cat))].sort((a, b) => CAT_ORDER[a] - CAT_ORDER[b]);
  const rows = cats.map((cat) => {
    const list = goods.filter((s) => ITEMS[s.id].cat === cat)
      .sort((a, b) => !!barterOf(tid, b.id) - !!barterOf(tid, a.id) || buyPrice(a) - buyPrice(b));
    return `<div class="cat"><span>${CAT_NAME[cat]}</span><div class="items">${list.map((s) => itemHTML(tid, s, byQuest)).join('')}</div></div>`;
  }).join('');
  return `<section class="lv${byQuest ? ' quest' : ''}"><aside><b>${title}</b><span>${sub}</span><span>${goods.length} 種</span>${warn ? `<span class="warn">${warn}</span>` : ''}</aside>
    <div class="cats">${rows || '<p>沒有商品</p>'}</div></section>`;
}

function render() {
  const t = TRADER[location.hash.slice(1)] ?? TRADERS[0], stock = traderStock(t.id), max = maxTrust(t.id);
  $('tabs').innerHTML = TRADERS.map((x) => `<button data-id="${x.id}" class="${x === t ? 'on' : ''}">${icon(x.icon)}${x.person}</button>`).join('');
  const levels = TRUST_STEPS.map((need, i) => groupHTML(t.id, {
    title: `信任 ${i + 1} 級`, sub: need ? `需要 ${need}${TRUST_MAPS[i + 1] ? `，並開放${mapInfo(TRUST_MAPS[i + 1]).name}` : ''}` : '一開始就有', warn: need > max ? '目前任務給的信任不夠' : '',
    goods: stock.filter((s) => goodsLevel(s.id, t.id) === i + 1),
  }));
  $('main').innerHTML = `<p class="who"><b>${t.person}</b>${t.name}。目前的任務最多給 ${max} 信任。</p>${levels.join('')}`
    + groupHTML(t.id, { title: '任務解鎖', sub: '不看信任等級', goods: stock.filter((s) => goodsLevel(s.id, t.id) == null), byQuest: true })
    + (t.id === MARKET_TRADER ? Object.entries(MARKET_SLOTS).map(([slot, { n, mul, pool }]) => groupHTML('', {
      title: `黑市・${SLOT_NAME[slot]}`, sub: `每批 ${n} 件，價值的 ${mul} 倍`,
      goods: pool.map(([id]) => marketStock({ slot, id })),
    })).join('') : '');
}

$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-id]');
  if (b) location.hash = b.dataset.id;
});
addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
render();
