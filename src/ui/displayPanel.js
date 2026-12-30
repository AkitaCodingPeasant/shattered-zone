import { QUALITIES, qualityId, setQuality } from '../core/quality.js';
import { SETTINGS, settings, setSetting } from '../core/settings.js';

const $ = (id) => document.getElementById(id);

/** 暫停選單的「顯示」與「聲音與滑鼠」頁。onChange：換了畫質，要立刻套用 */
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
  bindOptions();
  $('btn-display').addEventListener('click', () => showPausePanel('display'));
  $('btn-options').addEventListener('click', () => showPausePanel('options'));
  for (const id of ['display', 'options']) $(`btn-${id}-back`).addEventListener('click', () => showPausePanel('main'));
}

/** 「聲音與滑鼠」頁：拖動時立刻生效 */
function bindOptions() {
  $('options-list').replaceChildren(...Object.entries(SETTINGS).map(([id, { name, min, max, step }]) => {
    const label = document.createElement('label'), input = document.createElement('input'), out = document.createElement('output');
    const show = () => { out.textContent = `${Math.round(settings[id] * 100)}%`; };
    Object.assign(input, { type: 'range', min, max, step });
    input.value = settings[id];
    input.addEventListener('input', () => { setSetting(id, +input.value); show(); });
    show();
    label.append(name, input, out);
    return label;
  }));
}

export const pauseSubpageOpen = () => $('pause-main').hidden;

/** 切換暫停選單的頁面：'main'、'display' 顯示、'options' 聲音與滑鼠 */
export function showPausePanel(page) {
  for (const id of ['main', 'display', 'options']) $(`pause-${id}`).hidden = id !== page;
}
