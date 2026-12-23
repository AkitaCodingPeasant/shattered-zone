// 篷布馬車的外觀：木板車斗、帆布車篷、鐵箍輻條輪。
// 整台合併成一個幾何、共用一張貼圖，全地圖的馬車只用一個 InstancedMesh。
// 佔地在 data/footprints.js（2×2 格），模型以範圍中心為原點，+z 是車尾。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SIZE = 512;
// 貼圖分區（像素：x, y, 寬, 高）
const AREA = {
  planks: [0, 0, 256, 128],   // 車斗側板：橫向木板
  beam: [256, 0, 256, 64],    // 深色木料：車架、輪輻
  iron: [256, 64, 256, 64],   // 鐵件
  cloth: [0, 128, 512, 256],  // 車篷：左右＝車頭到車尾，上下＝沿弧面
  end: [0, 384, 128, 128],    // 車篷兩端束口
  sack: [128, 384, 128, 128], // 麻布袋
};
const HOOPS = [0, 1 / 3, 2 / 3, 1]; // 篷架位置（沿車長比例）

function wagonTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const c = canvas.getContext('2d');
  let seed = 7351;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const area = (name, draw) => {
    const [x, y, w, h] = AREA[name];
    c.save();
    c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.translate(x, y);
    draw(w, h);
    c.restore();
  };
  const stroke = (color, width, points) => {
    c.strokeStyle = color; c.lineWidth = width;
    c.beginPath(); points.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
  };
  const grain = (w, y0, y1, count, dark) => {
    for (let k = 0; k < count; k++) {
      const x = random() * w, y = y0 + random() * (y1 - y0), len = 20 + random() * 70;
      stroke(random() < 0.7 ? dark : 'rgba(255,225,180,0.16)', 1 + random(), [[x, y], [x + len / 2, y + random() * 2 - 1], [x + len, y]]);
    }
  };

  area('planks', (w, h) => {
    const rows = ['#94694a', '#845b3e', '#9c7250'];
    const rh = h / rows.length;
    rows.forEach((color, r) => {
      c.fillStyle = color; c.fillRect(0, r * rh, w, rh);
      grain(w, r * rh + 4, (r + 1) * rh - 5, 26, 'rgba(52,30,18,0.3)');
      c.fillStyle = 'rgba(255,226,184,0.28)'; c.fillRect(0, r * rh, w, 3);
      c.fillStyle = 'rgba(38,22,14,0.8)'; c.fillRect(0, (r + 1) * rh - 4, w, 4);
    });
  });
  area('beam', (w, h) => {
    c.fillStyle = '#67452f'; c.fillRect(0, 0, w, h);
    grain(w, 2, h - 2, 34, 'rgba(34,20,12,0.4)');
  });
  area('iron', (w, h) => {
    c.fillStyle = '#666058'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 70; k++) {
      c.fillStyle = random() < 0.5 ? 'rgba(30,27,24,0.25)' : 'rgba(150,98,62,0.22)';
      c.fillRect(random() * w, random() * h, 4 + random() * 12, 2 + random() * 5);
    }
  });
  area('cloth', (w, h) => {
    c.fillStyle = '#d3c19c'; c.fillRect(0, 0, w, h);
    // 大片深淺不均
    for (let k = 0; k < 26; k++) {
      const x = random() * w, y = random() * h, r = 30 + random() * 60;
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      const tone = random() < 0.5 ? '128,98,62' : '244,232,204';
      g.addColorStop(0, `rgba(${tone},0.17)`); g.addColorStop(1, `rgba(${tone},0)`);
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // 兩側下緣沾到的泥水
    for (const [from, to] of [[0, 58], [h, h - 58]]) {
      const g = c.createLinearGradient(0, from, 0, to);
      g.addColorStop(0, 'rgba(92,68,44,0.62)'); g.addColorStop(1, 'rgba(92,68,44,0)');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }
    // 篷架撐起的亮稜，兩旁是凹下去的暗面
    for (const t of HOOPS) {
      const x = t * w;
      const g = c.createLinearGradient(x - 40, 0, x + 40, 0);
      g.addColorStop(0, 'rgba(96,72,48,0)'); g.addColorStop(0.36, 'rgba(96,72,48,0.4)');
      g.addColorStop(0.5, 'rgba(255,246,222,0.55)');
      g.addColorStop(0.64, 'rgba(96,72,48,0.4)'); g.addColorStop(1, 'rgba(96,72,48,0)');
      c.fillStyle = g; c.fillRect(x - 40, 0, 80, h);
    }
    // 篷架間拉緊的皺褶
    for (let k = 0; k < 30; k++) {
      const span = w / (HOOPS.length - 1), x = Math.floor(random() * 3) * span + 16, y = random() * h, sag = 4 + random() * 10;
      for (const [dy, color] of [[0, 'rgba(104,78,50,0.16)'], [3, 'rgba(255,246,222,0.16)']]) {
        c.strokeStyle = color; c.lineWidth = 3;
        c.beginPath(); c.moveTo(x, y + dy); c.quadraticCurveTo(x + span / 2 - 16, y + dy + sag, x + span - 32, y + dy); c.stroke();
      }
    }
    // 補丁：深一點的布，外圈縫線
    for (const [x, y, pw, ph, color] of [[206, 74, 56, 44, '#a9835a'], [382, 148, 46, 40, '#8d7a62']]) {
      c.fillStyle = color; c.fillRect(x, y, pw, ph);
      c.setLineDash([5, 4]); c.strokeStyle = '#efe2c2'; c.lineWidth = 2;
      c.strokeRect(x + 4, y + 4, pw - 8, ph - 8); c.setLineDash([]);
    }
  });
  area('end', (w, h) => {
    c.fillStyle = '#bca983'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * Math.PI * 2;
      stroke(k % 2 ? 'rgba(88,64,42,0.24)' : 'rgba(250,238,208,0.2)', 3,
        [[w / 2, h * 0.6], [w / 2 + Math.cos(a) * w, h * 0.6 + Math.sin(a) * h]]);
    }
    c.fillStyle = '#7a6143'; c.beginPath(); c.ellipse(w / 2, h * 0.62, w * 0.29, h * 0.33, 0, 0, 7); c.fill();
    c.fillStyle = '#2a201a'; c.beginPath(); c.ellipse(w / 2, h * 0.62, w * 0.25, h * 0.29, 0, 0, 7); c.fill();
  });
  area('sack', (w, h) => {
    c.fillStyle = '#a58a5e'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < w; k += 5) {
      stroke('rgba(70,50,28,0.2)', 1, [[k, 0], [k, h]]);
      stroke('rgba(255,236,190,0.14)', 1, [[0, k], [w, k]]);
    }
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** 把 0～1 的 UV 縮進貼圖分區（四邊留 2 像素避免滲色） */
function mapTo(geometry, name) {
  const [x, y, w, h] = AREA[name], uv = geometry.attributes.uv;
  for (let k = 0; k < uv.count; k++) {
    uv.setXY(k, (x + 2 + uv.getX(k) * (w - 4)) / SIZE, 1 - (y + 2 + (1 - uv.getY(k)) * (h - 4)) / SIZE);
  }
  return geometry;
}

/** 方塊：木紋一律沿著每一面的長邊 */
function box(name, [w, h, d], [x, y, z], [rx, ry, rz] = [0, 0, 0]) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  faces.forEach(([across, up], f) => {
    if (up <= across) return;
    for (let k = f * 4; k < f * 4 + 4; k++) uv.setXY(k, uv.getY(k), uv.getX(k));
  });
  g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
  return mapTo(g, name);
}

