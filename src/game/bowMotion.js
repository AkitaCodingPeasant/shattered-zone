import * as THREE from 'three';
import { Y } from './chibiParts.js';
import { BOW_TILT, BOW_X } from './weaponArt.js';

/**
 * 拉弓動作：弓臂往後彎、弓弦拉成 V 字、側身把弦拉到臉頰旁，放箭後弓臂彈回、弦抖動、右手往後甩開。
 * 弓的活動零件在 weaponArt.js 的 bow()：limb 是弓臂（每邊兩節，part 0 靠握把、1 靠弓梢），bowstring 是半段弓弦。
 * 弦長固定，所以拉多遠和弓臂彎多少互相對應：先決定拉距，再求弓臂的角度。
 */
const PULL = 0.46;        // 拉滿時弦中央往後多遠（公尺）
const MAX_BEND = 0.5;     // 每一節最多彎幾弧度（求解範圍）
const RAISE = 0.28;       // 前面這段進度用來舉弓、側身
const FULL = {            // 拉滿時箭的位置（inner 座標）、弓的立起角度、側身角度
  arrow: [0.35, Y(1.0), 0.4], cant: 0.85, turn: 0.55,
};
const LOWER = 7;          // 沒射出去時，每秒放鬆多少進度
const SETTLE = 0.5;       // 放箭後右手回到弦上的秒數

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);
const UP = new THREE.Vector3(0, 1, 0), tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), BOW_TILT);
const _q = new THREE.Quaternion(), _p = new THREE.Vector3();

/** 弓的平面上，把 [x, z] 繞 [px, pz] 往後彎 a 弧度（以右半邊來算） */
function bend([x, z], [px, pz], a) {
  const dx = x - px, dz = z - pz, c = Math.cos(a), s = Math.sin(a);
  return [px + dx * c + dz * s, pz - dx * s + dz * c];
}
/** 每節彎 a 時，弓臂中段與弓梢的位置 */
function limbAt({ root, mid, tip }, a) {
  const m = bend(mid, root, a), t = bend(tip, root, a);
  return { m, t: bend(t, m, a) };
}
/** 弦中央往後拉 pull 公尺時，每節要彎多少 */
function solveBend(shape, pull) {
  if (pull <= 0) return 0;
  const [half, rest] = shape.tip;
  let lo = 0, hi = MAX_BEND;
  for (let i = 0; i < 14; i++) {
    const a = (lo + hi) / 2, [x, z] = limbAt(shape, a).t;
    if (rest - (z - Math.sqrt(Math.max(0, half * half - x * x))) < pull) lo = a; else hi = a;
  }
  return (lo + hi) / 2;
}

/** 弓平面的 [x, z] → 武器座標 */
const place = (node, x, z, angle, y = 0) => {
  node.position.copy(_p.set(x, y, z).applyQuaternion(tilt));
  node.position.x += BOW_X;
  node.quaternion.copy(tilt).multiply(_q.setFromAxisAngle(UP, angle));
};

/** 擺好弓臂與弓弦。pull 是弦中央往後幾公尺，extra 是額外的彎曲（放箭後回彈用），回傳弦中央的 z */
function shapeBow(joints, pull, extra = 0, shake = 0) {
  const limbs = joints.limb ?? [];
  if (!limbs.length) return 0;
  const shape = limbs[0].node.userData, a = solveBend(shape, pull) + extra, { m, t } = limbAt(shape, a);
  const nock = shape.tip[1] - pull + shake;
  for (const { node } of limbs) {
    const { side, part, root } = node.userData, [x, z] = part ? m : root;
    place(node, x * side, z, a * (part + 1) * side);
  }
  for (const { node } of joints.bowstring ?? []) {
    const { side, length, y } = node.userData, dx = -t[0] * side, dz = nock - t[1];
    place(node, t[0] * side, t[1], Math.atan2(dx, dz), y);
    node.scale.z = Math.hypot(dx, dz) / length;
  }
  return nock;
}

