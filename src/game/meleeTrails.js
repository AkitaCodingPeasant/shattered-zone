import * as THREE from 'three';

/**
 * 近戰刀光的形狀與動態，由 Effects.slash() 使用。只影響畫面，判定範圍看 raid.meleeStrike()。
 *  arc    橫斬：腰部高度的弧形，從起手側掃到另一側
 *  chop   下劈：從頭頂斜劈到身前地面
 *  thrust 突刺：往前射出的尖銳光束
 *  ground 重劈落地：貼地往外推開的弧形波，寬度就是這一招的扇形
 * 刀光的外緣就是招式的距離。每道是一條帶子，每幀重寫頂點，所有招式共用同一組網格。
 *
 * sweep 掃過的秒數、fade 每一處亮起後幾秒淡掉、thick 最寬處占距離的比例、opacity 濃度
 */
export const TRAILS = {
  arc: { sweep: 0.08, fade: 0.17, thick: 0.42, opacity: 0.95 },
  chop: { sweep: 0.09, fade: 0.22, thick: 0.4, opacity: 1 },
  thrust: { sweep: 0.06, fade: 0.17, thick: 0, opacity: 1 },
  ground: { sweep: 0.16, fade: 0.2, thick: 0.28, opacity: 0.7 },
};
const HEAVY_FADE = 1.35;    // 重擊停留久一點
const CHOP_ARC = 1.25;      // 重擊的扇形比這窄就是往下劈，較寬的是橫掃
const EDGE_GLOW = 1.5;      // 刃口比白色再亮一點
const COLS = 33, ROWS = 4;  // 沿著刀光的格數；橫向四排：外緣、亮芯、刀身、內緣
const ARC_ROWS = [0, 0.1, 0.4, 1], ARC_ALPHA = [0.35, 1, 0.5, 0];
const LANCE_ROWS = [-1, -0.25, 0.25, 1], LANCE_ALPHA = [0, 1, 1, 0];
const WHITE = new THREE.Color(0xffffff);
const edge = new THREE.Color(), body = new THREE.Color();

/** 招式用哪一種刀光 */
export const trailStyle = (step) => (step.width ? 'thrust' : step.heavy && step.arc < CHOP_ARC ? 'chop' : 'arc');

let windMap;
/** 沿著刀光的細長風痕：橫向濃淡不均，順著揮動方向拉長 */
function windTexture() {
  const w = 64, h = 32, data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = (y + 0.5) / h, a = x / w * Math.PI * 2;
      const lines = 0.5 + 0.3 * Math.sin(v * 41 + Math.sin(a)) + 0.2 * Math.sin(v * 83 + 2 * Math.sin(a + 1));
      data.set([255, 255, 255, 255 * (1 - Math.min(1, v * 2.2) * 0.75 * (1 - lines))], (y * w + x) * 4);
    }
  }
  const map = new THREE.DataTexture(data, w, h);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function makeTrail() {
  const geo = new THREE.BufferGeometry(), uv = [], index = [];
  for (let i = 0; i < COLS; i++) {
    for (let r = 0; r < ROWS; r++) {
      uv.push(i / (COLS - 1), r / (ROWS - 1));
      if (i === COLS - 1 || r === ROWS - 1) continue;
      const a = i * ROWS + r, b = a + ROWS;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COLS * ROWS * 3), 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(COLS * ROWS * 4), 4).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  const mat = new THREE.MeshBasicMaterial({ map: windMap ??= windTexture(), vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const obj = new THREE.Mesh(geo, mat);
  obj.frustumCulled = false; // 頂點每幀都變，不另外算外框
  obj.renderOrder = 5;
  return { obj, mat };
}

export const trailLife = (style, heavy) => TRAILS[style].sweep + TRAILS[style].fade * (heavy ? HEAVY_FADE : 1);

/** 刀光出現時設定一次：顏色與招式大小。side 1 = 從 +x 掃向 -x */
export function startTrail(e, style, step, color, side) {
  Object.assign(e, { style, range: step.range, arc: step.arc ?? 0, width: step.width ?? 0, side, fade: TRAILS[style].fade * (step.heavy ? HEAVY_FADE : 1) });
  body.setHex(color);
  edge.copy(body).lerp(WHITE, 0.8).multiplyScalar(EDGE_GLOW);
  const { color: tint } = e.obj.geometry.attributes, lance = style === 'thrust';
  for (let i = 0; i < COLS; i++) {
    for (let r = 0; r < ROWS; r++) {
      const c = (lance ? r === 1 || r === 2 : r < 2) ? edge : body;
      tint.setXYZ(i * ROWS + r, c.r, c.g, c.b);
    }
  }
}

/** 每幀依經過時間重寫帶子 */
export function updateTrail(e, k) {
  const { style, range, side, fade } = e, { sweep, thick } = TRAILS[style], t = (1 - k) * e.max;
  const { position, color } = e.obj.geometry.attributes;
  const lance = style === 'thrust', ground = style === 'ground';
  const head = Math.min(1, t / sweep), alphas = lance ? LANCE_ALPHA : ARC_ALPHA;
  e.mat.opacity = e.baseOpacity;
  for (let i = 0; i < COLS; i++) {
    // c 是在整道刀光上的位置，x 是在目前已經掃出的部分上的位置（1 = 刀尖）
    const x = i / (COLS - 1), c = ground ? x : x * head;
    const age = ground ? t / (sweep + fade) : Math.max(0, t - c * sweep) / fade;
    const left = Math.max(0, 1 - age);
    const alpha = left ** 1.3;
    // 兩端收尖，靠近刀尖最寬；地面波左右對稱
    const shape = ground ? Math.sin(Math.PI * x) ** 0.6 : lance ? Math.min(x / 0.7, (1 - x) / 0.3) : x ** 0.8 * Math.min(1, (1 - x) * 4) ** 0.8;
    for (let r = 0; r < ROWS; r++) {
      const n = i * ROWS + r;
      if (lance) {
        const half = e.width * 0.6 * shape * (0.25 + 0.75 * left);
        position.setXYZ(n, LANCE_ROWS[r] * half, 0.95, 0.35 + (range - 0.35) * c);
      } else {
        const wide = thick * shape * (0.3 + 0.7 * left);
        if (ground) {
          const out = range * (0.35 + 0.65 * (1 - (1 - Math.min(1, t / sweep)) ** 2)), a = (x - 0.5) * e.arc;
          const d = out * (1 - ARC_ROWS[r] * wide);
          position.setXYZ(n, Math.sin(a) * d, 0.08, Math.cos(a) * d);
        } else if (style === 'chop') {
          // 往持刀側傾斜，從上方的鏡頭才看得到弧面
          const a = 1.45 - 1.8 * c, d = range * (1 - ARC_ROWS[r] * wide), up = Math.sin(a) * d;
          position.setXYZ(n, side * up * 0.6, Math.max(0.1, 0.8 + up * 0.6), Math.cos(a) * d);
        } else {
          const a = side * e.arc * (0.5 - c), d = range * (1 - ARC_ROWS[r] * wide);
          position.setXYZ(n, Math.sin(a) * d, 1.1 - 0.35 * c, Math.cos(a) * d);
        }
      }
      color.setW(n, alpha * alphas[r]);
    }
  }
  position.needsUpdate = color.needsUpdate = true;
}
