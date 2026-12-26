/** 演出時的畫面：上下黑邊、台詞、淡入淡出與跳過提示。演出期間戰局的介面整個藏起來（body.cinema）。 */
export class Cinema {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = $('cinema');
    this.fadeEl = $('cinema-fade');
    this.lineEl = $('cinema-line');
    this.skipEl = $('cinema-skip');
  }

  open() {
    document.body.classList.add('cinema');
    this.el.classList.add('on');
    this.fadeEl.style.transition = 'none';
    this.line(null);
    this.fade(0);
    this.skip(0);
  }

  /** 結束：黑邊收起，還沒淡完的顏色用 CSS 淡掉 */
  close() {
    document.body.classList.remove('cinema');
    this.el.classList.remove('on');
    this.fadeEl.style.transition = '';
    this.fadeEl.style.opacity = 0;
    this.line(null);
    this.skip(0);
  }

  fade(opacity, color) {
    this.fadeEl.style.opacity = opacity;
    if (color) this.fadeEl.style.backgroundColor = color;
  }

  /** 台詞 { name, text, time }；null = 收起 */
  line(line) {
    this.lineEl.classList.toggle('hidden', !line);
    if (!line) return;
    const [name, text, tip] = this.lineEl.children;
    name.textContent = line.name ?? '';
    text.textContent = line.text;
    tip.classList.toggle('hidden', !!line.time);
  }

  /** 跳過的進度 0～1 */
  skip(k) {
    this.skipEl.classList.toggle('holding', k > 0);
    this.skipEl.style.setProperty('--k', k.toFixed(3));
  }
}
