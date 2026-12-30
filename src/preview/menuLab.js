import './newTheme.css';
import { loadSave } from '../core/save.js';
import { fmt } from '../core/util.js';
import { playMenuScene } from './menuScene.js';

// 主選單新風格的試作：?scene=hideout（藏身處夜景）或 ferry（渡口黃昏），下方可以切換。只看樣子，按鈕沒有作用
const scene = new URLSearchParams(location.search).get('scene') === 'ferry' ? 'ferry' : 'hideout';
const save = loadSave();
document.body.dataset.scene = scene;
document.querySelector(`#lab a[href$="${scene}"]`).classList.add('on');
const who = document.getElementById('who');
if (save.name) who.innerHTML = `${save.name}<i></i><b>$${fmt(save.money)}</b>`;
else who.remove();
const items = [...document.querySelectorAll('#title-menu button')];
const choose = (button) => items.forEach((b) => b.classList.toggle('on', b === button));
for (const button of items) button.addEventListener('pointerenter', () => choose(button));
addEventListener('keydown', (e) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (step) choose(items[(items.findIndex((b) => b.classList.contains('on')) + step + items.length) % items.length]);
});
choose(items[0]);
window.__stage = playMenuScene(document.getElementById('bg'), scene, save);
