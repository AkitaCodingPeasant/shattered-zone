// 以 WebAudio 合成音效；只有撤離與任務完成的短配樂用音檔
import extractUrl from '../assets/music/extract.mp3';
import questUrl from '../assets/music/quest.mp3';
import { AMBIENCE, BEDS } from '../data/ambience.js';
import { makeBed } from './ambientBeds.js';
import { settings, onSetting } from './settings.js';

let ctx = null;
let noise = null;
let master = null;
let gunBus = null;
let echoLong = null;  // 重火力的長回音
let echoShort = null; // 一般槍的短回音
let indoor = false;

const MASTER_GAIN = 0.6; // 音量設定 100% 時的整體音量
const GUN_GAIN = 2.4;  // 槍聲比其他音效大聲的倍率
const ECHO_GAIN = 0.17; // 回音的最大送出量（玩家在室內）
const OUTDOOR_ECHO = 0.4; // 玩家在室外時回音縮小的倍率
const LIGHT_ECHO = 0.4; // echo 低於這個值的槍用短回音

export function initAudio() {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = MASTER_GAIN * settings.volume;
    master.connect(ctx.destination);
    const len = ctx.sampleRate * 0.5;
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    initGunBus();
    loadMusic();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

onSetting((id, value) => {
  if (id === 'volume') master?.gain.setTargetAtTime(MASTER_GAIN * value, ctx.currentTime, 0.02);
  if (id === 'ambience') ambientBus?.gain.setTargetAtTime(value, ctx.currentTime, 0.02);
});

/** 槍聲專用的輸出：先經過限幅器，多把槍同時開火也不會爆音 */
function initGunBus() {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -6;
  limiter.knee.value = 4;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.12;
  gunBus = ctx.createGain();
  gunBus.connect(limiter).connect(master);

  echoLong = createEcho(1.7);
  echoShort = createEcho(0.9);
}

/** 殘響：越來越悶、越來越小的噪音，開頭留一小段空白才像回音，而不是把槍聲拉長。回傳送入點 */
function createEcho(seconds) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = ir.getChannelData(0);
  let low = 0;
  for (let i = 0; i < len; i++) {
    const k = i / len;
    low += (Math.random() * 2 - 1 - low) * (0.05 - 0.035 * k);
    d[i] = low * Math.exp(-5 * k);
  }
  const delay = ctx.createDelay(0.5);
  delay.delayTime.value = 0.04;
  const reverb = ctx.createConvolver();
  reverb.buffer = ir;
  delay.connect(reverb).connect(gunBus);
  return delay;
}

/** 玩家在室內還是室外：室內的槍聲回音更響 */
export function setListenerIndoor(value) { indoor = value; }

/** 槍聲。tone 越小越低沉；echo 是回音量 0～1，重火力的槍較大聲也較久；pan 是方向，-1 左～1 右 */
export function playShot(vol = 1, tone = 1, echo = 0.35, pan = 0) {
  if (!ctx || vol < 0.02) return;
  const t = ctx.currentTime;
  const out = ctx.createGain();
  out.gain.value = vol * GUN_GAIN;
  if (pan) {
    // 置中時兩耳各少 3dB，先補回來，總響度才不會隨方向改變
    const panner = ctx.createStereoPanner(), makeup = ctx.createGain();
    // 只有槍響的第一下分左右，尾音收回中間：尾音聽起來就像回音，偏一邊會不舒服
    panner.pan.setValueAtTime(pan, t);
    panner.pan.setValueAtTime(pan, t + 0.03);
    panner.pan.linearRampToValueAtTime(0, t + 0.09);
    makeup.gain.value = Math.SQRT2;
    out.connect(makeup).connect(panner).connect(gunBus);
  } else out.connect(gunBus);
  if (echo > 0) {
    const send = ctx.createGain();
    send.gain.value = echo * ECHO_GAIN * (indoor ? 1 : OUTDOOR_ECHO);
    out.connect(send).connect(echo < LIGHT_ECHO ? echoShort : echoLong); // 回音不分方向
  }

  // 火藥爆開的噪音
  const src = ctx.createBufferSource();
  src.buffer = noise;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(2800 * tone, t);
  f.frequency.exponentialRampToValueAtTime(180, t + 0.22);
  const g = ctx.createGain();
  g.gain.setValueAtTime(1.1, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + 0.32);

  // 低頻的「砰」：三角波帶一點泛音，小喇叭也聽得出低沉
  const o = ctx.createOscillator();
  const og = ctx.createGain();
  o.type = 'triangle';
  o.frequency.setValueAtTime(140 * tone, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.2);
  og.gain.setValueAtTime(1.1, t);
  og.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
  o.connect(og).connect(out);
  o.start(t);
  o.stop(t + 0.28);
}

