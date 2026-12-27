import * as THREE from 'three';
import { poseChibi, poseChibiFeet, updateChibiProps } from './chibi.js';
import { CENTER_Y, HEAD_Y, Y } from './chibiParts.js';

/**
 * 倒下動作與倒地姿勢：像玩具兵失去平衡，輕輕彈一下後安靜躺著，不流血、不抽搐。
 *
 * pickFall() 依受擊方式選動作，makeFall() 抽一次姿勢，poseFall() 擺出某個時間的樣子（超過 duration 就是倒地姿勢）。
 * 每個動作是一串影格 [結束秒數, 緩動, 變動的欄位]，沒寫的欄位維持前一格的值：
 *  dir     往哪個方向倒（弧度，相對面向；0 往前、π 往後），整段固定
 *  tilt    倒下的角度（π/2 = 躺平）；spin 繞身體長軸轉；whirl 整個人原地轉
 *  travel  身體中心往 dir 移動幾公尺；hop 離地高度
 *  bend / side   上半身前彎、側彎；nod / turn / lean   低頭、轉頭、歪頭
 *  arm     手離開武器、放到 handR / handL 的程度（inner 座標）；flat 手貼到地面的程度
 *  drop    武器離手、平放到右手邊的程度
 *  footR / footL   [x, 世界高度, z, 腳尖仰角]
 * fly（擊飛才有）：{ land 落地秒數, stop 停下秒數, dist 總距離 }，由它決定 tilt 與 travel，影格裡不用寫
 * 身體高度不用寫：poseFall 依身體各部位最低點貼地。
 */
const PI = Math.PI, FLAT = PI / 2 - 0.04;
const EASE = { in: (k) => k * k, out: (k) => 1 - (1 - k) ** 2, smooth: (k) => k * k * (3 - 2 * k) };
const STAND = {
  tilt: 0, spin: 0, whirl: 0, travel: 0, hop: 0, bend: 0, side: 0, nod: 0, turn: 0, lean: 0,
  arm: 0, flat: 0, drop: 0,
  handR: [0.4, Y(0.75), 0.1], handL: [-0.4, Y(0.75), 0.1],
  footR: [0.13, 0.075, 0.03, 0], footL: [-0.13, 0.075, 0.03, 0],
};

/** 落地後輕彈一下，最後停在 rest */
const settle = (at, rest, hop = 0.05) => [
  [at + 0.09, 'out', { hop, nod: (rest.nod ?? 0) + 0.1 }],
  [at + 0.2, 'in', { hop: 0, drop: 1, ...rest }],
];

