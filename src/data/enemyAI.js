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
 *  leash            從開戰位置起算的追擊上限，依威脅等級 1～3（公尺）；交火中不受限
 *  closeRange       不追擊或退守時，敵人進到這個距離仍會反擊（公尺）
 *  gunWatch         槍盯著消失點多久沒人出現算跟丟（秒）
 *  guardTime        單人槍盯守多久後放棄（秒）
 *  guardBand        盯守時與消失點保持的距離 [近, 遠]（公尺）
 *  escortBand       有隊友正在搜時，改用的較近距離 [近, 遠]（公尺）
 *  searchTime       到達消失點後最多搜索多久（秒）
 *  searchTravel     前往消失點最多花多久（秒）
 *  searchSpots      消失點附近再查幾處 [最少, 最多]
 *  searchRadius     附近躲藏點的範圍（公尺）
 *  retryDelay       刀走不到目標時，躲多久再試一次（秒）
 *  switchLock       換目標後至少維持多久（秒）
 *  recentHit        多久內被打中算「正在攻擊我」，被打中或子彈擦過也算交火（秒）
 *  homeRadius       離崗位多近算歸位（公尺）
 *  linkRange        同伴互相傳訊的距離，中間不能有牆，矮掩體不算（公尺）
 *  shareInterval    回報看見敵人的間隔（秒）
 *
 * PURSUIT（一般近戰與霰彈槍面對「沒還手的玩家」；CHASE.recentHit 秒內被打或子彈擦過就照原本的強度追）：
 *  charge           玩家進到這個距離才衝刺，更遠只用走的逼近（公尺）
 *  stray            用走的逼近時，最多離崗位多遠（公尺）
 *  run／walk        衝刺；逼近、力竭後與查看消失點的速度（公尺／秒，再乘盔甲的移動倍率）
 *  patience         看得到人、連續追幾秒都沒進到出手距離就放棄
 *  rest             放棄後幾秒內不再追，除非被打或玩家靠近 CHASE.closeRange
 *  stare            放棄後先站著盯多久才退回崗位（秒）
 *  searchTime       到達消失點後最多搜索多久（秒）
 *
 * SEARCH（分工搜索）：
 *  assignDelay      全隊看不到目標多久後開始分工（秒）
 *  moved            消失點移動超過這個距離就重新分工（公尺）
 *  mergeRadius      多近的消失點合併成一個（公尺）
 *  escortDist       搜索的人離消失點多近，盯守的槍才靠近（公尺）
 *  extraGuard       盯守時限：搜索者預計抵達時間再加幾秒
 *  approach         離消失點多遠開始看進入方向（公尺）
 *  flankAngle       與正面路線的進入方向至少差多少才算包抄（弧度）
 *  detourRate／detourMax   包抄路程上限：自己最短路的倍率與多走的距離（公尺）
 *  flankTries       最多替幾個人找包抄路線
 *  spreadAngles／spreadDist 沒有另一條路時，往側面散開的角度與距離，依序嘗試
 *  standOff         已有隊友站在消失點上時，離多近就停下（公尺）
 *  sameSource       多近的可疑來源算同一個（公尺）
 *
 * SPACING（同陣營錯開走位；只調整自己要走的方向，不互相推擠，小路放不下時可以穿過）：
 *  spot             選站位時與隊友至少隔多遠（公尺）
 *  walk             走路時離隊友多近開始往旁邊讓（公尺）
 *  stand            站著時離隊友多近就挪開（公尺）
 *  steer            往旁邊讓的力道，相對於前進方向
 *  followRate       正後方貼著隊友時的速度倍率
 *
 * HOLD（開始移動與停下來用不同距離，避免在邊緣抖動）：
 *  far              槍追到最遠射程的幾成才停
 *  near             槍退到最近距離的幾倍才停
 *  reach            刀停下後，對方再拉開多遠才追（公尺）
 *  stare            戒備後退到警告距離外多遠才停（公尺）
 *
 * SHOTGUN（霰彈槍當成刀使用，主動逼近）：
 *  near             比這更近就後退（公尺）
 *  far              逼近到射程的幾成才開火
 *
 * GROUP（小隊與待機活動）：
 *  spread           平時離集合點多遠以內（公尺）；looseSpread 是拾荒者的
 *  slack            超出範圍多少才動身跟上（公尺）
 *  settle           跟到範圍的幾成才停
 *  pace             待機時的走路速度倍率
 *  roam             集合點離出生點最遠多少（公尺）
 *  lootReach        箱子離集合點多近才派人去翻，更遠就整隊先過去（公尺）
 *  crateGap         集合點選在箱子周圍多近（公尺）
 *  stops            巡邏路線有幾個點（含出生點）
 *  minLeg           巡邏點彼此至少隔多遠（公尺）
 *  detour           實際路程超過直線幾倍就不去
 *  rest             整隊到齊後待多久才換地方 [最短, 最長]（秒），依隊伍類型
 *  postRest、loiterRest  駐守、閒晃時每人隔多久換位置 [最短, 最長]（秒）
 *
 * OUTNUMBERED（劣勢退守）：敵我人數比達到 enter 開始、低於 leave 結束；types 是會退守的兵種；
 *  rally 是刀退守時，在槍旁邊多近找掩體（公尺）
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
  escortBand: [7, 10],
  searchTime: 20,
  searchTravel: 20,
  searchSpots: [2, 3],
  searchRadius: 7,
  retryDelay: 2,
  switchLock: 2,
  recentHit: 5,
  homeRadius: 6,
  linkRange: 25,
  shareInterval: 0.25,
};

