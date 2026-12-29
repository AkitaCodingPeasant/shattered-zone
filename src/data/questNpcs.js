/**
 * 任務 NPC 的外觀。位置與台詞寫在任務的 talk 目標（quests.js），畫面在 game/questNpc.js。
 *   name   對話框與互動清單上的名字
 *   look   角色模型的選項（game/chibi.js 的 makeChibi）：faction 服裝、tunic 衣服顏色、accent 腰帶顏色、skin、hairStyle、hair
 *   armor  [胸甲 id, 頭盔 id]，只影響外觀
 */
export const QUEST_NPCS = {
  margot: { name: '瑪戈', look: { faction: 'witch', tunic: 0x2b2528, accent: 0xa3202c, skin: 0, hairStyle: 'shoulder', hair: 4 }, armor: [null, null] },
  merrick: { name: '博爾明', look: { tunic: 0xb8742e, accent: 0x2f5f78, skin: 2, hairStyle: 'tousled', hair: 2 }, armor: ['armor_leather', null] },
  sai: { name: '賽伊', look: { faction: 'merchant', tunic: 0x35304a, accent: 0x7f6ac0, skin: 1, hairStyle: 'hoodTousled', hair: 2 }, armor: [null, null] },
};
