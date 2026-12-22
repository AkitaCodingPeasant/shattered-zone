/**
 * 敵人 AI 的調校數值。
 *
 * PATHING（尋路）：
 *  frameBudget      每幀最多花多少毫秒算排隊中的路線，超過就留到下一幀
 *  nodeLimit        排隊的路線最多展開幾格（分工、包抄、逃跑都只找附近）
 *  retryDelay       走不到的目標隔幾秒才能再算
 *  sameGoal         目標移動不到這個距離，視為同一個目標（公尺）
 *  avoidRadius      包抄時，正面路線兩側多寬算「有人走了」（公尺）
 *  avoidCost        走在上述格子的成本倍率
 */
export const PATHING = {
  frameBudget: 1,
  nodeLimit: 3000,
  retryDelay: 2,
  sameGoal: 1,
  avoidRadius: 2,
  avoidCost: 3,
};
