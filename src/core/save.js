import { armoryItems, convertRack, freshArmory, rackGrid } from './armory.js';
import { freshWorkshop } from './workshop.js';
import { convertCrafts } from './crafting.js';
import { START_MONEY, STASH_W, POCKETS, TABLE_GRID, SALE_ROWS } from '../config.js';
import { ITEMS, makeItem, itemSize, RUNE_ITEM_IDS, ENGRAVE_ITEM_IDS, MOD_ITEM_IDS, ARMOR_IDS, BOSS_DROPS, AMMO_GROUPS, weaponSlots, slotsFor } from '../data/items.js';
import { gunAmmo } from '../data/ammo.js';
import { Grid, boxGrid, innerGrid, packGrid, packItems } from './grid.js';
import { freshProgress } from './progress.js';
import { freshAchievements, loadAchievements, settleAchievements } from './achievements.js';
import { mailGrid, sendMail } from './mail.js';
import { graveItems } from './grave.js';
import { OLD_MEDS, OLD_MEDS_LETTER, oldMedsWorth } from '../data/medkits.js';
import { stashRows } from './stashSize.js';
import { DEFAULT_NAME, cleanName } from '../data/playerName.js';
import { START_CLOCK } from '../data/dayCycle.js';
import { DEFAULT_MODE, gameMode } from '../data/gameModes.js';
import { MAPS } from '../data/maps/index.js';

// 盔甲與彈藥等級：舊存檔送一份（只送一次）
const ARMOR_GIFT = () => [...ARMOR_IDS.filter((id) => id !== 'armor_leather' && id !== 'helm_leather').map((id) => makeItem(id)),
  makeItem('ball_ap', 30), makeItem('shot_heavy', 30), makeItem('arrow_broad', 40), makeItem('arrow_bodkin', 30), makeItem('bolt_ap', 30)];

/**
 * 三個各自獨立的存檔。存檔 1 沿用只有一個存檔時的 key，所以舊存檔會直接出現在存檔 1。
 * 目前用哪一個記在 sessionStorage（每個分頁各自記，地圖預覽的 iframe 也讀得到），localStorage 記上次用的當預設。
 */
export const SLOTS = [1, 2, 3];
const KEY = 'grayzone_save_v2'; // v2：西方奇幻武器系統
const SLOT_KEY = 'grayzone_slot';
const keyOf = (n) => (n === 1 ? KEY : `${KEY}_${n}`);
/** 每個存檔自動留一份：backup 上次打開時讀得出來的內容；unreadable 還原備份前那份讀不出來的內容，留著日後查 */
const backupOf = (n) => `${keyOf(n)}_backup`;
const unreadableOf = (n) => `${keyOf(n)}_unreadable`;
const unreadable = new Set(); // 讀不出來的存檔編號，不准寫入，免得蓋掉
let slot = [sessionStorage, localStorage].map((s) => +s.getItem(SLOT_KEY)).find((n) => SLOTS.includes(n)) ?? 1;

export const currentSlot = () => slot;

/** 切換到存檔 n 並讀出來；空的就建立新存檔。讀不出來時回傳 null，原本的內容不動 */
export function openSlot(n) {
  slot = n;
  sessionStorage.setItem(SLOT_KEY, n);
  localStorage.setItem(SLOT_KEY, n);
  const raw = localStorage.getItem(keyOf(n)), save = loadSave();
  if (!save) return null;
  if (raw) try { localStorage.setItem(backupOf(n), raw); } catch { /* 空間不夠就不留備份，照常開始 */ }
  writeSave(save);
  return save;
}

/** 看存檔 n 的內容但不切換過去；空的就給新存檔，讀不出來時回傳 null */
export function peekSlot(n) {
  const raw = localStorage.getItem(keyOf(n));
  return raw ? parseSave(raw) : defaultSave();
}

/** 讀不出來的存檔有沒有可用的備份：{ savedAt }，沒有就是 null */
export function slotBackup(n) {
  const s = parseSave(localStorage.getItem(backupOf(n)));
  return s && { savedAt: s.savedAt };
}

