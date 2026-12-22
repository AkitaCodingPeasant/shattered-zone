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
 *
 * MEMORY（記憶）：
 *  grudgeTime       攻擊過我方的人，失去消息多久後從 3 級降到 2 級（秒）
 *  forgetTime       失去消息多久後完全忘記（秒）
 *  limit            每人最多記得幾名敵人
 *  lostTime         看不到目標滿幾秒一律算跟丟
 *  blindError       被看不見的人打中時，猜測位置的誤差（佔距離的比例）
 *  suspicionTime    可疑來源沒空處理時保留多久（秒）
 *  threatTime       拾荒者看不到威脅多久後停止逃跑（秒）
 *  waryRelease      戒備引起的追擊：對方離開這個距離就解除（公尺）
 *  waryForget       戒備引起的追擊：看不到對方幾秒就解除
 *
 * CHASE（追擊、搜索與溝通）：
 *  leash            從開戰位置起算的追擊上限，依威脅等級 1～3（公尺）
 *  closeRange       不追擊或退守時，敵人進到這個距離仍會反擊（公尺）
 *  gunWatch         槍盯著消失點多久沒人出現算跟丟（秒）
 *  guardTime        單人槍盯守多久後放棄（秒）
 *  guardBand        盯守時與消失點保持的距離 [近, 遠]（公尺）
 *  searchTime       到達消失點後最多搜索多久（秒）
 *  searchTravel     前往消失點最多花多久（秒）
 *  searchSpots      消失點附近再查幾處 [最少, 最多]
 *  searchRadius     附近躲藏點的範圍（公尺）
 *  retryDelay       刀走不到目標時，躲多久再試一次（秒）
 *  switchLock       換目標後至少維持多久（秒）
 *  recentHit        多久內被打中算「正在攻擊我」（秒）
 *  homeRadius       離崗位多近算歸位（公尺）
 *  linkRange        同伴互相傳訊的距離，中間不能有牆（公尺）
 *  shareInterval    回報看見敵人的間隔（秒）
 *
 * OUTNUMBERED（劣勢退守）：敵我人數比達到 enter 開始、低於 leave 結束；types 是會退守的兵種
 */
export const PATHING = {
  frameBudget: 1,
  nodeLimit: 3000,
  retryDelay: 2,
  sameGoal: 1,
  avoidRadius: 2,
  avoidCost: 3,
};

export const MEMORY = {
  grudgeTime: 30,
  forgetTime: 60,
  limit: 8,
  lostTime: 8,
  blindError: 0.15,
  suspicionTime: 10,
  threatTime: 3,
  waryRelease: 12,
  waryForget: 2,
};

export const CHASE = {
  leash: { 1: 20, 2: 35, 3: 60 },
  closeRange: 5,
  gunWatch: 4,
  guardTime: 8,
  guardBand: [12, 15],
  searchTime: 20,
  searchTravel: 20,
  searchSpots: [2, 3],
  searchRadius: 7,
  retryDelay: 2,
  switchLock: 2,
  recentHit: 5,
  homeRadius: 6,
  linkRange: 16,
  shareInterval: 0.25,
};

export const OUTNUMBERED = { enter: 2, leave: 1.5, types: ['bandit', 'musketeer', 'crossbowman'] };