/** r(a, b)：a～b 的亂數；s：左右（±1）；push：被推往的方向（見 pickFall） */
const CLIPS = {
  back: (r, s) => ({
    dir: PI + r(-0.35, 0.35),
    keys: [
      [0.14, 'out', { tilt: 0.14, bend: -0.12, nod: -0.2, arm: 0.35, handR: [0.42, Y(1), 0.2], handL: [-0.42, Y(1), 0.2] }],
      [0.48, 'in', {
        tilt: FLAT, travel: 0.3, spin: r(-0.3, 0.3), bend: 0, arm: 1, flat: 1, drop: 0.85, ...spread(r),
        footR: [r(0.13, 0.24), 0.1, 0.03, -0.3], footL: [r(-0.24, -0.13), 0.1, 0.03, -0.3],
      }],
      ...settle(0.48, { nod: r(0, 0.12), turn: s * r(0.1, 0.7) }),
    ],
  }),
  front: (r, s) => ({
    dir: r(-0.35, 0.35),
    keys: [
      [0.16, 'out', { tilt: 0.16, bend: 0.22, nod: 0.2, arm: 0.4, handR: [0.36, Y(0.9), 0.35], handL: [-0.36, Y(0.9), 0.35] }],
      [0.5, 'in', {
        tilt: FLAT, travel: 0.3, spin: r(-0.2, 0.2), bend: 0, nod: -0.1, turn: s * r(0.9, 1.25), arm: 1, flat: 1, drop: 0.85,
        handR: [r(0.42, 0.52), Y(r(0.6, 1.2)), 0.15], handL: [r(-0.52, -0.4), Y(r(0.5, 1.25)), 0.15],
        footR: [r(0.13, 0.22), 0.06, -0.02, 0.9], footL: [r(-0.22, -0.13), 0.06, -0.02, 0.9],
      }],
      ...settle(0.5, { nod: -0.05 }, 0.04),
    ],
  }),
  side: (r, s) => ({
    dir: s * PI / 2,
    keys: [
      [0.2, 'out', { whirl: -s * r(0.3, 0.6), tilt: 0.14, side: -s * 0.1, arm: 0.4 }],
      [0.6, 'in', { whirl: -s * r(0.8, 1.4), tilt: FLAT, travel: 0.25, ...curled(r, s), arm: 1, flat: 1, drop: 0.85 }],
      ...settle(0.6, { nod: r(0.1, 0.3) }),
    ],
  }),
  kneel: (r, s) => {
    const onSide = r(0, 1) < 0.5;
    return {
      dir: onSide ? s * PI / 2 : r(-0.3, 0.3),
      keys: [
        [0.28, 'in', {
          bend: 0.12, nod: 0.25, arm: 0.6, handR: [0.36, Y(0.5), 0.16], handL: [-0.36, Y(0.5), 0.16],
          footR: [0.14, 0.2, -0.26, 0.9], footL: [-0.14, 0.2, -0.26, 0.9],
        }],
        [0.36, 'out', { hop: 0.02, bend: 0.2, nod: 0.42 }],
        [0.56, 'in', { hop: 0, arm: 0.8, drop: 0.15 }],
        [0.94, 'in', {
          tilt: FLAT, travel: 0.28, bend: 0.05, arm: 1, flat: 1, drop: 0.85,
          ...(onSide ? curled(r, s) : {
            nod: -0.1, turn: s * r(0.9, 1.25), handR: [r(0.42, 0.5), Y(r(0.4, 0.9)), 0.15], handL: [r(-0.5, -0.4), Y(r(0.4, 1.1)), 0.15],
            footR: [0.15, 0.06, -0.02, 0.9], footL: [-0.15, 0.06, -0.02, 0.9],
          }),
        }],
        ...settle(0.94, {}, 0.025),
      ],
    };
  },
  sit: (r, s) => ({
    dir: PI,
    sits: true,
    keys: [
      [0.12, 'out', { tilt: 0.08, arm: 0.4, nod: -0.12 }],
      [0.34, 'in', {
        tilt: 0.12, arm: 1, flat: 0.7, drop: 0.7, handR: [r(0.4, 0.48), Y(0.2), r(-0.05, 0.2)], handL: [r(-0.48, -0.4), Y(0.2), r(-0.05, 0.2)],
        footR: [r(0.14, 0.22), 0.24, r(0.34, 0.42), -1], footL: [r(-0.22, -0.14), 0.24, r(0.34, 0.42), -1],
      }],
      [0.43, 'out', { hop: 0.05 }],
      [0.52, 'in', { hop: 0, flat: 1, drop: 1 }],
      [0.95, 'smooth', { tilt: 0.04, bend: r(0.16, 0.26), side: s * r(0.03, 0.12), nod: r(0.42, 0.58), lean: s * r(0.05, 0.25) }],
    ],
  }),
  tumble: (r, s) => ({
    dir: PI + r(-0.3, 0.3),
    keys: [
      [0.12, 'out', {
        tilt: 0.35, hop: 0.06, travel: 0.12, arm: 0.6, nod: 0.3, bend: 0.2, handR: [0.34, Y(0.7), 0.25], handL: [-0.34, Y(0.7), 0.25],
        footR: [0.13, 0.16, 0.2, -0.6], footL: [-0.13, 0.16, 0.2, -0.6],
      }],
      [0.62, 'smooth', { tilt: 2 * PI + 0.7, travel: 0.72, hop: 0.03, arm: 1, drop: 0.7 }],
      [0.78, 'in', {
        tilt: 2 * PI + FLAT, travel: 0.85, hop: 0, bend: 0, flat: 1, ...spread(r),
        footR: [r(0.14, 0.26), 0.1, 0.03, -0.3], footL: [r(-0.26, -0.14), 0.1, 0.03, -0.3],
      }],
      ...settle(0.78, { nod: r(0, 0.1), turn: s * r(0.1, 0.7) }),
    ],
  }),
};
/**
 * 擊飛倒：被推離地面，手腳落在身體後頭，落地彈一下再滑一小段。
 * 永遠沿著 push 飛；從背後中彈時往前飛、趴著落地，其他方向會轉身面對來處、仰躺落地
 */
