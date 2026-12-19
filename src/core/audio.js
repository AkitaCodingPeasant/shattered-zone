// 以 WebAudio 合成簡單音效，不需要音檔
let ctx = null;
let noise = null;
let master = null;

export function initAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
    const len = ctx.sampleRate * 0.5;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}

export function playShot(vol = 1, tone = 1) {
  if (!ctx || vol < 0.02) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(3200 * tone, t);
  f.frequency.exponentialRampToValueAtTime(250, t + 0.16);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.55 * vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + 0.22);

  const o = ctx.createOscillator();
  const og = ctx.createGain();
  o.frequency.setValueAtTime(140 * tone, t);
  o.frequency.exponentialRampToValueAtTime(40, t + 0.12);
  og.gain.setValueAtTime(0.5 * vol, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
  o.connect(og).connect(master);
  o.start(t);
  o.stop(t + 0.15);
}

/** 濾波噪音短音：揮砍的「咻」、弓弦的「嘣」、腳步揚塵等 */
export function playNoise({ vol = 0.3, from = 2000, to = 400, dur = 0.12, type = 'bandpass', q = 1 } = {}) {
  if (!ctx || vol < 0.02) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.02);
}

export const playSwing = (vol = 0.35) => playNoise({ vol, from: 900, to: 3500, dur: 0.12, q: 2 });
export function playTwang(vol = 0.4) {
  playTone(170, 0.12, vol * 0.4, 'triangle');
  playNoise({ vol: vol * 0.6, from: 1800, to: 500, dur: 0.08, q: 3 });
}
export const playWhoosh = (vol = 0.25) => playNoise({ vol, from: 400, to: 1400, dur: 0.2, type: 'lowpass' });

export function playTone(freq, dur = 0.08, vol = 0.15, type = 'square') {
  if (!ctx) return;
  const t = ctx.currentTime;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}
