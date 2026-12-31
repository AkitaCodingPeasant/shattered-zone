/**
 * 盔甲：胸甲（body）＋頭盔（head）。
 *
 * 三種抗性分開計算：
 *  ranged 抗射：對火器、弓弩，等級 0～6，和彈藥的穿甲等級比較
 *  melee  抗刃：對近戰，等級 0～6，和近戰武器的穿甲等級比較（頭盔沒有，近戰沒有爆擊）
 *         6 級只有神工盔甲有，而且抗射、抗刃只有一項到 6
 *  magic  抗魔：對符文、刻印，百分比，胸甲＋頭盔相加（上限 MAGIC_CAP）；不扣耐久，壞了也有效
 *
 * 一般命中看胸甲，爆擊看頭盔；近戰只看胸甲。
 * 穿甲 ≥ 等級：全額傷害；差 1 級：×0.5；差 2 級以上：×0.2（沒打穿不會流血）。
 * 每次被打扣耐久：打穿扣得少、沒打穿扣得多；耐久歸零 = 壞掉，抗射、抗刃失效。
 * 壞了回倉庫花錢修，每修一次最大耐久減少 REPAIR_LOSS。
 *
 *  dur：耐久；move：移速倍率（只影響走路、奔跑，不影響位移技能）；view：視野加減（公尺）
 *  look：外觀（armorArt.js 的 ARMOR_BODY_LOOKS／ARMOR_HEAD_LOOKS；Boss 遺物在 bossGear.js）
 *  boss：Boss 遺物（只有 Boss 會掉，商店不賣），值是掉落它的 Boss id
 *  skillCd：位移技能冷卻倍率
 *  poise：被擊退距離與踉蹌時間的倍率
 *  reload：換彈時間倍率（杭特的大衣）
 *  reloadGuard：裝填時受到的傷害倍率，盔甲計算之後再乘，流血不算（巴爾薩的圍裙）
 *  steady：瞄準、拉弓時不減速，所有遠程武器都有效（風行者的披肩）
 *  bloom：每發增加的射擊擴散倍率，所有遠程武器都有效，和配件相乘（費里的獨眼重盔）
 *  stamina：奔跑體力上限的倍率，回滿的時間不變（蒼鷺盔）
 *  afterimage：殘影秒數：敵人從看得到變成看不到後，紅色輪廓繼續顯示這麼久（焚風的披風、面具；整套相加）
 *  rarity：稀有度 1～6（見 items.js 的 RARITY）；noShop：不依類別上架，只有同陣營的商人賣（traders.js 的 factions），沒有的就只能撿
 */
export const ARMOR_SLOTS = ['body', 'head'];
export const ARMOR_SLOT_NAME = { body: '胸甲', head: '頭盔' };
export const MAGIC_CAP = 0.6;
export const REPAIR_LOSS = 0.1;      // 每次修理，最大耐久減少原始耐久的 10%
export const REPAIR_MIN = 0.3;       // 最大耐久最少剩原始的 30%
export const REPAIR_COST = 0.35;     // 修滿的費用 = 物品價值 × 損壞比例 × 0.35

