import { ACHIEVEMENTS, ACHIEVEMENT_GROUPS, TIER_NAMES } from '../data/achievements.js';
import { countOf, recordLevels, totalLevels } from '../core/achievements.js';
import { SLOTS, peekSlot, slotInfo } from '../core/save.js';
import { fmt } from '../core/util.js';
import { questToast } from './questToast.js';

const $ = (id) => document.getElementById(id);
const UNIT = {
  km: (n) => `${n < 10000 ? Math.floor(n / 100) / 10 : fmt(Math.floor(n / 1000))} 公里`,
  money: (n) => `$${fmt(Math.floor(n))}`,
};
const amount = (a, n) => (UNIT[a.unit] ?? ((v) => `${fmt(Math.floor(v))} 次`))(n);
const doneIn = (levels) => ACHIEVEMENTS.filter((a) => levels[a.id]).length;
const ratio = (levels) => `${doneIn(levels)}／${ACHIEVEMENTS.length}`;
/** 標記的顏色：1～3 是銅銀金，單次成就達成就是金色 */
export const tierColor = (a, level) => (level && !a.tiers ? 3 : level);

let best = {}; // 每個成就在所有存檔裡最高的累積數字，總成就的進度用

/** 把每個存檔拿過的成就併進總成就（更新前就有的存檔、剛匯入的存檔），並找出最高的進度 */
export function collectTotal() {
  best = {};
  for (const n of SLOTS) {
    const info = slotInfo(n), save = info && !info.broken && peekSlot(n);
    if (!save) continue;
    recordLevels(save);
    for (const a of ACHIEVEMENTS) best[a.id] = Math.max(best[a.id] ?? 0, countOf(save, a));
  }
}

export const totalText = () => ratio(totalLevels());

export function achievementToast({ a, level }) {
  const sub = a.tiers ? `${a.desc}：${amount(a, a.tiers[level - 1])}` : a.desc;
  questToast({ head: a.tiers ? `達成成就・${TIER_NAMES[level - 1]}` : '達成成就', title: a.name, sub, silent: true });
}

/** n：目前累積的數字。分等級的只顯示到下一級的進度，拿到金級後顯示總數 */
function cardHTML(a, level, n) {
  const secret = a.hidden && !level;
  const tier = a.tiers && level ? `<em>${TIER_NAMES[level - 1]}</em>` : '';
  let foot = '';
  if (a.tiers) {
    const goal = a.tiers[level];
    const now = Math.max(n, a.tiers[level - 1] ?? 0); // 拿到這一級的存檔可能已經刪掉
    foot = `<div class="ach-bar"><u style="width:${goal ? Math.min(100, now / goal * 100) : 100}%"></u></div><small>${amount(a, now)}${goal ? ` ／ ${amount(a, goal)}` : ''}</small>`;
  }
  return `<div class="ach ${a.group} t${tierColor(a, level)}"><i></i><div><b>${secret ? '？？？' : a.name}${tier}</b><span>${secret ? '隱藏成就' : a.desc}</span>${foot}</div></div>`;
}

/** 成就清單：主選單看總成就，藏身處的戰績牆看目前的存檔 */
export class AchievementScreen {
  constructor() { $('btn-ach-back').addEventListener('click', () => this.back()); }

  open({ save = null, onBack }) {
    this.onBack = onBack;
    const levels = save ? save.achievements.levels : totalLevels();
    $('ach-title').textContent = save ? '戰績牆' : '成就';
    $('ach-count').textContent = ratio(levels);
    $('ach-note').textContent = save ? '' : '所有存檔合計';
    $('ach-list').innerHTML = ACHIEVEMENT_GROUPS.map((g) => `<h3>${g.name}</h3><div class="ach-grid">${
      ACHIEVEMENTS.filter((a) => a.group === g.id).map((a) => cardHTML(a, levels[a.id] ?? 0, save ? countOf(save, a) : best[a.id] ?? 0)).join('')}</div>`).join('');
    $('ach-list').scrollTop = 0;
  }

  back() { this.onBack(); }
}