/** 讀不出來的存檔換回備份。只給壞掉的存檔用，好的存檔不能退回 */
export function restoreSlot(n) {
  if (!slotInfo(n)?.broken || !slotBackup(n)) return;
  try { localStorage.setItem(unreadableOf(n), localStorage.getItem(keyOf(n))); } catch { /* 空間不夠就不留 */ }
  localStorage.setItem(keyOf(n), localStorage.getItem(backupOf(n)));
  unreadable.delete(n);
}

/** 選存檔畫面的摘要：沒有存檔回傳 null，讀不出來回傳 { broken: true } */
export function slotInfo(n) {
  const raw = localStorage.getItem(keyOf(n));
  if (!raw) return null;
  if (unreadable.has(n)) return { broken: true };
  try {
    const { name, intro, money, stats, savedAt, progress, opening, mode } = JSON.parse(raw);
    return { name: name ?? (opening || intro?.next === 'arrival' ? null : DEFAULT_NAME), money, stats: { ...stats }, savedAt, opening: !!opening, mode: gameMode(mode).name, maps: progress?.maps ?? [] };
  } catch { return { broken: true }; }
}

export function deleteSlot(n) {
  for (const key of [keyOf(n), backupOf(n), unreadableOf(n)]) localStorage.removeItem(key);
  unreadable.delete(n);
}

const FILE_MARK = 'shattered-zone-save'; // 存檔檔案的記號，用來認出選錯的檔案