export const ARMOR = {
  // ---------- 胸甲 ----------
  armor_leather: { name: '皮甲',     slot: 'body', ranged: 1, melee: 1, magic: 0.10, dur: 40,  move: 0.98, value: 450, rarity: 1,  look: 'leather' },
  armor_studded: { name: '鉚釘皮甲', slot: 'body', ranged: 3, melee: 2, magic: 0.05, dur: 60,  move: 0.95, value: 1800, rarity: 2, look: 'studded' },
  armor_chain:   { name: '鎖子甲',   slot: 'body', ranged: 2, melee: 4, magic: 0,    dur: 70,  move: 0.94, value: 1500, rarity: 2, look: 'chain' },
  armor_plate:   { name: '板甲',     slot: 'body', ranged: 4, melee: 4, magic: 0,    dur: 110, move: 0.88, value: 4200, rarity: 4, look: 'plate' },
  armor_robe:    { name: '銀線法袍', slot: 'body', ranged: 1, melee: 1, magic: 0.40, dur: 35,  move: 1.0,  value: 2600, rarity: 3, look: 'robe' },
  armor_vest:       { name: '鋼片背心',   slot: 'body', ranged: 4, melee: 2, magic: 0,    dur: 65,  move: 0.94, value: 3000,  rarity: 3, look: 'vest' },
  armor_scale:      { name: '鱗甲',       slot: 'body', ranged: 3, melee: 4, magic: 0,    dur: 85,  move: 0.92, value: 3200,  rarity: 3, look: 'scale' },
  armor_cuirass:    { name: '胸甲騎兵甲', slot: 'body', ranged: 5, melee: 3, magic: 0,    dur: 100, move: 0.89, value: 5500,  rarity: 4, look: 'cuirass' },
  armor_silvermail: { name: '銀環鎖甲',   slot: 'body', ranged: 3, melee: 3, magic: 0.25, dur: 75,  move: 0.97, value: 5000,  rarity: 4, look: 'silvermail' },
  armor_rampart:    { name: '城壁重甲',   slot: 'body', ranged: 6, melee: 4, magic: 0,    dur: 140, move: 0.82, value: 18000, rarity: 5, noShop: true, look: 'rampart' },
  armor_bladebreak: { name: '斷刃重甲',   slot: 'body', ranged: 4, melee: 6, magic: 0,    dur: 140, move: 0.84, value: 18000, rarity: 5, noShop: true, look: 'bladebreak' },
  // 陣營專屬（套組與特色見 factionArmor.js）：由同陣營的商人販售
  scav_quilt:      { name: '拼布棉甲',   slot: 'body', ranged: 2, melee: 2, magic: 0,    dur: 38,  move: 0.98, value: 750,   rarity: 1, noShop: true, look: 'scavQuilt' },
  scav_scrap:      { name: '廢鐵掛甲',   slot: 'body', ranged: 3, melee: 2, magic: 0,    dur: 46,  move: 0.96, value: 1300,  rarity: 2, noShop: true, look: 'scavScrap' },
  raider_furvest:  { name: '毛皮背心',   slot: 'body', ranged: 1, melee: 2, magic: 0,    dur: 40,  move: 0.98, value: 480,   rarity: 1, noShop: true, look: 'raiderFurVest' },
  merchant_padded: { name: '油布夾甲',   slot: 'body', ranged: 2, melee: 2, magic: 0,    dur: 50,  move: 0.99, value: 1200,  rarity: 2, noShop: true, look: 'merchantPadded' },
  merchant_king:   { name: '走私王夾甲', slot: 'body', ranged: 5, melee: 3, magic: 0,    dur: 85,  move: 0.93, value: 6800,  rarity: 4, noShop: true, look: 'merchantKing' },
  witch_coat:      { name: '執法皮甲',   slot: 'body', ranged: 2, melee: 1, magic: 0,    dur: 60,  move: 0.97, value: 1100,  rarity: 2, look: 'witchCoat' },
  witch_cuirass:   { name: '黑鋼胸甲',   slot: 'body', ranged: 3, melee: 2, magic: 0,    dur: 80,  move: 0.94, value: 2300,  rarity: 2, look: 'witchCuirass' },
  witch_judge:     { name: '審判官甲',   slot: 'body', ranged: 4, melee: 3, magic: 0,    dur: 85,  move: 0.91, value: 3600,  rarity: 3, look: 'witchJudge' },
  witch_heavy:     { name: '處刑者重甲', slot: 'body', ranged: 5, melee: 3, magic: 0,    dur: 120, move: 0.87, value: 6200,  rarity: 4, look: 'witchHeavy' },
  tribe_hide:      { name: '獵手皮甲',   slot: 'body', ranged: 2, melee: 2, magic: 0,    dur: 42,  move: 0.98, value: 1000,  rarity: 2, look: 'tribeHide' },
  tribe_bone:      { name: '骨片甲',     slot: 'body', ranged: 3, melee: 3, magic: 0,    dur: 55,  move: 0.96, value: 2100,  rarity: 2, look: 'tribeBone' },
  tribe_warden:    { name: '林衛鋼甲',   slot: 'body', ranged: 4, melee: 3, magic: 0,    dur: 65,  move: 0.93, value: 3300,  rarity: 3, look: 'tribeWarden' },
  tribe_stag:      { name: '白鹿重甲',   slot: 'body', ranged: 5, melee: 4, magic: 0,    dur: 85,  move: 0.90, value: 6500,  rarity: 4, look: 'tribeStag' },
  army_infantry:   { name: '步兵甲',     slot: 'body', ranged: 3, melee: 3, magic: 0,    dur: 95,  move: 0.92, value: 2600,  rarity: 2, noShop: true, look: 'armyInfantry' },
  gate_coat:        { name: '守軍半身甲', slot: 'body', ranged: 1, melee: 1, magic: 0.10, dur: 40,  move: 0.98, value: 220,   rarity: 1, noShop: true, look: 'gateCoat' },
  // 白渡鴉的胸甲，只有白渡鴉會掉
  white_feather:    { name: '白羽鋼甲',   slot: 'body', ranged: 5, melee: 5, magic: 0,    dur: 110, move: 0.89, value: 12000, rarity: 6, noShop: true, look: 'cuirass' },
  // ---------- Boss 遺物 ----------
  josh_cloak:     { name: '賈許的披風',     slot: 'body', ranged: 2, melee: 2, magic: 0.30, dur: 50,  move: 1.05, skillCd: 0.75, value: 6000, rarity: 6, look: 'joshCloak', boss: 'josh' },
  ironfist_plate: { name: '克西桑特的板甲', slot: 'body', ranged: 4, melee: 5, magic: 0.10, dur: 120, move: 0.84, poise: 0.5,    value: 8000, rarity: 6, look: 'ironPlate', boss: 'ironFist' },
  leon_cloak:     { name: '焚風的披風',     slot: 'body', ranged: 2, melee: 2, magic: 0.20, dur: 50,  move: 1.03, afterimage: 0.5, value: 6500, rarity: 6, look: 'leonCloak', boss: 'leon' },
  hunter_coat:    { name: '杭特的大衣',     slot: 'body', ranged: 3, melee: 1, magic: 0.10, dur: 60,  move: 0.97, reload: 0.75,    value: 6500, rarity: 6, look: 'hunterCoat', boss: 'hunter' },
  founder_apron:  { name: '巴爾薩的圍裙',   slot: 'body', ranged: 3, melee: 2, magic: 0.20, dur: 65,  move: 0.96, reloadGuard: 0.7, value: 6500, rarity: 6, look: 'founderApron', boss: 'founder' },
  stag_mantle:    { name: '風行者的披肩',   slot: 'body', ranged: 2, melee: 2, magic: 0.20, dur: 50,  move: 1.03, steady: true, value: 6500, rarity: 6, look: 'stagMantle', boss: 'stagArcher' },
  // ---------- 頭盔 ----------
  helm_leather:  { name: '皮帽',     slot: 'head', ranged: 1, melee: 0, magic: 0.05, dur: 25, move: 1.0,  value: 300, rarity: 1,  look: 'cap' },
  helm_iron:     { name: '鐵盔',     slot: 'head', ranged: 3, melee: 0, magic: 0,    dur: 50, move: 0.98, value: 1300, rarity: 2, look: 'iron' },
  helm_great:    { name: '巨盔',     slot: 'head', ranged: 5, melee: 0, magic: 0,    dur: 80, move: 0.96, value: 3200, rarity: 4, look: 'great', view: -6 },
  helm_circlet:  { name: '符文頭環', slot: 'head', ranged: 0, melee: 0, magic: 0.25, dur: 30, move: 1.0,  value: 2200, rarity: 3, look: 'circlet' },
  helm_visor:    { name: '護面盔',   slot: 'head', ranged: 4, melee: 0, magic: 0,    dur: 60, move: 0.97, value: 2200, rarity: 3, look: 'visor', view: -3 },
  helm_silver:   { name: '銀紋盔',   slot: 'head', ranged: 3, melee: 0, magic: 0.20, dur: 55, move: 0.99, value: 4000, rarity: 4, look: 'silver' },
  helm_rampart:  { name: '城壁重盔', slot: 'head', ranged: 6, melee: 0, magic: 0,    dur: 100, move: 0.94, value: 10000, rarity: 5, noShop: true, look: 'rampart', view: -8 },
  // 陣營專屬。布帽、毛皮帽這類帽子佔 2×1，頭盔佔 2×2（items.js 的 SIZES）
  scav_pot:       { name: '鐵鍋盔',     slot: 'head', ranged: 2, melee: 0, magic: 0, dur: 30, move: 0.99, value: 450,  rarity: 1, noShop: true, look: 'scavPot' },
  scav_patch:     { name: '拼接鐵盔',   slot: 'head', ranged: 3, melee: 0, magic: 0, dur: 38, move: 0.99, value: 950,  rarity: 2, noShop: true, look: 'scavPatch' },
  raider_furcap:  { name: '毛皮帽',     slot: 'head', ranged: 1, melee: 0, magic: 0, dur: 28, move: 1.0,  value: 320,  rarity: 1, noShop: true, look: 'raiderFurCap' },
  raider_studcap: { name: '鉚釘皮盔',   slot: 'head', ranged: 2, melee: 0, magic: 0, dur: 38, move: 0.99, value: 700,  rarity: 2, noShop: true, look: 'raiderStudCap' },
  raider_skull:   { name: '獸骨鐵盔',   slot: 'head', ranged: 3, melee: 0, magic: 0, dur: 48, move: 0.98, value: 1300, rarity: 2, noShop: true, look: 'raiderSkull' },
  merchant_hat:   { name: '油布硬帽',   slot: 'head', ranged: 2, melee: 0, magic: 0, dur: 32, move: 1.0,  value: 700,  rarity: 2, noShop: true, look: 'merchantHat' },
  merchant_scale: { name: '鱗片盔',     slot: 'head', ranged: 3, melee: 0, magic: 0, dur: 45, move: 0.99, value: 1500, rarity: 2, noShop: true, look: 'merchantScale' },
  merchant_visor: { name: '護目鋼盔',   slot: 'head', ranged: 4, melee: 0, magic: 0, dur: 55, move: 0.98, value: 2400, rarity: 3, noShop: true, look: 'merchantGoggles', view: -3 },
  merchant_mask:  { name: '走私王面甲', slot: 'head', ranged: 5, melee: 0, magic: 0, dur: 70, move: 0.98, value: 3700, rarity: 4, noShop: true, look: 'merchantMask', view: -6 },
  witch_tricorn:  { name: '三角帽',     slot: 'head', ranged: 2, melee: 0, magic: 0, dur: 36, move: 1.0,  value: 750,  rarity: 2, look: 'witchTricorn' },
  witch_helm:     { name: '鋼簷三角盔', slot: 'head', ranged: 3, melee: 0, magic: 0, dur: 58, move: 0.98, value: 1600, rarity: 2, look: 'witchHelm' },
  witch_mask:     { name: '處刑者面甲', slot: 'head', ranged: 5, melee: 0, magic: 0, dur: 85, move: 0.96, value: 3400, rarity: 4, look: 'witchMask', view: -6 },
  tribe_hat:      { name: '白羽獵帽',   slot: 'head', ranged: 2, melee: 0, magic: 0, dur: 28, move: 1.0,  value: 800,  rarity: 2, look: 'tribeHat', view: 2 },
  tribe_horn:     { name: '短角皮盔',   slot: 'head', ranged: 3, melee: 0, magic: 0, dur: 38, move: 0.99, value: 1500, rarity: 2, look: 'tribeHorn', view: 1 },
  tribe_antler:   { name: '鹿角鋼盔',   slot: 'head', ranged: 4, melee: 0, magic: 0, dur: 46, move: 0.98, value: 2600, rarity: 3, look: 'tribeAntler' },
  tribe_crown:    { name: '白鹿冠盔',   slot: 'head', ranged: 5, melee: 0, magic: 0, dur: 60, move: 0.97, value: 4000, rarity: 4, look: 'tribeCrown' },
  army_helm:      { name: '紅纓軍盔',   slot: 'head', ranged: 4, melee: 0, magic: 0, dur: 72, move: 0.96, value: 2700, rarity: 3, noShop: true, look: 'armyHelm', view: -3 },
  // 焚風小隊的隊員掉落（見 items.js 的 SQUAD_DROPS），遮住整張臉
  flame_mask:    { name: '焚風小隊面具', slot: 'head', ranged: 2, melee: 0, magic: 0.50, dur: 35, move: 1.0, value: 2400, rarity: 3, noShop: true, look: 'flameMask' },
  // 渡鴉戴的面罩，只有渡鴉會掉
  helm_halfmask: { name: '鋼製半面罩',   slot: 'head', ranged: 2, melee: 0, magic: 0,    dur: 40, move: 1.0, value: 900, rarity: 2, noShop: true, look: 'halfMask' },
  // 海崖港城城堡火槍手的制式裝備，數值和皮甲、皮帽相同，便宜（見 gatekeeper.js 的 GATE_GUNNER）
  gate_helm:     { name: '守軍寬簷盔',   slot: 'head', ranged: 1, melee: 0, magic: 0.05, dur: 25, move: 1.0, value: 130, rarity: 1, noShop: true, look: 'gateHelm' },
  leon_mask:     { name: '焚風的面具',   slot: 'head', ranged: 2, melee: 0, magic: 0.50, dur: 45, move: 1.0, afterimage: 0.5, value: 6000, rarity: 6, look: 'leonMask', boss: 'leon' },
  heron_helm:    { name: '蒼鷺盔',       slot: 'head', ranged: 3, melee: 0, magic: 0.10, dur: 55, move: 1.0, stamina: 4 / 3, value: 6000, rarity: 6, look: 'heronHelm', boss: 'ferryKnight' },
  warden_helm:   { name: '獨眼重盔',     slot: 'head', ranged: 5, melee: 0, magic: 0,    dur: 90, move: 0.95, view: -12, bloom: 0.7, value: 6000, rarity: 6, look: 'wardenHelm', boss: 'warden' },
};

