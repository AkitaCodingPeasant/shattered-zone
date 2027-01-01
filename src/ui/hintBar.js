import * as THREE from 'three';

const NOTICE_TIME = 3;    // 任務進度停留幾秒
const LOW = 236;          // 平常離畫面底部多少像素：角色下方、互動清單上方
const EDGE = { x: 90, top: 70, bottom: 190 }; // 標在遺體上時，離畫面邊緣至少多遠
const HEAD = 0.9;         // 標在物體上方幾公尺
const LIFT = 22;          // 再往上抬多少像素，不壓到遺體
const ITEM_GAP = 8;       // 標在背包物品上方時隔多少像素
const SIDES = { loot: /^(loot|body)/, own: /^(pocket|pack)$/ }; // 搜刮的那一邊、自己身上
const _v = new THREE.Vector3();

/** 鍵帽文字 → 有沒有按著 */
const CODES = { Alt: ['AltLeft', 'AltRight'], Shift: ['ShiftLeft', 'ShiftRight'], Space: ['Space'], Tab: ['Tab'] };
const codesOf = (key) => CODES[key] ?? [/^\d$/.test(key) ? `Digit${key}` : `Key${key}`];
const MOUSE = { 左鍵: 'down', 右鍵: 'aim' };
const held = (input, key) => (key === '滾輪' ? input.wheel !== 0 : MOUSE[key] ? input.mouse[MOUSE[key]] : codesOf(key).some((c) => input.isDown(c)));

/** 滑鼠圖示：要按的那一鍵（或滾輪）塗滿 */
const mouseIcon = (key) => `<svg class="key mouse" data-key="${key}" viewBox="0 0 26 38" aria-label="滑鼠${key}">
  ${key === '滾輪' ? '' : `<path class="hit" d="${key === '左鍵' ? 'M13 1.5A11.5 11.5 0 0 0 1.5 13v3H13z' : 'M13 1.5A11.5 11.5 0 0 1 24.5 13v3H13z'}"/>`}
  <path class="line" d="M13 1.5A11.5 11.5 0 0 1 24.5 13v12a11.5 11.5 0 0 1-23 0V13A11.5 11.5 0 0 1 13 1.5zM1.5 16h23M13 1.5V16"/>${key === '滾輪' ? '<rect class="hit wheel" x="9.5" y="5" width="7" height="12" rx="3.5"/>' : ''}</svg>`;
const keyHTML = (key) => (MOUSE[key] || key === '滾輪' ? mouseIcon(key) : `<kbd class="key" data-key="${key}">${key}</kbd>`);

/** 角色下方的提示欄：新手引導的按鍵提示與任務進度，一次只顯示一個，任務進度優先 */
export class HintBar {
  constructor(el) {
    this.el = el;
    this.reset();
  }

  reset() {
    this.shown = null;   // 目前畫的內容
    this.nudge = 0;
    this.notices = [];
    this.el.classList.add('hidden');
  }

  /** 任務推進了一步：{ title, text, cur, need, note }。同一個目標連續推進時直接換成最新的 */
  notice(n) {
    const same = this.notices.findIndex((x) => x.title === n.title && x.text === n.text);
    if (same >= 0) this.notices[same] = { ...n, t: NOTICE_TIME, id: this.notices[same].id };
    else this.notices.push({ ...n, t: NOTICE_TIME, id: `${n.title}|${n.text}` });
  }

