import * as THREE from 'three';

/**
 * 敵人陣營。每個陣營都可能出現全部兵種，用身體顏色與裝飾（斗篷、帽子、頭巾）區分。
 *  attacks：看到就主動攻擊的對象（'player' = 玩家；玩家本身屬於傭兵陣營，但查這張表時只看 player，不看 mercenary）。被打的一方不在名單內時，
 *           會對攻擊者記仇，連同附近的同陣營一起反擊（見 Raid.provoke）。
 *  wary：戒備的對象：看到時（WARY_WATCH 內）停下來盯著、舉起武器，被靠進 WARY_RANGE 會後退；
 *        對方在 WARY_RANGE 內待滿 WARY_WARN 秒才開打（只有自己記仇，不連坐）。
 *  flees：看到會攻擊或戒備自己的人就逃跑，被追上或無路可逃時才反擊
 *  loots：安全時搜刮寶箱與屍體
 *  unites：玩家先動手，這局整張地圖的同陣營都會與玩家為敵（見 Raid.rouseFaction）
 *  weight：地圖沒有自訂陣營比例時的出現比例，0＝只在地圖指定時出現（maps/index.js）
 *  color：衣服顏色；accent：袖口與盔纓的顏色，不填就由衣服顏色調出來
 * 死敵（互相 attacks）：黑商 ↔ 獵巫者、獵巫者 ↔ 劫掠民、正規軍 ↔ 劫掠民、獵團 ↔ 獵巫者、獵團 ↔ 正規軍。傭兵小隊的獵殺任務目標另外算敵對（見 mercenaries.js）。
 */
export const FACTIONS = {
  merchant: {
    name: '黑商', color: 0x707a78, accent: 0xb87a2c, weight: 20,
    attacks: { witch: true },
    wary: { raider: true, regular: true },
  },
  witch: {
    name: '獵巫者', color: 0x8c1c24, accent: 0x7e1b24, weight: 30,
    attacks: { player: true, merchant: true, raider: true, tribe: true },
    wary: { wanderer: true, mercenary: true },
  },
  raider: {
    name: '劫掠民', color: 0x8a6232, accent: 0xb65a24, weight: 35, loots: true,
    attacks: { player: true, witch: true, regular: true },
    wary: { merchant: true, mercenary: true },
  },
  wanderer: {
    name: '拾荒者', color: 0x5f7350, accent: 0x9a7b3f, weight: 15, flees: true, loots: true,
    attacks: {},
    wary: {},
  },
  mercenary: {
    name: '傭兵', color: 0x29292b, loots: true, upgrades: true,
    attacks: {},
    wary: { witch: true, raider: true, regular: true },
  },
  regular: {
    name: '曼斯頓正規軍', color: 0x7f7d7a, accent: 0x8a4238, weight: 0,
    attacks: { raider: true, tribe: true },
    wary: { player: true, merchant: true, wanderer: true, mercenary: true },
  },
  tribe: {
    name: '格森斯獵團', color: 0x4c7a4e, accent: 0xf3e8cd, weight: 0, unites: true,
    attacks: { witch: true, regular: true },
    wary: {},
  },
};

// 戒備與流彈
export const WARY_WATCH = 14;      // 看到戒備對象時，多近開始停下來盯著（公尺）
export const WARY_RANGE = 8;       // 戒備對象靠進這個距離就舉槍警告，並往後退（公尺）
export const WARY_WARN = 1;        // 警告多久對方還不退就開火（秒）
export const STRAY_PROVOKE = 1 / 3; // 被不相干的人誤傷（流彈、範圍傷害）時，附近同陣營一起記仇的機率；其餘只有自己記仇。被掩體擋下不算
export const FACTION_IDS = Object.keys(FACTIONS);

export const factionOf = (o) => o.faction ?? 'player';

/** Boss 模擬的隊友（playerAlly）和玩家這一隊算自己人。 */
const alliedWithPlayer = (a, b) => !!a.playerAlly && b.squadId === 'player';

