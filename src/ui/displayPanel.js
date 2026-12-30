import { QUALITIES, qualityId, setQuality } from '../core/quality.js';
import { SETTINGS, settings, setSetting } from '../core/settings.js';

const $ = (id) => document.getElementById(id);

/** 暫停選單的「設置」頁：畫質、音量、滑鼠靈敏度。onChange：換了畫質，要立刻套用 */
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
  $('btn-options').addEventListener('click', () => showPausePanel('options'));
  $('btn-options-back').addEventListener('click', () => showPausePanel('main'));
}

/** 音量與滑鼠靈敏度：拖動時立刻生效 */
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

/** 切換暫停選單的頁面：'main'、'options' 設置 */
export function showPausePanel(page) {
  for (const id of ['main', 'options']) $(`pause-${id}`).hidden = id !== page;
}
