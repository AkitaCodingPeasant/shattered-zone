/**
 * 日夜循環。時刻用小時表示（0～24，可以有小數），存在 save.clock，只有在戰局裡會前進：
 * 撤離後停在離開的時刻，陣亡後隨機；在藏身處的休息處睡覺可以調整。
 * 只影響光線（夜晚路燈會亮），不影響視野距離。
 *
 * DAY_MINUTES 一天是現實的幾分鐘
 * START_CLOCK 新存檔的時刻
 * LIGHTS 光線：天空光、地面反光、太陽（顏色與強度）、背景與霧。dusk 是清晨與黃昏的中間點，night 要暗但看得清楚，gloom 是新手關固定的夜晚（更暗），indoor 是室內燈火，blood 是白渡鴉出沒時的血色長夜（蓋過當時的光線）
 *   lamps 路燈與火堆照亮周圍的強度（game/lampLight.js）；室內的燈光已經畫在地面上，不用再照
 * SKY_SHIFT 天空變成血色、變回來各花幾秒
 * DAWN 血色長夜期間時間停住，結束後直接跳到幾點
 * LAMPS 會發光的地圖道具 { radius 照多遠（公尺）, power 亮度 0～1 }
 * SCHEDULE 一天的光線變化 [時刻, LIGHTS 的代號]，中間漸變；6～18 點算白天，兩邊各 15 分鐘
 * SLEEP 休息處可以睡到幾點 { hour, text }
 */
export const DAY_MINUTES = 30;
export const START_CLOCK = 8;
export const LIGHTS = {
  day: { sky: 0xb8d2ff, ground: 0x5f5450, skyPower: 1.9, sun: 0xffe0bd, sunPower: 1.8, fog: 0x202937, lamps: 0 },
  dusk: { sky: 0xc0bfe2, ground: 0x5f5052, skyPower: 1.75, sun: 0xffb27a, sunPower: 1.65, fog: 0x1f2030, lamps: 0.5 },
  night: { sky: 0xa9bcf0, ground: 0x5e5868, skyPower: 2.35, sun: 0xb4c4f6, sunPower: 1.7, fog: 0x141b2b, lamps: 1 },
  gloom: { sky: 0xa3b6e8, ground: 0x565060, skyPower: 1.75, sun: 0xb4c4f6, sunPower: 1.4, fog: 0x111725, lamps: 1 },
  blood: { sky: 0xff9a9a, ground: 0x7a464a, skyPower: 2.05, sun: 0xff7a70, sunPower: 1.8, fog: 0x4a0d14, lamps: 1 },
  indoor: { sky: 0xffe6c8, ground: 0x5a4a3e, skyPower: 2.1, sun: 0xffd6a6, sunPower: 1.1, fog: 0x14110e, lamps: 0 },
};
export const SKY_SHIFT = 8;
export const DAWN = 8;
export const LAMPS = {
  lamp: { radius: 9, power: 1 },
  lanterns: { radius: 8, power: 0.9 },
  fire: { radius: 10, power: 1 },
  campfire: { radius: 10, power: 1 },
  torch: { radius: 7, power: 0.9 },
  walltorch: { radius: 7, power: 0.9 },
  furnace: { radius: 7, power: 0.9 },
  stove: { radius: 6, power: 0.7 },
};
export const SCHEDULE = [[4.5, 'night'], [6, 'dusk'], [7.5, 'day'], [16.5, 'day'], [18, 'dusk'], [19.5, 'night']];
export const SLEEP = [
  { hour: 8, text: '睡到早上' },
  { hour: 12, text: '睡到正午' },
  { hour: 18, text: '睡到黃昏' },
  { hour: 0, text: '睡到深夜' },
];

/** 過了 seconds 秒之後的時刻 */
export const passTime = (clock, seconds) => (clock + (seconds / 60) * (24 / DAY_MINUTES)) % 24;

export const isDay = (clock) => clock >= 6 && clock < 18;

/** 「白天 14:20」 */
export function clockText(clock) {
  const minutes = Math.floor(clock * 60) % 1440, two = (n) => String(n).padStart(2, '0');
  return `${isDay(clock) ? '白天' : '夜晚'} ${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

/** 這個時刻落在哪兩種光線之間：[從, 到, 漸變 0～1] */
export function lightAt(clock) {
  const next = SCHEDULE.findIndex(([hour]) => hour > clock);
  if (next <= 0) return ['night', 'night', 0]; // 最後一段過後到隔天第一段之前都是夜晚
  const [from, a] = SCHEDULE[next - 1], [to, b] = SCHEDULE[next];
  return [a, b, (clock - from) / (to - from)];
}
