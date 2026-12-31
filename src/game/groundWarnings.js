import * as THREE from 'three';
import { sameCombatSide } from './factions.js';

/** 對手招式畫在地上的紅色範圍，給會看著範圍躲開的角色用（白渡鴉、奧托的熟人） */

/** 目前會打到 self 的紅色範圍，拆成三角形給 nearTriangle 用 */
export function redGround(self) {
  const red = [];
  for (const e of self.raid.enemies) {
    if (!e.warnings || e === self || !e.alive || sameCombatSide(self, e) || e.canHit?.(self) === false) continue;
    for (const mesh of Object.values(e.warnings)) if (mesh?.visible && !mesh.userData.harmless && Math.abs(mesh.position.y - self.pos.y) < 2) red.push(...groundTriangles(mesh));
  }
  return red;
}

/** 地上的紅色範圍拆成三角形（世界座標 [x, z] ×3）；完整的圓環代表整個圓 */
function groundTriangles(root) {
  const out = [];
  root.updateMatrixWorld();
  root.traverseVisible((o) => { if (o.geometry) out.push(...trianglesOf(o)); });
  return out;
}

function trianglesOf(mesh) {
  const { index, attributes: { position } } = mesh.geometry, v = new THREE.Vector3(), out = [];
  const at = (i) => { v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld); return [v.x, v.z]; };
  for (let i = 0, n = index?.count ?? position.count; i + 2 < n; i += 3) out.push([at(i), at(i + 1), at(i + 2)]);
  if (!(mesh.geometry.parameters?.innerRadius > 0 && mesh.geometry.parameters.thetaLength >= 6.28)) return out;
  const { x, z } = v.setFromMatrixPosition(mesh.matrixWorld);
  return out.flatMap(([a, b, c]) => [[[x, z], a, b], [[x, z], b, c], [[x, z], c, a]]);
}

/** 點在三角形內，或離邊不到 gap */
export function nearTriangle(tri, x, z, gap) {
  let plus = false, minus = false;
  for (let i = 0; i < 3; i++) {
    const [ax, az] = tri[i], [bx, bz] = tri[(i + 1) % 3], ex = bx - ax, ez = bz - az, px = x - ax, pz = z - az;
    const k = Math.max(0, Math.min(1, (px * ex + pz * ez) / (ex * ex + ez * ez || 1)));
    if (Math.hypot(px - ex * k, pz - ez * k) < gap) return true;
    if (ex * pz - ez * px >= 0) plus = true; else minus = true;
  }
  return plus !== minus;
}
