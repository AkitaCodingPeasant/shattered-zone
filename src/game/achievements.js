import { ACHIEVEMENTS, CHALLENGE, tiersOf } from '../data/achievements.js';
import { ITEMS } from '../data/items.js';
import { isDay } from '../data/dayCycle.js';
import { packGrid } from '../core/grid.js';

const DEV_SWORD = 'sun_sword'; // 開發者武器，帶著它的戰局不算擊殺與挑戰
const TIERS = {};
for (const a of ACHIEVEMENTS) (TIERS[a.stat ?? a.id] ??= []).push(...tiersOf(a));

const deep = (it) => (it ? [it, ...(it.contents ?? []).flatMap(deep)] : []);

/**
 * 正式戰局中的成就判定，模擬器、競技場、試玩與藏身處不建立。
 * 數字先累在 delta，達到門檻的當下才交給 onProgress(delta) 寫進存檔（陣亡也保留）；剩下的在結算時由 result 帶回。
 * counts()：存檔目前的累積數字。
 */
export class AchievementTracker {
  constructor(raid, { counts, onProgress }) {
    this.raid = raid;
    this.counts = counts;
    this.onProgress = onProgress;
    this.delta = {};
    this.fired = false;   // 開過槍或射過箭
    this.kills = 0;
    this.bosses = 0;
    this.whiteRavens = 0;
    this.blessed = false; // 用過開發者武器
    this.night = raid.clock != null && !isDay(raid.clock);
    const p = raid.player;
    const carried = [...p.armor, ...p.runes.slots, ...p.pockets.items, ...(p.backpack?.contents ?? []), ...(p.vault?.contents ?? [])];
    const weapons = p.weapons.filter(Boolean);
    this.emptyHanded = !carried.some(Boolean) && weapons.length === 1 && weapons[0].id === 'dagger';
  }

  add(key, n = 1) {
    const before = (this.counts()[key] ?? 0) + (this.delta[key] ?? 0);
    this.delta[key] = (this.delta[key] ?? 0) + n;
    if (TIERS[key]?.some((need) => before < need && before + n >= need)) this.flush();
  }

  flush() {
    const { delta } = this;
    this.delta = {};
    this.onProgress(delta);
  }

  /** 玩家擊殺。cause：'shot'、'melee'、'blast'、'dot' */
  onKill(e, cause) {
    if (this.raid.player.weapons.some((it) => it?.id === DEV_SWORD)) this.blessed = true;
    if (this.blessed) return;
    this.kills++;
    if (e.isBoss) this.bosses++;
    if (e.typeId === 'whiteRaven') this.whiteRavens++;
    this.add('kills');
    if (TIERS[`boss_${e.typeId}`]) this.add(`boss_${e.typeId}`);
    if (e.faction === 'mercenary') this.add('mercenaries');
    if (cause === 'melee') this.add('melee');
    else if (cause === 'shot' && e.lastPlayerCrit) this.add('headshots');
  }

  onDeath(killer) { if (killer?.typeId === 'whiteRaven') this.add('white_death'); }

  /** 結算，回傳還沒寫進存檔的數字。陣亡次數與撤離收益由 main.js 加 */
  result(outcome, exit) {
    if (outcome === 'extracted') this.judge(exit);
    return this.delta;
  }

  judge(exit) {
    const { raid } = this, p = raid.player;
    const win = (id, ok) => { if (ok) this.delta[id] = 1; };
    win('transit', !!exit?.to);
    win('last_breath', p.hp < CHALLENGE.lowHp);
    const pack = packGrid(p.backpack);
    win('full_pack', !!pack && pack.usedCells() >= pack.cells);
    win('night_walk', this.night && (!!raid.events?.sky || isDay(raid.clock)));
    if (this.blessed) return;
    win('silent', !this.fired && this.kills >= CHALLENGE.silentKills);
    win('blood_night', this.whiteRavens >= CHALLENGE.whiteRavens);
    win('two_bosses', this.bosses >= CHALLENGE.bosses);
    const loot = [...p.weapons, ...p.armor, ...p.runes.slots, ...p.pockets.items, p.backpack, p.vault].flatMap(deep);
    win('empty_handed', this.emptyHanded && loot.some((it) => (ITEMS[it.id].rarity ?? 0) >= CHALLENGE.rarity));
  }
}