/** 濾波噪音短音：腳步揚塵等 */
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

/**
 * 金屬零件碰撞的波形，算好後留著重複使用。
 * 真的槍機聲沒有明顯音高（只用幾個純音會像水滴或木魚），一聲由好幾下緊接的碰撞組成，每一下都是「瞬間敲擊」。
 * 做法是敲一下就讓上百個密集的共鳴瞬間起振，起頭尖銳才會清脆。相位要錯開，全部對齊會變成只有一聲「啪」。
 * 不要改用一段噪音去推共鳴，起頭會糊掉，聽起來沙啞。
 * low 是共鳴的下緣，往上約兩個八度大小相近，再高就漸弱；decay 是每一下幾毫秒衰減 20dB。
 * sing 是刀身餘音的下緣（Hz）：一群間隔不規則的長餘音，比撞擊小聲，0 就是沒有；singVol 是餘音的音量倍率。
 */
const metalCache = new Map();
function metalBuffer({ metal: low, hits, decay, ring = 0, sing = 0, singVol = 1 }) {
  const key = `${low}|${decay}|${ring}|${hits}${sing ? `|${sing}|${singVol}` : ''}`;
  let buffer = metalCache.get(key);
  if (buffer) return buffer;
  let seed = 7; // 亂數固定，每次開遊戲音色才會一樣
  for (const c of key) seed = (seed * 31 + c.charCodeAt(0)) % 2147483647;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const rate = ctx.sampleRate, last = Math.max(...hits.map(([ms]) => ms));
  const len = Math.ceil(rate * (last / 1000 + (sing ? 0.55 : 0.16)));
  buffer = ctx.createBuffer(1, len, rate);
  const d = buffer.getChannelData(0);

  // 每一下的力道不同，敲到的位置也略有不同：每一下各用一組共鳴，連續碰撞才不會像同一聲重播
  const one = hits.map(() => new Float32Array(len));
  const mode = (out, f, ms, gain) => {
    const r = 10 ** (-1000 / (ms * rate)), w = 2 * Math.PI * f / rate, c1 = 2 * r * Math.cos(w), c2 = r * r;
    const phase = random() * 2 * Math.PI, start = Math.floor(random() ** 2 * 0.0012 * rate);
    let y1 = gain * Math.sin(phase), y2 = gain * Math.sin(phase - w) / r; // 衰減的正弦波，用遞迴算比較快
    for (let i = start, end = Math.min(len, start + Math.ceil(ms * rate * 0.0035)); i < end; i++) {
      out[i] += y1;
      const y = c1 * y1 - c2 * y2;
      y2 = y1;
      y1 = y;
    }
  };
  const top = low * 4.5, limit = Math.min(18000, rate * 0.45);
  for (const out of one) {
    for (let f = low * 0.6; f < limit; f *= 1.012 + random() * 0.03) {
      const level = f < low ? (f / low) ** 5 : f > top ? (top / f) ** 1.1 : 1;
      // 越高的共鳴停得越快；少數幾個停得慢，留下一點金屬餘音
      const slow = random() < 0.06 && f > 3000;
      mode(out, f, slow ? decay * 4 : decay * (0.6 + random() * 0.6) / (1 + f / 16000), level * (slow ? 0.25 : 0.5 + random() * 0.8));
    }
  }
  // 銅殼落地的叮噹：幾個不成比例的短餘音，太大聲或太久會像電子鈴
  if (ring) for (const [mul, ms, gain] of [[1, 34, 0.9], [1.013, 28, 0.7], [1.38, 30, 0.9], [1.83, 24, 0.8], [2.31, 20, 0.7], [2.94, 15, 0.5]]) mode(one[0], ring * mul, ms, gain);
  if (sing) for (let f = sing; f < sing * 2.8; f *= 1.03 + random() * 0.09) mode(one[0], f, 110 + random() * 170, (0.12 + random() * 0.2) * singVol);
  hits.forEach(([ms, dB], k) => {
    const start = Math.floor(ms * rate / 1000), force = 10 ** (dB / 20), from = one[k];
    for (let i = start, n = 0; i < len; i++, n++) d[i] += from[n] * force;
  });
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < len; i++) d[i] *= Math.min(1, (len - i) / (rate * 0.01)) / peak;
  metalCache.set(key, buffer);
  return buffer;
}

/**
 * 弓臂受力的嘎吱聲：木頭一點一點滑動，每滑一下就是一個小爆點，間隔與大小都不規則，音色固定。
 * creak 是音色下緣（Hz），越低弓越大；dur 是整段長度。
 */
