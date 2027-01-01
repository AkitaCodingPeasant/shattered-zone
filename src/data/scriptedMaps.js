/**
 * 劇情地圖的固定佈置：敵人站位與一開始就在場上的屍體。地形、箱子與道具照常寫在 maps/<id>/。
 *   squads  [{ faction 陣營, style 隊伍類型（enemyGroup.js，'sentry' = 站在原地）, wake: { x, y, r }, members }]
 *             wake  玩家走進這個範圍（格）之前整隊不動，也聽不到遠處的聲音，用來安排剛好撞見的場面；不填 = 照平常
 *             members [{ type 兵種, at: [x, y], face 度（0 = 面向南、90 = 東）, weapon 武器 id（不填 = 照兵種隨機）,
 *                        armor: [胸甲, 頭盔]（不填 = 照兵種隨機）, hp 血量（不填 = 照兵種）, posts 據點槍手輪流使用的掩體中心 [[x, y]]（格線座標，2×2 的貨堆在左上角格 +1）}]
 *             同一隊會待在第一個人的位置附近
 *   startHp 玩家醒來時的血量（不填 = 滿血；指定位置試玩時不套用）
 *   bodies  [{ name, at, face, look 外觀（chibi.js 的 makeChibi）, armor: [胸甲, 頭盔], weapon, spent: true 武器已打空, pack 背包 id, items: [[物品 id, 數量]] }]
 */
const TRAIL_NEAR = { x: 89, y: 51, r: 6 };
// 城牆外兩隊人馬：玩家靠近時才同時醒來，交火才不會在玩家到之前就結束
const CLASH = { x: 142, y: 41, r: 27 };
// 城外貨場的貨堆（objects.js 的 stack），兩名槍手輪流換位；前兩處在玩家側面，正面打不到人時會繞過去
const YARD = [[191, 39], [192, 58], [198, 44], [199, 53], [205, 38], [206, 50], [206, 59], [212, 44], [213, 55], [218, 39], [219, 51]];
// 後段的隊伍也等玩家走近才醒，前一場的槍聲不會把下一場的人引過來
const YARD_NEAR = { x: 202, y: 47, r: 34 }, LANE_NEAR = { x: 232, y: 62, r: 16 }, DOCK_NEAR = { x: 234, y: 76, r: 16 };

// 新手關的短兵（刺客）打中一下就死，隔著盔甲也一樣
const FRAIL = 1;
// 新手關的敵人只穿 2 級以下的陣營盔甲（等級見 factionArmor.js），武器不限
const FUR = ['raider_furvest', 'raider_furcap'], FUR_STUD = ['raider_furvest', 'raider_studcap'], CHAIN = ['armor_chain', 'raider_studcap'];
const COAT = ['witch_coat', 'witch_tricorn'];