export const PURSUIT = { charge: 8, stray: 10, run: 6.5, walk: 4, patience: 4, rest: 8, stare: 1.5, searchTime: 8 };

export const SEARCH = {
  assignDelay: 0.6,
  moved: 5,
  mergeRadius: 8,
  escortDist: 10,
  extraGuard: 6,
  approach: 8,
  flankAngle: Math.PI / 3,
  detourRate: 1.8,
  detourMax: 20,
  flankTries: 3,
  spreadAngles: [75, 90, 60, 110].map((deg) => deg * Math.PI / 180),
  spreadDist: [6, 4],
  standOff: 2,
  sameSource: 6,
};

export const SPACING = { spot: 1.5, walk: 1.5, stand: 1.1, steer: 1.2, followRate: 0.8 };

export const HOLD = { far: 0.88, near: 1.2, reach: 0.5, stare: 3 };

/**
 * 槍手對付躲在矮掩體後的人：share 留在原地瞄準、等他露頭的機率，其餘繞到側面；wait 最多等多久，flank 繞多久後重新決定；
 * react 對方露頭後多久開火（乘難度的 pace）；angles 從對方看，繞到偏多少角度的位置；
 * push 換位置途中視線斷了，最多繼續往那裡走幾秒，不折返；edge 橫移、後退時預看幾公尺，會走進牆角後面就不走；apart 側面位置離去過的至少多遠
 */
export const AMBUSH = { share: 0.5, wait: [3, 5], flank: [4, 6], react: 0.35, angles: [0.7, 1.1, 1.5, 1.9], push: 5, edge: 0.6, apart: 3 };

export const SHOTGUN = { near: 2, far: 0.6 };

/**
 * 據點槍手（coverGunner.js）：back、side 躲與探頭離掩體中心幾公尺；hide 縮回去多久；shots 打幾發換掩體；
 * range 偏好的距離；leave 對手離掩體多近就放棄；apart 兩人的掩體至少隔多遠；track 瞄準時轉向的快慢；aim 瞄準時間倍率；patience 探頭等多久沒射線就換；retry 多久重算一次；memory 看不到人後還守多久
 */
export const GUNNER = { back: 1.8, side: 1.9, hide: [0.4, 1], shots: [2, 4], range: 18, leave: 6, apart: 5, track: 5, aim: 0.75, patience: 1.2, retry: 0.4, memory: 6 };

export const GROUP = {
  spread: 6, looseSpread: 10, escortSpread: 4, slack: 2, settle: 0.6, pace: 0.55,
  roam: 25, lootReach: 12, crateGap: 3,
  stops: 4, minLeg: 8, detour: 2,
  rest: { route: [6, 12], crates: [10, 18] },
  postRest: [8, 16], loiterRest: [1.5, 4.5],
};

export const OUTNUMBERED = { enter: 2, leave: 1.5, rally: 5, types: ['bandit', 'swordsman', 'musketeer', 'crossbowman'] };
