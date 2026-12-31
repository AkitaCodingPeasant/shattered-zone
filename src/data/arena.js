/**
 * Boss 競技場（娛樂模式）：四個出場欄位，每欄可以是玩家、Boss、敵人小隊或渡鴉，並指定所屬隊伍。戰局流程在 game/arena.js。
 * 同一隊的欄位並肩作戰，所以能組 1 對 1、2 對 2、3 對 1 或四隊亂戰。
 * 場地是 maps/index.js 裡標了 arena 的地圖，四面各有一個入口，形狀四重對稱。
 *
 * 出場設定 { field 場地 id, noArmor 裝甲無效模式, entries: [欄位 × 4] }。noArmor 時盔甲與天生護甲都不減傷、不扣耐久。
 * 每欄都有 side（ARENA_TEAMS 的編號）與 hp（血量倍率，ARENA_HP），其餘依 kind：
 *   { kind: 'none' }                                    不出場
 *   { kind: 'player', loadout }                         玩家，loadout 是套裝 id（loadoutSets.js）。全場最多一個
 *   { kind: 'boss', boss, count, escort, resist }       count 名同一位 Boss；escort 帶不帶自己的手下，resist 特殊減傷對誰有效（RESIST_MODES 的 key）
 *   { kind: 'squad', type, count, gear }                敵人小隊，type 是 SQUAD_TYPES、gear 是 SQUAD_GEARS 的 key
 *   { kind: 'raven', count }                            渡鴉
 */
import { MAPS } from './maps/index.js';
import { DEV_TOOLS } from '../config.js';
import { CHALLENGE_BOSSES, PLACEABLE_BOSSES } from './bossSites.js';
import { BARON_PROFILE } from './baron.js';
import { MASTER_ARMOR, ARMOR } from './armor.js';

export const ARENA_FIELDS = MAPS.filter((m) => m.arena);

/** 四隊。faction 決定小隊的帽子與披風，敵我只看隊伍 */
export const ARENA_TEAMS = [
  { name: '藍隊', color: 0x3f86e0, faction: 'merchant' },
  { name: '紅隊', color: 0xd8453c, faction: 'witch' },
  { name: '綠隊', color: 0x4faa55, faction: 'mercenary' },
  { name: '金隊', color: 0xe0ad35, faction: 'raider' },
];
/** 四面入口，出場的隊伍依序使用，兩隊時剛好面對面。at 是入口前緣的格子，inward 是往場內的方向（格） */
export const ARENA_GATES = [
  { at: [10, 31.5], inward: [1, 0] }, { at: [59, 31.5], inward: [-1, 0] },
  { at: [34.5, 10], inward: [0, 1] }, { at: [34.5, 53], inward: [0, -1] },
];
/** 快速選擇隊伍分配：各欄位的 side，null 是不出場 */
export const ARENA_FORMATS = [
  { name: '1 對 1', sides: [0, 1, null, null] },
  { name: '2 對 2', sides: [0, 0, 1, 1] },
  { name: '1 對 3', sides: [0, 1, 1, 1] },
  { name: '三方混戰', sides: [0, 1, 2, null] },
  { name: '四方亂戰', sides: [0, 1, 2, 3] },
];
export const ARENA_CENTER = [34.5, 31.5];

/** 站位：從前排往後，row 是離入口前緣幾格（負的在門洞裡），across 是左右位置（格） */
export const ARENA_FORMATION = { rows: [5, 3, 1, 7, -1, 9, 11], across: [0, -2, 2, -4, 4] };

/** Boss 欄可以選的：開放給玩家的 Boss 與白渡鴉，開發版再加上還沒開放的 */
export const ARENA_BOSSES = [...CHALLENGE_BOSSES, 'whiteRaven', ...(DEV_TOOLS ? PLACEABLE_BOSSES.filter((id) => !CHALLENGE_BOSSES.includes(id) && !['raven', 'whiteRaven'].includes(id)) : [])];
/** 自己帶手下出場的 Boss（隊伍組成見 windpassBosses.js 的 BOSS_SQUADS） */
export const ESCORTED_BOSSES = ['leon', 'ferryKnight', 'gatekeeper'];
/** 有特殊減傷的 Boss：受到玩家以外角色的傷害倍率 */
export const SPECIAL_RESIST = { baron: BARON_PROFILE.npcTaken };
/** 特殊減傷對誰有效：npc 只對小隊、渡鴉與 Boss 的手下，all 連 Boss 也算，none 關閉。對玩家的攻擊一律無效 */
export const RESIST_MODES = { npc: { name: '對 NPC' }, all: { name: '對 NPC 與 Boss' }, none: { name: '無' } };
export const ARENA_LIMITS = { boss: 3, squad: 10, raven: 4 };