CLIPS.blown = (r, s, push) => {
  const prone = Math.cos(push) > 0.4, f = prone ? -1 : 1;
  const whirl = Math.atan2(Math.sin(prone ? push : push - PI), Math.cos(prone ? push : push - PI));
  const height = r(0.26, 0.38);
  return {
    dir: prone ? 0 : PI,
    fly: { land: 0.42, stop: 0.85, dist: r(1.3, 1.8) },
    keys: [
      [0.07, 'out', {
        hop: height * 0.5, whirl: whirl * 0.5, bend: 0.3 * f, nod: 0.3 * f, arm: 0.6,
        handR: [0.36, Y(0.85), 0.4 * f], handL: [-0.36, Y(0.85), 0.4 * f],
        footR: [0.14, 0.14, 0.2 * f, -0.5 * f], footL: [-0.14, 0.2, 0.26 * f, -0.5 * f],
      }],
      [0.2, 'out', { hop: height, whirl, arm: 0.9, drop: 0.2 }],
      [0.42, 'in', {
        hop: 0, bend: 0, spin: r(-0.25, 0.25), arm: 1, flat: 0.8, drop: 0.7,
        ...(prone ? {
          nod: -0.1, turn: s * r(0.9, 1.25), handR: [r(0.42, 0.52), Y(r(0.9, 1.25)), 0.15], handL: [r(-0.52, -0.4), Y(r(0.9, 1.25)), 0.15],
          footR: [r(0.13, 0.22), 0.06, -0.02, 0.9], footL: [r(-0.22, -0.13), 0.06, -0.02, 0.9],
        } : {
          nod: 0, ...spread(r), footR: [r(0.14, 0.26), 0.1, 0.03, -0.3], footL: [r(-0.26, -0.14), 0.1, 0.03, -0.3],
        }),
      }],
      [0.51, 'out', { hop: 0.09 }],
      [0.61, 'in', { hop: 0, flat: 1, drop: 0.9 }],
      [0.85, 'out', prone ? { drop: 1 } : { drop: 1, nod: r(0, 0.12), turn: s * r(0.1, 0.7) }],
    ],
  };
};
/** 仰躺：雙手攤開，高低各自不同 */
function spread(r) {
  return { handR: [r(0.42, 0.56), Y(r(0.4, 1)), -0.1], handL: [r(-0.56, -0.42), Y(r(0.4, 1.1)), -0.1] };
}
/** 側躺：身體微彎，下面的手往前伸，上面的手垂在胸前。s 是朝下的那一側 */
function curled(r, s) {
  const low = [s * 0.2, Y(r(0.85, 1.05)), r(0.42, 0.52)], high = [-s * 0.05, Y(r(0.45, 0.7)), r(0.36, 0.46)];
  const front = [0.1, r(0.1, 0.2), r(0.12, 0.24), -0.1], rear = [0.1, 0.075, r(-0.1, 0.03), 0.2];
  const [right, left] = s > 0 ? [front, rear] : [rear, front];
  return {
    spin: r(-0.25, 0.25), bend: r(0.08, 0.2), side: 0, nod: r(0.1, 0.3),
    handR: s > 0 ? low : high, handL: s > 0 ? high : low,
    footR: right, footL: [-left[0], ...left.slice(1)],
  };
}

