import * as THREE from 'three';
import { CELL } from '../config.js';
import { ITEMS } from '../data/items.js';
import { difficultyOf } from '../data/difficulty.js';
import { BOSS_SQUADS } from '../data/windpassBosses.js';
import { ARENA_CAMERA, ARENA_CENTER, ARENA_FORMATION, ARENA_GATES, ARENA_RULES, ARENA_TEAMS, SPECIAL_RESIST, SQUAD_GEARS, SQUAD_TYPES } from '../data/arena.js';
import { pick } from '../core/util.js';
import { playNoise, playTone, setListenerIndoor } from '../core/audio.js';
import { ENEMY_TYPES, Enemy, enemyProfile } from './enemy.js';
import { EnemyGroup } from './enemyGroup.js';
import { Grunt } from './grunt.js';
import { turnFlat } from './cameraRig.js';
import { ArenaCrowd, arenaCenter, hangBanners, makeTeamRing } from './arenaArt.js';

const MAX_STEP = 0.034; // 加速觀戰時每一步最多模擬幾秒
const PAN = [['KeyW', 0, -1], ['KeyS', 0, 1], ['KeyA', -1, 0], ['KeyD', 1, 0], ['ArrowUp', 0, -1], ['ArrowDown', 0, 1], ['ArrowLeft', -1, 0], ['ArrowRight', 1, 0]];
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const _move = new THREE.Vector3();

/** 小隊成員的兵種設定，套上裝備強度 */
function squadProfile(type, gear, color) {
  const base = enemyProfile(type, difficultyOf()), pool = ENEMY_TYPES[type].weapons;
  const [low, high] = gear.weaponRarity, rarity = ([id]) => ITEMS[id].rarity;
  const fits = pool.filter((w) => rarity(w) >= low && rarity(w) <= high);
  const best = Math.max(...pool.map(rarity)), worst = Math.min(...pool.map(rarity));
  return {
    ...base, tunic: color, mods: gear.mods, modGrades: gear.grades, ap: gear.ap,
    reaction: ENEMY_TYPES[type].reaction * gear.reaction, reactionMul: gear.reaction, armor: pick(gear.armor),
    weapons: fits.length ? fits : pool.filter((w) => rarity(w) === (best < low ? best : worst)),
  };
}

/**
 * Boss 競技場的一場比賽，由 Raid 建立並取代它的主更新。設定見 data/arena.js。
 * 每個角色標上 arenaSide（隊伍編號），敵我只看它（factions.js 的 sameCombatSide、Enemy.hostileTo）。
 * 玩家有出場而且活著時照平常操作；沒出場或倒下後是觀戰，鏡頭與速度才能調整。
 */
export class ArenaMatch {
  constructor(raid, setup) {
    this.raid = raid;
    this.setup = setup;
    this.countdown = ARENA_RULES.countdown;
    this.time = 0;
    this.speed = 1;
    this.follow = true;       // 觀戰鏡頭自動跟著戰況
    this.result = null;       // { winner 隊伍編號（平手是 null）, byTime }
    this.endT = 0;
    this.focus = arenaCenter();
    this.zoom = 2;
    this.center = arenaCenter();
    const entries = setup.entries.filter((e) => e.kind !== 'none');
    this.teams = [...new Set(entries.map((e) => e.side))].sort((a, b) => a - b)
      .map((side, n) => ({ side, entries: entries.filter((e) => e.side === side), units: [], ...ARENA_TEAMS[side], ...ARENA_GATES[n] }));
    const { player, scene } = raid;
    scene.fog.near = 110;
    scene.fog.far = 220;
    for (const team of this.teams) this.spawnTeam(team);
    this.playing = entries.some((e) => e.kind === 'player');
    if (!this.playing) {
      player.alive = false;
      player.mesh.visible = false;
      raid.actors = raid.actors.filter((a) => a !== player);
      this.startSpectating();
    }
    for (const team of this.teams) {
      team.maxHp = team.units.reduce((sum, u) => sum + u.maxHp, 0);
      for (const u of team.units) {
        u.arenaRing = makeTeamRing(team.side);
        scene.add(u.arenaRing);
      }
    }
    this.crowd = new ArenaCrowd(raid, this.teams);
    hangBanners(raid, this.teams);
    this.syncRings();
  }

