/**
 * 演出裡角色講話的聲音：聽不出字句的咕嚕聲，一個字一個音節，標點會停頓。由 core/audio.js 的 playSyllable() 合成，cutscene.js 依字幕播放。
 *
 * VOICES：說話的人（字幕上的名稱）→ 嗓音。沒列到的依名稱固定挑一種；名稱留空（旁白）不出聲。
 *   pitch  平常的音高（Hz）
 *   size   嘴型共鳴的倍率，越大聲音越細、越像小個子，越小越粗壯
 *   rough  沙啞程度 0～1
 *   pace   快慢倍率，越大講得越慢
 */
export const VOICE_VOLUME = 0.6;
export const VOICES = {
  隊長: { pitch: 138, size: 1.08, rough: 0.25, pace: 1 },
  隊友: { pitch: 205, size: 1.24, rough: 0.05, pace: 0.92 },
  船夫: { pitch: 112, size: 1.02, rough: 0.45, pace: 1.12 },
  奧托: { pitch: 126, size: 1.12, rough: 0.3, pace: 1.1 },
  徵收官歐德: { pitch: 158, size: 1.1, rough: 0.1, pace: 1.05 },
  鐵拳克西桑特: { pitch: 88, size: 0.9, rough: 0.4, pace: 1.12 },
  '鐵閘・奧德溫': { pitch: 94, size: 0.92, rough: 0.35, pace: 1.18 },
  劫掠民: { pitch: 168, size: 1.14, rough: 0.5, pace: 0.88 },
};

/** 五種嘴型的共鳴頻率（Hz） */
const MOUTHS = [[780, 1250, 2600], [310, 2200, 2950], [340, 820, 2300], [500, 1800, 2550], [480, 920, 2450]];
/** 起音：'' 直接開口，b 雙唇、g 喉音、s 氣音、m 鼻音 */
const ONSETS = ['', 'b', 'g', 's', 'm', 'b', 'g', ''];
const REST = { '，': 0.8, '、': 0.6, '。': 1.4, '！': 1.4, '？': 1.4, '…': 0.7 }; // 標點停幾個音節
const SYLLABLE = [0.085, 0.165]; // 一個音節最短與最長幾秒

const hash = (text) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 9973, 7);
export function voiceOf(name) {
  if (!name) return null;
  const h = hash(name);
  return VOICES[name] ?? { pitch: 105 + (h % 11) * 10, size: 0.98 + (h % 7) * 0.04, rough: (h % 5) * 0.1, pace: 1 };
}

/** 一句台詞拆成音節：[{ at 第幾秒, dur, pitch, to 尾音音高, from／mouth 嘴型從哪變到哪, onset, size, rough, vol }]，在 seconds 秒內講完 */
export function syllables(text, seconds, voice) {
  const chars = [...text.replace(/[「」『』（）\s]/g, '')], units = chars.reduce((n, c) => n + (REST[c] ?? 1), 0);
  const step = Math.min(SYLLABLE[1], Math.max(SYLLABLE[0], Math.min(0.125 * voice.pace, (seconds * 0.92) / units)));
  const list = [];
  let at = 0.04, phrase = 0;
  chars.forEach((c, i) => {
    if (REST[c]) { at += REST[c] * step; phrase = 0; return; }
    const h = hash(c + i % 3), mark = chars[i + 1], last = mark == null || mark in REST;
    const lift = 1.1 - Math.min(phrase, 8) * 0.022 + ((h % 9) - 4) * 0.028; // 每一小句越講越低，中間高低起伏
    const pitch = voice.pitch * lift * (mark === '！' ? 1.15 : 1);
    list.push({
      at, dur: step * (last ? 1.45 : 0.98), pitch, to: pitch * (mark === '？' ? 1.32 : last ? 0.82 : 1 + ((h % 5) - 2) * 0.03),
      from: MOUTHS[(h >> 2) % 5], mouth: MOUTHS[h % 3 ? (h >> 2) % 5 : (h >> 4) % 5], onset: ONSETS[(h >> 3) % 8],
      size: voice.size, rough: voice.rough, vol: (0.82 + (h % 4) * 0.06) * (mark === '！' ? 1.2 : 1),
    });
    at += step;
    phrase++;
  });
  return list;
}
