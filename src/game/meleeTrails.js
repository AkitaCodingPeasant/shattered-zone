import * as THREE from 'three';

/**
 * 近戰刀光的形狀與動態，由 Effects.slash() 使用。只影響畫面，判定範圍看 raid.meleeStrike()。
 *  arc    橫斬：腰部高度的弧形，從起手側掃到另一側
 *  spin   旋斬：繞身體一整圈的弧形，掃得比橫斬久（破陣刻印）
 *  thrust 突刺：往前射出的尖銳光束
 *  ground 下劈落地：貼地往外推開的弧形波，寬度就是這一招的扇形
 *  zone   攻擊範圍：每一招都鋪在地上，淡淡一片、邊緣柔和，看得出大致的扇形或直線就好
 * 下劈（chop）沒有揮動的刀光，只有 zone 和 ground。
 * 刀光的外緣就是招式的距離。每道是一條帶子，每幀重寫頂點，所有招式共用同一組網格。
 *
 * sweep 掃過的秒數、fade 每一處亮起後幾秒淡掉、thick 最寬處占距離的比例、opacity 濃度
 */
export const TRAILS = {
  arc: { sweep: 0.08, fade: 0.17, thick: 0.42, opacity: 0.95 },
  spin: { sweep: 0.2, fade: 0.2, thick: 0.42, opacity: 0.95 },
  thrust: { sweep: 0.06, fade: 0.17, thick: 0, opacity: 1 },
  ground: { sweep: 0.16, fade: 0.2, thick: 0.28, opacity: 0.9 },
  zone: { sweep: 0.08, fade: 0.24, thick: 0, opacity: 0.75 },
};
/** 敵人與 Boss 的刀光顏色 */
export const ENEMY_BLADE = 0xff6060;
/** 連舞補上的斬擊：整道都是藍的，一般刀光是淡藍身、白刃口 */
export const ECHO_BLADE = 0x1f6bff;
const INK = 0x040404;         // 浪人強化後墊在刀光底下的黑色
const INK_FADE = 1.7, INK_THICK = 1.9, INK_REACH = 1.1; // 比亮光晚消失、寬一圈
const INK_DENSE = 2;        // 黑色的濃度倍率，深色地面上才看得出來
const RIM = 0.4;            // 墊了黑色時，亮光只剩這麼寬的刃口，露出黑色刀身
const HEAVY_FADE = 1.35;    // 重擊停留久一點
const CHOP_ARC = 1.25;      // 重擊的扇形比這窄就是往下劈，較寬的是橫掃
const EDGE_GLOW = 1.5;      // 刃口比白色再亮一點
const COLS = 33, ROWS = 4;  // 沿著刀光的格數；橫向四排：外緣、亮芯、刀身、內緣
const ARC_ROWS = [0, 0.1, 0.4, 1], ARC_ALPHA = [0.35, 1, 0.5, 0];
const LANCE_ROWS = [-1, -0.25, 0.25, 1], LANCE_ALPHA = [0, 1, 1, 0];
const ZONE_ROWS = [0, 0.22, 0.5, 1], ZONE_ALPHA = [0, 0.55, 0.35, 0]; // 扇形：由外往內
const LANE_ROWS = [-1.3, -0.5, 0.5, 1.3], LANE_ALPHA = [0, 0.45, 0.45, 0]; // 直線：由左到右
const ZONE_INNER = 0.3;     // 範圍從離身體多遠開始畫；招式有 inner（貼身打不到）就從那裡開始
const WHITE = new THREE.Color(0xffffff);
const edge = new THREE.Color(), body = new THREE.Color();

/** 招式用哪一種刀光。招式資料的 chop 指定為下劈；bash 是盾擊與拳頭，直線的也當成下劈，往前推出一道波 */
export const trailStyle = (step) => (step.chop || (step.bash && step.width) ? 'chop' : step.width ? 'thrust' : step.heavy && step.arc < CHOP_ARC ? 'chop' : 'arc');
/** 招式張開的角度；直線招式換算成末端寬度相同的角度 */
export const spreadOf = (step) => step.arc || 2 * Math.atan(step.width / 2 / step.range);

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

const fadeOf = (style, heavy, ink) => TRAILS[style].fade * (heavy ? HEAVY_FADE : 1) * (ink ? INK_FADE : 1);
export const trailLife = (style, heavy, ink) => TRAILS[style].sweep + fadeOf(style, heavy, ink);

