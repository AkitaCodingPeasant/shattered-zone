import { ITEMS, ownValue } from '../data/items.js';
import { mapInfo } from '../data/maps/index.js';
import { FOUND_LETTERS, INSURER, INTRO_LETTER, MIN_RAID, PREMIUM, RETURN_RAIDS } from '../data/insurance.js';
import { sendMail } from './mail.js';
import { pick, randInt } from './util.js';

/**
 * 投保。投保過的物品（含武器上的每個配件）帶 ins: true，跟著物品走；弄丟時（陣亡，或撤離時留在戰局裡）由 fileClaim() 收進 save.claims：
 *   [{ left 還要打完幾局, items 找回的東西, place 地點, by 擊倒你的人（沒有就是 null）, loose 前幾件不在墓碑裡（墓碑還在時才有）}]
 */
const CATS = ['weapon', 'armor', 'pack', 'rune', 'engrave', 'mod'];
const insurable = (it) => CATS.includes(ITEMS[it.id].cat) && !ITEMS[it.id].devOnly && !it.aid;
/** 物品本身和裝在上面的配件 */
const parts = (it) => [it, ...Object.values(it.mods ?? {})].filter(Boolean);
/** 清單裡投保的每一件，含配件與背包裡的 */
export const insuredParts = (list) => list.filter(Boolean).flatMap((it) => [...parts(it).filter((p) => p.ins), ...insuredParts(it.contents ?? [])]);
const uninsured = (it) => parts(it).filter((p) => insurable(p) && !p.ins);

/** 陣亡過一次才開放 */
export const insuranceOpen = (save) => save.stats.deaths > 0;

/** 物品（含配件）還沒投保的部分要付多少；全部保過、不能保是 0 */
export const premiumOf = (it) => uninsured(it).reduce((sum, p) => sum + Math.max(1, Math.ceil(ownValue(p) * PREMIUM)), 0);

/** 投保清單裡的物品，錢不夠就都不保。回傳付了多少，付不起是 null */
export function insure(save, items) {
  const cost = items.reduce((sum, it) => sum + premiumOf(it), 0);
  if (cost > save.money) return null;
  save.money -= cost;
  for (const p of items.flatMap(uninsured)) p.ins = true;
  return cost;
}

/**
 * 從會遺失的東西裡找出投保的，回傳要寄回的樣子：槍是空的、背包是空的、沒投保的配件不見了，耐久維持原樣。
 * mark：只找 ins 是這個值的。戰局結束時還留在上一局墓碑裡的標成 'grave'（raid.js 的 finish），那些已經在找了。
 */
function takeInsured(list, mark = true) {
  return list.filter(Boolean).flatMap((it) => {
    const inside = takeInsured(it.contents ?? [], mark);
    const { ins, x, y, r, lock, hidden, mods, ...back } = it;
    const kept = Object.entries(mods ?? {}).filter(([, m]) => m?.ins === mark).map(([slot, m]) => [slot, takeInsured([m], mark)[0]]);
    if (ins !== mark) return [...kept.map(([, m]) => m), ...inside];
    if (kept.length) back.mods = Object.fromEntries(kept);
    if (back.mag != null) back.mag = 0;
    if (back.contents) back.contents = [];
    return [back, ...inside];
  });
}

/** 打完一局：res 是戰局結果，res.dropped 是留在地上、箱子裡、屍體上的東西，陣亡時再加上身上的。回傳之後會寄回的物品；第一次陣亡時寄信介紹 */
export function fileClaim(save, res) {
  const died = res.outcome !== 'extracted';
  if (died && save.stats.deaths === 1) sendMail(save, { from: INSURER, ...INTRO_LETTER });
  const loose = takeInsured(res.dropped);
  const items = [...loose, ...(died ? takeInsured([...res.weapons, ...res.armor, ...res.runes, ...res.pockets, res.backpack]) : [])];
  if (items.length) (save.claims ||= []).push({ left: randInt(...RETURN_RAIDS), items, place: mapInfo(res.spot.map).name, by: res.killedBy?.name ?? null, loose: loose.length });
  return items;
}

/**
 * 墓碑消失：從墓碑拿走的投保裝備不再寄回，還留在裡面的照樣找。left 是墓碑剩下的東西，那一局沒有墓碑（去了別張地圖）是 null。
 * 要在這一局的 tickClaims() 與 fileClaim() 之前呼叫；寄回最少要兩局，所以墓碑還在時不會先寄到。
 */
export function settleGrave(save, left) {
  for (const c of save.claims ?? []) {
    if (c.loose == null) continue;
    if (left) c.items = [...c.items.slice(0, c.loose), ...takeInsured(left, 'grave')];
    delete c.loose;
  }
  save.claims = (save.claims ?? []).filter((c) => c.items.length);
}

/** 打完一局：等待中的往前一局，找到的寄到信箱，回傳寄回的物品。要在這一局的 fileClaim() 之前呼叫 */
export function tickClaims(save, res) {
  if (res.outcome !== 'extracted' && res.elapsed < MIN_RAID) return [];
  const found = [];
  save.claims = (save.claims ?? []).filter((c) => {
    if (--c.left > 0) return true;
    const text = pick(FOUND_LETTERS.filter((t) => c.by || !t.includes('{人}')))
      .replace('{裝備}', c.items.map((it) => ITEMS[it.id].name).join('、')).replace('{地點}', c.place).replace('{人}', c.by);
    found.push(...c.items);
    sendMail(save, { from: INSURER, title: '你的裝備找到了', text, items: c.items });
    return false;
  });
  return found;
}
