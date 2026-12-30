const TONE = { danger: '#ff9a86', chance: '#ffd27a' };
let el = null;

/** 隨機事件的橫幅：鐘聲或號角響起時，馬上寫出是哪件事。新的一則直接蓋掉舊的 */
export function eventBanner({ head, title, sub = '', tone = 'danger' }) {
  if (!el) {
    el = document.createElement('div');
    el.id = 'event-banner';
    el.append(...['small', 'b', 'span'].map((tag) => document.createElement(tag)));
    document.body.append(el);
  }
  [head, title, sub].forEach((text, i) => { el.children[i].textContent = text; });
  el.style.setProperty('--tone', TONE[tone]);
  el.classList.remove('show');
  void el.offsetWidth; // 重新播放動畫
  el.classList.add('show');
}

export function clearEventBanner() { el?.classList.remove('show'); }
