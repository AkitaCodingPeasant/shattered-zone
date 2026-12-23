import * as THREE from 'three';
import { KATANA_YAW } from './bossGear.js';

const SILVER = 0xffffff;
const PENALTY = 0xff6d5c;            // 懲罰招的刀光偏紅
const EDGE = [1, 1, 1], GLOW = [0.42, 0.7, 1]; // 刀光外緣銀白、內側淡藍
const TRAIL_POINTS = 12, TRAIL_STEPS = 5, TRAIL_LIFE = 0.16;
const GHOSTS = 3, GHOST_LIFE = 0.24;
const CAMERA_TILT = -Math.atan2(26, 15); // 讓平面特效正對遊戲鏡頭
const BLADE_BASE = new THREE.Vector3(-0.01, 0, 0.3), BLADE_TIP = new THREE.Vector3(-0.151, 0, 1.405);
const UP = new THREE.Vector3(0, 1, 0);

const lightMaterial = (options = {}) => new THREE.MeshBasicMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, ...options,
});

function coloredGeometry(positions, colors, index) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(index);
  return geometry;
}

/** 兩端收尖的弧形刀光。at(角度, 半徑) 決定弧面方向，照揮刀順序排列以便逐步顯示。 */
function crescent(from, to, radius, thickness, at) {
  const steps = 32, positions = [], colors = [], index = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, angle = from + (to - from) * t;
    const width = thickness * Math.sin(Math.PI * t) ** 0.7 + 0.01;
    positions.push(...at(angle, radius), ...at(angle, radius - width));
    colors.push(...EDGE, 1, ...GLOW, 0);
    if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  return coloredGeometry(positions, colors, index);
}

