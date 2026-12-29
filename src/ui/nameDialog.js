import { cleanName } from '../data/playerName.js';

/**
 * 輸入名字的小視窗，序章登記和鏡子改名共用。
 * 開著時把滑鼠交還給系統（鎖定中不能點輸入欄），按鍵也不傳給遊戲；關掉後由 main.js 的 syncInputMode 接回滑鼠。
 */
const box = document.getElementById('name-box'), form = box.querySelector('form'), field = box.querySelector('input');
let done = null;

for (const type of ['keydown', 'keyup']) box.addEventListener(type, (e) => {
  e.stopPropagation();
  if (e.code === 'Tab') e.preventDefault(); // 不能把焦點移出視窗
});
// 點到輸入欄以外的地方也不失焦，否則按鍵會傳回遊戲
box.addEventListener('mousedown', (e) => { if (e.target !== field) e.preventDefault(); });
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!done) return;
  const finish = done, name = cleanName(field.value, field.placeholder);
  closeNameDialog();
  finish(name);
});

export const nameDialogOpen = () => !!done;

/** 問名字；fallback 用灰字顯示，沒輸入就用它。onDone(整理過的名字) */
export function askName(input, fallback, onDone) {
  done = onDone;
  input.setMode(false);
  input.keys.clear();
  field.value = '';
  field.placeholder = fallback;
  box.classList.remove('hidden');
  field.focus();
}

/** 不等回答直接關掉（演出被取消） */
export function closeNameDialog() {
  done = null;
  box.classList.add('hidden');
  field.blur();
}
