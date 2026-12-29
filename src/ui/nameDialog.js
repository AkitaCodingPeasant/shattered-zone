import { cleanName } from '../data/playerName.js';

/**
 * 輸入名字的小視窗，序章登記和鏡子改名共用。
 * 開著時把滑鼠交還給系統（鎖定中不能點輸入欄），按鍵也不傳給遊戲；確定後恢復原本的滑鼠模式。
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
  const finish = done, name = cleanName(field.value);
  closeNameDialog();
  finish(name);
});

/** 問名字；initial 是欄位裡先填好的，onDone(整理過的名字) */
export function askName(input, initial, onDone) {
  const { aimActive, uiActive } = input;
  input.setMode(false);
  input.keys.clear();
  field.value = initial;
  box.classList.remove('hidden');
  field.focus();
  field.select();
  done = (name) => { input.setMode(aimActive, uiActive); onDone(name); };
}

/** 不等回答直接關掉（演出被取消） */
export function closeNameDialog() {
  done = null;
  box.classList.add('hidden');
  field.blur();
}