const creakCache = new Map();
function creakBuffer({ creak: low, dur }) {
  const key = `${low}|${dur.toFixed(2)}`;
  let buffer = creakCache.get(key);
  if (buffer) return buffer;
  const rate = ctx.sampleRate, len = Math.ceil(rate * (dur + 0.05));
  buffer = ctx.createBuffer(1, len, rate);
  const d = buffer.getChannelData(0), input = new Float32Array(len);
  for (let t = 0.004; t < dur; t += 0.009 + Math.random() ** 2 * 0.034) {
    const k = t / dur, swell = Math.min(1, 0.25 + k * 1.6) * Math.min(1, (1 - k) * 6);
    input[Math.floor(t * rate)] = (Math.random() < 0.5 ? -1 : 1) * swell * (0.12 + 0.88 * Math.random() ** 2.5);
  }
  for (const [mul, ms, gain] of [[1, 9, 0.6], [1.62, 7, 1], [2.35, 6, 0.6], [3.3, 5, 0.9], [3.9, 5, 0.8], [5.9, 4, 0.7], [8.1, 3, 0.55], [11.3, 2.5, 0.35]]) {
    const r = 10 ** (-1000 / (ms * rate)), w = 2 * Math.PI * low * mul / rate, c1 = 2 * r * Math.cos(w), c2 = r * r;
    let y1 = 0, y2 = 0;
    for (let n = 0; n < len; n++) {
      const y = (input[n] - (input[n - 2] ?? 0)) * gain + c1 * y1 - c2 * y2;
      y2 = y1;
      y1 = y;
      d[n] += y * Math.sin(w);
    }
  }
  let peak = 0;
  for (let n = 0; n < len; n++) peak = Math.max(peak, Math.abs(d[n]));
  for (let n = 0; n < len; n++) d[n] /= peak;
  creakCache.set(key, buffer);
  return buffer;
}

/** 不規則的細碎爆點，越後面越稀疏越小聲：砍到肉的濕聲、碎裂聲。準備幾份輪流用，才不會每次一樣 */
const gritCache = [];
function gritBuffer() {
  if (gritCache.length >= 5) return gritCache[Math.floor(Math.random() * gritCache.length)];
  const rate = ctx.sampleRate, len = Math.ceil(rate * 0.3), buffer = ctx.createBuffer(1, len, rate), d = buffer.getChannelData(0);
  for (let t = 0; t < 0.28; t += 0.0015 + Math.random() * (0.006 + t * 0.06)) {
    const force = 0.3 + 0.7 * Math.random() ** 2, decay = rate * (0.0012 + Math.random() * 0.005);
    for (let i = Math.floor(t * rate), n = 0; i < len && n < decay * 5; i++, n++) d[i] += (Math.random() * 2 - 1) * force * Math.exp(-n / decay);
  }
  gritCache.push(buffer);
  return buffer;
}

/** 疊好幾層的短音（換彈、拉栓、近戰），內容見 data/weaponSounds.js、data/meleeSounds.js。每次音高略有不同，pan 是 -1 左～1 右。回傳提早停止的函式 */
export function playLayers(layers, vol = 0.3, pan = 0) {
  if (!ctx || vol < 0.02) return null;
  const now = ctx.currentTime, pitch = 0.95 + Math.random() * 0.1;
  const out = ctx.createGain();
  out.gain.value = vol * (pan ? Math.SQRT2 : 1);
  if (pan) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    out.connect(panner).connect(master);
  } else out.connect(master);
  for (const l of layers) {
    const t = now + l.at, end = t + (l.dur ?? 0), g = ctx.createGain();
    if (l.metal || l.creak) {
      const hit = ctx.createBufferSource();
      hit.buffer = l.metal ? metalBuffer(l) : creakBuffer(l);
      hit.playbackRate.value = pitch;
      g.gain.setValueAtTime(l.rise ? 0 : l.vol, t);
      if (l.rise) g.gain.linearRampToValueAtTime(l.vol, t + l.rise); // 漸強：去掉敲擊的起頭，只留金屬餘音
      hit.connect(g).connect(out);
      hit.start(t);
      continue;
    }
    g.gain.setValueAtTime(l.rise ? 0 : l.vol, t);
    if (l.rise) g.gain.linearRampToValueAtTime(l.vol, t + l.rise);
    g.gain.exponentialRampToValueAtTime(0.001, end);
    g.connect(out);
    if (l.tone) {
      const o = ctx.createOscillator();
      o.type = l.wave;
      o.frequency.setValueAtTime(l.tone * pitch, t);
      if (l.to) o.frequency.exponentialRampToValueAtTime(l.to * pitch, end);
      o.connect(g);
      o.start(t);
      o.stop(end + 0.01);
      continue;
    }
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    src.buffer = l.grit ? gritBuffer() : noise;
    src.loop = !l.grit; // 揮砍比噪音素材長
    f.type = l.type;
    f.Q.value = l.q;
    f.frequency.setValueAtTime(l.from * pitch, t);
    f.frequency.exponentialRampToValueAtTime(l.to * pitch, t + (l.rise ?? l.dur));
    if (l.rise) f.frequency.exponentialRampToValueAtTime(l.from * pitch, end); // 揮過去之後音調落下
    src.connect(f).connect(g);
    src.start(t, l.grit ? 0 : Math.random() * 0.12);
    src.stop(end + 0.01);
  }
  return () => out.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
}