// 耐久扣除：傷害 × 這個比例（打穿扣得少，沒打穿扣得多）
const WEAR_PEN = 0.12, WEAR_BLOCK = 0.3;

/** 穿甲 pen 對等級 cls 的傷害倍率 */
export function penMul(pen, cls) {
  const gap = cls - pen;
  return gap <= 0 ? 1 : gap === 1 ? 0.5 : 0.2;
}

/** 胸甲（物品或 null）算不算輕裝：沒穿，或移速倍率不低於 LIGHT_MOVE。目前只影響被射倒時會不會擊飛 */
const LIGHT_MOVE = 0.95;
export const isLightArmor = (item) => !item || ARMOR[item.id].move >= LIGHT_MOVE;

/** 盔甲物品 id 該穿在第幾格（0 胸甲、1 頭盔） */
export const armorIndex = (id) => ARMOR_SLOTS.indexOf(ARMOR[id].slot);
/** 物品 id 能不能穿在第 i 格 */
export const armorFits = (id, i) => !!ARMOR[id] && ARMOR_SLOTS[i] === ARMOR[id].slot;

/** 物品對應的盔甲定義（不是盔甲回傳 null） */
export const armorDef = (item) => (item && ARMOR[item.id]) || null;
export const maxDurOf = (item) => item.maxDur ?? ARMOR[item.id].dur;
export const durOf = (item) => item.dur ?? maxDurOf(item);
export const isBroken = (item) => durOf(item) <= 0;

