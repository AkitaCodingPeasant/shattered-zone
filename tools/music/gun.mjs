/**
 * 把遊戲裡的上膛聲輸出成檔案，給 stingers.py 混進配樂：用 playLayers() 原樣合成，音高取正中間、不隨機。
 * 用法：node tools/music/gun.mjs 輸出資料夾 聲音名稱...（名稱見 src/data/weaponSounds.js 的 SOUNDS），存成 48kHz 單聲道 32 位元浮點
 */
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { launch } from '../video/chrome.mjs';
import { SOUNDS } from '../../src/data/weaponSounds.js';

const [out, ...names] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
// 單獨載入 audio.js：拿掉匯入與配樂載入，只留合成的部分
const code = "const settings = { volume: 1 }, onSetting = () => {}, extractUrl = '', questUrl = '', upgradeUrl = '';\n"
  + readFileSync(new URL('../../src/core/audio.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^ {4}loadMusic\(\);$/m, '');
const src = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
const b = await launch(400, 300);
try {
  for (const name of names) {
    const d = await b.ev(`(async () => {
      let ac; window.AudioContext = function () { return ac = new OfflineAudioContext(1, 48000, 48000); };
      OfflineAudioContext.prototype.resume = async () => {};
      const m = await import(${JSON.stringify(src)} + '#${name}'); m.initAudio();
      const random = Math.random; Math.random = () => 0.5; m.playLayers(${JSON.stringify(SOUNDS[name])}, 1); Math.random = random;
      return Array.from((await ac.startRendering()).getChannelData(0), (v) => +v.toFixed(5));
    })()`);
    writeFileSync(`${out}/${name}.f32`, Buffer.from(new Float32Array(d).buffer));
  }
} finally { await b.close(); }
