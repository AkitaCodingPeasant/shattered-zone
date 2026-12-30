import { eventGroups } from '../data/eventSim.js';
import { mapInfo } from '../data/map.js';
import { stageText } from '../game/operations.js';
import { loadoutOptions } from './bossSimulator.js';

const $ = (id) => document.getElementById(`event-sim-${id}`);

/** 特殊事件模擬器的設定畫面。onStart 收到的內容就是 Raid 的 event */
export function bindEventSimulator(onStart, onBack) {
  const event = $('event'), from = $('from'), loadout = $('loadout'), enemies = $('enemies'), invincible = $('invincible');
  const groups = eventGroups(stageText, (id) => mapInfo(id).name), list = groups.flatMap((g) => g.events);
  event.replaceChildren(...groups.map((g) => {
    const el = document.createElement('optgroup');
    el.label = g.name;
    el.append(...g.events.map((e) => new Option(e.name, list.indexOf(e))));
    return el;
  }));
  loadout.replaceChildren(...loadoutOptions());
  loadout.value = 'crossbow';
  const refresh = () => {
    const e = list[event.value];
    from.replaceChildren(...e.starts.map((s, n) => new Option(s.name, n)));
    $('note').textContent = `${mapInfo(e.map).name}。${e.note}`;
    $('start').textContent = e.kind === 'scene' ? '播放' : '開始模擬';
    for (const [el, on] of [[from, e.starts.length > 1], [loadout, e.kind === 'operation' || e.kind === 'random'], [enemies, e.kind !== 'scene'], [invincible, e.kind !== 'scene']]) {
      el.closest('label').classList.toggle('hidden', !on);
    }
  };
  event.onchange = refresh;
  refresh();
  $('back').onclick = onBack;
  $('start').onclick = () => {
    const { kind, id, map, starts } = list[event.value];
    const play = kind !== 'scene';
    onStart({ kind, id, map, ...starts[from.value].setup, loadoutId: loadout.value, enemies: play && enemies.checked, invincible: play && invincible.checked });
  };
}
