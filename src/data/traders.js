/**
 * 商人：每個商人賣自己類別的貨，收購什麼都收，賣給誰價錢都一樣。
 *   買價 = 物品價值 × BUY_MUL；奧托賣的設施材料（MATERIALS）改乘 MATERIAL_MUL。FIXED_PRICE 列的貨直接定價，收購價仍照物品價值算。
 *   收購價 = 買價 × SELL；武器、盔甲、背包改乘 SELL_GEAR，一般容器（貼身鐵匣除外）改乘 SELL_BOX。
 * 賽伊另外有黑市，貨與價格在 blackMarket.js；藍色配件和黑商的裝備只在那裡賣。
 * 以物易物（BARTER）：列在裡面的商品在那位商人那裡只能用雜物換，不收錢，每局 1 件；其他商人有賣的同款照樣用錢買。
 *   材料的總價要略高於商品的價值，不然換來轉賣會賺錢。
 * 物品歸哪個商人由 homeTrader() 依類別決定；彈藥跟著武器走。獵團的裝備（TRIBE_GOODS）不分類別都歸奧菲娜。
 * 商人另外賣自己陣營（factions）用的武器、盔甲與背包，同一件貨可以有好幾位商人賣，限量各自計算。
 * 德里克只賣 DEREK_GOODS 這幾樣，每樣每局 1 件。
 * 容器目前只賣 SHOP_BOXES 這幾樣，其他的試玩版之後再開放（熟鐵匣改由支線取得，任務還沒做）。
 * 不上架：Boss 遺物、6 級（傳世）、紫色配件、任務物品。noShop 不依類別上架，只有同陣營的商人會賣。QUEST_GOODS 例外。
 *
 * 開放條件（沒開放的貨不會出現在貨架上）：
 *   信任等級 1～4，門檻在 TRUST_STEPS，TRUST_MAPS 是另外要先開放的地圖。需要幾級由 goodsLevel() 依稀有度決定，GOODS_LEVEL 列出例外，以物易物的商品看 BARTER 的 level。
 *   SHELF_LEVEL 再依商人把貨往後挪，讓 1 級的貨架只有少數基本款；同一把武器在本行的商人那裡通常比較早開放。
 *   彈藥依穿甲等級，見 AMMO_LEVEL。任務獎勵的 goods 也能讓還不到等級的貨提早開放（鐵芯彈、錐頭弩矢）。
 *   QUEST_GOODS：不看等級，完成指定任務才開放（quests.js 的 rewards.goods）。
 * 限量（stockLimit，每打完一局補滿）：以物易物、德里克與 FIXED_PRICE 的貨 1、精工 2、名匠與神工 1、穿甲 4 以上的彈藥見 AMMO_PACKS，其他無限。
 * 玩家目前的信任、開放與已買數量存在存檔，由 core/progress.js 處理。
 */
import { ITEMS, makeItem, ownValue, rarityOf } from './items.js';
import { gunAmmo } from './ammo.js';
import { FACTION_ARMOR } from './factionArmor.js';
import { FACTION_WEAPONS } from './factionWeapons.js';
import { FACTION_PACKS } from './factionPacks.js';

export const BUY_MUL = 1.5;   // 買價倍率
export const SELL = 0.5;       // 收購價是買價的幾成
export const SELL_GEAR = 0.25; // 武器、盔甲、背包：敵人身上撿得到很多
export const SELL_BOX = 0.13;  // 一般容器
const MATERIAL_MUL = 3;        // 設施材料的買價倍率
/** 直接定價的貨：物品 id → 買價 */
const FIXED_PRICE = { box_junk: 100000 };
/** 奧托賣的設施材料 → 每局幾件 */
const MATERIALS = { planks: 2, iron_bar: 2, hinges: 2, lamp: 1, distiller: 1, tool_drill: 1 };
const AMMO_QTY = 20, AMMO_QTY_AP = 10; // 一份彈藥幾發（穿甲 AP_PEN 以上用後者）
const AP_PEN = 5;
const AMMO_PACKS = { 4: 5, 5: 1, 6: 1 }; // 穿甲 → 每局幾份（沒列的無限）
const RARITY_STOCK = { 3: 2, 4: 1, 5: 1 };   // 稀有度 → 每局幾件（沒列的無限）

