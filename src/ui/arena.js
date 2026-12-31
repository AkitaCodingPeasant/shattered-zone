import { ARENA_BOSSES, ARENA_FIELDS, ARENA_FORMATS, ARENA_HP, ARENA_LIMITS, ARENA_RULES, ARENA_SPEEDS, ARENA_TEAMS, ESCORTED_BOSSES, RESIST_MODES, SPECIAL_RESIST, SQUAD_GEARS, SQUAD_TYPES, arenaProblem } from '../data/arena.js';
import { buildMap } from '../data/map.js';
import { BOSS_NAMES } from '../data/items.js';
import { pick } from '../core/util.js';
import { loadoutCard, loadoutCards, validLoadout } from './loadoutPicker.js';
import { drawMapBase } from './mapDraw.js';

const $ = (id) => document.getElementById(id);
const css = (color) => `#${color.toString(16).padStart(6, '0')}`;
const KINDS = { none: '不出場', player: '玩家', boss: 'Boss', squad: '敵人小隊', raven: '渡鴉' };
const FIELD_SIZE = 3; // 場地縮圖每格幾像素

/** 一欄的簡短說明，例如「鐵拳克西桑特 ×2」 */
function entryLabel(t) {
  const times = t.count > 1 ? ` ×${t.count}` : '';
  if (t.kind === 'player') return '玩家';
  if (t.kind === 'raven') return `渡鴉${times}`;
  if (t.kind === 'squad') return `${SQUAD_GEARS[t.gear].name}${SQUAD_TYPES[t.type].name}小隊 ×${t.count}`;
  return `${BOSS_NAMES[t.boss]}${times}${t.escort && ESCORTED_BOSSES.includes(t.boss) ? '（帶手下）' : ''}${SPECIAL_RESIST[t.boss] && t.resist !== 'npc' ? `（減傷：${RESIST_MODES[t.resist].name}）` : ''}`;
}

const teamLabel = (team) => team.entries.map(entryLabel).join('、');

/** Boss 競技場的設定畫面。onStart 收到的內容格式見 data/arena.js */
export class ArenaScreen {
  constructor(getSave, onStart, onBack) {
    this.getSave = getSave;
    this.onStart = onStart;
    const entry = (kind, boss, side) => ({ kind, side, boss, hp: 1, count: 1, escort: true, resist: 'npc', type: 'balanced', gear: 'normal', loadout: 'eliteRifle' });
    this.setup = { field: ARENA_FIELDS[0].id, noArmor: false, entries: [entry('boss', 'ironFist', 0), entry('boss', 'josh', 1), entry('none', 'ronin', 2), entry('none', 'baron', 3)] };
    $('arena-back').onclick = onBack;
    $('arena-random').onclick = () => this.shuffle();
    $('arena-start').onclick = () => this.start();
    $('arena-armor').onchange = (e) => { this.setup.noArmor = e.target.value === 'off'; };
    $('arena-teams').addEventListener('change', (e) => this.edit(e.target));
    // 玩家的套裝：點卡片打開全部的套裝來換
    $('arena-teams').addEventListener('click', (e) => { if (e.target.closest('[data-loadout]')) this.pickLoadout(); });
    $('arena-loadouts').addEventListener('click', (e) => {
      const id = e.target.closest('[data-loadout]')?.dataset.loadout;
      if (id) { this.player.loadout = id; this.render(); }
      if (id || e.target.id === 'arena-loadouts' || e.target.id === 'arena-loadout-close') $('arena-loadouts').classList.add('hidden');
    });
    $('arena-fields').addEventListener('click', (e) => {
      const card = e.target.closest('[data-field]');
      if (card) { this.setup.field = card.dataset.field; this.render(); }
    });
    this.maps = null;
    $('arena-formats').innerHTML = ARENA_FORMATS.map((f, n) => `<button type="button" data-format="${n}">${f.name}</button>`).join('');
    $('arena-formats').addEventListener('click', (e) => {
      const button = e.target.closest('[data-format]');
      if (button) this.format(ARENA_FORMATS[button.dataset.format].sides);
    });
  }

  /** 進入畫面：縮圖第一次打開時才畫 */
  open() {
    if (!this.maps) {
      this.maps = true;
      $('arena-fields').innerHTML = ARENA_FIELDS.map((f) => `<button type="button" class="ar-field" data-field="${f.id}"><b>${f.name}</b><span class="dim small">${f.desc}</span></button>`).join('');
      for (const f of ARENA_FIELDS) {
        const canvas = drawMapBase(buildMap(f.id), FIELD_SIZE);
        $('arena-fields').querySelector(`[data-field="${f.id}"]`).prepend(canvas);
      }
    }
    this.render();
  }

  get player() { return this.setup.entries.find((t) => t.kind === 'player'); }

  pickLoadout() {
    $('arena-loadout-list').innerHTML = loadoutCards(this.player.loadout, this.getSave());
    $('arena-loadouts').classList.remove('hidden');
  }

  start() { if (!arenaProblem(this.setup)) this.onStart(structuredClone(this.setup)); }

