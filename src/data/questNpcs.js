/**
 * 任務 NPC 的外觀。位置與台詞寫在任務的 talk 目標（quests.js），畫面在 game/questNpc.js。
 *   name   對話框與互動清單上的名字
 *   look   角色模型的選項（game/chibi.js 的 makeChibi）：faction 服裝、tunic 衣服顏色、accent 袖口顏色、skin、hairStyle、hair
 *   armor  [胸甲 id, 頭盔 id]，只影響外觀
 *   trader 用這位商人自己的模型與待機動作（game/traderModels.js），填了就不用 look 與 armor
 */
export const QUEST_NPCS = {
  margot: { name: '瑪戈', trader: 'margot' },
  merrick: { name: '博爾明', look: { tunic: 0xb8742e, accent: 0x2f5f78, skin: 2, hairStyle: 'tousled', hair: 2 }, armor: ['armor_leather', null] },
  sai: { name: '賽伊', trader: 'sai' },
  lightkeeper: { name: '守燈人', look: { faction: 'wanderer', tunic: 0x3f5566, accent: 0x9a7a44, skin: 1, hairStyle: 'hoodTousled', hair: 4 }, armor: [null, null] },
  wallguard: { name: '受傷的守軍', look: { faction: 'regular', tunic: 0x5d6470, skin: 1, hairStyle: 'cropped', hair: 1 }, armor: [null, null] },
  tribehunter: { name: '格森斯獵人', look: { faction: 'tribe', tunic: 0x4f5b38, skin: 2, hairStyle: 'tied', hair: 0 }, armor: [null, null] },
  oldneighbour: { name: '隔壁的老婦人', look: { tunic: 0x59626b, accent: 0xb9ab8c, skin: 1, hairStyle: 'lowTied', hair: 4 }, armor: [null, null] },
  freightclerk: { name: '貨運辦事員', look: { tunic: 0x4a5a4c, accent: 0xd6cdb4, skin: 0, hairStyle: 'sidePart', hair: 2 }, armor: [null, null] },
  lodgehunter: { name: '守長屋的獵人', look: { faction: 'tribe', tunic: 0x54462f, skin: 1, hairStyle: 'shoulder', hair: 1 }, armor: [null, null] },
  fishhusband: { name: '漁村的男人', look: { tunic: 0x46606b, accent: 0xb89b6a, skin: 2, hairStyle: 'tousled', hair: 1 }, armor: [null, null] },
  fieldhand: { name: '佃農', look: { tunic: 0x6f6a3c, accent: 0xcdb98a, skin: 2, hairStyle: 'cropped', hair: 2 }, armor: [null, null] },
  dojokeeper: { name: '守道場的老人', look: { tunic: 0x3f434d, accent: 0xa9a294, skin: 1, hairStyle: 'tied', hair: 4 }, armor: [null, null] },
  farmmother: { name: '漁家的母親', look: { tunic: 0x7a4f45, accent: 0xd8c9a8, skin: 0, hairStyle: 'lowTied', hair: 5 }, armor: [null, null] },
};