/** 傭兵只把同一支小隊當成自己人，其餘陣營仍按陣營判斷。Boss 競技場只看隊伍（arenaSide）。 */
export function sameCombatSide(a, b) {
  if (a.arenaSide != null && b.arenaSide != null) return a.arenaSide === b.arenaSide;
  // 不屬於任何陣營的人（隨機事件的渡鴉）：只有同一個 ownSide 是自己人
  if (a.ownSide != null || b.ownSide != null) return a.ownSide === b.ownSide;
  if (alliedWithPlayer(a, b) || alliedWithPlayer(b, a)) return true;
  const faction = factionOf(a);
  if (faction !== factionOf(b)) return false;
  return faction !== 'mercenary' || (a.squadId != null && a.squadId === b.squadId);
}

// ---------- 裝飾 ----------
const CENTER_Y = 0.8;  // 與 models.js 的 inner 原點一致
const HEAD_Y = 1.29 - CENTER_Y;

const mat = (color, roughness = 0.85) => {
  const m = new THREE.MeshStandardMaterial({ color, roughness });
  m.userData.shared = true;
  return m;
};
const GEAR_MAT = {
  black: mat(0x1c1a1e),
  crimson: mat(0xa3202c),
  purple: mat(0x3e2456),
  gold: (() => { const m = mat(0xc9a227, 0.4); m.metalness = 0.6; return m; })(),
  rag: mat(0x8e2a1e),
  fur: mat(0x4a3826, 1),
  moss: mat(0x46563a),
  canvas: mat(0xb39b6e),
};

function part(geo, material, x, y, z, rx = 0, rz = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.rotation.set(rx, 0, rz);
  m.castShadow = true;
  return m;
}

/** 背後的披風：貼著背的薄板，下襬微微往後飄 */
function cape(material, w = 0.72, h = 0.78) {
  return part(new THREE.BoxGeometry(w, h, 0.05), material, 0, 0.25 - h / 2, -0.45, 0.1);
}

/** 帽子類（戴頭盔時藏起來，見 models.js 的 setArmorModel） */
const hat = (m) => { m.userData.hat = true; return m; };

/** 依陣營加上斗篷、帽子等，掛在角色的 inner 群組上 */
export function addFactionGear(char, factionId) {
  const inner = char.userData.inner;
  const add = (...parts) => inner.add(...parts);
  switch (factionId) {
    case 'witch': {
      // 黑色寬簷帽 + 深紅披風
      add(
        hat(part(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 12), GEAR_MAT.black, 0, HEAD_Y + 0.12, 0)),
        hat(part(new THREE.CylinderGeometry(0.18, 0.23, 0.3, 10), GEAR_MAT.black, 0, HEAD_Y + 0.28, 0)),
        cape(GEAR_MAT.crimson),
      );
      break;
    }
    case 'merchant': {
      // 深紫兜帽與披肩 + 腰間金色錢袋
      add(
        hat(part(new THREE.SphereGeometry(0.31, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), GEAR_MAT.purple, 0, HEAD_Y + 0.02, -0.03)),
        part(new THREE.CylinderGeometry(0.33, 0.48, 0.24, 9), GEAR_MAT.purple, 0, 0.12, 0),
        part(new THREE.SphereGeometry(0.11, 8, 6), GEAR_MAT.gold, -0.4, -0.3, 0.08),
      );
      break;
    }
    case 'raider': {
      // 紅布頭巾 + 遮臉面巾 + 毛皮領子
      add(
        hat(part(new THREE.CylinderGeometry(0.275, 0.275, 0.11, 10), GEAR_MAT.rag, 0, HEAD_Y + 0.04, 0)),
        hat(part(new THREE.BoxGeometry(0.1, 0.05, 0.22), GEAR_MAT.rag, 0.05, HEAD_Y + 0.02, -0.33, 0.5)),
        part(new THREE.BoxGeometry(0.32, 0.13, 0.1), GEAR_MAT.rag, 0, HEAD_Y - 0.1, 0.2),
        part(new THREE.CylinderGeometry(0.36, 0.46, 0.14, 8), GEAR_MAT.fur, 0, 0.18, 0),
      );
      break;
    }
    case 'wanderer': {
      // 灰綠兜帽與破舊披風 + 背上的鋪蓋捲
      const roll = part(new THREE.CylinderGeometry(0.12, 0.12, 0.62, 8), GEAR_MAT.canvas, 0, 0.14, -0.58, 0, Math.PI / 2);
      add(
        hat(part(new THREE.SphereGeometry(0.3, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), GEAR_MAT.moss, 0, HEAD_Y + 0.02, -0.03)),
        cape(GEAR_MAT.moss, 0.66, 0.66),
        roll,
      );
      break;
    }
  }
}
