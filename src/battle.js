(() => {
  'use strict';

  const { WORLD, ZONES, FORMATIONS, HEROES, WEAPONS, RELICS, SHRINE_PACTS, FOES, MINIBOSS_NAMES } = GameData;
  const HZ = 60;
  const DT = 1 / HZ;
  const TAU = 2 * Math.PI;
  const sqDist = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const dist = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const direction = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
  const offset = (p, a, d) => ({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d });
  const limit = (v, max) => Math.max(-max, Math.min(max, v));
  const countdown = t => t < DT + 1e-9 ? 0 : t - DT;

  function segDistSq(a, b, p) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) return sqDist(a, p);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
    const px = a.x + t * dx, py = a.y + t * dy;
    return (p.x - px) ** 2 + (p.y - py) ** 2;
  }

  function threaded(a, b, target, radius) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const lengthSq = dx * dx + dy * dy;
    if (lengthSq < 36 ** 2) return false;
    return segDistSq(a, b, target) <= radius * radius;
  }

  function randomStream(seed) {
    return () => {
      let v = seed = (seed + 0x6d2b79f5) | 0;
      v = Math.imul(v ^ (v >>> 15), v | 1);
      v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
      return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createMember(heroId, x, y) {
    return {
      heroId, x, y, r: 15, angle: 0, facing: 1, moving: false,
      timer: 0.2, weaponLv: 1, blades: [], rotation: 0,
      cast: 0, actTimer: 0, targetX: null, targetY: null,
      aim: 0, casts: 0, damage: 0, kills: 0, nextDrain: 0
    };
  }

  class Battle {
    static WORLD = WORLD;
    static ZONES = ZONES;
    static HEROES = HEROES;
    static FORMATIONS = FORMATIONS;
    static RELICS = RELICS;
    static SHRINE_PACTS = SHRINE_PACTS;
    static ALTAR_SECONDS = 26;
    static RESCUE_SECONDS = 21;
    static SHIELD_SECONDS = 7.5;
    static BELL_INTERVAL = 60;
    static LAST_BELL = 9;
    // 「やさしい」で受けるダメージの割合と、立ち上がったときにもどるHPの割合。
    static EASY_DAMAGE = 0.5;
    static EASY_RISE = 0.6;

    constructor(heroId = 0, seed = Math.floor(Math.random() * 4294967296)) {
      if (!Number.isInteger(heroId) || !HEROES[heroId]) throw new RangeError('出撃するヒロインを選んでください');
      this.heroId = heroId;
      this.seed = seed;
      this.random = randomStream(seed);
      this.state = 'playing';
      this.settled = 0;
      this.time = this.ticks = this.accumulator = 0;
      this.kills = this.bursts = this.charge = 0;
      this.level = 1;
      this.xp = 0;
      this.nextXp = 36;
      this.combo = 0;
      this.comboTimer = 0;
      this.maxCombo = 0;

      // Shared squad vitals
      this.maxHp = HEROES[heroId].hp + 20;
      this.hp = this.maxHp;
      this.invuln = 0;
      this.aegisReady = false;
      this.aegisTimer = 0;

      this.squad = [createMember(heroId, 0, 0)];
      this.leaderIndex = 0;
      this.formation = 'trail';
      this.trail = [{ x: 0, y: 0 }];
      this.links = [];
      this.switchLock = 0;
      this.watchCooldown = 0;
      this.ranks = [];
      this.damageTaken = this.healing = this.teamDamage = this.hitsTaken = 0;
      this.bell = 0;
      this.keys = 0;
      this.guardians = 0;
      this.altarBonuses = new Set();
      this.escort = null;
      this.songs = 0;
      this.lastNote = '';
      this.nextRaid = 35;
      this.nextVolley = 52;
      this.lastRaid = '';
      this.trackId = null;
      this.trackAltar = null;
      this.firstRescueTime = null;
      this.bossStarted = null;
      this.focus = null;

      // Active skills & temporary buffs
      this.dashCooldown = 0;
      this.dashTime = 0;
      this.dashVx = 0;
      this.dashVy = 0;
      this.overdrive = 0;
      this.watchBuff = 0;
      this.frenzyTimer = 0;
      this.bloodBonus = 0;
      this.autoBurst = false;
      this.easy = false; // 途中で切りかえてもいい
      this.falls = 0;
      this.moveDist = 0;
      this.chaliceKills = 0;
      this.regenTimer = 0;

      // Relics & UI modals
      this.relics = {};
      for (const r of RELICS) this.relics[r.id] = 0;
      this.choices = [];
      this.choiceSource = 'level';
      this.activeShrine = null;
      this.lastRescue = null;
      this.lastAwaken = null;
      this.lastMiniboss = '';

      // World objects & combat entities
      this.enemies = [];
      this.shots = [];
      this.gems = [];
      this.effects = [];
      this.events = [];
      this.braziers = [];
      this.chests = [];
      this.altars = [];
      this.rescues = [];
      this.shrines = [];
      this.boss = null;
      this.altarsCleared = 0;
      this.minibossIndex = 0;
      this.nextId = 1;
      this.spawnBudget = 0;
      this.nextTrap = 9;
      this.zone = ZONES[0];

      this._buildWorld();
      this._updateLinks();
      for (let i = 0; i < 7; i++) {
        const a = i * TAU / 7;
        this._spawn('bat', Math.cos(a) * 440, Math.sin(a) * 320);
      }
    }

    get player() { return this.squad[this.leaderIndex]; }
    get partner() { return this.squad.find(m => m !== this.player) || null; }
    get capacity() { return Math.min(5, 2 + Math.floor((this.bell + 2) / 3)); }
    get canRescue() { return !this.boss && this.squad.length < this.capacity; }
    get nextBell() { return this.bell < Battle.LAST_BELL ? (this.bell + 1) * Battle.BELL_INTERVAL - this.time : 0; }
    get nextEvent() {
      return ['仲間の枠＋1', '青い小鳥', '鍵番'][this.bell % 3];
    }
    // 錠前は大きくて、ひとりの力では回らない。
    get canSeal() { return !this.boss && this.keys > 0 && this.squad.length > 1; }
    get guard() { return this.enemies.find(e => e.type === 'miniboss' && e.hp > 0); }
    get pressure() { return Math.min(1, this.time / (Battle.LAST_BELL * Battle.BELL_INTERVAL)); }
    get leaderHero() { return HEROES[this.player.heroId]; }
    get dashMax() {
      let cd = 2.7;
      if (this.player.heroId === 1) cd *= 0.84;
      cd *= Math.max(0.55, 1 - this.relics.boots * 0.12);
      return cd;
    }
    get speed() {
      const base = this.leaderHero.speed;
      const form = FORMATIONS[this.formation].speedMul;
      const mimiAura = this.player.heroId === 4 ? 1.16 : 1;
      const compass = 1 + this.relics.compass * 0.07;
      const od = this.overdrive > 0 ? 1.15 : 1;
      return base * form * mimiAura * compass * od;
    }
    get haste() {
      const form = FORMATIONS[this.formation].hasteMul;
      const roseAura = this.player.heroId === 1 ? 1.12 : 1;
      const watch = this.watchBuff > 0 ? 1.30 + (this.relics.watch - 1) * 0.12 : 1;
      const od = this.overdrive > 0 ? 1.3 : 1;
      return form * roseAura * watch * od * (this.altarBonuses.has('haste') ? 1.08 : 1);
    }
    get power() {
      const fionaAura = this.player.heroId === 6 ? 1.15 : 1;
      const missingRatio = Math.max(0, 1 - this.hp / Math.max(1, this.maxHp));
      const rose = this.relics.rose * 0.09 + (this.relics.rose > 0 ? missingRatio * 0.30 : 0);
      const book = this.relics.grimoire * 0.03 * (this.squad.length - 1);
      const lulu = this.player.heroId === 7 && missingRatio >= 0.5 ? 0.18 : 0;
      const altar = this.altarBonuses.has('power') ? 0.12 : 0;
      return fionaAura * (1 + rose + book + this.bloodBonus + lulu + altar) * (this.overdrive > 0 ? 1.2 : 1);
    }
    get rangeMul() {
      const tsubakiAura = this.player.heroId === 5 ? 1.15 : 1;
      const form = FORMATIONS[this.formation].rangeMul;
      const grimoire = 1 + this.relics.grimoire * 0.02 * (this.squad.length - 1);
      return tsubakiAura * form * grimoire;
    }
    get critChance() {
      return 0.08 + (this.player.heroId === 3 ? 0.14 : 0) + this.relics.baton * 0.08;
    }
    get pickupRadius() {
      return 145 * (this.player.heroId === 4 ? 1.55 : 1) * (1 + this.relics.compass * 0.25);
    }
    get currentZone() {
      const p = this.player;
      let best = ZONES[0], bestD = sqDist(p, ZONES[0]);
      for (let i = 1; i < ZONES.length; i++) {
        const d = sqDist(p, ZONES[i]);
        if (d < bestD) { best = ZONES[i]; bestD = d; }
      }
      return best;
    }

    _buildWorld() {
      // Any three of the four regions hold altars. The fourth always has other reasons to visit.
      const outer = ZONES.slice(1);
      for (let i = outer.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [outer[i], outer[j]] = [outer[j], outer[i]];
      }
      const altarSpots = [
        { x: outer[0].x + (this.random() - 0.5) * 200, y: outer[0].y + (this.random() - 0.5) * 160, zone: outer[0] },
        { x: outer[1].x + (this.random() - 0.5) * 200, y: outer[1].y + (this.random() - 0.5) * 160, zone: outer[1] },
        { x: outer[2].x + (this.random() - 0.5) * 200, y: outer[2].y + (this.random() - 0.5) * 160, zone: outer[2] }
      ];
      const altarTypes = ['power', 'haste', 'heart'];
      this.altars = altarSpots.map((s, i) => ({
        id: i + 1, x: limit(s.x, WORLD.x - 240), y: limit(s.y, WORLD.y - 220), r: 164, nextStrike: 0, wave: 0,
        reward: ['威力 +12%', '攻速 +8%', '最大HP +28'][i],
        type: altarTypes[i], zoneName: s.zone.name, progress: 0, active: false, done: false, woken: false
      }));

      // All eight allies can be found every run. The player chooses whom to free first.
      const pool = HEROES.map(h => h.id).filter(id => id !== this.heroId);
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      const rescueSpots = [
        [-420, -305], [420, 305], [-435, 495], [435, -495],
        [-1450, -990], [1450, -990], [-1450, 990], [1450, 990]
      ];
      this.rescues = rescueSpots.map(([x, y], i) => ({
        id: i + 1, heroId: pool[i], x, y, r: 142, progress: 0, active: false,
        done: false, woken: false, chains: 0, nextStrike: 0, guard: null, hurtUntil: 0,
        lastInside: -1, startedAt: null, secondsInside: 0
      }));

      // 3 Contract Shrines at scenic crossroads
      const shrineCoords = [
        [0, -760], [-820, 40], [820, 40], [0, 760]
      ];
      for (let i = shrineCoords.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [shrineCoords[i], shrineCoords[j]] = [shrineCoords[j], shrineCoords[i]];
      }
      this.shrines = shrineCoords.slice(0, 3).map(([x, y], i) => ({
        id: i + 1, x: x + (this.random() - 0.5) * 120, y: y + (this.random() - 0.5) * 120, r: 44, used: false
      }));

      // 28 destructible braziers / crimson crystals scattered across the estate
      for (let i = 0; i < 28; i++) {
        const x = (this.random() * 2 - 1) * (WORLD.x - 160);
        const y = (this.random() * 2 - 1) * (WORLD.y - 160);
        if (Math.hypot(x, y) < 220) continue;
        this.braziers.push({
          id: this.nextId++, x, y, r: 22, hp: 35, maxHp: 35,
          kind: i % 3 === 0 ? 'crystal' : 'brazier', flash: 0
        });
      }
    }

    // 絆ランクのぶんだけ、HPと攻撃力が上がる。あとから助けた人のぶんは、加わったときに足す。
    applyBonds(bondRanks = []) {
      this.ranks = bondRanks.slice();
      this._applyRank(this.heroId);
    }

    _applyRank(id) {
      const rank = Math.max(1, Math.min(5, this.ranks[id] || 1));
      this.maxHp += (rank - 1) * 3;
      this.hp += (rank - 1) * 3;
      this.bloodBonus += (rank - 1) * 0.008;
    }

    setFormation(mode) {
      if (!FORMATIONS[mode] || this.formation === mode || this.state !== 'playing') return false;
      this.formation = mode;
      if (this.relics.watch > 0 && !this.watchCooldown) {
        this.watchBuff = 4;
        this.watchCooldown = 12;
        this._effect('seal', this.player, 90, 0.45, { color: '#ffdc75' });
      }
      this._sound('select');
      this._effect('swap', this.player, 68, 0.32, { color: this.leaderHero.color });
      return true;
    }

    cycleFormation() {
      const order = ['trail', 'spread', 'vanguard'];
      return this.setFormation(order[(order.indexOf(this.formation) + 1) % order.length]);
    }

    switchLeader(index) {
      if (this.state !== 'playing' || this.squad.length < 2 || this.switchLock > 0) return false;
      const next = Number.isInteger(index) ? index : (this.leaderIndex + 1) % this.squad.length;
      if (next < 0 || next >= this.squad.length || next === this.leaderIndex) return false;
      const prev = this.player;
      this.leaderIndex = next;
      const cur = this.player;
      // Switch places, retaining the same camera position and any existing damage cooldown.
      const tx = prev.x, ty = prev.y;
      prev.x = cur.x; prev.y = cur.y;
      cur.x = tx; cur.y = ty;
      cur.angle = prev.angle;
      cur.facing = prev.facing;
      this.switchLock = 1.2;
      this._updateLinks();
      this._sound('swap');
      this._effect('swap', cur, 66, 0.38, { color: HEROES[cur.heroId].color });
      return true;
    }

    dash(dx = 0, dy = 0) {
      if (this.state !== 'playing' || this.dashCooldown > 0) return false;
      const p = this.player;
      const len = Math.hypot(dx, dy);
      const a = len > 0.1 ? Math.atan2(dy, dx) : p.angle;
      this.dashVx = Math.cos(a) * 840;
      this.dashVy = Math.sin(a) * 840;
      this.dashTime = 0.18;
      this.dashCooldown = this.dashMax;
      this.invuln = Math.max(this.invuln, 0.38);
      this.dashCut = false;
      this._sound('swap');
      this._effect('dash', p, 52, 0.34, { color: this.leaderHero.color, angle: a });

      // Dash vacuums nearby gems & hearts for snappy feel
      for (const g of this.gems) {
        if (sqDist(p, g) <= 290 ** 2) g.pulled = true;
      }
      // Moonshadow Boots relic leaves exploding lightning clones!
      if (this.relics.boots > 0) {
        const dmg = 55 + this.relics.boots * 32;
        this._effect('spark', p, 95, 0.35, { color: '#6be4ff' });
        this._area(p, 95, dmg, 26, null, null);
        this._sound('lightning');
      }
      return true;
    }

    burst() {
      if (this.state !== 'playing' || this.charge < 1 - 1e-9) return false;
      this.charge = 0;
      this.bursts++;
      this.invuln = Math.max(this.invuln, 1.25);
      this.overdrive = 5 + this.relics.rosary;
      const p = this.player;
      this._sound('burst');
      const radius = 640 * (1 + this.relics.rosary * 0.2);
      this._effect('burst', p, radius, 0.72);
      this.shots = this.shots.filter(s => s.type !== 'enemy');
      for (const g of this.gems) {
        if (sqDist(p, g) <= 650 ** 2) g.pulled = true;
      }
      this._area(p, radius, (145 + this.level * 8) * (1 + this.relics.rosary * 0.14), 70, null, null);
      for (const b of this.braziers) {
        if (b.hp > 0 && sqDist(p, b) <= radius ** 2) this._hitBrazier(b, 999);
      }
      return true;
    }

    step(seconds, dx = 0, dy = 0) {
      if (this.state !== 'playing' || !Number.isFinite(seconds) || seconds <= 0) return;
      const length = Math.max(1, Math.hypot(dx, dy));
      this.accumulator += seconds * HZ;
      while (this.accumulator >= 1 - 1e-9 && this.state === 'playing') {
        this.accumulator -= 1;
        this._tick(dx / length, dy / length);
      }
      if (this.state !== 'playing') this.accumulator = 0;
    }

    // 決着のあと、最後の演出だけを動かす。時間と記録は、止まったまま。
    settle(seconds) {
      const { boss } = this;
      if (this.state === 'won' && !this.settled) {
        for (const e of this.enemies) if (e !== boss) this._effect('death', e, e.r * 1.4, 0.45);
        this.effects = this.effects.filter(fx => fx.type !== 'warning');
        this.enemies = [boss];
        this.shots = [];
        boss.flash = 1;
        this._effect('seal', boss, 300, 0.8, { color: '#ff6f9c' });
      } else if (this.state === 'won' && this.enemies.length && this.settled > 0.45) {
        this.enemies = [];
        this._effect('blast', boss, 250, 0.7, { color: '#ff8fb4' });
        this._effect('seal', boss, 520, 1.05, { color: '#ffd98a' });
      }
      this.settled += Math.max(seconds, DT);
      for (const fx of this.effects) fx.life = Math.max(0, fx.life - seconds);
      this.effects = this.effects.filter(fx => fx.life > 0);
    }

    _tick(dx, dy) {
      this.time = ++this.ticks / HZ;
      this.invuln = countdown(this.invuln);
      this.dashCooldown = countdown(this.dashCooldown);
      this.overdrive = countdown(this.overdrive);
      this.watchBuff = countdown(this.watchBuff);
      this.watchCooldown = countdown(this.watchCooldown);
      this.switchLock = countdown(this.switchLock);
      this.frenzyTimer = countdown(this.frenzyTimer);

      if (this.comboTimer > 0) {
        this.comboTimer = countdown(this.comboTimer);
        if (!this.comboTimer) this.combo = 0;
      }

      // Passive Aegis Shield recharge
      if (this.relics.aegis > 0 && !this.aegisReady) {
        this.aegisTimer -= DT;
        if (this.aegisTimer <= 0) {
          this.aegisReady = true;
          this.aegisTimer = this.relics.aegis === 1 ? 36 : 24;
        }
      }

      // Serena leader passive gentle HP regen
      if (this.player.heroId === 2 && this.hp < this.maxHp) {
        this.regenTimer += DT;
        if (this.regenTimer >= 10) {
          this.regenTimer = 0;
          this._heal(2, true);
        }
      }

      // Move leader (either dash impulse or smooth directional movement)
      const p = this.player;
      const ox = p.x, oy = p.y;
      if (this.dashTime > 0) {
        this.dashTime = countdown(this.dashTime);
        p.x = limit(p.x + this.dashVx * DT, WORLD.x - 36);
        p.y = limit(p.y + this.dashVy * DT, WORLD.y - 36);
        p.moving = true;
        if (this.ticks % 2 === 0) {
          this._effect('ghost', p, 36, 0.22, { heroId: p.heroId, facing: p.facing, color: this.leaderHero.color });
        }
        if (this.relics.boots > 0 && this.ticks % 4 === 0) {
          this._effect('spark', p, 68, 0.25, { color: '#6be4ff' });
          this._area(p, 68, 36 + this.relics.boots * 18, 12, null, null);
        }
      } else {
        const sp = this.speed;
        p.x = limit(p.x + sp * dx * DT, WORLD.x - 36);
        p.y = limit(p.y + sp * dy * DT, WORLD.y - 36);
        p.moving = !!(dx || dy);
        if (p.moving) {
          p.angle = Math.atan2(dy, dx);
          if (dx) p.facing = Math.sign(dx);
        }
      }

      const moved = Math.hypot(p.x - ox, p.y - oy);
      if (moved > 0.5) {
        this.moveDist += moved;
        if (this.trail.length === 0 || sqDist(this.trail[0], p) >= 18 ** 2) {
          this.trail.unshift({ x: p.x, y: p.y });
          if (this.trail.length > 90) this.trail.pop();
        }
        // Foxbell relic fires homing foxfires as you move!
        if (this.relics.foxbell > 0 && this.moveDist >= 560 - this.relics.foxbell * 40) {
          this.moveDist = 0;
          const t = this._nearest(p, 520);
          if (t) {
            const count = 1 + this.relics.foxbell;
            const baseA = direction(p, t);
            for (let i = 0; i < count; i++) {
              const spread = (i - (count - 1) / 2) * 0.26;
              this._fire(p, baseA + spread, 420, 10, 'fire', '#58e4ff', t, 22 + this.relics.foxbell * 6, 1, { heroId: null });
            }
          }
        }
      }

      this.zone = this.currentZone;
      this._moveFollowers();
      this._updateLinks();
      this._ageEffects();
      if (this.state !== 'playing') return;

      this._clock();
      this._worldObjects();
      if (this.state !== 'playing') return;

      this._waves();
      this._threadDamage();
      for (const m of this.squad) this._attack(m);
      this._projectiles();
      this._gems();
      if (this.state !== 'playing') return;
      this._pursue();
      this.enemies = this.enemies.filter(e => e.hp > 0);
      this.braziers = this.braziers.filter(b => b.hp > 0);

      if (this.autoBurst && this.charge >= 1 - 1e-9 && this.state === 'playing') {
        this.burst();
      }
    }

    _moveFollowers() {
      const p = this.player;
      const others = this.squad.filter((_, i) => i !== this.leaderIndex);
      if (!others.length) return;

      // Determine anchor center for 'spread' formation: snap around nearby active Altar, Rescue, or Shielded Boss!
      let spreadCenter = p;
      let spreadRadius = 158;
      if (this.formation === 'spread') {
        let focus = null, best = 360 ** 2;
        if (this.boss && this.boss.shield > 0 && sqDist(p, this.boss) < 420 ** 2) {
          focus = this.boss;
          spreadRadius = 148;
        } else {
          for (const a of this.altars) {
            if (this.canSeal && !a.done && sqDist(p, a) < best) { focus = a; best = sqDist(p, a); spreadRadius = 128; }
          }
          for (const r of this.rescues) {
            if (this.canRescue && !r.done && sqDist(p, r) < best) { focus = r; best = sqDist(p, r); spreadRadius = 115; }
          }
        }
        if (focus) spreadCenter = focus;
      }

      const followSpeed = this.speed * 1.58;
      const isMelee = id => id === 0 || id === 2 || id === 7;
      // Assign frontliners to inner/forward slots first so melee allies fight right in view.
      const sorted = this.formation === 'spread'
        ? others
        : [...others].sort((a, b) => Number(isMelee(b.heroId)) - Number(isMelee(a.heroId)));

      sorted.forEach((m, idx) => {
        let tx = p.x, ty = p.y;
        const melee = isMelee(m.heroId);
        if (this.formation === 'trail') {
          // Side-by-side escort wings flanking the leader in full view instead of trailing behind.
          const side = idx % 2 === 0 ? 1 : -1;
          const tier = Math.floor(idx / 2);
          const wingAngle = p.angle + side * (tier === 0 ? (melee ? 1.02 : 1.28) : (melee ? 1.38 : 1.58));
          const wingDist = tier === 0 ? 106 : 176;
          tx = p.x + Math.cos(wingAngle) * wingDist;
          ty = p.y + Math.sin(wingAngle) * wingDist;
        } else if (this.formation === 'spread') {
          if (spreadCenter !== p) {
            // Fan out opposite the leader across the objective so tether lines slice straight through!
            const opp = direction(p, spreadCenter);
            const fan = others.length === 1 ? 0 : ((idx / (others.length - 1)) - 0.5) * (others.length === 4 ? 1.56 : 1.48);
            tx = spreadCenter.x + Math.cos(opp + fan) * spreadRadius;
            ty = spreadCenter.y + Math.sin(opp + fan) * spreadRadius;
          } else {
            const a = p.angle + (idx + 0.5) * TAU / others.length + Math.sin(this.time * 0.45) * 0.28;
            tx = p.x + Math.cos(a) * spreadRadius;
            ty = p.y + Math.sin(a) * spreadRadius;
          }
        } else {
          // Vanguard: forward V-spearhead charging AHEAD of the leader into the frontline.
          const side = idx % 2 === 0 ? 1 : -1;
          const rank = Math.floor(idx / 2) + 1;
          const frontA = p.angle + side * (rank === 1 ? 0.52 : 0.88);
          const frontD = rank === 1 ? 94 : 150;
          tx = p.x + Math.cos(frontA) * frontD;
          ty = p.y + Math.sin(frontA) * frontD;
        }

        // Autonomous role micro-engagement when not locked onto a Spread objective.
        if (!(this.formation === 'spread' && spreadCenter !== p)) {
          const anchor = { x: tx, y: ty };
          const foe = this._nearest(anchor, melee ? 210 : 170);
          if (foe && !foe.kind) {
            const fd = dist(anchor, foe);
            if (melee && fd > 36) {
              const lunge = Math.min(fd - 32, this.formation === 'vanguard' ? 68 : 58);
              const fa = direction(anchor, foe);
              tx += Math.cos(fa) * lunge;
              ty += Math.sin(fa) * lunge;
            } else if (!melee && fd < 72) {
              const fa = direction(foe, anchor);
              tx += Math.cos(fa) * 32;
              ty += Math.sin(fa) * 32;
            }
            // Keep leash reasonable so allies stay visibly connected to the leader.
            const fromP = dist(p, { x: tx, y: ty });
            if (fromP > 225) {
              const la = direction(p, { x: tx, y: ty });
              tx = p.x + Math.cos(la) * 225;
              ty = p.y + Math.sin(la) * 225;
            }
          }
        }

        tx = limit(tx, WORLD.x - 36);
        ty = limit(ty, WORLD.y - 36);
        const dx = tx - m.x, dy = ty - m.y;
        const d = Math.hypot(dx, dy);
        if (d > 4) {
          const speed = d > 280 ? this.speed * 2.4 : followSpeed;
          const stepD = Math.min(d, speed * DT);
          m.x += (dx / d) * stepD;
          m.y += (dy / d) * stepD;
          m.moving = d > 14;
          if (Math.abs(dx) > 2) m.facing = Math.sign(dx);
          m.angle = Math.atan2(dy, dx);
        } else {
          m.moving = false;
        }
      });

      // Keep faces and weapons apart on sharp turns. Only followers yield, never the player.
      for (let i = 0; i < others.length; i++) {
        const m = others[i];
        for (let j = -1; j < i; j++) {
          const other = j < 0 ? p : others[j];
          const dx = m.x - other.x, dy = m.y - other.y;
          const d = Math.hypot(dx, dy);
          const gap = j < 0 ? 68 : 61;
          if (d >= gap) continue;
          const a = d < 0.1 ? TAU * i / others.length : Math.atan2(dy, dx);
          const push = Math.min(gap - d, 9);
          const x = Math.cos(a) * push, y = Math.sin(a) * push;
          if (j >= 0) {
            other.x = limit(other.x - x * .5, WORLD.x - 36);
            other.y = limit(other.y - y * .5, WORLD.y - 36);
          }
          m.x = limit(m.x + x * (j < 0 ? 1 : .5), WORLD.x - 36);
          m.y = limit(m.y + y * (j < 0 ? 1 : .5), WORLD.y - 36);
        }
      }
    }

    _updateLinks() {
      // Ordered chain starting from leader so tether connects smoothly through the squad.
      const ordered = [this.player, ...this.squad.filter((_, i) => i !== this.leaderIndex)];
      this.links = [];
      for (let i = 0; i < ordered.length - 1; i++) {
        this.links.push([ordered[i], ordered[i + 1]]);
      }
      if (ordered.length >= 3 && this.formation === 'spread') {
        this.links.push([ordered[ordered.length - 1], ordered[0]]);
      }
    }

    _isThreaded(target, radius, allowEnclose = false) {
      for (const [a, b] of this.links) {
        if (threaded(a, b, target, radius)) return true;
      }
      if (!allowEnclose || this.formation !== 'spread' || this.links.length < 3) return false;
      // In Spread formation, enclosing an objective inside the closed light-thread polygon also counts.
      let inside = false;
      for (const [a, b] of this.links) {
        if ((a.y > target.y) !== (b.y > target.y) &&
            target.x < (b.x - a.x) * (target.y - a.y) / (b.y - a.y) + a.x) {
          inside = !inside;
        }
      }
      return inside;
    }

    _sound(name) {
      if (!this.events.includes(name)) this.events.push(name);
    }

    _effect(type, at, r, duration, extra = {}) {
      if (this.effects.length > 140 && type === 'damage') return;
      const fx = { type, x: at.x, y: at.y, r, life: duration, duration, ...extra };
      this.effects.push(fx);
      return fx;
    }

    _ageEffects() {
      for (const fx of this.effects) {
        fx.life = countdown(fx.life);
        if (!fx.life && fx.type === 'warning' && !fx.cancelled) {
          this._effect('blast', fx, fx.r, 0.32);
          if (Number.isFinite(fx.volley)) {
            for (let i = -1; i <= 1; i++) this._fire(fx, fx.volley + i * 0.24, 195, 9);
          }
          if (sqDist(this.player, fx) < (fx.r + this.player.r) ** 2) this._hurt(fx.damage || 18);
        }
        if ((fx.type === 'charm' || fx.type === 'firezone') && fx.life <= fx.nextPulse) {
          fx.nextPulse -= fx.pulseGap || 0.3;
          this._area(fx, fx.r, fx.damage || WEAPONS.charm.damage, fx.type === 'charm' ? 3 : 0, fx.chill ? 'chill' : fx.type === 'firezone' ? 'burn' : null);
          if (fx.healOnPulse && this.hp < this.maxHp && this.time >= (this.nextBlessing || 0)) {
            this._heal(2, true);
            this.nextBlessing = this.time + 15;
          }
        }
      }
      this.effects = this.effects.filter(fx => fx.life > 0 && !fx.cancelled);
    }

    // Three cycles of a new ally slot, a roaming songbird, and a keeper with a lock key.
    _clock() {
      if (this.boss) return;
      if (this.bell < Battle.LAST_BELL && this.ticks >= (this.bell + 1) * Battle.BELL_INTERVAL * HZ) {
        this.bell++;
        this._sound('bell');
        if (this.bell % 3 === 2) this._startSong();
        if (this.bell % 3 === 0) {
          const mb = MINIBOSS_NAMES[this.minibossIndex++];
          const a = direction(this.player, { x: 0, y: 0 }) + this.random() - 0.5;
          const point = offset(this.player, a, 385);
          this._spawn('miniboss', point.x, point.y, false, {
            name: mb.name, sprite: mb.sprite, color: mb.color,
            keeper: this.minibossIndex, shotTimer: 1.8
          });
          this.lastMiniboss = mb.name;
          this._sound('miniboss');
        }
      }
      if (!this.escort) return;
      const song = this.escort;
      if (this.time >= song.until) {
        this.escort = null;
        this._sound('flew');
      } else if (sqDist(this.player, song) <= 66 ** 2) {
        this._effect('seal', song, 140, 0.55, { color: '#8efee9' });
        this._area(song, 220, 150, 88, 'chill');
        this.charge = Math.min(1, this.charge + 0.08);
        song.notes++;
        if (song.notes === 3) {
          this.songs++;
          this._heal(24);
          this._sound('song');
          this.chests.push({ id: this.nextId++, x: song.x, y: song.y, r: 26, rare: true });
          this.escort = null;
        } else {
          Object.assign(song, song.path[song.notes]);
          this._ring(song, 245, ['ghost', 'bat', 'wolf', 'bat', 'ghost', 'bat']);
          this._sound('note');
        }
      }
    }

    _startSong() {
      // A different quadrant for each stop. Distance alone takes ~17s of a 46s chase.
      const p = this.player, dx = p.x < 0 ? 1 : -1, dy = p.y < 0 ? 1 : -1;
      const path = [
        { x: 740 * dx, y: -960 * dy },
        { x: 1090 * dx, y: 355 * dy },
        { x: -710 * dx, y: 900 * dy }
      ];
      if (Math.abs(p.y) > Math.abs(p.x)) {
        for (const pos of path) [pos.x, pos.y] = [pos.y, pos.x];
      }
      this.escort = { path, ...path[0], notes: 0, until: this.time + 46 };
      this._sound('bird');
    }

    _ring(at, radius, types) {
      const start = this.random() * TAU;
      for (let i = 0; i < types.length; i++) {
        const pt = offset(at, start + i * TAU / types.length, radius);
        pt.x = limit(pt.x, WORLD.x - 40);
        pt.y = limit(pt.y, WORLD.y - 40);
        if (sqDist(this.player, pt) > 155 ** 2 && this.enemies.length < 84) this._spawn(types[i], pt.x, pt.y);
      }
    }

    _rescue(r) {
      const inside = this.canRescue && sqDist(this.player, r) <= r.r ** 2;
      r.active = inside;
      if (!inside) {
        // Dodging is safe for a moment. A broken chain is permanent even on a full retreat.
        if (r.woken && this.time - r.lastInside > 1.6 && !r.done) {
          r.progress = Math.max(r.chains / 3, r.progress - DT * 0.026);
        }
        return;
      }
      this.focus = r;
      r.lastInside = this.time;
      r.secondsInside += DT;
      if (!r.woken) {
        r.woken = true;
        r.startedAt = this.time;
        r.nextStrike = this.time + 2;
        this._ring(r, 328, ['bat', 'ghost', 'bat', 'bat']);
        this._sound('rescueStart');
      }
      if (this.time >= r.nextStrike) {
        this._effect('warning', this.player, 62, 1.12, { damage: 14 + this.minibossIndex * 3 });
        r.nextStrike = this.time + 5.3 - this.pressure * 1.5;
      }
      if (r.hurtUntil > this.time) return;
      const linked = this._isThreaded(r, 48, true);
      const rate = (linked ? 1.12 : 1) * (this.player.heroId === 5 ? 1.10 : 1);
      const seconds = Battle.RESCUE_SECONDS + (this.squad.length - 1) * 2;
      const locked = r.guard?.hp > 0;
      r.progress = Math.min(locked ? 0.92 : 1, r.progress + DT * rate / seconds);
      if (r.progress >= (r.chains + 1) / 3 - 1e-9 && r.chains < 2) {
        r.chains++;
        this._sound('chain');
        this._effect('seal', r, r.r, 0.42, { color: '#ffc783' });
        if (r.chains === 1) {
          this._ring(r, 340, ['wolf', 'bat', 'bat', 'ghost', 'bat']);
        } else {
          // The jailer stays marked after retreat, so leaving the circle cannot reroll the fight.
          const spawn = offset(r, direction(this.player, r), 200);
          const hp = 285 + 480 * (this.squad.length - 1) + Math.round(this.pressure * 1550);
          r.guard = this._spawn('knight', spawn.x, spawn.y, true,
            { jailer: true, hp, maxHp: hp, speed: 91, name: '鎖の番兵', shotTimer: 2.1 });
          this._sound('jailer');
        }
      }
      if (r.progress < 1 - 1e-9 || locked) return;
      r.progress = 1;
      r.chains = 3;
      r.done = true;
      r.active = false;
      this.focus = null;
      const h = HEROES[r.heroId];
      this.firstRescueTime ??= this.time;
      const member = createMember(h.id, r.x, r.y);
      if (this.bell >= 6) member.weaponLv = 2;
      this.squad.push(member);
      this._applyRank(h.id);
      this.maxHp += 22;
      this._heal(35);
      this.charge = Math.min(1, this.charge + 0.18);
      this.lastRescue = { heroId: h.id, name: h.name, line: h.joinLine, color: h.color };
      this._effect('seal', r, 178, 0.72, { color: h.color });
      this._area(r, 255, 155, 65, null, null);
      this._sound('rescue');
      this._updateLinks();
    }

    _cleanse(a) {
      a.active = this.canSeal && sqDist(this.player, a) <= a.r ** 2;
      if (!a.active) return;
      this.focus = a;
      if (!a.woken) {
        a.woken = true;
        a.nextStrike = this.time + 1;
        this._ring(a, 358, ['knight', 'ghost', 'wolf', 'bat', 'ghost', 'wolf', 'bat', 'bat']);
        this._sound('altarStart');
      }
      if (this.time >= a.nextStrike) {
        a.wave++;
        const rot = a.wave * 1.18;
        if (a.type === 'power') {
          // A rotating line through the altar.
          for (let i = -2; i <= 2; i++) this._effect('warning', offset(a, rot, i * 78), 49, 1.3, { damage: 22 });
        } else if (a.type === 'haste') {
          for (let i = 0; i < 3; i++) {
            const pt = offset(a, rot + i * TAU / 3, 265);
            this._effect('warning', pt, 43, 1, { damage: 18, volley: direction(pt, a) });
          }
        } else {
          // Alternates a large central strike with an outer wall, asking for a step back in.
          if (a.wave % 2) this._effect('warning', a, 98, 1.32, { damage: 20 });
          else for (let i = 0; i < 8; i++) this._effect('warning', offset(a, i * TAU / 8, 156), 58, 1.25, { damage: 20 });
        }
        a.nextStrike = this.time + 3.4;
      }
      const linked = this._isThreaded(a, 68, true);
      const rate = (linked ? 1.32 : 1) * (this.player.heroId === 5 ? 1.1 : 1);
      a.progress = Math.min(1, a.progress + DT * rate / Battle.ALTAR_SECONDS);
      if (a.progress < 1 - 1e-9) return;
      a.progress = 1;
      a.done = true;
      a.active = false;
      this.keys--;
      this.focus = null;
      this.altarsCleared++;
      this.altarBonuses.add(a.type);
      if (this.trackAltar === a.id) this.trackAltar = null;
      this.lastAltar = a;
      if (a.type === 'heart') this.maxHp += 28;
      this._heal(a.type === 'heart' ? 52 : 24);
      this.charge = Math.min(1, this.charge + 0.22);
      this._effect('seal', a, 225, 0.78, { color: '#ff4b72' });
      this._area(a, 300, 260, 90);
      this._sound('seal');
      this.chests.push({ id: this.nextId++, x: a.x + 58, y: a.y + 48, r: 26, rare: true });
      if (this.altarsCleared === 3) this._summonBoss();
    }

    _worldObjects() {
      const p = this.player;
      this.focus = null;
      if (!this.boss) {
        for (const r of this.rescues) if (!r.done) this._rescue(r);
        for (const a of this.altars) if (!a.done) this._cleanse(a);
      }

      // Pick up a chest only on physical contact, including the one left at the final altar.
      for (let i = this.chests.length - 1; i >= 0; i--) {
        const c = this.chests[i];
        if (sqDist(p, c) <= (p.r + c.r + 14) ** 2) {
          this.chests.splice(i, 1);
          this._heal(8, true);
          this._effect('seal', c, 105, 0.55, { color: '#ffdf78' });
          this._openChoices('chest');
          return;
        }
      }

      // 4. Contract Shrines (Risk / Reward pacts)
      for (const s of this.shrines) {
        if (s.used) continue;
        if (sqDist(p, s) <= (p.r + s.r) ** 2) {
          this.activeShrine = s;
          this.state = 'shrine';
          this._sound('round');
          return;
        }
      }
    }

    _summonBoss() {
      const p = this.player;
      const a = Math.atan2(-p.y, -p.x);
      const bx = limit(p.x + Math.cos(a) * 330, WORLD.x - 180);
      const by = limit(p.y + Math.sin(a) * 330, WORLD.y - 180);
      this.shots = this.shots.filter(s => s.type !== 'enemy');
      this.effects = this.effects.filter(fx => fx.type !== 'warning');
      this.boss = this._spawn('boss', bx, by);
      Object.assign(this.boss, { name: 'ノクティス', shield: 1, shotTimer: 1.8, phase: 1, moveTimer: 5, pattern: '' });
      this.bossStarted = this.time;
      this._sound('boss');
      this._effect('blast', this.boss, 130, 0.72);
    }

    _cutShield(e, amount) {
      if (e.shield <= 0) return;
      e.shield = Math.max(0, e.shield - amount);
      if (e.shield <= 1e-9) {
        e.shield = 0;
        this._effect('seal', e, 150, 0.7, { color: '#fbd66b' });
        this._sound('break');
      }
    }

    _threadDamage() {
      const width = 10 + this.relics.spindle * 4;
      const dmg = 20 * FORMATIONS[this.formation].threadMul * (1 + this.relics.spindle * 0.3) * (this.player.heroId === 0 ? 1.2 : 1);
      const chargeMul = (this.player.heroId === 3 ? 1.2 : 1) * (1 + this.relics.rosary * 0.25);
      for (const e of this.enemies) {
        e.threaded = this._isThreaded(e, e.r + width, e.shield > 0);
        // A solo runner can still break every seal by dashing through the king.
        if (e.shield > 0 && this.dashTime > 0 && !this.dashCut && sqDist(this.player, e) < (e.r + 28) ** 2) {
          this.dashCut = true;
          this._cutShield(e, 0.23);
          this._effect('spark', e, 82, 0.32, { color: '#fbd66b' });
        }
        if (!e.threaded) continue;
        if (e.shield > 0) {
          this._cutShield(e, DT * (this.formation === 'spread' ? 1.25 : 1) / Battle.SHIELD_SECONDS);
        } else if (e.hp > 0 && e.threadTimer <= this.time) {
          e.threadTimer = this.time + 0.38;
          this._hit(e, dmg, this.player, 4, true, null);
          if (this.relics.spindle > 0) e.burn = Math.max(e.burn, 2.1);
          this.charge = Math.min(1, this.charge + (e === this.boss ? 0.006 : 0.003) * chargeMul);
        }
      }
      for (const b of this.braziers) {
        if (b.hp > 0 && this._isThreaded(b, b.r + width)) this._hitBrazier(b, 40);
      }
    }

    _spawn(type, x, y, elite = false, extra = {}) {
      const template = FOES[type];
      const progressScale = type === 'boss' ? 1 : type === 'miniboss' ? 1 + this.pressure * 3.2 : 1 + this.pressure * 4.7 + this.altarsCleared * 0.6;
      const hp = Math.ceil(template.hp * progressScale * (elite ? 2.8 : 1));
      const p = this.player;
      const enemy = {
        type, x: limit(x, WORLD.x - 24), y: limit(y, WORLD.y - 24),
        hp, maxHp: hp, elite, id: this.nextId++,
        r: template.r * (elite ? 1.32 : 1),
        speed: template.speed * (0.94 + this.random() * 0.12) * (elite ? 1.12 : 1) * (1 + this.pressure * 0.33),
        damage: Math.round(template.damage * (elite ? 1.35 : 1) * (type === 'boss' ? 1 : 1 + this.pressure * 0.55)),
        xp: Math.ceil(template.xp * (elite ? 3 : 1)),
        angle: direction({ x, y }, p), facing: x > p.x ? -1 : 1,
        threaded: false, threadTimer: 0, flash: 0, chill: 0, burn: 0, burnTick: 0,
        iceTimer: 0, shotTimer: 1.2 + this.random(), volley: 0, dash: 0, dashAngle: 0,
        shield: 0, ...extra
      };
      this.enemies.push(enemy);
      return enemy;
    }

    _waves() {
      const p = this.player;
      const frenzy = this.frenzyTimer > 0 ? 1.85 : 1;
      if (!this.boss && this.time >= this.nextTrap) {
        this._effect('warning', p, 60 + this.pressure * 20, 1.19, { damage: 16 + this.pressure * 8 });
        if (this.bell >= 3) {
          const ahead = offset(p, p.angle, 160);
          this._effect('warning', ahead, 60, 1.45, { damage: 19 });
        }
        this.nextTrap += 10.5 - this.pressure * 5;
      }
      if (!this.boss && this.time >= this.nextRaid) {
        const pack = Math.floor(this.time / 60) % 3;
        this.nextRaid += 60;
        this.lastRaid = ['狼のむれ', '亡霊の行列', '鎧の騎士たち'][pack];
        const groups = [
          ['wolf', 'bat', 'wolf', 'bat', 'wolf', 'bat', 'wolf', 'bat'],
          ['ghost', 'ghost', 'bat', 'ghost', 'ghost', 'bat', 'ghost', 'bat'],
          ['knight', 'wolf', 'bat', 'knight', 'wolf', 'bat', 'knight', 'bat']
        ];
        this._ring(p, 395, groups[pack]);
        this._sound('raid');
      }
      // Volley portals are announced before they fire. A dashed gap is always left open.
      if (this.time >= this.nextVolley && !this.boss) {
        const a = this.random() * TAU;
        const n = 3 + Math.floor(this.pressure * 3);
        const gap = Math.floor(this.random() * n);
        for (let i = 0; i < n; i++) {
          if (i === gap) continue;
          const pt = offset(p, a + i * TAU / n, 305);
          this._effect('warning', pt, 42, 1.35, { damage: 18, volley: direction(pt, p) });
        }
        this.nextVolley = this.time + 22 - this.pressure * 10;
        this._sound('volley');
      }
      // Sweep far stragglers that would otherwise exhaust the enemy pool after a long trip.
      if (this.ticks % 60 === 0) {
        this.enemies = this.enemies.filter(e => e.type === 'boss' || e.keeper || e.jailer || sqDist(e, p) < 1250 ** 2);
      }
      const rate = this.boss ? 1.55 + this.boss.phase * 0.32 : 1.4 + this.pressure * 3.7 + this.altarsCleared * 0.28;
      this.spawnBudget += rate * frenzy * DT;
      while (this.spawnBudget >= 1) {
        this.spawnBudget--;
        if (this.enemies.length >= 76) continue;
        const a = this.random() * TAU;
        const d = 515 + this.random() * 160;
        const x = limit(p.x + Math.cos(a) * d, WORLD.x - 30);
        const y = limit(p.y + Math.sin(a) * d, WORLD.y - 30);
        if (sqDist({ x, y }, p) < 295 ** 2) continue;
        const roll = this.random();
        let type = 'bat';
        if (this.time > 65 && roll < (this.boss ? 0.035 : 0.055 + this.pressure * 0.11)) type = 'knight';
        else if (this.time > 24 && roll < (this.boss ? 0.16 : 0.23 + 0.13 * this.pressure)) type = 'wolf';
        else if (roll >= (this.boss ? 0.91 : 0.82)) type = 'ghost';
        const elite = !this.boss && this.time > 35 && this.random() < 0.035 + this.pressure * 0.03;
        this._spawn(type, x, y, elite);
      }
    }

    _pursue() {
      const p = this.player;
      const frenzySpeed = this.frenzyTimer > 0 ? 1.2 : 1;
      for (const e of this.enemies) {
        if (e.hp <= 0 || this.state !== 'playing') continue;
        e.flash = countdown(e.flash);
        e.chill = countdown(e.chill);
        e.iceTimer = countdown(e.iceTimer);
        e.shotTimer = countdown(e.shotTimer);
        if (e.keeper) {
          e.special = countdown(e.special || 0);
          if (!e.special && sqDist(p, e) < 520 ** 2) {
            const start = direction(e, p);
            for (let j = 0; j < 3; j++) {
              const pt = offset(p, start + j * TAU / 3, 270);
              this._effect('warning', pt, 45, 1.3, { damage: 18, volley: direction(pt, p) });
            }
            e.special = 7;
          }
        }
        if (e.burn > 0) {
          e.burn = countdown(e.burn);
          e.burnTick -= DT;
          if (e.burnTick <= 0) {
            e.burnTick = 0.45;
            this._hit(e, 5 + this.relics.spindle * 3, null, 0, true, e.burnBy);
            if (e.hp <= 0) continue;
          }
        }
        const d = dist(p, e);
        let a = direction(e, p);
        let speed = e.speed * frenzySpeed;
        const kind = e.sprite || e.type;
        if (kind === 'knight' && (e.keeper || e.jailer) && !e.shotTimer && d < 475) {
          this._effect('warning', p, e.keeper ? 92 : 54, 1.1, { damage: e.keeper ? 23 : 13 });
          if (e.keeper) for (let i = 0; i < 9; i++) this._fire(e, a + i * TAU / 9, 176, 9);
          e.shotTimer = e.keeper ? 2.9 : 4.2;
        } else if (kind === 'ghost') {
          if (d < 255) speed *= 0.35;
          if (d < 460 && !e.shotTimer) {
            const count = e.keeper ? 7 : e.elite ? 3 : 1;
            if (e.keeper) this._effect('warning', p, 85, 1.28, { damage: 22 });
            for (let i = 0; i < count; i++) {
              this._fire(e, a + (i - (count - 1) / 2) * 0.25, 195, e.type === 'miniboss' ? 10 : 8);
            }
            e.shotTimer = e.keeper ? 2.1 : 3.65;
          }
        } else if (kind === 'wolf') {
          if (d < (e.keeper ? 480 : 265) && !e.shotTimer) {
            e.dash = e.keeper ? 1.3 : 0.94;
            if (e.keeper) for (let i = 0; i < 12; i++) this._fire(e, a + i * TAU / 12, 162, 10);
            e.dashAngle = a;
            e.shotTimer = 2.4;
          }
          if (e.dash > 0) {
            a = e.dashAngle;
            speed = e.dash > (e.keeper ? 0.65 : 0.46) ? 0 : (e.keeper ? 535 : 420);
            e.dash = countdown(e.dash);
          }
        } else if (e === this.boss) {
          speed = e.shield > 0 ? (e.threaded ? 26 : 85) : 95 + e.phase * 12;
          if (d > 460) speed *= 2.2;
          if (!e.shotTimer) this._bossAttack(e, a);
        }
        if (e.chill > 0) speed *= e === this.boss || e.keeper || e.jailer ? 0.88 : 0.55;
        e.angle = a;
        e.facing = Math.cos(a) >= 0 ? 1 : -1;
        e.x = limit(e.x + Math.cos(a) * speed * DT, WORLD.x - 20);
        e.y = limit(e.y + Math.sin(a) * speed * DT, WORLD.y - 20);
        if (!this.invuln && sqDist(p, e) < (p.r + e.r) ** 2) {
          this._hurt(e.damage);
          if (e !== this.boss) Object.assign(e, offset(e, direction(p, e), 55));
        }
      }
      if (this.ticks % 2 === 0) this._separate();
    }

    _separate() {
      for (let i = 1; i < this.enemies.length; i++) {
        const a = this.enemies[i];
        for (let j = 0; j < i; j++) {
          const b = this.enemies[j];
          const reach = (a.r + b.r) * 0.88;
          const dx = a.x - b.x;
          if (Math.abs(dx) >= reach) continue;
          const dy = a.y - b.y, dd = dx * dx + dy * dy;
          if (!dd || dd >= reach * reach) continue;
          const force = 0.3 * (reach / Math.sqrt(dd) - 1);
          if (a !== this.boss) { a.x += dx * force; a.y += dy * force; }
          if (b !== this.boss) { b.x -= dx * force; b.y -= dy * force; }
        }
      }
    }

    _bossAttack(boss, a) {
      const phase = boss.phase;
      const pattern = boss.volley++ % (phase === 1 ? 3 : 4);
      if (pattern === 0) {
        boss.pattern = '鐘のひびき';
        this._effect('warning', this.player, 84, 1.15, { damage: 25 });
        const count = 2 + phase;
        for (let i = 0; i < count; i++) {
          this._effect('warning', offset(this.player, a + i * TAU / count, 178), 54, 1.48, { damage: 21 });
        }
      } else if (pattern === 1) {
        boss.pattern = '赤い月の輪';
        const count = 9 + phase * 3;
        const rotation = a + 0.18 * (boss.volley % 5);
        for (let i = 0; i < count; i++) this._fire(boss, rotation + i * TAU / count, 153 + phase * 15, 10);
      } else if (pattern === 2) {
        boss.pattern = '黒い羽';
        const count = 3 + 2 * phase;
        for (let i = 0; i < count; i++) this._fire(boss, a + (i - (count - 1) / 2) * 0.24, 221, 11);
      } else {
        boss.pattern = '止まった時計';
        for (let i = -3; i <= 3; i++) {
          const pt = offset(this.player, a + Math.PI / 2, i * 96);
          this._effect('warning', pt, 57, 1.4, { damage: 24 });
        }
        if (phase === 3) {
          for (let i = 0; i < 4; i++) {
            const pt = offset(this.player, i * TAU / 4, 345);
            this._effect('warning', pt, 36, 1.6, { damage: 22, volley: direction(pt, this.player) });
          }
        }
      }
      boss.shotTimer = [0, 2.55, 2.18, 1.95][phase] + (boss.shield > 0 ? 0.55 : 0);
    }

    _fire(from, a, speed, r, type = 'enemy', color = '#ff4433', target = null, damage = 0, lv = 1, extra = {}) {
      this.shots.push({
        type, color, x: from.x, y: from.y, r, target, speed, damage, lv,
        heroId: from.heroId ?? null, age: 0, trail: [],
        life: type === 'enemy' ? 4.8 : (type === 'wave' || type === 'arrow' ? 1.45 : 1.95),
        vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
        hit: (type === 'arrow' || type === 'wave' || (type === 'knife' && lv >= 3)) ? new Set() : null,
        bounces: type === 'knife' && lv >= 3 ? (lv >= 4 ? 2 : 1) : 0,
        ...extra
      });
    }

    _nearest(from, distance, exclude) {
      let target = null, priority = 0, best = distance ** 2;
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.shield > 0 || exclude?.has(e)) continue;
        const dd = sqDist(from, e);
        if (dd >= distance * distance) continue;
        // Nearby threats still win. A keeper or jailer takes priority over distant fodder.
        const rank = dd < 75 ** 2 ? 3 : e.jailer || e.keeper || e === this.boss ? 2 : 1;
        if (rank > priority || (rank === priority && dd < best)) { priority = rank; target = e; best = dd; }
      }
      if (!target) {
        for (const b of this.braziers) {
          if (b.hp <= 0 || exclude?.has(b)) continue;
          const dd = sqDist(from, b);
          if (dd < best) { target = b; best = dd; }
        }
      }
      return target;
    }

    _cast(m, angle, target = null) {
      m.cast = 0.34;
      m.actTimer = 0.68;
      m.casts++;
      m.aim = angle;
      if (target) {
        m.targetX = target.x;
        m.targetY = target.y;
      } else {
        m.targetX = m.targetY = null;
      }
      this._effect('cast', m, 39, 0.34, { heroId: m.heroId, angle, color: HEROES[m.heroId].color });
    }

    _attack(m) {
      m.cast = countdown(m.cast);
      m.actTimer = countdown(m.actTimer);
      const hero = HEROES[m.heroId];
      const { weapon, color } = hero;
      const lv = m.weaponLv;
      if (weapon === 'ice') return this._orbit(m, lv);

      m.timer -= DT * this.haste * (1 + (lv - 1) * 0.045);
      if (m.timer > 0 || this.state !== 'playing') return;
      const w = WEAPONS[weapon];
      const range = w.range * this.rangeMul * (1 + (lv - 1) * 0.065);
      const target = this._nearest(m, range);
      if (!target) return;

      const angle = direction(m, target);
      if (!m.moving) {
        m.angle = angle;
        m.facing = Math.cos(angle) >= 0 ? 1 : -1;
      }
      m.timer = w.delay;
      this._cast(m, angle, target);
      const meleeAura = (weapon === 'sword' || weapon === 'scythe') && this.player.heroId === 0 ? 1.2 : 1;
      const dmg = w.damage * (1 + (lv - 1) * 0.17) * meleeAura;

      if (weapon === 'sword') {
        const swRange = range * (lv >= 2 ? 1.15 : 1);
        const arc = lv >= 2 ? 3.5 : 3.0;
        const swings = lv >= 3 ? [angle, angle + Math.PI] : [angle];
        for (const a of swings) {
          this._effect('slash', m, swRange, 0.31, { angle: a, arc, color, heroId: m.heroId });
          for (const e of this.enemies) {
            if (sqDist(m, e) <= (swRange + e.r) ** 2 && Math.cos(direction(m, e) - a) >= Math.cos(arc / 2)) {
              this._hit(e, dmg, m, lv >= 3 ? 32 : 22);
            }
          }
          for (const b of this.braziers) {
            if (b.hp > 0 && sqDist(m, b) <= (swRange + b.r) ** 2) this._hitBrazier(b, dmg);
          }
        }
        // Lv.4 Awakening: Crimson Moon Crescent Wave!
        if (lv >= 4) {
          this._fire(m, angle, 560, 28, 'wave', '#ff2d5d', null, dmg * 0.9, lv);
        }
        this._sound('slash');
      } else if (weapon === 'scythe') {
        const scRange = range * (1 + (lv - 1) * 0.075);
        const hits = lv >= 4 ? 2 : 1;
        for (let k = 0; k < hits; k++) {
          this._effect('scythe', m, scRange * (k ? 1.04 : 1), 0.4, { heroId: m.heroId,
            angle: angle + k * Math.PI, arc: 5.7, color: k ? '#ff75e0' : color
          });
        }
        let struckAny = false;
        for (const e of this.enemies) {
          if (e.hp > 0 && !e.shield && sqDist(m, e) <= (scRange + e.r) ** 2) {
            this._hit(e, dmg * (lv >= 4 ? 1.35 : 1), m, 18);
            struckAny = true;
          }
        }
        for (const b of this.braziers) {
          if (b.hp > 0 && sqDist(m, b) <= (scRange + b.r) ** 2) this._hitBrazier(b, dmg);
        }
        if (lv >= 3) {
          // Orbiting phantom mini-scythe projectiles
          for (const side of [-1, 1]) {
            this._fire(m, angle + side * 0.55, 380, 16, 'wave', '#d08eff', null, dmg * 0.65, lv);
          }
        }
        if (struckAny && this.hp < this.maxHp && m.nextDrain <= this.time) {
          m.nextDrain = this.time + 9;
          this._heal((lv === 1 ? 1 : 2) * (this.player.heroId === 7 ? 2 : 1), true);
          this._effect('drain', m, 78, 0.6, { color, heroId: m.heroId });
        }
        this._sound('scythe');
      } else if (weapon === 'lightning') {
        const chains = 4 + (lv - 1) * 2;
        const struck = new Set();
        let from = m, e = target;
        while (e && struck.size < chains) {
          if (e.kind) { this._hitBrazier(e, dmg); break; }
          struck.add(e);
          this._effect('lightning', from, 6, 0.32, { x2: e.x, y2: e.y, color, heroId: m.heroId, chain: struck.size });
          this._hit(e, dmg * (struck.size === 1 ? 1.6 : 1), from, 10, true, m.heroId);
          if (lv >= 3) {
            this._effect('spark', e, 56, 0.22, { color, heroId: m.heroId });
            this._area(e, 56, dmg * 0.35, 6, null, m.heroId);
          }
          if (lv >= 4 && struck.size % 3 === 0) {
            // Sky thunderbolt strike!
            this._effect('thunder', e, 84, 0.34, { color: '#fff08a' });
            this._area(e, 84, dmg * 0.75, 16, null, m.heroId);
          }
          from = e;
          e = this._nearest(from, 210 * this.rangeMul, struck);
        }
        this._sound('lightning');
      } else if (weapon === 'charm') {
        const targets = [target];
        if (lv >= 3) {
          const second = this._nearest(m, range, new Set([target]));
          if (second) targets.push(second);
        }
        const radius = (100 + (lv - 1) * 14) * this.rangeMul;
        const duration = lv >= 4 ? 1.45 : lv >= 3 ? 1.15 : 0.88;
        for (const t of targets) {
          this._effect('talisman', m, 18, 0.23, { x2: t.x, y2: t.y, color, heroId: m.heroId });
          this._effect('charm', t, radius, duration + 0.18, {
            heroId: m.heroId,
            color: lv >= 4 ? '#ff9eb8' : color,
            nextPulse: duration - 0.05, pulseGap: 0.28,
            damage: dmg * (this.player.heroId === 8 ? 1.2 : 1),
            chill: lv >= 2, healOnPulse: lv >= 4
          });
        }
        this._sound('charm');
      } else if (weapon === 'bolt') {
        const count = lv === 1 ? 2 : lv === 2 ? 4 : lv === 3 ? 5 : 6;
        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) / 2) * (lv === 1 ? 0.82 : 0.34);
          this._fire(m, angle + spread, w.speed * (1 + (lv - 1) * 0.05), w.r, 'bolt', color, target, dmg * (lv > 1 ? 0.82 : 1), lv);
        }
        this._sound('bolt');
      } else if (weapon === 'knife') {
        const count = lv === 1 ? 3 : lv === 2 ? 5 : lv === 3 ? 5 : 7;
        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) / 2) * 0.17;
          this._fire(m, angle + spread, w.speed, w.r, 'knife', color, target, dmg * (lv >= 3 ? 0.76 : 1), lv);
        }
        this._sound('knife');
      } else if (weapon === 'arrow') {
        const count = lv === 1 ? 1 : lv === 2 ? 2 : lv === 3 ? 2 : 3;
        const rad = lv >= 4 ? 20 : w.r;
        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) / 2) * 0.085;
          this._fire(m, angle + spread, w.speed * (lv >= 4 ? 1.15 : 1), rad, 'arrow', color, target, dmg, lv);
        }
        this._sound('arrow');
      } else if (weapon === 'fire') {
        const count = lv === 1 ? 1 : lv === 2 ? 2 : lv === 3 ? 2 : 3;
        const koAura = this.player.heroId === 8 ? 1.2 : 1;
        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) / 2) * 0.54;
          this._fire(m, angle + spread, w.speed, w.r + lv * 1.5, 'fire', '#4edaff', target, dmg * koAura * (lv === 1 ? 1 : 0.67), lv);
        }
        this._sound('fire');
      }
    }

    _orbit(m, lv) {
      m.rotation += DT * (3.2 + (lv - 1) * 0.55) * this.haste;
      const count = lv === 1 ? 4 : lv === 2 ? 6 : lv === 3 ? 6 : 8;
      const innerR = (84 + (lv - 1) * 12) * this.rangeMul;
      const dmg = WEAPONS.ice.damage * (1 + (lv - 1) * 0.20) * (this.player.heroId === 0 ? 1.2 : 1);
      m.blades = [];
      for (let i = 0; i < count; i++) {
        const outer = lv >= 4 && i >= 4;
        const angle = (outer ? -m.rotation * 1.25 : m.rotation) + TAU * (outer ? i - 4 : i) / (outer ? 4 : Math.min(count, lv >= 4 ? 4 : count));
        const r = outer ? innerR * 1.48 : innerR + Math.sin(m.rotation * 1.3) * 12;
        const blade = { ...offset(m, angle, r), angle, r: lv >= 3 ? 25 : 21 };
        m.blades.push(blade);
        for (const e of this.enemies) {
          if (e.iceTimer > 0 || e.hp <= 0 || e.shield > 0 || sqDist(e, blade) > (blade.r + e.r) ** 2) continue;
          if (!m.cast) this._cast(m, angle, e);
          else m.actTimer = 0.55;
          e.iceTimer = 0.34 / this.haste;
          e.chill = lv >= 2 ? 1.35 : 0.9;
          this._sound('ice');
          this._hit(e, dmg, m, 11);
        }
        for (const b of this.braziers) {
          if (b.hp > 0 && sqDist(b, blade) <= (blade.r + b.r) ** 2) this._hitBrazier(b, dmg);
        }
      }
    }

    _projectiles() {
      const p = this.player;
      for (const s of this.shots) {
        if (this.state !== 'playing') break;
        if (s.life <= 0) continue;
        s.life -= DT;
        s.age += DT;
        if (s.type !== 'enemy' && this.ticks % 2 === 0) {
          s.trail.push({ x: s.x, y: s.y });
          if (s.trail.length > 6) s.trail.shift();
        }
        if (s.type === 'bolt' || s.type === 'fire' || s.type === 'minifire') {
          if (!s.target || s.target.hp <= 0) s.target = this._nearest(s, 420);
          if (s.target && s.age > 0.085) {
            const a = direction(s, s.target);
            s.vx += (Math.cos(a) * s.speed - s.vx) * 0.24;
            s.vy += (Math.sin(a) * s.speed - s.vy) * 0.24;
          }
        }
        s.x += s.vx * DT;
        s.y += s.vy * DT;
        if (s.type === 'enemy') {
          if (sqDist(s, p) < (s.r + p.r) ** 2) {
            this._hurt(s.r >= 10 ? 19 : 10 + this.pressure * 5);
            s.life = 0;
          }
          continue;
        }
        // Hit destructible braziers too
        for (const b of this.braziers) {
          if (b.hp > 0 && sqDist(b, s) < (s.r + b.r) ** 2) {
            this._hitBrazier(b, s.damage || 30);
            if (!s.hit) { s.life = 0; break; }
          }
        }
        if (s.life <= 0) continue;

        for (const e of this.enemies) {
          if (e.hp <= 0 || e.shield > 0 || s.hit?.has(e) || sqDist(e, s) >= (s.r + e.r) ** 2) continue;
          const dmg = s.damage || WEAPONS[s.type]?.damage || 25;
          if (s.type === 'wave' || s.type === 'arrow') {
            this._hit(e, dmg, s, s.type === 'wave' ? 20 : 10);
            s.hit.add(e);
            if (s.type === 'arrow' && s.lv >= 3) {
              this._effect('spark', e, 54, 0.22, { color: '#6bffb0' });
              this._area(e, 54, dmg * 0.18, 8, null, s.heroId);
            }
            continue;
          }
          if (s.type === 'knife') {
            this._hit(e, dmg, s, 6);
            if (s.hit) s.hit.add(e);
            if (s.bounces > 0) {
              s.bounces--;
              const next = this._nearest(e, 240, s.hit);
              if (next) {
                const a = direction(e, next);
                s.vx = Math.cos(a) * s.speed;
                s.vy = Math.sin(a) * s.speed;
                continue;
              }
            }
            if (s.lv < 4) s.life = 0;
            break;
          }
          if (s.type === 'fire' || s.type === 'minifire') {
            const rad = (s.type === 'minifire' ? 68 : 96 + (s.lv - 1) * 16) * this.rangeMul;
            this._effect('foxburst', s, rad, 0.32, { color: '#4edaff', heroId: s.heroId });
            this._area(s, rad, dmg, 22, 'burn');
            if (s.type === 'fire' && s.lv >= 3) {
              this._effect('firezone', s, rad * 0.78, 1.8, {
                color: '#3ec7ff', heroId: s.heroId, nextPulse: 1.75, pulseGap: 0.4, damage: dmg * 0.16
              });
            }
            if (s.type === 'fire' && s.lv >= 4 && !this.shots.some(f => f.type === 'minifire' && f.age < 0.14)) {
              for (let k = 0; k < 4; k++) {
                this._fire(s, k * TAU / 4 + 0.4, 340, 8, 'minifire', '#78f0ff', null, dmg * 0.34, 1);
              }
            }
            s.life = 0;
            break;
          }
          // Bolt (Rose)
          const blastR = (s.lv >= 3 ? 64 : 30) * this.rangeMul;
          this._effect('starhit', s, blastR, 0.25, { color: s.color, heroId: s.heroId });
          this._area(s, blastR, dmg, 8);
          if (s.lv >= 4 && this.random() < 0.24) {
            this._effect('meteor', s, 88, 0.36, { color: '#f38eff' });
            this._area(s, 88, dmg * 0.9, 16);
          }
          s.life = 0;
          break;
        }
      }
      this.shots = this.shots.filter(s => s.life > 0 && Math.abs(s.x) < WORLD.x + 120 && Math.abs(s.y) < WORLD.y + 120);
    }

    _hitBrazier(b, dmg) {
      if (b.hp <= 0) return;
      b.hp -= dmg;
      b.flash = 0.12;
      if (b.hp > 0) return;
      this._effect('spark', b, 64, 0.3, { color: b.kind === 'crystal' ? '#ff5488' : '#ffb84d' });
      this._sound('kill');
      const roll = this.random();
      if (roll < 0.31) this._dropGem(b.x, b.y, 'heal', 16);
      else if (roll < 0.56) this._dropGem(b.x, b.y, 'magnet', 0);
      else {
        this.charge = Math.min(1, this.charge + 0.14);
        for (let i = 0; i < 3; i++) {
          const pt = offset(b, i * TAU / 3, 20);
          this._dropGem(pt.x, pt.y, 'xp', 4);
        }
      }
    }

    _dropGem(x, y, type = 'xp', value = 2, pulled = false) {
      if (type === 'xp' && this.gems.length >= 155) {
        // Merge two nearby XP drops. Never convert points into an oversized heart or magnet.
        let nearest = null, best = Infinity;
        for (const g of this.gems) {
          if (g.type !== 'xp') continue;
          const d = (g.x - x) ** 2 + (g.y - y) ** 2;
          if (d < best) { best = d; nearest = g; }
        }
        if (nearest) { nearest.value += value; return; }
      }
      this.gems.push({ x, y, type, value, pulled });
    }

    _gems() {
      const p = this.player;
      const pullSq = this.pickupRadius ** 2;
      for (let i = this.gems.length - 1; i >= 0; i--) {
        const g = this.gems[i];
        const dSq = sqDist(p, g);
        if (dSq < pullSq) g.pulled = true;
        if (g.pulled) {
          const a = direction(g, p);
          g.x += Math.cos(a) * 580 * DT;
          g.y += Math.sin(a) * 580 * DT;
        }
        if (sqDist(p, g) <= (p.r + 16) ** 2) {
          this.gems.splice(i, 1);
          if (g.type === 'heal') {
            this._heal(g.value);
          } else if (g.type === 'magnet') {
            this._sound('magnet');
            this._effect('seal', p, 140, 0.42, { color: '#78e6ff' });
            for (const other of this.gems) if (other.type === 'xp') other.pulled = true;
          } else {
            this.xp += g.value * (1 + this.relics.compass * 0.08);
            this._sound('xp');
            if (this.xp >= this.nextXp && this.state === 'playing') {
              this.xp -= this.nextXp;
              this.level++;
              this.nextXp = Math.round(36 + (this.level - 1) * 36 + Math.max(0, this.level - 5) * 42);
              this._openChoices('level');
              return;
            }
          }
        }
      }
    }

    _area(at, radius, damage, push, status = null, heroId = at.heroId ?? null) {
      for (const e of this.enemies) {
        if (sqDist(e, at) < (radius + e.r) ** 2) {
          if (status === 'chill') e.chill = Math.max(e.chill, 1.0);
          if (status === 'burn') {
            e.burn = Math.max(e.burn, 2.5);
            e.burnBy = heroId;
          }
          this._hit(e, damage, at, push, true, heroId);
        }
      }
    }

    _hit(e, base, origin = null, push = 0, allowChain = true, heroId = origin?.heroId ?? null) {
      if (e.hp <= 0 || e.shield > 0 || this.state !== 'playing') return;
      const critical = this.random() < this.critChance;
      const critMul = this.player.heroId === 6 ? 2.25 : 1.85;
      const armor = e.keeper ? 0.77 : e === this.boss ? 0.69 : 1;
      const roll = Math.max(1, Math.round(base * this.power * armor * (critical ? critMul : 1)));
      const floor = e === this.boss ? Math.round(e.maxHp * (3 - e.phase) / 3) : 0;
      const value = Math.min(roll, e.hp - floor);
      e.hp -= value;
      const owner = heroId == null ? null : this.squad.find(m => m.heroId === heroId);
      if (owner) owner.damage += value;
      else this.teamDamage += value;
      e.flash = 0.095;
      const color = owner ? HEROES[heroId].color : '#ffdfa2';
      // Coalesce a shotgun/chain hit on one enemy into a single legible number.
      if (e.label && e.label.life > 0.3) {
        e.label.value += value;
        e.label.critical ||= critical;
      } else if (this.effects.length < 105) {
        e.label = this._effect('damage', e, e.r, 0.5, { value, critical, color, heroId });
      }
      if (e === this.boss && e.hp === floor && floor > 0) {
        e.phase++;
        e.shield = 1;
        e.shotTimer = 1.6;
        e.pattern = '';
        // This hit may itself be in the projectile loop. Cancel shots there, too.
        for (const shot of this.shots) if (shot.type === 'enemy') shot.life = 0;
        for (const fx of this.effects) if (fx.type === 'warning') fx.cancelled = true;
        this._effect('seal', e, 210, 0.7, { color: '#d663ff' });
        this._sound('phase');
        return;
      }

      // Lightning Baton relic chains purple lightning on crits!
      if (critical && allowChain && this.relics.baton > 0) {
        const next = this._nearest(e, 200, new Set([e]));
        if (next && !next.kind) {
          this._effect('lightning', e, 5, 0.2, { x2: next.x, y2: next.y, color: '#ffe46b' });
          this._hit(next, base * (0.35 + this.relics.baton * 0.13), e, 8, false);
        }
      }

      if (e.hp > 0) {
        if (this.effects.length < 100 && (!e.hitAt || this.time - e.hitAt > 0.1)) {
          this._effect('hit', e, e.r, 0.14, { heroId, color });
          e.hitAt = this.time;
        }
        if (push && e !== this.boss) {
          const factor = e.keeper || e.jailer ? 0.12 : e.elite ? 0.45 : 0.75;
          Object.assign(e, offset(e, direction(origin || this.player, e), push * factor));
        }
        return;
      }

      // Enemy defeated!
      this.kills++;
      if (owner) owner.kills++;
      this.combo++;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.comboTimer = this.player.heroId === 8 ? 4.2 : 2.6;
      const chargeGain = (e.keeper ? 0.2 : e.elite ? 0.026 : 0.006) * (this.player.heroId === 3 ? 1.2 : 1) * (1 + this.relics.rosary * 0.25);
      this.charge = Math.min(1, this.charge + chargeGain);
      this._effect('death', e, e.r, 0.34);
      this._sound('kill');

      // Vampire Chalice heal on kill streak
      if (this.relics.chalice > 0 && ++this.chaliceKills >= 50) {
        this.chaliceKills = 0;
        this._heal(3 + this.relics.chalice * 2, true);
      }
      // Frost Crown shatter explosion on chilled/burning kills
      if (this.relics.frostcrown > 0 && (e.chill > 0 || e.burn > 0)) {
        const r = 95 + this.relics.frostcrown * 25;
        this._effect('spark', e, r, 0.26, { color: '#7ce8ff' });
        this._area(e, r, 38 + this.relics.frostcrown * 24, 14, 'chill');
      }

      if (e === this.boss) {
        this.state = 'won';
        this._sound('won');
        return;
      }
      if (e.type === 'miniboss') {
        this.keys++;
        this.guardians++;
        this._sound('key');
        this.chests.push({ id: this.nextId++, x: e.x, y: e.y, r: 26, rare: true });
        this._effect('seal', e, 110, 0.6, { color: '#ffdf78' });
      }
      if (e.xp > 0) this._dropGem(e.x, e.y, 'xp', e.xp);
      if (e.elite && this.random() < 0.18) this._dropGem(e.x + 14, e.y, 'heal', 12);
    }

    _hurt(damage) {
      if (this.invuln > 0 || this.state !== 'playing') return;
      if (this.aegisReady) {
        this.aegisReady = false;
        this.aegisTimer = this.relics.aegis === 1 ? 36 : 24;
        this.invuln = 0.65;
        this._effect('seal', this.player, 74, 0.42, { color: '#d8f3ff' });
        this._sound('aegis');
        return;
      }
      const reduced = Math.max(1, Math.round(damage * (this.player.heroId === 2 ? 0.85 : 1) * (this.formation === 'trail' ? 0.9 : 1) * (this.easy ? Battle.EASY_DAMAGE : 1)));
      this.comboTimer = this.combo = 0;
      this.hitsTaken++;
      this.damageTaken += Math.min(this.hp, reduced);
      const r = this.focus;
      if (r?.active && r.heroId != null && !this.easy) {
        r.progress = Math.max(r.chains / 3, r.progress - 0.065);
        r.hurtUntil = this.time + 0.85;
      }
      this.hp = Math.max(0, this.hp - reduced);
      this.invuln = 0.72;
      this._sound('hurt');
      if (this.hp > 0) return;
      if (this.easy) this._rise();
      else {
        this.state = 'lost';
        this._sound('lost');
      }
    }

    // 「やさしい」では、倒れても、その場で立ち上がる。まわりを押しもどして、三秒だけ無敵。
    _rise() {
      const p = this.player;
      this.falls++;
      this.hp = Math.ceil(this.maxHp * Battle.EASY_RISE);
      this.invuln = 3;
      for (const shot of this.shots) if (shot.type === 'enemy') shot.life = 0;
      for (const fx of this.effects) if (fx.type === 'warning') fx.cancelled = true;
      for (const e of this.enemies) {
        if (e === this.boss || sqDist(p, e) > 260 ** 2) continue;
        const to = offset(e, direction(p, e), 150);
        e.x = limit(to.x, WORLD.x - 24);
        e.y = limit(to.y, WORLD.y - 24);
      }
      this._effect('seal', p, 230, 0.7, { color: this.leaderHero.color });
      this._sound('rise');
    }

    _heal(amount, silent = false) {
      if (this.state !== 'playing' || this.hp >= this.maxHp) return;
      this.healing += Math.min(this.maxHp - this.hp, amount);
      this.hp = Math.min(this.maxHp, this.hp + amount);
      if (!silent) this._sound('heal');
      this._effect('heal', this.player, 58, 0.48);
    }

    _openChoices(source = 'level') {
      this.choiceSource = source;
      const cards = [];

      // Candidate weapon upgrades for active squad members (< Lv.4)
      const weapons = this.squad
        .filter(m => m.weaponLv < 4)
        .map(m => {
          const h = HEROES[m.heroId];
          const nextLv = m.weaponLv + 1;
          const evolved = nextLv === 4;
          return {
            kind: 'weapon', heroId: m.heroId, icon: h.weapon, color: h.color,
            rarity: evolved ? 'legend' : nextLv === 3 ? 'rare' : 'common',
            badge: evolved ? '覚醒' : `Lv.${nextLv}`,
            name: evolved ? h.evolvedName : `${h.name}・${h.skill}`,
            description: h.tiers[nextLv - 1]
          };
        });

      // Candidate relics (< max)
      const relics = RELICS
        .filter(r => this.relics[r.id] < r.max && (this.squad.length > 1 || !['spindle', 'grimoire'].includes(r.id)))
        .map(r => {
          const nextLv = this.relics[r.id] + 1;
          return {
            kind: 'relic', relicId: r.id, icon: r.icon, color: r.color,
            rarity: r.rarity,
            badge: nextLv === 1 ? '宝物' : `宝物 Lv.${nextLv}`,
            name: r.name,
            description: r.desc
          };
        });

      const pickFrom = (arr, preferRare = false) => {
        if (!arr.length) return null;
        let pool = arr;
        if (preferRare) {
          const high = arr.filter(c => c.rarity === 'legend' || c.rarity === 'rare');
          if (high.length) pool = high;
        }
        const chosen = pool[Math.floor(this.random() * pool.length)];
        arr.splice(arr.indexOf(chosen), 1);
        return chosen;
      };

      // Guarantee good variety: at least 1 weapon upgrade + at least 1 relic when available!
      const preferRare = source === 'chest';
      if (source === 'chest') {
        const c1 = pickFrom(relics, true); if (c1) cards.push(c1);
        const c2 = pickFrom(weapons, true); if (c2) cards.push(c2);
      } else {
        const c1 = pickFrom(weapons, false); if (c1) cards.push(c1);
        const c2 = pickFrom(relics, false); if (c2) cards.push(c2);
      }
      const combined = [...weapons, ...relics];
      while (cards.length < 3 && combined.length) {
        const c = pickFrom(combined, preferRare);
        if (c) cards.push(c);
      }
      while (cards.length < 3) {
        cards.push({
          kind: 'blessing', icon: 'crown', color: '#ffd875', rarity: 'rare',
          badge: '応援', name: 'みんなの声援',
          description: '全員の攻撃力 +15%、HPを50回復'
        });
      }
      this.choices = cards;
      this.state = 'choice';
      this._sound('levelup');
    }

    choose(index) {
      if (this.state !== 'choice' || !Number.isInteger(index) || !this.choices[index]) return false;
      const card = this.choices[index];
      if (card.kind === 'weapon') {
        const m = this.squad.find(x => x.heroId === card.heroId);
        if (m && m.weaponLv < 4) {
          m.weaponLv++;
          if (m.weaponLv === 4) {
            this.lastAwaken = m.heroId;
            this._sound('awaken');
          }
        }
      } else if (card.kind === 'relic') {
        this.relics[card.relicId]++;
        if (card.relicId === 'chalice') {
          this.maxHp += 18;
          this.hp = Math.min(this.maxHp, this.hp + 24);
        } else if (card.relicId === 'aegis') {
          this.aegisReady = true;
        }
      } else {
        this.bloodBonus += 0.15;
        this.hp = Math.min(this.maxHp, this.hp + 50);
      }
      this.hp = Math.min(this.maxHp, this.hp + 4);
      this.choices = [];
      this.state = 'playing';
      return true;
    }

    chooseShrine(index) {
      if (this.state !== 'shrine' || !this.activeShrine) return false;
      const pact = SHRINE_PACTS[index];
      if (!pact) return false;
      this.activeShrine.used = true;
      const shrine = this.activeShrine;
      this.activeShrine = null;
      this.state = 'playing';
      this._effect('seal', shrine, 140, 0.65, { color: pact.color });
      this._sound('shrinePact');

      if (pact.id === 'blood_power') {
        this.hp = Math.max(1, Math.floor(this.hp * 0.75));
        this.bloodBonus += 0.14;
        const upgradable = this.squad.filter(m => m.weaponLv < 4);
        if (upgradable.length) {
          const upgraded = upgradable[Math.floor(this.random() * upgradable.length)];
          if (++upgraded.weaponLv === 4) {
            this.lastAwaken = upgraded.heroId;
            this._sound('awaken');
          }
        }
      } else if (pact.id === 'frenzy_chest') {
        this.frenzyTimer = 18;
        this.charge = 1;
        this._openChoices('chest');
      } else {
        this.maxHp += 12;
        this._heal(Math.round(this.maxHp * 0.40));
        this._area(shrine, 340, 220, 110);
      }
      return true;
    }

    skipShrine() {
      if (this.state !== 'shrine' || !this.activeShrine) return false;
      this.activeShrine.used = true;
      this.activeShrine = null;
      this.state = 'playing';
      return true;
    }
  }

  globalThis.Battle = Battle;
})();