  /** 玩家在場上戰鬥中 */
  get active() { return this.playing && this.raid.player.alive; }
  /** 結果已經顯示，滑鼠交還給玩家按按鈕 */
  get finished() { return !!this.result && this.endT <= 0; }
  /** 狂暴的傷害倍率 */
  get rage() {
    const over = this.time - ARENA_RULES.rageAt;
    return over < 0 ? 1 : 1 + ARENA_RULES.rageStep * (1 + Math.floor(over / ARENA_RULES.rageEvery));
  }
  hpOf(team) { return team.units.reduce((sum, u) => sum + (u.alive ? Math.max(0, u.hp) : 0), 0); }

  // ---------- 出場 ----------
  /** 這一隊的站位，由前排中央往後、往兩側 */
  spots({ at: [gx, gy], inward: [ix, iy] }) {
    const { world } = this.raid, list = [];
    for (const row of ARENA_FORMATION.rows) {
      for (const across of ARENA_FORMATION.across) {
        // 四隊的門都是偶數寬，中線在兩格之間，固定取其中一格
        const x = Math.floor(gx + ix * row - iy * across), y = Math.floor(gy + iy * row + ix * across);
        if (!world.isSolid(x, y) && world.connected(this.raid.spawnPos, world.cellCenter(x, y))) list.push([x, y]);
      }
    }
    return list;
  }

  spawnTeam(team) {
    const { raid } = this, spots = this.spots(team);
    let used = 0;
    const next = () => spots[used++ % spots.length];
    for (const entry of team.entries) {
      const units = this.spawnEntry(entry, team, next);
      for (const u of units) u.hp = u.maxHp = u.maxHp * entry.hp;
      if (entry.kind === 'boss' && entry.resist) for (const u of units) u.arenaResist = SPECIAL_RESIST[u.typeId];
      team.units.push(...units);
    }
    for (const unit of team.units) {
      unit.arenaSide = team.side;
      unit.arenaLost = 0;
      if (unit === raid.player) {
        unit.pos.copy(raid.world.cellCenter(...next()));
        unit.syncMesh();
        raid.camFocus.copy(unit.pos);
        continue;
      }
      unit.simulationEncounter = true;
      if (!unit.gate) unit.alwaysActive = true; // 奧德溫一隊的 alwaysActive 是唯讀，交戰中本來就不會休眠
      unit.home = unit.home.clone(); // 小隊共用集合點，這裡會各自改
      unit.yaw = unit.yawTo(this.center);
      raid.actors.push(unit);
      unit.syncMesh(0, 0, 0);
    }
  }

  /** 生成一欄的角色並回傳。next() 給下一個站位 */
  spawnEntry(setup, team, next) {
    const { raid } = this, units = [];
    if (setup.kind === 'player') units.push(raid.player);
    else if (setup.kind === 'squad') {
      const gear = SQUAD_GEARS[setup.gear], { members } = SQUAD_TYPES[setup.type], types = difficultyOf().types;
      for (let i = 0; i < setup.count; i++) {
        const type = members ? members[i % members.length] : pick(types)[0];
        const unit = new Grunt(raid, type, raid.world.cellCenter(...next()), team.faction, squadProfile(type, gear, team.color));
        raid.enemies.push(unit);
        raid.scene.add(unit.mesh);
        units.push(unit);
      }
      new EnemyGroup(raid, units[0].pos, units, 'post');
    } else {
      const raven = setup.kind === 'raven', id = raven ? 'raven' : setup.boss;
      for (let i = 0; i < (raven ? 1 : setup.count); i++) {
        const roles = raven ? Array(setup.count - 1).fill('raven') : setup.escort ? BOSS_SQUADS[id] ?? [] : [];
        const members = roles.map((role) => ({ role, cell: next() }));
        units.push(...raid.spawnBoss(id, { boss: next(), members, patrol: this.patrol() }));
      }
    }
    return units;
  }

