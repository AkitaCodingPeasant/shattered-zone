// 以 WebAudio 合成簡單音效，不需要音檔
let ctx = null;
let noise = null;
let master = null;
let gunBus = null;
let echoLong = null;  // 重火力的長回音
let echoShort = null; // 一般槍的短回音
let indoor = false;

const GUN_GAIN = 2.4;  // 槍聲比其他音效大聲的倍率
const ECHO_GAIN = 0.17; // 回音的最大送出量（玩家在室內）
const OUTDOOR_ECHO = 0.4; // 玩家在室外時回音縮小的倍率
const LIGHT_ECHO = 0.4; // echo 低於這個值的槍用短回音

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
    initGunBus();
  }
  if (ctx.state === 'suspended') ctx.resume();
}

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
    panner.pan.value = pan;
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

/**
 * 金屬敲擊的波形，算好後留著重複使用。只用幾個純音會像水滴或木魚，金屬聲要靠：
 * 很多個密集、不成整數倍的高頻泛音，沒有哪一個特別突出（最低音反而要弱）；
 * 每個泛音旁邊再放一個差一點點的，產生金屬的顫音；開頭有寬頻的撞擊聲，零件隨後再輕碰兩下。
 */
const metalCache = new Map();
function metalBuffer(hz, dur) {
  const key = `${hz}|${dur}`;
  let buffer = metalCache.get(key);
  if (buffer) return buffer;
  const rate = ctx.sampleRate, len = Math.ceil(rate * (dur + 0.03));
  buffer = ctx.createBuffer(1, len, rate);
  const d = buffer.getChannelData(0);
  const one = new Float32Array(len); // 敲一下的聲音
  for (let ratio = 1; hz * ratio < Math.min(13000, rate * 0.45); ratio *= 1.1 + Math.random() * 0.09) {
    const f = hz * ratio;
    const amp = (0.6 + Math.random() * 0.6) * Math.min(1, 0.3 + (ratio - 1) * 0.5) / (1 + (f / 8000) ** 2);
    const life = dur * (0.65 + Math.random() * 0.5) / (1 + f / 14000);
    for (const [mul, share] of [[1, 1], [1.004 + Math.random() * 0.005, 0.7]]) {
      // 衰減的正弦波用遞迴算，比逐點呼叫 Math.sin 快很多
      const w = 2 * Math.PI * f * mul / rate, decay = Math.exp(-6.9 / (life * rate)), phase = Math.random() * 2 * Math.PI;
      const c1 = 2 * decay * Math.cos(w), c2 = decay * decay;
      let y1 = amp * share * Math.sin(phase - w) / decay, y2 = amp * share * Math.sin(phase - 2 * w) / c2;
      for (let i = 0, end = Math.min(len, Math.ceil(life * rate)); i < end; i++) {
        const y = c1 * y1 - c2 * y2;
        one[i] += y;
        y2 = y1;
        y1 = y;
      }
    }
  }
  // 撞擊的一瞬間：只留高頻的噪音
  for (let i = 0, prev = 0; i < rate * 0.02; i++) {
    const x = Math.random() * 2 - 1;
    one[i] += (x - prev) * 2.2 * Math.exp(-i / (rate * 0.0028));
    prev = x;
  }
  for (const [at, force] of [[0, 1], [0.009, 0.4], [0.021, 0.22]]) { // [秒, 力道]
    for (let i = Math.floor(at * rate), n = 0; i < len; i++, n++) d[i] += one[n] * force;
  }
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < len; i++) d[i] *= Math.min(1, (len - i) / (rate * 0.005)) / peak;
  metalCache.set(key, buffer);
  return buffer;
}

/** 疊好幾層的短音（換彈、拉栓），內容見 data/weaponSounds.js。每次音高略有不同，pan 是 -1 左～1 右 */
export function playLayers(layers, vol = 0.3, pan = 0) {
  if (!ctx || vol < 0.02) return;
  const now = ctx.currentTime, pitch = 0.95 + Math.random() * 0.1;
  const out = ctx.createGain();
  out.gain.value = vol * (pan ? Math.SQRT2 : 1);
  if (pan) {
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    out.connect(panner).connect(master);
  } else out.connect(master);
  for (const l of layers) {
    const t = now + l.at, end = t + l.dur, g = ctx.createGain();
    if (l.metal) {
      const hit = ctx.createBufferSource();
      hit.buffer = metalBuffer(l.metal, l.dur);
      hit.playbackRate.value = pitch;
      g.gain.value = l.vol;
      hit.connect(g).connect(out);
      hit.start(t);
      continue;
    }
    g.gain.setValueAtTime(l.vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, end);
    g.connect(out);
    if (l.tone) {
      const o = ctx.createOscillator();
      o.type = l.wave;
      o.frequency.value = l.tone * pitch;
      o.connect(g);
      o.start(t);
      o.stop(end + 0.01);
      continue;
    }
    const src = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    src.buffer = noise;
    f.type = l.type;
    f.Q.value = l.q;
    f.frequency.setValueAtTime(l.from * pitch, t);
    f.frequency.exponentialRampToValueAtTime(l.to * pitch, end);
    src.connect(f).connect(g);
    src.start(t, Math.random() * 0.15);
    src.stop(end + 0.01);
  }
}