export const TRUST_STEPS = [0, 200, 700, 1500]; // 信任等級 1～4 需要的信任
/** 信任等級 → 還要先開放的地圖 id */
export const TRUST_MAPS = { 2: 'harbor' };
/** 給任務與特殊行動用的標準信任獎勵；minor 給奧托的支線，他的委託特別多 */
export const TRUST_REWARD = { quest: 50, major: 100, minor: 25, repeat: 20 };

const RARITY_LEVEL = { 1: 1, 2: 1, 3: 3, 4: 4, 5: 4 };
/** 不照稀有度的等級：第一批精工提早到 2 級；鐵頭弩矢是弩的基本彈藥，1 級就賣 */
const GOODS_LEVEL = {
  bolt: 1,
  box_junk: 2, vault_brass: 2, box_silver: 2, box_packs: 2,
  helm_circlet: 2, kit_fine: 1, kit_leather: 2, kit_chest: 3,
  boatgun: 2,
  eng_wave: 2, rune_wall: 2,
  bag_mid: 2, poleaxe: 2,
};
/**
 * 各商人延後開放的貨：商人 id → { 信任等級: [商品 id] }，蓋過上面的規則。
 * 瑪戈與賽伊的任務目前只夠升到 2 級，獨賣品不要放 3 級。
 */
const SHELF_LEVEL = {
  otto: {
    2: ['pipegun', 'matchlock', 'blunderbuss', 'sawnoff', 'twinhandxbow', 'skinner', 'hatchet', 'arrow',
      'bag_twin', 'bag_small', 'bag_plunder', 'scav_scrap', 'raider_furvest', 'scav_patch', 'raider_furcap', 'raider_studcap'],
    3: ['fowler', 'twinpistol', 'carbine', 'musket', 'doublebarrel', 'boatgun', 'crossbow', 'longsword', 'spear', 'boarspear', 'poleaxe',
      'armor_studded', 'armor_chain', 'raider_skull'],
  },
  margot: {
    2: ['handxbow', 'twinhandxbow', 'dagger', 'saber', 'stiletto', 'carbine', 'musket',
      'bag_courier', 'bag_case', 'armor_studded', 'witch_cuirass', 'army_infantry', 'helm_iron', 'witch_helm'],
    3: ['flintpistol', 'doublebarrel'],
  },
  merrick: {
    2: ['musket', 'carbine', 'sawnoff', 'twinpistol', 'fowler'],
  },
  sai: {
    2: ['rune_reveal',
      'mod_shortbarrel', 'mod_heavycharge', 'mod_heavystock', 'mod_ironbutt', 'mod_bayonet', 'mod_silencer', 'mod_firmgrip', 'mod_quickgrip', 'mod_ferrule', 'mod_flaremuzzle', 'mod_chokemuzzle', 'mod_hardstring', 'mod_steadyrest', 'mod_steellimb',
      'mod_lightlimb', 'mod_bigmag', 'mod_brassscope', 'mod_twinburst', 'mod_honed', 'mod_broadhead', 'mod_needlehead'],
  },
  urga: {
    2: ['longbow', 'birchbow', 'spear', 'longsword', 'dagger', 'skinner', 'pitchfork',
      'bag_satchel', 'bag_vest', 'bag_twin', 'bag_courier', 'bag_hunter', 'tribe_bone', 'tribe_horn'],
    3: ['musket', 'crossbow', 'saber', 'stiletto'],
  },
};
const shelfLevel = (traderId, id) => { const at = Object.entries(SHELF_LEVEL[traderId] ?? {}).find(([, ids]) => ids.includes(id)); return at && Number(at[0]); };
/** 目前上架的容器與鐵匣 */
const SHOP_BOXES = ['box_junk', 'vault_tin', 'vault_brass'];