/** 匯出存檔 n：{ name 檔名, text 內容 }。內容是存檔原文外面包一層記號 */
export function exportSlot(n) {
  const save = JSON.parse(localStorage.getItem(keyOf(n)));
  const d = new Date(save.savedAt ?? Date.now()), two = (v) => String(v).padStart(2, '0');
  const time = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`;
  const who = (save.name ?? `存檔${n}`).replace(/[\\/:*?|]/g, '');
  return { name: `破碎邊境_${who}_${time}.json`, text: JSON.stringify({ type: FILE_MARK, save }) };
}

/** 檔案可能是別人給的：文字會進到介面的 HTML，先拿掉能夾帶標籤的符號 */
const cleanText = (key, v) => {
  if (typeof v === 'string') return v.replace(/[<>&"'`]/g, '');
  if (v && typeof v === 'object' && Object.keys(v).some((k) => /[<>&"'`]/.test(k))) throw new Error('欄位名稱不合法');
  return v;
};

/** 物品（連同容器裡的）是不是這個版本都認得 */
const knownItems = (list) => (list ?? []).flat().every((it) => !it || ((Object.hasOwn(ITEMS, it.id) || OLD_MEDS.includes(it.id)) && knownItems(it.contents)));

/** 讀匯入的檔案，回傳 { save } 或 { error 給玩家看的原因 }。只檢查，不寫入 */
export function readSaveFile(text) {
  let file;
  try { file = JSON.parse(text, cleanText); } catch { return { error: '檔案損壞，或不是破碎邊境的存檔。' }; }
  if (file?.type !== FILE_MARK) return { error: '這不是破碎邊境的存檔檔案。' };
  try {
    const { stash, table, loadout: lo, armory, mail, progress, grave } = file.save;
    const items = [stash, table, lo.weapons, lo.runes, lo.armor, lo.pockets, lo.bag, [lo.backpack, lo.vault], armory?.rack,
      ...(armory?.dolls ?? []).map((d) => [...d.armor, d.backpack]), ...(mail ?? []).map((m) => m.items), graveItems(grave)];
    if (!items.every(knownItems) || ![...(progress?.maps ?? []), ...(grave ? [grave.map] : [])].every((id) => MAPS.some((m) => m.id === id))) return { error: '存檔裡有這個版本沒有的內容，可能來自較新的版本。請重新整理網頁再試一次。' };
    if (!Number.isFinite(file.save.money) || (grave && !(grave.pos?.length === 3 && grave.pos.every(Number.isFinite)))) return { error: '存檔內容損壞，無法匯入。' };
  } catch { return { error: '存檔內容損壞，無法匯入。' }; }
  const save = parseSave(JSON.stringify(file.save));
  if (!save) return { error: '存檔內容損壞，無法匯入。' };
  if (save.name) save.name = cleanName(save.name);
  return { save };
}

/** 把讀好的存檔放進存檔 n，取代原本的內容。瀏覽器空間不夠時回傳 false，原本的存檔不變 */
export function importSlot(n, save) {
  try { localStorage.setItem(keyOf(n), JSON.stringify(save)); } catch { return false; }
  for (const key of [backupOf(n), unreadableOf(n)]) localStorage.removeItem(key); // 那是被取代的存檔留下的
  unreadable.delete(n);
  if (!save.opening) markOpeningSeen(); // 換了電腦也能跳過開場
  return true;
}

/** 物品最低佔到第幾列 */
const bottomOf = (items) => items.reduce((m, it) => Math.max(m, it.y + itemSize(it)[1]), 0);

/**
 * 倉庫：數量與扣除（交付任務用）也算容器裡的東西，先扣外面的再扣容器裡的。
 * limit 是目前等級能用的列數。舊存檔或 Dev 發的東西可能超出去，超出的留在原地、可以拿走，但不能再往那裡放。
 */
class StashGrid extends Grid {
  constructor(limit, items) {
    const bottom = bottomOf(items);
    super(STASH_W, Math.max(limit, bottom), items);
    this.limit = limit;
  }

  fits(it, x, y, r = !!it.r, ignore = it) {
    return y + this.size(it, r)[1] <= this.limit && super.fits(it, x, y, r, ignore);
  }

  /** 不管等級、一定放得下：只給舊存檔轉換與 Dev 按鈕用，玩家的操作用 add() */
  addGrow(it, maxH) {
    const { limit } = this;
    this.limit = Infinity;
    const left = super.addGrow(it, maxH);
    this.limit = limit;
    return left;
  }

  /** 整理。擺完反而比原本更超出等級的列數，就維持原樣 */
  sort() {
    const { limit } = this, before = this.items.map((it) => [it, { ...it }]);
    this.limit = Infinity;
    super.sort();
    this.limit = limit;
    if (bottomOf(this.items) <= Math.max(limit, bottomOf(before.map(([, old]) => old)))) return;
    this.items.splice(0, Infinity, ...before.map(([it, old]) => { delete it.r; return Object.assign(it, old); }));
  }

  /** 倉庫裡所有容器的格子（含鐵匣裡的容器） */
  boxes(items = this.items) { return items.map(boxGrid).filter(Boolean).flatMap((g) => [g, ...this.boxes(g.items)]); }
  /** 倉庫與容器裡的每一件 */
  allItems() { return [this, ...this.boxes()].flatMap((g) => g.items); }
  /** 從倉庫或容器裡拿走這一件 */
  takeOut(it) { return [this, ...this.boxes()].some((g) => g.remove(it)); }
  count(id) { return this.boxes().reduce((s, g) => s + g.count(id), super.count(id)); }
  consume(id, n) {
    let got = super.consume(id, n);
    for (const g of this.boxes()) if (got < n) got += g.consume(id, n - got);
    return got;
  }
}

/** 倉庫格子：直接包住 save.stash（物品帶 x、y、r），列數看倉庫等級 */
export const stashGrid = (save) => new StashGrid(stashRows(save), save.stash);

/** 東西放進倉庫，放不下的附在一封信裡寄到信箱（letter：{ title, text }） */
export function stashOrMail(save, items, letter) {
  const g = stashGrid(save), rest = items.filter((it) => g.add(it) > 0);
  if (rest.length) sendMail(save, { ...letter, items: rest });
}

/**
 * 倉庫的暫存：整理時先把東西挪開用，存在 save.table，只在倉庫畫面開著時有東西。
 * 列數跟著內容增減，沒有上限；放進去用 addGrow。離開倉庫前要清空；中途關掉遊戲的話，下次讀檔送回倉庫（settleTable）。
 */
export function tableGrid(save) {
  const grid = new Grid(TABLE_GRID.w, TABLE_GRID.minH, save.table ||= []);
  const used = Math.max(0, ...grid.items.map((it) => it.y + grid.size(it)[1]));
  if (used) grid.h = Math.max(TABLE_GRID.minH, used + TABLE_GRID.spare);
  return grid;
}

/** 暫存的東西全部放回倉庫；回傳放不下、還留在暫存的件數 */
export function returnTable(save) {
  const table = tableGrid(save), g = stashGrid(save);
  for (const it of [...table.items]) if (g.add(it) <= 0) table.items.splice(table.items.indexOf(it), 1);
  return table.items.length;
}

/** 讀檔時：上次來不及收的送回倉庫，倉庫滿了寄到信箱 */
function settleTable(save) {
  if (save.table?.length && returnTable(save)) stashOrMail(save, save.table, { title: '暫存的東西放不下', text: '倉庫滿了，上次暫存的東西先放在這裡。' });
  delete save.table;
}

/**
 * 商人交易頁的待售區：選好要賣的東西，一次賣掉。存在 save.sale，只在交易頁開著時有東西，離開就放回倉庫（returnSale）。
 * 列數跟著內容增減，沒有上限；放進去用 addGrow。
 */
export function saleGrid(save) {
  const grid = new Grid(STASH_W, SALE_ROWS, save.sale ||= []);
  grid.h = Math.max(SALE_ROWS, ...grid.items.map((it) => it.y + grid.size(it)[1]));
  return grid;
}

/** 沒賣掉的放回倉庫，放不下寄到信箱。homes：物品 → 原本在倉庫的位置 { x, y, r }，還空著就放回那裡 */
export function returnSale(save, homes = null) {
  const g = stashGrid(save);
  const rest = (save.sale ?? []).splice(0).filter((it) => {
    const at = homes?.get(it);
    if (!at || !g.fits(it, at.x, at.y, !!at.r)) return true;
    g.place(it, at.x, at.y, !!at.r);
    return false;
  });
  stashOrMail(save, rest, { title: '待售的東西放不下', text: '倉庫滿了，沒賣掉的東西先放在這裡。' });
}

/** 口袋格子（直接包住 loadout.pockets） */
export const pocketGrid = (items) => new Grid(POCKETS, 1, items, { only1x1: true });

/**
 * 格子或物品的尺寸改過時：超出邊界、互相重疊的重新擺放，還是放不下的回傳（呼叫端放進倉庫）。
 * 固定、鎖定的先放，盡量留在原位。
 */
function refitGrid(g) {
  if (!g) return [];
  const all = g.items.splice(0), kept = (it) => it.lock || it.safe, bad = [];
  for (const it of [...all.filter(kept), ...all.filter((o) => !kept(o))]) {
    if (it.x != null && g.fits(it, it.x, it.y, !!it.r, it)) g.place(it, it.x, it.y, !!it.r);
    else bad.push(it);
  }
  return packItems(g, bad);
}

/** 一堆沒有位置的物品擺進倉庫（放不下就往下長） */
function stashAll(save, items) {
  const g = stashGrid(save);
  for (const it of packItems(g, items)) g.addGrow(it, 9999);
  g.sort();
}

/**
 * 物品、背包、容器或武器架的尺寸改過後，把存檔裡所有格子重排一次。背包、容器、武器架放不下的移到倉庫；
 * 倉庫也放不下就先整理，再不行往下長（超出等級的留著，可以拿走）。信件附件留在信裡往下長。
 * 以後再改尺寸時，把 SIZE_VERSION 加 1 就會對舊存檔再做一次。
 */
const SIZE_VERSION = 3;
function refitAll(save) {
  const lo = save.loadout, rest = [];
  const inside = (items) => {
    for (const g of items.filter(Boolean).map(innerGrid).filter(Boolean)) {
      rest.push(...refitGrid(g));
      inside(g.items);
    }
  };
  rest.push(...refitGrid(pocketGrid(lo.pockets)), ...refitGrid(rackGrid(save)));
  inside([lo.backpack, lo.vault, save.grave?.backpack, ...armoryItems(save), ...save.stash, ...(save.table ?? []), ...(save.sale ?? [])]);
  for (const m of save.mail) {
    const g = mailGrid(m);
    for (const it of refitGrid(g)) g.addGrow(it, 9999);
    inside(m.items);
  }
  const stash = stashGrid(save);
  rest.push(...refitGrid(stash));
  let full = false;
  for (const it of rest) if (stash.add(it) > 0) { stash.addGrow(it, 9999); full = true; }
  if (full) stash.sort();
}

/** 武器的槽位取消後（改成內建刻印、拿掉槍機槽…）：還裝在上面的配件與銀片退回倉庫 */
function returnMods(save) {
  const out = [];
  const visit = (list) => {
    for (const it of list || []) {
      if (!it) continue;
      for (const [slot, mod] of Object.entries(it.mods ?? {})) {
        if (!mod || weaponSlots(it.id).includes(slot)) continue;
        out.push(mod);
        delete it.mods[slot];
      }
      visit(it.contents);
    }
  };
  const lo = save.loadout;
  for (const list of [save.stash, save.table, save.sale, save.shipment, lo.weapons, lo.pockets, [lo.backpack, lo.vault], armoryItems(save), graveItems(save.grave), ...[...save.mail || [], ...save.claims || []].map((m) => m.items)]) visit(list);
  if (!out.length) return;
  const g = stashGrid(save); // 不整理倉庫，只找空位補進去
  for (const it of out) g.addGrow(it, 9999);
}

/** 火器改分四種口徑：舊的散彈包換成密集霰彈，槍裡的鉛丸換成那把槍的口徑、同樣穿甲的彈種 */
function splitCalibers(save) {
  const visit = (list) => {
    for (const it of list || []) {
      if (!it) continue;
      if (it.id === 'ball_shot') it.id = 'shot_heavy';
      const kinds = AMMO_GROUPS[ITEMS[it.id]?.weapon?.ammo];
      if (it.ammo && kinds && !kinds.includes(it.ammo)) it.ammo = kinds[ITEMS[it.ammo]?.ammo.pen ?? 1]; // 四種口徑都依穿甲 0～6 排
      visit(it.contents);
    }
  };
  const lo = save.loadout, { goods } = save.progress;
  for (const list of [save.stash, lo.weapons, lo.pockets, [lo.backpack, lo.vault], save.shipment, armoryItems(save), ...(save.mail || []).map((m) => m.items)]) visit(list);
  if (goods.includes('ball_ap')) for (const id of gunAmmo('_ap')) if (!goods.includes(id)) goods.push(id);
}

/** 舊任務的信號燈籠已經不存在：從所有格子、容器與信件附件移除 */
function dropRemovedItems(save) {
  const clean = (list) => {
    if (!list) return;
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i]?.id === 'beacon') list.splice(i, 1);
      else clean(list[i]?.contents);
    }
  };
  const lo = save.loadout;
  for (const list of [save.stash, lo.pockets, lo.bag, lo.backpack?.contents, lo.vault?.contents, ...(save.mail || []).map((m) => m.items)]) clean(list);
}

