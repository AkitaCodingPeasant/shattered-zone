import { DEFAULT_MAP, DEPLOY_MAPS, mapObjects } from '../data/map.js';
import { QUESTS } from '../data/quests.js';
import { TRADERS, TRADER, TRUST_STEPS, TRUST_MAPS, QUEST_GOODS, FIRST_TRADER, goodsLevel, stockLimit } from '../data/traders.js';
import { DEFAULT_NAME, callName } from '../data/playerName.js';

/**
 * 長期進度：地圖與商人的解鎖、商人信任、任務開放的貨、限量貨的已買數量。
 * 存在 save.progress = { maps: [地圖 id], met: [商人 id], trust: { 商人 id: 信任 }, goods: [物品 id], sold: { '商人 id.物品 id': 這一輪買了幾份 }, market 黑市（blackMarket.js） }
 */
export const freshProgress = () => ({ maps: [DEFAULT_MAP], met: [FIRST_TRADER], trust: {}, goods: [], sold: {} });

const addTo = (list, ids = []) => { for (const id of ids) if (!list.includes(id)) list.push(id); };

export const mapOpen = (save, id) => save.progress.maps.includes(id);
export const traderMet = (save, id) => save.progress.met.includes(id);

/** 商人的信任：{ level 1～4, points 目前信任, next 下一級的門檻（滿級 null）, map 信任夠了但還要先開放的地圖 id（沒有是 null） } */
export function trustOf(save, traderId) {
  const points = save.progress.trust[traderId] || 0;
  let level = 1, map = null;
  while (level < TRUST_STEPS.length && points >= TRUST_STEPS[level] && !map) {
    const need = TRUST_MAPS[level + 1];
    if (need && !mapOpen(save, need)) map = need; else level++;
  }
  return { level, points, next: TRUST_STEPS[level] ?? null, map };
}

/** 商人說的話：{名字} 換成玩家的名字，{稱呼} 依信任等級換成那位商人的叫法 */
export function speech(save, traderId, text) {
  const name = save.name ?? DEFAULT_NAME;
  return text.replaceAll('{名字}', name).replaceAll('{稱呼}', callName(name, trustOf(save, traderId).level));
}

/** 任務報酬裡的長期獎勵（欄位見 data/quests.js）；trust 給委託的商人 */
export function grantProgress(save, traderId, { trust = 0, goods, meets, maps } = {}) {
  const p = save.progress;
  p.trust[traderId] = (p.trust[traderId] || 0) + trust;
  addTo(p.goods, goods);
  addTo(p.met, meets);
  addTo(p.maps, maps);
}

/** 地圖由哪個任務開放 */
function mapQuestText(id) {
  const q = QUESTS.find((x) => x.rewards?.maps?.includes(id));
  return q ? `完成${TRADER[q.trader].person}的任務「${q.title}」後開放` : '完成指定任務後開放';
}
export function mapUnlockText(id) {
  // 轉移撤離點：要先接任務的、直接就能走的
  const exits = DEPLOY_MAPS.flatMap((m) => mapObjects(m.id).EXTRACTS.filter((e) => e.to === id).map((e) => ({ m, e })));
  const hit = exits.find(({ e }) => e.quest) ?? exits[0];
  if (!hit) return mapQuestText(id);
  const q = QUESTS.find((x) => x.id === hit.e.quest);
  return `${q ? `接下${TRADER[q.trader].person}的任務「${q.title}」，` : ''}從${hit.m.name}的「${hit.e.name}」離開一次後開放`;
}

/** 從轉移撤離點離開：永久開放目的地地圖 */
export function openMap(save, id) { addTo(save.progress.maps, [id]); }

/** 這件貨開放了沒：完成開放它的任務，或信任等級夠。還沒開放的不會出現在貨架上 */
export function goodsOpen(save, traderId, id) {
  const need = goodsLevel(id, traderId);
  return save.progress.goods.includes(id) || (need != null && need <= trustOf(save, traderId).level);
}

/** 貨架上這件貨現在能不能買：{ ok, left 還剩幾份, tag 格子上的短標, why 不能買的原因 } */
export function offerOf(save, traderId, id) {
  if (!goodsOpen(save, traderId, id)) return { ok: false, left: 0, tag: '', why: '還沒開放' };
  const left = stockLimit(id, traderId) - (save.progress.sold[`${traderId}.${id}`] || 0);
  if (left <= 0) return { ok: false, left: 0, tag: '售完', why: '已售完，下一局後補貨' };
  return { ok: true, left, tag: left === Infinity ? '' : `剩 ${left}`, why: '' };
}

export function recordSale(save, traderId, id) {
  const { sold } = save.progress, key = `${traderId}.${id}`;
  if (stockLimit(id, traderId) !== Infinity) sold[key] = (sold[key] || 0) + 1;
}

/** 打完一局：限量貨補滿 */
export function restock(save) { save.progress.sold = {}; }

// ---------- Dev 按鈕 ----------
export function unlockAll(save) {
  addTo(save.progress.maps, DEPLOY_MAPS.map((m) => m.id));
  addTo(save.progress.met, TRADERS.map((t) => t.id));
  addTo(save.progress.goods, QUEST_GOODS);
}
export function maxTrust(save) {
  addTo(save.progress.maps, Object.values(TRUST_MAPS));
  for (const t of TRADERS) save.progress.trust[t.id] = Math.max(save.progress.trust[t.id] || 0, TRUST_STEPS.at(-1));
}
