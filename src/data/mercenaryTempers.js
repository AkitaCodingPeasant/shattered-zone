/**
 * 傭兵的性格，模擬搜打撤裡的各種玩家（行為在 game/squadMood.js 與 game/mercenaries.js）。
 * 每名傭兵建立時抽一種：隊長的性格決定整隊打誰、聽到槍聲怎麼辦、何時撤退；每個人自己的 drill 決定打法。
 * 不影響生命與裝備，畫面上也不顯示，玩家要從行為判斷。奧托的熟人與模擬器的敵對傭兵沒有性格。
 *
 *   weight  抽到的權重
 *   fights  主動打誰，沒寫就是不打：player 玩家、grunt 一般敵人、wanderer 拾荒者、squad 其他傭兵隊、boss
 *     when    any 看到就打、weak 有便宜才打（受傷、正在交戰；玩家另外算正在搜刮、用藥，或自己這邊人數達到 crowd）、
 *             laden 背包夠大、blocking 擋在還沒搜的箱子旁、foe 會主動攻擊玩家的陣營、helping 正在打附近的玩家、nervous 每個對象擲一次骰子
 *     range   多近才動手（公尺）；odds 自己的戰力要是對方的幾倍，沒填就不計較
 *     size    至少幾個人；watch 先觀察幾秒；chance nervous 的機率；max 對方最多幾人；cells 背包幾格以上算大
 *   nerve   眼前敵人的戰力超過自己的幾倍就撤退（自己挑的對手不算進去）
 *   brave   全隊剩下的生命低於這個比例，連自己挑的對手也不打了，直接撤退
 *   noise   聽到槍聲：go 過去看、wait 等打完再過去、listen 停下來聽、away 走遠一點、nervous 有時過去有時躲開
 *   avoid   離不想打的人這麼近就繞開 { player 玩家, others 其他人 }（公尺）
 *   careful 射線上有不相干的人就先不開火；leaves 背包裝滿就提早撤離；yields 玩家走近時舉著武器後退，不會開火
 *   reckless 敢惹會全圖記仇的格森斯獵團
 *   drill   個人的打法（倍率或秒數）：
 *     react 反應時間、aim 瞄準時間、error 瞄準誤差、band 交戰距離；rush 用跑的逼近；chase 近戰追沒還手的玩家時，體力、多久放棄與距離上限的倍率；hold 看丟目標時守著原地幾秒再去找
 *     strafe 瞄準與等上膛時橫移的速度（走路的幾倍）、turn 多久換一次方向 [最短, 最長]
 *     cover 裝填或治療時找多近的掩體躲（公尺）、heal 生命剩幾成以下就躲起來用藥、rest 一次最多躲幾秒
 */
export const TEMPERS = {
  hunter: {
    name: '獵手', weight: 15, nerve: 1.25, brave: 0.35, noise: 'go', reckless: true, avoid: {},
    fights: { player: { when: 'any' }, grunt: { when: 'any', range: 18, odds: 0.8 }, wanderer: { when: 'any' }, squad: { when: 'any', odds: 0.8 }, boss: { when: 'any', size: 2 } },
    drill: { band: 0.6, rush: true, chase: 2 },
  },
  opportunist: {
    name: '投機者', weight: 20, nerve: 1, brave: 0.55, noise: 'wait', avoid: { others: 14 },
    fights: { player: { when: 'weak', crowd: 3 }, grunt: { when: 'weak', odds: 1 }, wanderer: { when: 'laden', cells: 12 }, squad: { when: 'weak', odds: 1 } },
    drill: {},
  },
  veteran: {
    name: '老手', weight: 20, nerve: 0.9, brave: 0.5, noise: 'listen', careful: true, avoid: { others: 18 },
    fights: { player: { when: 'any', range: 15, watch: 2 }, grunt: { when: 'any', odds: 1.3 }, squad: { when: 'any', odds: 1 }, boss: { when: 'any', size: 3 } },
    drill: { band: 1.15, hold: 4, strafe: 0.5, turn: [0.6, 1.2], cover: 10, heal: 0.5, rest: 7 },
  },
  looter: {
    name: '搜刮客', weight: 25, nerve: 0.7, brave: 0.7, noise: 'away', careful: true, leaves: true, avoid: { player: 25, others: 20 },
    fights: { grunt: { when: 'blocking', range: 14, odds: 1, max: 2 } },
    drill: { band: 1.15 },
  },
  kind: {
    name: '和氣的', weight: 10, nerve: 1, brave: 0.5, noise: 'listen', careful: true, yields: true, avoid: { others: 16 },
    fights: { grunt: { when: 'foe', odds: 1.2 }, boss: { when: 'helping' } },
    drill: {},
  },
  rookie: {
    name: '新手', weight: 10, nerve: Infinity, brave: 0.6, noise: 'nervous', reckless: true, avoid: {},
    fights: {
      player: { when: 'nervous', range: 14, chance: 0.35 }, grunt: { when: 'nervous', range: 18, chance: 0.6 }, wanderer: { when: 'nervous', range: 14, chance: 0.3 },
      squad: { when: 'nervous', range: 20, chance: 0.5 }, boss: { when: 'nervous', range: 24, chance: 0.5 },
    },
    drill: { react: 1.4, aim: 1.3, error: 1.7, strafe: 0.8, turn: [0.25, 0.7] },
  },
};

/**
 * 共通規則。距離是公尺，時間是秒
 *   keep     沒再看到挑上的對手多久就算了；rest 撤退之後多久不再主動找架打
 *   hurt     生命剩幾成以下算受傷；help 玩家離多遠以內正在被打，和氣的會幫忙；helpOdds 幫忙時只要這麼多倍戰力就敢打
 *   far      離玩家這麼遠的小隊少打架，只打 blocks 公尺內擋路的（任務目標不限），免得地圖太早被清空
 *   warn     主動打玩家的第一槍，紅線至少亮這麼久
 *   grace    開局 time 秒內，離玩家 range 公尺以上的傭兵不會循著玩家的聲音找來
 *   wait     等槍聲停下多久才過去；listen 停下來聽多久 [最短, 最長]、listenGap 隔多久才會再停
 *   steer    繞開一次之後多久才再繞；shun 繞開的地方多近的箱子先不搜
 *   yield    和氣的遇到玩家時僵持多久、之後多久不再停下 [僵持, 間隔]
 */
export const TEMPER_RULES = {
  keep: 25, rest: 20, hurt: 0.6, help: 40, helpOdds: 0.7, far: 80, blocks: 10, warn: 0.6, grace: { time: 60, range: 60 },
  wait: 10, listen: [2, 4], listenGap: 15, steer: 6, shun: 12, yield: [6, 15],
};

export function rollTemper() {
  const all = Object.entries(TEMPERS);
  let r = Math.random() * all.reduce((sum, [, t]) => sum + t.weight, 0);
  return all.find(([, t]) => (r -= t.weight) < 0)?.[0] ?? all[0][0];
}