  /** 狙擊手杭特的巡路點：沿場邊繞一圈 */
  patrol() {
    const { world } = this.raid, points = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const x = Math.floor(ARENA_CENTER[0] + Math.sin(a) * 21), y = Math.floor(ARENA_CENTER[1] + Math.cos(a) * 18);
      if (!world.isSolid(x, y)) points.push([x, y]);
    }
    return points;
  }

  // ---------- 更新 ----------
  update(dt) {
    const { raid } = this, { input } = raid;
    if (this.countdown > 0) this.tickCountdown(dt);
    else {
      const total = dt * (this.active ? 1 : this.speed), steps = Math.max(1, Math.ceil(total / MAX_STEP));
      if (this.active) this.controlPlayer(dt);
      for (let i = 0; i < steps; i++) this.step(total / steps);
      this.judge(dt);
    }
    if (!this.active) this.spectate(dt, input);
    this.present(dt);
  }

  tickCountdown(dt) {
    const before = Math.ceil(this.countdown);
    this.countdown -= dt;
    if (this.active) { this.raid.view.handleInput(dt, this.raid.input); this.raid.computeAim(); }
    if (this.countdown <= 0) {
      playTone(196, 0.9, 0.16, 'sawtooth');
      playTone(294, 0.9, 0.08, 'triangle');
      this.cheer(1);
      return;
    }
    if (Math.ceil(this.countdown) !== before) playTone(520, 0.08, 0.1, 'triangle');
  }

  controlPlayer(dt) {
    const { raid } = this, { input } = raid;
    if (input.wasPressed('Tab') || input.wasPressed('KeyI')) raid.toggleInv();
    if (!raid.invOpen) raid.view.handleInput(dt, input);
    raid.updateAimKick(dt);
    raid.computeAim();
    raid.player.update(dt, input);
    raid.updateInteraction(dt, input);
  }

  /** 場上的一步，和 raid.update 的戰鬥部分相同 */
  step(dt) {
    const { raid } = this;
    raid.elapsed += dt;
    if (!this.result) this.time += dt;
    raid.summons.update();
    for (const e of raid.enemies) {
      if (e.arenaSide != null) this.guide(dt, e);
      e.update(dt);
    }
    raid.paths.update(dt);
    raid.updateSpells(dt);
    raid.updateProjectiles(dt);
    raid.updateWaves(dt);
    raid.falls.update(dt);
    raid.effects.update(dt);
  }

  /**
   * 場上沒有躲起來的餘地：太久沒看到對手，就告訴他最近的對手在哪，免得兩邊各自待命。
   * Boss 追丟後多半走回 home，所以 home 一起移過去；一般敵人的追擊上限從 origin 量，也跟著重設。
   */
  guide(dt, e) {
    if (!e.alive || this.result) return;
    const sees = e.target?.alive && (e.sees || e.foe?.visible);
    e.arenaLost = sees ? 0 : e.arenaLost + dt;
    if (e.origin) e.origin.copy(e.pos);
    if (e.arenaLost < ARENA_RULES.lost && this.time > 0.2) return;
    if (this.time < (e.arenaTold ?? 0)) return;
    const foe = this.nearestFoe(e);
    if (!foe) return;
    e.arenaTold = this.time + ARENA_RULES.remind;
    e.home.copy(foe.pos);
    if (e.gate) { // 奧德溫與火槍手：平常守在原位等人走進中庭
      e.gate.engage(foe);
      e.post?.copy(foe.pos);
    } else if (e.pursuitTarget !== undefined) { // 焚風隊員只聽里昂的情報
      if (e.pursuitTarget?.alive) return;
      e.pursuitTarget = e.target = foe;
      e.guardPoint = null;
      e.lastKnown.copy(foe.pos);
      Enemy.prototype.enterCombat.call(e);
    } else e.hear(foe.pos);
  }

  nearestFoe(e) {
    let best = null, near = Infinity;
    for (const team of this.teams) {
      if (team.side === e.arenaSide) continue;
      for (const u of team.units) {
        const d = u.alive ? flat(u.pos, e.pos) : Infinity;
        if (d < near) { near = d; best = u; }
      }
    }
    return best;
  }

  /** 剩一隊就結束；時間到比剩餘血量的比例 */
  judge(dt) {
    if (this.result) {
      this.endT -= dt;
      this.crowd.cheer(0.9);
      return;
    }
    const alive = this.teams.filter((t) => t.units.some((u) => u.alive));
    const byTime = this.time >= ARENA_RULES.timeLimit;
    if (alive.length > 1 && !byTime) return;
    let winner = alive[0]?.side ?? null;
    if (alive.length > 1) {
      const share = (t) => this.hpOf(t) / t.maxHp;
      alive.sort((a, b) => share(b) - share(a));
      winner = share(alive[0]) - share(alive[1]) < 0.005 ? null : alive[0].side;
    }
    this.result = { winner, byTime: alive.length > 1 };
    this.endT = ARENA_RULES.ending;
    this.raid.closeInv();
    this.cheer(1);
  }

  onKill(e) {
    if (e.arenaRing) this.cheer(e.isBoss ? 1 : 0.6);
  }

  cheer(k) {
    this.crowd.cheer(k);
    playNoise({ vol: 0.09 * k, from: 700, to: 1500, dur: 1.3, q: 0.6 });
    playNoise({ vol: 0.06 * k, from: 1900, to: 900, dur: 1.7, q: 0.8 });
  }

  // ---------- 畫面 ----------
  startSpectating() {
    const { raid } = this;
    this.focus.copy(this.playing ? raid.player.pos : this.center);
    raid.player.pos = this.focus.clone(); // 聲音以鏡頭看的地方為準；屍體留在原處
    raid.vision.setLit(true);
    this.watching = true;
  }

  spectate(dt, input) {
    const C = ARENA_CAMERA, { raid } = this, { view } = raid;
    if (!this.watching) this.startSpectating();
    view.handleInput(dt, input);
    if (input.wasPressed('KeyF')) this.follow = !this.follow;
    _move.set(0, 0, 0);
    for (const [key, x, z] of PAN) if (input.isDown(key)) { _move.x += x; _move.z += z; }
    if (input.wheel) {
      this.follow = false;
      this.zoom = Math.max(C.zoom[0], Math.min(C.zoom[1], this.zoom * (1 + input.wheel * C.wheel)));
    }
    if (_move.lengthSq()) {
      this.follow = false;
      turnFlat(_move.normalize(), view.yaw);
      this.focus.addScaledVector(_move, C.speed * this.zoom * dt);
      this.focus.x = Math.max(5 * CELL, Math.min(65 * CELL, this.focus.x));
      this.focus.z = Math.max(5 * CELL, Math.min(59 * CELL, this.focus.z));
    }
    if (this.follow) this.frameFight(dt);
    view.zoom += (this.zoom - view.zoom) * (1 - Math.exp(-dt * 8));
    raid.player.pos.copy(this.focus);
  }

  /** 把還活著的人都框進畫面 */
  frameFight(dt) {
    const units = this.teams.flatMap((t) => t.units.filter((u) => u.alive && u !== this.raid.player));
    if (!units.length) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const { pos } of units) {
      x0 = Math.min(x0, pos.x); x1 = Math.max(x1, pos.x);
      z0 = Math.min(z0, pos.z); z1 = Math.max(z1, pos.z);
    }
    const C = ARENA_CAMERA, k = 1 - Math.exp(-dt * C.follow);
    const want = 0.75 + Math.max((x1 - x0) * 0.62, z1 - z0) / C.fit;
    this.zoom += (Math.max(C.zoom[0], Math.min(C.zoom[1], want)) - this.zoom) * k;
    _move.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
    this.focus.lerp(_move, k);
  }

  present(dt) {
    const { raid } = this, { player, view, camera } = raid;
    raid.soundCues.update(dt, player.pos);
    const sight = player.sight;
    if (this.active) {
      setListenerIndoor(raid.indoorCells[raid.world.cellIndex(player.pos.x, player.pos.z)] === 1);
      raid.updateVisibility(sight);
      raid.mergeVisible();
      raid.updateCamera(dt, sight.push);
      raid.vision.update(player.pos, dt, sight);
    } else {
      setListenerIndoor(false);
      raid.updateVisibility(sight);
      raid.mergeVisible();
      view.update(dt);
      raid.shake = Math.max(0, raid.shake - dt * 3);
      view.place(camera, this.focus.x, 0, this.focus.z);
      raid.placeSun(this.focus);
    }
    raid.vision.cutaway.update(player.pos, dt, camera, view.yaw);
    this.syncRings();
    this.crowd.update(dt);
    raid.ui.update(dt);
    raid.arenaHud?.update(this);
  }

  syncRings() {
    for (const { units } of this.teams) {
      for (const u of units) {
        const ring = u.arenaRing;
        if (!ring) continue;
        ring.visible = u.alive && u.mesh.visible;
        ring.position.set(u.pos.x, u.pos.y + 0.05, u.pos.z);
        ring.scale.setScalar(u.mesh.scale.x * (u.isBoss ? 1.25 : 1));
      }
    }
  }
}
