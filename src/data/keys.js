/**
 * 鑰匙與鎖。鑰匙（key）和銀片憑證（token）是同一套規則，只差收在哪種容器。
 *
 * KEYS 欄位（items.js 會轉成物品）：
 *   name、value、rarity、desc  同一般物品
 *   token     true＝銀片憑證，收在銀片包；省略＝鑰匙，收在鑰匙串（手提箱兩種都收）
 *   uses      可以開幾次，用完消失；省略＝不限次數。物品實例的 uses 記剩餘次數，價值照比例下降
 *   demoOnly  只在試驗場使用，不能賣
 * 所有鑰匙都不上架（noShop），取得方式由掉落或任務另外設定。
 *
 * 鎖記著「哪些鑰匙能開」，所以一把鑰匙可以對多個鎖，一個鎖也可以有多把鑰匙。放在 maps/<id>/objects.js：
 *   CRATES  [x, y, 種類, { keys: [鑰匙 id, …] }]：第四項省略＝沒上鎖
 *   DOORS   { name, keys, x, y, w, h, style, boss? }
 *             x, y, w, h  門占的格子（關著時擋人、擋子彈、擋視線），要放在牆的缺口上
 *             style       外觀，見 DOOR_STYLES
 *             boss        { id: Boss 代號, cell: [x, y] }：開門時 Boss 在那一格出現
 *   EXTRACTS 的 keys：撤離點在上鎖的門後面。每局固定開放，不佔隨機抽選的名額，傭兵也不會選；門打開前畫面會寫需要哪把鑰匙
 * 每局重置；開了的門這一局不會再關上。敵人打不開鎖。
 */
export const UNLOCK_TIME = 1.5; // 開鎖要按住幾秒
export const DOOR_REACH = 1.3;  // 離門幾公尺內可以開

export const DOOR_STYLES = { wood: '木門', vault: '寶庫鐵門', gate: '禁錮大門' };

export const KEYS = {
  key_hunter: { name: '杭特的鑰匙', value: 3000, rarity: 4, uses: 1, desc: '杭特隨身帶著的鐵鑰匙。獵人小屋的密室和東側密林的獵徑用的是同一種鎖，但鑰匙齒只撐得住再開一次。' },
  key_test_copper: { name: '銅鑰匙', value: 3000, rarity: 3, demoOnly: true, desc: '試驗用：同時打得開寶庫和捷徑。' },
  key_test_iron: { name: '鐵鑰匙', value: 1200, rarity: 2, uses: 2, demoOnly: true, desc: '試驗用：打得開上鎖的武器箱與保險箱。鑰匙齒已經快磨平了。' },
  key_test_rusty: { name: '鏽鑰匙', value: 300, rarity: 1, uses: 1, demoOnly: true, desc: '試驗用：這把鑰匙不會發給你，用來看缺鑰匙時的提示。' },
  token_test: { name: '鬥場憑證', value: 5000, rarity: 4, token: true, uses: 1, demoOnly: true, desc: '試驗用：刻著通行紋路的銀片，打得開鬥場大門。' },
};

/** 鎖的設定有沒有問題：回傳錯誤訊息，沒問題回傳 null */
export function lockError(lock) {
  if (!lock.keys?.length) return '沒有設定鑰匙';
  const unknown = lock.keys.filter((id) => !KEYS[id]);
  return unknown.length ? `有不存在的鑰匙 ${unknown.join('、')}` : null;
}
