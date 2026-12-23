import * as THREE from 'three';
import { CELL } from '../config.js';
import { LEVEL_H } from '../data/terrain.js';
import { PLATFORM_JOIN_LEVELS } from '../data/surfaces.js';

const JOIN_TOLERANCE = LEVEL_H * PLATFORM_JOIN_LEVELS;
const RAY = new THREE.Ray();
const HIT = new THREE.Vector3();

/** 將樓板矩形換成世界座標，厚度從行走面往下量。 */
export function platformDecks(platforms = [], links = []) {
  return platforms.map((platform) => {
    const height = platform.level * LEVEL_H;
    const rects = platform.rects.map(([x, z, w, d]) => ({
      x0: x * CELL, x1: (x + w) * CELL, z0: z * CELL, z1: (z + d) * CELL,
    }));
    return {
      ...platform, height, rects, cellRects: platform.rects,
      links: links.filter((link) => link.platform === platform.id),
      slabs: rects.map(({ x0, x1, z0, z1 }) => new THREE.Box3(
        new THREE.Vector3(x0, height - platform.thickness, z0), new THREE.Vector3(x1, height, z1),
      )),
    };
  });
}

const within = (value, lo, hi) => value >= lo && value < hi;
export const deckContains = (deck, x, z, margin = 0) =>
  deck.rects.some(({ x0, x1, z0, z1 }) => within(x, x0 - margin, x1 + margin) && within(z, z0 - margin, z1 + margin));
export const atDeckHeight = (deck, y) => Math.abs(y - deck.height) <= JOIN_TOLERANCE;

/** 樓板外側只在已指定的接點接回相同高度的地形。 */
function joinsGround(world, deck, x, z) {
  const inLink = deck.links.some(({ edge }) => deck.rects.some(({ x0, x1, z0, z1 }) => {
    if (edge === 'west') return within(z, z0, z1) && within(x, x0 - CELL, x0);
    if (edge === 'east') return within(z, z0, z1) && within(x, x1, x1 + CELL);
    if (edge === 'north') return within(x, x0, x1) && within(z, z0 - CELL, z0);
    return edge === 'south' && within(x, x0, x1) && within(z, z1, z1 + CELL);
  }));
  return inLink && !world.isSolid(...world.toCell(x, z)) && atDeckHeight(deck, world.heightAt(x, z));
}

const STEPS = [['north', 0, -1], ['south', 0, 1], ['west', -1, 0], ['east', 1, 0]]; // 與 passOrth 的方向順序相同

/**
 * 尋路用的橋面節點，編號接在地面格之後（見 World.navNode）。
 *   cells、decks  每個橋面節點所在的地圖格、所屬樓板
 *   nodes         Map<樓板, Map<地圖格, 節點>>
 *   next          每個橋面節點往四方向走到的節點（-1 = 欄杆）
 *   links         Map<地面格 × 4 + 方向, 節點>：從地面走上橋的接點；-1 = 同高但沒有接點，被欄杆擋住
 */
export function buildDeckNav(world) {
  const { W, solid } = world, N = solid.length;
  const cells = [], decks = [], nodes = new Map(), links = new Map();
  for (const deck of world.decks) {
    const own = new Map();
    nodes.set(deck, own);
    for (const [x, z, w, d] of deck.cellRects) {
      for (let cz = z; cz < z + d; cz++) for (let cx = x; cx < x + w; cx++) {
        const cell = cz * W + cx;
        if (own.has(cell)) continue;
        own.set(cell, N + cells.length);
        cells.push(cell);
        decks.push(deck);
      }
    }
  }
  const next = new Int32Array(cells.length * 4).fill(-1);
  cells.forEach((cell, i) => {
    const deck = decks[i], own = nodes.get(deck);
    const cx = cell % W, cz = (cell / W) | 0;
    STEPS.forEach(([, dx, dz], d) => {
      if (!world.inBounds(cx + dx, cz + dz)) return;
      const other = cell + dx + dz * W;
      if (own.has(other)) { next[i * 4 + d] = own.get(other); return; }
      if (!atDeckHeight(deck, world.cellHeight(cx + dx, cz + dz))) return;
      const joined = joinsGround(world, deck, (cx + dx + 0.5) * CELL, (cz + dz + 0.5) * CELL);
      if (joined) next[i * 4 + d] = other;
      links.set(other * 4 + (d ^ 1), joined ? N + i : -1);
    });
  });
  return { cells, decks, nodes, next, links };
}

/** 半徑 radius 的圓在 (x, z) 是否完全由橋面與接點支撐 */
export function fitsOnDeck(world, deck, x, z, radius) {
  const supported = (px, pz) => deckContains(deck, px, pz) || joinsGround(world, deck, px, pz);
  return supported(x, z) && supported(x - radius, z) && supported(x + radius, z) &&
    supported(x, z - radius) && supported(x, z + radius);
}

