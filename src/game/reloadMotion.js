import * as THREE from 'three';
import { HEAD_Y, Y, boxG, cyl, mat, part, torus } from './chibiParts.js';
import { REPEATER_LEVER_HANDLE, REPEATER_LEVER_PIVOT } from './weaponArt.js';

/**
 * 裝填與每發之間拉栓、上弦的動作。遊戲鏡頭從高處往下看，只動手指看不出來，所以每種裝填都要有：
 * 武器離開朝前的位置（立起來、橫在胸前、壓向地面）、身體跟著用力、手伸到腰側拿彈藥，還有會動的零件。
 *
 * RELOADS、CYCLES 的每個函式收 (k 進度 0～1, ctx)，回傳：
 *  pos、rot   武器 pivot 的位置（inner 座標）與轉角 [俯仰, 左右, 側傾]。俯仰負 = 槍口朝上，左右負 = 槍口朝左手邊
 *  body       [前傾, 扭身, 側傾, 蹲低公尺]；look 頭 [低頭, 轉頭]
 *  act(show)  武器擺好之後才呼叫：擺手（show.r／show.l）、活動零件與手上的彈藥
 * 進場與收尾的混合由 chibi.js 依 w 處理。數值都是畫面用，裝填秒數在 data/ 的武器資料。
 *
 * 武器的活動零件（weaponArt.js 的 joint()）：barrel 折開的槍管、bolt 槍栓、cylinder 轉輪、
 * magazine 弩匣、string 弩弦、quarrel 搭在弩上的矢。
 */
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const seg = (k, a, b) => clamp01((k - a) / (b - a));
const smooth = (x) => x * x * (3 - 2 * x);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const inv = new THREE.Matrix4(), rest = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
const HIDDEN = 0.001; // 藏起來的零件縮到幾乎看不見（合併後的骨頭不能縮成 0）

/** 依影格 [[進度, 數字／陣列／Vector3], ...] 取值，兩格之間平滑 */
function track(k, keys) {
  if (k <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (k > keys[i][0]) continue;
    const [from, a] = keys[i - 1], [to, b] = keys[i], x = smooth((k - from) / (to - from));
    if (a.isVector3) return a.clone().lerp(b, x);
    return Array.isArray(a) ? a.map((n, j) => n + (b[j] - n) * x) : a + (b - a) * x;
  }
  return keys.at(-1)[1];
}
/** 短促的頓一下：在 at 達到 1，前後各 half 內回到 0 */
const bump = (k, at, half = 0.05) => smooth(clamp01(1 - Math.abs(k - at) / half));

// ---------- 身上的固定位置（inner 座標） ----------
const POUCH = V(-0.4, Y(0.5), 0.06);  // 左腰側的彈藥包，伸出身體輪廓外才看得到
const MOUTH = V(-0.05, HEAD_Y - 0.09, 0.42);
const SIDE = V(-0.33, Y(0.6), 0.05);  // 單手武器空著的左手

// =========================================================
//  活動零件
// =========================================================
/** 收集武器模型裡的活動零件，記住原本的位置：{ 名稱: [{ node, pos, quat }] } */
export function collectJoints(weaponMesh) {
  const joints = {};
  weaponMesh?.traverse((node) => {
    const name = node.userData.joint;
    if (name) (joints[name] ??= []).push({ node, pos: node.position.clone(), quat: node.quaternion.clone() });
  });
  return joints;
}
export const jointNodes = (joints = {}) => Object.values(joints).flat().map(({ node }) => node);

export function restJoints(joints = {}) {
  for (const { node, pos, quat } of Object.values(joints).flat()) {
    node.position.copy(pos);
    node.quaternion.copy(quat);
    node.scale.setScalar(1);
  }
}

/** 弩弦：d = 0 鬆開（兩端拉直）、1 扣在扳機上 */
function drawString(joints, d) {
  for (const { node } of joints.string ?? []) {
    const { x, reach, length } = node.userData, z = reach * d;
    node.rotation.set(0, Math.atan2(-x, z), 0);
    node.scale.z = Math.hypot(x, z) / length;
  }
}
const showQuarrel = (joints, on) => { for (const { node } of joints.quarrel ?? []) node.scale.setScalar(on ? 1 : HIDDEN); };

