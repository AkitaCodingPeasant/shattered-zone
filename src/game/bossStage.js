import * as THREE from 'three';
import { ELEMENT_TRIO } from '../data/bossSpawns.js';
import { makeBossModel, poseIronFists } from './bossModels.js';
import { poseBaron } from './baronMotion.js';
import { poseChibi, poseChibiFeet, updateChibiProps } from './chibi.js';
import { collectorStance, poseCollector } from './collectorMotion.js';
import { makeTrioModel } from './elementTrio.js';
import { poseRavenCape } from './ravenModel.js';
import { poseRonin } from './roninMotion.js';

/** 用自己骨架擺姿勢的 Boss：待機時在 poseChibi() 之後再呼叫。bossClips.js 的 Boss 用模型自帶的 ownPose */
const STANCES = {
  ironFist: (mesh, st) => poseIronFists(mesh, st),
  ronin: (mesh) => poseRonin(mesh, false, null),
  baron: (mesh, st) => poseBaron(mesh, st),
  collector: (mesh, st) => poseCollector(mesh, collectorStance({ moving: 0, running: false, alert: 0 }, mesh.userData.gait), { time: st.time }),
  whiteRaven: (mesh, st) => poseRavenCape(mesh, st),
  raven: (mesh, st) => poseRavenCape(mesh, st),
};

/** 展示用的 Boss：站著待機、可以轉。elementTrio 是三人並排 */
export class BossFigure {
  constructor(id) {
    this.id = id;
    this.root = new THREE.Group();
    this.members = id === 'elementTrio' ? Object.keys(ELEMENT_TRIO).map(makeTrioModel) : [makeBossModel(id)];
    this.members.forEach((mesh, n) => { mesh.position.x = (n - (this.members.length - 1) / 2) * 1.4; this.root.add(mesh); });
    this.pose(0, 0);
    this.root.updateMatrixWorld(true);
    /** 頭的高度，鏡頭用它取景 */
    this.headY = this.members[0].userData.head.getWorldPosition(new THREE.Vector3()).y;
  }

  pose(time, dt) {
    const st = { time, dt, moving: 0, aimK: 0 };
    for (const mesh of this.members) {
      poseChibiFeet(mesh, dt, 0, 0);
      poseChibi(mesh, st);
      if (STANCES[this.id]) STANCES[this.id](mesh, st);
      else mesh.userData.ownPose?.({ time, dt, moving: false, running: false });
      updateChibiProps(mesh, st);
    }
  }
}
