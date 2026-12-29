import { MELEE_ATTACKS } from './meleeAttacks.js';

/**
 * 變體武器：現有武器的變體（同一套機制，外觀與數值不同）。
 * rarity：稀有度 1～6（見 items.js 的 RARITY）
 * base：底版武器 id（握法以外沿用它的機制，例如拉栓、上弦、弓的拉弓）
 * 其餘欄位與 items.js 的 ITEMS 相同；weapon 欄位說明見 items.js 檔頭。
 * 由 items.js 併進 ITEMS；配件槽與相容配件沿用底版（weaponBase）。
 */
export const WEAPON_VARIANTS = {
  // ---------- 近戰 ----------
  // 大劍：長劍放大，傷害 ×1.4、距離 +0.5、前搖收招 ×1.4，拿著走得慢
  greatsword: {
    name: '大劍', base: 'longsword', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    weapon: { kind: 'melee', slot: 'main', noise: 5, backstab: 1.5, pen: 4, move: 0.9, combo: MELEE_ATTACKS.greatsword, bladeParry: true },
  },
  // 軍刀：長劍縮小，快、橫斬更寬、命中流血
  saber: {
    name: '軍刀', base: 'longsword', cat: 'weapon', value: 1500, stack: 1, rarity: 2,
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 2, combo: MELEE_ATTACKS.saber, bladeParry: true },
  },
  // 長柄斧：長槍的刺，加上一記慢而重的劈砍
  poleaxe: {
    name: '長柄斧', base: 'spear', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    weapon: { kind: 'melee', slot: 'main', noise: 5, backstab: 1.5, pen: 5, move: 0.9, combo: MELEE_ATTACKS.poleaxe },
  },
  // 獵豬矛：短一點的長槍，兩段快速連刺
  boarspear: {
    name: '獵豬矛', base: 'spear', cat: 'weapon', value: 1200, stack: 1, rarity: 2,
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 3, combo: MELEE_ATTACKS.boarspear },
  },
  // 破甲錐：短刀，傷害低、範圍窄，但穿甲高
  stiletto: {
    name: '破甲錐', base: 'dagger', cat: 'weapon', value: 700, stack: 1, rarity: 2,
    weapon: { kind: 'melee', slot: 'side', noise: 2, backstab: 3, pen: 5, backstabPierce: true, combo: MELEE_ATTACKS.stiletto },
  },
  // 剝皮刀：短刀，每段流血，但完全不穿甲
  skinner: {
    name: '剝皮刀', base: 'dagger', cat: 'weapon', value: 600, stack: 1, rarity: 1,
    weapon: { kind: 'melee', slot: 'side', noise: 2, backstab: 2, pen: 0, backstabPierce: true, combo: MELEE_ATTACKS.skinner },
  },

  // ---------- 火器 ----------
  // 騎兵短銃：燧發長槍的短版，瞄準快、可以邊走邊瞄
  carbine: {
    name: '騎兵短銃', base: 'musket', cat: 'weapon', value: 2000, stack: 1, rarity: 2,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 72, pellets: 1, spread: 0.018, range: 36, mag: 1, rpm: 60, reload: 1.5, bloom: 0.072, recoilV: 1.3, noise: 38, aimView: 38, aimPush: 8, aimTime: 0.12, aimMove: 0.75 },
  },
  // 精準武器（獵鹿步槍、重弩、決鬥手槍）：腰射非常散（hipSpread）、進入瞄準慢，瞄準後很準、傷害非常高
  // 獵鹿步槍：拉栓步槍，3 發、拉栓慢，但準、傷害高、看得遠
  deerrifle: {
    name: '獵鹿步槍', base: 'rifle', cat: 'weapon', value: 8000, stack: 1, rarity: 4,
    weapon: { kind: 'gun', slot: 'main', ammo: 'long', damage: 120, pellets: 1, spread: 0.004, range: 72, mag: 3, rpm: 120, cycle: 0.8, autoReload: true, reload: 3.4, bloom: 0.058, recoilV: 1.6, noise: 42, aimView: 60, aimPush: 13, aimMove: 0.5, aimTime: 0.55, hipSpread: 8 },
  },
  // 輕型拉栓槍：拉栓步槍，7 發、拉栓快，傷害低、越打越散
  lightrifle: {
    name: '輕型拉栓槍', base: 'rifle', cat: 'weapon', value: 7500, stack: 1, rarity: 4,
    weapon: { kind: 'gun', slot: 'main', ammo: 'long', damage: 56, pellets: 1, spread: 0.011, range: 44, mag: 7, rpm: 180, cycle: 0.35, autoReload: true, reload: 2.8, bloom: 0.042, recoilV: 1.1, noise: 38, aimView: 42, aimPush: 9 },
  },
  // 船用喇叭槍：更大的喇叭口，彈丸多，射程更短、裝填慢
  boatgun: {
    name: '船用喇叭槍', base: 'blunderbuss', cat: 'weapon', value: 3800, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'main', ammo: 'shot', damage: 14, pellets: 14, spread: 0.24, range: 11, mag: 1, rpm: 60, reload: 2.6, bloom: 0.078, recoilV: 2.4, noise: 42, aimView: 30, aimPush: 4, move: 0.95 },
  },
  // 短管雙管槍：鋸短的雙管獵槍，改放短武器欄
  sawnoff: {
    name: '短管雙管槍', base: 'doublebarrel', cat: 'weapon', value: 1500, stack: 1, rarity: 2,
    weapon: { kind: 'gun', slot: 'side', ammo: 'shot', damage: 13, pellets: 7, spread: 0.18, range: 12, mag: 2, rpm: 200, reload: 1.9, bloom: 0.072, recoilV: 2.0, noise: 38, aimView: 30, aimPush: 4 },
  },
  // 雙管手槍：上下兩根槍管，2 發
  twinpistol: {
    name: '雙管手槍', base: 'flintpistol', cat: 'weapon', value: 1300, stack: 1, rarity: 2,
    weapon: { kind: 'gun', slot: 'side', ammo: 'small', damage: 40, pellets: 1, spread: 0.035, range: 26, mag: 2, rpm: 200, reload: 2.1, bloom: 0.046, recoilV: 1.2, noise: 36, aimView: 34, aimPush: 5 },
  },
  // 決鬥手槍：細長槍管，準、傷害高，瞄準慢
  duelpistol: {
    name: '決鬥手槍', base: 'flintpistol', cat: 'weapon', value: 4000, stack: 1, rarity: 4,
    weapon: { kind: 'gun', slot: 'side', ammo: 'small', damage: 100, pellets: 1, spread: 0.008, range: 32, mag: 1, rpm: 60, reload: 1.8, bloom: 0.065, recoilV: 1.3, noise: 36, aimView: 38, aimPush: 6, aimTime: 0.45, hipSpread: 4 },
  },

  // 軍官手槍：傷害與準度在燧發手槍和決鬥手槍之間
  officerpistol: {
    name: '軍官手槍', base: 'flintpistol', cat: 'weapon', value: 2000, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'side', ammo: 'small', damage: 75, pellets: 1, spread: 0.018, range: 30, mag: 1, rpm: 60, reload: 2.0, bloom: 0.065, recoilV: 1.2, noise: 36, aimView: 36, aimPush: 6 },
  },

  // ---------- 弓弩 ----------
  // 反曲獵弓：拉滿快、拉弓時走得快，傷害上限與射程低
  recurve: {
    name: '反曲獵弓', base: 'longbow', cat: 'weapon', value: 1300, stack: 1, rarity: 2,
    weapon: { kind: 'bow', slot: 'main', ammo: 'arrow', draw: 0.55, dmgMin: 15, dmgMax: 48, speedMin: 24, speedMax: 48, spreadMin: 0.014, spreadMax: 0.09, range: 38, recoilV: 0.25, noise: 7, aimView: 38, aimPush: 8, aimMove: 0.85 },
  },
  // 戰弓：拉滿慢、拉弓時幾乎走不動，傷害上限與箭速高
  warbow: {
    name: '戰弓', base: 'longbow', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    weapon: { kind: 'bow', slot: 'main', ammo: 'arrow', draw: 1.2, dmgMin: 22, dmgMax: 85, speedMin: 30, speedMax: 65, spreadMin: 0.01, spreadMax: 0.09, range: 52, recoilV: 0.4, noise: 9, aimView: 46, aimPush: 10, aimMove: 0.4, move: 0.95 },
  },
  // 格森斯獵團的武器：奧菲娜販售
  // 白樺短弓：弓裡拉得最快、拉弓時幾乎不減速；射程短、傷害低
  birchbow: {
    name: '白樺短弓', base: 'longbow', cat: 'weapon', value: 1400, stack: 1, rarity: 2,
    weapon: { kind: 'bow', slot: 'main', ammo: 'arrow', draw: 0.4, dmgMin: 13, dmgMax: 40, speedMin: 24, speedMax: 46, spreadMin: 0.016, spreadMax: 0.09, range: 30, recoilV: 0.2, noise: 6, aimView: 36, aimPush: 7, aimMove: 0.92 },
  },
  // 鹿角戰弓：除了神工以外傷害最高、射得最遠的弓；拉弓時走很慢
  antlerbow: {
    name: '鹿角戰弓', base: 'longbow', cat: 'weapon', value: 8000, stack: 1, rarity: 4,
    weapon: { kind: 'bow', slot: 'main', ammo: 'arrow', draw: 1.15, dmgMin: 24, dmgMax: 98, speedMin: 32, speedMax: 70, spreadMin: 0.007, spreadMax: 0.09, range: 56, recoilV: 0.4, noise: 9, aimView: 48, aimPush: 11, aimMove: 0.45, move: 0.95 },
  },
  // 絞盤獵弩：一次一發，單發重、很準、安靜；上弦慢，腰射很散
  windlassxbow: {
    name: '絞盤獵弩', base: 'crossbow', cat: 'weapon', value: 4200, stack: 1, rarity: 3,
    weapon: { kind: 'xbow', slot: 'main', ammo: 'bolt', damage: 95, speed: 115, spread: 0.004, range: 56, mag: 1, rpm: 60, reload: 2.6, bloom: 0.02, recoilV: 0.7, noise: 9, aimView: 46, aimPush: 10, aimMove: 0.5, move: 0.93, aimTime: 0.4, hipSpread: 4 },
  },
  // 白樺獵槍：單發鉛丸的獵槍，比燧發長槍準、看得遠；裝填與瞄準慢
  birchgun: {
    name: '白樺獵槍', base: 'musket', cat: 'weapon', value: 4300, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 102, pellets: 1, spread: 0.005, range: 62, mag: 1, rpm: 60, reload: 2.8, bloom: 0.065, recoilV: 1.6, noise: 40, aimView: 54, aimPush: 12, aimTime: 0.4, aimMove: 0.5, hipSpread: 6 },
  },
  // 骨柄獵刀：比剝皮刀長、重一點，也流血
  hornknife: {
    name: '骨柄獵刀', base: 'dagger', cat: 'weapon', value: 1000, stack: 1, rarity: 2,
    weapon: { kind: 'melee', slot: 'side', noise: 2, backstab: 2.5, pen: 2, backstabPierce: true, combo: MELEE_ATTACKS.hornknife },
  },
  // 葉刃長矛：搆得最遠，命中流血；出手慢、判定窄
  leafspear: {
    name: '葉刃長矛', base: 'spear', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 4, combo: MELEE_ATTACKS.leafspear },
  },
  // 重弩：十字弩，4 發、上弦慢，單發傷害與箭速高
  heavyxbow: {
    name: '重弩', base: 'crossbow', cat: 'weapon', value: 8000, stack: 1, rarity: 4,
    weapon: { kind: 'xbow', slot: 'main', ammo: 'bolt', damage: 105, speed: 110, spread: 0.005, range: 55, mag: 4, rpm: 100, cycle: 1.2, reload: 3.4, bloom: 0.02, recoilV: 0.7, noise: 9, aimView: 44, aimPush: 10, aimMove: 0.5, move: 0.9, aimTime: 0.5, hipSpread: 5 },
  },
  // 雙臂手弩：手弩疊兩組弩臂，2 發
  twinhandxbow: {
    name: '雙臂手弩', base: 'handxbow', cat: 'weapon', value: 1200, stack: 1, rarity: 2,
    weapon: { kind: 'xbow', slot: 'side', ammo: 'bolt', damage: 36, speed: 75, spread: 0.02, range: 34, mag: 2, rpm: 150, reload: 2.4, bloom: 0.015, recoilV: 0.45, noise: 6, aimView: 36, aimPush: 6 },
  },

  // ---------- 第三批變體 ----------
  // 民兵火槍：便宜，丟了不心疼；不能改裝
  militiagun: {
    name: '民兵火槍', base: 'musket', cat: 'weapon', value: 600, stack: 1, rarity: 1,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 70, pellets: 1, spread: 0.028, range: 38, mag: 1, rpm: 60, reload: 2.8, bloom: 0.078, recoilV: 1.6, noise: 40, aimView: 44, aimPush: 10 },
  },
  // 守軍火槍：海崖港城城堡火槍手的配槍，只能從他們身上拿；和民兵火槍一樣便宜、不能改裝
  gate_musket: {
    name: '守軍火槍', base: 'musket', cat: 'weapon', value: 500, stack: 1, rarity: 1, noShop: true,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 72, pellets: 1, spread: 0.024, range: 42, mag: 1, rpm: 60, reload: 2.6, bloom: 0.072, recoilV: 1.6, noise: 40, aimView: 44, aimPush: 10 },
  },
  // 鏽火繩槍：拾荒者的老槍，最便宜的長槍，不準、裝得慢；只能撿，不能改裝
  matchlock: {
    name: '鏽火繩槍', base: 'musket', cat: 'weapon', value: 350, stack: 1, rarity: 1, noShop: true,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 62, pellets: 1, spread: 0.034, range: 34, mag: 1, rpm: 60, reload: 3.2, bloom: 0.078, recoilV: 1.6, noise: 40, aimView: 40, aimPush: 9 },
  },
  // 鐵管槍：拾荒者用水管拼的單發霰彈槍，射程很短；只能撿，不能改裝
  pipegun: {
    name: '鐵管槍', base: 'blunderbuss', cat: 'weapon', value: 250, stack: 1, rarity: 1, noShop: true,
    weapon: { kind: 'gun', slot: 'main', ammo: 'shot', damage: 13, pellets: 8, spread: 0.19, range: 11, mag: 1, rpm: 60, reload: 2.8, bloom: 0.078, recoilV: 2, noise: 38, aimView: 30, aimPush: 4 },
  },
  // 刺客長銃：黑商的暗殺槍，包著皮的長消音管。遠、準、槍聲小；單發、裝得很慢，腰射非常散
  silentgun: {
    name: '刺客長銃', base: 'musket', cat: 'weapon', value: 4500, stack: 1, rarity: 3, noShop: true,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 95, pellets: 1, spread: 0.005, range: 64, mag: 1, rpm: 60, reload: 3.6, bloom: 0.052, recoilV: 1.2, noise: 14, aimView: 58, aimPush: 13, aimTime: 0.55, aimMove: 0.45, hipSpread: 8 },
  },
  // 長管鳥槍：打得遠的散彈；單發、瞄準慢
  fowler: {
    name: '長管鳥槍', base: 'blunderbuss', cat: 'weapon', value: 1900, stack: 1, rarity: 2,
    weapon: { kind: 'gun', slot: 'main', ammo: 'shot', damage: 12, pellets: 9, spread: 0.09, range: 26, mag: 1, rpm: 60, reload: 2.2, bloom: 0.058, recoilV: 1.6, noise: 40, aimView: 32, aimPush: 4, aimTime: 0.35 },
  },
  // 四管排槍：約 1 秒打完四發，之後裝填很久
  volleygun: {
    name: '四管排槍', base: 'musket', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 50, pellets: 1, spread: 0.022, range: 30, mag: 4, rpm: 200, reload: 4.6, bloom: 0.052, recoilV: 1.4, noise: 40, aimView: 44, aimPush: 10, move: 0.9 },
  },
  // 城防重銃：單發極重；慢、吵、拿著走不快
  wallgun: {
    name: '城防重銃', base: 'musket', cat: 'weapon', value: 8000, stack: 1, rarity: 4,
    weapon: { kind: 'gun', slot: 'main', ammo: 'ball', damage: 170, pellets: 1, spread: 0.012, range: 60, mag: 1, rpm: 60, reload: 4.2, bloom: 0.104, recoilV: 2.6, noise: 60, aimView: 44, aimPush: 10, move: 0.8, aimTime: 0.7, aimMove: 0.35, hipSpread: 5 },
  },
  // 轉輪步槍：不用拉栓，六發連開；越打越散、射程短，打完一次裝六發要很久
  revolverrifle: {
    name: '轉輪步槍', base: 'rifle', cat: 'weapon', value: 4500, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'main', ammo: 'long', damage: 54, pellets: 1, spread: 0.016, range: 40, mag: 6, rpm: 190, autoReload: true, reload: 4.2, bloom: 0.052, recoilV: 1.4, noise: 40, aimView: 40, aimPush: 8 },
  },
  // 管匣步槍（暫名）：8 發，一次填一發（每發 0.65 秒），隨時能停下來開槍
  tuberifle: {
    name: '管匣步槍', base: 'rifle', cat: 'weapon', value: 4200, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'main', ammo: 'long', damage: 58, pellets: 1, spread: 0.011, range: 48, mag: 8, rpm: 120, cycle: 0.55, autoReload: true, reload: 0.65, reloadEach: true, bloom: 0.052, recoilV: 1.2, noise: 40, aimView: 44, aimPush: 9 },
  },
  // 雙管步槍：上下兩管，很快補第二發，單發重
  overunder: {
    name: '雙管步槍', base: 'doublebarrel', cat: 'weapon', value: 4500, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'main', ammo: 'long', damage: 92, pellets: 1, spread: 0.012, range: 50, mag: 2, rpm: 200, reload: 2.6, bloom: 0.015, recoilV: 1.7, noise: 42, aimView: 46, aimPush: 10 },
  },
  // 短柄斧：短武器正面打用；背刺弱、距離短
  hatchet: {
    name: '短柄斧', base: 'dagger', cat: 'weapon', value: 900, stack: 1, rarity: 2,
    weapon: { kind: 'melee', slot: 'side', noise: 3, backstab: 1.5, pen: 3, combo: MELEE_ATTACKS.hatchet },
  },
  // 草叉：便宜，丟了不心疼；不能改裝
  pitchfork: {
    name: '草叉', base: 'spear', cat: 'weapon', value: 300, stack: 1, rarity: 1,
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 1, combo: MELEE_ATTACKS.pitchfork },
  },
  // 刺劍：快、搆得遠、可刀返；判定很窄、擊退弱
  rapier: {
    name: '刺劍', base: 'longsword', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 4, bladeParry: true, combo: MELEE_ATTACKS.rapier },
  },
  // 戰鎚：破甲與硬直強；距離短、不能刀返
  warhammer: {
    name: '戰鎚', base: 'longsword', cat: 'weapon', value: 4000, stack: 1, rarity: 3,
    weapon: { kind: 'melee', slot: 'main', noise: 5, backstab: 1.5, pen: 6, combo: MELEE_ATTACKS.warhammer },
  },
  // 轉管手槍：短武器連開五發；很散、裝填久
  pepperbox: {
    name: '轉管手槍', base: 'flintpistol', cat: 'weapon', value: 2000, stack: 1, rarity: 3,
    weapon: { kind: 'gun', slot: 'side', ammo: 'small', damage: 26, pellets: 1, spread: 0.06, range: 16, mag: 5, rpm: 200, reload: 3.4, bloom: 0.052, recoilV: 1.2, noise: 36, aimView: 34, aimPush: 5 },
  },
  // 暗殺手弩：安靜、單發重；裝填慢、射程短
  assassinxbow: {
    name: '暗殺手弩', base: 'handxbow', cat: 'weapon', value: 2000, stack: 1, rarity: 3,
    weapon: { kind: 'xbow', slot: 'side', ammo: 'bolt', damage: 75, speed: 75, spread: 0.02, range: 22, mag: 1, rpm: 60, reload: 2.6, bloom: 0.013, recoilV: 0.4, noise: 4, aimView: 36, aimPush: 6 },
  },

  // ---------- 神工（稀有度 5）：比同類好用的武器強三到五成，價值十倍以上；敵人不會拿 ----------
  // 只能向信任 4 級的商人買，或在高價值房間極低機率撿到（groundLoot.js）
  // 騎士長劍：長劍的每段傷害 ×1.3、穿甲 5
  knightsword: {
    name: '騎士長劍', base: 'longsword', cat: 'weapon', value: 24000, stack: 1, rarity: 5,
    weapon: { kind: 'melee', slot: 'main', noise: 4, backstab: 1.5, pen: 5, combo: MELEE_ATTACKS.knightsword, bladeParry: true },
  },
  // 鎏金雙管：雙管獵槍，彈丸更重、裝填快、打得稍遠
  gildeddouble: {
    name: '鎏金雙管', base: 'doublebarrel', cat: 'weapon', value: 26000, stack: 1, rarity: 5,
    weapon: { kind: 'gun', slot: 'main', ammo: 'shot', damage: 17, pellets: 7, spread: 0.11, range: 20, mag: 2, rpm: 200, reload: 1.4, bloom: 0.046, recoilV: 1.4, noise: 38, aimView: 34, aimPush: 6 },
  },
  // 角木長弓：長弓，滿弓傷害與箭速高，拉得還比較快
  hornbow: {
    name: '角木長弓', base: 'longbow', cat: 'weapon', value: 22000, stack: 1, rarity: 5,
    weapon: { kind: 'bow', slot: 'main', ammo: 'arrow', draw: 0.8, dmgMin: 22, dmgMax: 90, speedMin: 28, speedMax: 62, spreadMin: 0.01, spreadMax: 0.09, range: 50, recoilV: 0.3, noise: 8, aimView: 45, aimPush: 10 },
  },
  // 王室拉栓槍：拉栓步槍，傷害高、拉栓與換彈都快
  royalrifle: {
    name: '王室拉栓槍', base: 'rifle', cat: 'weapon', value: 28000, stack: 1, rarity: 5,
    weapon: { kind: 'gun', slot: 'main', ammo: 'long', damage: 72, pellets: 1, spread: 0.008, range: 56, mag: 5, rpm: 180, cycle: 0.45, autoReload: true, reload: 2.4, bloom: 0.046, recoilV: 1.2, noise: 40, aimView: 50, aimPush: 11 },
  },
  // 王室決鬥槍：決鬥手槍的上下雙管版，2 發，不用慢慢瞄
  royalpistol: {
    name: '王室決鬥槍', base: 'flintpistol', cat: 'weapon', value: 12000, stack: 1, rarity: 5,
    weapon: { kind: 'gun', slot: 'side', ammo: 'small', damage: 90, pellets: 1, spread: 0.012, range: 30, mag: 2, rpm: 120, reload: 2.2, bloom: 0.039, recoilV: 1.3, noise: 36, aimView: 38, aimPush: 6 },
  },
};
