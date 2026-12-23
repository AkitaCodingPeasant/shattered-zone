/**
 * 男爵・巴斯蒂安的動作時間與位移。距離為公尺，時間為秒，都從該招起手算起。
 * 目前只有角色預覽使用，戰鬥數值（傷害、生命、冷卻）等實作 Boss 戰時再加。
 *
 * BURST 點射：raise 舉槍到第一發，shots 發數，interval 每發間隔，end 最後一發到收槍。
 * SLIDE 滑鏟射擊：enter 壓低身體，time 滑行時間，dist 滑行距離，shots 開火時間，end 整招結束（含起身破綻）。
 * VOLLEY 齊射鎮壓：raise 舉槍預警，interval 每發間隔，perTarget 每個目標幾發，end 最後一發到收槍。
 * SWEEP 斧刃橫掃、CLEAVE 斧刃下劈：ready 蓄力姿勢擺好，hit 命中，active 揮過去的時間，end 整招結束。
 *   CLEAVE 的 stuck 是命中後斧刃卡住的破綻，step 是前踏距離。
 * STEP 墊步、ROLL 翻滾：time 移動時間，dist 距離，end 整個動作結束。
 * RELOAD 換彈：time 全長，grab 左手拿到彈匣，insert 裝進槍身。
 */
export const BARON_BURST = { raise: 0.3, shots: 4, interval: 0.22, end: 0.4 };
export const BARON_SLIDE = { enter: 0.12, time: 0.55, dist: 6, shots: [0.2, 0.36, 0.52], end: 1.07 };
export const BARON_VOLLEY = { raise: 0.6, interval: 0.08, perTarget: 2, end: 0.5 };
export const BARON_SWEEP = { ready: 0.28, hit: 0.46, active: 0.16, end: 0.95 };
export const BARON_CLEAVE = { ready: 0.36, hit: 0.6, active: 0.12, stuck: 0.6, step: 0.9, end: 1.5 };
export const BARON_STEP = { time: 0.25, dist: 4, end: 0.38 };
export const BARON_ROLL = { time: 0.45, dist: 4, end: 0.62 };
export const BARON_RELOAD = { time: 2, grab: 0.55, insert: 1.15 };