/** 以物易物：商人 id → { 商品 id: { level 需要的信任等級, items 材料 [[物品 id, 數量]] } } */
export const BARTER = {
  otto: {
    bag_basket: { level: 1, items: [['leather', 6], ['cloth_bolt', 1]] },
  },
  margot: {
    armor_chain: { level: 1, items: [['chain', 4], ['iron_bar', 1], ['tool_tongs', 1]] },
    helm_circlet: { level: 2, items: [['blank_silver', 2], ['rune_ink', 2]] },
    army_helm: { level: 2, items: [['medal', 3], ['leather', 3]] },
    witch_judge: { level: 2, items: [['letter', 2], ['old_book', 1]] },
  },
  merrick: {
    boatgun: { level: 2, items: [['powder_keg', 2], ['gears', 3], ['tool_caliper', 1]] },
    officerpistol: { level: 2, items: [['sea_chart', 1], ['amber', 1]] },
    rifle: { level: 3, items: [['toolkit', 1], ['tool_caliper', 2], ['springs', 2], ['powder_keg', 1]] },
  },
  sai: {
    rune_quake: { level: 2, items: [['smuggler_coin', 3]] },
    bag_mid: { level: 2, items: [['smuggler_coin', 4]] },
    rune_wall: { level: 2, items: [['blank_silver', 2], ['rune_ink', 1]] },
    eng_wave: { level: 2, items: [['blank_silver', 1], ['rune_ink', 1], ['tool_chisel', 3]] },
    mod_brassscope_3: { level: 2, items: [['lamp', 3], ['tool_caliper', 1], ['pocketwatch', 1]] },
  },
};
/** 商人 traderId 的 id 要用什麼換：[[物品 id, 數量]]；用錢買的回傳 null */
export const barterOf = (traderId, id) => BARTER[traderId]?.[id]?.items ?? null;

/** 彈藥依穿甲 0～6 需要的信任等級；1 級只賣普通彈 */
const AMMO_LEVEL = [2, 2, 1, 2, 3, 4, 4];
/** 完成任務才開放的貨 */
export const QUEST_GOODS = ['vault_silver', 'rune_blink'];
/** 奧托另外賣的公會備品：只認識他時也買得到基本裝備 */
const GUILD_SUPPLIES = ['dagger', 'flintpistol', 'handxbow', 'armor_leather', 'helm_leather', 'bag_pouch', 'bag_satchel', 'bag_vest', 'bag_twin', ...gunAmmo(), 'bolt', 'arrow'];

/** 德里克的貨（少而精）與需要的信任等級；祕銀匣要完成任務才開放（QUEST_GOODS），不看這裡的等級 */
const DEREK_GOODS = { rune_ink: 1, letter: 1, toolkit: 2, doctor_bag: 2, vault_steel: 3, mithril_bar: 3, box_case: 4, vault_silver: 4 };

/** 一開始就認識的商人 */
export const FIRST_TRADER = 'otto';
/** 隱藏商人：認識之前，商人列完全不顯示他（其他人會顯示「？？？」） */
export const HIDDEN_TRADER = 'derek';