/** 槍栓：turn 0～1 把手往上扳，back 0～1 往後拉 */
function setBolt(joints, turn, back) {
  for (const { node, pos } of joints.bolt ?? []) {
    node.position.z = pos.z - 0.16 * back;
    node.rotation.z = 0.75 * turn;
  }
}
const BOLT_KNOB = [0.145, 0.09, 0.12]; // 拉栓把手末端（武器座標，見 weaponArt.js 的 bolt()）

const LEVER_PUSH = 0.75; // 連弩拉桿往前推的角度
/** 拉桿轉 a 弧度時把手的位置（武器座標） */
function leverHandle(a) {
  const [px, py, pz] = REPEATER_LEVER_PIVOT, [, hy, hz] = REPEATER_LEVER_HANDLE;
  const c = Math.cos(a), s = Math.sin(a);
  return [px, py + hy * c - hz * s, pz + hy * s + hz * c];
}

/**
 * 給動作函式用的工具：W(p) 武器座標 → inner 座標，on(名稱, p) 是跟著活動零件移動後的位置
 * （零件還沒動時和 W(p) 相同），into(v) 是 inner 座標 → 武器座標。
 */
export function reloadContext(u, feed) {
  const matrix = u.pivot.matrix, joints = u.joints;
  const W = (p) => V(...p).applyMatrix4(matrix);
  return {
    H: u.hold, feed, joints, W,
    on(name, p) {
      const [j] = joints[name] ?? [];
      if (!j) return W(p);
      j.node.updateMatrix();
      return V(...p).applyMatrix4(rest.compose(j.pos, j.quat, one).invert()).applyMatrix4(j.node.matrix).applyMatrix4(matrix);
    },
    into: (v) => v.clone().applyMatrix4(inv.copy(matrix).invert()),
  };
}

// =========================================================
//  裝填
// =========================================================
/** 前裝槍：立起來 → 腰側拿紙彈 → 咬開 → 倒進槍口 → 通條用力捅兩下 → 放平 */
function muzzle(k, { H, W }) {
  const long = !!H.twoHand, [mx, my, mz] = H.muzzle;
  // 往左前方斜著立，從高處看才不會縮成一個點；特別長的槍再斜一點，槍口才不會太高
  const up = Math.asin(Math.min(0.84, 1.15 / mz));
  const ram = k > 0.56 && k < 0.8 ? Math.sin(seg(k, 0.56, 0.8) * 2 * Math.PI - Math.PI / 2) * 0.5 + 0.5 : 0;
  const thump = bump(k, 0.12, 0.04), bite = bump(k, 0.32, 0.05);
  return {
    pos: long ? [0.3, Y(0.45) - 0.05 * thump, 0.34] : [0.2, Y(0.82) - 0.035 * ram, 0.42],
    rot: [-(long ? up : 0.95), -1, 0.12],
    body: [0.1 + 0.2 * ram - 0.1 * bite, track(k, [[0.1, 0.1], [0.22, -0.4], [0.32, -0.05], [0.5, 0.18], [0.85, 0.12]]), 0, 0.05 + 0.05 * ram + 0.03 * thump],
    look: [track(k, [[0.1, 0.25], [0.28, -0.05], [0.32, -0.22], [0.4, 0.1], [0.85, 0.12]]), 0.1],
    act(show) {
      const out = (d) => W([mx, my, mz + d]), home = H.grip.l ? W(H.grip.l) : SIDE;
      const pipe = W([mx, my - 0.06, mz * 0.6]); // 通條收在槍管下方
      const reach = long ? 0.42 : 0.26;
      const p = k > 0.56 && k < 0.8 ? out(reach - (reach - 0.04) * ram)
        : track(k, [[0.08, home], [0.2, POUCH], [0.31, MOUTH], [0.34, MOUTH], [0.42, out(0.16)], [0.47, out(0.13)],
          [0.51, pipe], [0.56, out(reach)], [0.8, out(reach)], [0.85, pipe], [0.95, home]]);
      show.l = { p, w: 1, onWeapon: k > 0.36 };
      // 長槍立著時右手往上扶住槍身
      if (long) show.r = { p: track(k, [[0, W(H.grip.r)], [0.1, W(H.grip.l)], [0.86, W(H.grip.l)], [0.96, W(H.grip.r)]]), w: 1, onWeapon: true };
      show.held = k > 0.2 && k < 0.47;
      show.ramrod = k > 0.51 && k < 0.85 ? (long ? 1 : 0.62) : 0;
    },
  };
}