/** 繃帶與治療藥劑改成醫療包：全部收回，用一封系統信寄等值的醫療包。舊物品已經沒有定義，要在其他轉換之前做 */
function swapOldMeds(save) {
  const had = { bandage: 0, medkit: 0 };
  const take = (list) => {
    for (let i = (list?.length ?? 0) - 1; i >= 0; i--) {
      const it = list[i];
      if (it && Object.hasOwn(had, it.id)) { had[it.id] += it.qty; list.splice(i, 1); }
      else take(it?.contents);
    }
  };
  const lo = save.loadout;
  for (const list of [save.stash, save.table, save.shipment, lo.pockets, lo.bag, [lo.backpack, lo.vault], save.armory && armoryItems(save), ...(save.mail || []).map((m) => m.items)]) take(list);
  const items = oldMedsWorth(had);
  if (!items.length) return;
  const list = [had.bandage && `繃帶 ×${had.bandage}`, had.medkit && `治療藥劑 ×${had.medkit}`].filter(Boolean).join('、');
  sendMail(save, { title: OLD_MEDS_LETTER.title, text: OLD_MEDS_LETTER.text.replace('{清單}', list), items: items.map(([id, n]) => makeItem(id, n)) });
}

/** 起始物資：[物品 id, 數量]。離開新手關後由奧托給玩家（演出 hideout_arrival），前四件直接穿上 */
const START_GEAR = [
  ['crossbow', 1], ['armor_leather', 1], ['helm_leather', 1], ['bag_pouch', 1],
  ['militiagun', 1], ['dagger', 1],
  ['ball', 60], ['bolt', 60], // 開局武器用的兩種多一些，其他口徑各半疊
  ['small', 20], ['long', 20], ['shot', 20], ['arrow', 20],
  ['kit_basic', 5],
];