function wheel(radius, x, z) {
  const parts = [];
  const rim = (r, tube, name) => mapTo(new THREE.TorusGeometry(r, tube, 6, 20), name);
  parts.push(rim(radius - 0.055, 0.045, 'beam'), rim(radius - 0.018, 0.03, 'iron'));
  for (let k = 0; k < 4; k++) parts.push(box('beam', [radius * 1.8, 0.045, 0.04], [0, 0, 0], [0, 0, (k * Math.PI) / 4]));
  parts.push(mapTo(new THREE.CylinderGeometry(0.075, 0.075, 0.15, 8).rotateX(Math.PI / 2), 'beam'));
  parts.push(mapTo(new THREE.CylinderGeometry(0.045, 0.045, 0.19, 8).rotateX(Math.PI / 2), 'iron'));
  return parts.map((g) => g.rotateY(Math.PI / 2).translate(x, radius, z));
}

const COVER = { half: 0.6, foot: 0.98, rise: 0.86, front: -0.56, back: 0.84 };

/** 車篷弧面上的一點：t 沿車長、a 沿弧面（0＝右下緣，1＝左下緣）；篷架之間往內凹 */
function coverPoint(t, a) {
  const sag = 1 - 0.055 * Math.abs(Math.sin(t * Math.PI * (HOOPS.length - 1)));
  const angle = a * Math.PI;
  const x = Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.8 * COVER.half;
  return [x * sag, COVER.foot + Math.sin(angle) ** 0.85 * COVER.rise * sag, COVER.front + (COVER.back - COVER.front) * t];
}

