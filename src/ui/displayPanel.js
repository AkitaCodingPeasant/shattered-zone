import { QUALITIES, qualityId, setQuality } from '../core/quality.js';

const $ = (id) => document.getElementById(id);

/** 暫停選單的「顯示」頁。onChange：換了畫質，要立刻套用 */
export function bindDisplayPanel(onChange) {
  const list = $('display-quality');
  const mark = () => { for (const b of list.children) b.setAttribute('aria-pressed', b.dataset.id === qualityId()); };
  list.replaceChildren(...Object.entries(QUALITIES).map(([id, { name }]) => {
    const button = Object.assign(document.createElement('button'), { textContent: name });
    button.dataset.id = id;
    button.addEventListener('click', () => {
      if (id === qualityId()) return;
      setQuality(id);
      mark();
      onChange();
    });
    return button;
  }));
  mark();
  $('btn-display').addEventListener('click', () => showDisplayPanel(true));
  $('btn-display-back').addEventListener('click', () => showDisplayPanel(false));
}

export const displayPanelOpen = () => !$('pause-display').hidden;

/** 在暫停選單的主頁與「顯示」頁之間切換 */
export function showDisplayPanel(on) {
  $('pause-main').hidden = on;
  $('pause-display').hidden = !on;
}