/** 商人清單（分頁順序）。name 身分、person 名字、icon 分頁方牌上的代表物品 id、factions 所屬陣營（賣這些陣營的裝備）、greetings 每次拜訪隨機說一句（{稱呼} 會換成對玩家的叫法，見 playerName.js）。任務在 quests.js（依 trader 欄位對應） */
export const TRADERS = [
  {
    id: 'otto', name: '冒險者公會', person: '奧托', icon: 'doctor_bag', factions: ['wanderer', 'raider'], desc: '醫療用品、公會備品，以及拾荒者與劫掠民的裝備',
    greetings: ['「登記簿在這裡，名字寫清楚一點。」', '「公會不選邊。我也一樣。」',
      '「回來了？那我把你的名字從另一本簿子上劃掉。」', '「需要什麼就說，不必告訴我原因。」', '「{稱呼}，樓下的燈記得熄。燈油也要錢。」'],
  },
  {
    id: 'margot', name: '獵巫審判官', person: '瑪戈', icon: 'crossbow', factions: ['witch', 'regular'], desc: '盔甲、頭盔、弩、弩矢，以及獵巫者與正規軍的裝備',
    greetings: ['「把門關上。隔牆有耳，這裡的牆尤其薄。」', '「你看到什麼就說什麼，別替我下結論。」',
      '「公會有公會的規矩。破壞規矩的人，也包括穿這身衣服的。」', '「站直。甲要合身才擋得住東西。」', '「{稱呼}，把話說短一點。」'],
  },
  {
    id: 'merrick', name: '島嶼火藥商', person: '博爾明', icon: 'powder_keg', desc: '火器與各種口徑的子彈',
    greetings: ['「來得正好！別靠那桶太近，剛到的貨。」', '「魔術師練十年，我的客人練一個下午。」',
      '「聽見沒有？遠處那一聲，八成是我賣的。」', '「價錢好談，火種先放門外。」', '「{稱呼}！今天要響一點的，還是準一點的？」'],
  },
  {
    id: 'sai', name: '黑市符文商', person: '賽伊', icon: 'rune_quake', desc: '符文、刻印與武器配件，另有每局換貨的黑市',
    greetings: ['「先看錢，再看貨。」', '「別問來源，我也不問你的。」',
      '「有人跟著你嗎？……那就好。」', '「銀片擦乾淨再還我，指紋會說話。」', '「{稱呼}，今天有帶錢吧？」'],
  },
  {
    id: 'urga', name: '格森斯獵團', person: '奧菲娜', icon: 'longbow', factions: ['tribe'], desc: '弓、箭、近戰武器、背包與獵團裝備',
    greetings: ['「你走路太大聲，獵物早跑了。」', '「坐。火邊還有位子。」',
      '「刀要自己磨。交給別人磨的刀，認不得你。」', '「帝國人說這裡是他們的地。風可不這麼說。」', '「{稱呼}，把靴子擦乾淨再進來。」'],
  },
  {
    id: 'derek', name: '神祕的貴族', person: '德里克', icon: 'box_case', desc: '貼身鐵匣與稀有雜物，樣數不多，每樣每局一件',
    greetings: ['「我帶的東西不多，每一件都用得上。」', '「答應你的事，我會做到。沒答應的，別替我記著。」',
      '「兩邊都說這裡是他們的。你先聽，別急著點頭。」', '「慢慢看。值得買的東西不怕你多想一會兒。」'],
  },
];
export const TRADER = Object.fromEntries(TRADERS.map((t) => [t.id, t]));

const WEAPON_TRADER = { gun: 'merrick', xbow: 'margot', bow: 'urga', melee: 'urga' };
const AMMO_TRADER = { bolt: 'margot', arrow: 'urga' }; // 沒列的（火器的四種口徑）歸博爾明

const TRIBE_GOODS = new Set([...Object.values(FACTION_ARMOR.tribe).flat(), 'windlassxbow', 'birchgun']); // 弓與近戰本來就歸奧菲娜

/** 商人 id → 同陣營的武器、盔甲與背包 */
const FACTION_GOODS = Object.fromEntries(TRADERS.map((t) => [t.id, new Set((t.factions ?? []).flatMap((f) => [
  ...Object.values(FACTION_WEAPONS[f]).flat().map(([id]) => id), ...Object.values(FACTION_ARMOR[f]).flat(), ...FACTION_PACKS[f].map(([id]) => id),
]))]));

/** 物品的自家商人 id */
export function homeTrader(id) {
  if (TRIBE_GOODS.has(id)) return 'urga';
  const d = ITEMS[id];
  const own = d.noShop && TRADERS.find((t) => FACTION_GOODS[t.id].has(id)); // 只有同陣營商人賣的，也歸那位商人
  if (own) return own.id;
  if (DEREK_GOODS[id] && d.cat !== 'loot') return 'derek';
  if (d.weapon) return WEAPON_TRADER[d.weapon.kind];
  if (d.ammo) return AMMO_TRADER[d.ammo.group] ?? 'merrick';
  if (d.armor) return 'margot';
  if (d.rune || d.engrave || d.mod) return 'sai';
  if (d.pack) return 'urga';
  return 'otto'; // 醫療、容器、雜物、鑰匙
}

