import * as THREE from 'three';

const STATE_NAMES = {
  idle: '待機', suspect: '可疑', combat: '交戰', track: '追蹤', search: '搜索', guard: '盯守', return: '歸位', flee: '逃跑',
};
const RANGE = 60;
const _p = new THREE.Vector3();

function describe(e) {
  const f = e.foe;
  const lines = [`${e.t.name}・${STATE_NAMES[e.state] ?? e.state}${e.activity ? `・${e.activity}` : ''}`];
  if (f) {
    const name = f.actor === e.raid.player ? '玩家' : f.actor.name;
    lines.push(`→ ${name}（${e.memory.tier(f)} 級・${f.visible ? '看得到' : f.lost ? '跟丟' : f.blind ? '猜的位置' : '遮蔽'}）`);
  } else if (e.memory?.suspicion) lines.push(`可疑：${{ shot: '流彈', noise: '聲音', ally: '同伴' }[e.memory.suspicion.kind]}`);
  const role = e.task && { front: '正面', flank: '包抄', probe: '探點', guard: '盯守' }[e.task.role(e)];
  const flags = [role && `分工：${role}`, e.outnumbered && '退守', e.leashed && '不追擊', e.blocked && '走不到', e.memory?.foes.size && `記得 ${e.memory.foes.size} 人`];
  if (flags.some(Boolean)) lines.push(flags.filter(Boolean).join('・'));
  return lines.join('\n');
}

/** 開發模式按 F8：在敵人頭上顯示狀態、目標與判斷 */
export function initAiDebug(getRaid) {
  const layer = document.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:50;display:none;overflow:hidden';
  document.body.append(layer);
  const labels = [];
  const draw = () => {
    if (layer.style.display === 'none') return;
    requestAnimationFrame(draw);
    const raid = getRaid();
    let n = 0;
    for (const e of raid?.enemies ?? []) {
      if (!e.alive || e.pos.distanceTo(raid.player.pos) > RANGE) continue;
      _p.set(e.pos.x, e.pos.y + 2.4, e.pos.z).project(raid.camera);
      if (Math.abs(_p.x) > 1 || Math.abs(_p.y) > 1 || _p.z > 1) continue;
      let label = labels[n];
      if (!label) {
        label = labels[n] = document.createElement('div');
        label.style.cssText = 'position:absolute;left:0;top:0;white-space:pre;text-align:center;font:11px/1.35 sans-serif;color:#fff;background:#000a;padding:2px 5px;border-radius:3px';
        layer.append(label);
      }
      n++;
      label.textContent = describe(e);
      label.style.display = '';
      label.style.transform = `translate(${(_p.x + 1) / 2 * innerWidth}px, ${(1 - _p.y) / 2 * innerHeight}px) translate(-50%, -100%)`;
    }
    for (; n < labels.length; n++) labels[n].style.display = 'none';
  };
  addEventListener('keydown', (ev) => {
    if (ev.code !== 'F8') return;
    ev.preventDefault();
    layer.style.display = layer.style.display === 'none' ? '' : 'none';
    draw();
  });
}
