/** 產生環境音的循環素材（格式見 data/ambience.js）。只做計算，不碰 WebAudio，方便在 Node 裡匯出來和真實錄音比對 */
const TAU = Math.PI * 2;

/** 固定種子的亂數：每次開遊戲聽起來一樣 */
function seeded(seed) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

/** 一段帶通噪音加到 out 上，音量正規化成 gain */
function addBand(out, rate, hz, gain, random) {
  const w = TAU * hz / rate, alpha = Math.sin(w) / 2.83, a0 = 1 + alpha;
  const b = alpha / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - alpha) / a0;
  const part = new Float32Array(out.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, power = 0;
  for (let i = 0; i < part.length; i++) {
    const x = random() * 2 - 1, y = b * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    part[i] = y;
    power += y * y;
  }
  const k = gain / Math.sqrt(power / part.length);
  for (let i = 0; i < part.length; i++) out[i] += part[i] * k;
}

export function makeBed({ rate, seconds, level, bands = [], swell, pops, chirps = [] }) {
  const n = Math.round(rate * seconds), fade = Math.round(rate * 0.5), random = seeded(4211);
  const raw = new Float32Array(n + fade), out = new Float32Array(n);
  for (const [hz, dB] of bands) if (hz < rate * 0.45) addBand(raw, rate, hz, 10 ** (dB / 20), random);
  // 尾巴疊回開頭，循環時沒有接縫；兩段噪音不相關，用等功率交叉
  for (let i = 0; i < n; i++) {
    const k = i < fade ? i / fade : 1;
    out[i] = k < 1 ? raw[i] * Math.sin(k * Math.PI / 2) + raw[n + i] * Math.cos(k * Math.PI / 2) : raw[i];
  }
  if (swell) {
    const waves = swell.cycles.map((c) => [c, random() * TAU]);
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (const [c, phase] of waves) v += Math.sin(TAU * c * i / n + phase);
      out[i] *= 10 ** (swell.depth * v / waves.length / 25);
    }
  }
  const add = (at, length, sample) => { for (let i = 0; i < length; i++) out[(at + i) % n] += sample(i); };
  if (pops) {
    for (let t = 0; t < seconds; t += -Math.log(1 - random() * 0.999) / pops.rate) {
      const force = pops.vol * (0.1 + 4 * random() ** 6), decay = rate * (0.0008 + random() * 0.004);
      add(Math.floor(t * rate), Math.ceil(decay * 6), (i) => (random() * 2 - 1) * force * Math.exp(-i / decay));
    }
  }
  for (const { hz, every, pulses, vol } of chirps) {
    const count = Math.round(seconds / every), pulse = Math.round(rate * 0.017), gap = Math.round(rate * 0.032);
    for (let c = 0; c < count; c++) {
      const at = Math.floor((c + random() * 0.18) * n / count), force = vol * (0.7 + random() * 0.3);
      for (let p = 0; p < pulses; p++) add(at + p * gap, pulse, (i) => Math.sin(TAU * hz * i / rate) * Math.sin(Math.PI * i / pulse) ** 2 * force * (0.6 + 0.4 * p / pulses));
    }
  }
  let power = 0;
  for (const v of out) power += v * v;
  const k = level / Math.sqrt(power / n);
  for (let i = 0; i < n; i++) out[i] *= k;
  return out;
}