/** 折開式雙管：扳開槍管彈出空殼 → 腰側拿兩發 → 塞進去 → 往上一甩合起來 */
function breakOpen(k, { H, W, on, joints }) {
  const long = !!H.twoHand;
  const open = track(k, [[0.1, 0], [0.18, 1.08], [0.21, 0.95], [0.7, 0.95], [0.77, 0]]);
  const pop = bump(k, 0.18, 0.05), push = bump(k, 0.56, 0.05), snap = bump(k, 0.77, 0.06);
  return {
    pos: [long ? 0.3 : 0.2, Y(0.84) + 0.07 * snap - 0.03 * push, long ? 0.28 : 0.38],
    rot: [0.02 - 0.28 * snap - 0.12 * pop, track(k, [[0.1, -0.6], [0.2, -1.1], [0.7, -1.1], [0.8, -0.4]]), 0.12],
    body: [0.14 - 0.16 * snap + 0.08 * push, track(k, [[0.1, 0.2], [0.24, 0.1], [0.36, -0.35], [0.5, 0.2], [0.7, 0.2], [0.8, -0.12]]), 0, 0.03],
    look: [0.28, -0.12],
    act(show) {
      for (const { node } of joints.barrel ?? []) node.rotation.x = open;
      const grip = H.grip.l ?? [0, -0.01, 0.4], barrel = on('barrel', grip), home = H.grip.l ? barrel : SIDE;
      const [bx, by, bz] = H.breech, mouth = on('barrel', [bx, by, bz - 0.05]), behind = on('barrel', [bx, by, bz - 0.26]);
      show.l = {
        p: track(k, [[0, home], [0.08, barrel], [0.22, barrel], [0.35, POUCH], [0.48, behind], [0.51, behind], [0.56, mouth], [0.66, barrel], [0.8, barrel], [0.92, home]]),
        w: 1, onWeapon: k < 0.24 || k > 0.44,
      };
      show.held = k > 0.35 && k < 0.565;
      show.heldTilt = open; // 對準折開的槍管
      show.spent = { from: W([bx, by + 0.08, bz - 0.06]), t: (k - 0.17) * 1.8 };
    },
  };
}

/** 拉栓槍：槍橫過來 → 右手拉開槍栓 → 左手拿彈夾從上面壓進去 → 推回槍栓 */
function clip(k, { H, W, on, joints }) {
  const turn = track(k, [[0.12, 0], [0.17, 1], [0.79, 1], [0.84, 0]]), back = track(k, [[0.17, 0], [0.24, 1], [0.7, 1], [0.78, 0]]);
  const press = track(k, [[0.5, 0], [0.61, 1], [0.66, 1], [0.7, 0]]), yank = bump(k, 0.24, 0.05), shut = bump(k, 0.78, 0.05);
  return {
    pos: [0.32, Y(0.88) - 0.07 * press, 0.3 - 0.05 * yank + 0.05 * shut],
    rot: [-0.18 + 0.14 * press - 0.12 * yank, -1.15, 0.3],
    body: [0.1 + 0.16 * press - 0.08 * yank, track(k, [[0.1, 0.2], [0.2, 0.32], [0.35, -0.38], [0.5, 0.16], [0.7, 0.16], [0.8, 0.02]]), 0, 0.03 + 0.03 * press],
    look: [0.28, -0.15],
    act(show) {
      setBolt(joints, turn, back);
      const homeR = W(H.grip.r), homeL = W(H.grip.l), knob = on('bolt', BOLT_KNOB);
      const above = W([-0.02, 0.42, 0.17]), well = W([-0.01, 0.17, 0.17]);
      show.r = { p: track(k, [[0.02, homeR], [0.1, knob], [0.88, knob], [0.96, homeR]]), w: 1, onWeapon: true };
      show.l = { p: track(k, [[0.18, homeL], [0.33, POUCH], [0.48, above], [0.51, above], [0.61, well], [0.66, well], [0.82, homeL]]), w: 1, onWeapon: k < 0.2 || k > 0.44 };
      show.held = k > 0.33 && k < 0.65;
    },
  };
}

