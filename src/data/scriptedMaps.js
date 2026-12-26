/**
 * 劇情地圖的固定佈置：敵人站位與一開始就在場上的屍體。地形、箱子與道具照常寫在 maps/<id>/。
 *   squads  [{ faction 陣營, style 隊伍類型（enemyGroup.js，'sentry' = 站在原地）, wake: { x, y, r }, members }]
 *             wake  玩家走進這個範圍（格）之前整隊不動，也聽不到遠處的聲音，用來安排剛好撞見的場面；不填 = 照平常
 *             members [{ type 兵種, at: [x, y], face 度（0 = 面向南、90 = 東）, weapon 武器 id（不填 = 照兵種隨機）}]
 *             同一隊會待在第一個人的位置附近
 *   bodies  [{ name, at, face, look 外觀（chibi.js 的 makeChibi）, armor: [胸甲, 頭盔], weapon, pack 背包 id, items: [[物品 id, 數量]] }]
 */
// 城牆外兩隊人馬：玩家靠近時才同時醒來，交火才不會在玩家到之前就結束
const CLASH = { x: 112, y: 41, r: 27 };

export const SCRIPTED_MAPS = {
  opening: {
    squads: [
      // 林間小路：背對玩家，可以偷襲，也可以走南側小徑繞過
      { faction: 'raider', style: 'sentry', members: [{ type: 'bandit', at: [59, 51], face: 95, weapon: 'dagger' }] },
      // 農舍：一人在院子，一人在倉房門口
      { faction: 'raider', style: 'post', members: [{ type: 'bandit', at: [82, 69], face: 180, weapon: 'dagger' }, { type: 'crossbowman', at: [84, 63], face: 200, weapon: 'crossbow' }] },
      // 城牆外：從破口出來的劫掠民，撞上趕來封鎖的獵巫者
      { faction: 'raider', style: 'post', wake: CLASH, members: [
        { type: 'crossbowman', at: [112, 33], face: 60, weapon: 'crossbow' }, { type: 'bandit', at: [108, 38], face: 90, weapon: 'dagger' }, { type: 'swordsman', at: [116, 36], face: 60, weapon: 'longsword' }] },
      { faction: 'witch', style: 'post', wake: CLASH, members: [
        { type: 'musketeer', at: [127, 47], face: 235, weapon: 'musket' }, { type: 'swordsman', at: [124, 43], face: 240, weapon: 'longsword' }] },
    ],
    bodies: [
      { name: '隊長', at: [26, 61], face: 70, look: { tunic: 0x3f5a6b, accent: 0x8a6a3a, skin: 1, hairStyle: 'tousled', hair: 1 },
        weapon: 'flintpistol', items: [['ball', 20]] },
      { name: '隊友', at: [18, 57], face: 200, look: { tunic: 0x5a6b3f, accent: 0x6b4a2f, skin: 0, hairStyle: 'shoulder', hair: 2 },
        armor: ['armor_leather', null], pack: 'bag_small', items: [['bandage', 2]] },
      { name: '隊友', at: [23, 66], face: 330, look: { tunic: 0x6b4a3f, accent: 0x3f5a6b, skin: 2, hairStyle: 'tousled', hair: 3 },
        armor: [null, 'helm_leather'], weapon: 'hatchet', items: [['bandage', 1]] },
    ],
  },
};