/**
 * 計算一次命中經過盔甲後的結果，並扣耐久。
 *  armor：[胸甲, 頭盔]；kind：'ranged' / 'melee' / 'magic'；pen：穿甲等級；crit：爆擊（看頭盔）
 * 回傳 { dmg, pen: 有沒有打穿, piece: 擋下的那件, broke: 這一下打壞了 }
 */
export function armorHit(armor, dmg, kind, pen = 0, crit = false) {
  const out = { dmg, pen: true, piece: null, broke: false };
  if (!armor) return out;
  if (kind === 'magic') {
    const m = Math.min(MAGIC_CAP, armor.reduce((s, it) => s + (armorDef(it)?.magic || 0), 0));
    out.dmg = dmg * (1 - m);
    return out;
  }
  const piece = kind === 'ranged' && crit ? armor[1] : armor[0];
  const d = armorDef(piece);
  if (!d || isBroken(piece)) return out;
  const cls = kind === 'melee' ? d.melee : d.ranged;
  if (!cls) return out;
  const mul = penMul(pen, cls);
  out.piece = piece;
  out.pen = mul >= 1;
  out.dmg = dmg * mul;
  piece.dur = Math.max(0, durOf(piece) - dmg * (out.pen ? WEAR_PEN : WEAR_BLOCK));
  out.broke = piece.dur <= 0;
  return out;
}