export const SCRIPTED_MAPS = {
  opening: {
    startHp: 45,
    squads: [
      // 林間小路與南側小徑：玩家走近之前不動，留時間練習奔跑與翻滾。第一個背對玩家，可以偷襲；第二個在前方，聽到動靜會過來
      { faction: 'raider', style: 'sentry', wake: TRAIL_NEAR, members: [{ type: 'bandit', hp: FRAIL, at: [89, 51], face: 95, weapon: 'dagger', armor: FUR }] },
      { faction: 'raider', style: 'post', wake: TRAIL_NEAR, members: [{ type: 'bandit', hp: FRAIL, at: [99, 51], face: 270, weapon: 'hatchet', armor: FUR_STUD }] },
      // 南側小徑：守在轉彎後
      { faction: 'raider', style: 'sentry', wake: { x: 87, y: 74, r: 12 }, members: [{ type: 'bandit', hp: FRAIL, at: [87, 74], face: 270, weapon: 'dagger', armor: FUR_STUD }] },
      // 農舍：院子、倉房門口各一人，劍士在屋內
      { faction: 'raider', style: 'post', members: [{ type: 'bandit', hp: FRAIL, at: [112, 69], face: 180, weapon: 'dagger', armor: FUR_STUD }, { type: 'crossbowman', at: [114, 63], face: 200, weapon: 'crossbow', armor: FUR_STUD }] },
      { faction: 'raider', style: 'post', members: [{ type: 'swordsman', at: [104, 65], face: 270, weapon: 'longsword', armor: CHAIN }] },
      // 城牆外：從破口出來的劫掠民，撞上趕來封鎖的獵巫者
      { faction: 'raider', style: 'post', wake: CLASH, members: [
        { type: 'crossbowman', at: [142, 33], face: 60, weapon: 'crossbow', armor: FUR_STUD }, { type: 'bandit', hp: FRAIL, at: [138, 38], face: 90, weapon: 'dagger', armor: FUR_STUD }, { type: 'swordsman', at: [146, 36], face: 60, weapon: 'longsword', armor: CHAIN }] },
      { faction: 'witch', style: 'post', wake: CLASH, members: [
        { type: 'musketeer', at: [157, 47], face: 235, weapon: 'musket', armor: COAT }, { type: 'swordsman', at: [154, 43], face: 240, weapon: 'longsword', armor: COAT }] },
      // 河岸小路：來回巡邏
      { faction: 'witch', style: 'route', members: [{ type: 'swordsman', at: [138, 77], face: 270, weapon: 'saber', armor: COAT }, { type: 'musketeer', at: [141, 77], face: 270, weapon: 'carbine', armor: COAT }] },
      // 城外貨場：兩名槍手隔著貨堆夾擊，一定要打過去
      { faction: 'witch', style: 'sentry', wake: YARD_NEAR, members: [{ type: 'musketeer', at: [214, 42], face: 270, weapon: 'musket', armor: COAT, posts: YARD }] },
      { faction: 'witch', style: 'sentry', wake: YARD_NEAR, members: [{ type: 'musketeer', at: [215, 54], face: 270, weapon: 'carbine', armor: COAT, posts: YARD }] },
      // 渡口林道
      { faction: 'witch', style: 'post', wake: LANE_NEAR, members: [{ type: 'swordsman', at: [232, 62], face: 200, weapon: 'greatsword', armor: COAT }] },
      // 渡口：隊長守在棧橋前，火槍手在貨堆後掩護
      { faction: 'witch', style: 'sentry', wake: DOCK_NEAR, members: [{ type: 'captain', at: [234, 76], face: 180, weapon: 'spear', armor: COAT }] },
      { faction: 'witch', style: 'sentry', wake: DOCK_NEAR, members: [{ type: 'musketeer', at: [238, 77], face: 200, weapon: 'musket', armor: COAT, posts: [[239, 79], [229, 76]] }] },
    ],
    bodies: [
      { name: '隊長', at: [52, 75], face: 170, look: { tunic: 0x3f5a6b, accent: 0x8a6a3a, skin: 1, hairStyle: 'tied', hair: 1 },
        weapon: 'flintpistol', spent: true, items: [['long', 30], ['small', 6]] },
      { name: '隊友', at: [48, 74], face: 150, look: { tunic: 0x5a6b3f, accent: 0x6b4a2f, skin: 0, hairStyle: 'shoulder', hair: 2 },
        armor: ['armor_leather', null], weapon: 'rifle', spent: true, pack: 'bag_small', items: [['kit_basic', 1]] },
      { name: '隊友', at: [56, 74], face: 200, look: { tunic: 0x6b4a3f, accent: 0x3f5a6b, skin: 2, hairStyle: 'tousled', hair: 3 },
        armor: [null, 'helm_leather'], weapon: 'hatchet', items: [['kit_basic', 1]] },
      { name: '隊友', at: [45, 72], face: 120, look: { tunic: 0x4a4a5e, accent: 0x7a5a3a, skin: 0, hairStyle: 'tousled', hair: 1 },
        armor: ['armor_leather', 'helm_leather'], items: [['kit_basic', 1]] },
    ],
  },
};
