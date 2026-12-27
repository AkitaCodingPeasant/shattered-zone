/** 演出時的畫面：上下黑邊、台詞、淡入淡出與跳過提示。演出期間戰局的介面整個藏起來（body.cinema）。 */
export class Cinema {
  constructor() {
    const $ = (id) => document.getElementById(id);
    this.el = $('cinema');
    this.fadeEl = $('cinema-fade');
    this.lineEl = $('cinema-line');
    this.skipEl = $('cinema-skip');
    this.eyesEl = $('cinema-eyes');
  }

  open() {
    document.body.classList.add('cinema');
    this.el.classList.add('on');
    this.fadeEl.style.transition = 'none';
    this.line(null);
    this.fade(0);
    this.eyes(1, 0);
    this.skip(0);
  }

  /** 結束：黑邊收起，還沒淡完的顏色用 CSS 淡掉 */
  close() {
    document.body.classList.remove('cinema');
    this.el.classList.remove('on');
    this.fadeEl.style.transition = '';
    this.fadeEl.style.opacity = 0;
    this.eyes(1, 0);
    this.line(null);
    this.skip(0);
  }

  fade(opacity, color) {
    this.fadeEl.style.opacity = opacity;
    if (color) this.fadeEl.style.backgroundColor = color;
  }

  /** 演出之間要載入場景：先用一片純色蓋住畫面，載好後 release() 淡掉 */
  hold(color) {
    this.fadeEl.style.transition = 'none';
    this.fade(1, color);
  }

  /** 已經接著播下一段演出就交給它控制 */
  release() {
    if (document.body.classList.contains('cinema')) return;
    this.fadeEl.style.transition = '';
    this.fade(0);
  }

  /** 主觀視角的眼睛：open 0 = 閉上、1 = 全開；blur 失焦的模糊（像素） */
  eyes(open, blur) {
    const { style } = this.eyesEl;
    style.display = open >= 1 && blur <= 0 ? 'none' : 'block';
    style.setProperty('--open', `${(open * 160).toFixed(1)}%`);
    style.backdropFilter = blur > 0 ? `blur(${blur.toFixed(1)}px)` : 'none';
  }

  /** 字幕 { name, text }；null = 收起。演出是影片，時間到自動換下一句，不用按鍵 */
  line(line) {
    this.lineEl.classList.toggle('hidden', !line);
    if (!line) return;
    const [name, text] = this.lineEl.children;
    name.textContent = line.name ?? '';
    text.textContent = line.text;
  }

  /** 跳過的進度 0～1 */
  skip(k) {
    this.skipEl.classList.toggle('holding', k > 0);
    this.skipEl.style.setProperty('--k', k.toFixed(3));
  }
}