/** 天生護甲 { ranged, melee, magic }（狂怒費里）：規則同盔甲，但不分部位、不扣耐久。回傳格式同 armorHit */
export function guardHit(guard, dmg, kind, pen = 0) {
  if (kind === 'magic') return { dmg: dmg * (1 - guard.magic), pen: true, piece: null, broke: false };
  const mul = penMul(pen, guard[kind]);
  return { dmg: dmg * mul, pen: mul >= 1, piece: null, broke: false };
}

/** 整套盔甲的移速倍率、視野加減 */
export const armorMove = (armor) => (armor || []).reduce((m, it) => m * (armorDef(it)?.move ?? 1), 1);
export const armorView = (armor) => (armor || []).reduce((v, it) => v + (armorDef(it)?.view || 0), 0);
/** 位移技能冷卻倍率（披風） */
export const armorSkillCd = (armor) => (armor || []).reduce((m, it) => m * (armorDef(it)?.skillCd ?? 1), 1);
/** 被擊退、踉蹌的倍率（克西桑特的板甲） */
export const armorPoise = (armor) => (armor || []).reduce((m, it) => m * (armorDef(it)?.poise ?? 1), 1);
/** 裝填時受到的傷害倍率（巴爾薩的圍裙） */
export const armorReloadGuard = (armor) => (armor || []).reduce((m, it) => m * (armorDef(it)?.reloadGuard ?? 1), 1);
/** 換彈時間倍率（杭特的大衣） */
export const armorReload = (armor) => (armor || []).reduce((m, it) => m * (armorDef(it)?.reload ?? 1), 1);
/** 瞄準、拉弓時會不會減速（風行者的披肩） */
export const armorSteady = (armor) => (armor || []).some((it) => armorDef(it)?.steady);
/** 每發增加的射擊擴散倍率（費里的獨眼重盔） */
export const armorBloom = (armor) => (armor || []).reduce((m, it) => m * (armorDef(it)?.bloom ?? 1), 1);
/** 奔跑體力上限的倍率（蒼鷺盔） */
export const armorStamina = (armor) => (armor || []).reduce((m, it) => m * (armorDef(it)?.stamina ?? 1), 1);
/** 殘影秒數（焚風的披風＋面具可疊加） */
export const armorAfterimage = (armor) => (armor || []).reduce((s, it) => s + (armorDef(it)?.afterimage || 0), 0);

