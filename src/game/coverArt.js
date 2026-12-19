import * as THREE from 'three';
import { CELL } from '../config.js';
import { WALL_TYPE } from '../data/terrain.js';

/**
 * 矮掩體的外觀：依所在地區自動決定材質（地圖上一律寫 c）。
 *   沙包牆：舊兵營、城堡山丘、東岸關卡
 *   木製路障：北門市集、中城街區、河岸貨場、東岸碼頭
 *   矮石牆：西郊田園、修道院廢墟、下沉採石場（西郊田園的草地上有些是乾草堆）
 * 地區也可以自己指定 cover：'sandbag'、'wood'、'stone'、'farm'（石牆與乾草堆各半）。
 * 相連的掩體格算同一段、用同一種材質，沿著整段接起來。外觀不影響規則。
 */
export const COVER_H = 0.8;

const KIND_BY_DISTRICT = {
  舊兵營: 'sandbag', 城堡山丘: 'sandbag', 東岸關卡: 'sandbag',
  北門市集: 'wood', 中城街區: 'wood', 河岸貨場: 'wood', 東岸碼頭: 'wood',
  西郊田園: 'stone', 修道院廢墟: 'stone', 下沉採石場: 'stone',
};

function hash(x, y, k = 0) {
  const h = Math.imul((x + 1) * 73856093 ^ (y + 1) * 19349663 ^ (k + 1) * 83492791, 0x45d9f3b);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

function canvasTex(size, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// 貼圖都是灰階，顏色由每個實例的顏色決定
const TEX = {
  cloth: () => canvasTex(32, (c, n) => {
    c.fillStyle = '#d8d8d8'; c.fillRect(0, 0, n, n);
    for (let i = 0; i < n; i += 2) {
      c.fillStyle = 'rgba(0,0,0,0.08)'; c.fillRect(0, i, n, 1);
      c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(i, 0, 1, n);
    }
  }),
  grain: () => canvasTex(64, (c, n) => {
    c.fillStyle = '#cfcfcf'; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 18; i++) {
      c.fillStyle = `rgba(0,0,0,${0.06 + hash(i, 3) * 0.1})`;
      c.fillRect(0, Math.floor(hash(i, 7) * n), n, 1 + Math.floor(hash(i, 9) * 2));
    }
  }),
  rock: () => canvasTex(64, (c, n) => {
    c.fillStyle = '#c8c8c8'; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 120; i++) {
      c.fillStyle = hash(i, 1) < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.1)';
      c.fillRect(Math.floor(hash(i, 2) * n), Math.floor(hash(i, 4) * n), 2 + Math.floor(hash(i, 5) * 3), 2);
    }
  }),
  straw: () => canvasTex(64, (c, n) => {
    c.fillStyle = '#d6d6d6'; c.fillRect(0, 0, n, n);
    for (let i = 0; i < 90; i++) {
      c.fillStyle = hash(i, 6) < 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.18)';
      c.fillRect(Math.floor(hash(i, 8) * n), Math.floor(hash(i, 10) * n), 6 + Math.floor(hash(i, 11) * 10), 1);
    }
  }),
};

/** 一種零件：幾何＋材質，收集所有實例的矩陣與顏色，最後做成一個 InstancedMesh */
class Parts {
  constructor(geometry, texture, roughness = 0.95) {
    this.geometry = geometry;
    this.material = new THREE.MeshStandardMaterial({ map: texture, roughness });
    this.items = [];
  }
  add(x, y, z, sx, sy, sz, color, rotY = 0, rotZ = 0) { this.items.push([x, y, z, sx, sy, sz, color, rotY, rotZ]); }
  build(scene, name) {
    if (!this.items.length) return;
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, this.items.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    const p = new THREE.Vector3(), s = new THREE.Vector3(), col = new THREE.Color();
    this.items.forEach(([x, y, z, sx, sy, sz, color, rotY, rotZ], n) => {
      q.setFromEuler(e.set(0, rotY, rotZ));
      mesh.setMatrixAt(n, m.compose(p.set(x, y, z), q, s.set(sx, sy, sz)));
      mesh.setColorAt(n, col.setHex(color));
    });
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

const shade = (hex, k) => new THREE.Color(hex).offsetHSL(0, 0, k).getHex();

/** 把掩體格分成相連的段，每段決定一種材質 */
function coverSegments(map) {
  const { W, H, wallType } = map;
  const seg = new Int32Array(W * H).fill(-1);
  const kinds = [];
  const districts = map.districts || [];
  const nearest = (x, y) => {
    let best = null, bd = Infinity;
    for (const d of districts) { const dd = (d.x - x) ** 2 + (d.y - y) ** 2; if (dd < bd) { bd = dd; best = d; } }
    return best;
  };
  for (let i = 0; i < W * H; i++) {
    if (wallType[i] !== WALL_TYPE.cover || seg[i] >= 0) continue;
    const id = kinds.length, cells = [i];
    seg[i] = id;
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k], x = c % W, y = (c / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, j = ny * W + nx;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seg[j] >= 0 || wallType[j] !== WALL_TYPE.cover) continue;
        seg[j] = id; cells.push(j);
      }
    }
    const x0 = i % W, y0 = (i / W) | 0;
    const d = nearest(x0, y0);
    let kind = (d && (d.cover || KIND_BY_DISTRICT[d.name])) || 'stone';
    // 田園：一半的段改成乾草堆
    if (kind === 'farm' || (d && d.name === '西郊田園')) kind = hash(x0, y0, 5) < 0.5 ? 'hay' : 'stone';
    kinds.push(kind);
  }
  return { seg, kinds };
}