/** 弩：弩頭抵地 → 彎腰雙手抓弦，挺身拉到扳機 → 橫過來 → 腰側拿弩矢壓上弩槽 */
function crank(k, { H, W, joints }) {
  const nose = H.nose ?? 0.86, down = Math.asin(Math.min(0.94, 1.05 / nose));
  const pull = track(k, [[0.2, 0], [0.42, 1]]), flat = track(k, [[0.44, 0], [0.56, 1]]), tap = bump(k, 0.79, 0.05);
  const lean = track(k, [[0.04, 0.1], [0.18, 0.62], [0.24, 0.62], [0.42, -0.1], [0.56, 0.12]]);
  const mix = (a, b) => a.map((n, i) => n + (b[i] - n) * flat);
  return {
    // 前傾會帶著武器一起轉，俯仰先扣掉
    pos: mix([0.03, Y(0.14 + nose * Math.sin(down)) + 0.1 * lean, 0.5 - 0.35 * lean], [0.3, Y(0.84) - 0.04 * tap, 0.26]),
    rot: mix([down - lean, -0.12, 0], [-0.12 + 0.1 * tap, -1.1, 0.15]),
    body: [lean + 0.08 * tap, track(k, [[0.5, 0], [0.63, -0.38], [0.76, 0.18]]), 0, track(k, [[0.05, 0], [0.18, 0.1], [0.42, 0]])],
    look: [track(k, [[0.1, 0.1], [0.42, 0.3], [0.8, 0.25]]), -0.12 * flat],
    act(show) {
      const s = joints.string?.[0].node.userData ?? { y: 0.12, tip: 0.6, reach: -0.3 };
      drawString(joints, k < 0.03 ? 1 : pull);
      showQuarrel(joints, k < 0.03 || k > 0.8);
      const cord = (side) => W([side * 0.11, s.y + 0.03, s.tip + s.reach * pull]);
      const over = W([0, s.y + 0.24, s.tip * 0.6]), rail = W([0, s.y + 0.06, s.tip * 0.6]);
      show.r = { p: track(k, [[0.04, W(H.grip.r)], [0.18, cord(1)], [0.43, cord(1)], [0.52, W(H.grip.r)]]), w: 1, onWeapon: true };
      show.l = { p: track(k, [[0.04, W(H.grip.l)], [0.18, cord(-1)], [0.43, cord(-1)], [0.61, POUCH], [0.73, over], [0.79, rail], [0.82, rail], [0.93, W(H.grip.l)]]), w: 1, onWeapon: k < 0.46 || k > 0.68 };
      show.held = k > 0.61 && k < 0.8;
    },
  };
}

/** 連弩：拔掉空弩匣丟開 → 腰側拿新的從上面拍進去 → 拉桿扳兩下 */
function magazine(k, { H, W, on, into, joints }) {
  const slam = bump(k, 0.57, 0.05), swing = seg(k, 0.68, 0.9), lever = k > 0.68 && k < 0.9 ? LEVER_PUSH * Math.sin(swing * 2 * Math.PI) ** 2 : 0;
  return {
    pos: [0.28, Y(0.82) - 0.07 * slam, 0.28 - 0.05 * lever],
    rot: [-0.08 + 0.14 * slam + 0.12 * lever, track(k, [[0.1, -0.9], [0.62, -1.05], [0.72, -0.5]]), 0.22],
    body: [0.1 + 0.14 * slam, track(k, [[0.1, 0.15], [0.24, -0.3], [0.38, -0.4], [0.52, 0.15], [0.68, 0.1]]) - 0.14 * lever, 0, 0.03 + 0.03 * slam],
    look: [0.25, -0.12],
    act(show) {
      const homeL = W(H.grip.l), seat = W([0, 0.24, 0.4]), over = W([-0.04, 0.55, 0.36]), toss = W([-0.42, 0.5, 0.3]), handle = W(leverHandle(lever));
      const p = track(k, [[0.03, homeL], [0.13, seat], [0.16, seat], [0.21, over], [0.26, toss], [0.38, POUCH], [0.5, over], [0.53, over], [0.57, seat], [0.61, seat], [0.68, handle], [0.9, handle], [0.98, homeL]]);
      show.l = { p, w: 1, onWeapon: k < 0.26 || k > 0.44 };
      show.lever = lever;
      drawString(joints, 1 - Math.sin(clamp01(lever / LEVER_PUSH) * Math.PI / 2));
      for (const { node, pos } of joints.magazine ?? []) {
        // 離開弩身後跟著手，丟出去之後往左邊落下
        const fall = k > 0.25 && k < 0.37 ? (k - 0.25) * 3 : 0;
        if (k > 0.16 && k < 0.57) {
          const at = fall ? track(0.25, [[0.21, over], [0.26, toss]]).add(V(-1.5 * fall, 0.8 * fall - 4.9 * fall * fall * 1.6, -0.4 * fall)) : p.clone();
          node.position.copy(pos).add(into(at)).sub(V(0, 0.24, 0.4));
        }
        if (fall) node.rotation.z = 7 * fall;
        if (k >= 0.37 && k < 0.385) node.scale.setScalar(HIDDEN); // 舊的落地、新的還沒拿出來
      }
    },
  };
}

