import { ARMOR_SLOT_NAME, ARMOR_SLOTS, armorFits, armorIndex } from '../data/armor.js';
import { WORN, durK, jamChance, jamName } from '../data/durability.js';
import { insuranceOpen, insure, premiumOf } from '../core/insurance.js';
import { gravePlace } from '../core/grave.js';
import { playMusic } from '../core/audio.js';
import { modCount, modEffects, repairItem, ITEMS, makeItem, itemValue, packOf, boxOf, isVault, WEAPON_IDS, DEV_WEAPON_IDS, AMMO_IDS, ARMOR_IDS, RUNE_ITEM_IDS, ENGRAVE_ITEM_IDS, MOD_ITEM_IDS, DEV_SUMMON_IDS, KEY_ITEM_IDS, slotsFor, fitsSlot, modFits, modSlotOf, weaponSlots, effectiveDef, hasDur, repairPrice } from '../data/items.js';
import { MEDKITS, kitOpened } from '../data/medkits.js';
import { POTIONS } from '../data/potions.js';
import { RUNE_KEY_NAMES } from '../data/runes.js';
import { TRADERS, TRADER, HIDDEN_TRADER, traderStock, buyPrice, buyItem, sellValue, canSell, isFilled, BARTER, barterOf } from '../data/traders.js';
import { openMarket, marketStock, marketOffer, marketSold, marketFee, refreshMarket } from '../core/blackMarket.js';
import { MARKET_TRADER } from '../data/blackMarket.js';
import { traderMet, speech, mapOpen, mapUnlockText, trustOf, goodsOpen, offerOf, recordSale, unlockAll, maxTrust } from '../core/progress.js';
import { QUEST, objNeed } from '../data/quests.js';
import { mainTag } from './raidQuests.js';
import { QUEST_NPCS } from '../data/questNpcs.js';
import { allQuests, traderQuests, questMaps, objProgress, objText, canComplete, acceptQuest, completeQuest, forceQuest, autoGear, giveChoices, giveCount, giveItems, givenOf, picksGear, turnsIn, MODE_HINT } from '../game/quests.js';
import { neededItems } from '../game/needs.js';
import { partNames } from '../data/customOrders.js';
import { RECIPES, RECIPE, CRAFT_STATIONS } from '../data/recipes.js';
import { craftAt, craftDone, recipeOpen, hasNeeds, canCraft, startCraft, collectCraft, finishedCrafts } from '../core/crafting.js';
import { mailGrid, unreadMail } from '../core/mail.js';
import { recordText } from '../core/bossRecords.js';
import { INSURER } from '../data/insurance.js';
import { STASH_W, DEV_TOOLS } from '../config.js';
import { SKILLS, SKILL_IDS } from '../game/skills.js';
import { DEPLOY_MAPS, MAPS, mapInfo } from '../data/map.js';
import { Grid, Carry, packGrid, boxGrid, innerGrid, holds } from '../core/grid.js';
import { canMoveItem, canWear, moveItem, planSplit, transfer, transferSplit, gridList, partPlace, slotIndexOf, weaponModList, itemDropTarget, packSlotList, vaultSlotList, nestedSources, nestedList, locateNested, modCandidates } from '../core/slots.js';
import { clockText } from '../data/dayCycle.js';
import { writeSave, defaultSave, finishOpening, stashGrid, stashOrMail, pocketGrid, currentSlot, tableGrid, returnTable, saleGrid, returnSale } from '../core/save.js';
import { assignHot, hotKey, tidyHot } from '../core/hotbar.js';
import { shipGrid } from '../core/shipment.js';
import { canPay, payCost } from '../core/costs.js';
import { nextStash, stashRows, upgradeStash } from '../core/stashSize.js';
import { ARMORY, STASH_LEVELS, WORKSHOP } from '../data/hideout.js';
import { upgradeWorkshop, workshopCost } from '../core/workshop.js';
import { DOLL_PACK, armoryItems, dollList, rackGrid, stashReady, swapDoll, upgradeArmory, upgradeCost } from '../core/armory.js';
import { fmt } from '../core/util.js';
import { itemCell, iconHTML, rarityColor, describeItem } from './itemCell.js';
import { DragDrop } from './dragdrop.js';
import { FloatWins } from './floatWin.js';
import { HelpPanel } from './helpPanel.js';
import { questToast } from './questToast.js';
import { killerHTML } from './raidUI.js';
import { modPanelHTML, reserveStats, statsHTML, clampModSel } from './modPanel.js';
import { AMMO_SLOT, ammoChoices, ammoFits, loadNow, unloadAmmo } from '../core/loadedAmmo.js';
import { compareOf } from './compare.js';
import { partHTML } from './partWin.js';
import { gridHTML, detailHTML, packInnerHTML, packPreviewHTML, boxHTML } from './gridView.js';

/** 要在戰局裡待幾分鐘：時鐘圖示加數字 */
const clockHTML = (min) => `<span class="cr-clock"><svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6.5"/><path d="M8 4.2V8l2.6 1.8"/></svg>${min} 分</span>`;

const $ = (id) => document.getElementById(id);
const LOCK_ICON = '<svg viewBox="0 0 13 15" role="img" aria-label="尚未開放"><path d="M2 6V4.5a4.5 4.5 0 0 1 9 0V6h1v9H1V6zm2 0h5V4.5a2.5 2.5 0 0 0-5 0z"/></svg>';
/** 任務分頁的排序：[代號, 名稱, 排序值（小的在前，同值維持預設順序：進行中、可接）] */
const QUEST_SORTS = [
  ['default', '預設', () => 0],
  ['trader', '商人', (q) => TRADERS.indexOf(TRADER[q.trader])],
  ['map', '地圖', (q) => { const maps = questMaps(q); return maps.length === 1 ? MAPS.indexOf(mapInfo(maps[0])) : MAPS.length + (maps.length ? 0 : 1); }], // 混合、不限地圖的排最後
];
/** 任務列表的地圖欄：不限地圖的留白 */
const questMapText = (q) => { const maps = questMaps(q); return maps.length > 1 ? '混合' : maps.length ? mapInfo(maps[0]).name : ''; };
const LOCKED_TEXT = '已鎖定，指著它按 L 解鎖';
const SCREENS = ['menu', 'saves', 'boss-sim', 'event-sim', 'arena', 'stash', 'deploy', 'result', 'pause', 'mirror', 'mode', 'achievements'];
const SLOT_LABELS = ['主武器 1', '主武器 2', '短武器'];
const RESTOCK_AMMO = 80; // 補齊時每種彈藥補到的數量
const RESTOCK_POTIONS = 3; // 補齊時每種藥水補到的瓶數
const RESTOCK_KITS = 3; // 補齊時每種醫療包補到的數量，只算沒用過的
const RESTOCK_MONEY = 10000; // 每按一次補齊軍械庫給的錢
const PACK_IDS = Object.keys(ITEMS).filter((id) => ITEMS[id].pack);
const DEPLOY_DEFAULT_MAP = 'harbor'; // 選地圖畫面預設選的地圖（還沒開放就選清單中最後一張開放的）
const SHOP_MIN_ROWS = 12; // 貨架至少顯示幾列（看起來像倉庫）
/** 貨架上的物品實例 → 貨架項目 { id, qty }（貨架物品只拿來顯示，買的時候另外建新的） */
const STOCK_OF = new WeakMap();
const WHERE = { stash: '倉庫', table: '暫存', sale: '待售', pocket: '口袋', pack: '背包', packslot: '背著', vault: '貼身鐵匣', vaultslot: '裝備中', armor: '穿著', rune: '符文手環', mail: '信箱', doll: '假人', rack: '武器架', craft: '製作' };
/** 倉庫的篩選：{ name 滑鼠移上去的名稱, icon 代表物品, cats 物品的 cat 或 holdAs }，「全部」沒有條件 */
const FILTERS = {
  all: { name: '全部' },
  weapon: { name: '武器', icon: 'musket', cats: ['weapon'] },
  ammo: { name: '彈藥', icon: 'ball', cats: ['ammo'] },
  mod: { name: '配件', icon: 'mod_peepsight', cats: ['mod'] },
  head: { name: '頭盔', icon: 'helm_iron', cats: ['head'] },
  body: { name: '衣服', icon: 'armor_leather', cats: ['body'] },
  pack: { name: '背包', icon: 'bag_mid', cats: ['pack'] },
  rune: { name: '符文與刻印', icon: 'rune_quake', cats: ['rune', 'engrave'] },
  med: { name: '醫療', icon: 'kit_leather', cats: ['med'] },
  loot: { name: '雜物', icon: 'gears', cats: ['loot'] },
  key: { name: '鑰匙', icon: 'key_castle', cats: ['key', 'token', 'keyring'] },
  box: { name: '容器', icon: 'box_junk', cats: ['box'] },
  quest: { name: '任務物品', icon: 'q_ledger', cats: ['quest'] },
};
const ALL_ICON = '<svg viewBox="0 0 20 20" width="20" height="20" fill="currentColor"><path d="M2 2h7v7H2zM11 2h7v7h-7zM2 11h7v7H2zM11 11h7v7h-7z"/></svg>';
const inFilter = (id) => (it) => { const { cat, holdAs } = ITEMS[it.id], { cats } = FILTERS[id]; return cats.includes(cat) || cats.includes(holdAs); };
const FILTER_TEXT = '篩選中只能拿出，不能放入倉庫';
const QUEST_STATE = { active: '進行中', available: '可接受', done: '已完成' };
const fromName = (from) => (TRADER[from] ? `${TRADER[from].person}（${TRADER[from].name}）` : '系統');
const itemsText = (list) => list.map(([id, n]) => `${ITEMS[id].name}${n > 1 ? ` ×${n}` : ''}`).join('、');

export function showScreen(name) {
  for (const s of SCREENS) $(s).classList.toggle('hidden', s !== name);
}

/** 賣出物品 it 的價錢；n：只賣這個數量，0 是全部 */
const sellPart = (it, n) => sellValue(n > 0 && n < it.qty ? { ...it, qty: n } : it);

/**
 * 倉庫畫面：整理裝備、改裝、出發；上方分頁切到商人（data/traders.js）買賣。
 * 商人分頁：左邊是子分頁「交易」（貨架）或「任務」（委託列表與內容，game/quests.js），
 *   右邊只顯示自己的倉庫或身上裝備（side 切換）。信箱分頁同樣左邊信件、右邊倉庫／身上。
 * 製作分頁：上面切換工作室的兩組設施，左邊選成品、右邊看材料與製作（data/recipes.js），材料從倉庫扣，右邊同樣是倉庫／身上。
 * 欄位：stash 倉庫 / pocket 口袋 / pack 背著的背包內容 / packslot 背包槽
 *       vault 裝備中的貼身鐵匣的內容 / vaultslot 鐵匣槽
 *       weapon 出戰武器 / armor 盔甲（0 胸甲、1 頭盔）/ rune 符文手環 / shop 商人貨架（拖進去 = 賣給這個商人）
 *       table 暫存（core/save.js 的 tableGrid）：整理時先挪開用的浮動視窗，離開倉庫前要清空（tableEmpty）
 *       sale 商人交易頁的待售區（core/save.js 的 saleGrid）：Shift＋左鍵放進來，按「全部賣出」一次賣掉；離開交易頁就放回倉庫
 *       mail 選中信件的附件（只能拿出，core/mail.js）
 *       詳情視窗裡的：open.<視窗 id> 倉庫裡背包或容器的內容、mod.<視窗 id> 武器的配件槽
 * 篩選（filter）：倉庫只列出一種物品並重新排緊，連同裡面的容器與背包收著的（欄位名稱 in.stash/…），只能拿走、不能放進來；格子的欄位名稱是 filter，list() 找不到，拖放因此都被拒絕
 * 託運（從轉移撤離點直接前往下一張地圖）：openShipping() 之後同一個畫面改成「託運格＋身上」，
 *   ctx().stash 和欄位 stash 換成託運格（core/shipment.js），倉庫、商人、信箱都碰不到
 * 雙擊：詳情浮動視窗（武器是改裝面板，最多三個）；倉庫裡的容器直接打開格子，win.info 切換到詳情頁；右鍵：換上裝備，不搬移；
 *   Shift＋左鍵搬移、Alt＋左鍵只裝備。指著倉庫的物品按 P 固定、L 鎖定，指著醫療用品按 4～9 放進快捷欄
 */
