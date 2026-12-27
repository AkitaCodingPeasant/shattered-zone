import * as THREE from 'three';
import { jointNodes, restJoints } from './reloadMotion.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 角色合併：把角色身上幾十個零件合成一兩個骨架網格，減少繪製次數。
 * 戰局的一般敵人與傭兵使用（raid.mergeVisible），玩家和 Boss 維持零件。
 *
 * 每個零件只跟著一根骨頭（最近的活動節點），不會彎曲變形。骨頭就是原本的活動節點，
 * poseChibi() 等動作函式照舊移動它們。顏色、粗糙度、金屬感與自發光逐頂點保存，
 * 單面與雙面材質分成兩個網格。
 *
 * 原本的零件會留著：換盔甲、武器、髮型或背包時，chibi.js 先呼叫 unmergeChibi() 拆回零件，改完再合併。
 */
const IDENTITY = new THREE.Matrix4();
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();
const _n = new THREE.Vector3(), _s = new THREE.Vector3();

const templates = new Map();
/** 合併網格的材質樣板。裁切或上色都用它的複製品 */
function mergedMaterial(side) {
  if (templates.has(side)) return templates.get(side);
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
  material.userData.shared = true;
  templates.set(side, material);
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
  // 存原本的顏色與自發光。變暗與閃光由合併後的材質整隻套用（見 chibi.js 的 darkenChibi、tintChibi）
  const { baseEm, darkened } = mat.userData;
  fill('color', mat.color.clone().multiplyScalar(1 / (darkened || 1)).toArray());
  fill('surf', [mat.roughness, mat.metalness]);
  fill('glow', (baseEm?.isColor ? baseEm : mat.emissive).clone().multiplyScalar(mat.emissiveIntensity).toArray());
  fill('skinIndex', [index, 0, 0, 0], Uint16Array);
  fill('skinWeight', [1, 0, 0, 0]);
  return g;
}

const mergeable = ({ isMesh, isSkinnedMesh, isInstancedMesh, material: m }) => isMesh && !isSkinnedMesh && !isInstancedMesh
  && m.isMeshStandardMaterial && !m.transparent && !m.map && !m.vertexColors && !m.flatShading;

/**
 * 合併 char 目前看得到的零件。clip 是角色的視野裁切（makeVisClip），合併後的網格一起裁切、描邊。
 * 回傳 { before, after } 網格數（不含平常隱藏的道具）
 */
export function mergeChibi(char, clip = null) {
  unmergeChibi(char);
  const u = char.userData;
  restJoints(u.joints); // 裝填到一半可能縮小或移開了零件
  char.updateWorldMatrix(true, true);
  const bones = [u.inner, u.head, u.hands.r, u.hands.l, ...u.boots, u.pivot, u.lever, u.weaponMechanism, ...jointNodes(u.joints)].filter(Boolean);
  // 會單獨出現或移動的道具維持原樣
  const separate = new Set([u.glow, u.ramrod, u.arrow, u.reloadProps?.held, u.reloadProps?.spent]);
  const groups = new Map(), replaced = [];
  let before = 0, left = 0, dark = 0;
  const visit = (o, bone, shown) => {
    if (separate.has(o)) return;
    if (bones.includes(o)) bone = o;
    shown &&= o.visible;
    if (o.isMesh && bone) {
      const merges = shown && mergeable(o);
      if (merges) {
        const { side } = o.material;
        if (!groups.has(side)) groups.set(side, []);
        groups.get(side).push(bake(o, bone, bones.indexOf(bone)));
        dark = o.material.userData.darkened || dark;
      }
      if (merges || !shown) replaced.push({ mesh: o, bone });
      if (shown) {
        before++;
        if (!merges) left++;
      }
    }
    for (const child of o.children) visit(child, bone, shown);
  };
  visit(u.inner, null, true);
  visit(u.feet, null, true);

  const skeleton = new THREE.Skeleton(bones, bones.map(() => IDENTITY.clone()));
  const meshes = [...groups].map(([side, parts]) => {
    const geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const mesh = new THREE.SkinnedMesh(geometry, mergedMaterial(side));
    mesh.name = '合併角色';
    mesh.castShadow = true;
    // 自動計算要逐頂點套骨架，而且不會隨動作更新，直接給一個涵蓋全身與長武器的範圍
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2.6);
    mesh.bind(skeleton, IDENTITY);
    return mesh;
  });
  if (clip) clip.cover(meshes);
  else for (const mesh of meshes) mesh.material = cloneMergedMaterial(mesh.material);
  for (const { material } of meshes) {
    material.color.setScalar(dark || 1);
    material.emissive.setScalar(0);
    material.userData.darkened = dark;
  }
  u.inner.add(...meshes);

  // 原本的零件離開場景。自己是活動節點、或底下還掛著東西的留在原位，只是不畫
  const detached = [];
  for (const { mesh, bone } of replaced) {
    if (bones.includes(mesh) || mesh.children.length) {
      mesh.userData.mergedOut = true;
      mesh.layers.disableAll();
    } else {
      const offset = new THREE.Matrix4().copy(bone.matrixWorld).invert().multiply(mesh.matrixWorld);
      detached.push({ mesh, bone, offset, parent: mesh.parent });
    }
  }
  for (const { mesh } of detached) mesh.removeFromParent();
  u.merge = { meshes, skeleton, detached, replaced, clip };
  u.matsDirty = true;
  return { before, after: left + meshes.length };
}

function cloneMergedMaterial(source) {
  const material = source.clone();
  delete material.userData.shared;
  material.onBeforeCompile = source.onBeforeCompile;
  material.customProgramCacheKey = source.customProgramCacheKey;
  return material;
}

/** 離開場景的零件跟上骨頭的位置，視野判定才能照原本的零件量範圍（makeVisClip 的 modelBounds） */
export function placeMergedParts(char) {
  const { merge } = char.userData;
  if (merge) for (const { mesh, bone, offset } of merge.detached) mesh.matrixWorld.multiplyMatrices(bone.matrixWorld, offset);
}

/** 拆回原本的零件。沒有合併過就不做事 */
export function unmergeChibi(char) {
  const u = char.userData, { merge } = u;
  if (!merge) return;
  for (const { mesh, parent } of merge.detached) parent.add(mesh);
  for (const { mesh } of merge.replaced) {
    if (!mesh.userData.mergedOut) continue;
    delete mesh.userData.mergedOut;
    mesh.layers.set(0);
  }
  merge.clip?.uncover(merge.meshes);
  merge.skeleton.dispose();
  for (const mesh of merge.meshes) {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    if (!merge.clip) mesh.material.dispose(); // 有裁切的由 clip 保管，下次合併沿用
  }
  u.merge = null;
  u.matsDirty = true;
}