const OPENING_KEY = 'grayzone_opening_done';
/** 這台電腦上走完過一次新手關，之後開新存檔可以跳過 */
export const openingSeen = () => !!localStorage.getItem(OPENING_KEY);
export const markOpeningSeen = () => localStorage.setItem(OPENING_KEY, '1');

/** 起始裝備穿到空的欄位，弩矢帶一疊、布包帶兩個。回傳 [穿上的部位（演出步驟 wear 的名稱）, 放不下的] */
function wearStartGear(lo, items) {
  const worn = [], left = [];
  const slots = { crossbow: [lo.weapons, slotsFor('crossbow')], armor_leather: [lo.armor, [0], 'armor'], helm_leather: [lo.armor, [1], 'helm'] };
  for (const it of items) {
    const [list, places, part] = slots[it.id] ?? [];
    delete slots[it.id]; // 同一種只穿一件，其他進倉庫
    const at = places?.find((i) => !list[i]);
    if (it.id === 'bag_pouch' && !lo.backpack) { lo.backpack = it; worn.push('pack'); }
    else if (at != null) {
      list[at] = it;
      if (part) worn.push(part);
    } else left.push(it);
  }
  for (const id of ['bolt', 'kit_basic', 'kit_basic']) {
    const supply = left.find((it) => it.id === id && it.qty > 0), n = Math.min(supply.qty, ITEMS[id].stack);
    supply.qty -= n - [pocketGrid(lo.pockets), packGrid(lo.backpack)].filter(Boolean).reduce((rest, g) => (rest ? g.add(makeItem(id, rest)) : 0), n);
  }
  return [worn, left.filter((it) => it.qty !== 0)];
}

