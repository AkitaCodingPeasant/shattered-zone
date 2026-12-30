import { cleanName } from '../data/playerName.js';
import { nameReply, REPLY_SPEAKER } from '../data/nameReplies.js';

/**
 * 輸入名字的小視窗，序章登記和鏡子改名共用。
 * 開著時把滑鼠交還給系統（鎖定中不能點輸入欄），按鍵也不傳給遊戲；關掉後由 main.js 的 syncInputMode 接回滑鼠。
 */
const box = document.getElementById('name-box'), form = box.querySelector('form'), field = box.querySelector('input'), reply = box.querySelector('.name-reply');
let done = null, refuse = null;

for (const type of ['keydown', 'keyup']) box.addEventListener(type, (e) => {
  e.stopPropagation();
  if (e.code === 'Tab') e.preventDefault(); // 不能把焦點移出視窗
});
// 點到輸入欄以外的地方也不失焦，否則按鍵會傳回遊戲
box.addEventListener('mousedown', (e) => { if (e.target !== field) e.preventDefault(); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!done) return;
  const finish = done, turnDown = refuse, name = cleanName(field.value, field.placeholder);
  const lines = name === field.placeholder ? null : nameReply(name); // 沿用原本的名字不檢查，舊存檔才不會卡在這裡
  if (lines && !turnDown) { showReply(lines); return; }
  closeNameDialog();
  if (lines) { turnDown(lines); return; }
  finish(name);
});

export const nameDialogOpen = () => !!done;

/** 奧托的話直接顯示在視窗裡，清空輸入欄讓玩家重寫 */
function showReply(lines) {
  const who = document.createElement('b');
  who.textContent = REPLY_SPEAKER;
  reply.replaceChildren(who, ...lines.map((text) => Object.assign(document.createElement('p'), { textContent: text })));
  reply.classList.remove('hidden');
  field.value = '';
  field.focus();
}

/**
 * 問名字；fallback 用灰字顯示，沒輸入就用它。onDone(整理過的名字)
 * 取了現有角色的名字（data/nameReplies.js）就不收：有給 onRefuse 就關掉視窗、把奧托的話交給它演，沒給就顯示在視窗裡。
 */
export function askName(input, fallback, onDone, onRefuse = null) {
  done = onDone;
  refuse = onRefuse;
  reply.classList.add('hidden');
  input.setMode(false);
  input.keys.clear();
  field.value = '';
  field.placeholder = fallback;
  box.classList.remove('hidden');
  field.focus();
}

/** 不等回答直接關掉（演出被取消） */
export function closeNameDialog() {
  done = refuse = null;
  box.classList.add('hidden');
  field.blur();
}