/** 小隊拿的武器類別。members 依序輪流，null 表示照預設比例隨機 */
export const SQUAD_TYPES = {
  mixed: { name: '混編', members: null },
  balanced: { name: '隊長帶隊', members: ['captain', 'swordsman', 'musketeer', 'crossbowman', 'bandit'] },
  bandit: { name: '全短兵', members: ['bandit'] },
  swordsman: { name: '全長兵', members: ['swordsman'] },
  musketeer: { name: '全火槍', members: ['musketeer'] },
  crossbowman: { name: '全弓弩', members: ['crossbowman'] },
  captain: { name: '全衛兵隊長', members: ['captain'] },
};

const MASTER_BODY = MASTER_ARMOR.filter((id) => ARMOR[id].slot === 'body');
/**
 * 小隊的裝備強度，血量與傷害倍率不變。
 *   weaponRarity  武器稀有度範圍 [最低, 最高]；這個兵種沒有符合的就用他最好（或最差）的
 *   mods、grades  配件數量與稀有度（enemy.js 的 mods、modGrades）
 *   ap            帶穿甲 4～5 彈藥的機率
 *   armor         整套盔甲 [胸甲, 頭盔] 的選項，隨機一套
 *   reaction      反應時間倍率（越大越慢）
 */
export const SQUAD_GEARS = {
  poor: { name: '簡陋', weaponRarity: [1, 2], mods: [0, 0], grades: 'bandit', ap: 0, reaction: 1.3, armor: [[null, null], ['armor_leather', 'helm_leather']] },
  normal: { name: '一般', weaponRarity: [1, 3], mods: [1, 2], grades: 'soldier', ap: 0.25, reaction: 1, armor: [['armor_chain', 'helm_leather'], ['armor_studded', 'helm_iron']] },
  fine: { name: '精良', weaponRarity: [3, 4], mods: [2, 3], grades: 'elite', ap: 0.6, reaction: 0.85, armor: [['armor_scale', 'helm_visor'], ['armor_plate', 'helm_iron']] },
  master: { name: '神工', weaponRarity: [3, 4], mods: 'all', grades: 'elite', ap: 1, reaction: 0.7, armor: MASTER_BODY.map((id) => [id, 'helm_silver']) },
};

/**
 * 節奏（秒、倍率、公尺）
 *   countdown  開打前的倒數
 *   rageAt     開始狂暴的時間：之後每 rageEvery 秒，所有人的傷害多 rageStep 倍
 *   timeLimit  到了就比剩餘血量比例
 *   lost       多久沒看到對手就告訴他最近的對手在哪；remind 之後每隔多久再說一次
 *   ending     分出勝負後多久顯示結果
 */
export const ARENA_RULES = {
  countdown: 3, rageAt: 90, rageEvery: 10, rageStep: 0.25, timeLimit: 240,
  lost: 2.5, remind: 2, ending: 1.6,
};
/** 每一欄可選的血量倍率，用來讓分或把戰鬥拉長 */
export const ARENA_HP = [0.5, 1, 2, 3, 5];
export const ARENA_SPEEDS = [0.5, 1, 2, 4];
/** 觀戰鏡頭：zoom 是距離倍率的範圍，speed 是平移速度（公尺／秒，乘上倍率），fit 每多幾公尺的間距拉遠 1 倍 */
export const ARENA_CAMERA = { zoom: [0.6, 2.6], speed: 18, fit: 17, follow: 2.5, wheel: 0.12 };

/** 設定齊不齊：回傳問題說明，沒有問題回傳 null */
export function arenaProblem({ entries }) {
  const playing = entries.filter((e) => e.kind !== 'none');
  if (new Set(playing.map((e) => e.side)).size < 2) return '至少要有兩隊出場，請把其中一欄換到別隊';
  if (playing.filter((e) => e.kind === 'player').length > 1) return '玩家只能上場一次';
  return null;
}
