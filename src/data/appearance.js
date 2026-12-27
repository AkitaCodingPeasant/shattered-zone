/**
 * 玩家的外觀：藏身處的鏡子可以選的顏色，選好的存在 save.look，只影響畫面。
 *
 * COLORS 每一類的可選顏色：id（存檔用，不要改）、name 顯示名稱、hex 顏色。
 *   hair   髮色。前 COMMON_HAIR 個也是敵人隨機用的髮色，模型用序號指定，新顏色只能加在最後面
 *   eyes   眼睛　skin 皮膚　tunic 衣服。穿胸甲時只剩腰帶與前襬看得到，顏色是 accent，不填就比衣服淺一點
 * DEFAULT_LOOK 還沒照過鏡子時的樣子。hairStyle 是髮型，種類在 game/chibiHair.js 的 HAIR_STYLES
 */
export const COLORS = {
  hair: [
    { id: 'chestnut', name: '深栗色', hex: 0x4c2e21 },
    { id: 'brown', name: '棕色', hex: 0x775032 },
    { id: 'black', name: '黑色', hex: 0x242026 },
    { id: 'gold', name: '暖金色', hex: 0xb1834a },
    { id: 'silver', name: '銀灰色', hex: 0x96959e },
    { id: 'charcoal', name: '深灰色', hex: 0x484950 },
    { id: 'flaxen', name: '亞麻色', hex: 0xd9bf88 },
    { id: 'white', name: '雪白色', hex: 0xe9e7e2 },
    { id: 'copper', name: '赤銅色', hex: 0xa84e26 },
    { id: 'wine', name: '酒紅色', hex: 0x74232e },
    { id: 'navy', name: '墨藍色', hex: 0x2d4068 },
    { id: 'moss', name: '墨綠色', hex: 0x3a5a42 },
  ],
  eyes: [
    { id: 'ink', name: '墨黑色', hex: 0x1a1412 },
    { id: 'brown', name: '深棕色', hex: 0x6b3a1a },
    { id: 'amber', name: '琥珀色', hex: 0xc07a18 },
    { id: 'green', name: '翠綠色', hex: 0x2f8a45 },
    { id: 'blue', name: '湛藍色', hex: 0x2a78c0 },
    { id: 'grey', name: '灰色', hex: 0x76828c },
    { id: 'violet', name: '紫色', hex: 0x7446b0 },
    { id: 'red', name: '紅色', hex: 0xb02a2a },
  ],
  skin: [
    { id: 'pale', name: '白皙', hex: 0xf8dcc6 },
    { id: 'fair', name: '淺膚', hex: 0xf1c9a5 },
    { id: 'warm', name: '暖膚', hex: 0xe3b088 },
    { id: 'tan', name: '小麥', hex: 0xc68a5b },
    { id: 'brown', name: '褐膚', hex: 0x9a6440 },
    { id: 'deep', name: '深褐', hex: 0x6b4430 },
  ],
  tunic: [
    { id: 'lake', name: '湖藍色', hex: 0x4f91ad, accent: 0x8cafc1 },
    { id: 'navy', name: '深藍色', hex: 0x2f4f7c },
    { id: 'teal', name: '青綠色', hex: 0x3a7f74 },
    { id: 'moss', name: '苔綠色', hex: 0x5f7d46 },
    { id: 'mustard', name: '芥黃色', hex: 0xb8903c },
    { id: 'orange', name: '赤橙色', hex: 0xb8683a },
    { id: 'brick', name: '磚紅色', hex: 0x8c3a34 },
    { id: 'purple', name: '紫色', hex: 0x6a4f86 },
    { id: 'brown', name: '棕色', hex: 0x7a5a3e },
    { id: 'linen', name: '亞麻白', hex: 0xd2c7b0 },
    { id: 'steel', name: '鐵灰色', hex: 0x5a616b },
    { id: 'black', name: '墨黑色', hex: 0x2b2d35 },
  ],
};
export const COMMON_HAIR = 6;

export const DEFAULT_LOOK = { hairStyle: 'tousled', hair: 'brown', eyes: 'ink', skin: 'fair', tunic: 'lake' };

/** 這一類選了第幾個顏色；認不得的 id 用預設 */
export function colorIndex(kind, id) {
  const at = (want) => COLORS[kind].findIndex((c) => c.id === want);
  const i = at(id);
  return i < 0 ? at(DEFAULT_LOOK[kind]) : i;
}
export const colorOf = (kind, id) => COLORS[kind][colorIndex(kind, id)];