export class StashScreen {
  /** onDeploy() 進入戰局；onHideout() 回到藏身處 */
  constructor(getSave, setSave, onDeploy, onHideout) {
    this.getSave = getSave;
    this.setSave = setSave;
    this.onDeploy = onDeploy;
    this.onHideout = onHideout;
    this.craft = { station: 'herbs', pick: {}, up: false }; // 製作分頁：看哪個設施、各自選了哪個配方、是否在看升級
    this.samples = new Map(); // 製作分頁的成品與材料不是真的物品，詳情看這裡的樣品：物品 id → 物品
    this.fw = new FloatWins($('stash-wins'), { onChange: () => this.render() }); // 詳情視窗：win.item 物品、win.modSel 改裝面板選中的槽位
    this.help = new HelpPanel($('btn-stash-help')); // 右上角 i：目前分頁的說明
    this.tab = 'stash';   // 'stash' 倉庫、'quest' 任務、'mail' 信箱、'craft' 製作、'armory' 軍械廳，或商人 id
    this.side = 'stash';  // 商人、信箱分頁右邊顯示：'stash' 倉庫 / 'gear' 身上
    this.sub = 'shop';    // 商人分頁左邊：'shop' 交易 / 'market' 黑市（只有賽伊）/ 'quest' 任務
    this.log = 'open';    // 任務分頁：'open' 進行中（含可接的）/ 'done' 已完成
    this.logSort = 'default'; // 任務分頁的排序（QUEST_SORTS）
    this.qsel = {};       // 各任務列表（qkey）選中的任務 id
    this.mailSel = null;  // 選中的信件 id
    this.giving = null;   // 交付視窗：{ id 任務, pick 目標序號 → 交付格的武器盔甲（null 是取消選擇，沒有值的自動填）或其他物品的數量, at 正在選的格子 { i, slot } }
    this.expanding = false; // 倉庫的擴建面板開著
    this.tabling = false;   // 暫存視窗開著
    this.filter = 'all';    // 倉庫只顯示哪一種（FILTERS）
    this.tableWin = { el: $('stash-table') }; // 暫存視窗的位置 x、y：第一次打開時決定，之後記得玩家拖到哪裡
    this.saleHomes = new WeakMap(); // 待售的物品原本在倉庫的位置 { x, y, r }，不賣時放回去
    this.shipTo = null;   // 託運中：接著要去的地圖 id
    this.leaving = false; // 託運完正在載入下一局：不再接受操作
    const root = $('stash');
    root.addEventListener('click', (e) => {
      const t = e.target.closest('[data-tab]');
      if (t) {
        if (this.tab !== t.dataset.tab) this.greetFor = null; // 重新拜訪：換一句寒暄
        else if (this.trader) this.sub = this.sub === 'quest' ? 'shop' : 'quest'; // 再點一次目前的商人：切換交易／任務
        if (this.tab !== t.dataset.tab && this.sub === 'market') this.sub = 'shop';
        this.tab = t.dataset.tab;
        this.render();
        return;
      }
      const sd = e.target.closest('[data-side]');
      if (sd) { this.side = sd.dataset.side; this.render(); return; }
      const sub = e.target.closest('[data-sub]');
      if (sub) { this.sub = sub.dataset.sub; this.render(); return; }
      const lg = e.target.closest('[data-log]');
      if (lg) { this.log = lg.dataset.log; this.greetFor = null; this.render(); return; }
      const ls = e.target.closest('[data-logsort]');
      if (ls) { this.logSort = ls.dataset.logsort; this.render(); return; }
      const qr = e.target.closest('[data-quest]');
      if (qr) { this.qsel[this.qkey] = qr.dataset.quest; if (this.tab === 'quest') this.greetFor = null; this.render(); return; }
      const qa = e.target.closest('[data-qact]');
      if (qa) { this.mutate((c) => this.questAction(c, qa.dataset.qact)); return; }
      const cr = e.target.closest('[data-craft]');
      if (cr) { this.mutate((c) => this.craftAction(c, RECIPE[cr.dataset.craft])); return; }
      const rc = e.target.closest('[data-recipe]');
      if (rc && !this.craft.up && rc.classList.contains('active')) return; // 已經選中：不重畫，連點兩下的第二下才收得到
      if (rc) { this.craft.pick[this.craft.station] = rc.dataset.recipe; this.craft.up = false; this.render(); return; }
      const st = e.target.closest('.cr-station');
      if (st) { this.showStation(st.dataset.station); this.render(); return; }
      if (e.target.closest('[data-craftup]')) { this.craft.up = !this.craft.up; this.render(); return; }
      const fl = e.target.closest('[data-filter]');
      if (fl) { this.filter = fl.dataset.filter === this.filter ? 'all' : fl.dataset.filter; this.render(); $('stash-grid').scrollTop = 0; return; }
      if (e.target.closest('#btn-stash-up')) { this.expanding = !this.expanding; this.render(); return; }
      if (e.target.closest('[data-stashup]')) { this.mutate((c) => this.expandStash(c)); return; }
      const care = e.target.closest('[data-care]');
      if (care) { this.mutate((c) => (care.dataset.care === 'repair' ? this.repairItems(c, this.carried(c)) : this.insureItems(c, this.carried(c)))); return; }
      const up = e.target.closest('[data-upgrade]');
      if (up) { this.mutate((c) => this.upgrade(c, up.dataset.upgrade)); return; }
      const wu = e.target.closest('[data-workup]');
      if (wu) { this.mutate((c) => this.upgradeStation(c, wu.dataset.workup)); return; }
      const sw = e.target.closest('[data-dollswap]');
      if (sw) { this.mutate((c) => swapDoll(c.save, +sw.dataset.dollswap)); return; }
      const mr = e.target.closest('[data-mail]');
      if (mr) { this.mailSel = +mr.dataset.mail; this.render(); return; }
      const ma = e.target.closest('[data-mact]');
      if (ma) this.mutate((c) => this.mailAction(c, ma.dataset.mact));
    });

    // 交付視窗：調數量、在清單選裝備、確認；點旁邊關掉
    $('give-pop').addEventListener('click', (e) => {
      if (e.target === e.currentTarget || e.target.closest('[data-gclose]')) { this.closeGive(); return; }
      const step = e.target.closest('[data-step]'), row = e.target.closest('[data-pick]');
      if (e.target.closest('[data-gok]')) this.mutate((c) => this.give(c));
      else if (step) { const i = +step.dataset.i; this.giving.pick[i] = this.giveQty(this.ctx(), QUEST[this.giving.id], i) + +step.dataset.step; this.render(); }
      else if (row) {
        const { it } = this.pickList[+row.dataset.pick];
        if (e.target.closest('[data-look]')) this.mutate((c) => this.openDetail(c, it));
        else if (!row.classList.contains('no')) this.choose(it);
      }
    });

    // 製作分頁的配方與材料：雙擊、中鍵看詳情
    const viewSample = (e) => {
      const cell = e.target.closest('[data-view]');
      if (!cell || (e.type === 'mousedown' && e.button !== 1)) return;
      e.preventDefault(); // 中鍵不要變成瀏覽器的自動捲動
      this.openSample(cell.dataset.view);
    };
    for (const type of ['mousedown', 'dblclick']) root.addEventListener(type, viewSample);

    this.dd = new DragDrop(root, {
      canDrag: (src, idx) => { const it = this.list(this.ctx(), src)?.get(idx); if (it?.safe) this.flash(LOCKED_TEXT); return !!it && !it.safe && !src.startsWith('give.') && !(src === 'shop' && this.swapOf(it)); }, // 從貨架拖出來 = 購買；以物易物只能從詳情交換
      item: (src, idx) => this.list(this.ctx(), src)?.get(idx) || null,
      canDrop: (src, idx, dst, didx, o) => this.canDrop(src, idx, dst, didx, o),
      drop: (src, idx, dst, didx, o) => this.mutate((c) => this.drop(c, src, idx, dst, didx, o)),
      dropOutside: () => {},
      isOutside: () => false,
      canSplit: (src) => src !== 'shop',
      dropNote: (src, idx, dst, n) => { const it = (dst === 'shop' || dst === 'sale') && this.list(this.ctx(), src)?.get(idx); return it ? `$${fmt(sellPart(it, n))}` : ''; },
      key: (code, src, idx) => this.itemKey(code, src, idx),
      click: (kind, src, idx, cell) => {
        const win = this.fw.winOf(cell);
        if (kind === 'middle') { if (win && /^(mod|ammo)\./.test(src)) this.fw.openPart(win.item, src.startsWith('mod.') ? idx : AMMO_SLOT); else this.mutate((c) => this.action(c, 'detail', src, idx)); }
        else if (kind === 'primary' && cell.dataset.install != null) this.mutate((c) => this.install(c, src, idx, cell.dataset.install === AMMO_SLOT ? AMMO_SLOT : +cell.dataset.install, win));
        else if (kind === 'primary' && src.startsWith('give.')) { const { at } = this.giving, i = +src.slice(5); this.giving.at = at?.i === i && at.slot === idx ? null : { i, slot: idx }; this.render(); }
        else if (kind === 'primary' && src.startsWith('mod.') && win) { win.modSel = idx; this.render(); }
        else if (src.startsWith(`${AMMO_SLOT}.`) && win) {
          if (kind === 'primary') { win.modSel = AMMO_SLOT; this.render(); } else this.mutate((c) => this.unload(c, win.item));
        }
        else if (kind !== 'primary') this.mutate((c) => this.action(c, kind, src, idx));
      },
    });
    // 詳情視窗的按鈕、改裝數值預覽
    const layer = $('stash-wins');
    layer.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      const win = this.fw.winOf(e.target);
      if (b && win) this.mutate((c) => this.panelAction(c, b.dataset.act, win));
    });
    layer.addEventListener('mouseover', (e) => {
      const win = this.fw.winOf(e.target);
      const stats = win && win.el.querySelector('.mp-stats');
      if (!stats || win.host || !ITEMS[win.item.id].weapon) return;
      const w = win.item;
      const cell = e.target.closest(`[data-install]:not([data-install="${AMMO_SLOT}"])`);
      const it = cell && this.list(this.ctx(), cell.dataset.src)?.get(+cell.dataset.idx);
      const key = it ? `${cell.dataset.src}${cell.dataset.idx}` : '';
      if (key === win.previewKey) return;
      win.previewKey = key;
      stats.innerHTML = statsHTML(w, it ? { slot: weaponSlots(w.id)[+cell.dataset.install], id: it.id } : null, win.vsItem);
    });

    // 位移技能：點技能格跳出選單，選了就關
    root.addEventListener('click', (e) => {
      const pop = $('skill-pop');
      if (e.target.closest('[data-skillpick]')) { this.openSkillPop(e.target.closest('[data-skillpick]')); return; }
      if (!pop.classList.contains('hidden') && !pop.contains(e.target)) pop.classList.add('hidden');
    });
    // 右上角 ≡：再按一次、點其他地方或按 Esc 都會關掉
    root.addEventListener('click', (e) => {
      const more = $('more-pop').classList;
      more.toggle('hidden', !e.target.closest('#btn-more') || !more.contains('hidden'));
    });
    $('skill-select').addEventListener('click', (e) => {
      const card = e.target.closest('[data-skill]');
      if (!card) return;
      const save = this.getSave();
      save.skill = card.dataset.skill;
      writeSave(save);
      $('skill-pop').classList.add('hidden');
      this.render();
    });
    // 準備：到選地圖畫面（3D 預覽）→ 進入戰局
    $('btn-ready').addEventListener('click', () => { if (this.shipTo) this.onShip?.(this.shipTo); else if (this.tableEmpty()) this.openDeploy(); });
    $('btn-hideout').addEventListener('click', () => { if (this.tableEmpty()) this.onHideout(); });
    // 暫存視窗：標題列拖曳移動、右鍵或連點兩下關閉，和詳情視窗一樣
    const table = this.tableWin.el, head = table.querySelector('.mp-head'), closeTable = () => { if (this.tableEmpty('關閉')) this.render(); };
    $('btn-table').addEventListener('click', () => { if (this.tabling) closeTable(); else { this.tabling = true; this.render(); } });
    $('btn-table-close').addEventListener('click', closeTable);
    $('btn-table-return').addEventListener('click', () => this.mutate(({ save }) => { if (this.filtering) { this.flash(FILTER_TEXT); return; } const left = returnTable(save); if (left) this.flash(`倉庫放不下，暫存還有 ${left} 件`); }));
    $('btn-sale').addEventListener('click', () => this.mutate((c) => this.sellAll(c)));
    $('btn-sale-return').addEventListener('click', () => this.mutate(({ save }) => returnSale(save, this.saleHomes)));
    head.addEventListener('pointerdown', (e) => { if (e.button === 0 && !e.target.closest('button')) this.fw.startMove(this.tableWin, e); });
    for (const type of ['contextmenu', 'dblclick']) head.addEventListener(type, (e) => { if (!e.target.closest('button')) closeTable(); });
    $('btn-deploy-back').addEventListener('click', () => this.closeDeploy());
    $('map-select').addEventListener('click', (e) => {
      const card = e.target.closest('[data-map]');
      if (card) this.pickMap(card.dataset.map);
    });
    // 3D 預覽（iframe）傳來的訊息：第一幀畫好了、在預覽裡按了 Esc
    window.addEventListener('message', (e) => {
      if (e.source !== $('map-frame').contentWindow || !this.choosingMap) return;
      if (e.data?.type === 'map-ready' && e.data.map === this.viewMap) $('deploy').classList.add('shown');
      if (e.data?.type === 'map-escape' && !$('btn-deploy').disabled) { window.focus(); this.closeDeploy(); }
    });
    // Dev：補齊武器、符文、召喚護符、刻印、配件、盔甲、背包、鑰匙、材料（每種補到製作、擴建或以物易物單次最多要用的數量）、醫療包、藥水與彈藥，倉庫升到滿級，再給 RESTOCK_MONEY 元
    $('btn-restock').addEventListener('click', () => this.mutate((c) => {
      const { stash } = c, { vault } = c.save.loadout;
      const grown = !!nextStash(c.save);
      c.save.stashLevel = STASH_LEVELS.length;
      stash.h = Math.max(stash.h, stashRows(c.save)); // 先擴建，補齊的東西才放得下
      const all = this.allItems(c);
      const owned = new Set([...all, ...all.flatMap((it) => Object.values(it.mods || {}))].filter(Boolean).map((it) => it.id));
      let added = 0;
      const put = (it) => stash.addGrow(it, 9999) === 0;
      // 武器、背包、頭盔、胸甲、鑰匙、符文與刻印、配件、彈藥、雜物裝在專用的箱子裡：先放進現有的箱子，都滿了就再發一個；散放在倉庫的也一起收
      const store = {};
      for (const [boxId, boxes] of [['box_weapons', all], ['box_packs', all], ['box_hats', all], ['box_wardrobe', all], ['box_keycase', all], ['box_silver', all.filter((b) => !holds(vault, b))], ['box_mods', all.filter((b) => !holds(vault, b))], ['box_ammo', all.filter((b) => !holds(vault, b))], ['box_junk', all], ['box_potion', all.filter((b) => !holds(vault, b))]]) {
        const own = boxes.filter((b) => b.id === boxId);
        store[boxId] = (it) => {
          if (own.some((b) => boxGrid(b).add(it) === 0)) return true;
          const b = makeItem(boxId);
          if (!put(b)) return put(it);
          own.push(b);
          return boxGrid(b).add(it) === 0 || put(it);
        };
        const probe = boxGrid(makeItem(boxId)); // probe：裝了東西的背包收不進箱子，留在原位
        for (const it of stash.items.filter((o) => !o.lock && !o.safe && ITEMS[o.id].cat !== 'box' && !ITEMS[o.id].kit && probe.accepts(o))) { stash.remove(it); store[boxId](it); }
      }
      for (const id of [...WEAPON_IDS, ...DEV_WEAPON_IDS]) if (!owned.has(id) && store.box_weapons(makeItem(id))) added++;
      // 刻印以前裝在改裝配件箱：移到銀片包
      for (const b of all.filter((o) => o.id === 'box_mods' && !holds(vault, o))) {
        const g = boxGrid(b);
        for (const it of g.items.filter((o) => ITEMS[o.id].cat === 'engrave')) { g.remove(it); store.box_silver(it); }
      }
      // 配件：裝在武器上的不算，每種都要有一個沒裝上的
      const loose = new Set(all.map((it) => it.id));
      let mods = 0;
      for (const id of MOD_ITEM_IDS) if (!loose.has(id) && store.box_mods(makeItem(id))) mods++;
      for (const id of [...RUNE_ITEM_IDS, ...DEV_SUMMON_IDS, ...ENGRAVE_ITEM_IDS]) if (!owned.has(id)) store.box_silver(makeItem(id));
      for (const id of ARMOR_IDS) if (!owned.has(id)) store[armorIndex(id) ? 'box_hats' : 'box_wardrobe'](makeItem(id));
      for (const id of PACK_IDS) if (!owned.has(id)) store.box_packs(makeItem(id));
      const costs = [...STASH_LEVELS.map((l) => l.cost), ...[...Object.values(ARMORY), ...Object.values(WORKSHOP)].flatMap((a) => a.costs), ...Object.values(BARTER).flatMap((goods) => Object.values(goods))];
      for (const [id, n] of [...RECIPES.filter((r) => !r.up).flatMap((r) => r.needs), ...costs.flatMap((x) => x?.items ?? [])]) if (stash.count(id) < n) store.box_junk(makeItem(id, n - stash.count(id)));
      // 鑰匙：沒有就發一把，有但用過了，把剩最多次的那把補滿
      let keys = 0;
      for (const id of KEY_ITEM_IDS) {
        const max = ITEMS[id].key.uses, mine = all.filter((it) => it?.id === id);
        if (!mine.length) { if (store.box_keycase(makeItem(id))) keys++; continue; }
        const best = max && mine.reduce((a, b) => (b.uses > a.uses ? b : a));
        if (best && best.uses < max) { best.uses = max; keys++; }
      }
      for (const id of AMMO_IDS) {
        const need = RESTOCK_AMMO - stash.count(id);
        if (need > 0) store.box_ammo(makeItem(id, need));
      }
      for (const id of Object.keys(POTIONS)) for (let n = all.filter((it) => it.id === id).length; n < RESTOCK_POTIONS; n++) store.box_potion(makeItem(id));
      for (const id of Object.keys(MEDKITS)) for (let n = all.filter((it) => it.id === id && !kitOpened(it)).length; n < RESTOCK_KITS; n++) put(makeItem(id));
      c.save.money += RESTOCK_MONEY;
      c.save.devForce = true; // 任務頁多出「強制交付」
      const got = [added && `${added} 把武器`, mods && `${mods} 個配件`, keys && `${keys} 把鑰匙`].filter(Boolean).join('、');
      this.flash(`${got ? `補齊了 ${got}、醫療包、藥水與彈藥` : '武器、配件與鑰匙已齊全，醫療包、藥水與彈藥已補滿'}，${grown ? '倉庫升到滿級，' : ''}獲得 $${fmt(RESTOCK_MONEY)}`);
    }));
    $('btn-market').addEventListener('click', () => this.mutate((c) => { if (!refreshMarket(c.save)) this.flash('資金不足'); }));
    $('btn-trust').addEventListener('click', () => this.mutate((c) => { maxTrust(c.save); this.flash('所有商人的信任已滿'); }));
    $('btn-unlock').addEventListener('click', () => this.mutate((c) => { unlockAll(c.save); this.flash('所有地圖、商人與任務商品已開放'); }));
    $('stash-dev').classList.toggle('hidden', !DEV_TOOLS); // 倉庫下面這一排只有開發版有
    $('btn-deploy').addEventListener('click', async () => {
      const save = this.getSave();
      save.map = this.deployMap;
      writeSave(save);
      if (await this.onDeploy()) $('map-frame').src = 'about:blank'; // 進戰局了：放掉預覽的 3D 場景
    });
    $('btn-sort').addEventListener('click', () => this.mutate(({ stash }) => stash.sort()));
    $('btn-reset').addEventListener('click', () => {
      if (!confirm(`確定要清除存檔 ${currentSlot()}「${this.getSave().name}」重新開始？`)) return;
      this.setSave(finishOpening(defaultSave())); // 重置不必再跑一次新手關
      writeSave(this.getSave());
      this.fw.closeAll();
      this.render();
    });
  }

  /** 託運畫面；onShip(地圖 id) 按下出發時呼叫 */
  openShipping(to, onShip) {
    this.reset();
    this.shipTo = to;
    this.onShip = onShip;
    showScreen('stash');
    this.render();
  }

  /** 離開託運畫面（物品由呼叫端用 deliverShipment 送進倉庫）；leaving：接著載入下一局，畫面留著但不能操作 */
  closeShipping(leaving = false) {
    this.leaving = leaving;
    $('stash').classList.toggle('leaving', leaving);
    if (leaving) this.fw.closeAll();
    else this.shipTo = null;
  }

  /** 倉庫（託運時是託運格）放不下的提示 */
  get fullText() { return this.shipTo ? '託運格放不下；背包要清空才能託運，鐵匣不能託運' : '倉庫已滿'; }

  /** 在藏身處按 Tab 或打開倉庫：固定從倉庫分頁開始，不停在上次看的分頁 */
  openStash() {
    this.tab = this.side = 'stash';
    this.expanding = false;
    this.render();
  }

  /** 從藏身處的倉庫架選「擴建倉庫」：倉庫分頁，擴建面板開著 */
  openStashUp() {
    this.tab = 'stash';
    this.expanding = true;
    this.render();
  }

  /** 倉庫升一級 */
  expandStash(c) {
    if (!upgradeStash(c.save, c.stash)) { this.flash('材料或資金不足'); return; }
    playMusic('upgrade');
    this.flash(`倉庫擴建到 ${c.save.stashLevel} 級`);
  }

  /** 費用清單：倉庫等級、錢與材料，夠的綠色、不夠的紅色 */
  costHTML(c, { stash, money, items = [] }) {
    return `<div class="cr-needs">${stash ? `<span class="${stashReady(c.save, { stash }) ? 'ok' : ''}">倉庫 ${stash} 級</span>` : ''}${money ? `<span class="${c.save.money >= money ? 'ok' : ''}">$${fmt(money)}</span>` : ''}${items.map(([id, n]) => {
      const have = c.stash.count(id);
      return `<span class="${have >= n ? 'ok' : ''}">${ITEMS[id].name} ${Math.min(have, n)}/${n}</span>`;
    }).join('')}</div>`;
  }

  /** 從藏身處的藥草台、工作台打開：直接到製作分頁的那個設施 */
  openCraft(station = 'herbs') {
    this.tab = 'craft';
    this.side = 'stash';
    this.showStation(station);
    this.render();
  }

  /** 製作分頁切到某個設施：有在做的就先選它 */
  showStation(station) {
    const now = craftAt(this.getSave(), station);
    this.craft.station = station;
    this.craft.up = false;
    if (now) this.craft.pick[station] = now.id;
  }

  /** 從藏身處的武器架、假人打開：直接到軍械廳分頁 */
  openArmory() {
    this.tab = 'armory';
    this.side = 'stash';
    this.render();
  }

  /** 升級更衣廳（dolls）或武器架（rack） */
  upgrade(c, id) {
    const { name } = ARMORY[id], cost = upgradeCost(c.save, id);
    if (cost && !stashReady(c.save, cost)) { this.flash(`倉庫要先升到 ${cost.stash} 級`); return; }
    if (!upgradeArmory(c.save, id, c.stash)) { this.flash('材料或資金不足'); return; }
    playMusic('upgrade');
    this.flash(`${name}升到 ${c.save.armory.level[id]} 級`);
  }

  /** 升級藥草台（herbs）或工作台（workbench） */
  upgradeStation(c, id) {
    if (!upgradeWorkshop(c.save, id, c.stash)) return;
    playMusic('upgrade');
    this.craft.up = false;
  }

  /** 軍械廳分頁打開時按 Shift＋左鍵：武器掛上武器架，盔甲、背包穿到有空位的假人身上。放不下回傳 false，不是這些東西回傳 null */
  toArmory(c, l, idx) {
    const it = l.get(idx), d = ITEMS[it.id];
    if (d.weapon) { const g = rackGrid(c.save); return !!g && transfer(l, idx, g); }
    if (!d.armor && !packOf(it)) return null;
    const slot = d.armor ? armorIndex(it.id) : DOLL_PACK;
    const n = c.save.armory.dolls.findIndex((_, i) => !dollList(c.save, i).get(slot));
    return n >= 0 && moveItem(l, idx, dollList(c.save, n), slot);
  }

  /** 製作按鈕：做好了就領取，否則開始做。只有倉庫放不下時要提示 */
  craftAction(c, recipe) {
    const mine = craftAt(c.save, recipe.station)?.id === recipe.id && craftDone(c.save, recipe.station);
    if (mine ? !collectCraft(c.save, recipe.station, c.stash) : startCraft(c.save, recipe, c.stash) === 'full') this.flash(this.fullText);
  }

  /** Esc：由主迴圈呼叫，滑鼠鎖定時瀏覽器不會送出這個按鍵 */
  escape() {
    const pop = $('skill-pop'), more = $('more-pop').classList;
    if (this.choosingMap) this.closeDeploy();
    else if (this.help.close()) { /* 先關說明 */ }
    else if (this.giving) this.closeGive();
    else if (!more.contains('hidden')) more.add('hidden');
    else if (!pop.classList.contains('hidden')) pop.classList.add('hidden');
    else if (!this.shipTo && this.tableEmpty()) this.onHideout();
  }

  /** 暫存清空了沒：清空了就收起視窗、回傳 true；還有東西就提醒，不能關閉視窗，也不能離開倉庫 */
  tableEmpty(verb = '離開') {
    const { save } = this.ctx(), n = this.leaving ? 0 : save.table?.length ?? 0;
    this.tabling = n > 0;
    if (!n) { if (verb === '離開') this.clearSale(); return true; }
    this.render();
    this.flash(`暫存還有 ${n} 件，清空後才能${verb}`);
    this.tableWin.el.animate([0, -8, 8, -5, 5, 0].map((x) => ({ translate: `${x}px` })), { duration: 320 });
    return false;
  }

  /** 正在看商人的交易頁（含黑市）：待售區看得到 */
  get selling() { return !!this.trader && this.sub !== 'quest'; }

  /** 離開交易頁：沒賣掉的放回倉庫 */
  clearSale() {
    const save = this.getSave();
    if (!save.sale?.length) return;
    returnSale(save, this.saleHomes);
    writeSave(save);
  }

  /** 畫面上的倉庫正在篩選：不能把東西放進去。右邊切到身上裝備、看不到倉庫時不算 */
  get filtering() { return this.filter !== 'all' && !this.shipTo && (this.tab === 'stash' || this.side === 'stash'); }

  /** 玩家動手把東西收進倉庫；篩選中不行 */
  putStash(c, l, idx) {
    if (this.filtering) this.flash(FILTER_TEXT);
    else if (!transfer(l, idx, c.stash)) this.flash(this.fullText);
  }

  /** 暫存視窗開著（託運時沒有） */
  get tableShown() { return this.tabling && !this.shipTo; }

  /** 畫暫存視窗，大小跟著內容（tableGrid）。第一次開在右欄下方，不蓋住倉庫 */
  renderTable(c) {
    const win = this.tableWin;
    win.el.classList.toggle('hidden', !this.tableShown);
    if (!this.tableShown) return;
    $('table-grid').innerHTML = gridHTML(c.table, 'table', { needs: this.needs, active: (it) => this.fw.has(it) });
    $('btn-table-return').disabled = c.table.isEmpty();
    if (win.x == null) {
      const col = document.querySelector('.stash-cols').getBoundingClientRect();
      win.x = col.right - win.el.offsetWidth;
      win.y = col.bottom - 64 - win.el.offsetHeight;
    }
    if (win.h === win.el.offsetHeight) this.fw.place(win);
    else { win.h = win.el.offsetHeight; this.fw.fit(win); } // 變大了：整個移回畫面內
  }

  /** 滑鼠指著物品時的按鍵：P 固定、L 鎖定（倉庫），4～9 快捷欄 */
  itemKey(code, src, idx) {
    const key = hotKey(code), mark = src === 'stash' && !this.shipTo && { KeyP: 'lock', KeyL: 'safe' }[code];
    if (!key && !mark || src === 'shop') return;
    this.mutate((c) => {
      const it = this.list(c, src)?.get(idx);
      if (!it) return;
      if (mark) this.toggleLock(it, mark);
      else assignHot(c.carry.items(), key, it);
    });
  }

  /** 正在選地圖（3D 預覽要用真正的滑鼠操作） */
  get choosingMap() { return !$('deploy').classList.contains('hidden'); }

  /** 離開倉庫畫面：放掉拖到一半的物品，關掉詳情視窗 */
  leave() {
    this.dd.cancel();
    this.fw.closeAll();
    this.help.close();
    this.closeGive();
    this.filter = 'all';
    $('skill-pop').classList.add('hidden');
    $('more-pop').classList.add('hidden');
    $('map-frame').src = 'about:blank';
  }

  /** 換存檔：關掉詳情視窗，回到倉庫分頁 */
  reset() {
    this.fw.closeAll();
    this.expanding = this.tabling = false;
    this.filter = 'all';
    this.tab = 'stash';
    this.side = 'stash';
    this.sub = 'shop';
    this.log = 'open';
    this.logSort = 'default';
    this.qsel = {};
    this.mailSel = this.greetFor = null;
    this.closeGive();
    $('skill-pop').classList.add('hidden');
  }

  /** 目前的商人（倉庫、信箱分頁時 null） */
  get trader() { return TRADER[this.tab] || null; }

  /** 目前的任務列表在 qsel 的代號：商人 id，或任務分頁的 quest.open／quest.done */
  get qkey() { return this.tab === 'quest' ? `quest.${this.log}` : this.tab; }

  /** 選中的信件（沒選或已刪掉就是最新的一封） */
  curMail(save) {
    const mail = save.mail || [];
    return mail.find((m) => m.id === this.mailSel) || mail[0] || null;
  }

  inMail(c, it) { return (c.save.mail || []).some((m) => m.items.includes(it)); }

  /** 存檔包成格子與欄位（直接用存檔裡的物品物件，不複製） */
  ctx() {
    const save = this.getSave();
    const lo = save.loadout;
    lo.runes ||= [null, null, null];
    lo.armor ||= [null, null];
    lo.pockets ||= [];
    lo.backpack ??= null;
    lo.vault ??= null;
    const pockets = pocketGrid(lo.pockets);
    return {
      save,
      armor: lo.armor,
      stash: this.shipTo ? shipGrid(save) : stashGrid(save),
      table: tableGrid(save),
      sale: saleGrid(save),
      pockets,
      carry: new Carry(pockets, () => lo.backpack),
      weapons: lo.weapons,
      runes: lo.runes,
    };
  }

  /** 操作存檔，完成後寫回並重畫 */
  mutate(fn) {
    if (this.leaving) return;
    const c = this.ctx(), spots = new Map(c.stash.items.map((it) => [it, { x: it.x, y: it.y, r: it.r }]));
    fn(c);
    for (const it of c.sale.items) if (spots.has(it)) this.saleHomes.set(it, spots.get(it));
    for (const it of this.allItems(c)) if ((it.lock || it.safe) && !c.stash.has(it)) { delete it.lock; delete it.safe; } // 離開倉庫就解除固定與鎖定
    tidyHot(this.allItems(c), c.carry.items());
    writeSave(c.save);
    this.render();
  }

  /** 所有物品（倉庫、身上，含背包與容器的內容） */
  allItems(c) {
    const lo = c.save.loadout;
    const deep = (it) => [it, ...(it.contents || []).flatMap(deep)];
    return [...c.stash.items, ...c.table.items, ...c.sale.items, ...c.pockets.items, ...c.weapons, ...c.runes, ...c.armor, lo.backpack, lo.vault, ...armoryItems(c.save)].filter(Boolean).flatMap(deep);
  }

  /** 可以打開格子的背包、容器：放在倉庫、背在假人身上；容器收在鐵匣、其他容器裡也行，背包收在行囊箱裡時必須是空的，不能打開 */
  canOpen(c, it) {
    if (this.shipTo && c.stash.has(it)) return false; // 託運的背包必須是空的
    return c.stash.has(it) || c.save.armory.dolls.some((d) => d.backpack === it)
      || !packOf(it) && [c.save.loadout.vault, ...c.stash.items].some((b) => boxOf(b) && holds(b, it));
  }

  list(c, src) {
    const [base, wid] = src.split('.');
    const win = wid ? this.fw.get(wid) : null;
    switch (base) {
      case 'stash': return gridList(c.stash);
      case 'table': return this.shipTo ? null : gridList(c.table, { swapFallback: c.stash });
      case 'give': { const q = QUEST[this.qsel[this.qkey]]; return q?.objectives[wid] && { readonly: true, get: (i) => this.giveSlots(c, q, +wid).slots[i] ?? null }; }
      case 'sale': return gridList(c.sale, { takeOnly: true, swapFallback: c.stash }); // 放進來走 toSale()
      case 'shop': return this.trader ? gridList(this.shopGrid(c, this.tab), { readonly: true }) : null;
      case 'mail': { const m = this.curMail(c.save); return m ? gridList(mailGrid(m), { takeOnly: true, swapFallback: c.stash }) : null; }
      case 'pocket': return gridList(c.pockets, { swapFallback: c.stash });
      case 'pack': return c.carry.pack ? gridList(c.carry.pack, { swapFallback: c.stash }) : null;
      case 'packslot': return packSlotList(() => c.save.loadout.backpack, (it) => { c.save.loadout.backpack = it; });
      case 'vault': return c.save.loadout.vault ? gridList(boxGrid(c.save.loadout.vault), { swapFallback: c.stash }) : null;
      case 'doll': return dollList(c.save, +wid);
      case 'rack': { const g = rackGrid(c.save); return g && gridList(g, { swapFallback: c.stash }); }
      case 'in': { const l = nestedList(src, (s) => this.list(c, s)); return l && { ...l, swapFallback: l.swapFallback ?? c.stash }; }
      case 'vaultslot': return vaultSlotList(() => c.save.loadout.vault, (it) => { c.save.loadout.vault = it; });
      case 'open': return win && innerGrid(win.item) && this.canOpen(c, win.item) ? gridList(innerGrid(win.item), { swapFallback: c.stash }) : null;
      case 'weapon': return {
        get: (i) => c.weapons[i] || null,
        set: (i, it) => { c.weapons[i] = it; },
        accepts: (it, i) => fitsSlot(it.id, i),
      };
      case 'rune': return {
        get: (i) => c.runes[i] || null,
        set: (i, it) => { c.runes[i] = it; },
        accepts: (it) => ITEMS[it.id].cat === 'rune',
      };
      case 'armor': return {
        get: (i) => c.armor[i] || null,
        set: (i, it) => { c.armor[i] = it; },
        accepts: (it, i) => armorFits(it.id, i),
      };
      case 'mod': return win && ITEMS[win.item.id].weapon ? this.partsOf(c, win.item) : null;
    }
    return null;
  }

  /** 候選配件的來源，裡面的背包與容器也算 */
  nestRoots(c) { return [['pocket', c.pockets], ['pack', c.carry.pack], ['vault', boxGrid(c.save.loadout.vault)], ['stash', c.stash]]; }

  /** 物品在哪一格：{ src, idx }（找不到 null）；收在沒打開的容器裡時 src 是 in.…，另外帶 holder */
  locate(c, it) {
    if (!it) return null;
    for (const src of ['shop', 'mail', 'weapon', 'armor', 'rune', 'packslot', 'vaultslot', 'pocket', 'pack', 'vault', 'stash', 'table', 'sale', 'rack', ...c.save.armory.dolls.map((_, i) => `doll.${i}`), ...this.fw.wins.filter((w) => !w.host).map((w) => `open.${w.id}`)]) {
      const l = this.list(c, src);
      if (!l) continue;
      const i = l.grid ? l.grid.indexOf(it) : slotIndexOf(l, it, 3);
      if (i >= 0) return { src, idx: i };
    }
    return locateNested(it, this.nestRoots(c)); // 從候選配件、彈藥打開的詳情：收在沒打開的容器裡
  }

  /** 商人的貨架格子：只放已開放的貨，依類別、大小排整齊；開放的貨變多才重排。能不能買另外查 offer() */
  shopGrid(c, tid) {
    if (this.marketing) return this.marketGrid(c);
    this.shops ||= new Map();
    let shop = this.shops.get(tid);
    if (!shop) {
      const goods = traderStock(tid).map((s) => {
        const it = buyItem(s);
        STOCK_OF.set(it, s);
        return it;
      });
      this.shops.set(tid, shop = { goods, key: null, grid: null });
    }
    const open = shop.goods.filter((it) => goodsOpen(c.save, tid, it.id)), key = open.map((it) => it.id).join();
    if (key !== shop.key) {
      shop.key = key;
      shop.grid = new Grid(STASH_W, 1, open, { noRotate: true });
      shop.grid.sort();
      shop.grid.h = Math.max(shop.grid.h, SHOP_MIN_ROWS);
    }
    return shop.grid;
  }

  /** 正在看黑市 */
  get marketing() { return this.sub === 'market' && this.tab === MARKET_TRADER; }

  /** 黑市的格子：換了貨才重排，賣掉的留在原位 */
  marketGrid(c) {
    const { items, changed } = openMarket(c.save), key = items.map((x) => x.id).join();
    if (changed) writeSave(c.save);
    if (this.market?.key !== key) {
      const goods = items.map((x) => {
        const s = marketStock(x), it = buyItem(s);
        STOCK_OF.set(it, s);
        return it;
      });
      const grid = new Grid(STASH_W, 1, goods, { noRotate: true });
      grid.sort();
      grid.h = Math.max(grid.h, SHOP_MIN_ROWS);
      this.market = { key, grid };
    }
    return this.market.grid;
  }

  /** 貨架上的物品現在能不能買（見 progress.js 的 offerOf） */
  offer(c, shopIt) {
    const s = STOCK_OF.get(shopIt);
    return s.market ? marketOffer(c.save, s.id) : offerOf(c.save, this.tab, s.id);
  }

  /** 貨架上的 shopIt 要用什麼換：[[物品 id, 數量]]；用錢買的回傳 null */
  swapOf(shopIt) { return this.trader && STOCK_OF.has(shopIt) && !STOCK_OF.get(shopIt).market ? barterOf(this.tab, STOCK_OF.get(shopIt).id) : null; }

  /** 用材料換貨架上的 shopIt，放進倉庫 */
  barter(c, shopIt) {
    const s = STOCK_OF.get(shopIt), offer = this.offer(c, shopIt), cost = { items: this.swapOf(shopIt) };
    if (!offer.ok) { this.flash(offer.why); return; }
    if (!canPay(c.save, c.stash, cost)) { this.flash('材料不足'); return; }
    // 先在複製品上扣材料，看空出來的位子放不放得下
    const trial = { ...c.save, stash: structuredClone(c.save.stash) }, room = stashGrid(trial);
    payCost(trial, room, cost);
    if (!room.canAdd(buyItem(s))) { this.flash(this.fullText); return; }
    payCost(c.save, c.stash, cost);
    recordSale(c.save, this.tab, s.id);
    c.stash.add(buyItem(s));
    this.flash(`換到 ${ITEMS[s.id].name}，放進倉庫`);
  }

  /** 收進倉庫，滿了放身上，再放不下就寄到信箱 */
  stow(c, it) {
    if (c.stash.add(it) > 0 && c.carry.add(it) > 0) stashOrMail(c.save, [it], { title: '放不下的東西', text: '倉庫和身上都滿了，先放在這裡。' });
  }

  /** 買下貨架上的物品 shopIt：扣錢與庫存、回傳新的物品（還沒開放、售完或錢不夠回傳 null） */
  pay(c, shopIt) {
    const s = STOCK_OF.get(shopIt);
    const offer = this.offer(c, shopIt);
    if (!offer.ok) { this.flash(offer.why); return null; }
    const price = buyPrice(s);
    if (c.save.money < price) { this.flash('資金不足'); return null; }
    c.save.money -= price;
    if (s.market) marketSold(c.save, s.id); else recordSale(c.save, this.tab, s.id);
    this.flash(`購買 ${ITEMS[s.id].name}${s.qty > 1 ? ' ×' + s.qty : ''}，花費 $${fmt(price)}`);
    return buyItem(s);
  }

  /** 直接買進倉庫 */
  buy(c, shopIt) {
    if (!c.stash.canAdd(buyItem(STOCK_OF.get(shopIt)))) { this.flash(this.fullText); return; }
    const it = this.pay(c, shopIt);
    if (it) c.stash.add(it);
  }

  /** 武器 w 的配件槽；彈匣超過新容量的彈藥退回倉庫。readonly：貨架上的武器只能看 */
  modList(c, w, readonly = false) {
    return weaponModList(w, () => {
      const def = effectiveDef(w);
      if (def.mag && w.mag > def.mag) {
        const ammo = w.ammo || def.ammo;
        this.stow(c, makeItem(ammo, w.mag - def.mag));
        w.mag = def.mag;
      }
    }, { swapFallback: c.stash, readonly });
  }

  /** 檢視中的武器的配件槽：貨架上、信件裡、鎖定的不能拆 */
  partsOf(c, w) { return this.modList(c, w, STOCK_OF.has(w) || this.inMail(c, w) || !!w.safe); }

  dropTarget(c, src, idx, dst, didx, opts) {
    const from = this.list(c, src);
    const [to, ti, o] = itemDropTarget(this.list(c, dst), didx, from?.get(idx), (w) => this.partsOf(c, w), opts, () => this.list(c, 'pack'));
    return { from, to, ti, o };
  }

  /**
   * 從貨架拖出來（購買）：用一件新的物品當來源，規劃放到 dst。
   * 來源欄位不接受任何東西（不會把換下來的物品「放回貨架」）。
   */
  buyTarget(c, idx, dst, didx, opts) {
    const shopIt = this.list(c, 'shop')?.get(idx);
    if (!shopIt || this.swapOf(shopIt) || !this.offer(c, shopIt).ok) return null;
    const it = buyItem(STOCK_OF.get(shopIt));
    let held = it;
    const from = { get: () => held, set: (i, x) => { held = x; }, accepts: () => false };
    const [to, ti, o] = itemDropTarget(this.list(c, dst), didx, it, (w) => this.partsOf(c, w), opts, () => this.list(c, 'pack'));
    return { shopIt, it, from, to, ti, o };
  }

  canDrop(src, idx, dst, didx, opts = {}) {
    const c = this.ctx();
    if ((dst === 'stash' || dst.startsWith('in.')) && this.filtering) return false; // 篩選中：不能堆疊、裝上或放進倉庫裡的物品
    if (src === 'shop') {
      if (dst === 'shop' || dst === 'sale') return false;
      const b = this.buyTarget(c, idx, dst, didx, opts);
      return b ? canMoveItem(b.from, 0, b.to, b.ti, b.o) : false;
    }
    if (!opts.split && this.ammoDropWeapon(c, src, idx, dst, didx)) return 'slot';
    const from = this.list(c, src);
    const a = from && from.get(idx);
    if (a?.safe) return false;
    if (dst === 'shop' || dst === 'sale') return a && this.trader && canSell(a) ? 'slot' : false;
    const t = this.dropTarget(c, src, idx, dst, didx, opts);
    if (opts.split) return planSplit(t.from, idx, t.to, t.ti, t.o, opts.split)?.kind || false;
    return canMoveItem(t.from, idx, t.to, t.ti, t.o);
  }

  /** 放下；opts.split：只拆出這個數量 */
  drop(c, src, idx, dst, didx, opts = {}) {
    if (dst === 'filter') { if (src !== 'stash' && !src.startsWith('in.stash/')) this.flash(FILTER_TEXT); return; } // 從篩選結果拿起又放回：沒事
    if (src === 'shop') {
      if (dst === 'sale') return;
      const b = this.buyTarget(c, idx, dst, didx, opts);
      if (!b || !canMoveItem(b.from, 0, b.to, b.ti, b.o)) { this.flash('放不進這裡'); return; }
      if (!this.pay(c, b.shopIt)) return;
      moveItem(b.from, 0, b.to, b.ti, b.o);
      if (b.it.qty > 0 && b.from.get(0) === b.it) this.stow(c, b.it); // 堆疊後剩下的進倉庫
      return;
    }
    if (dst === 'shop') { this.sell(c, src, idx, opts.split); return; }
    if (dst === 'sale') { this.toSale(c, src, idx, opts.split); return; }
    const gun = !opts.split && this.ammoDropWeapon(c, src, idx, dst, didx);
    if (gun) { this.loadAmmo(c, gun, this.list(c, src).get(idx).id); return; }
    const t = this.dropTarget(c, src, idx, dst, didx, opts);
    if (opts.split) {
      const split = planSplit(t.from, idx, t.to, t.ti, t.o, opts.split);
      if (split) split(); else this.flash('放不進這裡');
    } else if (!moveItem(t.from, idx, t.to, t.ti, t.o)) this.flash('放不進這裡');
  }

  /** 能不能賣；不能就提示原因 */
  sellable(it) {
    const why = it.safe ? LOCKED_TEXT : canSell(it) ? '' : isFilled(it) ? '裡面還有物品，清空後才能賣' : '這件物品無法出售';
    if (why) this.flash(why);
    return !why;
  }

  /** 放進待售區；n：只放這個數量 */
  toSale(c, src, idx, n = 0) {
    const l = this.list(c, src), it = l?.get(idx);
    if (!it || !this.sellable(it)) return;
    const store = { add: (x) => c.sale.addGrow(x, Infinity) };
    if (n > 0 && n < it.qty) transferSplit(l, idx, store, n); else transfer(l, idx, store);
  }

  /** 賣掉待售區的全部 */
  sellAll(c) {
    for (const it of c.sale.items.filter(canSell)) {
      c.save.money += sellValue(it);
      c.sale.remove(it);
    }
  }

  /** 直接賣給目前的商人；n：只賣這個數量 */
  sell(c, src, idx, n = 0) {
    const l = this.list(c, src);
    const it = l && l.get(idx);
    if (!it || !this.trader || !this.sellable(it)) return;
    const part = n > 0 && n < it.qty, v = sellPart(it, n);
    c.save.money += v;
    if (part) it.qty -= n;
    else if (l.grid) l.grid.remove(it); else l.set(idx, null);
    this.flash(`${ITEMS[it.id].name}賣給${this.trader.person}，獲得 $${fmt(v)}`);
  }

  /** 改裝面板的候選配件：裝進第 slotIdx 槽 */
  install(c, src, idx, slotIdx, win) {
    if (win?.item.safe) this.flash(LOCKED_TEXT);
    else if (win && slotIdx === AMMO_SLOT) this.loadAmmo(c, win.item, this.list(c, src).get(idx).id);
    else if (win) moveItem(this.list(c, src), idx, this.list(c, `mod.${win.id}`), slotIdx);
  }

  /** 裝填用的彈藥來源：先用倉庫的，不夠再用身上的，都包含裡面的背包與容器 */
  ammoSources(c) { return nestedSources([['stash', c.stash], ['pocket', c.pockets], ['pack', c.carry.pack]]); }

  /** 裝填武器；換下來的收進倉庫 */
  loadAmmo(c, w, id) {
    loadNow(w, id, (a, n) => this.ammoSources(c).reduce((got, [, g]) => got + g.consume(a, n - got), 0),
      (a, n) => this.stow(c, makeItem(a, n)));
  }

  /** 右鍵彈匣格：退出彈藥，放進倉庫 */
  unload(c, w) {
    if (this.partsOf(c, w).readonly) return;
    if (unloadAmmo(w, (id, n) => c.stash.add(makeItem(id, n)))) this.flash(this.fullText);
  }

  /** 彈藥拖到出戰武器的武器欄或彈匣格：回傳那把武器，不是這種情況回傳 null */
  ammoDropWeapon(c, src, idx, dst, didx) {
    const it = ['stash', 'table', 'pocket', 'pack', 'open', 'in'].includes(src.split('.')[0]) ? this.list(c, src)?.get(idx) : null;
    const w = dst === 'weapon' ? c.weapons[didx] : dst.startsWith(`${AMMO_SLOT}.`) ? this.fw.get(dst.slice(5))?.item : null;
    return it && w && ammoFits(w, it.id) && !it.safe && !this.partsOf(c, w).readonly ? w : null;
  }

  /** 配件快速安裝：優先出戰武器的空槽，否則換掉第一把能裝的 */
  quickInstall(c, src, idx) {
    const it = this.list(c, src).get(idx);
    const slot = modSlotOf(it.id);
    const fits = c.weapons.filter((w) => w && modFits(it.id, w.id));
    const w = fits.find((x) => !(x.mods && x.mods[slot])) || fits[0];
    if (!w) return false;
    moveItem(this.list(c, src), idx, this.modList(c, w), weaponSlots(w.id).indexOf(slot));
    this.flash(`${ITEMS[it.id].name}裝在${ITEMS[w.id].name}上`);
    return true;
  }

  /** 武器放進出戰欄：有空的對應欄位就放，否則和第一個對應欄位交換 */
  equipWeapon(c, src, idx) {
    const it = this.list(c, src).get(idx);
    const slots = slotsFor(it.id);
    const s = slots.find((i) => !c.weapons[i]) ?? slots[0];
    if (!moveItem(this.list(c, src), idx, this.list(c, 'weapon'), s)) this.flash('換下來的武器放不下');
  }

  /** 穿上盔甲、背上背包、裝上符文與鐵匣 */
  equipGear(c, src, idx) {
    const it = this.list(c, src).get(idx);
    const cat = ITEMS[it.id].cat;
    let ok;
    if (cat === 'weapon') { this.equipWeapon(c, src, idx); return; }
    if (cat === 'rune') {
      const s = c.runes.findIndex((r) => !r); // 只裝不換：不知道要換掉哪一個
      if (s < 0) return;
      ok = moveItem(this.list(c, src), idx, this.list(c, 'rune'), s);
    } else if (packOf(it)) ok = moveItem(this.list(c, src), idx, this.list(c, 'packslot'), 0);
    else if (isVault(it)) ok = moveItem(this.list(c, src), idx, this.list(c, 'vaultslot'), 0);
    else ok = moveItem(this.list(c, src), idx, this.list(c, 'armor'), armorIndex(it.id));
    if (!ok) this.flash('換下來的裝備放不下');
  }

  /** 點擊。detail 雙擊、中鍵（詳情）/ secondary 右鍵（換上裝備，不搬移；貨架上是購買）/ move Shift＋左鍵（搬移）/ equip Alt＋左鍵（只裝備） */
  action(c, kind, src, idx) {
    const l = this.list(c, src);
    const it = l && l.get(idx);
    if (!it) return;
    if (kind === 'detail') { this.openDetail(c, it); return; }
    if (src === 'shop') { if (this.swapOf(it)) this.openDetail(c, it); else this.buy(c, it); return; } // 右鍵：直接買進倉庫；以物易物只打開詳情
    if (l.readonly) return;
    if (it.safe) { this.flash(LOCKED_TEXT); return; }
    if (src === 'sale') { if (kind === 'move' && !transfer(l, idx, c.stash)) this.flash(this.fullText); return; } // 只能放回倉庫，不受篩選限制
    if (kind === 'equip') { this.equipOnly(c, src, idx); return; }
    if (kind === 'move' && this.selling) { this.toSale(c, src, idx); return; }
    if (kind === 'move') { this.moveOnly(c, src, idx); return; }
    if (canWear(it)) this.equipOnly(c, src, idx);
  }

  /**
   * Shift＋左鍵：搬移。拿到身上時，對應的裝備欄空著就直接穿上，有東西才放進口袋與背包。軍械廳分頁打開時，武器、盔甲、背包先放上展示的空位。
   * 商人的交易頁不走這裡，改成放進待售區（toSale）。暫存開著：其他地方 → 暫存、暫存 → 倉庫。沒開著：打開的容器、倉庫 ↔ 口袋與背包，其他都收進倉庫
   */
  moveOnly(c, src, idx) {
    const l = this.list(c, src), it = l.get(idx);
    if (this.tableShown) {
      if (src === 'table') this.putStash(c, l, idx);
      else transfer(l, idx, { add: (x) => c.table.addGrow(x, Infinity) });
      return;
    }
    const inBox = src.startsWith('open.') || src.startsWith('in.'), box = inBox ? null : this.openBox(it);
    if (box && transfer(l, idx, box)) return;
    const picked = this.filtering && src.startsWith('in.stash/'); // 篩選結果裡、收在容器中的：和倉庫裡的一樣，拿到身上
    if (this.tab === 'armory' && (picked || ['stash', 'pocket', 'pack', 'open'].includes(src.split('.')[0]))) {
      const ok = this.toArmory(c, l, idx);
      if (ok === false) this.flash('軍械廳沒有空位');
      if (ok !== null) return;
    }
    if (src === 'mail') { if (!transfer(l, idx, c.stash)) this.flash(this.fullText); return; }
    const packed = src.startsWith('open.') && packOf(this.fw.get(src.slice(5)).item); // 倉庫裡打開的背包
    if (src !== 'stash' && !packed && !picked) { this.putStash(c, l, idx); return; }
    if (this.freeSlot(c, it)) this.equipGear(c, src, idx);
    else if (isVault(it)) this.flash('貼身鐵匣只能裝備或放在倉庫');
    else if (boxOf(it)) { if (!this.toVault(c, l, idx)) this.flash('這個容器只能放在倉庫，雙擊打開'); }
    else if (!transfer(l, idx, c.carry) && !(packed && !this.filtering && transfer(l, idx, c.stash))) this.flash('口袋和背包都放不下');
  }

  /** 身上有沒有空的裝備欄可以穿 it（武器、符文、盔甲、背包、鐵匣） */
  freeSlot(c, it) {
    const { cat } = ITEMS[it.id], lo = c.save.loadout;
    return cat === 'weapon' ? slotsFor(it.id).some((i) => !c.weapons[i])
      : cat === 'rune' ? c.runes.some((r) => !r)
      : cat === 'armor' ? !c.armor[armorIndex(it.id)]
      : packOf(it) ? !lo.backpack : isVault(it) && !lo.vault;
  }

  /** Alt＋左鍵：只裝備 */
  equipOnly(c, src, idx) {
    if (['weapon', 'armor', 'rune', 'packslot', 'vaultslot'].includes(src)) return; // 已經穿著
    const it = this.list(c, src).get(idx), { cat } = ITEMS[it.id];
    if (['weapon', 'armor', 'rune'].includes(cat) || packOf(it) || isVault(it)) this.equipGear(c, src, idx);
    else if (modSlotOf(it.id) && !this.quickInstall(c, src, idx)) this.flash('出戰武器裝不上');
  }

  /** 放進裝備中的貼身鐵匣；沒裝鐵匣或放不下回傳 false */
  toVault(c, list, idx) {
    const g = boxGrid(c.save.loadout.vault);
    return !!g && transfer(list, idx, g);
  }

  /** 最上層那個打開著、裝得下 it 的容器格子 */
  openBox(it) {
    const c = this.ctx();
    return [...this.fw.wins].sort((a, b) => b.t - a.t).filter((w) => !w.info && !w.host && this.canOpen(c, w.item))
      .map((w) => boxGrid(w.item)).find((g) => g?.accepts(it)) ?? null;
  }

  /** 固定（lock）或鎖定（safe）倉庫裡的物品，兩種只能選一種。整理、補齊軍械庫都不會動到它；鎖定的還不能移動、出售、使用 */
  toggleLock(it, mark) {
    const on = !it[mark];
    delete it.lock;
    delete it.safe;
    if (on) it[mark] = true;
  }

  openDetail(c, it) {
    this.fw.toggle(it, { modSel: 0 });
  }

  /** 製作分頁的成品或材料：同一種共用一個樣品，再開一次就是關閉 */
  openSample(id) {
    if (!this.samples.has(id)) this.samples.set(id, makeItem(id));
    this.fw.toggle(this.samples.get(id), { sample: true, modSel: 0 });
    this.render();
  }

  panelAction(c, act, win) {
    const it = win.item;
    if (act === 'close') { this.fw.close(win); return; }
    if (act === 'lock' || act === 'safe') { this.toggleLock(it, act); return; }
    if (act === 'flip') { win.info = !win.info; win.fitted = false; return; }
    if (act === 'tidy') { boxGrid(it).tidy(); return; }
    if (win.host) {
      const parts = this.partsOf(c, win.host);
      if (act === 'detach' && win.item.loaded) this.unload(c, win.host);
      else if (act === 'detach' && !parts.readonly && !transfer(parts, partPlace(win), c.stash)) this.flash(this.fullText);
      return;
    }
    const loc = this.locate(c, it);
    if (!loc) return;
    if (act === 'buy') { this.buy(c, it); return; }
    if (act === 'swap') { this.barter(c, it); return; }
    const l = this.list(c, loc.src);
    if (it.safe && !['repair', 'insure'].includes(act)) { this.flash(LOCKED_TEXT); return; }
    if (act === 'equip') this.equipGear(c, loc.src, loc.idx);
    else if (act === 'store' && (loc.src === 'mail' || loc.src === 'sale')) { if (!transfer(l, loc.idx, c.stash)) this.flash(this.fullText); } // 領取不受篩選限制
    else if (act === 'unequip' || act === 'store') this.putStash(c, l, loc.idx);
    else if (act === 'carry') { if (!transfer(l, loc.idx, c.carry)) this.flash('口袋和背包都放不下'); }
    else if (act === 'vault') { if (!this.toVault(c, l, loc.idx)) this.flash('貼身鐵匣放不下'); }
    else if (act === 'install') { if (!this.quickInstall(c, loc.src, loc.idx)) this.flash('出戰武器裝不上'); }
    else if (act === 'sell') { this.sell(c, loc.src, loc.idx); this.fw.close(win); }
    else if (act === 'repair') this.repairItems(c, [it]);
    else if (act === 'insure') this.insureItems(c, [it]);
  }

  /** 帶去戰局、陣亡會弄丟的東西：身上、口袋與背包，不含貼身鐵匣 */
  carried(c) {
    return [...c.weapons, ...c.armor, ...c.runes, c.save.loadout.backpack, ...c.pockets.items, ...(c.carry.pack?.items ?? [])].filter(Boolean);
  }

  repairItems(c, items) {
    const list = items.filter((it) => repairPrice(it) > 0), cost = list.reduce((sum, it) => sum + repairPrice(it), 0);
    if (!list.length) return;
    if (c.save.money < cost) { this.flash('資金不足'); return; }
    c.save.money -= cost;
    list.forEach(repairItem);
    this.flash(`修好${list.length > 1 ? ` ${list.length} 件裝備` : ITEMS[list[0].id].name}，花費 $${fmt(cost)}`);
  }

  insureItems(c, items) {
    const list = items.filter((it) => premiumOf(it) > 0);
    if (!list.length) return;
    const cost = insure(c.save, list);
    this.flash(cost == null ? '資金不足' : `${list.length > 1 ? ` ${list.length} 件裝備` : ITEMS[list[0].id].name}已投保，花費 $${fmt(cost)}`);
  }

  /** 出戰裝備下方：全部修理、全部投保 */
  careHTML(c) {
    const items = this.carried(c), sum = (price) => items.reduce((s, it) => s + price(it), 0);
    const fix = sum(repairPrice), cover = insuranceOpen(c.save) ? sum(premiumOf) : 0;
    const button = (id, label, cost) => (cost ? `<button data-care="${id}" class="${c.save.money < cost ? 'dim' : ''}">${label} $${fmt(cost)}</button>` : '');
    return button('repair', '全部修理', fix) + button('insure', '全部投保', cover);
  }

  /** 出發前的提醒：會啞火的武器、沒投保的裝備 */
  deployNotes() {
    const c = this.ctx(), items = this.carried(c);
    const old = c.weapons.filter((it) => it && hasDur(it) && durK(it) < WORN && jamChance(effectiveDef(it), it) > 0);
    const bare = insuranceOpen(c.save) ? items.filter((it) => premiumOf(it) > 0).length : 0;
    const grave = gravePlace(c.save);
    return [grave && `墓碑在${grave}，去其他地圖就會消失`, ...old.map((it) => `${ITEMS[it.id].name}太舊，可能${jamName(effectiveDef(it))}`), bare && `${bare} 件裝備沒有投保`].filter(Boolean);
  }

  /** 詳情面板的按鈕（依種類與所在位置） */
  detailButtons(c, it, loc) {
    const d = ITEMS[it.id];
    const btns = [];
    if (loc.src === 'shop') {
      const price = buyPrice(STOCK_OF.get(it)), offer = this.offer(c, it);
      if (!offer.ok) return [{ act: 'buy', label: offer.why, cls: 'dim' }, { act: 'close', label: '關閉' }];
      const swap = this.swapOf(it);
      if (swap) return [{ act: 'swap', label: `交換${offer.tag ? `（${offer.tag}）` : ''}`, cls: canPay(c.save, c.stash, { items: swap }) ? '' : 'dim' }, { act: 'close', label: '關閉' }];
      return [{ act: 'buy', label: `購買 $${fmt(price)}${offer.tag ? `（${offer.tag}）` : ''}`, cls: c.save.money < price ? 'dim' : '' }, { act: 'close', label: '關閉' }];
    }
    if (loc.src === 'mail') return [{ act: 'store', label: '領取到倉庫' }, { act: 'carry', label: '領取到口袋／背包' }, { act: 'close', label: '關閉' }];
    if (loc.src === 'sale') return [{ act: 'store', label: '放回倉庫' }, { act: 'sell', label: `賣給${this.trader.person} $${fmt(sellValue(it))}` }, { act: 'close', label: '關閉' }];
    if (loc.src === 'craft') return [{ act: 'close', label: '關閉' }];
    const worn = ['weapon', 'armor', 'rune', 'packslot', 'vaultslot'].includes(loc.src);
    if (worn) btns.push({ act: 'unequip', label: this.shipTo ? '放進託運格' : '卸到倉庫' });
    else if (d.weapon || d.armor || d.rune || packOf(it) || isVault(it)) btns.push({ act: 'equip', label: packOf(it) ? '背上' : d.armor ? '穿上' : '裝備' });
    if (!boxOf(it) && (loc.src === 'stash' || loc.src === 'table' || loc.src === 'vault' || /^(open|in)\./.test(loc.src))) btns.push({ act: 'carry', label: '放入口袋／背包' });
    if (!worn && loc.src !== 'vault' && boxGrid(c.save.loadout.vault)?.accepts(it)) btns.push({ act: 'vault', label: '放進鐵匣' });
    if (['table', 'pocket', 'pack', 'vault', 'rack', 'doll'].includes(loc.src.split('.')[0])) btns.push({ act: 'store', label: this.shipTo ? '放進託運格' : '存入倉庫' });
    if (modSlotOf(it.id)) btns.push({ act: 'install', label: '裝到出戰武器' });
    const cost = this.shipTo ? 0 : repairPrice(it); // 還在路上，不能修理
    if (cost) btns.push({ act: 'repair', label: `修理 $${fmt(cost)}`, cls: c.save.money < cost ? 'dim' : '' });
    const premium = insuranceOpen(c.save) && !this.trader ? premiumOf(it) : 0;
    if (premium) btns.push({ act: 'insure', label: `投保 $${fmt(premium)}`, cls: c.save.money < premium ? 'dim' : '' });
    if (this.trader && canSell(it)) btns.push({ act: 'sell', label: `賣給${this.trader.person} $${fmt(sellValue(it))}` });
    else if (this.trader && isFilled(it)) btns.push({ act: 'sell', label: '清空後才能賣', cls: 'dim' });
    btns.push({ act: 'close', label: '關閉' });
    return btns;
  }

  /** 位移技能選單：開在技能格下方 */
  openSkillPop(cell) {
    const pop = $('skill-pop');
    pop.classList.remove('hidden');
    const r = cell.getBoundingClientRect();
    const h = pop.offsetHeight, w = pop.offsetWidth;
    pop.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    pop.style.top = `${r.bottom + 6 + h > innerHeight ? Math.max(8, r.top - h - 6) : r.bottom + 6}px`;
  }

  /** 準備：切到選地圖畫面。onBack：不選了要回哪裡（省略＝回倉庫） */
  openDeploy(onBack = null) {
    this.deployBack = onBack;
    $('btn-deploy-back').textContent = onBack ? '返回藏身處' : '返回倉庫';
    $('skill-pop').classList.add('hidden');
    this.fw.closeAll();
    showScreen('deploy');
    this.viewMap = this.deployMap = null;
    const save = this.getSave();
    $('deploy-clock').textContent = clockText(save.clock);
    $('deploy-notes').innerHTML = this.deployNotes().map((t) => `<div>${t}</div>`).join('');
    this.pickMap(mapOpen(save, DEPLOY_DEFAULT_MAP) ? DEPLOY_DEFAULT_MAP : DEPLOY_MAPS.findLast((m) => mapOpen(save, m.id)).id);
  }

  /** 回倉庫（放掉預覽的 3D 場景） */
  closeDeploy() {
    clearTimeout(this.mapTimer);
    $('deploy').classList.remove('shown');
    $('map-frame').src = 'about:blank';
    if (this.deployBack) { this.deployBack(); return; }
    showScreen('stash');
    this.render();
  }

  /** 選地圖：背景用地圖預覽器（maps.html 的嵌入模式）顯示 3D 全圖，不標出生點。還沒開放的只能隔著霧看，不能出發 */
  pickMap(id) {
    if (this.viewMap === id || $('btn-deploy').disabled) return; // disabled＝正在進戰局
    const save = this.getSave(), open = mapOpen(save, id), info = mapInfo(id);
    this.viewMap = id;
    this.deployMap = open ? id : null;
    const root = $('deploy'), wasShown = root.classList.contains('shown');
    root.classList.remove('shown');
    clearTimeout(this.mapTimer);
    // 等舊地圖淡出再換，載入時的空白才不會閃出來
    this.mapTimer = setTimeout(() => {
      if (this.choosingMap) $('map-frame').src = `${import.meta.env.BASE_URL}maps.html?embed=1&map=${id}${open ? '' : '&locked=1'}`;
    }, wasShown ? 250 : 0);
    root.classList.toggle('locked', !open);
    $('map-select').innerHTML = DEPLOY_MAPS.map((m) => {
      const locked = !mapOpen(save, m.id);
      return `<button type="button" class="${id === m.id ? 'on' : ''}${locked ? ' locked' : ''}" data-map="${m.id}"${id === m.id ? ' aria-current="true"' : ''}>${m.name}${locked ? LOCK_ICON : ''}</button>`;
    }).join('');
    $('deploy-info').querySelector('h2').textContent = info.name;
    $('deploy-info').querySelector('p').textContent = open ? info.desc : `尚未開放：${mapUnlockText(id)}`;
  }

  /** 商人說話（接受、交付任務時取代寒暄） */
  say(lines) {
    this.greetFor = this.tab;
    const el = $(this.tab === 'quest' ? 'log-say' : 'trader-say');
    el.textContent = lines.join('\n');
    el.hidden = !lines.length;
  }

  /** 目標 i 的交付格：slots 每格會交出的武器或盔甲（沒有是 null），choices 可以選的。其他物品沒有格子 */
  giveSlots(c, q, i) {
    const o = q.objectives[i], left = objNeed(o) - givenOf(c.save, q, i), choices = left ? giveChoices(c.save, o, c.stash) : [];
    const mine = this.giving?.pick[i] ?? [], ok = new Set(choices.filter((x) => !x.why).map((x) => x.it));
    const auto = autoGear(choices, o, left).filter((it) => !mine.includes(it));
    return { choices, slots: Array.from({ length: left }, (_, n) => (mine[n] === null ? null : ok.has(mine[n]) ? mine[n] : auto.shift() ?? null)) };
  }

  /** 目標 i（雜物、任務道具）這次要交幾個，預設能交的全部 */
  giveQty(c, q, i) {
    const o = q.objectives[i], max = Math.min(objNeed(o) - givenOf(c.save, q, i), giveCount(c.save, o, c.stash));
    return Math.max(0, Math.min(max, this.giving?.pick[i] ?? max));
  }

  /** 在清單選了 it：放進正在選的格子，已經在別格就對調，再選一次是取消 */
  choose(it) {
    const c = this.ctx(), { pick, at: { i, slot } } = this.giving;
    const { slots } = this.giveSlots(c, QUEST[this.giving.id], i), from = slots.indexOf(it), next = slots.map((x) => x ?? undefined);
    if (from === slot) next[slot] = null;
    else { if (from >= 0) next[from] = next[slot]; next[slot] = it; }
    pick[i] = next;
    this.giving.at = null;
    this.render();
  }

  closeGive() {
    this.giving = null;
    $('give-pop').classList.add('hidden');
  }

  /** 照目前選的會交出什麼：rows 還沒交完的目標 { i, o, left, n 這次交幾個, slots, choices }，all 交完任務就能完成 */
  givePlan(c, q) {
    const rows = q.objectives.flatMap((o, i) => {
      const left = objNeed(o) - givenOf(c.save, q, i);
      if (!turnsIn(o) || !left) return [];
      if (!picksGear(o)) return [{ i, o, left, n: this.giveQty(c, q, i) }];
      const gear = this.giveSlots(c, q, i);
      return [{ i, o, left, n: gear.slots.filter(Boolean).length, ...gear }];
    });
    return { rows, all: canComplete(c.save, q, c.stash) && rows.every((r) => r.n === r.left) };
  }

  /** 交出選好的東西；這次交完就完成任務 */
  give(c) {
    const q = QUEST[this.qsel[this.qkey]], { rows, all } = this.givePlan(c, q);
    const picks = Object.fromEntries(rows.map((r) => [r.i, r.slots?.filter(Boolean) ?? r.n]));
    this.closeGive();
    if (all) { if (completeQuest(c.save, q, c.stash, picks)) this.questDone(c, q); } else for (const r of rows) giveItems(c.save, q, r.i, c.stash, picks[r.i]);
  }

  /** 按下「交付」：有東西要挑就開視窗（武器都不符合時也開，看得到原因），只有任務道具或不用交東西的直接交付 */
  openGive(c, q) {
    const { rows, all } = this.givePlan(c, q);
    if (!all && !rows.some((r) => giveChoices(c.save, r.o, c.stash).length)) this.flash('目標還沒達成');
    else if (rows.some((r) => !ITEMS[r.o.item]?.quest)) this.giving = { id: q.id, pick: {}, at: null };
    else this.give(c);
  }

  questDone(c, q) {
    this.say(q.complete.map((p) => speech(c.save, q.trader, p)));
    questToast({ head: '任務完成', title: q.title });
  }

  /** 交付視窗 */
  renderGive(c) {
    const pop = $('give-pop'), q = QUEST[this.qsel[this.qkey]];
    if (!this.giving) return;
    if (this.giving.id !== q?.id || (this.tab !== 'quest' && (!this.trader || this.sub !== 'quest'))) { this.closeGive(); return; }
    const { rows, all } = this.givePlan(c, q), { at } = this.giving, top = pop.querySelector('.gp-body')?.scrollTop ?? 0;
    const withParts = rows.some((r) => r.o.type !== 'custom' && r.slots?.some((it) => modCount(it)));
    const step = (r, d, off) => `<button data-step="${d}" data-i="${r.i}" aria-label="${d < 0 ? '少一個' : '多一個'}"${off ? ' disabled' : ''}>${d < 0 ? '−' : '＋'}</button>`;
    const stock = (r) => Math.min(r.left, giveCount(c.save, r.o, c.stash));
    pop.innerHTML = `<div class="gp-box boxed"><div class="gp-head"><b>${q.title}</b><button data-gclose="1" aria-label="關閉">✕</button></div>
      <div class="gp-body">${rows.map((r) => (r.slots
        ? `<div class="gp-obj"><div class="gp-line"><span>${objText(r.o)}</span><b class="${r.n === r.left ? 'ok' : ''}">${r.n}/${r.left}</b></div>
          <div class="gp-slots">${r.slots.map((it, n) => itemCell(it, `give.${r.i}`, n, { emptyLabel: '選擇', cls: at?.i === r.i && at.slot === n ? 'active' : '' })).join('')}</div>${at?.i === r.i ? this.pickHTML(r) : ''}</div>`
        : `<div class="gp-obj gp-line">${itemCell(makeItem(r.o.item), 'sample', r.i, { noBadge: true })}<span>${ITEMS[r.o.item].name}</span>${step(r, -1, r.n <= 0)}<b class="${r.n === r.left ? 'ok' : ''}">${r.n}/${r.left}</b>${step(r, 1, r.n >= stock(r))}</div>`)).join('')}</div>
      <div class="gp-foot"><button data-gok="1" class="${all ? 'primary' : ''}"${rows.some((r) => r.n) ? '' : ' disabled'}>${withParts ? '連同配件' : ''}交付${all ? '並完成任務' : ''}</button></div></div>`;
    pop.classList.remove('hidden');
    pop.querySelector('.gp-body').scrollTop = top;
    if (at) pop.querySelector('.gp-list')?.scrollIntoView({ block: 'nearest' });
  }

  /** 交付視窗裡可以放進這一格的裝備清單 */
  pickHTML({ choices, slots }) {
    const now = slots[this.giving.at.slot];
    this.pickList = choices;
    return `<div class="gp-list">${choices.map(({ it, src, holder, why }, n) => {
      const parts = [...partNames(it), ...Object.values(it.mods ?? {}).filter((m) => m && !ITEMS[m.id].mod).map((m) => ITEMS[m.id].name)].join('、');
      const where = WHERE[src.replace('in.', '').split('/')[0]] + (holder ? `・${ITEMS[holder.id].name}` : '');
      return `<div class="gp-row ${why ? 'no' : it === now ? 'on' : ''}" data-pick="${n}">${itemCell(it, 'pick', n)}<div class="gp-text"><b>${ITEMS[it.id].name}</b>${parts ? `<span class="gp-parts">${parts}</span>` : ''}<span>${where}・耐久 ${Math.round(durK(it) * 100)}%・$${fmt(itemValue(it))}${slots.includes(it) && it !== now ? '・已在其他格' : ''}</span>${why ? `<span class="gp-why">${why}</span>` : ''}</div><button data-look="1">詳情</button></div>`;
    }).join('') || '<p class="dim">沒有可以交的裝備</p>'}</div>`;
  }

  /** 任務按鈕：accept 接受 / complete 交付 / force 強制交付（Dev） */
  questAction(c, act) {
    const q = QUEST[this.qsel[this.qkey]];
    if (!q) return;
    if (act === 'accept' && acceptQuest(c.save, q)) {
      this.say(q.accept.map((p) => speech(c.save, q.trader, p)));
      this.flash(q.give ? `接受任務「${q.title}」，物品已寄到信箱` : `接受任務「${q.title}」`);
    } else if (act === 'complete') this.openGive(c, q);
    else if (act === 'force' && forceQuest(c.save, q, c.stash)) this.questDone(c, q);
  }

  /** 信件按鈕：take 全部領取到倉庫 / delete 刪除（附件領完才能刪） */
  mailAction(c, act) {
    const m = this.curMail(c.save);
    if (!m) return;
    if (act === 'take') {
      const g = mailGrid(m), n = m.items.length;
      for (const it of [...m.items]) transfer(gridList(g), g.indexOf(it), c.stash);
      const left = m.items.length;
      this.flash(left ? `倉庫已滿，還有 ${left} 件沒領` : `領取了 ${n} 件附件，放進倉庫`);
    } else if (act === 'delete' && !m.items.length) {
      c.save.mail.splice(c.save.mail.indexOf(m), 1);
      this.mailSel = null;
    }
  }

  /** 分頁列、商人貨架或任務、任務總覽、信箱 */
  renderTabs(c) {
    if (this.trader && !traderMet(c.save, this.tab)) this.tab = 'stash'; // 重置存檔後，原本的商人可能還不認識
    const root = $('stash');
    const t = this.trader;
    const logging = this.tab === 'quest', mailing = this.tab === 'mail', crafting = this.tab === 'craft', arming = this.tab === 'armory';
    // 打開的信件標成已讀（先做，分頁上的未讀數才會對）
    const m = mailing ? this.curMail(c.save) : null;
    if (m && !m.read) { m.read = true; writeSave(c.save); }
    root.classList.toggle('trading', !!t || logging || mailing || crafting || arming);
    root.classList.toggle('shipping', !!this.shipTo);
    $('stash-title').textContent = this.shipTo ? '託運回倉庫' : '倉庫';
    $('btn-hideout').hidden = !!this.shipTo;
    $('btn-menu').textContent = this.shipTo ? '不前往，回倉庫' : '主選單';
    if (!this.leaving) $('btn-ready').textContent = this.shipTo ? `出發前往${mapInfo(this.shipTo).name}` : '準備';
    root.classList.toggle('logging', logging);
    root.classList.toggle('mailing', mailing);
    root.classList.toggle('crafting', crafting);
    root.classList.toggle('armoring', arming);
    root.classList.toggle('questing', !!t && this.sub === 'quest');
    root.classList.toggle('marketing', this.marketing);
    root.classList.toggle('side-gear', this.side === 'gear');
    const badge = (n) => (n ? `<span class="badge-n">${n}</span>` : '');
    const ready = (tid) => traderQuests(c.save, tid).filter((x) => canComplete(c.save, x.q, c.stash)).length;
    // 左邊：倉庫與設施；右邊：商人
    const left = [{ id: 'stash', name: '倉庫', icon: 'box_junk' },
      { id: 'quest', name: '任務', icon: 'q_ledger', n: TRADERS.reduce((n, x) => n + ready(x.id), 0) }, { id: 'mail', name: '信箱', icon: 'letter', n: unreadMail(c.save) },
      { id: 'craft', name: '製作', icon: 'toolkit', n: finishedCrafts(c.save).length }, { id: 'armory', name: '軍械廳', icon: 'helm_iron' }];
    const traders = TRADERS.filter((x) => x.id !== HIDDEN_TRADER || traderMet(c.save, x.id)).map((x) => (traderMet(c.save, x.id) ? { id: x.id, name: x.person, title: x.name, icon: x.icon, n: ready(x.id) } : { name: '？？？', icon: x.icon }));
    const tile = (x) => `<button class="tile${x.id && this.tab === x.id ? ' on' : ''}" ${x.id ? `data-tab="${x.id}" title="${x.title || ''}${t && t.id === x.id ? '（再點一次切換交易／任務）' : ''}"` : 'disabled title="還不認識的商人"'}>${iconHTML({ id: x.icon }, { cls: ITEMS[x.icon].size[0] > ITEMS[x.icon].size[1] * 2 ? 'ic wide' : 'ic' })}<span>${x.name}</span>${badge(x.n)}</button>`;
    $('stash-tabs').innerHTML = `<div>${left.map(tile).join('')}</div><div>${traders.map(tile).join('')}</div>`;
    for (const el of root.querySelectorAll('.side-tabs')) {
      el.innerHTML = [['stash', '我的倉庫'], ['gear', '身上裝備']]
        .map(([k, n]) => `<button data-side="${k}" class="${this.side === k ? 'on' : ''}">${n}</button>`).join('');
    }
    $('stash-hint').textContent = this.shipTo ? '背包要清空才能託運' : '';
    this.help.setPage(this.shipTo ? 'ship' : mailing ? 'mail' : crafting ? 'craft' : arming ? 'armory' : t && this.sub !== 'quest' ? 'shop' : 'stash');
    this.renderMail(c, m);
    if (logging) this.renderLog(c); else $('log-pane').innerHTML = '';
    this.fillCraft(c, crafting);
    $('armory-pane').innerHTML = arming ? this.armoryHTML(c) : '';
    if (!t) { $('shop-grid').innerHTML = ''; $('quest-pane').innerHTML = ''; return; }
    $('trader-name').textContent = `${t.name}・${t.person}`;
    $('trader-name').title = t.desc;
    const trust = trustOf(c.save, t.id);
    $('trader-trust').textContent = `信任 ${trust.level} 級（${trust.map ? `需先開放${mapInfo(trust.map).name}` : trust.next ? `${trust.points}/${trust.next}` : '已滿'}）`;
    if (this.greetFor !== t.id) {
      // 每次拜訪（切到這個商人）說一句寒暄
      const lines = (t.greetings || []).map((p) => speech(c.save, t.id, p));
      this.say(lines.length ? [lines[Math.floor(Math.random() * lines.length)]] : []);
    }
    $('trader-sub').innerHTML = [['shop', '交易', 0], ...(t.id === MARKET_TRADER ? [['market', '黑市', 0]] : []), ['quest', '任務', ready(t.id)]]
      .map(([k, n, r]) => `<button data-sub="${k}" class="${this.sub === k ? 'on' : ''}">${n}${badge(r)}</button>`).join('');
    if (this.sub === 'quest') { this.renderQuests(c, t); return; }
    const fee = marketFee(c.save);
    $('btn-market').textContent = `全部換新 $${fmt(fee)}`;
    $('btn-market').classList.toggle('dim', c.save.money < fee);
    const { items } = c.sale;
    $('sale-grid').innerHTML = gridHTML(c.sale, 'sale', { needs: this.needs, active: (it) => this.fw.has(it) });
    $('btn-sale').textContent = `全部賣出 $${fmt(items.reduce((sum, it) => sum + sellValue(it), 0))}`;
    $('btn-sale').disabled = $('btn-sale-return').disabled = !items.length;
    $('shop-grid').innerHTML = gridHTML(this.shopGrid(c, t.id), 'shop', { needs: this.needs, active: (it) => this.fw.has(it), price: (it) => buyPrice(STOCK_OF.get(it)), swap: (it) => !!this.swapOf(it), offer: (it) => this.offer(c, it) });
  }

  /** 重畫製作欄。同一個設施的配方清單留在原本的捲動位置 */
  fillCraft(c, on) {
    const pane = $('craft-pane'), { station } = this.craft, top = pane.dataset.station === station ? pane.querySelector('.cr-groups')?.scrollTop ?? 0 : 0;
    pane.innerHTML = on ? this.craftHTML(c) : '';
    pane.dataset.station = station;
    const list = pane.querySelector('.cr-groups');
    if (list) list.scrollTop = top;
  }

  /** 製作分頁：上面是兩塊設施牌子，左邊是開放的成品，右邊是選中成品的詳情（或設施的升級） */
  craftHTML(c) {
    const { station, pick } = this.craft, level = c.save.workshop[station], now = craftAt(c.save, station), cost = workshopCost(c.save, station);
    // 升級配件只列倉庫裡有的；正在做的一定列出來
    const open = RECIPES.filter((r) => r.station === station && (now?.id === r.id || (recipeOpen(c.save, r) && (!r.up || c.stash.count(r.needs[0][0])))));
    const recipe = open.find((r) => r.id === pick[station]) ?? open[0], up = !!cost && (this.craft.up || !recipe);
    const cells = (r) => `<div class="cell has-ic ${hasNeeds(r, c.stash) || now?.id === r.id ? '' : 'lack'} ${!up && r === recipe ? 'active' : ''}" data-recipe="${r.id}" data-view="${r.out[0]}" style="--c:${rarityColor(ITEMS[r.out[0]])}" title="${ITEMS[r.out[0]].name}">${iconHTML(makeItem(r.out[0]))}<div class="nm">${ITEMS[r.out[0]].name}</div>${r.out[1] > 1 ? `<div class="badge">×${r.out[1]}</div>` : ''}</div>`;
    const groups = [...new Set(open.map((r) => r.group))].map((g) => `<h5>${g}</h5><div class="cr-grid">${open.filter((r) => r.group === g).map(cells).join('')}</div>`).join('');
    return `<div class="cr-stations">${Object.keys(WORKSHOP).map((id) => this.stationHTML(c, id)).join('')}</div>
      <div class="cr-body ${recipe ? '' : 'single'}">${recipe ? `<div class="cr-list"><div class="cr-groups">${groups}</div>
        ${cost ? `<button data-craftup="1" class="${up ? 'on' : ''}">升級${WORKSHOP[station].name}</button>` : ''}</div>` : ''}
      <div class="cr-detail">${up ? this.stationUpHTML(c, station, level, cost) : recipe ? this.recipeHTML(c, recipe, now) : ''}</div></div>`;
  }

  /** 設施牌子：等級、正在做的東西與剩餘時間 */
  stationHTML(c, id) {
    const level = c.save.workshop[id], now = craftAt(c.save, id), r = now && RECIPE[now.id], done = craftDone(c.save, id);
    const state = !now ? '' : `${iconHTML(makeItem(r.out[0]))}<span class="nm" style="color:${rarityColor(ITEMS[r.out[0]])}">${ITEMS[r.out[0]].name}</span>${done ? `<button data-craft="${r.id}" class="primary">領取</button>` : clockHTML(Math.ceil(now.sec / 60))}`;
    return `<div class="cr-station ${this.craft.station === id ? 'on' : ''} ${done ? 'done' : ''}" data-station="${id}">
      <div><b>${WORKSHOP[id].name}</b><span class="dim small">${level ? `${level} 級` : '還沒擴建'}</span></div><div class="cr-now">${state}</div>
      ${now ? `<i style="width:${r.minutes ? Math.round((1 - now.sec / (r.minutes * 60)) * 100) : 100}%"></i>` : ''}</div>`;
  }

  /** 材料格：圖示、名稱與擁有／需要 */
  needCells(c, needs) {
    return `<div class="cr-grid">${needs.map(([id, n]) => {
      const have = c.stash.count(id), d = ITEMS[id];
      return `<div class="cell has-ic need" data-view="${id}" style="--c:${rarityColor(d)}" title="${d.name}">${iconHTML(makeItem(id))}<div class="nm">${d.name}</div><div class="badge ${have >= n ? 'ok' : 'no'}">${Math.min(have, n)}/${n}</div></div>`;
    }).join('')}</div>`;
  }

  /** 選中的成品：數值、材料與按鈕；now 是這個設施進行中的製作 */
  recipeHTML(c, r, now) {
    const [id, qty] = r.out, d = ITEMS[id], it = makeItem(id), mine = now?.id === r.id, done = mine && now.sec === 0;
    const label = done ? '領取' : mine ? '製作中' : now && r.minutes ? '設施使用中' : r.up ? '升級' : '製作';
    const from = r.up && modEffects(r.needs[0][0]);
    const to = r.up && modEffects(id); // 紫色沒有減益，排在後面的減益會比低一級的少
    const info = r.up ? `<table>${from.map((e, i) => `<tr><td class="dim">${e.text}</td><td>→</td><td class="${!to[i] || to[i].sign > 0 ? 'up' : to[i].sign < 0 ? 'down' : ''}">${to[i]?.text ?? '無'}</td></tr>`).join('')}</table>`
      : describeItem(it).lines.filter((l) => l !== d.desc && !l.startsWith('常見於')).map((l) => `<div>${l}</div>`).join('');
    return `<div class="cr-head">${iconHTML(it)}<div><b style="color:${rarityColor(d)}">${d.name}${qty > 1 ? ` ×${qty}` : ''}</b>
        <div class="cr-meta"><span>$${fmt(d.value * qty)}</span>${r.minutes && !done ? clockHTML(mine ? Math.ceil(now.sec / 60) : r.minutes) : ''}</div></div></div>
      <div class="cr-info">${info}</div>${mine ? '' : `<h5>材料</h5>${this.needCells(c, r.needs)}`}
      <button data-craft="${r.id}" class="${done || canCraft(c.save, r, c.stash) ? 'primary' : 'dim'}">${label}</button>`;
  }

  /** 設施的升級 */
  stationUpHTML(c, id, level, cost) {
    return `<div class="cr-head"><div><b>${WORKSHOP[id].name}</b>${level ? `<div class="cr-meta"><span>${level} 級 → ${level + 1} 級</span></div>` : ''}</div></div>
      <h5>費用</h5><div class="cr-money ${c.save.money >= cost.money ? 'ok' : 'no'}">$${fmt(cost.money)}</div>${this.needCells(c, cost.items)}
      <button data-workup="${id}" class="${canPay(c.save, c.stash, cost) ? 'primary' : 'dim'}">${level ? '升級' : '擴建'}</button>`;
  }

  /** 軍械廳分頁：上面是假人，下面是武器架 */
  armoryHTML(c) {
    const { armory } = c.save;
    const open = (it) => this.fw.has(it);
    const head = (id) => {
      const cost = upgradeCost(c.save, id), level = armory.level[id];
      return `<div class="ar-head"><b>${ARMORY[id].name}</b><span class="dim small">${level ? `${level} 級` : '還沒擴建'}</span>
        ${cost == null ? '' : `<button data-upgrade="${id}" class="${stashReady(c.save, cost) && canPay(c.save, c.stash, cost) ? 'primary' : 'dim'}">${level ? '升級' : '擴建'}：${id === 'dolls' ? `${level + 1} 個假人` : `${ARMORY.rack.sizes[level].join('×')} 格`}</button>`}</div>${cost ? `<div class="ar-cost">${this.costHTML(c, cost)}</div>` : ''}`;
    };
    const dolls = armory.dolls.map((_, n) => {
      const l = dollList(c.save, n);
      const cells = [...ARMOR_SLOTS.map((s) => ARMOR_SLOT_NAME[s]), '背包'].map((emptyLabel, i) => itemCell(l.get(i), `doll.${n}`, i, { emptyLabel, cls: l.get(i) && open(l.get(i)) ? 'active' : '' })).join('');
      return `<div class="ar-doll"><h5>假人 ${n + 1}</h5><div class="grid">${cells}</div><button data-dollswap="${n}" title="和身上穿的胸甲、頭盔、背包對調">整套對調</button></div>`;
    }).join('');
    const rack = rackGrid(c.save);
    return `${head('dolls')}<div class="ar-dolls">${dolls}</div>
      ${head('rack')}${rack ? gridHTML(rack, 'rack', { active: open }) : ''}`;
  }

  /** 商人的任務 */
  renderQuests(c, t) { this.fillQuests($('quest-pane'), () => this.questsHTML(c, traderQuests(c.save, t.id))); }

  /** 重畫任務欄。留在原本的捲動位置，選中的任務一定看得到；換了任務，內容從頭看起 */
  fillQuests(pane, html) {
    const old = pane.dataset, top = (s) => pane.querySelector(s)?.scrollTop || 0;
    const listTop = old.key === this.qkey ? top('.q-list') : 0, detailTop = top('.q-detail'), before = old.sel;
    pane.innerHTML = html();
    old.key = this.qkey;
    old.sel = `${this.qkey}.${this.qsel[this.qkey]}`;
    const list = pane.querySelector('.q-list');
    if (!list) return;
    list.scrollTop = listTop;
    list.querySelector('.on').scrollIntoView({ block: 'nearest' });
    if (old.sel === before) pane.querySelector('.q-detail').scrollTop = detailTop;
  }

  /** 任務分頁：所有商人的任務，分成進行中（含可接的）與已完成 */
  renderLog(c) {
    if (this.greetFor !== 'quest') this.say([]); // 換任務或重新進來：收起上一句台詞
    const list = allQuests(c.save), done = this.log === 'done';
    const ready = list.filter((x) => canComplete(c.save, x.q, c.stash)).length;
    $('log-sub').innerHTML = [['open', '進行中', ready], ['done', '已完成', 0]]
      .map(([k, n, r]) => `<button data-log="${k}" class="${this.log === k ? 'on' : ''}">${n}${r ? `<span class="badge-n">${r}</span>` : ''}</button>`).join('');
    $('log-sort').innerHTML = `<span>排序</span>${QUEST_SORTS.map(([k, n]) => `<button data-logsort="${k}" class="${this.logSort === k ? 'on' : ''}">${n}</button>`).join('')}`;
    const rank = QUEST_SORTS.find(([k]) => k === this.logSort)[2];
    const shown = list.filter((x) => (x.status === 'done') === done).sort((a, b) => rank(a.q) - rank(b.q));
    this.fillQuests($('log-pane'), () => this.questsHTML(c, shown, { from: true, recap: done }));
  }

  /** 已完成任務的劇情回顧：委託內容、接受時的話、和 NPC 的對話、交付時的話 */
  recapHTML(save, q) {
    const said = (list) => list.map((p) => speech(save, q.trader, p));
    const person = TRADER[q.trader].person;
    const talk = (who, lines) => (lines?.length ? `<div class="q-talk"><h5>${who}</h5>${lines.map((p) => `<p>${p}</p>`).join('')}</div>` : '');
    return `<div class="q-detail"><h4>${q.title}${mainTag(q)}</h4>
      <div class="q-story">${q.story.map((p) => `<p>${speech(save, q.trader, p)}</p>`).join('')}</div>
      ${talk(person, said(q.accept))}
      ${q.objectives.filter((o) => o.type === 'talk').map((o) => talk(`${QUEST_NPCS[o.npc].name}・${o.label}`, o.lines)).join('')}
      ${talk(person, said(q.complete))}</div>`;
  }

  /** 任務列表與選中任務的委託內容。from 列表標出委託的商人與要去的地圖，recap 下面改成劇情回顧 */
  questsHTML(c, list, { from = false, recap = false } = {}) {
    const { save, stash } = c;
    const sel = list.find((x) => x.q.id === this.qsel[this.qkey]) || list[0];
    if (!sel) return `<p class="dim">${recap ? '還沒有完成的任務。' : '目前沒有委託。'}</p>`;
    this.qsel[this.qkey] = sel.q.id;
    const rows = list.map(({ q, status }) => `
      <div class="q-row ${status} ${q === sel.q ? 'on' : ''}" data-quest="${q.id}">
        ${recap ? '' : `<span class="q-st">${QUEST_STATE[status]}</span>`}<span>${q.title}${mainTag(q)}</span>
        ${status === 'active' && canComplete(save, q, stash) ? '<span class="q-ready">可交付</span>' : ''}
        ${from ? `<span class="q-from">${TRADER[q.trader].person}</span><span class="q-map">${questMapText(q)}</span>` : ''}
      </div>`).join('');
    if (recap) return `<div class="q-list">${rows}</div>${this.recapHTML(save, sel.q)}`;
    const { q, status } = sel;
    let some = false; // 有東西可以先交，或有同類的武器可以看差在哪裡
    const objs = q.objectives.map((o, i) => {
      const need = objNeed(o);
      if (turnsIn(o) && status !== 'done') {
        const left = need - givenOf(save, q, i), have = Math.min(left, giveCount(save, o, stash));
        if (have || (left && giveChoices(save, o, stash).length)) some = true;
        return `<li class="${have >= left ? 'ok' : ''}"><span>${objText(o)}${o.item && ITEMS[o.item].kit ? '<span class="q-hint">只收沒用過的</span>' : ''}</span><b>${left ? `${have}/${left}` : '✔'}</b></li>`;
      }
      const cur = status === 'done' ? need : status === 'active' || o.type === 'pay' ? objProgress(save, q, i, stash) : 0;
      const hint = MODE_HINT[o.mode];
      return `<li class="${cur >= need ? 'ok' : ''}"><span>${objText(o)}${hint ? `<span class="q-hint">${hint}</span>` : ''}</span>
        <b>${cur >= need ? '✔' : o.type === 'pay' ? `$${fmt(cur)}/$${fmt(need)}` : `${cur}/${need}`}</b></li>`;
    }).join('');
    const gift = q.give?.every(([id]) => !ITEMS[id].quest); // 給的是測試用的武器，不是任務物品
    const rw = q.rewards || {};
    const rewards = [rw.money ? `<span class="q-money">$${fmt(rw.money)}</span>` : '', ...(rw.items || []).map(([id, n]) => `<span>${itemsText([[id, n]])}</span>`),
      ...[rw.trust && `${TRADER[q.trader].person}的信任 +${rw.trust}`, ...(rw.goods || []).map((id) => `開放購買：${ITEMS[id].name}`),
        ...(rw.meets || []).map((id) => `認識商人：${TRADER[id].person}`), ...(rw.maps || []).map((id) => `開放地圖：${mapInfo(id).name}`)]
        .filter(Boolean).map((text) => `<span>${text}</span>`)].join('');
    const btns = status === 'available' ? '<button data-qact="accept" class="primary">接受委託</button>'
      : status === 'active' ? `<button data-qact="complete" class="${canComplete(save, q, stash) ? 'primary' : some ? '' : 'dim'}">交付</button>`
        + (DEV_TOOLS && save.devForce ? '<button data-qact="force" class="dev">強制交付</button>' : '')
      : '';
    return `<div class="q-list">${rows}</div>
      <div class="q-detail">
        <h4>${q.title}${mainTag(q)}</h4>
        <div class="q-story">${q.story.map((p) => `<p>${speech(save, q.trader, p)}</p>`).join('')}</div>
        <h5>目標</h5><ul class="q-objs">${objs}</ul>
        ${q.give ? `<h5>${gift ? '提供裝備' : '任務物品'}</h5><div class="dim small">${itemsText(q.give)}${gift ? '（完成後歸你，弄丟了不會補寄）' : ''}</div>` : ''}
        <h5>報酬</h5><div class="q-rewards">${rewards}</div>
        ${btns ? `<div class="btns">${btns}</div>` : ''}
      </div>`;
  }

  /** 信箱：信件列表、選中信件的內容與附件格子 */
  renderMail(c, m) {
    const mail = c.save.mail || [];
    $('mail-count').textContent = mail.length ? `${mail.length} 封` : '';
    const seeking = (c.save.claims ?? []).flatMap((x) => x.items);
    $('mail-list').innerHTML = (seeking.length ? `<p class="m-seek">${TRADER[INSURER].person}正在找：${seeking.map((it) => ITEMS[it.id].name).join('、')}</p>` : '') + mail.map((x) => `
      <div class="m-row ${x === m ? 'on' : ''} ${x.read ? '' : 'unread'}" data-mail="${x.id}">
        <span class="m-dot"></span><span class="m-from">${TRADER[x.from]?.person || '系統'}</span><span class="m-title">${x.title}</span>
        ${x.items.length ? `<span class="m-n">附件 ${x.items.length}</span>` : ''}
      </div>`).join('') || '<p class="dim">信箱是空的。</p>';
    if (!m) { $('mail-view').innerHTML = ''; $('mail-view').hidden = true; return; }
    $('mail-view').hidden = false;
    $('mail-view').innerHTML = `<h4>${m.title}</h4><div class="dim small">寄件人：${fromName(m.from)}</div>
      <p class="mail-text">${m.text}</p>
      ${m.items.length ? `${gridHTML(mailGrid(m), 'mail', { needs: this.needs, active: (it) => this.fw.has(it) })}<div class="btns"><button data-mact="take" class="primary">全部領取到倉庫</button></div>`
        : '<p class="dim small">附件已全部領取。</p><div class="btns"><button data-mact="delete">刪除這封信</button></div>'}`;
  }

  flash(text) {
    const el = $('stash-toast');
    el.textContent = text;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
  }

  /** 詳情視窗：物品已經不在（賣掉、丟掉）的關掉，其他重畫內容 */
  renderWins(c) {
    for (const win of [...this.fw.wins]) {
      if (win.host) {
        const at = partPlace(win);
        if (at == null) win.host = null; // 拆下來了：當成一般物品
        else if (!this.locate(c, win.host)) { this.fw.close(win); continue; }
        else { this.fw.setContent(win, partHTML(win, this.partsOf(c, win.host).readonly ? null : this.shipTo ? '拆到託運格' : '拆到倉庫')); continue; }
      }
      const it = win.item;
      const loc = win.sample ? this.tab === 'craft' && { src: 'craft', idx: 0 } : this.locate(c, it);
      if (!loc) { this.fw.close(win); continue; }
      const base = loc.src.split('.')[0];
      const where = base === 'shop' ? `${this.trader.person}的${this.marketing ? '黑市' : '貨架'}` : base === 'weapon' ? SLOT_LABELS[loc.idx]
        : base === 'stash' && this.shipTo ? '託運格' : base === 'open' ? `倉庫・${ITEMS[this.fw.get(loc.src.slice(5)).item.id].name}`
        : base === 'in' ? `${WHERE[loc.src.slice(3).split('/')[0]]}・${ITEMS[loc.holder.id].name}` : WHERE[base];
      const buttons = this.detailButtons(c, it, loc);
      const swap = base === 'shop' && this.swapOf(it);
      const swapHTML = swap ? `<div class="swap-needs"><h4>交換需要</h4>${this.costHTML(c, { items: swap })}</div>` : '';
      const openable = !!boxOf(it) && this.canOpen(c, it);
      win.el.classList.toggle('box-win', openable && !win.info);
      const vs = compareOf(win, base, c.save.loadout);
      if (ITEMS[it.id].weapon) {
        const slots = weaponSlots(it.id);
        win.modSel = clampModSel(win.modSel, it.id);
        const key = slots[win.modSel];
        const editable = !this.partsOf(c, it).readonly;
        const candidates = key && editable ? modCandidates(it.id, key, this.nestRoots(c)) : [];
        this.fw.setContent(win, modPanelHTML({ item: it, where, editable, sel: win.modSel, candidates, buttons, vs, inner: swapHTML, modSrc: `mod.${win.id}`,
          ammoChoices: ammoChoices(it, this.ammoSources(c)) }), () => reserveStats(win, key, candidates));
      } else if (openable && !win.info) {
        this.fw.setContent(win, boxHTML(it, boxGrid(it), `open.${win.id}`, { needs: this.needs, active: (x) => this.fw.has(x) }));
      } else {
        const inner = packOf(it) && it === c.save.loadout.backpack ? '<p class="dim small">內容物在「背包」欄</p>'
          : it === c.save.loadout.vault ? '<p class="dim small">內容物在「貼身鐵匣」欄</p>'
          : packOf(it) && base === 'shop' ? packPreviewHTML(packGrid(it))
          : packOf(it) && (loc.src === 'stash' && !this.shipTo || base === 'doll') ? packInnerHTML(it, packGrid(it), `open.${win.id}`, { needs: this.needs }) : '';
        this.fw.setContent(win, detailHTML(it, { where, buttons, inner: inner + swapHTML, vs, needs: this.needs, flip: openable }));
      }
      if (loc.src === 'stash' && !this.shipTo) {
        win.el.querySelector('.mp-x').insertAdjacentHTML('beforebegin', `<button class="mp-lock${it.lock ? ' on' : ''}" data-act="lock" title="整理時不會移動它（指著物品按 P）">${it.lock ? '已固定' : '固定'}</button><button class="mp-lock${it.safe ? ' on' : ''}" data-act="safe" title="不能移動、出售、使用（指著物品按 L）">${it.safe ? '已鎖定' : '鎖定'}</button>`);
      }
      if (boxOf(it) && !win.fitted) { win.fitted = true; this.fw.fit(win); } // 在格子與詳情之間切換後大小不同
      win.previewKey = '';
    }
  }

  render() {
    if (!this.selling) this.clearSale();
    const c = this.ctx();
    const save = c.save;
    this.needs = neededItems(save);
    const open = (it) => this.fw.has(it);
    const act = (it) => (it && open(it) ? 'active' : '');
    $('stash-money').textContent = `$${fmt(save.money)}`;
    const filter = this.shipTo ? 'all' : this.filter;
    const sources = this.shipTo ? [] : nestedSources([['stash', c.stash]]);
    $('stash-grid').innerHTML = gridHTML(c.stash, 'stash', { needs: this.needs, active: open, lock: true, view: filter === 'all' ? null : c.stash.compact(sources, inFilter(filter), SHOP_MIN_ROWS) });
    $('stash-filter').innerHTML = Object.entries(FILTERS).map(([id, { name, icon }]) => `<button data-filter="${id}" title="${name}" aria-label="${name}" class="${id === filter ? 'on' : ''}"${id === 'all' || id === filter || sources.some(([, g]) => g.items.some(inFilter(id))) ? '' : ' disabled'}>${icon ? iconHTML({ id: icon }, { cls: id === 'weapon' ? 'ic wide' : 'ic' }) : ALL_ICON}</button>`).join('');
    $('btn-sort').disabled = filter !== 'all';
    $('btn-table').hidden = !!this.shipTo;
    $('btn-table').classList.toggle('on', this.tabling);
    this.renderTable(c);
    $('stash-count').textContent = `${c.stash.usedCells()}/${c.stash.w * (c.stash.limit ?? c.stash.h)} 格`;
    const next = this.shipTo ? null : nextStash(save);
    $('btn-stash-up').hidden = !next;
    $('btn-stash-up').classList.toggle('on', this.expanding);
    $('stash-up').innerHTML = next && this.expanding ? `<b>${save.stashLevel + 1} 級：${c.stash.w}×${next.rows} 格</b>${this.costHTML(c, next.cost)}<button data-stashup="1" class="${canPay(save, c.stash, next.cost) ? 'primary' : 'dim'}">擴建</button>` : '';
    $('load-weapons').innerHTML = c.weapons.map((w, i) => itemCell(w, 'weapon', i, { emptyLabel: SLOT_LABELS[i], cls: act(w) })).join('');
    $('load-armor').innerHTML = c.armor.map((a, i) => itemCell(a, 'armor', i, { emptyLabel: ARMOR_SLOT_NAME[ARMOR_SLOTS[i]], cls: act(a) })).join('')
      + itemCell(save.loadout.backpack, 'packslot', 0, { emptyLabel: '背包', cls: act(save.loadout.backpack) })
      + itemCell(save.loadout.vault, 'vaultslot', 0, { emptyLabel: '鐵匣', cls: act(save.loadout.vault) });
    $('load-runes').innerHTML = c.runes.map((r, i) => itemCell(r, 'rune', i, { emptyLabel: `符文 ${RUNE_KEY_NAMES[i]}`, cls: act(r) })).join('')
      + `<div class="cell skill-cell" data-skillpick="1" title="點擊切換位移技能"><div class="nm">${SKILLS[save.skill].name}</div><span class="key">空白鍵</span></div>`;
    $('load-pockets').innerHTML = gridHTML(c.pockets, 'pocket', { needs: this.needs, active: open, hot: true });
    const pack = c.carry.pack;
    $('load-bag').innerHTML = pack ? gridHTML(pack, 'pack', { needs: this.needs, active: open, hot: true }) : '<p class="dim small">沒有背包：只有口袋能放東西</p>';
    const vault = boxGrid(save.loadout.vault);
    $('load-vault').innerHTML = vault ? gridHTML(vault, 'vault', { needs: this.needs, active: open }) : '<p class="dim small">沒有裝備鐵匣</p>';
    $('load-vault-count').textContent = vault ? `${vault.usedCells()}/${vault.w * vault.h}` : '';
    $('load-count').textContent = pack ? `${pack.usedCells()}/${pack.cells}` : '';
    $('skill-select').innerHTML = SKILL_IDS.map((id) => `
      <div class="skill-card ${save.skill === id ? 'on' : ''}" data-skill="${id}">
        <b>${SKILLS[id].name}</b><span>${SKILLS[id].desc}</span>
      </div>`).join('');
    const loadValue = c.pockets.totalValue() + [save.loadout.backpack, save.loadout.vault, ...c.weapons, ...c.runes, ...c.armor].reduce((s, w) => s + itemValue(w), 0);
    $('load-value').textContent = `出戰裝備價值 $${fmt(loadValue)}`;
    $('load-care').innerHTML = this.careHTML(c);
    this.renderTabs(c);
    this.renderWins(c);
    this.renderGive(c);
    this.dd.refresh();
  }
}