/**
 * 新手關結束（撤離或跳過）：奧托給起始物資，之後照平常從藏身處開始。
 * save.intro 是還沒播的序章：{ next: 'arrival' 進藏身處 → 'departure' 第一次出發, worn 演出裡要逐件穿上的部位 }，播完刪掉，舊存檔沒有。
 */
export function finishOpening(save) {
  delete save.opening;
  delete save.tips; // 新手引導的進度
  // 不能堆疊的一件一件做，能堆疊的由格子拆成多疊
  const items = START_GEAR.flatMap(([id, n]) => (ITEMS[id].stack > 1 ? [makeItem(id, n)] : Array.from({ length: n }, () => makeItem(id))));
  const [worn, left] = wearStartGear(save.loadout, items);
  stashAll(save, left);
  save.intro = { next: 'arrival', worn };
  return save;
}

const OPENING_BOLTS = 10; // 新手關開始時口袋裡的弩矢，不含弩上的一發
/** 新手關開始時身上的東西：上好弦的手弩、一小疊弩矢與錫匣 */
export const openingLoadout = () => ({
  weapons: [null, null, makeItem('handxbow')],
  runes: [null, null, null], // 符文手環 Z／X／C
  armor: [null, null],       // 胸甲、頭盔
  pockets: [{ ...makeItem('bolt', OPENING_BOLTS), x: 0, y: 0 }], // 口袋（4 個 1×1）
  backpack: null,            // 背著的背包（內容物在 backpack.contents）
  vault: makeItem('vault_tin'), // 貼身鐵匣（內容物在 vault.contents），陣亡時保留
});

