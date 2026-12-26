import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 角色合併（測試中，目前只有角色預覽的「合併樣本」使用）：
 * 把角色身上幾十個零件合成一兩個骨架網格，減少繪製次數。
 *
 * 每個零件只跟著一根骨頭（最近的活動節點），不會彎曲變形。骨頭就是原本的活動節點，
 * poseChibi() 等動作函式照舊移動它們。顏色、粗糙度、金屬感與自發光逐頂點保存，
 * 單面與雙面材質分成兩個網格。換盔甲、武器或髮型後要重新合併。
 */
const IDENTITY = new THREE.Matrix4();
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();
const _n = new THREE.Vector3(), _s = new THREE.Vector3();

function mergedMaterial(side) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute vec2 surf;\nattribute vec3 glow;\nvarying vec2 vSurf;\nvarying vec3 vGlow;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSurf = surf;\n  vGlow = glow;');
    shader.fragmentShader = `varying vec2 vSurf;\nvarying vec3 vGlow;\n${shader.fragmentShader}`
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      // 整隻發光（受擊、預警）時蓋過零件自己的光，和 tintChibi 對原本材質的做法相同
      .replace('#include <emissivemap_fragment>', 'if (emissive == vec3(0.0)) totalEmissiveRadiance += vGlow;');
  };
  material.customProgramCacheKey = () => 'chibi-merge';
  return material;
}

/** 零件烘進骨頭座標後的幾何 */
function bake(mesh, bone, index) {
  const source = mesh.geometry, mat = mesh.material;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', source.attributes.position.clone());
  g.setAttribute('normal', source.attributes.normal.clone());
  const count = g.attributes.position.count;
  const order = source.index ? Array.from(source.index.array) : Array.from({ length: count }, (_, i) => i);
  _m.multiplyMatrices(_inv.copy(bone.matrixWorld).invert(), mesh.matrixWorld);
  g.applyMatrix4(_m);
  if (_m.determinant() < 0) for (let i = 0; i < order.length; i += 3) [order[i], order[i + 1]] = [order[i + 1], order[i]];
  g.setIndex(order);
  // 骨架只用骨頭矩陣轉法線；骨頭本身壓扁時（靴子），先除以比例平方才會等於正確的法線
  _s.copy(bone.scale);
  const normal = g.attributes.normal;
  for (let i = 0; i < count; i++) {
    _n.fromBufferAttribute(normal, i).divide(_s).divide(_s).normalize();
    normal.setXYZ(i, _n.x, _n.y, _n.z);
  }
  const fill = (name, values, Type = Float32Array) => {
    const array = new Type(count * values.length);
    for (let i = 0; i < count; i++) array.set(values, i * values.length);
    g.setAttribute(name, new THREE.BufferAttribute(array, values.length));
  };
  fill('color', mat.color.toArray());
  fill('surf', [mat.roughness, mat.metalness]);
  fill('glow', mat.emissive.clone().multiplyScalar(mat.emissiveIntensity).toArray());
  fill('skinIndex', [index, 0, 0, 0], Uint16Array);
  fill('skinWeight', [1, 0, 0, 0]);
  return g;
}

const mergeable = ({ isMesh, isSkinnedMesh, isInstancedMesh, material: m }) => isMesh && !isSkinnedMesh && !isInstancedMesh
  && m.isMeshStandardMaterial && !m.transparent && !m.map && !m.vertexColors && !m.flatShading;

/** 合併 char 目前看得到的零件。回傳 { before, after } 網格數（不含平常隱藏的道具） */
export function mergeChibi(char) {
  const u = char.userData;
  char.updateWorldMatrix(true, true);
  const bones = [u.inner, u.head, u.hands.r, u.hands.l, ...u.boots, u.pivot, u.lever, u.weaponMechanism].filter(Boolean);
  // 會單獨出現或移動的道具維持原樣
  const separate = new Set([u.glow, u.ramrod, u.arrow]);
  const groups = new Map(), used = [], hidden = [];
  let before = 0, left = 0;
  const visit = (o, bone) => {
    if (separate.has(o)) return;
    if (!o.visible) { hidden.push(o); return; }
    if (bones.includes(o)) bone = o;
    if (o.isMesh) {
      before++;
      if (bone && mergeable(o)) {
        const { side } = o.material;
        if (!groups.has(side)) groups.set(side, []);
        groups.get(side).push(bake(o, bone, bones.indexOf(bone)));
        used.push(o);
      } else left++;
    }
    for (const child of o.children) visit(child, bone);
  };
  visit(u.inner, null);
  visit(u.feet, null);

  const skeleton = new THREE.Skeleton(bones, bones.map(() => IDENTITY.clone()));
  u.merged = [...groups].map(([side, parts]) => {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new THREE.SkinnedMesh(geometry, mergedMaterial(side));
    mesh.name = '合併角色';
    mesh.castShadow = true;
    // 自動計算要逐頂點套骨架，而且不會隨動作更新，直接給一個涵蓋全身與長武器的範圍
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.6);
    mesh.bind(skeleton, IDENTITY);
    u.inner.add(mesh);
    return mesh;
  });
  // 原本的零件拿掉；自己是活動節點、或底下還掛著東西的要留在原位，只是不畫
  for (const o of [...used, ...hidden]) {
    if (bones.includes(o) || o.children.length) o.layers.disableAll();
    else o.removeFromParent();
  }
  u.matsDirty = true;
  return { before, after: left + u.merged.length };
}

export function disposeMergedChibi(char) {
  const { merged } = char.userData;
  if (!merged) return;
  merged[0]?.skeleton.dispose();
  for (const mesh of merged) {
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
}