  /** 套用隊伍分配：不出場的欄位補成 Boss，玩家留在原本那一欄（那欄不出場就移到第一欄） */
  format(sides) {
    const { entries } = this.setup, player = entries.findIndex((t) => t.kind === 'player');
    entries.forEach((t, n) => {
      if (sides[n] == null) { t.kind = 'none'; return; }
      t.side = sides[n];
      if (t.kind === 'none') { t.kind = 'boss'; t.count = 1; }
    });
    if (player >= 0 && sides[player] == null) entries[0].kind = 'player';
    this.render();
  }

  edit(el) {
    const t = this.setup.entries[el.dataset.team], key = el.dataset.key;
    if (!t) return;
    t[key] = ['count', 'side', 'hp'].includes(key) ? +el.value : key === 'escort' ? el.value === 'true' : el.value;
    // 玩家只能佔一欄：換欄時原本那欄改成不出場
    if (key === 'kind' && t.kind === 'player') for (const o of this.setup.entries) if (o !== t && o.kind === 'player') o.kind = 'none';
    if (key === 'kind') t.count = t.kind === 'squad' ? 5 : 1;
    this.render();
  }

  /** 隨機配對：保留隊伍分配與玩家，其餘隨機抽 */
  shuffle() {
    this.setup.field = pick(ARENA_FIELDS).id;
    for (const t of this.setup.entries) {
      if (t.kind === 'none' || t.kind === 'player') continue;
      t.kind = pick(['boss', 'boss', 'boss', 'squad', 'raven']);
      t.boss = pick(ARENA_BOSSES);
      t.escort = Math.random() < 0.7;
      t.resist = 'npc';
      t.type = pick(Object.keys(SQUAD_TYPES));
      t.gear = pick(Object.keys(SQUAD_GEARS));
      t.count = t.kind === 'boss' ? 1 : t.kind === 'raven' ? pick([1, 2, 3]) : pick([4, 5, 6, 8]);
    }
    this.render();
  }

  render() {
    const { entries, field } = this.setup;
    if (this.player) this.player.loadout = validLoadout(this.player.loadout); // 存檔可能換掉了
    const select = (n, key, label, options, value) => `<label class="field${['boss', 'resist'].includes(key) ? ' wide' : ''}">${label}<select data-team="${n}" data-key="${key}">${options.map(([id, name]) => `<option value="${id}"${id === String(value) ? ' selected' : ''}>${name}</option>`).join('')}</select></label>`;
    const counts = (kind) => Array.from({ length: ARENA_LIMITS[kind] }, (_, i) => [String(i + 1), `${i + 1} 名`]);
    const names = (table) => Object.entries(table).map(([id, v]) => [id, v.name]);
    $('arena-teams').innerHTML = entries.map((t, n) => {
      const rows = [select(n, 'kind', '出場者', Object.entries(KINDS), t.kind)];
      if (t.kind !== 'none') rows.push(select(n, 'side', '隊伍', ARENA_TEAMS.map((team, i) => [String(i), team.name]), t.side));
      if (t.kind === 'player') rows.push(`<div class="wide">${loadoutCard(t.loadout, this.getSave(), { attrs: 'title="更換套裝"' })}</div>`);
      if (t.kind === 'boss') {
        rows.push(select(n, 'boss', 'Boss', ARENA_BOSSES.map((id) => [id, BOSS_NAMES[id]]), t.boss), select(n, 'count', '人數', counts('boss'), t.count));
      }
      if (t.kind === 'squad') rows.push(select(n, 'type', '編制', names(SQUAD_TYPES), t.type), select(n, 'count', '人數', counts('squad'), t.count), select(n, 'gear', '裝備強度', names(SQUAD_GEARS), t.gear));
      if (t.kind === 'raven') rows.push(select(n, 'count', '人數', counts('raven'), t.count));
      if (t.kind !== 'none') rows.push(select(n, 'hp', '血量', ARENA_HP.map((k) => [String(k), `×${k}`]), t.hp));
      if (t.kind === 'boss' && ESCORTED_BOSSES.includes(t.boss)) rows.push(select(n, 'escort', '手下', [['true', '帶手下'], ['false', '單獨出場']], t.escort));
      if (t.kind === 'boss' && SPECIAL_RESIST[t.boss]) rows.push(select(n, 'resist', `特殊減傷 ×${SPECIAL_RESIST[t.boss]}`, names(RESIST_MODES), t.resist));
      return `<section class="ar-team${t.kind === 'none' ? ' off' : ''}" style="--team:${css(ARENA_TEAMS[t.side].color)}"><h3>${t.kind === 'none' ? '空位' : ARENA_TEAMS[t.side].name}</h3><div class="ar-rows">${rows.join('')}</div></section>`;
    }).join('');
    for (const el of $('arena-fields').children) {
      el.classList.toggle('on', el.dataset.field === field);
      el.setAttribute('aria-pressed', el.dataset.field === field);
    }
    const problem = arenaProblem(this.setup), joined = entries.some((t) => t.kind === 'player');
    $('arena-start').disabled = !!problem;
    $('arena-note').textContent = problem ?? (joined ? '你會親自上場，倒下後可以繼續觀戰。裝備是複製品，不影響存檔。' : '觀戰模式：WASD 移動鏡頭、滾輪縮放、F 自動跟隨。');
  }
}

