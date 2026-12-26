import * as THREE from 'three';
import { brass, darkSilver, material, mesh, plate, silver, slab, stud, y } from './bossGear.js';

const sides = [-1, 1];
const wool = material(0x363741, 0.94);
const lining = material(0x84202c, 0.95);
const collarCloth = material(0x4a4c58, 0.92);
const steel = material(0x858d99, 0.5, 0.3);
const iron = material(0x737983, 0.55, 0.3);
const hollow = material(0x0b0c0f, 0.95);
const gold = material(0xc79b4c, 0.48, 0.35);
const strap = material(0x3d2c25, 0.9);
const glove = material(0x2a2b32, 0.85);
const greyHair = material(0x96959e, 0.86);
wool.side = lining.side = THREE.DoubleSide;

/** 一圈圈截面縫成布料。point(t, u) 回傳座標，t 由上到下，u 沿著身體繞。 */
function fabric(rows, segments, point, mat) {
  const positions = [], faces = [];
  for (let row = 0; row < rows.length; row++) {
    for (let col = 0; col <= segments; col++) {
      positions.push(...point(rows[row], col / segments));
      if (!row || !col) continue;
      const i = row * (segments + 1) + col, prev = i - segments - 1;
      faces.push(prev - 1, prev, i, prev - 1, i, i - 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return mesh(geometry, mat, 0, 0, 0);
}

// 長擺軍禮服：上身貼身，腰部以下散開，前後開衩。
function coat() {
  const g = new THREE.Group();
  const shell = mesh(new THREE.CapsuleGeometry(0.285, 0.28, 6, 16), wool, 0, y(0.565), 0);
  shell.scale.set(1.08, 1, 0.9);
  g.add(shell);
  for (const s of sides) {
    const skirt = (t, u) => {
      const a = 0.17 + 0.2 * t + u * (Math.PI - 0.27 - 0.32 * t);
      const fold = 1 + 0.045 * t * Math.sin(u * Math.PI * 5);
      const r = 0.312 + 0.115 * t;
      return [s * r * Math.sin(a) * fold, y(0.47 - 0.33 * t), r * 0.88 * Math.cos(a) * fold];
    };
    g.add(fabric([0, 0.25, 0.5, 0.75, 1], 20, skirt, wool),
      // 下襬的暗金滾邊
      fabric([0, 1], 20, (t, u) => {
        const [x, h, z] = skirt(1 - 0.07 * (1 - t), u);
        return [x * 1.012, h, z * 1.012];
      }, gold));
  }
  const belt = mesh(new THREE.CylinderGeometry(0.319, 0.323, 0.072, 24), strap, 0, y(0.468), 0);
  belt.scale.z = 0.88;
  g.add(belt, slab(0.1, 0.082, 0.026, 0.006, gold, 0, y(0.468), 0.286), slab(0.058, 0.043, 0.012, 0.003, strap, 0, y(0.468), 0.305));
  // 高領
  const collar = mesh(new THREE.CylinderGeometry(0.232, 0.262, 0.13, 20, 1, true, 0.3, Math.PI * 2 - 0.6), collarCloth, 0, y(0.905), -0.01);
  collar.material.side = THREE.DoubleSide;
  g.add(collar);
  return g;
}

// 舊胸甲：中央起稜，邊緣包暗金。
function breastplate() {
  const g = new THREE.Group();
  const outline = [[-0.2, 0.135], [-0.09, 0.165], [0, 0.125], [0.09, 0.165], [0.2, 0.135], [0.236, 0.02],
    [0.19, -0.12], [0, -0.175], [-0.19, -0.12], [-0.236, 0.02]];
  g.add(plate(outline, 0.12, 0.014, gold, 0, y(0.69), 0.196),
    plate(outline.map(([x, h]) => [x * 0.9, h * 0.89]), 0.1, 0.018, steel, 0, y(0.69), 0.232));
  const ridge = plate([[-0.028, 0.095], [0, 0.11], [0.028, 0.095], [0, -0.15]], 0.028, 0.008, darkSilver, 0, y(0.69), 0.3);
  g.add(ridge);
  for (const s of sides) {
    for (const h of [0.765, 0.69, 0.615]) g.add(stud(0.019, brass, s * 0.115, y(h), 0.302));
    const band = slab(0.056, 0.2, 0.05, 0.008, strap, s * 0.175, y(0.845), 0.13);
    band.rotation.set(-0.75, 0, s * 0.12);
    g.add(band);
  }
  return g;
}

// 右肩金穗肩章；左肩披著短披肩，內襯暗紅。
function shoulders() {
  const g = new THREE.Group();
  const pad = slab(0.2, 0.05, 0.225, 0.02, gold, 0.292, y(0.835), 0);
  pad.rotation.z = -0.32;
  g.add(pad);
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2.5;
    const tassel = mesh(new THREE.CylinderGeometry(0.015, 0.012, 0.085, 6), brass, 0.317 + 0.078 * Math.cos(a), y(0.765), 0.118 * Math.sin(a));
    g.add(tassel);
  }
  // u 從左胸繞過肩外側到右背
  const drape = (scale) => (t, u) => {
    const a = -0.45 - u * 3.3;
    const flare = Math.sin(t * Math.PI / 2);
    const fold = 1 + 0.055 * flare * Math.sin(u * Math.PI * 8);
    const r = (0.2 + 0.225 * flare) * scale * fold;
    const drop = 0.2 + 0.39 * Math.sin(Math.min(1, 0.2 + u * 1.1) * Math.PI / 2);
    return [r * Math.sin(a), y(0.95 - 0.13 * flare - drop * t ** 1.5), r * 0.98 * Math.cos(a) - 0.015];
  };
  const rows = [0, 0.15, 0.32, 0.55, 0.78, 1];
  g.add(fabric(rows, 36, drape(1), wool), fabric(rows, 36, drape(0.965), lining),
    fabric([0.94, 1.015], 36, drape(1.008), gold));
  const clasp = stud(0.04, gold, -0.13, y(0.86), 0.245);
  clasp.scale.z = 0.5;
  g.add(clasp);
  return g;
}

// 腰側的牢房鑰匙圈
function keyRing() {
  const g = new THREE.Group();
  g.position.set(0.315, y(0.4), 0.16);
  g.rotation.y = 1.05;
  g.add(mesh(new THREE.TorusGeometry(0.068, 0.011, 6, 20), iron, 0, 0, 0));
  for (const [i, a] of [-0.75, -0.3, 0.12, 0.6].entries()) {
    const key = new THREE.Group();
    key.position.set(0.068 * Math.sin(a), -0.068 * Math.cos(a), 0.012 * (i % 2 ? 1 : -1));
    key.rotation.z = a * 0.6;
    const mat = i % 2 ? brass : silver;
    key.add(mesh(new THREE.TorusGeometry(0.02, 0.007, 5, 10), mat, 0, -0.018, 0),
      slab(0.012, 0.11, 0.01, 0.002, mat, 0, -0.092, 0),
      slab(0.034, 0.028, 0.01, 0.002, mat, 0.018, -0.133, 0));
    g.add(key);
  }
  return g;
}

// 落腮鬍外面罩著鐵口枷：原本是給囚犯戴的刑具。
function headgear() {
  const g = new THREE.Group();
  const band = (r, half, top, bottom, mat) => {
    const start = Math.acos(top / r), end = Math.acos(bottom / r);
    return mesh(new THREE.SphereGeometry(r, 20, 6, Math.PI / 2 - half, half * 2, start, end - start), mat, 0, 0, 0);
  };
  g.add(band(0.311, 2.05, -0.055, -0.29, greyHair));
  const muzzle = band(0.333, 0.83, -0.07, -0.262, iron);
  muzzle.material.side = THREE.DoubleSide;
  g.add(muzzle);
  for (const a of [-0.42, -0.21, 0, 0.21, 0.42]) {
    // 呼吸縫
    const slit = slab(0.026, 0.105, 0.012, 0.004, hollow, 0.3 * Math.sin(a), -0.158, 0.3 * Math.cos(a));
    slit.rotation.set(0.5, a, 0, 'YXZ');
    g.add(slit);
  }
  for (const [h, r] of [[-0.066, 0.329], [-0.246, 0.226]]) {
    const rim = mesh(new THREE.TorusGeometry(r, 0.013, 6, 20, 1.66), darkSilver, 0, h, 0);
    rim.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 0.83);
    g.add(rim);
  }
  const belt = mesh(new THREE.CylinderGeometry(0.325, 0.316, 0.046, 24, 1, true, 0.78, Math.PI * 2 - 1.56), strap, 0, -0.105, 0);
  belt.material.side = THREE.DoubleSide;
  g.add(belt);
  for (const s of sides) {
    g.add(stud(0.026, brass, s * 0.236, -0.105, 0.228));
    const brow = slab(0.105, 0.022, 0.024, 0.007, greyHair, s * 0.105, 0.084, 0.267);
    brow.rotation.set(-0.2, s * 0.32, s * 0.2);
    g.add(brow);
  }
  return g;
}

/** 腥紅的發光部分：槍管上緣與斧面，平常只有刻紋，蓄力與開火時由 setRuneGlow(0～1) 控制。 */
const barrelGlow = new THREE.BoxGeometry(0.03, 0.012, 1.02);
const bladeGlow = new THREE.OctahedronGeometry(1).scale(0.036, 0.075, 0.36);
const flashGeometry = new THREE.OctahedronGeometry(1);
const tracerGeometry = new THREE.BoxGeometry(0.03, 0.03, 1).translate(0, 0, 0.5);
const flashMaterial = new THREE.MeshBasicMaterial({ color: 0xff7a55, toneMapped: false });
const tracerMaterial = new THREE.MeshBasicMaterial({ color: 0xff3a35, transparent: true, opacity: 0.8, depthWrite: false });
const magazineGeometry = new THREE.BoxGeometry(0.075, 0.24, 0.115);
const magazineMaterial = new THREE.MeshStandardMaterial({ color: 0x6a1820, emissive: 0xff2a2a, emissiveIntensity: 0.55, roughness: 0.4 });
for (const o of [barrelGlow, bladeGlow, flashGeometry, tracerGeometry, flashMaterial, tracerMaterial, magazineGeometry, magazineMaterial]) o.userData.shared = true;

export const BARON_MUZZLE = [0, 0.062, 1.47];

function addEffects(char) {
  const u = char.userData;
  const glow = (geometry, h, z) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
      color: 0xff3030, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    m.position.set(0, h, z);
    m.visible = false;
    u.weaponMesh.add(m);
    return m;
  };
  const glows = [glow(barrelGlow, 0.112, 0.86), glow(bladeGlow, -0.14, 1.18)];
  u.setRuneGlow = (k) => {
    for (const m of glows) {
      m.visible = k > 0.01;
      m.material.opacity = 0.75 * k;
    }
  };
  const flash = new THREE.Mesh(flashGeometry, flashMaterial);
  const tracer = new THREE.Mesh(tracerGeometry, tracerMaterial);
  flash.position.set(...BARON_MUZZLE);
  tracer.position.set(...BARON_MUZZLE);
  flash.visible = tracer.visible = false;
  u.weaponMesh.add(flash, tracer);
  const magazine = new THREE.Mesh(magazineGeometry, magazineMaterial);
  // 換彈時左手拿的新彈匣，與退掉落地的舊彈匣，位置由 poseBaron 更新
  const spent = magazine.clone();
  spent.userData.eject = {};
  magazine.visible = spent.visible = false;
  u.hands.l.add(magazine);
  char.add(spent);
  u.baron = { flash, tracer, magazine, spent };
}

