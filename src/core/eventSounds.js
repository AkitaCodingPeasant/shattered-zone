import { playLayers, playNoise, playTone } from './audio.js';

/** 隨機事件的鐘聲與號角（合成）。同一個音色，靠敲幾下分辨是哪種事件 */
const BELL = [[196, 2.8, 0.2], [392, 2, 0.12], [470, 1.6, 0.09], [588, 1.2, 0.06], [1180, 0.35, 0.03]];
const later = (seconds, fn) => setTimeout(fn, seconds * 1000);

function strike(vol = 1, pitch = 1) {
  for (const [f, dur, v] of BELL) playTone(f * pitch, dur, v * vol, 'sine');
  playNoise({ vol: 0.05 * vol, from: 2400, to: 700, dur: 0.07, q: 1.5 });
}

/** 一聲號角：漸強的低音疊上八度與五度 */
function blow(vol = 1) {
  const note = (tone, to, v, wave) => ({ tone, to, wave, vol: v, at: 0, rise: 0.28, dur: 2.1 });
  playLayers([note(110, 113, 0.5, 'triangle'), note(220, 226, 0.3, 'triangle'), note(330, 338, 0.12, 'sine'), note(110, 113, 0.07, 'sawtooth')], 0.5 * vol);
}

const PLAY = {
  bell: (n) => { for (let k = 0; k < n; k++) later(k * 1.1, () => strike()); },
  // 白渡鴉：各處的鐘一座一座停下來，越來越遠
  fading: (n) => { for (let k = 0; k < n; k++) later(k * 1.5 + k * k * 0.12, () => strike(0.85 ** (k * 2.2), 1 - k * 0.035)); },
  horn: (n) => { for (let k = 0; k < n; k++) later(k * 1.7, () => blow(1 - k * 0.08)); },
};
export const playEventSound = (kind, strokes) => PLAY[kind](strokes);
