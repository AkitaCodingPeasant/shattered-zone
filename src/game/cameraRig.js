import { CAMERA } from '../config.js';

/**
 * 戰局鏡頭的方向：J／K 旋轉、L 切換俯視角。只管角度，跟隨與震動在 raid.updateCamera。
 *
 * yaw：繞 y 軸的角度（弧度），0 = 鏡頭在玩家南側、朝北看，增加 = 視角往左轉
 * pitch：俯角（弧度），90° = 正上方
 */
const HOLD_DELAY = 0.18;                  // 按住超過幾秒才開始連續旋轉（短按不會轉動）
const DOUBLE_TAP = 0.3;                   // 兩次按下相隔幾秒內算連按
const TURN_SPEED = (130 * Math.PI) / 180; // 按住時每秒轉多少
const FOLLOW = 12;                        // 鏡頭追上目標角度的速度，越大越快
const TILT = Math.atan2(CAMERA.height, CAMERA.back);
const TOP = Math.PI / 2;
const DISTANCE = Math.hypot(CAMERA.height, CAMERA.back);
const TURN_KEYS = [['KeyJ', 1], ['KeyK', -1]];

export class CameraRig {
  constructor() {
    this.yaw = this.targetYaw = 0;
    this.pitch = this.targetPitch = TILT;
    this.zoom = 1;    // 鏡頭距離的倍率（演出用，見 cutscene.js）
    this.roll = 0;    // 畫面傾斜（弧度，演出用）
    this.time = 0;
    this.tap = null;  // 上一次按下：{ code, at, yaw 當時的目標角度 }
    this.hold = null; // 正按著的旋轉鍵：{ code, dir, t }
  }

  /** 記錄這次按下，回傳它接續的上一次按下（不算連按時是 null） */
  tapped(code) {
    const last = this.tap;
    const first = last?.code === code && this.time - last.at <= DOUBLE_TAP ? last : null;
    this.tap = first ? null : { code, at: this.time, yaw: this.targetYaw };
    return first;
  }

  handleInput(dt, input) {
    this.time += dt;
    for (const [code, dir] of TURN_KEYS) {
      if (!input.wasPressed(code)) continue;
      const first = this.tapped(code);
      // 連按：從第一下的角度算起剛好 90 度，這次按住不再連續旋轉
      if (first) this.targetYaw = first.yaw + (dir * Math.PI) / 2;
      this.hold = first ? null : { code, dir, t: 0 };
    }
    if (this.hold && !input.isDown(this.hold.code)) this.hold = null;
    if (this.hold) {
      this.hold.t += dt;
      if (this.hold.t > HOLD_DELAY) this.targetYaw += this.hold.dir * TURN_SPEED * dt;
    }
    if (input.wasPressed('KeyL')) {
      if (this.tapped('KeyL')) {
        this.hold = null;
        this.targetPitch = TILT;
        this.targetYaw = Math.round(this.yaw / (Math.PI * 2)) * Math.PI * 2; // 走最短的方向轉回去
      } else this.targetPitch = this.targetPitch === TOP ? TILT : TOP;
    }
  }

  /** 平滑轉向目標角度，回傳這一幀 yaw 轉了多少 */
  update(dt) {
    const k = 1 - Math.exp(-dt * FOLLOW), before = this.yaw;
    const step = (now, target) => (Math.abs(target - now) < 1e-4 ? target : now + (target - now) * k);
    this.yaw = step(this.yaw, this.targetYaw);
    this.pitch = step(this.pitch, this.targetPitch);
    return this.yaw - before;
  }

  /** 把鏡頭擺到看著 (x, y, z) 的位置。正上方時 lookAt 沒有固定的朝向，所以直接設角度 */
  place(camera, x, y, z) {
    const distance = DISTANCE * this.zoom, flat = Math.cos(this.pitch) * distance;
    camera.position.set(x + Math.sin(this.yaw) * flat, y + Math.sin(this.pitch) * distance, z + Math.cos(this.yaw) * flat);
    this.face(camera);
  }

  /** 讓物件和鏡頭同方向：平面（法線 +z）會正對鏡頭 */
  face(object) { object.rotation.set(-this.pitch, this.yaw, this.roll, 'YXZ'); }
}

/** 水平向量繞 y 軸轉 angle（和 yaw 同方向）；螢幕方向的 (右, 下) 轉成世界座標也用這個 */
export function turnFlat(v, angle) {
  const s = Math.sin(angle), c = Math.cos(angle), { x, z } = v;
  v.x = x * c + z * s;
  v.z = z * c - x * s;
  return v;
}
