/**
 * 演出裡角色講話的聲音：古早 RPG 對話框那種短短的「逼波」聲，一個字一聲，標點會停頓。
 * 音高每次隨機，和台詞內容無關（問句也不上揚）。
 * 由 core/audio.js 的 playBlip() 合成，cutscene.js 依字幕播放。不要做成擬真的人聲，使用者覺得有恐怖谷。
 *
 * VOICES：說話的人（字幕上的名稱）→ 嗓音。沒列到的依名稱固定挑一種；名稱留空（旁白）不出聲。
 *   pitch  基準音（Hz），個子越小越高
 *   wave   音色：'square' 亮的「逼」、'triangle' 圓的「波」
 *   pace   一個字幾秒
 */
export const VOICE_VOLUME = 0.12;
export const VOICES = {
  隊長: { pitch: 330, wave: 'square', pace: 0.09 },
  隊友: { pitch: 523, wave: 'square', pace: 0.08 },
  船夫: { pitch: 294, wave: 'triangle', pace: 0.105 },
  奧托: { pitch: 392, wave: 'triangle', pace: 0.095 },
  徵收官歐德: { pitch: 440, wave: 'square', pace: 0.09 },
  鐵拳克西桑特: { pitch: 220, wave: 'square', pace: 0.105 },
  '鐵閘・奧德溫': { pitch: 247, wave: 'triangle', pace: 0.11 },
  劫掠民: { pitch: 370, wave: 'square', pace: 0.075 },
};

const SCALE = [0, 2, 4, 7, 9]; // 只用大調五聲音階（半音數），怎麼跳都好聽
const REST = { '，': 1.5, '、': 1, '。': 2.5, '！': 2.5, '？': 2.5, '…': 1 }; // 標點停幾個字

const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
export function voiceOf(name) {
  if (!name) return null;
  const h = hash(name);
  return VOICES[name] ?? { pitch: 277 + (h % 8) * 35, wave: h % 2 ? 'square' : 'triangle', pace: 0.09 };
}

/** 一句台詞拆成一聲一聲：[{ at 第幾秒, dur, pitch, bend 音高滑到幾倍, wave }]，在 seconds 秒內講完 */
export function blips(text, seconds, voice) {
  const chars = [...text.replace(/[「」『』（）\s]/g, '')], units = chars.reduce((n, c) => n + (REST[c] ?? 1), 0);
  const step = Math.min(voice.pace, (seconds * 0.92) / units), list = [];
  let at = 0.04, before = -1;
  for (const c of chars) {
    if (REST[c]) { at += REST[c] * step; continue; }
    let note = Math.floor(Math.random() * SCALE.length);
    if (note === before) note = (note + 1 + Math.floor(Math.random() * (SCALE.length - 1))) % SCALE.length; // 不連續發同一個音，才有一高一低的感覺
    before = note;
    list.push({ at, dur: Math.min(0.075, step * 0.78), pitch: voice.pitch * 2 ** (SCALE[note] / 12), bend: 1.06, wave: voice.wave });
    at += step;
  }
  return list;
}