/** 橋面邊緣視為欄杆。角色可沿欄杆滑動，以腳下的接點切換行走面。 */
export function stepOnDeck(world, deck, pos, dx, dz, radius) {
  const fits = (x, z) => fitsOnDeck(world, deck, x, z, radius);
  const x = pos.x + dx, z = pos.z + dz;
  let blocked = false;
  if (fits(x, z)) {
    pos.x = x;
    pos.z = z;
  } else {
    blocked = true;
    if (fits(x, pos.z)) pos.x = x;
    if (fits(pos.x, z)) pos.z = z;
  }
  pos.y = deckContains(deck, pos.x, pos.z) ? deck.height : world.heightAt(pos.x, pos.z);
  return blocked;
}

/** 回傳射線首次碰到實心樓板的距離。方向用水平距離參數，dy 可為俯仰斜率。 */
export function deckRayDistance(decks, x, y, z, dx, dy, dz, limit) {
  if (!decks.length) return limit;
  RAY.origin.set(x, y, z);
  RAY.direction.set(dx, dy, dz);
  const mag2 = RAY.direction.lengthSq();
  if (!mag2) return limit;
  for (const deck of decks) for (const slab of deck.slabs) {
    if (slab.containsPoint(RAY.origin)) return 0;
    if (RAY.intersectBox(slab, HIT)) {
      const distance = HIT.sub(RAY.origin).dot(RAY.direction) / mag2;
      if (distance >= 0) limit = Math.min(limit, distance);
    }
  }
  return limit;
}

export function buildPlatformMeshes(scene, decks) {
  return decks.map((deck) => {
    const group = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: deck.material === 'timber' ? 0x6c4831 : 0x827970, roughness: 0.88 });
    const rail = new THREE.MeshStandardMaterial({ color: 0x372d24, roughness: 0.9 });
    const add = (w, h, d, x, y, z, material) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    };
    const addSuspension = (start, end, fixed, alongX) => {
      const cableHeight = (t) => deck.height + 0.68 + 2.05 * (2 * t - 1) ** 2;
      const point = (distance, y) => alongX ? [distance, y, fixed] : [fixed, y, distance];
      const points = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        return new THREE.Vector3(...point(start + (end - start) * t, cableHeight(t)));
      });
      const curve = new THREE.CatmullRomCurve3(points);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(curve, 36, 0.055, 6, false), rail);
      cable.castShadow = cable.receiveShadow = true;
      group.add(cable);
      for (const endPoint of [start, end]) add(0.3, 2.86, 0.3, ...point(endPoint, deck.height + 1.43), wood);
      for (let distance = start + 1.25; distance < end; distance += 1.25) {
        const top = cableHeight((distance - start) / (end - start));
        add(0.045, top - deck.height, 0.045, ...point(distance, (top + deck.height) / 2), rail);
      }
    };
    for (const { x0, x1, z0, z1 } of deck.rects) {
      const w = x1 - x0, d = z1 - z0;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      add(w, deck.thickness, d, cx, deck.height - deck.thickness / 2, cz, wood);
      if (deck.style === 'roof') continue;
      const horizontal = deck.links.some(({ edge }) => edge === 'west' || edge === 'east');
      const vertical = deck.links.some(({ edge }) => edge === 'north' || edge === 'south');
      const suspensionX = horizontal === vertical ? w >= d : horizontal;
      // 板縫是表面標記，抬離板面並只接收陰影。
      for (let x = x0 + 0.5; x < x1; x += 0.5) {
        const seam = new THREE.Mesh(new THREE.PlaneGeometry(0.026, d), rail);
        seam.rotation.x = -Math.PI / 2;
        seam.position.set(x, deck.height + 0.012, cz);
        seam.receiveShadow = true;
        group.add(seam);
      }
      for (const [edge, x, z, length, across] of [
        ['west', x0 + 0.08, cz, d, false], ['east', x1 - 0.08, cz, d, false],
        ['north', cx, z0 + 0.08, w, true], ['south', cx, z1 - 0.08, w, true],
      ]) {
        if (deck.links.some((link) => link.edge === edge)) continue;
        if (deck.style === 'suspension' && across === suspensionX) {
          if (suspensionX) addSuspension(x0 + 0.15, x1 - 0.15, z, true);
          else addSuspension(z0 + 0.15, z1 - 0.15, x, false);
          continue;
        }
        add(across ? length : 0.14, 0.12, across ? 0.14 : length, x, deck.height + 0.62, z, rail);
        for (let t = 0.16; t < length; t += 2) {
          add(0.14, 0.68, 0.14, across ? x0 + t : x, deck.height + 0.34, across ? z : z0 + t, rail);
        }
      }
    }
    scene.add(group);
    return { deck, group, materials: [wood, rail], faded: false };
  });
}
