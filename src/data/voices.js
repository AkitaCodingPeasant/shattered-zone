/**
 * 角色講話的聲音（局內演出、戰局中和 NPC 對話）：古早 RPG 對話框那種短短的「逼逼逼」聲，一個字一聲，標點會停頓。
 * 像 Undertale 那樣，同一個人從頭到尾都是同一個音，沒有起伏，和台詞內容無關。
 * 由 core/audio.js 的 playBlip() 合成，cutscene.js 依字幕、dialogue.js 依對話框播放。不要做成擬真的人聲，使用者覺得有恐怖谷。
 *
 * VOICES：說話的人（字幕上的名稱）→ 嗓音。沒列到的依名稱固定挑一種；名稱留空（旁白）不出聲。
 *   pitch  音高（Hz），個子越小越高
 *   wave   音色：'square' 亮的「逼」、'triangle' 圓的「波」
 *   pace   一個字幾秒
 */
export const VOICE_VOLUME = 0.12;
export const VOICES = {
  隊長: { pitch: 330, wave: 'square', pace: 0.07 },
  隊友: { pitch: 523, wave: 'square', pace: 0.062 },
  提燈的人: { pitch: 233, wave: 'square', pace: 0.08 },
  槍手: { pitch: 294, wave: 'square', pace: 0.072 },
  船夫: { pitch: 294, wave: 'triangle', pace: 0.082 },
  奧托: { pitch: 392, wave: 'triangle', pace: 0.074 },
  拄手杖的人: { pitch: 311, wave: 'triangle', pace: 0.058 }, // 博爾明報上名字之前
  博爾明: { pitch: 311, wave: 'triangle', pace: 0.058 },
  瑪戈: { pitch: 415, wave: 'square', pace: 0.072 },
  賽伊: { pitch: 466, wave: 'triangle', pace: 0.08 },
  守燈人: { pitch: 262, wave: 'triangle', pace: 0.088 },
  受傷的守軍: { pitch: 277, wave: 'square', pace: 0.08 },
  格森斯獵人: { pitch: 294, wave: 'triangle', pace: 0.078 },
  隔壁的老婦人: { pitch: 370, wave: 'triangle', pace: 0.09 },
  貨運辦事員: { pitch: 330, wave: 'square', pace: 0.066 },
  守長屋的獵人: { pitch: 247, wave: 'triangle', pace: 0.084 },
  漁村的男人: { pitch: 311, wave: 'square', pace: 0.066 },
  佃農: { pitch: 262, wave: 'square', pace: 0.08 },
  守道場的老人: { pitch: 233, wave: 'triangle', pace: 0.092 },
  漁家的母親: { pitch: 440, wave: 'triangle', pace: 0.086 },
  徵收官歐德: { pitch: 440, wave: 'square', pace: 0.07 },
  鐵拳克西桑特: { pitch: 220, wave: 'square', pace: 0.082 },
  '鐵閘・奧德溫': { pitch: 247, wave: 'triangle', pace: 0.086 },
  浪人利西昂: { pitch: 262, wave: 'triangle', pace: 0.09 },
  黑商頭目: { pitch: 349, wave: 'square', pace: 0.058 },
  劫掠民: { pitch: 370, wave: 'square', pace: 0.058 },
};

const REST = { '，': 1.5, '、': 1, '。': 2.5, '！': 2.5, '？': 2.5, '…': 1 }; // 標點停幾個字

const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
export function voiceOf(name) {
  if (!name) return null;
  const h = hash(name);
  return VOICES[name] ?? { pitch: 277 + (h % 8) * 35, wave: h % 2 ? 'square' : 'triangle', pace: 0.07 };
}

/** 一句台詞拆成一聲一聲：[{ at 第幾秒, dur, pitch, wave }]，在 seconds 秒內講完（Infinity＝照本來的語速） */
export function blips(text, seconds, voice) {
  const chars = [...text.replace(/[「」『』（）\s]/g, '')], units = chars.reduce((n, c) => n + (REST[c] ?? 1), 0);
  const step = Math.min(voice.pace, (seconds * 0.92) / units), list = [];
  let at = 0.04;
  for (const c of chars) {
    if (!REST[c]) list.push({ at, dur: Math.min(0.05, step * 0.7), pitch: voice.pitch, wave: voice.wave });
    at += (REST[c] ?? 1) * step;
  }
  return list;
}