export const FALLS = { back: '後仰倒', front: '前撲倒', side: '側倒', kneel: '跪下再倒', sit: '坐倒', tumble: '翻滾倒', blown: '擊飛倒' };
const SIT_CHANCE = 0.07;
const BLOWN_CHANCE = 0.75; // 輕裝被遠程武器擊倒時擊飛的機率
const TEMPO = 1.5;      // 整體播放速度，影格的秒數是 1 倍速時的值
const BOSS_TEMPO = 0.7; // Boss 再乘上這個倍率，倒得比較慢

/**
 * 選倒下動作。cause：'shot' 射擊、'melee' 近戰、'dot' 持續傷害、'blast' 爆炸與重擊；
 * push：被推往的方向（弧度，相對面向；0 往前、π 往後）；light：輕裝或沒穿胸甲（data/armor.js 的 isLightArmor）。
 * 回傳 { kind, side, push }，直接交給 makeFall
 */
export function pickFall({ cause = 'shot', push = PI, light = false, boss = false, random = Math.random }) {
  const side = Math.sin(push) >= 0 ? 1 : -1;
  if (boss) return { kind: 'kneel', side };
  if (cause === 'shot' && light && random() < BLOWN_CHANCE) return { kind: 'blown', side, push };
  if (random() < SIT_CHANCE) return { kind: 'sit', side };
  if (cause === 'blast') return { kind: 'tumble', side };
  if (cause === 'dot') return { kind: 'kneel', side };
  if (cause === 'melee' && random() < 0.6) return { kind: 'kneel', side };
  const forward = Math.cos(push);
  const aimed = forward > 0.6 ? 'front' : forward < -0.6 ? 'back' : 'side';
  return { kind: random() < 0.15 ? 'side' : aimed, side };
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3(), _w = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0);
const BODY_MID = 0.62; // 身體中心高度，倒下時水平位置以這裡為準

/**
 * 抽一次倒下姿勢。origin 是腳底位置，yaw 是面向；random 可換成固定亂數。
 * room(方向, 距離) 回傳實際能移動的 { travel, y 落地高度 }，沒給就不限制。結果的 landing 是身體落地的位置。
 * 會把角色擺成最後的姿勢來計算武器落點，同一幀要再呼叫 poseFall()。
 */
export function makeFall(char, { kind, side = null, push = PI, origin, yaw, boss = false, room = null, random = Math.random }) {
  const r = (a, b) => a + (b - a) * random();
  const s = side ?? (random() < 0.5 ? -1 : 1);
  const clip = CLIPS[kind](r, s, push);
  const frames = [[0, 'in', STAND]];
  for (const [t, ease, change] of clip.keys) frames.push([t, ease, { ...frames.at(-1)[2], ...change }]);
  const tempo = TEMPO * (boss ? BOSS_TEMPO : 1);
  const fall = { kind, dir: clip.dir, fly: clip.fly, frames, tempo, duration: frames.at(-1)[0] / tempo, origin: origin.clone(), yaw, sits: !!clip.sits,
    reach: 1, landing: origin.clone(), weapon: null, weaponAngle: r(0.15, 0.5) };
  const end = frames.at(-1)[2], heading = yaw + end.whirl + clip.dir;
  fall.distance = clip.fly?.dist ?? end.travel;
  if (fall.distance) {
    const { travel, y } = room?.(heading, fall.distance) ?? { travel: fall.distance, y: origin.y };
    fall.reach = travel / fall.distance;
    // 空間不夠、身體往回讓的時候，搜索點留在原地
    if (travel > 0) fall.landing.set(origin.x + Math.sin(heading) * travel, y, origin.z + Math.cos(heading) * travel);
  }
  refitWeapon(char, fall);
  return fall;
}

/** 依目前手上的武器重算落點（屍體的武器被換掉時）。之後要再呼叫 poseFall() */
export function refitWeapon(char, fall) {
  fall.weapon = null;
  if (!char.userData.weaponMesh) return;
  poseFall(char, fall, fall.duration);
  fall.weapon = restWeapon(char, fall);
}

