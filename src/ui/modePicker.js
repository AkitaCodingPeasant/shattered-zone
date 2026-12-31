import { DEFAULT_MODE, GAME_MODES, gameMode } from '../data/gameModes.js';

/** 選難度的畫面：開新存檔時與藏身處的地圖桌共用。滑鼠可能是自己畫的游標，所以只用按鈕 */
const $ = (id) => document.getElementById(id);

export class ModePicker {
  constructor() {
    this.job = null;
    $('mode-list').addEventListener('click', (e) => {
      const id = e.target.closest('button')?.dataset.mode;
      if (id && !this.busy) this.choose(id);
    });
    $('btn-mode-ok').addEventListener('click', (e) => { if (!this.busy) this.job.onPick(this.id, e.currentTarget); });
    $('btn-mode-back').addEventListener('click', () => this.back());
  }

  /** 正在載入，不再接受操作 */
  get busy() { return $('btn-mode-ok').disabled; }

  /** id 目前的難度；fresh 是不是開新存檔；onPick(難度 id, 確定按鈕)、onBack() */
  open({ id = DEFAULT_MODE, fresh, onPick, onBack }) {
    this.job = { onPick, onBack };
    $('mode').classList.toggle('fresh', fresh);
    $('mode-note').textContent = fresh ? '之後可以在藏身處的地圖桌更換。' : '下一次出發開始生效。';
    $('btn-mode-ok').textContent = fresh ? '開始' : '確定';
    this.choose(gameMode(id).id);
  }

  choose(id) {
    this.id = id;
    $('mode-list').innerHTML = GAME_MODES.map((m) => `<button data-mode="${m.id}" class="${m.id === id ? 'on' : ''}" aria-pressed="${m.id === id}">
      <em>${m.tag}</em><b>${m.name}</b><span>${m.text}</span></button>`).join('');
  }

  back() { if (!this.busy) this.job.onBack(); }
}
