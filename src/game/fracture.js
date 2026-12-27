// 把一面牆切成不規則的碎塊（wallBlast.js 用）。沒炸開時相鄰碎塊的外表面共用同一條邊，拼起來是完整的一面；
// 牆內看不到的那一端縮小並長短不一，飛出來才像敲碎的石塊，不像切好的磚。
import * as THREE from 'three';

/** 用直線 n·p <= d 裁切凸多邊形，保留小於的那一側 */
function clip(poly, nx, ny, d) {
  const out = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length], da = a[0] * nx + a[1] * ny - d, db = b[0] * nx + b[1] * ny - d;
    if (da <= 0) out.push(a);
    if (da * db < 0) out.push([a[0] + (b[0] - a[0]) * da / (da - db), a[1] + (b[1] - a[1]) * da / (da - db)]);
  });
  return out;
}

/** 在矩形裡撒點，spacing(u, v) 是附近碎塊的大小（公尺） */
function scatter([u0, v0, u1, v1], spacing, rnd) {
  const sites = [];
  for (let misses = 0; misses < 260;) {
    const u = u0 + (u1 - u0) * rnd(), v = v0 + (v1 - v0) * rnd(), r = spacing(u, v);
    if (sites.some((s) => (s[0] - u) ** 2 + (s[1] - v) ** 2 < r * r)) misses++;
    else { sites.push([u, v]); misses = 0; }
  }
  return sites;
}

/**
 * 一片牆板切成碎塊，回傳 [{ center, size, geometry }]，geometry 以 center 為原點。
 * rect：牆板在自己平面上的範圍 [u0, v0, u1, v1]；place(u, v, w)：換成場景的位置，w = 0 是外表面、往內增加到 depth。
 * geometry 的 skin 屬性 [貼圖 u, 貼圖 v, 是不是原本的表面]，單位是公尺，貼圖才會跨碎塊連續。
 */
export function fracture({ rect, depth, spacing, place }, rnd) {
  const [u0, v0, u1, v1] = rect, sites = scatter(rect, spacing, rnd), edge = (u, v) => Math.min(u - u0, u1 - u, v - v0, v1 - v) < 1e-4;
  const pieces = [];
  for (const site of sites) {
    let poly = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
    for (const other of sites) {
      if (other === site) continue;
      const nx = other[0] - site[0], ny = other[1] - site[1];
      poly = clip(poly, nx, ny, (other[0] ** 2 + other[1] ** 2 - site[0] ** 2 - site[1] ** 2) / 2);
    }
    if (poly.length < 3) continue;
    // 靠邊的碎塊兩端一樣大，牆頂和轉角才不會有洞
    const rim = poly.some(([u, v]) => edge(u, v)), taper = rim ? 1 : 0.55 + rnd() * 0.35, deep = rim ? depth : depth * (0.65 + rnd() * 0.35);
    const outer = poly.map(([u, v]) => place(u, v, 0));
    const inner = poly.map(([u, v]) => place(site[0] + (u - site[0]) * taper, site[1] + (v - site[1]) * taper, deep));
    pieces.push(solid(outer, inner, poly.map((a, i) => { const b = poly[(i + 1) % poly.length]; return edge(...a) && edge(...b) && (Math.abs(a[0] - b[0]) < 1e-4 || Math.abs(a[1] - b[1]) < 1e-4); })));
  }
  return pieces;
}

/** 由外側與內側兩圈頂點圍成的凸塊；skinned[i]：第 i 條邊的側面是不是牆原本的表面 */
function solid(outer, inner, skinned) {
  const box = new THREE.Box3().setFromPoints([...outer, ...inner]);
  const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const position = [], normal = [], skin = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  const face = (points, real) => {
    n.crossVectors(a.subVectors(points[1], points[0]), b.subVectors(points[2], points[0])).normalize();
    if (n.dot(a.subVectors(points[0], center)) < 0) { points = [...points].reverse(); n.negate(); }
    for (let k = 1; k < points.length - 1; k++) for (const p of [points[0], points[k], points[k + 1]]) {
      position.push(p.x - center.x, p.y - center.y, p.z - center.z);
      normal.push(n.x, n.y, n.z);
      skin.push(Math.abs(n.x) > 0.6 ? p.z : p.x, Math.abs(n.y) > 0.6 ? p.z : p.y, real ? 1 : 0);
    }
  };
  face(outer, true);
  face(inner, false);
  outer.forEach((p, i) => { const j = (i + 1) % outer.length; face([p, outer[j], inner[j], inner[i]], skinned[i]); });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('skin', new THREE.Float32BufferAttribute(skin, 3));
  return { center, size, geometry };
}
