/**
 * 成就：純紀念，沒有任何獎勵。存檔與等級的計算在 core/achievements.js，戰局中的判定在 game/achievements.js。
 *
 * ACHIEVEMENT_GROUPS 分類（也是戰績牆與清單的順序）{ id, name }
 * ACHIEVEMENTS：
 *   id      存進存檔的代號，上線後不能改
 *   group   分類
 *   name、desc
 *   tiers   銅、銀、金各要累積多少；沒填就是單次成就，做到 1 次就算
 *   stat    看哪一項累積數字（save.achievements.counts），省略時和 id 相同
 *   unit    數字怎麼顯示：'km' 存的是公尺、'money' 金額，省略就是次數
 *   hidden  還沒達成時不顯示名稱與條件
 * CHALLENGE 挑戰成就的門檻：silentKills 一聲不響要擊殺幾人；lowHp 只差一口氣的生命要低於多少；rarity 空手而來要帶出幾級物品；
 *   whiteRavens、bosses 同一局要擊敗幾名
 */
export const ACHIEVEMENT_GROUPS = [
  { id: 'boss', name: 'Boss' },
  { id: 'career', name: '累積' },
  { id: 'journey', name: '旅程' },
  { id: 'challenge', name: '挑戰' },
  { id: 'secret', name: '隱藏' },
];

export const TIER_NAMES = ['銅', '銀', '金'];

export const CHALLENGE = { silentKills: 5, lowHp: 5, rarity: 5, whiteRavens: 3, bosses: 2 };

const BOSS_TIERS = [1, 5, 20];
/** Boss 代號就是敵人的 typeId */
const boss = (typeId, name, who) => ({ id: `boss_${typeId}`, group: 'boss', name, desc: `擊敗${who}`, tiers: BOSS_TIERS });

export const ACHIEVEMENTS = [
  boss('ferryKnight', '折翼蒼鷺', '蒼鷺・艾德蒙'),
  boss('gatekeeper', '只進不出', '鐵閘・奧德溫'),
  boss('founder', '啞火', '鑄砲匠巴爾薩'),
  boss('ironFist', '鬆開的拳頭', '鐵拳克西桑特'),
  boss('josh', '弦斷', '賈許'),
  boss('hunter', '獵人與獵物', '杭特'),
  boss('leon', '風停了', '焚風'),
  boss('stagArcher', '折角', '凱隆'),
  boss('ronin', '收刀', '浪人利西昂'),
  boss('warden', '怒火熄滅', '狂怒費里'),
  boss('raven', '落羽', '渡鴉'),
  boss('whiteRaven', '雪上的血', '白渡鴉'),

  { id: 'walk', group: 'career', name: '長路', desc: '在戰局中走過的距離', tiers: [10000, 42000, 200000], unit: 'km' },
  { id: 'extract', group: 'career', name: '活著回來', desc: '成功撤離', tiers: [1, 20, 100] },
  { id: 'kills', group: 'career', name: '刀口營生', desc: '擊殺敵人', tiers: [50, 500, 2000] },
  { id: 'mercenaries', group: 'career', name: '同行相忌', desc: '擊殺傭兵', tiers: [5, 50, 200] },
  { id: 'headshots', group: 'career', name: '正中眉心', desc: '用爆頭擊殺敵人', tiers: [25, 250, 1000] },
  { id: 'melee', group: 'career', name: '近身說話', desc: '用近戰擊殺敵人', tiers: [10, 100, 500] },
  { id: 'parries', group: 'career', name: '原路奉還', desc: '用刀返彈回攻擊', tiers: [10, 100, 500] },
  { id: 'searches', group: 'career', name: '翻箱倒櫃', desc: '搜完箱子或屍體', tiers: [50, 500, 2000] },
  { id: 'earned', group: 'career', name: '錢袋漸沉', desc: '撤離時多帶出來的價值', tiers: [50000, 500000, 2000000], unit: 'money' },
  { id: 'deaths', group: 'career', name: '又躺下了', desc: '陣亡', tiers: [1, 10, 50] },

  { id: 'map_harbor', group: 'journey', name: '海風的味道', desc: '開放海崖港城' },
  { id: 'map_windpass', group: 'journey', name: '風口', desc: '開放斷風山驛' },
  { id: 'transit', group: 'journey', name: '不回頭', desc: '從轉移撤離點離開' },
  { id: 'quests_main', group: 'journey', name: '跑腿的', desc: '完成目前全部的主線任務' },
  { id: 'quests_side', group: 'journey', name: '有求必應', desc: '完成目前全部的支線任務' },

  { id: 'empty_handed', group: 'challenge', name: '空手而來', desc: '只帶保底短刀進場，帶著五級以上的物品撤離' },
  { id: 'silent', group: 'challenge', name: '一聲不響', desc: `整局沒有開槍或射箭，擊殺至少 ${CHALLENGE.silentKills} 人並撤離` },
  { id: 'last_breath', group: 'challenge', name: '只差一口氣', desc: `生命低於 ${CHALLENGE.lowHp} 時撤離` },
  { id: 'full_pack', group: 'challenge', name: '滿載而歸', desc: '背包全滿時撤離' },
  { id: 'night_walk', group: 'challenge', name: '夜路走多了', desc: '夜晚進場，天亮後撤離' },

  { id: 'blood_night', group: 'secret', name: '血色長夜', desc: '同一局擊敗三名白渡鴉並撤離', hidden: true },
  { id: 'two_bosses', group: 'secret', name: '雙喜臨門', desc: '同一局擊敗兩名 Boss 並撤離', hidden: true },
  { id: 'white_death', group: 'secret', name: '不速之客', desc: '被白渡鴉殺死', hidden: true },
];

export const ACHIEVEMENT = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));
export const tiersOf = (a) => a.tiers ?? [1];