/** 新存檔：從新手關開始，身上只有一把手弩與幾支弩矢。要全套裝備測試時用倉庫的「Dev：補齊軍械庫」 */
export function defaultSave() {
  return {
    // name 玩家的名字：序章登記後才有（data/playerName.js）
    money: START_MONEY,
    stash: [],
    loadout: openingLoadout(),
    skill: 'roll',
    gotRunesV2: true,
    gotModsV1: true,
    gotModsV2: true,
    gotArmorV1: true,
    gotRifleV1: true,
    gotBossRelicsV1: true, // 補發只給舊存檔，新存檔要自己打 Boss 拿
    gridV1: true,          // 格子背包
    packSizeV2: true,      // 送過拾荒者腰包
    sizeV: SIZE_VERSION,   // 格子與物品尺寸的版本（refitAll）
    gotVaultV1: true,      // 貼身鐵匣
    stats: { raids: 0, extracted: 0, deaths: 0, kills: 0, earned: 0 },
    quests: {},  // 任務進度（game/quests.js）
    progress: freshProgress(), // 商人與地圖的解鎖、信任、限量（core/progress.js）
    mail: [],    // 信箱（core/mail.js）
    crafts: {},  // 藏身處進行中的製作（core/crafting.js）
    stashLevel: 1, // 倉庫等級（core/stashSize.js）
    mode: DEFAULT_MODE, // 難度（data/gameModes.js）
    clock: START_CLOCK, // 現在幾點，0～24（data/dayCycle.js）
    armory: freshArmory(), // 藏身處的軍械廳（core/armory.js）
    workshop: freshWorkshop(), // 藏身處的工作室（core/workshop.js）
    // raidEvents 隨機事件累積的時間，第一次進戰局時建立（game/raidEvents.js 的 freshEventClock）
    achievements: freshAchievements(), // 成就（core/achievements.js）
    seenScenes: [], // 看過的一次性演出（data/cutscenes.js 的 once）
    opening: true,  // 還沒離開新手關；完成後刪掉，舊存檔沒有這個欄位
  };
}

/** 讀出目前的存檔，還沒有就給新的。讀不出來時回傳 null，並擋住之後的寫入 */
export function loadSave() {
  const raw = localStorage.getItem(keyOf(slot));
  if (!raw) return defaultSave();
  const s = parseSave(raw);
  if (s) unreadable.delete(slot);
  else unreadable.add(slot);
  return s;
}