const SHAPES = {
  // 從頭頂後方劈到身前地面
  vertical: () => crescent(1.95, -0.2, 3, 0.85, (a, r) => [0, 0.75 + Math.sin(a) * r * 0.86, Math.cos(a) * r]),
  // 從持刀側掃向另一側
  around: () => crescent(-2.1, 2.1, 3, 0.8, (a, r) => [-Math.sin(a) * r, 0.85, Math.cos(a) * r]),
  // 往前拉長的細刀光
  lance: () => coloredGeometry(
    [0, 0.95, 0, -0.13, 0.95, 0.72, 0.13, 0.95, 0.72, 0, 0.95, 1], [...GLOW, 0, ...GLOW, 0.8, ...GLOW, 0.8, ...EDGE, 1], [0, 1, 2, 1, 3, 2]),
  // 四角星芒
  glint: () => {
    const p = [], n = 8;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, r = i % 2 ? 0.055 : i % 4 ? 0.34 : 0.62;
      const b = (i + 1) / n * Math.PI * 2, q = (i + 1) % 2 ? 0.055 : (i + 1) % 4 ? 0.34 : 0.62;
      p.push(0, 0, 0, Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(b) * q, Math.sin(b) * q, 0);
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  },
  // 從落刀點往外岔開的地面裂痕
  crack: () => {
    const p = [];
    for (const [angle, length] of [[0, 1.5], [0.55, 0.95], [-0.5, 1.05], [1.4, 0.6], [-1.5, 0.65], [2.7, 0.55], [-2.6, 0.6]]) {
      const at = (along, side) => [Math.sin(angle) * along + Math.cos(angle) * side, 0, Math.cos(angle) * along - Math.sin(angle) * side];
      const bend = 0.11 * Math.sign(angle || 1);
      p.push(...at(0, -0.06), ...at(length * 0.5, bend - 0.035), ...at(length * 0.5, bend + 0.035),
        ...at(0, -0.06), ...at(length * 0.5, bend + 0.035), ...at(0, 0.06),
        ...at(length * 0.5, bend - 0.035), ...at(length, -bend * 0.6), ...at(length * 0.5, bend + 0.035));
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  },
};

// 衝擊波：貼地的弧形波前，加上中央豎起的刀氣。各道波共用幾何，材質各自淡出。
const waveFront = crescent(-1.15, 1.15, 1, 0.5, (a, r) => [Math.sin(a) * r * 0.85, 0, (Math.cos(a) * r - 1) * 1.1]);
const waveFin = crescent(-0.1, 1.9, 1.15, 0.6, (a, r) => [0, Math.max(0, Math.sin(a) * r), Math.cos(a) * r - 1.15]);
waveFront.userData.shared = waveFin.userData.shared = true;

const reveal = (e, k) => {
  const total = e.obj.geometry.index.count;
  const shown = Math.min(1, (1 - k) * e.max / e.swing);
  e.obj.geometry.setDrawRange(0, Math.max(6, Math.ceil(total / 6 * shown) * 6));
};
const twinkle = (e, k) => {
  e.obj.scale.setScalar((0.5 + Math.sin(Math.PI * k) * 0.8) * e.size);
  e.obj.rotation.z += 0.05;
};

/** 刀尖經過的帶狀殘光，幀與幀之間用曲線補點。 */
class BladeTrail {
  constructor(scene) {
    const rows = (TRAIL_POINTS - 1) * TRAIL_STEPS + 1, index = [];
    for (let i = 0; i < rows - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.mesh = new THREE.Mesh(coloredGeometry(new Float32Array(rows * 6), new Float32Array(rows * 8), index),
      lightMaterial({ vertexColors: true }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.points = [];
    scene.add(this.mesh);
  }

  add(char) {
    char.updateWorldMatrix(true, true);
    const { matrixWorld } = char.userData.pivot;
    const at = (p) => p.clone().applyAxisAngle(UP, KATANA_YAW).applyMatrix4(matrixWorld);
    this.points.push({ base: at(BLADE_BASE), tip: at(BLADE_TIP), age: 0 });
    if (this.points.length > TRAIL_POINTS) this.points.shift();
  }

  update(dt) {
    for (const p of this.points) p.age += dt;
    while (this.points[0]?.age >= TRAIL_LIFE) this.points.shift();
    const { points, mesh } = this;
    mesh.visible = points.length > 1;
    if (!mesh.visible) return;
    const { position, color } = mesh.geometry.attributes;
    const rows = (points.length - 1) * TRAIL_STEPS + 1;
    const curves = ['tip', 'base'].map((key) => new THREE.CatmullRomCurve3(points.map((p) => p[key])));
    const spot = new THREE.Vector3();
    for (let row = 0; row < rows; row++) {
      const along = row / (rows - 1), exact = along * (points.length - 1), i = Math.min(points.length - 2, Math.floor(exact));
      const age = THREE.MathUtils.lerp(points[i].age, points[i + 1].age, exact - i);
      const alpha = Math.max(0, 1 - age / TRAIL_LIFE);
      curves[0].getPoint(along, spot);
      position.setXYZ(row * 2, spot.x, spot.y, spot.z);
      curves[1].getPoint(along, spot);
      position.setXYZ(row * 2 + 1, spot.x, spot.y, spot.z);
      color.setXYZW(row * 2, ...EDGE, alpha);
      color.setXYZW(row * 2 + 1, ...GLOW, alpha * 0.25);
    }
    position.needsUpdate = color.needsUpdate = true;
    mesh.geometry.setDrawRange(0, (rows - 1) * 6);
  }
}

/** 浪人出手的刀光、塵土、裂痕與殘影。只影響畫面。 */
export class RoninEffects {
  constructor(raid, model) {
    this.raid = raid;
    this.model = model;
    this.trail = new BladeTrail(raid.scene);
    this.sources = [];
    model.traverse((o) => { if (o.isMesh) this.sources.push(o); });
    // 殘影沿用模型的幾何，每道殘影只有一個材質。
    this.ghosts = Array.from({ length: GHOSTS }, () => {
      const group = new THREE.Group();
      const material = lightMaterial({ color: 0x86b8ff, opacity: 0, depthWrite: true, side: THREE.FrontSide });
      for (const source of this.sources) {
        const mesh = new THREE.Mesh(source.geometry, material);
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
      }
      group.visible = false;
      raid.scene.add(group);
      return { group, material, t: 0 };
    });
  }

  /** 直接放在場景上的物件，角色離場時要一起移除。 */
  get roots() { return [this.trail.mesh, ...this.ghosts.map(({ group }) => group)]; }

  get shown() { return this.model.visible; }

  spawn(shape, life, opacity, tick, material = lightMaterial) {
    return this.raid.effects.spawn(`ronin:${shape}`, () => {
      const obj = new THREE.Mesh(SHAPES[shape](), material());
      obj.renderOrder = 8;
      return { obj, mat: obj.material };
    }, life, opacity, tick);
  }

  arc(shape, pos, yaw, color, swing) {
    const e = this.spawn(shape, 0.26, 0.95, reveal, () => lightMaterial({ vertexColors: true }));
    e.swing = swing;
    e.mat.color.setHex(color);
    e.obj.position.copy(pos);
    e.obj.rotation.y = yaw;
    reveal(e, 1);
  }

  /** 蓄力到位：刀身中段閃一下。 */
  glint(penalty) {
    if (!this.shown) return;
    this.model.updateWorldMatrix(true, true);
    const e = this.spawn('glint', 0.16, 1, twinkle);
    e.size = 1;
    e.mat.color.setHex(penalty ? PENALTY : 0xdcecff);
    e.obj.position.copy(BLADE_TIP).multiplyScalar(0.8).applyAxisAngle(UP, KATANA_YAW).applyMatrix4(this.model.userData.pivot.matrixWorld);
    e.obj.rotation.set(CAMERA_TILT, 0, 0);
  }

  /** 掏槍前胸口的大閃光，往鏡頭方向移一點以免被身體擋住。 */
  flare(pos, life) {
    if (!this.shown) return;
    const e = this.spawn('glint', life, 1, twinkle);
    e.size = 2.2;
    e.mat.color.setHex(0xffffff);
    e.obj.position.set(pos.x, pos.y + 1.7, pos.z + 0.5);
    e.obj.rotation.set(CAMERA_TILT, 0, 0);
  }

  chop(pos, yaw, penalty) {
    if (!this.shown) return;
    const { raid } = this, s = Math.sin(yaw), c = Math.cos(yaw);
    this.arc('vertical', pos, yaw, penalty ? PENALTY : SILVER, 0.06);
    const x = pos.x + s * 2.2, z = pos.z + c * 2.2;
    // 前方是高台或坡下時不畫裂痕，以免浮在半空。
    const y = raid.world.walkHeightAt(x, z, pos.y);
    if (Math.abs(y - pos.y) < 0.3) {
      const crack = this.spawn('crack', 0.9, 0.85, null, () => new THREE.MeshBasicMaterial({
        color: 0x14110f, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }));
      crack.obj.position.set(x, y + 0.075, z);
      crack.obj.rotation.y = yaw;
    }
    for (let i = -2; i <= 2; i++) {
      raid.effects.dust({ x: x + c * i * 0.5 + s * Math.random() * 0.6, y: pos.y, z: z - s * i * 0.5 + c * Math.random() * 0.6 });
    }
    const near = 1 - Math.hypot(raid.player.pos.x - pos.x, raid.player.pos.z - pos.z) / 9;
    if (near > 0) raid.shake = Math.min(raid.shake + 0.45 * near, 1);
  }

  /** 一道衝擊波的網格，以及前進時沿路揚塵的回呼。 */
  groundWave() {
    const mesh = new THREE.Mesh(waveFront, lightMaterial({ vertexColors: true }));
    const fin = new THREE.Mesh(waveFin, mesh.material);
    fin.renderOrder = 8;
    mesh.add(fin);
    let next = 0.4;
    return {
      mesh,
      onMove: (wave) => {
        if (wave.dist < next) return;
        next = wave.dist + 0.8;
        this.raid.effects.dust({ x: wave.x + (Math.random() - 0.5) * 0.9, y: wave.y, z: wave.z + (Math.random() - 0.5) * 0.9 });
      },
    };
  }

  sweep(pos, yaw, penalty) {
    if (!this.shown) return;
    this.arc('around', pos, yaw, penalty ? PENALTY : SILVER, 0.08);
    for (let i = -4; i <= 4; i++) {
      const a = yaw + i * 0.5;
      this.raid.effects.dust({ x: pos.x + Math.sin(a) * 2.5, y: pos.y, z: pos.z + Math.cos(a) * 2.5 });
    }
  }

  /** 後跳與前衝的起步揚塵。 */
  kick(pos) {
    if (!this.shown) return;
    for (let i = 0; i < 4; i++) {
      this.raid.effects.dust({ x: pos.x + (Math.random() - 0.5) * 0.8, y: pos.y, z: pos.z + (Math.random() - 0.5) * 0.8 });
    }
  }

  /** 前衝路徑上的細長刀光，length 是到刀尖的距離。 */
  lance(pos, yaw, length) {
    if (!this.shown) return;
    const e = this.spawn('lance', 0.24, 0.95, null, () => lightMaterial({ vertexColors: true }));
    e.obj.position.copy(pos);
    e.obj.rotation.y = yaw;
    e.obj.scale.set(1, 1, length);
  }

  afterimage() {
    if (!this.shown) return;
    const ghost = this.ghosts.reduce((a, b) => (b.t < a.t ? b : a));
    this.model.updateWorldMatrix(true, true);
    this.sources.forEach((source, i) => {
      const mesh = ghost.group.children[i];
      let visible = true;
      for (let o = source; o && o !== this.model; o = o.parent) visible &&= o.visible;
      mesh.visible = visible;
      mesh.matrix.copy(source.matrixWorld);
    });
    ghost.t = GHOST_LIFE;
  }

  update(dt, cutting, penalty) {
    if (cutting && this.shown) {
      this.trail.mesh.material.color.setHex(penalty ? PENALTY : SILVER);
      this.trail.add(this.model);
    }
    this.trail.update(dt);
    for (const ghost of this.ghosts) {
      ghost.t = Math.max(0, ghost.t - dt);
      ghost.group.visible = ghost.t > 0;
      ghost.material.opacity = 0.42 * ghost.t / GHOST_LIFE;
    }
  }
}