export function addCover(scene, map, groundAt) {
  const { W, wallType } = map;
  const { seg, kinds } = coverSegments(map);
  const box = new THREE.BoxGeometry(1, 1, 1);
  const bag = new THREE.CapsuleGeometry(0.5, 1, 3, 8).rotateZ(Math.PI / 2); // 沿 x 的長條，縮放成沙包
  const parts = {
    bag: new Parts(bag, TEX.cloth(), 1),
    plank: new Parts(box, TEX.grain(), 0.9),
    stone: new Parts(box, TEX.rock(), 0.97),
    hay: new Parts(box, TEX.straw(), 1),
    band: new Parts(box, null, 0.9),
  };
  const same = (x, y, s) => x >= 0 && y >= 0 && x < W && y < map.H && seg[y * W + x] === s;

  for (let i = 0; i < wallType.length; i++) {
    if (wallType[i] !== WALL_TYPE.cover) continue;
    const x = i % W, y = (i / W) | 0, s = seg[i], kind = kinds[s];
    const g = groundAt(x, y);
    const cx = (x + 0.5) * CELL, cz = (y + 0.5) * CELL;
    const ew = same(x - 1, y, s) || same(x + 1, y, s);
    const ns = same(x, y - 1, s) || same(x, y + 1, s);
    // 沿哪些方向排：有東西向的鄰格就東西排，有南北向的就南北排（轉角兩個都排）；單獨一格東西排
    const axes = [];
    if (ew || !ns) axes.push(0);
    if (ns) axes.push(Math.PI / 2);
    const r = (k) => hash(x, y, k);

    if (kind === 'sandbag') {
      const tint = [0xb09a72, 0xa58f68, 0xbaa47c];
      for (const rot of axes) {
        const ax = Math.cos(rot), az = -Math.sin(rot); // 沿排列方向
        const px = -az, pz = ax;                        // 垂直方向（排兩列）
        for (let layer = 0; layer < 3; layer++) {
          const off = layer % 2 ? 0.25 : 0;
          for (let row = -1; row <= 1; row += 2) {
            if (layer === 2 && row === 1) continue; // 最上層只有一列，疊成梯形
            for (let k = -1; k <= 1; k++) {
              const t = k * 0.5 + off;
              if (Math.abs(t) > 0.5) continue;
              const depth = layer === 2 ? 0 : row * 0.22;
              parts.bag.add(cx + ax * t + px * depth, g + 0.13 + layer * 0.25, cz + az * t + pz * depth,
                0.24, 0.26, 0.42, tint[Math.floor(r(layer * 7 + k + row) * 3)], rot, (r(layer + k) - 0.5) * 0.08);
            }
          }
        }
      }
    } else if (kind === 'wood') {
      // 木樁＋三片橫木板（兩面各釘一排）＋頂上一條橫木
      const base = [0x9a7350, 0x8a6646, 0xa57d58];
      parts.plank.add(cx, g + COVER_H / 2, cz, 0.16, COVER_H + 0.06, 0.16, 0x5e4330, 0, 0);
      for (const rot of axes) {
        const px = Math.sin(rot), pz = Math.cos(rot); // 板子厚度方向
        for (const side of [-1, 1]) {
          for (let k = 0; k < 3; k++) {
            const h = g + 0.16 + k * 0.24;
            parts.plank.add(cx + px * side * 0.11, h, cz + pz * side * 0.11, 1.02, 0.2, 0.08,
              base[Math.floor(r(k * 2 + side + 3) * 3)], rot, (r(k + side + 11) - 0.5) * 0.05);
          }
        }
        parts.plank.add(cx, g + COVER_H - 0.03, cz, 1.04, 0.07, 0.34, shade(base[0], -0.04), rot, 0);
        // 斜撐
        if (r(21) < 0.5) parts.plank.add(cx + Math.sin(rot) * 0.17, g + COVER_H / 2, cz + Math.cos(rot) * 0.17, 0.95, 0.12, 0.05, 0x6e4f37, rot, r(22) < 0.5 ? 0.6 : -0.6);
      }
    } else if (kind === 'stone') {
      // 兩層大小不一的石塊，上層錯開
      const grey = [0x8e8a82, 0x9b968c, 0x7f7b74, 0xa49f95];
      for (const rot of axes) {
        const ax = Math.cos(rot), az = -Math.sin(rot);
        for (let layer = 0; layer < 2; layer++) {
          let t = -0.5;
          let k = 0;
          while (t < 0.49) {
            const len = Math.min(0.5 - t, 0.28 + r(layer * 13 + k) * 0.3);
            const h = layer ? 0.36 + r(40 + k) * 0.06 : 0.42;
            const mid = t + len / 2;
            parts.stone.add(cx + ax * mid, g + (layer ? 0.42 + h / 2 : h / 2), cz + az * mid,
              len - 0.03, h, 0.62 - layer * 0.08, grey[Math.floor(r(layer * 5 + k + 1) * 4)], rot + (r(60 + k) - 0.5) * 0.08, 0);
            t += len; k++;
          }
        }
      }
    } else {
      // 乾草堆：兩層草捆＋綁繩
      for (const rot of axes) {
        const ax = Math.cos(rot), az = -Math.sin(rot);
        for (let layer = 0; layer < 2; layer++) {
          const color = shade(0xd1aa52, (r(layer) - 0.5) * 0.08);
          const y0 = g + 0.2 + layer * 0.4;
          const tilt = rot + (r(layer + 30) - 0.5) * 0.12;
          parts.hay.add(cx, y0, cz, 0.94, 0.38, 0.8, color, tilt, 0);
          for (const b of [-0.24, 0.24]) parts.band.add(cx + ax * b, y0, cz + az * b, 0.05, 0.4, 0.82, 0x6b5530, tilt, 0);
        }
      }
    }
  }
  for (const [k, p] of Object.entries(parts)) p.build(scene, `cover-${k}`);
}
