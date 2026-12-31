import { eventGroups } from '../data/eventSim.js';
import { mapInfo } from '../data/map.js';
import { stageText } from '../game/operations.js';
import { DEFAULT_LOADOUT, loadoutOptions } from './loadoutPicker.js';

const $ = (id) => document.getElementById(`event-sim-${id}`);

/** 特殊事件模擬器的設定畫面：類型 → 地點（只有特殊事件要選）→ 事件 → 形式或起點。onStart 收到的內容就是 Raid 的 event */
export function bindEventSimulator(onStart, onBack) {
  const kind = $('kind'), map = $('map'), event = $('event'), from = $('from'), loadout = $('loadout'), enemies = $('enemies'), invincible = $('invincible'), fast = $('fast');
  const groups = eventGroups(stageText);
  const picked = new Map(); // 每種類型上次選的事件，切回來時還原
  let group = groups[0], list = [];
  const show = (el, on) => el.closest('label').classList.toggle('hidden', !on);

  const pickEvent = () => {
    const e = list[event.value];
    picked.set(group, e);
    from.replaceChildren(...e.starts.map((s, n) => new Option(s.name, n)));
    $('note').textContent = `${group.byMap ? '' : `${mapInfo(e.map).name}。`}${e.note}`;
    $('start').textContent = e.kind === 'scene' ? '播放' : '開始模擬';
    show(from, e.starts.length > 1);
    show(loadout, e.kind === 'operation' || e.kind === 'random');
    show(enemies, e.kind !== 'scene');
    show(invincible, e.kind !== 'scene');
    show(fast, e.kind !== 'scene');
  };
  /** 列出這個地點的事件；上次選的事件這裡也有就繼續選它 */
  const pickMap = () => {
    const last = picked.get(group);
    list = group.byMap ? group.events.filter((e) => e.map === map.value) : group.events;
    event.replaceChildren(...list.map((e, n) => new Option(e.name, n)));
    event.value = Math.max(0, list.findIndex((e) => e.id === last?.id));
    pickEvent();
  };
  const pickKind = (g) => {
    group = g;
    for (const [n, b] of [...kind.children].entries()) b.setAttribute('aria-pressed', groups[n] === g);
    show(map, g.byMap);
    if (g.byMap) {
      map.replaceChildren(...[...new Set(g.events.map((e) => e.map))].map((id) => new Option(mapInfo(id).name, id)));
      if (picked.has(g)) map.value = picked.get(g).map;
    }
    $('event-label').textContent = g.name;
    $('from-label').textContent = g.byMap ? '形式' : '起點';
    pickMap();
  };

  kind.replaceChildren(...groups.map((g) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = g.name;
    b.onclick = () => pickKind(g);
    return b;
  }));
  loadout.replaceChildren(...loadoutOptions());
  loadout.value = DEFAULT_LOADOUT;
  map.onchange = pickMap;
  event.onchange = pickEvent;
  pickKind(group);
  $('back').onclick = onBack;
  $('start').onclick = () => {
    const { kind, id, map, starts } = list[event.value];
    const play = kind !== 'scene';
    onStart({ kind, id, map, ...starts[from.value].setup, loadoutId: loadout.value, enemies: play && enemies.checked, invincible: play && invincible.checked, fastRun: play && fast.checked });
  };
}
