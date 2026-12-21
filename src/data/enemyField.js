/** 拾荒者用現有的短武器起步，維持原兵種的戰鬥方式 */
export const SCAVENGER_WEAPON = { melee: 'dagger', gun: 'flintpistol', xbow: 'handxbow' };

/** 安全巡邏時找搜刮目標的掃描間隔（秒） */
export const LOOT_SCAN_INTERVAL = 0.75;

/** 翻找容器時的視野與聽覺距離倍率 */
export const LOOT_AWARENESS = 0.4;

/** 實際飛過的彈道離敵人多近會觸發警戒（公尺）。 */
export const NEAR_SHOT_RANGE = 2;

/** 召喚 Boss 停下時的額外間距，以及重新追趕所需的額外距離（公尺）。 */
export const SUMMON_FOLLOW_GAP = 1;
export const SUMMON_FOLLOW_BUFFER = 2;