/** 武器平放在右手邊的位置與方向（char 上一層的座標） */
function restWeapon(char, fall) {
  const u = char.userData, { sits, weaponAngle: angle } = fall;
  const hand = u.hands.r.position.clone().applyMatrix4(u.inner.matrix).applyMatrix4(char.matrix);
  // 沿著身體擺，手在頭側就指向腳，手在腰側就指向頭，再往外偏一點避開身體
  const axis = sits ? new THREE.Vector3(Math.sin(fall.yaw), 0, Math.cos(fall.yaw)) : _v.set(0, 1, 0).applyQuaternion(char.quaternion).setY(0).normalize().clone();
  const out = hand.clone().sub(_v.set(0, BODY_MID, 0).applyMatrix4(char.matrix)).setY(0);
  const along = out.dot(axis);
  out.addScaledVector(axis, -along).normalize();
  if (!sits && along > 0.15) axis.negate();
  const forward = axis.multiplyScalar(Math.cos(angle)).addScaledVector(out, Math.sin(angle));
  const box = weaponBox(u);
  const upright = box.max.x - box.min.x > box.max.y - box.min.y; // 弩臂是橫的，正放；其他武器側放
  const quat = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(forward.x, forward.z));
  if (!upright) quat.multiply(_q.setFromAxisAngle(new THREE.Vector3(0, 0, 1), PI / 2));
  hand.y = fall.landing.y + 0.01 - (upright ? box.min.y : box.min.x);
  return { pos: hand, quat };
}

/** 武器在 pivot 座標的範圍；合併過的角色，零件存在 userData.merge 裡 */
function weaponBox(u) {
  const box = new THREE.Box3(), part = new THREE.Box3(), inverse = new THREE.Matrix4(), m = new THREE.Matrix4();
  const add = (mesh, matrix) => {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    box.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(matrix));
  };
  u.pivot.updateWorldMatrix(true, true);
  inverse.copy(u.pivot.matrixWorld).invert();
  // 只算看得見的零件：有些武器藏著平常不顯示的槍口火光與彈道
  u.weaponMesh.traverseVisible((o) => { if (o.isMesh) add(o, m.multiplyMatrices(inverse, o.matrixWorld)); });
  for (const { mesh, bone, offset } of u.merge?.detached ?? []) {
    if (!mesh.visible) continue;
    if (bone === u.pivot) add(mesh, offset);
    else if (bone.userData.joint) add(mesh, m.multiplyMatrices(inverse, bone.matrixWorld).multiply(offset)); // 武器的活動零件
  }
  return box;
}

function frameAt(frames, time) {
  let i = 1;
  while (i < frames.length - 1 && time > frames[i][0]) i++;
  const [from, , a] = frames[i - 1], [to, ease, b] = frames[i];
  const k = EASE[ease](Math.max(0, Math.min(1, (time - from) / (to - from))));
  const mix = (x, y) => x + (y - x) * k;
  return Object.fromEntries(Object.keys(STAND).map((key) => [key, Array.isArray(a[key]) ? a[key].map((x, n) => mix(x, b[key][n])) : mix(a[key], b[key])]));
}

/** 貼地用的圓球：[掛在哪, 位置, 半徑] */
function supports(u) {
  const list = [
    [u.inner, [0, HEAD_Y, 0], 0.31],
    [u.inner, [0, Y(0.69), 0], 0.25], [u.inner, [0, Y(0.41), 0], 0.25],
    ...u.boots.map((boot) => [u.feet, boot.position.toArray(), 0.07]),
  ];
  if (u.packMesh) list.push([u.inner, u.packMesh.position.toArray(), 0.16]);
  return list;
}

/**
 * 擺出倒下 time 秒後的姿勢。state 是倒下那一刻的 poseChibi 狀態。
 * 會改 char 的位置與旋轉；要站起來時由呼叫端重設，並呼叫 closeEyes(char, 0)。
 */
