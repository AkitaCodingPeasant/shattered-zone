import { TALK_RANGE } from '../data/quests.js';
import { VOICE_VOLUME, blips, voiceOf } from '../data/voices.js';
import { playBlip } from '../core/audio.js';

/**
 * 逐頁顯示的對話與說明（畫面下方的對話框），任務 NPC 和特殊行動的觸發點共用。每按一次 E 往下一頁，走遠或受傷會中斷。
 * 話題 topic：
 *   ref    對象本身（互動清單用來認出同一項）
 *   name, pos, pages: ['文字' 或 { name, text }]，{ name, text } 是說明，不出聲也沒有人像
 *   npc    說話的人（data/questNpcs.js 的 id）：台詞配講話聲，畫面左下方顯示他的模型
 *   person 說話的人是戰局裡的角色（奧托的熟人）：同 npc，模型由他的 makePortrait() 做
 *   open   還沒開始時的清單文字；note、ok 同 interactions.js
 *   close  最後一頁的清單文字；hold 最後一頁要按住幾秒
 *   done() 最後一頁確認後執行
 */
export class Dialogue {
  constructor(raid) {
    this.raid = raid;
    this.topic = null;
    this.page = 0;
    this.voice = null; // 正在唸的這一頁：{ list, t, i }
  }

  get active() { return !!this.topic; }

  distance(pos) {
    const p = this.raid.player.pos;
    return Math.hypot(pos.x - p.x, pos.z - p.z);
  }

  inReach(pos) { return this.distance(pos) < TALK_RANGE && Math.abs(pos.y - this.raid.player.pos.y) < 1.2; }

  update(dt) {
    if (this.topic && (!this.raid.player.alive || !this.inReach(this.topic.pos))) this.end();
    const { voice } = this;
    if (!voice) return;
    voice.t += dt;
    for (; voice.list[voice.i]?.at <= voice.t; voice.i++) playBlip(voice.list[voice.i], VOICE_VOLUME);
  }

  end() { this.topic = this.voice = null; }

  /** 翻到第 i 頁，開始唸 */
  turn(i) {
    this.page = i;
    const { npc, person, text, name } = this.speech();
    this.voice = npc || person ? { list: blips(text, Infinity, voiceOf(name)), t: 0, i: 0 } : null;
  }

  /** 開始一個話題的互動項目 */
  opening(topic) {
    return {
      ref: topic.ref, text: topic.open, note: topic.note ?? '', d: this.distance(topic.pos), ok: topic.ok ?? true, hold: 0,
      run: () => { this.topic = topic; this.turn(0); },
    };
  }

  /** 進行中的話題：往下一頁或結束 */
  next() {
    const { topic } = this, last = this.page === topic.pages.length - 1;
    return {
      ref: topic.ref, text: last ? topic.close ?? '結束對話' : '繼續', note: `${this.page + 1}/${topic.pages.length}`,
      d: this.distance(topic.pos), ok: true, hold: last ? topic.hold ?? 0 : 0,
      run: () => {
        if (!last) { this.turn(this.page + 1); return; }
        this.end();
        topic.done();
      },
    };
  }

  /** 畫面上要顯示的 { name, text, npc, person }，沒有在說話回傳 null */
  speech() {
    if (!this.topic) return null;
    const page = this.topic.pages[this.page];
    return typeof page === 'string' ? { name: this.topic.name, text: page, npc: this.topic.npc, person: this.topic.person } : page;
  }
}