let parts;
export function outfitBaron(char) {
  parts ??= {
    armor: new THREE.Group().add(coat(), breastplate(), shoulders(), keyRing()),
    head: headgear(),
    glove: new THREE.Group().add(mesh(new THREE.SphereGeometry(0.096, 12, 9), glove, 0, 0, 0),
      mesh(new THREE.CylinderGeometry(0.088, 0.108, 0.09, 12).rotateX(Math.PI / 2), collarCloth, 0, 0, -0.095),
      mesh(new THREE.CylinderGeometry(0.111, 0.111, 0.02, 12).rotateX(Math.PI / 2), gold, 0, 0, -0.135)),
    boot: mesh(new THREE.CylinderGeometry(0.093, 0.083, 0.2, 12), glove, 0, 0.1, -0.02),
  };
  const u = char.userData;
  char.scale.set(1.17, 1.27, 1.15);
  u.head.scale.set(0.95, 0.88, 0.96);
  u.armorGroup.visible = false;
  const armor = parts.armor.clone();
  u.inner.add(armor);
  u.bossArmorParts = [armor];
  u.head.add(parts.head.clone());
  for (const hand of Object.values(u.hands)) hand.add(parts.glove.clone());
  for (const boot of u.boots) boot.add(parts.boot.clone());
  if (u.weaponMesh) addEffects(char);
}