/**
 * 結算畫面。event：特殊事件模擬器的設定（Raid 的 event）。
 * 回傳是不是撤離成功。模擬與新手關只有標題和幾個數字；正式戰局多了收益（陣亡是損失和保住的東西）和有事才出現的小字。
 */
export function renderResult(res, bossTest = false, opening = false, event = null) {
  const real = !bossTest && !opening && !event;
  const travel = real && res.to ? mapInfo(res.to).name : null; // 轉移撤離：可以直接接著打目的地
  $('btn-result-menu').classList.toggle('hidden', !opening);
  $('btn-result-go').classList.toggle('hidden', !travel);
  $('btn-result-go').textContent = `直接前往${travel}`;
  $('btn-result-retry').classList.toggle('hidden', !bossTest);
  $('btn-result-ok').classList.toggle('primary', !bossTest); // Boss 挑戰的主要按鈕是「重新挑戰」
  $('btn-result-ok').textContent = opening ? '從頭再來' : real ? '回到藏身處' : bossTest ? '回到 Boss 挑戰' : '回到模擬設定';

  // 標題只有兩種。模擬器沒有撤離點，達成目標（擊敗 Boss、特殊行動成功）就算撤離成功
  const extracted = event?.kind === 'operation' ? !!res.operations[0]?.ok : bossTest ? res.outcome === 'bossDown' : res.outcome === 'extracted';
  $('result-title').textContent = extracted ? '撤離成功' : '陣亡';
  $('result-title').className = extracted ? 'ok' : 'fail';
  const m = Math.floor(res.elapsed / 60), s = String(Math.floor(res.elapsed % 60)).padStart(2, '0');
  const stats = `<p class="r-stats"><span>${real ? '存活' : bossTest ? '用時' : '測試時間'}<b>${m}:${s}</b></span><span>擊殺<b>${res.kills}</b></span></p>`;
  const killer = !extracted && res.killedBy ? `<div class="r-killer">${killerHTML(res.killedBy)}</div>` : '';
  if (!real) {
    $('result-body').innerHTML = opening ? '<p class="r-place">那一夜，沒有人活著走出城外。</p>' : killer + stats + (res.record ? `<p class="r-news">${res.record.fresh ? '新紀錄' : `最快紀錄 ${recordText(res.record.best)}`}</p>` : '');
    return extracted;
  }

  const money = extracted ? res.endValue - res.startValue : itemValue(res.vault) - res.endValue;
  // 陣亡：列出鐵匣、裡面的東西，和送回倉庫的道具
  const kept = extracted ? [] : [res.vault && { ...res.vault, contents: [] }, ...(res.vault?.contents ?? []), ...(res.kept ?? [])].filter(Boolean);
  const news = [
    res.opened && `${travel}已經永久開放`,
    ...(res.offers ?? []).map((q) => `${TRADER[q.trader].person}有新的委託：「${q.title}」`),
    ...res.operations.map((op) => `特殊行動・${op.name}：${op.ok ? '成功' : '失敗'}`),
    res.claimed?.length && `${TRADER[INSURER].person}會去找你投保的 ${res.claimed.length} 件裝備，找到後寄到信箱`,
    res.found?.length && `${TRADER[INSURER].person}找回 ${res.found.length} 件裝備，已寄到信箱`,
    res.aid && '奧托寄了一批支援物資到信箱',
    ...(res.crafted ?? []).map((r) => `藏身處的${CRAFT_STATIONS[r.station]}做好了${ITEMS[r.out[0]].name}`),
  ].filter(Boolean);
  $('result-body').innerHTML = `
    <p class="r-place">${res.place}</p>
    ${killer}
    <p class="r-money ${money < 0 ? 'neg' : 'pos'}">${money < 0 ? '-' : '+'}$${fmt(Math.abs(money))}</p>
    ${kept.length ? `<div class="r-kept" aria-label="保住的東西">${kept.map((it, i) => itemCell(it, 'result', i)).join('')}</div>` : ''}
    ${stats}
    ${news.length ? `<p class="r-news">${news.join('<br>')}</p>` : ''}`;
  return extracted;
}
