/**
 * 各陣營的武器池：FACTION_WEAPONS[陣營][兵種] = [[武器 id, 權重], ...]，生成時依權重抽一把。
 * 每個陣營都有槍、弩、近戰，常見武器互相共用，再各加幾把招牌武器：
 *   拾荒者      老舊拼湊：鏽火繩槍、鐵管槍、草叉
 *   劫掠民      民用火槍與獵具：民兵火槍、喇叭槍、鳥槍、斧
 *   黑商        奇特與暗殺用：管匣與轉輪步槍、排槍、多管手槍、連弩、刺客長銃
 *   獵巫者      精良的正規火器：燧發長槍、騎兵短銃、十字弩、刺劍、戰鎚
 *   曼斯頓正規軍 軍用制式：燧發長槍、拉栓步槍、大劍、長槍（還沒進戰局）
 *   格森斯獵團  弓與獵具：白樺短弓、鹿角戰弓、絞盤獵弩、白樺獵槍、葉刃長矛（還沒進戰局）
 * 沒列的陣營（傭兵）用 enemy.js 的 ENEMY_TYPES。地圖的武器稀有度上限照樣套用，所以每一池都要有 2 級以下的武器。
 * 4 級武器只給隊長，城防重銃例外。
 */
export const FACTION_WEAPONS = {
  wanderer: {
    bandit: [['dagger', 7], ['skinner', 2], ['hatchet', 1]],
    swordsman: [['pitchfork', 7], ['boarspear', 1.5], ['hatchet', 1.5]],
    musketeer: [['matchlock', 5], ['pipegun', 4], ['flintpistol', 4], ['militiagun', 1.5], ['blunderbuss', 1], ['fowler', 1]],
    crossbowman: [['handxbow', 1]],
    captain: [['boarspear', 4], ['pitchfork', 3], ['hatchet', 3]],
  },
  raider: {
    bandit: [['dagger', 4], ['skinner', 4], ['hatchet', 3]],
    swordsman: [['boarspear', 4], ['hatchet', 3], ['poleaxe', 2], ['longsword', 1.5], ['pitchfork', 1]],
    musketeer: [['militiagun', 5], ['fowler', 3], ['blunderbuss', 3], ['doublebarrel', 3], ['flintpistol', 2], ['musket', 1.5], ['carbine', 1], ['sawnoff', 1], ['twinpistol', 0.5], ['boatgun', 0.5]],
    crossbowman: [['handxbow', 5], ['crossbow', 2], ['twinhandxbow', 1.5]],
    captain: [['poleaxe', 5], ['boarspear', 3], ['spear', 2], ['deerrifle', 1]],
  },
  merchant: {
    bandit: [['stiletto', 6], ['dagger', 4]],
    swordsman: [['saber', 8], ['longsword', 1.5]],
    musketeer: [['tuberifle', 2.5], ['revolverrifle', 2.5], ['pepperbox', 2], ['twinpistol', 2], ['sawnoff', 2], ['volleygun', 1.5], ['overunder', 1.5], ['boatgun', 1.5],
      ['silentgun', 1], ['musket', 1], ['carbine', 1], ['rifle', 1], ['doublebarrel', 1], ['flintpistol', 0.5]],
    crossbowman: [['repeater', 4], ['assassinxbow', 3], ['crossbow', 2], ['twinhandxbow', 1.5], ['handxbow', 1]],
    captain: [['saber', 7], ['longsword', 3], ['deerrifle', 0.6], ['duelpistol', 0.6]],
  },
  witch: {
    bandit: [['dagger', 7], ['stiletto', 2]],
    swordsman: [['longsword', 5], ['rapier', 3], ['warhammer', 2], ['spear', 1], ['saber', 1], ['greatsword', 1]],
    musketeer: [['musket', 5], ['carbine', 5], ['rifle', 1.5], ['officerpistol', 1], ['doublebarrel', 1], ['flintpistol', 0.5]],
    crossbowman: [['crossbow', 8], ['handxbow', 1]],
    captain: [['longsword', 3], ['warhammer', 3], ['rapier', 2], ['spear', 2], ['heavyxbow', 0.4], ['lightrifle', 0.4], ['duelpistol', 0.4]],
  },
  regular: {
    bandit: [['dagger', 1]],
    swordsman: [['longsword', 4], ['spear', 4], ['greatsword', 3], ['poleaxe', 1]],
    musketeer: [['musket', 5], ['rifle', 4], ['officerpistol', 2], ['carbine', 1.5], ['wallgun', 0.5], ['flintpistol', 0.5]],
    crossbowman: [['crossbow', 1]],
    captain: [['greatsword', 4], ['spear', 4], ['poleaxe', 2], ['heavyxbow', 0.6]],
  },
  tribe: {
    bandit: [['hornknife', 6], ['hatchet', 3]],
    swordsman: [['boarspear', 5], ['leafspear', 3], ['hatchet', 2]],
    musketeer: [['musket', 5], ['birchgun', 4]],
    crossbowman: [['birchbow', 4], ['longbow', 4], ['recurve', 3], ['warbow', 2], ['crossbow', 2], ['windlassxbow', 1.5]],
    captain: [['leafspear', 6], ['boarspear', 3], ['antlerbow', 1], ['deerrifle', 0.5]],
  },
};

/**
 * 拿到特定武器的敵人改用的打法，蓋過兵種設定（enemy.js 的 ENEMY_TYPES）：
 *   view 視野、band 偏好的交戰距離 [近, 遠]、aimTime 瞄準秒數
 *   warnAll  整段瞄準都顯示紅線（一般只在開火前 0.3 秒）
 */
export const WEAPON_TACTICS = {
  // 刺客長銃：遠遠地狙擊，但瞄準久、紅線從頭亮到尾
  silentgun: { view: 38, band: [20, 34], aimTime: 1.8, warnAll: true },
};