/** 裝著東西的背包或容器：要先清空才能賣 */
export const isFilled = (it) => !!it.contents?.length;

/** 任務物品、Dev 護符與奧托的支援品（aid）不能賣；背包與容器要清空才能賣。 */
export const canSell = (it) => !isFilled(it) && !it.aid && !ITEMS[it.id].quest && !ITEMS[it.id].devOnly;

/** 收購 id 的倍率（乘在物品價值上） */
const sellRate = (id) => BUY_MUL * (ITEMS[id].weapon || ITEMS[id].armor || ITEMS[id].pack ? SELL_GEAR : ITEMS[id].box && !ITEMS[id].box.vault ? SELL_BOX : SELL);

/** 賣給商人的價格（武器配件各自算） */
export function sellValue(it) {
  if (!it) return 0;
  let v = ownValue(it) * sellRate(it.id);
  if (it.mods) for (const m of Object.values(it.mods)) if (m) v += ITEMS[m.id].value * sellRate(m.id);
  return Math.round(v);
}

function onShelf(id, traderId) {
  const d = ITEMS[id], rarity = rarityOf(d);
  if (traderId === 'otto' && MATERIALS[id]) return true;
  if (d.mod && rarity === 3 && !barterOf(traderId, id)) return false; // 藍色配件只在黑市
  if (d.boss || (d.noShop && !FACTION_GOODS[traderId].has(id)) || d.quest || d.cat === 'loot' || (d.box && !SHOP_BOXES.includes(id))) return false;
  return !!d.ammo || QUEST_GOODS.includes(id) || (rarity !== 6 && !(d.mod && rarity >= 4));
}

/** 商人 traderId 賣 id 需要的信任等級；完成任務才開放的貨回傳 null */
export function goodsLevel(id, traderId) {
  if (BARTER[traderId]?.[id]) return BARTER[traderId][id].level;
  if (QUEST_GOODS.includes(id)) return null;
  const d = ITEMS[id];
  return shelfLevel(traderId, id) ?? DEREK_GOODS[id] ?? GOODS_LEVEL[id] ?? (d.ammo ? AMMO_LEVEL[d.ammo.pen] : RARITY_LEVEL[rarityOf(d)]) ?? 1;
}

/** 每局最多買幾份（無限回傳 Infinity） */
export function stockLimit(id, traderId) {
  if (DEREK_GOODS[id] || FIXED_PRICE[id] || barterOf(traderId, id)) return 1;
  if (MATERIALS[id]) return MATERIALS[id];
  const { ammo } = ITEMS[id];
  if (ammo) return AMMO_PACKS[ammo.pen] ?? Infinity;
  return RARITY_STOCK[rarityOf(ITEMS[id])] ?? Infinity;
}

/** 商人的所有貨（含還沒開放的）[{ id, qty 一份幾個 }] */
export function traderStock(traderId) {
  return Object.keys(ITEMS)
    .filter((id) => (traderId === 'derek' ? DEREK_GOODS[id]
      : onShelf(id, traderId) && (homeTrader(id) === traderId || FACTION_GOODS[traderId].has(id) || (traderId === 'otto' && GUILD_SUPPLIES.includes(id)))))
    .map((id) => {
      const a = ITEMS[id].ammo;
      return { id, qty: a ? (a.pen >= AP_PEN ? AMMO_QTY_AP : AMMO_QTY) : 1 };
    });
}
/** 一份的價格；黑市的貨自己帶 price */
export const buyPrice = (s) => s.price ?? FIXED_PRICE[s.id] ?? Math.round(ITEMS[s.id].value * s.qty * (MATERIALS[s.id] ? MATERIAL_MUL : BUY_MUL));
/** 買下來的物品實例 */
export const buyItem = (s) => makeItem(s.id, s.qty);