/**
 * 每幀更新拉弓的進度。放箭（st.recoil 剛升高，門檻放低是因為幀率低時一幀就會掉很多）立刻彈回，取消則慢慢放鬆。
 * st.draw 沒填代表不是在操作弓，弓立刻回到沒拉的樣子。
 * 回傳 { d 弓目前拉開的程度, k 舉弓側身的程度, since 放箭後幾秒（沒有就是 Infinity） }
 */
export function updateBow(u, st) {
  if (st.draw == null) u.bow = null; // 倒下、展示用的姿勢：直接放鬆
  const s = (u.bow ??= { d: 0, k: 0, time: st.time ?? 0, shot: -Infinity });
  const time = st.time ?? 0, dt = Math.min(0.1, Math.max(0, time - s.time)), draw = clamp01(st.draw ?? 0);
  s.time = time;
  if (draw > 0) {
    s.d = draw;
    s.shot = -Infinity;
  } else if (s.d > 0) {
    if (st.recoil > 0.1) { s.d = 0; s.shot = time; } else s.d = Math.max(0, s.d - LOWER * dt);
  }
  const since = time - s.shot, want = s.d > 0 ? smooth(clamp01(s.d / RAISE)) : since < 0.22 ? 1 : 0;
  // 拉弓時直接照進度舉起來；放箭後停一下再放下
  s.k = s.d > 0 ? Math.max(want, s.k - 4 * dt) : want ? s.k : Math.max(0, s.k - 4 * dt);
  return { d: s.d, k: smooth(s.k), since: since < SETTLE ? since : Infinity };
}

/** 舉弓：把 pivot 的位置與轉角混到拉弓的位置。側身由 inner 轉，pivot 反向轉回來才會一直朝前 */
export function aimBow(bow, pos, rot) {
  const { k } = bow, { arrow, cant } = FULL;
  if (!k) return;
  // 箭在 pivot 的 [BOW_X, 0.03]，弓立起來之後要跟著轉
  const c = Math.cos(cant), s = Math.sin(cant);
  const push = 0.05 * Math.max(0, bow.d - RAISE);
  pos.lerp(_p.set(arrow[0] - (BOW_X * c - 0.03 * s), arrow[1] - (BOW_X * s + 0.03 * c), arrow[2] + push), k);
  rot.x += (0 - rot.x) * k;
  rot.y += (0 - rot.y) * k;
  rot.z += (cant - rot.z) * k;
}
/** 側身的角度與前傾，加在 inner 上 */
export function bowBody(bow) {
  const kick = bow.since < 1 ? Math.exp(-bow.since * 12) : 0;
  return { turn: FULL.turn * bow.k * (0.55 + 0.45 * Math.max(bow.d, kick)), pitch: -0.07 * bow.d * bow.k + 0.05 * kick };
}

/** 弓臂、弦、箭與右手。W 是武器座標 → inner 座標，回傳右手的位置 */
export function poseBow(u, bow, W) {
  const { d, since } = bow, shot = since < 1;
  const back = shot ? -0.05 * Math.exp(-since * 14) * Math.cos(since * 42) : 0;
  const shake = shot ? 0.05 * Math.exp(-since * 11) * Math.cos(since * 75) : 0;
  const nock = shapeBow(u.joints, PULL * d, back, shake);
  const rest = u.joints.limb?.[0].node.userData.tip[1] ?? 0;
  if (u.arrow) {
    u.arrow.visible = d > 0.02;
    u.arrow.position.z = nock;
  }
  let z = nock - 0.02, x = BOW_X, y = 0.03;
  if (shot) {
    // 放開後順勢往後甩，再回到弦上
    const fling = since < 0.09 ? smooth(since / 0.09) : 1 - smooth(clamp01((since - 0.16) / (SETTLE - 0.16)));
    const from = since < 0.09 ? rest - PULL : rest;
    z = from + (rest - PULL - 0.14 - from) * fling;
    x += 0.1 * fling;
    y -= 0.05 * fling;
  }
  return W([x, y, z]);
}
