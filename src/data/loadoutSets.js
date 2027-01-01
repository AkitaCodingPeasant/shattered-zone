/**
 * Boss 挑戰、Boss 競技場與特殊事件模擬器的玩家套裝，依 LOADOUT_GROUPS 分組。實際的物品由 ui/loadoutPicker.js 的 simulatorLoadout() 建立。
 *   group    分組；name 短名稱
 *   weapons  [主武器, 主武器, 副武器]，武器可以寫成 [物品 id, { 槽: 配件 id }]
 *   ammo     帶的彈藥，每種 70 發，合用的武器會先裝好
 *   armor    [胸甲, 頭盔]；runes 符文；skill 位移技能；pack 背包；medkits 精製藥包數量
 * SIM_KIT 每一套（包含自己的裝備）都另外附一個的醫療包：id 物品、key 登記在快捷欄的哪個數字鍵
 */
export const SIM_KIT = { id: 'kit_roll', key: 4 };
export const LOADOUT_GROUPS = { normal: '一般', elite: '頂級' };

const ELITE_SWORD = ['knightsword', { engrave: 'eng_wave', pommel: 'mod_lightgrip_4', blade: 'mod_serrated' }];
const ELITE_XBOW = ['heavyxbow', { limb: 'mod_steellimb_4', magazine: 'mod_bigmag_4', sight: 'mod_peepsight_4' }];
const ELITE_RUNES = ['rune_mend', 'rune_blink', 'rune_reveal'];

export const LOADOUT_SETS = {
  crossbow: {
    group: 'normal', name: '弩手', weapons: ['crossbow', 'greatsword', 'dagger'], ammo: ['bolt_ap'],
    armor: ['armor_studded', 'helm_iron'], runes: ['rune_quake'], skill: 'roll', pack: 'bag_mid', medkits: 1,
  },
  rifle: {
    group: 'normal', name: '槍手', weapons: ['rifle', 'greatsword', 'dagger'], ammo: ['long_ap'],
    armor: ['armor_plate', 'helm_great'], runes: ['rune_quake'], skill: 'roll', pack: 'bag_mid', medkits: 1,
  },
  sword: {
    group: 'normal', name: '劍士', weapons: ['longsword', 'crossbow', 'dagger'], ammo: ['bolt'],
    armor: ['armor_plate', 'helm_great'], runes: ['rune_quake'], skill: 'dash', pack: 'bag_mid', medkits: 1,
  },
  eliteCrossbow: {
    group: 'elite', name: '頂級弩手', weapons: [ELITE_XBOW, ELITE_SWORD, 'twinhandxbow'], ammo: ['bolt_ap'],
    armor: ['armor_bladebreak', 'helm_silver'], runes: ELITE_RUNES, skill: 'roll', pack: 'bag_large', medkits: 2,
  },
  eliteRifle: {
    group: 'elite', name: '頂級槍手', ammo: ['long_steel', 'small_steel'],
    weapons: [['royalrifle', { barrel: 'mod_longbarrel_4', stock: 'mod_lightstock_4', sight: 'mod_peepsight_4' }], ELITE_SWORD, 'royalpistol'],
    armor: ['armor_rampart', 'helm_silver'], runes: ELITE_RUNES, skill: 'roll', pack: 'bag_large', medkits: 2,
  },
  eliteSword: {
    group: 'elite', name: '頂級劍士', weapons: [ELITE_SWORD, ELITE_XBOW, 'royalpistol'], ammo: ['bolt_ap', 'small_steel'],
    armor: ['armor_rampart', 'helm_silver'], runes: ['rune_quake', 'rune_blink', 'rune_mend'], skill: 'dash', pack: 'bag_large', medkits: 2,
  },
};
