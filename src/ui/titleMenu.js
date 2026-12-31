import { DEV_TOOLS } from '../config.js';
import { SLOTS, currentSlot, openingSeen, slotInfo } from '../core/save.js';
import { fmt } from '../core/util.js';
import { totalText } from './achievements.js';
import { MenuScene } from '../game/menuScene.js';

/** 還沒有任何存檔時是燒著的工廠（新手關的開場），有了存檔換成柳渡村。開發模式可用 ?menu=代號 指定 */
const sceneId = () => (DEV_TOOLS && new URLSearchParams(location.search).get('menu')) || (SLOTS.some(slotInfo) ? 'ferry' : 'factory');

/** Boss 挑戰與競技場：這台電腦走完過一次新手關，或有任何一個離開新手關的存檔就開放 */
const bossOpen = () => openingSeen() || SLOTS.some((n) => { const info = slotInfo(n); return info && !info.broken && !info.opening; });

/** 主選單與選存檔畫面共用的背景，以及主選單的項目（滑鼠或上下鍵選，Enter 確定） */
const $ = (id) => document.getElementById(id);
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

export class TitleMenu {
  /** onContinue(存檔編號, 顯示載入文字的元素) */
  constructor(getSave, { onContinue }) {
    this.getSave = getSave;
    this.scene = null;
    this.items = [...document.querySelectorAll('#title-nav button')];
    $('title-dev').hidden = !DEV_TOOLS;
    const label = $('btn-continue').querySelector('span');
    $('btn-continue').addEventListener('click', () => { if (!label.disabled) onContinue(currentSlot(), label); });
    for (const item of this.items) item.addEventListener('pointerenter', () => this.choose(item));
    addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
      if (!step || $('menu').classList.contains('hidden')) return;
      e.preventDefault();
      const shown = this.items.filter((b) => !b.hidden && !b.disabled), at = shown.findIndex((b) => b.classList.contains('on'));
      this.choose(shown[(at + step + shown.length) % shown.length]);
    });
  }

  choose(item) {
    for (const b of this.items) b.classList.toggle('on', b === item);
    item.focus({ preventScroll: true });
  }

  /** 打開主選單：更新「繼續」的存檔摘要。背景第一次要載入地圖，先讓選單畫出來再載入，好了才淡入 */
  open() {
    const info = slotInfo(currentSlot()), resume = $('btn-continue');
    resume.hidden = !info || !!info.broken;
    $('btn-achievements').querySelector('small').textContent = totalText();
    $('btn-start').textContent = SLOTS.some(slotInfo) ? '選擇存檔' : '開始遊戲';
    if (!resume.hidden) resume.querySelector('small').replaceChildren(...info.opening ? ['還沒離開城外'] : [info.name ?? `存檔 ${currentSlot()}`, el('i', ''), el('b', `$${fmt(info.money)}`)]);
    const open = bossOpen();
    for (const id of ['btn-boss-sim', 'btn-arena']) {
      $(id).disabled = !open;
      $(id).querySelector('small').textContent = open ? '' : '離開城外後開放';
    }
    this.choose(this.items.find((b) => !b.hidden));
    this.backdrop();
  }

  /** 載入背景（已經有就換上目前存檔的外觀） */
  backdrop() {
    const id = sceneId();
    if (this.scene?.id === id) { this.scene.dress(this.getSave()); return; }
    if (this.scene) this.close(); // 建立或刪光存檔後換背景
    if (this.loading) return;
    this.loading = requestAnimationFrame(() => {
      this.loading = requestAnimationFrame(() => {
        this.loading = 0;
        const canvas = document.createElement('canvas'); // 釋放過的 canvas 不能再用，每次換新的
        try {
          this.scene = new MenuScene(canvas, id, this.getSave());
          this.scene.render(0);
        } catch (error) { console.error('主選單背景載入失敗', error); this.close(); return; } // 沒有背景也能用
        $('title-bg').replaceChildren(canvas);
      });
    });
  }

  render(dt) { this.scene?.render(dt); }

  /** 進戰局或藏身處：放掉背景 */
  close() {
    cancelAnimationFrame(this.loading);
    this.loading = 0;
    this.scene?.dispose();
    this.scene = null;
    $('title-bg').replaceChildren();
  }
}