  /** quiet：正在對話，先不顯示。actions：互動清單，開著時提示往上讓 */
  update(dt, raid, { quiet, actions }) {
    const { el } = this;
    const hide = quiet || !raid.player.alive;
    const n = hide ? null : this.notices[0];
    const tip = hide || n ? null : raid.tutorial?.view;
    el.classList.toggle('hidden', !n && !tip);
    if (!n && !tip) { this.shown = null; return; }
    if (n && (n.t -= dt) <= 0) this.notices.shift();

    const id = n ? n.id : tip.id;
    const html = n ? noticeHTML(n) : tip.text.replace(/\{(.+?)\}/g, '<span class="ok">$1</span>').replace(/\[(.+?)\]/g, (_, key) => keyHTML(key));
    if (html !== this.html || this.shown == null) el.innerHTML = this.html = html;
    el.classList.toggle('quest', !!n);
    el.classList.toggle('done', !!tip?.done);
    el.classList.toggle('over', raid.invOpen);
    if (id !== this.shown) {
      this.shown = id;
      this.nudge = 0;
      el.animate([{ opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1.08, offset: 0.6 }, { opacity: 1, scale: 1 }], { duration: 320, easing: 'ease-out' });
    }
    if (tip) this.updateKeys(tip, raid.input);
    this.place(raid, tip, actions);
  }

  /** 按著的鍵帽亮起；拖太久還沒做就跳一下 */
  updateKeys(tip, input) {
    const keys = this.el.querySelectorAll('.key');
    for (const k of keys) k.classList.toggle('on', tip.done || held(input, k.dataset.key));
    if (tip.nudge > this.nudge && !tip.done) {
      for (const k of keys) k.animate([{ scale: 1 }, { scale: 1.3 }, { scale: 1 }, { scale: 1.2 }, { scale: 1 }], { duration: 700, easing: 'ease-in-out' });
    }
    this.nudge = tip.nudge;
  }

  /** 背包裡符合的那件物品的格子；還沒搜出來或不在畫面上就是 null */
  cellOf(raid, { loot, test }) {
    for (const cell of raid.ui.el.inv.querySelectorAll('.cell[data-src]')) {
      if (!SIDES[loot ? 'loot' : 'own'].test(cell.dataset.src)) continue;
      const it = raid.invList(cell.dataset.src)?.get(+cell.dataset.idx);
      if (it && !it.hidden && test(it)) return cell;
    }
    return null;
  }

  /** 標在物品正上方，不超出畫面。回傳有沒有標；剛做到時物品已經拿走，留在原地打勾 */
  placeOnItem(raid, tip) {
    const { el } = this;
    if (tip?.done && el.classList.contains('item')) return true;
    const r = tip?.item && this.cellOf(raid, tip.item)?.getBoundingClientRect();
    if (!r?.width) return false;
    el.classList.add('item');
    const half = el.offsetWidth / 2 + ITEM_GAP;
    el.style.left = `${Math.min(innerWidth - half, Math.max(half, r.left + r.width / 2))}px`;
    el.style.top = `${Math.max(el.offsetHeight + ITEM_GAP, r.top - ITEM_GAP)}px`;
    el.style.bottom = 'auto';
    return true;
  }

  place(raid, tip, actions) {
    const { style } = this.el, at = tip?.at ?? null;
    if (raid.invOpen && this.placeOnItem(raid, tip)) { this.el.classList.remove('at'); return; }
    this.el.classList.remove('item');
    this.el.classList.toggle('at', !!at);
    if (raid.invOpen) { style.left = style.top = style.bottom = ''; return; }
    if (at) {
      _v.copy(at).setY(at.y + HEAD).project(raid.camera);
      const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
      style.left = `${clamp((_v.x + 1) / 2 * innerWidth, EDGE.x, innerWidth - EDGE.x)}px`;
      style.top = `${clamp((1 - _v.y) / 2 * innerHeight - LIFT, EDGE.top, innerHeight - EDGE.bottom)}px`;
      style.bottom = 'auto';
      return;
    }
    const list = actions.classList.contains('hidden') ? 0 : innerHeight - actions.getBoundingClientRect().top + 14;
    style.left = '50%';
    style.top = 'auto';
    style.bottom = `${Math.max(LOW, list)}px`;
  }
}

const noticeHTML = ({ title, text, cur, need, note }) => `<small>${title}</small><div>${text}${need > 1 ? ` <b>${cur} / ${need}</b>` : cur >= need ? ' <b>✓</b>' : ''}${note ? ` <em>${note}</em>` : ''}</div>`
  + `<i><u style="width:${Math.min(1, cur / need) * 100}%"></u></i>`;