/** 刀光出現時設定一次：顏色與招式大小。side 1 = 從 +x 掃向 -x，ink 畫成黑色，rim 只留細細的刃口（疊在黑色上面） */
export function startTrail(e, style, step, color, side, ink, rim) {
  Object.assign(e, { style, range: step.range * (ink && style !== 'zone' ? INK_REACH : 1), inner: Math.max(ZONE_INNER, step.inner ?? 0), arc: style === 'ground' ? spreadOf(step) : step.arc ?? 0, width: step.width ?? 0, side,
    thick: TRAILS[style].thick * (ink ? INK_THICK : rim ? RIM : 1), slim: rim ? RIM : ink ? 1.3 : 1, dense: ink ? INK_DENSE : 1, fade: fadeOf(style, step.heavy, ink) });
  body.setHex(ink ? INK : color);
  edge.copy(body);
  if (!ink) edge.lerp(WHITE, color === ECHO_BLADE ? 0.15 : 0.8).multiplyScalar(EDGE_GLOW);
  e.slam = trailStyle(step) === 'chop';
  e.obj.renderOrder = style === 'zone' ? 4 : ink ? 5 : 6;
  const { color: tint, uv } = e.obj.geometry.attributes, lance = style === 'thrust';
  for (let i = 0; i < COLS; i++) {
    for (let r = 0; r < ROWS; r++) {
      const c = style !== 'zone' && (lance ? r === 1 || r === 2 : r < 2) ? edge : body;
      tint.setXYZ(i * ROWS + r, c.r, c.g, c.b);
      uv.setY(i * ROWS + r, ink ? 0 : r / (ROWS - 1)); // 黑色不要風痕，否則會被削淡
    }
  }
  uv.needsUpdate = true;
}

/** 攻擊範圍：橫斬跟著刀光掃開，下劈與突刺從身前往外伸 */
function updateZone(e, t) {
  const { range, inner, arc, width, side, fade } = e, { sweep } = TRAILS.zone;
  const { position, color } = e.obj.geometry.attributes;
  const head = Math.min(1, t / sweep), sweeping = !width && !e.slam;
  const reach = sweeping ? range : inner + (range - inner) * head, alphas = width ? LANE_ALPHA : ZONE_ALPHA;
  const alpha = Math.min(1, Math.max(0, 1 - (t - sweep) / fade) * 1.6); // 先停一下再淡掉
  for (let i = 0; i < COLS; i++) {
    const x = i / (COLS - 1), soft = Math.min(1, Math.min(x, 1 - x) * 6); // 頭尾也淡出
    for (let r = 0; r < ROWS; r++) {
      const n = i * ROWS + r;
      if (width) position.setXYZ(n, LANE_ROWS[r] * width / 2, 0.05, inner + (reach - inner) * x);
      else {
        const a = side * arc * (0.5 - (sweeping ? x * head : x)), d = reach - (reach - inner) * ZONE_ROWS[r];
        position.setXYZ(n, Math.sin(a) * d, 0.05, Math.cos(a) * d);
      }
      color.setW(n, alpha * soft * Math.min(1, alphas[r] * e.dense));
    }
  }
  position.needsUpdate = color.needsUpdate = true;
}

/** 每幀依經過時間重寫帶子 */
export function updateTrail(e, k) {
  const { style, range, side, fade, thick } = e, { sweep } = TRAILS[style], t = (1 - k) * e.max;
  const { position, color } = e.obj.geometry.attributes;
  const lance = style === 'thrust', ground = style === 'ground';
  const head = Math.min(1, t / sweep), alphas = lance ? LANCE_ALPHA : ARC_ALPHA;
  e.mat.opacity = e.baseOpacity;
  if (style === 'zone') { updateZone(e, t); return; }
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
        const half = e.width * 0.6 * e.slim * shape * (0.25 + 0.75 * left);
        position.setXYZ(n, LANCE_ROWS[r] * half, 0.95, 0.35 + (range - 0.35) * c);
      } else {
        const wide = thick * shape * (0.3 + 0.7 * left);
        if (ground) {
          const out = range * (0.35 + 0.65 * (1 - (1 - Math.min(1, t / sweep)) ** 2)), a = (x - 0.5) * e.arc;
          const d = out * (1 - ARC_ROWS[r] * wide);
          position.setXYZ(n, Math.sin(a) * d, 0.08, Math.cos(a) * d);
        } else {
          const a = side * e.arc * (0.5 - c), d = range * (1 - ARC_ROWS[r] * wide);
          position.setXYZ(n, Math.sin(a) * d, 1.1 - 0.35 * c, Math.cos(a) * d);
        }
      }
      color.setW(n, alpha * Math.min(1, alphas[r] * e.dense));
    }
  }
  position.needsUpdate = color.needsUpdate = true;
}