/** 賈許那種弩匣包在外裝裡的連弩：腰側拿弩矢從上面壓進去，再扳拉桿 */
function topLoad(k, ctx) {
  const pose = magazine(k, ctx), { W, H } = ctx;
  return {
    ...pose,
    act(show) {
      pose.act(show);
      const over = W([-0.02, 0.58, 0.36]), seat = W([-0.02, 0.36, 0.38]);
      if (k < 0.6) show.l.p = track(k, [[0.06, W(H.grip.l)], [0.24, POUCH], [0.44, over], [0.5, over], [0.57, seat], [0.6, seat]]);
      show.l.onWeapon = k < 0.1 || k > 0.36;
      show.held = k > 0.24 && k < 0.58;
      const magazines = ctx.joints.magazine ?? [];
      restJoints({ magazines });
    },
  };
}

/** 手弩：弩頭朝下頂在身前 → 左手把弦拉回來 → 橫過來放上弩矢 */
function pull(k, { W, joints }) {
  const draw = track(k, [[0.17, 0], [0.34, 1]]), flat = track(k, [[0.36, 0], [0.48, 1]]), tap = bump(k, 0.77, 0.05);
  return {
    pos: track(flat, [[0, [0.1, Y(0.84), 0.44]], [1, [0.13, Y(0.88) - 0.04 * tap, 0.4]]]),
    rot: track(flat, [[0, [0.95 - 0.25 * draw, -0.25, 0]], [1, [-0.12 + 0.12 * tap, -1.1, 0.15]]]),
    body: [track(k, [[0.05, 0.1], [0.16, 0.34], [0.34, -0.04], [0.5, 0.1]]) + 0.06 * tap, track(k, [[0.16, 0.2], [0.34, -0.2], [0.52, -0.38], [0.7, 0.18]]), 0, 0.03],
    look: [0.28, -0.1],
    act(show) {
      const s = joints.string?.[0].node.userData ?? { y: 0.1, tip: 0.3, reach: -0.15 };
      drawString(joints, k < 0.03 ? 1 : draw);
      showQuarrel(joints, k < 0.03 || k > 0.78);
      const cord = W([-0.03, s.y + 0.04, s.tip + s.reach * draw]), over = W([0, 0.32, 0.25]), rail = W([0, s.y + 0.06, 0.24]);
      show.l = { p: track(k, [[0.03, SIDE], [0.15, cord], [0.36, cord], [0.52, POUCH], [0.68, over], [0.77, rail], [0.8, rail], [0.93, SIDE]]), w: 1, onWeapon: k > 0.1 && k < 0.4 || k > 0.62 && k < 0.82 };
      show.held = k > 0.52 && k < 0.78;
    },
  };
}

