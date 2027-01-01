import * as THREE from 'three';

/**
 * 劍氣斬波的外觀：白刃藍身的月牙，後面拖著細長的劍風，地上映出淡淡的光。只影響畫面，判定看 raid.updateWaves()。
 * 網格以公尺計，朝 +z 前進，弧的正前方在原點。
 */
export const WAVE_COLOR = 0x6fb4ff;
const LIFT = 0.9;         // 離地高度，地面的光往下移這麼多
const BEND = 1.15;        // 月牙半邊的弧度
const WIDER = 0.25;       // 兩側比判定寬度多畫多少（敵人身體也有寬度）
const THICK = 0.36;       // 月牙最厚處占寬度的比例
const TAILS = 9;          // 劍風的條數
const UNFOLD = 1.2;       // 飛出這麼遠時完全展開
const ECHO = { gap: 0.9, life: 0.24, opacity: 0.4 }; // 沿路每隔 gap 公尺留下一道殘影
const COLS = 28, ROWS = [0, 0.12, 0.4, 1], ALPHA = [0.15, 1, 0.55, 0]; // 由外緣到內緣

const body = new THREE.Color(WAVE_COLOR), edge = new THREE.Color(0xffffff).lerp(body, 0.15).multiplyScalar(1.5);

/** 收集頂點與三角形，最後做成一個網格；顏色的第四個值是透明度 */
class Builder {
  pos = []; tint = []; index = [];
  point(x, y, z, c, a) { this.pos.push(x, y, z); this.tint.push(c.r, c.g, c.b, a); return this.pos.length / 3 - 1; }
  /** 一格一格鋪滿 cols × rows，at(i, r) 加入一個頂點 */
  sheet(cols, rows, at) {
    const first = this.pos.length / 3;
    for (let i = 0; i < cols; i++) for (let r = 0; r < rows; r++) at(i, r);
    for (let i = 0; i < cols - 1; i++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = first + i * rows + r, b = a + rows;
        this.index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  build() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.tint, 4));
    geo.setIndex(this.index);
    geo.userData.shared = true;
    return geo;
  }
}

function crescent(b, half) {
  const radius = half / Math.sin(BEND);
  b.sheet(COLS, ROWS.length, (i, r) => {
    const u = i / (COLS - 1) * 2 - 1, a = u * BEND, full = (1 - u * u) ** 0.8;
    b.point(Math.sin(a) * radius, 0, (Math.cos(a) - 1) * radius - ROWS[r] * full * THICK * half * 2, r < 2 ? edge : body, ALPHA[r] * Math.min(1, full * 3));
  });
}

function tails(b, half) {
  const radius = half / Math.sin(BEND);
  for (let n = 0; n < TAILS; n++) {
    const u = (n / (TAILS - 1) * 2 - 1) * 0.9, a = u * BEND;
    const x = Math.sin(a) * radius, z = (Math.cos(a) - 1) * radius - 0.1;
    const long = (1.1 + 0.7 * Math.abs(Math.sin(n * 2.4))) * (1.25 - 0.5 * Math.abs(u)), wide = n % 2 ? 0.045 : 0.085;
    b.sheet(6, 3, (i, r) => {
      const k = i / 5;
      b.point(x * (1 - 0.18 * k) + (r - 1) * wide * (1 - k), -0.15 * k, z - long * k, r === 1 ? edge : body, r === 1 ? 0.65 * (1 - k) ** 1.4 : 0);
    });
  }
}

function groundGlow(b, half) {
  b.sheet(9, 5, (i, r) => {
    const u = i / 8 * 2 - 1, k = r / 4;
    b.point(u * half * 1.1, 0.06 - LIFT, 0.2 - 2.4 * k - u * u * half * 0.6, body, 0.3 * (1 - u * u) * Math.sin(Math.PI * Math.min(1, k * 1.6 + 0.02)) ** 2 * (k < 0.6 ? 1 : 0));
  });
}

const shapes = new Map(); // 寬度 → 網格，跨戰局共用
function shapeOf(width) {
  let shape = shapes.get(width);
  if (!shape) {
    const half = width / 2 + WIDER, full = new Builder(), echo = new Builder();
    groundGlow(full, half);
    tails(full, half);
    crescent(full, half);
    crescent(echo, half);
    shapes.set(width, (shape = { full: full.build(), echo: echo.build() }));
  }
  return shape;
}

const glow = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
/** 殘影越來越扁，像被留在後面的風 */
const fadeEcho = (e, k) => {
  e.mat.opacity = e.baseOpacity * k * k;
  e.obj.scale.set(e.size * (1 + 0.12 * (1 - k)), 1, e.size * (0.5 + 0.5 * k));
};

/** 在 at（斬波的位置）留下一道殘影 */
export function waveEcho(effects, width, at, yaw, { size = 1, life = ECHO.life, opacity = ECHO.opacity } = {}) {
  const e = effects.spawn('waveEcho', () => { const mat = glow(); return { obj: new THREE.Mesh(shapeOf(width).echo, mat), mat }; }, life, opacity, fadeEcho);
  e.obj.geometry = shapeOf(width).echo;
  e.obj.renderOrder = 6;
  e.obj.position.copy(at);
  e.obj.rotation.y = yaw;
  e.size = size;
  fadeEcho(e, 1);
}

/** 一道斬波的網格與動態，交給 raid.launchWave() */
export function makeSwordWave(effects, width, yaw) {
  const mesh = new THREE.Mesh(shapeOf(width).full, glow());
  const ahead = new THREE.Vector3(Math.sin(yaw), 0.2, Math.cos(yaw)), side = new THREE.Vector3(ahead.z, 0, -ahead.x);
  const unfold = (dist) => 0.45 + 0.55 * Math.min(1, dist / UNFOLD);
  let next = 0.5;
  mesh.scale.setScalar(unfold(0));
  return {
    mesh, lift: LIFT, scale: unfold(0),
    onMove(wave) {
      const size = unfold(wave.dist);
      mesh.scale.setScalar(size);
      if (wave.dist < next) return;
      next = wave.dist + ECHO.gap;
      waveEcho(effects, width, mesh.position, yaw, { size });
      const off = (Math.random() < 0.5 ? -1 : 1) * width * (0.25 + Math.random() * 0.3);
      effects.spray(mesh.position.clone().addScaledVector(side, off), { count: 1, dir: ahead, spread: 0.3, speed: 5, color: WAVE_COLOR, width: 0.07, life: 0.3 });
    },
    /** 飛到盡頭散開；撞牆時往回濺出光屑 */
    onEnd(wave, blocked) {
      waveEcho(effects, width, mesh.position, yaw, { life: 0.35, opacity: 0.6 });
      if (!blocked) return;
      const back = ahead.clone().multiplyScalar(-0.6).setY(0.3);
      effects.spray(mesh.position, { count: 10, dir: back, spread: 0.9, speed: 6, color: WAVE_COLOR, width: 0.1, life: 0.35 });
    },
  };
}