/** 對話的一聲「逼」或「波」（內容見 data/voices.js）：短促、音高固定，切掉刺耳的高頻。at 是幾秒後開始 */
export function playBlip({ dur, pitch, wave }, volume = 0.12, at = 0) {
  if (!ctx) return;
  const t = ctx.currentTime + at, end = t + dur, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  const level = volume * (wave === 'triangle' ? 2.2 : 1); // 三角波聽起來小聲得多
  o.type = wave;
  o.frequency.value = pitch;
  f.type = 'lowpass';
  f.frequency.value = 2600;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(level, t + 0.004);
  g.gain.setValueAtTime(level, t + dur * 0.35);
  g.gain.linearRampToValueAtTime(0, end);
  o.connect(f).connect(g).connect(master);
  o.start(t);
  o.stop(end + 0.01);
}

// ---------- 環境音：循環播放，音量由 game/ambience.js 依周圍決定 ----------
let ambientBus = null;
const beds = new Map(); // 種類 → { buffer, gain, panner }
const AMBIENT_STOP = 0.25; // 離開戰局時淡出的時間常數（秒）

/** 先把循環素材算好（全部約 0.4 秒，只算一次），在載入戰局時呼叫，戰局中才不會卡 */
export function warmAmbience() {
  if (!ctx || ambientBus) return;
  ambientBus = ctx.createGain();
  ambientBus.gain.value = settings.ambience;
  ambientBus.connect(master);
  for (const [id, bed] of Object.entries(BEDS)) {
    const wave = makeBed(bed), buffer = ctx.createBuffer(1, wave.length, bed.rate);
    buffer.copyToChannel(wave, 0);
    const src = ctx.createBufferSource(), gain = ctx.createGain(), panner = ctx.createStereoPanner();
    src.buffer = buffer;
    src.loop = true;
    gain.gain.value = 0;
    src.connect(gain).connect(panner).connect(ambientBus);
    src.start();
    beds.set(id, { gain, panner });
  }
  // 分頁切到背景時遊戲停住，循環的聲音也要跟著停
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx.suspend(); else ctx.resume(); });
}

/** 每種環境音現在的 [音量 0～1, 左右 -1～1]；null = 全部淡出 */
export function setAmbience(levels) {
  for (const [id, { gain, panner }] of beds) {
    const [vol, pan] = levels?.[id] ?? [0, 0], t = ctx.currentTime;
    gain.gain.setTargetAtTime(vol, t, levels ? AMBIENCE.fade : AMBIENT_STOP);
    if (vol > 0) panner.pan.setTargetAtTime(pan, t, AMBIENCE.fade);
  }
}

// ---------- 短配樂：唯一用音檔的聲音，由 tools/music/stingers.py 合成 ----------
const MUSIC = {
  extract: { url: extractUrl, vol: 0.8 }, // 撤離成功
  quest: { url: questUrl, vol: 0.45 },    // 任務完成
};
let playing = null; // 正在播的那段 { src, gain, end }

function loadMusic() {
  for (const m of Object.values(MUSIC)) {
    fetch(m.url).then((r) => r.arrayBuffer()).then((data) => ctx.decodeAudioData(data)).then((buffer) => { m.buffer = buffer; })
      .catch((error) => console.warn('配樂載入失敗', error));
  }
}

/** 播一段短配樂；前一段還沒播完就先淡出 */
export function playMusic(id) {
  const { buffer, vol } = MUSIC[id];
  if (ctx?.state !== 'running' || !buffer) return;
  stopMusic();
  const src = ctx.createBufferSource(), gain = ctx.createGain();
  src.buffer = buffer;
  gain.gain.value = vol;
  src.connect(gain).connect(master);
  src.start();
  playing = { src, gain, end: ctx.currentTime + buffer.duration };
}

/** 很快地淡出正在播的配樂 */
export function stopMusic() {
  if (musicLeft() > 0) {
    playing.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    playing.src.stop(ctx.currentTime + 0.6);
  }
  playing = null;
}

/** 配樂還有幾秒播完 */
export const musicLeft = () => (playing ? Math.max(0, playing.end - ctx.currentTime) : 0);
