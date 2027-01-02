import { fromStash } from '../data/quests.js';
import { ITEMS } from '../data/items.js';
import { MODE_HINT, objText } from '../game/quests.js';

const TYPES = [
  ['pay', '付錢'],
  ['handover', '上交物品'],
  ['retrieve', '帶出道具'],
  ['custom', '改裝武器'],
  ['take', '拿取道具'],
  ['talk', '對話'],
  ['visit', '到達地點'],
  ['plant', '安裝物品'],
  ['kill', '擊殺'],
  ['operation', '特殊行動'],
];

const completed = ({ o, cur, need }) => cur >= need && o.mode !== 'raid';
/** 「1／2 已達成」，全部達成時是綠色 */
const tally = (objectives) => {
  const done = objectives.filter(completed).length;
  return `<span class="${done === objectives.length ? 'raid-quest-done' : 'dim'}">${done}／${objectives.length} 已達成</span>`;
};
const EMPTY = '<p class="dim">這張地圖沒有進行中的任務。</p>';

function objectiveRow({ o, cur, need, here, geared, stored, carried }, title) {
  const pending = cur >= need && o.mode === 'raid';
  const location = fromStash(o) && (o.type === 'handover' || stored || carried) ? `倉庫 ${stored} 個・身上 ${carried} 個（${ITEMS[o.item].quest ? '撤離後就能交付' : '上交時從倉庫扣除'}）`
    : o.type === 'pay' ? '回倉庫後支付' : o.type === 'custom' ? '上交時從倉庫扣除'
    : geared ? '這局帶了裝備進場，不算'
    : here === false ? '目標位於其他地圖' : '';
  const hint = [location, MODE_HINT[o.mode]].filter(Boolean).join('。');
  return `<li class="${completed({ o, cur, need }) ? 'ok' : ''}">
    <span>${title ? `<span class="q-hint">${title}</span>` : ''}${objText(o)}
      ${hint ? `<span class="q-hint">${hint}</span>` : ''}
    </span>
    <b>${o.type === 'pay' ? '' : `${cur}/${need}`}${pending ? '<span class="raid-quest-pending">待撤離</span>' : ''}</b>
  </li>`;
}

/** 戰局背包旁的任務與目標統計 */
/** 主線任務名稱後面的標籤，支線沒有 */
export const mainTag = (q) => (q.side ? '' : '<em class="q-main">主線任務</em>');

export class RaidQuestPanel {
  constructor(el) {
    this.el = el;
    this.list = el.querySelector('#inv-quest-list');
    this.stats = el.querySelector('#inv-quest-stats');
    this.fold = el.querySelector('#inv-quest-fold');
    this.tabs = el.querySelectorAll('[data-quest-tab]');
    el.addEventListener('click', (e) => {
      const tab = e.target.closest('[data-quest-tab]');
      if (tab) this.select(tab.dataset.questTab);
      const fold = e.target.closest('[data-quest-fold]');
      if (fold) this.list.querySelectorAll('details').forEach((entry) => { entry.open = fold.dataset.questFold === 'open'; });
    });
  }

  open(show) {
    this.el.classList.toggle('hidden', !show);
    if (!show) return;
    this.list.querySelectorAll('details[open]').forEach((entry) => { entry.open = false; });
    this.list.scrollTop = this.stats.scrollTop = 0;
    this.select('list');
  }

  select(page) {
    this.tabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.questTab === page)));
    this.list.classList.toggle('hidden', page !== 'list');
    this.stats.classList.toggle('hidden', page !== 'stats');
    this.fold.classList.toggle('hidden', page !== 'list' || !this.list.querySelector('details'));
  }

  render(tracker) {
    if (this.el.classList.contains('hidden')) return;
    const groups = tracker?.inventoryGroups() ?? [];
    const list = groups.map(({ q, objectives }) => `
      <details data-quest-id="${q.id}">
        <summary>${q.title}${mainTag(q)}${tally(objectives)}</summary>
        <ul class="q-objs">${objectives.map((o) => objectiveRow(o)).join('')}</ul>
      </details>
    `).join('') || EMPTY;
    if (list !== this.listMarkup) {
      const expanded = new Set(Array.from(this.list.querySelectorAll('details[open]'), (entry) => entry.dataset.questId));
      this.list.innerHTML = list;
      this.list.querySelectorAll('details').forEach((entry) => { entry.open = expanded.has(entry.dataset.questId); });
      this.listMarkup = list;
    }

    const all = groups.flatMap(({ q, objectives }) => objectives.map((o) => ({ ...o, title: q.title })));
    const stats = all.length ? `
      <p class="raid-quest-total">全部目標 ${tally(all)}</p>
      ${TYPES.map(([type, label]) => {
        const rows = all.filter(({ o }) => o.type === type);
        if (!rows.length) return '';
        return `<section class="raid-quest-category">
          <h3>${label}${tally(rows)}</h3>
          <ul class="q-objs">${rows.map((row) => objectiveRow(row, row.title)).join('')}</ul>
        </section>`;
      }).join('')}
    ` : EMPTY;
    if (stats !== this.statsMarkup) {
      this.stats.innerHTML = stats;
      this.statsMarkup = stats;
    }
    this.fold.classList.toggle('hidden', this.list.classList.contains('hidden') || !groups.length);
  }
}