/**
 * 敵人死亡掉落的盔甲：名匠、神工的最大耐久最多剩原始的 DROP_DUR（修理補不回來），完整的要跟商人買。
 * 敵人穿著時不受影響；Boss 遺物不算。直接改傳入的物品，重複呼叫不會再扣。
 */
const DROP_DUR = 0.5;
export function wearDropped(item) {
  const d = armorDef(item);
  if (!d || d.rarity < 4 || d.rarity > 5) return;
  item.maxDur = Math.min(maxDurOf(item), Math.round(d.dur * DROP_DUR));
  item.dur = Math.min(item.dur ?? item.maxDur, item.maxDur);
}

/** 修理費用（修到目前的最大耐久）；不需要修回傳 0 */
export function repairCost(item) {
  const d = armorDef(item);
  if (!d) return 0;
  const lost = maxDurOf(item) - durOf(item);
  if (lost <= 0.5) return 0;
  return Math.max(10, Math.round(d.value * (lost / d.dur) * REPAIR_COST));
}

/** 修理：耐久補滿，但最大耐久減少 */
export function repair(item) {
  const d = ARMOR[item.id];
  const max = Math.max(d.dur * REPAIR_MIN, maxDurOf(item) - d.dur * REPAIR_LOSS);
  item.maxDur = Math.round(max);
  item.dur = item.maxDur;
}

/** 神工盔甲。敵人拿不到神工武器，但衛兵隊長與全裝傭兵有小機率換上其中一件（機率在 difficulty.js、mercenaryLoadout.js） */
export const MASTER_ARMOR = Object.keys(ARMOR).filter((id) => ARMOR[id].rarity === 5);

/**
 * 地圖沒訂等級（difficulty.js 的 gear）的陣營，敵人的盔甲：每個兵種一張表，[物品 id 或 null, 權重]
 * 表裡寫的是中立裝備，只決定等級（抗射）：有專屬裝備的陣營會換成自己同等級的那件（factionArmor.js）
 * 耐久隨機 50%～100%
 */
export const ENEMY_ARMOR = {
  bandit:      { body: [[null, 5], ['armor_leather', 5]], head: [[null, 7], ['helm_leather', 3]] },
  swordsman:   { body: [['armor_chain', 6], ['armor_studded', 3], ['armor_leather', 1]], head: [['helm_iron', 5], ['helm_leather', 3], [null, 2]] },
  musketeer:   { body: [['armor_leather', 5], ['armor_studded', 3], [null, 2]], head: [['helm_leather', 5], [null, 4], ['helm_iron', 1]] },
  crossbowman: { body: [['armor_leather', 6], ['armor_studded', 2], [null, 2]], head: [['helm_leather', 4], [null, 6]] },
  captain:     { body: [['armor_plate', 1]], head: [['helm_visor', 1]] },
};
