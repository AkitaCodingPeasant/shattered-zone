import { CUTSCENES } from './cutscenes.js';
import { OPERATIONS, OPERATION } from './operations.js';
import { localSimList } from './localEvents.js';
import { eventSimList } from './raidEvents.js';
import { VISITS } from './visits.js';

/**
 * 模擬器的移動工具（game/simTravel.js）。距離是公尺
 *   run   勾選快速奔跑時，奔跑速度的倍率；ring 按 T 停在事件多遠的外圍 [近, 遠]；apart 靠這麼近的地點算同一個
 *   quiet 盡量不停在敵人這麼近的地方；arrows 清掉玩家身邊多遠內還在飛的箭；reach 點到牆或水面時最多往外找幾格；room 走得通的區域至少幾格才算能站
 */
export const SIM_TRAVEL = { run: 3, ring: [27, 33], apart: 25, quiet: 12, arrows: 60, reach: 40, room: 12 };

/**
 * 特殊事件模擬器的清單。特殊行動與演出直接讀 operations.js、cutscenes.js，新增後會自動出現；
 * 有自己一整張地圖流程的劇情關卡要在 LEVELS 加一筆：
 *   id, name, map, note 說明
 *   starts  可選的起點 [{ name, spawn: [x, y] 不填 = 照正常出生, seen: [不播的演出 id] }]
 */
export const LEVELS = [
  {
    id: 'opening', name: '新手關・城外夜路', map: 'opening', note: '完整流程：開場動畫、按鍵引導、一路打到渡口，撤離後播結尾。裝備固定為新存檔的手弩與 10 支弩矢。',
    starts: [
      { name: '從開場動畫開始' },
      { name: '跳過動畫，從醒來開始', seen: ['opening'] },
      { name: '第一個刺客前', spawn: [74, 53], seen: ['opening'] },
      { name: '城外貨場', spawn: [180, 48], seen: ['opening'] },
      { name: '河邊渡口', spawn: [233, 60], seen: ['opening'] },
    ],
  },
];

const sample = (def) => (def.testOnly ? '（試玩樣本）' : '');

/** 行動從第 stage 階段開始時玩家站的地方：前一個有位置的階段，都沒有就是觸發點 */
function stageSpawn(op, stage) {
  const at = op.stages.slice(0, stage).map((s) => s.cell ?? (s.x != null ? [s.x, s.y] : null)).filter(Boolean).at(-1);
  return at ?? [op.trigger.x, op.trigger.y];
}

/** 單獨播放的演出；商人來訪的三段合成一項，chain 是連著播的演出 id */
const sceneItem = (s, name = s.name ?? s.id, chain = null) => ({
  kind: 'scene', id: s.id, name: name + sample(s), map: s.sim?.map ?? s.on?.map ?? OPERATION[s.on?.op]?.map, note: `${chain ? '三段連著播' : '只播這一段'}，播完或按住空白鍵跳過後回到這裡。`,
  starts: [{ name: '從頭播放', setup: { spawn: s.sim?.player ?? null, chain } }],
});
const sceneList = () => CUTSCENES.flatMap((s) => {
  const visit = VISITS.find((v) => v.scenes.includes(s.id));
  if (!visit) return sceneItem(s);
  return visit.scenes[0] === s.id ? sceneItem(s, visit.name, visit.scenes) : [];
});

/** 模擬器的類型與各自的清單，byMap = 先選地點再選事件；stageText(階段) 回傳階段的目標文字。每個起點的 setup 交給 Raid 的 event */
export function eventGroups(stageText) {
  return [
    { name: '特殊事件', byMap: true, events: [...eventSimList(), ...localSimList()] },
    { name: '劇情關卡', events: LEVELS.map(({ id, name, map, note, starts }) => ({
      kind: 'level', id, name, map, note,
      starts: starts.map((s) => ({ name: s.name, setup: { spawn: s.spawn ?? null, seen: s.seen ?? [] } })),
    })) },
    { name: '特殊行動', events: OPERATIONS.map((op) => ({
      kind: 'operation', id: op.id, name: op.name + sample(op), map: op.map, note: op.brief?.replaceAll('<br>', ''),
      starts: [
        { name: '從觸發點開始（已帶必要道具）', setup: { spawn: stageSpawn(op, 0), stage: null } },
        ...op.stages.map((s, i) => ({ name: `第 ${i + 1} 階段：${s.text ?? stageText(s)}`, setup: { spawn: stageSpawn(op, i), stage: i } })),
      ],
    })) },
    { name: '演出', events: sceneList() },
  ].map((g) => ({ ...g, events: g.events.filter((e) => e.map) })).filter((g) => g.events.length);
}
