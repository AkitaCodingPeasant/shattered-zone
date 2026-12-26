import * as THREE from 'three';

// Three.js 每幀會重算場景裡每個物件的世界矩陣，看不見的、不會動的也一樣。這裡把不需要的部分略過。

const skip = () => {};

/** 不會動的物件：現在算好矩陣，之後每幀整棵略過。之後若動了裡面的零件，要再呼叫一次 */
export function freezeMatrices(root) {
  root.updateWorldMatrix(true, true);
  root.updateMatrixWorld = skip;
}

/** 隱藏時略過整棵，重新顯示的那一幀照常更新。隱藏期間要讀 matrixWorld 時，先呼叫 updateWorldMatrix() */
export function skipHiddenMatrices(root) {
  root.updateMatrixWorld = function updateMatrixWorld(force) {
    if (this.visible) THREE.Object3D.prototype.updateMatrixWorld.call(this, force);
  };
}
