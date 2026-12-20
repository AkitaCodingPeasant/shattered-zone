import { START_MONEY } from '../config.js';
import { makeItem, WEAPON_IDS, RUNE_ITEM_IDS, ENGRAVE_ITEM_IDS, MOD_ITEM_IDS, ARMOR_IDS, BOSS_DROPS } from '../data/items.js';

// 盔甲與彈藥等級：舊存檔送一份（只送一次）
const ARMOR_GIFT = () => [...ARMOR_IDS.filter((id) => id !== 'armor_leather' && id !== 'helm_leather').map((id) => makeItem(id)),
  makeItem('ball_ap', 30), makeItem('ball_shot', 30), makeItem('arrow_broad', 40), makeItem('arrow_bodkin', 30), makeItem('bolt_ap', 30)];

const KEY = 'grayzone_save_v2'; // v2：西方奇幻武器系統

export function defaultSave() {
  // 起始長劍刻好劍氣，其他刻印放倉庫
  const sword = makeItem('longsword');
  sword.mods = { engrave: makeItem('eng_wave') };
  return {
    money: START_MONEY,
    // Demo：倉庫直接放好所有武器（各一把）與彈藥
    stash: [
      ...WEAPON_IDS.map((id) => makeItem(id)),
      ...RUNE_ITEM_IDS.filter((id) => id !== 'rune_quake').map((id) => makeItem(id)),
      ...ENGRAVE_ITEM_IDS.filter((id) => id !== 'eng_wave').map((id) => makeItem(id)),
      ...MOD_ITEM_IDS.map((id) => makeItem(id)),
      makeItem('ball', 80), makeItem('arrow', 80), makeItem('bolt', 80),
      makeItem('bandage', 4), makeItem('medkit', 2),
      ...ARMOR_GIFT(),
    ],
    loadout: {
      weapons: [makeItem('crossbow'), sword, makeItem('flintpistol')],
      bag: [makeItem('bolt', 30), makeItem('ball', 12), makeItem('bandage', 2)],
      runes: [makeItem('rune_quake'), null, null], // 符文手環 Z／X／C
      armor: [makeItem('armor_leather'), makeItem('helm_leather')], // 胸甲、頭盔
    },
    skill: 'roll',
    gotRunesV2: true,
    gotModsV1: true,
    gotModsV2: true,
    gotArmorV1: true,
    gotRifleV1: true,
    gotBossRelicsV1: true, // 新存檔的倉庫已經照清單放了 Boss 遺物
    stats: { raids: 0, extracted: 0, deaths: 0, kills: 0, earned: 0 },
  };
}

export function loadSave() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.stash && s.loadout) {
      while (s.loadout.weapons.length < 3) s.loadout.weapons.push(null);
      s.skill = s.skill || 'roll';
      // 舊存檔沒有符文手環：補上空手環，倉庫送一張震地擊
      if (!s.loadout.runes) {
        s.loadout.runes = [null, null, null];
        const free = s.stash.findIndex((it) => !it);
        if (free >= 0) s.stash[free] = makeItem('rune_quake');
        else s.stash.push(makeItem('rune_quake'));
      }
      // 第二批符文與刻印：舊存檔送一份到倉庫（只送一次）
      if (!s.gotRunesV2) {
        s.gotRunesV2 = true;
        for (const id of [...RUNE_ITEM_IDS.filter((r) => r !== 'rune_quake'), ...ENGRAVE_ITEM_IDS]) {
          const free = s.stash.findIndex((it) => !it);
          if (free >= 0) s.stash[free] = makeItem(id);
          else s.stash.push(makeItem(id));
        }
      }
      // 武器改裝：刻印從 item.engrave 搬到 item.mods.engrave；舊存檔送一份配件到倉庫（只送一次）
      for (const it of [...s.stash, ...s.loadout.weapons, ...(s.loadout.bag || [])]) {
        if (it && it.engrave) { it.mods = { ...(it.mods || {}), engrave: it.engrave }; delete it.engrave; }
      }
      // 第二批（瞄具）：已經拿過第一批的舊存檔只補新的
      const give = !s.gotModsV1 ? MOD_ITEM_IDS : !s.gotModsV2 ? ['mod_ringsight', 'mod_brassscope'] : [];
      s.gotModsV1 = s.gotModsV2 = true;
      if (give.length) {
        for (const id of give) {
          const free = s.stash.findIndex((it) => !it);
          if (free >= 0) s.stash[free] = makeItem(id);
          else s.stash.push(makeItem(id));
        }
      }
      // 盔甲與彈藥等級：補上盔甲欄，送一套皮甲皮帽與其他盔甲、新彈藥到倉庫
      if (!s.loadout.armor) s.loadout.armor = [null, null];
      if (!s.gotArmorV1) {
        s.gotArmorV1 = true;
        if (!s.loadout.armor[0]) s.loadout.armor[0] = makeItem('armor_leather');
        if (!s.loadout.armor[1]) s.loadout.armor[1] = makeItem('helm_leather');
        for (const it of ARMOR_GIFT()) {
          const free = s.stash.findIndex((x) => !x);
          if (free >= 0) s.stash[free] = it;
          else s.stash.push(it);
        }
      }
      // 拉栓步槍：舊存檔送一把到倉庫
      if (!s.gotRifleV1) {
        s.gotRifleV1 = true;
        const it = makeItem('rifle');
        const free = s.stash.findIndex((x) => !x);
        if (free >= 0) s.stash[free] = it;
        else s.stash.push(it);
      }
      // Boss 遺物：舊存檔送一套到倉庫（只送一次）
      if (!s.gotBossRelicsV1) {
        s.gotBossRelicsV1 = true;
        for (const id of Object.values(BOSS_DROPS).flat()) {
          const it = makeItem(id);
          const free = s.stash.findIndex((x) => !x);
          if (free >= 0) s.stash[free] = it;
          else s.stash.push(it);
        }
      }
      return s;
    }
  } catch { /* 存檔損壞時重來 */ }
  return defaultSave();
}

export function writeSave(s) {
  localStorage.setItem(KEY, JSON.stringify(s));
}