/** 存檔文字 → 補齊新欄位的存檔；內容損壞或轉換出錯時是 null */
function parseSave(raw) {
  try {
    const s = JSON.parse(raw);
    if (s && s.stash && s.loadout) {
      swapOldMeds(s);
      // 商人重做：舊商人的任務紀錄清空，信任與解鎖從頭開始
      if (!s.progress) {
        s.progress = freshProgress();
        s.quests = {};
        dropRemovedItems(s);
      }
      while (s.loadout.weapons.length < 3) s.loadout.weapons.push(null);
      if (s.demoForce) { s.devForce = true; delete s.demoForce; } // 欄位改名：Demo 按鈕改叫 Dev
      if (!s.skill || s.skill === 'sprint') s.skill = 'roll'; // sprint：已移除的「高速衝刺」
      // 舊存檔沒有符文手環：補上空手環，倉庫送一張震地擊
      if (!s.loadout.runes) {
        s.loadout.runes = [null, null, null];
        const free = s.stash.findIndex((it) => !it);
        if (free >= 0) s.stash[free] = makeItem('rune_quake');
        else s.stash.push(makeItem('rune_quake'));
      }
      // 第二批符文與刻印：舊存檔送一份到倉庫（只送一次）
      if (!s.gotRunesV2) {
        s.gotRunesV2 = true;
        for (const id of [...RUNE_ITEM_IDS.filter((r) => r !== 'rune_quake'), ...ENGRAVE_ITEM_IDS]) {
          const free = s.stash.findIndex((it) => !it);
          if (free >= 0) s.stash[free] = makeItem(id);
          else s.stash.push(makeItem(id));
        }
      }
      // 武器改裝：刻印從 item.engrave 搬到 item.mods.engrave；舊存檔送一份配件到倉庫（只送一次）
      for (const it of [...s.stash, ...s.loadout.weapons, ...(s.loadout.bag || [])]) {
        if (it && it.engrave) { it.mods = { ...(it.mods || {}), engrave: it.engrave }; delete it.engrave; }
      }
      // 第二批（瞄具）：已經拿過第一批的舊存檔只補新的
      const give = !s.gotModsV1 ? MOD_ITEM_IDS : !s.gotModsV2 ? ['mod_ringsight', 'mod_brassscope'] : [];
      s.gotModsV1 = s.gotModsV2 = true;
      if (give.length) {
        for (const id of give) {
          const free = s.stash.findIndex((it) => !it);
          if (free >= 0) s.stash[free] = makeItem(id);
          else s.stash.push(makeItem(id));
        }
      }
      // 盔甲與彈藥等級：補上盔甲欄，送一套皮甲皮帽與其他盔甲、新彈藥到倉庫
      if (!s.loadout.armor) s.loadout.armor = [null, null];
      if (!s.gotArmorV1) {
        s.gotArmorV1 = true;
        if (!s.loadout.armor[0]) s.loadout.armor[0] = makeItem('armor_leather');
        if (!s.loadout.armor[1]) s.loadout.armor[1] = makeItem('helm_leather');
        for (const it of ARMOR_GIFT()) {
          const free = s.stash.findIndex((x) => !x);
          if (free >= 0) s.stash[free] = it;
          else s.stash.push(it);
        }
      }
      // 拉栓步槍：舊存檔送一把到倉庫
      if (!s.gotRifleV1) {
        s.gotRifleV1 = true;
        const it = makeItem('rifle');
        const free = s.stash.findIndex((x) => !x);
        if (free >= 0) s.stash[free] = it;
        else s.stash.push(it);
      }
      // Boss 遺物：舊存檔送一套到倉庫（只送一次）
      if (!s.gotBossRelicsV1) {
        s.gotBossRelicsV1 = true;
        for (const id of Object.values(BOSS_DROPS).flat()) {
          const it = makeItem(id);
          const free = s.stash.findIndex((x) => !x);
          if (free >= 0) s.stash[free] = it;
          else s.stash.push(it);
        }
      }
      // 格子背包：倉庫改成大格子；舊的 16 格背包換成一個旅行背包（放不下的進倉庫）、空口袋
      if (!s.gridV1) {
        s.gridV1 = true;
        const old = s.stash.filter(Boolean);
        s.stash = [];
        const backpack = makeItem('bag_mid');
        const rest = packItems(packGrid(backpack), s.loadout.bag || []);
        stashAll(s, [...old, ...rest]);
        delete s.loadout.bag;
        s.loadout.pockets = [];
        s.loadout.backpack = backpack;
      }
      // 拾荒者腰包：舊存檔送一個
      if (!s.packSizeV2) {
        s.packSizeV2 = true;
        stashGrid(s).addGrow(makeItem('bag_pouch'), 9999);
      }
      // 貼身鐵匣：舊存檔直接裝上一個熟鐵匣（只送一次）
      if (!s.gotVaultV1) {
        s.gotVaultV1 = true;
        s.loadout.vault ||= makeItem('vault_iron');
      }
      splitCalibers(s);
      returnMods(s);
      s.quests ||= {};
      s.mail ||= [];
      s.crafts ||= {};
      convertCrafts(s);
      s.armory ||= freshArmory();
      convertRack(s.armory);
      s.workshop ||= freshWorkshop();
      s.clock ??= START_CLOCK;
      s.mode = gameMode(s.mode).id;
      s.stashLevel ||= 1; // 以前的倉庫固定 12×40：超出 1 級的東西留在原地
      if (s.sizeV !== SIZE_VERSION) {
        s.sizeV = SIZE_VERSION;
        delete s.helmSizeV1;
        delete s.helmSizeV2;
        refitAll(s);
      }
      delete s.keep; // 以前的「標記保留」
      s.seenScenes ||= [];
      delete s.hotbar; // 以前的快捷欄記物品種類，現在記在物品上（it.hot）
      settleTable(s);
      returnSale(s); // 上次在交易頁中途關掉遊戲
      delete s.sale;
      loadAchievements(s);
      if (!s.opening && s.intro?.next !== 'arrival') s.name ||= DEFAULT_NAME; // 還沒播到登記名字的序章就先空著
      return s;
    }
  } catch (error) { console.error('存檔讀取失敗', error); }
  return null;
}

/** 寫回目前的存檔 */
export function writeSave(s) {
  if (unreadable.has(slot)) return;
  settleAchievements(s);
  s.savedAt = Date.now();
  localStorage.setItem(keyOf(slot), JSON.stringify(s));
}
