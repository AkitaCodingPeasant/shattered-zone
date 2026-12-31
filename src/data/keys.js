/**
 * 鑰匙與鎖。鑰匙（key）和銀片憑證（token）是同一套規則，只差收在哪種容器。
 *
 * KEYS 欄位（items.js 會轉成物品）：
 *   name、value、rarity、desc  同一般物品
 *   token     true＝銀片憑證，收在銀片包；省略＝鑰匙，收在鑰匙串（手提箱兩種都收）
 *   uses      可以開幾次，用完消失；省略＝不限次數。物品實例的 uses 記剩餘次數，價值照比例下降
 *   devOnly  只在試驗場使用，不能賣，Object.keys(KEYS) 列不出來
 * 所有鑰匙都不上架（noShop），取得方式由掉落或任務另外設定。
 *
 * 鎖記著「哪些鑰匙能開」，所以一把鑰匙可以對多個鎖，一個鎖也可以有多把鑰匙。放在 maps/<id>/objects.js：
 *   CRATES  [x, y, 種類, { keys: [鑰匙 id, …] }]：第四項省略＝沒上鎖
 *   DOORS   { name, keys, x, y, w, h, style, boss?, inside? }
 *             x, y, w, h  門占的格子（關著時擋人、擋子彈、擋視線），要放在牆的缺口上
 *             style       外觀，見 DOOR_STYLES
 *             boss        { id: Boss 代號, cell: [x, y] }：開門時 Boss 在那一格出現
 *             inside      單向門：裡面是門的哪一側（DOOR_SIDES）。只能從裡面拉開門閂，不用鑰匙，keys 不填
 *   EXTRACTS 的 keys：撤離點在上鎖的門後面。每局固定開放，不佔隨機抽選的名額，傭兵也不會選；門打開前畫面會寫需要哪把鑰匙
 * 每局重置；開了的門這一局不會再關上。敵人打不開鎖。
 */
import { hideEntries } from '../core/util.js';

export const UNLOCK_TIME = 1.5; // 開鎖要按住幾秒
export const DOOR_REACH = 1.3;  // 離門幾公尺內可以開

export const UNBAR_TIME = 0.8;   // 單向門拉開門閂要按住幾秒
/** 單向門的裡面在哪一側：從門往哪個方向 */
export const DOOR_SIDES = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };

export const DOOR_STYLES = { wood: '木門', vault: '寶庫鐵門', gate: '禁錮大門' };

export const KEYS = {
  key_hunter: { name: '杭特的鑰匙', value: 3000, rarity: 4, uses: 1, desc: '杭特隨身帶著的鐵鑰匙。獵人小屋的密室和東側密林的獵徑用的是同一種鎖，但鑰匙齒只撐得住再開一次。' },
  key_leon: { name: '里昂的鑰匙', value: 3500, rarity: 4, uses: 1, desc: '焚風里昂貼身保管的鑰匙，打得開焚風要塞的寶庫，或墓室裡通往山腳的密道。齒紋磨損嚴重，只夠再開一次。' },
  token_witch: { name: '獵巫者通行憑證', value: 9000, rarity: 4, token: true, uses: 10, desc: '衛兵隊長配發的銀片，獵巫公會各處據點通用：焚風要塞的軍火庫、北風哨堡的軍械庫，還有海崖港城的城堡軍械庫。每用一次，紋路就暗一截。' },
  key_smuggler: { name: '走私者的鑰匙', value: 8000, rarity: 4, uses: 10, desc: '走私者之間流通的鑰匙。斷風山驛岩壁裡的藏貨窟，海崖港城東倉庫的私貨間和走私棧橋，用的都是同一種鎖。' },
  key_station: { name: '驛站鑰匙', value: 6000, rarity: 4, uses: 15, desc: '斷風山驛的公務鑰匙，打得開車站站長室和驛館帳房。' },
  key_town: { name: '鎮民鑰匙', value: 3000, rarity: 3, desc: '山口驛鎮的老鑰匙，鐵匠鋪和南北兩間民宅用的是同一種鎖。' },
  key_mason: { name: '石匠鑰匙', value: 3000, rarity: 3, desc: '沾滿石粉的鑰匙，打得開西脊石料場的工具坊。' },
  key_ranger: { name: '巡山人鑰匙', value: 3000, rarity: 3, desc: '巡山人共用的鑰匙，打得開烽火山的守望人小屋和南林木屋。' },
  key_castle: { name: '城堡鑰匙', value: 3500, rarity: 4, uses: 1, desc: '海崖港城城堡的老鑰匙，打得開主堡的寶庫，或塔樓裡的密道。齒紋快磨平了，只夠再開一次。' },
  key_vestry: { name: '聖器室鑰匙', value: 8000, rarity: 4, uses: 10, desc: '海崖港城教堂的鑰匙，打得開祭壇後面的聖器室。' },
  key_merchant: { name: '商會鑰匙', value: 6000, rarity: 4, uses: 15, desc: '海崖港城商會的鑰匙，上城宅邸的東廳、貨運站帳房和商業街南鋪都打得開。' },
  key_miner: { name: '礦工鑰匙', value: 3000, rarity: 3, desc: '海崖港城礦場的鑰匙，打得開礦工棚和碎石加工棚的側間。' },
  key_villager: { name: '鄉民鑰匙', value: 3000, rarity: 3, desc: '海崖港城外的鄉民共用的鑰匙，打得開南田農舍、林邊農舍和漁村的修網屋。' },
  key_resident: { name: '住民鑰匙', value: 3000, rarity: 3, desc: '海崖港城城內民宅的鑰匙，河岸、西街和東街三間小屋用的是同一種鎖。' },
  key_fisher: { name: '漁人鑰匙', value: 8000, rarity: 4, uses: 10, desc: '柳渡村漁人共用的鑰匙，帶著魚腥味，打得開濕地燻魚場的船屋。' },
  key_test_copper: { name: '銅鑰匙', value: 3000, rarity: 3, devOnly: true, desc: '試驗用：同時打得開寶庫和捷徑。' },
  key_test_iron: { name: '鐵鑰匙', value: 1200, rarity: 2, uses: 2, devOnly: true, desc: '試驗用：打得開上鎖的武器箱與保險箱。鑰匙齒已經快磨平了。' },
  key_test_rusty: { name: '鏽鑰匙', value: 300, rarity: 1, uses: 1, devOnly: true, desc: '試驗用：這把鑰匙不會發給你，用來看缺鑰匙時的提示。' },
  token_test: { name: '鬥場憑證', value: 5000, rarity: 4, token: true, uses: 1, devOnly: true, desc: '試驗用：刻著通行紋路的銀片，打得開鬥場大門。' },
};
/** 試驗用的鑰匙：KEYS[id] 拿得到，但列舉不到（見 items.js 的 DEV_ITEM_IDS） */
export const DEV_KEY_IDS = hideEntries(KEYS, (k) => k.devOnly);

/** 鎖的設定有沒有問題：回傳錯誤訊息，沒問題回傳 null */
export function lockError(lock) {
  if (lock.inside) {
    if (!DOOR_SIDES[lock.inside]) return `的單向門方向不正確：${lock.inside}`;
    return lock.keys?.length ? '是單向門，不能再設定鑰匙' : null;
  }
  if (!lock.keys?.length) return '沒有設定鑰匙';
  const unknown = lock.keys.filter((id) => !KEYS[id]);
  return unknown.length ? `有不存在的鑰匙 ${unknown.join('、')}` : null;
}
