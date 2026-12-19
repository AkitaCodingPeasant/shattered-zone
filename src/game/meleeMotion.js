const ready = {
  grip: [0, 0, 0], blade: [0, 0, 0], body: [0, 0, 0], torso: [0, 0, 0],
  frontFoot: [0, 0, 0], backFoot: [0, 0, 0],
};

/** 依前搖或收招進度取樣，敵人前搖倍率與配件修改後的節奏也會套用。 */
export function meleeMotion(pose) {
  const step = pose?.s;
  if (!step?.impactPose) return null;

  let from, to, progress;
  let striking = false;
  if (pose.phase === 'windup') {
    const load = 0.72;
    if (pose.k < load) {
      [from, to, progress] = [ready, step.windupPose, pose.k / load];
    } else {
      [from, to, progress] = [step.windupPose, step.impactPose, (pose.k - load) / (1 - load)];
      striking = true;
    }
  } else {
    const follow = Math.min(0.4, step.followTime / step.recover);
    if (pose.k < follow) {
      [from, to, progress] = [step.impactPose, step.followPose, pose.k / follow];
    } else {
      [from, to, progress] = [step.followPose, ready, (pose.k - follow) / (1 - follow)];
    }
  }

  const blend = progress * progress * (striking ? 1 : 3 - 2 * progress);
  const motion = { front: step.front };
  for (const part of Object.keys(ready)) {
    motion[part] = from[part].map((value, axis) => value + (to[part][axis] - value) * blend);
  }
  return motion;
}
