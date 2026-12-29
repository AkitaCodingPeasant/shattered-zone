/**
 * 劇情地圖的固定佈置：敵人站位與一開始就在場上的屍體。地形、箱子與道具照常寫在 maps/<id>/。
 *   squads  [{ faction 陣營, style 隊伍類型（enemyGroup.js，'sentry' = 站在原地）, wake: { x, y, r }, members }]
 *             wake  玩家走進這個範圍（格）之前整隊不動，也聽不到遠處的聲音，用來安排剛好撞見的場面；不填 = 照平常
 *             members [{ type 兵種, at: [x, y], face 度（0 = 面向南、90 = 東）, weapon 武器 id（不填 = 照兵種隨機）,
 *                        armor: [胸甲, 頭盔]（不填 = 照兵種隨機）, posts 據點槍手輪流使用的掩體中心 [[x, y]]（格線座標，2×2 的貨堆在左上角格 +1）}]
 *             同一隊會待在第一個人的位置附近
 *   startHp 玩家醒來時的血量（不填 = 滿血；指定位置試玩時不套用）
 *   bodies  [{ name, at, face, look 外觀（chibi.js 的 makeChibi）, armor: [胸甲, 頭盔], weapon, spent: true 武器已打空, pack 背包 id, items: [[物品 id, 數量]] }]
 */
// 城牆外兩隊人馬：玩家靠近時才同時醒來，交火才不會在玩家到之前就結束
const CLASH = { x: 112, y: 41, r: 27 };
// 城外貨場的貨堆（objects.js 的 stack），兩名槍手輪流換位；前兩處在玩家側面，正面打不到人時會繞過去
const YARD = [[161, 39], [162, 58], [168, 44], [169, 53], [175, 38], [176, 50], [176, 59], [182, 44], [183, 55], [188, 39], [189, 51]];
// 後段的隊伍也等玩家走近才醒，前一場的槍聲不會把下一場的人引過來
const YARD_NEAR = { x: 172, y: 47, r: 34 }, LANE_NEAR = { x: 202, y: 62, r: 16 }, DOCK_NEAR = { x: 204, y: 76, r: 16 };

const LEATHER = ['armor_leather', 'helm_leather'], IRON_CAP = ['armor_leather', 'helm_iron'];
const STUDDED = ['armor_studded', 'helm_iron'], CHAIN = ['armor_chain', 'helm_iron'];

export const SCRIPTED_MAPS = {
  opening: {
    startHp: 45,
    squads: [
      // 林間小路：第一個背對玩家，可以偷襲；第二個在前方，聽到動靜會過來
      { faction: 'raider', style: 'sentry', members: [{ type: 'bandit', at: [59, 51], face: 95, weapon: 'dagger', armor: LEATHER }] },
      { faction: 'raider', style: 'post', members: [{ type: 'bandit', at: [69, 51], face: 270, weapon: 'hatchet', armor: IRON_CAP }] },
      // 南側小徑：守在轉彎後
      { faction: 'raider', style: 'sentry', members: [{ type: 'bandit', at: [57, 74], face: 270, weapon: 'dagger', armor: IRON_CAP }] },
      // 農舍：院子、倉房門口各一人，劍士在屋內
      { faction: 'raider', style: 'post', members: [{ type: 'bandit', at: [82, 69], face: 180, weapon: 'dagger', armor: IRON_CAP }, { type: 'crossbowman', at: [84, 63], face: 200, weapon: 'crossbow', armor: IRON_CAP }] },
      { faction: 'raider', style: 'post', members: [{ type: 'swordsman', at: [74, 65], face: 270, weapon: 'longsword', armor: CHAIN }] },
      // 城牆外：從破口出來的劫掠民，撞上趕來封鎖的獵巫者
      { faction: 'raider', style: 'post', wake: CLASH, members: [
        { type: 'crossbowman', at: [112, 33], face: 60, weapon: 'crossbow', armor: IRON_CAP }, { type: 'bandit', at: [108, 38], face: 90, weapon: 'dagger', armor: IRON_CAP }, { type: 'swordsman', at: [116, 36], face: 60, weapon: 'longsword', armor: CHAIN }] },
      { faction: 'witch', style: 'post', wake: CLASH, members: [
        { type: 'musketeer', at: [127, 47], face: 235, weapon: 'musket', armor: STUDDED }, { type: 'swordsman', at: [124, 43], face: 240, weapon: 'longsword', armor: CHAIN }] },
      // 河岸小路：來回巡邏
      { faction: 'witch', style: 'route', members: [{ type: 'swordsman', at: [108, 77], face: 270, weapon: 'saber', armor: STUDDED }, { type: 'musketeer', at: [111, 77], face: 270, weapon: 'carbine', armor: IRON_CAP }] },
      // 城外貨場：兩名槍手隔著貨堆夾擊，一定要打過去
      { faction: 'witch', style: 'sentry', wake: YARD_NEAR, members: [{ type: 'musketeer', at: [184, 42], face: 270, weapon: 'musket', armor: STUDDED, posts: YARD }] },
      { faction: 'witch', style: 'sentry', wake: YARD_NEAR, members: [{ type: 'musketeer', at: [185, 54], face: 270, weapon: 'carbine', armor: STUDDED, posts: YARD }] },
      // 渡口林道
      { faction: 'witch', style: 'post', wake: LANE_NEAR, members: [{ type: 'swordsman', at: [202, 62], face: 200, weapon: 'greatsword', armor: CHAIN }] },
      // 渡口：隊長守在棧橋前，火槍手在貨堆後掩護
      { faction: 'witch', style: 'sentry', wake: DOCK_NEAR, members: [{ type: 'captain', at: [204, 76], face: 180, weapon: 'spear', armor: IRON_CAP }] },
      { faction: 'witch', style: 'sentry', wake: DOCK_NEAR, members: [{ type: 'musketeer', at: [208, 77], face: 200, weapon: 'musket', armor: STUDDED, posts: [[209, 79], [199, 76]] }] },
    ],
    bodies: [
      { name: '隊長', at: [22, 75], face: 170, look: { tunic: 0x3f5a6b, accent: 0x8a6a3a, skin: 1, hairStyle: 'tied', hair: 1 },
        weapon: 'flintpistol', spent: true, items: [['ball', 12]] },
      { name: '隊友', at: [18, 74], face: 150, look: { tunic: 0x5a6b3f, accent: 0x6b4a2f, skin: 0, hairStyle: 'shoulder', hair: 2 },
        armor: ['armor_leather', null], weapon: 'rifle', spent: true, pack: 'bag_small', items: [['bandage', 1]] },
      { name: '隊友', at: [26, 74], face: 200, look: { tunic: 0x6b4a3f, accent: 0x3f5a6b, skin: 2, hairStyle: 'tousled', hair: 3 },
        armor: [null, 'helm_leather'], weapon: 'hatchet', items: [['bandage', 1]] },
      { name: '隊友', at: [15, 72], face: 120, look: { tunic: 0x4a4a5e, accent: 0x7a5a3a, skin: 0, hairStyle: 'tousled', hair: 1 },
        armor: ['armor_leather', 'helm_leather'], items: [['bandage', 1]] },
    ],
  },
};