/** 轉輪：甩出轉輪 → 槍口朝上倒掉空殼 → 腰側拿六發一次塞進去 → 撥轉輪，甩回去 */
const HINGE = [-0.07, -0.05], CYLINDER = [0, 0.045]; // 轉輪的樞軸與中心（武器座標 x、y）
function cylinder(k, { H, W, joints }) {
  const open = track(k, [[0.1, 0], [0.16, 1.6], [0.74, 1.6], [0.79, 0]]);
  const spin = 9 * smooth(seg(k, 0.62, 0.76)), dump = track(k, [[0.17, 0], [0.24, 1], [0.32, 1], [0.42, 0]]);
  const push = bump(k, 0.58, 0.05), shut = bump(k, 0.79, 0.06), shake = bump(k, 0.27, 0.03);
  return {
    pos: [0.3, Y(0.84) + 0.08 * dump - 0.05 * shake, 0.3],
    rot: [0.12 - 1.15 * dump + 0.1 * push, -1.05 + 0.4 * shut, 0.25 - 0.5 * shut],
    body: [0.1 - 0.1 * dump + 0.1 * push, track(k, [[0.1, 0.2], [0.26, 0.1], [0.42, -0.38], [0.55, 0.18], [0.74, 0.18], [0.82, -0.1]]), 0, 0.03],
    look: [0.25 - 0.2 * dump, -0.15],
    act(show) {
      const turned = (a, x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
      const rel = turned(open, CYLINDER[0] - HINGE[0], CYLINDER[1] - HINGE[1]), cx = HINGE[0] + rel[0], cy = HINGE[1] + rel[1];
      for (const { node, pos } of joints.cylinder ?? []) node.rotation.z = open + spin, node.position.set(cx, cy, pos.z);
      const homeL = W(H.grip.l), drum = W([cx - 0.07, cy, 0.29]), behind = W([cx, cy, -0.02]), seat = W([cx, cy, 0.12]);
      show.l = { p: track(k, [[0.02, homeL], [0.09, drum], [0.3, drum], [0.42, POUCH], [0.53, behind], [0.58, seat], [0.64, drum], [0.8, drum], [0.93, homeL]]), w: 1, onWeapon: k < 0.32 || k > 0.47 };
      show.held = k > 0.42 && k < 0.585;
      show.spent = { from: W([cx, cy, 0.16]), t: (k - 0.25) * 4 };
    },
  };
}

/** 管匣（逐發，feed 見 Weapon）：槍口朝上斜在身前，左手在腰側和裝彈口之間來回，一趟一發 */
function feedRound(k, { H, W, feed }) {
  const push = bump(k, 0.72, 0.12), first = !feed || feed.first, last = !feed || feed.last;
  return {
    pos: [0.3, Y(0.9) + 0.04 * push, 0.28], rot: [-0.42 - 0.1 * push, -1.05, -0.35],
    body: [0.08 + 0.05 * push, track(k, [[0.05, 0.15], [0.35, -0.32], [0.72, 0.15], [1, 0.15]]), 0, 0.03],
    look: [0.25, -0.15],
    act(show) {
      const home = W(H.grip.l), gate = W([-0.03, -0.12, 0.22]), under = W([-0.05, -0.32, 0.14]);
      show.l = { p: track(k, [[0.02, first ? home : gate], [0.35, POUCH], [0.6, under], [0.72, gate], [0.8, gate], [0.98, last ? home : gate]]), w: 1, onWeapon: k > 0.5 };
      show.held = k > 0.35 && k < 0.73;
    },
  };
}

const RELOADS = { muzzle, break: breakOpen, clip, crank, magazine, topLoad, pull, cylinder, feed: feedRound };
export const reloadStyle = (H) => H.reload ?? (H.muzzle ? 'muzzle' : null);

/** 換彈動作。w 是蓋過平常拿法的程度；逐發裝填的中間幾發不把槍放回去。沒有動作的武器回傳 null */
export function reloadPose(k, ctx) {
  const style = RELOADS[reloadStyle(ctx.H)], { feed } = ctx;
  if (!style) return null;
  const w = (feed && !feed.first ? 1 : smooth(seg(k, 0, 0.1))) * (feed && !feed.last ? 1 : 1 - smooth(seg(k, 0.88, 1)));
  return { w, ...style(k, ctx) };
}

// =========================================================
//  每發之間：拉栓（右手開栓再推回）、上弦（左手把弦拉回扣上）
// =========================================================
export const winchAngle = (k) => Math.PI * 2 * smooth(seg(k, 0.2, 0.78));

const CYCLES = {
  bolt(k, { H, W, on, joints }) {
    const back = track(k, [[0.28, 0], [0.46, 1], [0.52, 1], [0.68, 0]]);
    return {
      pos: [0.2, Y(0.92), 0.04 - 0.05 * back], rot: [0.04 - 0.1 * back, -0.1 * back, 0.2],
      body: [0, 0.12 * back, 0, 0],
      act(show) {
        setBolt(joints, track(k, [[0.18, 0], [0.28, 1], [0.68, 1], [0.78, 0]]), back);
        const home = W(H.grip.r), knob = on('bolt', BOLT_KNOB);
        show.r = { p: track(k, [[0, home], [0.18, knob], [0.78, knob], [0.95, home]]), w: 1, onWeapon: true };
      },
    };
  },
  // 連弩：左手把拉桿往前推到底再扳回來（上弦＋下一支矢落進弩槽）
  lever(k, { H, W, joints }) {
    const a = LEVER_PUSH * Math.sin(seg(k, 0.18, 0.78) * Math.PI);
    return {
      pos: [0.2, Y(0.84), 0.1], rot: [0.1, 0, 0],
      act(show) {
        const home = W(H.grip.l), handle = W(leverHandle(a));
        show.l = { p: track(k, [[0, home], [0.18, handle], [0.78, handle], [0.95, home]]), w: 1, onWeapon: true };
        show.lever = a;
        drawString(joints, 1 - a / LEVER_PUSH);
      },
    };
  },
  winch(k, { H, W, joints }) {
    return {
      pos: [0.19, Y(0.72), 0.27], rot: [0.36, 0, 0],
      act(show) {
        const [, y, z] = H.crank.center, home = W(H.grip.l), a = winchAngle(k);
        const handle = W([-0.173, y + H.crank.radius * Math.cos(a), z + H.crank.radius * Math.sin(a)]);
        show.l = { p: track(k, [[0.02, home], [0.2, handle], [0.78, handle], [0.96, home]]), w: 1, onWeapon: true };
        drawString(joints, track(k, [[0.2, 0], [0.78, 1]]));
      },
    };
  },
  string(k, { H, W, joints }) {
    const d = track(k, [[0.22, 0], [0.62, 1]]);
    return {
      pos: [0.18, Y(0.76), 0.2], rot: [0.45, -0.15, 0], body: [0.12 * (1 - d), 0.1 * d, 0, 0],
      act(show) {
        const s = joints.string?.[0].node.userData ?? { y: 0.12, tip: 0.6, reach: -0.3 };
        drawString(joints, d);
        showQuarrel(joints, k > 0.68);
        const home = H.grip.l ? W(H.grip.l) : SIDE, cord = W([0, s.y + 0.03, s.tip + s.reach * d]); // 單手弩的左手平常垂在身側
        show.l = { p: track(k, [[0.02, home], [0.2, cord], [0.66, cord], [0.92, home]]), w: 1, onWeapon: true };
      },
    };
  },
};
/** 沒有拉栓動作的槍排除啞火：槍收近放低，右手往後扳兩下擊錘 */
function cockHammer(k, { H, W }) {
  const pull = bump(k, 0.35, 0.14) + bump(k, 0.72, 0.14);
  return {
    pos: [0.22, Y(0.86), 0.08 - 0.03 * pull], rot: [0.12 - 0.12 * pull, -0.25, 0.3],
    body: [0.06, 0.1, 0, 0],
    act(show) {
      const home = W(H.grip.r), [x, y, z] = H.grip.r, hammer = W([x + 0.03, y + 0.16, z + 0.1 - 0.12 * pull]);
      show.r = { p: track(k, [[0, home], [0.16, hammer], [0.86, hammer], [0.98, home]]), w: 1, onWeapon: true };
    },
  };
}
/** 排除啞火、卡弦：有拉栓、上弦動作的武器照做一次，沒有的用這裡的 */
const CLEARS = { gun: cockHammer, xbow: CYCLES.string };

/** clear：排除中的武器種類（gun／xbow），平常的拉栓不填 */
export function cyclePose(k, ctx, clear = null) {
  const style = CYCLES[ctx.H.cycle] ?? CLEARS[clear];
  return style ? { w: smooth(seg(k, 0, 0.15)) * (1 - smooth(seg(k, 0.85, 1))), ...style(k, ctx) } : null;
}

// =========================================================
//  手上的彈藥、彈出的空殼、通條。尺寸刻意放大，俯視才看得到
// =========================================================
const brass = () => mat('loadBrass', 0xe0ab3e, { r: 0.4, m: 0.35 });
const shellRed = () => mat('loadShell', 0xc23a2c, { r: 0.7 });
const paper = () => mat('loadPaper', 0xf0e2bd, { r: 0.9 });
const shaft = () => mat('arrowShaft', 0xd8b878);
/** 沿 z 軸的圓柱 */
const stick = (r, len, m, x = 0, y = 0, z = 0) => part(cyl(r, r, len, 8), m, x, y, z, Math.PI / 2);
const pair = (dx, dy, shell = shellRed()) => [-1, 1].flatMap((s) => [stick(0.042, 0.13, shell, s * dx, s * dy, 0.13), stick(0.046, 0.05, brass(), s * dx, s * dy, 0.05)]);
const HELD = {
  muzzle: () => [stick(0.04, 0.19, paper(), 0, 0.02, -0.12), stick(0.043, 0.03, shellRed(), 0, 0.02, -0.15)],
  break: (H) => (H.breech[3] ? pair(0, 0.045, brass()) : pair(0.052, 0)),
  clip: () => [part(boxG(0.03, 0.03, 0.24), mat('loadIron', 0x3a3e46, { r: 0.5, m: 0.3 }), 0, -0.02, 0),
    ...[-2, -1, 0, 1, 2].map((i) => part(cyl(0.018, 0.024, 0.17, 7), brass(), 0, -0.1, i * 0.046))],
  crank: () => [-1, 0, 1].flatMap((i) => [stick(0.015, 0.46, shaft(), i * 0.045, 0, 0.08), part(boxG(0.05, 0.012, 0.1), shellRed(), i * 0.045, 0.015, -0.11),
    part(cyl(0, 0.03, 0.08, 6), mat('arrowTip', 0x9aa0a8, { r: 0.4, m: 0.5 }), i * 0.045, 0, 0.34, Math.PI / 2)]),
  pull: () => [stick(0.017, 0.3, shaft(), 0, 0, 0.05), part(boxG(0.06, 0.014, 0.09), shellRed(), 0, 0.012, -0.07),
    part(cyl(0, 0.032, 0.08, 6), mat('arrowTip', 0x9aa0a8, { r: 0.4, m: 0.5 }), 0, 0, 0.23, Math.PI / 2)],
  cylinder: () => [part(torus(0.066, 0.014, 6, 14), mat('loadIron', 0x3a3e46, { r: 0.5, m: 0.3 }), 0, 0, 0.08),
    ...Array.from({ length: 6 }, (_, i) => stick(0.026, 0.14, brass(), Math.cos(i * Math.PI / 3) * 0.066, Math.sin(i * Math.PI / 3) * 0.066, 0.13))],
  feed: () => [stick(0.034, 0.15, brass(), 0, 0.03, 0.12), part(cyl(0.012, 0.034, 0.05, 8), mat('loadLead', 0x8a8f98, { r: 0.5, m: 0.3 }), 0, 0.03, 0.22, Math.PI / 2)],
};
HELD.topLoad = HELD.crank;
const SPENT = { break: 2, cylinder: 6 };

/** 依武器的裝填方式準備道具：held 拿在左手，spent 是飛出去的空殼。平常都藏著 */
export function makeReloadProps(u) {
  const style = reloadStyle(u.hold), held = new THREE.Group(), spent = new THREE.Group();
  for (const o of HELD[style]?.(u.hold) ?? []) held.add(o);
  for (let i = 0; i < (SPENT[style] ?? 0); i++) spent.add(style === 'break' ? stick(0.044, 0.15, u.hold.breech[3] ? brass() : shellRed()) : stick(0.024, 0.12, brass()));
  held.visible = spent.visible = false;
  return { held, spent };
}

/** 顯示這一刻的道具；show 是 act() 填好的結果，不填就全部收起來 */
export function showReloadProps(u, show = {}) {
  if (u.reloadProps) {
    const { held, spent } = u.reloadProps;
    held.visible = !!show.held;
    held.rotation.x = show.heldTilt ?? 0;
    const t = show.spent?.t ?? -1;
    spent.visible = t > 0 && t < 0.55 && spent.children.length > 0;
    if (spent.visible) {
      spent.position.copy(show.spent.from);
      spent.children.forEach((o, i) => {
        // 雙管的空殼往後上方彈出，轉輪的六發散著往下掉
        const n = spent.children.length, a = i * 2.4, many = n > 2;
        const vx = many ? Math.cos(a) * 0.5 - 0.3 : (i ? 0.5 : -1), vy = many ? 0.3 : 2.9, vz = many ? Math.sin(a) * 0.4 : -0.7;
        o.position.set(vx * t, vy * t - 6 * t * t, vz * t);
        o.rotation.set(Math.PI / 2 + (9 + i) * t, 0, (5 - i * 2) * t);
      });
    }
  }
  u.ramrod.visible = !!show.ramrod;
  if (show.ramrod) u.ramrod.scale.y = show.ramrod;
}