function cover() {
  const LONG = 18, ARC = 14;
  const top = new THREE.PlaneGeometry(1, 1, LONG, ARC), pos = top.attributes.position, uv = top.attributes.uv;
  for (let k = 0; k < pos.count; k++) pos.setXYZ(k, ...coverPoint(uv.getX(k), uv.getY(k)));
  top.computeVertexNormals();
  const ends = [0, 1].map((t) => {
    const positions = [0, COVER.foot + COVER.rise * 0.42, t ? COVER.back - 0.05 : COVER.front + 0.05], uvs = [0.5, 0.42], index = [];
    for (let k = 0; k <= ARC; k++) {
      const p = coverPoint(t, k / ARC);
      positions.push(...p);
      uvs.push(0.5 + p[0] / COVER.half / 2, (p[1] - COVER.foot) / COVER.rise);
      const next = k === ARC ? 1 : k + 2; // 最後一片把底邊接起來
      index.push(...(t ? [0, k + 1, next] : [0, next, k + 1]));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
    g.computeVertexNormals();
    return mapTo(g, 'end');
  });
  return [mapTo(top, 'cloth'), ...ends];
}

function wagonGeometry() {
  const parts = [...cover()];
  // 車斗：底板、微微外張的側板、前後擋板
  parts.push(box('beam', [1.02, 0.08, 1.72], [0, 0.6, 0]));
  for (const s of [-1, 1]) {
    parts.push(box('planks', [0.06, 0.42, 1.74], [s * 0.55, 0.81, 0], [0, 0, -s * 0.12]));
    parts.push(box('beam', [0.1, 0.06, 1.8], [s * 0.58, 1.02, 0]));
    // 側板外的鐵箍，對齊篷架
    for (const t of HOOPS) {
      const z = COVER.front + (COVER.back - COVER.front) * t;
      parts.push(box('iron', [0.03, 0.42, 0.06], [s * 0.59, 0.81, z], [0, 0, -s * 0.12]));
    }
    // 車轅：從車頭斜到地上
    parts.push(box('beam', [0.07, 0.07, 0.62], [s * 0.26, 0.33, -1.02], [-0.85, 0, 0]));
    parts.push(...wheel(0.36, s * 0.76, -0.52), ...wheel(0.43, s * 0.76, 0.48));
  }
  parts.push(box('planks', [1.08, 0.42, 0.06], [0, 0.81, 0.87]), box('planks', [1.08, 0.36, 0.06], [0, 0.78, -0.87]));
  parts.push(box('beam', [1.44, 0.08, 0.08], [0, 0.36, -0.52]), box('beam', [1.44, 0.08, 0.08], [0, 0.43, 0.48]));
  parts.push(box('beam', [0.6, 0.18, 0.12], [0, 0.48, -0.52]), box('beam', [0.6, 0.12, 0.12], [0, 0.52, 0.48]));
  // 駕駛座與座位旁的麻布袋
  parts.push(box('planks', [1.12, 0.06, 0.28], [0, 1.03, -0.76]));
  parts.push(mapTo(new THREE.SphereGeometry(0.17, 10, 7).scale(1.05, 0.85, 0.75).translate(0.3, 1.19, -0.75), 'sack'));
  parts.push(mapTo(new THREE.CylinderGeometry(0.06, 0.035, 0.07, 7).translate(0.3, 1.35, -0.75), 'sack'));
  const merged = mergeGeometries(parts);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** items：[{ x, y, z, yaw }]（公尺，y＝地面高度） */
export function addWagons(scene, items) {
  if (!items.length) return;
  const material = new THREE.MeshStandardMaterial({ map: wagonTexture(), roughness: 0.92, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(wagonGeometry(), material, items.length);
  const matrix = new THREE.Matrix4();
  items.forEach(({ x, y, z, yaw }, k) => mesh.setMatrixAt(k, matrix.makeRotationY(yaw).setPosition(x, y, z)));
  mesh.name = 'wagons';
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
}
