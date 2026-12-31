import { eventMark } from './eventMarks.js';

/**
 * 隨機事件的橫幅：畫面上方的寬帶，跟著每一聲鐘或號角亮一下；大事件讀完後縮成窄條。預告中的事件收掉後，右上角留一行倒數。
 * 每一格由 RaidUI.update 推進，暫停時跟著停。時間單位是秒，長度是像素。
 */
const LOOK = {
  danger: { tone: '#ff8a74', ink: '#fff', mark: '#ffb3a2', band: '26,9,7' },
  chance: { tone: '#ffd27a', ink: '#fff', mark: '#ffdf9e', band: '20,17,9' },
  white: { tone: '#e0585c', ink: '#f4f5f7', mark: '#f4f5f7', band: '4,4,6' },
};
const PACE = {
  big: { shrink: 2.4, end: 7, step: 0.06, fade: 0.3, sub: 0.8, slow: 1, alpha: 0.5, h: 148, size: 44, m: 54, len: 1000 },
  white: { shrink: 3.4, end: 10, step: 0.09, fade: 0.4, sub: 1, slow: 1.2, alpha: 0.56, h: 158, size: 40, m: 56, len: 1180 },
  small: { shrink: 0, end: 5, step: 0.06, fade: 0.3, sub: 0.8, slow: 1, alpha: 0.5, h: 54, size: 23, m: 30, len: 430 },
};
const SPREAD = 0.45;  // 名稱再長，從第一個字到最後一個字也只差這麼久
const PROBE = 20;     // 量字寬用的字級
const clamp = (x) => Math.max(0, Math.min(1, x));
const out = (x) => 1 - (1 - clamp(x)) ** 3;
const ease = (x) => { const k = clamp(x); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const clock = (s) => { const n = Math.max(0, Math.ceil(s)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };

let root = null, chip = null, cur = null;

function build() {
  root = document.createElement('div');
  root.id = 'event-banner';
  chip = document.createElement('div');
  chip.id = 'event-chip';
  document.body.append(root);
  document.getElementById('hud').append(chip);
}

/**
 * 新的一則直接蓋掉舊的。sign 沒有陣營時的徽記、who 發起的陣營、sub 補充、beats 每一聲的時刻、
 * left() 離正式開始還有幾秒（null＝不倒數）、style 'big'／'small'／'white'
 */
export function eventBanner({ sign, who = [], title, sub = '', tone = 'danger', style = 'small', beats = [], fading = false, left = () => null }) {
  if (!root) build();
  const look = LOOK[style === 'white' ? 'white' : tone], pace = PACE[style], mark = eventMark(sign, who), chars = [...title];
  for (const node of [root, chip]) for (const k of ['tone', 'ink', 'mark']) node.style.setProperty(`--${k}`, look[k]);
  root.innerHTML = `<div class="band"></div><div class="ln"></div><div class="ln"></div>${mark.svg}<b></b><span><em></em><time></time></span>`;
  const [band, l1, l2, icon, name, note] = root.children;
  name.append(...chars.map((c) => Object.assign(document.createElement('i'), { textContent: c })));
  note.firstChild.textContent = sub;
  const timed = left() != null;
  if (timed) note.lastChild.textContent = clock(left());
  note.classList.toggle('both', timed && !!sub);
  chip.innerHTML = `${mark.svg}<b></b>`;
  chip.firstChild.style.width = `${18 * mark.ratio}px`;
  root.style.display = 'block';
  name.style.fontSize = note.style.fontSize = `${PROBE}px`;
  // 字寬只在開頭量一次，之後照字級換算，不用每格重排版面
  cur = {
    t: 0, title, style, pace, look, beats, fading, left, timed, ratio: mark.ratio, el: { band, lines: [l1, l2], icon, name, note, chars: [...name.children] },
    nameW: name.offsetWidth / PROBE, noteW: note.offsetWidth / PROBE, end: Math.max(pace.end, (beats.at(-1) ?? 0) + 1.7), clock: '',
  };
  draw();
}

export function updateEventBanner(dt) {
  if (!cur) return;
  cur.t += dt;
  draw();
}

export function clearEventBanner() {
  cur = null;
  if (!root) return;
  root.style.display = 'none';
  chip.style.opacity = 0;
}

function draw() {
  const { t, title, style, pace, look, beats, fading, timed, end, el, ratio } = cur, white = style === 'white', left = cur.left();
  const text = left == null ? cur.clock : clock(left);
  if (text !== cur.clock) {
    cur.clock = text;
    el.note.lastChild.textContent = text;
    chip.lastChild.textContent = `${title}　${text}`;
  }
  chip.style.opacity = left == null ? 0 : ease((t - (end - 0.2)) / 0.4);
  if (t > end) {
    root.style.display = 'none';
    if (left == null) cur = null;
    return;
  }

  const shrink = pace.shrink ? ease((t - pace.shrink) / 0.55) : 1; // 0＝寬帶，1＝窄條
  const open = out((t - 0.12) / (0.6 * pace.slow)), close = ease((t - (end - 0.55)) / 0.5), fade = 1 - ease((t - (end - 0.35)) / 0.35);
  // 每一聲立刻變亮，慢慢退掉；遠去的鐘越來越暗
  const beat = beats.reduce((v, b, n) => (t < b ? v : Math.max(v, Math.exp(-(t - b) * 2.6) * (fading ? 0.86 ** n : 1))), 0);
  const y = mix(118, 88, shrink), h = mix(pace.h, 54, shrink), wide = shrink < 0.5;
  // 寬帶上下排、窄條左右排：徽記與補充在換位置的瞬間淡出再淡入，不和名稱重疊
  const swap = pace.shrink ? clamp(Math.abs(shrink - 0.5) * 5 - 1.2) : 1;
  const n = el.chars.length, gap = mix(0.3, 0.1, shrink) + (1 - out(t / (0.9 * pace.slow))) * 0.25;
  const m = wide ? pace.m : 30, mw = m * ratio;
  let size = mix(pace.size, 23, shrink), noteSize = mix(21, 18, shrink);
  const nameEm = cur.nameW + (n - 1) * gap, noteEm = cur.noteW, hasNote = noteEm > 0;
  // 視窗太窄放不下時整排縮小
  const need = wide ? nameEm * size : mw + 13 + nameEm * size + (hasNote ? noteEm * noteSize + 16 : 0), fit = Math.min(1, (innerWidth * 0.92) / need);
  size *= fit;
  noteSize *= fit;
  const nw = nameEm * size, sw = hasNote ? noteEm * noteSize + 16 : 0, row = mw + 13 + nw + sw;
  const at = (node, x, dy, extra = '') => { node.style.transform = `translate(-50%, -50%) translate(${x}px, ${y + dy}px) ${extra}`; };

  // 名稱
  const step = Math.min(pace.step, SPREAD / n);
  el.name.style.fontSize = `${size}px`;
  el.chars.forEach((c, i) => {
    const from = t - 0.3 - i * step;
    c.style.opacity = ease(from / pace.fade) * fade;
    c.style.marginRight = i < n - 1 ? `${gap}em` : 0;
    c.style.transform = white ? '' : `translateY(${(1 - out(from / 0.35)) * 8}px)`;
  });
  at(el.name, mix(0, -row / 2 + mw + 13 + nw / 2, pace.shrink ? ease((shrink - 0.3) / 0.7) : 1), mix(16, 0, shrink));

  // 補充與倒數
  el.note.style.fontSize = `${noteSize}px`;
  el.note.style.opacity = ease((t - pace.sub) / 0.4) * fade * swap;
  at(el.note, wide ? 0 : row / 2 - (sw - 16) / 2, wide ? 53 : 0);

  // 徽記；白渡鴉的羽毛是慢慢飄下來的
  const pop = out(t / (white ? 1.4 : 0.35)), drift = white && beats.length ? 1 - out(t / 2.6) : 0;
  const glow = white ? `rgba(235,240,255,${0.15 + beat * 0.6})` : look.tone;
  Object.assign(el.icon.style, { width: `${mw}px`, height: `${m}px`, opacity: pop * fade * swap, filter: `brightness(${1 + beat * 0.45}) drop-shadow(0 0 ${3 + beat * 12}px ${glow})` });
  at(el.icon, (wide ? 0 : -row / 2 + mw / 2) + drift * 16, (wide ? -40 : 0) - drift * 24, `rotate(${drift * -26}deg) scale(${white ? 1 : mix(1.5, 1, pop) + beat * 0.07})`);

  // 底與兩條線：線由中間往外拉開，收掉時往中間縮
  const len = Math.min(innerWidth, mix(Math.max(pace.len, nw + 200), Math.max(430, row + 170), shrink)) * open * (1 - close);
  const half = len / 2 + mix(140, 20, shrink), fill = `rgba(${look.band},${pace.alpha})`, inner = half * Math.max(0.55, clamp((wide ? nw : row) / 2 / half));
  Object.assign(el.band.style, {
    top: `${y - h / 2}px`, height: `${h}px`, opacity: fade,
    background: `linear-gradient(90deg, transparent calc(50% - ${half}px), ${fill} calc(50% - ${inner}px), ${fill} calc(50% + ${inner}px), transparent calc(50% + ${half}px))`,
  });
  el.lines.forEach((ln, i) => {
    Object.assign(ln.style, { width: `${len}px`, opacity: (0.55 + beat * 0.45) * fade, boxShadow: `0 0 ${beat * 14}px ${beat * 1.5}px ${look.tone}${Math.round(beat * 110).toString(16).padStart(2, '0')}` });
    at(ln, 0, (i ? 1 : -1) * h / 2);
  });
}