/** 對戰中的畫面：各隊血量、時間、觀戰操作與結果 */
export class ArenaHud {
  constructor({ onRematch, onSetup, onMenu }) {
    this.el = $('arena-hud');
    this.wins = new Map(); // 同一組對戰的勝場：設定 JSON → 各隊勝場
    this.el.addEventListener('click', (e) => {
      const { act, speed } = e.target.closest('button')?.dataset ?? {};
      e.target.closest('button')?.blur(); // 空白鍵、Enter 不要再按到它
      if (speed && this.match) { this.match.speed = +speed; this.shown = null; }
      if (act === 'follow' && this.match) this.match.follow = !this.match.follow;
      if (act === 'rematch') onRematch();
      if (act === 'setup') onSetup();
      if (act === 'menu') onMenu();
    });
  }

  bind(raid) {
    this.match = raid.arena;
    raid.arenaHud = this;
    this.shown = this.said = null;
    this.key = JSON.stringify(this.match.setup);
    this.el.innerHTML = `
      <div class="ah-top">${this.match.teams.map((t) => `<div class="ah-team" style="--team:${css(t.color)}"><b></b><div class="bar"><i></i></div><small></small></div>`).join('')}</div>
      <div class="ah-clock"></div><div class="ah-call"></div>
      <div class="ah-tools">${ARENA_SPEEDS.map((s) => `<button data-speed="${s}">${s}×</button>`).join('')}<button data-act="follow">自動跟隨（F）</button><span>WASD 移動 · 滾輪縮放 · J/K 旋轉 · L 俯視 · Esc 暫停</span></div>
      <div class="ah-result hidden"></div>`;
    this.match.teams.forEach((t, n) => { this.el.querySelectorAll('.ah-team b')[n].textContent = teamLabel(t); });
    this.el.classList.remove('hidden');
    this.update(this.match);
  }

  unbind() {
    this.match = null;
    this.el.classList.add('hidden');
    document.body.classList.remove('arena-watch');
    $('hud').classList.remove('arena-watch');
  }

  update(m) {
    const $$ = (q) => this.el.querySelector(q), watching = !m.active;
    document.body.classList.toggle('arena-watch', watching || m.finished);
    $('hud').classList.toggle('arena-watch', watching);
    m.teams.forEach((t, n) => {
      const el = this.el.querySelectorAll('.ah-team')[n], hp = m.hpOf(t), alive = t.units.filter((u) => u.alive).length;
      el.querySelector('i').style.width = `${(hp / t.maxHp) * 100}%`;
      el.querySelector('small').textContent = alive ? `${Math.ceil(hp)} / ${t.maxHp}${t.units.length > 1 ? `　存活 ${alive}/${t.units.length}` : ''}` : '全滅';
      el.classList.toggle('dead', !alive);
    });
    const left = Math.max(0, Math.ceil(ARENA_RULES.timeLimit - m.time));
    $$('.ah-clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}${m.rage > 1 ? `　狂暴！傷害 ×${m.rage.toFixed(2)}` : ''}${m.setup.noArmor ? '　裝甲無效' : ''}`;
    $$('.ah-clock').classList.toggle('rage', m.rage > 1);
    const call = m.countdown > 0 ? String(Math.ceil(m.countdown)) : m.time < 0.9 ? '開戰！' : '';
    if (call !== this.said) { this.said = call; $$('.ah-call').textContent = call; }
    const tools = $$('.ah-tools');
    tools.classList.toggle('hidden', !watching || m.finished);
    const state = `${m.speed}|${m.follow}`;
    if (state !== this.shown) {
      this.shown = state;
      for (const b of tools.querySelectorAll('button')) b.classList.toggle('on', b.dataset.speed ? +b.dataset.speed === m.speed : m.follow);
    }
    if (m.finished && $$('.ah-result').classList.contains('hidden')) this.showResult(m);
  }

  showResult(m) {
    const { winner, byTime } = m.result, wins = this.wins.get(this.key) ?? ARENA_TEAMS.map(() => 0);
    if (winner != null) wins[winner]++;
    this.wins.set(this.key, wins);
    const team = m.teams.find((t) => t.side === winner), box = this.el.querySelector('.ah-result');
    box.style.setProperty('--team', team ? css(team.color) : '#b9b4a4');
    box.innerHTML = `<h2>${team ? `${team.name}獲勝` : '平手'}</h2>
      <p>${team ? teamLabel(team) : '沒有人站到最後'}${byTime ? '（時間到，比剩餘血量）' : ''}　用時 ${Math.round(m.time)} 秒</p>
      <p class="ah-wins">${m.teams.map((t) => `<span style="--team:${css(t.color)}">${t.name} <b>${wins[t.side]}</b> 勝</span>`).join('')}</p>
      <div class="ah-btns"><button class="primary" data-act="rematch">再戰一場</button><button data-act="setup">更改對戰</button><button data-act="menu">回到主選單</button></div>`;
    box.classList.remove('hidden');
  }
}