export function poseFall(char, fall, time, state = {}) {
  const u = char.userData;
  const f = frameAt(fall.frames, time * fall.tempo);
  if (fall.fly) {
    // 一開始最快，之後平順減速，不受影格切換影響
    const { land, stop, dist } = fall.fly, t = time * fall.tempo;
    f.tilt = FLAT * Math.min(1, t / land);
    f.travel = dist * EASE.out(Math.min(1, t / stop));
  }
  poseChibiFeet(char);
  poseChibi(char, state);
  updateChibiProps(char, {});

  // 地面高度隨移動距離過渡到落地處
  const travel = f.travel * fall.reach;
  const floor = fall.origin.y + (fall.landing.y - fall.origin.y) * (fall.distance ? Math.min(1, f.travel / fall.distance) : 0);

  // ---- 身體 ----
  u.inner.rotation.set(f.bend, 0, f.side);
  u.head.rotation.set(f.nod, f.turn, f.lean, 'YXZ');
  u.boots.forEach((boot, i) => {
    const [x, y, z, pitch] = i ? f.footR : f.footL;
    boot.position.set(x, Y(y), z);
    boot.rotation.set(pitch, 0, 0);
  });
  // 往 dir 倒下 tilt，再繞身體長軸轉 spin
  char.quaternion.setFromAxisAngle(UP, fall.yaw + f.whirl + fall.dir)
    .multiply(_q.setFromAxisAngle(RIGHT, f.tilt))
    .multiply(_q.setFromAxisAngle(UP, f.spin - fall.dir));
  const heading = fall.yaw + f.whirl + fall.dir;
  _v.set(0, BODY_MID, 0).applyQuaternion(char.quaternion);
  char.position.set(fall.origin.x + Math.sin(heading) * travel - _v.x, 0, fall.origin.z + Math.cos(heading) * travel - _v.z);
  u.inner.updateMatrix();
  let low = Infinity;
  for (const [holder, at, radius] of supports(u)) {
    _v.fromArray(at);
    if (holder === u.inner) _v.applyMatrix4(u.inner.matrix); else _v.y += CENTER_Y;
    low = Math.min(low, _v.applyQuaternion(char.quaternion).y - radius);
  }
  char.position.y = floor - low + f.hop;
  char.updateMatrix();

  // ---- 雙手：離開武器，落到身旁的地面 ----
  _q.copy(char.quaternion).multiply(u.inner.quaternion).invert();
  for (const [side, rest] of [['r', f.handR], ['l', f.handL]]) {
    const hand = u.hands[side];
    hand.position.lerp(_v.fromArray(rest), f.arm);
    hand.quaternion.slerp(_q2.identity(), f.arm);
    _w.copy(hand.position).applyMatrix4(u.inner.matrix).applyMatrix4(char.matrix);
    const ground = floor + 0.085;
    const y = Math.max(ground, _w.y + (ground - _w.y) * f.flat);
    hand.position.add(_v.set(0, y - _w.y, 0).applyQuaternion(_q));
  }

  // ---- 武器：從手上平放到地上 ----
  if (fall.weapon && f.drop > 0) {
    const k = f.drop;
    _w.copy(u.pivot.position).applyMatrix4(u.inner.matrix).applyMatrix4(char.matrix).lerp(fall.weapon.pos, k);
    _w.y = Math.max(_w.y, fall.weapon.pos.y);
    u.pivot.position.copy(_w.sub(char.position).applyQuaternion(_q2.copy(char.quaternion).invert())
      .sub(u.inner.position).applyQuaternion(_q2.copy(u.inner.quaternion).invert()));
    _q2.copy(_q).invert().multiply(u.pivot.quaternion).slerp(fall.weapon.quat, k);
    u.pivot.quaternion.copy(_q).multiply(_q2);
  }
  closeEyes(char, EASE.smooth(Math.min(1, time / fall.duration)));
}

/** 閉眼程度 0～1（像睡著）。合併過的角色眼睛已經併進網格，不會變 */
export function closeEyes(char, k) {
  for (const eye of char.userData.faceParts.slice(1, 3)) eye.scale.y = 1.35 - 1.1 * k;
}
