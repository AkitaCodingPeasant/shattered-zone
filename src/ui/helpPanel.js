import { SELL, SELL_GEAR } from '../data/traders.js';

/**
 * 頁面右上角的 i 按鈕：按下打開說明，再按一次、點旁邊或按 Esc 關閉。
 * 說明分兩段：rows 是操作 [按鍵, 動作]，notes 是畫面上看不出來的規則。看畫面就知道的不要寫。
 * 還沒打開過的頁面按鈕會微微發亮，看過的頁面記在這台電腦，三個存檔共用。
 */
const KEY = 'grayzone_help_seen';

const MOVE = ['Shift＋左鍵', '在倉庫與身上之間搬移'];
const ITEM = [['右鍵', '裝備或替換'], ['雙擊', '詳情'], ['Shift＋拖曳', '拆分'], ['拖曳中按 R', '旋轉']];
const HOT = ['指著醫療用品按 4～9', '放進快捷欄'];
const MARK = [['指著倉庫物品按 P', '固定位置，整理時不移動'], ['指著倉庫物品按 L', '鎖定，不能移動、出售、使用']];
const GEAR = ['胸甲擋一般命中與近戰，頭盔擋爆擊', '陣亡會失去身上的東西，鐵匣和裡面的東西會保留'];

const PAGES = {
  stash: {
    rows: [MOVE, ...ITEM, ...MARK, HOT, ['暫存開著時 Shift＋左鍵', '放進暫存，或放回倉庫']],
    notes: [...GEAR, '符文用 Z／X／C 施放，位移技能用空白鍵'],
  },
  shop: {
    rows: [['右鍵貨架商品', '買進倉庫'], ['拖曳貨架商品', '買下，放在拖到的位置'], ['Shift＋左鍵', '放進待售，或放回倉庫'], ['拖到貨架上', '直接賣掉'], ['再點一次商人', '切換交易與任務'], ...ITEM],
    notes: [`收購價是買價的 ${SELL * 100}%，武器、盔甲與背包 ${SELL_GEAR * 100}%`],
  },
  mail: { rows: [['Shift＋左鍵附件', '領取到倉庫'], ['拖曳附件', '領取到倉庫或身上'], ['雙擊', '詳情']], notes: ['附件拿出來後不能放回信件'] },
  craft: { rows: [MOVE, ...ITEM], notes: ['材料從倉庫扣除，倉庫容器裡的也算'] },
  armory: { rows: [['Shift＋左鍵', '掛上武器架、穿到假人身上，或收回倉庫'], ...ITEM], notes: ['展示中的裝備不會因為陣亡遺失'] },
  ship: { rows: [['Shift＋左鍵', '放進託運格，或拿回身上'], ...ITEM], notes: ['託運的東西會送回倉庫，之後陣亡也不會遺失', '鐵匣不能託運'] },
  raid: {
    rows: [['Shift＋左鍵', '搬移'], ['右鍵', '裝備、和屍體交換，或使用醫療包'], ...ITEM.slice(1), HOT, ['Delete、拖到外面', '丟在地上']],
    notes: [...GEAR, '鐵匣在戰局中不能卸下'],
  },
};

let seen = [];
try { seen = JSON.parse(localStorage.getItem(KEY)) ?? []; } catch { /* 讀不出來就當作都沒看過 */ }

export class HelpPanel {
  /** btn：i 按鈕，說明視窗接在它後面（父元素要能定位） */
  constructor(btn) {
    this.btn = btn;
    this.pop = document.createElement('div');
    this.pop.className = 'help-pop hidden';
    btn.after(this.pop);
    btn.addEventListener('click', () => {
      btn.blur(); // 不留焦點，之後按空白鍵才不會又打開
      if (!this.close()) this.open();
    });
    document.addEventListener('pointerdown', (e) => {
      if (this.opened && !this.pop.contains(e.target) && !btn.contains(e.target)) this.close();
    }, true);
  }

  get opened() { return !this.pop.classList.contains('hidden'); }

  /** 換到哪一頁（PAGES 的代號） */
  setPage(id) {
    if (id === this.page) return;
    this.close();
    this.page = id;
    this.btn.classList.toggle('fresh', !seen.includes(id));
  }

  open() {
    const { rows, notes } = PAGES[this.page];
    this.pop.innerHTML = `<dl>${rows.map(([key, text]) => `<dt>${key}</dt><dd>${text}</dd>`).join('')}</dl>`
      + `<ul>${notes.map((t) => `<li>${t}</li>`).join('')}</ul>`;
    this.pop.classList.remove('hidden');
    this.btn.setAttribute('aria-expanded', 'true');
    this.btn.classList.remove('fresh');
    if (seen.includes(this.page)) return;
    seen.push(this.page);
    try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch { /* 空間不夠：下次再亮一次 */ }
  }

  /** 關掉說明；本來就沒開回傳 false */
  close() {
    if (!this.opened) return false;
    this.pop.classList.add('hidden');
    this.btn.setAttribute('aria-expanded', 'false');
    return true;
  }
}
